import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function createFakeTimers() {
  let nextId = 1;
  let now = 1000000;
  const timeouts = new Map();
  const intervals = new Map();

  return {
    now: () => now,
    setTimeout(fn, ms = 0) {
      const id = nextId++;
      timeouts.set(id, { fn, ms, dueAt: ms });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    setInterval(fn, ms = 0) {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    advance(ms) {
      // Advance in small slices so newly scheduled timers and interval ticks interleave realistically.
      let remaining = ms;
      while (remaining > 0) {
        const slice = Math.min(50, remaining);
        for (const [id, t] of Array.from(timeouts)) {
          t.dueAt -= slice;
          if (t.dueAt <= 0) {
            timeouts.delete(id);
            t.fn();
          }
        }
        for (const [, iv] of Array.from(intervals)) {
          iv.acc = (iv.acc || 0) + slice;
          if (iv.acc >= iv.ms) {
            iv.acc = 0;
            iv.fn();
          }
        }
        now += slice;
        remaining -= slice;
      }
    },
    runTimeouts() {
      for (const [id, t] of Array.from(timeouts)) {
        timeouts.delete(id);
        t.fn();
      }
    },
    pendingTimeouts: () => timeouts.size,
    pendingIntervals: () => intervals.size,
  };
}

function loadHelpers({ timers = createFakeTimers(), activeValues = [], observerSpy = null } = {}) {
  const domIds = activeValues.slice();
  const warnings = [];
  let observerInstance = null;

  class FakeMutationObserver {
    constructor(cb) {
      this.callback = cb;
      this.disconnected = false;
      this.observed = [];
      observerInstance = this;
      if (observerSpy) observerSpy(this);
    }
    observe(target, options) {
      this.observed.push({ target, options });
    }
    disconnect() {
      this.disconnected = true;
    }
    trigger() {
      if (!this.disconnected) this.callback([]);
    }
  }

  const documentObj = {
    body: { tagName: 'BODY' },
    querySelectorAll(selector) {
      if (selector !== '[data-forge-review-conversation]') return [];
      return domIds.map((value) => ({
        getAttribute(name) {
          return name === 'data-forge-review-conversation' ? value : null;
        },
      }));
    },
  };

  const context = {
    console: {
      log() {},
      warn(...args) { warnings.push(args); },
      error() {},
    },
    URL,
    Date: Object.assign(function Date(...args) {
      if (new.target) return new globalThis.Date(...args);
      return globalThis.Date();
    }, { now: timers.now }),
    Map,
    Set,
    Array,
    Math,
    Error,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    MutationObserver: FakeMutationObserver,
    document: documentObj,
    location: { href: 'http://localhost:65459/' },
  };
  context.window = {
    __ModuleLoader__: {
      load(spec) {
        spec.factory((name) => {
          if (name === 'react') {
            return { useState() {}, useEffect() {}, useLayoutEffect() {}, useCallback() {}, useRef() {}, createElement() {} };
          }
          if (name === 'react-dom') return { createPortal() {} };
          throw new Error('unexpected module: ' + name);
        });
      },
    },
  };

  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'client.js' });
  const helpers = context.__CODEX_REVIEW_PR_DETECT__;
  assert.ok(helpers && typeof helpers.installForgeConversationFacetSupport === 'function',
    'installForgeConversationFacetSupport should be exposed on __CODEX_REVIEW_PR_DETECT__');

  return {
    install: helpers.installForgeConversationFacetSupport,
    helpers,
    document: documentObj,
    setDomIds(values) { domIds.splice(0, domIds.length, ...values); },
    getObserver: () => observerInstance,
    warnings,
  };
}

function createSessionsMock({ failIds = new Set() } = {}) {
  const retainCalls = [];
  const refs = [];
  return {
    retainCalls,
    refs,
    retain(sessionId, options) {
      retainCalls.push({ sessionId, options });
      if (failIds.has(sessionId)) {
        throw new Error('boom: ' + sessionId);
      }
      const ref = {
        sessionId,
        released: 0,
        release() { this.released += 1; },
      };
      refs.push(ref);
      return ref;
    },
  };
}

