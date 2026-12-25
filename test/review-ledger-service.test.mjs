import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

// 服务级集成测试：用真实 git 仓库 + 假 forge/模型跑完整的 PR 审查流程，
// 验证问题台账、时间线数据、日志事件和 PR 评论在 passed / push_failed / fixing /
// round2 / max_rounds / issues_found / 继续修复 等场景下的口径一致。
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-ledger-service-'));
const selection = { provider: 'fake-provider', model: 'fake-model', reasoningEffort: 'medium' };
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS review ledger service ${name}${details ? `: ${details}` : ''}`);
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
  writeFileSync(path.join(seed, 'src', 'evals.js'), 'export const evaluations = [];\n', 'utf8');
  writeFileSync(path.join(seed, 'src', 'score.js'), 'export const scores = [];\n', 'utf8');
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
  const state = {
    headSha: repo.headSha,
    submissions: [],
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
    async submitReview(ref, request) {
      state.submissions.push({ ref, request });
      return { ok: true, url: `https://github.com/acme/demo/pull/${ref.number}#pullrequestreview-2001` };
    },
  };
}

const HIGH = { severity: 'high', title: 'add 返回差值', file: 'src/math.js', line: 2, description: 'add(2, 3) 返回 -1 而不是 5。', suggestion: '改回 a + b。' };
const ADV_A = { severity: 'medium', title: 'Recorded evaluations remain marked pending', file: 'src/evals.js', line: 12, description: '已记录的评估一直停留在 pending。', suggestion: '在结果写入时更新状态。' };
const ADV_B = { severity: 'medium', title: 'Score export includes assignments excluded from project scoring', file: 'src/score.js', line: 40, description: '导出成绩时包含了不计分作业。', suggestion: '导出前过滤不计分作业。' };
const GOOD_FIX = { summary: '把减法改回加法', edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a + b;' }] };

function makeLlm({ reviews, fixes = [], fixGates = [] }) {
  const calls = [];
  const reviewQueue = [...reviews];
  const fixQueue = [...fixes];
  const gates = [...fixGates];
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
          const gate = gates.shift();
          if (gate) await (typeof gate === 'function' ? gate() : gate);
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
    snapshot = await service.statusPr(url);
    if (snapshot && snapshot.status !== 'running' && !snapshot.commenting
      && !['none', 'pending'].includes(snapshot.commentStatus)) return snapshot;
    await delay(20);
  }
  throw new Error(`Timed out waiting for terminal PR review: ${JSON.stringify(snapshot && { status: snapshot.status, phase: snapshot.phase, message: snapshot.message, error: snapshot.error, commentStatus: snapshot.commentStatus })}`);
}

