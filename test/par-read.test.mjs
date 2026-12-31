import test from 'node:test';
import assert from 'node:assert/strict';
import { ParallelService } from '../parallel-service.js';
import { dedupeKey } from '../parallel-core.js';

const CONFIG = { parallel: { enabled: true, reviewShards: true, maxWorkers: 4, maxShardsPerWorker: 4, cooldownBaseMs: 30000 } };
const SNAPSHOT = Object.freeze({ baseSha: 'base-1', headSha: 'head-1', diffHash: 'diff-1' });
const PR = 'https://github.com/acme/demo/pull/42';

function makeClock(start = 1_700_000_000_000) {
  const state = { value: start };
  return {
    now: () => state.value,
    set(value) { state.value = value; },
    advance(ms) { state.value += ms; },
  };
}

function makeStore() {
  const records = new Map();
  return {
    records,
    async save(entry) {
      const id = String(entry.reviewId || entry.id || entry.batchId || entry.fixRunId);
      records.set(id, JSON.parse(JSON.stringify(entry)));
    },
    async load(id) { const rec = records.get(String(id)); return rec ? JSON.parse(JSON.stringify(rec)) : null; },
    async listNonTerminal() {
      return [...records.values()]
        .filter((entry) => !entry.kind && !['completed', 'partial', 'failed', 'cancelled'].includes(entry.status))
        .map((entry) => JSON.parse(JSON.stringify(entry)));
    },
    async listLocks() {
      return [...records.values()].filter((entry) => entry.kind === 'lock' && !entry.released)
        .map((entry) => JSON.parse(JSON.stringify(entry)));
    },
    async remove(id) { records.delete(String(id)); },
  };
}

function makeService(options = {}) {
  const clock = options.clock || makeClock();
  const store = options.store || makeStore();
  const audit = { events: [], emit(name, data) { this.events.push({ name, data }); }, info() {} };
  const service = new ParallelService({
    config: options.config === undefined ? CONFIG : options.config,
    clock,
    store,
    logger: audit,
    dshAvailable: options.dshAvailable ?? 8,
    ...(options.shardEngine ? { shardEngine: options.shardEngine } : {}),
    ...(options.singleAgentEngine ? { singleAgentEngine: options.singleAgentEngine } : {}),
    ...(options.git ? { git: options.git } : {}),
  });
  return { service, clock, store, audit };
}

function diffWithFiles(count, bytes = 100) {
  return {
    changedFiles: count,
    diffBytes: count * bytes,
    files: Array.from({ length: count }, (_, i) => ({
      path: `src/f${String(i).padStart(2, '0')}.ts`,
      bytes,
      hunks: [{ hunkIndex: 0, startLine: 1, endLine: 20, bytes }],
    })),
  };
}

function fourShardDiff() {
  return {
    changedFiles: 12,
    diffBytes: 1200,
    files: ['src/a.ts', 'src/b.ts', 'src/c.ts', 'src/d.ts',
      'src/e.ts', 'src/f.ts', 'src/g.ts', 'src/h.ts',
      'src/i.ts', 'src/j.ts', 'src/k.ts', 'src/l.ts'].map((path) => ({
      path,
      bytes: 100,
      hunks: [{ hunkIndex: 0, startLine: 1, endLine: 100, bytes: 100 }],
    })),
  };
}

function reportAll(reviewId, findingsByShard, service) {
  return Promise.all((service.reviews.get(reviewId)?.shards || []).map((shard) =>
    service.reviewRunShard({
      reviewId,
      shardId: shard.shardId,
      workerIndex: shard.workerIndex,
      findings: findingsByShard[shard.shardId] || [],
    })));
}

