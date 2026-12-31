/**
 * Same-origin HTTP API used by the code-review page integration.
 *
 * The route is registered on DSH's authenticated web server, so requests are
 * already subject to its Host/Origin and credential checks. Keeping this API
 * separate from slash commands means automatic PR review never posts a
 * message into the conversation transcript.
 */

import { redactSensitiveText } from './redact.js';

export const PR_API_PATH = '/codex-review/pr-api';
export const REVIEW_API_PATH = '/codex-review/api';
export const PR_API_MAX_BODY_BYTES = 32 * 1024;

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'PrApiError';
    this.status = status;
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  for (const [name, value] of Object.entries({ ...JSON_HEADERS, ...extraHeaders })) {
    res.setHeader(name, value);
  }
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  const contentType = String(req.headers?.['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new ApiError(415, '请求必须使用 application/json。');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > PR_API_MAX_BODY_BYTES) {
      throw new ApiError(413, '请求内容过大。');
    }
    chunks.push(buffer);
  }
  if (size === 0) throw new ApiError(400, '请求内容不能为空。');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, '请求内容不是有效的 JSON。');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, '请求内容必须是 JSON 对象。');
  }
  return body;
}

function assertSameOrigin(req) {
  const site = String(req.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new ApiError(403, '仅允许同源请求。');
  }
  const origin = String(req.headers?.origin || '').trim();
  if (!origin) return;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new ApiError(403, '请求来源无效。');
  }
  if (!req.headers?.host || parsed.host !== String(req.headers.host).trim()) {
    throw new ApiError(403, '仅允许同源请求。');
  }
}

function readUrl(body) {
  if (typeof body.url !== 'string' || !body.url.trim()) {
    throw new ApiError(400, '缺少 PR / MR 链接。');
  }
  const url = body.url.trim();
  if (url.length > 2048) throw new ApiError(400, 'PR / MR 链接过长。');
  return url;
}

function readRepoPath(body) {
  if (body.repoPath === undefined || body.repoPath === null) return '';
  if (typeof body.repoPath !== 'string') throw new ApiError(400, '仓库路径格式无效。');
  const repoPath = body.repoPath.trim();
  if (repoPath.length > 2048) throw new ApiError(400, '仓库路径过长。');
  return repoPath;
}

function readWaitSeconds(body) {
  if (body.waitSeconds === undefined || body.waitSeconds === null) return 0;
  if (!Number.isFinite(body.waitSeconds) || body.waitSeconds < 0 || body.waitSeconds > 30) {
    throw new ApiError(400, 'waitSeconds 必须是 0 到 30 之间的数字。');
  }
  return body.waitSeconds;
}

function readOptionalString(body, key, maxLength = 200) {
  if (body[key] === undefined || body[key] === null) return undefined;
  if (typeof body[key] !== 'string') throw new ApiError(400, `${key} 必须是字符串。`);
  const value = body[key].trim();
  if (value.length > maxLength) throw new ApiError(400, `${key} 过长。`);
  return value || undefined;
}

function readIssueNo(body) {
  const value = body.issueNo;
  if (value === undefined || value === null) throw new ApiError(400, '缺少要修复的建议编号 issueNo。');
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 100000) {
    throw new ApiError(400, 'issueNo 必须是正整数。');
  }
  return value;
}

function readIssueIds(body) {
  const raw = body.issueIds;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new ApiError(400, '缺少要修复的建议 ID 列表（issueIds）。');
  }
  if (raw.length > 100) throw new ApiError(400, '一次最多修复 100 条建议。');
  return raw.map((value) => {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 160) {
      throw new ApiError(400, 'issueIds 中的建议 ID 无效。');
    }
    return value.trim();
  });
}

function readJobId(body) {
  if (typeof body.jobId !== 'string' || !body.jobId.trim()) {
    throw new ApiError(400, '缺少审查历史记录 ID。');
  }
  const jobId = body.jobId.trim();
  if (jobId.length > 160 || !/^[a-zA-Z0-9._:-]+$/.test(jobId)) {
    throw new ApiError(400, '审查历史记录 ID 无效。');
  }
  return jobId;
}

function readModelSelection(body) {
  if (body.modelSelection === undefined || body.modelSelection === null) return undefined;
  const raw = body.modelSelection;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ApiError(400, '模型选择格式无效。');
  }
  const provider = typeof raw.provider === 'string' ? raw.provider.trim() : '';
  const model = typeof raw.model === 'string' ? raw.model.trim() : '';
  if (!provider || !model) return undefined;
  const selection = { provider, model };
  if (typeof raw.reasoningEffort === 'string' && raw.reasoningEffort.trim()) {
    selection.reasoningEffort = raw.reasoningEffort.trim();
  }
  return selection;
}

