import http from 'node:http';
import assert from 'node:assert/strict';
import { createPrApiHandler } from '../pr-api.js';

// The check-fix card drives start/pause/resume/stop through the same
// authenticated PR API. Exercise the real HTTP handler so a wrong action
// mapping or argument forwarding cannot slip through.
const url = 'https://github.com/acme/demo/pull/401';
const calls = [];
const config = { engine: 'auto', model: '', maxRounds: 3 };
const snapshot = { phase: 'analyzing', running: true, round: 1, maxRounds: 3, commits: [], logs: [] };
const service = {
  async startCheckFix(target) { calls.push(['start', target]); return { ...snapshot, phase: 'analyzing' }; },
  async pauseCheckFix(target) { calls.push(['pause', target]); return { ...snapshot, phase: 'paused', pausedFrom: 'fixing', running: false }; },
  async resumeCheckFix(target) { calls.push(['resume', target]); return { ...snapshot, phase: 'fixing' }; },
  async stopCheckFix(target) { calls.push(['stop', target]); return { ...snapshot, phase: 'stopped', running: false }; },
  getReviewConfig() { return config; },
};
let passed = 0;
function pass(name) { passed += 1; console.log(`PASS check-fix API ${name}`); }
const server = http.createServer(createPrApiHandler(service));
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
async function post(body) {
  const response = await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, json: await response.json() };
}
try {
  for (const [action, expected] of [['auto-start', 'analyzing'], ['auto-pause', 'paused'], ['auto-resume', 'fixing'], ['auto-stop', 'stopped']]) {
    const result = await post({ action, url });
    assert.equal(result.status, 200);
    assert.equal(result.json.ok, true);
    assert.equal(result.json.snapshot.phase, expected);
    assert.deepEqual(result.json.config, config);
    assert.deepEqual(calls.at(-1), [action.replace('auto-', ''), url]);
  }
  pass('routes auto-start/auto-pause/auto-resume/auto-stop to check-fix methods and returns snapshot + config');
  const before = calls.length;
  const unknown = await post({ action: 'auto-unknown', url });
  assert.equal(unknown.status, 400);
  assert.equal(calls.length, before);
  pass('unknown check-fix action is rejected without calling the service');
  console.log(`CHECK_FIX_API_TESTS_PASSED ${passed}`);
} finally {
  await new Promise((resolve) => server.close(resolve));
}
