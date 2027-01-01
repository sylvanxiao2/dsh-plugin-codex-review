import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log('ok - ' + name);
  } catch (error) {
    failures += 1;
    console.error('not ok - ' + name);
    console.error(error);
  }
}
process.on('beforeExit', () => { if (failures) process.exitCode = 1; });

function sliceBetween(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, 'source slice not found: ' + startMarker + ' .. ' + endMarker);
  return source.slice(start, end);
}

// Evaluate the real pure helpers used by the DockPanel render.
const helperBlock = sliceBetween('    function discussionFromEnvelope(data) {', '    const SEVERITY_COLOR =');
const helpers = new Function(`${helperBlock}\nreturn { discussionFromEnvelope, discussionCategoryFor, normalizeDiscussionThreads };`)();

// Evaluate the real transport helpers against a fake fetch so the envelope
// behavior under test is the code that runs in the browser, not a copy.
const prApiBlock = sliceBetween('      async function prApiEnvelope(', '      // Same-origin local review API');
function makePrApi(queue, requests) {
  const fakeFetch = async (url, options) => {
    const payload = JSON.parse(options.body);
    requests.push({ url, ...payload });
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return {
      ok: next.ok !== false,
      status: next.status || (next.ok === false ? 500 : 200),
      json: async () => next,
    };
  };
  return new Function('fetch', `${prApiBlock}\nreturn { prApiEnvelope, prApi };`)(fakeFetch);
}

// Evaluate the real applyEnvelope body with stateful setters.
const applyEnvelopeBlock = sliceBetween('        const applyEnvelope = (data, expectedUrl) => {', '        const applyCheckFixSnapshot');
const makeApplyEnvelope = new Function(
  'discussionFromEnvelope', 'activePrUrlRef', 'syncDiscussionState', 'applySnapshot',
  `${applyEnvelopeBlock}\nreturn applyEnvelope;`,
);

// Evaluate the real poll body to exercise initial state, 1.5s polling and
// terminal auto-probe paths without a browser or real network.
const pollBlock = sliceBetween('          const poll = async () => {', '\n          };\n          (async () => {') + '\n          };';
const makePoll = new Function(
  'pollingRef', 'prApi', 'prUrl', 'stale', 'aliveRef', 'activePrUrlRef', 'applyEnvelope',
  'setLoaded', 'autoMode', 'probeForNewHead', 'setError', 'dockErrorText',
  `${pollBlock}\nreturn poll;`,
);

function makeRuntime(prUrl) {
  const state = { snapshot: null, discussion: null, applied: [], snapshotCalls: [] };
  const activePrUrlRef = { current: prUrl };
  const discussionStatusRef = { current: null };
  const choice = { current: null };
  const setDiscussionCategoryChoice = (updater) => {
    choice.current = typeof updater === 'function' ? updater(choice.current) : updater;
  };
  const syncDiscussionState = new Function(
    'discussionStatusRef', 'setDiscussion', 'setDiscussionCategoryChoice',
    sliceBetween('        const syncDiscussionState = (nextDiscussion) => {', '        const [pendingUpdateBranch')
      .replace(/^        const syncDiscussionState = \(nextDiscussion\) => \{/, 'return (nextDiscussion) => {')
      .replace(/\n        \};\s*$/, '\n        };'),
  )(discussionStatusRef, (next) => { state.discussion = next; state.applied.push(next); }, setDiscussionCategoryChoice);
  const applyEnvelope = makeApplyEnvelope(
    helpers.discussionFromEnvelope,
    activePrUrlRef,
    syncDiscussionState,
    (next) => { state.snapshot = Object.assign({}, state.snapshot || {}, next); state.snapshotCalls.push(next); },
  );
  return { state, activePrUrlRef, discussionStatusRef, choice, setDiscussionCategoryChoice, syncDiscussionState, applyEnvelope };
}

