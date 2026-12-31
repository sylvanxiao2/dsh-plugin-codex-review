import http from 'node:http';
import { promises as fs } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { PR_API_PATH, registerPrApiRoute } from '../pr-api.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-resolve-conflict-'));
const url = 'https://github.com/acme/demo/pull/601';
let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`PASS PR resolve-conflict ${name}`);
}

function git(cwd, ...args) {
  return execFileSync('git', [
    '-c', 'user.name=Test', '-c', 'user.email=test@localhost',
    ...args,
  ], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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
    headSha: options.headSha || 'INITIAL',
    mergeability: options.mergeability || 'conflicting',
    branchUpdates: options.branchUpdates || [],
    checks: 0,
    expectChanges: 0,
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
    expectChange() { state.expectChanges += 1; },
  };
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

function makeResolveLlm({ content, onPrompt } = {}) {
  return {
    stream(request) {
      const prompt = request?.messages?.[0]?.content?.[0]?.text || '';
      if (onPrompt) onPrompt(prompt);
      const payload = {
        summary: 'merged both sides',
        resolutions: [{ file: 'src/math.js', hunk: 0, content: content || 'export const value = 2;\n' }],
      };
      if (!prompt.includes('--- HUNK 0 ---')) {
        Object.assign(payload, { verdict: 'clean', findings: [] });
      }
      const text = JSON.stringify(payload);
      return (async function* () {
        yield { type: 'text-delta', index: 0, text };
        yield { type: 'block-end', index: 0, block: { type: 'text', text } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

async function createConflictRepo() {
  const bare = path.join(root, 'remote.git');
  const seed = path.join(root, 'seed');
  await fs.mkdir(seed, { recursive: true });
  git(seed, 'init', '-b', 'main');
  await fs.writeFile(path.join(seed, 'src-placeholder'), '');
  await fs.mkdir(path.join(seed, 'src'), { recursive: true });
  await fs.writeFile(path.join(seed, 'src', 'math.js'), 'export const value = 0;\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-m', 'base');
  git(seed, 'init', '--bare', bare);
  git(seed, 'remote', 'add', 'origin', bare);
  git(seed, 'push', '-u', 'origin', 'main');
  git(seed, 'checkout', '-b', 'fix/math');
  await fs.writeFile(path.join(seed, 'src', 'math.js'), 'export const value = 1;\n');
  git(seed, 'commit', '-am', 'pr change');
  git(seed, 'push', '-u', 'origin', 'fix/math');
  const headSha = git(seed, 'rev-parse', 'HEAD');
  git(seed, 'checkout', 'main');
  await fs.writeFile(path.join(seed, 'src', 'math.js'), 'export const value = 2;\n');
  git(seed, 'commit', '-am', 'base change');
  git(seed, 'push', 'origin', 'main');
  return { bare, headSha };
}

function makeService(forge, stateName, llm, bare) {
  const service = new ReviewService({
    config: { engine: 'auto', prAutoFix: false },
    forge,
    llm: llm || makeCleanLlm(),
    stateRoot: path.join(root, stateName),
    logger: { warn() {}, error() {} },
  });
  service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
  if (bare) service.prRemoteUrl = () => bare;
  return service;
}

async function seedJob(service, overrides = {}) {
  const job = {
    kind: 'pr',
    prKey: url,
    prUrl: url,
    repoPath: 'acme/demo',
    dir: path.join(root, `job-${Math.random().toString(36).slice(2)}`),
    codexCwd: path.join(root, 'codex-cwd'),
    jobId: 'job-resolve-conflict',
    status: 'issues_found',
    phase: 'done',
    engine: 'dsh',
    engineLabel: 'DSH 模型（p/m）',
    autoFix: false,
    readOnly: false,
    modelSelection: { provider: 'p', model: 'm' },
    round: 1,
    maxRounds: 10,
    findings: [],
    commits: [],
    logs: [],
    logEvents: [],
    fixRounds: [],
    pr: {
      number: 601,
      title: 'fix: add helper',
      url,
      author: 'octocat',
      state: 'open',
      draft: false,
      headBranch: 'fix/math',
      baseBranch: 'main',
      headSha: 'INITIAL',
      baseSha: 'base000111',
      mergeability: 'conflicting',
      branchUpdates: [],
    },
    ...overrides,
  };
  service.prJobs.set(url, job);
  await service.save(job);
  return job;
}

try {
  const { bare, headSha } = await createConflictRepo();

  // 1. 守卫：运行中、只读、headSha 缺失/漂移、非冲突状态
  {
    const forge = makeForge({ headSha });
    const service = makeService(forge, 'state-guard', makeCleanLlm(), bare);
    await seedJob(service, { status: 'running' });
    await assert.rejects(() => service.startPrResolveConflict(url, { headSha }), /正在执行审查任务/);
    await seedJob(service, { readOnly: true });
    await assert.rejects(() => service.startPrResolveConflict(url, { headSha }), /只读模式/);
    await seedJob(service);
    await assert.rejects(() => service.startPrResolveConflict(url, { headSha: '' }), /缺少当前提交校验/);
    await assert.rejects(() => service.startPrResolveConflict(url, { headSha: '0'.repeat(40) }), /已有新的提交/);
    forge.state.mergeability = 'mergeable';
    await assert.rejects(() => service.startPrResolveConflict(url, { headSha }), /没有内容冲突/);
    assert.equal(forge.state.expectChanges, 0);
    pass('rejects running/read-only/stale-head/non-conflicting PRs');
  }

  // 2. 真实 git 冲突：模型逐块解决 → 普通推送 → 自动复审，且绝不使用 force push
  {
    let seenPrompt = '';
    const forge = makeForge({ headSha });
    const service = makeService(forge, 'state-success', makeResolveLlm({
      content: 'export const value = 2;\n',
      onPrompt(prompt) { if (prompt.includes('--- HUNK 0 ---')) seenPrompt = prompt; },
    }), bare);
    const job = await seedJob(service);
    const started = await service.startPrResolveConflict(url, { headSha });
    assert.equal(started.status, 'running');
    assert.equal(started.phase, 'resolving_conflict');
    await job.promise;
    const finished = await service.statusPr(url, { waitSeconds: 6 });
    assert.match(seenPrompt, /--- HUNK 0 ---/);
    assert.match(seenPrompt, /<<<<<<</);
    assert.equal(finished.status, 'clean', JSON.stringify(finished.error || finished.message));
    assert.equal(forge.state.expectChanges, 1);
    const pushed = git(bare, 'rev-parse', 'refs/heads/fix/math');
    assert.notEqual(pushed, headSha);
    assert.equal(git(bare, 'show', `${pushed}:src/math.js`), 'export const value = 2;');
    // 合并提交保留了 base 历史，说明是普通推送而非 force push / rebase
    assert.equal(git(bare, 'merge-base', '--is-ancestor', 'main', pushed), '');
    const commitMessage = git(bare, 'log', '-1', '--pretty=%s', pushed);
    assert.equal(commitMessage, 'merge(codex-review): resolve conflicts with main');
    pass('resolves real git conflict via local merge, normal push and re-review');
  }

  // 2b. 模型返回仍带冲突标记时中止且不修改远端
  {
    const before = git(bare, 'rev-parse', 'refs/heads/fix/math');
    const forge = makeForge({ headSha: before });
    const service = makeService(forge, 'state-marker', makeResolveLlm({
      content: '<<<<<<< HEAD\nexport const value = 1;\n=======\nexport const value = 2;\n>>>>>>> main\n',
    }), bare);
    const job = await seedJob(service);
    await service.startPrResolveConflict(url, { headSha: before });
    await job.promise;
    const after = await service.statusPr(url, { waitSeconds: 6 });
    assert.equal(git(bare, 'rev-parse', 'refs/heads/fix/math'), before);
    assert.equal(Boolean(after.resolvingConflict), false);
    assert.equal(forge.state.expectChanges, 0);
    pass('aborts without pushing when model leaves conflict markers');
  }

  // 3. PR API 的 resolve-conflict action 分派与校验
  {
    const forge = makeForge({ headSha });
    const service = makeService(forge, 'state-api', makeCleanLlm(), bare);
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
      const origin = `http://127.0.0.1:${server.address().port}`;
      const bad = await fetch(`${origin}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin },
        body: JSON.stringify({ action: 'resolve-conflict', url, headSha: '0'.repeat(40) }),
      });
      assert.equal(bad.status, 409);
      assert.equal((await bad.json()).ok, false);
      pass('pr-api dispatches resolve-conflict and maps guard errors to 409');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  // 4. 面板入口：真实冲突时可本地解决，readOnly 时隐藏，提示不含「只能到 PR 页面」
  {
    const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(client, /['"]resolve-conflict['"]/);
    assert.match(client, /data-codex-review-resolve-conflict-modal/);
    assert.match(client, /data-codex-review-resolve-conflict-bar/);
    assert.match(client, /本地合并 base 并普通推送，完成后自动复审。/);
    assert.doesNotMatch(client, /请到 PR 页面或本地人工解决冲突，完成后点「刷新状态」/);
    pass('dock panel exposes local resolve-conflict action and confirmation modal');
  }

  console.log(`\nAll PR resolve-conflict checks passed (${passed}).`);
} finally {
  await fs.rm(root, { recursive: true, force: true }).catch(() => {});
}
