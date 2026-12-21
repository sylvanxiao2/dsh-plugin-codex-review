import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-pr-pause-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS PR pause/resume ${name}${details ? `: ${details}` : ''}`);
}

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function abortError() {
  return Object.assign(new Error('aborted'), { name: 'AbortError' });
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(abortError());
    }, { once: true });
  });
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => reject(abortError());
    signal?.addEventListener('abort', onAbort, { once: true });
    promise.then((value) => {
      signal?.removeEventListener('abort', onAbort);
      resolve(value);
    }, reject);
  });
}

function makeGate() {
  let release;
  const promise = new Promise((resolve) => { release = resolve; });
  return { promise, release };
}

async function waitFor(predicate, label, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await delay(5);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** Create a seed repository, a bare remote, and a PR branch `fix/add` with a real bug. */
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

function makeForge(repo) {
  const state = { headSha: repo.headSha, submissions: [] };
  return {
    state,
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
      // Like a real forge, report the branch head currently on the remote (including pushed fixes).
      let currentHead = state.headSha;
      try { currentHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/add']); } catch { /* fall back to seed */ }
      return {
        headSha: currentHead,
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
    },
    async diff() { return PR_DIFF; },
    async readDescription() { return { body: 'This PR adds an add helper.' }; },
    async submitReview(ref, request) {
      state.submissions.push({ ref, request });
      return { ok: true, url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-2001` };
    },
  };
}

const issue = {
  severity: 'high',
  title: 'add 返回差值',
  file: 'src/math.js',
  line: 2,
  description: 'add(2, 3) 返回 -1 而不是 5。',
  suggestion: '改回 a + b。',
};
const issueReview = { verdict: 'issues', summary: 'add 的实现存在阻塞缺陷', findings: [issue] };
const cleanReview = { verdict: 'clean', summary: '修复已通过复审，add 现在返回正确的和。', findings: [] };
const goodFix = {
  summary: '把减法改回加法',
  edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a + b;' }],
};

