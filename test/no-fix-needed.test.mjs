import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ISSUE_STATUS, issueNote, resolveFindingsNoFixNeeded } from '../review-ledger.js';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-no-fix-'));
const canonical = 'https://github.com/acme/demo/pull/123';
const modelSelection = { provider: 'fake-provider', model: 'fake-model' };
const evidence = 'The reported issue is already resolved in the current file: portal/api/training_assets/workbench.css contains a global author-level rule [hidden] { display: none !important; }, so no CSS change is needed.';

// 1. 台账：模型确认无需修改时把目标问题收口为已解决并保留证据摘要。
{
  const ledger = {
    version: 2,
    nextNo: 3,
    issues: [
      { id: 'i1', no: 1, status: ISSUE_STATUS.FIXING, severity: 'high', title: 'difControls 被覆盖' },
      { id: 'i2', no: 2, status: ISSUE_STATUS.FIXING, severity: 'high', title: '另一个问题' },
      { id: 'i3', no: 3, status: ISSUE_STATUS.ADVISORY, severity: 'low', title: '建议' },
    ],
    pushedFixRounds: [],
    pushedFixCommits: {},
  };
  const resolved = resolveFindingsNoFixNeeded(ledger, 1, ['i1'], { reason: evidence, headSha: 'abc1234' });
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.FIXING, '不能修改入参');
  assert.equal(resolved.issues[0].status, ISSUE_STATUS.RESOLVED);
  assert.equal(resolved.issues[0].resolvedByRound, 1);
  assert.equal(resolved.issues[0].resolvedHeadSha, 'abc1234');
  assert.equal(resolved.issues[0].lastFixMode, 'no_fix_needed');
  assert.equal(resolved.issues[0].noFixReason, evidence);
  assert.equal(resolved.issues[1].status, ISSUE_STATUS.FIXING);
  assert.equal(resolved.issues[2].status, ISSUE_STATUS.ADVISORY);
  assert.match(issueNote(resolved.issues[0]), /已确认无需修改：.*global author-level rule/);
  console.log('PASS ledger resolves confirmed no-fix-needed findings with evidence');
}

// 2. runDshFix：edits 为空且 noFixNeeded=true 时不再抛错；没有该信号仍按失败处理。
{
  const service = new ReviewService({ stateRoot: path.join(root, 'state-unit') });
  const job = { repoPath: root, logs: [] };
  service.callDshModel = async () => JSON.stringify({
    edits: [], noFixNeeded: true, resolvedFindings: [1], summary: evidence,
  });
  assert.equal(await service.runDshFix(job, 1, [{ no: 1, file: 'missing.css' }]), evidence);
  assert.equal(job.noFixNeededResult.summary, evidence);
  assert.deepEqual(job.noFixNeededResult.nos, [1]);

  service.callDshModel = async () => JSON.stringify({ edits: [], summary: '无法安全修复' });
  await assert.rejects(service.runDshFix(job, 1, [{ no: 1 }]), /未提出可应用的代码修改/);
  assert.equal(job.noFixNeededResult, null);

  // 模型在 summary 中写明「stale / No edit is needed」却漏写 noFixNeeded 字段时，也按证据识别。
  const staleSummary = 'The finding is stale: the current stylesheet already contains a global author rule [hidden] { display: none !important; } near the top, before the [hidden] { display: flex; } declaration. Because it uses !important, it beats the specificity, so no edit is needed.';
  service.callDshModel = async () => JSON.stringify({ edits: [], summary: staleSummary });
  assert.equal(await service.runDshFix(job, 1, [{ no: 1, file: 'workbench.css' }]), staleSummary);
  assert.equal(job.noFixNeededResult.summary, staleSummary);

  service.callDshModel = async () => JSON.stringify({ edits: [], summary: 'This is still a real defect, but no safe fix can be proposed.' });
  await assert.rejects(service.runDshFix(job, 1, [{ no: 1 }]), /未提出可应用的代码修改/);
  assert.equal(job.noFixNeededResult, null);

  service.callDshModel = async () => JSON.stringify({ edits: [], existingFixComplete: true, summary: '已有改动完整' });
  assert.equal(await service.runDshFix(job, 1, [{ no: 1 }], { resumingPartialWork: true }), '已有改动完整');
  assert.equal(job.noFixNeededResult, null, 'Codex 回退确认已有改动时仍走原有指纹/提交流程');
  service.dispose();
  console.log('PASS runDshFix accepts explicit noFixNeeded without changes, rejects plain empty edits');
}

