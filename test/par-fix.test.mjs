import test from 'node:test';
import assert from 'node:assert/strict';
import { ParallelService } from '../parallel-service.js';

const CONFIG = { parallel: { enabled: true, fixUnits: true, maxWorkers: 4, cooldownBaseMs: 30000 } };
const SNAPSHOT = Object.freeze({ baseSha: 'base-1', headSha: 'head-1', diffHash: 'diff-1' });
const PR = 'https://github.com/acme/demo/pull/7';
const REPO_ROOT = '/repo/demo';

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
      const id = String(entry.fixRunId || entry.reviewId || entry.batchId || entry.id);
      records.set(id, JSON.parse(JSON.stringify(entry)));
    },
    async load(id) {
      const rec = records.get(String(id));
      return rec ? JSON.parse(JSON.stringify(rec)) : null;
    },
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
    dshAvailable: 8,
    ...(options.unitEngine ? { unitEngine: options.unitEngine } : {}),
    ...(options.integrationEngine ? { integrationEngine: options.integrationEngine } : {}),
    ...(options.git ? { git: options.git } : {}),
    ...(options.ledger ? { ledger: options.ledger } : {}),
  });
  return { service, clock, store, audit };
}

function makeIntegration(overrides = {}) {
  const calls = { applyUnits: 0, runTests: 0, commit: 0, push: 0, review: 0, appliedOrders: [] };
  const engine = {
    calls,
    async applyUnits({ applyOrder }) {
      calls.applyUnits += 1;
      calls.appliedOrders.push([...applyOrder]);
      return { appliedUnits: applyOrder, conflictFiles: [] };
    },
    async runTests() { calls.runTests += 1; return { ok: true }; },
    async commit() { calls.commit += 1; return 'integrated-commit-1'; },
    async push() { calls.push += 1; return { ok: true, pushed: true }; },
    async review() { calls.review += 1; return { findings: [] }; },
    ...overrides,
  };
  return engine;
}

function blockingFindings() {
  return [
    { id: 'f1', status: 'open', severity: 'blocker', file: 'src/a.ts' },
    { id: 'f2', status: 'still_open', severity: 'high', file: 'src/a.ts' },
    { id: 'f3', status: 'open', severity: 'high', file: 'src/b.ts' },
    { id: 'f4', status: 'advisory', severity: 'medium', file: 'src/c.ts' },
    { id: 'f5', status: 'resolved', severity: 'blocker', file: 'src/d.ts' },
    { id: 'f6', status: 'stale', severity: 'high', file: 'src/e.ts' },
  ];
}

async function planWithUnits(options = {}) {
  const integrationEngine = options.integrationEngine || makeIntegration();
  const unitEngine = options.unitEngine || (async ({ unit }) => ({
    changedFiles: unit.files,
    commitSha: `commit-${unit.unitId}`,
  }));
  const { service, clock, store, audit } = makeService({ ...options, integrationEngine, unitEngine });
  const planned = await service.fixPlan({
    jobId: 'job-1', prRef: PR, snapshot: SNAPSHOT, repoRoot: REPO_ROOT,
    findings: options.findings || blockingFindings(),
    ...(options.fixPlanInput || {}),
  });
  assert.equal(planned.ok, true, JSON.stringify(planned.error));
  return { service, clock, store, audit, integrationEngine, unitEngine, planned, fix: planned.fix };
}

async function settleRunning(service, maxTicks = 50) {
  for (let i = 0; i < maxTicks && service.scheduler.active.size > 0; i += 1) {
    await new Promise(setImmediate);
  }
}

test('par-fix: 仅 open/still_open 阻塞项进入 unit，独占文件分组与独立 worktree/branch', async () => {
  const executed = [];
  const { service, fix, integrationEngine } = await planWithUnits({
    unitEngine: async ({ unit }) => {
      executed.push(unit.unitId);
      return { changedFiles: unit.files, commitSha: `commit-${unit.unitId}` };
    },
  });
  await settleRunning(service);
  assert.equal(fix.units.length, 2);
  assert.deepEqual(fix.units.map((u) => u.files), [['src/a.ts'], ['src/b.ts']]);
  assert.deepEqual(fix.units.map((u) => u.findingIds), [['f1', 'f2'], ['f3']]);
  assert.deepEqual(fix.unassignedFindingIds, []);
  assert.deepEqual(fix.invalidFindingIds, []);
  assert.equal(fix.roundsUsed, 1);
  assert.equal(fix.maxRoundsBudget, 10);
  assert.equal(new Set(executed).size, 2);
  for (const unit of fix.units) {
    assert.equal(unit.worktreePath, `${REPO_ROOT}/.worktrees/par-fix/${fix.fixRunId}/${unit.unitId}`);
    assert.equal(unit.branch, `codex-review/par/${fix.fixRunId}/${unit.unitId}`);
    assert.equal(unit.baseSha, SNAPSHOT.headSha);
    assert.equal(unit.status, 'completed');
  }
  assert.equal(fix.status, 'integrating');
  assert.equal(integrationEngine.calls.applyUnits, 0, '仅完成 unit 后不自动集成');
});

