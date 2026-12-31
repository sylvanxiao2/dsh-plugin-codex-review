/**
 * codex-review 并行控制面纯函数核心（设计文档 §7–§10）。
 *
 * 约束：仅使用 node:crypto 与纯函数；无 fs / git / 模型 / 网络 I/O。
 * 所有时间相关函数均通过参数注入 now / clock，保证确定性与可测试性。
 *
 * 不确定口径（实现时冻结，供上层服务与测试共享）：
 * 1. `line` 缺省按 0 参与指纹与排序（与 review-service.js normalizeFindings 的 line 缺省 0 一致）；
 *    line 为数字字符串时按十进制整数归一，非法值按 0。
 * 2. `normalizeParallelConfig` 对整数型配置项：非有限数/非整数回退默认，
 *    超出 [1,8] 钳制并标记 `clamped:true` 与 `effective`；`exposeParallelControls`
 *    为顶层补充字段（不属于 parallel.*，默认 false），只控制工具/对话面暴露。
 * 3. `planShards` 接受结构化 diff 输入（files[]，每文件含 path、bytes/hunks）；
 *    单文件 diff 字节数超过 `hunkSplitMinBytes`（严格大于，默认 12000）时按 hunk
 *    贪心合并拆片，否则整文件一片；普通字节序排序使用 Buffer.compare（避免 locale 差异）。
 * 4. `hunk` 的 startLine/endLine 为新文件绝对行号；纯删除 hunk 无新侧行号时
 *    回退旧侧行号并以 `side:'old'` 标注（仅元数据，不改字段名）。
 * 5. `aggregateReview` 的完整性校验要求：快照一致、expected 分片集合与结果集合
 *    完全一致且均为 completed、每条 finding 的 file/line 落在该分片覆盖范围内。
 *    任一不满足 → `complete:false`、`verdict:'incomplete'`，绝不输出 `clean`。
 * 6. `groupFixUnits` 的输入 finding 若 `status` 非 open/still_open、`severity` 非阻塞、
 *    或文件路径非法/缺失，均不派发并如实列入 `unassignedFindingIds` / `invalidFindingIds`。
 */

import { createHash } from 'node:crypto';

export const GLOBAL_MAX = 8;
export const COOLDOWN_CAP_MS = 300000;
export const RECOVER_SUCCESS_STREAK = 8;

export const SEVERITY_RANK = Object.freeze({
  blocker: 4,
  high: 3,
  medium: 2,
  low: 1,
});

export const DEFAULT_BLOCKING_SEVERITIES = Object.freeze(['blocker', 'high']);

export const DEFAULT_PARALLEL_CONFIG = Object.freeze({
  enabled: false,
  multiPr: false,
  reviewShards: false,
  fixUnits: false,
  maxWorkers: 4,
  maxShardsPerWorker: 4,
  maxAutoRetries: 1,
  cooldownBaseMs: 30000,
  hunkSplitMinBytes: 12000,
  parallelKeepFailedWorktreeDays: 7,
  exposeParallelControls: false,
});

const INT_FIELDS = Object.freeze({
  maxWorkers: { min: 1, max: 8, fallback: 4 },
  maxShardsPerWorker: { min: 1, max: 8, fallback: 4 },
  maxAutoRetries: { min: 0, max: 1, fallback: 1 },
  cooldownBaseMs: { min: 1, max: Number.MAX_SAFE_INTEGER, fallback: 30000 },
  hunkSplitMinBytes: { min: 1, max: Number.MAX_SAFE_INTEGER, fallback: 12000 },
  parallelKeepFailedWorktreeDays: { min: 1, max: Number.MAX_SAFE_INTEGER, fallback: 7 },
});

const BOOL_FIELDS = Object.freeze([
  'enabled', 'multiPr', 'reviewShards', 'fixUnits', 'exposeParallelControls',
]);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sha256Hex(text) {
  return createHash('sha256').update(String(text), 'utf8').digest('hex');
}

function byteCompare(a, b) {
  const left = Buffer.from(String(a), 'utf8');
  const right = Buffer.from(String(b), 'utf8');
  return Buffer.compare(left, right);
}

