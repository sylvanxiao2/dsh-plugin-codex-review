import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { CheckFixService } from '../check-fix-service.js';

// End-to-end state-machine tests for CI failure repair. They use a real git
// seed + bare remote + ReviewService workspace helpers, while Forge, model
// output and Actions log reading are deterministic fakes.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-check-fix-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`PASS check-fix ${name}`);
}

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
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

function makeRepo(name) {
  const seed = path.join(root, `${name}-seed`);
  const bare = path.join(root, `${name}.git`);
  execFileSync('git', ['init', '-b', 'main', seed], { stdio: 'ignore' });
  git(seed, ['config', 'user.name', 'Test Author']);
  git(seed, ['config', 'user.email', 'author@example.test']);
  git(seed, ['config', 'commit.gpgsign', 'false']);
  execFileSync('git', ['init', '--bare', bare], { stdio: 'ignore' });
  git(seed, ['remote', 'add', 'origin', bare]);
  writeFileSync(path.join(seed, 'README.md'), '# demo\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'chore: initial commit']);
  const baseSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['checkout', '-b', 'fix/add']);
  mkdirSync(path.join(seed, 'src'), { recursive: true });
  writeFileSync(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'fix: change add helper']);
  const headSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['push', 'origin', 'main', 'fix/add']);
  git(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return { seed, bare, baseSha, headSha };
}

const PR_DIFF = [
  'diff --git a/src/math.js b/src/math.js',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/src/math.js',
  '@@ -0,0 +1,3 @@',
  '+export function add(a, b) {',
  '+  return a - b;',
  '+}',
  '',
].join('\n');

