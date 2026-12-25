/**
 * 审查轮次问题台账（issue ledger）
 *
 * 纯函数模块：不读写文件、不访问网络、不依赖时间，便于单元测试与旧快照迁移。
 * 所有导出函数都不修改入参，而是返回新的台账/数组。
 */

export const LEDGER_VERSION = 2;
export const DEFAULT_BLOCKING_SEVERITIES = ['blocker', 'high'];

export const ISSUE_STATUS = {
  OPEN: 'open',
  FIXING: 'fixing',
  PENDING_REVIEW: 'pending_review',
  RESOLVED: 'resolved',
  STILL_OPEN: 'still_open',
  UNRESOLVED: 'unresolved',
  ADVISORY: 'advisory',
  STALE: 'stale',
};

export const ISSUE_STATUS_LABEL = {
  open: '待修复',
  fixing: '修复中',
  pending_review: '待复审',
  resolved: '已解决',
  still_open: '仍存在',
  unresolved: '未解决',
  advisory: '建议',
  stale: '已过期',
};

/** 台账摘要中状态标签的展示顺序。 */
export const ISSUE_STATUS_ORDER = ['open', 'fixing', 'pending_review', 'still_open', 'unresolved', 'resolved', 'advisory', 'stale'];

/** 视为流程终态的状态；进入这些状态时台账要收口。 */
export const TERMINAL_STATUSES = new Set([
  'clean', 'issues_found', 'max_rounds', 'blocked', 'push_failed', 'cancelled', 'interrupted', 'awaiting_merge', 'merged', 'merged_local',
]);

