import { ReviewService, formatStatus, formatPrStatus } from './review-service.js';
import { CheckFixService } from './check-fix-service.js';
import { DiscussionFixService } from './discussion-fix.js';
import { registerPrApiRoute, registerReviewApiRoute } from './pr-api.js';
import { DEFAULT_PARALLEL_CONFIG } from './parallel-core.js';
import { ParallelService } from './parallel-service.js';
import { createParallelExecutors } from './parallel-executors.js';
import { PARALLEL_ACTION_MAP, registerParallelApiRoute } from './parallel-api.js';
import { redactSensitiveText } from './redact.js';
import { createForgeCompat } from './forge-compat.js';
import os from 'node:os';
import path from 'node:path';
import z from '@deepseek-ai/schemastery';

export const name = 'codex-review';
export const inject = ['tools', 'commands', 'llm', 'forge', 'forge:status', 'forge:actions', 'forge:code', 'forge:review', 'forge:discussion'];

// Exposed on the plugin settings page and used by ConfigEditor to validate
// changes made from the review drawer. Model fields are ordinary (non-secret)
// settings; the drawer never changes the active chat model.
export const Config = z.object({
  enabled: z.boolean().default(true),
  exposeChatControls: z.boolean().default(false),
  exposeParallelControls: z.boolean().default(false),
  engine: z.string().default('auto'),
  targetBranch: z.string().default('main'),
  autoFix: z.boolean().default(false),
  maxRounds: z.number().step(1).min(1).max(10).default(3),
  prAutoFix: z.boolean().default(false),
  prComment: z.boolean().default(true),
  prTestCommand: z.string().default(''),
  blockingSeverities: z.array(z.string()).default(['blocker', 'high']),
  testCommand: z.string().default(''),
  codexPath: z.string().default(''),
  model: z.string().default(''),
  reviewModelSelection: z.object({
    provider: z.string().default(''),
    model: z.string().default(''),
    reasoningEffort: z.string().default(''),
  }).default({ provider: '', model: '', reasoningEffort: '' }),
  allowReviewBypass: z.boolean().default(false),
  allowFixBypass: z.boolean().default(false),
  maxLogLines: z.number().step(1).min(1).default(80),
  parallel: z.object({
    enabled: z.boolean().default(false),
    multiPr: z.boolean().default(false),
    reviewShards: z.boolean().default(false),
    fixUnits: z.boolean().default(false),
    maxWorkers: z.number().step(1).min(1).max(8).default(4),
    maxShardsPerWorker: z.number().step(1).min(1).max(8).default(4),
    maxAutoRetries: z.number().step(1).min(1).max(1).default(1),
    cooldownBaseMs: z.number().step(1).min(1).default(30000),
    hunkSplitMinBytes: z.number().step(1).min(1).default(12000),
    parallelKeepFailedWorktreeDays: z.number().step(1).min(1).default(7),
  }).default({ ...DEFAULT_PARALLEL_CONFIG }),
});

const REPO_PROP = {
  type: 'string',
  description: '可选：目标 Git 仓库路径。默认使用当前会话的工作目录（若在子目录中会自动解析到仓库根目录）。',
};

function sessionRepo(config, args, exec) {
  return args?.repoPath || exec?.agent?.session?.header?.cwd || config.repoPath || process.cwd();
}

function modelSelectionFromAgent(agent) {
  try {
    const selection = agent?.model?.current?.();
    if (!selection?.provider || !selection?.model) return undefined;
    return {
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
    };
  } catch {
    return undefined;
  }
}

function commandResult(kind, text) {
  return { kind, text };
}