function makeForge(repo, options = {}) {
  const state = { afterPush: options.afterPush || 'success' };
  const check = (overrides) => ({
    name: 'regression',
    url: 'https://github.com/acme/demo/actions/runs/101/job/202',
    ...overrides,
  });
  return {
    state,
    remoteHead() {
      return git(repo.bare, ['rev-parse', 'refs/heads/fix/add']);
    },
    changeRequestFromUrl(raw) {
      const match = String(raw || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
      if (!match) return undefined;
      return {
        repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' },
        number: Number(match[1]),
      };
    },
    changeRequestUrl(ref) {
      return `https://github.com/${ref.repository.owner}/${ref.repository.name}/pull/${ref.number}`;
    },
    async fetchChecks(ref) {
      const headSha = this.remoteHead();
      const common = {
        headSha,
        title: `fix: add helper (PR #${ref.number})`,
        url: `https://github.com/acme/demo/pull/${ref.number}`,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/add',
        baseBranch: 'main',
        baseSha: repo.baseSha,
        additions: 3,
        deletions: 0,
      };
      if (headSha === repo.headSha) {
        return {
          ...common,
          checksRollup: 'failure',
          checks: [check({ state: 'failure', conclusion: 'failure' })],
        };
      }
      if (state.afterPush === 'success') {
        return {
          ...common,
          checksRollup: 'success',
          checks: [check({ state: 'success', conclusion: 'success', url: 'https://github.com/acme/demo/actions/runs/103/job/204' })],
        };
      }
      if (state.afterPush === 'pending') {
        return {
          ...common,
          checksRollup: 'pending',
          checks: [check({ state: 'in_progress', status: 'in_progress', url: 'https://github.com/acme/demo/actions/runs/103/job/204' })],
        };
      }
      return {
        ...common,
        checksRollup: 'failure',
        checks: [check({ state: 'failure', conclusion: 'failure', url: 'https://github.com/acme/demo/actions/runs/103/job/204' })],
      };
    },
    async diff() { return PR_DIFF; },
    async readDescription() { return { body: 'This PR adds an add helper.' }; },
  };
}

function makeLlm({ analyses = [], fixes = [] } = {}) {
  const calls = [];
  const analysisQueue = [...analyses];
  const fixQueue = [...fixes];
  return {
    calls,
    stream(request) {
      return (async function* () {
        const system = String(request.system || '');
        let payload;
        if (system.includes('classify CI check failures')) {
          calls.push({ kind: 'analysis', request });
          const item = analysisQueue.shift();
          if (item === undefined) throw new Error('fake LLM: unexpected analysis call');
          payload = typeof item === 'function' ? await item(request) : (await delay(5, request.signal), item);
        } else if (system.includes('fixing a CI check failure')) {
          calls.push({ kind: 'fix', request });
          const item = fixQueue.shift();
          if (item === undefined) throw new Error('fake LLM: unexpected fix call');
          payload = typeof item === 'function' ? await item(request) : (await delay(5, request.signal), item);
        } else {
          throw new Error(`fake LLM: unexpected system prompt: ${system.slice(0, 80)}`);
        }
        const text = JSON.stringify(payload);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

const codeAnalysis = {
  category: 'code_defect',
  summary: 'add 实现把加法写成了减法，单元断言失败。',
  failedChecks: ['regression'],
  evidence: ['AssertionError: expected 5 but got -1'],
  actionable: true,
  suggestedFiles: ['src/math.js'],
};
const goodFix = {
  summary: '把减法改回加法',
  edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a + b;' }],
};
const logFixture = {
  ok: true,
  jobs: [{ checkName: 'regression', jobUrl: 'https://github.com/acme/demo/actions/runs/101/job/202', excerpt: 'FAIL src/math.test.js\nAssertionError: expected 5 but got -1', truncated: false }],
  truncated: false,
};

function makeHarness(name, { url, remoteUrl, forge, llm, maxRounds = 3, readLogs, engine = 'dsh' }) {
  const service = new ReviewService({
    config: {
      engine, enabled: true, maxRounds, prAutoFix: false, prTestCommand: '', model: '',
      reviewModelSelection: selection,
    },
    forge,
    llm,
    stateRoot: path.join(root, `state-${name}`),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  if (remoteUrl) {
    service.prJobs.set(url, { prKey: url, remoteUrl, status: 'clean', autoFix: false, fixRounds: [] });
  }
  const checkFix = new CheckFixService(service, {
    forge,
    logger: { warn() {}, error() {} },
    pollMs: 12,
    graceMs: 60,
    waitTimeoutMs: 4000,
    checksCacheMs: 0,
    readLogs: readLogs || (async () => logFixture),
  });
  service.checkFix = checkFix;
  return { service, checkFix };
}

async function waitFor(checkFix, url, predicate, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let snap;
  while (Date.now() < deadline) {
    snap = await checkFix.get(url);
    if (snap && predicate(snap)) return snap;
    await delay(12);
  }
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(snap && { phase: snap.phase, pausedFrom: snap.pausedFrom, round: snap.round, commits: snap.commits?.length, reason: snap.reason, logs: snap.logs?.slice(-5) })}`);
}

try {
  // 1. DSH fix -> real commit + push -> new head checks pass -> terminal passed.
  {
    const repo = makeRepo('pass');
    const url = 'https://github.com/acme/demo/pull/301';
    const forge = makeForge(repo);
    const llm = makeLlm({ analyses: [codeAnalysis], fixes: [goodFix] });
    let logReads = 0;
    const { service, checkFix } = makeHarness('pass', { url, remoteUrl: repo.bare, forge, llm, readLogs: async () => { logReads += 1; return logFixture; } });
    const started = await checkFix.start(url);
    assert.equal(started.engine, 'dsh');
    assert.equal(started.round, 1);
    assert.equal(started.maxRounds, 3);
    assert.deepEqual(started.failedChecks.map((item) => item.name), ['regression']);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'passed', 'passed');
    assert.equal(final.running, false);
    assert.equal(final.reason, null);
    assert.equal(final.commits.length, 1);
    assert.match(final.commits[0].sha, /^[0-9a-f]{40}$/);
    assert.equal(final.commits[0].round, 1);
    assert.equal(final.targetHeadSha, final.commits[0].sha);
    assert.equal(final.headSha, final.commits[0].sha);
    assert.equal(final.analysis.category, 'code_defect');
    assert.equal(final.analysis.summary, codeAnalysis.summary);
    assert.equal(logReads, 1);
    assert.equal(forge.remoteHead(), final.targetHeadSha);
    assert.notEqual(forge.remoteHead(), repo.headSha);
    const fixedFile = git(repo.bare, ['show', 'refs/heads/fix/add:src/math.js']);
    assert.match(fixedFile, /return a \+ b;/);
    assert.doesNotMatch(fixedFile, /return a - b;/);
    assert.equal(llm.calls.filter((call) => call.kind === 'analysis').length, 1);
    assert.equal(llm.calls.filter((call) => call.kind === 'fix').length, 1);
    assert.ok(final.logs.some((line) => line.includes('新提交检查全部通过')));
    const status = await service.statusPr(url);
    assert.equal(status.checkFix.phase, 'passed');
    assert.equal(status.checkFix.targetHeadSha, final.targetHeadSha);
    pass('DSH analysis -> minimal edit -> commit/push -> new head passes -> checkFix exposed in PR status');
  }

  // 2. Permission / non-code failure must never edit, commit or push.
  {
    const repo = makeRepo('noncode');
    const url = 'https://github.com/acme/demo/pull/302';
    const forge = makeForge(repo);
    const nonCode = {
      category: 'non_code',
      summary: 'Actions 令牌缺少 checks:read 权限（HTTP 403），不属于代码缺陷。',
      failedChecks: ['regression'], evidence: ['HTTP 403 Resource not accessible'], actionable: false, suggestedFiles: [],
    };
    const llm = makeLlm({ analyses: [nonCode] });
    const { checkFix } = makeHarness('noncode', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'blocked', 'blocked');
    assert.equal(final.reason.code, 'non_code');
    assert.match(final.reason.message, /403/);
    assert.equal(final.commits.length, 0);
    assert.equal(forge.remoteHead(), repo.headSha);
    assert.equal(llm.calls.filter((call) => call.kind === 'fix').length, 0);
    assert.ok(final.logs.some((line) => line.includes('日志分析结论：non_code')));
    pass('non-code failure is reported as blocked with no edits, commits or pushes');
  }

  // 2b. Insufficient evidence is not a final refusal: a path mentioned in the
  // evidence is read and the coding agent still attempts a minimal repair.
  {
    const repo = makeRepo('uncertain-evidence');
    const url = 'https://github.com/acme/demo/pull/311';
    const forge = makeForge(repo);
    const uncertain = {
      category: 'insufficient_evidence',
      summary: '日志只显示断言失败，未直接给出源码位置。',
      failedChecks: ['regression'],
      evidence: ['not ok 27 - regression', 'AssertionError: expected 5 but got -1', 'at src/math.js:2:10'],
      actionable: false,
      suggestedFiles: [],
    };
    const llm = makeLlm({ analyses: [uncertain], fixes: [goodFix] });
    const { checkFix } = makeHarness('uncertain-evidence', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'passed', 'passed after uncertain analysis');
    assert.equal(final.analysis.category, 'insufficient_evidence');
    assert.equal(final.analysis.actionable, true);
    assert.ok(final.analysis.suggestedFiles.includes('src/math.js'));
    assert.equal(final.commits.length, 1);
    assert.match(git(repo.bare, ['show', 'refs/heads/fix/add:src/math.js']), /return a \+ b;/);
    assert.equal(llm.calls.filter((call) => call.kind === 'fix').length, 1);
    const fixCall = llm.calls.find((call) => call.kind === 'fix');
    const fixPrompt = fixCall.request.messages.map((message) => message.content.map((part) => part.text || '').join('')).join('\n');
    assert.match(fixPrompt, /src\/math\.js/);
    assert.match(fixPrompt, /return a - b;/);
    assert.ok(final.logs.some((line) => line.includes('日志证据不足，继续检查仓库并尝试修复')));
    pass('insufficient evidence still inspects an evidence path, attempts a fix and verifies the new head');
  }

  // 2c. When evidence names no file, check-fix falls back to the PR diff
  // instead of blocking before the model can inspect the repository.
  {
    const repo = makeRepo('uncertain-diff');
    const url = 'https://github.com/acme/demo/pull/312';
    const forge = makeForge(repo);
    const uncertain = {
      category: 'insufficient_evidence',
      summary: '日志被截断，只知道断言失败。',
      failedChecks: ['regression'],
      evidence: ['AssertionError: expected 5 but got -1'],
      actionable: false,
      suggestedFiles: [],
    };
    const llm = makeLlm({ analyses: [uncertain], fixes: [goodFix] });
    const { checkFix } = makeHarness('uncertain-diff', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'passed', 'passed after diff fallback');
    assert.equal(final.analysis.category, 'insufficient_evidence');
    assert.deepEqual(final.analysis.suggestedFiles, []);
    assert.equal(final.commits.length, 1);
    const fixCall = llm.calls.find((call) => call.kind === 'fix');
    const fixPrompt = fixCall.request.messages.map((message) => message.content.map((part) => part.text || '').join('')).join('\n');
    assert.match(fixPrompt, /--- CHANGED CODE \(PR diff\) ---/);
    assert.match(fixPrompt, /return a - b;/);
    pass('insufficient evidence with no file path uses the PR diff as repair context');
  }

  // 3. Pause while the model is editing: abort -> workspace discarded -> resume redoes this round -> passes.
  {
    const repo = makeRepo('pause-fix');
    const url = 'https://github.com/acme/demo/pull/303';
    const forge = makeForge(repo);
    let fixAttempt = 0;
    let firstStarted;
    const firstStartedPromise = new Promise((resolve) => { firstStarted = resolve; });
    const blockingFix = async (request) => {
      fixAttempt += 1;
      firstStarted();
      await delay(15000, request.signal);
      return goodFix;
    };
    const resumedFix = async (request) => {
      fixAttempt += 1;
      await delay(5, request.signal);
      return goodFix;
    };
    const llm = makeLlm({ analyses: [codeAnalysis], fixes: [blockingFix, resumedFix] });
    const { checkFix } = makeHarness('pause-fix', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    await firstStartedPromise;
    const running = await waitFor(checkFix, url, (snap) => snap.phase === 'fixing', 'fixing');
    assert.equal(running.commits.length, 0);
    const paused = await checkFix.pause(url);
    assert.equal(paused.phase, 'paused');
    assert.equal(paused.pausedFrom, 'fixing');
    assert.equal(paused.pausedAt !== null, true);
    assert.equal(paused.running, false);
    assert.equal(paused.commits.length, 0);
    assert.equal(forge.remoteHead(), repo.headSha);
    const pausedTask = checkFix.tasks.get(url);
    const workspace = pausedTask.workspaceDir;
    assert.ok(workspace, 'paused task should keep its isolated workspace path');
    assert.equal(git(workspace, ['status', '--porcelain']), '');
    assert.equal(git(workspace, ['rev-parse', 'HEAD']), repo.headSha);
    assert.ok(paused.logs.some((line) => line.includes('用户暂停检查修复')));
    const resumed = await checkFix.resume(url);
    assert.equal(resumed.phase, 'fixing');
    assert.equal(resumed.round, 1);
    assert.equal(resumed.analysis.category, 'code_defect');
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'passed', 'passed after resume');
    assert.equal(fixAttempt, 2, 'resume must redo the interrupted round with a fresh model call');
    assert.equal(final.round, 1);
    assert.equal(final.commits.length, 1);
    assert.equal(forge.remoteHead(), final.commits[0].sha);
    assert.ok(final.logs.some((line) => line.includes('从第 1 轮修复起点重做本轮修复')));
    pass('pause during fixing aborts and discards dirty workspace; resume redoes only the current round once');
  }

  // 4. Pause while waiting for CI: resume only keeps waiting; no second model call, commit or push.
  {
    const repo = makeRepo('pause-wait');
    const url = 'https://github.com/acme/demo/pull/304';
    const forge = makeForge(repo, { afterPush: 'pending' });
    const llm = makeLlm({ analyses: [codeAnalysis], fixes: [goodFix] });
    const { checkFix } = makeHarness('pause-wait', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    const waiting = await waitFor(checkFix, url, (snap) => snap.phase === 'waiting', 'waiting');
    const pushedSha = waiting.targetHeadSha;
    assert.equal(waiting.commits.length, 1);
    assert.equal(forge.remoteHead(), pushedSha);
    const paused = await checkFix.pause(url);
    assert.equal(paused.phase, 'paused');
    assert.equal(paused.pausedFrom, 'waiting');
    assert.equal(paused.commits.length, 1);
    assert.ok(paused.logs.some((line) => line.includes('用户暂停检查修复')));
    forge.state.afterPush = 'success';
    const resumed = await checkFix.resume(url);
    assert.equal(resumed.phase, 'waiting');
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'passed', 'passed after waiting resume');
    assert.equal(llm.calls.filter((call) => call.kind === 'analysis').length, 1);
    assert.equal(llm.calls.filter((call) => call.kind === 'fix').length, 1);
    assert.equal(final.commits.length, 1);
    assert.equal(final.targetHeadSha, pushedSha);
    assert.equal(forge.remoteHead(), pushedSha);
    assert.ok(final.logs.some((line) => line.includes('继续等待提交')));
    pass('pause while waiting for CI -> resume only polls existing pushed head, without repeating model, commit or push');
  }

  // 5. Stop while the model is editing: local changes are discarded, remote untouched.
  {
    const repo = makeRepo('stop');
    const url = 'https://github.com/acme/demo/pull/305';
    const forge = makeForge(repo);
    let started;
    const startedPromise = new Promise((resolve) => { started = resolve; });
    const blockingFix = async (request) => {
      started();
      await delay(15000, request.signal);
      return goodFix;
    };
    const llm = makeLlm({ analyses: [codeAnalysis], fixes: [blockingFix] });
    const { checkFix } = makeHarness('stop', { url, remoteUrl: repo.bare, forge, llm });
    await checkFix.start(url);
    await startedPromise;
    await waitFor(checkFix, url, (snap) => snap.phase === 'fixing', 'fixing');
    const stopped = await checkFix.stop(url);
    assert.equal(stopped.phase, 'stopped');
    assert.equal(stopped.reason.code, 'user_stopped');
    assert.equal(stopped.commits.length, 0);
    assert.equal(forge.remoteHead(), repo.headSha);
    const stoppedTask = checkFix.tasks.get(url);
    const workspace = stoppedTask.workspaceDir;
    assert.ok(workspace, 'stopped task should keep its isolated workspace path');
    assert.equal(git(workspace, ['status', '--porcelain']), '');
    assert.equal(git(workspace, ['rev-parse', 'HEAD']), repo.headSha);
    assert.ok(stopped.logs.some((line) => line.includes('已终止检查修复')));
    pass('stop during fixing discards unpushed workspace changes and leaves remote branch untouched');
  }

  // 6. Budget exhaustion: two fixes, two pushes, then exhausted without a third model call.
  {
    const repo = makeRepo('exhausted');
    const url = 'https://github.com/acme/demo/pull/306';
    const forge = makeForge(repo, { afterPush: 'failure' });
    const secondFix = {
      summary: '第二轮仅补充说明注释',
      edits: [{ file: 'src/math.js', oldText: '  return a + b;', newText: '  return a + b; // attempt 2' }],
    };
    const thirdFix = {
      summary: '第三轮不应被调用',
      edits: [{ file: 'src/math.js', oldText: '  return a + b; // attempt 2', newText: '  return a + b; // attempt 3' }],
    };
    const llm = makeLlm({ analyses: [codeAnalysis, codeAnalysis, codeAnalysis], fixes: [goodFix, secondFix, thirdFix] });
    const { checkFix } = makeHarness('exhausted', { url, remoteUrl: repo.bare, forge, llm, maxRounds: 2 });
    await checkFix.start(url);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'exhausted', 'exhausted');
    assert.equal(final.reason.code, 'max_rounds');
    assert.equal(final.maxRounds, 2);
    assert.equal(final.round, 2);
    assert.equal(final.commits.length, 2);
    assert.deepEqual(final.commits.map((item) => item.round), [1, 2]);
    assert.equal(llm.calls.filter((call) => call.kind === 'analysis').length, 2);
    assert.equal(llm.calls.filter((call) => call.kind === 'fix').length, 2);
    assert.equal(forge.remoteHead(), final.commits[1].sha);
    assert.match(git(repo.bare, ['show', 'refs/heads/fix/add:src/math.js']), /attempt 2/);
    assert.ok(final.logs.some((line) => line.includes('达到最大修复轮次（2）')));
    pass('maxRounds exhaustion stops after exactly N fix rounds and N pushes');
  }

  // 7. Log read permission failure stops before any model call and reports actionable manual handling.
  {
    const repo = makeRepo('logs');
    const url = 'https://github.com/acme/demo/pull/307';
    const forge = makeForge(repo);
    const llm = makeLlm({ analyses: [], fixes: [] });
    const denied = { ok: false, code: 'permission', message: '读取失败日志权限不足（需要仓库 Actions/Checks 读取权限）。' };
    const { checkFix } = makeHarness('logs', { url, remoteUrl: repo.bare, forge, llm, readLogs: async () => denied });
    await checkFix.start(url);
    const final = await waitFor(checkFix, url, (snap) => snap.phase === 'blocked', 'blocked logs');
    assert.equal(final.reason.code, 'non_code');
    assert.match(final.reason.message, /权限不足/);
    assert.equal(final.commits.length, 0);
    assert.equal(llm.calls.length, 0);
    assert.equal(forge.remoteHead(), repo.headSha);
    pass('log read permission failure is blocked before model calls, with no edits or pushes');
  }

  // 8. Codex check-fix analysis with a large CI log must send the prompt via stdin.
  // Regression: previously the prompt became a command-line argument and Windows
  // spawn failed with ENAMETOOLONG before the analysis model could run.
  if (process.platform === 'win32') {
    const repo = makeRepo('codex-large-log');
    const url = 'https://github.com/acme/demo/pull/308';
    const forge = makeForge(repo);
    const fakeDir = path.join(root, 'fake-codex-check-fix');
    await fs.mkdir(fakeDir, { recursive: true });
    const capture = path.join(fakeDir, 'capture.txt');
    const stdinFile = path.join(fakeDir, 'stdin.txt');
    const source = path.join(fakeDir, 'fake-codex.cs');
    const exe = path.join(fakeDir, 'codex.exe');
    const csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
    await fs.writeFile(source, [
      'using System;',
      'using System.IO;',
      'using System.Text;',
      'class Program {',
      '  static int Main(string[] args) {',
      '    string input = Console.In.ReadToEnd();',
      '    File.WriteAllLines(Environment.GetEnvironmentVariable("FAKE_CODEX_CAPTURE"), args, new UTF8Encoding(false));',
      '    File.WriteAllText(Environment.GetEnvironmentVariable("FAKE_CODEX_STDIN"), input, new UTF8Encoding(false));',
      '    int index = Array.IndexOf(args, "-o");',
      '    if (index >= 0 && index + 1 < args.Length) {',
      '      File.WriteAllText(args[index + 1], "{\\"category\\":\\"non_code\\",\\"summary\\":\\"large log analyzed via stdin\\",\\"failedChecks\\":[\\"regression\\"],\\"evidence\\":[\\"LARGE_LOG_SENTINEL\\"],\\"actionable\\":false,\\"suggestedFiles\\":[]}", new UTF8Encoding(false));',
      '    }',
      '    Console.Out.Write("fake codex check analysis\\n");',
      '    return 0;',
      '  }',
      '}',
      '',
    ].join('\n'), 'utf8');
    execFileSync(csc, ['/nologo', `/out:${exe}`, source], { encoding: 'utf8', windowsHide: true });
    process.env.FAKE_CODEX_CAPTURE = capture;
    process.env.FAKE_CODEX_STDIN = stdinFile;
    try {
      const largeLog = {
        ok: true,
        jobs: [{
          checkName: 'regression',
          jobUrl: 'https://github.com/acme/demo/actions/runs/101/job/202',
          excerpt: `LARGE_LOG_SENTINEL\n${'E'.repeat(40000)}`,
          truncated: false,
        }],
        truncated: false,
      };
      const llm = makeLlm({ analyses: [], fixes: [] });
      const { service, checkFix } = makeHarness('codex-large-log', {
        url, remoteUrl: repo.bare, forge, llm, engine: 'codex', readLogs: async () => largeLog,
      });
      service.resolveCodexExecutable = async () => exe;
      await checkFix.start(url);
      const final = await waitFor(checkFix, url, (snap) => snap.phase === 'blocked', 'blocked after codex analysis');
      assert.equal(final.reason.code, 'non_code');
      assert.match(final.reason.message, /large log analyzed via stdin/);
      assert.equal(final.analysis.summary, 'large log analyzed via stdin');
      assert.equal(llm.calls.length, 0);
      assert.equal(final.commits.length, 0);
      assert.equal(forge.remoteHead(), repo.headSha);
      const args = (await fs.readFile(capture, 'utf8')).trim().split(/\r?\n/);
      const stdin = await fs.readFile(stdinFile, 'utf8');
      assert.equal(args[0], 'exec');
      assert.ok(args.includes('--output-schema'));
      assert.ok(!args.some((arg) => arg.includes('LARGE_LOG_SENTINEL')));
      assert.ok(!args.some((arg) => arg.includes('E'.repeat(1000))));
      assert.ok(stdin.includes('LARGE_LOG_SENTINEL'));
      assert.ok(stdin.length > 32767);
      pass('Codex check-fix analysis sends large failure logs over stdin without ENAMETOOLONG');
    } finally {
      delete process.env.FAKE_CODEX_CAPTURE;
      delete process.env.FAKE_CODEX_STDIN;
    }
  }

  console.log(`CHECK_FIX_TESTS_PASSED ${passed}`);
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}