function normalizeInt(value, spec, clamped) {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return spec.fallback;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return spec.fallback;
  const int = Math.trunc(num);
  if (int < spec.min) return spec.fallback;
  if (int > spec.max) {
    clamped.add(true);
    return spec.max;
  }
  return int;
}

/**
 * 规范化并行配置。parallel.* 嵌套对象为唯一真源；exposeParallelControls 为顶层补充字段。
 * 返回扁平有效配置 + `effective` + `clamped`；配置层 >8 钳制为 8 并标记 clamped:true。
 */
export function normalizeParallelConfig(config = {}) {
  const src = isPlainObject(config) ? config : {};
  const parallel = isPlainObject(src.parallel) ? src.parallel : {};
  const clamped = new Set();
  const out = {};

  for (const key of BOOL_FIELDS) {
    const raw = key === 'exposeParallelControls' ? src.exposeParallelControls : parallel[key];
    out[key] = raw === true;
  }
  for (const [key, spec] of Object.entries(INT_FIELDS)) {
    out[key] = normalizeInt(parallel[key], spec, clamped);
  }
  const isClamped = clamped.size > 0;
  return {
    ...out,
    clamped: isClamped,
    effective: {
      maxWorkers: out.maxWorkers,
      maxShardsPerWorker: out.maxShardsPerWorker,
      maxAutoRetries: out.maxAutoRetries,
      cooldownBaseMs: out.cooldownBaseMs,
      hunkSplitMinBytes: out.hunkSplitMinBytes,
      parallelKeepFailedWorktreeDays: out.parallelKeepFailedWorktreeDays,
      clamped: isClamped,
    },
  };
}

/** L2 启用门槛：changedFiles >= 12 或 diffBytes >= 40000（含等号、或关系）。 */
export function isShardEligible({ changedFiles = 0, diffBytes = 0, config = {}, enabled = true } = {}, rule = {}) {
  const minChangedFiles = rule.minChangedFiles ?? 12;
  const minDiffBytes = rule.minDiffBytes ?? 40000;
  const cfg = config?.parallel ? normalizeParallelConfig(config) : null;
  if (enabled === false) return false;
  if (cfg && !(cfg.enabled && cfg.reviewShards)) return false;
  const files = Number(changedFiles);
  const bytes = Number(diffBytes);
  return (Number.isFinite(files) && files >= minChangedFiles)
    || (Number.isFinite(bytes) && bytes >= minDiffBytes);
}

/** 仓库根相对 POSIX 路径归一：去首尾空白、统一 '/'、去前导 './'、折叠重复 '/'。 */
export function normalizePath(value) {
  const trimmed = String(value ?? '').trim().replace(/\\/g, '/');
  const collapsed = trimmed.replace(/\/{2,}/g, '/').replace(/^\.\/(?:\.\/)*/, '');
  return collapsed.replace(/^\/+|\/+$/g, '');
}

/** Unicode NFKC → 小写 → 折叠连续空白 → 去首尾空白与末尾句点。 */
export function normalizeTitle(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.。]+$/u, '');
}

/** 严重级归一，沿用 review-service.js 既有口径。 */
export function normalizeSeverity(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (['blocker', 'critical', 'fatal', 'p0'].includes(raw)) return 'blocker';
  if (['high', 'error', 'major', 'p1'].includes(raw)) return 'high';
  if (['low', 'info', 'minor', 'nit', 'p3'].includes(raw)) return 'low';
  return 'medium';
}

/** finding 行号归一：缺省按 0（与既有 normalizeFindings 一致），数字字符串转整数，非法值按 0。 */
export function normalizeLine(value) {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.trunc(num);
}

/**
 * 去重指纹：'sha256:' + sha256Hex(normalizePath(file) + '\n' + String(line) + '\n' + normalizeTitle(title))。
 * 严重级不参与指纹；line 缺省按 0。
 */
export function dedupeKey(finding = {}) {
  const file = normalizePath(finding.file ?? finding.path ?? '');
  const line = normalizeLine(finding.line ?? finding.lineNumber ?? 0);
  const title = normalizeTitle(finding.title ?? '');
  return 'sha256:' + sha256Hex(`${file}\n${String(line)}\n${title}`);
}