function makeLlm({ reviews, fixes = [], gates = {} }) {
  const calls = [];
  const reviewQueue = [...reviews];
  const fixQueue = [...fixes];
  const counters = { review: 0, fix: 0 };
  return {
    calls,
    reviewCalls: () => calls.filter((item) => item.kind === 'review').length,
    fixCalls: () => calls.filter((item) => item.kind === 'fix').length,
    stream(request) {
      const system = String(request.system || '');
      const kind = system.includes('fixing blocking code review findings') ? 'fix' : 'review';
      const index = counters[kind]++;
      const entry = { kind, index, request, aborted: false, completed: false };
      calls.push(entry);
      const gate = Array.isArray(gates[kind]) ? gates[kind][index] : undefined;
      return (async function* () {
        try {
          if (gate) await abortable(gate, request.signal);
          else await delay(15, request.signal);
          if (request.signal?.aborted) throw abortError();
        } catch (error) {
          entry.aborted = true;
          throw error;
        }
        const queue = kind === 'fix' ? fixQueue : reviewQueue;
        if (queue.length === 0) throw new Error(`fake LLM: unexpected ${kind} call`);
        const payload = queue.shift();
        entry.completed = true;
        const text = JSON.stringify(payload);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

function makeService(name, { forge, llm, stateRoot }) {
  const service = new ReviewService({
    // Automatic fixing is opt-in in production; these scenarios explicitly enable it.
    config: { engine: 'auto', prAutoFix: true },
    forge,
    llm,
    stateRoot: stateRoot || path.join(root, `state-${name}`),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  return service;
}

async function waitTerminal(service, url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await service.statusPr(url);
    if (snapshot && snapshot.status !== 'running' && !snapshot.commenting
      && !['none', 'pending'].includes(snapshot.commentStatus)) return snapshot;
    await delay(20);
  }
  throw new Error(`Timed out waiting for terminal PR review: ${JSON.stringify(snapshot && {
    status: snapshot.status, phase: snapshot.phase, message: snapshot.message, error: snapshot.error,
    commentStatus: snapshot.commentStatus, commenting: snapshot.commenting,
  })}`);
}

try {
  // 1. Pause while the review model is streaming. The aborted call is not saved as a review result.
  {
    const repo = makeRepo('pause-review');
    const url = 'https://github.com/acme/demo/pull/201';
    const forge = makeForge(repo);
    const reviewGate = makeGate();
    const llm = makeLlm({ reviews: [cleanReview], gates: { review: [reviewGate.promise] } });
    const service = makeService('pause-review', { forge, llm });
    const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await waitFor(() => llm.calls.some((call) => call.kind === 'review' && call.index === 0), 'first review call');
    const running = await service.statusPr(url);
    assert.equal(running.status, 'running');
    assert.equal(running.phase, 'reviewing');

    const paused = await service.pausePr(url);
    assert.equal(paused.status, 'paused');
    assert.equal(paused.pausedPhase, 'reviewing');
    assert.equal(paused.pausing, undefined);
    assert.equal(paused.round, 0);
    assert.equal(paused.reviewRounds.length, 0);
    assert.equal(paused.fixRounds.length, 0);
    assert.equal(llm.calls[0].aborted, true);
    assert.equal(llm.calls[0].completed, false);
    const job = service.prJobs.get(url);
    assert.equal(job.pauseRequested, false);
    assert.equal(job.cancelRequested, false);
    assert.equal(job.promise, null);

    const [firstResume, secondResume] = await Promise.all([service.resumePr(url), service.resumePr(url)]);
    assert.equal(firstResume.jobId, started.jobId);
    assert.equal(secondResume.jobId, started.jobId);
    assert.equal(firstResume.status, 'running');
    const final = await waitTerminal(service, url);
    assert.equal(final.status, 'clean', JSON.stringify({
      message: final.message, error: final.error, round: final.round,
      logs: final.logs.slice(-12),
      reviewRounds: final.reviewRounds.map((item) => item.round),
      fixRounds: final.fixRounds.map((item) => ({ round: item.round, pushed: item.pushed })),
      calls: llm.calls.map((call) => ({ kind: call.kind, index: call.index, completed: call.completed, aborted: call.aborted })),
    }, null, 2));
    assert.equal(final.jobId, started.jobId);
    assert.equal(final.reviewRounds.length, 1);
    assert.equal(llm.reviewCalls(), 2, 'aborted review + one resumed review');
    assert.equal(llm.fixCalls(), 0);
    assert.equal(forge.state.submissions.length, 1);
    await assert.rejects(() => service.pausePr(url), /当前没有正在运行的 PR 审查/);
    pass('pause during review', 'aborted model call discarded; resume completed clean');
  }

  // 2. Pause during fix. Resume from a reloaded service keeps the saved review, resets partial edits,
  //    applies the fix once, pushes it, and performs only the post-fix re-review.
  {
    const name = 'pause-fix';
    const repo = makeRepo(name);
    const url = 'https://github.com/acme/demo/pull/202';
    const forge = makeForge(repo);
    const fixGate = makeGate();
    const llm = makeLlm({
      reviews: [issueReview, cleanReview],
      fixes: [goodFix],
      gates: { fix: [fixGate.promise] },
    });
    const stateRoot = path.join(root, `state-${name}`);
    const service = makeService(name, { forge, llm, stateRoot });
    const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await waitFor(() => llm.calls.some((call) => call.kind === 'fix' && call.index === 0), 'first fix call');
    const job = service.prJobs.get(url);
    assert.equal(job.phase, 'fixing');
    assert.equal(job.round, 1);

    const paused = await service.pausePr(url);
    assert.equal(paused.status, 'paused');
    assert.equal(paused.pausedPhase, 'fixing');
    assert.equal(paused.jobId, started.jobId);
    assert.equal(paused.round, 1);
    assert.equal(paused.reviewRounds.length, 1, 'completed review is kept');
    // 新时间线保留「第 1 轮修复已开始但被暂停」的记录：它不是完成，也不是推送失败。
    assert.equal(paused.fixRounds.length, 1);
    assert.equal(paused.fixRounds[0].status, 'paused');
    assert.equal(paused.fixRounds[0].pushed, false);
    assert.equal(paused.fixRounds[0].commitSha, null);
    assert.equal(paused.issues.find((issue) => issue.no === 1).status, 'fixing');
    assert.equal(paused.commits.length, 0);
    assert.equal(llm.calls.find((call) => call.kind === 'fix' && call.index === 0).aborted, true);
    assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha, 'no partial push');

    // Simulate files left dirty by an interrupted model/test command.
    await fs.writeFile(path.join(job.workspaceDir, 'src', 'math.js'), 'export function add(a, b) {\n  return 999;\n}\n', 'utf8');
    await fs.writeFile(path.join(job.workspaceDir, 'partial.tmp'), 'leftover', 'utf8');

    const reloadedService = makeService(name, { forge, llm, stateRoot });
    const reloaded = await reloadedService.statusPr(url);
    assert.equal(reloaded.status, 'paused');
    assert.equal(reloaded.jobId, started.jobId);
    const resumed = await reloadedService.resumePr(url);
    assert.equal(resumed.status, 'running');
    assert.equal(resumed.jobId, started.jobId);

    const final = await waitTerminal(reloadedService, url);
    assert.equal(final.status, 'clean', JSON.stringify({ message: final.message, error: final.error, phase: final.phase, fixRounds: final.fixRounds, logs: final.logs.slice(-12), events: (final.logEvents || []).slice(-12) }, null, 2));
    assert.equal(final.reviewRounds.length, 2);
    assert.equal(final.fixRounds.length, 1);
    assert.equal(final.fixRounds[0].pushed, true);
    assert.equal(final.commits.length, 1);
    assert.equal(llm.reviewCalls(), 2, 'saved round-0 review reused; only post-fix re-review is new');
    assert.equal(llm.fixCalls(), 2, 'aborted fix + one successful resumed fix');
    assert.equal(forge.state.submissions.length, 1);
    const remoteHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/add']);
    assert.notEqual(remoteHead, repo.headSha);
    assert.equal(remoteHead, final.fixRounds[0].commitSha);
    assert.equal(remoteHead, final.pr.headSha);
    assert.match(git(repo.bare, ['show', 'refs/heads/fix/add:src/math.js']), /return a \+ b;/);
    assert.equal(git(repo.bare, ['ls-tree', '-r', '--name-only', 'refs/heads/fix/add']).includes('partial.tmp'), false);
    pass('pause during fix', 'persisted checkpoint reused; dirty workspace reset; single fix pushed');
  }

  // 3. A pause arriving during push is a safe boundary: the push completes, then the job pauses.
  //    Resuming must re-review the pushed head rather than replay the old review.
  {
    const name = 'pause-push';
    const repo = makeRepo(name);
    const url = 'https://github.com/acme/demo/pull/203';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [issueReview, cleanReview], fixes: [goodFix] });
    const service = makeService(name, { forge, llm });
    const originalPush = service.pushPrFix.bind(service);
    const pushGate = makeGate();
    let pushStartedResolve;
    const pushStarted = new Promise((resolve) => { pushStartedResolve = resolve; });
    let pushCalls = 0;
    service.pushPrFix = async (job) => {
      pushCalls += 1;
      pushStartedResolve();
      await pushGate.promise;
      return originalPush(job);
    };

    await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await pushStarted;
    const beforePause = await service.statusPr(url);
    assert.equal(beforePause.status, 'running');
    assert.equal(beforePause.phase, 'pushing');
    assert.equal(beforePause.fixRounds.length, 1);
    assert.equal(beforePause.fixRounds[0].pushed, false);

    const pausePromise = service.pausePr(url);
    const pausing = await service.statusPr(url);
    assert.equal(pausing.status, 'running');
    assert.equal(pausing.pausing, true);
    assert.equal(pausing.phase, 'pushing');
    assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha, 'push is still finishing');
    pushGate.release();
    const paused = await pausePromise;
    assert.equal(paused.status, 'paused');
    assert.equal(paused.pausedPhase, 'pushing');
    assert.equal(paused.fixRounds.length, 1);
    assert.equal(paused.fixRounds[0].pushed, true);
    assert.equal(paused.round, 1);
    const pushedHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/add']);
    assert.equal(pushedHead, paused.pr.headSha);
    assert.equal(pushedHead, paused.fixRounds[0].commitSha);
    assert.notEqual(pushedHead, repo.headSha);
    assert.equal(pushCalls, 1);

    const resumed = await service.resumePr(url);
    assert.equal(resumed.status, 'running');
    const final = await waitTerminal(service, url);
    assert.equal(final.status, 'clean', JSON.stringify({
      message: final.message, error: final.error, round: final.round,
      logs: final.logs.slice(-12),
      reviewRounds: final.reviewRounds.map((item) => item.round),
      fixRounds: final.fixRounds.map((item) => ({ round: item.round, pushed: item.pushed })),
      calls: llm.calls.map((call) => ({ kind: call.kind, index: call.index, completed: call.completed, aborted: call.aborted })),
    }, null, 2));
    assert.equal(final.fixRounds.length, 1);
    assert.equal(final.commits.length, 1);
    assert.equal(final.reviewRounds.length, 2);
    assert.equal(final.pr.headSha, pushedHead);
    assert.equal(llm.reviewCalls(), 2, 'initial review + fresh review of the pushed head');
    assert.equal(llm.fixCalls(), 1, 'fix is not repeated');
    assert.equal(pushCalls, 1, 'push is not repeated');
    pass('pause during push', 'push finished at safe boundary; resume only re-reviewed');
  }

  // 4. Stopping a paused job is terminal; stopping a running job aborts it without entering paused.
  {
    const name = 'cancel-paused';
    const repo = makeRepo(name);
    const url = 'https://github.com/acme/demo/pull/204';
    const forge = makeForge(repo);
    const reviewGate = makeGate();
    const llm = makeLlm({ reviews: [cleanReview], gates: { review: [reviewGate.promise] } });
    const service = makeService(name, { forge, llm });
    await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await waitFor(() => llm.calls.some((call) => call.kind === 'review' && call.index === 0), 'review call for cancel');
    const paused = await service.pausePr(url);
    assert.equal(paused.status, 'paused');
    const cancelled = await service.cancelPr(url);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.phase, 'done');
    assert.equal(cancelled.pausing, undefined);
    assert.ok(cancelled.finishedAt);
    await assert.rejects(() => service.resumePr(url), /只有已暂停或已中断的 PR 审查可以继续/);
    await assert.rejects(() => service.pausePr(url), /当前没有正在运行的 PR 审查/);
    const again = await service.cancelPr(url);
    assert.equal(again.status, 'cancelled');
    assert.equal(llm.reviewCalls(), 1, 'cancelled review is not resumed');
    pass('stop paused review', 'paused -> cancelled is terminal and cannot resume');
  }
  {
    const name = 'cancel-running';
    const repo = makeRepo(name);
    const url = 'https://github.com/acme/demo/pull/205';
    const forge = makeForge(repo);
    const reviewGate = makeGate();
    const llm = makeLlm({ reviews: [cleanReview], gates: { review: [reviewGate.promise] } });
    const service = makeService(name, { forge, llm });
    await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await waitFor(() => llm.calls.some((call) => call.kind === 'review' && call.index === 0), 'review call for running cancel');
    const cancelled = await service.cancelPr(url);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.phase, 'done');
    assert.equal(cancelled.pausing, undefined);
    assert.ok(cancelled.finishedAt);
    assert.equal(llm.calls[0].aborted, true);
    await assert.rejects(() => service.resumePr(url), /只有已暂停或已中断的 PR 审查可以继续/);
    assert.equal(llm.reviewCalls(), 1);
    pass('stop running review', 'aborted model call ended as cancelled, not paused');
  }

  // 5. A persisted running job (app restart/crash) loads as interrupted and can resume from its checkpoint.
  {
    const name = 'interrupted';
    const repo = makeRepo(name);
    const url = 'https://github.com/acme/demo/pull/206';
    const forge = makeForge(repo);
    const reviewGate = makeGate();
    const llm = makeLlm({ reviews: [cleanReview], gates: { review: [reviewGate.promise] } });
    const stateRoot = path.join(root, `state-${name}`);
    const service = makeService(name, { forge, llm, stateRoot });
    const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
    await waitFor(() => llm.calls.some((call) => call.kind === 'review' && call.index === 0), 'review call before simulated crash');
    const paused = await service.pausePr(url);
    assert.equal(paused.status, 'paused');

    const stateFile = path.join(service.prStateDir(url), 'state.json');
    const saved = JSON.parse(await fs.readFile(stateFile, 'utf8'));
    saved.status = 'running';
    saved.phase = 'reviewing';
    saved.pausing = true;
    saved.finishedAt = null;
    await fs.writeFile(stateFile, JSON.stringify(saved, null, 2), 'utf8');

    const restarted = makeService(name, { forge, llm, stateRoot });
    const interrupted = await restarted.statusPr(url);
    assert.equal(interrupted.status, 'interrupted');
    assert.equal(interrupted.jobId, started.jobId);
    assert.equal(interrupted.phase, 'done');
    assert.equal(interrupted.pausedPhase, 'reviewing');
    assert.equal(interrupted.pausing, undefined);
    assert.match(interrupted.message, /上一次 PR 审查进程已中断/);
    await assert.rejects(() => restarted.pausePr(url), /当前没有正在运行的 PR 审查/);

    const resumed = await restarted.resumePr(url);
    assert.equal(resumed.status, 'running');
    const final = await waitTerminal(restarted, url);
    assert.equal(final.status, 'clean');
    assert.equal(final.jobId, started.jobId);
    assert.equal(final.reviewRounds.length, 1);
    assert.equal(llm.reviewCalls(), 2, 'aborted review + review after restart');
    pass('interrupted job resume', 'persisted running job hydrates as interrupted and resumes clean');
  }

  console.log(`All PR pause/resume tests passed (${passed} scenarios).`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
