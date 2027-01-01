/**
 * codex-review 并行控制面服务层：基础层（持久化/锁/调度器）+ L1 多 PR 外层并行（FR-27）。
 *
 * 设计依据：codex-review/docs/审查并行化方案设计.md §5–§6、§9–§10、§12。
 * 纯计算与公式全部复用 ./parallel-core.js；本模块负责有 I/O 的编排，不直接调用星阵、
 * 不新增跨插件 RPC、不自动合并、不写 stale 并行状态。
 *
 * 所有外部资源通过构造函数注入：config / store / git / engine / clock / logger /
 * redactor / ledger / spawner / scheduler / locks；时间统一来自 clock.now()（毫秒）。
 * 统一返回 { ok:true, ... } 或 { ok:false, error:{ code, message, ... } }。
 */

import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { redactSensitiveText } from './redact.js';
import {
  GLOBAL_MAX,
  RECOVER_SUCCESS_STREAK,
  DEFAULT_BLOCKING_SEVERITIES,
  normalizeParallelConfig,
  isShardEligible,
  planShards,
  validatePlanCoverage,
  aggregateReview,
  computeReviewStatus,
  groupFixUnits,
  assertUnitsDisjoint,
  checkUnitWriteBoundary,
  isValidFixPath,
  computeFixStatus,
  computeBatchStatus,
  nextCooldownUntil,
  degradeConcurrency,
  recoverConcurrency,
  makeIdempotencyKeys,
} from './parallel-core.js';

const TERMINAL_BATCH_STATUSES = new Set(['completed', 'partial', 'failed', 'cancelled']);
const TERMINAL_REVIEW_STATUSES = new Set(['completed', 'partial', 'failed', 'cancelled']);
const TERMINAL_FIX_STATUSES = new Set(['completed', 'partial', 'failed', 'cancelled']);
function parallelRecordKind(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) || obj.kind === 'lock') return null;
  if (obj.batchId && !obj.reviewId && !obj.fixRunId) return 'batch';
  if (obj.reviewId && !obj.batchId && !obj.fixRunId) return 'review';
  if (obj.fixRunId && !obj.batchId && !obj.reviewId) return 'fix';
  if (Array.isArray(obj.units) && !Array.isArray(obj.items) && !Array.isArray(obj.shards)) return 'fix';
  if (Array.isArray(obj.shards) && !Array.isArray(obj.items)) return 'review';
  if (Array.isArray(obj.items)) return 'batch';
  return null;
}
const FIX_UNIT_STATUSES = new Set(['queued', 'running', 'completed', 'failed', 'cancelled']);
const FIX_INTEGRATION_STATUSES = new Set([
  'pending', 'applying', 'applied', 'conflict', 'test_failed', 'committed',
  'pushed', 'push_failed', 'reviewing', 'reviewed', 'failed', 'cancelled',
]);
const SHARD_STATUSES = new Set(['queued', 'running', 'completed', 'failed', 'cancelled']);
const REVIEW_ELIGIBLE_RULE = Object.freeze({ minChangedFiles: 12, minDiffBytes: 40000 });
const ACTIVE_ITEM_STATUSES = new Set(['queued', 'running', 'cooldown']);
const MAX_ROUNDS_BUDGET = 10;
const DEFAULT_LOCK_TTL_MS = 10 * 60 * 1000;
const STATE_FILE_RE = /^[a-zA-Z0-9._:-]+$/;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ok(extra = {}) {
  return { ok: true, ...extra };
}

function fail(code, message, extra = {}) {
  return {
    ok: false,
    error: { code, message: String(message ?? code), ...extra },
  };
}

/** 失败时保留顶层 parallelReview / review 与 aggregate 摘要，便于调用方读取终态。 */
function failWithReview(code, message, review, extra = {}) {
  return {
    ok: false,
    parallelReview: review,
    review,
    aggregate: review?.aggregate,
    error: { code, message: String(message ?? code), ...extra },
  };
}

/** 失败时保留顶层 parallelFix / fix 与 summary 摘要，便于调用方读取终态。 */
function failWithFix(code, message, fix, extra = {}) {
  return {
    ok: false,
    parallelFix: fix,
    fix,
    summary: fix && typeof fix === 'object' && Array.isArray(fix.units) ? {
      fixRunId: fix.fixRunId,
      status: fix.status,
      integrationStatus: fix.integration?.status,
      pushed: fix.integration?.pushed === true,
      pushAttempts: fix.integration?.pushAttempts ?? 0,
      pushWindow: fix.integration?.pushWindow ?? 1,
      resolvedFindingIds: [...(fix.integration?.resolvedFindingIds || [])],
    } : undefined,
    error: { code, message: String(message ?? code), ...extra },
  };
}

/** 保留顶层聚合摘要（不完整时 verdict='incomplete'），同时返回统一错误体。 */
function failWithAggregate(code, message, aggregate, extra = {}) {
  return {
    ok: false,
    aggregate,
    error: { code, message: String(message ?? code), aggregate, ...extra },
  };
}

function randomId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
}

function safeString(value) {
  return String(value ?? '').trim();
}

function byteCompare(a, b) {
  return Buffer.compare(Buffer.from(String(a), 'utf8'), Buffer.from(String(b), 'utf8'));
}

