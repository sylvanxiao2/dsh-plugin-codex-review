import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createPrApiHandler } from '../pr-api.js';
import { ReviewService } from '../review-service.js';
import {
  DiscussionFixService,
  buildDiscussionFindings,
  buildDiscussionReply,
  buildVerificationPrompt,
  hasExistingDiscussionReply,
  normalizeReviewThreads,
  parseReviewThreadsPages,
  parseVerification,
} from '../discussion-fix.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-discussion-'));
const URL = 'https://github.com/acme/demo/pull/57';
const REF = { repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' }, number: 57 };
const BASE = 'a'.repeat(40);
const PUSHED = 'b'.repeat(40);
const NEXT = 'c'.repeat(40);
let passed = 0;

function pass(name, details = '') {
  passed += 1;
  console.log(`PASS discussion fix ${name}${details ? `: ${details}` : ''}`);
}

function rawThread(id, overrides = {}) {
  return {
    id,
    isResolved: false,
    isOutdated: false,
    path: 'src/app.js',
    line: 12,
    originalLine: 10,
    comments: {
      pageInfo: { hasNextPage: false },
      nodes: [{ id: `${id}-c1`, author: { login: 'reviewer' }, body: `Please address ${id}.`, url: `https://github.com/x/${id}`, createdAt: '2026-12-28T00:00:00Z' }],
    },
    ...overrides,
  };
}

function rawThreads() {
  return [
    rawThread('T1', { comments: { pageInfo: { hasNextPage: false }, nodes: [
      { id: 'c1', author: { login: 'alice' }, body: 'Please add a null guard.', url: 'https://github.com/x/c1' },
      { id: 'c2', author: { login: 'bob' }, body: 'Also cover empty input.', url: 'https://github.com/x/c2' },
    ] } }),
    rawThread('T2', { path: 'src/other.js', line: 33, comments: { pageInfo: { hasNextPage: false }, nodes: [
      { id: 'c3', author: { login: 'carol' }, body: 'Rename this variable for clarity.', url: 'https://github.com/x/c3' },
    ] } }),
  ];
}

function fakeThreads() {
  return normalizeReviewThreads(rawThreads());
}

// ---------- pure helpers ----------

{
  const normalized = normalizeReviewThreads([
    rawThread('keep'),
    rawThread('resolved', { isResolved: true }),
    rawThread('outdated', { isOutdated: true, line: null }),
    { id: 42 },
    null,
    rawThread('fallback-line', { line: null, originalLine: 21 }),
  ]);
  assert.deepEqual(normalized.map((thread) => thread.id), ['keep', 'outdated', 'fallback-line']);
  assert.equal(normalized[0].comments.length, 1);
  assert.equal(normalized[0].author, 'reviewer');
  assert.equal(normalized[0].isOutdated, false);
  assert.equal(normalized[1].isOutdated, true);
  assert.equal(normalized[1].line, 10, 'outdated unresolved threads retain their original anchor');
  assert.equal(normalized[2].line, 21, 'missing current line falls back to original line');
  assert.equal(normalized[2].isOutdated, false);
  pass('keeps every unresolved thread including outdated ones with line fallback');
}

{
  const truncated = rawThread('T-truncated', { comments: { pageInfo: { hasNextPage: true }, nodes: [
    { id: 'c1', author: { login: 'alice' }, body: 'first page only' },
  ] } });
  const threads = parseReviewThreadsPages([
    { nodes: [rawThreads()[0], rawThread('T-resolved', { isResolved: true })], pageInfo: { hasNextPage: true, endCursor: 'p1' } },
    { nodes: [truncated, rawThreads()[1]], pageInfo: { hasNextPage: false } },
  ]);
  assert.deepEqual(threads.map((thread) => thread.id), ['T1', 'T-truncated', 'T2']);
  assert.equal(threads.find((thread) => thread.id === 'T-truncated').commentsTruncated, true);
  assert.equal(threads.find((thread) => thread.id === 'T1').commentsTruncated, undefined);
  pass('flattens GraphQL pages and marks truncated comments');
}

{
  const findings = buildDiscussionFindings(fakeThreads());
  assert.equal(findings.length, 2);
  assert.equal(findings[0].threadId, 'T1');
  assert.equal(findings[0].file, 'src/app.js');
  assert.equal(findings[0].line, 12);
  assert.match(findings[0].description, /alice[\s\S]*add a null guard[\s\S]*bob[\s\S]*cover empty input/);
  assert.equal(findings[1].title, 'GitHub review thread: src/other.js:33');
  pass('builds one file-aware finding per thread with every reply');
}

{
  const threads = fakeThreads();
  const prompt = buildVerificationPrompt({ threads, sha: PUSHED, context: 'UPDATED SOURCE' });
  assert.match(prompt, /READ-ONLY/);
  assert.match(prompt, /Do not invent code/);
  assert.ok(prompt.includes(PUSHED));
  assert.match(prompt, /T1[\s\S]*add a null guard[\s\S]*cover empty input[\s\S]*T2[\s\S]*Rename this variable/);
  assert.ok(prompt.includes('UPDATED SOURCE'));
  pass('verification prompt includes all replies and source evidence');
}

{
  const threads = fakeThreads();
  assert.deepEqual(parseVerification('not json', threads), []);
  assert.deepEqual(parseVerification('{"results":"bad"}', threads), []);
  const parsed = parseVerification('```json\n{"results":[{"threadId":"T1","resolved":true,"reason":" guard added "},{"threadId":"T1","resolved":false,"reason":"dup"},{"threadId":"UNKNOWN","resolved":true},{"threadId":"T2","resolved":"yes","reason":"not boolean"}]}\n```', threads);
  assert.deepEqual(parsed, [
    { threadId: 'T1', resolved: true, reason: 'guard added' },
    { threadId: 'T2', resolved: false, reason: 'not boolean' },
  ]);
  pass('accepts only explicit boolean confirmations for known unique threads');
}

{
  const reply = buildDiscussionReply({ sha: PUSHED, reason: 'Guard added and covered by tests.' });
  assert.ok(reply.startsWith(`已在 ${PUSHED.slice(0, 7)} 中修复并经复审确认。`));
  assert.match(reply, /验证依据：Guard added and covered by tests\./);
  assert.match(reply, /— DSH Code Review$/);
  assert.equal(hasExistingDiscussionReply({ comments: [{ body: reply }] }, PUSHED), true);
  assert.equal(hasExistingDiscussionReply({ comments: [{ body: reply }] }, NEXT), false);
  assert.equal(hasExistingDiscussionReply({ comments: [{ body: 'thanks' }] }, PUSHED), false);
  assert.equal(hasExistingDiscussionReply(null, PUSHED), false);
  pass('reply carries commit evidence and can be recognized on retry');
}

// ---------- service harness ----------

function setup({
  remoteSha = BASE,
  pushSha = PUSHED,
  threads = rawThreads(),
  verification = null,
  changed = ['src/app.js'],
  testCommand = '',
  testResult = { ok: true, output: 'all green' },
  jobOverrides = {},
} = {}) {
  const dir = `${root}/state-${Math.random().toString(36).slice(2)}`;
  const calls = { graphql: [], runFix: [], commits: [], ensure: 0, tests: 0, pushes: 0, model: [], workspaceHeads: [] };
  const job = {
    prUrl: URL, status: 'clean', autoFix: true, readOnly: false,
    modelSelection: { provider: 'dsh', model: 'fake-reviewer', reasoningEffort: 'high' },
    pr: { headSha: BASE }, fixRounds: [{ round: 2 }], testCommand, testFailure: { marker: 'preserve-me' },
    ...jobOverrides,
  };
  const state = { remoteSha, threads };
  const review = {
    llm: { stream() { throw new Error('not called directly'); } },
    prJobs: new Map([[URL, job]]),
    loadPr: async () => null,
    resolvePr(hint) { assert.ok(hint === URL || hint === 'acme/demo#57'); return { ref: REF, url: URL }; },
    prStateDir() { return dir; },
    forge: { fetchChecks: async (ref) => { assert.equal(ref, REF); return { headSha: state.remoteSha, ok: true }; } },
    prCommentPending: () => false,
    checkFix: { isWriteActive: () => false },
    ensurePrWorkspace: async (_job, virtualPr) => { calls.ensure += 1; calls.workspaceHeads.push(virtualPr.headSha); },
    runFix: async (_job, round, findings, _event, options) => {
      calls.runFix.push({ round, findings, options });
      return 'Focused fix summary';
    },
    prChangedFiles: async () => changed,
    runTestCommand: async () => { calls.tests += 1; return testResult; },
    commitPrFix: async (_job, round, findings, files, options) => {
      calls.commits.push({ round, findings, files, options });
      return { sha: pushSha };
    },
    pushPrFix: async () => { calls.pushes += 1; state.remoteSha = pushSha; },
    collectFixContext: async () => 'UPDATED SOURCE AT PUSHED COMMIT',
    callDshModel: async (_job, request) => {
      calls.model.push(request);
      const results = verification ?? [
        { threadId: 'T1', resolved: true, reason: 'Null guard now covers both reported cases.' },
        { threadId: 'T2', resolved: false, reason: 'Variable was not renamed.' },
      ];
      return JSON.stringify({ results });
    },
  };
  const runner = async (query, fields) => {
    calls.graphql.push({ query, fields });
    if (query.includes('addPullRequestReviewThreadReply')) {
      if (state.replyThrows) throw new Error('reply API down');
      return { addPullRequestReviewThreadReply: { comment: { id: `reply-${fields.threadId}` } } };
    }
    if (query.includes('resolveReviewThread(input')) {
      if (state.resolveThrows?.has(fields.threadId)) { state.resolveThrows.delete(fields.threadId); throw new Error('resolve API down'); }
      if (state.resolveReturnsFalse?.has(fields.threadId)) return { resolveReviewThread: { thread: { id: fields.threadId, isResolved: false } } };
      return { resolveReviewThread: { thread: { id: fields.threadId, isResolved: true } } };
    }
    return { repository: { pullRequest: { reviewThreads: { nodes: state.threads, pageInfo: { hasNextPage: false } } } } };
  };
  const service = new DiscussionFixService(review, { runner });
  return { dir, calls, job, review, service, state };
}

const kinds = (calls) => calls.graphql.map(({ query }) => query.includes('addPullRequestReviewThreadReply') ? 'reply' : query.includes('resolveReviewThread(input') ? 'resolve' : 'list');
const finish = async (service, url = URL) => {
  const promise = service.running.get(url);
  assert.ok(promise, 'fix must register its running promise before returning');
  await promise;
};

// ---------- happy path + partial verification ----------

{
  const { service, calls, job, state, dir } = setup();
  const started = await service.fix(URL, ['T1', 'T2']);
  assert.equal(started.status, 'running');
  assert.equal(started.phase, 'preparing');
  assert.equal(service.isRunning(URL), true);
  await finish(service);
  const done = await service.snapshot(URL);
  assert.equal(done.status, 'partial', done.error || done.message);
  assert.equal(done.phase, 'done');
  assert.equal(done.error, null);
  assert.equal(done.headSha, PUSHED);
  assert.equal(done.lastRun.pushedHead, PUSHED);
  assert.equal(done.lastRun.commitSha, PUSHED);
  assert.equal(done.lastRun.summary, 'Focused fix summary');
  assert.equal(done.lastRun.testOk, null);
  assert.equal(done.lastRun.status, 'partial');
  assert.deepEqual(done.results, done.lastRun.results, 'panel snapshot exposes the flat result list');
  assert.deepEqual(done.results.map((item) => [item.threadId, item.verified, item.replyOk, item.resolveOk]), [
    ['T1', true, true, true],
    ['T2', false, false, false],
  ]);
  assert.deepEqual(done.lastRun.results.map((item) => [item.threadId, item.verified, item.replyOk, item.resolveOk]), [
    ['T1', true, true, true],
    ['T2', false, false, false],
  ]);
  assert.equal(done.lastRun.results[1].error, '复审未确认已解决，保持未解决');
  assert.equal(done.threads.find((thread) => thread.id === 'T1').isResolved, true);
  assert.equal(done.threads.find((thread) => thread.id === 'T2').isResolved, false);
  assert.match(done.message, /提交 bbbbbbb 已推送；复审确认 1\/2 条，已回复并解决 1 条。1 条未获确认，保持未解决。/);
  assert.equal(calls.ensure, 1);
  assert.deepEqual(calls.workspaceHeads, [BASE]);
  assert.equal(calls.runFix.length, 1);
  assert.equal(calls.runFix[0].round, 3);
  assert.equal(calls.runFix[0].options.mode, 'discussion');
  assert.deepEqual(calls.runFix[0].findings.map((finding) => finding.threadId), ['T1', 'T2']);
  assert.equal(calls.commits.length, 1);
  assert.equal(calls.commits[0].options.mode, 'discussion');
  assert.equal(calls.pushes, 1);
  assert.equal(calls.tests, 0);
  assert.equal(calls.model.length, 1);
  assert.match(calls.model[0].stage, /讨论修复复审（2 条）/);
  assert.match(calls.model[0].system, /read-only code-review verifier/);
  assert.equal(calls.model[0].maxTokens, 4000);
  assert.ok(calls.model[0].prompt.includes('UPDATED SOURCE AT PUSHED COMMIT'));
  assert.deepEqual(kinds(calls), ['list', 'reply', 'resolve']);
  assert.equal(calls.graphql[1].fields.threadId, 'T1');
  assert.ok(calls.graphql[1].fields.body.includes(PUSHED.slice(0, 7)));
  assert.match(calls.graphql[1].fields.body, /Null guard now covers both reported cases\./);
  assert.deepEqual(job.testFailure, { marker: 'preserve-me' });
  assert.equal(service.isRunning(URL), false);
  const persisted = JSON.parse(await fs.readFile(path.join(dir, 'discussions.json'), 'utf8'));
  assert.equal(persisted.status, 'partial');
  assert.equal(persisted.headSha, PUSHED);
  const listed = await service.list(URL);
  assert.deepEqual(listed.results, done.results, 'refreshing discussions preserves the last result list');
  pass('repairs selected threads, pushes once, and only closes verifier-confirmed threads');
}

// ---------- all confirmed + tests run ----------

{
  // A previous run pushed PUSHED. Later an external commit NEXT is reviewed and
  // job.pr.headSha advances, while persisted discussion state still names PUSHED.
  const { service, calls, job, state } = setup({ remoteSha: NEXT, jobOverrides: { pr: { headSha: NEXT } } });
  const persisted = await service.load(URL);
  persisted.headSha = BASE;
  await service.save(persisted);
  await service.fix(URL, ['T1']);
  await finish(service);
  const done = await service.snapshot(URL);
  assert.equal(done.status, 'done');
  assert.equal(done.lastRun.baseHead, NEXT);
  assert.deepEqual(calls.workspaceHeads, [NEXT]);
  assert.equal(done.lastRun.pushedHead, PUSHED);
  assert.equal(job.pr.headSha, NEXT, 'discussion repair does not rewrite the review job head');
  assert.equal(state.remoteSha, PUSHED);
  pass('accepts the freshly reviewed job head even when persisted discussion head is older');
}

{
  const { service, calls, job } = setup({
    testCommand: 'npm test',
    verification: [{ threadId: 'T1', resolved: true, reason: 'Guarded.' }, { threadId: 'T2', resolved: true, reason: 'Renamed.' }],
  });
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const done = await service.snapshot(URL);
  assert.equal(done.status, 'done');
  assert.equal(done.lastRun.status, 'done');
  assert.equal(done.lastRun.testOk, true);
  assert.equal(done.lastRun.testOutput, 'all green');
  assert.equal(calls.tests, 1);
  assert.deepEqual(kinds(calls), ['list', 'reply', 'resolve', 'reply', 'resolve']);
  assert.ok(done.threads.every((thread) => thread.isResolved === true));
  assert.deepEqual(job.testFailure, { marker: 'preserve-me' });
  pass('completes with tests and resolves every confirmed thread');
}

// ---------- conservative verifier parsing ----------

{
  const { service, calls } = setup({ verification: [{ threadId: 'T1', resolved: true, reason: 'Only one returned.' }, { threadId: 'GHOST', resolved: true, reason: 'ignore' }] });
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const done = await service.snapshot(URL);
  assert.equal(done.status, 'partial');
  assert.equal(done.lastRun.verification.length, 2);
  const missing = done.lastRun.verification.find((item) => item.threadId === 'T2');
  assert.equal(missing.resolved, false);
  assert.equal(missing.reason, '复审结果未包含该讨论，按未解决处理。');
  assert.deepEqual(kinds(calls), ['list', 'reply', 'resolve']);
  pass('missing verifier rows default to unresolved');
}

{
  const { service, calls } = setup({ verification: [{ threadId: 'T1', resolved: false, reason: 'Not actually fixed.' }, { threadId: 'T2', resolved: false, reason: 'Still unclear.' }] });
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const done = await service.snapshot(URL);
  assert.equal(done.status, 'partial');
  assert.equal(done.lastRun.status, 'unresolved');
  assert.equal(calls.pushes, 1, 'the fix commit was already pushed before read-only verification');
  assert.deepEqual(kinds(calls), ['list'], 'no reply or resolution without verifier confirmation');
  assert.match(done.message, /复审未确认任何讨论已解决；未回复、未标记解决/);
  assert.ok(done.threads.every((thread) => thread.isResolved === false));
  pass('never replies or resolves when verification confirms nothing');
}

// ---------- input and safety guards ----------

async function rejectsWithoutRun(overrides, pattern, mutate) {
  const { service, calls, review, job } = setup(overrides);
  if (mutate) mutate({ service, calls, review, job });
  await assert.rejects(() => service.fix(URL, overrides.ids ?? ['T1']), pattern);
  assert.equal(calls.ensure, 0);
  assert.equal(calls.runFix.length, 0);
  assert.equal(calls.pushes, 0);
  assert.equal(calls.graphql.filter(({ query }) => !query.includes('reviewThreads')).length, 0);
  assert.equal(service.isRunning(URL), false);
}

await rejectsWithoutRun({ jobOverrides: { readOnly: true } }, /只读/);
await rejectsWithoutRun({ jobOverrides: { autoFix: false } }, /只读/);
await rejectsWithoutRun({ jobOverrides: { modelSelection: null } }, /未配置 DSH 模型/);
await rejectsWithoutRun({}, /DSH 模型服务不可用/, ({ review }) => { review.llm = null; });
await rejectsWithoutRun({ jobOverrides: { status: 'issues_found' } }, /尚未完成或结论不是通过/);
await rejectsWithoutRun({ remoteSha: NEXT }, /已有新提交/);
await rejectsWithoutRun({ ids: ['T1', 'T-MISSING'] }, /所选讨论已变化/);
await rejectsWithoutRun({ ids: [] }, /请至少选择一条/);
await rejectsWithoutRun({}, /其他修复/ , ({ review }) => { review.prCommentPending = () => true; });
await rejectsWithoutRun({}, /检查修复正在写入/, ({ review }) => { review.checkFix = { isWriteActive: () => true }; });
pass('blocks read-only, missing DSH model, stale head, stale selection and conflicting writers');

{
  const { service, review } = setup();
  review.prJobs.clear();
  await assert.rejects(() => service.fix(URL, ['T1']), /请先完成一次 DSH 审查/);
  pass('requires a completed review job');
}

// ---------- failure before push ----------

{
  const { service, calls, job } = setup({ testCommand: 'npm test', testResult: { ok: false, output: 'AssertionError: expected guard' } });
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const failed = await service.snapshot(URL);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.phase, 'done');
  assert.equal(failed.lastRun.testOk, false);
  assert.match(failed.lastRun.testOutput, /expected guard/);
  assert.match(failed.error, /测试未通过，未提交、未推送/);
  assert.equal(calls.commits.length, 0);
  assert.equal(calls.pushes, 0);
  assert.equal(calls.model.length, 0);
  assert.deepEqual(kinds(calls), ['list']);
  assert.deepEqual(job.testFailure, { marker: 'preserve-me' });
  pass('failed tests stop before commit, push, reply or resolve');
}

