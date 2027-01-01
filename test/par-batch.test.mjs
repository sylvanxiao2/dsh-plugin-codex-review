import test from 'node:test';
import assert from 'node:assert/strict';
import { ParallelService } from '../parallel-service.js';

const ENABLED = { parallel: { enabled: true, multiPr: true, maxWorkers: 4, cooldownBaseMs: 30000 } };
const PR_A = 'https://github.com/acme/demo/pull/1';
const PR_B = 'https://github.com/acme/demo/pull/2';
const PR_C = 'https://github.com/acme/demo/pull/3';

function makeClock(start = 1_700_000_000_000) {
  const state = { value: start };
  return {
    now: () => state.value,
    set(value) { state.value = value; },
    advance(ms) { state.value += ms; },
    state,
  };
}

function makeStore() {
  const records = new Map();
  const store = {
    records,
    async save(entry) {
      const copy = JSON.parse(JSON.stringify(entry));
      records.set(String(copy.id ?? copy.batchId ?? copy.reviewId ?? copy.fixRunId), copy);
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
  return store;
}

function makeAudit() {
  const events = [];
  return {
    events,
    emit(name, data) { events.push({ name, data }); },
    info(line) { events.push({ name: 'info', line }); },
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeService(options = {}) {
  const clock = options.clock || makeClock();
  const store = options.store || makeStore();
  const audit = options.audit || makeAudit();
  const config = options.config === undefined ? ENABLED : options.config;
  const service = new ParallelService({
    config,
    store,
    clock,
    logger: audit,
    dshAvailable: options.dshAvailable ?? 8,
    ...(options.spawner ? { spawner: options.spawner } : {}),
    ...(options.engine ? { engine: options.engine } : {}),
    ...(options.git ? { git: options.git } : {}),
  });
  return { service, clock, store, audit };
}

function itemOf(batch, prRef) {
  return (batch.items || []).find((i) => i.prRef === prRef);
}

test('par-batch: 默认关闭 PARALLEL_DISABLED，不产生任何批次或持久化', async () => {
  let spawns = 0;
  const { service, store } = makeService({
    config: {},
    spawner: async () => { spawns += 1; return { ok: true }; },
  });
  const plan = await service.batchPlan({ prRefs: [PR_A, PR_B] });
  assert.equal(plan.ok, false);
  assert.equal(plan.error.code, 'PARALLEL_DISABLED');
  assert.equal(service.batches.size, 0);
  assert.equal(store.records.size, 0);
  assert.equal(spawns, 0);
  const status = await service.status();
  assert.equal(status.ok, true);
  assert.deepEqual(status.batches, []);
});

test('par-batch: 并发默认 4、显式 5，>8 抛 PARALLEL_LIMIT_EXCEEDED，确定顺序补位', async () => {
  const refs = Array.from({ length: 6 }, (_, i) => `https://github.com/acme/demo/pull/${i + 1}`);
  const gates = new Map();
  const started = [];
  let runningMax = 0;
  const { service } = makeService({
    spawner: async ({ prRef }) => {
      started.push(prRef);
      runningMax = Math.max(runningMax, service.scheduler.active.size);
      const gate = deferred();
      gates.set(prRef, gate);
      await gate.promise;
      return { ok: true, prRef };
    },
  });
  const planned = await service.batchPlan({ prRefs: refs });
  assert.equal(planned.ok, true);
  assert.equal(planned.effective.maxWorkers, 4);
  assert.equal(service.scheduler.active.size, 4);
  assert.equal(runningMax, 4);
  assert.deepEqual(started, refs.slice(0, 4));
  for (const gate of gates.values()) gate.resolve();
  for (let i = 0; i < 60 && started.length < refs.length; i += 1) await new Promise(setImmediate);
  for (const gate of gates.values()) gate.resolve();
  for (let i = 0; i < 60 && service.scheduler.active.size > 0; i += 1) await new Promise(setImmediate);
  const final = await service.batchStatus({ batchId: planned.batch.batchId });
  assert.equal(final.summary.completed, 6);
  assert.equal(started.length, 6);
  assert.equal(new Set(started).size, 6);

  runningMax = 0;
  const five = makeService({
    config: { parallel: { enabled: true, multiPr: true, maxWorkers: 5 } },
    spawner: async () => {
      runningMax = Math.max(runningMax, five.service.scheduler.active.size);
      return { ok: true };
    },
  });
  const refs10 = Array.from({ length: 10 }, (_, i) => `https://github.com/acme/demo/pull/${i + 101}`);
  const res5 = await five.service.batchPlan({ prRefs: refs10 });
  assert.equal(res5.ok, true);
  assert.equal(res5.effective.maxWorkers, 5);
  assert.equal(five.service.scheduler.getEffectiveConcurrency(), 5);
  assert.equal(runningMax, 5);

  const over = await five.service.batchPlan({ prRefs: [PR_A], maxWorkers: 9 });
  assert.equal(over.ok, false);
  assert.equal(over.error.code, 'PARALLEL_LIMIT_EXCEEDED');
  assert.equal(over.error.httpStatus, 400);
});

test('par-batch: 429 冷却释放槽位、冷却期不重复唤醒、到期单一重试通道、耗尽 PARALLEL_RATE_LIMITED', async () => {
  const clock = makeClock();
  let callsA = 0;
  let callsB = 0;
  const { service } = makeService({
    clock,
    config: { parallel: { enabled: true, multiPr: true, maxWorkers: 4, cooldownBaseMs: 30000, maxAutoRetries: 1 } },
    spawner: async ({ prRef }) => {
      if (prRef === PR_A) {
        callsA += 1;
        throw Object.assign(new Error('too many requests'), { status: 429 });
      }
      callsB += 1;
      return { ok: true };
    },
  });
  const planned = await service.batchPlan({ prRefs: [PR_A, PR_B, PR_C] });
  assert.equal(planned.ok, true);
  const itemA = itemOf(planned.batch, PR_A);
  assert.equal(itemA.status, 'cooldown');
  assert.equal(itemA.cooldownUntil, clock.now() + 30000);
  assert.equal(itemA.error.code, 'PARALLEL_RATE_LIMITED');
  assert.equal(itemA.error.retryable, true);
  assert.equal(service.scheduler.degraded, true);
  assert.equal(service.scheduler.getEffectiveConcurrency(), 2);
  assert.equal(callsA, 1);
  assert.equal(callsB, 2);

  // 冷却期内多次调度不得重复唤醒 PR-A
  await service.status();
  await service.status();
  await service.pumpDueCooldowns();
  assert.equal(callsA, 1);
  assert.equal(itemA.status, 'cooldown');

  // 时钟越过冷却截止：单一重试通道只唤醒一次，耗尽后以 PARALLEL_RATE_LIMITED 失败
  clock.advance(30001);
  await service.status();
  assert.equal(callsA, 2);
  for (let i = 0; i < 30 && itemA.status === 'running'; i += 1) await new Promise(setImmediate);
  assert.equal(itemA.status, 'failed');
  assert.equal(itemA.error.code, 'PARALLEL_RATE_LIMITED');
  assert.match(itemA.error.message, /429 重试耗尽/);
  const final = await service.batchStatus({ batchId: planned.batch.batchId });
  assert.equal(final.summary.failed, 1);
  assert.equal(final.summary.completed, 2);
  assert.equal(final.batch.status, 'partial');
});

test('par-batch: 失败隔离，批次如实汇总 partial 且其他 PR 正常完成', async () => {
  const { service } = makeService({
    spawner: async ({ prRef }) => {
      if (prRef === PR_A) throw Object.assign(new Error('模型调用失败'), { code: 'REVIEW_FAILED' });
      if (prRef === PR_B) return { ok: false, error: { code: 'push_failed', message: '普通 push 失败' } };
      return { ok: true, verdict: 'clean' };
    },
  });
  const planned = await service.batchPlan({ prRefs: [PR_A, PR_B, PR_C] });
  assert.equal(planned.ok, true);
  const status = await service.batchStatus({ batchId: planned.batch.batchId });
  assert.equal(status.batch.status, 'partial');
  assert.equal(status.summary.completed, 1);
  assert.equal(status.summary.failed, 2);
  assert.equal(itemOf(status.batch, PR_A).error.code, 'REVIEW_FAILED');
  assert.equal(itemOf(status.batch, PR_B).error.code, 'push_failed');
  assert.equal(itemOf(status.batch, PR_C).status, 'completed');
  assert.equal(itemOf(status.batch, PR_C).result.verdict, 'clean');
});

test('par-batch: 重复入队幂等不重复调用模型，活动 409 PARALLEL_LOCKED', async () => {
  let calls = 0;
  const gates = [];
  const { service } = makeService({
    spawner: async () => {
      calls += 1;
      const gate = deferred();
      gates.push(gate);
      await gate.promise;
      return { ok: true };
    },
  });
  const p1 = await service.batchPlan({ prRefs: [PR_A], idempotencyKey: 'idem-batch-a' });
  assert.equal(p1.ok, true);
  const replay = await service.batchPlan({ prRefs: [PR_A], idempotencyKey: 'idem-batch-a' });
  assert.equal(replay.ok, true);
  assert.equal(replay.replayed, true);
  assert.equal(replay.batch.batchId, p1.batch.batchId);
  const replay2 = await service.batchPlan({ prRefs: [PR_A], idempotencyKey: 'other-key' });
  assert.equal(replay2.ok, true);
  assert.equal(replay2.replayed, true);
  assert.equal(calls, 1);

  const conflict = await service.batchPlan({ prRefs: [PR_A, PR_B], idempotencyKey: 'different-set' });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'PARALLEL_LOCKED');
  assert.equal(conflict.error.httpStatus, 409);
  assert.equal(calls, 1);
  for (const gate of gates) gate.resolve();
});

test('par-batch: 单 PR 取消与整批取消均收敛 cancelled，不发布结论', async () => {
  let calls = 0;
  let cancelSignals = 0;
  const { service } = makeService({
    spawner: async ({ signal }) => {
      calls += 1;
      return new Promise((resolve) => {
        signal?.addEventListener?.('abort', () => { cancelSignals += 1; resolve({ ok: true }); });
      });
    },
    engine: { async cancelPr() { cancelSignals += 1; } },
  });
  const planned = await service.batchPlan({ prRefs: [PR_A, PR_B, PR_C] });
  assert.equal(service.scheduler.active.size, 3);
  const single = await service.cancel({ batchId: planned.batch.batchId, prRef: PR_A });
  assert.equal(single.ok, true);
  assert.equal(single.item.status, 'cancelled');
  assert.equal(single.batch.status, 'running');

  const whole = await service.cancel({ batchId: planned.batch.batchId });
  assert.equal(whole.ok, true);
  assert.equal(whole.batch.status, 'cancelled');
  assert.equal(whole.summary.cancelled, 3);
  assert.equal(service.scheduler.active.size, 0);
  assert.ok(cancelSignals >= 1);
  assert.equal(calls, 3);
});

test('par-batch: 运行中漂移判 PARALLEL_SNAPSHOT_DRIFT 并丢弃旧结果', async () => {
  const state = { head: 'head-1' };
  const { service } = makeService({
    git: {
      async headSha(prRef) { return String(prRef).endsWith('/1') ? state.head : 'head-1'; },
      async checkSnapshot(prRef, snap) {
        return snap?.headSha === (String(prRef).endsWith('/1') ? state.head : 'head-1');
      },
    },
    spawner: async ({ prRef }) => {
      if (String(prRef).endsWith('/1')) state.head = 'head-2';
      return { ok: true, verdict: 'clean' };
    },
  });
  const planned = await service.batchPlan({ prRefs: [PR_A, PR_B] });
  assert.equal(planned.ok, true);
  for (let i = 0; i < 30 && itemOf(planned.batch, PR_B).status === 'running'; i += 1) {
    await new Promise(setImmediate);
  }
  const drifted = (planned.batch.items || []).filter((i) => i.error?.code === 'PARALLEL_SNAPSHOT_DRIFT');
  assert.equal(drifted.length, 1);
  assert.equal(itemOf(planned.batch, PR_A).status, 'failed');
  assert.equal(itemOf(planned.batch, PR_B).status, 'completed');
  assert.equal(planned.batch.drift?.code, 'PARALLEL_SNAPSHOT_DRIFT');
  assert.equal(planned.batch.status, 'partial');
  assert.equal(itemOf(planned.batch, PR_A).result, undefined);
});

test('par-batch: recover 不重复推送已完成项，运行中项重排后只执行一次', async () => {
  const clock = makeClock();
  const store = makeStore();
  const calls = [];
  const gates = new Map();
  const first = makeService({
    clock,
    store,
    spawner: async ({ prRef, signal }) => {
      calls.push(prRef);
      if (prRef === PR_A) return { ok: true, verdict: 'clean' };
      const gate = deferred();
      gates.set(prRef, gate);
      signal?.addEventListener?.('abort', () => gate.resolve({ ok: true }));
      await gate.promise;
      return { ok: true };
    },
  });
  const planned = await first.service.batchPlan({ prRefs: [PR_A, PR_B] });
  assert.equal(itemOf(planned.batch, PR_A).status, 'completed');
  assert.equal(itemOf(planned.batch, PR_B).status, 'running');

  let restarts = 0;
  const recovered = makeService({
    clock,
    store,
    spawner: async ({ prRef }) => {
      restarts += 1;
      assert.equal(prRef, PR_B, '已完成项不得重复执行');
      return { ok: true, verdict: 'clean' };
    },
  });
  const res = await recovered.service.recover();
  assert.equal(res.ok, true);
  assert.equal(res.recovered.length, 1);
  for (let i = 0; i < 20 && recovered.service.scheduler.active.size > 0; i += 1) await new Promise(setImmediate);
  assert.equal(restarts, 1);
  const latest = await recovered.service.batchStatus({ batchId: planned.batch.batchId });
  assert.equal(latest.batch.status, 'completed');
  assert.equal(latest.summary.completed, 2);
  assert.equal(calls.filter((c) => c === PR_A).length, 1);
});
