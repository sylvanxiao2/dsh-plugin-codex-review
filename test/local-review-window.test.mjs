import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const panelStart = source.indexOf('function CodexReviewDockPanel(props) {');
const panelEnd = source.indexOf('return {', panelStart);
assert.ok(panelStart > 0 && panelEnd > panelStart, 'CodexReviewDockPanel not found');
const panel = source.slice(panelStart, panelEnd);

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

function between(text, startMarker, endMarker) {
  const start = text.indexOf(startMarker);
  const end = text.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `slice not found: ${startMarker} .. ${endMarker}`);
  return text.slice(start, end);
}

function makeApplyRepo(overrides = {}) {
  const applyStart = panel.indexOf('const applyRepo = useCallback(async () => {');
  const endMarker = '}, [isLocal, sessionId, localSessionCwd, repoInput, repoPath, busy, fetchLocalState, getRepoContext, setRepoPath]);';
  const applyEnd = panel.indexOf(endMarker, applyStart);
  assert.ok(applyStart > 0 && applyEnd > applyStart, 'local applyRepo implementation not found');
  const applySource = panel.slice(applyStart, applyEnd);
  const body = applySource.slice(applySource.indexOf('async () => {') + 'async () => {'.length);
  const factory = new Function(
    'isLocal', 'getRepoContext', 'sessionId', 'busy', 'switchingRef', 'repoInput', 'localSessionCwd',
    'normalizeRepoOverride', 'repoPath', 'setError', 'setRepoInput', 'fetchLocalState', 'setBusy', 'setNotice',
    'reviewApi', 'aliveRef', 'sessionCwdRef', 'repoStorageKey', 'validatedRepoRef', 'setRepoPath', 'dockErrorText', 'window',
    'return async () => {' + body + '};',
  );
  const localSessionCwd = overrides.localSessionCwd !== undefined ? overrides.localSessionCwd : 'D:\\default';
  const initialContext = overrides.context !== undefined ? overrides.context : { sessionId: 's1', path: localSessionCwd };
  const contextRef = { current: initialContext };
  const storage = new Map();
  const state = {
    calls: [], errors: [], inputs: [], fetches: [], busy: [], notices: [], repoPaths: [],
    switchingRef: { current: false },
    validatedRepoRef: { current: null },
    aliveRef: { current: true },
    sessionCwdRef: { current: localSessionCwd },
    saved: null,
    removed: null,
    storage,
  };
  const windowMock = {
    localStorage: {
      setItem(key, value) { storage.set(key, value); state.saved = { key, value }; },
      removeItem(key) { storage.delete(key); state.removed = key; },
    },
  };
  const reviewApi = overrides.reviewApi || (async (action, extra) => {
    state.calls.push({ action, extra });
    return { status: 'clean', repoPath: extra.repoPath };
  });
  const applyRepo = factory(
    true,
    () => contextRef.current,
    's1',
    overrides.busy === true,
    state.switchingRef,
    overrides.repoInput !== undefined ? overrides.repoInput : 'D:\\next-repo',
    localSessionCwd,
    (input, cwd) => {
      const text = String(input || '').trim();
      if (!text) return '';
      if (cwd && text === String(cwd).trim()) return '';
      return text.replace(/[\\/]+$/, '');
    },
    overrides.repoPath !== undefined ? overrides.repoPath : '',
    (message) => { if (message) state.errors.push(message); },
    (input) => state.inputs.push(input),
    async (silent) => { state.fetches.push(silent); },
    (value) => state.busy.push(value),
    (message) => { if (message) state.notices.push(message); },
    reviewApi,
    state.aliveRef,
    state.sessionCwdRef,
    (sessionId) => `codex-review:repoPath:${sessionId}`,
    state.validatedRepoRef,
    (path) => state.repoPaths.push(path),
    (err) => (err && err.message ? err.message : String(err)),
    windowMock,
  );
  return { applyRepo, state, contextRef, storage };
}

