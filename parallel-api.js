/**
 * Same-origin authenticated HTTP API for the codex-review parallel control plane.
 *
 * Mirrors codex-review/pr-api.js (exact route, auth:'required', same-origin check,
 * 32KB application/json body limit, redaction) without touching pr-api.js.
 * This module only routes requests to ParallelService methods; all business logic
 * (state machines, locks, persistence, git/model invocation) stays in
 * parallel-service.js / parallel-core.js.
 */

import { redactSensitiveText } from './redact.js';

export const PARALLEL_API_PATH = '/codex-review/parallel-api';
export const PARALLEL_API_MAX_BODY_BYTES = 32 * 1024;

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

/** Action name → ParallelService method name. */
export const PARALLEL_ACTION_MAP = Object.freeze({
  'batch.plan': 'batchPlan',
  'review.plan': 'reviewPlan',
  'review.start': 'reviewStart',
  'review.runShard': 'reviewRunShard',
  'review.aggregate': 'reviewAggregate',
  'fix.plan': 'fixPlan',
  'fix.runUnit': 'fixRunUnit',
  'fix.integrate': 'fixIntegrate',
  'fix.retryFailedUnits': 'fixRetryFailedUnits',
  status: 'status',
  cancel: 'cancel',
});

/** Frozen PARALLEL_* error code → HTTP status (design §9.3). */
export const PARALLEL_ERROR_STATUS = Object.freeze({
  PARALLEL_DISABLED: 403,
  PARALLEL_LIMIT_EXCEEDED: 400,
  PARALLEL_RATE_LIMITED: 429,
  PARALLEL_SHARD_INCOMPLETE: 409,
  PARALLEL_SNAPSHOT_DRIFT: 409,
  PARALLEL_CONFLICT: 409,
  PARALLEL_INTEGRATION_FAILED: 409,
  PARALLEL_LOCKED: 409,
  PARALLEL_DEPTH_EXCEEDED: 403,
  // 实现辅助码（§9.3 参数非法 400 / 不存在 404 / 状态冲突 409）
  PARALLEL_INVALID_INPUT: 400,
  PARALLEL_NOT_FOUND: 404,
  PARALLEL_CANCELLED: 409,
  PARALLEL_EXECUTOR_UNAVAILABLE: 503,
  push_failed: 409,
});

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.name = 'ParallelApiError';
    this.status = status;
    this.code = code;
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
    throw new ApiError(415, '请求必须使用 application/json。', 'invalid_content_type');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > PARALLEL_API_MAX_BODY_BYTES) {
      throw new ApiError(413, '请求内容过大。', 'payload_too_large');
    }
    chunks.push(buffer);
  }
  if (size === 0) throw new ApiError(400, '请求内容不能为空。', 'PARALLEL_INVALID_INPUT');
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new ApiError(400, '请求内容不是有效的 JSON。', 'PARALLEL_INVALID_INPUT');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ApiError(400, '请求内容必须是 JSON 对象。', 'PARALLEL_INVALID_INPUT');
  }
  return body;
}

function assertSameOrigin(req) {
  const site = String(req.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new ApiError(403, '仅允许同源请求。', 'forbidden');
  }
  const origin = String(req.headers?.origin || '').trim();
  if (!origin) return;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new ApiError(403, '请求来源无效。', 'forbidden');
  }
  if (!req.headers?.host || parsed.host !== String(req.headers.host).trim()) {
    throw new ApiError(403, '仅允许同源请求。', 'forbidden');
  }
}

function classifyError(error) {
  if (error instanceof ApiError) return error.status;
  const code = String(error?.code ?? error?.error?.code ?? '').trim();
  if (code === 'PARALLEL_RATE_LIMITED') return 429;
  if (code === 'PARALLEL_NOT_FOUND') return 404;
  if (code.startsWith('PARALLEL_')) {
    return PARALLEL_ERROR_STATUS[code] ?? 409;
  }
  if (code === 'push_failed') return 409;
  const status = Number(error?.status ?? error?.statusCode ?? error?.httpStatus ?? error?.error?.httpStatus);
  if (Number.isInteger(status) && status >= 400 && status < 600) return status;
  return 500;
}

function errorCodeOf(error, status) {
  if (error instanceof ApiError && error.code) return error.code;
  const code = String(error?.code ?? error?.error?.code ?? '').trim();
  if (code.startsWith('PARALLEL_') || code === 'push_failed') return code;
  if (status === 400) return 'PARALLEL_INVALID_INPUT';
  if (status === 404) return 'PARALLEL_NOT_FOUND';
  if (status === 403) return 'PARALLEL_DISABLED';
  if (status === 409) return 'PARALLEL_CONFLICT';
  if (status === 429) return 'PARALLEL_RATE_LIMITED';
  if (status === 405) return 'method_not_allowed';
  if (status === 415) return 'invalid_content_type';
  if (status === 413) return 'payload_too_large';
  return 'internal_error';
}

