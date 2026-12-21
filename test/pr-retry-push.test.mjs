import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-pr-retry-push-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS PR retry-push ${name}${details ? `: ${details}` : ''}`);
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
      return {
        headSha: state.headSha,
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
    async submitReview(ref, request, signal) {
      state.submissions.push({ ref, request });
      await delay(5, signal);
      return { ok: true, url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-${1000 + state.submissions.length}` };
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
  throw new Error(`Timed out waiting for terminal PR review: ${JSON.stringify(snapshot && { status: snapshot.status, phase: snapshot.phase, message: snapshot.message, error: snapshot.error, commentStatus: snapshot.commentStatus })}`);
}

/** Start an auto-fix review whose first push fails, leaving a real local fix commit. */
async function startFailedPush(name, reReview = cleanReview) {
  const repo = makeRepo(name);
  const url = `https://github.com/acme/demo/pull/${300 + passed}`;
  const forge = makeForge(repo);
  const llm = makeLlm({ reviews: [issueReview, reReview], fixes: [goodFix] });
  const service = makeService(name, { forge, llm });
  const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.seed });
  const failed = await waitTerminal(service, url);
  assert.equal(failed.jobId, started.jobId);
  assert.equal(failed.status, 'push_failed');
  assert.equal(failed.pushed, false);
  assert.equal(failed.fixRounds.length, 1);
  assert.equal(failed.fixRounds[0].status, 'push_failed');
  assert.equal(failed.fixRounds[0].pushed, false);
  assert.equal(failed.reviewRounds.length, 1);
  const localSha = failed.fixRounds[0].commitSha;
  assert.match(localSha, /^[0-9a-f]{40}$/);
  assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), repo.headSha, 'failed push must not move the remote branch');
  assert.equal(git(repo.seed, ['show', 'fix/add:src/math.js']).includes('return a - b;'), true, 'seed repo still holds the original buggy commit');
  assert.equal(llm.reviewCalls(), 1);
  assert.equal(llm.fixCalls(), 1);
  return { repo, url, forge, llm, service, failed, localSha, workspace: failed.workspaceDir };
}

/** Point the workspace at the real bare remote, simulating repaired push permissions. */
function repairPushPermission(workspace, repo) {
  git(workspace, ['remote', 'set-url', 'origin', repo.bare]);
}