test('retains each active [data-forge-review-conversation] session once with conversation facet (idempotent, deduped)', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-1', 's-1', '', '  ', 's-2'] });
  const sessions = createSessionsMock();
  const ctx = { get(name) { return name === 'sessions' ? sessions : undefined; } };

  const dispose = env.install(ctx);
  try {
    assert.equal(sessions.retainCalls.length, 2, 'deduped non-empty ids retained once');
    for (const call of sessions.retainCalls) {
      assert.equal(call.options.source, 'codexReview');
      assert.equal(call.options.facets.conversation, true);
      assert.equal(Object.keys(call.options.facets).length, 1);
    }
    // Observer + poll ticks should not retain again for already-held sessions.
    env.getObserver().trigger();
    timers.advance(3000);
    assert.equal(sessions.retainCalls.length, 2, 'still only one retain per session after repeated syncs');
  } finally {
    dispose();
  }
});

test('removed sessions are released only after the ~5s grace period, and reappearing cancels release', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-a', 's-b'] });
  const sessions = createSessionsMock();
  const dispose = env.install({ get: () => sessions });

  try {
    assert.equal(sessions.retainCalls.length, 2);
    const refA = sessions.refs.find((r) => r.sessionId === 's-a');
    const refB = sessions.refs.find((r) => r.sessionId === 's-b');

    // Remove s-a only; grace timer runs even after 2s poll (which reschedules nothing duplicate).
    env.setDomIds(['s-b']);
    env.getObserver().trigger();
    timers.advance(200); // observer throttle sync
    assert.equal(refA.released, 0, 's-a must not release immediately');
    timers.advance(3000); // total 3200ms, crosses poll tick at 2s
    assert.equal(refA.released, 0, 's-a still held within grace period');
    timers.advance(2000); // total 5200ms > 5s from schedule
    assert.equal(refA.released, 1, 's-a released after grace period');

    // Remove s-b, then bring it back within the grace period.
    env.setDomIds([]);
    env.getObserver().trigger();
    timers.advance(200); // schedules release timer for s-b
    assert.equal(refB.released, 0);
    env.setDomIds(['s-b']);
    timers.advance(500); // poll tick at 2s will see s-b active, or direct observer trigger:
    env.getObserver().trigger();
    timers.advance(300);
    timers.advance(6000);
    assert.equal(refB.released, 0, 'reappeared s-b never released and no duplicate retain created');
    assert.equal(sessions.retainCalls.filter((c) => c.sessionId === 's-b').length, 1);
  } finally {
    dispose();
  }
});

test('releaseIfStillInactive double-checks DOM when the grace timer fires without an intervening sync', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-gone'] });
  const sessions = createSessionsMock();
  const dispose = env.install({ get: () => sessions });

  try {
    const ref = sessions.refs[0];
    // Node disappears without MutationObserver or poll firing (e.g. observer missed / disconnected).
    env.setDomIds([]);
    // Disconnect observer to suppress callbacks, then force schedule through poll.
    env.getObserver().disconnect();
    timers.advance(2000); // poll at 2s schedules 5s release timer -> 7000ms
    assert.equal(ref.released, 0);
    // Re-insert directly into DOM before timer fires, without triggering observer/poll before 5s timer:
    // run just the release timer by advancing 4900ms (t=6900), then inserting at t=6999.
    timers.advance(4900);
    assert.equal(ref.released, 0);
    env.setDomIds(['s-gone']);
    // Fire release timers directly at their deadline.
    timers.runTimeouts();
    assert.equal(ref.released, 0, 'callback re-checks live DOM before releasing');
  } finally {
    dispose();
  }
});

