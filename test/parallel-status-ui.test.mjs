import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { ParallelService, ParallelStore } from '../parallel-service.js';

function resolveReact() {
  const candidates = [
    new URL('../package.json', import.meta.url),
    'C:/Users/a/.dsh/codex-review/pr-4bbcdcc4af3a6241/workspace/workspace-app/package.json',
    'C:/Users/a/.dsh/codex-review/pr-b2ebd41d141fa6da/workspace/workspace-app/package.json',
    'C:/Users/a/.dsh/profiles/desktop/package.json',
  ];
  for (const base of candidates) {
    try {
      const req = createRequire(base);
      const React = req('react');
      const ReactDOMServer = req('react-dom/server');
      if (React && typeof ReactDOMServer.renderToStaticMarkup === 'function') {
        return { React, renderToStaticMarkup: ReactDOMServer.renderToStaticMarkup };
      }
    } catch { /* try next candidate */ }
  }
  return null;
}

const reactBundle = resolveReact();
const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function loadUi({ pure = false } = {}) {
  const React = pure ? {
    Component: class {},
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    useState: (v) => [v, () => {}],
    useEffect() {}, useLayoutEffect() {}, useCallback: (fn) => fn, useRef: (v) => ({ current: v }),
  } : (reactBundle ? reactBundle.React : {
    createElement: (type, props, ...children) => ({ type, props: { ...(props || {}), children } }),
    useState: (v) => [v, () => {}],
    useEffect() {}, useLayoutEffect() {}, useCallback: (fn) => fn, useRef: (v) => ({ current: v }),
  });
  const warnings = [];
  const context = {
    console: { log() {}, warn() {}, error() {} },
    URL,
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
    MutationObserver: class { observe() {} disconnect() {} },
    document: { body: { tagName: 'BODY' }, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} },
    location: { href: 'http://127.0.0.1:59999/' },
    navigator: { language: 'zh-CN' },
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
  };
  context.window = {
    location: context.location,
    navigator: context.navigator,
    addEventListener() {}, removeEventListener() {},
    setTimeout: context.setTimeout, clearTimeout: context.clearTimeout,
    setInterval: context.setInterval, clearInterval: context.clearInterval,
    getComputedStyle: context.getComputedStyle,
    __ModuleLoader__: {
      load(spec) {
        spec.factory((name) => {
          if (name === 'react') return React;
          if (name === 'react-dom') return { createPortal: () => null };
          return {};
        });
      },
    },
  };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'client.js' });
  const ui = context.__parallelUi;
  assert.ok(ui && typeof ui.CodexReviewParallelSection === 'function');
  return ui;
}

const ui = loadUi();
const uiPure = loadUi({ pure: true });
const render = (props) => reactBundle
  ? reactBundle.renderToStaticMarkup(reactBundle.React.createElement(ui.CodexReviewParallelSection, props))
  : '';

function collectElements(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, out);
    return out;
  }
  out.push(node);
  const children = node.props && node.props.children;
  if (Array.isArray(children)) for (const c of children) collectElements(c, out);
  else if (children) collectElements(children, out);
  return out;
}

function buttonsOf(props) {
  const tree = uiPure.CodexReviewParallelSection(props);
  return collectElements(tree).filter((el) => el.type === 'button').map((el) => ({
    ...el,
    props: { ...el.props, children: Array.isArray(el.props.children) ? el.props.children.join('') : el.props.children },
  }));
}

const makeBatch = (status) => ({
  batchId: `b-${status}`, status, maxWorkers: 4,
  items: [
    { prRef: 'https://github.com/acme/demo/pull/1', status: status === 'running' ? 'running' : status },
    { prRef: 'https://github.com/acme/demo/pull/2', status: status === 'partial' || status === 'failed' ? 'failed' : status === 'cancelled' ? 'cancelled' : status },
  ],
});

const makeReview = (status, extra = {}) => ({
  reviewId: `r-${status}-${Boolean(extra.fallbackUsed)}`,
  status,
  fallbackUsed: Boolean(extra.fallbackUsed),
  snapshot: { baseSha: 'base111', headSha: 'head222', diffHash: 'diff333' },
  shards: [
    { shardId: 's00', status: status === 'partial' ? 'failed' : status, findings: status === 'completed' ? [{ title: '阻塞项 A', severity: 'high', file: 'a.js' }] : [], error: status === 'partial' ? { code: 'PARALLEL_TIMEOUT', message: '分片超时' } : undefined },
    { shardId: 's01', status: status === 'running' ? 'running' : 'completed', findings: [] },
  ],
});