function parseCommandArgs(rawInput) {
  const text = String(rawInput || '').trim();
  if (!text) return [];
  const tokens = [];
  let current = '';
  let quote = '';
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

export function apply(ctx, config = {}) {
  const logger = ctx.logger || console;
  const forge = createForgeCompat(ctx.forge);
  const service = new ReviewService({ config, logger, llm: ctx.llm, forge });
  service.attachForge(forge);
  service.checkFix = new CheckFixService(service, { forge, config, logger });
  service.discussionFix = new DiscussionFixService(service);
  const stateRoot = config.stateRoot
    || process.env.CODEX_REVIEW_STATE_DIR
    || path.join(os.homedir(), '.dsh', 'codex-review');
  const parallelExecutors = createParallelExecutors({ service, forge, llm: ctx.llm, config, logger });
  const parallelService = new ParallelService({
    config,
    logger,
    llm: ctx.llm,
    forge,
    stateRoot,
    service,
    checkFix: service.checkFix,
    clock: { now: () => Date.now() },
    redactor: redactSensitiveText,
    reviewContextProvider: parallelExecutors.reviewContextProvider,
    shardEngine: parallelExecutors.shardEngine,
    singleAgentEngine: parallelExecutors.singleAgentEngine,
    spawner: parallelExecutors.spawner,
  });
  // 非阻塞恢复：中断重启后重排 running 项、回收过期锁，不伪造结论、不自动重推。
  Promise.resolve(parallelService.recover()).catch((error) => {
    logger.warn?.(`[codex-review] 并行状态恢复失败：${error?.message || error}`);
  });
  const configIo = {
    getConfigEditor() {
      try {
        return typeof ctx.get === 'function' ? ctx.get('configEditor') : null;
      } catch {
        return null;
      }
    },
    getEntry() {
      return ctx.fiber && ctx.fiber.entry;
    },
  };

  const registerDisposer = (disposer) => {
    if (typeof disposer === 'function') ctx.effect(() => disposer);
  };
  ctx.effect(() => () => service.dispose());
  // The code-review page talks to the same ReviewService through an
  // authenticated, same-origin Host route instead of posting slash commands.
  registerPrApiRoute(ctx, service, configIo);
  registerReviewApiRoute(ctx, service, configIo);
  registerParallelApiRoute(ctx, parallelService, configIo);

  // ---- Model-callable tools -------------------------------------------------
  registerDisposer(ctx.tools.register({
    name: 'codex_review_start',
    description: '启动只读代码审查（后台异步运行）：自动优先使用本机 Codex CLI，未安装 Codex 时改用当前会话的 DSH 模型。审查当前改动并报告阻塞问题；不会自动修改、提交或推送代码。需要修复时由用户在审查面板中显式开启。返回初始状态；之后用 codex_review_status 查询进展。默认审查未提交改动，scope=branch 审查当前分支相对目标分支的全部提交。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        repoPath: REPO_PROP,
        scope: { type: 'string', enum: ['uncommitted', 'branch', 'commit'], description: '审查范围：uncommitted（默认，工作区全部改动）、branch（当前分支相对目标分支的已提交改动，要求工作区干净）、commit（单个提交，仅审查不自动修复）。' },
        targetBranch: { type: 'string', description: '目标分支名，默认 main。也是后续询问用户是否合并的目标分支。' },
        commit: { type: 'string', description: '当 scope=commit 时要审查的提交 SHA 或引用。' },
        maxRounds: { type: 'integer', minimum: 1, maximum: 10, description: '最多自动修复轮次，默认 3。' },
        model: { type: 'string', description: '可选：传给 Codex CLI 的模型名（-m）。留空则使用本机 Codex 配置中的默认模型。使用 DSH 模型回退时忽略此项，改用当前会话已选择的模型。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      const repoPath = sessionRepo(config, args, exec);
      try {
        const snapshot = await service.start({ ...args, repoPath, autoFix: false, modelSelection: modelSelectionFromAgent(exec?.agent) });
        return { text: `${formatStatus(snapshot)}\n\n审查任务已在后台启动。请稍后调用 codex_review_status（可传 waitSeconds 等待最多 30 秒）查看进展；不要在未确认结果前向用户宣称审查已通过。` };
      } catch (error) {
        throw new Error(`无法启动代码审查：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_status',
    description: '查询当前仓库的代码审查进度/结果。返回状态、轮次、实际使用的引擎、摘要、阻塞问题列表、修复提交、日志尾部等。可传 waitSeconds（0-30）等待任务推进。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        repoPath: REPO_PROP,
        waitSeconds: { type: 'number', minimum: 0, maximum: 30, description: '最多等待多少秒让后台任务推进，默认 0。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      const repoPath = sessionRepo(config, args, exec);
      try {
        const snapshot = await service.status(repoPath, { waitSeconds: args?.waitSeconds, signal: exec?.signal });
        return { text: formatStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法读取代码审查状态：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_cancel',
    description: '取消当前仓库正在运行的代码审查任务（会终止 Codex 进程或中断 DSH 模型调用）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { repoPath: REPO_PROP },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      const repoPath = sessionRepo(config, args, exec);
      try {
        const snapshot = await service.cancel(repoPath);
        return { text: formatStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法取消代码审查：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_pr_start',
    description: '在后台发起只读 PR 代码审查：根据 PR/MR 链接，通过 DSH Forge 读取标题、描述和差异，自动优先使用本机 Codex CLI，未安装 Codex 时回退到当前会话的 DSH 模型。模型发起的工具调用始终只读，不会修改、提交或推送代码；需要自动修复时由用户在审查面板中显式开启。结束时在 PR 评论区发布包含结论、问题清单和总结的审查说明；不会合并 PR。返回初始状态；随后用 codex_review_pr_status 查询进展。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'PR/MR 页面链接，例如 https://github.com/owner/repo/pull/123。' },
        model: { type: 'string', description: '可选：传给 Codex CLI 的模型名（-m）。DSH 模型回退时忽略此项，改用当前会话模型。' },
        maxRounds: { type: 'integer', minimum: 1, maximum: 10, description: '可选：自动修复的最大轮次，默认 3。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      try {
        const snapshot = await service.startPr({
          url: args?.url,
          model: args?.model,
          autoFix: false,
          modelSelection: modelSelectionFromAgent(exec?.agent),
          ...(args?.maxRounds !== undefined ? { maxRounds: args.maxRounds } : {}),
        });
        return { text: `${formatPrStatus(snapshot)}\n\nPR 审查任务已在后台启动。请稍后调用 codex_review_pr_status（可传 waitSeconds 等待最多 30 秒）查看进展；不要在未确认结果前向用户宣称审查已通过。` };
      } catch (error) {
        throw new Error(`无法启动 PR 审查：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_pr_status',
    description: '查询指定 PR 的代码审查进度/结果，包括实际引擎、修复轮次、阻塞问题、评论发布状态与日志。可传 waitSeconds（0-30）等待任务推进。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'PR/MR 页面链接。' },
        waitSeconds: { type: 'number', minimum: 0, maximum: 30, description: '最多等待多少秒让后台任务推进，默认 0。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      try {
        const snapshot = await service.statusPr(args?.url, { waitSeconds: args?.waitSeconds, signal: exec?.signal });
        return { text: formatPrStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法读取 PR 审查状态：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_pr_cancel',
    description: '取消指定 PR 正在运行的代码审查任务（会终止 Codex 进程或中断 DSH 模型调用）。已推送的修复提交不会被回滚。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['url'],
      properties: {
        url: { type: 'string', description: 'PR/MR 页面链接。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args) {
      try {
        const snapshot = await service.cancelPr(args?.url);
        return { text: formatPrStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法取消 PR 审查：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_skip',
    description: '审查已通过且存在修复提交、正在等待用户确认是否合并时，记录用户选择“暂不合并”。仅在状态为 awaiting_merge 时可用。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { repoPath: REPO_PROP },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      const repoPath = sessionRepo(config, args, exec);
      try {
        const snapshot = await service.skip(repoPath);
        return { text: formatStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法跳过合并：${error?.message || error}`);
      }
    },
  }));

  registerDisposer(ctx.tools.register({
    name: 'codex_review_merge',
    description: '将审查通过的分支合并到目标分支（默认 main）并推送。仅在状态为 awaiting_merge、用户已明确同意合并后调用；调用时必须传入 confirmed: true。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      required: ['confirmed'],
      properties: {
        repoPath: REPO_PROP,
        confirmed: { type: 'boolean', description: '必须为 true，表示已获得用户对本次合并的明确同意。' },
      },
    },
    output: {
      schema: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
        additionalProperties: false,
      },
      render(_args, value) {
        return [{ type: 'text', text: String(value?.text ?? '') }];
      },
    },
    async execute(args, exec) {
      const repoPath = sessionRepo(config, args, exec);
      try {
        const snapshot = await service.merge(repoPath, { confirmed: args?.confirmed === true });
        return { text: formatStatus(snapshot) };
      } catch (error) {
        throw new Error(`无法合并：${error?.message || error}`);
      }
    },
  }));

  if (config.exposeParallelControls === true) {
    registerDisposer(ctx.tools.register({
      name: 'codex_parallel',
      description: '代码审查并行控制面：按显式动作执行多 PR 外层并行、只读审查分片与聚合、PR 隔离并行修复与集中集成、状态查询与取消。默认关闭，需显式开启 parallel.* 与 exposeParallelControls；不执行自动合并、不使用 force push、不写 stale 并行状态。',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: Object.keys(PARALLEL_ACTION_MAP),
            description: '并行控制动作：batch.plan / review.plan / review.runShard / review.aggregate / fix.plan / fix.runUnit / fix.integrate / fix.retryFailedUnits / status / cancel。',
          },
          payload: {
            type: 'object',
            description: '动作参数对象，例如 { batchId, prRefs } 或 { reviewId, shardId, findings }；最终以 { action, ...payload } 调用 ParallelService。',
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          properties: { text: { type: 'string' } },
          required: ['text'],
          additionalProperties: false,
        },
        render(_args, value) {
          return [{ type: 'text', text: String(value?.text ?? '') }];
        },
      },
      async execute(args) {
        const action = String(args?.action || '').trim();
        const methodName = PARALLEL_ACTION_MAP[action];
        if (!methodName || typeof parallelService[methodName] !== 'function') {
          return { text: JSON.stringify({ ok: false, error: { code: 'PARALLEL_INVALID_INPUT', message: `不支持的并行动作：${action || '(空)'}` } }) };
        }
        // 显式工具动作在对应子开关关闭时统一返回 PARALLEL_DISABLED（不触及持久化）。
        const subSwitch = {
          'batch.plan': 'isEnabled',
          'review.plan': 'isReviewEnabled',
          'review.runShard': 'isReviewEnabled',
          'review.aggregate': 'isReviewEnabled',
          'fix.plan': 'isFixEnabled',
          'fix.runUnit': 'isFixEnabled',
          'fix.integrate': 'isFixEnabled',
          'fix.retryFailedUnits': 'isFixEnabled',
        }[action];
        if (subSwitch && typeof parallelService[subSwitch] === 'function' && !parallelService[subSwitch]()) {
          return { text: JSON.stringify({ ok: false, error: { code: 'PARALLEL_DISABLED', message: '并行能力未启用，需显式开启 parallel.enabled 与对应子开关' } }) };
        }
        const payload = args?.payload && typeof args.payload === 'object' && !Array.isArray(args.payload)
          ? args.payload : {};
        const input = action === 'review.aggregate'
          ? { ...payload, action: payload.action || 'aggregate' }
          : { ...payload, action };
        try {
          const result = await parallelService[methodName](input);
          return { text: redactSensitiveText(JSON.stringify(result)) };
        } catch (error) {
          return { text: redactSensitiveText(JSON.stringify({
            ok: false,
            error: { code: 'PARALLEL_INTEGRATION_FAILED', message: String(error?.message || error || '并行操作失败') },
          })) };
        }
      },
    }));
  }

  // Chat-visible tools/commands are opt-in. By default the review panel talks
  // to the authenticated Host API above, so Git errors and status polls never
  // appear in the normal conversation transcript.
  if (config.exposeChatControls !== true) return;

  // ---- Human slash command --------------------------------------------------
  registerDisposer(ctx.commands.register({
    name: 'codex-review',
    description: '代码审查：/codex-review start | status | cancel | skip | merge | pr <PR链接> | pr-status | pr-cancel | help',
    input: { hint: 'start | status | cancel | skip | merge | pr <PR链接> | help' },
    async handler({ agent, rawInput }) {
      const defaultRepoPath = agent?.session?.header?.cwd || config.repoPath || process.cwd();
      const rawTokens = parseCommandArgs(rawInput);
      const tokens = [];
      let repoOverride = '';
      for (let i = 0; i < rawTokens.length; i += 1) {
        const token = rawTokens[i];
        if (token === '--repo') {
          repoOverride = rawTokens[i + 1] || '';
          i += 1;
        } else if (token.startsWith('--repo=')) {
          repoOverride = token.slice('--repo='.length);
        } else {
          tokens.push(token);
        }
      }
      const repoPath = repoOverride || defaultRepoPath;
      const action = (tokens[0] || 'status').toLowerCase();
      try {
        if (action === 'help') {
          return commandResult('success', [
            '代码审查用法：',
            '/codex-review start [uncommitted|branch] [目标分支]   启动审查（默认 uncommitted + main）',
            '/codex-review start commit <sha>                      只审查某个提交',
            '/codex-review status [waitSeconds]                    查看进度与结果',
            '/codex-review cancel                                  取消运行中的任务',
            '/codex-review skip                                    审查通过后暂不合并',
            '/codex-review merge                                   确认将审查通过的分支合并到目标分支并推送',
            '/codex-review pr <PR链接>                              审查远程 PR；默认自动修复并发布审查说明（Codex 优先，否则用当前 DSH 模型）',
            '/codex-review pr-status <PR链接> [waitSeconds]        查看 PR 审查进度与结果',
            '/codex-review pr-cancel <PR链接>                      取消运行中的 PR 审查',
            '/codex-review <子命令> --repo "<路径>"                 指定其他 Git 仓库（留空则使用当前会话目录）',
            '/codex-review help                                    显示本帮助',
            '也可以在对话中让模型调用 codex_review_start / codex_review_status / codex_review_pr_start 等工具。',
          ].join('\n'));
        }
        if (action === 'pr') {
          const url = tokens[1] || '';
          if (!url) return commandResult('error', '用法：/codex-review pr <PR链接>');
          const snapshot = await service.startPr({ url, modelSelection: modelSelectionFromAgent(agent) });
          return commandResult('success', `${formatPrStatus(snapshot)}\n\nPR 审查任务已在后台启动。${snapshot.autoFix ? '发现阻塞问题时会自动修复并推送修复提交到 PR 源分支；' : '当前为只读审查；'}结束时会在 PR 评论区发布审查说明，不会合并 PR。`);
        }
        if (action === 'pr-status') {
          const url = tokens[1] || '';
          if (!url) return commandResult('error', '用法：/codex-review pr-status <PR链接> [waitSeconds]');
          const waitSeconds = Math.min(30, Math.max(0, Number(tokens[2]) || 0));
          const snapshot = await service.statusPr(url, { waitSeconds });
          return commandResult('success', formatPrStatus(snapshot));
        }
        if (action === 'pr-state') {
          // 供插件 PR 审查浮层读取结构化状态；普通用户请使用 pr-status。
          const url = tokens[1] || '';
          if (!url) return commandResult('error', '用法：/codex-review pr-state <PR链接>');
          const snapshot = await service.statusPr(url);
          return commandResult('success', JSON.stringify(snapshot));
        }
        if (action === 'pr-cancel') {
          const url = tokens[1] || '';
          if (!url) return commandResult('error', '用法：/codex-review pr-cancel <PR链接>');
          const snapshot = await service.cancelPr(url);
          return commandResult('success', formatPrStatus(snapshot));
        }
        if (action === 'start') {
          const args = { repoPath };
          let idx = 1;
          const scopeToken = (tokens[idx] || '').toLowerCase();
          if (['uncommitted', 'branch', 'commit'].includes(scopeToken)) {
            args.scope = scopeToken;
            idx += 1;
          }
          if (args.scope === 'commit') {
            if (!tokens[idx]) return commandResult('error', '用法：/codex-review start commit <sha>');
            args.commit = tokens[idx];
            idx += 1;
          }
          if (tokens[idx] && !tokens[idx].startsWith('-')) {
            args.targetBranch = tokens[idx];
          }
          const snapshot = await service.start({ ...args, modelSelection: modelSelectionFromAgent(agent) });
          return commandResult('success', `${formatStatus(snapshot)}\n\n审查任务已在后台启动，稍后用 /codex-review status 查看进展。`);
        }
        if (action === 'status') {
          const waitSeconds = Math.min(30, Math.max(0, Number(tokens[1]) || 0));
          const snapshot = await service.status(repoPath, { waitSeconds });
          return commandResult('success', formatStatus(snapshot));
        }
        if (action === 'state') {
          // 供插件面板读取结构化状态；普通用户请使用 status。
          const snapshot = await service.status(repoPath);
          return commandResult('success', JSON.stringify(snapshot));
        }
        if (action === 'cancel') {
          const snapshot = await service.cancel(repoPath);
          return commandResult('success', formatStatus(snapshot));
        }
        if (action === 'skip') {
          const snapshot = await service.skip(repoPath);
          return commandResult('success', formatStatus(snapshot));
        }
        if (action === 'merge') {
          const snapshot = await service.merge(repoPath, { confirmed: true });
          return commandResult('success', formatStatus(snapshot));
        }
        return commandResult('error', `未知子命令 “${action}”。输入 /codex-review help 查看用法。`);
      } catch (error) {
        return commandResult('error', `[代码审查] ${error?.message || error}`);
      }
    },
  }));
}