export function emptyLedger() {
  return { version: LEDGER_VERSION, nextNo: 1, issues: [], pushedFixRounds: [], pushedFixCommits: {} };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function normalizeSeverityValue(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (['blocker', 'critical', 'fatal', 'p0'].includes(raw)) return 'blocker';
  if (['high', 'error', 'major', 'p1'].includes(raw)) return 'high';
  if (['low', 'info', 'minor', 'nit', 'p3'].includes(raw)) return 'low';
  return 'medium';
}

function normalizeBlockingSet(value) {
  const list = Array.isArray(value) && value.length ? value : DEFAULT_BLOCKING_SEVERITIES;
  return new Set(list.map(normalizeSeverityValue));
}

const TITLE_PREFIX_RE = /^(?:(?:fix|bug|todo|issue|chore|refactor|hotfix)\s*[:：]\s*|\[(?:bug|fix|todo|issue)\]\s*)+/i;
const TITLE_PUNCT_RE = /[`"'“”‘’.,;:!?，。；：！？、()（）\[\]【】{}<>《》]/g;

/** 标题归一化：忽略大小写、全半角、标点、空白以及 fix:/[bug] 等常见前缀。 */
export function normalizeTitle(title) {
  let text = String(title ?? '').normalize('NFKC').toLowerCase().trim();
  text = text.replace(TITLE_PREFIX_RE, '');
  text = text.replace(TITLE_PUNCT_RE, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/** 文件路径归一化：统一斜杠、去掉前导 ./ 与盘符，保留 Git 路径的大小写。 */
export function normalizeFile(file) {
  let text = String(file ?? '').trim().replace(/\\/g, '/');
  text = text.replace(/^[a-zA-Z]:\//, '');
  text = text.replace(/^(?:\.\/)+/, '').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
  return text;
}

function bigrams(text) {
  const map = new Map();
  const value = text.replace(/\s+/g, ' ');
  if (value.length < 2) {
    if (value) map.set(value, 1);
    return map;
  }
  for (let i = 0; i < value.length - 1; i += 1) {
    const gram = value.slice(i, i + 2);
    map.set(gram, (map.get(gram) || 0) + 1);
  }
  return map;
}

/** 字符二元组 Dice 相似度，范围 0..1；中英文标题均适用。 */
export function titleSimilarity(a, b) {
  const left = normalizeTitle(a);
  const right = normalizeTitle(b);
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  if (left === right) return 1;
  const gramsA = bigrams(left);
  const gramsB = bigrams(right);
  let total = 0;
  let overlap = 0;
  for (const count of gramsA.values()) total += count;
  for (const count of gramsB.values()) total += count;
  if (!total) return 0;
  for (const [gram, count] of gramsA) {
    const other = gramsB.get(gram);
    if (other) overlap += Math.min(count, other);
  }
  const score = (2 * overlap) / total;
  // 短标题只差一个后缀（如「修复登录超时」与「修复登录超时问题」）时 Dice 会被长度稀释，
  // 对包含关系给一个下限，避免真正相同的问题因措辞更长而漏配。
  const shorter = Math.min(left.length, right.length);
  if (shorter >= 4 && (left.includes(right) || right.includes(left))) return Math.max(score, 0.85);
  return score;
}

function validLine(value) {
  const line = Number(value);
  return Number.isFinite(line) && line > 0 ? Math.trunc(line) : null;
}

function codeIdentity(finding, title = finding.title) {
  const file = normalizeFile(finding.file);
  const normalizedTitle = normalizeTitle(title);
  if (!file || !normalizedTitle) return null;
  // Quoted code identifiers survive rewording and line shifts. Compare them
  // case-sensitively, with qualification preserved to distinguish call sites.
  const identifiers = [...String(finding.description ?? '').matchAll(/(?<!`)`([a-zA-Z_$][\w$]*(?:[.:#][a-zA-Z_$][\w$]*)*)`(?!`)/g)]
    .map((match) => match[1]);
  return identifiers.length ? JSON.stringify([file, normalizedTitle, [...new Set(identifiers)].sort()]) : null;
}

/**
 * 在台账中查找与一条新发现对应的问题。
 * - 标题相似度取原标题与已记录别名中的最高值；
 * - 同文件 + 归一化标题完全一致：可匹配；
 * - 同文件 + 标题相似度 ≥ 0.72：匹配；
 * - 同文件 + 行号相差 ≤ 5 + 相似度 ≥ 0.60：匹配；
 * - 任一方缺少文件：仅相似度 ≥ 0.85 时匹配。
 * - 跨提交复用编号须有同文件且一致的非空描述，或唯一的标题与代码标识符匹配。
 * - 同一提交内标题相似度相同时，用同文件行号消除歧义。
 */
function findIssueCandidates(issues, finding, usedIds, headSha, identity = null, renamesByHead = new Map()) {
  const file = normalizeFile(finding?.file);
  const line = validLine(finding?.line);
  const description = String(finding?.description ?? '').trim();
  const matches = [];
  for (const issue of issues || []) {
    if (!issue) continue;
    const previousHead = issue.occurrences?.at(-1)?.headSha;
    const previousFile = normalizeFile(issue.file);
    const issueFile = renamesByHead.get(previousHead)?.get(previousFile) ?? previousFile;
    if (file && issueFile && file !== issueFile) continue;
    let similarity = titleSimilarity(finding?.title, issue.title);
    const aliases = Array.isArray(issue.aliases) ? issue.aliases : [];
    for (const alias of aliases) {
      similarity = Math.max(similarity, titleSimilarity(finding?.title, alias));
    }
    const sameFile = Boolean(file && issueFile);
    const issueLine = validLine(issue.line);
    const comparable = headSha === undefined || Boolean(headSha && headSha === previousHead);
    const distance = comparable && sameFile && line !== null && issueLine !== null ? Math.abs(line - issueLine) : Infinity;
    const threshold = sameFile ? (distance <= 5 ? 0.60 : 0.72) : 0.85;
    if (similarity < threshold) continue;
    const sameDescription = Boolean(sameFile && description && description === String(issue.description ?? '').trim());
    const sameCode = Boolean(identity && similarity === 1
      && [issue.title, ...aliases].some((title) => codeIdentity({ ...issue, file: issueFile }, title) === identity));
    matches.push({ issue, similarity, distance, comparable, sameDescription, sameCode });
  }
  // Keep title-only candidates for ambiguity tracking when identity is uncertain.
  const unused = matches.filter(({ issue }) => !usedIds.has(issue.id));
  const eligible = unused.filter(({ comparable, sameDescription }) => comparable || sameDescription);
  const codeMatches = matches.filter(({ sameCode }) => sameCode);
  const candidates = eligible.length ? eligible : codeMatches.length ? codeMatches : unused;
  const bestSimilarity = Math.max(...candidates.map(({ similarity }) => similarity));
  const best = candidates.filter(({ similarity }) => bestSimilarity - similarity <= 1e-9);
  if (best.some(({ comparable }) => !comparable)) return best;
  const closest = Math.min(...best.map(({ distance }) => distance));
  return best.filter(({ distance }) => distance === closest || (distance === Infinity && closest !== 0));
}

export function findIssueMatch(issues, finding, usedIds = new Set()) {
  const candidates = findIssueCandidates(issues, finding, usedIds);
  return candidates.length === 1 ? candidates[0].issue : null;
}

function normalizeFindingForLedger(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    ...clone(source),
    severity: normalizeSeverityValue(source.severity),
    title: String(source.title ?? '').trim(),
    file: String(source.file ?? ''),
    line: validLine(source.line) ?? 0,
  };
}

function issueStatusForBlocking(blocking, hasFix) {
  if (!blocking) return ISSUE_STATUS.ADVISORY;
  return hasFix ? ISSUE_STATUS.STILL_OPEN : ISSUE_STATUS.OPEN;
}

/**
 * 记录一轮审查结果，并更新台账。
 * 返回新的台账以及带有 id/status 的发现列表（供 reviewRounds 持久化）。
 */
export function recordReview(ledgerInput, round, headSha, findings, blockingSet = DEFAULT_BLOCKING_SEVERITIES, renamesByHead = new Map(), { diffTruncated = false } = {}) {
  const ledger = ledgerInput ? clone(ledgerInput) : emptyLedger();
  ledger.issues = Array.isArray(ledger.issues) ? ledger.issues : [];
  ledger.pushedFixRounds = Array.isArray(ledger.pushedFixRounds) ? ledger.pushedFixRounds : [];
  ledger.nextNo = Number.isFinite(Number(ledger.nextNo)) && Number(ledger.nextNo) >= 1 ? Number(ledger.nextNo) : 1;
  const blocking = normalizeBlockingSet(blockingSet);
  const used = new Set();
  const reportedIds = new Set();
  const ambiguousIds = new Set();
  const sha = headSha ? String(headSha) : null;
  const decorated = [];

  const incoming = (Array.isArray(findings) ? findings : []).map(normalizeFindingForLedger);
  const identityCounts = new Map();
  const identities = incoming.map((finding) => {
    const identity = codeIdentity(finding);
    if (identity) identityCounts.set(identity, (identityCounts.get(identity) || 0) + 1);
    return identity;
  });
  for (const [index, finding] of incoming.entries()) {
    const identity = identities[index];
    const candidates = findIssueCandidates(ledger.issues, finding, used, sha, identityCounts.get(identity) === 1 ? identity : null, renamesByHead);
    const [candidate] = candidates;
    let issue = candidates.length === 1 && !used.has(candidate.issue.id)
      && (candidate.comparable || candidate.sameDescription || candidate.sameCode)
      ? candidate.issue
      : null;
    // A repeated ambiguous report still does not confirm which older issue it describes.
    const possibleMatchIds = issue
      ? issue.possibleMatchIds ?? []
      : [...new Set(candidates.flatMap(({ issue: { id, possibleMatchIds } }) => [id, ...(possibleMatchIds || [])]))];
    for (const id of possibleMatchIds) ambiguousIds.add(id);
    let outcome;
    if (issue) {
      const wasResolved = issue.status === ISSUE_STATUS.RESOLVED;
      outcome = wasResolved ? 'reopened' : 'repeated';
      if (wasResolved) {
        issue.reopenCount = (issue.reopenCount || 0) + 1;
        issue.resolvedByRound = null;
        issue.resolvedHeadSha = null;
      }
      const alias = String(finding.title || '').trim();
      if (alias && normalizeTitle(alias) !== normalizeTitle(issue.title)) {
        issue.aliases = Array.isArray(issue.aliases) ? issue.aliases : [];
        if (!issue.aliases.some((item) => normalizeTitle(item) === normalizeTitle(alias))) issue.aliases.push(alias);
      }
      issue.severity = finding.severity;
      issue.file = finding.file;
      issue.line = finding.line;
      if (finding.description !== undefined) issue.description = finding.description;
      if (finding.suggestion !== undefined) issue.suggestion = finding.suggestion;
      issue.lastReportedRound = round;
      issue.occurrences = Array.isArray(issue.occurrences) ? issue.occurrences : [];
      issue.occurrences.push({ round, headSha: sha, outcome });
      issue.fixRounds = Array.isArray(issue.fixRounds) ? issue.fixRounds : [];
      if (issue.lastFixMode === undefined) issue.lastFixMode = null;
      if (!Number.isFinite(Number(issue.manualFixAttempts))) issue.manualFixAttempts = 0;
      if (!Array.isArray(issue.manualFixRounds)) issue.manualFixRounds = [];
      issue.status = issueStatusForBlocking(blocking.has(finding.severity), issue.fixRounds.length > 0);
      issue.reason = null;
    } else {
      const no = ledger.nextNo;
      ledger.nextNo += 1;
      outcome = 'new';
      issue = {
        id: `i${no}`,
        no,
        title: finding.title || '未命名问题',
        aliases: [],
        severity: finding.severity,
        file: finding.file,
        line: finding.line,
        description: finding.description ?? '',
        suggestion: finding.suggestion ?? '',
        status: issueStatusForBlocking(blocking.has(finding.severity), false),
        firstRound: round,
        lastReportedRound: round,
        firstHeadSha: sha,
        occurrences: [{ round, headSha: sha, outcome: 'new' }],
        fixRounds: [],
        resolvedByRound: null,
        resolvedHeadSha: null,
        lastFixRound: null,
        lastFixSha: null,
        lastFixMode: null,
        manualFixAttempts: 0,
        manualFixRounds: [],
        reopenCount: 0,
        reason: null,
      };
      if (possibleMatchIds.length) issue.possibleMatchIds = possibleMatchIds;
      ledger.issues.push(issue);
    }
    used.add(issue.id);
    reportedIds.add(issue.id);
    decorated.push({
      ...finding,
      id: issue.id,
      no: issue.no,
      status: issue.status,
      note: issueNote(issue, 'running'),
    });
  }

  // 本轮未再报告的问题：只有拿到「修复推送后的新提交复审」证据才标记为已解决。
  const unresolvedStates = new Set([
    ISSUE_STATUS.OPEN, ISSUE_STATUS.FIXING, ISSUE_STATUS.PENDING_REVIEW, ISSUE_STATUS.UNRESOLVED,
    ISSUE_STATUS.STILL_OPEN, ISSUE_STATUS.ADVISORY,
  ]);
  for (const issue of diffTruncated ? [] : ledger.issues) {
    if (reportedIds.has(issue.id) || ambiguousIds.has(issue.id)) continue;
    if (!unresolvedStates.has(issue.status)) continue;
    if ((issue.lastReportedRound || 0) >= round) continue;
    const occurrences = Array.isArray(issue.occurrences) ? issue.occurrences : [];
    const lastOccurrence = [...occurrences].reverse().find((item) => item.round === issue.lastReportedRound);
    const previousSha = lastOccurrence?.headSha || null;
    const headChanged = Boolean(sha && previousSha && sha !== previousSha);
    // 不要求该问题自己进过自动修复：非阻塞建议不会被修复，但同一轮推送修复后的
    // 新提交复审未再报告它，同样说明它已不再是问题。
    const pushedAfter = Object.entries(ledger.pushedFixCommits || {}).some(([fixRound, commitSha]) =>
      commitSha === sha && fixRound >= (issue.lastReportedRound || 0)
      && fixRound < round);
    // 必须是「修复推送之后、基于新 headSha 的复审」；同一提交的重复审查
    // 或没有修复推送的外部提交都不足以把问题标绿。
    if (headChanged && pushedAfter && renamesByHead.get(previousSha) !== null) {
      issue.status = ISSUE_STATUS.RESOLVED;
      issue.resolvedByRound = round;
      issue.resolvedHeadSha = sha;
      issue.reason = null;
    }
  }

  return {
    ledger,
    findings: decorated,
    reportedIds: [...reportedIds],
    resolvedIds: ledger.issues.filter((issue) => issue.resolvedByRound === round).map((issue) => issue.id),
  };
}

/** 开始某一轮自动修复：仅对阻塞类问题生效。 */
export function beginFix(ledgerInput, round, targetIds) {
  const ledger = clone(ledgerInput);
  const targets = new Set(targetIds || []);
  for (const issue of ledger.issues || []) {
    if (!targets.has(issue.id)) continue;
    if (issue.status === ISSUE_STATUS.ADVISORY) continue;
    issue.status = ISSUE_STATUS.FIXING;
    issue.fixRounds = Array.isArray(issue.fixRounds) ? issue.fixRounds : [];
    if (!issue.fixRounds.includes(round)) issue.fixRounds.push(round);
    issue.lastFixRound = round;
    issue.reason = null;
  }
  return ledger;
}

/**
 * 结束某一轮修复。
 * outcome: pushed（已提交并推送）| push_failed（已提交但推送失败）| failed | cancelled | interrupted
 */
export function completeFix(ledgerInput, round, issueIds, options = {}) {
  const ledger = clone(ledgerInput);
  const targets = new Set(issueIds || []);
  const outcome = options.outcome || 'pushed';
  const commitSha = options.commitSha || null;
  if (!Array.isArray(ledger.pushedFixRounds)) ledger.pushedFixRounds = [];
  for (const issue of ledger.issues || []) {
    if (!targets.has(issue.id)) continue;
    // 推送失败后问题已收口为 UNRESOLVED(reason=push_failed)；用户重新推送成功时，
    // 同一轮修复的这些问题需要重新进入「待复审」，否则复审永远无法把它们标绿。
    const retryablePushFailure = outcome === 'pushed'
      && issue.status === ISSUE_STATUS.UNRESOLVED
      && issue.reason === 'push_failed'
      && (!issue.lastFixRound || Number(issue.lastFixRound) === Number(round));
    if (issue.status !== ISSUE_STATUS.FIXING && !retryablePushFailure) continue;
    if (outcome === 'pushed') {
      issue.status = ISSUE_STATUS.PENDING_REVIEW;
      issue.lastFixSha = commitSha;
      issue.lastFixRound = round;
      issue.reason = null;
    } else if (outcome === 'push_failed') {
      issue.status = ISSUE_STATUS.UNRESOLVED;
      issue.lastFixSha = commitSha;
      issue.lastFixRound = round;
      issue.reason = 'push_failed';
    } else {
      issue.status = ISSUE_STATUS.OPEN;
      issue.lastFixRound = round;
      issue.reason = outcome;
    }
  }
  if (outcome === 'pushed') {
    if (!ledger.pushedFixRounds.includes(round)) ledger.pushedFixRounds.push(round);
    if (commitSha) {
      ledger.pushedFixCommits ??= {};
      ledger.pushedFixCommits[round] = commitSha;
    }
  }
  return ledger;
}

/**
 * 修复模型明确判定所选问题在当前文件中已解决/属误报，无需任何代码改动。
 * 与「复审未再报告」不同，这类问题带有模型给出的具体证据摘要，便于人工核查。
 */
export function resolveFindingsNoFixNeeded(ledgerInput, round, issueIds, options = {}) {
  const ledger = clone(ledgerInput);
  const targets = new Set(issueIds || []);
  const reason = String(options.reason || '模型确认当前文件已解决该问题，无需修改').slice(0, 2000);
  const sha = options.headSha || null;
  for (const issue of ledger.issues || []) {
    if (!targets.has(issue.id)) continue;
    if (issue.status !== ISSUE_STATUS.FIXING && issue.status !== ISSUE_STATUS.OPEN
      && issue.status !== ISSUE_STATUS.STILL_OPEN && issue.status !== ISSUE_STATUS.PENDING_REVIEW) continue;
    issue.status = ISSUE_STATUS.RESOLVED;
    issue.resolvedByRound = round;
    issue.resolvedHeadSha = sha;
    issue.lastFixRound = round;
    issue.lastFixMode = 'no_fix_needed';
    issue.noFixReason = reason;
    issue.reason = null;
  }
  return ledger;
}

/**
 * 开始一轮用户手动发起的定向修复：只针对选中的非阻塞建议。
 * 自动修复（beginFix）不会处理 advisory，手动修复则把它置为 fixing 并保留可再次发起的记录。
 * issueId 支持单个 ID 或 ID 数组（「修复全部建议」一次修复多条选中的建议）。
 */
export function beginManualAdvisoryFix(ledgerInput, round, issueId) {
  const ledger = clone(ledgerInput);
  const issueIds = Array.isArray(issueId) ? issueId : [issueId];
  for (const id of issueIds) {
    const issue = (ledger.issues || []).find((item) => item.id === id);
    if (!issue || issue.status !== ISSUE_STATUS.ADVISORY) continue;
    issue.status = ISSUE_STATUS.FIXING;
    issue.fixRounds = Array.isArray(issue.fixRounds) ? issue.fixRounds : [];
    if (!issue.fixRounds.includes(round)) issue.fixRounds.push(round);
    issue.manualFixRounds = Array.isArray(issue.manualFixRounds) ? issue.manualFixRounds : [];
    if (!issue.manualFixRounds.includes(round)) issue.manualFixRounds.push(round);
    issue.manualFixAttempts = (Number(issue.manualFixAttempts) || 0) + 1;
    issue.lastFixRound = round;
    issue.lastFixSha = null;
    issue.lastFixMode = 'manual_advisory';
    issue.reason = null;
  }
  return ledger;
}

/**
 * 结束一轮手动定向修复。
 * outcome: pushed（已推送，等待复审）| push_failed（本地已提交但推送失败）
 *          | failed（模型/测试/提交失败）| cancelled（用户取消）| review_failed（已推送但复审未完成）
 * 无论哪种失败，建议都保持非阻塞（advisory），不影响合并；只有 pushed 才进入待复审并计入 pushedFixRounds。
 */
export function completeManualAdvisoryFix(ledgerInput, round, issueId, options = {}) {
  const ledger = clone(ledgerInput);
  const outcome = options.outcome || 'pushed';
  const commitSha = options.commitSha || null;
  const issueIds = Array.isArray(issueId) ? issueId : [issueId];
  if (!Array.isArray(ledger.pushedFixRounds)) ledger.pushedFixRounds = [];
  if (!ledger.pushedFixCommits || typeof ledger.pushedFixCommits !== 'object') ledger.pushedFixCommits = {};
  for (const id of issueIds) {
    const issue = (ledger.issues || []).find((item) => item.id === id);
    if (!issue) continue;
    const current = issue.status === ISSUE_STATUS.FIXING || issue.status === ISSUE_STATUS.PENDING_REVIEW || issue.status === ISSUE_STATUS.ADVISORY;
    if (!current) continue;
    issue.lastFixRound = round;
    issue.lastFixMode = 'manual_advisory';
    if (!Array.isArray(issue.manualFixRounds)) issue.manualFixRounds = [];
    if (!issue.manualFixRounds.includes(round)) issue.manualFixRounds.push(round);
    if (!(Number(issue.manualFixAttempts) > 0)) issue.manualFixAttempts = 1;
    if (outcome === 'pushed') {
      issue.status = ISSUE_STATUS.PENDING_REVIEW;
      issue.lastFixSha = commitSha;
      issue.reason = null;
      if (!ledger.pushedFixRounds.includes(round)) ledger.pushedFixRounds.push(round);
      // 已确认包含修复的远端后续提交也可作为本轮复审的基线。
      if (commitSha) ledger.pushedFixCommits[round] = options.reviewHeadSha || commitSha;
    } else if (outcome === 'push_failed') {
      issue.status = ISSUE_STATUS.ADVISORY;
      issue.lastFixSha = commitSha;
      issue.reason = 'manual_push_failed';
    } else if (outcome === 'review_failed') {
      issue.status = ISSUE_STATUS.ADVISORY;
      issue.lastFixSha = commitSha;
      issue.reason = 'manual_review_failed';
      // 代码已经推送，但复审没有完成，因此仍计入推送轮次（供后续复审识别新提交），
      // 同时问题保持 advisory，用户可以再次修复或重新审查。
      if (commitSha && !ledger.pushedFixRounds.includes(round)) ledger.pushedFixRounds.push(round);
      if (commitSha) ledger.pushedFixCommits[round] = commitSha;
    } else if (outcome === 'cancelled') {
      issue.status = ISSUE_STATUS.ADVISORY;
      issue.lastFixSha = commitSha;
      issue.reason = 'manual_cancelled';
      // 若取消发生在推送之后，提交已在远端；保留提交映射供后续重新审查时识别。
      if (commitSha) ledger.pushedFixCommits[round] = commitSha;
    } else {
      issue.status = ISSUE_STATUS.ADVISORY;
      issue.lastFixSha = null;
      issue.reason = options.reason || 'manual_fix_failed';
    }
  }
  return ledger;
}

/** 当前最新一轮审查仍报告、且可以手动定向修复的非阻塞建议（按编号升序）。 */
export function manualAdvisoryCandidates(ledgerInput) {
  const ledger = ledgerInput || {};
  const issues = Array.isArray(ledger.issues) ? ledger.issues : [];
  const latestRound = issues.reduce((max, item) => Math.max(max, Number(item.lastReportedRound) || 0), 0);
  return issues
    .filter((item) => item.status === ISSUE_STATUS.ADVISORY && latestRound > 0 && (Number(item.lastReportedRound) || 0) === latestRound)
    .sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0));
}

/**
 * 是否可以手动发起（或再次发起）某条建议的定向修复。
 * 只允许当前仍为非阻塞建议、且仍被最新一轮复审报告的问题。正在修复或待复审的
 * 建议不是 advisory，因此不会重复发起；修复失败、推送失败、取消或复审后仍报告
 * 时建议回到 advisory，可以再次发起。
 */
export function canManualAdvisoryFix(ledgerInput, issueNo) {
  const ledger = ledgerInput || {};
  const issues = Array.isArray(ledger.issues) ? ledger.issues : [];
  const issue = issues.find((item) => String(item.no) === String(issueNo) || item.id === issueNo);
  if (!issue || issue.status !== ISSUE_STATUS.ADVISORY) return false;
  return manualAdvisoryCandidates(ledger).some((item) => item.id === issue.id);
}

export function normalizeIssueFile(file) {
  return String(file || '').replace(/\\/g, '/').trim();
}

/**
 * 把目标文件已不存在的非阻塞建议标记为过期，禁止继续定向修复。
 * existingFiles 为当前工作区中确实存在的相对文件路径集合；无文件字段的建议不判定。
 */
export function markStaleIssuesByExistingFiles(ledgerInput, existingFiles) {
  const ledger = clone(ledgerInput);
  const present = existingFiles instanceof Set ? existingFiles : new Set(Array.from(existingFiles || []).map(normalizeIssueFile));
  for (const issue of ledger.issues || []) {
    if (issue.status !== ISSUE_STATUS.ADVISORY) continue;
    const file = normalizeIssueFile(issue.file);
    if (!file || present.has(file)) continue;
    issue.status = ISSUE_STATUS.STALE;
    issue.staleReason = 'file_missing';
    issue.note = '建议目标文件不存在 · 已过期，请重新审查';
  }
  return ledger;
}

/**
 * 流程结束时收口台账。
 * status: clean | issues_found | max_rounds | blocked | push_failed | cancelled | interrupted | ...
 */
export function finalizeLedger(ledgerInput, options = {}) {
  const ledger = clone(ledgerInput);
  const status = options.status || '';
  const reason = options.reason || '';
  for (const issue of ledger.issues || []) {
    const blocking = ['blocker', 'high'].includes(normalizeSeverityValue(issue.severity));
    // 手动定向修复由 runManualAdvisoryFix 自己收口：任务级取消/中断/收尾不能把
    // 正在手动修复的建议改成待修复阻塞项，也不能丢掉待复审的手动修复检查点。
    if (issue.lastFixMode === 'manual_advisory'
      && (issue.status === ISSUE_STATUS.FIXING || issue.status === ISSUE_STATUS.PENDING_REVIEW)) continue;
    if (status === 'max_rounds') {
      if (issue.status === ISSUE_STATUS.STILL_OPEN) {
        issue.reason = 'max_rounds';
      } else if (issue.status === ISSUE_STATUS.OPEN && blocking && issue.lastReportedRound === options.round) {
        issue.status = ISSUE_STATUS.STILL_OPEN;
        issue.reason = 'max_rounds';
      } else if (issue.status === ISSUE_STATUS.FIXING || issue.status === ISSUE_STATUS.PENDING_REVIEW) {
        issue.status = ISSUE_STATUS.UNRESOLVED;
        issue.reason = 'max_rounds';
      }
    } else if (status === 'push_failed') {
      if (issue.status === ISSUE_STATUS.FIXING) {
        issue.status = ISSUE_STATUS.UNRESOLVED;
        issue.reason = 'push_failed';
      } else if (issue.status === ISSUE_STATUS.UNRESOLVED && !issue.reason) {
        issue.reason = 'push_failed';
      }
    } else if (status === 'blocked') {
      if (issue.status === ISSUE_STATUS.FIXING) {
        issue.status = ISSUE_STATUS.OPEN;
        issue.reason = reason || 'fix_failed';
      } else if (issue.status === ISSUE_STATUS.OPEN && !issue.reason) {
        issue.reason = reason || 'blocked';
      } else if (issue.status === ISSUE_STATUS.PENDING_REVIEW) {
        issue.status = ISSUE_STATUS.UNRESOLVED;
        issue.reason = reason || 'blocked';
      }
    } else if (status === 'cancelled' || status === 'interrupted') {
      if (issue.status === ISSUE_STATUS.FIXING || issue.status === ISSUE_STATUS.OPEN) {
        issue.status = ISSUE_STATUS.OPEN;
        issue.reason = status;
      } else if (issue.status === ISSUE_STATUS.PENDING_REVIEW) {
        issue.status = ISSUE_STATUS.UNRESOLVED;
        issue.reason = status;
      }
    } else if (['clean', 'awaiting_merge', 'merged', 'merged_local'].includes(status)) {
      if (issue.status === ISSUE_STATUS.PENDING_REVIEW || issue.status === ISSUE_STATUS.FIXING) {
        issue.status = ISSUE_STATUS.UNRESOLVED;
        issue.reason = 'not_reconfirmed';
      }
    }
  }
  return ledger;
}

function shortSha(sha) {
  return sha ? String(sha).slice(0, 7) : '';
}

/** 根据问题当前状态与任务状态，生成给人看的「说明」。 */
export function issueNote(issue, jobStatus = '') {
  if (!issue) return '';
  const status = issue.status;
  if (status === ISSUE_STATUS.STALE) {
    return issue.staleReason === 'file_missing'
      ? '建议目标文件不存在 · 已过期，请重新审查'
      : '建议目标已过期，请重新审查';
  }
  if (status === ISSUE_STATUS.RESOLVED) {
    if (issue.noFixReason) {
      const text = String(issue.noFixReason).replace(/\s+/g, ' ').trim();
      return `已确认无需修改：${text.length > 140 ? `${text.slice(0, 140)}…` : text}`;
    }
    return issue.resolvedByRound ? `第 ${issue.resolvedByRound} 轮复审未再报告` : '后续复审未再报告';
  }
  if (status === ISSUE_STATUS.ADVISORY) {
    if (issue.lastFixMode === 'manual_advisory') {
      if (issue.reason === 'manual_push_failed') {
        return `手动修复已提交到本地 ${shortSha(issue.lastFixSha)}，但推送失败，仍为非阻塞建议`;
      }
      if (issue.reason === 'manual_review_failed') {
        return `手动修复已推送到 ${shortSha(issue.lastFixSha)}，但复审未完成，仍为非阻塞建议`;
      }
      if (issue.reason === 'manual_cancelled') {
        return issue.lastFixSha ? '手动修复已推送，但复审已取消，仍为非阻塞建议' : '手动修复已取消，仍为非阻塞建议';
      }
      if (issue.reason === 'manual_test_failed') return '手动修复未通过本地测试，仍为非阻塞建议';
      if (issue.reason === 'manual_commit_failed') return '手动修复提交失败，仍为非阻塞建议';
      if (issue.reason === 'manual_fix_failed') return '手动修复失败，仍为非阻塞建议';
      if (issue.manualFixAttempts > 0 && issue.lastFixRound && issue.lastReportedRound > issue.lastFixRound) {
        return `第 ${issue.lastReportedRound} 轮复审仍报告 · 已尝试手动修复，可再次发起`;
      }
    }
    return issue.lastReportedRound > issue.firstRound ? `第 ${issue.lastReportedRound} 轮复审仍报告 · 不阻塞合并` : '非阻塞建议 · 不自动修复';
  }
  if (status === ISSUE_STATUS.FIXING) {
    const round = issue.lastFixRound ?? issue.fixRounds?.[issue.fixRounds.length - 1] ?? issue.lastReportedRound;
    const manual = issue.lastFixMode === 'manual_advisory';
    if (manual) {
      if (jobStatus === 'paused') return `用户手动请求修复 · 第 ${round} 轮定向修复已暂停，进度已保留`;
      if (jobStatus === 'interrupted') return `用户手动请求修复 · 第 ${round} 轮定向修复已中断，可恢复`;
      return `用户手动请求修复 · 第 ${round} 轮定向修复进行中…`;
    }
    if (jobStatus === 'paused') return `第 ${round} 轮修复已暂停，进度已保留`;
    if (jobStatus === 'interrupted') return `第 ${round} 轮修复被中断，可继续审查`;
    if (issue.lastReportedRound === round && issue.firstRound < round) return `第 ${round} 轮复审再次报告 · 正在第 ${round} 轮修复`;
    return `第 ${round} 轮自动修复进行中…`;
  }
  if (status === ISSUE_STATUS.PENDING_REVIEW) {
    const fixRound = issue.lastFixRound ?? issue.lastReportedRound;
    if (issue.lastFixMode === 'manual_advisory') {
      return `手动修复已推送到 ${shortSha(issue.lastFixSha)}，等待第 ${fixRound + 1} 轮复审`;
    }
    return `修复已推送到 ${shortSha(issue.lastFixSha)}，等待第 ${fixRound + 1} 轮复审`;
  }
  if (status === ISSUE_STATUS.UNRESOLVED) {
    if (issue.reason === 'push_failed') {
      return `修复已提交到本地 ${shortSha(issue.lastFixSha)}，但推送失败，尚未复审`;
    }
    if (issue.reason === 'cancelled') return '流程已取消，尚未复审确认';
    if (issue.reason === 'interrupted') return '流程已中断，尚未复审确认';
    if (issue.reason === 'max_rounds') return `第 ${issue.lastReportedRound} 轮复审再次报告 · 已达最大修复轮次`;
    return '流程已结束，尚未复审确认';
  }
  if (status === ISSUE_STATUS.STILL_OPEN) {
    if (issue.reason === 'max_rounds') return `第 ${issue.lastReportedRound} 轮复审再次报告 · 已达最大修复轮次`;
    if (issue.reason === 'cancelled') return '流程已取消，问题仍存在';
    if (issue.reason === 'interrupted') return '流程已中断，问题仍存在';
    return `第 ${issue.lastReportedRound} 轮复审再次报告 · 尚未解决`;
  }
  // open
  if (issue.reason === 'cancelled') return '审查已取消，尚未修复';
  if (issue.reason === 'interrupted') return '审查已中断，尚未修复';
  if (issue.reason === 'fix_failed') return `第 ${issue.lastFixRound ?? issue.lastReportedRound} 轮修复未成功，尚未修复`;
  if (issue.reason === 'blocked') return '流程已中止，尚未修复';
  if (issue.reason === 'max_rounds') return `第 ${issue.lastReportedRound} 轮复审再次报告 · 已达最大修复轮次`;
  if (issue.lastReportedRound > issue.firstRound) return `第 ${issue.lastReportedRound} 轮复审再次报告 · 尚未修复`;
  return `首次发现（第 ${issue.firstRound} 轮）`;
}

/** 用台账当前状态刷新每轮发现里的 status / note，供快照与 UI 使用。 */
export function decorateRounds(issues, rounds, jobStatus = '') {
  const byId = new Map((issues || []).map((issue) => [issue.id, issue]));
  const list = Array.isArray(rounds) ? rounds : [];
  const latestRound = list.reduce((max, round) => Math.max(max, (Number(round?.round) || 0) + 1), 0);
  return list.map((round) => ({
    ...round,
    findings: (Array.isArray(round.findings) ? round.findings : []).map((finding) => {
      const issue = byId.get(finding.id);
      if (!issue) return { ...finding };
      const displayRound = (Number(round.round) || 0) + 1;
      // 是否可发起手动定向修复取决于问题「当前」状态与任务是否空闲，而不是它
      // 出现在哪一轮。同一个建议若在多轮复审中被再次报告，每个报告过它的
      // 轮次卡片都应能发起修复；修复对象始终是台账里这一条的当前状态。
      const canFix = latestRound > 0
        && issue.status === ISSUE_STATUS.ADVISORY
        && jobStatus === 'clean';
      return {
        ...finding,
        id: issue.id,
        no: issue.no,
        status: issue.status,
        note: issueNote(issue, jobStatus),
        manualFix: issue.lastFixMode === 'manual_advisory',
        canFix,
        fixLabel: issue.manualFixAttempts > 0 ? '再次修复' : '修复此建议',
      };
    }),
  }));
}

/** 生成面板/PR 评论用的台账摘要：状态计数 chips 与一句话 note。 */
export function summarizeLedger(ledger, job = {}) {
  const issues = Array.isArray(ledger?.issues) ? ledger.issues : [];
  const counts = {};
  for (const issue of issues) counts[issue.status] = (counts[issue.status] || 0) + 1;
  const chips = ISSUE_STATUS_ORDER
    .filter((status) => counts[status] > 0)
    .map((status) => ({ status, label: ISSUE_STATUS_LABEL[status], count: counts[status] }));
  const idsOf = (status) => issues.filter((issue) => issue.status === status).map((issue) => `#${issue.no}`).join('、');
  const status = job.status || '';
  const reviewCount = Array.isArray(job.reviewRounds) ? job.reviewRounds.length : 0;
  const fixCount = Array.isArray(job.fixRounds) ? job.fixRounds.length : 0;
  const advisory = counts.advisory || 0;
  const resolved = counts.resolved || 0;
  const manualAdvisories = issues.filter((issue) => issue.status === ISSUE_STATUS.ADVISORY && issue.lastFixMode === 'manual_advisory');
  const manualResolved = issues.filter((issue) => issue.status === ISSUE_STATUS.RESOLVED && issue.lastFixMode === 'manual_advisory' && issue.resolvedByRound);
  const manualStill = manualAdvisories.filter((issue) => !issue.reason && issue.lastReportedRound > (issue.lastFixRound || 0));
  const manualInfo = job.manualAdvisory && typeof job.manualAdvisory === 'object' ? job.manualAdvisory : null;
  let note;
  if (['clean', 'awaiting_merge', 'merged', 'merged_local'].includes(status)) {
    const unconfirmed = issues
      .filter((issue) => issue.status !== ISSUE_STATUS.RESOLVED && issue.status !== ISSUE_STATUS.ADVISORY)
      .map((issue) => `#${issue.no}`).join('、');
    const conclusion = unconfirmed
      ? `最近一轮审查未报告阻塞问题，此前的阻塞问题 ${unconfirmed} 尚未确认解决`
      : '阻塞问题均已解决';
    const unconfirmedClause = unconfirmed ? ` 另外，此前的阻塞问题 ${unconfirmed} 尚未确认解决。` : '';
    if (manualStill.length) {
      const first = manualStill[0];
      note = `第 ${first.lastReportedRound} 轮复审仍报告建议 #${first.no}：保持非阻塞建议，不影响合并；可再次发起修复或人工处理。${unconfirmedClause}`;
    } else if (manualAdvisories.some((issue) => issue.reason === 'manual_push_failed')) {
      const failed = manualAdvisories.filter((issue) => issue.reason === 'manual_push_failed').map((issue) => `#${issue.no}`).join('、');
      note = `手动修复建议 ${failed} 已提交到本地，但推送失败；仍为非阻塞建议，可再次发起修复或人工处理。${unconfirmedClause}`;
    } else if (manualAdvisories.length) {
      const pending = manualAdvisories.map((issue) => `#${issue.no}`).join('、');
      note = `手动修复建议 ${pending} 未完成，仍为非阻塞建议；可再次发起修复或人工处理。${unconfirmedClause}`;
    } else if (!advisory && !unconfirmed && manualResolved.length && reviewCount > 0 && manualResolved.some((issue) => issue.resolvedByRound === reviewCount)) {
      const last = manualResolved[manualResolved.length - 1];
      note = `手动修复建议 #${last.no} 后，第 ${reviewCount} 轮复审未再报告；全部问题已解决。`;
    } else {
      note = `${conclusion}${advisory ? `，剩 ${advisory} 条非阻塞建议` : ''}。`;
    }
  } else if (status === 'issues_found') {
    const pendingCount = (counts.open || 0) + (counts.still_open || 0);
    note = job.autoFix === true && job.readOnly !== true
      ? `发现 ${pendingCount} 个阻塞问题，自动修复已开启，可点击「继续修复」沿用本轮结论直接处理。`
      : `发现 ${pendingCount} 个阻塞问题，未开启自动修复。`;
  } else if (status === 'push_failed') {
    const failed = issues.filter((issue) => issue.reason === 'push_failed').map((issue) => `#${issue.no}`).join('、');
    note = `流程在推送阶段停止：${failed || '修复'} 的修复未推送，尚未复审。`;
  } else if (status === 'max_rounds') {
    const open = issues.filter((issue) => issue.status === ISSUE_STATUS.STILL_OPEN || issue.status === ISSUE_STATUS.OPEN).map((issue) => `#${issue.no}`).join('、');
    note = `阻塞问题 ${open || ''} 在第 ${job.round || Math.max(1, reviewCount)} 轮复审中仍存在，已达最大修复轮次。`;
  } else if (status === 'paused') {
    note = manualInfo
      ? `手动修复非阻塞建议 #${manualInfo.issueNo || manualInfo.issueId} 已暂停，进度已保留，可继续修复。`
      : '已暂停：修复进度已保留，可继续审查。';
  } else if (status === 'interrupted') {
    note = manualInfo
      ? `手动修复非阻塞建议 #${manualInfo.issueNo || manualInfo.issueId} 被中断，可继续修复。`
      : '上次审查被中断，可从检查点继续。';
  } else if (status === 'cancelled') {
    note = '审查已取消，未确认的问题保留在台账中。';
  } else if (status === 'blocked') {
    const fixRounds = Array.isArray(job.fixRounds) ? job.fixRounds : [];
    const lastFix = fixRounds[fixRounds.length - 1];
    const failedAutoFix = job.autoFix === true && job.readOnly !== true && lastFix
      && lastFix.mode !== 'manual_advisory' && lastFix.pushed !== true
      && Number(lastFix.round) === Number(job.round)
      && ['failed', 'fix_failed'].includes(lastFix.status)
      && ((counts.open || 0) + (counts.still_open || 0)) > 0;
    const stoppedText = `流程已中止：${String(job.message || job.error || '请查看日志').replace(/[。.]$/, '')}。`;
    note = failedAutoFix
      ? `${stoppedText}第 ${job.round} 轮自动修复未完成，可点击「重试修复」沿用当前审查结论重新执行，不重新审查、不追加预算；也可人工处理后重新审查。`
      : stoppedText;
  } else if (status === 'running') {
    const manualFixing = issues.find((issue) => issue.status === ISSUE_STATUS.FIXING && issue.lastFixMode === 'manual_advisory');
    if (manualInfo) {
      const no = manualInfo.issueNo || (manualFixing ? manualFixing.no : manualInfo.issueId);
      const round = Number(manualInfo.fixRound) || Number(job.round) || fixCount || 1;
      if (job.phase === 'reviewing') note = `手动修复建议 #${no} 已推送，正在进行第 ${round + 1} 轮复审…`;
      else if (job.phase === 'testing') note = `手动修复非阻塞建议 #${no}：正在运行本地测试…`;
      else if (job.phase === 'committing') note = `手动修复非阻塞建议 #${no}：正在提交修复…`;
      else if (job.phase === 'pushing') note = `手动修复非阻塞建议 #${no}：正在推送修复…`;
      else note = `手动修复非阻塞建议 #${no} 进行中：只处理选中的建议，推送后进入第 ${round + 1} 轮复审。`;
    } else {
      const fixing = issues.filter((issue) => issue.status === ISSUE_STATUS.FIXING).map((issue) => `#${issue.no}`).join('、');
      if (fixing) note = `第 ${job.round || fixCount || 1} 轮修复进行中：正在处理 ${fixing}。`;
      else if (['reviewing', 'preparing', 'testing', 'committing', 'pushing', 'fetching'].includes(job.phase)) {
        note = job.phase === 'reviewing' ? `正在进行第 ${Math.max(1, reviewCount + (job.phase === 'reviewing' ? 1 : 0))} 轮审查…` : `第 ${job.round || 1} 轮流程进行中…`;
      } else note = '审查进行中…';
    }
  } else if (!issues.length) {
    note = '尚无问题记录。';
  } else {
    note = `共 ${issues.length} 个问题：已解决 ${resolved} 个${advisory ? `，建议 ${advisory} 条` : ''}。`;
  }
  return {
    chips,
    counts,
    note,
    reviewCount,
    fixCount,
    total: issues.length,
    resolved,
    advisory,
  };
}

function fixOutcomeForLegacy(fix, snapshot) {
  if (fix.pushed === true) return 'pushed';
  const status = snapshot.status || '';
  if (fix.status === 'push_failed' || (fix.commitSha && (status === 'push_failed' || fix.status === 'failed'))) return 'push_failed';
  if (status === 'paused' || status === 'running') return null;
  if (status === 'interrupted') return 'interrupted';
  if (status === 'cancelled') return 'cancelled';
  return 'failed';
}

function matchFixTitles(ledger, round, fix) {
  const ids = [];
  const used = new Set();
  // 台账统一用 1 起的展示轮次：第 N 轮审查报告的问题，由第 N 轮修复处理。
  const reported = (ledger.issues || []).filter((issue) => (issue.occurrences || []).some((item) => item.round === round));
  for (const title of Array.isArray(fix.findings) ? fix.findings : []) {
    const issue = findIssueMatch(reported, { title, file: '' }, used);
    if (issue) {
      used.add(issue.id);
      ids.push(issue.id);
    }
  }
  if (ids.length === 0 && fix.findings === undefined) {
    for (const issue of reported) {
      if (issue.lastReportedRound === round && ['blocker', 'high'].includes(issue.severity)) ids.push(issue.id);
    }
  }
  return ids;
}

export function pushedFixCommitsFromSnapshot(snapshot) {
  if (snapshot.pushedFixCommits) return { ...snapshot.pushedFixCommits };
  const fixes = Array.isArray(snapshot.fixRounds) ? snapshot.fixRounds : [];
  return Object.fromEntries(fixes
    .filter((fix) => fix?.pushed === true && fix.commitSha && Number.isFinite(Number(fix.round)))
    .map((fix) => [Number(fix.round), fix.commitSha]));
}

/**
 * 旧快照（只有 reviewRounds / fixRounds，没有 issues 台账）迁移。
 * 纯函数：输入 snapshot，输出 { ledger, migrated, hadRounds }。
 */
export function buildLedgerFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return { ledger: emptyLedger(), migrated: false, hadRounds: false };
  if (Array.isArray(snapshot.issues) && Number(snapshot.schemaVersion) >= LEDGER_VERSION) {
    return {
      ledger: {
        version: LEDGER_VERSION,
        nextNo: Number(snapshot.nextIssueNo) || 1,
        issues: clone(snapshot.issues),
        pushedFixRounds: Array.isArray(snapshot.pushedFixRounds) ? [...snapshot.pushedFixRounds] : [],
        pushedFixCommits: pushedFixCommitsFromSnapshot(snapshot),
      },
      migrated: false,
      hadRounds: Array.isArray(snapshot.reviewRounds) && snapshot.reviewRounds.length > 0,
    };
  }
  const reviews = Array.isArray(snapshot.reviewRounds) ? snapshot.reviewRounds : [];
  const fixes = Array.isArray(snapshot.fixRounds) ? snapshot.fixRounds : [];
  if (reviews.length === 0) return { ledger: emptyLedger(), migrated: false, hadRounds: false };
  let ledger = emptyLedger();
  const blocking = snapshot.blockingSeverities || DEFAULT_BLOCKING_SEVERITIES;
  const orderedReviews = [...reviews].filter((item) => Number.isFinite(Number(item?.round))).sort((a, b) => Number(a.round) - Number(b.round));
  const processedFixes = new Set();
  const applyFix = (fix) => {
    const fixRound = Number(fix.round);
    const ids = Array.isArray(fix.issueIds) && fix.issueIds.length ? fix.issueIds : matchFixTitles(ledger, fixRound, fix);
    if (fix.mode === 'manual_advisory') {
      const target = fix.targetIssueId || ids[0];
      if (target) {
        ledger = beginManualAdvisoryFix(ledger, fixRound, target);
        const outcome = fixOutcomeForLegacy(fix, snapshot);
        if (outcome === 'pushed' || outcome === 'cancelled' || outcome === 'push_failed' || outcome === 'failed') {
          ledger = completeManualAdvisoryFix(ledger, fixRound, target, {
            outcome,
            commitSha: fix.commitSha || null,
            reason: fix.status === 'test_failed' ? 'manual_test_failed' : 'manual_fix_failed',
          });
        }
      }
      processedFixes.add(fix);
      return;
    }
    ledger = beginFix(ledger, fixRound, ids);
    const outcome = fixOutcomeForLegacy(fix, snapshot);
    if (outcome) ledger = completeFix(ledger, fixRound, ids, { outcome, commitSha: fix.commitSha || null });
    processedFixes.add(fix);
  };
  for (const review of orderedReviews) {
    const reviewRound = Number(review.round);
    // 旧快照的 reviewRounds.round 是 0 起的索引，台账统一转成 1 起的展示轮次。
    ledger = recordReview(ledger, reviewRound + 1, review.headSha || null, review.findings || [], blocking).ledger;
    // 真实顺序：第 N 轮审查 → 第 N 轮修复 → 推送 → 第 N+1 轮审查。修复记录在它对应的下一轮审查之前重放。
    for (const fix of fixes) {
      if (!processedFixes.has(fix) && Number(fix.round) === reviewRound + 1) applyFix(fix);
    }
  }
  for (const fix of fixes) {
    if (!processedFixes.has(fix) && Number.isFinite(Number(fix?.round))) applyFix(fix);
  }
  const lastRound = orderedReviews.length ? Number(orderedReviews[orderedReviews.length - 1].round) + 1 : 1;
  if (TERMINAL_STATUSES.has(snapshot.status)) {
    ledger = finalizeLedger(ledger, {
      status: snapshot.status,
      round: lastRound,
      reason: snapshot.status === 'blocked' && !reviews.some((item) => fixes.some((fix) => Number(fix.round) === Number(item.round) + 1)) ? 'blocked' : '',
    });
  }
  return { ledger, migrated: true, hadRounds: true };
}