test('retain failures are caught, do not block other sessions, and warn at most once per session', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['bad-1', 'good-1'] });
  const sessions = createSessionsMock({ failIds: new Set(['bad-1', 'bad-2']) });
  const dispose = env.install({ get: () => sessions });

  try {
    assert.equal(sessions.retainCalls.filter((c) => c.sessionId === 'good-1').length, 1);
    assert.equal(sessions.refs.length, 1);

    env.setDomIds(['bad-1', 'good-2']);
    env.getObserver().trigger();
    timers.advance(250);
    assert.equal(sessions.retainCalls.filter((c) => c.sessionId === 'good-2').length, 1, 'bad-1 failure does not stop good-2 retention');
    assert.equal(sessions.refs.filter((r) => r.sessionId === 'good-2' && r.released === 0).length, 1);
    // good-1 is still held from initial install (now removed from DOM -> schedules grace release).
    // Repeated mutation storms must not spam console.warn.
    for (let i = 0; i < 20; i += 1) {
      env.getObserver().trigger();
      timers.advance(250);
    }
    const warningsForBad1 = env.warnings.filter((w) => String(w[0]).includes('bad-1'));
    assert.equal(warningsForBad1.length, 1, 'warns only once for failing session id');
  } finally {
    dispose();
  }
});

test('dispose immediately releases held references, disconnects observer, and clears all timers', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-1', 's-2'] });
  const sessions = createSessionsMock();
  const dispose = env.install({ get: () => sessions });

  assert.equal(sessions.refs.length, 2);
  // Trigger a pending throttled sync timer as well.
  env.getObserver().trigger();
  dispose();
  dispose(); // idempotent

  for (const ref of sessions.refs) {
    assert.equal(ref.released, 1, ref.sessionId + ' released exactly once on dispose');
  }
  assert.equal(env.getObserver().disconnected, true, 'MutationObserver disconnected');
  assert.equal(timers.pendingTimeouts(), 0, 'no pending timeouts remain');
  assert.equal(timers.pendingIntervals(), 0, 'no pending intervals remain');

  env.getObserver().trigger();
  timers.advance(10000);
  assert.equal(sessions.retainCalls.length, 2, 'no new retain after dispose');
  for (const ref of sessions.refs) assert.equal(ref.released, 1);
});

test('no-op safely when ctx.get("sessions") is missing, undefined, or retain is not a function', () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-1'] });

  const d1 = env.install({});
  const d2 = env.install({ get() { return undefined; } });
  const d3 = env.install({ get() { return { retain: null }; } });
  const d4 = env.install({ get() { throw new Error('restricted'); } });
  for (const d of [d1, d2, d3, d4]) {
    assert.equal(typeof d, 'function');
    assert.doesNotThrow(() => d());
  }
  assert.equal(timers.pendingIntervals(), 0);
});

test('does not add "sessions" to client inject array (reads service via ctx.get only)', () => {
  const timers = createFakeTimers();
  let registeredSpec = null;
  const context = {
    console: { warn() {}, log() {}, error() {} },
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    location: { href: 'http://localhost/' },
    document: { querySelectorAll: () => [], body: {} },
    window: {
      __ModuleLoader__: {
        load(spec) { registeredSpec = spec; },
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'client.js' });
  const mod = registeredSpec.factory((name) => {
    if (name === 'react') return { createElement() {}, useState() {}, useEffect() {}, useLayoutEffect() {}, useCallback() {}, useRef() {} };
    if (name === 'react-dom') return { createPortal() {} };
    throw new Error('unexpected module: ' + name);
  });
  assert.ok(!mod.inject.includes('sessions'), 'inject must not declare sessions');
});

test('unarchives an archived active conversation session once and skips non-archived ones', async () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['arch-1', 'arch-2', 'live-1'] });
  const sessions = createSessionsMock();
  const unarchiveCalls = [];
  const ws = {
    list: {
      getSnapshot: () => ({ items: [{ workspaceId: 'w1', path: '/repos/strategy' }], archivedSessionIds: ['arch-1', 'arch-2'], phase: 'ready' }),
    },
    unarchiveSession(id) {
      unarchiveCalls.push(id);
      return Promise.resolve();
    },
  };
  const dispose = env.install({ get: (name) => (name === 'sessions' ? sessions : name === 'workspaces' ? ws : undefined) });
  try {
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(unarchiveCalls, ['arch-1', 'arch-2']);
    // Snapshot still stale for a moment / later syncs: must NOT call unarchive again.
    timers.advance(5000);
    await Promise.resolve();
    assert.deepEqual(unarchiveCalls, ['arch-1', 'arch-2'], 'unarchive not repeated on subsequent syncs');
  } finally {
    dispose();
  }
});