{
  const { service, calls } = setup({ changed: [] });
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const failed = await service.snapshot(URL);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /未修改任何文件：Focused fix summary/);
  assert.equal(calls.pushes, 0);
  assert.deepEqual(kinds(calls), ['list']);
  pass('no-op model edits are reported as failure without GitHub writes');
}

// ---------- GitHub failures and idempotent recovery ----------

{
  const { service, calls, state, job } = setup();
  state.replyThrows = true;
  await service.fix(URL, ['T1', 'T2']);
  await finish(service);
  const first = await service.snapshot(URL);
  assert.equal(first.status, 'partial');
  assert.equal(first.headSha, PUSHED);
  assert.equal(first.lastRun.results[0].replyOk, false);
  assert.equal(first.lastRun.results[0].resolveOk, false);
  assert.match(first.lastRun.results[0].error, /reply API down/);
  assert.equal(first.threads.find((thread) => thread.id === 'T1').isResolved, false);
  assert.equal(calls.pushes, 1);

  // The pushed commit is verified. Retrying must not call the model or push again.
  state.replyThrows = false;
  const beforeCalls = calls.model.length;
  await service.fix(URL, ['T1']);
  await finish(service);
  const second = await service.snapshot(URL);
  assert.equal(second.status, 'done');
  assert.equal(second.lastRun.resumedFrom, first.lastRun.id);
  assert.equal(second.lastRun.pushedHead, PUSHED);
  assert.equal(calls.model.length, beforeCalls, 'recovery retries only GitHub side effects');
  assert.equal(calls.pushes, 1);
  assert.equal(calls.ensure, 2);
  assert.deepEqual(calls.workspaceHeads, [BASE, PUSHED]);
  assert.equal(calls.graphql.filter(({ query }) => query.includes('addPullRequestReviewThreadReply')).length, 2, 'one failed attempt, then one successful retry');
  assert.equal(calls.graphql.filter(({ query }) => query.includes('resolveReviewThread(input')).length, 1);
  assert.equal(second.threads.find((thread) => thread.id === 'T1').isResolved, true);
  assert.deepEqual(job.testFailure, { marker: 'preserve-me' });
  pass('failed GitHub reply recovers without re-running the model or pushing twice');
}

