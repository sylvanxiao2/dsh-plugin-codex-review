import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const THREADS_QUERY = `query($owner:String!,$name:String!,$number:Int!,$after:String){
  repository(owner:$owner,name:$name){
    pullRequest(number:$number){
      reviewThreads(first:100,after:$after){
        nodes{
          id isResolved isOutdated path line originalLine
          comments(first:100){
            nodes{ id author{login} body createdAt url commit{oid} }
            pageInfo{hasNextPage}
          }
        }
        pageInfo{hasNextPage endCursor}
      }
    }
  }
}`;

const REPLY_MUTATION = `mutation($threadId:ID!,$body:String!){
  addPullRequestReviewThreadReply(input:{pullRequestReviewThreadId:$threadId,body:$body}){
    comment{id url}
  }
}`;

const RESOLVE_MUTATION = `mutation($threadId:ID!){
  resolveReviewThread(input:{threadId:$threadId}){thread{id isResolved}}
}`;

function nowIso() { return new Date().toISOString(); }
function truncate(text, max) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value;
}

const DISCUSSION_STEPS = ['准备副本', '修复模型', '独立复审与回复', '完成'];

function threadProgressMap(state) {
  if (!state.threadProgress || typeof state.threadProgress !== 'object' || Array.isArray(state.threadProgress)) {
    state.threadProgress = {};
  }
  return state.threadProgress;
}

function setThreadProgress(state, ids, status, detailFn, phase) {
  const map = threadProgressMap(state);
  (Array.isArray(ids) ? ids : []).forEach((rawId, index) => {
    const id = String(rawId);
    const detail = typeof detailFn === 'function' ? detailFn(id, index) : detailFn;
    map[id] = {
      status: String(status),
      detail: truncate(detail || '', 800),
      phase: String(phase || state.phase || ''),
      updatedAt: nowIso(),
    };
  });
}