function readEngine(body) {
  if (body.engine === undefined || body.engine === null) return undefined;
  const engine = String(body.engine).trim().toLowerCase();
  if (!['auto', 'codex', 'dsh'].includes(engine)) {
    throw new ApiError(400, 'engine 必须是 auto、codex 或 dsh。');
  }
  return engine;
}

function readReviewConfigInput(body) {
  const updates = {};
  const engine = readEngine(body);
  if (engine !== undefined) updates.engine = engine;
  const maxRounds = readOptionalMaxRounds(body);
  if (maxRounds !== undefined) updates.maxRounds = maxRounds;
  if (body.model !== undefined && body.model !== null) {
    if (typeof body.model !== 'string') throw new ApiError(400, 'model 必须是字符串。');
    const model = body.model.trim();
    if (model.length > 200) throw new ApiError(400, 'model 过长。');
    updates.model = model;
  }
  if (body.reviewModelSelection !== undefined && body.reviewModelSelection !== null) {
    const raw = body.reviewModelSelection;
    if (typeof raw !== 'object' || Array.isArray(raw)) {
      throw new ApiError(400, 'reviewModelSelection 格式无效。');
    }
    const provider = typeof raw.provider === 'string' ? raw.provider.trim() : '';
    const model = typeof raw.model === 'string' ? raw.model.trim() : '';
    if (provider.length > 200 || model.length > 200) {
      throw new ApiError(400, 'reviewModelSelection 过长。');
    }
    updates.reviewModelSelection = provider && model
      ? {
          provider,
          model,
          ...(typeof raw.reasoningEffort === 'string' && raw.reasoningEffort.trim()
            ? { reasoningEffort: raw.reasoningEffort.trim().slice(0, 80) }
            : {}),
        }
      : { provider: '', model: '' };
  }
  return updates;
}

function readOptionalBoolean(body, key) {
  if (body[key] === undefined || body[key] === null) return undefined;
  if (typeof body[key] !== 'boolean') throw new ApiError(400, `${key} 必须是布尔值。`);
  return body[key];
}

function readOptionalMaxRounds(body) {
  if (body.maxRounds === undefined || body.maxRounds === null) return undefined;
  if (!Number.isInteger(body.maxRounds) || body.maxRounds < 1 || body.maxRounds > 10) {
    throw new ApiError(400, 'maxRounds 必须是 1 到 10 之间的整数。');
  }
  return body.maxRounds;
}

function classifyServiceError(error) {
  const message = String(error?.message || error || 'PR 审查操作失败。');
  if (error instanceof ApiError) return error.status;
  if (/已有审查任务在运行/.test(message)) return 409;
  if (/无法暂停|只有已暂停|没有正在运行的 PR 审查/.test(message)) return 409;
  if (/只有达到最大修复轮次|只有修复已提交但推送失败|无法继续追加|未开启自动修复|本次审查为只读|无法沿用当前审查结论|无法继续修复|无法重新推送|请稍候再继续修复|无法本地解决冲突/.test(message)) return 409;
  if (/只有当前审查已通过|只能修复最新一轮|PR 已有新的提交|该 PR 正在继续审查或修复|仍在发布中|该 PR 正在执行检查修复|检查点不完整|手动修复检查点|状态已变化/.test(message)) return 409;
  if (/没有审查记录|没有该审查历史记录|没有找到这个 PR|没有找到这条建议/.test(message)) return 404;
  if (/不是 Git 仓库|无法访问|请在 Git 仓库|仓库路径/.test(message)) return 400;
  if (/无效|不支持|缺少|请提供|无法识别|未找到/.test(message)) return 400;
  return 500;
}

/**
 * Create the Node HTTP handler for the authenticated PR review endpoint.
 * @param {import('./review-service.js').ReviewService} service
 */