{
  const { service, calls, state } = setup();
  state.resolveThrows = new Set(['T1']);
  await service.fix(URL, ['T1']);
  await finish(service);
  const first = await service.snapshot(URL);
  assert.equal(first.status, 'partial');
  assert.equal(first.lastRun.results[0].replyOk, true);
  assert.equal(first.lastRun.results[0].resolveOk, false);
  assert.match(first.message, /1 条 GitHub 回复或解决失败/);
  assert.equal(first.threads.find((thread) => thread.id === 'T1').isResolved, false);
  assert.equal(calls.graphql.filter(({ query }) => query.includes('addPullRequestReviewThreadReply')).length, 1);

  // GitHub now returns our previous reply in the fresh thread. Recovery resolves only.
  state.threads = state.threads.map((thread) => thread.id === 'T1' ? { ...thread, comments: { ...thread.comments, nodes: [...thread.comments.nodes, { id: 'bot-reply', author: { login: 'bot' }, body: buildDiscussionReply({ sha: PUSHED, reason: 'Null guard now covers both reported cases.' }) }] } } : thread);
  const beforeModel = calls.model.length;
  await service.fix(URL, ['T1']);
  await finish(service);
  const second = await service.snapshot(URL);
  assert.equal(second.status, 'done');
  assert.equal(calls.model.length, beforeModel);
  assert.equal(calls.pushes, 1);
  assert.equal(calls.graphql.filter(({ query }) => query.includes('addPullRequestReviewThreadReply')).length, 1, 'no duplicate reply');
  assert.equal(calls.graphql.filter(({ query }) => query.includes('resolveReviewThread(input')).length, 2);
  assert.equal(second.lastRun.results[0].replyOk, true);
  assert.equal(second.lastRun.results[0].resolveOk, true);
  pass('reply succeeded but resolve failed: retry skips duplicate reply and resolves');
}

