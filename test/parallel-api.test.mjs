import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  PARALLEL_API_PATH,
  PARALLEL_API_MAX_BODY_BYTES,
  PARALLEL_ACTION_MAP,
  PARALLEL_ERROR_STATUS,
  createParallelApiHandler,
  registerParallelApiRoute,
} from '../parallel-api.js';

function makeService(overrides = {}) {
  const calls = [];
  const service = {
    calls,
    async batchPlan(input) { calls.push(['batchPlan', input]); return { ok: true, action: 'batchPlan', input }; },
    async reviewPlan(input) { calls.push(['reviewPlan', input]); return { ok: true, action: 'reviewPlan', input }; },
    async reviewStart(input) { calls.push(['reviewStart', input]); return { ok: true, action: 'reviewStart', input }; },
    async reviewRunShard(input) { calls.push(['reviewRunShard', input]); return { ok: true, action: 'reviewRunShard', input }; },
    async reviewAggregate(input) { calls.push(['reviewAggregate', input]); return { ok: true, action: 'reviewAggregate', input }; },
    async fixPlan(input) { calls.push(['fixPlan', input]); return { ok: true, action: 'fixPlan', input }; },
    async fixRunUnit(input) { calls.push(['fixRunUnit', input]); return { ok: true, action: 'fixRunUnit', input }; },
    async fixIntegrate(input) { calls.push(['fixIntegrate', input]); return { ok: true, action: 'fixIntegrate', input }; },
    async fixRetryFailedUnits(input) { calls.push(['fixRetryFailedUnits', input]); return { ok: true, action: 'fixRetryFailedUnits', input }; },
    async status(input) { calls.push(['status', input]); return { ok: true, batches: [], reviews: [], fixes: [] }; },
    async cancel(input) { calls.push(['cancel', input]); return { ok: true, action: 'cancel', input }; },
    ...overrides,
  };
  return service;
}