function normalizeFileInput(fileInput, index) {
  const raw = isPlainObject(fileInput) ? fileInput : { path: String(fileInput ?? '') };
  const path = normalizePath(raw.path ?? raw.file ?? '');
  const hunks = Array.isArray(raw.hunks)
    ? raw.hunks.map((hunk, hunkIndex) => ({
      hunkIndex: Number.isInteger(hunk?.hunkIndex) ? hunk.hunkIndex : hunkIndex,
      startLine: normalizeLine(hunk?.startLine ?? hunk?.newStartLine ?? hunk?.oldStartLine),
      endLine: normalizeLine(hunk?.endLine ?? hunk?.newEndLine ?? hunk?.oldEndLine),
      oldStartLine: normalizeLine(hunk?.oldStartLine),
      oldEndLine: normalizeLine(hunk?.oldEndLine),
      bytes: Number.isFinite(Number(hunk?.bytes)) ? Math.max(0, Math.trunc(Number(hunk.bytes))) : 0,
      side: hunk?.side === 'old' || (hunk?.startLine === undefined && hunk?.newStartLine === undefined)
        ? 'old' : 'new',
    }))
    : [];
  const bytes = Number.isFinite(Number(raw.bytes))
    ? Math.max(0, Math.trunc(Number(raw.bytes)))
    : hunks.reduce((sum, h) => sum + h.bytes, 0);
  return { path, bytes, hunks, binary: raw.binary === true, deleted: raw.deleted === true };
}

function shardCoverage(shard) {
  return {
    file: shard.file,
    hunkIndex: shard.hunkIndex,
    startLine: shard.startLine,
    endLine: shard.endLine,
    side: shard.side,
  };
}

/**
 * 确定性拆片计划。输入 diff = { files:[{ path, bytes?, hunks?:[{ startLine, endLine, bytes, ... }] }] }。
 * 编号按 (文件路径字节序, hunkIndex) 升序：s00, s01, ...；workerIndex = i mod W；
 * wave = floor(i / (W * maxShardsPerWorker))；hunk 行号为文件绝对行号。
 */
export function planShards(diff = {}, config = {}) {
  const cfg = normalizeParallelConfig(config);
  const files = (Array.isArray(diff.files) ? diff.files : [])
    .map(normalizeFileInput)
    .sort((a, b) => byteCompare(a.path, b.path));
  const minBytes = cfg.hunkSplitMinBytes;
  const pieces = [];

  for (const file of files) {
    if (!file.path) continue;
    const needsHunkSplit = file.hunks.length > 1 && file.bytes > minBytes;
    if (!needsHunkSplit) {
      const hunk = file.hunks[0];
      pieces.push({
        kind: 'file',
        file: file.path,
        hunkIndex: undefined,
        hunkIndexes: file.hunks.map((h) => h.hunkIndex),
        startLine: hunk?.startLine,
        endLine: hunk?.endLine,
        side: hunk?.side,
        bytes: file.bytes,
        coverageFiles: [file.path],
      });
      continue;
    }
    // 大文件：按 hunk 边界贪心合并相邻且合计不超过阈值的小 hunk，确定性可复现。
    let bucket = [];
    let bucketBytes = 0;
    const flush = () => {
      if (!bucket.length) return;
      const first = bucket[0];
      const last = bucket[bucket.length - 1];
      pieces.push({
        kind: 'hunk',
        file: file.path,
        hunkIndex: first.hunkIndex,
        startLine: first.startLine,
        endLine: last.endLine,
        side: first.side === 'old' && last.side === 'old' ? 'old' : 'new',
        hunkIndexes: bucket.map((h) => h.hunkIndex),
        bytes: bucketBytes,
        coverageFiles: [file.path],
      });
      bucket = [];
      bucketBytes = 0;
    };
    for (const hunk of file.hunks) {
      if (bucket.length && bucketBytes + hunk.bytes > minBytes) flush();
      bucket.push(hunk);
      bucketBytes += hunk.bytes;
    }
    flush();
  }

  const shardCount = pieces.length;
  const W = Math.max(0, Math.min(cfg.maxWorkers, shardCount));
  const cap = cfg.maxShardsPerWorker;
  const shards = pieces.map((piece, i) => ({
    shardId: `s${String(i).padStart(2, '0')}`,
    kind: piece.kind,
    file: piece.file,
    ...(piece.hunkIndex === undefined ? {} : { hunkIndex: piece.hunkIndex }),
    ...(piece.hunkIndexes ? { hunkIndexes: piece.hunkIndexes } : {}),
    ...(piece.startLine === undefined ? {} : { startLine: piece.startLine }),
    ...(piece.endLine === undefined ? {} : { endLine: piece.endLine }),
    ...(piece.side ? { side: piece.side } : {}),
    bytes: piece.bytes,
    coverageFiles: piece.coverageFiles,
    workerIndex: W > 0 ? i % W : -1,
    wave: W > 0 ? Math.floor(i / (W * cap)) : 0,
  }));

  return {
    shards,
    workerCount: W,
    shardCount,
    maxShardsPerWorker: cap,
    changedFiles: files.length,
    diffBytes: files.reduce((sum, f) => sum + f.bytes, 0),
    effective: cfg.effective,
  };
}