{
  const { service, calls } = setup({ remoteSha: PUSHED });
  const state = await service.load(URL);
  state.status = 'partial';
  state.headSha = PUSHED;
  state.lastRun = {
    id: 'prior', pushedHead: PUSHED, commitSha: PUSHED, status: 'unresolved',
    verification: [{ threadId: 'T1', resolved: false, reason: 'still broken' }, { threadId: 'T2', resolved: true, reason: 'fixed' }],
  };
  await service.save(state);
  await service.fix(URL, ['T1']);
  await finish(service);
  assert.equal(calls.runFix.length, 1, 'a thread the verifier rejected is sent back to the fixer');
  assert.deepEqual(calls.runFix[0].findings.map((finding) => finding.threadId), ['T1']);
  pass('unconfirmed threads are re-fixed instead of reusing a failed verification');
}

// ---------- persisted state / corrupted state ----------

{
  const { service, dir } = setup();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'discussions.json'), JSON.stringify({ status: 'running', phase: 'fixing', message: 'old', headSha: BASE }), 'utf8');
  const loaded = await service.load(URL);
  assert.equal(loaded.status, 'failed');
  assert.equal(loaded.phase, 'done');
  assert.match(loaded.error, /进程已中断/);
  assert.equal(service.isRunning(URL), false);
  pass('restart turns an orphaned running state into a clear failure');
}