async function withHandler(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    return await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function call(base, {
  method = 'POST',
  path = PARALLEL_API_PATH,
  body,
  contentType = 'application/json',
  headers = {},
} = {}) {
  const requestHeaders = { ...headers };
  if (body !== undefined) requestHeaders['content-type'] = contentType;
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  const response = await fetch(`${base}${path}`, {
    method,
    headers: requestHeaders,
    body: method === 'GET' || body === undefined ? undefined : payload,
  });
  return {
    status: response.status,
    headers: response.headers,
    json: await response.json(),
  };
}

test('parallel-api: 11 个冻结动作精确映射且全部可执行', async () => {
  assert.equal(Object.keys(PARALLEL_ACTION_MAP).length, 11);
  assert.deepEqual(PARALLEL_ACTION_MAP, {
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
  const service = makeService();
  const handler = createParallelApiHandler(service);
  await withHandler(handler, async (base) => {
    for (const [action, methodName] of Object.entries(PARALLEL_ACTION_MAP)) {
      const res = await call(base, {
        body: { action, batchId: 'b-1', reviewId: 'r-1', fixRunId: 'f-1' },
      });
      assert.equal(res.status, 200, `${action} -> 200`);
      assert.equal(res.json.ok, true);
      if (action !== 'status') assert.equal(res.json.action, methodName);
      assert.equal(service.calls.at(-1)[0], methodName);
    }
    const agg = await call(base, { body: { action: 'review.aggregate', reviewId: 'r-1' } });
    assert.equal(agg.status, 200);
    const aggregateCall = service.calls.filter(([name]) => name === 'reviewAggregate').at(-1);
    assert.equal(aggregateCall[1].action, undefined, 'review.aggregate 的路由 action 字段已移除');

    for (const subAction of ['retryFailed', 'fallback', 'aggregate']) {
      const sub = await call(base, {
        body: { action: 'review.aggregate', reviewId: 'r-1', subAction },
      });
      assert.equal(sub.status, 200);
      const callEntry = service.calls.filter(([name]) => name === 'reviewAggregate').at(-1);
      assert.equal(callEntry[1].action, subAction, `subAction=${subAction} 透传为 service action`);
      assert.equal(callEntry[1].subAction, undefined, 'subAction 字段本身不传给 service');
    }
  });
});

test('parallel-api: GET /status 与 POST status，query 白名单与安全响应头', async () => {
  const service = makeService();
  const handler = createParallelApiHandler(service);
  await withHandler(handler, async (base) => {
    const get = await call(base, { method: 'GET', path: `${PARALLEL_API_PATH}/status?batchId=b-9&secret=ignored` });
    assert.equal(get.status, 200);
    assert.equal(get.json.ok, true);
    assert.deepEqual(service.calls.at(-1), ['status', { batchId: 'b-9' }]);

    const shortGet = await call(base, { method: 'GET', path: '/status?fixRunId=f-9&prRef=acme/demo%231' });
    assert.equal(shortGet.status, 200);
    assert.deepEqual(service.calls.at(-1), ['status', { fixRunId: 'f-9', prRef: 'acme/demo#1' }]);
    assert.equal(get.headers.get('cache-control'), 'no-store');
    assert.equal(get.headers.get('x-content-type-options'), 'nosniff');
    assert.match(get.headers.get('content-type'), /application\/json/);

    const post = await call(base, { body: { action: 'status', batchId: 'b-2' } });
    assert.equal(post.status, 200);
    assert.deepEqual(service.calls.at(-1), ['status', { action: 'status', batchId: 'b-2' }]);
  });
});

test('parallel-api: 错误码映射 HTTP 状态与保留终态摘要', async () => {
  const expected = {
    PARALLEL_DISABLED: 403,
    PARALLEL_LIMIT_EXCEEDED: 400,
    PARALLEL_RATE_LIMITED: 429,
    PARALLEL_SHARD_INCOMPLETE: 409,
    PARALLEL_SNAPSHOT_DRIFT: 409,
    PARALLEL_CONFLICT: 409,
    PARALLEL_INTEGRATION_FAILED: 409,
    PARALLEL_LOCKED: 409,
    PARALLEL_DEPTH_EXCEEDED: 403,
    PARALLEL_INVALID_INPUT: 400,
    PARALLEL_NOT_FOUND: 404,
    PARALLEL_CANCELLED: 409,
    PARALLEL_EXECUTOR_UNAVAILABLE: 503,
    push_failed: 409,
  };
  assert.deepEqual({ ...PARALLEL_ERROR_STATUS }, expected);
  const service = makeService({
    async fixPlan() {
      return {
        ok: false,
        error: { code: 'PARALLEL_CONFLICT', message: '项目冲突' },
        parallelFix: { status: 'failed' },
        fix: { status: 'failed' },
        summary: { fixRunId: 'f-1', pushed: false },
      };
    },
    async reviewAggregate() {
      return {
        ok: false,
        error: { code: 'PARALLEL_SHARD_INCOMPLETE', message: '分片不完整' },
        parallelReview: { status: 'partial' },
        aggregate: { complete: false, findings: [], verdict: 'incomplete' },
      };
    },
  });
  await withHandler(createParallelApiHandler(service), async (base) => {
    for (const [code, status] of Object.entries(expected)) {
      const single = makeService({
        async status() { return { ok: false, error: { code, message: `failure ${code}` } }; },
      });
      await withHandler(createParallelApiHandler(single), async (one) => {
        const res = await call(one, { body: { action: 'status' } });
        assert.equal(res.status, status, `${code} -> ${status}`);
        assert.equal(res.json.ok, false);
        assert.equal(res.json.error.code, code);
      });
    }
    const conflict = await call(base, { body: { action: 'fix.plan' } });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.json.error.code, 'PARALLEL_CONFLICT');
    assert.equal(conflict.json.summary.pushed, false);
    assert.equal(conflict.json.fix.status, 'failed');
    const incomplete = await call(base, { body: { action: 'review.aggregate' } });
    assert.equal(incomplete.status, 409);
    assert.equal(incomplete.json.aggregate.verdict, 'incomplete');
  });
});

test('parallel-api: 脱敏敏感信息后再返回与落日志', async () => {
  const secret = 'ghp_1234567890abcdefghijklmnopqrstuvwxyz';
  const service = makeService({
    async status() {
      throw new Error(`boom token=${secret} authorization: Bearer abcdefghijklmnop`);
    },
  });
  await withHandler(createParallelApiHandler(service), async (base) => {
    const res = await call(base, { body: { action: 'status' } });
    assert.equal(res.status, 500);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error.code, 'internal_error');
    assert.equal(res.json.error.message.includes(secret), false);
    assert.match(res.json.error.message, /\[REDACTED/);
  });
});

test('parallel-api: 405 / 415 / 413 / 400 与同源检查', async () => {
  let invoked = 0;
  const service = makeService({
    async status() { invoked += 1; return { ok: true }; },
  });
  await withHandler(createParallelApiHandler(service), async (base) => {
    const wrongMethod = await call(base, { method: 'DELETE', path: `${PARALLEL_API_PATH}/status` });
    assert.equal(wrongMethod.status, 405);
    assert.equal(wrongMethod.headers.get('allow'), 'GET, POST');
    assert.equal(wrongMethod.json.error.code, 'method_not_allowed');

    const wrongContent = await call(base, { body: { action: 'status' }, contentType: 'text/plain' });
    assert.equal(wrongContent.status, 415);
    assert.equal(wrongContent.json.error.code, 'invalid_content_type');

    const oversized = await call(base, {
      body: JSON.stringify({ action: 'status', padding: 'x'.repeat(PARALLEL_API_MAX_BODY_BYTES + 1) }),
    });
    assert.equal(oversized.status, 413);
    assert.equal(oversized.json.error.code, 'payload_too_large');

    const empty = await call(base, { body: '' });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.error.code, 'PARALLEL_INVALID_INPUT');
    const malformed = await call(base, { body: '{bad' });
    assert.equal(malformed.status, 400);
    const arrayBody = await call(base, { body: [] });
    assert.equal(arrayBody.status, 400);
    const unknown = await call(base, { body: { action: 'delete-everything' } });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.json.error.code, 'PARALLEL_INVALID_INPUT');

    const crossSite = await call(base, {
      body: { action: 'status' },
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(crossSite.status, 403);
    assert.equal(crossSite.json.error.code, 'forbidden');
    assert.equal(invoked, 0);
  });
});

test('parallel-api: registerParallelApiRoute 注册精确 auth 路由', () => {
  let route;
  let disposed = false;
  const ctx = {
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer']);
      callback({
        effect(factory) {
          factory();
          return () => { disposed = true; };
        },
        webServer: {
          register(definition) {
            route = definition;
            return () => { disposed = true; };
          },
        },
      });
    },
  };
  const service = makeService();
  registerParallelApiRoute(ctx, service);
  assert.equal(route.kind, 'exact');
  assert.equal(route.path, PARALLEL_API_PATH);
  assert.equal(route.auth, 'required');
  assert.equal(typeof route.handler, 'function');
  assert.equal(disposed, false);
  assert.equal(registerParallelApiRoute(null, service), undefined);
});