const makeFix = (status, integStatus, unitStatuses, extra = {}) => ({
  fixRunId: `f-${status}-${integStatus}`,
  status,
  maxWorkers: 4,
  units: unitStatuses.map((st, i) => ({ unitId: `u${i}`, status: st, files: [`src/f${i}.js`] })),
  integration: Object.assign({
    status: integStatus,
    applyOrder: ['u0', 'u1'],
    conflictFiles: integStatus === 'conflict' ? ['src/a.js', 'src/b.js'] : [],
    commitSha: ['committed', 'pushed', 'reviewing', 'reviewed'].includes(integStatus) ? 'abc123def' : undefined,
    pushed: integStatus === 'reviewed',
  }, extra.integration || {}),
  ...extra,
});

test('parallelHasRun 严格拒绝空数组 parallelFix 与混杂非本类记录', () => {
  assert.equal(ui.parallelHasRun({ ok: true, batches: [], reviews: [], fixes: [], parallelFix: [] }), false);
  assert.equal(ui.parallelHasRun({ parallelFix: [] }), false);
  assert.equal(ui.parallelHasRun({ ok: true, batches: [], reviews: [], fixes: [] }), false);
  assert.equal(ui.parallelHasRun(null), false);
  assert.equal(ui.parallelHasRun({ parallelFix: [{ fixRunId: 'f-1', units: [], status: 'running' }] }), true);
});

test('parallelSectionMeta 不把数组或异类对象当作 fix/batch，空数据渲染常驻空闲面板', () => {
  const meta = ui.parallelSectionMeta({ parallelFix: [] });
  assert.equal(meta.fix, null);
  assert.equal(meta.batch, null);
  assert.equal(meta.review, null);

  const mixed = ui.parallelSectionMeta({ batches: [{ reviewId: 'r-1', shards: [], status: 'running' }], fixes: [{ batchId: 'b-1', items: [], status: 'running' }] });
  assert.equal(mixed.batch.batchId, 'b-1', '混杂在 fixes 中的 batch 被正确归类');
  assert.equal(mixed.review.reviewId, 'r-1', '混杂在 batches 中的 review 被正确归类');

  const idleHtml = render({ data: { parallelFix: [] }, prUrl: 'https://github.com/acme/demo/pull/7' });
  assert.ok(idleHtml.includes('data-parallel-state="idle"'), '空闲态 section 常驻显示');
  assert.ok(idleHtml.includes('data-parallel-block="idle"') || idleHtml.includes('data-codex-review-parallel-block="idle"'));
  assert.ok(idleHtml.includes('待启动'));
  assert.ok(!idleHtml.includes('0/0 单元完成'), '不再渲染旧的 0/0 单元假骨架');
});

test('batch 各状态渲染文案、data 属性与告警/按钮互不相同', { skip: !reactBundle }, () => {
  const statuses = ['running', 'partial', 'completed', 'failed', 'cancelled'];
  const outputs = new Set();
  for (const st of statuses) {
    const html = render({ data: { batches: [makeBatch(st)] } });
    assert.ok(html.includes(`data-parallel-batch-status="${st}"`), `batch status attr ${st}`);
    assert.ok(html.includes(`data-parallel-tone="${st === 'completed' ? 'green' : (st === 'partial' || st === 'failed') ? 'red' : st === 'cancelled' ? 'gray' : 'blue'}"`), `banner tone ${st}`);
    assert.ok(!html.includes('运行中</span><span>由 /parallel-api 同步') || st === 'running', 'fallback 不写死运行中');
    outputs.add(html);
  }
  assert.equal(outputs.size, statuses.length);
});