async function waitFor(service, url, predicate, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  while (Date.now() < deadline) {
    snapshot = await service.statusPr(url);
    if (snapshot && predicate(snapshot)) return snapshot;
    await delay(15);
  }
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(snapshot && { status: snapshot.status, phase: snapshot.phase, fixRounds: snapshot.fixRounds && snapshot.fixRounds.map((item) => item.status), issues: snapshot.issues && snapshot.issues.map((item) => item.status) })}`);
}

try {
  // TC-TL-01 / TC-TL-12: two review rounds, clean after one fix push; history and advisory remain visible.
  {
    const repo = makeRepo('passed');
    const url = 'https://github.com/acme/demo/pull/201';
    const forge = makeForge(repo);
    const first = { verdict: 'issues', summary: '首轮发现 3 个问题', findings: [ADV_A, ADV_B, HIGH] };
    const second = { verdict: 'clean', summary: '阻塞问题已修复，仍有非阻塞建议', findings: [ADV_A] };
    const llm = makeLlm({ reviews: [first, second], fixes: [GOOD_FIX] });
    const service = makeService('passed', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.deepEqual(final.fixRounds[0].issueNos, [3]);
      assert.equal(final.fixRounds[0].summary, GOOD_FIX.summary, 'legacy summary field stays available for old consumers');

      assert.equal(final.issues.length, 3);
      assert.deepEqual(final.issues.map((item) => item.no), [1, 2, 3]);
      assert.deepEqual(final.issues.map((item) => item.status), ['advisory', 'resolved', 'resolved']);
      const byNo = Object.fromEntries(final.issues.map((item) => [item.no, item]));
      assert.match(byNo[2].note, /第 2 轮复审未再报告/);
      assert.match(byNo[3].note, /第 2 轮复审未再报告/);
      assert.equal(byNo[3].resolvedByRound, 2);
      assert.equal(byNo[1].resolvedByRound, null, 'an advisory issue that was never fixed has no resolvedByRound');

      // Every round keeps its original findings; their statuses are decorated from the current ledger.
      assert.deepEqual(final.reviewRounds[0].findings.map((item) => item.no), [1, 2, 3]);
      assert.deepEqual(final.reviewRounds[0].findings.map((item) => item.status), ['advisory', 'resolved', 'resolved']);
      assert.equal(final.reviewRounds[1].findings.length, 1);
      assert.equal(final.reviewRounds[1].findings[0].no, 1);
      assert.equal(final.reviewRounds[1].findings[0].status, 'advisory');
      assert.match(final.reviewRounds[1].findings[0].note, /第 2 轮复审仍报告/);

      assert.equal(final.ledgerSummary.total, 3);
      assert.equal(final.ledgerSummary.resolved, 2);
      assert.equal(final.ledgerSummary.advisory, 1);
      const chip = (status) => final.ledgerSummary.chips.find((item) => item.status === status);
      assert.equal(chip('resolved').label, '已解决');
      assert.equal(chip('resolved').count, 2);
      assert.equal(chip('advisory').count, 1);
      assert.match(final.ledgerSummary.note, /阻塞问题均已解决/);
      assert.match(final.ledgerSummary.note, /剩 1 条非阻塞建议/);

      // Legacy mirror plus structured events.
      assert.ok(final.logEvents.length > 0);
      assert.ok(final.logs.length > 0);
      assert.ok(final.logEvents.some((event) => event.level === 'success' && /复审通过/.test(event.text)));
      assert.ok(final.logEvents.some((event) => event.source === 'fix' && event.round === 1 && event.level === 'success' && /已推送修复/.test(event.text)));
      const seqs = final.logEvents.map((event) => event.seq);
      assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b), 'logEvents stay ordered by seq');

      const body = forge.state.submissions[0].request.body;
      assert.equal(final.commentStatus, 'published');
      assert.equal(body, final.commentBody);
      assert.match(body, /### 问题与处理结果/);
      assert.match(body, /### 审查与修复记录/);
      assert.match(body, /\| #3 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 已解决：第 2 轮复审未再报告 \|/);
      assert.match(body, /\| #2 \| MEDIUM \| src\/score\.js:40 \| Score export includes assignments excluded from project scoring \| 已解决：第 2 轮复审未再报告 \|/);
      assert.match(body, /\| #1 \| MEDIUM \| src\/evals\.js:12 \| Recorded evaluations remain marked pending \| 建议：第 2 轮复审仍报告 · 不阻塞合并 \|/);
      assert.match(body, /- \*\*第 1 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 3 个问题：#1 Recorded evaluations remain marked pending（建议）；#2 Score export includes assignments excluded from project scoring（已解决）；#3 add 返回差值（已解决）/);
      assert.match(body, /- \*\*第 1 轮修复\*\*：处理 #3；已推送 `[0-9a-f]{7}`/);
      assert.match(body, /- \*\*第 2 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 1 个问题：#1 Recorded evaluations remain marked pending（建议）/);
      assert.match(body, /由 DSH 代码审查插件自动生成/);

      // Snapshot is persisted with ledger and structured logs, not only in memory.
      const saved = JSON.parse(await fs.readFile(path.join(service.prStateDir(url), 'state.json'), 'utf8'));
      assert.equal(saved.schemaVersion, 2);
      assert.equal(saved.issues.length, 3);
      assert.ok(saved.logEvents.length > 0);
      pass('passed: two rounds keep history and resolve unreported issues by re-review', JSON.stringify({ issues: final.issues.map((item) => `${item.no}:${item.status}`), reviews: final.reviewRounds.length, events: final.logEvents.length }));
    } finally {
      service.dispose();
    }
  }

  // TC-TL-02: push rejected; the blocking issue must stay unresolved with the local commit and raw git output in technical.
  {
    const repo = makeRepo('push-fail');
    const url = 'https://github.com/acme/demo/pull/202';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [{ verdict: 'issues', summary: '发现阻塞缺陷', findings: [HIGH] }], fixes: [GOOD_FIX] });
    const service = makeService('push-fail', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.seed });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'push_failed');
      assert.equal(final.issues.length, 1);
      const issue = final.issues[0];
      assert.equal(issue.no, 1);
      assert.equal(issue.status, 'unresolved');
      assert.equal(issue.reason, 'push_failed');
      assert.notEqual(issue.status, 'resolved');
      assert.notEqual(issue.status, 'pending_review');
      assert.match(issue.note, /推送失败/);
      assert.match(issue.note, /尚未复审/);
      const fix = final.fixRounds[0];
      assert.equal(fix.status, 'push_failed');
      assert.equal(fix.pushed, false);
      assert.match(fix.commitSha, /^[0-9a-f]{40}$/);
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(final.reviewRounds[0].findings[0].status, 'unresolved');
      assert.match(final.ledgerSummary.note, /流程在推送阶段停止/);

      const errorEvent = final.logEvents.find((event) => event.source === 'fix' && event.phase === 'push' && event.level === 'error');
      assert.ok(errorEvent, 'push failure must emit an error event');
      assert.match(errorEvent.text, /^推送失败：/);
      assert.match(errorEvent.detail, /本地提交 [0-9a-f]{7} 已保留，尚未复审/);
      assert.match(errorEvent.next, /重新推送/);
      assert.ok(typeof errorEvent.technical === 'string' && /Git push .*失败/.test(errorEvent.technical), 'raw git error is kept only in technical');
      assert.doesNotMatch(errorEvent.text, /git push 失败|error:|fatal:/, 'readable title must not contain raw git output');

      const body = forge.state.submissions[0].request.body;
      assert.match(body, /\*\*审查结论：\*\* 修复已提交到本地，但推送到 PR 源分支失败/);
      assert.match(body, /\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 未解决：修复已提交到本地 [0-9a-f]{7}，但推送失败，尚未复审 \|/);
      assert.match(body, /- \*\*第 1 轮修复\*\*：处理 #1；推送失败：[^\n]*本地提交 `[0-9a-f]{7}`，尚未复审/);
      assert.doesNotMatch(body, /已解决：/);
      pass('push_failed: unresolved blocking issue is never marked resolved', JSON.stringify({ issue: issue.status, fix: fix.status, technical: errorEvent.technical.length }));
    } finally {
      service.dispose();
    }
  }

  // TC-TL-03: observe the fixing snapshot while the model is held; the running event finalizes in place.
  {
    const repo = makeRepo('fixing');
    const url = 'https://github.com/acme/demo/pull/203';
    const forge = makeForge(repo);
    let releaseFix;
    const gate = new Promise((resolve) => { releaseFix = resolve; });
    const llm = makeLlm({
      reviews: [
        { verdict: 'issues', summary: '发现 1 个阻塞问题和 2 条建议', findings: [ADV_A, ADV_B, HIGH] },
        { verdict: 'clean', summary: '修复通过', findings: [] },
      ],
      fixes: [GOOD_FIX],
      fixGates: [gate],
    });
    const service = makeService('fixing', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const during = await waitFor(service, url, (snap) => snap.phase === 'fixing'
        && snap.fixRounds.some((item) => item.status === 'running')
        && snap.logEvents.some((event) => event.source === 'fix' && event.level === 'running'), 'fixing snapshot');
      assert.equal(during.status, 'running');
      assert.equal(during.fixRounds.length, 1);
      assert.equal(during.fixRounds[0].status, 'running');
      assert.equal(during.fixRounds[0].round, 1);
      assert.deepEqual(during.fixRounds[0].issueNos, [3]);
      const blockingIssue = during.issues.find((item) => item.no === 3);
      assert.equal(blockingIssue.status, 'fixing');
      assert.match(blockingIssue.note, /第 1 轮自动修复进行中/);
      assert.equal(during.issues.filter((item) => item.status === 'advisory').length, 2);
      const fixingChip = during.ledgerSummary.chips.find((item) => item.status === 'fixing');
      assert.equal(fixingChip.count, 1);
      assert.equal(during.ledgerSummary.chips.find((item) => item.status === 'advisory').count, 2);
      assert.match(during.ledgerSummary.note, /第 1 轮修复进行中：正在处理 #3/);

      const lastEvent = during.logEvents[during.logEvents.length - 1];
      assert.equal(lastEvent.level, 'running');
      assert.equal(lastEvent.source, 'fix');
      assert.equal(lastEvent.round, 1);
      assert.match(lastEvent.text, /正在修复 1 个阻塞问题/);
      const runningEventId = lastEvent.id;
      const duringCount = during.logEvents.length;
      assert.equal(during.logEvents.filter((event) => event.id === runningEventId).length, 1);

      releaseFix();
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.logEvents.filter((event) => event.id === runningEventId).length, 1, 'running event must be updated in place, not duplicated');
      const finishedEvent = final.logEvents.find((event) => event.id === runningEventId);
      assert.notEqual(finishedEvent.level, 'running');
      assert.ok(final.logEvents.length >= duringCount, 'completion only appends new events');
      assert.equal(final.issues.find((item) => item.no === 3).status, 'resolved');
      pass('fixing: issues and fix card show running state and finalize in place', JSON.stringify({ duringEvents: duringCount, finalEvents: final.logEvents.length, eventId: runningEventId }));
    } finally {
      releaseFix();
      service.dispose();
    }
  }

  // TC-TL-04: a recurring issue keeps its number while a new one gets the next number; round 1 card data stays intact.
  {
    const repo = makeRepo('round2');
    const url = 'https://github.com/acme/demo/pull/204';
    const forge = makeForge(repo);
    const first = { verdict: 'issues', summary: '首轮 3 个问题', findings: [ADV_A, ADV_B, HIGH] };
    const recurring = { ...HIGH, title: 'add 返回差值而非和值' };
    const fresh = { severity: 'high', title: 'sub 返回了错误的结果', file: 'src/math.js', line: 6, description: 'sub(5, 2) 返回 7 而不是 3。', suggestion: '改为返回 a - b。' };
    const second = { verdict: 'issues', summary: '第 2 轮复审：仍存在 #3，并新增 #4', findings: [ADV_A, recurring, fresh] };
    const clean = { verdict: 'clean', summary: '第 2 轮修复通过', findings: [] };
    let releaseSecondFix;
    const secondGate = new Promise((resolve) => { releaseSecondFix = resolve; });
    const secondFix = { summary: '第二轮修复', edits: [{ file: 'src/math.js', oldText: '  return a + b;', newText: '  return a + b; // fixed in round 2' }] };
    const llm = makeLlm({ reviews: [first, second, clean], fixes: [GOOD_FIX, secondFix], fixGates: [null, secondGate] });
    const service = makeService('round2', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const during = await waitFor(service, url, (snap) => snap.fixRounds.length === 2 && snap.fixRounds[1].status === 'running' && snap.issues.filter((item) => item.status === 'fixing').length === 2, 'second round fixing snapshot');
      assert.equal(during.reviewRounds.length, 2);
      assert.equal(during.reviewRounds[0].findings.length, 3, 'round 1 card keeps all its original findings');
      assert.equal(during.reviewRounds[1].findings.length, 3);

      const byNo = Object.fromEntries(during.issues.map((item) => [item.no, item]));
      assert.equal(during.issues.length, 4);
      assert.deepEqual(during.issues.map((item) => item.no), [1, 2, 3, 4]);
      assert.equal(byNo[1].status, 'advisory');
      assert.equal(byNo[2].status, 'resolved');
      assert.match(byNo[2].note, /第 2 轮复审未再报告/);
      assert.equal(byNo[3].status, 'fixing');
      assert.match(byNo[3].note, /第 2 轮复审再次报告 · 正在第 2 轮修复/);
      assert.equal(byNo[3].title, HIGH.title, 'first title is preserved');
      assert.ok(byNo[3].aliases.includes(recurring.title), 'paraphrase is recorded as alias');
      assert.equal(byNo[4].status, 'fixing');
      assert.equal(byNo[4].firstRound, 2);
      assert.equal(byNo[4].title, fresh.title);
      assert.equal(during.fixRounds[1].round, 2);
      assert.deepEqual(during.fixRounds[1].issueNos, [3, 4]);
      assert.equal(during.reviewRounds[0].findings.find((item) => item.no === 3).status, 'fixing', 'historical card shows current ledger status');
      assert.equal(during.reviewRounds[1].findings.find((item) => item.no === 4).no, 4);

      const chip = (status) => during.ledgerSummary.chips.find((item) => item.status === status);
      assert.equal(chip('fixing').count, 2);
      assert.equal(chip('resolved').count, 1);
      assert.equal(chip('advisory').count, 1);
      assert.equal(chip('fixing').label, '修复中');
      assert.equal(chip('resolved').label, '已解决');

      releaseSecondFix();
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.reviewRounds.length, 3);
      assert.equal(final.fixRounds.length, 2);
      // 非阻塞建议同样按「后续复审未再报告」判定：第 3 轮 clean 没有报告 #1，因此它也转为已解决。
      assert.deepEqual(final.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:resolved', '3:resolved', '4:resolved']);
      assert.match(final.issues[0].note, /第 3 轮复审未再报告/);
      const body = forge.state.submissions[0].request.body;
      assert.match(body, /\| #1 \| MEDIUM \| src\/evals\.js:12 \| Recorded evaluations remain marked pending \| 已解决：第 3 轮复审未再报告 \|/);
      assert.match(body, /\| #3 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 已解决：第 3 轮复审未再报告 \|/);
      assert.match(body, /\| #4 \| HIGH \| src\/math\.js:6 \| sub 返回了错误的结果 \| 已解决：第 3 轮复审未再报告 \|/);
      // 评论是最终状态的快照：第 2 轮记录里的状态取自台账当前状态（第 3 轮 clean 后 #1 也已解决）。
      assert.match(body, /\*\*第 2 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 3 个问题：#1 Recorded evaluations remain marked pending（已解决）；#3 add 返回差值而非和值（已解决）；#4 sub 返回了错误的结果（已解决）/);
      assert.match(body, /\*\*第 3 轮审查\*\*（提交 `[0-9a-f]{7}`）：未发现问题/);
      assert.doesNotMatch(body, /发现 0 个问题/);
      pass('round2: recurring issue keeps number, new issue gets new number', JSON.stringify({ during: during.issues.map((item) => `${item.no}:${item.status}`), final: final.issues.map((item) => `${item.no}:${item.status}`) }));
    } finally {
      releaseSecondFix();
      service.dispose();
    }
  }

  // TC-TL-05: max rounds exhausted; the still-reported blocking issue is still_open with reason max_rounds.
  {
    const repo = makeRepo('max-rounds');
    const url = 'https://github.com/acme/demo/pull/205';
    const forge = makeForge(repo);
    const first = { verdict: 'issues', summary: '发现阻塞缺陷', findings: [HIGH] };
    const second = { verdict: 'issues', summary: '复审仍发现同一缺陷', findings: [{ ...HIGH, title: 'add 仍然返回差值' }] };
    const llm = makeLlm({ reviews: [first, second], fixes: [GOOD_FIX] });
    const service = makeService('max-rounds', { forge, llm, config: { maxRounds: 1 } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'max_rounds');
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.issues.length, 1);
      const issue = final.issues[0];
      assert.equal(issue.no, 1);
      assert.equal(issue.status, 'still_open');
      assert.equal(issue.reason, 'max_rounds');
      assert.match(issue.note, /第 2 轮复审再次报告/);
      assert.match(issue.note, /已达最大修复轮次/);
      assert.notEqual(issue.status, 'resolved');
      assert.equal(final.reviewRounds[1].findings[0].no, 1);
      assert.equal(final.reviewRounds[1].findings[0].status, 'still_open');
      assert.equal(final.ledgerSummary.chips.find((item) => item.status === 'still_open').label, '仍存在');
      assert.match(final.ledgerSummary.note, /已达最大修复轮次/);

      const warning = final.logEvents.find((event) => event.level === 'warning' && /已达到最大修复轮次/.test(event.text));
      assert.ok(warning, 'max rounds warning event must exist');
      assert.match(warning.detail, /仍未解决：#1/);
      assert.equal(warning.source, 'review');
      assert.equal(warning.round, 2);

      const body = forge.state.submissions[0].request.body;
      assert.match(body, /\*\*审查结论：\*\* 达到最大修复轮次（1 轮），仍有 1 个阻塞问题/);
      assert.match(body, /\| #1 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 仍存在：第 2 轮复审再次报告 · 已达最大修复轮次 \|/);
      assert.doesNotMatch(body, /已解决：/);
      pass('max_rounds: exhausted flow keeps still_open issues and reports warning', JSON.stringify({ issue: issue.status, reason: issue.reason, events: final.logEvents.length }));
    } finally {
      service.dispose();
    }
  }

  {
    const repo = makeRepo('renamed-blocker');
    const url = 'https://github.com/acme/demo/pull/209';
    const file = 'src/renamed math.js';
    const llm = makeLlm({ reviews: [
      { verdict: 'issues', summary: 'Initial blocker', findings: [HIGH] },
      { verdict: 'issues', summary: 'Blocker survives rename', findings: [{ ...HIGH, file }] },
    ] });
    const service = makeService('renamed-blocker', { forge: makeForge(repo), llm, config: { maxRounds: 1 } });
    service.runFix = async (job) => {
      await fs.rename(path.join(job.workspaceDir, HIGH.file), path.join(job.workspaceDir, file));
      return 'Renamed file';
    };
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'max_rounds');
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.deepEqual(final.issues.map(({ no, status, file }) => ({ no, status, file })), [
        { no: 1, status: 'still_open', file },
      ]);
      assert.equal(final.reviewRounds[1].findings[0].no, 1);
      pass('a real Git rename retains the re-reported blocker number');
    } finally {
      service.dispose();
    }
  }

  // TC-TL-12: manual read-only review (auto-fix disabled) still produces a consistent ledger table and comment.
  {
    const repo = makeRepo('manual');
    const url = 'https://github.com/acme/demo/pull/206';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [{ verdict: 'issues', summary: '发现 1 个阻塞问题和 2 条建议', findings: [ADV_A, ADV_B, HIGH] }] });
    const service = makeService('manual', { forge, llm });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare, autoFix: false });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'issues_found');
      assert.equal(final.reviewRounds.length, 1);
      assert.equal(final.fixRounds.length, 0);
      assert.deepEqual(final.issues.map((item) => `${item.no}:${item.status}`), ['1:advisory', '2:advisory', '3:open']);
      assert.equal(final.issues[2].note, '首次发现（第 1 轮）');
      assert.equal(final.ledgerSummary.chips.find((item) => item.status === 'open').label, '待修复');
      assert.match(final.ledgerSummary.note, /发现 1 个阻塞问题，未开启自动修复/);
      assert.equal(final.fixRounds.length, 0);
      const body = forge.state.submissions[0].request.body;
      assert.match(body, /\*\*审查结论：\*\* 发现 1 个阻塞问题（未启用自动修复）/);
      assert.match(body, /\| #3 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 待修复：首次发现（第 1 轮） \|/);
      assert.match(body, /\*\*修复轮次：\*\* 已执行 0 轮/);
      assert.match(body, /- \*\*第 1 轮审查\*\*（提交 `[0-9a-f]{7}`）：发现 3 个问题：#1 Recorded evaluations remain marked pending（建议）；#2 Score export includes assignments excluded from project scoring（建议）；#3 add 返回差值（待修复）/);
      assert.doesNotMatch(body, /第 1 轮修复/);
      pass('PR comment: result table and per-round record match ledger states', JSON.stringify({ status: final.status, issues: final.issues.map((item) => `${item.no}:${item.status}`) }));
    } finally {
      service.dispose();
    }
  }

  // 继续修复：max_rounds 终态在同一任务内追加预算，保留编号、已解决状态、时间线，并重新发布 PR 评论。
  {
    const repo = makeRepo('continue');
    const url = 'https://github.com/acme/demo/pull/207';
    const forge = makeForge(repo);
    const first = { verdict: 'issues', summary: '发现 1 条建议和 1 个阻塞缺陷', findings: [ADV_A, HIGH] };
    const second = { verdict: 'issues', summary: '第 2 轮复审仍报告同一阻塞缺陷', findings: [{ ...HIGH, title: 'add 仍然返回差值' }] };
    const third = { verdict: 'clean', summary: '继续修复后复审通过', findings: [] };
    const secondFix = {
      summary: '为 add 增加修复标记',
      edits: [{ file: 'src/math.js', oldText: '  return a + b;\n}', newText: '  return a + b; // verified in round 2\n}' }],
    };
    const llm = makeLlm({ reviews: [first, second, third], fixes: [GOOD_FIX, secondFix] });
    const service = makeService('continue', { forge, llm, config: { maxRounds: 1 } });
    try {
      const started = await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const exhausted = await waitTerminal(service, url);
      assert.equal(exhausted.status, 'max_rounds');
      assert.equal(exhausted.jobId, started.jobId);
      assert.equal(exhausted.maxRounds, 1);
      assert.equal(exhausted.reviewRounds.length, 2);
      assert.equal(exhausted.fixRounds.length, 1);
      assert.equal(exhausted.fixRounds[0].status, 'pushed');
      assert.deepEqual(exhausted.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:still_open']);
      assert.equal(exhausted.issues[0].resolvedByRound, 2, 'advisory #1 was not reported by round 2 re-review');
      assert.equal(exhausted.issues[1].no, 2, 'blocking issue #2 keeps its number');
      assert.equal(exhausted.issues[1].reason, 'max_rounds');
      assert.equal(forge.state.submissions.length, 1);
      const exhaustedBody = forge.state.submissions[0].request.body;
      assert.match(exhaustedBody, /\*\*审查结论：\*\* 达到最大修复轮次（1 轮），仍有 1 个阻塞问题/);
      assert.match(exhaustedBody, /\| #2 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 仍存在：第 2 轮复审再次报告 · 已达最大修复轮次 \|/);

      // 远端 head 已变化时拒绝继续，且不改动保存的任务状态与预算。
      forge.state.headSha = 'f'.repeat(40);
      await assert.rejects(service.continuePr(url), /PR 已有新的提交，无法沿用当前审查结论继续修复/);
      const afterHeadMismatch = await service.statusPr(url);
      assert.equal(afterHeadMismatch.status, 'max_rounds');
      assert.equal(afterHeadMismatch.maxRounds, 1);
      assert.equal(afterHeadMismatch.jobId, exhausted.jobId);
      assert.equal(afterHeadMismatch.fixRounds.length, 1);
      assert.equal(afterHeadMismatch.commentStatus, 'published');

      // 单任务上限 10 轮：达到上限后不再允许追加。
      const liveJob = service.prJobs.get(url);
      const pushedHead = exhausted.fixRounds[0].commitSha;
      assert.match(pushedHead, /^[0-9a-f]{40}$/);
      forge.state.headSha = pushedHead;
      liveJob.maxRounds = 10;
      await assert.rejects(service.continuePr(url), /已达到单任务最大修复轮次上限（10 轮），无法继续追加/);
      liveJob.maxRounds = 1;
      assert.equal(liveJob.status, 'max_rounds');

      // 同一任务追加 3 轮预算：1 → 4，继续修复第 2 轮。
      const continuing = await service.continuePr(url);
      assert.equal(continuing.status, 'running');
      assert.equal(continuing.jobId, exhausted.jobId, 'continue keeps the same job');
      assert.equal(continuing.maxRounds, 4, 'budget extends by 3 rounds');
      assert.equal(continuing.reviewRounds.length, 2, 'previous review rounds are kept');
      assert.equal(continuing.fixRounds.length, 1, 'previous fix rounds are kept');
      assert.deepEqual(continuing.issues.map((item) => item.no), [1, 2], 'issue numbers continue without renumbering');
      const budgetEvent = continuing.logEvents.find((event) => event.phase === 'budget');
      assert.ok(budgetEvent, 'budget extension must be logged as a structured event');
      assert.equal(budgetEvent.level, 'success');
      assert.match(budgetEvent.text, /追加 3 轮修复预算：上限 1 → 4 轮/);
      assert.match(budgetEvent.detail, /沿用第 2 轮审查结论/);
      assert.ok(continuing.logs.some((line) => /用户追加 3 轮修复预算：上限 1 → 4/.test(line)), 'legacy log mirror keeps the budget extension');

      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      assert.equal(final.jobId, exhausted.jobId);
      assert.equal(final.maxRounds, 4);
      assert.equal(final.reviewRounds.length, 3);
      assert.equal(final.fixRounds.length, 2);
      assert.equal(final.fixRounds[1].round, 2);
      assert.equal(final.fixRounds[1].status, 'pushed');
      assert.equal(final.fixRounds[1].pushed, true);
      assert.equal(final.fixRounds[1].summary, secondFix.summary);
      assert.deepEqual(final.fixRounds[1].issueNos, [2]);
      assert.equal(final.commits.length, 2);
      assert.equal(final.issues.length, 2, 'continue reuses the ledger instead of creating new issues');
      assert.deepEqual(final.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:resolved']);
      assert.match(final.issues[1].note, /第 3 轮复审未再报告/);
      assert.equal(final.issues[1].resolvedByRound, 3);
      assert.equal(final.issues[0].resolvedByRound, 2);
      // 历史轮次卡片的 findings 状态取自台账当前状态：第 3 轮 clean 未再报告 #1，因此它也转为已解决。
      assert.deepEqual(final.reviewRounds[0].findings.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:resolved']);
      assert.equal(final.reviewRounds[1].findings[0].no, 2);
      assert.equal(final.reviewRounds[1].findings[0].status, 'resolved');
      assert.equal(final.reviewRounds[2].findings.length, 0);
      assert.equal(final.ledgerSummary.reviewCount, 3);
      assert.equal(final.ledgerSummary.fixCount, 2);
      assert.ok(final.logEvents.some((event) => event.source === 'fix' && event.round === 2 && event.level === 'success' && /已推送修复/.test(event.text)));
      assert.ok(final.logs.some((line) => /继续修复：沿用第 2 轮审查结论/.test(line)));

      // PR 评论在继续修复完成后重新发布，包含追加后的上限、两轮修复与第三轮复审。
      assert.equal(final.commentStatus, 'published');
      assert.equal(forge.state.submissions.length, 2, 'comment is republished after continuing');
      const body = forge.state.submissions[1].request.body;
      assert.equal(body, final.commentBody);
      assert.match(body, /\*\*修复轮次：\*\* 已执行 2 轮（上限 4 轮，已提交 2 个修复提交）/);
      assert.match(body, /\| #2 \| HIGH \| src\/math\.js:2 \| add 返回差值 \| 已解决：第 3 轮复审未再报告 \|/);
      assert.match(body, /- \*\*第 2 轮修复\*\*：处理 #2；已推送 `[0-9a-f]{7}`/);
      assert.match(body, /- \*\*第 3 轮审查\*\*（提交 `[0-9a-f]{7}`）：未发现问题/);
      assert.doesNotMatch(body, /达到最大修复轮次/);

      const saved = JSON.parse(await fs.readFile(path.join(service.prStateDir(url), 'state.json'), 'utf8'));
      assert.equal(saved.jobId, exhausted.jobId);
      assert.equal(saved.maxRounds, 4);
      assert.equal(saved.issues.length, 2);
      assert.equal(saved.fixRounds.length, 2);
      assert.equal(saved.reviewRounds.length, 3);

      // 只有 max_rounds 状态可以继续；已通过后拒绝继续，且不新建任务。
      await assert.rejects(service.continuePr(url), /只有仍有待处理阻塞问题的 PR 审查可以继续修复/);
      assert.equal((await service.statusPr(url)).jobId, exhausted.jobId);
      assert.equal((await service.statusPr(url)).status, 'clean');
      pass('continue: same job extends budget 1 → 4, keeps issue numbers, history and republishes comment', JSON.stringify({ jobId: final.jobId, maxRounds: final.maxRounds, reviews: final.reviewRounds.length, fixes: final.fixRounds.length, issues: final.issues.map((item) => `${item.no}:${item.status}`), submissions: forge.state.submissions.length }));
    } finally {
      service.dispose();
    }
  }

  // 手动修复建议后的复审发现新的阻塞问题：issues_found 停在待修复，可直接继续修复；
  // 不追加预算、不重新调用审查模型，且手动修复不占用自动修复预算。
  {
    const repo = makeRepo('continue-pending');
    const url = 'https://github.com/acme/demo/pull/208';
    const forge = makeForge(repo);
    const advisoryMath = {
      severity: 'medium',
      title: 'subtract 参数命名不清',
      file: 'src/math.js',
      line: 1,
      description: '参数 a、b 命名过于笼统，难以看出含义。',
      suggestion: '把参数改名为 left 与 right。',
    };
    const initialReview = { verdict: 'clean', summary: '首轮通过，仅有 1 条非阻塞建议。', findings: [advisoryMath] };
    const manualReReview = { verdict: 'issues', summary: '建议已解决，但发现新的阻塞问题。', findings: [HIGH] };
    const stillBlocking = { verdict: 'issues', summary: '复审仍报告同一阻塞缺陷。', findings: [{ ...HIGH, title: 'add 仍然返回差值' }] };
    const finalClean = { verdict: 'clean', summary: '阻塞问题已修复，复审通过。', findings: [] };
    const manualFix = {
      summary: '把参数改名为 left 与 right',
      edits: [{ file: 'src/math.js', oldText: 'export function add(a, b) {', newText: 'export function add(left, right) {' }],
    };
    const autoFix1 = {
      summary: '第一次自动修复尝试',
      edits: [{ file: 'src/math.js', oldText: '  return a - b;', newText: '  return a - b; // auto attempt 1' }],
    };
    const autoFix2 = {
      summary: '第二次自动修复尝试',
      edits: [{ file: 'src/math.js', oldText: '  return a - b; // auto attempt 1', newText: '  return a - b; // auto attempt 2' }],
    };
    const autoFix3 = {
      summary: '第三次自动修复把减法改回加法',
      edits: [{ file: 'src/math.js', oldText: '  return a - b; // auto attempt 2', newText: '  return a + b;' }],
    };
    const llm = makeLlm({
      reviews: [initialReview, manualReReview, stillBlocking, stillBlocking, finalClean],
      fixes: [manualFix, autoFix1, autoFix2, autoFix3],
    });
    const service = makeService('continue-pending', { forge, llm, config: { maxRounds: 3 } });
    const pushPrFix = service.pushPrFix.bind(service);
    service.pushPrFix = async (job) => {
      await pushPrFix(job);
      forge.state.headSha = git(repo.bare, ['rev-parse', `refs/heads/${job.branch}`]);
    };
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const initial = await waitTerminal(service, url);
      assert.equal(initial.status, 'clean');
      assert.equal(initial.maxRounds, 3);
      assert.equal(initial.reviewRounds.length, 1);
      assert.equal(initial.fixRounds.length, 0);
      assert.equal(llm.reviewCalls(), 1);

      await service.fixAdvisoryPr(url, 1, { jobId: initial.jobId, issueId: initial.issues[0].id });
      const before = await waitTerminal(service, url);
      assert.equal(before.status, 'issues_found', JSON.stringify({ message: before.message, error: before.error }));
      assert.equal(before.jobId, initial.jobId, 'manual advisory fix stays in the same job');
      assert.equal(before.autoFix, true);
      assert.equal(before.maxRounds, 3, 'manual advisory fix does not change the automatic budget');
      assert.equal(before.reviewRounds.length, 2);
      assert.equal(before.fixRounds.length, 1);
      assert.equal(before.fixRounds[0].round, 2);
      assert.equal(before.fixRounds[0].mode, 'manual_advisory');
      assert.equal(before.fixRounds[0].pushed, true);
      assert.deepEqual(before.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:open']);
      assert.equal(before.issues[0].resolvedByRound, 3);
      assert.equal(before.issues[1].reason, null);
      assert.equal(before.blockingFindings.length, 1);
      assert.match(before.message, /流程停在待修复.*「修复问题」/);
      assert.match(before.ledgerSummary.note, /自动修复已开启.*继续修复/);
      assert.ok(before.logEvents.some((event) => /可点击「修复问题」/.test(event.next || '')), 'pending blocking event must point to the dock action');
      assert.equal(before.commentStatus, 'published');
      assert.match(before.commentBody, /发现 1 个阻塞问题（待继续修复）/);
      assert.equal(llm.reviewCalls(), 2);
      assert.equal(llm.fixCalls(), 1);

      // 远端 head 已变化时拒绝继续，不修改任务、预算或台账。
      forge.state.headSha = 'e'.repeat(40);
      await assert.rejects(service.continuePr(url), /PR 已有新的提交，无法沿用当前审查结论继续修复/);
      const afterMismatch = await service.statusPr(url);
      assert.equal(afterMismatch.status, 'issues_found');
      assert.equal(afterMismatch.jobId, initial.jobId);
      assert.equal(afterMismatch.maxRounds, 3);
      assert.equal(afterMismatch.fixRounds.length, 1);
      assert.equal(afterMismatch.reviewRounds.length, 2);
      assert.deepEqual(afterMismatch.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:open']);

      forge.state.headSha = before.fixRounds[0].commitSha;
      const continuing = await service.continuePr(url);
      assert.equal(continuing.status, 'running');
      assert.equal(continuing.jobId, initial.jobId, 'continue keeps the same job');
      assert.equal(continuing.maxRounds, 3, 'pending continue with remaining budget does not add budget');
      assert.equal(continuing.reviewRounds.length, 2);
      assert.equal(continuing.fixRounds.length, 1);
      assert.deepEqual(continuing.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:open']);

      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ message: final.message, error: final.error }));
      assert.equal(final.jobId, initial.jobId);
      assert.equal(final.maxRounds, 3);
      assert.equal(final.reviewRounds.length, 5);
      assert.deepEqual(final.reviewRounds.map((item) => item.round), [0, 2, 3, 4, 5]);
      assert.equal(final.fixRounds.length, 4);
      assert.deepEqual(final.fixRounds.map((item) => `${item.round}:${item.mode || 'auto'}:${item.status}`), [
        '2:manual_advisory:pushed',
        '3:auto:pushed',
        '4:auto:pushed',
        '5:auto:pushed',
      ]);
      assert.equal(final.commits.length, 4);
      assert.deepEqual(final.issues.map((item) => `${item.no}:${item.status}`), ['1:resolved', '2:resolved']);
      assert.equal(final.issues[0].resolvedByRound, 3);
      assert.equal(final.issues[1].resolvedByRound, 6);
      assert.equal(final.issues[1].lastFixRound, 5);
      assert.equal(final.issues[1].reopenCount || 0, 0);
      assert.equal(llm.reviewCalls(), 5, 'continue reuses saved review; only 1 model review per new pushed head');
      assert.equal(llm.fixCalls(), 4, '1 manual fix + 3 automatic fixes within the unchanged 3-round budget');
      assert.ok(final.logs.some((line) => /继续修复：沿用第 3 轮审查结论，进入后续修复/.test(line)));
      assert.ok(final.logs.some((line) => /不追加预算/.test(line)));
      assert.ok(final.logEvents.some((event) => event.text === '沿用第 3 轮审查结论，进入后续修复'
        && /修复预算上限仍为 3 轮/.test(event.detail || '')), 'continue event must explain the reused review and unchanged budget');
      assert.equal(final.logEvents.some((event) => event.phase === 'budget'), false, 'pending continue must not add budget');
      assert.equal(final.commentStatus, 'published');
      assert.equal(forge.state.submissions.length, 3, 'initial, manual re-review and final continue each publish once');
      assert.equal(forge.state.submissions[2].request.body, final.commentBody);
      pass('continue pending: issues_found directly fixes blocking work without re-review, budget or job reset', JSON.stringify({
        jobId: final.jobId,
        maxRounds: final.maxRounds,
        reviews: final.reviewRounds.map((item) => item.round),
        fixes: final.fixRounds.map((item) => `${item.round}:${item.mode || 'auto'}`),
        issues: final.issues.map((item) => `${item.no}:${item.status}`),
        reviewCalls: llm.reviewCalls(),
      }));
    } finally {
      service.dispose();
    }
  }

  // 自动修复关闭时，issues_found 仍不提供继续修复，服务端也拒绝。
  {
    const repo = makeRepo('continue-readonly');
    const url = 'https://github.com/acme/demo/pull/209';
    const forge = makeForge(repo);
    const blockingReview = { verdict: 'issues', summary: '发现 1 个阻塞问题。', findings: [HIGH] };
    const llm = makeLlm({ reviews: [blockingReview], fixes: [] });
    const service = makeService('continue-readonly', { forge, llm, config: { prAutoFix: false } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const snapshot = await waitTerminal(service, url);
      assert.equal(snapshot.status, 'issues_found');
      assert.equal(snapshot.autoFix, false);
      assert.match(snapshot.ledgerSummary.note, /未开启自动修复/);
      await assert.rejects(service.continuePr(url), /本次审查未开启自动修复，无法继续修复/);
      const after = await service.statusPr(url);
      assert.equal(after.status, 'issues_found');
      assert.equal(after.jobId, snapshot.jobId);
      assert.equal(after.fixRounds.length, 0);
      assert.equal(llm.fixCalls(), 0);
      pass('continue pending: auto-fix disabled still refuses to continue');
    } finally {
      service.dispose();
    }
  }

  // 自动修复失败（blocked）后仍可在同一任务内重试同一轮：沿用原审查结论、不追加预算、不重新审查。
  {
    const repo = makeRepo('continue-failed-fix');
    const url = 'https://github.com/acme/demo/pull/210';
    const forge = makeForge(repo);
    const blockingReview = { verdict: 'issues', summary: '发现 1 个阻塞问题。', findings: [HIGH] };
    const finalClean = { verdict: 'clean', summary: '重试修复后复审通过。', findings: [] };
    const llm = makeLlm({
      reviews: [blockingReview, finalClean],
      fixes: [GOOD_FIX, GOOD_FIX],
      fixGates: [() => { throw new Error('模拟 Codex 修复进程退出（退出码 1）'); }],
    });
    const service = makeService('continue-failed-fix', { forge, llm, config: { maxRounds: 3 } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const failed = await waitTerminal(service, url);
      assert.equal(failed.status, 'blocked', JSON.stringify({ message: failed.message, error: failed.error }));
      assert.equal(failed.autoFix, true);
      assert.equal(failed.maxRounds, 3);
      assert.equal(failed.reviewRounds.length, 1);
      assert.equal(failed.fixRounds.length, 1);
      assert.equal(failed.fixRounds[0].round, 1);
      assert.equal(failed.fixRounds[0].status, 'failed');
      assert.equal(failed.fixRounds[0].pushed, false);
      assert.match(failed.fixRounds[0].error, /模拟 Codex 修复进程退出/);
      assert.match(failed.error, /模拟 Codex 修复进程退出/);
      assert.deepEqual(failed.issues.map((item) => item.status), ['open']);
      assert.equal(failed.issues[0].reason, 'fix_failed');
      assert.match(failed.message, /PR 修复失败，请查看错误信息后重试/);
      assert.match(failed.ledgerSummary.note, /重试修复/);
      assert.ok(failed.logEvents.some((event) => /重试修复/.test(event.next || '')), '失败事件应指引重试修复');
      assert.equal(failed.reviewRounds.length, 1);
      assert.equal(llm.reviewCalls(), 1);
      assert.equal(llm.fixCalls(), 0);
      assert.equal(failed.commentStatus, 'published');

      // 远端出现新提交时不能拿旧审查结论重试，任务保持 blocked 且失败记录不被覆盖。
      forge.state.headSha = 'e'.repeat(40);
      await assert.rejects(service.continuePr(url), /PR 已有新的提交，无法沿用当前审查结论继续修复/);
      const afterMismatch = await service.statusPr(url);
      assert.equal(afterMismatch.status, 'blocked');
      assert.equal(afterMismatch.jobId, failed.jobId);
      assert.equal(afterMismatch.maxRounds, 3);
      assert.equal(afterMismatch.fixRounds.length, 1);
      assert.equal(afterMismatch.fixRounds[0].status, 'failed');
      assert.match(afterMismatch.fixRounds[0].error, /模拟 Codex/);

      forge.state.headSha = repo.headSha;
      const retrying = await service.continuePr(url);
      assert.equal(retrying.status, 'running');
      assert.equal(retrying.jobId, failed.jobId);
      assert.equal(retrying.maxRounds, 3, '重试失败轮次不追加预算');
      assert.equal(retrying.fixRounds.length, 1);
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ message: final.message, error: final.error }));
      assert.equal(final.jobId, failed.jobId);
      assert.equal(final.maxRounds, 3);
      assert.equal(final.fixRounds.length, 1, '重试复用同一轮修复记录');
      assert.equal(final.fixRounds[0].round, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].error, null);
      assert.equal(final.fixRounds[0].technicalError, null);
      assert.deepEqual(final.issues.map((item) => item.status), ['resolved']);
      assert.deepEqual(final.reviewRounds.map((item) => item.round), [0, 1]);
      assert.equal(llm.reviewCalls(), 2, '仅首次审查与推送后的复审调用模型，重试沿用原审查结论');
      assert.equal(llm.fixCalls(), 1, '失败的模型调用不计入已完成的修复');
      assert.equal(final.commits.length, 1);
      assert.ok(final.logs.some((line) => /用户请求重试失败的第 1 轮修复/.test(line)));
      assert.equal(final.logEvents.some((event) => event.phase === 'budget'), false, '重试不应追加预算');
      assert.ok(final.logEvents.some((event) => event.text === '沿用第 1 轮审查结论，进入后续修复'), '重试应沿用第 1 轮审查结论');
      assert.equal(final.commentStatus, 'published');
      pass('continue failed fix: blocked automatic fix retries the same round without re-review or extra budget', JSON.stringify({
        jobId: final.jobId, reviewRounds: final.reviewRounds.length, fixRounds: final.fixRounds.length,
        reviewCalls: llm.reviewCalls(), fixCalls: llm.fixCalls(),
      }));
    } finally {
      service.dispose();
    }
  }

  // 审查阶段失败导致的 blocked（并非自动修复失败）不提供重试修复。
  {
    const repo = makeRepo('continue-blocked-review');
    const url = 'https://github.com/acme/demo/pull/211';
    const forge = makeForge(repo);
    const llm = makeLlm({ reviews: [], fixes: [] });
    const service = makeService('continue-blocked-review', { forge, llm, config: { maxRounds: 3 } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const blocked = await waitFor(service, url, (snapshot) => snapshot.status === 'blocked', 'blocked review failure');
      assert.equal(blocked.status, 'blocked');
      assert.match(blocked.error, /unexpected review call/);
      assert.equal(blocked.fixRounds.length, 0);
      await assert.rejects(service.continuePr(url), /只有仍有待处理阻塞问题的 PR 审查可以继续修复/);
      const after = await service.statusPr(url);
      assert.equal(after.status, 'blocked');
      assert.equal(after.jobId, blocked.jobId);
      assert.equal(after.maxRounds, 3);
      assert.equal(after.fixRounds.length, 0);
      pass('continue failed fix: blocked review failures stay non-retryable');
    } finally {
      service.dispose();
    }
  }

  // 真实子进程超时：runCodex 必须标记 timedOut 并终止挂起进程；修复/审查入口给出可操作文案而非回显 prompt。
  {
    const timeoutDir = path.join(root, 'fake-timeout-codex');
    await fs.mkdir(timeoutDir, { recursive: true });
    await fs.writeFile(path.join(timeoutDir, 'exec'), 'setInterval(() => {}, 1000);\n', 'utf8');
    const service = makeService('fix-timeout', { forge: null, llm: null });
    service.resolveCodexExecutable = async () => process.execPath;
    const job = {
      model: '', dir: timeoutDir, codexCwd: timeoutDir, workspaceDir: timeoutDir, repoPath: timeoutDir,
      engine: 'codex', branch: 'fix/add', scope: 'branch', base: 'main', targetBranch: 'main',
      logs: [], logEvents: [], logSeq: 0, cancelRequested: false, children: new Set(), abortController: new AbortController(),
    };
    try {
      const startedAt = Date.now();
      const raw = await service.runCodex(job, {
        sandbox: 'read-only', argsBase: [], prompt: 'timeout probe', cwd: timeoutDir,
        timeoutMs: 500, allowBypass: false, stage: 'timeout probe',
      });
      const elapsed = Date.now() - startedAt;
      assert.equal(raw.timedOut, true);
      assert.equal(raw.aborted, false);
      assert.notEqual(raw.code, 0);
      assert.ok(elapsed < 10000, `挂起进程应在超时后尽快被终止，实际用时 ${elapsed}ms`);
      pass('runCodex marks timedOut and terminates a hanging child process', JSON.stringify({ elapsedMs: elapsed, code: raw.code }));

      service.runCodex = async () => ({
        code: 1, stdout: 'Reading prompt from stdin... Open AI Codex v0.167.0', stderr: '', timedOut: true, aborted: false,
      });
      await assert.rejects(service.runFix(job, 1, [HIGH], null), (error) => {
        assert.equal(error.code, 'ETIMEDOUT');
        assert.match(error.message, /Codex 修复超时：超过 20 分钟未完成/);
        assert.match(error.message, /重试修复/);
        assert.doesNotMatch(error.message, /Reading prompt/);
        return true;
      });
      await assert.rejects(service.runFix(job, 2, [ADV_A], null, { mode: 'manual_advisory' }),
        /Codex 定向修复超时：超过 20 分钟未完成/);
      await assert.rejects(service.runCodexPrReview(job, 'prompt', null), (error) => {
        assert.equal(error.code, 'ETIMEDOUT');
        assert.match(error.message, /Codex PR 审查超时/);
        assert.match(error.message, /重新审查/);
        return true;
      });
      await assert.rejects(service.runReview(job, 1), (error) => {
        assert.equal(error.code, 'ETIMEDOUT');
        assert.match(error.message, /Codex 第 1 轮审查超时/);
        assert.match(error.message, /查看技术详情后重新审查/);
        return true;
      });
      pass('timeout failures surface actionable retry messages without echoing the prompt');
    } finally {
      service.dispose();
    }
  }

  // Codex 自动修复超时：auto 模式回退 DSH 模型，在同一轮完成修复，不增加审查轮次。
  {
    const repo = makeRepo('fallback-fix-timeout');
    const url = 'https://github.com/acme/demo/pull/212';
    const forge = makeForge(repo);
    const blockingReview = { verdict: 'issues', summary: '发现 1 个阻塞问题。', findings: [HIGH] };
    const finalClean = { verdict: 'clean', summary: 'DSH 回退修复后复审通过。', findings: [] };
    const llm = makeLlm({ reviews: [finalClean], fixes: [GOOD_FIX] });
    const service = makeService('fallback-fix-timeout', { forge, llm });
    service.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
    service.runCodexPrReview = async () => blockingReview;
    service.runCodex = async () => ({ code: null, stdout: '', stderr: '', timedOut: true, aborted: false });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ status: final.status, error: final.error, logs: final.logs.slice(-8) }));
      assert.equal(final.engine, 'dsh');
      assert.equal(final.lastEngineFallback?.from, 'codex');
      assert.equal(final.lastEngineFallback?.to, 'dsh');
      assert.equal(final.lastEngineFallback?.kind, 'runtime');
      assert.match(final.lastEngineFallback?.reason || '', /Codex 修复超时/);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].pushed, true);
      assert.equal(final.fixRounds[0].engine, 'dsh');
      assert.equal(final.fixRounds[0].engineLabel, 'DSH 模型（fake-provider/fake-model）');
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(llm.reviewCalls(), 1);
      assert.ok(final.logs.some((line) => /第 1 轮修复：Codex 未能完成（Codex 修复超时，已终止进程），自动回退 DSH 模型/.test(line)));
      assert.ok(final.logEvents.some((event) => event.level === 'warning'
        && /Codex 未能完成，已自动回退 DSH 模型 fake-provider\/fake-model/.test(event.text || '')
        && /不增加审查轮次/.test(event.next || '')));
      const pushedHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/add']);
      assert.notEqual(pushedHead, repo.headSha);
      assert.equal(final.pr.headSha, pushedHead);
      pass('fallback fix: timed-out Codex repair is finished by DSH in the same round', JSON.stringify({
        reason: final.lastEngineFallback.reason, reviewCalls: llm.reviewCalls(), fixCalls: llm.fixCalls(),
      }));
    } finally {
      service.dispose();
    }
  }

  // Codex 正常退出但没有产生文件改动：auto 模式回退 DSH 模型在同一轮重试。
  {
    const repo = makeRepo('fallback-fix-nochange');
    const url = 'https://github.com/acme/demo/pull/213';
    const forge = makeForge(repo);
    const blockingReview = { verdict: 'issues', summary: '发现 1 个阻塞问题。', findings: [HIGH] };
    const finalClean = { verdict: 'clean', summary: 'DSH 回退修改后复审通过。', findings: [] };
    const llm = makeLlm({ reviews: [finalClean], fixes: [GOOD_FIX] });
    const service = makeService('fallback-fix-nochange', { forge, llm });
    service.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
    service.runCodexPrReview = async () => blockingReview;
    service.runCodex = async () => ({ code: 0, stdout: '无需改动', stderr: '', timedOut: false, aborted: false });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ status: final.status, error: final.error, logs: final.logs.slice(-8) }));
      assert.equal(final.engine, 'dsh');
      assert.equal(final.lastEngineFallback?.kind, 'runtime');
      assert.match(final.lastEngineFallback?.reason || '', /Codex 修复轮次未产生任何文件改动/);
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].engine, 'dsh');
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(llm.reviewCalls(), 1);
      assert.ok(final.logs.some((line) => /Codex 修复轮次未产生任何文件改动.*自动回退 DSH 模型/.test(line)));
      pass('fallback fix: no-change Codex repair falls back to DSH in the same round');
    } finally {
      service.dispose();
    }
  }

  // Codex 超时前已把问题改好：DSH 检查现有工作副本后确认无需补充修改，调用方按真实文件改动继续测试/提交，不误报失败。
  {
    const repo = makeRepo('fallback-partial-work');
    const url = 'https://github.com/acme/demo/pull/214';
    const forge = makeForge(repo);
    const blockingReview = { verdict: 'issues', summary: '发现 1 个阻塞问题。', findings: [HIGH] };
    const finalClean = { verdict: 'clean', summary: '回退检查确认现有修复有效，复审通过。', findings: [] };
    const alreadyFixedFix = {
      summary: 'Codex 已把减法改回加法，现有工作副本无需进一步修改。',
      edits: [],
      existingFixComplete: true,
    };
    const llm = makeLlm({ reviews: [finalClean], fixes: [alreadyFixedFix] });
    const service = makeService('fallback-partial-work', { forge, llm });
    service.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
    service.runCodexPrReview = async () => blockingReview;
    service.runCodex = async (job) => {
      // 模拟真实 Codex 在超时被杀前已落盘完整修复，但进程没有返回可解析的成功结果。
      await fs.writeFile(path.join(job.workspaceDir, 'src', 'math.js'), 'export function add(a, b) {\n  return a + b;\n}\n', 'utf8');
      return { code: null, stdout: 'Reading prompt from stdin...', stderr: '', timedOut: true, aborted: false };
    };
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean', JSON.stringify({ status: final.status, error: final.error, logs: final.logs.slice(-8) }));
      assert.equal(final.engine, 'dsh');
      assert.equal(final.lastEngineFallback?.kind, 'runtime');
      assert.equal(final.fixRounds.length, 1);
      assert.equal(final.fixRounds[0].status, 'pushed');
      assert.equal(final.fixRounds[0].engine, 'dsh');
      assert.equal(final.fixRounds[0].engineLabel, 'DSH 模型（fake-provider/fake-model）');
      assert.match(final.fixRounds[0].summary || '', /无需进一步修改/);
      assert.equal(final.reviewRounds.length, 2);
      assert.equal(llm.fixCalls(), 1);
      assert.equal(final.issues[0].status, 'resolved');
      assert.ok(final.logs.some((line) => /DSH 模型检查现有改动后未提出额外修改/.test(line)));
      const pushedHead = git(repo.bare, ['rev-parse', 'refs/heads/fix/add']);
      assert.notEqual(pushedHead, repo.headSha);
      assert.equal(git(repo.bare, ['show', 'fix/add:src/math.js']), 'export function add(a, b) {\n  return a + b;\n}');
      pass('fallback fix: DSH confirms the complete edits already left by a timed-out Codex in the same round');
    } finally {
      service.dispose();
    }
  }

  // 显式 codex 不自动切换；auto 且 DSH 也失败时保留两边原因，方便用户定位。
  {
    const guardDir = path.join(root, 'fallback-guard');
    await fs.mkdir(guardDir, { recursive: true });
    const jobBase = {
      dir: guardDir, codexCwd: guardDir, workspaceDir: guardDir, repoPath: guardDir,
      branch: 'fix/add', scope: 'branch', base: 'main', targetBranch: 'main',
      logs: [], logEvents: [], logSeq: 0, cancelRequested: false, children: new Set(), abortController: new AbortController(),
    };
    const failingLlm = {
      async *stream() { throw new Error('DSH provider offline'); },
    };
    const explicit = makeService('fallback-explicit', { forge: null, llm: failingLlm, config: { engine: 'codex' } });
    explicit.runCodex = async () => ({ code: 1, stdout: '', stderr: 'Codex exploded', timedOut: false, aborted: false });
    try {
      const job = { ...jobBase, engine: 'codex', engineMode: 'codex', modelSelection: selection };
      await assert.rejects(explicit.runFix(job, 1, [HIGH], null), /Codex 修复失败（退出码 1）：Codex exploded/);
      assert.equal(job.engine, 'codex');
      assert.equal(job.lastEngineFallback, undefined);
      pass('fallback fix: explicit codex does not switch to DSH');
    } finally {
      explicit.dispose();
    }
    const auto = makeService('fallback-double-failure', { forge: null, llm: failingLlm, config: { engine: 'auto' } });
    auto.runCodex = async () => ({ code: 1, stdout: '', stderr: 'Codex exploded', timedOut: false, aborted: false });
    try {
      const job = { ...jobBase, engine: 'codex', engineMode: 'auto', modelSelection: selection, round: 1 };
      await assert.rejects(auto.runFix(job, 1, [HIGH], null), (error) => {
        assert.match(error.message, /Codex 修复失败.*Codex exploded/);
        assert.match(error.message, /已自动回退 DSH 模型，但 DSH 修复仍失败.*DSH 模型调用失败.*DSH provider offline/);
        return true;
      });
      assert.equal(job.engine, 'dsh');
      assert.equal(job.lastEngineFallback?.kind, 'runtime');
      assert.match(job.lastEngineFallback?.reason || '', /Codex 修复进程异常退出（退出码 1）/);
      assert.match(job.logs.join('\n'), /自动回退 DSH 模型 fake-provider\/fake-model/);
      pass('fallback fix: when DSH also fails both causes are preserved', JSON.stringify({ reason: job.lastEngineFallback.reason }));
    } finally {
      auto.dispose();
    }
  }

  // 目标文件不存在的非阻塞建议自动标记为过期，并禁止单条/批量定向修复。
  {
    const repo = makeRepo('stale-advisory');
    const url = 'https://github.com/acme/demo/pull/209';
    const forge = makeForge(repo);
    const missing = { ...ADV_A, title: '建议修改已删除文件', file: 'src/review-service.js' };
    const existing = { ...ADV_A, title: '现存文件建议', file: 'src/math.js' };
    const review = { verdict: 'clean', summary: '有 2 条建议', findings: [missing, existing] };
    const llm = makeLlm({ reviews: [review] });
    const service = makeService('stale-advisory', { forge, llm, config: { autoFix: false } });
    try {
      await service.startPr({ url, modelSelection: selection, remoteUrl: repo.bare, autoFix: false });
      const final = await waitTerminal(service, url);
      assert.equal(final.status, 'clean');
      const job = service.prJobs.get(url);
      job.readOnly = false; // autoFix:false starts read-only in v3.7.0; manual advisory fix needs a writable review
      job.workspaceDir = repo.seed;
      await service.reconcileStaleAdvisories(job);
      const after = await service.statusPr(url);
      const staleIssue = after.issues.find((item) => item.file === 'src/review-service.js');
      const okIssue = after.issues.find((item) => item.file === 'src/math.js');
      assert.equal(staleIssue.status, 'stale');
      assert.match(staleIssue.note, /目标文件不存在/);
      assert.equal(okIssue.status, 'advisory');
      await assert.rejects(
        service.fixAdvisoryPr(url, staleIssue.no, { jobId: after.jobId, issueId: staleIssue.id }),
        /目标文件不存在，已标记为过期并禁止定向修复/,
      );
      await assert.rejects(
        service.fixAllAdvisoriesPr(url, { jobId: after.jobId, issueIds: [staleIssue.id, okIssue.id] }),
        /目标文件不存在，已标记为过期并禁止定向修复/,
      );
      assert.equal((await service.statusPr(url)).fixRounds.length, 0);
      pass('stale advisory target file is marked stale and blocked from targeted fix');
    } finally {
      service.dispose();
    }
  }

  console.log(`All review ledger service tests passed (${passed} scenarios).`);
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}