/**
 * 校验覆盖完备性：每个改动文件及相关 hunk 恰好属于一个分片，并集=完整 diff，
 * 分配满足 workerIndex = i mod W、wave = floor(i / (W*cap))。
 * 返回 { complete, errors, coveredFiles, coveredHunks }，不做任何 I/O。
 */
export function validatePlanCoverage(diff = {}, plan = {}, config = {}) {
  const files = (Array.isArray(diff.files) ? diff.files : [])
    .map(normalizeFileInput)
    .filter((f) => f.path)
    .sort((a, b) => byteCompare(a.path, b.path));
  const shards = Array.isArray(plan.shards) ? plan.shards : [];
  const errors = [];
  const seenHunkFiles = new Map();
  const seenHunks = new Map();
  const cfg = normalizeParallelConfig(config);
  const W = Math.max(0, Math.min(cfg.maxWorkers, plan.workerCount ?? shards.length));
  const expectedCount = plan.shardCount ?? shards.length;

    shards.forEach((shard, i) => {
    const file = normalizePath(shard.file ?? shard.coverage?.file ?? '');
    if (!file) errors.push(`shard[${i}] missing file`);
    const indexes = Array.isArray(shard.hunkIndexes)
      ? shard.hunkIndexes
      : (shard.hunkIndex === undefined || shard.hunkIndex === null ? [] : [shard.hunkIndex]);
    if (W > 0) {
      if (shard.workerIndex !== i % W) errors.push(`shard[${i}] workerIndex mismatch`);
      if (shard.wave !== Math.floor(i / (W * cfg.maxShardsPerWorker))) {
        errors.push(`shard[${i}] wave mismatch`);
      }
    }
    for (const idx of (indexes.length ? indexes : [0])) {
      const key = `${file}#${idx}`;
      seenHunkFiles.set(file, (seenHunkFiles.get(file) || 0) + 1);
      seenHunks.set(key, (seenHunks.get(key) || 0) + 1);
    }
  });

  for (const file of files) {
    const fileShards = shards.filter((s) => normalizePath(s.file ?? s.coverage?.file ?? '') === file.path);
    if (file.hunks.length > 0) {
      const count = seenHunkFiles.get(file.path) || 0;
      if (count !== file.hunks.length) {
        errors.push(`file ${file.path} hunk shards ${count} != ${file.hunks.length}`);
      }
    } else if (fileShards.length !== 1) {
      errors.push(`file ${file.path} covered ${fileShards.length} times (expected 1)`);
    }
    for (const hunk of (file.hunks.length ? file.hunks : [{ hunkIndex: 0 }])) {
      const key = `${file.path}#${hunk.hunkIndex}`;
      const count = seenHunks.get(key) || 0;
      if (count !== 1) errors.push(`hunk ${key} covered ${count} times (expected 1)`);
    }
  }
  for (const [file] of seenHunkFiles.entries()) {
    if (!files.some((f) => f.path === file)) errors.push(`unexpected file coverage: ${file}`);
  }
  if (shards.length !== expectedCount) errors.push(`shard count ${shards.length} != ${expectedCount}`);

  return {
    complete: errors.length === 0,
    errors,
    coveredFiles: [...new Set(shards.map((s) => normalizePath(s.file ?? s.coverage?.file ?? '')).filter(Boolean))].sort(byteCompare),
    coveredHunks: [...seenHunks.keys()].sort(byteCompare),
  };
}