test('par-read: 门槛 11/39999 不分片，11/40000 与 12 文件启用分片', async () => {
  const calls = [];
  const { service } = makeService({
    shardEngine: async ({ shard }) => { calls.push(shard.shardId); return { findings: [] }; },
  });
  const below = await service.reviewPlan({ jobId: 'j1', prRef: PR, snapshot: SNAPSHOT, diff: diffWithFiles(11, 3636) });
  assert.equal(below.ok, true);
  assert.equal(below.gate.changedFiles, 11);
  assert.equal(below.gate.diffBytes, 39996);
  assert.equal(below.gate.sharded, false);
  assert.equal(below.parallelReview.mode, 'single');
  assert.equal(below.parallelReview.fallbackUsed, false);
  assert.equal(below.parallelReview.shards.length, 0);
  assert.equal(calls.length, 0);

  const byBytes = await service.reviewPlan({
    jobId: 'j2', prRef: PR, snapshot: SNAPSHOT,
    diff: { changedFiles: 11, diffBytes: 40000, files: diffWithFiles(11, 100).files },
  });
  assert.equal(byBytes.ok, true);
  assert.equal(byBytes.gate.sharded, true);
  assert.equal(byBytes.parallelReview.mode, 'sharded');
  assert.ok(byBytes.parallelReview.shards.length > 0);
  assert.equal(byBytes.parallelReview.snapshot.headSha, SNAPSHOT.headSha);

  const byFiles = await service.reviewPlan({ jobId: 'j3', prRef: PR, snapshot: SNAPSHOT, diff: diffWithFiles(12, 10) });
  assert.equal(byFiles.ok, true);
  assert.equal(byFiles.gate.sharded, true);
  assert.equal(byFiles.parallelReview.mode, 'sharded');

  const off = makeService({ config: { parallel: { enabled: false, reviewShards: true } } });
  const disabled = await off.service.reviewPlan({ jobId: 'j4', prRef: PR, snapshot: SNAPSHOT, diff: diffWithFiles(20) });
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, 'PARALLEL_DISABLED');
});