test('review 状态、subAction 参数与 parallelApi 路由 action 保护', async () => {
  const states = [
    render({ data: { reviews: [makeReview('running')] } }),
    render({ data: { reviews: [makeReview('partial')] } }),
    render({ data: { reviews: [makeReview('completed')] } }),
    render({ data: { reviews: [makeReview('partial', { fallbackUsed: true })] } }),
  ];
  if (reactBundle) {
    assert.equal(new Set(states).size, 4, 'review 4 种状态 HTML 显著不同');
  }

  const calls = [];
  const partialButtons = buttonsOf({ data: { reviews: [makeReview('partial')] }, onAction: (action, params) => calls.push({ action, params }) });
  const retryBtn = partialButtons.find((b) => b.props.children === '重试失败分片');
  const fallbackBtn = partialButtons.find((b) => b.props.children === '回退单 Agent 完整审查');
  assert.ok(retryBtn && !retryBtn.props.disabled);
  assert.ok(fallbackBtn && !fallbackBtn.props.disabled);
  retryBtn.props.onClick();
  fallbackBtn.props.onClick();
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { action: 'review.aggregate', params: { reviewId: 'r-partial-false', subAction: 'retryFailed' } });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), { action: 'review.aggregate', params: { reviewId: 'r-partial-false', subAction: 'fallback' } });

  const cancelledButtons = buttonsOf({ data: { reviews: [makeReview('cancelled')] } });
  for (const label of ['重试失败分片', '回退单 Agent 完整审查', '触发聚合']) {
    assert.equal(cancelledButtons.find((b) => b.props.children === label).props.disabled, true, `${label} cancelled disabled`);
  }

  // parallelApi body: 即使调用方 params 混入 action，路由 action 仍然胜出
  let capturedBody = null;
  const ctxFetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const sandboxWindow = {
    location: { href: 'http://127.0.0.1:59999/' },
    navigator: { language: 'zh-CN' },
    addEventListener() {}, removeEventListener() {}, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    fetch: ctxFetch,
    __ModuleLoader__: { load(spec) { spec.factory(() => reactBundle ? reactBundle.React : {}); } },
  };
  const sandbox = { window: sandboxWindow, fetch: ctxFetch, URL, console };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  await sandbox.__parallelUi.parallelApi('review.aggregate', { reviewId: 'r-1', action: 'retryFailed', subAction: 'retryFailed' });
  assert.equal(capturedBody.action, 'review.aggregate');
  assert.equal(capturedBody.subAction, 'retryFailed');
});

test('fix 各阶段横幅色调、文案、流水线点亮状态与按钮集合互不相同', { skip: !reactBundle }, () => {
  const fixtures = {
    running: makeFix('running', 'pending', ['completed', 'running', 'queued']),
    ready: makeFix('running', 'pending', ['completed', 'completed', 'completed']),
    conflict: makeFix('partial', 'conflict', ['completed', 'failed']),
    pushFailed: makeFix('partial', 'push_failed', ['completed', 'completed']),
    reviewed: makeFix('completed', 'reviewed', ['completed', 'completed']),
    cancelled: makeFix('cancelled', 'pending', ['cancelled', 'cancelled']),
  };
  const outputs = new Set();
  for (const [key, fix] of Object.entries(fixtures)) {
    const html = render({ data: { fixes: [fix] } });
    assert.ok(html.includes(`data-parallel-fix-status="${fix.status}"`), key);
    assert.ok(html.includes(`data-parallel-integration-status="${fix.integration.status}"`), key);
    assert.ok(html.includes(`data-parallel-tone="${key === 'conflict' || key === 'pushFailed' ? 'red' : key === 'reviewed' ? 'green' : key === 'cancelled' ? 'gray' : 'blue'}"`), `${key} tone`);
    const expectedHeadline = fix.integration.status !== 'pending' ? fix.integration.status : fix.status;
    assert.ok(html.includes(`data-parallel-headline-status="${expectedHeadline}"`), `${key} headline`);
    outputs.add(html);
  }
  assert.equal(outputs.size, Object.keys(fixtures).length);

  const btnMap = (fix) => {
    const map = {};
    for (const b of buttonsOf({ data: { fixes: [fix] } })) map[b.props.children] = b;
    return map;
  };
  assert.ok(btnMap(fixtures.ready)['开始集中集成'], 'ready 显示开始集中集成');
  assert.equal(btnMap(fixtures.ready)['开始集中集成'].props.disabled, false);
  assert.ok(btnMap(fixtures.pushFailed)['重试推送'], 'push_failed 显示重试推送');
  assert.ok(btnMap(fixtures.pushFailed)['开始集中集成'], 'push_failed 额外保留开始集中集成');
  assert.equal(btnMap(fixtures.cancelled)['仅重试失败单元'].props.disabled, true);
  assert.equal(btnMap(fixtures.cancelled)['改为串行修复'].props.disabled, true);
  assert.equal(btnMap(fixtures.running)['改为串行修复'], undefined, '未受阻时不显示改为串行修复');
});