const discussionRunning = {
  status: 'running',
  threads: [{ id: 't1', path: 'a.js', line: 10, body: 'please fix' }],
  progress: { step: 2, steps: ['准备副本', '修复模型', '独立复审与回复', '完成'] },
};
const discussionDone = {
  status: 'done',
  threads: [],
  results: [{ threadId: 't1', verified: true, replyOk: true, resolveOk: true }],
};
const envelope = (snapshot, discussion, includeDiscussion = true) => {
  const data = { ok: true, snapshot };
  if (includeDiscussion) data.discussion = discussion;
  return data;
};

await test('state/auto envelopes preserve top-level discussion while prApi default callers still get snapshot', async () => {
  const requests = [];
  const queue = [
    envelope({ status: 'running', prUrl: 'https://forge/a' }, discussionRunning),
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, discussionDone),
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, null),
  ];
  const { prApi } = makePrApi(queue, requests);

  const snap = await prApi('state', 'https://forge/a');
  assert.equal(snap.status, 'running');
  assert.equal(snap.discussion, undefined, 'prApi without envelope flag keeps its legacy snapshot return');

  const autoEnvelope = await prApi('auto', 'https://forge/a', { provider: 'p', model: 'm' }, { autoFix: false }, true);
  assert.equal(autoEnvelope.snapshot.status, 'clean');
  assert.equal(autoEnvelope.discussion.status, 'done');
  assert.equal(autoEnvelope.discussion.results[0].threadId, 't1');

  const stateEnvelope = await prApi('state', 'https://forge/a', undefined, undefined, true);
  assert.equal(stateEnvelope.snapshot.status, 'clean');
  assert.equal(stateEnvelope.discussion, null, 'explicit null discussion is kept for clearing on PR switch');
  assert.deepEqual(requests.map((item) => item.action), ['state', 'auto', 'state']);
  assert.equal(requests[1].modelSelection.provider, 'p');
});

await test('first mount / re-entry consumes state envelope discussion and restores category from status', async () => {
  const requests = [];
  const queue = [
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, discussionDone),
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, discussionDone),
  ];
  const { prApi } = makePrApi(queue, requests);

  // First component instance (fresh state: discussion = null).
  const first = makeRuntime('https://forge/a');
  const firstEnvelope = await prApi('state', 'https://forge/a', undefined, undefined, true);
  first.applyEnvelope(firstEnvelope, 'https://forge/a');
  assert.equal(first.state.discussion.status, 'done');
  assert.equal(first.state.snapshot.status, 'clean');
  assert.equal(helpers.discussionCategoryFor(first.state.discussion.status, null), 'after');
  assert.deepEqual(helpers.normalizeDiscussionThreads(first.state.discussion), []);

  // New module/component instance (simulates leaving and re-entering the PR).
  const second = makeRuntime('https://forge/a');
  const secondEnvelope = await prApi('state', 'https://forge/a', undefined, undefined, true);
  second.applyEnvelope(secondEnvelope, 'https://forge/a');
  assert.equal(second.state.discussion.status, 'done');
  assert.equal(second.state.snapshot.status, 'clean');
  assert.equal(second.state.discussion.results[0].threadId, 't1');
  assert.deepEqual(requests.map((item) => item.action), ['state', 'state']);
  assert.equal(requests.every((item) => item.url === 'https://forge/a'), true);
});

await test('PR A → B → A isolates late responses and restores persisted discussion on returning to A', async () => {
  const runtime = makeRuntime('https://forge/a');
  const stateA = envelope({ status: 'clean', prUrl: 'https://forge/a' }, { ...discussionDone, message: 'A done' });
  const stateB = envelope({ status: 'clean', prUrl: 'https://forge/b' }, { status: 'running', threads: [{ id: 'b1', isResolved: false }], message: 'B running' });
  const stateA2 = envelope({ status: 'issues_found', prUrl: 'https://forge/a' }, { ...discussionDone, message: 'A recovered' });

  runtime.applyEnvelope(stateA, 'https://forge/a');
  assert.equal(runtime.state.discussion.message, 'A done');
  const savedA = runtime.state.discussion;

  runtime.activePrUrlRef.current = 'https://forge/b';
  runtime.applyEnvelope(stateB, 'https://forge/b');
  assert.equal(runtime.state.discussion.message, 'B running');
  const savedB = runtime.state.discussion;

  // Late response from A arrives after the user switched to B: ignored entirely.
  const lateA = runtime.applyEnvelope(stateA, 'https://forge/a');
  assert.equal(lateA, null);
  assert.strictEqual(runtime.state.discussion, savedB);
  assert.equal(runtime.state.snapshot.prUrl, 'https://forge/b');

  runtime.activePrUrlRef.current = 'https://forge/a';
  runtime.applyEnvelope(stateA2, 'https://forge/a');
  assert.equal(runtime.state.discussion.message, 'A recovered');
  assert.equal(runtime.state.snapshot.status, 'issues_found');
  assert.notStrictEqual(runtime.state.discussion, savedA);
});

