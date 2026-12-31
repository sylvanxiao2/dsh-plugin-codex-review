import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  GLOBAL_MAX,
  SEVERITY_RANK,
  DEFAULT_BLOCKING_SEVERITIES,
  normalizeParallelConfig,
  isShardEligible,
  normalizePath,
  normalizeTitle,
  normalizeSeverity,
  normalizeLine,
  dedupeKey,
  planShards,
  validatePlanCoverage,
  aggregateReview,
  isValidFixPath,
  groupFixUnits,
  assertUnitsDisjoint,
  checkUnitWriteBoundary,
  computeBatchStatus,
  computeReviewStatus,
  computeFixStatus,
  nextCooldownUntil,
  degradeConcurrency,
  recoverConcurrency,
  makeIdempotencyKeys,
} from '../parallel-core.js';

const SNAPSHOT = Object.freeze({ baseSha: 'base-1', headSha: 'head-1', diffHash: 'diff-1', frozenAt: '2026-01-01T00:00:00.000Z' });

function makeFile(path, bytes, hunks = []) {
  return { path, bytes, hunks };
}

function makeHunk(hunkIndex, startLine, endLine, bytes = 100) {
  return { hunkIndex, startLine, endLine, bytes };
}

test('normalizeParallelConfig: 默认全部关闭、parallel.* 唯一真源', () => {
  const cfg = normalizeParallelConfig({});
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.multiPr, false);
  assert.equal(cfg.reviewShards, false);
  assert.equal(cfg.fixUnits, false);
  assert.equal(cfg.exposeParallelControls, false);
  assert.equal(cfg.maxWorkers, 4);
  assert.equal(cfg.maxShardsPerWorker, 4);
  assert.equal(cfg.maxAutoRetries, 1);
  assert.equal(cfg.cooldownBaseMs, 30000);
  assert.equal(cfg.hunkSplitMinBytes, 12000);
  assert.equal(cfg.parallelKeepFailedWorktreeDays, 7);
  assert.equal(cfg.clamped, false);
  assert.equal(cfg.effective.maxWorkers, 4);
  // 旧草案顶层键不作为配置真源
  const legacy = normalizeParallelConfig({ parallelMode: 'sharded', enableShardedReview: true, maxWorkers: 6 });
  assert.equal(legacy.enabled, false);
  assert.equal(legacy.reviewShards, false);
  assert.equal(legacy.maxWorkers, 4);
});

test('normalizeParallelConfig: clamp 1..8、>8 钳制返回 clamped、非法值回退默认', () => {
  const high = normalizeParallelConfig({
    parallel: { enabled: true, multiPr: true, maxWorkers: 99, maxShardsPerWorker: 12, maxAutoRetries: 5 },
    exposeParallelControls: true,
  });
  assert.equal(high.enabled, true);
  assert.equal(high.multiPr, true);
  assert.equal(high.exposeParallelControls, true);
  assert.equal(high.maxWorkers, 8);
  assert.equal(high.maxShardsPerWorker, 8);
  assert.equal(high.maxAutoRetries, 1);
  assert.equal(high.clamped, true);
  assert.equal(high.effective.maxWorkers, 8);
  assert.equal(high.effective.clamped, true);

  const low = normalizeParallelConfig({ parallel: { maxWorkers: 0, maxShardsPerWorker: -3, cooldownBaseMs: 'abc' } });
  assert.equal(low.maxWorkers, 4);
  assert.equal(low.maxShardsPerWorker, 4);
  assert.equal(low.cooldownBaseMs, 30000);
  assert.equal(low.clamped, false);

  const one = normalizeParallelConfig({ parallel: { maxWorkers: 1, maxShardsPerWorker: 1 } });
  assert.equal(one.maxWorkers, 1);
  assert.equal(one.maxShardsPerWorker, 1);
  assert.equal(one.clamped, false);
});

test('isShardEligible: 门槛含等号、或关系，且受总闸/子开关约束', () => {
  assert.equal(isShardEligible({ changedFiles: 11, diffBytes: 39999 }), false);
  assert.equal(isShardEligible({ changedFiles: 11, diffBytes: 40000 }), true);
  assert.equal(isShardEligible({ changedFiles: 12, diffBytes: 100 }), true);
  assert.equal(isShardEligible({ changedFiles: 12, diffBytes: 40000 }), true);
  assert.equal(isShardEligible(
    { changedFiles: 20, diffBytes: 90000, config: { parallel: { enabled: true, reviewShards: false } } },
  ), false);
  assert.equal(isShardEligible(
    { changedFiles: 20, diffBytes: 90000, config: { parallel: { enabled: false, reviewShards: true } } },
  ), false);
  assert.equal(isShardEligible(
    { changedFiles: 20, diffBytes: 90000, config: { parallel: { enabled: true, reviewShards: true } } },
  ), true);
});