/** Convert GitHub GraphQL reviewThreads nodes into a small, serialisable shape. */
function reviewLine(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function normalizeReviewThreads(nodes) {
  const list = Array.isArray(nodes) ? nodes : [];
  return list
    .filter((thread) => thread && typeof thread.id === 'string' && thread.isResolved !== true)
    .map((thread) => {
      const comments = (Array.isArray(thread.comments?.nodes) ? thread.comments.nodes : [])
        .filter(Boolean)
        .map((comment) => ({
          id: String(comment.id || ''),
          author: String(comment.author?.login || 'unknown'),
          body: String(comment.body || ''),
          createdAt: comment.createdAt || '',
          url: comment.url || '',
          commitOid: String(comment.commit?.oid || ''),
        }));
      return {
        id: thread.id,
        path: String(thread.path || ''),
        line: reviewLine(thread.line) ?? reviewLine(thread.originalLine),
        originalLine: reviewLine(thread.originalLine),
        author: comments[0]?.author || '',
        body: comments[0]?.body || '',
        url: comments[0]?.url || '',
        comments,
        isResolved: false,
        isOutdated: thread.isOutdated === true,
      };
    });
}

/** Flatten the GraphQL pages. Comments beyond the first page are marked as truncated. */
export function parseReviewThreadsPages(pages) {
  const nodes = [];
  for (const page of pages || []) {
    for (const thread of page?.nodes || []) nodes.push(thread);
  }
  const threads = normalizeReviewThreads(nodes);
  for (const thread of threads) {
    const raw = nodes.find((node) => node?.id === thread.id);
    if (raw?.comments?.pageInfo?.hasNextPage) thread.commentsTruncated = true;
  }
  return threads;
}

/**
 * Convert unresolved GitHub threads into findings for the existing isolated fixer.
 * File/line metadata is retained so collectFixContext reads the relevant source
 * files instead of relying on a truncated PR diff prefix.
 */
export function buildDiscussionFindings(threads) {
  return (Array.isArray(threads) ? threads : []).map((thread, index) => {
    const pathName = String(thread.path || '').replace(/\\/g, '/');
    const line = reviewLine(thread.line) ?? 1;
    const comments = Array.isArray(thread.comments) && thread.comments.length
      ? thread.comments
      : [{ author: thread.author || 'reviewer', body: thread.body || '' }];
    const discussion = comments
      .map((comment) => `@${comment.author || 'reviewer'}:\n${String(comment.body || '').trim()}`)
      .join('\n\n');
    return {
      no: index + 1,
      severity: 'high',
      title: `GitHub review thread: ${pathName || 'unknown file'}${line ? `:${line}` : ''}`,
      file: pathName,
      line,
      description: `Existing unresolved GitHub pull-request review discussion. Address the reviewer's concrete concern, including any later replies. Do not dismiss it merely because the current diff snippet looks fine.\n\n${discussion}`,
      suggestion: 'Inspect the current file contents, implement the requested correction with focused edits, and keep existing behaviour covered by relevant tests.',
      threadId: thread.id,
    };
  });
}

const SOURCE_FILE_EXT = 'ts|tsx|js|jsx|mjs|cjs|mts|cts|json|jsonc|html|htm|css|scss|less|sass|vue|svelte|py|rb|go|rs|java|kt|swift|c|h|hpp|cpp|cs|php|md|markdown|ya?ml|toml|ini|cfg|conf|sh|sql|xml|svg';
const BACKTICKED_PATH_RE = new RegExp('`([^`\\n]+\\.(?:' + SOURCE_FILE_EXT + '))`', 'gi');
const SLASHED_PATH_RE = new RegExp('(?:[\\w@.-]+/)+[\\w@.-]+\\.(?:' + SOURCE_FILE_EXT + ')(?![\\w-])', 'gi');

/** Extract candidate repository file paths mentioned in a discussion text (backticked paths first, then bare source paths). */
export function extractDiscussionFileCandidates(text) {
  const value = String(text || '').replace(/\\/g, '/');
  const candidates = new Set();
  const push = (raw) => {
    const rel = String(raw || '').trim().replace(/^\.?\//, '');
    if (!rel || rel.length > 200 || rel.includes('..')) return;
    if (rel.startsWith('/') || /^[a-z]:\//i.test(rel)) return;
    if (!new RegExp('\\.(?:' + SOURCE_FILE_EXT + ')$', 'i').test(rel)) return;
    candidates.add(rel);
  };
  for (const match of value.matchAll(BACKTICKED_PATH_RE)) push(match[1]);
  for (const match of value.matchAll(SLASHED_PATH_RE)) push(match[0]);
  return [...candidates];
}

/**
 * Validate discussion-mentioned paths against the fix workspace and attach the
 * surviving ones (max 5 per finding) as `relatedFiles` so collectFixContext can
 * supply their contents to the fix model.
 */
export async function attachRelatedFiles(findings, repoRoot) {
  if (!repoRoot || !Array.isArray(findings)) return findings;
  let realRoot;
  try {
    realRoot = await fs.realpath(path.resolve(repoRoot));
  } catch {
    return findings;
  }
  for (const finding of findings) {
    const own = String(finding.file || '').replace(/\\/g, '/');
    const related = [];
    for (const rel of extractDiscussionFileCandidates(finding.description)) {
      if (related.length >= 5) break;
      if (rel === own) continue;
      try {
        const real = await fs.realpath(path.resolve(realRoot, rel));
        const stat = await fs.stat(real);
        const inside = path.relative(realRoot, real);
        if (!stat.isFile() || !inside || inside.startsWith('..') || path.isAbsolute(inside)) continue;
        related.push(rel);
      } catch {
        // Candidate does not exist in the fix workspace; skip it.
      }
    }
    if (related.length) finding.relatedFiles = related;
  }
  return findings;
}

/** Build a conservative, read-only verification prompt for the already pushed fix. */
export function buildVerificationPrompt({ threads, sha, context }) {
  const items = (Array.isArray(threads) ? threads : []).map((thread) => ({
    threadId: thread.id,
    path: thread.path,
    line: thread.line ?? thread.originalLine ?? null,
    comments: (Array.isArray(thread.comments) && thread.comments.length
      ? thread.comments
      : [{ author: thread.author || 'reviewer', body: thread.body || '' }])
      .map((comment) => ({ author: comment.author || 'reviewer', body: truncate(comment.body || '', 6000) })),
  }));
  return [
    'You are independently verifying whether a pushed code change resolves existing GitHub review threads.',
    'You are READ-ONLY: do not edit files, commit, push, call tools, or write to GitHub. Judge only from the evidence below.',
    'For EACH thread, mark resolved=true only when the updated source clearly and directly addresses every concrete concern in the thread (including later replies). If the concern remains, only partially fixed, is untested where testing is clearly required, or you are uncertain, mark resolved=false and explain why.',
    'Do not invent code or assume a change exists outside the provided evidence. A thread is not resolved merely because it was listed as a finding.',
    `Pushed fix commit: ${sha}`,
    '',
    'Unresolved threads (JSON):',
    JSON.stringify(items, null, 2),
    '',
    'Updated source evidence (current files at the pushed commit):',
    context || '(no source context available)',
    '',
    'Return ONLY JSON with this shape: {"results":[{"threadId":"exact id","resolved":true|false,"reason":"brief evidence-based explanation"}]}. Include exactly one result per thread.',
  ].join('\n');
}

/** Parse and validate the verifier response. Unknown or duplicate IDs are ignored. */
export function parseVerification(raw, threads) {
  let payload = raw;
  if (typeof raw === 'string') {
    const text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try { payload = JSON.parse(text); } catch { return []; }
  }
  if (!payload || !Array.isArray(payload.results)) return [];
  const known = new Map((Array.isArray(threads) ? threads : []).map((thread) => [thread.id, thread]));
  const seen = new Set();
  const results = [];
  for (const item of payload.results) {
    const id = String(item?.threadId || '');
    if (!known.has(id) || seen.has(id)) continue;
    seen.add(id);
    results.push({
      threadId: id,
      resolved: item.resolved === true,
      reason: truncate(String(item.reason || '').trim(), 1500),
    });
  }
  return results;
}

export function buildDiscussionReply({ sha, reason }) {
  const detail = String(reason || '').trim();
  return [
    `已在 ${String(sha).slice(0, 7)} 中修复并经复审确认。`,
    detail ? `验证依据：${detail}` : '',
    '',
    '— DSH Code Review',
  ].filter((line, index, all) => line !== '' || index === all.length - 1 || all[index - 1] !== '').join('\n');
}

/** A previous run may have replied successfully and then failed to resolve the thread. */
export function hasExistingDiscussionReply(thread, sha) {
  const prefix = `已在 ${String(sha || '').slice(0, 7)} 中修复并经复审确认。`;
  const comments = Array.isArray(thread?.comments) ? thread.comments : [];
  return comments.some((comment) => {
    const body = String(comment?.body || '');
    return body.includes(prefix) && body.includes('— DSH Code Review');
  });
}

function emptyState() {
  return {
    version: 1,
    status: 'idle',
    phase: '',
    message: '',
    error: null,
    threads: null,
    threadsAt: null,
    headSha: null,
    lastRun: null,
    progress: { step: 0, phase: '', steps: DISCUSSION_STEPS.slice(), summary: '' },
    threadProgress: {},
    updatedAt: null,
  };
}

/**
 * Explicit, opt-in repair loop for existing GitHub review discussions.
 * It reuses ReviewService's isolated workspace, model fixer, tests and push helpers.
 * GitHub threads are only replied to and resolved after a separate read-only
 * verification confirms the pushed code addresses them.
 */
export class DiscussionFixService {
  constructor(review, options = {}) {
    this.review = review;
    this.runner = options.runner || null;
    this.states = new Map();
    this.running = new Map();
    this.started = new Map();
  }

  stateFile(url) {
    return path.join(this.review.prStateDir(url), 'discussions.json');
  }

  isRunning(urlHint) {
    try {
      const { url } = this.review.resolvePr(urlHint);
      return this.running.has(url);
    } catch {
      return false;
    }
  }

  async load(url) {
    if (this.states.has(url)) return this.states.get(url);
    let state = emptyState();
    try {
      const data = JSON.parse(await fs.readFile(this.stateFile(url), 'utf8'));
      if (data && typeof data === 'object') state = { ...state, ...data };
    } catch { /* first use */ }
    if (state.status === 'running') {
      state = { ...state, status: 'failed', phase: 'done', error: '上一次讨论修复进程已中断，未完成的改动不会保留；请重新发起。', message: '上一次讨论修复进程已中断。' };
    }
    this.states.set(url, state);
    return state;
  }

  async save(state) {
    state.updatedAt = nowIso();
    const file = this.stateFile(state.prUrl);
    await fs.mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(state, null, 2), 'utf8');
    await fs.rename(temp, file);
  }

  present(state) {
    // The panel renders a flat result list; persisted runs keep details under lastRun.
    return { ...state, results: Array.isArray(state.lastRun?.results) ? state.lastRun.results : [] };
  }

  async snapshot(urlHint) {
    try {
      const { url } = this.review.resolvePr(urlHint);
      const state = await this.load(url);
      return this.present(state);
    } catch {
      return null;
    }
  }

  async ghGraphql(query, fields = {}) {
    if (typeof this.runner === 'function') return this.runner(query, fields);
    const args = ['api', 'graphql', '-f', `query=${query}`];
    for (const [name, value] of Object.entries(fields)) {
      if (typeof value === 'number' && Number.isInteger(value)) args.push('-F', `${name}=${value}`);
      else args.push('-f', `${name}=${String(value)}`);
    }
    let stdout;
    try {
      ({ stdout } = await execFileAsync('gh', args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 120000 }));
    } catch (error) {
      const detail = String(error?.stderr || error?.message || error || '').trim();
      throw new Error(`GitHub GraphQL 请求失败：${truncate(detail, 800)}`);
    }
    let data;
    try { data = JSON.parse(stdout); } catch { throw new Error('GitHub GraphQL 返回了无法解析的响应。'); }
    if (Array.isArray(data.errors) && data.errors.length) {
      throw new Error(`GitHub GraphQL 返回错误：${truncate(data.errors.map((item) => item?.message || JSON.stringify(item)).join('; '), 800)}`);
    }
    return data.data;
  }

  githubCoordinates(ref) {
    const repo = ref?.repository || {};
    const host = String(repo.host || '');
    const forge = String(repo.forge || '').toLowerCase();
    if (forge !== 'github' && !/github\.com/i.test(host)) throw new Error('修复 GitHub 讨论目前仅支持 GitHub 仓库。');
    const owner = String(repo.owner || '');
    const name = String(repo.name || '');
    const number = Number(ref.number);
    if (!owner || !name || !Number.isInteger(number)) throw new Error('PR 链接缺少 GitHub 仓库或编号。');
    return { owner, name, number };
  }

  async fetchUnresolved(ref) {
    const { owner, name, number } = this.githubCoordinates(ref);
    const pages = [];
    let after = '';
    for (let pageIndex = 0; pageIndex < 20; pageIndex += 1) {
      const data = await this.ghGraphql(THREADS_QUERY, { owner, name, number, ...(after ? { after } : {}) });
      const connection = data?.repository?.pullRequest?.reviewThreads;
      if (!connection || !Array.isArray(connection.nodes)) throw new Error('GitHub 未返回该 PR 的 reviewThreads；请确认登录账号有读取权限。');
      pages.push(connection);
      if (!connection.pageInfo?.hasNextPage || !connection.pageInfo?.endCursor) break;
      after = String(connection.pageInfo.endCursor);
    }
    return parseReviewThreadsPages(pages);
  }

  async list(urlHint) {
    const { ref, url } = this.review.resolvePr(urlHint);
    if (this.running.has(url)) return this.snapshot(url);
    const state = await this.load(url);
    if (state.status === 'running') return this.present(state);
    try {
      state.threads = await this.fetchUnresolved(ref);
      state.threadsAt = nowIso();
      state.error = null;
      state.message = state.threads.length ? `发现 ${state.threads.length} 条未解决的 GitHub 讨论。` : '未发现未解决的 GitHub 讨论。';
      if (state.status !== 'done' && state.status !== 'partial') state.status = 'idle';
      await this.save(state);
    } catch (error) {
      state.error = String(error?.message || error || '读取 GitHub 讨论失败。');
      state.message = state.error;
      await this.save(state);
    }
    return this.present(state);
  }

  async fix(urlHint, threadIds) {
    const { ref, url } = this.review.resolvePr(urlHint);
    if (this.running.has(url)) throw new Error('该 PR 已有讨论修复任务正在进行，请等待完成。');
    const state = await this.load(url);
    if (state.status === 'running') throw new Error('该 PR 已有讨论修复任务正在进行，请等待完成。');
    const job = this.review.prJobs.get(url) || await this.review.loadPr(url);
    if (!job) throw new Error('请先完成一次 DSH 审查，再修复 GitHub 讨论。');
    if (job.status !== 'clean') throw new Error('当前审查尚未完成或结论不是通过，请先完成最新审查。');
    if (job.readOnly === true || job.autoFix !== true) throw new Error('当前审查为只读；请开启自动修复并重新审查后再修复讨论。');
    if (!job.modelSelection?.provider || !job.modelSelection?.model) {
      throw new Error('当前审查未配置 DSH 模型；讨论修复需要 DSH 模型执行独立复审，请在模型设置中选择 DSH 模型并重新审查。');
    }
    if (!this.review.llm || typeof this.review.llm.stream !== 'function') throw new Error('DSH 模型服务不可用，无法独立复审讨论修复结果。');
    if (job.manualAdvisory || this.review.prCommentPending?.(job)) throw new Error('当前审查仍在处理其他修复或发布评论，请稍后再试。');
    if (this.review.checkFix?.isWriteActive?.(url)) throw new Error('检查修复正在写入同一 PR，请等待完成后再修复讨论。');
    const remote = await this.review.forge.fetchChecks(ref);
    if (!remote || remote.ok === false || !remote.headSha) throw new Error('无法读取 PR 最新提交，暂不能修复讨论。');
    // state.headSha may be a commit pushed by an earlier discussion-fix run while the
    // review job still points at its original head. Conversely, after an external
    // commit is reviewed, job.pr.headSha is newer than state.headSha. Both reviewed
    // heads are valid; any other remote head requires a fresh review first.
    const expectedHead = String(remote.headSha);
    const allowedHeads = new Set([state.headSha, job.pr?.headSha].filter(Boolean).map(String));
    if (!allowedHeads.has(expectedHead)) throw new Error('PR 已有新提交，请先重新审查最新提交，再修复其未解决讨论。');
    const fresh = await this.fetchUnresolved(ref);
    const wanted = new Set((Array.isArray(threadIds) ? threadIds : []).map(String).filter(Boolean));
    if (!wanted.size) throw new Error('请至少选择一条未解决的 GitHub 讨论。');
    const selected = fresh.filter((thread) => wanted.has(thread.id));
    if (selected.length !== wanted.size) throw new Error('所选讨论已变化或已解决，请刷新列表后重试。');
    state.threads = fresh;
    state.threadsAt = nowIso();
    state.error = null;
    state.status = 'running';
    state.phase = 'preparing';
    state.message = `正在准备修复 ${selected.length} 条 GitHub 讨论…`;
    state.progress = { step: 1, phase: 'preparing', steps: DISCUSSION_STEPS.slice(), summary: state.message };
    setThreadProgress(state, selected.map((thread) => thread.id), 'queued',
      (_id, index) => `等待修复模型处理（队列第 ${index + 1} 条）`, 'preparing');
    const previousRun = state.lastRun;
    state.lastRun = {
      id: `discussion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      startedAt: nowIso(), finishedAt: null, status: 'running', baseHead: expectedHead,
      pushedHead: null, commitSha: null, threadIds: selected.map((thread) => thread.id),
      testOk: null, testOutput: '', summary: '', error: null, verification: [], results: [], resumedFrom: null,
    };
    await this.save(state);
    // A previous run may have pushed and verified the fix, then failed to call GitHub.
    // Retrying those already-confirmed threads must only retry the GitHub side effects.
    const resumeRun = previousRun?.pushedHead === expectedHead && Array.isArray(previousRun?.verification)
      && previousRun.verification.some((item) => item?.resolved === true) ? previousRun : null;
    const promise = this.runFix(url, ref, job, state, selected, resumeRun)
      .catch(async (error) => {
        state.status = 'failed';
        state.phase = 'done';
        state.error = truncate(String(error?.message || error || '讨论修复失败。'), 1500);
        state.message = `讨论修复失败：${state.error}`;
        state.progress = {
          step: 3, phase: 'done', steps: DISCUSSION_STEPS.slice(),
          summary: truncate(state.message, 500),
        };
        setThreadProgress(state, selected.map((thread) => thread.id), 'unresolved',
          () => `讨论修复失败：${state.error}`, 'done');
        if (state.lastRun) {
          state.lastRun.status = 'failed';
          state.lastRun.error = state.error;
          state.lastRun.finishedAt = nowIso();
        }
        await this.save(state).catch(() => {});
      })
      .finally(() => { this.running.delete(url); });
    this.running.set(url, promise);
    return this.present(state);
  }

  async runFix(url, ref, job, state, threads, resumeRun = null) {
    const run = state.lastRun;
    const progress = async (phase, message, opts = {}) => {
      state.phase = phase;
      state.message = message;
      state.progress = {
        step: Number.isInteger(opts.step) ? opts.step : (state.progress?.step || 1),
        phase,
        steps: Array.isArray(state.progress?.steps) && state.progress.steps.length
          ? state.progress.steps : DISCUSSION_STEPS.slice(),
        summary: truncate(message, 500),
      };
      if (opts.threadStatus) {
        setThreadProgress(state, opts.threadIds || threads.map((thread) => thread.id),
          opts.threadStatus, opts.threadDetail || message, phase);
      }
      await this.save(state);
    };
    const baseHead = run.baseHead;
    const virtualPr = { ...job.pr, headSha: baseHead };
    job.cancelRequested = false;
    job.pauseRequested = false;
    job.stopRequested = false;
    job.abortController = new AbortController();
    const previousTestFailure = job.testFailure;
    job.testFailure = null;
    job.noFixNeededResult = null;
    try {
      await progress('preparing', `正在准备隔离工作副本（${String(baseHead).slice(0, 7)}）…`);
      await this.review.ensurePrWorkspace(job, virtualPr);
      const priorVerified = Array.isArray(resumeRun?.verification) ? resumeRun.verification : [];
      const canResume = priorVerified.length > 0 && threads.every((thread) => priorVerified.some((item) => item.threadId === thread.id && item.resolved === true));
      if (canResume) {
        const selectedVerified = priorVerified.filter((item) => threads.some((thread) => thread.id === item.threadId));
        run.resumedFrom = resumeRun.id;
        run.commitSha = resumeRun.commitSha;
        run.pushedHead = baseHead;
        run.testOk = resumeRun.testOk ?? null;
        run.testOutput = resumeRun.testOutput || '';
        run.summary = resumeRun.summary || '';
        run.verification = selectedVerified;
        await progress('resolving', `提交 ${String(baseHead).slice(0, 7)} 已推送并通过复审，正在重试回复并标记解决 GitHub 讨论…`, {
          step: 3,
          threadStatus: 'resolving',
          threadDetail: '复审已确认，正在重试回复并标记解决…',
        });
        await this.applyResolutions(state, run, threads, selectedVerified, String(baseHead));
        return;
      }
      const findings = buildDiscussionFindings(threads);
      try {
        await attachRelatedFiles(findings, job.workspaceDir || job.repoPath);
      } catch {
        // Related-file enrichment is best-effort; the fix proceeds without it.
      }
      await progress('fixing', `正在调用修复模型处理 ${findings.length} 条 GitHub 讨论…`, {
        step: 2,
        threadStatus: 'running',
        threadDetail: (_id, index) => index === 0
          ? '正在隔离副本中修复此条讨论…'
          : `等待修复模型处理（队列第 ${index + 1} 条）`,
      });
      const round = Math.max(0, ...(job.fixRounds || []).map((item) => Number(item?.round) || 0)) + 1;
      const summary = await this.review.runFix(job, round, findings, undefined, { mode: 'discussion' });
      const changed = await this.review.prChangedFiles(job);
      if (!changed.length) throw new Error(`修复模型未修改任何文件：${truncate(summary || '无说明', 600)}`);
      run.summary = truncate(summary || '', 4000);
      await progress('fixing', '修复模型已生成改动，准备测试与提交…', {
        step: 2,
        threadStatus: 'resolving',
        threadDetail: '修复改动已生成，等待测试与独立复审…',
      });
      let testOutput = '';
      if (String(job.testCommand || '').trim()) {
        await progress('testing', '修复已完成，正在运行项目测试…', {
          step: 2,
          threadStatus: 'resolving',
          threadDetail: '正在运行项目测试…',
        });
        const test = await this.review.runTestCommand(job);
        testOutput = test.output || '';
        run.testOk = test.ok === true;
        run.testOutput = truncate(testOutput, 2400);
        if (!test.ok) throw new Error(`修复后的测试未通过，未提交、未推送：${truncate(testOutput || '测试失败', 900)}`);
      } else {
        run.testOk = null;
      }
      await progress('pushing', '测试通过，正在提交并推送修复…', {
        step: 2,
        threadStatus: 'resolving',
        threadDetail: '正在提交并推送修复…',
      });
      const commit = await this.review.commitPrFix(job, round, findings, changed, { mode: 'discussion' });
      run.commitSha = commit.sha;
      await this.review.pushPrFix(job);
      const pushedHead = String(commit.sha);
      run.pushedHead = pushedHead;
      state.headSha = pushedHead;
      await progress('verifying', `提交 ${pushedHead.slice(0, 7)} 已推送，正在独立复审是否真正解决各条讨论…`, {
        step: 3,
        threadStatus: 'resolving',
        threadDetail: '正在独立复审是否真正解决本条讨论…',
      });
      const verified = await this.verify(job, findings, threads, pushedHead);
      run.verification = verified;
      await this.applyResolutions(state, run, threads, verified, pushedHead);
    } finally {
      job.testFailure = previousTestFailure;
    }
  }

  async applyResolutions(state, run, threads, verified, pushedHead) {
      const resolvedResults = verified.filter((item) => item.resolved === true);
      if (!resolvedResults.length) {
        run.status = 'unresolved';
        run.finishedAt = nowIso();
        state.status = 'partial';
        state.phase = 'done';
        state.message = `已推送 ${pushedHead.slice(0, 7)}，但复审未确认任何讨论已解决；未回复、未标记解决。`;
        state.progress = {
          step: 4, phase: 'done', steps: DISCUSSION_STEPS.slice(),
          summary: truncate(state.message, 500),
        };
        setThreadProgress(state, threads.map((thread) => thread.id), 'unresolved',
          (id) => {
            const verdict = verified.find((item) => item.threadId === id);
            return `复审未确认已解决：${verdict?.reason || '未获复审确认，保持未解决'}`;
          }, 'done');
        await this.save(state);
        return;
      }
      state.phase = 'resolving';
      state.message = `复审确认 ${resolvedResults.length}/${threads.length} 条讨论已解决，正在逐条回复并标记解决…`;
      state.progress = { step: 3, phase: 'resolving', steps: DISCUSSION_STEPS.slice(), summary: truncate(state.message, 500) };
      await this.save(state);
      for (const item of verified) {
        const thread = threads.find((entry) => entry.id === item.threadId);
        const result = { threadId: item.threadId, path: thread?.path || '', line: thread?.line ?? null, verified: item.resolved === true, reason: item.reason, replyOk: false, resolveOk: false, error: null };
        if (!item.resolved) {
          result.error = '复审未确认已解决，保持未解决';
          setThreadProgress(state, [item.threadId], 'unresolved',
            `复审未确认已解决：${item.reason || '保持未解决'}`, 'resolving');
          run.results.push(result);
          continue;
        }
        setThreadProgress(state, [item.threadId], 'resolving',
          '复审已确认，正在回复并标记解决…', 'resolving');
        try {
          if (hasExistingDiscussionReply(thread, pushedHead)) {
            // Reply succeeded on an earlier attempt but resolve failed: never post a duplicate reply.
            result.replyOk = true;
          } else {
            const reply = await this.ghGraphql(REPLY_MUTATION, { threadId: item.threadId, body: buildDiscussionReply({ sha: pushedHead, reason: item.reason }) });
            if (!reply?.addPullRequestReviewThreadReply?.comment?.id) throw new Error('GitHub 未返回回复评论 ID');
            result.replyOk = true;
          }
          const resolved = await this.ghGraphql(RESOLVE_MUTATION, { threadId: item.threadId });
          if (resolved?.resolveReviewThread?.thread?.isResolved !== true) throw new Error('GitHub 未确认讨论已解决');
          result.resolveOk = true;
          const local = state.threads?.find((entry) => entry.id === item.threadId);
          if (local) local.isResolved = true;
          setThreadProgress(state, [item.threadId], 'resolved',
            '已确认修复 · 已回复并解决', 'resolving');
        } catch (error) {
          result.error = truncate(String(error?.message || error || '回复或标记解决失败'), 800);
          setThreadProgress(state, [item.threadId], 'failed',
            `复审已确认，但 GitHub 回复或标记解决失败：${result.error}`, 'resolving');
        }
        run.results.push(result);
      }
      const unresolved = verified.filter((item) => item.resolved !== true);
      const failedOps = run.results.filter((item) => item.verified && (!item.replyOk || !item.resolveOk));
      run.status = unresolved.length || failedOps.length ? 'partial' : 'done';
      run.finishedAt = nowIso();
      state.status = run.status === 'done' ? 'done' : 'partial';
      state.phase = 'done';
      state.error = null;
      const resolvedCount = run.results.filter((item) => item.resolveOk).length;
      const parts = [`提交 ${pushedHead.slice(0, 7)} 已推送；复审确认 ${verified.filter((item) => item.resolved).length}/${threads.length} 条，已回复并解决 ${resolvedCount} 条。`];
      state.progress = { step: 4, phase: 'done', steps: DISCUSSION_STEPS.slice(), summary: truncate(parts.join(''), 500) };
      if (unresolved.length) parts.push(`${unresolved.length} 条未获确认，保持未解决。`);
      if (failedOps.length) parts.push(`${failedOps.length} 条 GitHub 回复或解决失败，保持/可能仍为未解决。`);
      state.message = parts.join('');
      await this.save(state);
  }

  async verify(job, findings, threads, pushedHead) {
    const context = await this.review.collectFixContext(job, findings, Infinity);
    const prompt = buildVerificationPrompt({ threads, sha: pushedHead, context });
    const raw = await this.review.callDshModel(job, {
      stage: `讨论修复复审（${threads.length} 条）`,
      system: 'You are a strict, read-only code-review verifier. Output only valid JSON matching the requested schema.',
      prompt,
      maxTokens: 4000,
    });
    const results = parseVerification(raw, threads);
    const byId = new Map(results.map((item) => [item.threadId, item]));
    return threads.map((thread) => byId.get(thread.id) || { threadId: thread.id, resolved: false, reason: '复审结果未包含该讨论，按未解决处理。' });
  }
}