test('notice 非空时渲染提示条文本', { skip: !reactBundle }, () => {
  const html = render({ data: { fixes: [makeFix('running', 'pending', ['running'])] }, notice: '并行操作 fix.integrate 未执行：模拟失败' });
  assert.ok(html.includes('data-codex-review-parallel-notice="true"'));
  assert.ok(html.includes('并行操作 fix.integrate 未执行：模拟失败'));
});

test('空闲态常驻显示启动按钮并回调正确参数（不含嵌套 action 覆盖）', () => {
  const prUrl = 'https://github.com/acme/demo/pull/9';
  const html = render({ data: null, prUrl });
  assert.ok(html.includes('data-parallel-state="idle"'));
  assert.ok(html.includes('data-parallel-headline-status="idle"'));
  assert.ok(html.includes('data-parallel-tone="gray"'));
  assert.ok(html.includes('并行编队 · 空闲'));

  const calls = [];
  const btns = buttonsOf({
    data: null, prUrl,
    prRefs: [prUrl, 'https://github.com/acme/demo/pull/10'],
    onAction: (action, params) => calls.push({ action, params }),
  });
  const startReview = btns.find((b) => b.props['data-codex-review-parallel-action'] === 'review.start');
  const startBatch = btns.find((b) => b.props['data-codex-review-parallel-action'] === 'batch.plan');
  assert.ok(startReview && !startReview.props.disabled, 'PR 模式 review.start 可用');
  assert.ok(startBatch && !startBatch.props.disabled, 'batch.plan 可用');
  startReview.props.onClick();
  startBatch.props.onClick();
  assert.equal(calls[0].action, 'review.start');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].params)), { prRef: prUrl, maxWorkers: 4 });
  assert.equal(calls[0].params.action, undefined, 'params 内无嵌套 action 覆盖键');
  assert.equal(calls[1].action, 'batch.plan');
  assert.equal(calls[1].params.prRefs.length, 2);
  assert.equal(calls[1].params.maxWorkers, 4);

  // 本地模式禁用 L2 分片按钮
  const localBtns = buttonsOf({ data: null, isLocal: true, prUrl: '' });
  assert.equal(localBtns.find((b) => b.props['data-codex-review-parallel-action'] === 'review.start').props.disabled, true);
  // L3 假修改入口不提供
  assert.equal(localBtns.find((b) => b.props['data-codex-review-parallel-action'] === 'fix.plan'), undefined);
});