// ---------------------------------------------------------------------------
// 结构化运行日志（与问题台账同属纯函数模块，供服务端与测试共用）
// ---------------------------------------------------------------------------

import { redactSensitiveText } from './redact.js';

export const LOG_LEVELS = ['success', 'error', 'warning', 'info', 'running'];
export const DEFAULT_MAX_LOG_EVENTS = 300;
export const DEFAULT_MAX_TECHNICAL_CHARS = 6000;
export const MAX_TECHNICAL_TOTAL_BYTES = 256 * 1024;

function cleanLine(value, max) {
  return truncateText(redactSensitiveText(String(value ?? '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, '')), max).trim();
}

function truncateText(text, max) {
  const value = String(text ?? '');
  if (!Number.isFinite(max) || max <= 0 || value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

function bytesOf(text) {
  const value = String(text ?? '');
  if (!value) return 0;
  return typeof Buffer !== 'undefined' ? Buffer.byteLength(value, 'utf8') : value.length * 2;
}

/** 事件按 seq 升序；绝不按时间字符串排序（跨零点时字符串顺序不可靠）。 */
export function sortLogEvents(events) {
  // 保持事件对象引用不变：进行中的事件通过句柄原地更新，排序/裁剪不能把它们换成副本。
  return (Array.isArray(events) ? events : [])
    .filter((event) => event && typeof event === 'object')
    .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
}

/** 单个事件的技术详情超长时只保留尾部，并置 technicalTruncated。 */
export function applyTechnicalTail(event, maxChars = DEFAULT_MAX_TECHNICAL_CHARS) {
  if (!event || typeof event.technical !== 'string' || !event.technical) return event;
  const max = Math.max(64, Number(maxChars) || DEFAULT_MAX_TECHNICAL_CHARS);
  if (event.technical.length <= max) return event;
  const prefix = '…（前面已省略）\n';
  event.technical = prefix + event.technical.slice(-(max - prefix.length));
  event.technicalTruncated = true;
  return event;
}

/**
 * 日志保留策略：
 * - 单事件 technical 超 maxTechnicalChars 只留尾部；
 * - 技术输出总量超 256KB 时从最旧事件开始清空 technical（保留事件行）；
 * - 事件数超 maxLogEvents 时从最旧的非关键事件开始丢弃；进行中/终态、全部 error、
 *   每组首尾事件永远保留（上限极小时至少保留这些）。
 */
export function pruneLogEvents(events, options = {}) {
  const maxEvents = Math.max(1, Number(options.maxEvents) || DEFAULT_MAX_LOG_EVENTS);
  const maxChars = Math.max(64, Number(options.maxTechnicalChars) || DEFAULT_MAX_TECHNICAL_CHARS);
  const maxTotal = Math.max(1024, Number(options.maxTotalTechnicalBytes) || MAX_TECHNICAL_TOTAL_BYTES);
  let list = sortLogEvents(events).map((event) => applyTechnicalTail(event, maxChars));

  let total = list.reduce((sum, event) => sum + bytesOf(event.technical), 0);
  for (const event of list) {
    if (total <= maxTotal) break;
    if (!event.technical) continue;
    total -= bytesOf(event.technical);
    event.technical = '';
    event.technicalCleared = true;
  }

  if (list.length <= maxEvents) return list;
  const protectedIds = new Set();
  const groupFirst = new Map();
  const groupLast = new Map();
  for (const event of list) {
    const key = `${event.source || 'review'}|${event.round ?? 'none'}`;
    if (!groupFirst.has(key)) groupFirst.set(key, event.id);
    groupLast.set(key, event.id);
    if (event.level === 'running' || event.level === 'error') protectedIds.add(event.id);
  }
  for (const id of groupFirst.values()) protectedIds.add(id);
  for (const id of groupLast.values()) protectedIds.add(id);
  protectedIds.add(list[list.length - 1].id);

  const protectedEvents = list.filter((event) => protectedIds.has(event.id));
  if (protectedEvents.length >= maxEvents) return protectedEvents;
  const keep = new Set(protectedIds);
  let remaining = maxEvents - protectedEvents.length;
  // 超限时从最旧的非关键事件开始丢弃：从新到旧挑选要保留的普通事件。
  for (let index = list.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const event = list[index];
    if (keep.has(event.id)) continue;
    keep.add(event.id);
    remaining -= 1;
  }
  return list.filter((event) => keep.has(event.id));
}

function mirrorText(job, text, options) {
  if (!Array.isArray(job.logs)) job.logs = [];
  const max = Math.max(1, Number(options.maxLogLines) || 80);
  const stamp = new Date().toLocaleTimeString('zh-CN', { hour12: false });
  job.logs.push(`${stamp} ${text}`);
  if (job.logs.length > max) job.logs.splice(0, job.logs.length - max);
}

/**
 * 创建结构化日志事件并返回句柄：
 * - update(patch)：原地更新同一事件（进行中 → 完成不会新增事件行）；
 * - appendTechnical(chunk)：把清洗/脱敏后的原始输出追加到 technical（只保留尾部）；
 * - finish(patch)：更新并按保留策略收口。
 * 同时把主文案镜像进旧 job.logs（兼容旧面板、CLI 与既有断言）。
 */
export function createLogEventHandle(job, input = {}, options = {}) {
  if (!Array.isArray(job.logEvents)) job.logEvents = [];
  if (!Array.isArray(job.logs)) job.logs = [];
  const seq = (Number(job.logSeq) || 0) + 1;
  job.logSeq = seq;
  const text = cleanLine(input.text, 500);
  const event = {
    id: `ev_${seq}`,
    seq,
    at: input.at || new Date().toISOString(),
    source: input.source || 'review',
    round: input.round ?? null,
    phase: input.phase || 'lifecycle',
    level: LOG_LEVELS.includes(input.level) ? input.level : 'info',
    text,
  };
  const detail = cleanLine(input.detail, 800);
  if (detail) event.detail = detail;
  const next = cleanLine(input.next, 1200);
  if (next) event.next = next;
  if (typeof input.technical === 'string' && input.technical) {
    event.technical = redactSensitiveText(input.technical.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, ''));
    applyTechnicalTail(event, options.maxTechnicalChars);
  }
  job.logEvents.push(event);
  mirrorText(job, text, options);
  let lastMirrorText = text;
  job.logEvents = pruneLogEvents(job.logEvents, options);

  const update = (patch = {}) => {
    if (!patch || typeof patch !== 'object') return event;
    if (patch.level !== undefined && LOG_LEVELS.includes(patch.level)) event.level = patch.level;
    if (patch.phase !== undefined) event.phase = patch.phase;
    if (patch.round !== undefined) event.round = patch.round;
    if (patch.text !== undefined) {
      const newText = cleanLine(patch.text, 500);
      if (newText && newText !== event.text) {
        event.text = newText;
        const index = job.logs.map((line) => String(line).endsWith(` ${lastMirrorText}`)).lastIndexOf(true);
        if (index >= 0) {
          const stamp = String(job.logs[index]).slice(0, String(job.logs[index]).length - lastMirrorText.length).trim();
          job.logs[index] = `${stamp} ${newText}`;
        } else {
          mirrorText(job, newText, options);
        }
        lastMirrorText = newText;
      }
    }
    if (patch.detail !== undefined) {
      const detailValue = cleanLine(patch.detail, 800);
      if (detailValue) event.detail = detailValue; else delete event.detail;
    }
    if (patch.next !== undefined) {
      const nextValue = cleanLine(patch.next, 1200);
      if (nextValue) event.next = nextValue; else delete event.next;
    }
    if (typeof patch.technical === 'string') {
      event.technical = redactSensitiveText(patch.technical.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, ''));
      event.technicalTruncated = false;
      applyTechnicalTail(event, options.maxTechnicalChars);
    }
    if (patch.at) event.at = patch.at;
    job.logEvents = pruneLogEvents(job.logEvents, options);
    return event;
  };
  const appendTechnical = (chunk) => {
    const cleaned = redactSensitiveText(String(chunk ?? '').replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, ''));
    if (!cleaned.trim()) return event;
    event.technical = `${event.technical || ''}${cleaned}${cleaned.endsWith('\n') ? '' : '\n'}`;
    applyTechnicalTail(event, options.maxTechnicalChars);
    return event;
  };
  const finish = (patch = {}) => {
    update(patch);
    job.logEvents = pruneLogEvents(job.logEvents, options);
    return event;
  };
  return { event, update, appendTechnical, finish };
}

/**
 * 把事件按「来源 + 轮次」分组（一组审查 / 一组自动修复 / 一组检查修复），
 * 组顺序与组内顺序都按 seq，不按时间字符串。
 */
export function groupLogEvents(events) {
  const sorted = sortLogEvents(events);
  const map = new Map();
  for (const event of sorted) {
    const source = event.source || 'review';
    const round = event.round ?? null;
    const key = `${source}|${round ?? 'none'}`;
    if (!map.has(key)) map.set(key, { key, source, round, events: [] });
    map.get(key).events.push(event);
  }
  const groups = [...map.values()].map((group) => {
    let title;
    if (group.source === 'checkfix') title = group.round != null ? `检查修复 · 第 ${group.round} 轮` : '检查修复';
    else if (group.source === 'fix') title = group.round != null ? `第 ${group.round} 轮 · 自动修复` : '自动修复';
    else if (group.round != null) title = `第 ${group.round} 轮 · 代码审查`;
    else if (group.events.some((event) => event.phase === 'comment')) title = '审查说明发布';
    else title = '审查流程';
    return {
      ...group,
      title,
      firstSeq: group.events[0].seq,
      startAt: group.events[0].at,
      endAt: group.events[group.events.length - 1].at,
      running: group.events.some((event) => event.level === 'running'),
    };
  });
  return groups.sort((a, b) => a.firstSeq - b.firstSeq);
}