test('par-read: 4/4 完整聚合 clean 与 issues_found，聚合只接受全 completed', async () => {
  const { service } = makeService({
    shardEngine: async () => ({ findings: [] }),
  });
  const clean = await service.reviewPlan({ jobId: 'j-clean', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  assert.equal(clean.ok, true);
  const reviewId = clean.parallelReview.reviewId;
  assert.equal(service.reviews.get(reviewId).shards.length, 12);
  await reportAll(reviewId, {}, service);
  const aggClean = await service.reviewAggregate({ reviewId });
  assert.equal(aggClean.ok, true);
  assert.deepEqual(aggClean.aggregate, {
    complete: true, findings: [], verdict: 'clean', generatedAt: aggClean.aggregate.generatedAt,
  });

  const issues = await service.reviewPlan({ jobId: 'j-issues', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const rid2 = issues.parallelReview.reviewId;
  await reportAll(rid2, {
    s00: [{ file: 'src/a.ts', line: 10, title: 'Low issue', severity: 'low' }],
    s01: [{ file: 'src/b.ts', line: 20, title: 'Blocker issue', severity: 'blocker' }],
  }, service);
  const aggIssues = await service.reviewAggregate({ reviewId: rid2 });
  assert.equal(aggIssues.ok, true);
  assert.equal(aggIssues.aggregate.complete, true);
  assert.equal(aggIssues.aggregate.verdict, 'issues_found');
  assert.deepEqual(aggIssues.aggregate.findings.map((f) => [f.file, f.severityMax, f.sources]), [
    ['src/b.ts', 'blocker', ['s01']],
    ['src/a.ts', 'low', ['s00']],
  ]);
});

test('par-read: 不完整分片 PARALLEL_SHARD_INCOMPLETE 且绝不为 clean', async () => {
  const { service } = makeService({ shardEngine: async () => ({ findings: [] }) });
  const planned = await service.reviewPlan({ jobId: 'j-incomplete', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const reviewId = planned.parallelReview.reviewId;
  await service.reviewRunShard({ reviewId, shardId: 's00', findings: [] });
  await service.reviewRunShard({ reviewId, shardId: 's01', findings: [] });
  await service.reviewRunShard({ reviewId, shardId: 's02', findings: [] });
  await service.reviewRunShard({ reviewId, shardId: 's03', error: { code: 'SHARD_FAILED', message: '模型超时' } });
  const agg = await service.reviewAggregate({ reviewId });
  assert.equal(agg.ok, false);
  assert.equal(agg.error.code, 'PARALLEL_SHARD_INCOMPLETE');
  assert.equal(agg.error.httpStatus, 409);
  assert.equal(agg.aggregate.complete, false);
  assert.equal(agg.aggregate.verdict, 'incomplete');
  assert.notEqual(agg.aggregate.verdict, 'clean');
  assert.deepEqual(agg.aggregate.findings, []);
});

test('par-read: dedupeKey 去重排序、最高严重级、全部 sources 与完成顺序无关', async () => {
  const { service } = makeService({ shardEngine: async () => ({ findings: [] }) });
  const planned = await service.reviewPlan({ jobId: 'j-dedupe', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const reviewId = planned.parallelReview.reviewId;
  const shared = { line: 10, title: 'Null pointer deref.' };
  const key = dedupeKey({ ...shared, file: 'src/a.ts' });
  const inputs = {
    'src/a.ts': [
      { ...shared, severity: 'low', description: 'low desc' },
      { ...shared, severity: 'high', description: 'high desc' },
      { ...shared, severity: 'blocker', description: 'blocker desc' },
    ],
    'src/b.ts': [{ ...shared, severity: 'medium', description: 'medium desc' }],
    'src/c.ts': [{ ...shared, severity: 'high', description: 'high desc 2' }],
    'src/d.ts': [{ line: 5, title: 'Low issue', severity: 'low' }],
  };
  const shards = [...service.reviews.get(reviewId).shards].reverse();
  const byFile = Object.fromEntries(service.reviews.get(reviewId).shards.map((shard) => [shard.shardId, shard.file]));
  for (const shard of shards) {
    const reported = inputs[byFile[shard.shardId]];
    const submitted = (reported || []).map((finding) => ({ ...finding, file: byFile[shard.shardId] }));
    const res = await service.reviewRunShard({ reviewId, shardId: shard.shardId, findings: submitted });
    assert.equal(res.ok, true, JSON.stringify({ shardId: shard.shardId, error: res.error }));
  }
  const agg = await service.reviewAggregate({ reviewId });
  assert.equal(agg.ok, true);
  assert.equal(agg.aggregate.findings.length, 4);
  const merged = agg.aggregate.findings.find((f) => f.dedupeKey === key);
  assert.ok(merged, '同一指纹须去重合并');
  assert.equal(merged.severityMax, 'blocker');
  assert.deepEqual(merged.sources, ['s00']);
  assert.equal(merged.description, 'blocker desc');
  assert.deepEqual(agg.aggregate.findings.map((f) => [f.severityMax, f.file, f.line]), [
    ['blocker', 'src/a.ts', 10],
    ['high', 'src/c.ts', 10],
    ['medium', 'src/b.ts', 10],
    ['low', 'src/d.ts', 5],
  ]);
});

test('par-read: 429 与 retries，shard 保持 queued + cooldownUntil，耗尽 PARALLEL_RATE_LIMITED', async () => {
  const clock = makeClock();
  let calls = 0;
  const { service } = makeService({
    clock,
    config: { ...CONFIG, parallel: { ...CONFIG.parallel, cooldownBaseMs: 10000, maxAutoRetries: 1 } },
    shardEngine: async () => {
      calls += 1;
      throw Object.assign(new Error('HTTP 429 too many requests'), { status: 429 });
    },
  });
  const planned = await service.reviewPlan({ jobId: 'j-429', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  assert.equal(planned.ok, true);
  const review = service.reviews.get(planned.parallelReview.reviewId);
  assert.equal(review.shards.length, 12);
  await service.reviewRunShard({ reviewId: review.reviewId, shardId: 's00', error: { status: 429, message: 'HTTP 429 too many requests' } });
  const s00 = review.shards.find((s) => s.shardId === 's00');
  assert.equal(s00.status, 'queued');
  assert.equal(s00.error.code, 'PARALLEL_RATE_LIMITED');
  assert.equal(s00.cooldownUntil, clock.now() + 20000);
  assert.equal(service.scheduler.degraded, true);
  assert.equal(review.shards.some((s) => s.status === 'cooldown'), false);

  const cooling = await service.reviewRunShard({ reviewId: review.reviewId, shardId: 's00' });
  assert.equal(cooling.ok, true);
  assert.equal(cooling.cooling, true);

  clock.advance(20001);
  await service.status();
  for (let i = 0; i < 40 && service.scheduler.active.size > 0; i += 1) await new Promise(setImmediate);
  const exhausted = service.reviews.get(review.reviewId).shards.find((s) => s.shardId === 's00');
  assert.equal(exhausted.status, 'failed');
  assert.equal(exhausted.error.code, 'PARALLEL_RATE_LIMITED');
  assert.equal(exhausted.attempts, 2);
  assert.ok(calls >= 2);
  const agg = await service.reviewAggregate({ reviewId: review.reviewId });
  assert.equal(agg.ok, false);
  assert.equal(agg.error.code, 'PARALLEL_SHARD_INCOMPLETE');
});

test('par-read: fallbackUsed/fallbackReason，回退结果不混入旧分片；回退失败绝不为 clean', async () => {
  const { service } = makeService({
    shardEngine: async () => { throw Object.assign(new Error('模型失败'), { code: 'SHARD_FAILED' }); },
    singleAgentEngine: async () => ({
      verdict: 'clean',
      findings: [{ file: 'src/a.ts', line: 10, title: 'Single agent issue', severity: 'high' }],
    }),
  });
  const planned = await service.reviewPlan({ jobId: 'j-fb', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const reviewId = planned.parallelReview.reviewId;
  const fb = await service.reviewAggregate({ reviewId, action: 'fallback', fallbackReason: '分片失败，回退单 Agent' });
  assert.equal(fb.ok, true);
  assert.equal(fb.review.fallbackUsed, true);
  assert.equal(fb.review.fallbackReason, '分片失败，回退单 Agent');
  assert.equal(fb.aggregate.fallbackUsed, true);
  assert.equal(fb.aggregate.verdict, 'issues_found');
  assert.equal(fb.aggregate.findings.length, 1);
  assert.ok(fb.review.shards.every((s) => s.skippedByFallback === true));

  const failing = makeService({
    shardEngine: async () => ({ findings: [] }),
    singleAgentEngine: async () => { throw new Error('单 Agent 完整审查失败'); },
  });
  const p2 = await failing.service.reviewPlan({ jobId: 'j-fb-fail', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const fbFail = await failing.service.reviewAggregate({ reviewId: p2.parallelReview.reviewId, action: 'fallback' });
  assert.equal(fbFail.ok, false);
  assert.equal(fbFail.error.code, 'PARALLEL_SHARD_INCOMPLETE');
  assert.equal(failing.service.reviews.get(p2.parallelReview.reviewId).aggregate.verdict, 'incomplete');
  assert.notEqual(failing.service.reviews.get(p2.parallelReview.reviewId).aggregate.verdict, 'clean');
});

test('par-read: 取消后无结论、不得 clean，漂移 PARALLEL_SNAPSHOT_DRIFT 丢弃旧结果', async () => {
  const { service } = makeService({
    shardEngine: async ({ shard }) => ({ findings: shard.shardId === 's00' ? [{ file: 'src/a.ts', line: 10, title: 'Old issue', severity: 'high' }] : [] }),
  });
  const planned = await service.reviewPlan({ jobId: 'j-cancel', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const reviewId = planned.parallelReview.reviewId;
  await service.reviewRunShard({ reviewId, shardId: 's00', findings: [] });
  const cancelled = await service.cancel({ reviewId });
  assert.equal(cancelled.ok, false);
  assert.equal(cancelled.error.code, 'PARALLEL_CANCELLED');
  assert.equal(cancelled.review.status, 'cancelled');
  assert.equal(cancelled.aggregate.verdict, 'incomplete');
  assert.equal(cancelled.aggregate.complete, false);
  const agg = await service.reviewAggregate({ reviewId });
  assert.equal(agg.cancelled, true);
  assert.notEqual(agg.aggregate.verdict, 'clean');

  const drift = makeService({
    shardEngine: async () => ({ findings: [] }),
    git: { async checkSnapshot(_prRef, snap) { return snap?.headSha === SNAPSHOT.headSha; } },
  });
  const p2 = await drift.service.reviewPlan({ jobId: 'j-drift', prRef: PR, snapshot: SNAPSHOT, diff: fourShardDiff() });
  const rid2 = p2.parallelReview.reviewId;
  const res = await drift.service.reviewRunShard({
    reviewId: rid2,
    shardId: 's00',
    findings: [],
    snapshot: { ...SNAPSHOT, headSha: 'head-drifted' },
  });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'PARALLEL_SNAPSHOT_DRIFT');
  assert.equal(res.review.snapshotMatch, false);
  assert.equal(res.review.aggregate.verdict, 'incomplete');
  assert.ok(drift.service.reviews.get(rid2).shards.every((s) => ['cancelled', 'queued', 'completed', 'failed'].includes(s.status)));
  assert.equal(drift.service.reviews.get(rid2).shards.some((s) => s.status === 'running'), false);
});