await test('polling applies state discussion transitions, keeps old value on missing field, and never calls discussions/fix endpoints', async () => {
  const requests = [];
  const queue = [
    envelope({ status: 'running', prUrl: 'https://forge/a' }, discussionRunning),
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, discussionDone),
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, undefined, false), // legacy response without discussion
  ];
  const { prApi } = makePrApi(queue, requests);
  const runtime = makeRuntime('https://forge/a');
  const pollingRef = { current: false };
  const aliveRef = { current: true };
  const loaded = [];
  const errors = [];
  let probeCalls = 0;
  const poll = makePoll(
    pollingRef, prApi, 'https://forge/a', false, aliveRef, runtime.activePrUrlRef, runtime.applyEnvelope,
    (value) => loaded.push(value), false,
    async () => { probeCalls += 1; return null; },
    (message) => errors.push(message), (err) => String(err && err.message ? err.message : err),
  );

  await poll();
  assert.equal(runtime.state.snapshot.status, 'running');
  assert.equal(runtime.state.discussion.status, 'running');
  assert.equal(helpers.discussionCategoryFor(runtime.state.discussion.status, null), 'during');
  assert.equal(loaded.at(-1), true);

  await poll();
  assert.equal(runtime.state.snapshot.status, 'clean');
  assert.equal(runtime.state.discussion.status, 'done');
  assert.equal(helpers.discussionCategoryFor(runtime.state.discussion.status, null), 'after');
  const doneDiscussion = runtime.state.discussion;

  // Old/legacy response has no discussion field: previous discussion object is kept.
  await poll();
  assert.equal(runtime.state.snapshot.status, 'clean');
  assert.strictEqual(runtime.state.discussion, doneDiscussion);
  assert.equal(doneDiscussion.status, 'done');

  assert.deepEqual(requests.map((item) => item.action), ['state', 'state', 'state']);
  assert.equal(requests.some((item) => item.action === 'discussions' || item.action === 'fix-discussions'), false);
  assert.equal(probeCalls, 0);
  assert.deepEqual(errors, []);
  assert.equal(pollingRef.current, false);
});

await test('terminal state poll applies auto envelope discussion and auto restores on re-entry/focus', async () => {
  const requests = [];
  const queue = [
    envelope({ status: 'clean', prUrl: 'https://forge/a' }, { status: 'done', threads: [], message: 'old' }),
  ];
  const { prApi } = makePrApi(queue, requests);
  const runtime = makeRuntime('https://forge/a');
  let probeCalls = 0;
  const refreshedEnvelope = envelope({ status: 'clean', prUrl: 'https://forge/a' }, { status: 'running', threads: [{ id: 't2' }], message: 'auto restored' });
  const poll = makePoll(
    { current: false }, prApi, 'https://forge/a', false, { current: true }, runtime.activePrUrlRef, runtime.applyEnvelope,
    () => {}, true,
    async () => { probeCalls += 1; return refreshedEnvelope; },
    () => {}, (err) => String(err),
  );

  await poll();
  assert.equal(probeCalls, 1, 'terminal snapshot triggers the auto probe while open');
  assert.equal(runtime.state.discussion.status, 'running');
  assert.equal(runtime.state.discussion.message, 'auto restored');
  assert.equal(helpers.discussionCategoryFor(runtime.state.discussion.status, null), 'during');
});

