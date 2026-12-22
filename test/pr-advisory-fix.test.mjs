import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { canManualAdvisoryFix } from '../review-ledger.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-advisory-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS advisory fix ${name}${details ? `: ${details}` : ''}`);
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

function makeRepo(name, { mathOnBase = false } = {}) {
  const seed = path.join(root, `${name}-seed`);
  const bare = path.join(root, `${name}.git`);
  execFileSync('git', ['init', '-b', 'main', seed], { stdio: 'ignore' });
  git(seed, ['config', 'user.name', 'Test Author']);
  git(seed, ['config', 'user.email', 'author@example.test']);
  git(seed, ['config', 'commit.gpgsign', 'false']);
  execFileSync('git', ['init', '--bare', bare], { stdio: 'ignore' });
  git(seed, ['remote', 'add', 'origin', bare]);
  writeFileSync(path.join(seed, 'README.md'), '# demo\n', 'utf8');
  if (mathOnBase) {
    mkdirSync(path.join(seed, 'src'));
    writeFileSync(path.join(seed, 'src', 'math.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
  }
  git(seed, ['add', '-A']);
  git(seed, ['commit', '-m', 'chore: initial commit']);
  const baseSha = git(seed, ['rev-parse', 'HEAD']);
  git(seed, ['checkout', '-b', 'fix/math']);
  mkdirSync(path.join(seed, 'src'), { recursive: true });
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
  const state = { submissions: [] };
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
        headSha: git(repo.bare, ['rev-parse', 'refs/heads/fix/math']),
        baseBranch: state.baseBranch ?? 'main',
        title: `fix: add helper (PR #${ref.number})`,
        url: `https://github.com/acme/demo/pull/${ref.number}`,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/math',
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

const advisory = {
  severity: 'medium',
  title: 'subtract 参数命名不清',
  file: 'src/math.js',
  line: 1,
  description: '参数 a、b 命名过于笼统，难以看出含义。',
  suggestion: '把参数改名为 left 与 right。',
};
const advisoryReview = { verdict: 'clean', summary: '未发现阻塞问题，但有 1 条非阻塞建议。', findings: [advisory] };
const stillReview = { verdict: 'clean', summary: '复审通过，仍有 1 条非阻塞建议。', findings: [advisory] };
const cleanReview = { verdict: 'clean', summary: '复审通过，建议已解决。', findings: [] };
const advisoryFix = {
  summary: '把参数改名为 left 与 right',
  edits: [{ file: 'src/math.js', oldText: 'export function add(a, b) {', newText: 'export function add(left, right) {' }],
};

try {
  {
    const repo = makeRepo('read-only');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview] });
    const service = makeService('read-only', { forge, llm, config: { prAutoFix: false } });
    const url = 'https://github.com/acme/demo/pull/306';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'clean');
      assert.equal(before.readOnly, true);
      await assert.rejects(
        () => service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id }),
        /本次审查为只读/,
      );
      const after = await service.statusPr(url);
      assert.deepEqual(after.issues, before.issues);
      assert.deepEqual(after.fixRounds, []);
      assert.equal(after.status, 'clean');
      assert.equal(llm.calls.length, 1);
      pass('clean read-only review rejects manual fixes before changing state');
    } finally {
      await service.dispose?.();
    }
  }

  {
    const repo = makeRepo('truncated');
    const forge = makeForge(repo);
    const visible = { ...advisory, title: 'Missing file header', file: 'README.md', line: 1 };
    const llm = makeLlm({
      reviews: [advisoryReview, { ...stillReview, findings: [visible] }],
      fixes: [{
        ...advisoryFix,
        edits: [{ file: 'README.md', oldText: '# demo', newText: `# demo\n${'padding\n'.repeat(12000)}` }],
      }],
    });
    const service = makeService('truncated', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/307';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'blocked', final.message);
      assert.equal(final.verdict, null);
      assert.equal(final.reviewRounds[1].verdict, null);
      assert.match(final.message, /复审未完成.*差异已截断/);
      assert.match(forge.state.submissions.at(-1).request.body, /复审未完成.*差异已截断/);
      assert.equal(final.contextTruncated, true);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.deepEqual(final.reviewRounds[1].findings.map((finding) => finding.file), ['README.md']);
      assert.equal(final.issues[0].lastReportedRound, before.issues[0].lastReportedRound);
      assert.equal(final.issues[0].status, 'advisory');
      assert.equal(final.issues[0].reason, 'review_diff_truncated');
      assert.equal(final.reviewRounds[0].findings[0].canFix, false);
      assert.equal(canManualAdvisoryFix(final, 1), true);
      await assert.rejects(
        () => service.fixAdvisoryPr(url, 1, { jobId: final.jobId, issueId: final.issues[0].id }),
        /只有当前审查已通过/,
      );
      pass('truncated re-review records visible findings and requires a complete review');
    } finally {
      await service.dispose?.();
    }
  }

  // 1. 审查通过（仅有非阻塞建议）→ 手动修复 → 推送 → 复审未再报告 → 已解决。
  {
    const repo = makeRepo('resolved');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService('resolved', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/301';
    try {
      const initial = await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(initial.status, 'running');
      assert.equal(before.status, 'clean');
      assert.equal(before.issues.length, 1);
      assert.equal(before.issues[0].status, 'advisory');
      assert.equal(before.fixRounds.length, 0, 'advisory must not trigger automatic fixes');
      assert.equal(before.reviewRounds[0].findings[0].canFix, true);

      const target = { jobId: before.jobId, issueId: before.issues[0].id };
      await assert.rejects(() => service.fixAdvisoryPr(url, 1, { ...target, jobId: 'pr-superseded' }), /状态已变化/);
      await assert.rejects(() => service.fixAdvisoryPr(url, 1, { ...target, issueId: 'i2' }), /状态已变化/);
      assert.equal(llm.fixCalls(), 0);
      assert.equal((await service.statusPr(url)).fixRounds.length, 0);
      const started = await service.fixAdvisoryPr(url, 1, target);
      assert.equal(started.status, 'running');
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.jobId, before.jobId, 'manual fix must stay in the same job');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.issues[0].manualFixAttempts, 1);
      assert.equal(final.issues[0].lastFixMode, 'manual_advisory');
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].mode, 'manual_advisory');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.deepEqual(final.fixRounds[0].issueNos, [1]);
      assert.equal(final.reviewRounds.length, 2);
      const reReview = final.reviewRounds[1];
      assert.equal(reReview.round + 1, final.fixRounds[0].round + 1);
      assert.equal(reReview.headSha, final.fixRounds[0].commitSha);
      assert.equal(final.issues[0].resolvedByRound, reReview.round + 1);
      assert.equal(final.issues[0].resolvedHeadSha, reReview.headSha);
      assert.equal(final.reviewRounds[0].findings[0].status, 'resolved', 'historical row is refreshed by the ledger');
      assert.equal(llm.fixCalls(), 1);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/math']), final.fixRounds[0].commitSha);
      assert.match(git(repo.bare, ['show', 'fix/math:src/math.js']), /function add\(left, right\)/);
      assert.equal(final.commentStatus, 'published');
      const comment = forge.state.submissions.at(-1).request.body;
      assert.match(comment, /手动修复/);
      assert.match(comment, /仅建议 #1/);
      assert.match(comment, /已解决/);
      assert.match(comment, new RegExp(`第 ${reReview.round + 1} 轮审查.*${reReview.headSha.slice(0, 7)}`));
      assert.ok(final.logEvents.some((event) => event.round === reReview.round + 1 && /后复审/.test(event.text || '')));
      pass('targeted advisory fix resolves the issue after re-review and updates the PR comment', JSON.stringify({ fixRound: final.fixRounds[0].round, commit: final.fixRounds[0].commitSha.slice(0, 7) }));
    } finally {
      await service.dispose?.();
    }
  }

  for (const status of ['clean', 'issues_found']) {
    const finding = { ...advisory, severity: 'high', title: 'New blocking issue' };
    const reReview = status === 'clean' ? cleanReview : { verdict: 'issues', summary: finding.title, findings: [finding] };
    const repo = makeRepo(`comment-error-${status}`);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, reReview], fixes: [advisoryFix] });
    const service = makeService(`comment-error-${status}`, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/301';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      service.publishPrComment = async (job) => {
        await service.update(job, { commenting: true });
        throw new Error('simulated comment publication failure');
      };
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, status);
      assert.equal(final.jobId, before.jobId);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.blockingFindings.length, reReview.findings.length);
      assert.equal(final.commentStatus, 'failed');
      assert.equal(final.commentError, 'simulated comment publication failure');
      pass(`comment publication failure preserves completed re-review with status ${status}`);
    } finally {
      await service.dispose?.();
    }
  }

  // 2. 手动修复已推送，但复审仍报告该建议 → 保持非阻塞建议，可再次修复，不影响合并。
  {
    const repo = makeRepo('still');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, stillReview], fixes: [advisoryFix] });
    const service = makeService('still', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/302';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'clean');
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.issues[0].status, 'advisory');
      assert.equal(final.issues[0].manualFixAttempts, 1);
      assert.equal(final.issues[0].lastFixRound, 2);
      assert.match(final.issues[0].note || '', /已尝试手动修复/);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.reviewRounds[0].findings[0].status, 'advisory');
      assert.equal(final.reviewRounds[0].findings[0].canFix, true, 'all rounds reporting the still-open advisory expose manual fix');
      assert.equal(final.reviewRounds[1].findings[0].canFix, true);
      assert.equal(final.reviewRounds[1].findings[0].fixLabel, '再次修复');
      assert.equal(final.blockingFindings.length, 0);
      assert.equal(final.commentStatus, 'published');
      const comment = forge.state.submissions.at(-1).request.body;
      assert.match(comment, /手动修复/);
      assert.match(comment, /仍报告建议 #1/);
      pass('re-review still reporting the advisory keeps it non-blocking and offers another attempt', JSON.stringify({ status: final.issues[0].status, attempts: final.issues[0].manualFixAttempts }));
    } finally {
      await service.dispose?.();
    }
  }

  // 3. 手动修复的本地测试失败 → 不提交、不推送，建议回到 advisory，可再次发起。
  {
    const repo = makeRepo('testfail');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview], fixes: [advisoryFix] });
    const service = makeService('testfail', { forge, llm, config: { prTestCommand: 'node -e process.exit(1)' } });
    const url = 'https://github.com/acme/demo/pull/303';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'clean');
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message, testCommand: final.testCommand, fixRounds: final.fixRounds, testResult: final.testResult }));
      assert.equal(final.issues[0].status, 'advisory');
      assert.equal(final.issues[0].manualFixAttempts, 1);
      assert.equal(final.fixRounds[0].status, 'fix_failed');
      assert.equal(final.fixRounds[0].commitSha, null);
      assert.equal(final.fixRounds[0].pushed, false);
      assert.equal(final.fixRounds[0].testOk, false);
      assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/math']), repo.headSha, 'remote branch must not change when local tests fail');
      assert.equal(final.reviewRounds.length, 1, 'no re-review after a failed local test');
      assert.equal(final.reviewRounds[0].findings[0].canFix, true, 'failed attempt can be retried');
      assert.equal(final.commentStatus, 'published');
      assert.match(final.logEvents.map((event) => event.text || '').join('\n'), /未通过本地测试|测试失败/);
      pass('failed local test stops before commit/push and leaves the advisory retryable');
    } finally {
      await service.dispose?.();
    }
  }

  // 4. 前置校验：审查有阻塞问题、建议不存在或 issueNo 非法时拒绝，不启动模型。
  {
    const repo = makeRepo('guards');
    const forge = makeForge(repo);
    const blocking = { ...advisory, severity: 'high', title: 'add 返回差值', description: '返回 -1 而不是 5。' };
    const blockingReview = { verdict: 'issues', summary: '存在阻塞问题。', findings: [blocking] };
    const llm = makeLlm({ reviews: [blockingReview], fixes: [] });
    const service = makeService('guards', { forge, llm, config: { prAutoFix: false } });
    const url = 'https://github.com/acme/demo/pull/304';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'issues_found');
      await assert.rejects(
        () => service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id }),
        /只有当前审查已通过/,
      );
      await assert.rejects(() => service.fixAdvisoryPr(url, 0), /issueNo 必须是正整数/);
      await assert.rejects(() => service.fixAdvisoryPr(url, '1'), /issueNo 必须是正整数/);
      assert.equal(llm.fixCalls(), 0);
      assert.equal(before.fixRounds.length, 0);
      pass('manual advisory fix is rejected while blocking issues remain');
    } finally {
      await service.dispose?.();
    }
  }

  {
    const repo = makeRepo('empty-diff', { mathOnBase: true });
    const forge = makeForge(repo);
    forge.diff = async () => git(repo.bare, ['diff', `${repo.baseSha}...${repo.headSha}`]);
    const restoreBase = {
      summary: 'Restore the base implementation',
      edits: [{ file: 'src/math.js', oldText: 'return a - b;', newText: 'return a + b;' }],
    };
    const llm = makeLlm({ reviews: [advisoryReview], fixes: [restoreBase] });
    const service = makeService('empty-diff', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/305';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', final.error);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(git(repo.bare, ['diff', `${repo.baseSha}...fix/math`]), '');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.reviewRounds.length, 2);
      assert.deepEqual(final.reviewRounds[1].findings, []);
      assert.equal(llm.reviewCalls(), 1);
      assert.equal(final.commentStatus, 'published');
      pass('an empty post-fix diff completes review and resolves the advisory');
    } finally {
      await service.dispose?.();
    }
  }

  for (const checkpoint of ['local', 'remote', 'advanced']) {
    const repo = makeRepo(`resume-${checkpoint}`);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(`resume-${checkpoint}`, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/307';
    const push = service.pushPrFix.bind(service);
    let pushAttempts = 0;
    service.pushPrFix = async (job, sha) => {
      pushAttempts += 1;
      if (pushAttempts === 1) {
        if (checkpoint === 'remote') {
          await push(job, sha);
        }
        job.pauseRequested = true;
        throw new Error('Interrupted before recording the push result');
      }
      await push(job, sha);
    };
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const paused = await service.statusPr(url, { waitSeconds: 10 });
      assert.equal(paused.status, 'paused');
      const { commitSha, pushed } = paused.fixRounds[0];
      assert.ok(commitSha);
      assert.equal(pushed, null);
      if (checkpoint === 'advanced') {
        git(repo.seed, ['commit', '--allow-empty', '-m', 'Advance the PR branch']);
        git(repo.seed, ['push', 'origin', 'fix/math']);
      }
      await service.resumePr(url);
      const final = await service.statusPr(url, { waitSeconds: 10 });
      assert.equal(final.status, 'clean');
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].commitSha, commitSha);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(pushAttempts, checkpoint === 'local' ? 2 : 1);
      if (checkpoint === 'advanced') {
        assert.equal(final.fixRounds[0].pushed, false);
        assert.match(final.message, /已保留.*重新审查最新提交/);
        assert.ok(final.logEvents.some((event) => event.detail?.includes('PR 已有新的提交')));
        assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), git(repo.seed, ['rev-parse', 'HEAD']));
        assert.equal(llm.reviewCalls(), 1);
      } else {
        assert.equal(final.fixRounds[0].pushed, true);
        assert.equal(final.reviewRounds.at(-1).headSha, commitSha);
        assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), commitSha);
        assert.equal(final.issues[0].status, 'resolved');
        assert.equal(llm.reviewCalls(), 2);
      }
      pass(`manual advisory resume reconciles the ${checkpoint} checkpoint`);
    } finally {
      await service.dispose?.();
    }
  }

  {
    const repo = makeRepo('retarget-during-manual-push');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService('retarget-during-manual-push', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/310';
    const push = service.pushPrFix.bind(service);
    service.pushPrFix = async (job, sha) => {
      forge.state.baseBranch = 'release';
      return push(job, sha);
    };
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'blocked');
      assert.match(final.error, /目标分支或目标提交已变化.*请重新审查该 PR/);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(llm.reviewCalls(), 1);
      pass('successful manual push requires a fresh review when the PR target changes');
    } finally {
      await service.dispose?.();
    }
  }

  for (const [label, baseChange] of [
    ['unchanged base', {}],
    ['retargeted branch at the same SHA', { baseBranch: 'release' }],
    ['advanced base SHA on the same branch', { baseSha: 'a'.repeat(40) }],
    ['missing base SHA', { baseSha: undefined }],
  ]) {
    const repo = makeRepo(`resume-post-push-${label.replaceAll(' ', '-')}`);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(`resume-post-push-${label.replaceAll(' ', '-')}`, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/309';
    const prDiffForReview = service.prDiffForReview.bind(service);
    let diffCalls = 0;
    service.prDiffForReview = async (job, pr) => {
      diffCalls += 1;
      if (diffCalls === 1) job.pauseRequested = true;
      return prDiffForReview(job, pr);
    };
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const paused = await service.statusPr(url, { waitSeconds: 10 });
      assert.equal(paused.status, 'paused');
      assert.equal(paused.fixRounds[0].pushed, true);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), paused.pr.headSha);
      const fetchChecks = forge.fetchChecks.bind(forge);
      forge.fetchChecks = async (...args) => ({ ...await fetchChecks(...args), ...baseChange });

      await service.resumePr(url);
      const final = await waitTerminal(service, url);
      if (label === 'unchanged base') {
        assert.equal(final.status, 'clean');
        assert.equal(diffCalls, 2);
        assert.equal(llm.reviewCalls(), 2);
      } else {
        assert.equal(final.status, 'blocked');
        assert.match(final.error, /请重新审查该 PR/);
        assert.equal(final.fixRounds[0].pushed, true);
        assert.equal(final.reviewRounds.length, 1);
        assert.equal(diffCalls, 1);
        assert.equal(llm.reviewCalls(), 1);
      }
      pass(`post-push review resume checks the ${label}`);
    } finally {
      await service.dispose?.();
    }
  }

  for (const outcome of ['accepted', 'accepted_then_advanced', 'rejected', 'stale', 'unknown', 'cancelled', 'aborted']) {
    const repo = makeRepo(`push-${outcome}`);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(`push-${outcome}`, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/308';
    const push = service.pushPrFix.bind(service);
    const runPrGit = service.runPrGit.bind(service);
    let verificationUnavailable = false;
    let pushAttempts = 0;
    service.runPrGit = async (job, args, options) => {
      if (verificationUnavailable && args[0] === 'fetch' && args[2] === 'refs/heads/fix/math') {
        throw new Error('Remote source ref unavailable');
      }
      return runPrGit(job, args, options);
    };
    const interrupted = outcome === 'cancelled' || outcome === 'aborted';
    const stale = outcome === 'stale';
    service.pushPrFix = async (job, sha) => {
      pushAttempts += 1;
      assert.equal(job.fixRounds[0].pushed, null);
      if (outcome !== 'rejected' && !stale) {
        await push(job, sha);
      }
      if (stale || outcome === 'accepted_then_advanced') {
        git(repo.seed, ['pull', '--ff-only', 'origin', 'fix/math']);
        writeFileSync(path.join(repo.seed, 'README.md'), 'Concurrent branch update\n', 'utf8');
        git(repo.seed, ['commit', '-am', 'docs: update readme']);
        git(repo.seed, ['push', 'origin', 'fix/math']);
        if (stale) await push(job, sha);
      }
      if (interrupted) {
        job.cancelRequested = outcome === 'cancelled';
        const error = new Error('Interrupted after remote accepted the push');
        if (outcome === 'aborted') error.name = 'AbortError';
        throw error;
      }
      verificationUnavailable = outcome === 'unknown';
      throw new Error('Push connection lost');
    };
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      let final = await service.statusPr(url, { waitSeconds: 10 });
      const { commitSha } = final.fixRounds[0];
      if (interrupted) {
        assert.equal(final.status, 'cancelled');
        assert.equal(final.fixRounds[0].status, 'cancelled');
        assert.equal(final.fixRounds[0].pushed, null);
        assert.match(final.message, /推送结果尚未确认/);
        assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), commitSha);
        assert.equal(llm.reviewCalls(), 1);
        assert.equal(forge.state.submissions.length, 1);
        pass(`manual advisory preserves an unknown push result when ${outcome} after acceptance`);
        continue;
      }
      if (outcome === 'unknown') {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          assert.equal(final.status, 'paused');
          assert.equal(final.fixRounds[0].pushed, null);
          assert.equal(final.issues[0].status, 'fixing');
          assert.equal(llm.reviewCalls(), 1);
          assert.equal(forge.state.submissions.length, 1);
          verificationUnavailable = attempt === 0;
          await service.resumePr(url);
          final = await service.statusPr(url, { waitSeconds: 10 });
        }
      }
      assert.equal(final.status, 'clean');
      assert.equal(pushAttempts, 1);
      assert.equal(llm.fixCalls(), 1);
      if (stale) {
        assert.equal(final.fixRounds[0].status, 'fix_failed');
        assert.equal(final.fixRounds[0].pushed, false);
        assert.equal(final.issues[0].status, 'advisory');
        assert.match(final.message, /已保留.*重新审查最新提交/);
        assert.equal(final.pr.headSha, repo.headSha);
        const job = await service.loadPr(url);
        assert.equal(git(job.workspaceDir, ['rev-parse', 'HEAD']), commitSha);
        assert.equal(git(repo.seed, ['bundle', 'list-heads', path.join(job.dir, `manual-fix-${commitSha}.bundle`)]), `${commitSha} HEAD`);
        assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), git(repo.seed, ['rev-parse', 'HEAD']));
        assert.equal(llm.reviewCalls(), 1);
        assert.equal(forge.state.submissions.length, 1);
      } else if (outcome === 'rejected') {
        assert.equal(final.fixRounds[0].status, 'push_failed');
        assert.equal(final.fixRounds[0].pushed, false);
        assert.equal(final.pr.headSha, repo.headSha);
        assert.equal(llm.reviewCalls(), 1);
      } else {
        assert.equal(final.fixRounds[0].pushed, true);
        const remoteHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/math']);
        assert.equal(final.reviewRounds.at(-1).headSha, remoteHead);
        if (outcome === 'accepted_then_advanced') {
          assert.notEqual(remoteHead, commitSha);
          assert.match(JSON.stringify(llm.calls.at(-1).request), /Concurrent branch update/);
        } else {
          assert.equal(remoteHead, commitSha);
        }
        assert.equal(final.issues[0].status, 'resolved');
        assert.equal(llm.reviewCalls(), 2);
      }
      pass(`manual advisory push rejection reconciles the ${outcome} remote result`);
    } finally {
      await service.dispose?.();
    }
  }

  console.log(`All advisory fix tests passed (${passed} scenarios).`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
