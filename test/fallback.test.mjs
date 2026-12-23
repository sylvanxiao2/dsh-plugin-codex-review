import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-dsh-fallback-'));
const repo = path.join(root, 'repo');
await fs.mkdir(repo, { recursive: true });
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
git('init', '-b', 'main');
git('config', 'user.email', 'test@example.com');
git('config', 'user.name', 'Test User');
await fs.writeFile(path.join(repo, 'math.js'), 'export function add(a, b) {\n  return a + b;\n}\n');
git('add', '.');
git('commit', '-m', 'base');
git('switch', '-c', 'feat/fix-add');
await fs.writeFile(path.join(repo, 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n');
await fs.writeFile(path.join(repo, 'notes.txt'), 'untracked notes\n');

let reviewCalls = 0;
let fixCalls = 0;
const requests = [];
const fakeLlm = {
  stream(request) {
    requests.push(request);
    const text = () => {
      if (request.system.includes('propose precise text replacements')) {
        fixCalls += 1;
        return JSON.stringify({
          summary: '把减法改回加法',
          edits: [{ file: 'math.js', oldText: '  return a - b;', newText: '  return a + b;' }],
        });
      }
      reviewCalls += 1;
      if (reviewCalls === 1) {
        return '```json\n' + JSON.stringify({
          verdict: 'issues',
          summary: 'add 使用了减法',
          findings: [{ severity: 'high', title: 'add 返回了差值', file: 'math.js', line: 2, description: 'add(3,2) 返回 1 而不是 5。', suggestion: '改为 a + b。' }],
        }) + '\n```';
      }
      return JSON.stringify({ verdict: 'clean', summary: '已修复，未发现阻塞问题。', findings: [] });
    };
    async function* gen() {
      const value = text();
      const first = value.slice(0, 20);
      const second = value.slice(20);
      yield { type: 'text-delta', index: 0, text: first };
      yield { type: 'text-delta', index: 0, text: second };
      yield { type: 'block-end', index: 0, block: { type: 'text', text: value } };
      yield { type: 'finish', reason: { kind: 'stop' } };
    }
    return gen();
  },
};

const service = new ReviewService({ config: { engine: 'auto' }, llm: fakeLlm, stateRoot: path.join(root, 'state'), logger: { warn() {}, error: console.error } });
// Simulate a machine without Codex CLI so auto mode must fall back to the DSH model.
service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
const started = await service.start({
  repoPath: repo,
  scope: 'uncommitted',
  targetBranch: 'main',
  autoFix: true,
  maxRounds: 3,
  modelSelection: { provider: 'fake-provider', model: 'fake-model' },
});
assert.equal(started.engine, 'dsh');
const final = await service.status(repo, { waitSeconds: 10 });
assert.equal(final.status, 'clean', JSON.stringify(final, null, 2));
assert.equal(final.engine, 'dsh');
assert.equal(final.commits.length, 0);
assert.equal(final.findings.length, 0);
assert.equal(reviewCalls, 1);
assert.equal(fixCalls, 1);
assert.equal(requests[0].provider, 'fake-provider');
assert.equal(requests[0].model, 'fake-model');
assert.match(await fs.readFile(path.join(repo, 'math.js'), 'utf8'), /return a \+ b;/);
assert.equal(git('status', '--porcelain'), '?? notes.txt');
assert.equal(await fs.readFile(path.join(repo, 'notes.txt'), 'utf8'), 'untracked notes\n');
assert.equal(git('log', '-1', '--pretty=%s'), 'base');
console.log('PASS fallback review+fix:', JSON.stringify({ status: final.status, engine: final.engineLabel, commits: final.commits.length, reviewCalls, fixCalls }));

// explicit engine=dsh must work even if Codex exists, and read-only mode must report issues without modifying files.
const service2 = new ReviewService({ config: { engine: 'dsh' }, llm: fakeLlm, stateRoot: path.join(root, 'state2'), logger: { warn() {}, error: console.error } });
service2.resolveCodexExecutable = async () => { throw new Error('should not be called'); };
await fs.writeFile(path.join(repo, 'math.js'), 'export function add(a, b) {\n  return a - b;\n}\n');
reviewCalls = 1; // next call is clean; force issue by direct engine call test via a new fake
const issueLlm = { async *stream() { const value = JSON.stringify({ verdict: 'issues', summary: 'bug', findings: [{ severity: 'high', title: 'bug', file: 'math.js', line: 2, description: 'wrong', 'suggested fix': 'fix from Codex' }, { severity: 'low', title: 'note', file: 'math.js', line: 2, description: 'style', suggested_fix: 'underscore alias' }] }); yield { type: 'text-delta', index: 0, text: value }; yield { type: 'finish', reason: { kind: 'stop' } }; } };
service2.attachLlm(issueLlm);
const s2 = await service2.start({ repoPath: repo, scope: 'uncommitted', targetBranch: 'main', autoFix: false, modelSelection: { provider: 'p', model: 'm' } });
assert.equal(s2.engine, 'dsh');
const f2 = await service2.status(repo, { waitSeconds: 10 });
assert.equal(f2.status, 'issues_found', JSON.stringify(f2, null, 2));
assert.equal(f2.findings[0].suggestion, 'fix from Codex');
assert.equal(f2.findings[1].suggestion, 'underscore alias');
assert.match(await fs.readFile(path.join(repo, 'math.js'), 'utf8'), /return a - b;/);
console.log('PASS dsh read-only review:', JSON.stringify({ status: f2.status, findings: f2.findings.length }));

// auto mode with Codex available must choose Codex without calling DSH.
const service3 = new ReviewService({ config: { engine: 'auto' }, llm: fakeLlm, stateRoot: path.join(root, 'state3'), logger: { warn() {}, error: console.error } });
service3.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
const engine = await service3.resolveEngine('auto', { provider: 'p', model: 'm' });
assert.equal(engine.engine, 'codex');
console.log('PASS auto prefers Codex when available:', engine.engineLabel);

// Forced DSH mode must explain missing DSH pieces without blaming Codex.
const serviceNoLlm = new ReviewService({ config: { engine: 'dsh' }, stateRoot: path.join(root, 'state4'), logger: { warn() {}, error: console.error } });
await assert.rejects(() => serviceNoLlm.resolveEngine('dsh', { provider: 'p', model: 'm' }), /^Error: DSH 模型服务不可用/);
await assert.rejects(() => service2.resolveEngine('dsh', undefined), /^Error: 当前会话没有已选择的 DSH 模型/);
console.log('PASS engine error messages match forced DSH mode');

// Model-proposed edits must stay inside the repository and never touch Git metadata.
for (const forbidden of ['../outside.txt', '.git/config', '.GIT/config', 'src/../../outside.txt']) {
  await assert.rejects(
    () => service.applyModelEdits({ repoPath: repo }, [{ file: forbidden, oldText: 'x', newText: 'y' }]),
    /拒绝访问/,
    `expected ${forbidden} to be rejected`,
  );
}
console.log('PASS DSH edit path guard: traversal and .git metadata rejected');

// Runtime fallback: auto mode must switch to DSH when Codex rejects the configured model.
const cleanLlm = {
  async *stream() {
    const value = JSON.stringify({ verdict: 'clean', summary: 'DSH fallback review passed', findings: [] });
    yield { type: 'text-delta', index: 0, text: value };
    yield { type: 'finish', reason: { kind: 'stop' } };
  },
};
const prUrl = 'https://github.com/acme/demo/pull/7';
const fakeForge = {
  changeRequestFromUrl(url) {
    const match = String(url || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
    if (!match) return undefined;
    return { repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' }, number: Number(match[1]) };
  },
  changeRequestUrl(ref) { return `https://github.com/${ref.repository.owner}/${ref.repository.name}/pull/${ref.number}`; },
  async fetchChecks() {
    return { headSha: 'aaa111', title: 'test pr', url: prUrl, author: 'dev', state: 'open', draft: false, headBranch: 'feat', baseBranch: 'main', additions: 1, deletions: 0 };
  },
  async diff() { return 'diff --git a/x.js b/x.js\n+x\n'; },
  async readDescription() { return { body: 'test' }; },
};
const service4 = new ReviewService({
  config: { engine: 'auto', model: 'glm-5.3', prAutoFix: false, prComment: false },
  forge: fakeForge,
  llm: cleanLlm,
  stateRoot: path.join(root, 'state5'),
  logger: { warn() {}, error() {} },
});
service4.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
service4.runCodexPrReview = async () => {
  throw new Error("Codex PR 审查失败（退出码 1）：Reading prompt from stdin... The 'glm-5.3' model is not supported when using Codex with a ChatGPT account.");
};
const fallbackStarted = await service4.startPr({
  url: prUrl,
  modelSelection: { provider: 'fake-provider', model: 'fake-model' },
  autoFix: false,
});
assert.equal(fallbackStarted.engine, 'codex');
const fallbackFinal = await service4.statusPr(prUrl, { waitSeconds: 10 });
assert.equal(fallbackFinal.status, 'clean', JSON.stringify(fallbackFinal, null, 2));
assert.equal(fallbackFinal.engine, 'dsh');
assert.equal(fallbackFinal.summary, 'DSH fallback review passed');
assert.ok(fallbackFinal.logs.some((line) => line.includes('Codex 环境或模型不可用，自动回退 DSH 模型')));
console.log('PASS auto falls back to DSH on Codex model failure:', fallbackFinal.engineLabel);

// A live Codex failure truncated the prompt echo before the real "usage limit"
// error, so auto fallback must also inspect the complete stderr attached to
// the thrown error.
const service5 = new ReviewService({
  config: { engine: 'auto', model: '', prAutoFix: false, prComment: false },
  forge: fakeForge,
  llm: cleanLlm,
  stateRoot: path.join(root, 'state6'),
  logger: { warn() {}, error() {} },
});
service5.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
service5.runCodexPrReview = async () => {
  const error = new Error('Codex PR 审查失败（退出码 1）：Reading prompt from stdin... user You are a senior code reviewer...');
  error.stdout = '';
  error.stderr = `${'x'.repeat(1300)}\nERROR: You’ve hit your usage limit. Purchase more credits or try again later.`;
  throw error;
};
await service5.startPr({
  url: prUrl,
  modelSelection: { provider: 'fake-provider', model: 'fake-model' },
  autoFix: false,
});
const usageFallback = await service5.statusPr(prUrl, { waitSeconds: 10 });
assert.equal(usageFallback.status, 'clean', JSON.stringify(usageFallback, null, 2));
assert.equal(usageFallback.engine, 'dsh');
assert.ok(usageFallback.logs.some((line) => line.includes('Codex 环境或模型不可用，自动回退 DSH 模型')));
console.log('PASS auto falls back to DSH on Codex usage limit from full stderr');

// Explicit Codex mode keeps the original error instead of silently switching engines.
const service6 = new ReviewService({
  config: { engine: 'codex', model: '', prAutoFix: false, prComment: false },
  forge: fakeForge,
  llm: cleanLlm,
  stateRoot: path.join(root, 'state7'),
  logger: { warn() {}, error() {} },
});
service6.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
service6.runCodexPrReview = async () => {
  const error = new Error('Codex PR 审查失败（退出码 1）：Reading prompt from stdin...');
  error.stderr = 'ERROR: You’ve hit your usage limit.';
  throw error;
};
await service6.startPr({ url: prUrl, autoFix: false });
const explicitFailure = await service6.statusPr(prUrl, { waitSeconds: 10 });
assert.equal(explicitFailure.status, 'blocked');
assert.equal(explicitFailure.engine, 'codex');
console.log('PASS explicit Codex mode keeps usage-limit error');

// The shipped preset must not force a model that ChatGPT-account Codex rejects.
const patchText = await fs.readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
assert.match(patchText, /model: ''/);
assert.doesNotMatch(patchText, /glm-5\.3/);
console.log('PASS Codex preset leaves model to local CLI configuration');

// Local auto-fix: Codex exits cleanly without touching files; auto mode must let DSH retry
// in the same round instead of stopping with “no file changes”.
{
  let localFixCalls = 0;
  let localReviewCalls = 0;
  const localFallbackLlm = {
    async *stream(request) {
      let value;
      if (request.system.includes('propose precise text replacements')) {
        localFixCalls += 1;
        value = JSON.stringify({
          summary: '把减法改回加法',
          edits: [{ file: 'math.js', oldText: '  return a - b;', newText: '  return a + b;' }],
        });
      } else {
        localReviewCalls += 1;
        value = JSON.stringify({ verdict: 'clean', summary: 'DSH 回退修复后复审通过。', findings: [] });
      }
      yield { type: 'text-delta', index: 0, text: value };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  };
  const service7 = new ReviewService({
    config: { engine: 'auto' }, llm: localFallbackLlm, stateRoot: path.join(root, 'state8'),
    logger: { warn() {}, error: console.error },
  });
  service7.resolveCodexExecutable = async () => 'C:/fake/codex.exe';
  service7.runReview = async () => ({
    verdict: 'issues', summary: 'Codex 发现阻塞问题。',
    findings: [{ severity: 'high', title: 'add 返回了差值', file: 'math.js', line: 2, description: 'add(3,2) 返回 1 而不是 5。', suggestion: '改为 a + b。' }],
  });
  service7.runCodex = async () => ({ code: 0, stdout: '无需改动', stderr: '', timedOut: false, aborted: false });
  try {
    const started7 = await service7.start({
      repoPath: repo, scope: 'uncommitted', targetBranch: 'main', autoFix: true, maxRounds: 3,
      modelSelection: { provider: 'fake-provider', model: 'fake-model' },
    });
    assert.equal(started7.engine, 'codex');
    const final7 = await service7.status(repo, { waitSeconds: 15 });
    assert.equal(final7.status, 'clean', JSON.stringify({ status: final7.status, error: final7.error, logs: final7.logs.slice(-6) }));
    assert.equal(final7.engine, 'dsh');
    assert.equal(final7.lastEngineFallback?.kind, 'runtime');
    assert.match(final7.lastEngineFallback?.reason || '', /Codex 修复轮次未产生任何文件改动/);
    assert.equal(final7.commits.length, 0);
    assert.equal(localFixCalls, 1);
    // 修复把工作区恢复成与 HEAD 一致，因此无需提交也无需再调用审查模型。
    assert.equal(localReviewCalls, 0);
    assert.match(await fs.readFile(path.join(repo, 'math.js'), 'utf8'), /return a \+ b;/);
    assert.ok(final7.logs.some((line) => /Codex 修复轮次未产生任何文件改动.*自动回退 DSH 模型/.test(line)));
    console.log('PASS local auto-fix falls back to DSH after Codex made no file changes');
  } finally {
    service7.dispose();
  }
}

// A partial Codex edit may already exist, so DSH must explicitly confirm it is complete.
{
  const responseService = new ReviewService({ stateRoot: path.join(root, 'state9') });
  const job = { repoPath: repo, logs: [] };
  const partialWork = { resumingPartialWork: true };
  for (const response of [{ summary: 'Cannot finish' }, { edits: 'invalid' }, { edits: null }]) {
    responseService.callDshModel = async () => JSON.stringify(response);
    await assert.rejects(responseService.runDshFix(job, 1, [], partialWork), /edits 数组/);
  }
  for (const confirmation of [undefined, false, 'true']) {
    responseService.callDshModel = async () => JSON.stringify({ edits: [], existingFixComplete: confirmation });
    await assert.rejects(responseService.runDshFix(job, 1, [], partialWork), /未提出可应用的代码修改/);
  }
  responseService.callDshModel = async () => JSON.stringify({
    edits: [], existingFixComplete: true, summary: 'All targeted findings are resolved',
  });
  assert.equal(await responseService.runDshFix(job, 1, [], partialWork), 'All targeted findings are resolved');
  await assert.rejects(responseService.runDshFix(job, 1, []), /未提出可应用的代码修改/);
  responseService.dispose();
  console.log('PASS DSH fallback requires explicit confirmation before accepting empty edits');
}

service.dispose();
service2.dispose();
service3.dispose();
service4.dispose();
service5.dispose();
service6.dispose();
serviceNoLlm.dispose();
await fs.rm(root, { recursive: true, force: true });
