import http from 'node:http';
import assert from 'node:assert/strict';
import { createPrApiHandler } from '../pr-api.js';

// The embedded PR panel drives pause/resume/cancel through this authenticated
// endpoint. Exercise the real HTTP handler so a wrong action mapping or error
// status cannot slip through while the service-level state machine stays green.

const url = 'https://github.com/acme/demo/pull/124';
const calls = [];
let pauseError = null;
let resumeError = null;
const snapshot = { status: 'paused', pausedPhase: 'reviewing', phase: 'paused', round: 0, maxRounds: 3 };
const config = { engine: 'auto', model: '', maxRounds: 3 };
const service = {
  async autoStartPr(options) { calls.push(['auto', options.url]); return { status: 'running' }; },
  async startPr(options) { calls.push(['start', options.url]); return { status: 'running' }; },
  async statusPr(target) { calls.push(['state', target]); return snapshot; },
  async pausePr(target) { calls.push(['pause', target]); if (pauseError) throw pauseError; return snapshot; },
  async resumePr(target) { calls.push(['resume', target]); if (resumeError) throw resumeError; return { status: 'running' }; },
  async cancelPr(target) { calls.push(['cancel', target]); return { status: 'cancelled' }; },
  getReviewConfig() { return config; },
};

let passed = 0;
function pass(name) {
  passed += 1;
  console.log(`PASS PR pause API ${name}`);
}

const server = http.createServer(createPrApiHandler(service));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
async function post(body) {
  const response = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

try {
  for (const [action, expected] of [['pause', 'paused'], ['resume', 'running'], ['cancel', 'cancelled']]) {
    const result = await post({ action, url });
    assert.equal(result.status, 200);
    assert.equal(result.json.ok, true);
    assert.equal(result.json.snapshot.status, expected);
    assert.deepEqual(result.json.config, config);
    assert.deepEqual(calls.at(-1), [action, url]);
  }
  pass('routes pause/resume/cancel to the matching service method and returns snapshot + config');

  pauseError = new Error('当前没有正在运行的 PR 审查，无法暂停。');
  const notRunning = await post({ action: 'pause', url });
  assert.equal(notRunning.status, 409);
  assert.equal(notRunning.json.ok, false);
  assert.equal(notRunning.json.error.code, 'conflict');
  assert.match(notRunning.json.error.message, /无法暂停/);
  pass('pause on a non-running review is a 409 conflict, not an internal error');

  pauseError = null;
  resumeError = new Error('只有已暂停或已中断的 PR 审查可以继续。');
  const notPaused = await post({ action: 'resume', url });
  assert.equal(notPaused.status, 409);
  assert.equal(notPaused.json.error.code, 'conflict');
  pass('resume on a review that is not paused/interrupted is a 409 conflict');

  resumeError = null;
  pauseError = new Error('该 PR 没有审查记录。');
  const missing = await post({ action: 'pause', url: 'https://github.com/acme/demo/pull/999' });
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, 'not_found');
  pass('pause without a stored review is a 404 not found');

  console.log(`PR_PAUSE_API_TESTS_PASSED ${passed}`);
} finally {
  pauseError = null;
  resumeError = null;
  await new Promise((resolve) => server.close(resolve));
}