{
  const { service, calls } = setup();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const original = service.review.runFix;
  service.review.runFix = async (...args) => { await gate; return original(...args); };
  await service.fix(URL, ['T1']);
  assert.equal(service.isRunning(URL), true);
  await assert.rejects(() => service.fix(URL, ['T1']), /已有讨论修复任务正在进行/);
  const listed = await service.list(URL);
  assert.equal(listed.status, 'running');
  assert.equal(calls.graphql.length, 1, 'listing during a run does not hit GitHub again');
  release();
  await finish(service);
  pass('rejects concurrent fixes and serves in-memory progress');
}

// ---------- PR API contract ----------

{
  const apiCalls = [];
  let current = { status: 'idle', phase: '', message: '发现 2 条未解决且未过期的 GitHub 讨论。', threads: [{ id: 'T1', isResolved: false }], headSha: null, lastRun: null };
  const fake = {
    discussionFix: {
      list: async (url) => { apiCalls.push(['list', url]); return current; },
      fix: async (url, ids) => { apiCalls.push(['fix', url, ids]); return { ...current, status: 'running', phase: 'preparing', lastRun: { threadIds: ids } }; },
    },
    getReviewConfig: () => ({ autoFix: true, engine: 'dsh' }),
  };
  const server = http.createServer(createPrApiHandler(fake));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  const post = async (body) => {
    const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, json: await response.json() };
  };
  try {
    const listed = await post({ action: 'discussions', url: URL });
    assert.equal(listed.status, 200);
    assert.equal(listed.json.ok, true);
    assert.deepEqual(listed.json.snapshot, current);
    assert.deepEqual(listed.json.discussion, current);
    assert.equal(listed.json.config.autoFix, true);

    const started = await post({ action: 'fix-discussions', url: URL, threadIds: [' T1 ', 'T1', 'T2', 42, '', '   '] });
    assert.equal(started.status, 200);
    assert.equal(started.json.ok, true);
    assert.equal(started.json.snapshot.status, 'running');
    assert.deepEqual(started.json.snapshot.lastRun.threadIds, ['T1', 'T2']);
    assert.deepEqual(started.json.discussion, started.json.snapshot);
    assert.deepEqual(apiCalls, [['list', URL], ['fix', URL, ['T1', 'T2']]]);

    for (const bad of [{ threadIds: [] }, { threadIds: ['   ', 7, null] }, { threadIds: Array.from({ length: 101 }, (_, index) => `T${index}`) }, { threadIds: ['x'.repeat(301)] }, { threadIds: 'T1' }]) {
      const rejected = await post({ action: 'fix-discussions', url: URL, ...bad });
      assert.equal(rejected.status, 400, JSON.stringify(bad).slice(0, 80));
      assert.equal(rejected.json.ok, false);
      assert.equal(rejected.json.error.message, '请选择有效的未解决 GitHub 讨论。');
    }
    assert.equal(apiCalls.length, 2, 'invalid selections never reach the fixer');

    fake.discussionFix = null;
    const unavailable = await post({ action: 'discussions', url: URL });
    assert.equal(unavailable.status, 500);
    assert.equal(unavailable.json.ok, false);
    pass('PR API lists and starts selected discussions, rejects malformed selections');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

{
  const fake = Object.create(ReviewService.prototype);
  fake.resolvePr = () => ({ ref: REF, url: URL });
  fake.discussionFix = { isRunning: (hint) => hint === URL };
  assert.equal(fake.isDiscussionFixRunning(URL), true);
  await assert.rejects(() => fake.continuePr(URL), /正在修复 GitHub 讨论/);
  await assert.rejects(() => fake.updateBranchPr(URL), /正在修复 GitHub 讨论/);
  fake.discussionFix = null;
  assert.equal(fake.isDiscussionFixRunning(URL), false);
  pass('continue and update-branch are locked while a discussion fix is running');
}

console.log(`PR_DISCUSSION_FIX_TESTS_PASSED ${passed}`);
await fs.rm(root, { recursive: true, force: true });