/** 规范化 PR 引用：owner/repo#number 或规范化 URL 的确定性键（仅用于去重/锁）。 */
export function normalizePrRef(value) {
  const raw = safeString(value);
  if (!raw) return '';
  const short = raw.match(/^([\w.-]+)\/([\w.-]+)#(\d+)$/);
  if (short) return `${short[1].toLowerCase()}/${short[2].toLowerCase()}#${Number(short[3])}`;
  const url = raw.match(/^(?:https?:\/\/)?[^/\s]+\/([\w.-]+)\/([\w.-]+)\/(?:pull|merge_requests)\/(\d+)(?:[/?#].*)?$/i);
  if (url) return `${url[1].toLowerCase()}/${url[2].toLowerCase()}#${Number(url[3])}`;
  return raw.toLowerCase();
}

function isRateLimitedError(error) {
  if (!error) return false;
  const code = safeString(error.code ?? error.error?.code).toLowerCase();
  if (['429', 'rate_limited', 'rate-limited', 'ratelimited', 'PARALLEL_RATE_LIMITED'.toLowerCase()].includes(code)) {
    return true;
  }
  const status = Number(error.status ?? error.statusCode ?? error.httpStatus ?? error.response?.status);
  if (status === 429) return true;
  const text = safeString(error.message ?? error.error?.message ?? error).toLowerCase();
  return /\b429\b|rate[ _-]?limit|too many requests|usage limit|quota exceeded/.test(text);
}

function isDriftError(error) {
  if (!error) return false;
  const code = safeString(error.code ?? error.error?.code);
  if (code === 'PARALLEL_SNAPSHOT_DRIFT') return true;
  return /snapshot[ _-]?drift|head[ _-]?sha.*(changed|mismatch|漂移)|head 漂移|快照漂移/i.test(
    safeString(error.message ?? error.error?.message ?? error),
  );
}

function isTimeoutError(error) {
  if (!error) return false;
  const code = safeString(error.code ?? error.error?.code).toLowerCase();
  if (['timeout', 'timed_out', 'etimeout', 'abort_timeout'].includes(code)) return true;
  return /timed out|timeout|超时/i.test(safeString(error.message ?? error.error?.message ?? error));
}

function defaultClock() {
  return { now: () => Date.now() };
}

/**
 * 持久化存储。目录 `<stateRoot>/parallel`，原子写（临时文件 + rename，0o600），
 * 无第三方依赖。当外部注入 store 时由外部实现 load/save/listNonTerminal。
 */
export class ParallelStore {
  constructor({ stateRoot } = {}) {
    if (!safeString(stateRoot)) throw new Error('ParallelStore requires stateRoot');
    this.stateRoot = String(stateRoot);
    this.dir = path.join(this.stateRoot, 'parallel');
    this._cache = new Map(); // id -> { mtimeMs, size, record }
  }

  filePath(id) {
    const key = safeString(id);
    if (!STATE_FILE_RE.test(key) || key === '.' || key === '..') {
      throw new Error(`Invalid parallel state id: ${String(id)}`);
    }
    return path.join(this.dir, `${key}.json`);
  }

  async save(obj) {
    if (!isPlainObject(obj)) throw new Error('ParallelStore.save requires an object');
    const id = safeString(obj.batchId ?? obj.reviewId ?? obj.fixRunId ?? obj.id);
    if (!id) throw new Error('ParallelStore.save requires an id');
    const target = this.filePath(id);
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    const tmp = `${target}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      await fs.writeFile(tmp, JSON.stringify(obj, null, 2), { encoding: 'utf8', mode: 0o600 });
      await fs.chmod(tmp, 0o600).catch(() => {});
      await fs.rename(tmp, target);
    } catch (error) {
      await fs.unlink(tmp).catch(() => {});
      throw error;
    }
    this._cache.delete(id);
    return obj;
  }

  async load(id) {
    let stat;
    try {
      const file = this.filePath(id);
      stat = await fs.stat(file);
      const cached = this._cache.get(id);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return { ...cached.record };
      }
      const raw = await fs.readFile(file, 'utf8');
      const data = JSON.parse(raw);
      if (!isPlainObject(data)) return null;
      this._cache.set(id, { mtimeMs: stat.mtimeMs, size: stat.size, record: data });
      return { ...data };
    } catch {
      this._cache.delete(id);
      return null;
    }
  }

  async listNonTerminal() {
    let entries;
    try {
      entries = await fs.readdir(this.dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const ids = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -5));
    const loaded = await Promise.all(ids.map((id) => this.load(id).catch(() => null)));
    const out = [];
    for (const data of loaded) {
      if (!data || data.kind === 'lock' || data.released === true || typeof data.status !== 'string') continue;
      const kind = parallelRecordKind(data);
      if (!kind) continue;
      if (!TERMINAL_BATCH_STATUSES.has(data.status)) out.push(data);
    }
    return out.sort((a, b) => {
      const byCreated = byteCompare(a.createdAt ?? '', b.createdAt ?? '');
      return byCreated !== 0 ? byCreated : byteCompare(a.batchId ?? a.id ?? '', b.batchId ?? b.id ?? '');
    });
  }

  /** 面板快照补充：从磁盘读取最近终态记录（每类最多 limitPerKind 条，按完成/更新时间倒序）。 */
  async listRecent(limitPerKind = 3) {
    let entries;
    try {
      entries = await fs.readdir(this.dir, { withFileTypes: true });
    } catch {
      return { batches: [], reviews: [], fixes: [] };
    }
    const buckets = { batch: [], review: [], fix: [] };
    const ids = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -5));
    const loaded = await Promise.all(ids.map((id) => this.load(id).catch(() => null)));
    for (const data of loaded) {
      if (!data || data.released === true || typeof data.status !== 'string') continue;
      const kind = parallelRecordKind(data);
      if (!kind) continue;
      buckets[kind].push(data);
    }
    const ts = (r) => Number(r.finishedAtMs || r.updatedAtMs || r.createdAtMs || Date.parse(r.finishedAt || r.updatedAt || r.createdAt || '') || 0);
    const sortDesc = (a, b) => ts(b) - ts(a)
      || byteCompare(String(b.batchId || b.reviewId || b.fixRunId || ''), String(a.batchId || a.reviewId || a.fixRunId || ''));
    const cap = Math.max(0, Number(limitPerKind) || 0);
    const pickTerminal = (list) => list.filter((r) => TERMINAL_BATCH_STATUSES.has(r.status)).sort(sortDesc).slice(0, cap);
    return {
      batches: pickTerminal(buckets.batch),
      reviews: pickTerminal(buckets.review),
      fixes: pickTerminal(buckets.fix),
    };
  }

  /** 锁记录存储：与批次状态同目录，以 kind:'lock' 区分，不进入 listNonTerminal。 */
  async remove(id) {
    await fs.unlink(this.filePath(id)).catch(() => {});
    this._cache.delete(id);
  }

  async listLocks() {
    let entries;
    try {
      entries = await fs.readdir(this.dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const locks = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.startsWith('lock-') || !entry.name.endsWith('.json')) continue;
      const data = await this.load(entry.name.slice(0, -5)).catch(() => null);
      if (data && data.kind === 'lock' && data.released !== true) locks.push(data);
    }
    return locks;
  }
}

/**
 * 内存 + 持久化锁管理器。相同 (key, runId) 幂等成功；其他 runId 冲突返回
 * { ok:false, error:{ code:'PARALLEL_LOCKED', ... }, httpStatus:409 }。
 * 过期锁由 recover(now) 回收（仅在租约过期时释放）。
 */
export class ParallelLockManager {
  constructor({ store, clock = defaultClock(), ttlMs = DEFAULT_LOCK_TTL_MS } = {}) {
    this.store = store || new ParallelStore({ stateRoot: process.env.CODEX_REVIEW_STATE_DIR || path.join(process.cwd(), '.codex-review') });
    this.clock = clock;
    this.ttlMs = Number(ttlMs) > 0 ? Number(ttlMs) : DEFAULT_LOCK_TTL_MS;
    this.memory = new Map();
    this.loaded = false;
  }

  keyFile(key) {
    const hashKey = safeString(key).replace(/[^a-zA-Z0-9._:-]/g, '_').slice(0, 160);
    return `lock-${hashKey}`;
  }

  async ensureLoaded() {
    if (this.loaded) return;
    let locks = [];
    if (typeof this.store?.listLocks === 'function') {
      locks = await this.store.listLocks();
    } else if (typeof this.store?.listNonTerminal === 'function') {
      locks = (await this.store.listNonTerminal()).filter((e) => e && e.kind === 'lock' && !e.released);
    }
    for (const entry of (Array.isArray(locks) ? locks : [])) {
      if (entry && safeString(entry.key) && safeString(entry.runId)) {
        this.memory.set(String(entry.key), {
          key: String(entry.key),
          runId: String(entry.runId),
          expiresAt: Number(entry.expiresAt) || 0,
          acquiredAt: Number(entry.acquiredAt) || 0,
        });
      }
    }
    this.loaded = true;
  }

  async acquire(key, runId, options = {}) {
    const lockKey = safeString(key);
    const owner = safeString(runId);
    if (!lockKey || !owner) return fail('PARALLEL_LOCKED', 'lock key and runId are required', { httpStatus: 409 });
    await this.ensureLoaded();
    const now = Number(options.now ?? this.clock.now());
    const existing = this.memory.get(lockKey);
    if (existing && existing.runId !== owner && Number(existing.expiresAt) > now) {
      return fail('PARALLEL_LOCKED', `lock ${lockKey} is held by ${existing.runId}`, {
        httpStatus: 409,
        holder: existing.runId,
        expiresAt: existing.expiresAt,
      });
    }
    const record = {
      key: lockKey,
      runId: owner,
      acquiredAt: existing?.runId === owner ? existing.acquiredAt : now,
      expiresAt: now + (Number(options.ttlMs) > 0 ? Number(options.ttlMs) : this.ttlMs),
    };
    this.memory.set(lockKey, record);
    await this.store.save({ id: this.keyFile(lockKey), kind: 'lock', ...record }).catch(() => {});
    return ok({ lock: { ...record } });
  }

  async release(key, runId) {
    const lockKey = safeString(key);
    const owner = safeString(runId);
    await this.ensureLoaded();
    const existing = this.memory.get(lockKey);
    if (!existing) return ok({ released: false });
    if (owner && existing.runId !== owner) {
      return fail('PARALLEL_LOCKED', `lock ${lockKey} is held by ${existing.runId}`, {
        httpStatus: 409,
        holder: existing.runId,
      });
    }
    this.memory.delete(lockKey);
    if (typeof this.store?.remove === 'function') {
      await this.store.remove(this.keyFile(lockKey)).catch(() => {});
    } else if (typeof this.store?.save === 'function') {
      await this.store.save({ id: this.keyFile(lockKey), kind: 'lock', released: true, releasedAt: this.clock.now() }).catch(() => {});
    }
    return ok({ released: true });
  }

  async recover(now = this.clock.now()) {
    await this.ensureLoaded();
    const released = [];
    for (const [key, record] of [...this.memory.entries()]) {
      if (Number(record.expiresAt) <= now) {
        await this.release(key, record.runId);
        released.push(key);
      }
    }
    return ok({ released });
  }
}

/**
 * 单一全局并行信号量 + 确定顺序队列（设计 §5.4、§10.1–§10.2）。
 * 有效并发 = min(clamp(maxWorkers,1,8), dshAvailable)；429 降并发、连续成功恢复；
 * 冷却到期对象进入单一重试通道，避免重试风暴。
 */
export class ParallelScheduler {
  constructor({ clock = defaultClock(), max = GLOBAL_MAX, dshAvailable = GLOBAL_MAX } = {}) {
    this.clock = clock;
    this.max = Math.max(1, Math.min(GLOBAL_MAX, Number(max) || GLOBAL_MAX));
    this.dshAvailable = Math.max(1, Math.min(this.max, Number(dshAvailable) || this.max));
    this.configuredMax = this.max;
    this.degraded = false;
    this.effective = Math.min(this.max, this.dshAvailable);
    this.successStreak = 0;
    this.active = new Map(); // key -> task
    this.queue = []; // { key, order, createdAt, run }
    this.cooldown = new Map(); // key -> until (ms)
    this.retryDispatched = new Set(); // 单一重试通道：每个冷却项本窗口仅派发一次
    this.slots = new Set(); // workerIndex 0..effective-1
    this.retryChannelBusy = false;
    this.epoch = 0;
    this.orderSeq = 0;
  }

  setConfiguredMax(maxWorkers, dshAvailable = this.dshAvailable) {
    this.configuredMax = Math.max(1, Math.min(GLOBAL_MAX, Number(maxWorkers) || DEFAULT_PARALLEL_CONFIG.maxWorkers));
    this.dshAvailable = Math.max(1, Math.min(GLOBAL_MAX, Number(dshAvailable) || GLOBAL_MAX));
    if (!this.degraded) this.effective = Math.min(this.configuredMax, this.dshAvailable);
    else this.effective = Math.min(degradeConcurrency(this.effective, this.configuredMax), this.configuredMax, this.dshAvailable);
    return this.effective;
  }

  acquireSlot() {
    const limit = this.getEffectiveConcurrency();
    for (let i = 0; i < limit; i += 1) {
      if (!this.slots.has(i)) {
        this.slots.add(i);
        return i;
      }
    }
    for (const used of [...this.slots].sort((a, b) => a - b)) {
      if (used >= limit) {
        this.slots.delete(used);
        return used;
      }
    }
    return 0;
  }

  releaseSlot(index) {
    if (Number.isInteger(index) && index >= 0) this.slots.delete(index);
  }

  getEffectiveConcurrency() {
    return Math.max(1, Math.min(this.effective, this.configuredMax, this.dshAvailable, GLOBAL_MAX));
  }

  snapshot() {
    return {
      active: this.active.size,
      effectiveConcurrency: this.getEffectiveConcurrency(),
      configuredMax: this.configuredMax,
      dshAvailable: this.dshAvailable,
      degraded: this.degraded,
      successStreak: this.successStreak,
      queued: this.queue.length,
      cooling: this.cooldown.size,
      slots: this.slots.size,
    };
  }

  /** 入队确定顺序：createdAt 升序、seq 升序；同键重复入队返回 existing。 */
  enqueue({ key, createdAt = this.clock.now(), run }) {
    const id = safeString(key);
    if (!id) return fail('PARALLEL_LOCKED', 'scheduler key is required');
    if (this.active.has(id)) return ok({ status: 'running', key: id });
    const existing = this.queue.find((item) => item.key === id);
    if (existing) return ok({ status: 'queued', key: id });
    this.queue.push({ key: id, createdAt: Number(createdAt) || 0, seq: this.orderSeq++, run });
    this.sortQueue();
    this.pump();
    return ok({ status: this.active.has(id) ? 'running' : 'queued', key: id });
  }

  sortQueue() {
    this.queue.sort((a, b) => {
      const byTime = a.createdAt - b.createdAt;
      return byTime !== 0 ? byTime : a.seq - b.seq;
    });
  }

  cancel(key) {
    const id = safeString(key);
    this.queue = this.queue.filter((item) => item.key !== id);
    this.cooldown.delete(id);
    this.retryDispatched.delete(id);
    const active = this.active.get(id);
    if (active) {
      this.active.delete(id);
      try { active.cancel?.(); } catch { /* ignore */ }
    }
    this.pump();
  }

  /** 429 冷却：释放槽位、降并发、记录冷却截止；冷却期内跳过。 */
  setCooldown(key, cooldownUntil) {
    const id = safeString(key);
    this.cooldown.set(id, Number(cooldownUntil) || 0);
    if (this.active.has(id)) {
      const active = this.active.get(id);
      this.active.delete(id);
      try { active.cancel?.(); } catch { /* ignore */ }
    }
    this.retryDispatched = new Set();
    this.degraded = true;
    this.successStreak = 0;
    this.effective = Math.max(1, Math.min(
      degradeConcurrency(this.getEffectiveConcurrency(), this.configuredMax),
      this.dshAvailable,
    ));
    this.pump();
    return { cooldownUntil: Number(cooldownUntil) || 0, effectiveConcurrency: this.getEffectiveConcurrency() };
  }

  clearCooldown(key) {
    this.cooldown.delete(safeString(key));
    this.retryDispatched.delete(safeString(key));
  }

  /** 成功补位并累计连续成功；达到阈值逐级恢复并发。 */
  onSuccess() {
    this.activeSuccesses = (this.activeSuccesses || 0) + 1;
    const ceiling = Math.min(this.configuredMax, this.dshAvailable);
    if (this.degraded) this.successStreak += 1;
    else this.successStreak = 0;
    if (this.effective < ceiling) {
      this.effective = recoverConcurrency({
        effective: this.effective,
        max: ceiling,
        successStreak: this.successStreak,
        threshold: RECOVER_SUCCESS_STREAK,
      });
      if (this.effective >= ceiling) this.degraded = false;
    } else {
      this.degraded = false;
    }
    this.pump();
  }

  onFailure() {
    this.successStreak = 0;
    this.pump();
  }

  /** 尝试补位：先填确定顺序队列，再在单一重试通道中取一个冷却到期项。 */
  pump() {
    if (this.pumping) return;
    this.pumping = true;
    const now = Number(this.clock.now());
    const limit = this.getEffectiveConcurrency();
    while (this.active.size < limit && this.queue.length > 0) {
      const item = this.queue.shift();
      if (this.active.has(item.key)) continue;
      this.start(item, now);
    }
    if (this.active.size >= limit || this.retryChannelBusy) {
      this.pumping = false;
      return;
    }
    let due = null;
    for (const [key, until] of [...this.cooldown.entries()].sort((a, b) => a[1] - b[1] || byteCompare(a[0], b[0]))) {
      if (now >= until && !this.retryDispatched.has(key)) { due = key; break; }
    }
    if (due === null) {
      this.pumping = false;
      return;
    }
    const idx = this.queue.findIndex((item) => item.key === due);
    if (idx < 0) {
      this.cooldown.delete(due);
      this.retryDispatched.delete(due);
      this.pumping = false;
      return;
    }
    const item = this.queue.splice(idx, 1)[0];
    this.retryChannelBusy = true;
    this.retryDispatched.add(due);
    this.start({ ...item, retry: true }, now);
    this.retryChannelBusy = false;
    this.pumping = false;
  }

  start(item, now) {
    const epoch = this.epoch;
    const controller = { cancelled: false, cancel() { this.cancelled = true; } };
    const entry = { key: item.key, controller, epoch };
    this.active.set(item.key, entry);
    let result;
    try {
      result = item.run?.({ key: item.key, signal: controller, now, retry: item.retry === true });
    } catch (error) {
      this.active.delete(item.key);
      if (item.retry !== true) this.onFailure();
      return Promise.reject(error);
    }
    return Promise.resolve(result).then(
      (value) => {
        if (this.active.get(item.key) === entry && this.epoch === epoch) {
          this.active.delete(item.key);
          if (item.retry !== true) this.onSuccess();
        }
        return value;
      },
      (error) => {
        if (this.active.get(item.key) === entry && this.epoch === epoch) {
          this.active.delete(item.key);
          if (item.retry !== true) this.onFailure();
        }
        throw error;
      },
    );
  }

  /** 中断恢复：清空内存队列与槽位，保留冷却截止与并发降级状态。 */
  resetInFlight() {
    this.epoch += 1;
    this.active.clear();
    this.slots.clear();
    this.queue = [];
    this.retryDispatched.clear();
    this.retryChannelBusy = false;
    this.successStreak = 0;
    this.activeSuccesses = 0;
  }
}

/**
 * L1 多 PR 外层并行服务（设计 §6、§9.2、§10、§12）。
 *
 * 注入接口（全部可选，缺省使用安全默认）：
 * - config: 插件配置（parallel.* 唯一真源）
 * - store: { load(id), save(obj), listNonTerminal(), remove?(id) }
 * - clock: { now() }（毫秒）
 * - logger: { info?, warn?, error? } 或 emit/emitEvent 审计钩子
 * - redactor: (text) => string 或 { redactSensitiveText?, sanitizeLogText? }
 * - git: { headSha?(prRef), checkSnapshot?(prRef, snapshot), fetchHead?(prRef) }
 * - engine: { startPr?(args), cancelPr?(prRef) }（ReviewService 兼容入口）
 * - spawner: async ({ batchId, item, prRef, autoFix, attempt, cancel }) => result
 * - ledger: { snapshot?(batch), record?(event) }
 * - scheduler: 兼容 ParallelScheduler 实例
 * - locks: 兼容 ParallelLockManager 实例
 * - dshAvailable: DSH 并发上限（默认 8）
 */
export class ParallelService {
  constructor(options = {}) {
    this.config = normalizeParallelConfig(options.config || {});
    this.clock = options.clock || defaultClock();
    this.store = options.store || new ParallelStore({
      stateRoot: options.stateRoot || process.env.CODEX_REVIEW_STATE_DIR || path.join(process.cwd(), '.codex-review'),
    });
    this.git = options.git || null;
    this.engine = options.engine || null;
    this.spawner = options.spawner || null;
    this.logger = options.logger || null;
    this.redactor = options.redactor || redactSensitiveText;
    this.ledger = options.ledger || null;
    this.dshAvailable = Math.max(1, Math.min(GLOBAL_MAX, Number(options.dshAvailable) || GLOBAL_MAX));
    this.scheduler = options.scheduler || new ParallelScheduler({
      clock: this.clock,
      max: this.config.maxWorkers,
      dshAvailable: this.dshAvailable,
    });
    this.locks = options.locks || new ParallelLockManager({ store: this.store, clock: this.clock });
    this.batches = new Map();
    this.reviews = new Map();
    this.fixes = new Map();
    this.idempotency = new Map(); // batchKey -> batchId
    this.reviewIdempotency = new Map(); // reviewKey -> reviewId
    this.fixIdempotency = new Map(); // fixKey -> fixRunId
    this.running = new Map(); // itemKey -> { controller, promise, epoch }
    this.shardEngine = options.shardEngine || null;
    this.singleAgentEngine = options.singleAgentEngine || null;
    this.unitEngine = options.unitEngine || null;
    this.integrationEngine = options.integrationEngine || null;
    this.reviewContextProvider = options.reviewContextProvider || null;
    this.service = options.service || null;
    this.blockingSeverities = Array.isArray(options.blockingSeverities)
      ? options.blockingSeverities : [...DEFAULT_BLOCKING_SEVERITIES];
    this.epoch = 0;
    if (typeof this.scheduler.setConfiguredMax === 'function') {
      this.scheduler.setConfiguredMax(this.config.maxWorkers, this.dshAvailable);
    }
  }

  now() {
    const value = Number(this.clock.now());
    return Number.isFinite(value) ? value : Date.now();
  }

  iso(now = this.now()) {
    return new Date(now).toISOString();
  }

  redact(text) {
    try {
      if (typeof this.redactor === 'function') return String(this.redactor(text));
      if (typeof this.redactor?.sanitizeLogText === 'function') return String(this.redactor.sanitizeLogText(text));
      if (typeof this.redactor?.redactSensitiveText === 'function') return String(this.redactor.redactSensitiveText(text));
      return redactSensitiveText(text);
    } catch {
      return redactSensitiveText(text);
    }
  }

  /** 审计事件 emit + 脱敏；同时写入 logger / ledger（若注入）。 */
  emit(event, data = {}) {
    const payload = { ...data, ts: this.iso() };
    for (const [key, value] of Object.entries(payload)) {
      if (typeof value === 'string') payload[key] = this.redact(value);
      else if (Array.isArray(value)) payload[key] = value.map((v) => (typeof v === 'string' ? this.redact(v) : v));
    }
    const line = { event, ...payload };
    try {
      if (typeof this.logger?.emit === 'function') this.logger.emit('parallel.audit', line);
      else if (typeof this.logger?.info === 'function') this.logger.info(JSON.stringify(line));
      if (typeof this.ledger?.record === 'function') this.ledger.record(line);
    } catch { /* audit failures never break the state machine */ }
    return line;
  }

  isEnabled() {
    return this.config.enabled === true && this.config.multiPr === true;
  }

  disabledError() {
    return fail('PARALLEL_DISABLED', '并行能力默认关闭，需显式启用 parallel.enabled 与 parallel.multiPr');
  }

  isReviewEnabled() {
    return this.config.enabled === true && this.config.reviewShards === true;
  }

  reviewDisabledError() {
    return fail('PARALLEL_DISABLED', '只读审查分片默认关闭，需显式启用 parallel.enabled 与 parallel.reviewShards');
  }

  isFixEnabled() {
    return this.config.enabled === true && this.config.fixUnits === true;
  }

  fixDisabledError() {
    return fail('PARALLEL_DISABLED', '隔离并行修复默认关闭，需显式启用 parallel.enabled 与 parallel.fixUnits');
  }

  /** L2 一致性：暴露只读审查分片功能时同步放宽 L1 门槛，使显式并行动作可用。 */
  isExplicitParallelActionEnabled() {
    return this.isEnabled() || this.isReviewEnabled() || this.isFixEnabled();
  }

  effectiveFor(maxWorkers) {
    const configured = Number.isInteger(maxWorkers) && maxWorkers >= 1 && maxWorkers <= GLOBAL_MAX
      ? maxWorkers : this.config.maxWorkers;
    return {
      maxWorkers: Math.min(configured, GLOBAL_MAX, this.dshAvailable),
      clamped: this.config.clamped || configured > this.dshAvailable,
      source: 'config',
      dshAvailable: this.dshAvailable,
      effectiveConcurrency: typeof this.scheduler.getEffectiveConcurrency === 'function'
        ? this.scheduler.getEffectiveConcurrency()
        : Math.min(configured, GLOBAL_MAX, this.dshAvailable),
    };
  }

  async persist(batch) {
    batch.updatedAt = this.iso();
    await this.store.save(batch);
    this.batches.set(batch.batchId, batch);
    if (typeof this.ledger?.snapshot === 'function') {
      await this.ledger.snapshot(batch).catch(() => {});
    }
    return batch;
  }

  async persistReview(review) {
    review.updatedAt = this.iso();
    await this.store.save(review);
    this.reviews.set(review.reviewId, review);
    if (typeof this.ledger?.snapshot === 'function') {
      await this.ledger.snapshot(review).catch(() => {});
    }
    return review;
  }

  async persistFix(fix) {
    fix.updatedAt = this.iso();
    await this.store.save(fix);
    this.fixes.set(fix.fixRunId, fix);
    if (typeof this.ledger?.snapshot === 'function') {
      await this.ledger.snapshot(fix).catch(() => {});
    }
    return fix;
  }

  async findFix(fixRunId) {
    const id = safeString(fixRunId);
    if (!id) return null;
    if (this.fixes.has(id)) return this.fixes.get(id);
    const loaded = await this.store.load(id).catch(() => null);
    if (loaded && safeString(loaded.fixRunId) && Array.isArray(loaded.units)) {
      this.fixes.set(id, loaded);
      return loaded;
    }
    return null;
  }

  async findIdempotentFix(fixKey) {
    const key = safeString(fixKey);
    if (!key) return null;
    if (this.fixIdempotency.has(key)) {
      const cached = await this.findFix(this.fixIdempotency.get(key));
      if (cached) return cached;
    }
    const all = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.fixes.values()];
    for (const obj of (Array.isArray(all) ? all : [])) {
      if (obj && safeString(obj.fixRunId) && Array.isArray(obj.units)) {
        this.fixes.set(obj.fixRunId, obj);
        if (obj.idempotencyKey === key) {
          this.fixIdempotency.set(key, obj.fixRunId);
          return obj;
        }
      }
    }
    return null;
  }

  async findReview(reviewId) {
    const id = safeString(reviewId);
    if (!id) return null;
    if (this.reviews.has(id)) return this.reviews.get(id);
    const loaded = await this.store.load(id).catch(() => null);
    if (loaded && safeString(loaded.reviewId) && Array.isArray(loaded.shards)) {
      this.reviews.set(id, loaded);
      return loaded;
    }
    return null;
  }

  async findIdempotentReview(reviewKey) {
    const key = safeString(reviewKey);
    if (!key) return null;
    if (this.reviewIdempotency.has(key)) {
      const cached = await this.findReview(this.reviewIdempotency.get(key));
      if (cached) return cached;
    }
    const all = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.reviews.values()];
    for (const obj of (Array.isArray(all) ? all : [])) {
      if (obj && safeString(obj.reviewId) && Array.isArray(obj.shards)) {
        this.reviews.set(obj.reviewId, obj);
        if (obj.idempotencyKey === key) {
          this.reviewIdempotency.set(key, obj.reviewId);
          return obj;
        }
      }
    }
    return null;
  }

  async findBatch(batchId) {
    const id = safeString(batchId);
    if (!id) return null;
    if (this.batches.has(id)) return this.batches.get(id);
    const loaded = await this.store.load(id).catch(() => null);
    if (loaded && Array.isArray(loaded.items)) {
      this.batches.set(id, loaded);
      return loaded;
    }
    return null;
  }

  async findBatchesByPr(prRef) {
    const key = normalizePrRef(prRef);
    if (!key) return [];
    const all = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.batches.values()];
    for (const obj of (Array.isArray(all) ? all : [])) {
      if (obj && safeString(obj.batchId) && Array.isArray(obj.items)) this.batches.set(obj.batchId, obj);
    }
    for (const obj of this.batches.values()) {
      // terminal 批次中残留的 running/cooldown 项同样视为活动（异常中断场景）
      if (obj && safeString(obj.batchId) && Array.isArray(obj.items) && !all.some((x) => x?.batchId === obj.batchId)) {
        all.push(obj);
      }
    }
    return [...this.batches.values()].filter((batch) =>
      (batch.items || []).some((item) => normalizePrRef(item.prRef) === key && ACTIVE_ITEM_STATUSES.has(item.status)),
    );
  }

  /** 在途 PR 锁：仅 queued/running/cooldown item 占用，任务完成/失败/取消即释放。 */
  async activePrItems() {
    const active = new Set();
    for (const batch of this.batches.values()) {
      for (const item of batch.items || []) {
        if (ACTIVE_ITEM_STATUSES.has(item.status)) active.add(normalizePrRef(item.prRef));
      }
    }
    return active;
  }

  async findIdempotentBatch(batchKey) {
    const key = safeString(batchKey);
    if (!key) return null;
    if (this.idempotency.has(key)) {
      const cached = await this.findBatch(this.idempotency.get(key));
      if (cached) return cached;
    }
    const all = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.batches.values()];
    for (const obj of (Array.isArray(all) ? all : [])) {
      if (obj && safeString(obj.batchId) && Array.isArray(obj.items)) {
        this.batches.set(obj.batchId, obj);
        if (obj.idempotencyKey === key) {
          this.idempotency.set(key, obj.batchId);
          return obj;
        }
      }
    }
    return null;
  }

  recalc(batch) {
    const next = computeBatchStatus(batch.items, { cancelled: batch.cancelRequested === true });
    batch.status = next;
    if (TERMINAL_BATCH_STATUSES.has(next)) batch.finishedAt = this.iso();
    else batch.finishedAt = null;
    return next;
  }

  freeSlot(batch, item) {
    const key = this.itemKey(batch.batchId, item.prRef);
    if (typeof this.scheduler?.clearCooldown === 'function') this.scheduler.clearCooldown(key);
    if (item.workerIndex >= 0 && typeof this.scheduler?.releaseSlot === 'function') {
      this.scheduler.releaseSlot(item.workerIndex);
    }
  }

  /** 确定顺序补位：按 (createdAtMs, batchId, item 索引) 升序调度 queued 项。 */
  async dispatchPending() {
    const candidates = [];
    for (const batch of this.batches.values()) {
      if (batch.cancelRequested === true || TERMINAL_BATCH_STATUSES.has(batch.status)) continue;
      (batch.items || []).forEach((item, index) => {
        if (item.status !== 'queued') return;
        const key = this.itemKey(batch.batchId, item.prRef);
        if (this.scheduler?.active?.has?.(key) || this.scheduler?.queue?.some?.((q) => q.key === key)) return;
        candidates.push({ batch, item, index, key });
      });
    }
    candidates.sort((a, b) =>
      (a.batch.createdAtMs ?? this.now()) - (b.batch.createdAtMs ?? this.now())
      || byteCompare(a.batch.batchId, b.batch.batchId)
      || a.index - b.index,
    );
    for (const candidate of candidates) {
      const res = await this.scheduler.enqueue({
        key: candidate.key,
        createdAt: candidate.batch.createdAtMs ?? this.now(),
        run: () => this.runItem(candidate.batch.batchId, candidate.item.prRef, candidate.batch.epoch ?? 0),
      });
      if (!res?.ok) {
        candidate.item.status = 'failed';
        candidate.item.error = { code: res?.error?.code || 'PARALLEL_LOCKED', message: res?.error?.message || 'scheduler rejected item' };
        candidate.item.finishedAt = this.iso();
        this.recalc(candidate.batch);
        await this.persist(candidate.batch);
      }
    }
  }

  itemKey(batchId, prRef) {
    return makeIdempotencyKeys({ batchId, prRef: normalizePrRef(prRef) }).batchItemKey;
  }

  async checkSnapshotDrift(batch, item, error) {
    if (!isDriftError(error)) return false;
    const code = 'PARALLEL_SNAPSHOT_DRIFT';
    item.error = { code, message: this.redact(error?.message || 'PR 快照已漂移，旧结论作废') };
    item.status = 'failed';
    item.finishedAt = this.iso();
    batch.drift = { batchId: batch.batchId, prRef: item.prRef, code, detectedAt: item.finishedAt };
    this.emit('parallel.batch.item.state', {
      batchId: batch.batchId, prRef: item.prRef, from: 'running', to: 'failed',
      errorCode: code, attempts: item.attempts,
    });
    return true;
  }

  async dispatchBatch(batch) {
    if (batch.cancelRequested === true) return;
    await this.dispatchPending();
  }

  assertItemEpoch(batchId, prRef, epoch) {
    const batch = this.batches.get(batchId);
    if (!batch || batch.epoch !== epoch || batch.cancelRequested === true) return null;
    const item = (batch.items || []).find((i) => normalizePrRef(i.prRef) === normalizePrRef(prRef));
    if (!item || !['queued', 'running', 'cooldown'].includes(item.status)) return null;
    return { batch, item };
  }

  async executeItem(batch, item, { signal } = {}) {
    const prRef = item.prRef;
    const autoFix = item.autoFix === true;
    // 冻结快照：仅当 git 注入了 headSha 时记录；不重复调用模型。
    if (this.git && typeof this.git.headSha === 'function' && !item.snapshotHeadSha) {
      try {
        const headSha = await this.git.headSha(prRef);
        if (safeString(headSha)) item.snapshotHeadSha = String(headSha).trim();
      } catch { /* snapshot unavailable; drift check still applies via executor */ }
    }

    let result;
    if (typeof this.spawner === 'function') {
      result = await this.spawner({
        batchId: batch.batchId,
        item,
        prRef,
        autoFix,
        attempt: item.attempts,
        snapshotHeadSha: item.snapshotHeadSha,
        signal,
      });
    } else if (this.engine && typeof this.engine.startPr === 'function') {
      result = await this.engine.startPr({ url: prRef, autoFix });
      if (result && typeof result.promise?.then === 'function') await result.promise;
    } else {
      throw new Error('parallel executor unavailable: inject spawner or engine');
    }

    // 执行完成前再次校验快照；漂移立即失败且丢弃旧结果，绝不写 stale 并行状态。
    if (this.git && typeof this.git.checkSnapshot === 'function') {
      const match = await this.git.checkSnapshot(prRef, { headSha: item.snapshotHeadSha });
      if (match === false) {
        const drift = new Error('PR head/snapshot drifted during parallel review');
        drift.code = 'PARALLEL_SNAPSHOT_DRIFT';
        throw drift;
      }
    }

    if (result && result.ok === false && result.error) {
      const err = new Error(result.error.message || result.error.code || 'item failed');
      err.code = result.error.code;
      err.status = result.error.httpStatus ?? result.error.status;
      err.details = result.error;
      throw err;
    }
    return result;
  }

  async runItem(batchId, prRef, epoch) {
    const entry = this.assertItemEpoch(batchId, prRef, epoch);
    if (!entry) return ok({ skipped: true });
    const { batch, item } = entry;
    const key = this.itemKey(batchId, item.prRef);
    const controller = { cancelled: false, cancel() { this.cancelled = true; } };
    this.running.set(key, { controller, epoch });

    const from = item.status;
    item.status = 'running';
    item.attempts += 1;
    item.startedAt = this.iso();
    item.finishedAt = null;
    item.workerIndex = typeof this.scheduler?.acquireSlot === 'function'
      ? this.scheduler.acquireSlot() : Math.max(0, batch.items.indexOf(item));
    delete item.cooldownUntil;
    item.error = null;
    this.recalc(batch);
    await this.persist(batch);
    this.emit('parallel.batch.item.state', {
      batchId, prRef: item.prRef, from, to: 'running',
      workerIndex: item.workerIndex, attempts: item.attempts,
    });

    try {
      const result = await this.executeItem(batch, item, { signal: controller });
      const fresh = this.assertItemEpoch(batchId, prRef, epoch);
      if (!fresh) return ok({ skipped: true, cancelled: true });
      const now = this.now();
      fresh.item.status = 'completed';
      fresh.item.finishedAt = this.iso(now);
      fresh.item.result = result && typeof result === 'object' ? result : undefined;
      fresh.item.error = null;
      delete fresh.item.cooldownUntil;
      this.freeSlot(fresh.batch, fresh.item);
      this.recalc(fresh.batch);
      await this.persist(fresh.batch);
      this.emit('parallel.batch.item.state', {
        batchId, prRef: item.prRef, from: 'running', to: 'completed',
        workerIndex: fresh.item.workerIndex, attempts: fresh.item.attempts,
      });
      if (fresh.batch.status === 'completed' && typeof this.locks?.release === 'function') {
        await this.locks.release(`batch:${batchId}`, batchId).catch(() => {});
      }
      return ok({ status: 'completed', item: fresh.item });
    } catch (error) {
      const fresh = this.assertItemEpoch(batchId, prRef, epoch);
      if (!fresh) {
        const canceled = this.batches.get(batchId)?.cancelRequested === true;
        return ok({ skipped: true, cancelled: canceled });
      }
      if (await this.checkSnapshotDrift(fresh.batch, fresh.item, error)) {
        this.freeSlot(fresh.batch, fresh.item);
        this.recalc(fresh.batch);
        await this.persist(fresh.batch);
        if (typeof this.locks?.release === 'function') {
          await this.locks.release(`batch:${batchId}`, batchId).catch(() => {});
        }
        return ok({ status: 'failed', error: fresh.item.error });
      }

      const now = this.now();
      const rateLimited = isRateLimitedError(error);
      const retryable = rateLimited || isTimeoutError(error);
      const maxRetries = Number.isInteger(batch.maxRetries) ? batch.maxRetries : 1;
      const message = this.redact(error?.message || error?.error?.message || 'PR item failed');

      if (rateLimited) {
        const { cooldownUntil } = nextCooldownUntil({
          now,
          attempt: fresh.item.attempts,
          cooldownBaseMs: this.config.cooldownBaseMs,
        });
        const exhausted = fresh.item.attempts > maxRetries;
        const key2 = this.itemKey(batchId, fresh.item.prRef);
        const info = typeof this.scheduler?.setCooldown === 'function'
          && !exhausted
          ? this.scheduler.setCooldown(key2, cooldownUntil)
          : { effectiveConcurrency: this.effectiveFor(batch.maxWorkers).effectiveConcurrency };
        this.emit('parallel.rate_limited', {
          batchId, prRef: fresh.item.prRef, targetId: key2,
          effectiveConcurrency: info.effectiveConcurrency,
          cooldownUntil, attempts: fresh.item.attempts,
        });
        fresh.item.status = exhausted ? 'failed' : 'cooldown';
        fresh.item.cooldownUntil = exhausted ? undefined : cooldownUntil;
        fresh.item.error = exhausted
          ? { code: 'PARALLEL_RATE_LIMITED', message: `429 重试耗尽（${fresh.item.attempts} 次）：${message}`, cooldownUntil }
          : { code: 'PARALLEL_RATE_LIMITED', message, retryable: true };
        if (exhausted) fresh.item.finishedAt = this.iso(now);
        this.freeSlot(fresh.batch, fresh.item);
        this.recalc(fresh.batch);
        await this.persist(fresh.batch);
        this.emit('parallel.batch.item.state', {
          batchId, prRef: fresh.item.prRef, from: 'running', to: fresh.item.status,
          attempts: fresh.item.attempts, cooldownUntil: fresh.item.cooldownUntil,
          errorCode: 'PARALLEL_RATE_LIMITED',
        });
        // 冷却期不重复唤醒：仅在时钟已越过截止时才允许补位；否则由后续 pump/status/recover 触发。
        if (this.now() >= cooldownUntil) {
          await this.dispatchPending();
        } else if (typeof this.scheduler?.pump === 'function') {
          this.scheduler.pump();
        }
        if (TERMINAL_BATCH_STATUSES.has(fresh.batch.status) && typeof this.locks?.release === 'function') {
          await this.locks.release(`batch:${batchId}`, batchId).catch(() => {});
        }
        return ok({ status: fresh.item.status, error: fresh.item.error });
      }

      if (retryable && fresh.item.attempts <= maxRetries) {
        // 超时可重试：保留 attempts，释放槽位后重新入队（不进入 429 冷却）。
        fresh.item.status = 'queued';
        fresh.item.error = { code: 'PARALLEL_RETRYABLE', message, retryable: true };
        this.freeSlot(fresh.batch, fresh.item);
        this.recalc(fresh.batch);
        await this.persist(fresh.batch);
        this.emit('parallel.batch.item.state', {
          batchId, prRef: fresh.item.prRef, from: 'running', to: 'queued',
          attempts: fresh.item.attempts, errorCode: 'PARALLEL_RETRYABLE',
        });
        await this.dispatchPending();
        return ok({ status: 'queued', error: fresh.item.error });
      }

      fresh.item.status = 'failed';
      fresh.item.error = { code: safeString(error?.code) || 'REVIEW_FAILED', message };
      fresh.item.finishedAt = this.iso(now);
      this.freeSlot(fresh.batch, fresh.item);
      this.recalc(fresh.batch);
      await this.persist(fresh.batch);
      this.emit('parallel.batch.item.state', {
        batchId, prRef: fresh.item.prRef, from: 'running', to: 'failed',
        attempts: fresh.item.attempts, errorCode: fresh.item.error.code,
      });
      if (TERMINAL_BATCH_STATUSES.has(fresh.batch.status) && typeof this.locks?.release === 'function') {
        await this.locks.release(`batch:${batchId}`, batchId).catch(() => {});
      }
      return ok({ status: 'failed', error: fresh.item.error });
    } finally {
      this.running.delete(key);
    }
  }

  /**
   * 创建并执行 L1 批次。请求 { idempotencyKey, prRefs, maxWorkers?, maxRetries?, autoFix? }。
   * 显式 maxWorkers > 8 → PARALLEL_LIMIT_EXCEEDED；配置层 >8 由 core 钳制。
   */
  async batchPlan(input = {}) {
    if (!this.isExplicitParallelActionEnabled()) return this.disabledError();
    if (!isPlainObject(input)) return fail('PARALLEL_INVALID_INPUT', 'batchPlan expects an object', { httpStatus: 400 });

    if (input.maxWorkers !== undefined && input.maxWorkers !== null) {
      const requested = Number(input.maxWorkers);
      if (!Number.isInteger(requested) || requested <= 0) {
        return fail('PARALLEL_INVALID_INPUT', 'maxWorkers must be a positive integer', { httpStatus: 400 });
      }
      if (requested > GLOBAL_MAX) {
        this.emit('parallel.limit', { targetId: 'batch.plan', effectiveConcurrency: this.effectiveFor().effectiveConcurrency, reason: 'maxWorkers > 8' });
        return fail('PARALLEL_LIMIT_EXCEEDED', `显式 maxWorkers=${requested} 超过硬上限 ${GLOBAL_MAX}`, { httpStatus: 400 });
      }
    }
    if (input.maxRetries !== undefined && input.maxRetries !== null) {
      const retries = Number(input.maxRetries);
      if (!Number.isInteger(retries) || retries < 0) {
        return fail('PARALLEL_INVALID_INPUT', 'maxRetries must be a non-negative integer', { httpStatus: 400 });
      }
    }

    const rawRefs = Array.isArray(input.prRefs) ? input.prRefs : [];
    if (rawRefs.length === 0) {
      return fail('PARALLEL_INVALID_INPUT', 'prRefs must be a non-empty array', { httpStatus: 400 });
    }
    const seen = new Set();
    const prRefs = [];
    for (const ref of rawRefs) {
      const label = safeString(ref);
      if (!label) continue;
      const key = normalizePrRef(ref);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      prRefs.push({ prRef: label, key });
    }
    if (prRefs.length === 0) {
      return fail('PARALLEL_INVALID_INPUT', 'no valid prRefs provided', { httpStatus: 400 });
    }

    const effective = this.effectiveFor(input.maxWorkers);
    const batchKey = makeIdempotencyKeys({
      idempotencyKey: safeString(input.idempotencyKey) || undefined,
      prRefs: prRefs.map((p) => p.key),
      config: this.config,
    }).batchKey;

    const existing = await this.findIdempotentBatch(batchKey);
    if (existing) {
      return ok({
        batch: existing,
        effective,
        replayed: true,
        summary: this.summary(existing),
      });
    }

    // 同一 prRef 已有活动 item：仅当整批 prRefs 集合与该活动批次完全相同时幂等返回，
    // 否则返回 409 PARALLEL_LOCKED（不同请求重复入队同一活动 PR）。
    const requestedKeys = prRefs.map((p) => p.key);
    const activePrs = await this.activePrItems();
    for (const key of requestedKeys) {
      if (!activePrs.has(key)) continue;
      const conflict = [...this.batches.values()].find((b) => (b.items || []).some((i) =>
        normalizePrRef(i.prRef) === key && ACTIVE_ITEM_STATUSES.has(i.status)));
      const conflictKeys = (conflict?.items || []).map((i) => normalizePrRef(i.prRef)).sort(byteCompare);
      if (conflict && conflictKeys.length === requestedKeys.length
        && conflictKeys.every((k, idx) => k === [...requestedKeys].sort(byteCompare)[idx])) {
        this.emit('parallel.batch.planned', {
          batchId: conflict.batchId, effectiveConcurrency: effective.effectiveConcurrency,
          maxWorkers: effective.maxWorkers, prRefs: prRefs.map((p) => p.prRef), replayed: true,
        });
        return ok({ batch: conflict, effective, replayed: true, summary: this.summary(conflict) });
      }
      this.emit('parallel.limit', { targetId: key, reason: 'active prRef duplicate', errorCode: 'PARALLEL_LOCKED' });
      return fail('PARALLEL_LOCKED', `PR ${key} 已在活动并行批次中`, {
        httpStatus: 409,
        batchId: conflict?.batchId,
        prRef: conflict?.items?.find((i) => normalizePrRef(i.prRef) === key)?.prRef,
      });
    }

    const now = this.now();
    const batchId = randomId('batch');
    const lock = await this.locks.acquire(`batch:${batchId}`, batchId, { now });
    if (!lock.ok) return lock;

    const maxRetries = input.maxRetries === undefined || input.maxRetries === null
      ? 1 : Number(input.maxRetries);
    const batch = {
      batchId,
      idempotencyKey: batchKey,
      status: 'queued',
      createdAt: this.iso(now),
      createdAtMs: now,
      updatedAt: this.iso(now),
      maxWorkers: effective.maxWorkers,
      maxRetries,
      autoFix: input.autoFix === true,
      effective,
      epoch: 0,
      cancelRequested: false,
      items: prRefs.map(({ prRef, key }) => ({
        prRef,
        prRefKey: key,
        status: 'queued',
        workerIndex: -1,
        attempts: 0,
        autoFix: input.autoFix === true,
        startedAt: null,
        finishedAt: null,
        error: null,
      })),
    };

    await this.persist(batch);
    this.idempotency.set(batchKey, batchId);
    this.emit('parallel.batch.planned', {
      batchId, effectiveConcurrency: effective.effectiveConcurrency,
      maxWorkers: effective.maxWorkers, prRefs: prRefs.map((p) => p.prRef),
    });

    await this.dispatchBatch(batch);
    const latest = (await this.findBatch(batchId)) || batch;
    return ok({ batch: latest, effective, summary: this.summary(latest) });
  }

  summary(batch) {
    const items = Array.isArray(batch?.items) ? batch.items : [];
    const count = (status) => items.filter((i) => i.status === status).length;
    return {
      batchId: batch?.batchId,
      status: batch?.status,
      total: items.length,
      completed: count('completed'),
      failed: count('failed'),
      cancelled: count('cancelled'),
      running: count('running'),
      queued: count('queued'),
      cooldown: count('cooldown'),
      autoMerge: false,
    };
  }

  /** 只读查询：batchStatus / status 均不触发调度副作用。 */
  async batchStatus({ batchId } = {}) {
    const batch = await this.findBatch(batchId);
    if (!batch) return fail('PARALLEL_NOT_FOUND', `parallel batch ${safeString(batchId)} not found`, { httpStatus: 404 });
    return ok({ batch, summary: this.summary(batch), effective: batch.effective || this.effectiveFor(batch.maxWorkers) });
  }

  /** 仅有冷却到期项时推进单一重试通道；不启动新 queued 项。 */
  async pumpDueCooldowns() {
    const due = (batch) => (batch.items || []).find((i) =>
      i.status === 'cooldown' && this.now() >= Number(i.cooldownUntil || 0));
    const batches = [...this.batches.values()]
      .filter((b) => !TERMINAL_BATCH_STATUSES.has(b.status) && b.cancelRequested !== true)
      .sort((a, b) => (a.createdAtMs ?? this.now()) - (b.createdAtMs ?? this.now()) || byteCompare(a.batchId, b.batchId));
    for (const batch of batches) {
      if (this.scheduler?.active && this.scheduler.active.size >= this.scheduler.getEffectiveConcurrency()) return;
      const item = due(batch);
      if (!item) continue;
      const key = this.itemKey(batch.batchId, item.prRef);
      if (this.scheduler?.retryDispatched?.has?.(key)) continue;
      const res = await this.scheduler.enqueue({
        key,
        createdAt: batch.createdAtMs ?? this.now(),
        run: () => this.runItem(batch.batchId, item.prRef, batch.epoch ?? 0),
      });
      if (res?.ok) {
        this.scheduler.retryDispatched?.add?.(key);
        this.scheduler.cooldown?.delete?.(key);
      }
      return; // 单一重试通道：每次至多唤醒一个到期项
    }
    // L2 冷却到期分片同样走单一重试通道（每轮至多唤醒一个到期项）。
    for (const review of [...this.reviews.values()]
      .filter((r) => !TERMINAL_REVIEW_STATUSES.has(r.status) && r.cancelRequested !== true)
      .sort((a, b) => (a.createdAtMs ?? this.now()) - (b.createdAtMs ?? this.now()) || byteCompare(a.reviewId, b.reviewId))) {
      const shard = (review.shards || []).find((s) =>
        s.status === 'queued' && Number(s.cooldownUntil) > 0 && this.now() >= Number(s.cooldownUntil)
        && !this.scheduler?.retryDispatched?.has?.(this.shardKey(review.reviewId, s.shardId)));
      if (!shard) continue;
      await this.dispatchReviewShard(review, shard);
      this.scheduler?.cooldown?.delete?.(this.shardKey(review.reviewId, shard.shardId));
      return;
    }
    await this.pumpDueFixCooldowns();
  }

  async status(query = {}) {
    const q = isPlainObject(query) ? query : {};
    const batchId = safeString(q.batchId ?? q.targetId);
    if (batchId) return this.batchStatus({ batchId });
    const reviewId = safeString(q.reviewId);
    if (reviewId) return this.reviewStatus({ reviewId });
    const fixRunId = safeString(q.fixRunId);
    if (fixRunId) return this.fixStatus({ fixRunId });
    const prKey = normalizePrRef(q.prRef);
    if (prKey) {
      const all = await this.store.listNonTerminal().catch(() => []);
      const matched = (Array.isArray(all) ? all : [])
        .filter((batch) => parallelRecordKind(batch) === 'batch'
          && (batch.items || []).some((item) => normalizePrRef(item.prRef) === prKey));
      return ok({ batches: matched, summary: matched.map((b) => this.summary(b)) });
    }
    const all = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.batches.values()];
    const diskList = Array.isArray(all) ? all : [];
    // Merge disk-persisted non-terminal reviews/fixes/batches back into memory so a
    // Host restart does not hide active records held only on disk.
    for (const item of diskList) {
      const kind = parallelRecordKind(item);
      if (kind === 'batch' && !this.batches.has(item.batchId)) this.batches.set(item.batchId, item);
      else if (kind === 'review' && !this.reviews.has(item.reviewId)) this.reviews.set(item.reviewId, item);
      else if (kind === 'fix' && !this.fixes.has(item.fixRunId)) this.fixes.set(item.fixRunId, item);
    }
    await this.pumpDueCooldowns();
    await this.pumpDueFixCooldowns();
    const recent = typeof this.store?.listRecent === 'function'
      ? await this.store.listRecent(3).catch(() => ({ batches: [], reviews: [], fixes: [] }))
      : { batches: [], reviews: [], fixes: [] };
    const tsOf = (r) => Number(r?.finishedAtMs || r?.updatedAtMs || r?.createdAtMs || Date.parse(r?.finishedAt || r?.updatedAt || r?.createdAt || '') || 0);
    const mergeKind = (kind, memMap, terminalSet, extraRecent) => {
      const byId = new Map();
      const idOf = (r) => String(r.batchId || r.reviewId || r.fixRunId || '');
      for (const r of memMap.values()) if (r && parallelRecordKind(r) === kind && idOf(r)) byId.set(idOf(r), r);
      for (const r of diskList) if (r && parallelRecordKind(r) === kind && idOf(r)) {
        if (!byId.has(idOf(r))) byId.set(idOf(r), r);
      }
      for (const r of (Array.isArray(extraRecent) ? extraRecent : [])) {
        if (r && parallelRecordKind(r) === kind && idOf(r) && !byId.has(idOf(r))) byId.set(idOf(r), r);
      }
      const nonTerminal = [];
      const terminal = [];
      for (const r of byId.values()) {
        if (terminalSet.has(r.status)) terminal.push(r);
        else nonTerminal.push(r);
      }
      nonTerminal.sort((a, b) => tsOf(b) - tsOf(a));
      terminal.sort((a, b) => tsOf(b) - tsOf(a));
      return [...nonTerminal, ...terminal.slice(0, 3)];
    };
    return ok({
      batches: mergeKind('batch', this.batches, TERMINAL_BATCH_STATUSES, recent?.batches),
      reviews: mergeKind('review', this.reviews, TERMINAL_REVIEW_STATUSES, recent?.reviews),
      fixes: mergeKind('fix', this.fixes, TERMINAL_FIX_STATUSES, recent?.fixes),
      scheduler: typeof this.scheduler?.snapshot === 'function' ? this.scheduler.snapshot() : null,
    });
  }

  /** 取消单个 PR item 或整批；终态对象幂等返回原状态；无推送/合并副作用。 */
  async cancel({ batchId, prRef, reviewId, fixRunId, idempotencyKey } = {}) {
    if (!this.isExplicitParallelActionEnabled()) return this.disabledError();
    if (safeString(reviewId)) return this.cancelReview({ reviewId, idempotencyKey });
    if (safeString(fixRunId)) return this.cancelFix({ fixRunId, idempotencyKey });
    const batch = await this.findBatch(batchId);
    if (!batch) return fail('PARALLEL_NOT_FOUND', `parallel batch ${safeString(batchId)} not found`, { httpStatus: 404 });
    const cancelKey = makeIdempotencyKeys({ targetId: batchId }).cancelKey;

    if (TERMINAL_BATCH_STATUSES.has(batch.status) && batch.cancelRequested !== true) {
      return ok({ batch, summary: this.summary(batch), idempotent: true });
    }

    const from = batch.status;
    const keyRef = safeString(prRef);
    if (keyRef) {
      const targetKey = normalizePrRef(keyRef);
      const item = (batch.items || []).find((i) => normalizePrRef(i.prRef) === targetKey);
      if (!item) return fail('PARALLEL_NOT_FOUND', `PR ${keyRef} not in batch ${batchId}`, { httpStatus: 404 });
      if (!['queued', 'running', 'cooldown'].includes(item.status)) {
        return ok({ batch, item, summary: this.summary(batch), idempotent: true });
      }
      const itemFrom = item.status;
      item.status = 'cancelled';
      item.finishedAt = this.iso();
      delete item.cooldownUntil;
      this.freeSlot(batch, item);
      const itemKey = this.itemKey(batchId, item.prRef);
      this.scheduler?.cancel?.(itemKey);
      this.cancelRunning(itemKey, batch.epoch ?? 0);
      await this.cancelExecutor(batch, item);
      this.recalc(batch);
      await this.persist(batch);
      this.emit('parallel.batch.cancelled', {
        batchId, prRef: item.prRef, from: itemFrom, to: 'cancelled', cancelKey,
        idempotencyKey: safeString(idempotencyKey) || undefined,
      });
      return ok({ batch, item, summary: this.summary(batch) });
    }

    batch.cancelRequested = true;
    batch.epoch = (Number(batch.epoch) || 0) + 1;
    for (const item of batch.items || []) {
      if (!['queued', 'running', 'cooldown'].includes(item.status)) continue;
      const itemFrom = item.status;
      item.status = 'cancelled';
      item.finishedAt = this.iso();
      delete item.cooldownUntil;
      this.freeSlot(batch, item);
      const itemKey = this.itemKey(batchId, item.prRef);
      this.scheduler?.cancel?.(itemKey);
      this.cancelRunning(itemKey, batch.epoch);
      await this.cancelExecutor(batch, item);
      this.emit('parallel.batch.item.state', {
        batchId, prRef: item.prRef, from: itemFrom, to: 'cancelled', cancelKey,
      });
    }
    this.recalc(batch);
    await this.persist(batch);
    if (typeof this.locks?.release === 'function') {
      await this.locks.release(`batch:${batchId}`, batchId).catch(() => {});
    }
    this.emit('parallel.cancel', { targetId: batchId, from, to: batch.status, reason: 'batch cancel', cancelKey });
    return ok({ batch, summary: this.summary(batch) });
  }

  cancelRunning(key, epoch) {
    const active = this.running.get(key);
    if (active) {
      if (active.epoch === epoch) active.controller.cancel();
      this.running.delete(key);
    }
  }

  async cancelExecutor(batch, item) {
    try {
      if (this.engine && typeof this.engine.cancelPr === 'function') {
        await this.engine.cancelPr(item.prRef);
      }
      const active = this.running.get(this.itemKey(batch.batchId, item.prRef));
      if (active?.controller) active.controller.cancel();
    } catch { /* cancellation propagation is best-effort; state already converged */ }
  }

  /**
   * 中断恢复：释放过期锁、pending 批次 running/cooldown item 重排为 queued（保留 attempts），
   * 冷却到期项按确定顺序补位，不重复启动已完成 item、不伪造结论、不自动合并。
   */
  async recover() {
    const lockRecovery = await this.locks.recover(this.now());
    if (typeof this.scheduler?.resetInFlight === 'function') this.scheduler.resetInFlight();
    const pending = typeof this.store?.listNonTerminal === 'function'
      ? await this.store.listNonTerminal().catch(() => [])
      : [...this.batches.values(), ...this.reviews.values(), ...this.fixes.values()];
    const recovered = [];
    const list = (Array.isArray(pending) ? pending : [])
      .filter((b) => b && safeString(b.batchId) && Array.isArray(b.items))
      .sort((a, b) => byteCompare(a.createdAt ?? '', b.createdAt ?? '') || byteCompare(a.batchId, b.batchId));

    for (const loaded of list) {
      const batch = this.batches.get(loaded.batchId) || loaded;
      this.batches.set(batch.batchId, batch);
      batch.epoch = (Number(batch.epoch) || 0) + 1;
      batch.cancelRequested = batch.cancelRequested === true || batch.status === 'cancelled';
      const now = this.now();
      let hasRetryable = false;
      for (const item of batch.items) {
        if (batch.cancelRequested === true) {
          if (ACTIVE_ITEM_STATUSES.has(item.status)) {
            item.status = 'cancelled';
            item.finishedAt = this.iso(now);
            delete item.cooldownUntil;
          }
          continue;
        }
        // 不写 stale 状态：中断时的 running 重置为 queued 并保留 attempts；
        // 已到期 cooldown 保留 cooldown 标签以走单一重试通道，未到期继续等待。
        if (item.status === 'running') {
          item.status = 'queued';
          delete item.cooldownUntil;
          item.workerIndex = -1;
          hasRetryable = true;
        } else if (item.status === 'cooldown' && now >= Number(item.cooldownUntil || 0)) {
          hasRetryable = true;
        }
      }
      this.recalc(batch);
      await this.persist(batch);
      recovered.push(batch.batchId);
      this.emit('parallel.batch.recovered', { batchId: batch.batchId, status: batch.status });
      if (!TERMINAL_BATCH_STATUSES.has(batch.status) && hasRetryable) {
        await this.dispatchBatch(batch);
      } else if (typeof this.locks?.release === 'function') {
        await this.locks.release(`batch:${batch.batchId}`, batch.batchId).catch(() => {});
      }
    }
    const reviewList = (Array.isArray(pending) ? pending : [])
      .filter((r) => r && safeString(r.reviewId) && Array.isArray(r.shards))
      .sort((a, b) => byteCompare(a.createdAt ?? '', b.createdAt ?? '') || byteCompare(a.reviewId, b.reviewId));
    const recoveredReviews = [];
    for (const loaded of reviewList) {
      const review = this.reviews.get(loaded.reviewId) || loaded;
      this.reviews.set(review.reviewId, review);
      review.epoch = (Number(review.epoch) || 0) + 1;
      review.cancelRequested = review.cancelRequested === true || review.status === 'cancelled';
      const now = this.now();
      for (const shard of review.shards) {
        if (review.cancelRequested === true) {
          if (['queued', 'running'].includes(shard.status)) {
            shard.status = 'cancelled';
            shard.finishedAt = this.iso(now);
            delete shard.cooldownUntil;
          }
          continue;
        }
        if (shard.status === 'running') {
          shard.status = 'queued';
          delete shard.cooldownUntil;
          shard.workerIndex = -1;
        }
      }
      // L2 恢复不写 stale：fatal/漂移标记仅在当时确已漂移时保留，否则重置。
      if (review.cancelRequested === true) {
        review.fatal = true;
        review.snapshotMatch = false;
      }
      this.recalcReview(review);
      await this.persistReview(review);
      recoveredReviews.push(review.reviewId);
      this.emit('parallel.review.recovered', { reviewId: review.reviewId, status: review.status });
      if (!TERMINAL_REVIEW_STATUSES.has(review.status) && typeof this.scheduler?.setCooldown === 'function') {
        for (const shard of review.shards) {
          if (shard.status === 'queued' && Number(shard.cooldownUntil) > now) {
            this.scheduler.setCooldown(this.shardKey(review.reviewId, shard.shardId), shard.cooldownUntil);
          }
        }
      } else if (typeof this.locks?.release === 'function') {
        await this.locks.release(`review:${review.reviewId}`, review.reviewId).catch(() => {});
      }
    }
    await this.recoverFixes(pending);
    await this.pumpDueCooldowns();
    return ok({
      recovered,
      recoveredReviews,
      recoveredFixes: this._recoveredFixes || [],
      locks: lockRecovery?.released || [],
      scheduler: typeof this.scheduler?.snapshot === 'function' ? this.scheduler.snapshot() : null,
    });
  }
}

export default {
  ParallelStore,
  ParallelLockManager,
  ParallelScheduler,
  ParallelService,
  normalizePrRef,
};

/**
 * L2 单 PR 只读审查分片与确定性聚合（FR-28，设计 §7）。
 * 作为 ParallelService 的增量原型扩展挂载，不改动 L1 既有行为。
 */
Object.assign(ParallelService.prototype, {
  shardKey(reviewId, shardId) {
    return makeIdempotencyKeys({ reviewId, shardId, attempts: 0 }).shardExecutionKey?.replace(/\|0$/, '') || `${reviewId}|${shardId}`;
  },

  emptyAggregate(review) {
    return {
      complete: false,
      findings: [],
      verdict: 'incomplete',
      generatedAt: this.iso(),
      ...(review?.status === 'cancelled' ? { cancelled: true } : {}),
    };
  },

  isReviewActionEnabled() {
    return this.isEnabled() || this.isReviewEnabled();
  },

  computeReviewSnapshot(review) {
    return computeReviewStatus({
      shards: review.shards || [],
      snapshotMatch: review.snapshotMatch !== false,
      fatal: review.fatal === true,
      cancelled: review.cancelRequested === true,
    });
  },

  recalcReview(review) {
    review.status = this.computeReviewSnapshot(review);
    if (TERMINAL_REVIEW_STATUSES.has(review.status)) review.finishedAt = this.iso();
    else review.finishedAt = null;
    if (review.status !== 'completed' && review.aggregate) {
      if (review.aggregate.fallbackUsed === true) {
        // 回退单 Agent 的结果以单 Agent 为准，不因已取消的分片改写。
        review.aggregate.cancelled = review.cancelRequested === true;
      } else {
        review.aggregate = this.emptyAggregate(review);
      }
    }
    return review.status;
  },

  /** 冻结快照 { baseSha, headSha, diffHash, frozenAt }；任一变化即漂移。 */
  normalizeReviewSnapshot(input = {}, now = this.now()) {
    const snap = isPlainObject(input) ? input : {};
    const baseSha = safeString(snap.baseSha);
    const headSha = safeString(snap.headSha);
    const diffHash = safeString(snap.diffHash);
    const frozenAt = safeString(snap.frozenAt) || this.iso(now);
    if (!baseSha || !headSha) return null;
    return { baseSha, headSha, diffHash, frozenAt };
  },

  checkReviewDrift(review, snapshot, code = 'PARALLEL_SNAPSHOT_DRIFT', allowPartial = false) {
    const frozen = review.snapshot;
    const incoming = this.normalizeReviewSnapshot(snapshot);
    if (!incoming || !frozen) return false;
    const hashMatches = incoming.diffHash === frozen.diffHash
      || (!incoming.diffHash && !frozen.diffHash);
    const baseMatches = incoming.baseSha === frozen.baseSha || (allowPartial && !incoming.baseSha);
    const headMatches = incoming.headSha === frozen.headSha || (allowPartial && !incoming.headSha);
    if (baseMatches && headMatches && hashMatches) {
      return false;
    }
    review.snapshotMatch = false;
    review.fatal = true;
    review.error = {
      code,
      message: 'PR 快照已漂移（baseSha/headSha/diffHash 与冻结值不一致），旧分片结果作废',
      frozenSnapshot: frozen,
      observedSnapshot: incoming,
    };
    for (const shard of review.shards || []) {
      if (['queued', 'running'].includes(shard.status)) {
        shard.status = 'cancelled';
        shard.finishedAt = this.iso();
        delete shard.cooldownUntil;
      }
    }
    review.aggregate = this.emptyAggregate(review);
    this.recalcReview(review);
    this.emit('parallel.review.drifted', {
      reviewId: review.reviewId, jobId: review.jobId, errorCode: code,
    });
    return true;
  },

  /** 校验当前远端快照是否仍与冻结值一致（注入 git.checkSnapshot / git.fetchHead / git.headSha）。 */
  async verifyReviewSnapshot(review) {
    if (!this.git) return false;
    const frozen = review.snapshot;
    try {
      if (typeof this.git.checkSnapshot === 'function') {
        const match = await this.git.checkSnapshot(review.prRef, frozen);
        if (match === false) return this.checkReviewDrift(review, frozen, 'PARALLEL_SNAPSHOT_DRIFT', true);
      } else if (typeof this.git.fetchHead === 'function' || typeof this.git.headSha === 'function') {
        const headSha = typeof this.git.fetchHead === 'function'
          ? await this.git.fetchHead(review.prRef) : await this.git.headSha(review.prRef);
        if (safeString(headSha) && frozen.headSha && String(headSha).trim() !== frozen.headSha) {
          return this.checkReviewDrift(review, { ...frozen, headSha: String(headSha).trim() }, 'PARALLEL_SNAPSHOT_DRIFT', true);
        }
      }
    } catch (error) {
      if (isDriftError(error)) return this.checkReviewDrift(review, frozen, 'PARALLEL_SNAPSHOT_DRIFT', true);
    }
    return false;
  },

  reviewSummary(review) {
    const shards = Array.isArray(review?.shards) ? review.shards : [];
    const count = (status) => shards.filter((s) => s.status === status).length;
    return {
      reviewId: review?.reviewId,
      status: review?.status,
      mode: review?.mode,
      total: shards.length,
      completed: count('completed'),
      failed: count('failed'),
      cancelled: count('cancelled'),
      queued: count('queued'),
      running: count('running'),
      complete: review?.aggregate?.complete === true,
      verdict: review?.aggregate?.verdict ?? 'incomplete',
      fallbackUsed: review?.fallbackUsed === true,
    };
  },

  async reviewStatus({ reviewId } = {}) {
    const review = await this.findReview(reviewId);
    if (!review) return fail('PARALLEL_NOT_FOUND', `parallel review ${safeString(reviewId)} not found`, { httpStatus: 404 });
    return ok({ parallelReview: review, review, summary: this.reviewSummary(review) });
  },

  /** 按确定顺序（createdAt, reviewId, shardId）派发 queued 分片，全局槽位 ≤ effective。 */
  async dispatchReviewShards(review) {
    if (review.cancelRequested === true || TERMINAL_REVIEW_STATUSES.has(review.status)) return;
    const limit = typeof this.scheduler?.getEffectiveConcurrency === 'function'
      ? this.scheduler.getEffectiveConcurrency() : this.config.maxWorkers;
    if (this.scheduler?.active && this.scheduler.active.size >= limit) return;
    const queued = (review.shards || [])
      .filter((s) => s.status === 'queued' && !(Number(s.cooldownUntil) > this.now()))
      .sort((a, b) => byteCompare(a.shardId, b.shardId));
    for (const shard of queued) {
      if (this.scheduler?.active && this.scheduler.active.size >= limit) break;
      const key = this.shardKey(review.reviewId, shard.shardId);
      if (this.scheduler?.active?.has?.(key) || this.scheduler?.queue?.some?.((q) => q.key === key)) continue;
      const res = await this.scheduler.enqueue({
        key,
        createdAt: review.createdAtMs ?? this.now(),
        run: () => this.runReviewShard(review.reviewId, shard.shardId, review.epoch ?? 0, { fromDispatch: true }),
      });
      if (res?.status === 'running') break; // 同步 executor 已占槽，等待其 Promise 结算后补位
      if (!res?.ok) {
        shard.status = 'failed';
        shard.error = { code: res?.error?.code || 'PARALLEL_LOCKED', message: res?.error?.message || 'scheduler rejected shard' };
        shard.finishedAt = this.iso();
        this.recalcReview(review);
        await this.persistReview(review);
      }
    }
  },

  async dispatchReviewShard(review, shard) {
    if (review.cancelRequested === true || TERMINAL_REVIEW_STATUSES.has(review.status)) return;
    const key = this.shardKey(review.reviewId, shard.shardId);
    await this.scheduler.enqueue({
      key,
      createdAt: review.createdAtMs ?? this.now(),
      run: () => this.runReviewShard(review.reviewId, shard.shardId, review.epoch ?? 0),
    });
  },

  /** 单一分片执行：注入 shardEngine 或读取已上报 findings；429 保持五值+cooldownUntil。 */
  async runReviewShard(reviewId, shardId, epoch, { fromDispatch = false } = {}) {
    const review = this.reviews.get(reviewId);
    if (!review || review.epoch !== epoch || review.cancelRequested === true) return ok({ skipped: true });
    const shard = (review.shards || []).find((s) => s.shardId === shardId);
    if (!shard || !['queued', 'running'].includes(shard.status)) return ok({ skipped: true });
    const now = this.now();
    if (Number(shard.cooldownUntil) > now) {
      return ok({ skipped: true, cooling: true, cooldownUntil: shard.cooldownUntil });
    }
    const from = shard.status;
    if (await this.verifyReviewSnapshot(review)) return ok({ drifted: true });
    shard.status = 'running';
    shard.attempts += 1;
    shard.startedAt = this.iso();
    shard.finishedAt = null;
    delete shard.cooldownUntil;
    this.recalcReview(review);
    await this.persistReview(review);
    this.emit('parallel.review.shard.state', {
      reviewId, shardId, kind: shard.kind, file: shard.file,
      hunkIndex: shard.hunkIndex, startLine: shard.startLine, endLine: shard.endLine,
      attempts: shard.attempts, from, to: 'running',
    });

    let result;
    try {
      if (typeof this.shardEngine === 'function') {
        result = await this.shardEngine({
          reviewId, shard, snapshot: review.snapshot, attempts: shard.attempts,
          workerIndex: shard.workerIndex,
        });
      } else if (!fromDispatch && shard.reported === true && Array.isArray(shard.findings) && !shard.error) {
        result = { findings: shard.findings };
      } else {
        const err = new Error('并行分片审查执行器未接线（shardEngine 不可用），已拒绝用空结果冒充审查完成。');
        err.code = 'PARALLEL_EXECUTOR_UNAVAILABLE';
        throw err;
      }
      if (result && result.ok === false && result.error) {
        const err = new Error(result.error.message || result.error.code || 'shard failed');
        err.code = result.error.code;
        err.status = result.error.httpStatus ?? result.error.status;
        throw err;
      }
      if (result && result.snapshot) this.checkReviewDrift(review, result.snapshot);
      if (await this.verifyReviewSnapshot(review)) return ok({ drifted: true });

      shard.status = 'completed';
      shard.findings = Array.isArray(result?.findings) ? result.findings : [];
      shard.error = null;
      shard.finishedAt = this.iso();
      delete shard.cooldownUntil;
      this.recalcReview(review);
      await this.persistReview(review);
      this.emit('parallel.review.shard.state', {
        reviewId, shardId, attempts: shard.attempts, from: 'running', to: 'completed',
      });
      await this.dispatchReviewShards(review);
      return ok({ shard });
    } catch (error) {
      if (await this.verifyReviewSnapshot(review)) return ok({ drifted: true });
      const now = this.now();
      const message = this.redact(error?.message || error?.error?.message || 'shard failed');
      const rateLimited = isRateLimitedError(error);
      const maxAttempts = Math.min(2, 1 + Math.max(0, Number(this.config.maxAutoRetries) || 0));
      const canRetry = shard.attempts < maxAttempts && !(Number(shard.cooldownUntil) > Number(this.now()));
      if (rateLimited) {
        const { cooldownUntil } = nextCooldownUntil({
          now, attempt: Math.max(1, shard.attempts + 1), cooldownBaseMs: this.config.cooldownBaseMs,
        });
        this.emit('parallel.rate_limited', {
          targetId: this.shardKey(reviewId, shardId), reviewId, shardId,
          effectiveConcurrency: this.effectiveFor().effectiveConcurrency,
          cooldownUntil, attempts: shard.attempts,
        });
        shard.status = canRetry ? 'queued' : 'failed';
        if (canRetry) shard.cooldownUntil = cooldownUntil;
        else delete shard.cooldownUntil;
        shard.error = canRetry
          ? { code: 'PARALLEL_RATE_LIMITED', message, retryable: true }
          : { code: 'PARALLEL_RATE_LIMITED', message, ...(shard.cooldownUntil ? { cooldownUntil } : {}) };
        if (canRetry) {
          this.scheduler?.setCooldown?.(this.shardKey(reviewId, shardId), cooldownUntil);
        } else {
          shard.finishedAt = this.iso(now);
        }
      } else {
        // 超时/临时错误可重试 ≤1 次；其余立即失败，不进入 cooldown。
        const retryable = isTimeoutError(error);
        shard.status = retryable && canRetry ? 'queued' : 'failed';
        delete shard.cooldownUntil;
        shard.error = { code: safeString(error?.code) || 'SHARD_FAILED', message, retryable: retryable && canRetry };
        if (shard.status === 'failed') shard.finishedAt = this.iso(now);
      }
      this.recalcReview(review);
      await this.persistReview(review);
      this.emit('parallel.review.shard.state', {
        reviewId, shardId, attempts: shard.attempts, from: 'running', to: shard.status,
        errorCode: shard.error?.code, cooldownUntil: shard.cooldownUntil,
      });
      if (shard.status === 'queued' && !(Number(shard.cooldownUntil) > now)) {
        await this.dispatchReviewShards(review);
      }
      return ok({ shard, error: shard.error });
    }
  },

  /** 聚合前全量校验完整性 + 快照一致，顶层 {complete,findings,verdict,generatedAt}。 */
  computeReviewAggregate(review) {
    const now = this.now();
    const expectedShards = review.shards || [];
    const results = expectedShards
      .filter((s) => s.status === 'completed')
      .map((s) => ({ shardId: s.shardId, status: 'completed', findings: s.findings || [] }));
    const aggregate = aggregateReview({
      expectedShards,
      results,
      snapshot: review.snapshot,
      frozenSnapshot: review.snapshot,
      blockingSeverities: this.blockingSeverities,
      generatedAt: this.iso(now),
    });
    if (!aggregate.complete) {
      return { ...aggregate, findings: [], verdict: 'incomplete' };
    }
    return aggregate;
  },

  async reviewAggregate({ reviewId, action = 'aggregate', fallbackReview, fallbackReason } = {}) {
    if (!this.isReviewActionEnabled()) return this.reviewDisabledError();
    const review = await this.findReview(reviewId);
    if (!review) return fail('PARALLEL_NOT_FOUND', `parallel review ${safeString(reviewId)} not found`, { httpStatus: 404 });
    if (review.mode === 'single') {
      return ok({ parallelReview: review, review, aggregate: review.aggregate || this.emptyAggregate(review) });
    }
    if (review.cancelRequested === true || review.status === 'cancelled') {
      return ok({ parallelReview: review, review, aggregate: this.emptyAggregate(review), cancelled: true });
    }
    const act = safeString(action) || 'aggregate';
    if (!['aggregate', 'retryFailed', 'fallback'].includes(act)) {
      return fail('PARALLEL_INVALID_INPUT', `unknown reviewAggregate action: ${act}`, { httpStatus: 400 });
    }

    if (await this.verifyReviewSnapshot(review)) {
      await this.persistReview(review);
      return failWithReview('PARALLEL_SNAPSHOT_DRIFT', review.error?.message || 'PR 快照已漂移', review, {
        httpStatus: 409,
      });
    }

    if (act === 'fallback') {
      let fallback = fallbackReview;
      if (!fallback && typeof this.singleAgentEngine === 'function') {
        try {
          fallback = await this.singleAgentEngine({ reviewId: review.reviewId, jobId: review.jobId, prRef: review.prRef });
        } catch (error) {
          review.fallbackUsed = true;
          review.fallbackReason = this.redact(error?.message || 'single agent fallback failed');
          review.fatal = true;
          review.aggregate = this.emptyAggregate(review);
          this.recalcReview(review);
          await this.persistReview(review);
          return fail('PARALLEL_SHARD_INCOMPLETE', review.fallbackReason, {
            httpStatus: 409, parallelReview: review, review,
          });
        }
      }
      const findings = Array.isArray(fallback?.findings) ? fallback.findings : [];
      const verdict = fallback?.verdict === 'clean' && findings.length === 0
        ? 'clean'
        : (findings.length > 0 ? 'issues_found' : 'incomplete');
      review.fallbackUsed = true;
      review.fallbackReason = safeString(fallbackReason)
        || safeString(fallback?.fallbackReason)
        || '回退单 Agent 完整审查，旧分片结果不参与聚合';
      review.shards = (review.shards || []).map((shard) => ({
        ...shard,
        status: 'cancelled',
        finishedAt: shard.finishedAt || this.iso(),
        skippedByFallback: true,
      }));
      review.aggregate = {
        complete: verdict !== 'incomplete',
        findings,
        verdict,
        generatedAt: this.iso(),
        fallbackUsed: true,
      };
      for (const shard of review.shards) {
        this.scheduler?.cancel?.(this.shardKey(review.reviewId, shard.shardId));
      }
      this.recalcReview(review);
      await this.persistReview(review);
      this.emit('parallel.review.fallback', {
        reviewId: review.reviewId, fallbackUsed: true, fallbackReason: review.fallbackReason,
      });
      return ok({ parallelReview: review, review, aggregate: review.aggregate });
    }

    if (act === 'retryFailed') {
      const maxAttempts = Math.min(2, 1 + Math.max(0, Number(this.config.maxAutoRetries) || 0));
      let retried = 0;
      for (const shard of review.shards || []) {
        if (shard.status !== 'failed' || shard.attempts >= maxAttempts) continue;
        shard.status = 'queued';
        shard.error = null;
        shard.finishedAt = null;
        delete shard.cooldownUntil;
        retried += 1;
      }
      review.fatal = false;
      review.snapshotMatch = true;
      this.recalcReview(review);
      await this.persistReview(review);
      this.emit('parallel.review.retried', { reviewId: review.reviewId, action: 'retryFailed', retried });
      await this.dispatchReviewShards(review);
      return ok({ parallelReview: review, review, retried, aggregate: review.aggregate });
    }

    // action === 'aggregate'：快照一致 + 全部分片 completed + 覆盖校验 + 范围校验
    const coverage = validatePlanCoverage(review.diff || {}, review.plan || {}, this.config);
    if (!coverage.complete) {
      review.error = { code: 'PARALLEL_SHARD_INCOMPLETE', message: `分片覆盖不完整：${coverage.errors.join('; ')}` };
      review.aggregate = this.emptyAggregate(review);
      this.recalcReview(review);
      await this.persistReview(review);
      return failWithAggregate('PARALLEL_SHARD_INCOMPLETE', review.error.message, review.aggregate, {
        httpStatus: 409, parallelReview: review, review, errors: coverage.errors,
      });
    }
    const aggregate = this.computeReviewAggregate(review);
    review.aggregate = aggregate;
    review.error = aggregate.complete ? null : {
      code: 'PARALLEL_SHARD_INCOMPLETE',
      message: '分片不完整或存在越界 finding，未形成审查结论',
    };
    this.recalcReview(review);
    await this.persistReview(review);
    this.emit('parallel.review.aggregated', {
      reviewId: review.reviewId, complete: aggregate.complete,
      dedupeCountBefore: (review.shards || []).reduce((sum, s) => sum + (s.findings?.length || 0), 0),
      dedupeCountAfter: aggregate.findings.length,
    });
    if (!aggregate.complete) {
      return failWithAggregate('PARALLEL_SHARD_INCOMPLETE', review.error.message, aggregate, {
        httpStatus: 409, parallelReview: review, review,
      });
    }
    return ok({ parallelReview: review, review, aggregate });
  },

  /** 规划 L2 分片审查：门槛不达标 → mode:'single' 不启 worker；达标 → 冻结快照 + planShards。 */
  async reviewPlan({ jobId, prRef, idempotencyKey, diff, snapshot, maxWorkers } = {}) {
    if (!this.isReviewEnabled()) return this.reviewDisabledError();
    if (!isPlainObject(diff) && diff !== undefined) {
      return fail('PARALLEL_INVALID_INPUT', 'diff must be an object', { httpStatus: 400 });
    }
    const now = this.now();
    const frozen = this.normalizeReviewSnapshot(snapshot, now);
    if (!frozen) {
      return fail('PARALLEL_INVALID_INPUT', 'snapshot.baseSha and snapshot.headSha are required', { httpStatus: 400 });
    }
    const plainDiff = isPlainObject(diff) ? diff : {};
    const changedFiles = Number(plainDiff.changedFiles ?? (Array.isArray(plainDiff.files) ? plainDiff.files.length : 0));
    const diffBytes = Number(plainDiff.diffBytes ?? (Array.isArray(plainDiff.files)
      ? plainDiff.files.reduce((sum, f) => sum + Math.max(0, Number(f?.bytes) || 0), 0) : 0));
    const gate = {
      changedFiles,
      diffBytes,
      sharded: isShardEligible({ changedFiles, diffBytes, config: this.config, enabled: true }, REVIEW_ELIGIBLE_RULE),
      eligibleRule: { ...REVIEW_ELIGIBLE_RULE },
    };

    const reviewKey = makeIdempotencyKeys({
      idempotencyKey: safeString(idempotencyKey) || undefined,
      reviewKey: [
        safeString(jobId),
        normalizePrRef(prRef),
        frozen.baseSha,
        frozen.headSha,
        frozen.diffHash,
      ].join('|'),
    }).reviewKey;
    const existing = await this.findIdempotentReview(reviewKey);
    if (existing) return ok({ parallelReview: existing, review: existing, gate, replayed: true });

    const reviewId = randomId('review');
    const lock = await this.locks.acquire(`review:${reviewId}`, reviewId, { now });
    if (!lock.ok) return lock;
    const baseReview = {
      reviewId,
      idempotencyKey: reviewKey,
      jobId: safeString(jobId),
      prRef: safeString(prRef),
      prRefKey: normalizePrRef(prRef),
      mode: gate.sharded ? 'sharded' : 'single',
      status: gate.sharded ? 'queued' : 'completed',
      createdAt: this.iso(now),
      createdAtMs: now,
      updatedAt: this.iso(now),
      finishedAt: gate.sharded ? null : this.iso(now),
      maxShardsPerWorker: this.config.maxShardsPerWorker,
      eligibleRule: { ...REVIEW_ELIGIBLE_RULE },
      snapshot: frozen,
      diff: plainDiff,
      plan: null,
      shards: [],
      aggregate: this.emptyAggregate({ status: 'single' }),
      fallbackUsed: false,
      snapshotMatch: true,
      fatal: false,
      cancelRequested: false,
      epoch: 0,
      effective: this.effectiveFor(),
    };

    if (!gate.sharded) {
      await this.persistReview(baseReview);
      this.reviewIdempotency.set(reviewKey, reviewId);
      this.emit('parallel.review.frozen', {
        reviewId, jobId: baseReview.jobId, baseSha: frozen.baseSha,
        headSha: frozen.headSha, diffHash: frozen.diffHash, mode: 'single',
        shardCount: 0, workerCount: 0, eligibleRule: baseReview.eligibleRule,
      });
      return ok({ parallelReview: baseReview, review: baseReview, gate });
    }

    const plan = planShards(plainDiff, Number(maxWorkers) >= 1 ? { ...this.config, maxWorkers: Number(maxWorkers) } : this.config);
    const shards = plan.shards.map((shard, index) => ({
      ...shard,
      status: 'queued',
      attempts: 0,
      findings: [],
      error: null,
      startedAt: null,
      finishedAt: null,
      cooldownUntil: undefined,
      order: index,
    }));
    baseReview.plan = plan;
    baseReview.shards = shards;
    await this.persistReview(baseReview);
    this.reviewIdempotency.set(reviewKey, reviewId);
    this.emit('parallel.review.frozen', {
      reviewId, jobId: baseReview.jobId, baseSha: frozen.baseSha,
      headSha: frozen.headSha, diffHash: frozen.diffHash, mode: 'sharded',
      shardCount: plan.shardCount, workerCount: plan.workerCount, eligibleRule: baseReview.eligibleRule,
    });
    this.emit('parallel.review.planned', {
      reviewId, shardCount: plan.shardCount, workerCount: plan.workerCount,
      maxShardsPerWorker: plan.maxShardsPerWorker,
    });
    await this.dispatchReviewShards(baseReview);
    return ok({
      parallelReview: (await this.findReview(reviewId)) || baseReview,
      gate,
      effective: this.effectiveFor(),
    });
  },

  /** 一键启动 L2 分片审查（面板入口）：拉取冻结上下文、规划并立即返回 reviewId，后台并发执行并自动聚合。 */
  async reviewStart({ prRef, jobId, maxWorkers, diff, snapshot } = {}) {
    if (!this.isReviewEnabled()) return this.reviewDisabledError();
    const ref = safeString(prRef);
    if (!ref) return fail('PARALLEL_INVALID_INPUT', 'reviewStart 需要 prRef（PR 链接）', { httpStatus: 400 });
    if (typeof this.shardEngine !== 'function' && typeof this.singleAgentEngine !== 'function') {
      return fail('PARALLEL_EXECUTOR_UNAVAILABLE', '并行分片审查执行器未接线（shardEngine 不可用），已拒绝启动以免产生空结果假通过。', { httpStatus: 503 });
    }
    let effectiveDiff = isPlainObject(diff) ? diff : null;
    let effectiveSnapshot = isPlainObject(snapshot) ? snapshot : null;
    if ((!effectiveDiff || !effectiveSnapshot) && typeof this.reviewContextProvider === 'function') {
      try {
        const ctxData = await this.reviewContextProvider({ prRef: ref });
        if (ctxData && typeof ctxData === 'object') {
          effectiveDiff = effectiveDiff || (isPlainObject(ctxData.diff) ? ctxData.diff : null);
          effectiveSnapshot = effectiveSnapshot || (isPlainObject(ctxData.snapshot) ? ctxData.snapshot : null);
        }
      } catch (error) {
        return fail('PARALLEL_INVALID_INPUT', `读取 PR 审查上下文失败：${this.redact(error?.message || String(error))}`, { httpStatus: 400 });
      }
    }
    if (!effectiveSnapshot || !safeString(effectiveSnapshot.baseSha) || !safeString(effectiveSnapshot.headSha)) {
      return fail('PARALLEL_INVALID_INPUT', '缺少 PR 快照 baseSha/headSha，无法启动并行分片审查。', { httpStatus: 400 });
    }
    effectiveDiff = effectiveDiff || { files: [] };

    const planned = await this.reviewPlan({
      jobId: safeString(jobId) || undefined,
      prRef: ref,
      diff: effectiveDiff,
      snapshot: effectiveSnapshot,
      ...(Number(maxWorkers) >= 1 ? { maxWorkers: Number(maxWorkers) } : {}),
    });
    if (planned.ok === false) return planned;
    const reviewId = planned.reviewId || planned.parallelReview?.reviewId || planned.review?.reviewId;
    const review = await this.findReview(reviewId) || planned.parallelReview || planned.review;
    if (!review) return fail('PARALLEL_NOT_FOUND', 'reviewPlan 未返回可追踪的 review 记录', { httpStatus: 500 });

    if (review.mode === 'single') {
      if (planned.replayed && review.aggregate?.complete) {
        return ok({ parallelReview: review, review, gate: planned.gate, replayed: true });
      }
      if (typeof this.singleAgentEngine !== 'function') {
        review.status = 'failed';
        review.fatal = true;
        review.finishedAt = this.iso();
        review.error = { code: 'PARALLEL_EXECUTOR_UNAVAILABLE', message: '改动未达分片门槛且 singleAgentEngine 未接线，无法执行真实审查，已拒绝输出空 clean 结论。' };
        review.aggregate = this.emptyAggregate(review);
        await this.persistReview(review);
        return fail('PARALLEL_EXECUTOR_UNAVAILABLE', review.error.message, { httpStatus: 503, parallelReview: review, review });
      }
      review.status = 'running';
      review.error = null;
      await this.persistReview(review);
      void (async () => {
        try {
          const singleResult = await this.singleAgentEngine({ reviewId: review.reviewId, jobId: review.jobId, prRef: review.prRef });
          const findings = Array.isArray(singleResult?.findings) ? singleResult.findings : [];
          const verdict = singleResult?.verdict === 'issues_found' || singleResult?.verdict === 'issues'
            ? 'issues_found' : findings.some((f) => this.blockingSeverities.includes(String(f?.severity || f?.severityMax || '').toLowerCase())) ? 'issues_found' : 'clean';
          review.aggregate = {
            complete: true,
            findings,
            verdict,
            generatedAt: this.iso(),
            singleAgent: true,
            findingCount: findings.length,
          };
          review.singleAgent = true;
          review.status = 'completed';
          review.finishedAt = this.iso();
          review.error = null;
          await this.persistReview(review);
        } catch (error) {
          review.status = 'failed';
          review.fatal = true;
          review.finishedAt = this.iso();
          review.error = { code: safeString(error?.code) || 'PARALLEL_SHARD_INCOMPLETE', message: this.redact(error?.message || String(error)) };
          review.aggregate = this.emptyAggregate(review);
          await this.persistReview(review).catch(() => {});
        }
      })().catch(async (err) => {
        review.status = 'failed';
        review.error = { code: 'PARALLEL_SHARD_INCOMPLETE', message: this.redact(err?.message || String(err)) };
        await this.persistReview(review).catch(() => {});
      });
      return ok({ parallelReview: review, review, gate: planned.gate, started: true });
    }

    if (!planned.replayed || review.shards.some((s) => s.status === 'queued')) {
      // 后台非阻塞执行：dispatchReviewShards 只入队即返回；循环等待 queued/running 清零后自动聚合一次。
      void (async () => {
        const deadline = Date.now() + 30 * 60 * 1000;
        while (Date.now() < deadline) {
          const current = this.reviews.get(reviewId);
          if (!current || current.cancelRequested === true || current.status === 'cancelled') return;
          const nowMs = this.now();
          const hasRunnableQueued = (current.shards || []).some((s) => s.status === 'queued' && !(Number(s.cooldownUntil) > nowMs));
          const hasRunning = (current.shards || []).some((s) => s.status === 'running')
            || (this.scheduler?.active && current.shards.some((s) => this.scheduler.active.has(this.shardKey(reviewId, s.shardId))));
          if (!hasRunnableQueued && !hasRunning) {
            const hasCooling = (current.shards || []).some((s) => s.status === 'queued' && Number(s.cooldownUntil) > nowMs);
            if (!hasCooling) {
              if (current.shards.some((s) => s.status === 'completed') && current.fallbackUsed !== true) {
                await this.reviewAggregate({ reviewId, action: 'aggregate' }).catch(() => null);
              }
              return;
            }
          }
          await this.dispatchReviewShards(current).catch(() => {});
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
        // 30 分钟超时收口：剩余未结束分片标为超时失败，避免 review 永远卡在 running。
        const expired = this.reviews.get(reviewId);
        if (expired && !expired.cancelRequested && !TERMINAL_REVIEW_STATUSES.has(expired.status)) {
          let changed = false;
          for (const shard of expired.shards || []) {
            if (!['completed', 'failed', 'cancelled'].includes(String(shard.status))) {
              shard.status = 'failed';
              shard.finishedAt = this.iso();
              shard.error = { code: 'PARALLEL_SHARD_TIMEOUT', message: '并行分片审查超时（超过 30 分钟）' };
              changed = true;
            }
          }
          if (changed) {
            this.recalcReview(expired);
            expired.error = { code: 'PARALLEL_SHARD_TIMEOUT', message: '并行分片审查超时（超过 30 分钟）' };
            await this.persistReview(expired).catch(() => {});
          }
        }
      })().catch(() => {});
    }
    const latest = (await this.findReview(reviewId)) || review;
    return ok({ parallelReview: latest, review: latest, gate: planned.gate, started: true });
  },

  async reviewRunShard({ reviewId, shardId, workerIndex, findings, error, snapshot, retry } = {}) {
    if (!this.isReviewActionEnabled()) return this.reviewDisabledError();
    const review = await this.findReview(reviewId);
    if (!review) return fail('PARALLEL_NOT_FOUND', `parallel review ${safeString(reviewId)} not found`, { httpStatus: 404 });
    if (review.mode === 'single') {
      return fail('PARALLEL_DISABLED', 'mode:single 审查不启用分片执行');
    }
    if (safeString(snapshot) || (isPlainObject(snapshot) && Object.keys(snapshot).length > 0)) {
      if (this.checkReviewDrift(review, snapshot, 'PARALLEL_SNAPSHOT_DRIFT', true)) {
        await this.persistReview(review);
        return failWithReview('PARALLEL_SNAPSHOT_DRIFT', review.error.message, review, {
          httpStatus: 409,
        });
      }
    }
    if (await this.verifyReviewSnapshot(review)) {
      await this.persistReview(review);
      return failWithReview('PARALLEL_SNAPSHOT_DRIFT', review.error?.message || 'PR 快照已漂移', review, {
        httpStatus: 409,
      });
    }
    const shard = (review.shards || []).find((s) => s.shardId === shardId);
    if (!shard) return fail('PARALLEL_NOT_FOUND', `shard ${safeString(shardId)} not found in review ${reviewId}`, { httpStatus: 404 });
    if (shard.status === 'cancelled' || review.cancelRequested === true) {
      return fail('PARALLEL_CONFLICT', '分片已取消，不再执行', { httpStatus: 409, parallelReview: review, review });
    }
    if (shard.status === 'queued' && Number(shard.cooldownUntil) > this.now()) {
      return ok({ shard, parallelReview: review, review, cooling: true, cooldownUntil: shard.cooldownUntil });
    }
    if (workerIndex !== undefined && Number.isInteger(Number(workerIndex)) && Number(workerIndex) !== shard.workerIndex) {
      return fail('PARALLEL_CONFLICT', `workerIndex ${workerIndex} does not match shard assignment ${shard.workerIndex}`, {
        httpStatus: 409, parallelReview: review, review,
      });
    }

    const from = shard.status;
    const now = this.now();
    if (error) {
      const errObj = isPlainObject(error) ? error : { message: String(error) };
      const message = this.redact(errObj.message || errObj.code || 'shard failed');
      if (isDriftError(errObj)) {
        this.checkReviewDrift(
          review,
          errObj.snapshot || { ...(review.snapshot || {}), headSha: 'drifted' },
          'PARALLEL_SNAPSHOT_DRIFT',
          true,
        );
        await this.persistReview(review);
        return failWithReview('PARALLEL_SNAPSHOT_DRIFT', review.error?.message || message, review, {
          httpStatus: 409,
        });
      }
      const rateLimited = isRateLimitedError(errObj);
      const maxAttempts = Math.min(2, 1 + Math.max(0, Number(this.config.maxAutoRetries) || 0));
      const coolingNow = Number(shard.cooldownUntil) > now;
      const canRetry = shard.attempts < maxAttempts && !coolingNow;
      if (rateLimited) {
        const nextAttempt = Math.max(1, shard.attempts + 1);
        const { cooldownUntil } = nextCooldownUntil({
          now, attempt: nextAttempt, cooldownBaseMs: this.config.cooldownBaseMs,
        });
        this.emit('parallel.rate_limited', {
          targetId: this.shardKey(reviewId, shardId), reviewId, shardId,
          effectiveConcurrency: this.effectiveFor().effectiveConcurrency,
          cooldownUntil, attempts: nextAttempt,
        });
        shard.status = canRetry ? 'queued' : 'failed';
        if (canRetry) shard.cooldownUntil = cooldownUntil;
        else delete shard.cooldownUntil;
        shard.error = canRetry
          ? { code: 'PARALLEL_RATE_LIMITED', message, retryable: true }
          : { code: 'PARALLEL_RATE_LIMITED', message, ...(coolingNow ? { cooldownUntil: shard.cooldownUntil } : {}) };
        if (canRetry) {
          shard.attempts = nextAttempt;
          this.scheduler?.setCooldown?.(this.shardKey(reviewId, shardId), cooldownUntil);
        }
        else shard.finishedAt = this.iso(now);
      } else {
        shard.status = 'failed';
        delete shard.cooldownUntil;
        shard.error = { code: safeString(errObj.code) || 'SHARD_FAILED', message };
        shard.finishedAt = this.iso(now);
      }
      this.recalcReview(review);
      await this.persistReview(review);
      this.emit('parallel.review.shard.state', {
        reviewId, shardId, attempts: shard.attempts, from, to: shard.status,
        errorCode: shard.error?.code, cooldownUntil: shard.cooldownUntil,
      });
      return ok({ shard, parallelReview: review, review });
    }

    if (retry === true && shard.status === 'completed') {
      return ok({ shard, parallelReview: review, review, replayed: true });
    }
    const reported = Array.isArray(findings) || (isPlainObject(findings) && Array.isArray(findings.findings));
    if (!reported) {
      const res = await this.runReviewShard(reviewId, shardId, review.epoch ?? 0);
      if (res?.drifted) {
        if (await this.verifyReviewSnapshot(review)) {
          await this.persistReview(review);
          return failWithReview('PARALLEL_SNAPSHOT_DRIFT', review.error?.message || 'PR 快照已漂移', review, {
            httpStatus: 409,
          });
        }
      }
      return ok(res);
    }
    shard.status = 'completed';
    shard.reported = true;
    shard.attempts += 1;
    shard.findings = Array.isArray(findings) ? findings : findings.findings;
    shard.error = null;
    shard.startedAt = shard.startedAt || this.iso(now);
    shard.finishedAt = this.iso(now);
    delete shard.cooldownUntil;
    this.recalcReview(review);
    await this.persistReview(review);
    this.emit('parallel.review.shard.state', {
      reviewId, shardId, attempts: shard.attempts, from, to: 'completed',
    });
    await this.dispatchReviewShards(review);
    return ok({ shard, parallelReview: review, review });
  },

  /** 取消分片审查：收敛 cancelled、无结论、不评论/修复/合并，不影响其他对象。 */
  async cancelReview({ reviewId, idempotencyKey } = {}) {
    const review = await this.findReview(reviewId);
    if (!review) return fail('PARALLEL_NOT_FOUND', `parallel review ${safeString(reviewId)} not found`, { httpStatus: 404 });
    if (review.cancelRequested === true || review.status === 'cancelled') {
      return ok({ parallelReview: review, review, idempotent: true });
    }
    const from = review.status;
    const cancelKey = makeIdempotencyKeys({ targetId: review.reviewId }).cancelKey;
    review.cancelRequested = true;
    review.epoch = (Number(review.epoch) || 0) + 1;
    for (const shard of review.shards || []) {
      if (['queued', 'running'].includes(shard.status)) {
        const shardFrom = shard.status;
        shard.status = 'cancelled';
        shard.finishedAt = this.iso();
        delete shard.cooldownUntil;
        this.scheduler?.cancel?.(this.shardKey(review.reviewId, shard.shardId));
        this.emit('parallel.review.shard.state', {
          reviewId: review.reviewId, shardId: shard.shardId, from: shardFrom, to: 'cancelled',
        });
      }
    }
    review.aggregate = this.emptyAggregate(review);
    review.fatal = true;
    review.snapshotMatch = false;
    this.recalcReview(review);
    await this.persistReview(review);
    if (typeof this.locks?.release === 'function') {
      await this.locks.release(`review:${review.reviewId}`, review.reviewId).catch(() => {});
    }
    this.emit('parallel.cancel', {
      targetId: review.reviewId, from, to: review.status, reason: 'review cancel', cancelKey,
      idempotencyKey: safeString(idempotencyKey) || undefined,
    });
    return failWithReview('PARALLEL_CANCELLED', '分片审查已取消，无审查结论', review, {
      httpStatus: 409, cancelled: true, from,
    });
  },
});

/**
 * L3 PR 隔离并行修复与集中集成（FR-29，设计 §8）。
 * 作为 ParallelService 的增量原型扩展挂载，不改动 L1/L2 既有行为。
 */
Object.assign(ParallelService.prototype, {
  unitKey(fixRunId, unitId) {
    return makeIdempotencyKeys({ reviewId: fixRunId, shardId: unitId, attempts: 0 }).shardExecutionKey?.replace(/\|0$/, '') || `${fixRunId}|${unitId}`;
  },

  failFix(code, message, fix, extra = {}) {
    return failWithFix(code, message, fix, extra);
  },

  fixSummary(fix) {
    const units = Array.isArray(fix?.units) ? fix.units : [];
    const count = (status) => units.filter((u) => u.status === status).length;
    return {
      fixRunId: fix?.fixRunId,
      status: fix?.status,
      mode: fix?.mode,
      total: units.length,
      completed: count('completed'),
      failed: count('failed'),
      cancelled: count('cancelled'),
      integrationStatus: fix?.integration?.status,
      pushed: fix?.integration?.pushed === true,
      pushAttempts: fix?.integration?.pushAttempts ?? 0,
      pushWindow: fix?.integration?.pushWindow ?? 1,
      resolvedFindingIds: [...(fix?.integration?.resolvedFindingIds || [])],
      roundsUsed: fix?.roundsUsed ?? 1,
      maxRoundsBudget: fix?.maxRoundsBudget ?? MAX_ROUNDS_BUDGET,
    };
  },

  async fixStatus({ fixRunId } = {}) {
    const fix = await this.findFix(fixRunId);
    if (!fix) return fail('PARALLEL_NOT_FOUND', `parallel fix ${safeString(fixRunId)} not found`, { httpStatus: 404 });
    return ok({ parallelFix: fix, fix, summary: this.fixSummary(fix) });
  },

  emptyIntegration(overrides = {}) {
    return {
      status: 'pending',
      applyOrder: [],
      appliedUnits: [],
      conflictFiles: [],
      testResult: null,
      commitSha: null,
      headShaBefore: null,
      pushed: false,
      pushAttempts: 0,
      pushWindow: 1,
      reviewRound: 0,
      resolvedFindingIds: [],
      reviewInconclusive: false,
      reviewedHeadSha: null,
      error: null,
      ...overrides,
    };
  },

  recalcFix(fix) {
    fix.status = computeFixStatus({
      units: fix.units || [],
      cancelled: fix.cancelRequested === true,
    });
    // 集成已启动后保持集成阶段状态，不被 unit 聚合公式回退。
    if (fix.integration && fix.integration.status !== 'pending' && !['partial', 'failed', 'cancelled'].includes(fix.status)) {
      const phase = {
        applying: 'integrating',
        applied: 'testing',
        committed: 'pushing',
        pushed: 'reviewing',
        reviewing: 'reviewing',
        reviewed: 'completed',
        push_failed: 'push_failed',
        conflict: 'failed',
        test_failed: 'failed',
        failed: 'failed',
        cancelled: 'cancelled',
      }[fix.integration.status];
      if (phase) fix.status = phase;
    }
    if (TERMINAL_FIX_STATUSES.has(fix.status)) fix.finishedAt = this.iso();
    else fix.finishedAt = null;
    return fix.status;
  },

  /** PR 级目标锁：与既有写流程互斥，活动 run 重复请求 409 PARALLEL_LOCKED。 */
  async acquireFixTargetLock(fix, input = {}) {
    const key = `fix-pr:${normalizePrRef(fix.prRef) || fix.jobId || fix.fixRunId}`;
    const res = await this.locks.acquire(key, fix.fixRunId, { now: this.now() });
    if (!res.ok) {
      this.emit('parallel.fix.locked', {
        fixRunId: fix.fixRunId, prRef: fix.prRef, errorCode: 'PARALLEL_LOCKED',
        holder: res.error?.holder,
      });
    }
    return { key, result: res };
  },

  async releaseFixTargetLock(fix) {
    if (!fix) return;
    const key = `fix-pr:${normalizePrRef(fix.prRef) || fix.jobId || fix.fixRunId}`;
    await this.locks.release(key, fix.fixRunId).catch(() => {});
  },

  /** 仅改 job.issues 中本次实际 resolved 的 finding，不触碰 advisory/stale/resolved 旧项。 */
  buildResolvedPatch(fix, resolvedFindingIds = []) {
    const ids = new Set(resolvedFindingIds.map(String));
    const issues = Array.isArray(fix.issues) ? fix.issues : [];
    const matched = issues.filter((issue) => {
      const id = String(issue?.id ?? issue?.findingId ?? '');
      return id && ids.has(id) && ['open', 'still_open'].includes(issue?.status);
    });
    return {
      jobId: fix.jobId,
      fixRunId: fix.fixRunId,
      resolvedFindingIds: matched.map((issue) => String(issue.id ?? issue.findingId)),
      resolvedHeadSha: fix.integration?.reviewedHeadSha || fix.snapshot?.headSha || null,
      resolvedByRound: fix.roundsUsed ?? 1,
      patch: { issues: matched.map((issue) => ({ ...issue })) },
    };
  },

  /** 回写台账：优先注入 service.update(job, patch)，否则 ledger.record/recordResolved。 */
  async writeResolvedLedger(fix, resolvedFindingIds = []) {
    if (!resolvedFindingIds.length) return ok({ written: false, reason: 'no resolved findings' });
    const patch = this.buildResolvedPatch(fix, resolvedFindingIds);
    if (!patch.resolvedFindingIds.length) return ok({ written: false, reason: 'no matching issues' });
    const updatedIssues = patch.patch.issues.map((issue) => ({
      ...issue,
      status: 'resolved',
      resolvedByRound: patch.resolvedByRound,
      resolvedHeadSha: patch.resolvedHeadSha,
    }));
    const updates = { issues: updatedIssues };
    fix._resolvedPatch = patch;
    try {
      if (typeof this.service?.update === 'function') {
        const job = this.service.jobs?.get?.(fix.jobId) || { jobId: fix.jobId, issues: fix.issues || [] };
        await this.service.update(job, updates);
        fix.issues = updatedIssues;
        return ok({ written: true, resolvedPatch: patch, updatedIssues });
      }
      if (typeof this.ledger?.recordResolved === 'function') {
        await this.ledger.recordResolved(patch);
        fix.issues = updatedIssues;
        return ok({ written: true, resolvedPatch: patch, updatedIssues });
      }
      if (typeof this.ledger?.record === 'function') {
        await this.ledger.record({ event: 'parallel.fix.resolved', ...patch });
        fix.issues = updatedIssues;
        return ok({ written: true, resolvedPatch: patch, updatedIssues });
      }
    } catch (error) {
      return ok({ written: false, resolvedPatch: patch, error: this.redact(error?.message || error) });
    }
    return ok({ written: false, resolvedPatch: patch, reason: 'no ledger writer injected; resolvedPatch returned for outer writeback' });
  },

  unitWorktreePaths(repoRoot, fixRunId, unitId) {
    const root = safeString(repoRoot) || 'repo';
    return {
      worktreePath: [root, '.worktrees', 'par-fix', fixRunId, unitId].join('/'),
      branch: `codex-review/par/${fixRunId}/${unitId}`,
    };
  },

  /** 规划 L3 隔离并行修复：前置门禁、阻塞项过滤、并查集分组、不相交校验、PR 目标锁。 */
  async fixPlan({ jobId, prRef, idempotencyKey, findings, snapshot, mode, readOnly, prMode, repoRoot } = {}) {
    if (!this.isFixEnabled()) return this.fixDisabledError();
    if (readOnly === true || prMode === false) {
      return fail('PARALLEL_DISABLED', 'L3 并行修复仅支持非只读的 PR 模式');
    }
    const requestedMode = safeString(mode) || 'parallel';
    if (!['parallel', 'serial'].includes(requestedMode)) {
      return fail('PARALLEL_INVALID_INPUT', `invalid fix mode: ${requestedMode}`, { httpStatus: 400 });
    }
    const now = this.now();
    const snapInput = isPlainObject(snapshot) ? snapshot : {};
    const headSha = safeString(snapInput.headSha);
    if (!headSha) {
      return fail('PARALLEL_INVALID_INPUT', 'snapshot.headSha is required to freeze L3 fix baseline', { httpStatus: 400 });
    }
    const fixedHead = headSha;
    const frozenSnapshot = {
      baseSha: safeString(snapInput.baseSha),
      headSha: fixedHead,
      diffHash: safeString(snapInput.diffHash),
      frozenAt: safeString(snapInput.frozenAt) || this.iso(now),
    };
    const inputFindings = Array.isArray(findings) ? findings : [];
    const fixKey = makeIdempotencyKeys({
      idempotencyKey: safeString(idempotencyKey) || undefined,
      fixKey: [
        safeString(jobId),
        normalizePrRef(prRef),
        fixedHead,
        'sha256:' + inputFindings.map((f) => String(f?.id ?? f?.findingId ?? '')).sort(byteCompare).join('|'),
      ].join('|'),
    }).fixKey;
    const existing = await this.findIdempotentFix(fixKey);
    if (existing) return ok({ parallelFix: existing, fix: existing, summary: this.fixSummary(existing), replayed: true });

    const grouping = groupFixUnits(inputFindings, {
      blockingSeverities: this.blockingSeverities,
    });
    let units;
    try {
      assertUnitsDisjoint(grouping.units);
      units = grouping.units;
    } catch (error) {
      return fail('PARALLEL_CONFLICT', error.message, { httpStatus: 409, errors: error.errors });
    }
    const fixRunId = randomId('fix');
    const fix = {
      fixRunId,
      idempotencyKey: fixKey,
      jobId: safeString(jobId),
      prRef: safeString(prRef),
      prRefKey: normalizePrRef(prRef),
      status: 'queued',
      mode: requestedMode,
      maxWorkers: this.config.maxWorkers,
      maxRoundsBudget: MAX_ROUNDS_BUDGET,
      roundsUsed: 1,
      createdAt: this.iso(now),
      createdAtMs: now,
      updatedAt: this.iso(now),
      finishedAt: null,
      snapshot: frozenSnapshot,
      issues: inputFindings,
      unassignedFindingIds: grouping.unassignedFindingIds,
      invalidFindingIds: grouping.invalidFindingIds,
      fallbackUsed: false,
      fallbackReason: requestedMode === 'serial' ? '改为串行修复（单写者按 applyOrder 依次重放）' : undefined,
      cancelRequested: false,
      epoch: 0,
      repoRoot: safeString(repoRoot),
      units: units.map((unit) => {
        const { worktreePath, branch } = this.unitWorktreePaths(safeString(repoRoot), fixRunId, unit.unitId);
        return {
          unitId: unit.unitId,
          applyOrder: unit.applyOrder,
          files: unit.files,
          findingIds: unit.findingIds,
          worktreePath,
          branch,
          baseSha: fixedHead,
          status: 'queued',
          attempts: 0,
          retryCount: 0,
          cooldownUntil: undefined,
          commitSha: null,
          error: null,
          startedAt: null,
          finishedAt: null,
        };
      }),
      integration: this.emptyIntegration({
        applyOrder: units.map((u) => u.applyOrder),
        headShaBefore: fixedHead,
      }),
    };

    if (fix.units.length === 0) {
      // 无阻塞项：不创建 unit、不提交、不推送、不标 resolved。
      fix.status = 'completed';
      fix.integration.status = 'reviewed';
      fix.finishedAt = this.iso(now);
      await this.persistFix(fix);
      this.fixIdempotency.set(fixKey, fixRunId);
      this.emit('parallel.fix.planned', { fixRunId, jobId: fix.jobId, unitCount: 0, mode: requestedMode });
      return ok({ parallelFix: fix, fix, summary: this.fixSummary(fix) });
    }

    const lock = await this.acquireFixTargetLock(fix);
    if (!lock.result.ok) return lock.result;
    fix.targetLockKey = lock.key;
    await this.persistFix(fix);
    this.fixIdempotency.set(fixKey, fixRunId);
    this.emit('parallel.fix.planned', {
      fixRunId, jobId: fix.jobId, prRef: fix.prRef, headSha: fixedHead,
      unitCount: fix.units.length, mode: requestedMode,
      unassignedFindingIds: fix.unassignedFindingIds,
    });
    await this.dispatchFixUnits(fix);
    const latest = (await this.findFix(fixRunId)) || fix;
    return ok({ parallelFix: latest, fix: latest, summary: this.fixSummary(latest) });
  },

  /** 按 applyOrder 确定顺序派发 queued unit；serial 模式单写者依次执行。 */
  async dispatchFixUnits(fix) {
    if (fix.cancelRequested === true || TERMINAL_FIX_STATUSES.has(fix.status)) return;
    const limit = fix.mode === 'serial' ? 1 : Math.min(this.config.maxWorkers, GLOBAL_MAX, this.dshAvailable);
    const queued = (fix.units || [])
      .filter((u) => u.status === 'queued' && !(Number(u.cooldownUntil) > this.now()))
      .sort((a, b) => byteCompare(a.applyOrder, b.applyOrder));
    for (const unit of queued) {
      if (this.scheduler?.active && this.scheduler.active.size >= limit) break;
      const key = this.unitKey(fix.fixRunId, unit.unitId);
      if (this.scheduler?.active?.has?.(key) || this.scheduler?.queue?.some?.((q) => q.key === key)) continue;
      const res = await this.scheduler.enqueue({
        key,
        createdAt: fix.createdAtMs ?? this.now(),
        run: () => this.runFixUnit(fix.fixRunId, unit.unitId, fix.epoch ?? 0),
      });
      if (res?.status === 'running') break;
      if (!res?.ok) {
        unit.status = 'failed';
        unit.error = { code: res?.error?.code || 'PARALLEL_LOCKED', message: res?.error?.message || 'scheduler rejected unit' };
        unit.finishedAt = this.iso();
        this.recalcFix(fix);
        await this.persistFix(fix);
      }
    }
  },

  async dispatchFixUnit(fix, unit) {
    if (fix.cancelRequested === true || TERMINAL_FIX_STATUSES.has(fix.status)) return;
    await this.scheduler.enqueue({
      key: this.unitKey(fix.fixRunId, unit.unitId),
      createdAt: fix.createdAtMs ?? this.now(),
      run: () => this.runFixUnit(fix.fixRunId, unit.unitId, fix.epoch ?? 0),
    });
  },

  /** 单一 unit 执行：注入 unitEngine 或读取上报 changedFiles/findings；越界立即失败。 */
  async runFixUnit(fixRunId, unitId, epoch) {
    const fix = this.fixes.get(fixRunId);
    if (!fix || fix.epoch !== epoch || fix.cancelRequested === true) return ok({ skipped: true });
    const unit = (fix.units || []).find((u) => u.unitId === unitId);
    if (!unit || !['queued', 'running'].includes(unit.status)) return ok({ skipped: true });
    const now = this.now();
    if (Number(unit.cooldownUntil) > now) return ok({ skipped: true, cooling: true, cooldownUntil: unit.cooldownUntil });
    const from = unit.status;
    unit.status = 'running';
    unit.attempts += 1;
    unit.startedAt = this.iso(now);
    unit.finishedAt = null;
    delete unit.cooldownUntil;
    unit.error = null;
    this.recalcFix(fix);
    await this.persistFix(fix);
    this.emit('parallel.fix.unit.state', {
      fixRunId, unitId, files: unit.files, findingIds: unit.findingIds,
      worktreePath: unit.worktreePath, branch: unit.branch,
      attempts: unit.attempts, from, to: 'running',
    });

    try {
      let result;
      if (typeof this.unitEngine === 'function') {
        result = await this.unitEngine({
          fixRunId, unit, snapshot: fix.snapshot, attempts: unit.attempts,
          integrationEngine: this.integrationEngine,
        });
      } else if (typeof this.integrationEngine?.runUnit === 'function') {
        result = await this.integrationEngine.runUnit({
          fixRunId, unit, snapshot: fix.snapshot, attempts: unit.attempts,
        });
      } else if (Array.isArray(unit.changedFiles)) {
        result = { changedFiles: unit.changedFiles, commitSha: unit.commitSha || null };
      } else {
        throw new Error('parallel fix unit executor unavailable: inject unitEngine/integrationEngine or report changedFiles');
      }
      if (result && result.ok === false && result.error) {
        const err = new Error(result.error.message || result.error.code || 'unit failed');
        err.code = result.error.code;
        err.status = result.error.httpStatus ?? result.error.status;
        throw err;
      }
      const changedFiles = Array.isArray(result?.changedFiles) ? result.changedFiles : [];
      const boundary = checkUnitWriteBoundary(unit, changedFiles);
      if (!boundary.ok) {
        const err = new Error(`unit ${unitId} out-of-bound writes: ${boundary.violations.join(', ')}`);
        err.code = 'PARALLEL_CONFLICT';
        err.violations = boundary.violations;
        throw err;
      }
      unit.status = 'completed';
      unit.changedFiles = changedFiles;
      unit.commitSha = safeString(result?.commitSha) || unit.commitSha || null;
      unit.error = null;
      unit.finishedAt = this.iso();
      delete unit.cooldownUntil;
      this.recalcFix(fix);
      await this.persistFix(fix);
      this.emit('parallel.fix.unit.state', {
        fixRunId, unitId, attempts: unit.attempts, from: 'running', to: 'completed',
        commitSha: unit.commitSha,
      });
      if (fix.status === 'integrating') this.emit('parallel.fix.integration.state', { fixRunId, from: 'pending', to: 'applying' });
      await this.dispatchFixUnits(fix);
      return ok({ unit, parallelFix: fix, fix });
    } catch (error) {
      const now2 = this.now();
      const message = this.redact(error?.message || error?.error?.message || 'unit failed');
      const rateLimited = isRateLimitedError(error);
      const retryable = rateLimited || isTimeoutError(error);
      const canRetry = retryable && unit.attempts < 2;
      if (rateLimited) {
        const { cooldownUntil } = nextCooldownUntil({
          now: now2, attempt: unit.attempts, cooldownBaseMs: this.config.cooldownBaseMs,
        });
        this.emit('parallel.rate_limited', {
          targetId: this.unitKey(fixRunId, unitId), fixRunId, unitId,
          effectiveConcurrency: this.effectiveFor().effectiveConcurrency,
          cooldownUntil, attempts: unit.attempts,
        });
        unit.status = canRetry ? 'queued' : 'failed';
        if (canRetry) unit.cooldownUntil = cooldownUntil;
        else delete unit.cooldownUntil;
        unit.error = canRetry
          ? { code: 'PARALLEL_RATE_LIMITED', message, retryable: true }
          : { code: 'PARALLEL_RATE_LIMITED', message, ...(unit.cooldownUntil ? { cooldownUntil } : {}) };
        if (canRetry) {
          this.scheduler?.setCooldown?.(this.unitKey(fixRunId, unitId), cooldownUntil);
        } else {
          unit.finishedAt = this.iso(now2);
        }
      } else {
        unit.status = 'failed';
        delete unit.cooldownUntil;
        unit.error = {
          code: safeString(error?.code) || (Array.isArray(error?.violations) ? 'PARALLEL_CONFLICT' : 'FIX_UNIT_FAILED'),
          message,
          ...(Array.isArray(error?.violations) ? { violations: error.violations } : {}),
        };
        unit.finishedAt = this.iso(now2);
      }
      this.recalcFix(fix);
      await this.persistFix(fix);
      this.emit('parallel.fix.unit.state', {
        fixRunId, unitId, attempts: unit.attempts, from: 'running', to: unit.status,
        errorCode: unit.error?.code, cooldownUntil: unit.cooldownUntil,
      });
      if (unit.status === 'queued' && !(Number(unit.cooldownUntil) > now2)) await this.dispatchFixUnits(fix);
      return ok({ unit, parallelFix: fix, fix, error: unit.error });
    }
  },

  /** 集中集成门禁：串行应用 → 一次完整测试 → 单一提交 → headSha 校验 → 普通 push 一次 → 一轮独立复审。 */
  async fixIntegrate({ fixRunId, mode, testResult, commitSha, remoteHeadSha, reviewFindings, error, retryPush, conflictFiles, appliedUnits } = {}) {
    if (!this.isFixEnabled()) return this.fixDisabledError();
    if (!this.integrationEngine && !this.git) {
      return fail('PARALLEL_EXECUTOR_UNAVAILABLE', '隔离集成执行器（worktree / 测试 / git push）未接线，已拒绝执行集成与推送，防止未真实修改却误标推送或已解决。', { httpStatus: 503 });
    }
    const fix = await this.findFix(fixRunId);
    if (!fix) return fail('PARALLEL_NOT_FOUND', `parallel fix ${safeString(fixRunId)} not found`, { httpStatus: 404 });
    if (fix.cancelRequested === true || fix.status === 'cancelled') {
      return this.failFix('PARALLEL_CANCELLED', '并行修复已取消，不提交、不推送、不标 resolved', fix, {
        httpStatus: 409, cancelled: true,
      });
    }
    if (safeString(mode)) {
      if (!['parallel', 'serial'].includes(String(mode))) {
        return fail('PARALLEL_INVALID_INPUT', `invalid fix mode: ${mode}`, { httpStatus: 400 });
      }
      fix.mode = String(mode);
      if (fix.mode === 'serial') fix.fallbackUsed = true;
    }
    const integration = fix.integration || this.emptyIntegration();
    fix.integration = integration;
    const frozenHead = fix.snapshot?.headSha || '';

    // push_failed 显式重试：先校验 headSha，未变则开启新推送窗口 pushWindow+1，普通 push 一次。
    if (fix.status === 'push_failed' || integration.status === 'push_failed') {
      const observedHead = safeString(remoteHeadSha)
        || (typeof this.git?.fetchHead === 'function' ? safeString(await this.git.fetchHead(fix.prRef)) : '')
        || (typeof this.git?.headSha === 'function' ? safeString(await this.git.headSha(fix.prRef)) : '');
      if (observedHead && frozenHead && observedHead !== frozenHead) {
        fix.status = 'failed';
        integration.status = 'failed';
        integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: '远端 head 已漂移，拒绝重试推送，保留现场' };
        this.recalcFix(fix);
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_SNAPSHOT_DRIFT', integration.error.message, fix, { httpStatus: 409 });
      }
      integration.pushWindow = (Number(integration.pushWindow) || 1) + 1;
      integration.pushAttempts = 0;
      integration.pushed = false;
      if (error) {
        const errObj = error instanceof Error ? { code: error.code, message: error.message } : (isPlainObject(error) ? error : { message: String(error) });
        if (isDriftError(errObj)) {
          integration.status = 'push_failed';
          integration.pushAttempts = 1;
          integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: this.redact(errObj.message || 'headSha 漂移，拒绝重试推送') };
          fix.status = 'push_failed';
          fix.error = integration.error;
          await this.persistFix(fix);
          return this.failFix('PARALLEL_SNAPSHOT_DRIFT', integration.error.message, fix, { httpStatus: 409 });
        }
        if (!isRateLimitedError(errObj)) {
          integration.status = 'push_failed';
          integration.pushed = false;
          integration.pushAttempts = 1;
          integration.error = { code: 'push_failed', message: this.redact(errObj.message || '普通 push 重试失败') };
          fix.status = 'push_failed';
          fix.error = integration.error;
          await this.persistFix(fix);
          this.emit('parallel.fix.integration.state', {
            fixRunId, from: 'push_failed', to: 'push_failed', errorCode: 'push_failed',
            pushed: false, pushAttempts: integration.pushAttempts, pushWindow: integration.pushWindow,
          });
          return this.failFix('push_failed', integration.error.message, fix, { httpStatus: 409 });
        }
      }
      integration.status = 'pushed';
      integration.pushAttempts = 1;
      integration.pushed = true;
      integration.reviewRound = (Number(integration.reviewRound) || 0) + 1;
      integration.status = 'reviewing';
      integration.error = null;
      fix.status = 'reviewing';
      fix.error = null;
      await this.persistFix(fix);
      this.emit('parallel.fix.integration.state', {
        fixRunId, from: 'push_failed', to: 'reviewing',
        pushed: true, pushAttempts: 1, pushWindow: integration.pushWindow,
      });
      if (!error && typeof this.integrationEngine?.push !== 'function') {
        return this.fixIntegrate({ fixRunId, reviewFindings });
      }
      if (!error) {
        const pushResult = await this.integrationEngine.push({ fixRunId, fix, commitSha: integration.commitSha, headSha: frozenHead });
        if (pushResult && (pushResult.ok === false || pushResult.pushed === false)) {
          const pushMessage = this.redact(pushResult.error?.message || pushResult.message || '普通 push 重试失败');
          integration.status = 'push_failed';
          integration.pushed = false;
          integration.error = { code: 'push_failed', message: pushMessage };
          fix.status = 'push_failed';
          fix.error = integration.error;
          await this.persistFix(fix);
          this.emit('parallel.fix.integration.state', {
            fixRunId, from: 'reviewing', to: 'push_failed', errorCode: 'push_failed',
            pushed: false, pushAttempts: integration.pushAttempts, pushWindow: integration.pushWindow,
          });
          return this.failFix('push_failed', pushMessage, fix, { httpStatus: 409 });
        }
      }
      return this.fixIntegrate({ fixRunId, reviewFindings });
    }

    // 前置：全部 unit completed 才允许进入集成。
    const incomplete = (fix.units || []).filter((u) => u.status !== 'completed');
    if (incomplete.length > 0) {
      return this.failFix('PARALLEL_SHARD_INCOMPLETE', '存在未完成的 unit，禁止进入集成', fix, {
        httpStatus: 409, incompleteUnits: incomplete.map((u) => u.unitId),
      });
    }
    if (integration.status === 'reviewed' || fix.status === 'completed') {
      return ok({ parallelFix: fix, fix, resolvedPatch: null });
    }

    const applyOrder = [...(integration.applyOrder || fix.units.map((u) => u.applyOrder))].sort(byteCompare);
    integration.applyOrder = applyOrder;
    if (integration.status === 'pending') integration.status = 'applying';
    const before = integration.status;

    // 显式冲突 / 错误上报（不自动解冲突、不提交、不推送、不标 resolved）。
    if (error) {
      const errObj = error instanceof Error ? { code: error.code, message: error.message } : (isPlainObject(error) ? error : { message: String(error) });
      if (errObj.code === 'retryFailed' || errObj.action === 'retryFailed') {
        return this.fixRetryFailedUnits({ fixRunId, unitIds: errObj.unitIds });
      }
      if (isDriftError(errObj)) {
        integration.status = 'failed';
        integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: this.redact(errObj.message || '快照漂移，拒绝集成') };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_SNAPSHOT_DRIFT', integration.error.message, fix, { httpStatus: 409 });
      }
      const isConflict = errObj.code === 'PARALLEL_CONFLICT' || Array.isArray(conflictFiles) && conflictFiles.length > 0;
      integration.status = isConflict ? 'conflict' : 'failed';
      integration.conflictFiles = Array.isArray(conflictFiles) ? conflictFiles : (Array.isArray(errObj.conflictFiles) ? errObj.conflictFiles : []);
      integration.appliedUnits = Array.isArray(appliedUnits) ? appliedUnits : (integration.appliedUnits || []);
      integration.error = {
        code: isConflict ? 'PARALLEL_CONFLICT' : 'PARALLEL_INTEGRATION_FAILED',
        message: this.redact(errObj.message || integration.error?.message || 'integration failed'),
      };
      fix.status = 'failed';
      fix.error = integration.error;
      await this.persistFix(fix);
      await this.releaseFixTargetLock(fix);
      this.emit('parallel.fix.integration.state', { fixRunId, from: before, to: integration.status, errorCode: integration.error.code });
      return this.failFix(integration.error.code, integration.error.message, fix, { httpStatus: 409 });
    }

    // 串行应用全部 unit（按 applyOrder，与完成先后无关）；注入 integrationEngine.applyUnits 可执行真实 git apply。
    if (['pending', 'applying'].includes(integration.status)) {
      let applyResult = { appliedUnits: applyOrder, conflictFiles: [] };
      if (typeof this.integrationEngine?.applyUnits === 'function') {
        applyResult = await this.integrationEngine.applyUnits({ fixRunId, fix, applyOrder }) || applyResult;
      }
      if (isDriftError(applyResult?.error)) {
        integration.status = 'failed';
        integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: this.redact(applyResult.error.message || '快照漂移') };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_SNAPSHOT_DRIFT', integration.error.message, fix, { httpStatus: 409 });
      }
      integration.appliedUnits = Array.isArray(applyResult?.appliedUnits) ? applyResult.appliedUnits : applyOrder;
      integration.conflictFiles = Array.isArray(applyResult?.conflictFiles) ? applyResult.conflictFiles : [];
      if (applyResult?.ok === false || integration.conflictFiles.length > 0) {
        const isConflict = integration.conflictFiles.length > 0 || applyResult?.error?.code === 'PARALLEL_CONFLICT';
        integration.status = isConflict ? 'conflict' : 'failed';
        integration.error = {
          code: isConflict ? 'PARALLEL_CONFLICT' : 'PARALLEL_INTEGRATION_FAILED',
          message: this.redact(applyResult?.error?.message || '集成应用失败或发生冲突，未提交、未推送'),
        };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        this.emit('parallel.fix.integration.state', { fixRunId, from: before, to: integration.status, errorCode: integration.error.code });
        return this.failFix(integration.error.code, integration.error.message, fix, { httpStatus: 409 });
      }
      integration.status = 'applied';
      this.emit('parallel.fix.integration.state', { fixRunId, from: before, to: 'applied', applyOrder });
    }

    // 完整测试：仅在最终集成结果上执行一次；失败保留现场、不提交、不推送、不标 resolved。
    if (integration.status === 'applied') {
      let result = testResult;
      if (result === undefined && typeof this.integrationEngine?.runTests === 'function') {
        result = await this.integrationEngine.runTests({ fixRunId, fix });
      }
      integration.testResult = result ?? null;
      const passed = typeof result === 'object' && result !== null
        ? result.ok === true || result.passed === true
        : result === true;
      if (result !== undefined && !passed) {
        integration.status = 'test_failed';
        integration.error = {
          code: isDriftError(result?.error) ? 'PARALLEL_SNAPSHOT_DRIFT' : 'PARALLEL_INTEGRATION_FAILED',
          message: this.redact(result?.message || '完整测试未通过，未提交、未推送'),
        };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        this.emit('parallel.fix.integration.state', { fixRunId, from: 'applied', to: integration.status, errorCode: integration.error.code });
        return this.failFix(integration.error.code, integration.error.message, fix, { httpStatus: 409 });
      }
      if (passed || result === undefined) {
        integration.status = 'committed';
        integration.commitSha = safeString(commitSha) || (typeof this.integrationEngine?.commit === 'function'
          ? safeString(await this.integrationEngine.commit({ fixRunId, fix, applyOrder })) : null);
        this.emit('parallel.fix.integration.state', {
          fixRunId, from: 'applied', to: 'committed', commitSha: integration.commitSha,
        });
      }
    }

    // 推送前 headSha 校验 + 普通 push 一次（无 force / 不改写历史 / 不自动合并）。
    if (integration.status === 'committed') {
      const observedHead = safeString(remoteHeadSha)
        || (typeof this.git?.fetchHead === 'function' ? safeString(await this.git.fetchHead(fix.prRef)) : '')
        || (typeof this.git?.headSha === 'function' ? safeString(await this.git.headSha(fix.prRef)) : '');
      if (observedHead && frozenHead && observedHead !== frozenHead) {
        integration.status = 'failed';
        integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: '推送前 headSha 校验失败，拒绝推送，保留本地提交与现场' };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_SNAPSHOT_DRIFT', integration.error.message, fix, { httpStatus: 409 });
      }
      let pushFailed = false;
      let pushMessage = '普通 push 失败，保留本地集成提交与现场，不自动重试';
      if (typeof this.integrationEngine?.push === 'function') {
        const pushResult = await this.integrationEngine.push({ fixRunId, fix, commitSha: integration.commitSha, headSha: frozenHead });
        if (pushResult && (pushResult.ok === false || pushResult.pushed === false)) {
          pushFailed = true;
          pushMessage = this.redact(pushResult.error?.message || pushResult.message || pushMessage);
        }
      }
      integration.pushAttempts = 1;
      if (pushFailed) {
        integration.status = 'push_failed';
        integration.pushed = false;
        integration.error = { code: 'push_failed', message: pushMessage };
        fix.status = 'push_failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        // push_failed 为可重试非终态，保留目标锁，等待用户显式重试。
        this.emit('parallel.fix.integration.state', {
          fixRunId, from: 'committed', to: 'push_failed', errorCode: 'push_failed',
          pushed: false, pushAttempts: 1, pushWindow: integration.pushWindow,
        });
        return this.failFix('push_failed', pushMessage, fix, { httpStatus: 409 });
      }
      integration.status = 'pushed';
      integration.pushed = true;
      integration.error = null;
      integration.reviewRound = (Number(integration.reviewRound) || 0) + 1;
      integration.reviewedHeadSha = integration.commitSha || frozenHead;
      integration.status = 'reviewing';
      fix.status = 'reviewing';
      this.emit('parallel.fix.integration.state', {
        fixRunId, from: 'committed', to: 'reviewing',
        pushed: true, pushAttempts: 1, pushWindow: integration.pushWindow,
      });
    }

    // 一轮独立只读复审：仅明确未再报告才写 resolvedFindingIds 并回写 ledger。
    if (integration.status === 'reviewing') {
      const candidateIds = [...new Set((fix.units || []).flatMap((u) => u.findingIds || []).map(String))];
      if (reviewFindings === undefined && typeof this.integrationEngine?.review === 'function') {
        reviewFindings = await this.integrationEngine.review({
          fixRunId, fix, findingIds: candidateIds, reviewRound: integration.reviewRound,
        });
      }
      if (reviewFindings && (reviewFindings.ok === false || reviewFindings.inconclusive === true || reviewFindings.timedOut === true)) {
        integration.reviewInconclusive = true;
        integration.resolvedFindingIds = [];
        integration.status = 'failed';
        integration.error = {
          code: 'PARALLEL_INTEGRATION_FAILED',
          message: this.redact(reviewFindings.error?.message || '独立只读复审未确认，不标 resolved'),
        };
        fix.status = 'failed';
        fix.error = integration.error;
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_INTEGRATION_FAILED', integration.error.message, fix, { httpStatus: 409 });
      }
      const reported = Array.isArray(reviewFindings) ? reviewFindings
        : (Array.isArray(reviewFindings?.findings) ? reviewFindings.findings : []);
      const reportedIds = new Set(reported.map((f) => String(f?.id ?? f?.findingId ?? '')));
      const resolvedFindingIds = candidateIds.filter((id) => !reportedIds.has(id));
      integration.resolvedFindingIds = resolvedFindingIds;
      integration.reviewInconclusive = false;
      integration.status = 'reviewed';
      integration.error = null;
      fix.status = 'completed';
      fix.error = null;
      const resolvedPatch = this.buildResolvedPatch(fix, resolvedFindingIds);
      const writeback = await this.writeResolvedLedger(fix, resolvedFindingIds);
      const finalPatch = writeback?.resolvedPatch || resolvedPatch;
      fix.resolvedPatch = finalPatch;
      await this.persistFix(fix);
      await this.releaseFixTargetLock(fix);
      this.emit('parallel.fix.integration.state', {
        fixRunId, from: 'reviewing', to: 'reviewed',
        reviewRound: integration.reviewRound, resolvedFindingIds,
        ledgerWritten: writeback?.written === true,
      });
      return ok({
        parallelFix: fix,
        fix,
        resolvedPatch: finalPatch,
        ledgerWritten: writeback?.written === true,
      });
    }
    return ok({ parallelFix: fix, fix, resolvedPatch: null });
  },

  /** 仅重试失败单元：只重放失败 unit，已完成 unit 不重跑，不额外计轮；集成回到 pending。 */
  async fixRetryFailedUnits({ fixRunId, unitIds } = {}) {
    const fix = await this.findFix(fixRunId);
    if (!fix) return fail('PARALLEL_NOT_FOUND', `parallel fix ${safeString(fixRunId)} not found`, { httpStatus: 404 });
    const targets = Array.isArray(unitIds) && unitIds.length
      ? new Set(unitIds.map(String))
      : new Set((fix.units || []).filter((u) => u.status === 'failed').map((u) => u.unitId));
    let retried = 0;
    for (const unit of fix.units || []) {
      if (!targets.has(unit.unitId) || unit.status !== 'failed') continue;
      unit.status = 'queued';
      unit.retryCount = (Number(unit.retryCount) || 0) + 1;
      unit.error = null;
      unit.finishedAt = null;
      delete unit.cooldownUntil;
      retried += 1;
    }
    fix.integration = this.emptyIntegration({ applyOrder: (fix.units || []).map((u) => u.applyOrder), headShaBefore: fix.snapshot?.headSha || null });
    fix.cancelRequested = false;
    this.recalcFix(fix);
    await this.persistFix(fix);
    await this.dispatchFixUnits(fix);
    return ok({ parallelFix: fix, fix, retried });
  },

  async pumpDueFixCooldowns() {
    for (const fix of [...this.fixes.values()]
      .filter((f) => !TERMINAL_FIX_STATUSES.has(f.status) && f.cancelRequested !== true)
      .sort((a, b) => (a.createdAtMs ?? this.now()) - (b.createdAtMs ?? this.now()) || byteCompare(a.fixRunId, b.fixRunId))) {
      const unit = (fix.units || []).find((u) =>
        u.status === 'queued' && Number(u.cooldownUntil) > 0 && this.now() >= Number(u.cooldownUntil)
        && !this.scheduler?.retryDispatched?.has?.(this.unitKey(fix.fixRunId, u.unitId)));
      if (!unit) continue;
      await this.dispatchFixUnit(fix, unit);
      this.scheduler?.cooldown?.delete?.(this.unitKey(fix.fixRunId, unit.unitId));
      return;
    }
  },

  /** 取消：停止 unit/集成/推送，不提交、不推送、不标 resolved，释放目标锁。 */
  async cancelFix({ fixRunId, idempotencyKey } = {}) {
    const fix = await this.findFix(fixRunId);
    if (!fix) return fail('PARALLEL_NOT_FOUND', `parallel fix ${safeString(fixRunId)} not found`, { httpStatus: 404 });
    if (fix.cancelRequested === true || fix.status === 'cancelled') {
      return ok({ parallelFix: fix, fix, idempotent: true });
    }
    const from = fix.status;
    const cancelKey = makeIdempotencyKeys({ targetId: fix.fixRunId }).cancelKey;
    fix.cancelRequested = true;
    fix.epoch = (Number(fix.epoch) || 0) + 1;
    for (const unit of fix.units || []) {
      if (['queued', 'running'].includes(unit.status)) {
        const unitFrom = unit.status;
        unit.status = 'cancelled';
        unit.finishedAt = this.iso();
        delete unit.cooldownUntil;
        this.scheduler?.cancel?.(this.unitKey(fix.fixRunId, unit.unitId));
        this.emit('parallel.fix.unit.state', { fixRunId: fix.fixRunId, unitId: unit.unitId, from: unitFrom, to: 'cancelled' });
      }
    }
    if (fix.integration) {
      fix.integration.status = 'cancelled';
      fix.integration.pushed = false;
      fix.integration.resolvedFindingIds = [];
    }
    fix.status = 'cancelled';
    fix.finishedAt = this.iso();
    await this.persistFix(fix);
    await this.releaseFixTargetLock(fix);
    this.emit('parallel.cancel', {
      targetId: fix.fixRunId, from, to: 'cancelled', reason: 'fix cancel', cancelKey,
      idempotencyKey: safeString(idempotencyKey) || undefined,
    });
    return ok({ parallelFix: fix, fix });
  },

  /** 对外统一入口：上报 unit 结果（findings 兼容 changedFiles），或触发注入 unitEngine 执行。 */
  async fixRunUnit({ fixRunId, unitId, findings, changedFiles, error, retry, commitSha } = {}) {
    if (!this.isFixEnabled()) return this.fixDisabledError();
    const fix = await this.findFix(fixRunId);
    if (!fix) return fail('PARALLEL_NOT_FOUND', `parallel fix ${safeString(fixRunId)} not found`, { httpStatus: 404 });
    const unit = (fix.units || []).find((u) => u.unitId === unitId);
    if (!unit) return fail('PARALLEL_NOT_FOUND', `unit ${safeString(unitId)} not found in fix ${fixRunId}`, { httpStatus: 404 });

    if (retry === true && unit.status === 'failed') {
      return this.fixRetryFailedUnits({ fixRunId, unitIds: [unitId] });
    }
    if (error) {
      const errObj = error instanceof Error ? { code: error.code, message: error.message } : (isPlainObject(error) ? error : { message: String(error) });
      if (isDriftError(errObj)) {
        fix.status = 'failed';
        fix.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: this.redact(errObj.message || '快照漂移') };
        for (const u of fix.units || []) {
          if (['queued', 'running'].includes(u.status)) {
            u.status = 'cancelled';
            u.finishedAt = this.iso();
            delete u.cooldownUntil;
          }
        }
        fix.integration = this.emptyIntegration({ status: 'failed', applyOrder: (fix.units || []).map((u) => u.applyOrder), error: fix.error });
        await this.persistFix(fix);
        await this.releaseFixTargetLock(fix);
        return this.failFix('PARALLEL_SNAPSHOT_DRIFT', fix.error.message, fix, { httpStatus: 409 });
      }
      const rateLimited = isRateLimitedError(errObj);
      const maxAttempts = 2;
      const canRetry = rateLimited && unit.attempts < maxAttempts && !(Number(unit.cooldownUntil) > this.now());
      const now = this.now();
      let errorCode = safeString(errObj.code) || 'FIX_UNIT_FAILED';
      if (rateLimited) {
        const { cooldownUntil } = nextCooldownUntil({
          now, attempt: Math.max(1, unit.attempts + 1), cooldownBaseMs: this.config.cooldownBaseMs,
        });
        this.emit('parallel.rate_limited', {
          targetId: this.unitKey(fixRunId, unitId), fixRunId, unitId,
          effectiveConcurrency: this.effectiveFor().effectiveConcurrency,
          cooldownUntil, attempts: unit.attempts + 1,
        });
        unit.status = canRetry ? 'queued' : 'failed';
        if (canRetry) {
          unit.cooldownUntil = cooldownUntil;
          unit.attempts += 1;
          this.scheduler?.setCooldown?.(this.unitKey(fixRunId, unitId), cooldownUntil);
          errorCode = 'PARALLEL_RATE_LIMITED';
        } else {
          delete unit.cooldownUntil;
          unit.finishedAt = this.iso(now);
          errorCode = 'PARALLEL_RATE_LIMITED';
        }
      } else {
        unit.status = 'failed';
        delete unit.cooldownUntil;
        unit.finishedAt = this.iso(now);
      }
      unit.error = { code: errorCode, message: this.redact(errObj.message || 'unit failed') };
      this.recalcFix(fix);
      await this.persistFix(fix);
      this.emit('parallel.fix.unit.state', {
        fixRunId, unitId, attempts: unit.attempts, from: 'running', to: unit.status,
        errorCode: unit.error.code, cooldownUntil: unit.cooldownUntil,
      });
      return ok({ unit, parallelFix: fix, fix, error: unit.error });
    }

    const reportedFiles = Array.isArray(changedFiles) ? changedFiles
      : (Array.isArray(findings) ? findings.map((f) => f?.file ?? f?.path).filter(Boolean) : null);
    if (reportedFiles === null) {
      const res = await this.runFixUnit(fixRunId, unitId, fix.epoch ?? 0);
      if (res?.drifted) return this.failFix('PARALLEL_SNAPSHOT_DRIFT', fix.error?.message || '快照漂移', fix, { httpStatus: 409 });
      return ok(res);
    }
    const boundary = checkUnitWriteBoundary(unit, reportedFiles);
    if (!boundary.ok) {
      unit.status = 'failed';
      unit.error = {
        code: 'PARALLEL_CONFLICT',
        message: `unit ${unitId} 越界写入：${boundary.violations.join(', ')}`,
        violations: boundary.violations,
      };
      unit.finishedAt = this.iso();
      this.recalcFix(fix);
      await this.persistFix(fix);
      this.emit('parallel.fix.unit.state', { fixRunId, unitId, to: 'failed', errorCode: 'PARALLEL_CONFLICT' });
      return ok({ unit, parallelFix: fix, fix, error: unit.error });
    }
    const from = unit.status;
    unit.status = 'completed';
    unit.attempts += 1;
    unit.changedFiles = reportedFiles;
    unit.commitSha = safeString(commitSha) || unit.commitSha || null;
    unit.error = null;
    unit.startedAt = unit.startedAt || this.iso();
    unit.finishedAt = this.iso();
    delete unit.cooldownUntil;
    this.recalcFix(fix);
    await this.persistFix(fix);
    this.emit('parallel.fix.unit.state', { fixRunId, unitId, attempts: unit.attempts, from, to: 'completed', commitSha: unit.commitSha });
    if (fix.status === 'integrating') await this.dispatchFixUnits(fix);
    return ok({ unit, parallelFix: fix, fix });
  },

  /** 中断恢复：running unit 重置 queued；pushing 不自动重推（按远端 head 三分支判定）。 */
  async recoverFixes(pending) {
    const list = (Array.isArray(pending) ? pending : [])
      .filter((f) => f && safeString(f.fixRunId) && Array.isArray(f.units))
      .sort((a, b) => byteCompare(a.createdAt ?? '', b.createdAt ?? '') || byteCompare(a.fixRunId, b.fixRunId));
    const recovered = [];
    const now = this.now();
    for (const loaded of list) {
      const fix = this.fixes.get(loaded.fixRunId) || loaded;
      this.fixes.set(fix.fixRunId, fix);
      fix.epoch = (Number(fix.epoch) || 0) + 1;
      fix.cancelRequested = fix.cancelRequested === true || fix.status === 'cancelled';
      for (const unit of fix.units) {
        if (fix.cancelRequested === true) {
          if (['queued', 'running'].includes(unit.status)) {
            unit.status = 'cancelled';
            unit.finishedAt = this.iso(now);
            delete unit.cooldownUntil;
          }
        } else if (unit.status === 'running') {
          unit.status = 'queued';
          delete unit.cooldownUntil;
          unit.workerIndex = -1;
        }
      }

      const integration = fix.integration || this.emptyIntegration();
      fix.integration = integration;
      if (fix.cancelRequested === true) {
        integration.status = 'cancelled';
        integration.pushed = false;
        integration.resolvedFindingIds = [];
      } else if (integration.status === 'pushed' || fix.status === 'pushing') {
        // §10.4：pushing 中断绝不自动重推，按远端 head 三分支处理。
        const remoteHead = typeof this.git?.fetchHead === 'function'
          ? safeString(await this.git.fetchHead(fix.prRef).catch(() => ''))
          : (typeof this.git?.headSha === 'function' ? safeString(await this.git.headSha(fix.prRef).catch(() => '')) : '');
        const commitSha = safeString(integration.commitSha);
        const frozenHead = safeString(fix.snapshot?.headSha);
        if (commitSha && remoteHead === commitSha) {
          integration.status = 'reviewing';
          integration.pushed = true;
          integration.pushAttempts = Math.max(1, Number(integration.pushAttempts) || 1);
          integration.reviewRound = (Number(integration.reviewRound) || 0) + 1;
          fix.status = 'reviewing';
        } else if (!remoteHead || remoteHead === frozenHead) {
          integration.status = 'push_failed';
          integration.pushed = false;
          integration.error = { code: 'push_failed', message: 'push interrupted' };
          fix.status = 'push_failed';
          fix.error = integration.error;
        } else {
          integration.status = 'failed';
          integration.pushed = false;
          integration.error = { code: 'PARALLEL_SNAPSHOT_DRIFT', message: '远端 head 未知变化，拒绝推送，保留现场' };
          fix.status = 'failed';
          fix.error = integration.error;
        }
      }

      this.recalcFix(fix);
      await this.persistFix(fix);
      // 恢复不自动重推：pushing 中断后已判定 pushing/push_failed/reviewing 的现场保持，
      // 不用 unit 聚合状态覆盖集成阶段状态。
      if (integration.status !== 'pending' && !TERMINAL_FIX_STATUSES.has(fix.status)) {
        const phase = {
          applying: 'integrating', applied: 'testing', committed: 'pushing',
          pushed: 'reviewing', push_failed: 'push_failed', reviewing: 'reviewing',
          conflict: 'failed', test_failed: 'failed', failed: 'failed', cancelled: 'cancelled',
        }[integration.status];
        if (phase) fix.status = phase;
      }
      recovered.push(fix.fixRunId);
      this.emit('parallel.fix.recovered', { fixRunId: fix.fixRunId, status: fix.status, integrationStatus: integration.status });
      if (TERMINAL_FIX_STATUSES.has(fix.status) || fix.status === 'push_failed' || fix.integration.status === 'pushed') {
        // push_failed 保留目标锁等待用户显式重试；其余终态释放。
        if (TERMINAL_FIX_STATUSES.has(fix.status)) await this.releaseFixTargetLock(fix);
      } else if (fix.integration.status === 'pending') {
        await this.dispatchFixUnits(fix);
        await this.pumpDueFixCooldowns();
      }
    }
    this._recoveredFixes = recovered;
    return recovered;
  },
});
