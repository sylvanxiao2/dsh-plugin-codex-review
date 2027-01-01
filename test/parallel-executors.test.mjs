import test from 'node:test';
import assert from 'node:assert/strict';
import { createParallelExecutors, parseUnifiedDiff, parseModelJsonLoose } from '../parallel-executors.js';
import { ParallelService } from '../parallel-service.js';

const PR_URL = 'https://github.com/acme/demo/pull/42';

function makeUnifiedDiff(fileCount = 14, extraLines = 20) {
  const blocks = [];
  for (let i = 0; i < fileCount; i += 1) {
    const path = `src/file${String(i).padStart(2, '0')}.js`;
    blocks.push([
      `diff --git a/${path} b/${path}`,
      `index 1111111..2222222 100644`,
      `--- a/${path}`,
      `+++ b/${path}`,
      `@@ -1,3 +1,${extraLines + 1} @@`,
      ' context line',
      `+export const added_${i} = ${i};`,
      `+function broken_${i}() { return null.x${i}; }`,
      `@@ -50,1 +51,1 @@`,
      `-const old_${i} = true;`,
      `+const next_${i} = true;`,
      '',
    ].join('\n'));
  }
  return blocks.join('\n');
}

function makeMockLlm(handler) {
  const calls = [];
  return {
    calls,
    async *stream(req) {
      calls.push(req);
      const text = await handler(req);
      yield { type: 'text-delta', text };
      yield { type: 'finish', reason: { kind: 'stop' } };
    },
  };
}

function makeReviewDeps(overrides = {}) {
  const records = new Map();
  const store = {
    async save(obj) {
      const id = obj.batchId || obj.reviewId || obj.fixRunId || obj.id;
      records.set(String(id), JSON.parse(JSON.stringify(obj)));
    },
    async load(id) { const r = records.get(String(id)); return r ? JSON.parse(JSON.stringify(r)) : null; },
    async listNonTerminal() { return [...records.values()].filter((e) => !e.kind && !['completed', 'partial', 'failed', 'cancelled'].includes(e.status)); },
    async listLocks() { return []; },
  };
  const config = {
    enabled: true,
    reviewModelSelection: { provider: 'mock-provider', model: 'mock-model' },
    parallel: { enabled: true, multiPr: true, reviewShards: true, fixUnits: false, maxWorkers: 4, maxAutoRetries: 1 },
    ...(overrides.config || {}),
  };
  return { store, config };
}

test('parseUnifiedDiff 与 extractShardDiffText：文件块和 hunk 行号解析准确', () => {
  const text = makeUnifiedDiff(3);
  const { files, fileBlocks } = parseUnifiedDiff(text);
  assert.equal(files.length, 3);
  assert.equal(files[0].path, 'src/file00.js');
  assert.equal(files[0].hunks.length, 2);
  assert.equal(fileBlocks[0].hunks[0].text.includes('added_0'), true);
  assert.equal(parseModelJsonLoose('```json\n{"verdict":"clean","findings":[]}\n```').verdict, 'clean');
  assert.throws(() => parseModelJsonLoose('not json at all'), /合法 JSON/);
});

test('reviewContextProvider 拉取真实 headSha/diff 并生成 diffHash 与结构化 diff', async () => {
  const rawDiff = makeUnifiedDiff(14);
  const forge = {
    async fetchChecks(ref) { assert.equal(ref.repository, 'demo'); return { headSha: 'head-abc123', baseSha: 'base-def456', baseBranch: 'main' }; },
    async diff() { return rawDiff; },
  };
  const service = { resolvePr() { return { ref: { repository: 'demo' }, url: PR_URL }; } };
  const execs = createParallelExecutors({ service, forge, llm: {}, config: { reviewModelSelection: { provider: 'p', model: 'm' } } });
  const ctx = await execs.reviewContextProvider({ prRef: PR_URL });
  assert.equal(ctx.snapshot.baseSha, 'base-def456');
  assert.equal(ctx.snapshot.headSha, 'head-abc123');
  assert.equal(ctx.snapshot.diffHash.length, 64);
  assert.equal(ctx.diff.changedFiles, 14);
  assert.equal(ctx.diff.files.length, 14);
});

test('shardEngine 从缓存 diff 按分片切片调用 llm.stream 并解析 findings；模型非 JSON 时抛错', async () => {
  const rawDiff = makeUnifiedDiff(14);
  const llm = makeMockLlm(async (req) => {
    const prompt = req.messages[0].content[0].text;
    const fileMatch = prompt.match(/src\/file\d+\.js/);
    return JSON.stringify({
      verdict: 'issues',
      findings: [{ severity: 'high', title: `空指针崩溃 ${fileMatch ? fileMatch[0] : ''}`, file: fileMatch ? fileMatch[0] : 'src/file00.js', line: 2, description: 'null.x 调用会抛异常' }],
    });
  });
  const forge = {
    async fetchChecks() { return { headSha: 'h1', baseSha: 'b1' }; },
    async diff() { return rawDiff; },
  };
  const service = { resolvePr: () => ({ ref: {}, url: PR_URL }) };
  const execs = createParallelExecutors({ service, forge, llm, config: { reviewModelSelection: { provider: 'p', model: 'm' } } });
  const { snapshot, diff } = await execs.reviewContextProvider({ prRef: PR_URL });
  // file02 belongs to shard for that file; ensure prompt contains that file's content and model called
  const targetFile = 'src/file02.js';
  const out = await execs.shardEngine({
    reviewId: 'rev-x',
    shard: { shardId: 's02', kind: 'file', file: targetFile, hunkIndexes: [0, 1], startLine: 1, endLine: 51 },
    snapshot,
  });
  assert.equal(llm.calls.length, 1);
  const prompt = llm.calls[0].messages[0].content[0].text;
  assert.ok(prompt.includes('src/file02.js'), 'prompt 含目标分片文件');
  assert.ok(prompt.includes('broken_2()'), 'prompt 含该分片对应的 diff 内容');
  assert.ok(!prompt.includes('broken_13()'), 'prompt 不含其他分片文件内容');
  assert.equal(out.findings.length, 1);
  assert.equal(out.findings[0].severity, 'high');

  // Non-JSON model output must throw instead of returning fake clean
  const badLlm = makeMockLlm(async () => '我觉得这代码写得不错，没有问题');
  const execsBad = createParallelExecutors({ service, forge, llm: badLlm, config: { reviewModelSelection: { provider: 'p', model: 'm' } } });
  await execsBad.reviewContextProvider({ prRef: PR_URL });
  await assert.rejects(
    execsBad.shardEngine({ reviewId: 'r1', shard: { shardId: 's00', file: 'src/file00.js' }, snapshot }),
    /合法 JSON|假 clean/,
  );
});