function readQuery(query = {}) {
  const out = {};
  for (const key of ['batchId', 'reviewId', 'fixRunId', 'prRef', 'targetId']) {
    const value = query[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim().slice(0, 300);
  }
  return out;
}

function parseUrl(req) {
  const raw = String(req?.url || '/');
  const idx = raw.indexOf('?');
  return {
    pathname: idx < 0 ? raw : raw.slice(0, idx),
    search: idx < 0 ? '' : raw.slice(idx + 1),
  };
}

/**
 * Create the Node HTTP handler for the authenticated parallel control-plane API.
 * Supports GET /status and POST {action} for the 9 frozen actions +
 * fix.retryFailedUnits.
 *
 * @param {import('./parallel-service.js').ParallelService} service
 */
export function createParallelApiHandler(service, io = {}) {
  return async function codexReviewParallelApi(req, res) {
    try {
      const { pathname, search } = parseUrl(req);
      const method = String(req.method || '').toUpperCase();
      const isStatusGet = method === 'GET' && (pathname === `${PARALLEL_API_PATH}/status` || pathname === '/status');
      const isPost = method === 'POST' && (pathname === PARALLEL_API_PATH || pathname === '/');
      if (!isStatusGet && !isPost) {
        sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '仅支持 GET /status 与 POST 动作请求。' } }, { allow: 'GET, POST' });
        return;
      }
      assertSameOrigin(req);

      let action;
      let input;
      if (isStatusGet) {
        action = 'status';
        input = Object.fromEntries(new URLSearchParams(search));
      } else {
        const body = await readJsonBody(req);
        action = typeof body.action === 'string' ? body.action.trim() : '';
        if (!Object.prototype.hasOwnProperty.call(PARALLEL_ACTION_MAP, action)) {
          throw new ApiError(400, `不支持的并行操作：${action || '(空)'}`, 'PARALLEL_INVALID_INPUT');
        }
        input = body;
      }

      const methodName = PARALLEL_ACTION_MAP[action];
      if (!service || typeof service[methodName] !== 'function') {
        throw new ApiError(500, `并行服务未初始化或缺少方法 ${methodName}。`, 'internal_error');
      }

      const parsedInput = action === 'status' && isStatusGet ? readQuery(input) : { ...input };
      if (action === 'review.aggregate') {
        const subAction = typeof parsedInput.subAction === 'string' ? parsedInput.subAction.trim() : '';
        delete parsedInput.subAction;
        if (subAction) parsedInput.action = subAction;
        else delete parsedInput.action;
      }
      const result = await service[methodName](parsedInput, io);
      if (result && typeof result === 'object' && result.ok === false) {
        const status = classifyError(result.error || result);
        const firstError = result.error || result;
        const nestedError = firstError?.error && typeof firstError.error === 'object'
          ? firstError.error : firstError;
        const code = errorCodeOf(nestedError, status);
        const message = redactSensitiveText(String(nestedError?.message || firstError?.message || '并行操作失败。'));
        const { parallelFix, fix, summary, aggregate, parallelReview, review } = result;
        sendJson(res, status, {
          ok: false,
          error: { code, message },
          ...(parallelFix !== undefined ? { parallelFix } : {}),
          ...(fix !== undefined ? { fix } : {}),
          ...(summary !== undefined ? { summary } : {}),
          ...(parallelReview !== undefined ? { parallelReview } : {}),
          ...(review !== undefined ? { review } : {}),
          ...(aggregate !== undefined ? { aggregate } : {}),
        });
        return;
      }
      sendJson(res, 200, result && typeof result === 'object' ? result : { ok: true, result });
    } catch (error) {
      const status = classifyError(error);
      const code = errorCodeOf(error, status);
      const message = redactSensitiveText(error instanceof ApiError
        ? error.message
        : String(error?.message || error || '并行操作失败。'));
      sendJson(res, status, { ok: false, error: { code, message } });
    }
  };
}

/**
 * Register the parallel control-plane API as an authenticated exact route.
 * Headless compositions can still drive ParallelService directly.
 */
export function registerParallelApiRoute(ctx, service, io = {}) {
  if (!ctx || typeof ctx.inject !== 'function') return;
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => webCtx.webServer.register({
      kind: 'exact',
      path: PARALLEL_API_PATH,
      auth: 'required',
      handler: createParallelApiHandler(service, io),
    }), 'codex-review: parallel control-plane API');
  });
}

export default {
  PARALLEL_API_PATH,
  PARALLEL_API_MAX_BODY_BYTES,
  PARALLEL_ACTION_MAP,
  PARALLEL_ERROR_STATUS,
  createParallelApiHandler,
  registerParallelApiRoute,
};
