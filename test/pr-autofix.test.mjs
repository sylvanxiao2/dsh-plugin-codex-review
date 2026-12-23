import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-pr-autofix-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS PR autofix ${name}${details ? `: ${details}` : ''}`);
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
  fsSyncWrite(path.join(seed, 'README.md'), '# demo\n');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'chore: initial commit']);
  const baseSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['checkout', '-b', 'fix/add']);
  fsSyncMkdir(path.join(seed, 'src'));
  fsSyncWrite(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n');
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'fix: change add helper']);
  const headSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['push', 'origin', 'main', 'fix/add']);
  git(bare, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
  return { seed, bare, baseSha, headSha };
}

function fsSyncWrite(file, content) { writeFileSync(file, content, 'utf8'); }
function fsSyncMkdir(dir) { mkdirSync(dir, { recursive: true }); }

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
  const state = {
    headSha: repo.headSha,
    submissions: [],
    submitDelayMs: options.submitDelayMs || 0,
    submitImpl: options.submitImpl || (async (ref, request) => ({
      ok: true,
      url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-1001`,
    })),
  };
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
      if (state.submitDelayMs > 0) await delay(state.submitDelayMs, signal);
      return state.submitImpl(ref, request, signal);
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
        await delay(15, request.signal);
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

try {
  // 1. Enabled auto-fix: review -> fix -> commit -> push -> re-review clean -> publish explanation.
  {
    const repo = makeRepo('autofix');
    const url = 'https://github.com/acme/demo/pull/101';
    const forge = makeForge(repo, { submitDelayMs: 180 });
    const llm = makeLlm({ reviews: [issueReview, cleanReview], fixes: [goodFix] });
    const service = makeService('autofix', { forge, llm });
    try {
      const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      assert.equal(started.engine, 'dsh');
      assert.equal(started.autoFix, true);
      assert.equal(started.readOnly, false);
      assert.equal(started.maxRounds, 3);

      // Observe the review-comment publication window: status is already clean, comment is still pending.
      let pendingSnapshot = null;
      for (let i = 0; i < 300; i += 1) {
        const snap = await service.statusPr(url);
        if (snap.commenting) { pendingSnapshot = snap; break; }
        if (snap.status !== 'running') break;
        await delay(10);
      }
      assert.ok(pendingSnapshot, 'expected a snapshot with commenting=true while the comment is being published');
      assert.equal(pendingSnapshot.status, 'clean');
      assert.equal(pendingSnapshot.commentStatus, 'pending');

      // During comment publication a duplicate start is rejected and auto-start reuses the same job.
      await assert.rejects(() => service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare }), /已有审查任务/);
      const concurrent = await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      assert.equal(concurrent.jobId, started.jobId);
      assert.equal(concurrent.commenting, true);

      // A blocking status wait must not return until the comment has been published.
      const final = await service.statusPr(url, { waitSeconds: 10 });
      assert.equal(final.status, 'clean');
      assert.equal(final.commenting, false);
      assert.equal(final.commentStatus, 'published');
      assert.equal(final.commentUrl, `${url}#pullrequestreview-1001`);
      assert.equal(final.commentError, null);
      assert.equal(final.verdict, 'clean');
      assert.equal(final.findings.length, 0);
      assert.equal(final.blockingFindings.length, 0);
      assert.equal(final.summary, cleanReview.summary);
      assert.equal(final.readOnly, false);
      assert.equal(final.autoFix, true);
      assert.equal(final.pushed, true);
      assert.equal(final.round, 1);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].round, 1);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].summary, goodFix.summary);
      assert.deepEqual(final.fixRounds[0].findings, [issue.title]);
      assert.equal(final.commits.length, 1);
      const commitSha = final.commits[0].sha;
      assert.match(commitSha, /^[0-9a-f]{40}$/);
      assert.equal(final.fixRounds[0].commitSha, commitSha);
      assert.equal(final.pr.headSha, commitSha);
      assert.equal(final.pushNote, `已推送 ${commitSha.slice(0, 10)} 到 origin/fix/add`);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(llm.fixCalls(), 1);

      // The real remote branch and its file content were updated; no force push was needed.
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), commitSha);
      assert.notEqual(commitSha, repo.headSha);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/main']), repo.baseSha);
      assert.match(git(repo.bare, ['show', 'fix/add:src/math.js']), /return a \+ b;/);

      // The review comment is submitted as a comment review bound to the final head SHA.
      assert.equal(forge.state.submissions.length, 1);
      const submission = forge.state.submissions[0];
      assert.equal(submission.ref.repository.owner, 'acme');
      assert.equal(submission.ref.number, 101);
      assert.equal(submission.request.kind, 'review');
      assert.equal(submission.request.event, 'comment');
      assert.equal(submission.request.headSha, commitSha);
      assert.deepEqual(submission.request.comments, []);
      const body = submission.request.body;
      assert.equal(body, final.commentBody);
      assert.match(body, /^## 代码审查说明/);
      assert.match(body, /审查通过（经 1 轮自动修复）/);
      assert.match(body, /\*\*审查引擎：\*\* DSH 模型/);
      assert.match(body, new RegExp(`\\*\\*审查提交：\\*\\* \`${commitSha}\``));
      assert.match(body, /\*\*修复轮次：\*\* 已执行 1 轮（上限 3 轮，已提交 1 个修复提交）/);
      assert.match(body, /### 总结[\s\S]*修复已通过复审/);
      assert.match(body, /### 审查与修复记录[\s\S]*\*\*第 1 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 1 个问题：#1 add 返回差值（已解决）/);
      assert.match(body, /\*\*第 1 轮修复\*\*：处理 #1；已推送 `[0-9a-f]{7}`/);
      assert.match(body, /\*\*第 2 轮审查\*\*（提交 `[0-9a-f]{7}`）：未发现问题/);
      assert.match(body, /### 问题与处理结果[\s\S]*\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 已解决：第 2 轮复审未再报告 \|/);
      assert.match(body, /由 DSH 代码审查插件自动生成/);
      pass('explicitly enabled auto-fix closes the loop and publishes a full review comment', JSON.stringify({ status: final.status, fixes: final.fixRounds.length, reviews: final.reviewRounds.length, commit: commitSha.slice(0, 10) }));
    } finally {
      service.dispose();
    }
  }

  // 2. Manual read-only review: no fix, no push, still publishes findings.
  {
    const repo = makeRepo('manual');
    const url = 'https://github.com/acme/demo/pull/102';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [issueReview] });
    const service = makeService('manual', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare, autoFix: false });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'issues_found');
      assert.equal(final.autoFix, false);
      assert.equal(final.readOnly, true);
      assert.equal(final.pushed, false);
      assert.equal(final.commits.length, 0);
      assert.equal(final.fixRounds.length, 0);
      assert.equal(final.workspaceDir, null);
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(final.blockingFindings.length, 1);
      assert.equal(llm.reviewCalls(), 1);
      assert.equal(llm.fixCalls(), 0);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha);
      assert.equal(forge.state.submissions.length, 1);
      const body = forge.state.submissions[0].request.body;
      assert.match(body, /发现 1 个阻塞问题（未启用自动修复）/);
      assert.match(body, /\*\*修复轮次：\*\* 已执行 0 轮（上限 3 轮，已提交 0 个修复提交）/);
      assert.match(body, /未开启自动修复/);
      assert.match(body, /### 总结[\s\S]*add 的实现存在阻塞缺陷/);
      assert.match(body, /### 问题与处理结果[\s\S]*\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 待修复：首次发现（第 1 轮） \|/);
      pass('manual read-only review is preserved and publishes the explanation', JSON.stringify({ status: final.status, fixes: final.fixRounds.length, comment: final.commentStatus }));
    } finally {
      service.dispose();
    }
  }

  // 3. Comment failure / unknown result must not change a clean review verdict.
  {
    const repo = makeRepo('comment-fail');
    const url = 'https://github.com/acme/demo/pull/103';
    const failingForge = makeForge(repo, { submitImpl: async () => ({ ok: false, code: 'failed', message: 'HTTP 502 Bad Gateway' }) });
    const service = makeService('comment-fail', { forge: failingForge, llm: makeLlm({ reviews: [cleanReview] }) });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.commentStatus, 'failed');
      assert.equal(final.commentError, 'failed: HTTP 502 Bad Gateway');
      assert.equal(final.commentUrl, null);
      assert.equal(final.commenting, false);
      assert.match(final.commentBody, /未发现阻塞问题/);
      assert.match(final.commentBody, /未发现问题/);
      assert.equal(failingForge.state.submissions.length, 1);
      pass('comment failure is reported without changing the clean verdict', final.commentError);
    } finally {
      service.dispose();
    }

    const unknownForge = makeForge(repo, { submitImpl: async () => ({ unexpected: true }) });
    const service2 = makeService('comment-unknown', { forge: unknownForge, llm: makeLlm({ reviews: [cleanReview] }) });
    try {
      await service2.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service2, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.commentStatus, 'unknown');
      assert.match(final.commentError, /无法识别/);
      assert.equal(final.commenting, false);
      pass('unknown comment result is surfaced for manual confirmation');
    } finally {
      service2.dispose();
    }
  }

  // 4. Maximum fix rounds exhausted: fixes pushed, re-review still blocking, full report published.
  {
    const repo = makeRepo('max-rounds');
    const url = 'https://github.com/acme/demo/pull/104';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [issueReview, issueReview], fixes: [goodFix] });
    const service = makeService('max-rounds', { forge, llm, config: { maxRounds: 1 } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'max_rounds');
      assert.equal(final.maxRounds, 1);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.commits.length, 1);
      assert.equal(final.pushed, true);
      assert.equal(final.blockingFindings.length, 1);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), final.commits[0].sha);
      assert.equal(final.commentStatus, 'published');
      const body = final.commentBody;
      assert.match(body, /达到最大修复轮次（1 轮），仍有 1 个阻塞问题/);
      assert.match(body, /已执行 1 轮（上限 1 轮，已提交 1 个修复提交）/);
      assert.match(body, /\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 仍存在：第 2 轮复审再次报告 · 已达最大修复轮次 \|/);
      assert.match(body, /\*\*第 2 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 1 个问题：#1 add 返回差值（仍存在）/);
      pass('exhausted fix rounds publish final unresolved findings', JSON.stringify({ status: final.status, reviews: final.reviewRounds.length, fixes: final.fixRounds.length }));
    } finally {
      service.dispose();
    }
  }

  // 5. Push rejected: local commit exists, status is push_failed, remote untouched, explanation published.
  {
    const repo = makeRepo('push-fail');
    const url = 'https://github.com/acme/demo/pull/105';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [issueReview], fixes: [goodFix] });
    const service = makeService('push-fail', { forge, llm });
    try {
      // Pushing to a non-bare repository's checked-out branch is rejected by Git.
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.seed });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'push_failed');
      assert.equal(final.pushed, false);
      assert.equal(final.commits.length, 1);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].pushed, false);
      assert.match(final.error, /git push 失败/);
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha);
      assert.equal(git(repo.seed, ['rev-parse', 'refs/heads/fix/add']), repo.headSha);
      assert.equal(git(path.join(final.workspaceDir), ['rev-parse', 'HEAD']), final.commits[0].sha);
      assert.match(git(path.join(final.workspaceDir), ['show', 'HEAD:src/math.js']), /return a \+ b;/);
      assert.equal(final.commentStatus, 'published');
      assert.match(final.commentBody, /修复已提交到本地，但推送到 PR 源分支失败/);
      assert.match(final.commentBody, /已执行 1 轮（上限 3 轮，已提交 1 个修复提交）/);
      assert.match(final.commentBody, /\*\*第 1 轮修复\*\*：处理 #1；推送失败：[\s\S]*本地提交 `[0-9a-f]{7}`，尚未复审/);
      assert.match(final.commentBody, /未解决：修复已提交到本地 [0-9a-f]{7}，但推送失败，尚未复审/);
      pass('push failure keeps local commit and reports it in the PR comment', JSON.stringify({ status: final.status, comment: final.commentStatus }));
    } finally {
      service.dispose();
    }
  }

  // 6. Fix produces no file change: blocked, no commit/push, explanation still published.
  {
    const repo = makeRepo('no-change');
    const url = 'https://github.com/acme/demo/pull/106';
    const forge = makeForge(repo);
    const noopFix = { summary: '无需改动（模拟误报）', edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a - b;' }] };
    const llm = makeLlm({ reviews: [issueReview], fixes: [noopFix] });
    const service = makeService('no-change', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'blocked');
      assert.match(final.error, /未产生任何文件改动/);
      assert.equal(final.commits.length, 0);
      // 第 1 轮修复已开始但没有产生可提交改动：记录保留在时间线中，标记为失败而非已推送。
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'failed');
      assert.equal(final.fixRounds[0].pushed, false);
      assert.equal(final.fixRounds[0].commitSha, null);
      assert.equal(final.pushed, false);
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(final.blockingFindings.length, 1);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha);
      assert.equal(llm.reviewCalls(), 1);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(final.commentStatus, 'published');
      assert.match(final.commentBody, /流程中止：DSH 模型 修复轮次未产生任何文件改动/);
      assert.match(final.commentBody, /> 流程已中止：PR 修复未产生改动，流程已停止。/);
      assert.match(final.commentBody, /- \*\*第 1 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 1 个问题：#1 add 返回差值（待修复）/);
      assert.match(final.commentBody, /- \*\*第 1 轮修复\*\*：处理 #1；修复失败：DSH 模型 修复轮次未产生任何文件改动。[^；]*；尚未提交或推送/);
      assert.doesNotMatch(final.commentBody, /第 1 轮修复\*\*：处理 #1；推送失败/);
      assert.match(final.commentBody, /\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 待修复：第 1 轮修复未成功，尚未修复 \|/);
      pass('a fix with no effective change stops safely and still publishes the explanation');
    } finally {
      service.dispose();
    }
  }

  // 7. Head SHA mismatch (e.g. fork or branch moved): stop before fixing, never push to the wrong branch.
  {
    const repo = makeRepo('head-mismatch');
    const url = 'https://github.com/acme/demo/pull/107';
    const forge = makeForge(repo);
    forge.state.headSha = 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    const llm = makeLlm({ reviews: [issueReview], fixes: [goodFix] });
    const service = makeService('head-mismatch', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'blocked');
      assert.match(final.error, /不一致/);
      assert.match(final.error, /已停止自动修复/);
      assert.equal(final.commits.length, 0);
      assert.equal(final.fixRounds.length, 0);
      assert.equal(final.pushed, false);
      assert.equal(llm.reviewCalls(), 1);
      assert.equal(llm.fixCalls(), 0);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/add']), repo.headSha);
      assert.equal(final.commentStatus, 'published');
      assert.match(final.commentBody, /流程中止/);
      assert.match(final.commentBody, /不一致/);
      pass('head SHA mismatch aborts before any fix or push');
    } finally {
      service.dispose();
    }
  }

  // 8. Comments can be disabled by configuration; review result is still recorded.
  {
    const repo = makeRepo('comment-disabled');
    const url = 'https://github.com/acme/demo/pull/108';
    const forge = makeForge(repo);
    const service = makeService('comment-disabled', { forge, llm: makeLlm({ reviews: [cleanReview] }), config: { prComment: false } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.commentStatus, 'disabled');
      assert.equal(final.commenting, false);
      assert.equal(forge.state.submissions.length, 0);
      pass('prComment=false skips publishing without affecting review');
    } finally {
      service.dispose();
    }
  }

  {
    const service = makeService('codex-blocking-batch', { forge: {}, llm: {} });
    try {
      const findings = Array.from({ length: 21 }, (_, i) => ({
        ...issue,
        title: `Blocking finding ${i + 1}`,
        line: i + 1,
      }));
      service.runCodex = async (job, { prompt }) => {
        const serialized = prompt.match(/Blocking findings \(JSON\):\n(\[[\s\S]*?\n\])/)?.[1];
        assert.ok(serialized, 'Codex prompt must include blocking findings');
        assert.deepEqual(JSON.parse(serialized), findings);
        return { code: 0, stdout: 'Applied all blocking fixes' };
      };
      const summary = await service.runCodexFix({ repoPath: root, branch: 'fix/add' }, 1, findings);
      assert.equal(summary, 'Applied all blocking fixes');
      pass('Codex receives every blocking finding in a 21-item repair');
    } finally {
      service.dispose();
    }
  }

  console.log(`PR_AUTOFIX_TESTS_PASSED ${passed}`);
} finally {
  await fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
}