test('ParallelService 防假成功：无 shardEngine 自动派发失败且 code=PARALLEL_EXECUTOR_UNAVAILABLE；reviewStart 返回 503；L3 未接线拒绝集成', async () => {
  const { store, config } = makeReviewDeps();
  const svc = new ParallelService({ store, config });
  const files = Array.from({ length: 12 }, (_, i) => ({ path: `f${i}.js`, bytes: 5000, hunks: [{ hunkIndex: 0, startLine: 1, endLine: 10, bytes: 5000 }] }));
  const planned = await svc.reviewPlan({ prRef: PR_URL, diff: { files, changedFiles: 12, diffBytes: 60000 }, snapshot: { baseSha: 'b1', headSha: 'h1', diffHash: 'd1' } });
  assert.equal(planned.ok, true);
  // 自动派发不应把分片标为 completed，且错误码为 PARALLEL_EXECUTOR_UNAVAILABLE（或已被重试/冷却，绝不为 clean）
  await new Promise((r) => setTimeout(r, 80));
  const review = svc.reviews.get(planned.parallelReview.reviewId);
  assert.ok(review.shards.every((s) => s.status !== 'completed'), '无 shardEngine 时分片不会空数组秒过');
  const anyWithErr = review.shards.find((s) => s.error);
  assert.ok(anyWithErr, '分片记录包含失败错误');
  assert.equal(anyWithErr.error.code, 'PARALLEL_EXECUTOR_UNAVAILABLE');

  // reviewStart 在无执行器时返回 503 PARALLEL_EXECUTOR_UNAVAILABLE（未给 diff/snapshot 时也会先检查执行器）
  const startRes = await svc.reviewStart({ prRef: PR_URL });
  assert.equal(startRes.ok, false);
  assert.equal(startRes.error.code, 'PARALLEL_EXECUTOR_UNAVAILABLE');
  assert.equal(startRes.error.httpStatus, 503);

  // L3 集成未接线拒绝执行
  svc.config.fixUnits = true;
  const fakeFix = { fixRunId: 'f-l3', status: 'integrating', units: [], integration: { status: 'pending' } };
  await store.save(fakeFix);
  svc.fixes.set('f-l3', fakeFix);
  const integRes = await svc.fixIntegrate({ fixRunId: 'f-l3' });
  assert.equal(integRes.ok, false);
  assert.equal(integRes.error.code, 'PARALLEL_EXECUTOR_UNAVAILABLE');
});

test('reviewStart 端到端（mock shardEngine + reviewContextProvider）：分片后台并发执行并自动聚合出真实 verdict', async () => {
  const rawDiff = makeUnifiedDiff(14);
  const llm = makeMockLlm(async (req) => {
    const prompt = req.messages[0].content[0].text;
    const m = prompt.match(/src\/file\d+\.js/);
    const file = m ? m[0] : 'src/file00.js';
    return JSON.stringify({
      verdict: 'issues',
      findings: [{ severity: 'blocker', title: `远程代码执行漏洞 ${file}`, file, line: 2, description: '未校验输入' }],
    });
  });
  const forge = { async fetchChecks() { return { headSha: 'h2', baseSha: 'b2' }; }, async diff() { return rawDiff; } };
  const mockRs = { resolvePr: () => ({ ref: {}, url: PR_URL }) };
  const execs = createParallelExecutors({ service: mockRs, forge, llm, config: { reviewModelSelection: { provider: 'p', model: 'm' } } });
  const { store, config } = makeReviewDeps();
  const svc = new ParallelService({
    store, config,
    shardEngine: execs.shardEngine,
    singleAgentEngine: execs.singleAgentEngine,
    reviewContextProvider: execs.reviewContextProvider,
  });
  const started = await svc.reviewStart({ prRef: PR_URL, maxWorkers: 4 });
  assert.equal(started.ok, true, 'reviewStart 立即返回成功而非阻塞到全部分片结束');
  assert.equal(started.review.mode, 'sharded');

  const reviewId = started.review.reviewId;
  let final = svc.reviews.get(reviewId);
  for (let i = 0; i < 80; i += 1) {
    await new Promise((r) => setTimeout(r, 150));
    final = svc.reviews.get(reviewId);
    if (final.aggregate && final.aggregate.complete) break;
  }
  assert.ok(final.aggregate && final.aggregate.complete, '分片全部完成后自动聚合形成完整 aggregate');
  assert.equal(final.aggregate.verdict, 'issues_found');
  assert.ok(final.aggregate.findings.length > 0, '聚合 findings 非空来自真实模型返回');
  assert.ok(llm.calls.length >= 14, '每个分片都真实调用了模型');
});