test('unarchive failures warn once, retry after a 30s cooldown, and stop retrying once unarchive succeeds', async () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['bad', 'ok'] });
  const sessions = createSessionsMock();
  const calls = [];
  let badAttempts = 0;
  const ws = {
    list: { getSnapshot: () => ({ archivedSessionIds: ['bad', 'ok'] }) },
    unarchiveSession(id) {
      calls.push(id);
      if (id === 'bad' && badAttempts++ === 0) return Promise.reject(new Error('rpc denied'));
      return Promise.resolve();
    },
  };
  const dispose = env.install({ get: (name) => (name === 'sessions' ? sessions : name === 'workspaces' ? ws : undefined) });
  try {
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(calls, ['bad', 'ok'], 'initial attempt for bad and ok sessions');

    // Within the 30s cooldown (6s, 20s, 29s), bad must NOT be retried.
    timers.advance(6000);
    await Promise.resolve();
    assert.equal(badAttempts, 1, 'no retry within 30s cooldown');

    // Cross the 30s cooldown from the recorded failure timestamp (advance runs timers synchronously, so the rejection settles after the 6000ms slice; total > 36000ms needed).
    timers.advance(32000);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(badAttempts, 2, 'retries bad after 30s cooldown');
    assert.equal(ws.list.getSnapshot().archivedSessionIds.length, 2);
    // Keep syncing well past another cooldown: success marked done -> no more unarchive calls.
    timers.advance(70000);
    await Promise.resolve();
    assert.equal(calls.filter((id) => id === 'bad').length, 2, 'succeeded unarchive is never called again');

    const badWarns = env.warnings.filter((w) => String(w[0]).includes('bad'));
    assert.equal(badWarns.length, 1, 'failed unarchive warns only once across retries');
    assert.equal(sessions.retainCalls.length, 2);
  } finally {
    dispose();
  }
});

test('skips unarchive cleanly when workspaces service or archivedSessionIds is unavailable', async () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['s-1'] });
  const sessions = createSessionsMock();
  const wsNoMethod = { list: { getSnapshot: () => ({ archivedSessionIds: ['s-1'] }) } };
  const d1 = env.install({ get: (name) => (name === 'sessions' ? sessions : name === 'workspaces' ? wsNoMethod : undefined) });
  const d2 = env.install({ get: (name) => (name === 'sessions' ? sessions : undefined) });
  try {
    await Promise.resolve();
    assert.equal(env.warnings.length, 0);
    assert.equal(sessions.retainCalls.length, 2, 'facet retain unaffected when workspaces lacks unarchive');
  } finally {
    d1();
    d2();
  }
});

test('treats resolved { ok: false } from unarchiveSession as failure without retry storms', async () => {
  const timers = createFakeTimers();
  const env = loadHelpers({ timers, activeValues: ['arch-no'] });
  const sessions = createSessionsMock();
  let calls = 0;
  const ws = {
    list: { getSnapshot: () => ({ archivedSessionIds: ['arch-no'] }) },
    unarchiveSession() {
      calls += 1;
      return Promise.resolve({ ok: false, error: { message: 'not owner' } });
    },
  };
  const dispose = env.install({ get: (name) => (name === 'sessions' ? sessions : name === 'workspaces' ? ws : undefined) });
  try {
    await Promise.resolve();
    await Promise.resolve();
    timers.advance(6000);
    await Promise.resolve();
    assert.equal(calls, 1, 'ok:false is not marked done, and not retried in a loop either');
    const warns = env.warnings.filter((w) => String(w[0]).includes('arch-no'));
    assert.equal(warns.length, 1, 'warns once');
  } finally {
    dispose();
  }
});
