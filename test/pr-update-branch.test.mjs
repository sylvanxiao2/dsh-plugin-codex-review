import http from 'node:http';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { PR_API_PATH, registerPrApiRoute } from '../pr-api.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-update-branch-'));
const url = 'https://github.com/acme/demo/pull/501';
let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`PASS PR update-branch ${name}`);
}

function makeRef(raw) {
  const match = String(raw || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
  if (!match) return undefined;
  return {
    repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' },
    number: Number(match[1]),
  };
}

function makeForge(options = {}) {
  const state = {
    headSha: options.headSha || 'aaa111bbb222',
    mergeability: options.mergeability || 'conflicting',
    branchUpdates: options.branchUpdates || ['merge', 'rebase'],
    checks: 0,
    updates: [],
    expectChanges: 0,
    updateResult: options.updateResult,
  };
  return {
    state,
    changeRequestFromUrl: makeRef,
    changeRequestUrl(ref) { return `https://github.com/acme/demo/pull/${ref.number}`; },
    async fetchChecks() {
      state.checks += 1;
      return {
        headSha: state.headSha,
        title: 'fix: add helper',
        url,
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/math',
        baseBranch: 'main',
        baseSha: 'base000111',
        mergeability: state.mergeability,
        branchUpdates: state.branchUpdates,
        additions: 1,
        deletions: 1,
      };
    },
    async diff() { return 'diff --git a/src/math.js b/src/math.js\n@@ -1,3 +1,3 @@\n-a\n+b\n'; },
    async readDescription() { return { body: 'demo' }; },
    async submitReview() { return { ok: true, url: `${url}#pullrequestreview-1` }; },
    async updateBranch(ref, request) {
      state.updates.push({ ref, request });
      return typeof state.updateResult === 'function' ? state.updateResult(ref, request) : state.updateResult;
    },
    expectChange() { state.expectChanges += 1; },
  };
}

function makeService(forge, stateName, llm) {
  const service = new ReviewService({
    config: { engine: 'auto', prAutoFix: false },
    forge,
    llm: llm || { stream() { throw new Error('LLM should not be called'); } },
    stateRoot: path.join(root, stateName),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  return service;
}

function makeCleanLlm() {
  const response = { verdict: 'clean', summary: 'LGTM', findings: [] };
  return {
    stream() {
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: JSON.stringify(response) };
        yield { type: 'block-end', index: 0, block: { type: 'text', text: JSON.stringify(response) } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

async function seedJob(service, overrides = {}) {
  const job = {
    kind: 'pr',
    prKey: url,
    prUrl: url,
    repoPath: 'acme/demo',
    dir: path.join(root, `job-${Math.random().toString(36).slice(2)}`),
    jobId: 'job-update-branch',
    status: 'issues_found',
    phase: 'done',
    autoFix: false,
    readOnly: false,
    round: 1,
    maxRounds: 10,
    findings: [],
    commits: [],
    logs: [],
    logEvents: [],
    fixRounds: [],
    pr: {
      number: 501,
      title: 'fix: add helper',
      url,
      author: 'octocat',
      state: 'open',
      draft: false,
      headBranch: 'fix/math',
      baseBranch: 'main',
      headSha: 'aaa111bbb222',
      baseSha: 'base000111',
      mergeability: 'conflicting',
      branchUpdates: ['merge', 'rebase'],
    },
    ...overrides,
  };
  service.prJobs.set(url, job);
  await service.save(job);
  return job;
}

try {
  // 1. PR 快照透传并规范化 mergeability / branchUpdates
  {
    const forge = makeForge({ mergeability: 'conflicting', branchUpdates: ['merge', 'unsupported', 'rebase'] });
    const service = makeService(forge, 'state-normalize', makeCleanLlm());
    await service.startPr({ url, modelSelection: { provider: 'p', model: 'm' }, autoFix: false });
    const final = await service.statusPr(url, { waitSeconds: 6 });
    assert.equal(final.status, 'clean', JSON.stringify(final.error || final.message));
    assert.equal(final.pr.mergeability, 'conflicting');
    assert.deepEqual(final.pr.branchUpdates, ['merge', 'rebase']);
    pass('normalizes mergeability and branchUpdates in pr snapshot');
  }

  // 2. statusPr 轻量刷新冲突状态，且不篡改 headSha
  {
    const forge = makeForge();
    const service = makeService(forge, 'state-status');
    const job = await seedJob(service);
    forge.state.mergeability = 'mergeable';
    forge.state.branchUpdates = ['merge'];
    const snapshot = await service.statusPr(url);
    assert.equal(snapshot.pr.mergeability, 'mergeable');
    assert.deepEqual(snapshot.pr.branchUpdates, ['merge']);
    assert.equal(snapshot.pr.headSha, 'aaa111bbb222');
    assert.equal(job.mergeabilityCheckedAt !== undefined, true);
    assert.equal(snapshot.mergeabilityCheckedAt, undefined);
    pass('statusPr refreshes conflict info without touching review headSha');
  }

  // 2.1 显式「刷新状态」(autoStartPr) 在 head 未变时也必须刷新冲突信息，
  //     否则人工在 PR 页面解决冲突后横幅仍挂着旧的 conflicting 快照。
  {
    const forge = makeForge({ mergeability: 'conflicting', branchUpdates: [] });
    const service = makeService(forge, 'state-autostart-refresh');
    const job = await seedJob(service);
    const before = await service.autoStartPr({ url, modelSelection: { provider: 'p', model: 'm' } });
    assert.equal(before.pr.mergeability, 'conflicting');
    forge.state.mergeability = 'mergeable';
    forge.state.branchUpdates = ['merge'];
    const after = await service.autoStartPr({ url, modelSelection: { provider: 'p', model: 'm' } });
    assert.equal(after.pr.mergeability, 'mergeable');
    assert.deepEqual(after.pr.branchUpdates, ['merge']);
    assert.equal(job.pr.headSha, 'aaa111bbb222');
    assert.equal(job.status, 'issues_found');
    pass('autoStartPr refreshes conflict info on explicit refresh even when head is unchanged');
  }

  // 3. updateBranchPr 成功路径：校验 headSha，调用 Forge，刷新状态
  {
    const forge = makeForge({
      updateResult() {
        forge.state.headSha = 'bbb222ccc333';
        forge.state.mergeability = 'mergeable';
        return undefined;
      },
    });
    const service = makeService(forge, 'state-success');
    await seedJob(service);
    const result = await service.updateBranchPr(url, { method: 'rebase', headSha: 'aaa111bbb222' });
    assert.equal(forge.state.updates.length, 1);
    assert.deepEqual(forge.state.updates[0].request, { method: 'rebase', headSha: 'aaa111bbb222' });
    assert.equal(forge.state.expectChanges, 1);
    assert.equal(result.pr.mergeability, 'mergeable');
    assert.equal(result.pr.headSha, 'aaa111bbb222');
    pass('updateBranchPr calls forge.updateBranch and refreshes mergeability');
  }

  // 4. 运行中与不支持方式的保护
  {
    const forge = makeForge();
    const service = makeService(forge, 'state-guard');
    await seedJob(service, { status: 'running' });
    await assert.rejects(() => service.updateBranchPr(url, { method: 'merge', headSha: 'aaa111bbb222' }), /正在执行审查任务/);
    await seedJob(service, { status: 'issues_found' });
    forge.state.branchUpdates = ['merge'];
    await assert.rejects(() => service.updateBranchPr(url, { method: 'rebase', headSha: 'aaa111bbb222' }), /不支持/);
    await assert.rejects(() => service.updateBranchPr(url, { method: 'merge', headSha: '' }), /head|提交/i);
    pass('updateBranchPr rejects running jobs, unsupported methods and missing headSha');
  }

  // 4b. 真实内容冲突（branchUpdates 为空）时不向 Forge 发起注定失败的更新分支请求
  {
    const forge = makeForge({ mergeability: 'conflicting', branchUpdates: [] });
    const service = makeService(forge, 'state-true-conflict');
    await seedJob(service);
    await assert.rejects(
      () => service.updateBranchPr(url, { method: 'merge', headSha: 'aaa111bbb222' }),
      /不支持.*人工解决冲突/,
    );
    assert.equal(forge.state.updates.length, 0);
    pass('updateBranchPr refuses auto-update when branchUpdates is empty on a conflicting PR');
  }

  // 5. head 漂移与真实冲突失败的提示
  {
    const forge = makeForge({ updateResult: { code: 'stale', message: 'head moved' } });
    const service = makeService(forge, 'state-fail');
    await seedJob(service);
    forge.state.headSha = 'ccc333ddd444';
    await assert.rejects(() => service.updateBranchPr(url, { method: 'merge', headSha: 'aaa111bbb222' }), /已有新的提交/);
    await assert.rejects(() => service.updateBranchPr(url, { method: 'merge', headSha: 'ccc333ddd444' }), /已有新的提交/);

    forge.state.updateResult = { code: 'failed', message: 'merge conflict in src/math.js' };
    await assert.rejects(() => service.updateBranchPr(url, { method: 'merge', headSha: 'ccc333ddd444' }), /人工解决冲突/);
    pass('updateBranchPr handles head drift and true conflict failures');
  }

  // 6. PR API 的 update-branch action 分派
  {
    const forge = makeForge({
      updateResult() {
        forge.state.headSha = 'ddd444eee555';
        forge.state.mergeability = 'mergeable';
        return undefined;
      },
    });
    const service = makeService(forge, 'state-api');
    await seedJob(service);
    let route;
    const ctx = {
      inject(deps, callback) {
        callback({ effect(factory) { factory(); return () => {}; }, webServer: { register(definition) { route = definition; return () => {}; } } });
      },
    };
    registerPrApiRoute(ctx, service);
    assert.equal(route.path, PR_API_PATH);
    const server = http.createServer(route.handler);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const response = await fetch(`http://127.0.0.1:${server.address().port}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'update-branch', url, method: 'merge', headSha: 'aaa111bbb222' }),
      });
      const payload = await response.json();
      assert.equal(response.status, 200);
      assert.equal(payload.ok, true);
      assert.equal(payload.snapshot.pr.mergeability, 'mergeable');
      assert.equal(forge.state.updates.length, 1);
      pass('pr-api dispatches update-branch action');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  console.log(`\nAll PR update-branch checks passed (${passed}).`);
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}