export function createPrApiHandler(service, io = {}) {
  return async function codexReviewPrApi(req, res) {
    try {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '仅支持 POST 请求。' } }, { allow: 'POST' });
        return;
      }
      assertSameOrigin(req);
      const body = await readJsonBody(req);
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      if (!['auto', 'start', 'state', 'cancel', 'pause', 'resume', 'continue', 'fix-blocking', 'update-branch', 'resolve-conflict', 'retry-push', 'fix-advisory', 'fix-all-advisories', 'discussions', 'fix-discussions', 'history', 'history-detail', 'config', 'auto-start', 'auto-pause', 'auto-resume', 'auto-stop'].includes(action)) {
        throw new ApiError(400, '不支持的 PR 审查操作。');
      }
      if (action === 'config') {
        const config = await service.updateReviewConfig(readReviewConfigInput(body), io);
        sendJson(res, 200, { ok: true, config });
        return;
      }
      if (action === 'history') {
        const result = await service.listPrHistory({ limit: body.limit });
        sendJson(res, 200, { ok: true, history: result.history, total: result.total });
        return;
      }
      if (action === 'history-detail') {
        const snapshot = await service.getPrHistoryEntry(readJobId(body));
        sendJson(res, 200, { ok: true, snapshot: snapshot ?? null });
        return;
      }
      const url = readUrl(body);
      const modelSelection = readModelSelection(body);
      const autoFix = readOptionalBoolean(body, 'autoFix');
      const maxRounds = readOptionalMaxRounds(body);
      const engine = readEngine(body);
      const options = {
        url,
        modelSelection,
        ...(autoFix !== undefined ? { autoFix } : {}),
        ...(maxRounds !== undefined ? { maxRounds } : {}),
        ...(engine !== undefined ? { engine } : {}),
      };
      let snapshot;
      if (action === 'discussions') {
        if (!service.discussionFix) throw new ApiError(500, '讨论修复服务未初始化。');
        snapshot = await service.discussionFix.list(url);
        sendJson(res, 200, { ok: true, snapshot: snapshot ?? null, discussion: snapshot ?? null, config: service.getReviewConfig?.() ?? null });
        return;
      }
      if (action === 'fix-discussions') {
        if (!service.discussionFix) throw new ApiError(500, '讨论修复服务未初始化。');
        const threadIds = Array.isArray(body.threadIds) ? body.threadIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()) : [];
        if (!threadIds.length || threadIds.length > 100 || threadIds.some((id) => id.length > 300)) throw new ApiError(400, '请选择有效的未解决 GitHub 讨论。');
        snapshot = await service.discussionFix.fix(url, [...new Set(threadIds)]);
        sendJson(res, 200, { ok: true, snapshot: snapshot ?? null, discussion: snapshot ?? null, config: service.getReviewConfig?.() ?? null });
        return;
      }
      if (action === 'auto-start') snapshot = await service.startCheckFix(url);
      else if (action === 'auto-pause') snapshot = await service.pauseCheckFix(url);
      else if (action === 'auto-resume') snapshot = await service.resumeCheckFix(url);
      else if (action === 'auto-stop') snapshot = await service.stopCheckFix(url);
      else if (action === 'auto') snapshot = await service.autoStartPr(options);
      else if (action === 'start') snapshot = await service.startPr(options);
      else if (action === 'state') snapshot = await service.statusPr(url);
      else if (action === 'pause') snapshot = await service.pausePr(url);
      else if (action === 'resume') snapshot = await service.resumePr(url);
      else if (action === 'continue') snapshot = await service.continuePr(url);
      else if (action === 'fix-blocking') snapshot = await service.fixBlockingPr(url);
      else if (action === 'update-branch') snapshot = await service.updateBranchPr(url, { method: readOptionalString(body, 'method', 16), headSha: readOptionalString(body, 'headSha', 64) });
      else if (action === 'resolve-conflict') snapshot = await service.startPrResolveConflict(url, { headSha: readOptionalString(body, 'headSha', 64) });
      else if (action === 'retry-push') snapshot = await service.retryPushPr(url);
      else if (action === 'fix-advisory') {
        const issueNo = readIssueNo(body);
        const jobId = readJobId(body);
        const issueId = readOptionalString(body, 'issueId');
        if (!issueId) throw new ApiError(400, '缺少要修复的建议 ID（issueId）。');
        snapshot = await service.fixAdvisoryPr(url, issueNo, { jobId, issueId });
      }
      else if (action === 'fix-all-advisories') {
        const jobId = readJobId(body);
        const issueIds = readIssueIds(body);
        snapshot = await service.fixAllAdvisoriesPr(url, { jobId, issueIds });
      }
      else snapshot = await service.cancelPr(url);
      sendJson(res, 200, {
        ok: true,
        snapshot: snapshot ?? null,
        discussion: service.discussionFix ? await service.discussionFix.snapshot(url) : null,
        config: typeof service.getReviewConfig === 'function' ? service.getReviewConfig() : null,
      });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : classifyServiceError(error);
      const message = redactSensitiveText(error instanceof ApiError ? error.message : String(error?.message || error || 'PR 审查操作失败。'));
      sendJson(res, status, { ok: false, error: { code: status === 409 ? 'conflict' : status === 404 ? 'not_found' : status === 500 ? 'internal_error' : 'invalid_request', message } });
    }
  };
}

/**
 * Same-origin HTTP API for the local code-review panel.
 *
 * The panel used to execute `/codex-review` slash commands, which inserted
 * every status poll and every Git error into the conversation transcript.
 * Going through this authenticated route keeps all panel traffic out of the
 * normal chat.
 */