function findingInShard(finding, shard) {
  const file = normalizePath(finding.file ?? finding.path ?? '');
  const expectedFile = normalizePath(shard.file ?? shard.coverage?.file ?? '');
  if (file !== expectedFile) return false;
  const line = normalizeLine(finding.line ?? finding.lineNumber ?? 0);
  const start = shard.startLine ?? shard.coverage?.startLine;
  const end = shard.endLine ?? shard.coverage?.endLine;
  if (start === undefined || end === undefined) return true; // 文件级/删除/二进制分片无行范围
  const low = Math.min(Number(start), Number(end));
  const high = Math.max(Number(start), Number(end));
  return line >= low && line <= high;
}

/**
 * 确定性聚合。输入 { expectedShards, results, snapshot, frozenSnapshot, blockingSeverities, generatedAt }。
 * 顶层仅 { complete, findings, verdict, generatedAt }；不完整时 verdict='incomplete'、
 * complete=false，绝不输出 clean；完整且无阻塞项输出 clean，否则 issues_found。
 */
export function aggregateReview(input = {}) {
  const expectedShards = Array.isArray(input.expectedShards) ? input.expectedShards : [];
  const expectedIds = expectedShards.map((s) => s.shardId);
  const results = Array.isArray(input.results) ? input.results : [];
  const byId = new Map();
  const duplicateIds = [];
  const errors = [];

  for (const result of results) {
    const shardId = result?.shardId;
    if (byId.has(shardId)) duplicateIds.push(shardId);
    else byId.set(shardId, result);
  }

  const snapshot = input.snapshot;
  const frozen = input.frozenSnapshot ?? input.snapshot;
  const snapshotMatch = isPlainObject(snapshot) && isPlainObject(frozen)
    && snapshot.baseSha === frozen.baseSha
    && snapshot.headSha === frozen.headSha
    && snapshot.diffHash === frozen.diffHash;

  const expectedSet = new Set(expectedIds);
  if (!snapshotMatch) errors.push('PARALLEL_SNAPSHOT_DRIFT');
  if (duplicateIds.length) errors.push(`duplicate shard results: ${duplicateIds.join(',')}`);
  for (const id of expectedIds) {
    const result = byId.get(id);
    if (!result || result.status !== 'completed') errors.push(`shard incomplete: ${id}`);
    else if (!Array.isArray(result.findings)) errors.push(`invalid schema: ${id}`);
  }
  for (const [id, result] of byId.entries()) {
    if (!expectedSet.has(id)) errors.push(`unexpected shard result: ${id}`);
  }

  const allComplete = errors.length === 0;
  const merged = new Map();
  if (allComplete) {
    for (const shard of expectedShards) {
      const result = byId.get(shard.shardId);
      for (const raw of result.findings) {
        if (!isPlainObject(raw)) {
          errors.push(`invalid finding in ${shard.shardId}`);
          continue;
        }
        if (!findingInShard(raw, shard)) {
          errors.push(`finding outside shard scope: ${shard.shardId}`);
          continue;
        }
        const severity = normalizeSeverity(raw.severity);
        const key = dedupeKey(raw);
        const entry = merged.get(key) || {
          dedupeKey: key,
          file: normalizePath(raw.file ?? raw.path ?? ''),
          line: normalizeLine(raw.line ?? raw.lineNumber ?? 0),
          title: String(raw.title ?? ''),
          severityMax: severity,
          severityRank: SEVERITY_RANK[severity],
          sources: new Set(),
          description: raw.description ?? '',
          suggestion: raw.suggestion ?? '',
        };
        entry.sources.add(shard.shardId);
        const rank = SEVERITY_RANK[severity];
        if (rank > entry.severityRank || (rank === entry.severityRank && !entry._topSource)) {
          entry.severityRank = rank;
          entry.severityMax = severity;
          entry.description = raw.description ?? '';
          entry.suggestion = raw.suggestion ?? '';
          entry._topSource = shard.shardId;
        }
        if (byteCompare(String(shard.shardId), String(entry._firstSource ?? '')) < 0) {
          entry._firstSource = shard.shardId;
          if (rank === entry.severityRank) {
            entry.description = raw.description ?? '';
            entry.suggestion = raw.suggestion ?? '';
          }
        }
        merged.set(key, entry);
      }
    }
  }

  const findings = (allComplete ? [...merged.values()] : [])
    .map(({ _topSource, _firstSource, severityRank, ...rest }) => ({
      ...rest,
      sources: [...rest.sources].sort(byteCompare),
    }))
    .sort((a, b) => {
      const rankA = SEVERITY_RANK[a.severityMax] ?? 0;
      const rankB = SEVERITY_RANK[b.severityMax] ?? 0;
      if (rankA !== rankB) return rankB - rankA;
      const pathDiff = byteCompare(a.file, b.file);
      if (pathDiff !== 0) return pathDiff;
      if (a.line !== b.line) return a.line - b.line;
      return byteCompare(a.dedupeKey, b.dedupeKey);
    });

  const blocking = input.blockingSeverities ?? DEFAULT_BLOCKING_SEVERITIES;
  const verdict = errors.length === 0
    ? (findings.some((f) => blocking.includes(f.severityMax)) ? 'issues_found' : 'clean')
    : 'incomplete';

  return {
    complete: errors.length === 0,
    findings,
    verdict,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
  };
}

