import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-manual-retry-push-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS manual advisory retry-push ${name}${details ? `: ${details}` : ''}`);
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
  mkdirSync(path.join(seed, 'src'), { recursive: true });
  writeFileSync(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'chore: initial commit']);
  const baseSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['checkout', '-b', 'fix/math']);
  writeFileSync(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n', 'utf8');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'fix: change add helper']);
  const headSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['push', 'origin', 'main', 'fix/math']);
  git(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return { seed, bare, baseSha, headSha };
}

const PR_DIFF = [
  'diff --git a/src/math.js b/src/math.js',
  'index 1111111..2222222 100644',
  '--- a/src/math.js',
  '+++ b/src/math.js',
  '@@ -1,3 +1,3 @@',
  ' export function add(a, b) {',
  '-  return a + b;',
  '+  return a - b;',
  ' }',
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
    async fetchChecks() {
      return {
        headSha: state.headSha,
        title: 'fix: add helper',
        url: 'https://github.com/acme/demo/pull/400',
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/math',
        baseBranch: 'main',
        baseSha: repo.baseSha,
        additions: 1,
        deletions: 1,
      };
    },
    async diff() { return PR_DIFF; },
    async readDescription() { return { body: 'This PR changes the add helper.' }; },
    async submitReview(ref, request) {
      state.submissions.push({ ref, request });
      return { ok: true, url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-${1000 + state.submissions.length}` };
    },
  };
}

const advisory = {
  severity: 'medium',
  title: 'subtract 参数命名不清',
  file: 'src/math.js',
  line: 1,
  description: '参数 a、b 命名过于笼统，难以看出含义。',
  suggestion: '把参数改名为 left 与 right。',
};
const advisoryReview = { verdict: 'clean', summary: '未发现阻塞问题，但有 1 条非阻塞建议。', findings: [advisory] };
const cleanReview = { verdict: 'clean', summary: '复审通过，建议已解决。', findings: [] };
const stillReview = { verdict: 'clean', summary: '复审通过，仍报告 1 条建议。', findings: [advisory] };
const advisoryFix = {
  summary: '把参数改名为 left 与 right',
  edits: [{ file: 'src/math.js', oldText: 'export function add(a, b) {', newText: 'export function add(left, right) {' }],
};