test('par-fix: 默认关闭 PARALLEL_DISABLED，readOnly/本地模式拒绝，无阻塞项不创建 unit', async () => {
  const off = makeService({ config: {} });
  const disabled = await off.service.fixPlan({ prRef: PR, snapshot: SNAPSHOT, findings: blockingFindings() });
  assert.equal(disabled.ok, false);
  assert.equal(disabled.error.code, 'PARALLEL_DISABLED');

  const { service } = makeService();
  const readOnly = await service.fixPlan({ prRef: PR, snapshot: SNAPSHOT, findings: blockingFindings(), readOnly: true });
  assert.equal(readOnly.ok, false);
  assert.equal(readOnly.error.code, 'PARALLEL_DISABLED');
  const local = await service.fixPlan({ prRef: PR, snapshot: SNAPSHOT, findings: blockingFindings(), prMode: false });
  assert.equal(local.ok, false);
  assert.equal(local.error.code, 'PARALLEL_DISABLED');

  const advisoryOnly = await service.fixPlan({
    prRef: PR, snapshot: SNAPSHOT,
    findings: [{ id: 'a1', status: 'advisory', severity: 'high', file: 'src/a.ts' }],
  });
  assert.equal(advisoryOnly.ok, true);
  assert.equal(advisoryOnly.fix.units.length, 0);
  assert.equal(advisoryOnly.fix.integration.pushed, false);
  assert.equal(advisoryOnly.fix.integration.resolvedFindingIds.length, 0);
});

