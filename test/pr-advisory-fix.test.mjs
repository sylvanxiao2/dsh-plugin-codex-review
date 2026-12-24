import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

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
  const state = { baseBranch: 'main', baseSha: repo.baseSha, submissions: [] };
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
        title: `fix: add helper (PR #${ref.number})`,
        url: `https://github.com/acme/demo/pull/${ref.number}`,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/math',
        baseBranch: state.baseBranch,
        baseSha: state.baseSha,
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
      && (snapshot.status === 'paused' || !['none', 'pending'].includes(snapshot.commentStatus))) return snapshot;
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
      assert.ok(final.logEvents.some((event) => /手动修复建议 #1/.test(event.text || '')));
      pass('targeted advisory fix resolves the issue after re-review and updates the PR comment', JSON.stringify({ fixRound: final.fixRounds[0].round, commit: final.fixRounds[0].commitSha.slice(0, 7) }));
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

  // 6. auto 模式下手动定向修复的 Codex 超时：回退当前会话 DSH 模型，并在修复记录写入实际引擎。
  for (const scenario of ['manual-fallback', 'manual-fallback-no-op']) {
    const noOp = scenario === 'manual-fallback-no-op';
    const repo = makeRepo(scenario);
    const forge = makeForge(repo);
    const llm = makeLlm({
      reviews: [cleanReview],
      fixes: [noOp ? { edits: [], existingFixComplete: true, summary: 'No further edits' } : advisoryFix],
    });
    const service = makeService(scenario, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/306';
    service.resolveCodexExecutable = async () => 'C:/fake/bin/codex.exe';
    service.runCodexPrReview = async () => advisoryReview;
    service.runCodex = async (job) => {
      writeFileSync(path.join(job.workspaceDir, 'src/math.js'), 'export function incomplete(a, b) {\n');
      git(job.workspaceDir, ['add', 'src/math.js']);
      writeFileSync(path.join(job.workspaceDir, 'partial.txt'), 'unfinished Codex edit');
      return { code: 1, stdout: 'Reading prompt from stdin...', stderr: '', timedOut: true, aborted: false };
    };
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'clean');
      assert.equal(before.engine, 'codex');
      assert.equal(before.fixRounds.length, 0);
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.engine, 'dsh');
      assert.equal(final.lastEngineFallback?.kind, 'runtime');
      assert.match(final.lastEngineFallback?.stage || '', /手动修复建议 #1/);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].mode, 'manual_advisory');
      assert.equal(llm.fixCalls(), 1);
      if (noOp) {
        assert.equal(final.fixRounds[0].status, 'fix_failed');
        assert.equal(final.fixRounds[0].pushed, false);
        assert.equal(final.commits.length, 0);
        assert.equal(final.reviewRounds.length, 1);
        assert.equal(final.issues[0].status, 'advisory');
        assert.equal(git(repo.bare, ['rev-parse', 'refs/heads/fix/math']), repo.headSha);
        pass('a no-op DSH result cannot publish partial timed-out Codex edits');
        continue;
      }
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].engine, 'dsh');
      assert.equal(final.fixRounds[0].engineLabel, 'DSH 模型（fake-provider/fake-model）');
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(llm.reviewCalls(), 1, 'only the DSH re-review runs after the fallback');
      assert.ok(final.logEvents.some((event) => event.level === 'warning' && /自动回退 DSH 模型/.test(event.text || '')));
      assert.match(git(repo.bare, ['show', 'fix/math:src/math.js']), /function add\(left, right\)/);
      assert.equal(git(repo.bare, ['diff', '--name-only', `${repo.headSha}..fix/math`]), 'src/math.js');
      pass('manual advisory fix falls back from timed-out Codex to DSH and records the actual engine', JSON.stringify({
        fixRound: final.fixRounds[0].round, engine: final.fixRounds[0].engineLabel, status: final.issues[0].status,
      }));
    } finally {
      await service.dispose?.();
    }
  }

  // 7. 一键修复全部非阻塞建议：一次模型调用、一个提交、一轮复审，全部解决。
  {
    const repo = makeRepo('fix-all');
    const forge = makeForge(repo);
    const first = { ...advisory, description: '参数 a、b 命名过于笼统。' };
    const second = {
      severity: 'low',
      title: '返回值语义不清',
      file: 'src/math.js',
      line: 2,
      description: '函数名为 add 却返回减法结果。',
      suggestion: '改为返回 left + right。',
    };
    const twoAdvisories = { verdict: 'clean', summary: '有 2 条非阻塞建议。', findings: [first, second] };
    const batchFix = {
      summary: '重命名参数并修正返回值',
      edits: [
        { file: 'src/math.js', oldText: 'export function add(a, b) {', newText: 'export function add(left, right) {' },
        { file: 'src/math.js', oldText: '  return a - b;', newText: '  return left + right;' },
      ],
    };
    const llm = makeLlm({ reviews: [twoAdvisories, cleanReview], fixes: [batchFix] });
    const service = makeService('fix-all', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/307';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'clean');
      assert.equal(before.issues.length, 2);
      assert.deepEqual(before.issues.map((item) => item.status), ['advisory', 'advisory']);
      const ids = before.issues.map((item) => item.id);

      await assert.rejects(() => service.fixAllAdvisoriesPr(url, { jobId: before.jobId, issueIds: [] }), /至少选择一条/);
      await assert.rejects(() => service.fixAllAdvisoriesPr(url, { jobId: before.jobId, issueIds: [...ids, 'missing-id'] }), /状态已变化/);
      await assert.rejects(() => service.fixAllAdvisoriesPr(url, { jobId: 'pr-superseded', issueIds: ids }), /状态已变化/);
      assert.equal(llm.fixCalls(), 0);

      const started = await service.fixAllAdvisoriesPr(url, { jobId: before.jobId, issueIds: ids });
      assert.equal(started.status, 'running');
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.jobId, before.jobId);
      assert.equal(llm.fixCalls(), 1, 'all selected advisories share one model fix call');
      assert.equal(llm.reviewCalls(), 2, 'initial review plus one re-review after the batch push');
      assert.equal(final.fixRounds.length, 1);
      const fix = final.fixRounds[0];
      assert.equal(fix.mode, 'manual_advisory');
      assert.equal(fix.status, 'pushed');
      assert.equal(fix.pushed, true);
      assert.deepEqual(fix.targetIssueIds, ids);
      assert.deepEqual(fix.targetIssueNos, [1, 2]);
      assert.equal(fix.targetIssueId, ids[0], 'legacy single-target fields remain populated');
      assert.equal(fix.targetIssueNo, 1);
      assert.deepEqual(final.issues.map((item) => item.status), ['resolved', 'resolved']);
      assert.deepEqual(final.issues.map((item) => item.manualFixAttempts), [1, 1]);
      assert.equal(final.reviewRounds.length, 2);
      assert.match(git(repo.bare, ['show', 'fix/math:src/math.js']), /return left \+ right;/);
      pass('fix all advisories resolves both in one fix and one re-review', JSON.stringify({
        fixRound: fix.round, commit: fix.commitSha.slice(0, 7), issues: final.issues.map((item) => item.status),
      }));
    } finally {
      await service.dispose?.();
    }
  }

  // 8. 一键修复全部非阻塞建议后仍有 1 条被报告：该条保持非阻塞，可再次定向修复。
  {
    const repo = makeRepo('fix-all-partial');
    const forge = makeForge(repo);
    const first = { ...advisory, title: '参数命名建议', description: '参数 a、b 命名过于笼统。' };
    const second = {
      severity: 'low',
      title: '返回值语义建议',
      file: 'src/math.js',
      line: 2,
      description: '函数名为 add 却返回减法结果。',
      suggestion: '改为返回 left + right。',
    };
    const twoAdvisories = { verdict: 'clean', summary: '有 2 条非阻塞建议。', findings: [first, second] };
    const stillOne = { verdict: 'clean', summary: '仍有 1 条非阻塞建议。', findings: [second] };
    const partialFix = {
      summary: '仅重命名参数',
      edits: [{ file: 'src/math.js', oldText: 'export function add(a, b) {', newText: 'export function add(left, right) {' }],
    };
    const finalFix = {
      summary: '修正返回值',
      edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return left + right;' }],
    };
    const llm = makeLlm({ reviews: [twoAdvisories, stillOne, cleanReview], fixes: [partialFix, finalFix] });
    const service = makeService('fix-all-partial', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/308';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      const ids = before.issues.map((item) => item.id);
      await service.fixAllAdvisoriesPr(url, { jobId: before.jobId, issueIds: ids });
      const afterBatch = await waitTerminal(service, url);
      assert.equal(afterBatch.status, 'clean');
      assert.deepEqual(afterBatch.issues.map((item) => item.status), ['resolved', 'advisory']);
      assert.equal(afterBatch.fixRounds.length, 1);
      const partialOutcome = /#1 已解决.*#2 仍被报告/;
      assert.match(afterBatch.message, partialOutcome);
      assert.ok(afterBatch.logs.some((line) => partialOutcome.test(line)));
      assert.ok(afterBatch.logEvents.some((event) => event.phase === 'finalize' && partialOutcome.test(event.detail)));

      await service.fixAdvisoryPr(url, 2, { jobId: afterBatch.jobId, issueId: ids[1] });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.fixRounds.length, 2);
      assert.deepEqual(final.fixRounds[1].targetIssueNos, [2]);
      assert.deepEqual(final.issues.map((item) => item.status), ['resolved', 'resolved']);
      assert.deepEqual(final.issues.map((item) => item.manualFixAttempts), [1, 2]);
      assert.equal(llm.reviewCalls(), 3, 'initial review plus one re-review per fix');
      pass('partially resolved batch keeps the remaining advisory non-blocking and retryable');
    } finally {
      await service.dispose?.();
    }
  }

  {
    const repo = makeRepo('read-only');
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview] });
    const service = makeService('read-only', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/309';
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare, autoFix: false });
      const before = await waitTerminal(service, url);
      const target = { jobId: before.jobId, issueId: before.issues[0].id };
      await assert.rejects(() => service.fixAdvisoryPr(url, 1, target), /只读模式/);
      await assert.rejects(() => service.fixAllAdvisoriesPr(url, { jobId: target.jobId, issueIds: [target.issueId] }), /只读模式/);

      const job = service.prJobs.get(url);
      job.readOnly = false;
      const fetchChecks = forge.fetchChecks;
      forge.fetchChecks = async (ref) => {
        const snapshot = await fetchChecks(ref);
        job.readOnly = true;
        return snapshot;
      };
      await assert.rejects(() => service.fixAdvisoryPr(url, 1, target), /状态已变化/);
      assert.equal(job.fixRounds.length, 0);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), repo.headSha);
      pass('read-only checks reject single and batch requests, including a change during lookup');
    } finally {
      await service.dispose?.();
    }
  }

  for (const scenario of ['truncated', 'retargeted', 'base-advanced', 'comment-error', 'comment-error-with-blockers']) {
    const repo = makeRepo(scenario);
    const forge = makeForge(repo);
    const blocker = { ...advisory, severity: 'high', title: 'Invalid return value', line: 2 };
    const secondReview = scenario === 'comment-error-with-blockers'
      ? { verdict: 'issues_found', summary: 'Blocking return value issue', findings: [blocker] }
      : cleanReview;
    const llm = makeLlm({ reviews: [advisoryReview, secondReview], fixes: [advisoryFix] });
    const service = makeService(scenario, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/310';
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      if (scenario === 'comment-error-with-blockers') {
        // Keep the job editable while exercising the dock's independent autoFix setting.
        service.prJobs.get(url).autoFix = false;
      }
      if (scenario === 'truncated') {
        service.prDiffForReview = async () => PR_DIFF + '+'.repeat(80_000);
      } else if (scenario === 'retargeted' || scenario === 'base-advanced') {
        const pushPrFix = service.pushPrFix.bind(service);
        service.pushPrFix = async (job) => {
          await pushPrFix(job);
          if (scenario === 'retargeted') forge.state.baseBranch = 'release';
          else forge.state.baseSha = repo.headSha;
        };
      } else {
        service.publishPrComment = async () => { throw new Error('comment publication interrupted'); };
      }

      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      const final = await waitTerminal(service, url);
      assert.equal(final.fixRounds[0].pushed, true);
      if (scenario === 'truncated') {
        assert.equal(final.status, 'blocked');
        assert.match(final.error, /差异截断/);
        assert.equal(final.issues[0].status, 'pending_review');
        assert.equal(final.reviewRounds.length, 2);
        assert.equal(final.reviewRounds.at(-1).diffTruncated, true);
        assert.equal(final.reviewRounds.at(-1).verdict, null);
        assert.match(final.commentBody, /差异已截断，可见部分未发现问题/);
      } else if (scenario.startsWith('comment-error')) {
        assert.equal(final.status, scenario === 'comment-error' ? 'clean' : 'issues_found');
        assert.equal(final.commentStatus, 'failed');
        assert.match(final.commentError, /comment publication interrupted/);
        assert.equal(final.reviewRounds.length, 2);
        if (scenario === 'comment-error-with-blockers') {
          assert.equal(final.autoFix, false);
          assert.match(final.message, /可点击「修复问题」/);
          assert.ok(final.logs.some((line) => /可点击「修复问题」/.test(line)));
          assert.ok(final.logEvents.some((event) => event.phase === 'finalize' && /可点击「修复问题」/.test(event.next)));
        }
      } else {
        assert.equal(final.status, 'blocked');
        assert.match(final.error, /目标分支或目标提交已变化/);
        assert.equal(llm.reviewCalls(), 1);
      }
      pass(scenario);
    } finally {
      await service.dispose?.();
    }
  }

  for (const scenario of ['saved-commit', 'push-accepted', 'retargeted-on-resume']) {
    const repo = makeRepo(scenario);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(scenario, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/311';
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      const pushPrFix = service.pushPrFix.bind(service);
      service.pushPrFix = async (job) => {
        if (scenario === 'saved-commit') {
          writeFileSync(path.join(job.workspaceDir, 'test-output.txt'), 'Untracked test output');
        } else {
          await pushPrFix(job);
        }
        job.pauseRequested = true;
        if (scenario !== 'retargeted-on-resume') throw new Error('push connection interrupted');
      };
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      await service.prJobs.get(url).promise;
      const paused = await service.statusPr(url);
      assert.equal(paused.status, 'paused');
      const saved = paused.fixRounds[0].commitSha;
      assert.ok(saved);
      assert.equal(paused.fixRounds[0].pushed, scenario === 'retargeted-on-resume' ? true : null);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), scenario === 'saved-commit' ? repo.headSha : saved);
      if (scenario === 'retargeted-on-resume') forge.state.baseBranch = 'release';
      if (scenario === 'saved-commit') {
        const runPrGit = service.runPrGit.bind(service);
        service.runPrGit = async (job, args, options) => {
          const result = await runPrGit(job, args, options);
          if (args[0] === 'push') throw new Error('resumed push acknowledgment lost');
          return result;
        };
      }

      await service.resumePr(url);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, scenario === 'retargeted-on-resume' ? 'blocked' : 'clean', final.error);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(llm.reviewCalls(), scenario === 'retargeted-on-resume' ? 1 : 2);
      assert.equal(final.fixRounds[0].commitSha, saved);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), saved);
      pass(scenario);
    } finally {
      await service.dispose?.();
    }
  }

  for (const scenario of ['stale-on-push', 'stale-on-resume', 'stale-during-resumed-push']) {
    const repo = makeRepo(scenario);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(scenario, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/313';
    const advanceRemote = () => {
      git(repo.seed, ['commit', '--allow-empty', '-m', 'Concurrent change']);
      git(repo.seed, ['push', 'origin', 'fix/math']);
    };
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      const pushPrFix = service.pushPrFix.bind(service);
      service.pushPrFix = async (job) => {
        if (scenario === 'stale-on-push') {
          advanceRemote();
          return pushPrFix(job);
        }
        job.pauseRequested = true;
        throw new Error('push interrupted');
      };
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      if (scenario !== 'stale-on-push') {
        assert.equal((await waitTerminal(service, url)).status, 'paused');
        if (scenario === 'stale-on-resume') {
          advanceRemote();
        } else {
          const runPrGit = service.runPrGit.bind(service);
          service.runPrGit = async (job, args, options) => {
            if (args[0] === 'push') advanceRemote();
            return runPrGit(job, args, options);
          };
        }
        await service.resumePr(url);
      }
      await service.prJobs.get(url).promise;
      const final = await service.statusPr(url);
      const savedSha = final.fixRounds[0].commitSha;
      const savedWorkspace = final.workspaceDir;
      const remoteHead = git(repo.seed, ['rev-parse', 'HEAD']);
      assert.equal(final.status, 'blocked');
      assert.equal(final.manualAdvisory, null);
      assert.equal(final.fixRounds[0].pushed, false);
      assert.equal(final.issues[0].status, 'advisory');
      assert.match(final.message, /重新审查/);
      assert.equal(final.commentStatus, 'none');
      assert.equal(forge.state.submissions.length, 1);
      assert.equal(llm.reviewCalls(), 1);
      await assert.rejects(service.resumePr(url), /只有已暂停或已中断/);
      await assert.rejects(service.retryPushPr(url), /只有修复已提交但推送失败/);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), remoteHead);
      assert.notEqual(savedSha, remoteHead);

      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const restarted = await waitTerminal(service, url);
      assert.equal(restarted.pr.headSha, remoteHead);
      await service.preparePrWorkspace(service.prJobs.get(url), restarted.pr);
      const archived = await service.getPrHistoryEntry(before.jobId);
      assert.equal(archived.workspaceDir, savedWorkspace);
      assert.equal(git(savedWorkspace, ['rev-parse', 'HEAD']), savedSha);
      pass(scenario);
    } finally {
      await service.dispose?.();
    }
  }

  for (const scenario of ['cancel-push', 'cancel-push-reconciliation', 'cancel-resumed-push', 'cancel-paused-push']) {
    const repo = makeRepo(scenario);
    const llm = makeLlm({ reviews: [advisoryReview], fixes: [advisoryFix] });
    const service = makeService(scenario, { forge: makeForge(repo), llm });
    const url = 'https://github.com/acme/demo/pull/313';
    const pushStarted = Promise.withResolvers();
    const waitForStop = async (job) => {
      pushStarted.resolve();
      await delay(10000, job.abortController.signal);
    };
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      service.pushPrFix = async (job) => {
        if (scenario === 'cancel-push') return waitForStop(job);
        if (scenario === 'cancel-resumed-push' || scenario === 'cancel-paused-push') job.pauseRequested = true;
        throw new Error('push acknowledgment lost');
      };
      service.reconcileManualAdvisoryPush = waitForStop;
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      if (scenario === 'cancel-resumed-push' || scenario === 'cancel-paused-push') {
        assert.equal((await waitTerminal(service, url)).status, 'paused');
        if (scenario === 'cancel-resumed-push') {
          const runPrGit = service.runPrGit.bind(service);
          service.runPrGit = (job, args, options) => args[0] === 'push'
            ? waitForStop(job) : runPrGit(job, args, options);
          await service.resumePr(url);
        }
      }
      if (scenario !== 'cancel-paused-push') {
        const job = service.prJobs.get(url);
        await Promise.race([pushStarted.promise, job.promise]);
        assert.equal(job.phase, 'pushing');
      }
      const final = await service.cancelPr(url);
      const [fix] = final.fixRounds;
      assert.equal(final.status, 'cancelled');
      assert.equal(final.manualAdvisory, null);
      assert.equal(fix.status, 'cancelled');
      assert.equal(fix.pushed, null);
      assert.match(final.message, /推送结果未知，已保留本地提交/);
      assert.ok(final.logEvents.some((event) => event.text.includes('推送结果未知')));
      assert.equal(git(final.workspaceDir, ['rev-parse', 'HEAD']), fix.commitSha);
      assert.equal(git(repo.bare, ['rev-parse', 'fix/math']), repo.headSha);
      assert.equal(final.issues[0].status, 'advisory');
      assert.equal(llm.reviewCalls(), 1);
      await assert.rejects(service.resumePr(url), /只有已暂停或已中断/);
      pass(scenario);
    } finally {
      await service.dispose?.();
    }
  }

  for (const scenario of ['push-ack-lost', 'push-ack-lost-advanced', 'push-unverified']) {
    const repo = makeRepo(scenario);
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [advisoryReview, cleanReview], fixes: [advisoryFix] });
    const service = makeService(scenario, { forge, llm });
    const url = 'https://github.com/acme/demo/pull/312';
    let fetchUnavailable = false;
    let pushCount = 0;
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      const runPrGit = service.runPrGit.bind(service);
      service.runPrGit = async (job, args, options) => {
        if (args[0] === 'fetch' && fetchUnavailable) throw new Error('remote unavailable');
        if (args[0] === 'push') {
          const saved = JSON.parse(await fs.readFile(path.join(job.dir, 'state.json'), 'utf8'));
          assert.equal(saved.fixRounds[0].pushed, null);
          assert.equal(saved.fixRounds[0].commitSha, git(job.workspaceDir, ['rev-parse', 'HEAD']));
          pushCount += 1;
        }
        return runPrGit(job, args, options);
      };
      const pushPrFix = service.pushPrFix.bind(service);
      service.pushPrFix = async (job) => {
        await pushPrFix(job);
        if (scenario === 'push-ack-lost-advanced') {
          git(repo.seed, ['pull', '--ff-only', 'origin', 'fix/math']);
          writeFileSync(path.join(repo.seed, 'later.txt'), 'concurrent remote update');
          git(repo.seed, ['add', 'later.txt']);
          git(repo.seed, ['commit', '-m', 'Concurrent change']);
          git(repo.seed, ['push', 'origin', 'fix/math']);
        }
        fetchUnavailable = scenario === 'push-unverified';
        throw new Error('push acknowledgment lost');
      };
      await service.fixAdvisoryPr(url, 1, { jobId: before.jobId, issueId: before.issues[0].id });
      let final = await waitTerminal(service, url);
      if (scenario === 'push-unverified') {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          assert.equal(final.status, 'paused');
          assert.equal(final.fixRounds[0].pushed, null);
          assert.equal(final.issues[0].status, 'fixing');
          assert.equal(llm.reviewCalls(), 1);
          fetchUnavailable = attempt === 0;
          await service.resumePr(url);
          final = await waitTerminal(service, url);
        }
      }
      const remoteHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/math']);
      assert.equal(final.status, 'clean', final.error);
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.pr.headSha, remoteHead);
      assert.equal(final.reviewRounds.at(-1).headSha, remoteHead);
      assert.equal(final.issues[0].status, 'resolved');
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(pushCount, 1);
      pass(scenario);
    } finally {
      await service.dispose?.();
    }
  }

  {
    const edits = [];
    const llm = makeLlm({ reviews: [], fixes: [{ summary: 'Applied all suggestions', edits }] });
    const service = makeService('codex-dsh-batch', { forge: {}, llm });
    try {
      const findings = Array.from({ length: 21 }, (_, i) => {
        const no = i + 1;
        const file = `suggestion-${no}.js`;
        const oldText = `const before${no} = ${no};`;
        writeFileSync(path.join(root, file), oldText);
        edits.push({ file, oldText, newText: `const after${no} = ${no};` });
        return { ...advisory, no, title: `Suggestion ${no}`, file };
      });
      let codexPrompt;
      service.runCodex = async (job, { prompt }) => {
        codexPrompt = prompt;
        return { code: 1, timedOut: true };
      };
      service.ensurePrWorkspace = async () => {};
      service.prChangedFiles = async () => [];
      const job = {
        dir: path.join(root, 'state-codex-dsh-batch'), repoPath: root, branch: 'fix/math',
        engine: 'codex', modelSelection: selection, logs: [],
      };
      await service.runFix(job, 2, findings, null, { mode: 'manual_advisory' });
      const codexFindings = codexPrompt.match(/Selected suggestions \(JSON\):\n(\[[\s\S]*?\n\])/)[1];
      assert.deepEqual(JSON.parse(codexFindings).map((item) => item.title), findings.map((item) => item.title));
      assert.equal(job.engine, 'dsh');
      assert.equal(llm.fixCalls(), 1);
      const prompt = llm.calls[0].request.messages[0].content[0].text;
      const serialized = prompt.match(/\n(\[[\s\S]*?\n\])/)[1];
      assert.deepEqual(JSON.parse(serialized).map((item) => item.file), findings.map((item) => item.file));
      for (const { file, oldText, newText } of edits) {
        assert.ok(prompt.includes(`--- FILE: ${file} ---\n${oldText}\n`), file);
        assert.equal(await fs.readFile(path.join(root, file), 'utf8'), newText);
      }
      pass('Codex fallback sends all 21 selected suggestions and their file contents to DSH');
    } finally {
      await service.dispose?.();
    }
  }

  // 9. 误报建议的 oldText 不存在时，跳过该处修改并继续应用同批次的有效修改。
  {
    const repo = makeRepo('fix-all-stale-snippet');
    const forge = makeForge(repo);
    const bogus = {
      severity: 'medium',
      title: '测试断言中的中文字符串疑似损坏',
      file: 'src/math.js',
      line: 2,
      description: '新增断言 `  return a\ufffd\ufffd\ufffd b;` 含有替换字符 U+FFFD，可能导致用例失败。',
      suggestion: '恢复为正确文本。',
    };
    const valid = {
      severity: 'low',
      title: '返回值语义建议',
      file: 'src/math.js',
      line: 2,
      description: '函数名为 add 却返回减法结果。',
      suggestion: '改为返回 left + right。',
    };
    const twoAdvisories = { verdict: 'clean', summary: '有 2 条非阻塞建议。', findings: [bogus, valid] };
    const finalReview = { verdict: 'clean', summary: '全部建议已处理。', findings: [] };
    const fixWithOneStaleEdit = {
      summary: '修复返回值并尝试修正疑似乱码断言',
      edits: [
        { file: 'src/math.js', oldText: '  return a\ufffd\ufffd\ufffd b;', newText: '  return a + b;' },
        { file: 'src/math.js', oldText: '  return a - b;', newText: '  return left + right;' },
      ],
    };
    const llm = makeLlm({ reviews: [twoAdvisories, finalReview], fixes: [fixWithOneStaleEdit] });
    const service = makeService('fix-all-stale-snippet', { forge, llm });
    const url = 'https://github.com/acme/demo/pull/309';
    try {
      await service.autoStartPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const before = await waitTerminal(service, url);
      const fixCall = () => llm.calls.find((item) => item.kind === 'fix');
      assert.equal(fixCall(), undefined);
      await service.fixAllAdvisoriesPr(url, { jobId: before.jobId, issueIds: before.issues.map((item) => item.id) });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ error: final.error, message: final.message }));
      assert.equal(final.fixRounds.length, 1, 'a stale edit must not abort the whole fix round');
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.match(
        (final.logEvents || []).map((item) => `${item.detail || ''} ${item.technical || ''}`).join('\n'),
        /已跳过 1 处无法精确定位的修改/,
      );
      assert.match(git(repo.bare, ['show', 'fix/math:src/math.js']), /return left \+ right;/);
      const fixPrompt = fixCall().request.messages[0].content[0].text;
      assert.match(fixPrompt, /snippetVerified.*false/);
      assert.match(fixPrompt, /skippedFindings/);
      pass('stale oldText from a false-positive finding is skipped instead of failing the batch');
    } finally {
      await service.dispose?.();
    }
  }

  console.log(`All advisory fix tests passed (${passed} scenarios).`);
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