/** 路径安全校验：仓库根相对 POSIX 路径，拒绝绝对路径、.. 越界、.git（大小写不敏感）。 */
export function isValidFixPath(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw.startsWith('/') || raw.startsWith('\\') || /^[A-Za-z]:/.test(raw)) return false;
  const p = normalizePath(value);
  const segments = p.split('/');
  if (segments.some((s) => s === '..' || s.toLowerCase() === '.git' || s === '')) return false;
  return true;
}

/**
 * 并查集按独占文件路径分组。findings 仅纳入 status ∈ {open,still_open} 且
 * severity ∈ blockingSeverities 的阻塞项；无路径/非法路径的 finding 不派发并如实列出。
 * 返回 { units:[{ unitId, files[], findingIds[], applyOrder }], unassignedFindingIds, invalidFindingIds }。
 */
export function groupFixUnits(findings = [], options = {}) {
  const blocking = options.blockingSeverities ?? DEFAULT_BLOCKING_SEVERITIES;
  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root);
    let cur = x;
    while (parent.get(cur) !== root) {
      const next = parent.get(cur);
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      // 按字节序确定根，保证结果稳定
      if (byteCompare(ra, rb) <= 0) parent.set(rb, ra);
      else parent.set(ra, rb);
    }
  };

  const unassignedFindingIds = [];
  const invalidFindingIds = [];
  const byGroup = new Map();

  for (const finding of findings) {
    const id = finding?.id ?? finding?.findingId;
    const status = finding?.status;
    const severity = normalizeSeverity(finding?.severity);
    if (status !== 'open' && status !== 'still_open') continue;
    if (!blocking.includes(severity)) continue;
    const rawFiles = Array.isArray(finding.files) ? finding.files
      : (finding.file ? [finding.file] : []);
    const files = [...new Set(rawFiles.map(normalizePath).filter(Boolean))];
    if (!files.length) {
      if (id !== undefined) unassignedFindingIds.push(id);
      continue;
    }
    const bad = files.filter((f) => !isValidFixPath(f));
    if (bad.length) {
      if (id !== undefined) invalidFindingIds.push(id);
      continue;
    }
    for (const file of files) find(file);
    for (let i = 1; i < files.length; i += 1) union(files[0], files[i]);
    for (const file of files) {
      const root = find(file);
      if (!byGroup.has(root)) byGroup.set(root, { files: new Set(), findingIds: [] });
      byGroup.get(root).files.add(file);
    }
    if (id !== undefined) byGroup.get(find(files[0])).findingIds.push(id);
  }

  const groups = [...byGroup.entries()]
    .map(([root, group]) => ({
      minFile: root,
      files: [...group.files].sort(byteCompare),
      findingIds: [...new Set(group.findingIds)].sort((a, b) => byteCompare(String(a), String(b))),
    }))
    .sort((a, b) => byteCompare(a.minFile, b.minFile));

  const units = groups.map((group, index) => ({
    unitId: `unit-${String(index).padStart(2, '0')}`,
    files: group.files,
    findingIds: group.findingIds,
    applyOrder: `unit-${String(index).padStart(2, '0')}`,
  }));

  return { units, unassignedFindingIds, invalidFindingIds };
}