test('后端 status() 无 parallelFix 数组、分类干净、重启后保留非终态与最近 3 条终态', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'par-status-test-'));
  try {
    const store = new ParallelStore({ stateRoot: tmp });
    const svc1 = new ParallelService({ store, stateRoot: tmp });
    const empty = await svc1.status();
    assert.equal(empty.parallelFix, undefined);
    assert.deepEqual(empty.batches, []);
    assert.deepEqual(empty.reviews, []);
    assert.deepEqual(empty.fixes, []);

    // Simulate Host restart: fresh service instance reads disk records.
    await store.save({ batchId: 'b-live', status: 'running', items: [{ prRef: 'https://github.com/acme/demo/pull/1', status: 'running' }] });
    await store.save({ reviewId: 'r-live', status: 'running', shards: [{ shardId: 's0', status: 'running' }], createdAtMs: 100 });
    await store.save({ fixRunId: 'f-live', status: 'running', units: [{ unitId: 'u0', status: 'running' }], createdAtMs: 200 });
    for (let i = 0; i < 5; i += 1) {
      await store.save({ reviewId: `r-term-${i}`, status: 'completed', shards: [], finishedAtMs: 1000 + i });
    }
    await store.save({ kind: 'lock', id: 'lock-1', status: 'running' });

    const svc2 = new ParallelService({ store, stateRoot: tmp });
    const snap = await svc2.status();
    assert.equal('parallelFix' in snap, false, '无参 status 不返回 parallelFix 字段');
    assert.deepEqual(snap.batches.map((b) => b.batchId), ['b-live'], 'review/fix/lock 不混入 batches');
    assert.ok(snap.reviews.some((r) => r.reviewId === 'r-live'), '重启后非终态 review 保留');
    assert.ok(snap.fixes.some((f) => f.fixRunId === 'f-live'), '重启后非终态 fix 保留');
    const terminals = snap.reviews.filter((r) => r.status === 'completed');
    assert.equal(terminals.length, 3, '终态 review 最多保留最近 3 条');
    assert.deepEqual(terminals.map((r) => r.reviewId), ['r-term-4', 'r-term-3', 'r-term-2']);

    const byPr = await svc2.status({ prRef: 'https://github.com/acme/demo/pull/1' });
    assert.ok(byPr.batches.every((b) => b.batchId && Array.isArray(b.items)));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('parallelSectionMeta 非终态优先于旧 completed，且多个非终态按时间最新择优', () => {
  const oldCompleted = { batchId: 'b-old', status: 'completed', items: [], finishedAtMs: 9000, updatedAtMs: 9000 };
  const newRunning = { batchId: 'b-running', status: 'running', items: [], createdAtMs: 1000, updatedAtMs: 1000 };
  const newerRunning = { batchId: 'b-running-new', status: 'running', items: [], createdAtMs: 2000, updatedAtMs: 2000 };

  const m1 = ui.parallelSectionMeta({ parallelBatch: oldCompleted, batches: [oldCompleted, newRunning] });
  assert.equal(m1.batch.batchId, 'b-running', '运行中的新批次优先于 singles 里的旧终态批次');

  const m2 = ui.parallelSectionMeta({ batches: [oldCompleted, newRunning] });
  assert.equal(m2.batch.batchId, 'b-running', '数组内旧终态排最前也不盖过非终态');

  const m3 = ui.parallelSectionMeta({ batches: [newRunning, newerRunning] });
  assert.equal(m3.batch.batchId, 'b-running-new', '两个非终态候选取 updatedAtMs 最新的一条');

  const norm = ui.normalizeParallelStatusData({
    parallelReview: { reviewId: 'r-done', status: 'completed', shards: [], updatedAt: '2026-01-01T10:00:00Z' },
    reviews: [
      { reviewId: 'r-a', status: 'running', shards: [], updatedAt: '2026-01-01T09:00:00Z' },
      { reviewId: 'r-b', status: 'queued', shards: [], updatedAt: '2026-01-01T11:00:00Z' },
    ],
  });
  assert.equal(norm.parallelReview.reviewId, 'r-b', 'ISO 时间参与比较，normalizeParallelStatusData 与 parallelSectionMeta 一致');
});

test('ParallelStore 缓存下 listNonTerminal / status 分类严格且非终态按时间降序', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'par-store-cache-test-'));
  try {
    const store = new ParallelStore({ stateRoot: tmp });
    await store.save({ batchId: 'b-old-live', status: 'running', items: [], updatedAtMs: 100 });
    await store.save({ batchId: 'b-new-live', status: 'running', items: [], updatedAtMs: 500 });
    await store.save({ reviewId: 'r-live-1', status: 'running', shards: [], updatedAtMs: 800 });
    await store.save({ fixRunId: 'f-live-1', status: 'running', units: [], updatedAtMs: 900 });
    await store.save({ kind: 'lock', id: 'lock-1', status: 'running' });

    const nonTerm = await store.listNonTerminal();
    assert.equal(nonTerm.some((r) => r.kind === 'lock'), false, 'lock 不进入 listNonTerminal');
    const svc = new ParallelService({ store, stateRoot: tmp });
    const snap = await svc.status();
    assert.ok(snap.batches.every((b) => b.batchId && !b.reviewId && !b.fixRunId), 'batches 严格只含批次');
    assert.ok(snap.reviews.every((r) => r.reviewId && !r.batchId), 'reviews 严格只含审查');
    assert.ok(snap.fixes.every((f) => f.fixRunId && !f.batchId), 'fixes 严格只含修复');
    assert.deepEqual(snap.batches.map((b) => b.batchId), ['b-new-live', 'b-old-live'], 'status 非终态按更新时间降序');

    await store.save({ batchId: 'b-old-live', status: 'completed', items: [], updatedAtMs: 1000 });
    const svcAfterWrite = new ParallelService({ store, stateRoot: tmp });
    const afterOverwrite = await svcAfterWrite.status();
    assert.deepEqual(afterOverwrite.batches.filter((b) => b.status === 'running').map((b) => b.batchId), ['b-new-live']);
    await store.remove('b-old-live');
    assert.equal(await store.load('b-old-live'), null, 'remove 清理缓存且 load 返回 null');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