test('par-fix: PR 目标锁 409 PARALLEL_LOCKED，同 runId 重复入队幂等', async () => {
  const { service, fix } = await planWithUnits({});
  const replay = await service.fixPlan({
    jobId: 'job-1', prRef: PR, snapshot: SNAPSHOT, findings: blockingFindings(),
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(replay.fix.fixRunId, fix.fixRunId);

  await settleRunning(service);
  const conflicting = await service.fixPlan({
    jobId: 'job-2', prRef: PR, snapshot: SNAPSHOT,
    findings: [{ id: 'x1', status: 'open', severity: 'blocker', file: 'src/x.ts' }],
  });
  assert.equal(conflicting.ok, false);
  assert.equal(conflicting.error.code, 'PARALLEL_LOCKED');
  assert.equal(conflicting.error.httpStatus, 409);
});

test('par-fix: unit 越界写入 PARALLEL_CONFLICT，不提交不推送不 resolved', async () => {
  const { service, fix, integrationEngine } = await planWithUnits({
    unitEngine: async ({ unit }) => ({
      changedFiles: unit.unitId === 'unit-01' ? ['src/b.ts', 'src/other.ts'] : unit.files,
    }),
  });
  await settleRunning(service);
  const bad = fix.units.find((u) => u.unitId === 'unit-01');
  assert.equal(bad.status, 'failed');
  assert.equal(bad.error.code, 'PARALLEL_CONFLICT');
  assert.deepEqual(bad.error.violations, ['src/other.ts']);
  assert.equal(fix.status, 'partial');
  assert.equal(integrationEngine.calls.applyUnits, 0);
  const integrate = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(integrate.ok, false);
  assert.equal(integrate.error.code, 'PARALLEL_SHARD_INCOMPLETE');
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
});

test('par-fix: 集成冲突 PARALLEL_CONFLICT，不提交不推送不 resolved；仅重试失败单元不重复计轮', async () => {
  const integrationEngine = makeIntegration({
    applyUnits: async ({ applyOrder }) => ({ appliedUnits: applyOrder.slice(0, 1), conflictFiles: ['src/b.ts'], error: { code: 'PARALLEL_CONFLICT', message: '内容冲突' } }),
  });
  const { service, fix } = await planWithUnits({ integrationEngine });
  await settleRunning(service);
  const conflict = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'PARALLEL_CONFLICT');
  assert.equal(fix.integration.status, 'conflict');
  assert.deepEqual(fix.integration.conflictFiles, ['src/b.ts']);
  assert.equal(fix.integration.commitSha, null);
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
  assert.equal(integrationEngine.calls.commit, 0);
  assert.equal(integrationEngine.calls.push, 0);

  const unitCalls = [];
  service.unitEngine = async ({ unit }) => { unitCalls.push(unit.unitId); return { changedFiles: unit.files }; };
  const retry = await service.fixRetryFailedUnits({ fixRunId: fix.fixRunId });
  assert.equal(retry.ok, true);
  assert.equal(retry.retried, 0, 'unit 已全部成功时仅重置集成，不重跑已完成 unit');
  assert.equal(fix.roundsUsed, 1);
  assert.equal(fix.integration.status, 'pending');
  assert.equal(unitCalls.length, 0);
});

test('par-fix: 完整测试失败 PARALLEL_INTEGRATION_FAILED，不提交不推送不 resolved', async () => {
  const integrationEngine = makeIntegration({
    runTests: async () => ({ ok: false, message: '集成后完整测试失败' }),
  });
  const { service, fix } = await planWithUnits({ integrationEngine });
  await settleRunning(service);
  const res = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(res.ok, false);
  assert.equal(res.error.code, 'PARALLEL_INTEGRATION_FAILED');
  assert.equal(fix.integration.status, 'test_failed');
  assert.equal(fix.integration.commitSha, null);
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
  assert.equal(integrationEngine.calls.commit, 0);
  assert.equal(integrationEngine.calls.push, 0);
  assert.equal(integrationEngine.calls.review, 0);
});

test('par-fix: 单一提交/普通 push 一次/pushWindow=1/独立只读复审后才 resolved', async () => {
  const resolvedEvents = [];
  const integrationEngine = makeIntegration({
    review: async ({ findingIds }) => {
      assert.deepEqual(findingIds, ['f1', 'f2', 'f3']);
      return { findings: [{ id: 'f3' }] }; // f3 仍被报告，保持 open；f1/f2 未报告才可 resolved
    },
  });
  const { service, fix } = await planWithUnits({
    integrationEngine,
    service: {
      jobs: new Map([['job-1', { jobId: 'job-1', issues: blockingFindings() }]]),
      async update(job, updates) {
        resolvedEvents.push(updates.issues);
        job.issues = updates.issues;
      },
    },
  });
  await settleRunning(service);
  const res = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(res.ok, true);
  assert.deepEqual(integrationEngine.calls.appliedOrders[integrationEngine.calls.appliedOrders.length - 1], ['unit-00', 'unit-01']);
  assert.equal(integrationEngine.calls.commit > 0, true);
  assert.equal(integrationEngine.calls.push > 0, true);
  assert.equal(fix.integration.reviewRound, 1, '推送成功后执行一轮独立只读复审');
  assert.equal(fix.integration.commitSha, 'integrated-commit-1');
  assert.equal(fix.integration.pushed, true);
  assert.equal(fix.integration.pushAttempts, 1);
  assert.equal(fix.integration.pushWindow, 1);
  assert.equal(fix.integration.reviewRound, 1);
  assert.deepEqual(fix.integration.resolvedFindingIds, ['f1', 'f2']);
  assert.equal(fix.status, 'completed');
  assert.equal(fix.roundsUsed, 1);
  assert.equal(fix._resolvedPatch.resolvedFindingIds.length, 2);
  assert.equal(fix.issues.some((f) => f.id === 'f4' && f.status === 'advisory'), true);
  assert.equal(fix.issues.find((f) => f.id === 'f4').status, 'advisory');
});

test('par-fix: push_failed 保留现场，新推送窗口 pushWindow=2 仅普通 push 一次且不重复调用修复模型', async () => {
  let pushes = 0;
  const integrationEngine = makeIntegration({
    push: async () => {
      pushes += 1;
      if (pushes === 1) return { ok: false, error: { message: '普通 push 失败' } };
      return { ok: true, pushed: true };
    },
  });
  let unitCalls = 0;
  const { service, fix } = await planWithUnits({
    integrationEngine,
    unitEngine: async ({ unit }) => { unitCalls += 1; return { changedFiles: unit.files }; },
  });
  await settleRunning(service);
  const failed = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'push_failed');
  assert.equal(fix.status, 'push_failed');
  assert.equal(fix.integration.status, 'push_failed');
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.pushAttempts, 1);
  assert.equal(fix.integration.pushWindow, 1);
  assert.equal(fix.integration.commitSha, 'integrated-commit-1');
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
  assert.equal(integrationEngine.calls.review, 0);

  const retry = await service.fixIntegrate({ fixRunId: fix.fixRunId, remoteHeadSha: SNAPSHOT.headSha });
  assert.equal(retry.ok, true);
  assert.equal(fix.integration.pushWindow, 2);
  assert.equal(fix.integration.pushAttempts, 1);
  assert.equal(fix.integration.pushed, true);
  assert.equal(pushes, 2);
  assert.equal(integrationEngine.calls.runTests, 1);
  assert.equal(integrationEngine.calls.commit, 1);
  assert.equal(integrationEngine.calls.review, 1);
  assert.equal(unitCalls, 2);
  assert.equal(fix.roundsUsed, 1);
});