function makeLlm({ reviews, fixes = [] }) {
  const calls = [];
  const reviewQueue = [...reviews];
  const fixQueue = [...fixes];
  return {
    calls,
    reviewCalls: () => calls.filter((item) => item.kind === 'review').length,
    fixCalls: () => calls.filter((item) => item.kind === 'fix').length,
    stream(request) {
      return (async function* () {
        await delay(10, request.signal);
        const system = String(request.system || '');
        let payload;
        if (system.includes('fixing blocking code review findings')) {
          if (fixQueue.length === 0) throw new Error('fake LLM: unexpected fix call');
          payload = fixQueue.shift();
          calls.push({ kind: 'fix', request });
        } else {
          if (reviewQueue.length === 0) throw new Error('fake LLM: unexpected review call');
          payload = reviewQueue.shift();
          calls.push({ kind: 'review', request });
        }
        const text = JSON.stringify(payload);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

function makeService(name, { forge, llm, config = {} }) {
  const service = new ReviewService({
    config: { engine: 'auto', autoFix: true, prAutoFix: true, ...config },
    forge,
    llm,
    stateRoot: path.join(root, `state-${name}`),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  return service;
}

async function waitTerminal(service, url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await service.statusPr(url, { waitSeconds: 1 });
    if (snapshot && snapshot.status !== 'running' && !snapshot.commenting
      && !['none', 'pending'].includes(snapshot.commentStatus)) return snapshot;
    await delay(20);
  }
  throw new Error(`Timed out waiting for terminal PR status: ${JSON.stringify(snapshot && { status: snapshot.status, phase: snapshot.phase, message: snapshot.message, error: snapshot.error, commentStatus: snapshot.commentStatus })}`);
}

/** Produce a real manual-advisory push_failed checkpoint on a clean review. */
async function startManualPushFailure(name, { reviews = [advisoryReview, cleanReview], config = {} } = {}) {
  const repo = makeRepo(name);
  const forge = makeForge(repo);
  const llm = makeLlm({ reviews, fixes: [advisoryFix] });
  const service = makeService(name, { forge, llm, config });
  const url = `https://github.com/acme/demo/pull/${400 + passed}`;
  await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
  const before = await waitTerminal(service, url);
  assert.equal(before.status, 'clean');
  assert.equal(before.issues.length, 1);
  assert.equal(before.issues[0].status, 'advisory');
  const originalPush = service.pushPrFix.bind(service);
  let failNextPush = true;
  service.pushPrFix = async (job) => {
    if (failNextPush) {
      failNextPush = false;
      throw new Error("Git push 失败：fatal: unable to access 'https://github.com/acme/demo.git/': Recv failure: Connection was aborted");
    }
    return originalPush(job);
  };
  const started = await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
  assert.equal(started.status, 'running');
  const failed = await waitTerminal(service, url);
  assert.equal(failed.status, 'clean', 'manual advisory push failure must keep the review clean');
  assert.equal(failed.fixRounds.length, 1);
  assert.equal(failed.fixRounds[0].mode, 'manual_advisory');
  assert.equal(failed.fixRounds[0].status, 'push_failed');
  assert.equal(failed.fixRounds[0].pushed, false);
  assert.equal(failed.reviewRounds.length, 1);
  assert.equal(failed.issues[0].status, 'advisory', 'the advisory must stay non-blocking');
  assert.equal(failed.issues[0].reason, 'manual_push_failed');
  assert.match(failed.fixRounds[0].commitSha, /^[0-9a-f]{40}$/);
  assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/math']), repo.headSha, 'failed push must not move the remote');
  assert.equal(git(failed.workspaceDir, ['rev-parse', 'HEAD']), failed.fixRounds[0].commitSha, 'local fix commit must be preserved');
  return { repo, forge, llm, service, url, before, failed, localSha: failed.fixRounds[0].commitSha };
}

try {
  // 1. clean + manual_advisory/push_failed → 重新推送成功 → 只做单轮复审，不进入自动修复循环。
  {
    const ctx = await startManualPushFailure('success');
    try {
      const retried = await ctx.service.retryPushPr(ctx.url);
      assert.equal(retried.status, 'running');
      assert.equal(retried.retryingPush, true);
      const final = await waitTerminal(ctx.service, ctx.url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.retryingPush !== true, true, 'retryingPush badge must clear after success');
      assert.equal(final.jobId, ctx.before.jobId);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].commitSha, ctx.localSha);
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.issues[0].lastFixMode, 'manual_advisory');
      assert.equal(final.reviewRounds.length, 2, 'only one re-review after manual advisory retry push');
      assert.equal(ctx.llm.reviewCalls(), 2);
      assert.equal(ctx.llm.fixCalls(), 1, 'retry push must not trigger another model fix');
      assert.equal(git(ctx.repo.bare, ['rev-parse', 'refs/heads/fix/math']), ctx.localSha);
      assert.match(git(ctx.repo.bare, ['show', 'fix/math:src/math.js']), /function add\(left, right\)/);
      assert.equal(final.commentStatus, 'published');
      assert.match(final.logEvents.map((ev) => ev.text || '').join('\n'), /重新推送成功/);
      pass('manual advisory push failure retries without a new review and resolves after one re-review', JSON.stringify({ commit: ctx.localSha.slice(0, 7) }));
    } finally {
      await ctx.service.dispose?.();
    }
  }

  // 2. 重新推送再次失败 → 仍是 clean/advisory 且检查点保留，可再次重试直到成功。
  {
    const ctx = await startManualPushFailure('second-failure', { reviews: [advisoryReview, cleanReview] });
    try {
      const originalRunPrGit = ctx.service.runPrGit.bind(ctx.service);
      let failRetryPush = true;
      ctx.service.runPrGit = async (job, args, options) => {
        if (failRetryPush && Array.isArray(args) && args[0] === 'push') {
          failRetryPush = false;
          throw new Error('git push: connection reset by peer');
        }
        return originalRunPrGit(job, args, options);
      };
      await ctx.service.retryPushPr(ctx.url);
      const again = await waitTerminal(ctx.service, ctx.url);
      assert.equal(again.status, 'clean', 'failed manual retry push must keep the review clean');
      assert.equal(again.fixRounds.length, 1);
      assert.equal(again.fixRounds[0].status, 'push_failed');
      assert.equal(again.fixRounds[0].commitSha, ctx.localSha);
      assert.equal(again.issues[0].status, 'advisory');
      assert.equal(again.issues[0].reason, 'manual_push_failed');
      assert.equal(git(ctx.repo.bare, ['rev-parse', 'refs/heads/fix/math']), ctx.repo.headSha);
      assert.equal(git(again.workspaceDir, ['rev-parse', 'HEAD']), ctx.localSha);
      assert.equal(ctx.llm.reviewCalls(), 1, 'failed retry push must not call the review model');
      assert.equal(ctx.llm.fixCalls(), 1);

      await ctx.service.retryPushPr(ctx.url);
      const final = await waitTerminal(ctx.service, ctx.url);
      assert.equal(final.status, 'clean');
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(git(ctx.repo.bare, ['rev-parse', 'refs/heads/fix/math']), ctx.localSha);
      pass('failed manual retry push stays clean with the checkpoint intact and can be retried again');
    } finally {
      await ctx.service.dispose?.();
    }
  }

  // 3. 重试推送成功后复审仍报告该建议 → 保持非阻塞建议，可再次发起手动修复。
  {
    const ctx = await startManualPushFailure('still-advisory', { reviews: [advisoryReview, stillReview] });
    try {
      await ctx.service.retryPushPr(ctx.url);
      const final = await waitTerminal(ctx.service, ctx.url);
      assert.equal(final.status, 'clean');
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.issues[0].status, 'advisory');
      assert.equal(final.fixRounds.length, 1, 'no automatic fix loop after manual advisory re-review');
      assert.equal(ctx.llm.reviewCalls(), 2);
      assert.equal(ctx.llm.fixCalls(), 1);
      assert.equal(git(ctx.repo.bare, ['rev-parse', 'refs/heads/fix/math']), ctx.localSha);
      pass('manual advisory retry push followed by an unresolved re-review stays non-blocking');
    } finally {
      await ctx.service.dispose?.();
    }
  }

  // 4. 自动修复的 push_failed 仍可用，且 clean 但无检查点的任务仍拒绝重新推送。
  {
    const ctx = await startManualPushFailure('no-checkpoint');
    try {
      // 用真实 clean 快照构造一个没有未推送检查点的任务（把检查点标记为已推送后缓存失效重载）。
      const job = ctx.service.prJobs.get(ctx.url);
      job.fixRounds[job.fixRounds.length - 1].status = 'pushed';
      job.fixRounds[job.fixRounds.length - 1].pushed = true;
      await ctx.service.save(job);
      await assert.rejects(() => ctx.service.retryPushPr(ctx.url), /只有修复已提交但推送失败的 PR 审查可以重新推送/);
      pass('clean review without an unpushed fix checkpoint still rejects retry push');
    } finally {
      await ctx.service.dispose?.();
    }
  }
  for (const interruption of ['pause', 'restart']) {
    const name = `integrated-${interruption}`;
    const ctx = await startManualPushFailure(name);
    const blockingReview = {
      verdict: 'issues', summary: 'Later commit needs review',
      findings: [{ ...advisory, severity: 'high', file: 'later.js', line: 1, title: 'Later commit defect' }],
    };
    const resumedLlm = makeLlm({ reviews: [blockingReview], fixes: [] });
    const restarted = makeService(name, { forge: ctx.forge, llm: resumedLlm });
    try {
      // The first push reached the remote despite the client error, then another author pushed.
      git(ctx.failed.workspaceDir, ['push', 'origin', 'HEAD:refs/heads/fix/math']);
      git(ctx.repo.seed, ['pull', '--ff-only', 'origin', 'fix/math']);
      writeFileSync(path.join(ctx.repo.seed, 'later.js'), 'export const laterCommit = true;\n');
      git(ctx.repo.seed, ['add', 'later.js']);
      git(ctx.repo.seed, ['commit', '-m', 'Add later change']);
      git(ctx.repo.seed, ['push', 'origin', 'fix/math']);
      const remoteHead = git(ctx.repo.seed, ['rev-parse', 'HEAD']);
      ctx.forge.state.headSha = remoteHead;
      const refreshed = await ctx.service.autoStartPr({ url: ctx.url, modelSelection: selection, remoteUrl: ctx.repo.bare });
      assert.equal(refreshed.jobId, ctx.before.jobId);
      assert.equal(refreshed.fixRounds[0].status, 'push_failed');
      assert.equal(git(ctx.failed.workspaceDir, ['rev-parse', 'HEAD']), ctx.localSha);

      let pausing;
      let runningState;
      const stateFile = path.join(ctx.service.prStateDir(ctx.url), 'state.json');
      if (interruption === 'pause') {
        const runPrGit = ctx.service.runPrGit.bind(ctx.service);
        ctx.service.runPrGit = async (job, args, options) => {
          const result = await runPrGit(job, args, options);
          if (args[0] === 'merge-base' && !pausing) pausing = ctx.service.pausePr(ctx.url);
          return result;
        };
      } else {
        ctx.service.runDshPrReview = async () => {
          runningState = await fs.readFile(stateFile, 'utf8');
          return cleanReview;
        };
      }
      await ctx.service.retryPushPr(ctx.url);
      await ctx.service.prJobs.get(ctx.url).promise;
      if (interruption === 'pause') {
        assert.equal((await pausing).status, 'paused');
      } else {
        assert.equal(JSON.parse(runningState).phase, 'reviewing');
        await fs.writeFile(stateFile, runningState);
        assert.equal((await restarted.statusPr(ctx.url)).status, 'interrupted');
      }

      await restarted.resumePr(ctx.url);
      const final = await waitTerminal(restarted, ctx.url);
      assert.equal(final.status, 'issues_found', final.error || final.message);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.reviewRounds.at(-1).headSha, remoteHead);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].commitSha, ctx.localSha);
      assert.equal(resumedLlm.reviewCalls(), 1);
      assert.equal(resumedLlm.fixCalls(), 0);
      assert.match(JSON.stringify(resumedLlm.calls[0].request), /\+export const laterCommit = true;/);
      pass(`refresh preserves checkpoint and ${interruption} resumes one targeted review of the advanced head`);
    } finally {
      ctx.service.dispose();
      restarted.dispose();
    }
  }

  {
    const name = 'restart-during-push';
    const ctx = await startManualPushFailure(name);
    const resumedLlm = makeLlm({ reviews: [cleanReview], fixes: [] });
    const restarted = makeService(name, { forge: ctx.forge, llm: resumedLlm });
    try {
      writeFileSync(path.join(ctx.repo.seed, 'later.js'), 'export const laterCommit = true;\n');
      git(ctx.repo.seed, ['add', 'later.js']);
      git(ctx.repo.seed, ['commit', '-m', 'Advance remote before retry']);
      git(ctx.repo.seed, ['push', 'origin', 'fix/math']);
      const stateFile = path.join(ctx.service.prStateDir(ctx.url), 'state.json');
      const runPrGit = ctx.service.runPrGit.bind(ctx.service);
      let runningState;
      ctx.service.runPrGit = async (job, args, options) => {
        if (args[0] === 'push') runningState = await fs.readFile(stateFile, 'utf8');
        return runPrGit(job, args, options);
      };
      await ctx.service.retryPushPr(ctx.url);
      const beforeRestart = await waitTerminal(ctx.service, ctx.url);
      assert.equal(beforeRestart.status, 'clean');
      assert.equal(JSON.parse(runningState).phase, 'pushing');
      await fs.writeFile(stateFile, runningState);
      assert.equal((await restarted.statusPr(ctx.url)).status, 'interrupted');
      await restarted.resumePr(ctx.url);
      const final = await waitTerminal(restarted, ctx.url);
      assert.equal(final.status, 'clean', final.error || final.message);
      assert.equal(final.fixRounds.length, 1);
      assert.notEqual(final.fixRounds[0].commitSha, ctx.localSha);
      assert.equal(final.fixRounds[0].commitSha, beforeRestart.fixRounds[0].commitSha);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(resumedLlm.reviewCalls(), 1);
      assert.equal(resumedLlm.fixCalls(), 0);
      pass('restart during push recovers the persisted rebased commit and completes one targeted review');
    } finally {
      ctx.service.dispose();
      restarted.dispose();
    }
  }
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}

console.log(`ALL MANUAL ADVISORY RETRY PUSH TESTS PASSED (${passed})`);