test('normalizePath / normalizeTitle / normalizeSeverity / normalizeLine / dedupeKey', () => {
  assert.equal(normalizePath('  .\\src\\/a//b.ts  '), 'src/a/b.ts');
  assert.equal(normalizePath('././foo/bar.js'), 'foo/bar.js');
  assert.equal(normalizeTitle('  ＦＩＸ　Ｔhｅ　Ｂｕg!!  '), 'fix the bug!!');
  assert.equal(normalizeTitle('Null pointer. '), 'null pointer');
  assert.equal(normalizeSeverity('P0'), 'blocker');
  assert.equal(normalizeSeverity('critical'), 'blocker');
  assert.equal(normalizeSeverity('MAJOR'), 'high');
  assert.equal(normalizeSeverity('nit'), 'low');
  assert.equal(normalizeSeverity('something-else'), 'medium');
  assert.equal(normalizeLine(undefined), 0);
  assert.equal(normalizeLine('42'), 42);
  assert.equal(normalizeLine('bad'), 0);
  assert.equal(SEVERITY_RANK.blocker > SEVERITY_RANK.high, true);
  assert.deepEqual(DEFAULT_BLOCKING_SEVERITIES, ['blocker', 'high']);

  const expected = 'sha256:' + createHash('sha256')
    .update('src/a.ts\n42\nnull pointer deref', 'utf8').digest('hex');
  assert.equal(dedupeKey({ file: './src//a.ts', line: 42, title: 'Null pointer deref.', severity: 'low' }), expected);
});

test('dedupeKey: 同问题不同严重级同指纹，line 缺省按 0', () => {
  const a = { file: 'src/a.ts', line: 17, title: 'Bad retry', severity: 'low' };
  const b = { file: '.\\src\\a.ts', line: '17', title: '  BAD RETRY  ', severity: 'blocker' };
  assert.equal(dedupeKey(a), dedupeKey(b));
  assert.notEqual(dedupeKey({ file: 'src/a.ts', line: 0, title: 'X' }), dedupeKey({ file: 'src/a.ts', line: 1, title: 'X' }));
  const expected0 = dedupeKey({ file: 'src/a.ts', line: 0, title: 'X', severity: 'high' });
  assert.equal(dedupeKey({ file: 'src/a.ts', title: 'X', severity: 'low' }), expected0);
});

test('planShards: 确定性文件/hunk 拆片、workerIndex=i mod W、wave、绝对行号', () => {
  const diff = {
    files: [
      makeFile('src/z.ts', 100, [makeHunk(0, 10, 20), makeHunk(1, 40, 60)]),
      makeFile('src/a.ts', 30000, [makeHunk(0, 1, 100, 9000), makeHunk(1, 200, 300, 9000), makeHunk(2, 400, 500, 15000)]),
      makeFile('src/m.ts', 50, [makeHunk(0, 5, 9)]),
    ],
  };
  const cfg = { parallel: { enabled: true, reviewShards: true, maxWorkers: 2, maxShardsPerWorker: 1, hunkSplitMinBytes: 12000 } };
  const plan = planShards(diff, cfg);
  assert.deepEqual(plan, planShards(diff, cfg));
  assert.equal(plan.shardCount, plan.shards.length);
  assert.equal(plan.workerCount, 2);
  assert.deepEqual(plan.shards.map((s) => s.file), ['src/a.ts', 'src/a.ts', 'src/a.ts', 'src/m.ts', 'src/z.ts']);
  assert.deepEqual(plan.shards[0].hunkIndexes, [0]);
  assert.deepEqual(plan.shards[1].hunkIndexes, [1]);
  assert.deepEqual(plan.shards[2].hunkIndexes, [2]);
  assert.equal(plan.shards[0].kind, 'hunk');
  assert.equal(plan.shards[0].hunkIndex, 0);
  assert.equal(plan.shards[0].startLine, 1);
  assert.equal(plan.shards[0].endLine, 100);
  assert.equal(plan.shards[2].startLine, 400);
  assert.equal(plan.shards[2].endLine, 500);
  plan.shards.forEach((s, i) => {
    assert.equal(s.shardId, `s${String(i).padStart(2, '0')}`);
    assert.equal(s.workerIndex, i % 2);
    assert.equal(s.wave, Math.floor(i / (2 * 1)));
  });
  assert.deepEqual(validatePlanCoverage(diff, plan, cfg), {
    complete: true,
    errors: [],
    coveredFiles: ['src/a.ts', 'src/m.ts', 'src/z.ts'],
    coveredHunks: ['src/a.ts#0', 'src/a.ts#1', 'src/a.ts#2', 'src/m.ts#0', 'src/z.ts#0', 'src/z.ts#1'],
  });
});