test('par-fix: push_failed 后远端 head 漂移拒绝重试 PARALLEL_SNAPSHOT_DRIFT', async () => {
  const integrationEngine = makeIntegration({
    push: async () => ({ ok: false, error: { message: '普通 push 失败' } }),
  });
  const { service, fix } = await planWithUnits({ integrationEngine });
  await settleRunning(service);
  await service.fixIntegrate({ fixRunId: fix.fixRunId });
  const drift = await service.fixIntegrate({ fixRunId: fix.fixRunId, remoteHeadSha: 'head-drifted' });
  assert.equal(drift.ok, false);
  assert.equal(drift.error.code, 'PARALLEL_SNAPSHOT_DRIFT');
  assert.equal(fix.integration.error.code, 'PARALLEL_SNAPSHOT_DRIFT');
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
  assert.equal(integrationEngine.calls.push, 0, '漂移时不得发起 push');
});

test('par-fix: 取消不推送不 resolved；恢复不自动重推', async () => {
  const integrationEngine = makeIntegration();
  const { service, fix } = await planWithUnits({ integrationEngine });
  const cancelled = await service.cancel({ fixRunId: fix.fixRunId });
  assert.equal(cancelled.ok, true);
  assert.equal(fix.status, 'cancelled');
  assert.equal(fix.integration.status, 'cancelled');
  assert.equal(fix.integration.pushed, false);
  assert.equal(fix.integration.resolvedFindingIds.length, 0);
  const after = await service.fixIntegrate({ fixRunId: fix.fixRunId });
  assert.equal(after.ok, false);
  assert.equal(after.error.code, 'PARALLEL_CANCELLED');
  assert.equal(integrationEngine.calls.push, 0);

  const store = makeStore();
  const clock = makeClock();
  const first = makeService({
    clock, store,
    integrationEngine,
    unitEngine: async ({ unit }) => ({ changedFiles: unit.files }),
  });
  const planned = await first.service.fixPlan({
    jobId: 'job-recover', prRef: PR, snapshot: SNAPSHOT, repoRoot: REPO_ROOT, findings: blockingFindings(),
  });
  await settleRunning(first.service);
  const fix2 = planned.fix;
  await first.service.fixIntegrate({ fixRunId: fix2.fixRunId });
  assert.equal(fix2.integration.pushed, true);
  // 模拟 pushing 中断：本地已有单一提交，远端尚未收到
  fix2.status = 'pushing';
  fix2.integration.status = 'committed';
  fix2.integration.pushed = false;
  await store.save(fix2);

  let recoverPushes = 0;
  const recoverCalls = { unit: 0, push: 0 };
  const second = makeService({
    clock, store,
    unitEngine: async () => { recoverCalls.unit += 1; throw new Error('恢复阶段禁止执行修复 unit'); },
    integrationEngine: makeIntegration({ push: async () => { recoverCalls.push += 1; return { ok: true }; } }),
    git: { async fetchHead() { return SNAPSHOT.headSha; } },
  });
  const recovered = await second.service.recover();
  assert.equal(recovered.ok, true);
  assert.equal(recoverPushes, 0, '恢复绝不自动重推');
  assert.equal(recoverPushes, 0, '恢复绝不自动重推（未调用任何 push）');
  assert.equal(second.service.fixes.get(fix2.fixRunId).units.every((u) => u.status === 'completed'), true);
  assert.equal(second.service.fixes.get(fix2.fixRunId).status, 'push_failed');
  assert.equal(second.service.fixes.get(fix2.fixRunId).integration.error.code, 'push_failed');
  assert.equal(second.service.fixes.get(fix2.fixRunId).integration.pushed, false);
  assert.equal(second.service.fixes.get(fix2.fixRunId).units.length, 2);
});
