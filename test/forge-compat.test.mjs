import assert from 'node:assert/strict';
import { createForgeCompat } from '../forge-compat.js';

let passed = 0;
function pass(label) {
  passed += 1;
  console.log(`  ok - ${label}`);
}

// 1. A legacy flat forge is returned untouched.
{
  const legacy = { fetchChecks() {}, diff() {}, submitReview() {} };
  assert.equal(createForgeCompat(legacy), legacy);
  assert.equal(createForgeCompat(null), null);
  pass('legacy flat forge and null are returned unchanged');
}

// 2. DSH 0.4 sub-services are routed with the right receiver, arguments and signal.
{
  const ref = { host: 'github', owner: 'o', repo: 'r', number: 7 };
  const request = { headSha: 'abc123', kind: 'review', event: 'comment', body: 'LGTM', comments: [] };
  const update = { method: 'merge', headSha: 'abc123' };
  const signal = new AbortController().signal;
  const calls = [];
  const source = {
    host: 'root',
    rootMethod() { return `root:${this.host}`; },
    status: {
      tag: 'status',
      async fetchChecks(r, s) { calls.push({ call: 'fetchChecks', self: this.tag, ref: r, signal: s }); return ['ci']; },
      async expectChange(r, s) { calls.push({ call: 'expectChange', self: this.tag, ref: r, signal: s }); return { changed: true }; },
    },
    actions: {
      tag: 'actions',
      async updateBranch(r, body, s) { calls.push({ call: 'updateBranch', self: this.tag, ref: r, body, signal: s }); return { ok: true }; },
    },
    code: {
      tag: 'code',
      async diff(r, headSha, s) { calls.push({ call: 'diff', self: this.tag, ref: r, headSha, signal: s }); return 'diff --git'; },
    },
    review: {
      tag: 'review',
      async submit(r, body, s) { calls.push({ call: 'submitReview', self: this.tag, ref: r, body, signal: s }); return { ok: true, url: 'https://example.test/pr/7' }; },
    },
    discussion: {
      tag: 'discussion',
      async readDescription(r, s) { calls.push({ call: 'readDescription', self: this.tag, ref: r, signal: s }); return 'description'; },
    },
  };
  const forge = createForgeCompat(source);

  const checks = await forge.fetchChecks(ref);
  assert.deepEqual(checks, ['ci']);
  assert.equal(calls.at(-1).self, 'status', 'status method keeps its sub-service receiver');
  assert.equal(calls.at(-1).ref, ref);
  assert.ok(calls.at(-1).signal instanceof AbortSignal, 'missing signal is replaced by a real AbortSignal');
  assert.equal(calls.at(-1).signal.aborted, false);
  const firstSynthetic = calls.at(-1).signal;
  await forge.fetchChecks(ref);
  assert.notEqual(calls.at(-1).signal, firstSynthetic, 'each call without a signal gets a fresh signal');

  assert.equal(await forge.diff(ref, 'abc123', signal), 'diff --git');
  assert.equal(calls.at(-1).self, 'code');
  assert.equal(calls.at(-1).headSha, 'abc123');
  assert.equal(calls.at(-1).signal, signal, 'explicit signal is forwarded by identity');

  assert.equal(await forge.readDescription(ref), 'description');
  assert.equal(calls.at(-1).self, 'discussion');
  assert.ok(calls.at(-1).signal instanceof AbortSignal);

  const submitted = await forge.submitReview(ref, request, signal);
  assert.deepEqual(submitted, { ok: true, url: 'https://example.test/pr/7' });
  assert.equal(calls.at(-1).self, 'review');
  assert.equal(calls.at(-1).body, request);
  assert.equal(calls.at(-1).signal, signal);

  assert.deepEqual(await forge.updateBranch(ref, update), { ok: true });
  assert.equal(calls.at(-1).self, 'actions');
  assert.equal(calls.at(-1).body, update);
  assert.ok(calls.at(-1).signal instanceof AbortSignal);

  assert.deepEqual(await forge.expectChange(ref), { changed: true });
  assert.equal(calls.at(-1).self, 'status');
  assert.equal(calls.at(-1).ref, ref);
  assert.ok(calls.at(-1).signal instanceof AbortSignal, 'expectChange receives a synthesized AbortSignal when omitted');
  assert.deepEqual(await forge.expectChange(ref, signal), { changed: true });
  assert.equal(calls.at(-1).signal, signal, 'expectChange forwards an explicit signal by identity');
  pass('flat calls route to DSH 0.4 sub-services');
}

// 3. Root services keep working and capabilities are not fabricated.
{
  const source = {
    host: 'root',
    changeRequestFromUrl() { return `from:${this.host}`; },
    changeRequestUrl() { return `url:${this.host}`; },
    status: { fetchChecks() { return []; } },
  };
  const forge = createForgeCompat(source);
  assert.equal(forge.changeRequestFromUrl(), 'from:root');
  assert.equal(forge.changeRequestUrl(), 'url:root');
  assert.equal(typeof forge.fetchChecks, 'function');
  assert.equal(typeof forge.diff, 'undefined', 'missing sub-service method is not invented');
  assert.equal(typeof forge.readCheckLogs, 'undefined', 'check-log fallback stays gated by capability detection');
  pass('root passthrough and capability detection are preserved');
}

console.log(`PASS forge compat: ${passed} checks`);