export function createReviewApiHandler(service, io = {}) {
  return async function codexReviewApi(req, res) {
    try {
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '仅支持 POST 请求。' } }, { allow: 'POST' });
        return;
      }
      assertSameOrigin(req);
      const body = await readJsonBody(req);
      const action = typeof body.action === 'string' ? body.action.trim() : '';
      if (!['state', 'start', 'cancel', 'skip', 'merge', 'config', 'auto-start', 'auto-pause', 'auto-resume', 'auto-stop'].includes(action)) {
        throw new ApiError(400, '不支持的审查操作。');
      }
      if (action === 'config') {
        const config = await service.updateReviewConfig(readReviewConfigInput(body), io);
        sendJson(res, 200, { ok: true, config });
        return;
      }
      const repoPath = readRepoPath(body);
      const modelSelection = readModelSelection(body);

      let snapshot;
      if (action === 'state') {
        snapshot = await service.status(repoPath, { waitSeconds: readWaitSeconds(body) });
      } else if (action === 'start') {
        const options = {
          repoPath,
          modelSelection,
          ...(readOptionalString(body, 'scope', 32) ? { scope: readOptionalString(body, 'scope', 32) } : {}),
          ...(readOptionalString(body, 'targetBranch', 200) ? { targetBranch: readOptionalString(body, 'targetBranch', 200) } : {}),
          ...(readOptionalString(body, 'commit', 200) ? { commit: readOptionalString(body, 'commit', 200) } : {}),
          ...(readOptionalString(body, 'model', 200) ? { model: readOptionalString(body, 'model', 200) } : {}),
          ...(readOptionalBoolean(body, 'autoFix') !== undefined ? { autoFix: readOptionalBoolean(body, 'autoFix') } : {}),
          ...(readOptionalMaxRounds(body) !== undefined ? { maxRounds: readOptionalMaxRounds(body) } : {}),
          ...(readEngine(body) !== undefined ? { engine: readEngine(body) } : {}),
        };
        snapshot = await service.start(options);
      } else if (action === 'cancel') {
        snapshot = await service.cancel(repoPath);
      } else if (action === 'skip') {
        snapshot = await service.skip(repoPath);
      } else if (action === 'auto-start') {
        snapshot = await service.startCheckFix(readOptionalString(body, 'url', 2048) || readOptionalString(body, 'prUrl', 2000) || repoPath);
      } else if (action === 'auto-pause') {
        snapshot = await service.pauseCheckFix(readOptionalString(body, 'url', 2048) || readOptionalString(body, 'prUrl', 2000) || repoPath);
      } else if (action === 'auto-resume') {
        snapshot = await service.resumeCheckFix(readOptionalString(body, 'url', 2048) || readOptionalString(body, 'prUrl', 2000) || repoPath);
      } else if (action === 'auto-stop') {
        snapshot = await service.stopCheckFix(readOptionalString(body, 'url', 2048) || readOptionalString(body, 'prUrl', 2000) || repoPath);
      } else {
        if (body.confirmed !== true) throw new ApiError(400, '合并必须显式确认。');
        snapshot = await service.merge(repoPath, { confirmed: true });
      }
      sendJson(res, 200, {
        ok: true,
        snapshot: snapshot ?? null,
        config: typeof service.getReviewConfig === 'function' ? service.getReviewConfig() : null,
      });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : classifyServiceError(error);
      const message = redactSensitiveText(error instanceof ApiError
        ? error.message
        : String(error?.message || error || '代码审查操作失败。'));
      const code = status === 409 ? 'conflict' : status === 404 ? 'not_found' : status === 500 ? 'internal_error' : 'invalid_request';
      sendJson(res, status, { ok: false, error: { code, message } });
    }
  };
}

/**
 * Register the API as an authenticated exact route whenever the Host web
 * server is available. Headless compositions can still use tools/commands.
 */
export function registerPrApiRoute(ctx, service, io = {}) {
  if (!ctx || typeof ctx.inject !== 'function') return;
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: PR_API_PATH,
      auth: 'required',
        handler: createPrApiHandler(service, io),
    }), 'codex-review: PR review API');
  });
}

/**
 * Register both authenticated Host routes. Headless compositions can still
 * drive ReviewService directly; neither route touches the chat transcript.
 */
export function registerReviewApiRoute(ctx, service, io = {}) {
  if (!ctx || typeof ctx.inject !== 'function') return;
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: REVIEW_API_PATH,
      auth: 'required',
        handler: createReviewApiHandler(service, io),
    }), 'codex-review: local review API');
  });
}