await test('poll failure keeps previous discussion state and surfaces a readable error instead of silently hanging', async () => {
  const requests = [];
  const queue = [
    envelope({ status: 'clean' }, discussionDone),
    { ok: false, status: 500, error: { message: '网络暂时不可用' } },
  ];
  const { prApi } = makePrApi(queue, requests);
  const runtime = makeRuntime('https://forge/a');
  const errors = [];
  const poll = makePoll(
    { current: false }, prApi, 'https://forge/a', false, { current: true }, runtime.activePrUrlRef, runtime.applyEnvelope,
    () => {}, false, async () => null, (message) => errors.push(message), (err) => err.message,
  );
  await poll();
  const restored = runtime.state.discussion;
  assert.equal(restored.status, 'done');
  await poll();
  assert.strictEqual(runtime.state.discussion, restored);
  assert.deepEqual(errors, ['网络暂时不可用']);
  assert.equal(runtime.state.discussion.status, 'done');
});

await test('discussionCategoryFor keeps choice priority while syncDiscussionState resets manual during only on running→terminal', () => {
  assert.equal(helpers.discussionCategoryFor(undefined, null), 'before');
  assert.equal(helpers.discussionCategoryFor('idle', null), 'before');
  assert.equal(helpers.discussionCategoryFor('running', null), 'during');
  assert.equal(helpers.discussionCategoryFor('done', null), 'after');
  assert.equal(helpers.discussionCategoryFor('partial', null), 'after');
  assert.equal(helpers.discussionCategoryFor('failed', null), 'after');
  assert.equal(helpers.discussionCategoryFor('running', 'before'), 'before', 'manual choice must survive a running poll');
  assert.equal(helpers.discussionCategoryFor('done', 'during'), 'during', 'pure function keeps choice priority; component controls transitions via syncDiscussionState');
  assert.equal(helpers.discussionCategoryFor('done', 'before'), 'before');

  const panel = sliceBetween('function CodexReviewDockPanel(props) {', 'function createPrDock(');
  assert.match(panel, /const discussionCategory = discussionCategoryFor\(discussionState && discussionState\.status, discussionCategoryChoice\);/);
  assert.doesNotMatch(panel, /prevDiscussionStatusRef|discussionCategoryGuardRef/);
  assert.match(panel, /const discussionStatusRef = useRef\(null\);/);
  assert.match(panel, /const syncDiscussionState = \(nextDiscussion\) => \{/);
  assert.match(panel, /syncDiscussionState\(null\);\s*\n\s*discussionStatusRef\.current = null;/);
  const noDirectSetDiscussion = panel.replace(/\[discussion, setDiscussion\] = useState\(null\);/, '')
    .replace(sliceBetween('        const syncDiscussionState = (nextDiscussion) => {', '        const [pendingUpdateBranch'), '');
  assert.doesNotMatch(noDirectSetDiscussion, /setDiscussion\(/, 'every discussion write must go through syncDiscussionState');
  const loadDiscussions = sliceBetween('        const loadDiscussions = async () => {', '        const toggleDiscussion =');
  assert.match(loadDiscussions, /prApiData\('discussions', \{ url: requestUrl \}\)/);
  const readChoicePos = loadDiscussions.indexOf("setDiscussionCategoryChoice('before')");
  const readApiPos = loadDiscussions.indexOf("await prApiData('discussions'");
  assert.ok(readChoicePos > 0 && readApiPos > readChoicePos, 'loadDiscussions must switch to before tab before fetching discussions');
  assert.doesNotMatch(loadDiscussions, /fix-discussions/);
});

await test('syncDiscussionState resets manual during on running→terminal, keeps other choices, and re-arms on next fix', () => {
  const runtime = makeRuntime('https://forge/a');
  const apply = (nextDiscussion) => {
    runtime.syncDiscussionState(nextDiscussion);
    return helpers.discussionCategoryFor(runtime.state.discussion && runtime.state.discussion.status, runtime.choice.current);
  };

  // Manual 'during' is cleared on running → terminal for every terminal status.
  for (const terminalStatus of ['partial', 'done', 'failed']) {
    runtime.choice.current = 'during';
    runtime.discussionStatusRef.current = 'running';
    runtime.syncDiscussionState(discussionRunning);
    assert.equal(runtime.choice.current, 'during', 'manual during survives a running poll');
    assert.equal(apply({ ...discussionDone, status: terminalStatus }), 'after');
    assert.equal(runtime.choice.current, null, 'manual during must be cleared on running→' + terminalStatus);
  }

  // Manual 'before' / 'after' are never cleared by a running → terminal transition.
  for (const choice of ['before', 'after']) {
    runtime.choice.current = choice;
    runtime.discussionStatusRef.current = 'running';
    runtime.syncDiscussionState(discussionRunning);
    assert.equal(apply(discussionDone), choice, 'manual ' + choice + ' must survive running→terminal');
    assert.equal(runtime.choice.current, choice);
  }

  // Once terminal, polls arriving while the user manually views 'during' must not switch tabs.
  runtime.discussionStatusRef.current = 'done';
  runtime.choice.current = 'during';
  assert.equal(apply(discussionDone), 'during', 'terminal→terminal poll must not steal manual during tab');
  assert.equal(runtime.choice.current, 'during');

  // Restarting a fix (running) and reaching terminal again resets manual 'during' once more.
  runtime.choice.current = 'during';
  assert.equal(apply(discussionRunning), 'during');
  assert.equal(apply(discussionDone), 'after');
  assert.equal(runtime.choice.current, null, 'second running→terminal must re-arm auto restore');
});

await test('switching PR resets discussionStatusRef so a later terminal poll is treated as fresh', () => {
  const runtime = makeRuntime('https://forge/a');
  runtime.syncDiscussionState(discussionRunning);
  assert.equal(runtime.discussionStatusRef.current, 'running');
  const resetEffect = sliceBetween('        useEffect(() => {\n          if (!prUrl) return undefined;', '        let autoMode = true;');
  assert.match(resetEffect, /syncDiscussionState\(null\);\s*\n\s*discussionStatusRef\.current = null;/);
  runtime.syncDiscussionState(null);
  runtime.discussionStatusRef.current = null;
  assert.equal(runtime.discussionStatusRef.current, null);
  assert.strictEqual(runtime.state.discussion, null);
  runtime.choice.current = 'during';
  runtime.syncDiscussionState(discussionDone);
  assert.equal(runtime.choice.current, 'during', 'no prior running status after PR switch, so no reset');
  assert.equal(helpers.discussionCategoryFor(discussionDone.status, runtime.choice.current), 'during');
});

await test('terminal discussion step marks the last step done even when progress.step equals its index', () => {
  const stepBlock = sliceBetween('          }, discussionStepLabels.map((label, index) => {', '\n          })) : null,');
  const mapBody = stepBlock.replace(/^          \}, discussionStepLabels\.map\(\(label, index\) => \{/, '')
    .replace(/\n          \}\)\s*$/, '');
  const computeLastStep = new Function(
    'discussionTerminal', 'discussionCurrentStep', 'discussionStepLabels', 'h', 'DOCK_C', 'DOCK_BADGE', 'dockTint',
    `return discussionStepLabels.map((label, index) => {${mapBody}\n});`,
  );
  const h = (tag, props, text) => ({ tag, props, children: text });
  const dockC = { accent: '#a', line: '#b', bg: '#c', greenText: '#d', blueText: '#e', muted: '#f' };
  const dockBadge = { blue: { bg: '#g' } };
  const tint = () => '#t';
  const labels = ['准备副本', '修复模型', '独立复审与回复', '完成'];
  const toSteps = (terminal, step) => computeLastStep(terminal, step, labels, h, dockC, dockBadge, tint).map((node) => ({
    text: node.children,
    state: node.props['data-codex-review-discussion-step'],
  }));

  const running = toSteps(false, 4);
  assert.deepEqual(running.map((s) => s.state), ['done', 'done', 'done', 'active'], 'running step 4 stays active');
  assert.equal(running[3].text, '完成');

  const terminal = toSteps(true, 4);
  assert.deepEqual(terminal.map((s) => s.state), ['done', 'done', 'done', 'done'], 'terminal step 4 is done');
  assert.equal(terminal[3].text, '✓ 完成');

  const partialEarlier = toSteps(true, 2);
  assert.deepEqual(partialEarlier.map((s) => s.state), ['done', 'active', 'pending', 'pending'], 'terminal with earlier step keeps active marker without ✓');
  assert.equal(partialEarlier[1].text, '修复模型');
});

await test('idle snapshot with missing/null threads is treated as unread, never as an empty read result', () => {
  assert.equal(helpers.normalizeDiscussionThreads(null), null);
  assert.equal(helpers.normalizeDiscussionThreads({ status: 'idle', threads: null }), null);
  assert.equal(helpers.normalizeDiscussionThreads({ status: 'idle', message: 'persisted idle' }), null);
  assert.deepEqual(helpers.normalizeDiscussionThreads({ status: 'idle', threads: [] }), []);
  assert.deepEqual(helpers.normalizeDiscussionThreads({
    status: 'idle',
    threads: [{ id: 'open' }, { id: 'resolved', isResolved: true }, { id: '' }],
  }), [{ id: 'open' }]);

  const panel = sliceBetween('function CodexReviewDockPanel(props) {', 'function createPrDock(');
  assert.match(panel, /const normalizedDiscussionThreads = normalizeDiscussionThreads\(discussionState\);/);
  assert.match(panel, /const discussionLoaded = normalizedDiscussionThreads !== null;/);
  assert.match(panel, /'data-codex-review-discussions-unread': 'true'/);
  assert.match(panel, /尚未读取 PR 讨论，请点击「读取未解决讨论」。/);
  assert.match(panel, /discussionLoaded && discussionThreads\.length/);
  assert.doesNotMatch(panel, /discussionState && Array\.isArray\(discussionState\.threads\)\s*\? discussionState\.threads\.filter/);
});

await test('automatic PR paths consume state/auto envelope while discussions API is only for explicit read/fix actions', () => {
  const effect = sliceBetween('        useEffect(() => {\n          if (!prUrl) return undefined;', '        }, [prUrl, sessionId]);');
  assert.match(effect, /prApi\('state', prUrl, undefined, undefined, true\)/);
  assert.match(effect, /return await prApi\('auto', prUrl, selection, \{/);
  assert.match(effect, /\}, true\);/);
  assert.match(effect, /applyEnvelope\(data, prUrl\)/);
  assert.match(effect, /applyEnvelope\(refreshed, prUrl\)/);
  assert.match(effect, /applyEnvelope\(data, prUrl\)/);
  assert.doesNotMatch(effect, /prApiData\('discussions'/);
  assert.doesNotMatch(effect, /prApiData\('fix-discussions'/);
  assert.doesNotMatch(effect, /discussionRef\.current/);

  const refresh = sliceBetween('        const refreshState = async () => {', '        const controlLocalReview =');
  assert.match(refresh, /prApi\('state', requestUrl, undefined, undefined, true\)/);
  assert.match(refresh, /applyEnvelope\(result, requestUrl\)/);
  assert.doesNotMatch(refresh, /prApiData\('discussions'/);
  assert.doesNotMatch(refresh, /prApiData\('fix-discussions'/);

  const load = sliceBetween('        const loadDiscussions = async () => {', '        const toggleDiscussion =');
  const fix = sliceBetween('        const controlFixDiscussions = async (threadIds) => {', '        const controlUpdateBranch =');
  assert.match(load, /prApiData\('discussions'/);
  assert.match(fix, /prApiData\('fix-discussions'/);
  assert.match(load, /activePrUrlRef\.current !== requestUrl/);
  assert.match(fix, /activePrUrlRef\.current !== requestUrl/);
  assert.match(source, /async function prApi\(action, target, modelSelection, extra, returnEnvelope\) \{/);
  assert.match(source, /return returnEnvelope === true \? data : \(data\.snapshot \|\| null\);/);
});

if (failures) {
  console.error(`PR_DISCUSSION_AUTO_RESTORE_TESTS_FAILED ${failures}`);
  process.exitCode = 1;
} else {
  console.log('PR_DISCUSSION_AUTO_RESTORE_TESTS_PASSED 9');
}