await test('local review mode reuses DockPanel through a single conversation entry', () => {
  assert.match(source, /const \{ Overlay: PrOverlay, Panel: PrPanel, DockPanel \} = createPrOverlay\(ctx\);\n\s*const Trigger = createTrigger\(Panel, DockPanel\);/);
  assert.match(source, /function createTrigger\(Panel, DockPanel\)/);
  assert.match(source, /h\(DockPanel, \{ key: sessionId, mode: 'local', sessionId, sessionCwd, embedded: true \}\)/);
  assert.match(panel, /const isLocal = \(props && props\.mode\) === 'local';/);
  assert.match(panel, /const prUrl = isLocal \? '' : String\(\(props && props\.prUrl\) \|\| ''\);/);
  assert.match(panel, /'data-codex-review-mode': isLocal \? 'local' : 'pr'/);
});

await test('local actions stay on the local review API and never call the PR API', () => {
  const stateSlice = between(panel, 'const fetchLocalState = useCallback(', 'useLayoutEffect(');
  assert.match(stateSlice, /await reviewApi\('state', \{ repoPath: effectiveRepoPath \}\);/);
  assert.doesNotMatch(stateSlice, /prApi\(|prApiData\(/);

  const startSlice = between(panel, 'const startReview = async () => {', 'const refreshState = async () => {');
  const localStart = between(startSlice, 'if (isLocal) {', 'const config = await reviewConfigApi({});');
  assert.match(localStart, /getRepoContext\(\)/);
  assert.match(startSlice, /await reviewApi\('start', Object\.assign\(\{/);
  assert.match(startSlice, /maxRounds: config\.maxRounds/);
  assert.match(startSlice, /selection \? \{ modelSelection: selection \} : \{\}/);
  assert.doesNotMatch(localStart, /prApi\(/);

  const localControl = between(panel, 'const controlLocalReview = async (action) => {', 'const controlReview = async (action) => {');
  assert.match(localControl, /const extra = action === 'merge' \? \{ confirmed: true \} : \{\};/);
  assert.match(localControl, /await reviewApi\(action, Object\.assign\(\{ repoPath: effectiveRepoPath \}, extra\)\);/);
  assert.doesNotMatch(localControl, /prApi\(|prApiData\(/);

  const localButtons = between(panel, 'const buttons = [];\n            if (isLocal) {', 'const resumeButton = () => h(');
  assert.match(localButtons, /controlLocalReview\('cancel'\)/);
  assert.match(localButtons, /controlLocalReview\('skip'\)/);
  assert.match(localButtons, /controlLocalReview\('merge'\)/);
  assert.match(localButtons, /setConfirmMerge\(true\)/);
  assert.match(localButtons, /并入 \$\{localTarget\}/);
  assert.match(localButtons, /确认合并到 \$\{localTarget\}/);
  assert.doesNotMatch(localButtons, /prApi\(|prApiData\(/);
});

await test('local mode only refreshes state on open and polls while running', () => {
  assert.match(panel, /if \(!isLocal\) return undefined;\n\s*const localStatus = snapshot && snapshot\.status;\n\s*if \(localStatus !== 'running'\) return undefined;/);
  assert.match(panel, /fetchLocalState\(true\)\.finally\(\(\) => \{ pollingRef\.current = false; \}\);/);
  assert.match(panel, /if \(!hasValidatedState\) fetchLocalState\(true\);/);
  assert.doesNotMatch(between(panel, 'const fetchLocalState = useCallback(', 'useLayoutEffect('), /reviewApi\('start'/);
  // PR path keeps its auto-start, focus probe and 1500ms polling untouched.
  assert.match(panel, /if \(!prUrl\) return undefined;/);
  assert.match(panel, /prApi\('auto', prUrl/);
  assert.match(panel, /const timer = setInterval\(poll, 1500\);/);
  assert.match(panel, /window\.addEventListener\('focus', onWindowFocus\);/);
});

await test('local mode hides PR-only cards and actions', () => {
  assert.match(panel, /isLocal \? null : discussionsBlock/);
  assert.match(panel, /isLocal \? null : conflictBarSection/);
  assert.match(panel, /isLocal \? null : updateBranchModal/);
  assert.match(panel, /isLocal \? null : resolveConflictModal/);
  const localButtons = between(panel, 'const buttons = [];\n            if (isLocal) {', 'const resumeButton = () => h(');
  assert.doesNotMatch(localButtons, /fix-blocking|fix-all-advisories|update-branch|resolve-conflict|retry-push|pause/);
});

await test('local repository switching keeps per-session path isolation and stale-response guards', () => {
  assert.match(panel, /normalizeRepoOverride\(readStoredRepo\(propSessionId\), localSessionCwd\)/);
  assert.match(panel, /const repoContextRef = useRef\(null\);/);
  assert.match(panel, /const validatedRepoRef = useRef\(null\);/);
  assert.match(panel, /const isCurrentRequest = \(\) => getRepoContext\(\) === context && stateRequestRef\.current === request;/);
  assert.match(panel, /if \(repoPath && repoSelection\.fromStorage && !switchingRef\.current\)/);
  assert.match(panel, /repoStorageKey\(sessionId\)/);
  assert.match(panel, /if \(isLocal && aliveRef\.current && repoSelectionRef\.current === repoSelection/);
  assert.match(panel, /aria-label': '仓库路径'/);
  assert.match(panel, /data-codex-review-local-repo/);
  assert.match(panel, /'data-codex-review-local-repo'/);
});

await test('local repository switch handler is defined and wired to click and Enter', () => {
  assert.match(panel, /const applyRepo = useCallback\(async \(\) => \{/);
  const repoRow = between(panel, 'const localRepoRow = isLocal ? h(', 'const reviewPane =');
  assert.match(repoRow, /onClick: applyRepo/);
  assert.match(repoRow, /if \(event\.key === 'Enter'\) \{[\s\S]*?applyRepo\(\);/);
});

await test('local applyRepo validates a candidate, saves the per-session path and seeds the validated snapshot', async () => {
  const h = makeApplyRepo();
  await h.applyRepo();
  assert.deepEqual(h.state.calls, [{ action: 'state', extra: { repoPath: 'D:\\next-repo' } }]);
  assert.equal(h.storage.get('codex-review:repoPath:s1'), 'D:\\next-repo');
  assert.deepEqual(h.state.saved, { key: 'codex-review:repoPath:s1', value: 'D:\\next-repo' });
  assert.deepEqual(h.state.repoPaths, ['D:\\next-repo']);
  assert.equal(h.state.validatedRepoRef.current.path, 'D:\\next-repo');
  assert.equal(h.state.validatedRepoRef.current.snapshot.status, 'clean');
  assert.equal(h.state.switchingRef.current, false);
  assert.deepEqual(h.state.busy, [true, false]);
  assert.deepEqual(h.state.errors, []);
});

await test('local applyRepo refreshes the current workspace without a redundant repository probe', async () => {
  const h = makeApplyRepo({ repoInput: '', repoPath: '', localSessionCwd: 'D:\\default' });
  await h.applyRepo();
  assert.equal(h.state.calls.length, 0, 'same workspace must not call reviewApi state for validation');
  assert.deepEqual(h.state.fetches, [false]);
  assert.deepEqual(h.state.inputs, ['D:\\default']);
  assert.deepEqual(h.state.repoPaths, []);
});

await test('local applyRepo drops a stale validation response and rejects a changed session workspace', async () => {
  let resolveReview;
  const pending = new Promise((resolve) => { resolveReview = resolve; });
  const stale = makeApplyRepo({ reviewApi: () => pending });
  const staleRun = stale.applyRepo();
  assert.equal(stale.state.switchingRef.current, true);
  assert.deepEqual(stale.state.busy, [true]);
  stale.contextRef.current = { sessionId: 's1', path: 'D:\\other' };
  resolveReview({ status: 'clean' });
  await staleRun;
  assert.deepEqual(stale.state.repoPaths, [], 'stale response must not switch repoPath');
  assert.equal(stale.state.validatedRepoRef.current, null);
  assert.equal(stale.state.switchingRef.current, false);
  assert.deepEqual(stale.state.busy, [true, false]);

  let resolveDefault;
  const defaultPending = new Promise((resolve) => { resolveDefault = resolve; });
  const changed = makeApplyRepo({ repoInput: '', localSessionCwd: 'D:\\default', repoPath: 'D:\\old', reviewApi: () => defaultPending });
  const changedRun = changed.applyRepo();
  changed.state.sessionCwdRef.current = 'D:\\changed';
  resolveDefault({ status: 'clean' });
  await changedRun;
  assert.deepEqual(changed.state.errors, ['会话工作区已变更，请重新切换。']);
  assert.deepEqual(changed.state.repoPaths, []);
  assert.equal(changed.state.switchingRef.current, false);
});

await test('local applyRepo reports validation failure and missing workspace without switching', async () => {
  const failed = makeApplyRepo({
    reviewApi: async () => { throw new Error('不是 Git 仓库'); },
  });
  await failed.applyRepo();
  assert.deepEqual(failed.state.errors, ['不是 Git 仓库']);
  assert.deepEqual(failed.state.repoPaths, []);
  assert.equal(failed.state.validatedRepoRef.current, null);
  assert.equal(failed.state.switchingRef.current, false);
  assert.deepEqual(failed.state.busy, [true, false]);
  assert.deepEqual(failed.state.inputs, []);

  const missing = makeApplyRepo({ repoInput: '', localSessionCwd: '' });
  await missing.applyRepo();
  assert.equal(missing.state.calls.length, 0);
  assert.match(missing.state.errors[0], /会话工作区尚未就绪/);
});

await test('local snapshots derive readable review/fix rounds without throwing on null', () => {
  const roundsExpr = panel.slice(panel.indexOf('const derivedRounds ='), panel.indexOf('const rounds ='));
  const evalRounds = new Function('isLocal', 'snapshot', 'findings', `${roundsExpr}\nreturn derivedRounds;`);
  assert.deepEqual(evalRounds(true, null, []), []);
  assert.deepEqual(evalRounds(false, { round: 2, findings: [{ no: 1 }] }, [{ no: 1 }]), []);
  const localRounds = evalRounds(true, { round: 2, findings: [{ no: 1 }], summary: 'done', updatedAt: 5, startHead: 'abc' }, [{ no: 1 }]);
  assert.equal(localRounds.length, 1);
  assert.equal(localRounds[0].round, 1);
  assert.equal(localRounds[0].findings.length, 1);
  assert.equal(localRounds[0].headSha, 'abc');

  const fixesExpr = panel.slice(panel.indexOf('const derivedFixRounds ='), panel.indexOf('const fixRounds ='));
  const evalFixes = new Function('isLocal', 'snapshot', `${fixesExpr}\nreturn derivedFixRounds;`);
  assert.deepEqual(evalFixes(true, null), []);
  assert.equal(evalFixes(true, { round: 1, commits: [{ sha: 'deadbeef', message: 'fix it' }], pushed: true })[0].commitSha, 'deadbeef');
  assert.equal(evalFixes(true, { round: 1, commits: [{ sha: 'deadbeef' }] })[0].pushed, false);
  assert.equal(evalFixes(false, { round: 1, commits: [{ sha: 'deadbeef' }] }).length, 0);
});

await test('local derived fixes honor commit.round and keep same-round timeline keys unique', () => {
  const fixesExpr = panel.slice(panel.indexOf('const derivedFixRounds ='), panel.indexOf('const fixRounds ='));
  const evalFixes = new Function('isLocal', 'snapshot', `${fixesExpr}\nreturn derivedFixRounds;`);
  const derived = evalFixes(true, {
    round: 4,
    commits: [
      { sha: 'aaa', message: 'r1', round: 1 },
      { sha: 'bbb', message: 'r2', round: 2 },
      { sha: 'ccc', message: 'r2b', round: 2 },
    ],
  });
  assert.deepEqual(derived.map((item) => item.round), [1, 2, 2]);
  assert.deepEqual(derived.map((item) => item.commitSha), ['aaa', 'bbb', 'ccc']);

  const timelineExpr = panel.slice(panel.indexOf('const reviewEntries ='), panel.indexOf('const timeline = dockOrderTimeline'));
  const evalTimeline = new Function('rounds', 'fixRounds', `${timelineExpr}\nreturn timelineChronological;`);
  const chronological = evalTimeline([], derived);
  assert.deepEqual(chronological.map((item) => item.round), [1, 2, 2]);
  const keys = chronological.map((item) => item.key);
  assert.equal(new Set(keys).size, keys.length, 'same-round fix entries need unique React keys');
  assert.deepEqual(chronological.map((item) => item.kind), ['fix', 'fix', 'fix']);
  assert.match(panel, /key: entry\.key \|\| `fix:\$\{entry\.round\}`/);
});

await test('local mode disables PR-only manual advisory actions and avoids dead repair-button copy', () => {
  assert.match(panel, /const canManualFix = snapshot\?\.readOnly !== true && item\.canFix === true && statusKey === 'advisory' && !isLocal;/);
  assert.match(panel, /isLocal \? null : fixDialog/);
  assert.match(panel, /snapshot\.autoFix === true && snapshot\.readOnly !== true && !isLocal/);
  assert.match(panel, /isLocal && snapshot && snapshot\.autoFix === true/);
  assert.match(panel, /发现 \$\{openBlocking\} 个阻塞问题，已开启自动修复。/);
});

await test('local embedded dock fits the conversation dialog without a second backdrop', () => {
  assert.match(panel, /'data-codex-review-embedded': embedded \? 'true' : 'false'/);
  assert.match(panel, /background: isLocal && embedded \? 'transparent' : DOCK_C\.bg/);
  const dialogStart = source.indexOf('function CodexReviewConversationDialog(props)');
  const dialog = source.slice(dialogStart, source.indexOf('function writeStoredPrUrl', dialogStart));
  assert.match(dialog, /style: \{ flex: '1 1 auto', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' \}/);
  assert.match(dialog, /h\(DockPanel, \{ key: sessionId, mode: 'local', sessionId, sessionCwd, embedded: true \}\)/);
  assert.doesNotMatch(dialog, /h\(Panel,/);
  assert.doesNotMatch(panel, /unified-backdrop/);
});

await test('local dock shares tabs, status banner, repo display and model settings', () => {
  for (const text of ['当前工作区：', '来源：当前会话工作区 · 随会话切换自动重载', '代码审查', '轮次与日志']) {
    assert.ok(panel.includes(text), 'missing shared dock text: ' + text);
  }
  assert.match(panel, /isLocal && notice \? notice : ''/);
  assert.match(panel, /isLocal \? '尚未审查，点击「开始审查」开始。'/);
  assert.match(panel, /tabButton\('review', '代码审查'\)/);
  assert.match(panel, /tabButton\('logs', '轮次与日志', logCount\)/);
  assert.match(panel, /'data-codex-review-action': 'model-settings'/);
});

await test('local review API helper is same-origin and validates the response envelope', () => {
  const overlayStart = source.indexOf('function createPrOverlay(ctx) {');
  const overlayEnd = source.indexOf('return {\n        Overlay:', overlayStart);
  assert.ok(overlayStart > 0 && overlayEnd > overlayStart, 'createPrOverlay not found');
  const overlay = source.slice(overlayStart, overlayEnd);
  const helper = between(overlay, 'async function reviewApi(action, extra) {', '// `embedded` renders');
  assert.match(helper, /fetch\('\/codex-review\/api'/);
  assert.match(helper, /credentials: 'same-origin'/);
  assert.match(helper, /body: JSON\.stringify\(payload\)/);
  assert.match(helper, /data\.ok !== true/);
});

console.log(failures ? `LOCAL_REVIEW_WINDOW_TESTS_FAILED ${failures}` : 'LOCAL_REVIEW_WINDOW_TESTS_PASSED');