/** 不相交校验：任意两 unit 的 files[] 交集必须为空，否则返回错误列表。 */
export function assertUnitsDisjoint(units = []) {
  const owner = new Map();
  const errors = [];
  for (const unit of units) {
    const files = Array.isArray(unit.files) ? unit.files.map(normalizePath) : [];
    const seen = new Set();
    for (const file of files) {
      if (seen.has(file)) errors.push(`duplicate file ${file} in ${unit.unitId}`);
      seen.add(file);
      if (owner.has(file)) errors.push(`overlap ${file}: ${owner.get(file)} vs ${unit.unitId}`);
      else owner.set(file, unit.unitId);
    }
  }
  if (errors.length) {
    const err = new Error(`PARALLEL_CONFLICT: ${errors.join('; ')}`);
    err.code = 'PARALLEL_CONFLICT';
    err.errors = errors;
    throw err;
  }
  return true;
}

/** 越界写入检查：unit 实际改动文件集合必须 ⊆ unit.files[]。 */
export function checkUnitWriteBoundary(unit = {}, changedFiles = []) {
  const allowed = new Set((Array.isArray(unit.files) ? unit.files : []).map(normalizePath));
  const violations = (Array.isArray(changedFiles) ? changedFiles : [])
    .map(normalizePath)
    .filter((file) => file && !allowed.has(file));
  return {
    ok: violations.length === 0,
    violations: [...new Set(violations)].sort(byteCompare),
  };
}

/** 终态聚合公式（L1 batch）：全 completed→completed；混合→partial；全 failed→failed；全 cancelled→cancelled。 */
export function computeBatchStatus(items = [], options = {}) {
  const list = Array.isArray(items) ? items : [];
  const statuses = list.map((i) => i?.status);
  if (options.cancelled === true || (list.length > 0 && statuses.every((s) => s === 'cancelled'))) {
    return 'cancelled';
  }
  if (statuses.some((s) => s === 'running')) return 'running';
  if (statuses.some((s) => !['completed', 'failed', 'cancelled'].includes(s))) {
    return statuses.some((s) => s === 'cooldown') ? 'cooldown' : 'queued';
  }
  if (list.length === 0) return 'completed';
  if (statuses.every((s) => s === 'completed')) return 'completed';
  if (statuses.every((s) => s === 'cancelled')) return 'cancelled';
  if (statuses.some((s) => s === 'completed')) return 'partial';
  if (statuses.some((s) => s === 'failed')) return 'failed';
  return 'partial';
}

/** 终态聚合公式（L2 review）：全 completed 且快照一致→completed，否则 partial/failed，绝不为 clean。 */
export function computeReviewStatus({ shards = [], snapshotMatch = true, fatal = false, cancelled = false } = {}) {
  if (cancelled) return 'cancelled';
  if (fatal || snapshotMatch === false) return 'failed';
  const statuses = shards.map((s) => s?.status);
  if (statuses.length > 0 && statuses.every((s) => s === 'cancelled')) return 'cancelled';
  if (statuses.some((s) => s === 'running')) return 'running';
  if (statuses.some((s) => s === 'cooldown' || s === 'queued')) {
    return statuses.some((s) => s === 'cooldown') ? 'cooldown' : 'queued';
  }
  if (statuses.every((s) => s === 'completed')) return 'completed';
  if (statuses.every((s) => s === 'failed')) return 'failed';
  return 'partial';
}

