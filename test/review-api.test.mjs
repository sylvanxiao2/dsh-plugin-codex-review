import http from 'node:http';
import { promises as fs } from 'node:fs';
import assert from 'node:assert/strict';
import { REVIEW_API_PATH, createReviewApiHandler, registerReviewApiRoute } from '../pr-api.js';

let passed = 0;
function pass(name) {
  passed += 1;
  console.log(`PASS local review API ${name}`);
}

function createService() {
  const calls = [];
  const snapshot = { status: 'idle', branch: 'main' };
  return {
    calls,
    async status(repoPath, options) {
      calls.push(['state', repoPath, options]);
      if (String(repoPath).includes('not-git')) throw new Error('当前目录不是 Git 仓库或无法访问：' + repoPath);
      return { ...snapshot, repoPath };
    },
    async start(options) { calls.push(['start', options]); return { ...snapshot, status: 'running' }; },
    async cancel(repoPath) { calls.push(['cancel', repoPath]); return { ...snapshot, status: 'cancelled' }; },
    async skip(repoPath) { calls.push(['skip', repoPath]); return { ...snapshot, status: 'skipped' }; },
    async merge(repoPath, options) { calls.push(['merge', repoPath, options]); return { ...snapshot, status: 'merged' }; },
  };
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function call(base, body, method = 'POST') {
  const response = await fetch(base, {
    method,
    headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

const service = createService();

try {
  // 1. Route registration stays authenticated, as with the PR API.
  {
    let route;
    const ctx = {
      inject(deps, callback) {
        assert.deepEqual(deps, ['webServer']);
        callback({
          effect(factory) { factory(); return () => {}; },
          webServer: { register(definition) { route = definition; return () => {}; } },
        });
      },
    };
    registerReviewApiRoute(ctx, service);
    assert.equal(route.kind, 'exact');
    assert.equal(route.path, REVIEW_API_PATH);
    assert.equal(route.auth, 'required');
    assert.equal(typeof route.handler, 'function');
    pass('registers an exact auth-required route');
  }

  const { server, base } = await listen(createReviewApiHandler(service));
  try {
    // 2. State query goes through HTTP, not a chat slash command.
    {
      const result = await call(base, { action: 'state', repoPath: 'D:\\repo' });
      assert.equal(result.status, 200);
      assert.equal(result.json.ok, true);
      assert.equal(result.json.snapshot.repoPath, 'D:\\repo');
      assert.deepEqual(service.calls.at(-1), ['state', 'D:\\repo', { waitSeconds: 0 }]);
      pass('returns state snapshot with explicit repo path');
    }

    // 3. Non-Git error becomes a readable API error instead of a transcript error.
    {
      const result = await call(base, { action: 'state', repoPath: 'not-git' });
      assert.equal(result.status, 400);
      assert.equal(result.json.ok, false);
      assert.match(result.json.error.message, /不是 Git 仓库/);
      pass('maps non-Git repository errors to 400');
    }

    // 4. Start carries panel arguments and the current model selection.
    {
      const modelSelection = { provider: 'p', model: 'm', reasoningEffort: 'high' };
      const result = await call(base, {
        action: 'start', repoPath: 'D:\\repo', scope: 'branch', targetBranch: 'main',
        autoFix: false, maxRounds: 2, modelSelection,
      });
      assert.equal(result.status, 200);
      assert.deepEqual(service.calls.at(-1)[1], {
        repoPath: 'D:\\repo', modelSelection, scope: 'branch', targetBranch: 'main',
        autoFix: false, maxRounds: 2,
      });
      pass('forwards start options and model selection');
    }

    // 5. Merge is gated by an explicit confirmation.
    {
      const missing = await call(base, { action: 'merge', repoPath: 'D:\\repo' });
      assert.equal(missing.status, 400);
      const confirmed = await call(base, { action: 'merge', repoPath: 'D:\\repo', confirmed: true });
      assert.equal(confirmed.status, 200);
      assert.deepEqual(service.calls.at(-1), ['merge', 'D:\\repo', { confirmed: true }]);
      pass('requires explicit merge confirmation');
    }

    // 6. Cancel and skip also stay on the API.
    {
      const cancelled = await call(base, { action: 'cancel', repoPath: 'D:\\repo' });
      assert.equal(cancelled.json.snapshot.status, 'cancelled');
      const skipped = await call(base, { action: 'skip', repoPath: 'D:\\repo' });
      assert.equal(skipped.json.snapshot.status, 'skipped');
      pass('handles cancel and skip');
    }

    // 7. Static contracts: the panel never executes chat commands.
    {
      const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
      assert.match(client, /fetch\('\/codex-review\/api'/);
      assert.doesNotMatch(client, /remote\.commands/);
      assert.doesNotMatch(client, /\/codex-review state/);
      assert.doesNotMatch(client, /\/codex-review start/);

      const entry = await fs.readFile(new URL('../index.js', import.meta.url), 'utf8');
      assert.match(entry, /config\.exposeChatControls !== true/);
      assert.match(entry, /registerReviewApiRoute\(ctx, service, configIo\)/);
      assert.match(entry, /export const Config = z\.object/);
      pass('client and entry avoid chat-visible controls by default');
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log(`PASS local review API: ${passed} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