test('validatePlanCoverage: 缺片/重复/错配 workerIndex 均判不完整', () => {
  const diff = { files: [makeFile('a.ts', 10), makeFile('b.ts', 10)] };
  const cfg = { parallel: { maxWorkers: 2, maxShardsPerWorker: 4, hunkSplitMinBytes: 12000 } };
  const plan = planShards(diff, cfg);
  assert.equal(validatePlanCoverage(diff, plan, cfg).complete, true);
  const missing = { ...plan, shards: plan.shards.slice(0, 1) };
  assert.equal(validatePlanCoverage(diff, missing, cfg).complete, false);
  const dup = { ...plan, shards: [...plan.shards, { ...plan.shards[0] }] };
  assert.equal(validatePlanCoverage(diff, dup, cfg).complete, false);
  const badWorker = { ...plan, shards: plan.shards.map((s) => ({ ...s, workerIndex: 0 })) };
  assert.equal(validatePlanCoverage(diff, badWorker, cfg).complete, false);
});

test('aggregateReview: 聚合排序、最高严重级、sources 全保留、完整性/快照校验', () => {
  const expectedShards = [
    { shardId: 's00', file: 'src/b.ts', startLine: 1, endLine: 100 },
    { shardId: 's01', file: 'src/a.ts', startLine: 1, endLine: 100 },
    { shardId: 's02', file: 'src/a.ts', startLine: 101, endLine: 200 },
    { shardId: 's03', file: 'src/a.ts', startLine: 101, endLine: 200 },
  ];
  const results = [
    { shardId: 's02', status: 'completed', findings: [
      { file: 'src/a.ts', line: 120, title: 'Low issue', severity: 'low' },
      { file: 'src/a.ts', line: 150, title: 'Blocker issue', severity: 'blocker' },
    ] },
    { shardId: 's01', status: 'completed', findings: [
      { file: 'src/a.ts', line: 10, title: 'Shared issue', severity: 'medium' },
    ] },
    { shardId: 's00', status: 'completed', findings: [
      { file: 'src/b.ts', line: 5, title: 'High issue', severity: 'high' },
    ] },
    { shardId: 's03', status: 'completed', findings: [
      { file: 'src/a.ts', line: 150, title: 'Blocker issue', severity: 'high' },
    ] },
  ];
  const agg = aggregateReview({ expectedShards, results, snapshot: SNAPSHOT, frozenSnapshot: SNAPSHOT, generatedAt: '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(Object.keys(agg).sort(), ['complete', 'findings', 'generatedAt', 'verdict']);
  assert.equal(agg.complete, true, JSON.stringify(agg));
  assert.equal(agg.complete, true);
  assert.equal(agg.verdict, 'issues_found');
  assert.equal(agg.generatedAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(agg.findings.map((f) => [f.file, f.line, f.severityMax, f.sources]), [
    ['src/a.ts', 150, 'blocker', ['s02', 's03']],
    ['src/b.ts', 5, 'high', ['s00']],
    ['src/a.ts', 10, 'medium', ['s01']],
    ['src/a.ts', 120, 'low', ['s02']],
  ]);
  for (const f of agg.findings) assert.equal(f.dedupeKey, dedupeKey(f));
  assert.deepEqual(aggregateReview({ expectedShards, results: [...results].reverse(), snapshot: SNAPSHOT, frozenSnapshot: SNAPSHOT, generatedAt: 'x' }).findings, agg.findings);
});

test('aggregateReview: 不完整/漂移/越界绝不 clean', () => {
  const expectedShards = [{ shardId: 's00', file: 'src/a.ts', startLine: 1, endLine: 20 }];
  const okResult = { shardId: 's00', status: 'completed', findings: [] };
  const base = { expectedShards, results: [okResult], snapshot: SNAPSHOT, frozenSnapshot: SNAPSHOT };

  assert.deepEqual(aggregateReview({ ...base, generatedAt: 't' }), {
    complete: true, findings: [], verdict: 'clean', generatedAt: 't',
  });
  const missing = aggregateReview({ ...base, results: [], generatedAt: 't' });
  assert.equal(missing.complete, false);
  assert.equal(missing.verdict, 'incomplete');
  const failed = aggregateReview({ ...base, results: [{ shardId: 's00', status: 'failed', findings: [] }] });
  assert.equal(failed.verdict, 'incomplete');
  const drift = aggregateReview({ ...base, snapshot: { ...SNAPSHOT, headSha: 'other' } });
  assert.equal(drift.complete, false);
  assert.equal(drift.verdict, 'incomplete');
  const outside = aggregateReview({ ...base, results: [{ shardId: 's00', status: 'completed', findings: [{ file: 'src/a.ts', line: 99, title: 'Out of range', severity: 'high' }] }] });
  assert.equal(outside.complete, false);
  assert.equal(outside.verdict, 'incomplete');
  assert.deepEqual(outside.findings, []);
});

test('groupFixUnits: 并查集传递闭包分组、同文件同 unit、确定性编号', () => {
  const findings = [
    { id: 'f1', status: 'open', severity: 'blocker', file: 'a.ts' },
    { id: 'f2', status: 'still_open', severity: 'high', files: ['a.ts', 'b.ts'] },
    { id: 'f3', status: 'open', severity: 'high', files: ['b.ts', 'c.ts'] },
    { id: 'f4', status: 'open', severity: 'medium', file: 'd.ts' },
    { id: 'f5', status: 'resolved', severity: 'blocker', file: 'd.ts' },
    { id: 'f6', status: 'open', severity: 'high' },
    { id: 'f7', status: 'open', severity: 'high', file: '../escape.ts' },
  ];
  const plan = groupFixUnits(findings);
  assert.equal(plan.units.length, 1);
  assert.equal(plan.units[0].unitId, 'unit-00');
  assert.deepEqual(plan.units[0].files, ['a.ts', 'b.ts', 'c.ts']);
  assert.deepEqual(plan.units[0].findingIds, ['f1', 'f2', 'f3']);
  assert.deepEqual(plan.unassignedFindingIds, ['f6']);
  assert.deepEqual(plan.invalidFindingIds, ['f7']);
  assert.equal(assertUnitsDisjoint(plan.units), true);
});

test('assertUnitsDisjoint / checkUnitWriteBoundary / isValidFixPath', () => {
  assert.throws(
    () => assertUnitsDisjoint([{ unitId: 'unit-00', files: ['a.ts'] }, { unitId: 'unit-01', files: ['a.ts', 'b.ts'] }]),
    (err) => err.code === 'PARALLEL_CONFLICT',
  );
  assert.equal(checkUnitWriteBoundary({ files: ['a.ts'] }, ['a.ts']).ok, true);
  assert.deepEqual(checkUnitWriteBoundary({ files: ['a.ts'] }, ['a.ts', 'b.ts', '../evil.ts']), {
    ok: false, violations: ['../evil.ts', 'b.ts'],
  });
  assert.equal(isValidFixPath('src/a.ts'), true);
  assert.equal(isValidFixPath('/etc/passwd'), false);
  assert.equal(isValidFixPath('C:/x.ts'), false);
  assert.equal(isValidFixPath('src/../x.ts'), false);
  assert.equal(isValidFixPath('.git/config'), false);
  assert.equal(isValidFixPath('src/.GIT/config'), false);
});

test('computeBatchStatus / computeReviewStatus / computeFixStatus 终态聚合公式', () => {
  const s = (status) => ({ status });
  assert.equal(computeBatchStatus([s('completed'), s('completed')]), 'completed');
  assert.equal(computeBatchStatus([s('completed'), s('failed')]), 'partial');
  assert.equal(computeBatchStatus([s('failed'), s('failed')]), 'failed');
  assert.equal(computeBatchStatus([s('cancelled'), s('cancelled')]), 'cancelled');
  assert.equal(computeBatchStatus([s('running'), s('queued')]), 'running');
  assert.equal(computeBatchStatus([s('cooldown'), s('completed')]), 'cooldown');
  assert.equal(computeBatchStatus([], { cancelled: true }), 'cancelled');

  assert.equal(computeReviewStatus({ shards: [s('completed'), s('completed')] }), 'completed');
  assert.equal(computeReviewStatus({ shards: [s('completed'), s('failed')] }), 'partial');
  assert.equal(computeReviewStatus({ shards: [s('failed'), s('failed')] }), 'failed');
  assert.equal(computeReviewStatus({ shards: [s('completed')], snapshotMatch: false }), 'failed');
  assert.equal(computeReviewStatus({ shards: [s('completed')], cancelled: true }), 'cancelled');
  assert.equal(computeReviewStatus({ shards: [s('running'), s('queued')] }), 'running');

  assert.equal(computeFixStatus({ units: [s('completed'), s('completed')] }), 'integrating');
  assert.equal(computeFixStatus({ units: [s('completed'), s('failed')] }), 'partial');
  assert.equal(computeFixStatus({ units: [s('failed'), s('failed')] }), 'failed');
  assert.equal(computeFixStatus({ units: [s('cancelled'), s('cancelled')] }), 'cancelled');
  assert.equal(computeFixStatus({ units: [], cancelled: true }), 'cancelled');
  assert.equal(computeFixStatus({ units: [s('completed')], integrationBlocked: true }), 'partial');
});

test('冷却/降并发/恢复数学', () => {
  assert.deepEqual(nextCooldownUntil({ now: 1000, attempt: 1, cooldownBaseMs: 30000 }), { cooldownUntil: 31000, backoffMs: 30000 });
  assert.deepEqual(nextCooldownUntil({ now: 1000, attempt: 2, cooldownBaseMs: 30000 }), { cooldownUntil: 61000, backoffMs: 60000 });
  assert.deepEqual(nextCooldownUntil({ now: 1000, attempt: 10, cooldownBaseMs: 30000 }), { cooldownUntil: 301000, backoffMs: 300000 });
  assert.equal(degradeConcurrency(4, 4), 2);
  assert.equal(degradeConcurrency(1, 4), 1);
  assert.equal(degradeConcurrency(99, 8), 4);
  assert.equal(GLOBAL_MAX, 8);
  assert.equal(recoverConcurrency({ effective: 2, max: 4, successStreak: 7 }), 2);
  assert.equal(recoverConcurrency({ effective: 2, max: 4, successStreak: 8 }), 3);
  assert.equal(recoverConcurrency({ effective: 4, max: 4, successStreak: 99 }), 4);
  assert.equal(recoverConcurrency({ effective: 8, max: 8, successStreak: 8 }), 8);
});

test('makeIdempotencyKeys: 确定性、包含快照与排序', () => {
  const a = makeIdempotencyKeys({ prRefs: ['b/repo#2', 'a/repo#1'], config: { maxWorkers: 4 } });
  const b = makeIdempotencyKeys({ prRefs: ['a/repo#1', 'b/repo#2'], config: { maxWorkers: 4 } });
  assert.equal(a.batchKey, b.batchKey);
  assert.match(a.batchKey, /^sha256:[0-9a-f]{64}$/);
  assert.equal(makeIdempotencyKeys({ idempotencyKey: 'custom' }).batchKey, 'custom');
  assert.equal(makeIdempotencyKeys({ batchId: 'B1', prRef: 'a/repo#1' }).batchItemKey, 'B1|a/repo#1');
  assert.equal(makeIdempotencyKeys({ jobId: 'J1', headSha: 'H1', diffHash: 'D1', planHash: 'P1' }).reviewKey, 'J1|H1|D1|P1');
  assert.equal(makeIdempotencyKeys({ reviewId: 'R1', shardId: 's00', attempts: 1 }).shardExecutionKey, 'R1|s00|1');
  const fixA = makeIdempotencyKeys({ jobId: 'J1', headSha: 'H1', findingIds: ['f2', 'f1'], files: ['a.ts'] });
  const fixB = makeIdempotencyKeys({ jobId: 'J1', headSha: 'H1', findingIds: ['f1', 'f2'], files: ['a.ts'] });
  assert.equal(fixA.fixKey, fixB.fixKey);
  assert.equal(makeIdempotencyKeys({ targetId: 'batch-1' }).cancelKey, 'batch-1|cancel');
});