/** 终态聚合公式（L3 fix）：全 completed→integrating；混合→partial；无 completed 且有 failed→failed；全 cancelled→cancelled。 */
export function computeFixStatus({ units = [], cancelled = false, integrationBlocked = false } = {}) {
  const list = Array.isArray(units) ? units : [];
  const statuses = list.map((u) => u?.status);
  if (cancelled || (list.length > 0 && statuses.every((s) => s === 'cancelled'))) return 'cancelled';
  if (integrationBlocked) return 'partial';
  if (statuses.some((s) => s === 'running')) return 'running';
  if (statuses.some((s) => !['completed', 'failed', 'cancelled'].includes(s))) {
    return statuses.some((s) => s === 'cooldown') ? 'cooldown' : 'queued';
  }
  if (statuses.every((s) => s === 'completed')) return 'integrating';
  if (statuses.some((s) => s === 'completed')) return 'partial';
  if (statuses.some((s) => s === 'failed')) return 'failed';
  return 'completed'; // 无 unit（无阻塞项）时不创建修复单元、不提交、不推送
}

/** 429 指数退避：min(cooldownBaseMs * 2^(attempt-1), 300000)，now 参数化。 */
export function nextCooldownUntil({ now = 0, attempt = 1, cooldownBaseMs = 30000 } = {}) {
  const exponent = Math.max(0, Math.trunc(Number(attempt) || 1) - 1);
  const base = Math.max(1, Number(cooldownBaseMs) || 30000);
  const backoff = Math.min(base * (2 ** exponent), COOLDOWN_CAP_MS);
  return {
    cooldownUntil: Number(now) + backoff,
    backoffMs: backoff,
  };
}

/** 429 降并发：effective = max(1, floor(effective / 2))。 */
export function degradeConcurrency(effective, max = GLOBAL_MAX) {
  const ceiling = Math.max(1, Math.min(Number(max) || GLOBAL_MAX, GLOBAL_MAX));
  const current = Math.max(1, Math.min(Number(effective) || ceiling, ceiling));
  return Math.max(1, Math.floor(current / 2));
}

/** 连续成功达到阈值后逐级恢复（每次 +1，不超过配置上限与全局 8）。 */
export function recoverConcurrency({ effective, max = GLOBAL_MAX, successStreak = 0, threshold = RECOVER_SUCCESS_STREAK } = {}) {
  const ceiling = Math.max(1, Math.min(Number(max) || GLOBAL_MAX, GLOBAL_MAX));
  const current = Math.max(1, Math.min(Number(effective) || ceiling, ceiling));
  const streak = Math.max(0, Number(successStreak) || 0);
  if (streak < Math.max(1, Number(threshold) || RECOVER_SUCCESS_STREAK) || current >= ceiling) {
    return current;
  }
  return Math.min(ceiling, current + 1);
}

/** 幂等键（§10.3）：确定性哈希，全部纯函数。 */
export function makeIdempotencyKeys(input = {}) {
  const sortedPrRefs = [...(input.prRefs ?? [])].map(String).sort(byteCompare);
  const sortedFindingIds = [...(input.findingIds ?? [])].map(String).sort(byteCompare);
  const configHash = input.configHash ?? sha256Hex(JSON.stringify(input.config ?? {}));
  const batchKey = input.idempotencyKey
    ?? `sha256:${sha256Hex(sortedPrRefs.join('|') + '|' + configHash)}`;
  const reviewKey = input.reviewKey
    ?? [input.jobId, input.headSha, input.diffHash, input.planHash].map((v) => v ?? '').join('|');
  const fixKey = input.fixKey
    ?? [input.jobId, input.headSha, 'sha256:' + sha256Hex(sortedFindingIds.join('|') + '|' + String(input.files ?? ''))]
      .map((v) => v ?? '').join('|');
  return {
    batchKey,
    batchItemKey: input.batchId && input.prRef ? `${input.batchId}|${input.prRef}` : undefined,
    reviewKey,
    shardExecutionKey: input.reviewId && input.shardId && input.attempts !== undefined
      ? `${input.reviewId}|${input.shardId}|${input.attempts}` : undefined,
    fixKey,
    cancelKey: input.targetId ? `${input.targetId}|cancel` : undefined,
  };
}