// 3. 端到端 PR 修复流程：模型确认无需修改后，任务正常收口为 clean，无错误横幅。
{
  const forge = {
    changeRequestFromUrl(url) {
      const match = String(url || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)/);
      return match ? { repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' }, number: Number(match[1]) } : undefined;
    },
    changeRequestUrl: () => canonical,
    async fetchChecks() {
      return { headSha: 'abc123def4567890', title: 'fix: controls', url: canonical, author: 'octocat', state: 'open', draft: false, headBranch: 'fix/controls', baseBranch: 'main', additions: 1, deletions: 1 };
    },
    async diff() {
      return 'diff --git a/portal/api/training_assets/workbench.css b/portal/api/training_assets/workbench.css\n@@ -1 +1 @@\n-.difControls { display: flex; }\n+.difControls { display: none; }\n';
    },
    async readDescription() { return { body: 'fix controls' }; },
  };
  let reviewCalls = 0;
  let fixCalls = 0;
  const llm = {
    stream(request) {
      return (async function* () {
        let payload;
        if (reviewCalls > 0 || String(request.messages?.[0]?.content?.[0]?.text || '').includes('Fix ALL blocking findings')) {
          fixCalls += 1;
          payload = { edits: [], noFixNeeded: true, resolvedFindings: [1], summary: evidence };
        } else {
          reviewCalls += 1;
          payload = {
            verdict: 'issues',
            summary: '发现 1 个阻塞问题',
            findings: [{
              severity: 'high',
              title: 'difControls 被全局规则隐藏',
              file: 'portal/api/training_assets/workbench.css',
              line: 41,
              description: '.difControls { display: flex; } 被全局 [hidden] 规则覆盖。',
              suggestion: '移除全局规则。',
            }],
          };
        }
        const text = JSON.stringify(payload);
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
  const service = new ReviewService({
    config: { engine: 'dsh', prAutoFix: false, prComment: false },
    forge,
    llm,
    stateRoot: path.join(root, 'state-pr'),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('no codex'); };
  service.ensurePrWorkspace = async () => {};
  service.prFingerprint = async () => 'same-fingerprint';
  service.publishPrComment = async () => {};
  try {
    await service.startPr({ url: canonical, modelSelection });
    const started = await service.statusPr(canonical, { waitSeconds: 5 });
    assert.equal(started.status, 'issues_found', JSON.stringify({ status: started.status, error: started.error, logs: started.logs.slice(-6) }));
    const job = service.prJobs.get(canonical);
    assert.equal(job.readOnly, true);
    job.readOnly = false;
    await service.fixBlockingPr(canonical);
    const final = await service.statusPr(canonical, { waitSeconds: 5 });
    assert.equal(final.status, 'clean', JSON.stringify({ status: final.status, error: final.error, message: final.message, logs: final.logs.slice(-6) }));
    assert.equal(final.error, null);
    assert.equal(fixCalls, 1);
    assert.equal(reviewCalls, 1, '无需修改时不应再触发一轮复审');
    assert.equal(final.issues.length, 1);
    assert.equal(final.issues[0].status, ISSUE_STATUS.RESOLVED);
    assert.equal(final.issues[0].noFixReason, evidence);
    assert.match(final.issues[0].note, /已确认无需修改/);
    assert.equal(final.fixRounds.length, 1);
    assert.equal(final.fixRounds[0].status, 'no_fix_needed');
    assert.equal(final.fixRounds[0].pushed, false);
    assert.match(final.message, /无需代码修改/);
    assert.doesNotMatch(final.summarizeLedger?.note || '', /中止|待修复/);
    console.log('PASS PR one-shot fix resolves false-positive finding as clean without error');
  } finally {
    service.dispose();
  }
}

await fs.rm(root, { recursive: true, force: true });
