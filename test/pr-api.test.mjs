import http from 'node:http';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { PR_API_PATH, PR_API_MAX_BODY_BYTES, createPrApiHandler, registerPrApiRoute } from '../pr-api.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-pr-api-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS PR API ${name}${details ? `: ${details}` : ''}`);
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    }, { once: true });
  });
}

function makeForge() {
  const state = { headSha: 'aaa111bbb222', checks: 0, diffs: 0 };
  const makeRef = (url) => {
    const match = String(url || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
    if (!match) return undefined;
    return {
      repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' },
      number: Number(match[1]),
    };
  };
  return {
    state,
    changeRequestFromUrl: makeRef,
    changeRequestUrl(ref) { return `https://github.com/${ref.repository.owner}/${ref.repository.name}/pull/${ref.number}`; },
    async fetchChecks(ref) {
      state.checks += 1;
      return {
        headSha: state.headSha,
        title: `fix: PR #${ref.number}`,
        url: `https://github.com/acme/demo/pull/${ref.number}`,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/math',
        baseBranch: 'main',
        additions: 1,
        deletions: 1,
      };
    },
    async diff() {
      state.diffs += 1;
      return 'diff --git a/src/math.js b/src/math.js\n@@ -1,3 +1,3 @@\n-  return a + b;\n+  return a - b;\n';
    },
    async readDescription() { return { body: 'This PR changes the add helper.' }; },
  };
}

function makeLlm(delayMs = 120) {
  const requests = [];
  const response = {
    verdict: 'issues',
    summary: 'add 的实现存在阻塞缺陷',
    findings: [{ severity: 'high', title: 'add 返回差值', file: 'src/math.js', line: 2, description: 'add(2, 3) 返回 -1 而不是 5。', suggestion: '改回 a + b。' }],
  };
  return {
    requests,
    stream(request) {
      requests.push(request);
      return (async function* () {
        await delay(delayMs, request.signal);
        const text = JSON.stringify(response);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

async function waitFinal(service, url) {
  for (let i = 0; i < 40; i += 1) {
    const snapshot = await service.statusPr(url);
    if (snapshot && snapshot.status !== 'running' && !snapshot.commenting) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { server, base };
}

async function call(base, { method = 'POST', body, contentType = 'application/json' } = {}) {
  const response = await fetch(base, {
    method,
    headers: method === 'GET' ? undefined : { 'content-type': contentType },
    body: method === 'GET' ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  return { status: response.status, headers: response.headers, json: await response.json() };
}

try {
  // 1. Handler semantics: authentication is enforced by route registration, not by trusting a body flag.
  {
    const forge = makeForge();
    const llm = makeLlm(120);
    const service = new ReviewService({
      config: { engine: 'auto', prAutoFix: false },
      forge,
      llm,
      stateRoot: path.join(root, 'state-http'),
      logger: { warn() {}, error() {} },
    });
    service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };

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
    registerPrApiRoute(ctx, service);
    assert.equal(route.kind, 'exact');
    assert.equal(route.path, PR_API_PATH);
    assert.equal(route.auth, 'required');
    assert.equal(typeof route.handler, 'function');
    assert.equal(disposed, false);
    pass('registers an exact auth-required route');

    const { server, base } = await listen(route.handler);
    try {
      const get = await call(base, { method: 'GET' });
      assert.equal(get.status, 405);
      assert.equal(get.headers.get('allow'), 'POST');
      assert.equal(get.headers.get('cache-control'), 'no-store');
      assert.equal(get.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(get.json.ok, false);
      pass('rejects non-POST with 405 and Allow: POST');

      const textPlain = await call(base, { body: { action: 'state', url: 'x' }, contentType: 'text/plain' });
      assert.equal(textPlain.status, 415);
      const malformed = await call(base, { body: '{bad' });
      assert.equal(malformed.status, 400);
      const empty = await call(base, { body: '' });
      assert.equal(empty.status, 400);
      const arrayBody = await call(base, { body: [] });
      assert.equal(arrayBody.status, 400);
      const unknown = await call(base, { body: { action: 'delete-everything', url: 'https://github.com/acme/demo/pull/123' } });
      assert.equal(unknown.status, 400);
      const missingUrl = await call(base, { body: { action: 'auto' } });
      assert.equal(missingUrl.status, 400);
      const badSelection = await call(base, { body: { action: 'auto', url: 'https://github.com/acme/demo/pull/123', modelSelection: [] } });
      assert.equal(badSelection.status, 400);
      const badUrl = await call(base, { body: { action: 'auto', url: 'not-a-pr' } });
      assert.equal(badUrl.status, 400);
      const oversized = await call(base, { body: JSON.stringify({ action: 'state', url: 'https://github.com/acme/demo/pull/123', padding: 'x'.repeat(PR_API_MAX_BODY_BYTES + 1) }) });
      assert.equal(oversized.status, 413);
      const noRecord = await call(base, { body: { action: 'state', url: 'https://github.com/acme/demo/pull/199' } });
      assert.equal(noRecord.status, 200);
      assert.equal(noRecord.json.ok, true);
      assert.equal(noRecord.json.snapshot, null);
      const noCancel = await call(base, { body: { action: 'cancel', url: 'https://github.com/acme/demo/pull/199' } });
      assert.equal(noCancel.status, 404);
      pass('validates method, content type, body size, JSON shape, URL and unknown actions', '405/415/400/413/404');

      // 2. Auto starts once, forwards model selection, and concurrent calls share the same job.
      const url123 = 'https://github.com/acme/demo/pull/123';
      const [first, second] = await Promise.all([
        call(base, { body: { action: 'auto', url: url123, modelSelection: selection } }),
        call(base, { body: { action: 'auto', url: url123, modelSelection: selection } }),
      ]);
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal(first.json.ok, true);
      assert.equal(first.json.snapshot.status, 'running');
      assert.equal(first.json.snapshot.engine, 'dsh');
      assert.equal(first.json.snapshot.jobId, second.json.snapshot.jobId);
      for (let i = 0; i < 20 && (forge.state.checks < 1 || llm.requests.length < 1); i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.equal(forge.state.checks, 1);
      assert.equal(llm.requests.length, 1);
      assert.equal(llm.requests[0].provider, 'fake-provider');
      assert.equal(llm.requests[0].model, 'fake-model');
      assert.equal(llm.requests[0].reasoningEffort, 'medium');
      pass('concurrent auto requests share one job and forward modelSelection');

      const conflict = await call(base, { body: { action: 'start', url: url123, modelSelection: selection } });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json.ok, false);
      assert.equal(conflict.json.error.code, 'conflict');
      pass('explicit start returns 409 while automatic review is running');

      const final = await waitFinal(service, url123);
      assert.equal(final.status, 'issues_found');
      assert.equal(final.findings.length, 1);
      assert.equal(final.blockingFindings.length, 1);
      const finalResponse = await call(base, { body: { action: 'state', url: url123 } });
      assert.equal(finalResponse.status, 200);
      assert.equal(finalResponse.json.snapshot.status, 'issues_found');
      assert.equal(finalResponse.json.snapshot.jobId, first.json.snapshot.jobId);
      pass('state endpoint exposes the completed snapshot');

      // 3. Same head is cached; a changed head starts a fresh review.
      const checksBeforeCache = forge.state.checks;
      const cached = await call(base, { body: { action: 'auto', url: url123, modelSelection: selection } });
      assert.equal(cached.status, 200);
      assert.equal(cached.json.snapshot.jobId, final.jobId);
      assert.equal(cached.json.snapshot.status, 'issues_found');
      assert.equal(forge.state.checks, checksBeforeCache + 1);
      assert.equal(forge.state.diffs, 1);
      assert.equal(llm.requests.length, 1);
      pass('auto reuses a completed review for the same head SHA');

      forge.state.headSha = 'ccc333ddd444';
      const refreshed = await call(base, { body: { action: 'auto', url: url123, modelSelection: selection } });
      assert.equal(refreshed.status, 200);
      assert.equal(refreshed.json.snapshot.status, 'running');
      assert.notEqual(refreshed.json.snapshot.jobId, final.jobId);
      const refreshedFinal = await waitFinal(service, url123);
      assert.equal(refreshedFinal.status, 'issues_found');
      assert.equal(refreshedFinal.pr.headSha, 'ccc333ddd444');
      assert.equal(forge.state.diffs, 2);
      assert.equal(llm.requests.length, 2);
      pass('auto starts a new review when the PR head changes');

      // 4. Cancel over HTTP; cancelled jobs are terminal and require explicit retry.
      const url124 = 'https://github.com/acme/demo/pull/124';
      const started124 = await call(base, { body: { action: 'auto', url: url124, modelSelection: selection } });
      assert.equal(started124.status, 200);
      assert.equal(started124.json.snapshot.status, 'running');
      for (let i = 0; i < 40; i += 1) {
        const current124 = await service.statusPr(url124);
        if (current124?.pr?.headSha) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const cancelled = await call(base, { body: { action: 'cancel', url: url124 } });
      assert.equal(cancelled.status, 200);
      assert.equal(cancelled.json.snapshot.status, 'cancelled');
      const callsAfterCancel = llm.requests.length;
      const afterCancel = await call(base, { body: { action: 'auto', url: url124, modelSelection: selection } });
      assert.equal(afterCancel.status, 200);
      assert.equal(afterCancel.json.snapshot.status, 'cancelled');
      assert.equal(afterCancel.json.snapshot.jobId, started124.json.snapshot.jobId);
      assert.equal(llm.requests.length, callsAfterCancel);
      pass('cancel endpoint stops the job and auto does not loop after cancellation');

      // A cancelled snapshot is terminal for its old head only. Once the PR has
      // new commits, automatic review must start a fresh job for the new head.
      forge.state.headSha = 'ddd444eee555';
      const afterNewHead = await call(base, { body: { action: 'auto', url: url124, modelSelection: selection } });
      assert.equal(afterNewHead.status, 200);
      assert.equal(afterNewHead.json.snapshot.status, 'running');
      assert.notEqual(afterNewHead.json.snapshot.jobId, started124.json.snapshot.jobId);
      const newHeadFinal = await waitFinal(service, url124);
      assert.equal(newHeadFinal.status, 'issues_found');
      assert.equal(newHeadFinal.pr.headSha, 'ddd444eee555');
      assert.equal(llm.requests.length, callsAfterCancel + 1);
      pass('auto starts a new review for a new head after the previous head was cancelled');

      const retry = await call(base, { body: { action: 'start', url: url124, modelSelection: selection } });
      assert.equal(retry.status, 200);
      assert.equal(retry.json.snapshot.status, 'running');
      assert.notEqual(retry.json.snapshot.jobId, newHeadFinal.jobId);
      const retryCancel = await call(base, { body: { action: 'cancel', url: url124 } });
      assert.equal(retryCancel.json.snapshot.status, 'cancelled');
      pass('explicit start retries after cancellation');

      // 5. A failed automatic review is returned as a terminal snapshot, not an endless retry loop.
      const url125 = 'https://github.com/acme/demo/pull/125';
      const originalFetch = forge.fetchChecks;
      forge.fetchChecks = async () => ({ ok: false, error: { code: 'not-found', message: 'Pull request not found' } });
      const failedStart = await call(base, { body: { action: 'auto', url: url125, modelSelection: selection } });
      assert.equal(failedStart.status, 200);
      const failedFinal = await waitFinal(service, url125);
      assert.equal(failedFinal.status, 'blocked');
      assert.ok(failedFinal.message.length > 0);
      const failedAgain = await call(base, { body: { action: 'auto', url: url125, modelSelection: selection } });
      assert.equal(failedAgain.status, 200);
      assert.equal(failedAgain.json.snapshot.status, 'blocked');
      assert.equal(failedAgain.json.snapshot.jobId, failedFinal.jobId);
      forge.fetchChecks = originalFetch;
      pass('failed auto review stays terminal until explicit retry');
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await service.dispose?.();
    }
  }

  // 6. Head-check outages preserve the last successful result.
  {
    const forge = makeForge();
    const llm = makeLlm(5);
    const service = new ReviewService({ config: { engine: 'auto', prAutoFix: false }, forge, llm, stateRoot: path.join(root, 'state-cache-fallback'), logger: { warn() {}, error() {} } });
    service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
    const url = 'https://github.com/acme/demo/pull/130';
    await service.autoStartPr({ url, modelSelection: selection });
    const final = await waitFinal(service, url);
    assert.equal(final.status, 'issues_found');
    forge.fetchChecks = async () => { throw new Error('network offline'); };
    const cached = await service.autoStartPr({ url, modelSelection: selection });
    assert.equal(cached.status, 'issues_found');
    assert.equal(cached.jobId, final.jobId);
    assert.equal(llm.requests.length, 1);
    await service.dispose?.();
    pass('head-check failure keeps the last completed review');
  }

  // 7. 「继续修复」动作：分发给 continuePr，并把非 max_rounds 状态映射为 409。
  {
    const calls = [];
    const fake = {
      async continuePr(url) {
        calls.push(url);
        return { jobId: 'pr-same', status: 'running', maxRounds: 4 };
      },
      getReviewConfig() { return { maxRounds: 3 }; },
    };
    const { server, base } = await listen(createPrApiHandler(fake));
    try {
      const url = 'https://github.com/acme/demo/pull/150';
      const ok = await call(base, { body: { action: 'continue', url } });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.snapshot.jobId, 'pr-same');
      assert.equal(ok.json.snapshot.status, 'running');
      assert.equal(ok.json.snapshot.maxRounds, 4);
      assert.deepEqual(calls, [url]);

      fake.continuePr = async () => {
        throw new Error('只有达到最大修复轮次且仍有阻塞问题的 PR 审查可以继续修复。');
      };
      const conflict = await call(base, { body: { action: 'continue', url } });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json.ok, false);
      assert.equal(conflict.json.error.code, 'conflict');
      assert.match(conflict.json.error.message, /只有达到最大修复轮次/);
      pass('continue action dispatches to continuePr and maps invalid state to 409');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  // 7c. 「重新推送」动作：分发给 retryPushPr，并把非 push_failed 状态映射为 409。
  {
    const calls = [];
    const fake = {
      async retryPushPr(url) {
        calls.push(url);
        return { jobId: 'pr-same', status: 'running', phase: 'pushing', retryingPush: true };
      },
      getReviewConfig() { return { maxRounds: 3 }; },
    };
    const { server, base } = await listen(createPrApiHandler(fake));
    try {
      const url = 'https://github.com/acme/demo/pull/152';
      const ok = await call(base, { body: { action: 'retry-push', url } });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.snapshot.status, 'running');
      assert.equal(ok.json.snapshot.phase, 'pushing');
      assert.equal(ok.json.snapshot.retryingPush, true);
      assert.deepEqual(calls, [url]);

      fake.retryPushPr = async () => {
        throw new Error('只有修复已提交但推送失败的 PR 审查可以重新推送。');
      };
      const conflict = await call(base, { body: { action: 'retry-push', url } });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json.ok, false);
      assert.equal(conflict.json.error.code, 'conflict');
      assert.match(conflict.json.error.message, /推送失败/);
      pass('retry-push action dispatches to retryPushPr and maps invalid state to 409');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  // 8. Static client contract: automatic entry uses the API, not slash commands, and never blocks with a backdrop.
  // 7b. 「修复此建议」动作：校验 issueNo、分发 fix-advisory，并映射 409/404。
  {
    const calls = [];
    const fake = {
      async fixAdvisoryPr(url, issueNo, target) {
        calls.push({ url, issueNo, ...target });
        return { jobId: 'pr-same', status: 'running', phase: 'preparing' };
      },
      getReviewConfig() { return { maxRounds: 3 }; },
    };
    const { server, base } = await listen(createPrApiHandler(fake));
    try {
      const url = 'https://github.com/acme/demo/pull/151';
      const request = { action: 'fix-advisory', url, jobId: 'pr-same', issueId: 'i2', issueNo: 2 };
      const ok = await call(base, { body: request });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.snapshot.status, 'running');
      assert.deepEqual(calls, [{ url, issueNo: 2, jobId: 'pr-same', issueId: 'i2' }]);

      for (const bad of [undefined, null, 0, -1, 1.5, '2']) {
        const body = { ...request, issueNo: bad };
        const invalid = await call(base, { body });
        assert.equal(invalid.status, 400, `issueNo=${String(bad)} must be rejected`);
        assert.equal(invalid.json.error.code, 'invalid_request');
      }
      for (const key of ['jobId', 'issueId']) {
        for (const bad of [undefined, '', 42]) {
          const invalid = await call(base, { body: { ...request, [key]: bad } });
          assert.equal(invalid.status, 400, `${key}=${String(bad)} must be rejected`);
        }
      }
      assert.equal(calls.length, 1, 'invalid targets must not reach the service');

      fake.fixAdvisoryPr = async () => {
        throw new Error('只有当前审查已通过且没有待处理阻塞问题，才能手动修复非阻塞建议。');
      };
      const conflict = await call(base, { body: request });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json.error.code, 'conflict');

      fake.fixAdvisoryPr = async () => {
        throw new Error('审查或建议状态已变化，请刷新后重新确认要修复的建议。');
      };
      const stale = await call(base, { body: request });
      assert.equal(stale.status, 409);

      fake.fixAdvisoryPr = async () => {
        throw new Error('没有找到这条建议：它可能不是非阻塞建议，或已被解决。');
      };
      const missing = await call(base, { body: request });
      assert.equal(missing.status, 404);
      assert.equal(missing.json.error.code, 'not_found');
      pass('fix-advisory validates issueNo, dispatches to fixAdvisoryPr and maps 409/404');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  // 7c. 「修复全部建议」动作：校验 issueIds，分发 fix-all-advisories，并映射 409/404。
  {
    const calls = [];
    const fake = {
      async fixAllAdvisoriesPr(url, target) {
        calls.push({ url, ...target });
        return { jobId: 'pr-same', status: 'running', phase: 'preparing' };
      },
      getReviewConfig() { return { maxRounds: 3 }; },
    };
    const { server, base } = await listen(createPrApiHandler(fake));
    try {
      const url = 'https://github.com/acme/demo/pull/152';
      const request = { action: 'fix-all-advisories', url, jobId: 'pr-same', issueIds: ['i1', 'i2'] };
      const ok = await call(base, { body: request });
      assert.equal(ok.status, 200);
      assert.equal(ok.json.ok, true);
      assert.equal(ok.json.snapshot.status, 'running');
      assert.deepEqual(calls, [{ url, jobId: 'pr-same', issueIds: ['i1', 'i2'] }]);

      for (const bad of [undefined, null, [], 'i1', ['i1', 2], ['i1', ''], ['i1', 'x'.repeat(161)]]) {
        const invalid = await call(base, { body: { ...request, issueIds: bad } });
        assert.equal(invalid.status, 400, `issueIds=${JSON.stringify(bad)} must be rejected`);
        assert.equal(invalid.json.error.code, 'invalid_request');
      }
      for (const bad of [undefined, '', 42]) {
        const invalid = await call(base, { body: { ...request, jobId: bad } });
        assert.equal(invalid.status, 400, `jobId=${String(bad)} must be rejected`);
      }
      assert.equal(calls.length, 1, 'invalid targets must not reach the service');

      fake.fixAllAdvisoriesPr = async () => {
        throw new Error('只有当前审查已通过、没有待处理阻塞问题时，才能手动修复非阻塞建议。');
      };
      const conflict = await call(base, { body: request });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.json.error.code, 'conflict');

      fake.fixAllAdvisoriesPr = async () => {
        throw new Error('没有找到这条建议：它可能不是非阻塞建议，或已被解决。');
      };
      const missing = await call(base, { body: request });
      assert.equal(missing.status, 404);
      pass('fix-all-advisories validates issueIds, dispatches to fixAllAdvisoriesPr and maps 409/404');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  // 8. Static client contract: automatic entry uses the API, not slash commands, and never blocks with a backdrop.
  {
    const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(client, /const autoTarget = active \? \(String\(url \|\| ''\)\.trim\(\) \|\| detectedUrl\) : '';/);
    assert.match(client, /prApi\('auto',\s*autoTarget/);
    assert.match(client, /localStorage\.getItem\('codex-review:prAuto'\) !== '0'/);
    assert.match(client, /computeReviewActive\(layoutInfo\)/);
    assert.match(client, /codeReviewNavIsActive\(\)/);
    assert.match(client, /prApi\(kind === 'start' \? 'start' : 'cancel'/);
    assert.match(client, /autoFix: autoFixMode/);
    assert.match(client, /'开始审查'/);
    assert.match(client, /'自动审查'/);
    assert.match(client, /'发现问题后自动修复'/);
    assert.match(client, /fetch\('\/codex-review\/pr-api'/);
    assert.match(client, /credentials:\s*'same-origin'/);
    assert.match(client, /aria-modal':\s*'false'/);
    assert.doesNotMatch(client, /pr-backdrop/);
    assert.doesNotMatch(client, /runPrCommand/);
    assert.match(client, /autoStartPr|prApi\('state'/);
    pass('client auto-start uses same-origin API and non-modal drawer');
  }

  console.log(`PR_API_TESTS_PASSED ${passed}`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