try {
  // 1. Push succeeds on retry with the remote unchanged: no rebase, then a real re-review of the new head.
  {
    const ctx = await startFailedPush('unchanged');
    const { repo, url, forge, llm, service, failed, localSha, workspace } = ctx;
    try {
      // Background auto-start must never discard unpushed local fixes.
      const auto = await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.seed });
      assert.equal(auto.jobId, failed.jobId);
      assert.equal(auto.status, 'push_failed');
      assert.equal(auto.fixRounds[0].commitSha, localSha);

      repairPushPermission(workspace, repo);
      const startedRetry = await service.retryPushPr(url);
      assert.equal(startedRetry.jobId, failed.jobId);
      assert.equal(startedRetry.status, 'running');
      assert.equal(startedRetry.phase, 'pushing');
      assert.equal(startedRetry.retryingPush, true);
      assert.equal(startedRetry.error, null);

      // Concurrent retry is rejected while the retry job is running or commenting.
      await assert.rejects(() => service.retryPushPr(url), /已有审查任务在运行/);

      const final = await waitTerminal(service, url);
      assert.equal(final.jobId, failed.jobId);
      assert.equal(final.status, 'clean');
      assert.equal(final.phase, 'done');
      assert.equal(final.retryingPush, false);
      assert.equal(final.pushed, true);
      assert.equal(final.error, null);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].commitSha, localSha, 'no rebase is needed when the remote has not moved');
      assert.equal(final.fixRounds[0].pushError, undefined);
      assert.equal(final.commits.length, 1);
      assert.equal(final.commits[0].sha, localSha);
      assert.equal(final.commits[0].rebasedFromSha, undefined);
      assert.equal(final.pr.headSha, localSha);
      assert.equal(final.round, 1);
      assert.equal(final.reviewRounds.length, 2);
      assert.deepEqual(final.reviewRounds.map((item) => item.round), [0, 1]);
      assert.equal(final.reviewRounds[1].headSha, localSha);
      assert.equal(final.reviewRounds[1].verdict, 'clean');
      assert.equal(final.issues.length, 1);
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.issues[0].reason, null);
      assert.equal(final.pushedFixCommits['1'], localSha);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), localSha);
      assert.equal(git(repo.bare, ['show', 'fix/add:src/math.js']).includes('return a + b;'), true);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(forge.state.submissions.length, 2, 'push_failed comment is replaced by the clean comment');
      assert.equal(final.commentStatus, 'published');
      assert.equal(final.commentUrl, `${url}#pullrequestreview-1002`);
      assert.match(forge.state.submissions[1].request.body || '', /修复已通过复审/);

      // Once clean, retry-push is rejected as an invalid state.
      await assert.rejects(() => service.retryPushPr(url), /只有修复已提交但推送失败/);
      pass('unchanged remote: retry pushes the preserved commit and re-reviews it clean');
    } finally {
      await service.dispose?.();
    }
  }

  // 2. Remote advanced without conflict: the local fix is rebased onto the new remote head and pushed normally.
  {
    const ctx = await startFailedPush('rebased');
    const { repo, url, forge, llm, service, failed, localSha, workspace } = ctx;
    try {
      // Someone else pushes a non-conflicting commit to the PR branch.
      writeFileSync(path.join(repo.seed, 'README.md'), '# demo\n\nremote note\n', 'utf8');
      git(repo.seed, ['add', 'README.md']);
      git(repo.seed, ['commit', '-m', 'docs: remote note']);
      const remoteAdvancedSha = git(repo.seed, ['rev-parse', 'HEAD']);
      git(repo.seed, ['push', 'origin', 'fix/add']);
      repairPushPermission(workspace, repo);

      await service.retryPushPr(url);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', `retry should end clean: ${final.error || final.message}`);
      assert.equal(final.pushed, true);
      const newHead = git(repo.bare, ['rev-parse', 'fix/add']);
      assert.notEqual(newHead, localSha);
      assert.equal(final.pr.headSha, newHead);
      assert.equal(final.fixRounds[0].commitSha, newHead);
      assert.equal(final.fixRounds[0].rebasedFromSha, localSha);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.commits[0].sha, newHead);
      assert.equal(final.commits[0].rebasedFromSha, localSha);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add~1']), remoteAdvancedSha, 'rebased fix sits on top of the remote commit');
      assert.equal(git(repo.bare, ['show', 'fix/add~1:README.md']).includes('remote note'), true, 'remote commit is preserved');
      assert.equal(git(repo.bare, ['show', 'fix/add:src/math.js']).includes('return a + b;'), true, 'local fix is preserved');
      assert.equal(git(repo.bare, ['show', 'fix/add:README.md']).includes('remote note'), true);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.reviewRounds[1].headSha, newHead, 're-review runs against the rebased head');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.pushedFixCommits['1'], newHead);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(final.commentStatus, 'published');
      pass('remote advanced: fix is rebased onto the new head and re-reviewed clean');
    } finally {
      await service.dispose?.();
    }
  }

  // 3. Remote advanced with a conflicting edit: abort, restore the local fix commit, leave the remote untouched.
  {
    const ctx = await startFailedPush('conflict');
    const { repo, url, forge, llm, service, failed, localSha, workspace } = ctx;
    try {
      writeFileSync(path.join(repo.seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a * b;\n}\n', 'utf8');
      git(repo.seed, ['add', 'src/math.js']);
      git(repo.seed, ['commit', '-m', 'fix: change add to multiply']);
      const remoteAdvancedSha = git(repo.seed, ['rev-parse', 'HEAD']);
      git(repo.seed, ['push', 'origin', 'fix/add']);
      repairPushPermission(workspace, repo);

      await service.retryPushPr(url);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'push_failed');
      assert.equal(final.pushed, false);
      assert.match(final.error, /冲突/);
      assert.match(final.message, /重新推送失败/);
      assert.equal(final.pr.headSha, repo.headSha, 'checkpoint head must not claim the conflicting remote head');
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'push_failed');
      assert.equal(final.fixRounds[0].pushed, false);
      assert.equal(final.fixRounds[0].commitSha, localSha);
      assert.equal(final.fixRounds[0].rebasedFromSha, undefined);
      assert.equal(final.commits[0].sha, localSha);
      assert.equal(final.reviewRounds.length, 1, 'no re-review happens after a conflict');
      assert.equal(final.issues[0].status, 'unresolved');
      assert.equal(final.issues[0].reason, 'push_failed');
      assert.equal(final.pushedFixCommits['1'], undefined);
      assert.equal(final.commentStatus, 'published');
      assert.equal(forge.state.submissions.length, 1, 'no extra review comment after a conflict');
      assert.equal(llm.reviewCalls(), 1);

      // The remote is untouched (still the other author's commit); the local fix commit is intact.
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), remoteAdvancedSha);
      assert.equal(git(repo.bare, ['show', 'fix/add:src/math.js']).includes('return a * b;'), true);
      assert.equal(git(workspace, ['rev-parse', 'HEAD']), localSha);
      assert.equal(git(workspace, ['show', 'HEAD:src/math.js']).includes('return a + b;'), true);
      assert.equal(git(workspace, ['status', '--porcelain']), '', 'workspace is clean after the aborted rebase');
      assert.equal(existsSync(path.join(workspace, '.git', 'rebase-merge')), false);
      assert.equal(existsSync(path.join(workspace, '.git', 'rebase-apply')), false);
      assert.equal(existsSync(path.join(workspace, '.git', 'REBASE_HEAD')), false);

      // It stays retryable: running it again still fails cleanly without corrupting the checkpoint.
      await service.retryPushPr(url);
      const again = await waitTerminal(service, url);
      assert.equal(again.status, 'push_failed');
      assert.equal(git(workspace, ['rev-parse', 'HEAD']), localSha);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), remoteAdvancedSha);
      pass('conflict: aborts rebase, restores local commit, leaves remote untouched, stays retryable');
    } finally {
      await service.dispose?.();
    }
  }

  // 4. Invalid states are rejected explicitly.
  {
    const repo = makeRepo('invalid');
    const url = 'https://github.com/acme/demo/pull/399';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [cleanReview] });
    const service = makeService('invalid', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      await assert.rejects(() => service.retryPushPr(url), /只有修复已提交但推送失败/);
      pass('clean PR rejects retry-push with an explicit error');
    } finally {
      await service.dispose?.();
    }
  }

  {
    const { repo, url, service, localSha, workspace } = await startFailedPush('cancel-preflight');
    try {
      writeFileSync(path.join(workspace, 'README.md'), 'uncommitted edit\n');
      writeFileSync(path.join(workspace, 'draft.txt'), 'untracked draft\n');
      const dirty = git(workspace, ['status', '--porcelain']);
      const runGit = service.runPrGit.bind(service);
      const preflight = Promise.withResolvers();
      service.runPrGit = async (job, args, options) => {
        if (args[0] === 'status') {
          preflight.resolve();
          await delay(10000, job.abortController.signal);
        }
        return runGit(job, args, options);
      };
      await service.retryPushPr(url);
      await preflight.promise;
      await service.cancelPr(url);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'cancelled');
      assert.equal(git(workspace, ['status', '--porcelain']), dirty);
      assert.equal(await fs.readFile(path.join(workspace, 'README.md'), 'utf8'), 'uncommitted edit\n');
      assert.equal(await fs.readFile(path.join(workspace, 'draft.txt'), 'utf8'), 'untracked draft\n');
      assert.equal(git(workspace, ['rev-parse', 'HEAD']), localSha);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), repo.headSha);
      pass('cancelling during preflight preserves tracked and untracked edits');
    } finally {
      await service.dispose?.();
    }
  }

  {
    const { repo, url, forge, llm, service, localSha, workspace } = await startFailedPush('remote-reverted', issueReview);
    try {
      repairPushPermission(workspace, repo);
      git(workspace, ['push', 'origin', 'HEAD:refs/heads/fix/add']);
      git(repo.seed, ['pull', '--ff-only', 'origin', 'fix/add']);
      git(repo.seed, ['revert', '--no-edit', localSha]);
      git(repo.seed, ['push', 'origin', 'fix/add']);
      const revertHead = git(repo.seed, ['rev-parse', 'HEAD']);
      const reviewedHeads = [];
      forge.diff = async (ref, head) => {
        reviewedHeads.push(head);
        return PR_DIFF;
      };
      await service.retryPushPr(url);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'issues_found', final.error);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/add']), revertHead);
      assert.deepEqual(reviewedHeads, [revertHead]);
      assert.equal(final.reviewRounds.at(-1).headSha, revertHead);
      assert.equal(final.fixRounds[0].commitSha, localSha);
      assert.equal(final.commits[0].sha, localSha);
      assert.equal(final.fixRounds[0].rebasedFromSha, undefined);
      assert.equal(final.pushedFixCommits['1'], localSha);
      pass('a fix in remote history is reviewed at the revert head without replaying it');
    } finally {
      await service.dispose?.();
    }
  }

  console.log(`All ${passed} PR retry-push tests passed.`);
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}
