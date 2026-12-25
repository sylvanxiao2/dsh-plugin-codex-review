import assert from 'node:assert/strict';
import {
  ISSUE_STATUS,
  beginFix,
  beginManualAdvisoryFix,
  buildLedgerFromSnapshot,
  canManualAdvisoryFix,
  completeFix,
  completeManualAdvisoryFix,
  decorateRounds,
  emptyLedger,
  finalizeLedger,
  findIssueMatch,
  issueNote,
  manualAdvisoryCandidates,
  markStaleIssuesByExistingFiles,
  normalizeFile,
  normalizeTitle,
  recordReview,
  summarizeLedger,
  titleSimilarity,
  applyTechnicalTail,
  createLogEventHandle,
  groupLogEvents,
  pruneLogEvents,
  sortLogEvents,
} from '../review-ledger.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (error) {
    console.error(`not ok - ${name}`);
    throw error;
  }
}

const A = { severity: 'high', title: 'Pending acceptance filter hides newly submitted work', file: 'src/filter.js', line: 12, description: 'blocking A', suggestion: 'fix A' };
const A_ALT = { severity: 'high', title: 'Fix: pending acceptance filter hides newly submitted work!', file: './src\\filter.js', line: 15, description: 'blocking A again', suggestion: 'fix A again' };
const A_PARAPHRASE = { ...A, severity: 'blocker', title: 'Pending acceptance filters are hiding newly submitted work', line: 18 };
const B = { severity: 'medium', title: 'Recorded evaluations remain marked pending', file: 'src/eval.js', line: 40, description: 'advisory B', suggestion: 'fix B' };
const C = { severity: 'medium', title: 'Score export includes assignments excluded from project scoring', file: 'src/score.js', line: 88, description: 'advisory C', suggestion: 'fix C' };
const D = { severity: 'low', title: 'Rename helper for clarity', file: 'src/util.js', line: 3, description: 'nit D', suggestion: 'rename' };

test('标题与路径归一化', () => {
  assert.equal(normalizeTitle('Fix: Pending acceptance filter hides newly submitted work!'), normalizeTitle('pending acceptance filter hides newly submitted work'));
  assert.equal(normalizeTitle('[bug] 修复：待验收筛选隐藏新提交作业'), normalizeTitle('修复：待验收筛选隐藏新提交作业'));
  assert.equal(normalizeFile('./src\\Filter.js'), 'src/Filter.js');
  assert.equal(normalizeFile('C:\\repo\\SRC\\filter.js'), 'repo/SRC/filter.js');
  assert.equal(normalizeFile('/src//filter.js'), 'src/filter.js');
});

test('相似度阈值：同义改写可匹配，不同问题不匹配', () => {
  assert.equal(titleSimilarity(A.title, A.title), 1);
  assert.ok(titleSimilarity(A.title, A_ALT.title) > 0.99);
  assert.ok(titleSimilarity(A.title, A_PARAPHRASE.title) >= 0.72, `paraphrase=${titleSimilarity(A.title, A_PARAPHRASE.title)}`);
  assert.ok(titleSimilarity(A.title, B.title) < 0.6, `unrelated=${titleSimilarity(A.title, B.title)}`);
  assert.ok(titleSimilarity(B.title, C.title) < 0.6);
  assert.ok(titleSimilarity('修复登录超时', '修复登录超时问题') >= 0.85);
});

test('匹配规则：同文件+标题/行号阈值，缺文件需更高相似度', () => {
  const ledger = emptyLedger();
  const first = recordReview(ledger, 1, 'aaa', [A]).ledger;
  const issue = first.issues[0];
  assert.equal(findIssueMatch(first.issues, A_ALT)?.id, issue.id, '归一化标题一致，行号变化仍匹配');
  assert.equal(findIssueMatch(first.issues, A_PARAPHRASE)?.id, issue.id, '行号差 6 但相似度高仍匹配');
  assert.equal(findIssueMatch(first.issues, { ...A, file: 'src/other.js' }), null, '不同文件不匹配');
  assert.equal(findIssueMatch(first.issues, { ...A, file: '', line: 0 })?.id, issue.id, '缺文件但标题完全一致');
  assert.equal(findIssueMatch(first.issues, { ...B, file: '', line: 0 }), null, '缺文件且不相似不匹配');
  const closeLine = { severity: 'high', title: 'Pending acceptance filter drops new submissions', file: 'src/filter.js', line: 14 };
  assert.ok(titleSimilarity(closeLine.title, A.title) < 0.72 && titleSimilarity(closeLine.title, A.title) >= 0.60);
  assert.equal(findIssueMatch(first.issues, closeLine)?.id, issue.id, '行号相差 ≤5 且相似度 ≥0.60');
  assert.equal(findIssueMatch(first.issues, { ...closeLine, line: 30 }), null, '行号相差 >5 且相似度 <0.72 不匹配');
});

test('same-title findings in case-distinct Git paths have separate IDs', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [{ ...A, file: 'src/Auth.js' }]);
  const fixing = beginFix(first.ledger, 1, ['i1']);
  const pushed = completeFix(fixing, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  const second = recordReview(pushed, 2, 'bbb', [{ ...A, file: 'src/auth.js' }]);
  assert.deepEqual(second.reportedIds, ['i2']);
  assert.deepEqual(second.resolvedIds, ['i1']);
  assert.deepEqual(second.ledger.issues.map(({ file }) => file), ['src/Auth.js', 'src/auth.js']);
});

test('a paraphrase of a recorded alias retains the issue ID after a pushed fix', () => {
  const finding = { ...A, title: 'Expired sessions stay active' };
  const alias = `${finding.title} because stale login credentials remain valid`;
  const first = recordReview(emptyLedger(), 1, 'aaa', [finding]);
  const firstFix = completeFix(beginFix(first.ledger, 1, ['i1']), 1, ['i1'], { commitSha: 'bbb' });
  const second = recordReview(firstFix, 2, 'bbb', [{ ...finding, title: alias }]);
  assert.deepEqual(second.ledger.issues[0].aliases, [alias]);

  const secondFix = completeFix(beginFix(second.ledger, 2, ['i1']), 2, ['i1'], { commitSha: 'ccc' });
  const third = recordReview(secondFix, 3, 'ccc', [{ ...finding, title: 'Stale login credentials remain valid' }]);
  assert.deepEqual(third.reportedIds, ['i1']);
  assert.deepEqual(third.resolvedIds, []);
  assert.equal(third.ledger.issues[0].status, ISSUE_STATUS.STILL_OPEN);
});

test('same-title findings match by line proximity on the same head', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [{ ...A, line: 20 }, { ...A, line: 200 }]);
  for (const line of [200, 198]) {
    const second = recordReview(first.ledger, 2, 'aaa', [{ ...A, line }]);
    assert.deepEqual(second.reportedIds, ['i2']);
    assert.deepEqual(second.resolvedIds, []);
  }
});

test('title similarity alone on a new head leaves issue identity uncertain', () => {
  const prior = { severity: 'high', title: 'Export leaks private records', file: 'src/export.js', line: 12 };
  const first = recordReview(emptyLedger(), 1, 'aaa', [prior]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1']), 1, ['i1'], { commitSha: 'bbb' });

  for (const finding of [
    { ...prior, title: 'Export leaks private record counts', line: 82 },
    { ...prior, file: '', description: 'An export now exposes customer data.' },
  ]) {
    const second = recordReview(pushed, 2, 'bbb', [finding]);
    assert.deepEqual(second.reportedIds, ['i2']);
    assert.deepEqual(second.resolvedIds, []);
    assert.equal(second.ledger.issues[0].status, ISSUE_STATUS.PENDING_REVIEW);
    assert.deepEqual(second.ledger.issues[0].occurrences, first.ledger.issues[0].occurrences);
    assert.deepEqual(second.ledger.issues[1].possibleMatchIds, ['i1']);
    assert.deepEqual(second.ledger.issues[1].occurrences, [{ round: 2, headSha: 'bbb', outcome: 'new' }]);
  }
});

test('a clean re-review lists earlier blockers whose resolution remains unconfirmed', () => {
  const prior = {
    severity: 'high', title: 'Export leaks private records', file: 'src/export.js', line: 12,
    description: '`exportRecords` includes data from every customer.',
  };
  const first = recordReview(emptyLedger(), 1, 'aaa', [prior]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1']), 1, ['i1'], { commitSha: 'bbb' });
  const second = recordReview(pushed, 2, 'bbb', [{
    ...prior, severity: 'medium', description: 'The download can expose another customer’s data.',
  }]);
  const ledger = finalizeLedger(second.ledger, { status: 'clean' });

  assert.deepEqual(ledger.issues.map((issue) => issue.status), ['unresolved', 'advisory']);
  assert.equal(
    summarizeLedger(ledger, { status: 'clean' }).note,
    '最近一轮审查未报告阻塞问题，此前的阻塞问题 #1 尚未确认解决，剩 1 条非阻塞建议。',
  );
});

test('the same description retains the ID when lines shift across fix pushes', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A]).ledger;
  for (const [round, head, finding] of [
    [2, 'bbb', { ...A_ALT, line: 82, description: A.description }],
    [3, 'ccc', { ...A, line: 115 }],
  ]) {
    ledger = completeFix(beginFix(ledger, round - 1, ['i1']), round - 1, ['i1'], { commitSha: head });
    const result = recordReview(ledger, round, head, [finding]);
    assert.deepEqual(result.reportedIds, ['i1']);
    assert.deepEqual(result.resolvedIds, []);
    assert.equal(result.ledger.issues.length, 1);
    assert.equal(result.ledger.issues[0].status, ISSUE_STATUS.STILL_OPEN);
    ledger = result.ledger;
  }
});

test('reworded descriptions retain one issue and its repair history across successive pushes', () => {
  const prior = { ...A, description: '`filterPending` rejects newly submitted work.' };
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [prior]).ledger;
  for (const [round, head, line, description] of [
    [2, 'bbb', 82, 'New submissions still disappear in `filterPending`.'],
    [3, 'ccc', 115, 'The pending list omits new entries because of `filterPending`.'],
  ]) {
    ledger = completeFix(beginFix(ledger, round - 1, ['i1']), round - 1, ['i1'], { commitSha: head });
    const result = recordReview(ledger, round, head, [{ ...prior, line, description }]);
    assert.deepEqual(result.reportedIds, ['i1']);
    assert.deepEqual(result.resolvedIds, []);
    ledger = result.ledger;
  }
  assert.equal(ledger.nextNo, 2);
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.STILL_OPEN);
  assert.deepEqual(ledger.issues[0].fixRounds, [1, 2]);
  assert.deepEqual(ledger.issues[0].occurrences, [
    { round: 1, headSha: 'aaa', outcome: 'new' },
    { round: 2, headSha: 'bbb', outcome: 'repeated' },
    { round: 3, headSha: 'ccc', outcome: 'repeated' },
  ]);
});

test('qualified code identifiers distinguish occurrences while shared identifiers remain ambiguous', () => {
  const title = 'Missing null check';
  for (const [otherIdentifier, expectedId, resolvedIds] of [
    ['saveProfile.user', 'i2', ['i1']],
    ['loadUser.user', 'i3', []],
  ]) {
    const first = recordReview(emptyLedger(), 1, 'aaa', [
      { ...A, title, description: '`loadUser.user` may be absent.' },
      { ...A, title, line: 100, description: `Reading \`${otherIdentifier}\` can throw.` },
    ]);
    const pushed = completeFix(beginFix(first.ledger, 1, ['i1', 'i2']), 1, ['i1', 'i2'], { commitSha: 'bbb' });
    const second = recordReview(pushed, 2, 'bbb', [{ ...A, title, description: `Guard \`${otherIdentifier}\` before use.` }]);
    assert.deepEqual(second.reportedIds, [expectedId]);
    assert.deepEqual(second.resolvedIds, resolvedIds);
    if (expectedId === 'i3') assert.deepEqual(second.ledger.issues[2].possibleMatchIds, ['i1', 'i2']);
  }
});

test('an exact file and generic title do not merge defects in different functions across heads', () => {
  const prior = { ...A, title: 'Missing null check', description: 'loadUser dereferences a missing user.' };
  const first = recordReview(emptyLedger(), 1, 'aaa', [prior]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1']), 1, ['i1'], { commitSha: 'bbb' });
  const finding = { ...prior, line: 82, description: 'saveProfile dereferences a missing profile.' };
  const second = recordReview(pushed, 2, 'bbb', [finding]);

  assert.deepEqual(second.reportedIds, ['i2']);
  assert.deepEqual(second.ledger.issues.map(({ description }) => description), [prior.description, finding.description]);
  assert.deepEqual(second.ledger.issues.map(({ occurrences }) => occurrences), [
    [{ round: 1, headSha: 'aaa', outcome: 'new' }],
    [{ round: 2, headSha: 'bbb', outcome: 'new' }],
  ]);
  assert.equal(second.ledger.issues[0].status, ISSUE_STATUS.PENDING_REVIEW);
});

test('description distinguishes same-title candidates on a new head', () => {
  const other = { ...A, line: 100, description: 'A separate filter excludes assigned work.' };
  const first = recordReview(emptyLedger(), 1, 'aaa', [A, other]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1', 'i2']), 1, ['i1', 'i2'], { commitSha: 'bbb' });
  const second = recordReview(pushed, 2, 'bbb', [{ ...other, line: A.line }]);
  assert.deepEqual(second.reportedIds, ['i2']);
  assert.deepEqual(second.resolvedIds, ['i1']);
  assert.equal(second.ledger.issues[1].status, ISSUE_STATUS.STILL_OPEN);
});

test('a shifted finding on a new head can land on another issue’s old line', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [{ ...A, line: 10 }, { ...A, line: 100 }]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1', 'i2']), 1, ['i1', 'i2'], { commitSha: 'bbb' });
  const second = recordReview(pushed, 2, 'bbb', [{ ...A, line: 100 }]);
  assert.deepEqual(second.reportedIds, ['i3']);
  assert.deepEqual(second.resolvedIds, []);
  assert.deepEqual(second.ledger.issues[2].possibleMatchIds, ['i1', 'i2']);
});

test('ambiguous same-title findings keep prior entries unresolved', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [{ ...A, line: 20 }, { ...A, line: 200 }]);
  const fixing = beginFix(first.ledger, 1, ['i1']);
  const pushed = completeFix(fixing, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  for (const line of [0, 110]) {
    const second = recordReview(pushed, 2, 'bbb', [{ ...A, line }]);
    assert.deepEqual(second.reportedIds, ['i3']);
    assert.deepEqual(second.resolvedIds, []);
    assert.deepEqual(second.ledger.issues.map(({ status }) => status), [
      ISSUE_STATUS.PENDING_REVIEW, ISSUE_STATUS.OPEN, ISSUE_STATUS.OPEN,
    ]);
    const third = recordReview(second.ledger, 3, 'bbb', [{ ...A, line }]);
    assert.deepEqual(third.resolvedIds, []);
  }
});

test('an ambiguous finding at a renamed path leaves prior entries pending', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [{ ...A, line: 10 }, { ...A, line: 100 }]);
  const pushed = completeFix(beginFix(first.ledger, 1, ['i1', 'i2']), 1, ['i1', 'i2'], { commitSha: 'bbb' });
  const file = 'src/renamed.js';
  const renames = new Map([['aaa', new Map([[A.file, file]])]]);
  const second = recordReview(pushed, 2, 'bbb', [{ ...A, file }], undefined, renames);
  assert.deepEqual(second.reportedIds, ['i3']);
  assert.deepEqual(second.resolvedIds, []);
  assert.deepEqual(second.ledger.issues[2].possibleMatchIds, ['i1', 'i2']);
  assert.ok(second.ledger.issues.slice(0, 2).every(({ status }) => status === ISSUE_STATUS.PENDING_REVIEW));
});

test('首轮记录：阻塞 open、非阻塞 advisory，编号递增且无重复', () => {
  const { ledger, findings } = recordReview(emptyLedger(), 1, 'aaa', [A, B, C]);
  assert.equal(ledger.issues.length, 3);
  assert.deepEqual(ledger.issues.map((item) => item.no), [1, 2, 3]);
  assert.deepEqual(ledger.issues.map((item) => item.status), ['open', 'advisory', 'advisory']);
  assert.equal(findings[0].id, 'i1');
  assert.equal(findings[0].no, 1);
  assert.equal(ledger.nextNo, 4);
  assert.equal(issueNote(ledger.issues[0], 'issues_found'), '首次发现（第 1 轮）');
  assert.equal(issueNote(ledger.issues[1], 'issues_found'), '非阻塞建议 · 不自动修复');
});

test('同一提交重复审查：未再报告的问题不标绿', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B, C]).ledger;
  const result = recordReview(ledger, 2, 'aaa', [A], ['blocker', 'high']);
  ledger = result.ledger;
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.OPEN);
  assert.equal(ledger.issues[1].status, ISSUE_STATUS.ADVISORY);
  assert.equal(ledger.issues[2].status, ISSUE_STATUS.ADVISORY);
  assert.deepEqual(result.resolvedIds, []);
  assert.equal(ledger.issues[1].occurrences.length, 1);
});

test('完整通过链路：修复推送→复审改写匹配→未再报告已解决', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B, C]).ledger;
  ledger = beginFix(ledger, 1, ['i1', 'i2', 'i3']);
  assert.equal(ledger.issues[0].status, 'fixing');
  assert.equal(ledger.issues[1].status, 'advisory', '非阻塞建议不进入修复');
  assert.deepEqual(ledger.issues[1].fixRounds, []);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  assert.equal(ledger.issues[0].status, 'pending_review');
  assert.deepEqual(ledger.pushedFixRounds, [1]);
  assert.equal(issueNote(ledger.issues[0], 'running'), '修复已推送到 bbb，等待第 2 轮复审');
  const second = recordReview(ledger, 2, 'bbb', [A_PARAPHRASE], ['blocker', 'high']);
  ledger = second.ledger;
  assert.equal(ledger.issues.length, 3, '改写后不产生新问题');
  assert.equal(ledger.issues[0].id, 'i1');
  assert.equal(ledger.issues[0].status, 'still_open');
  assert.equal(ledger.issues[0].occurrences.length, 2);
  assert.equal(ledger.issues[1].status, 'resolved');
  assert.equal(ledger.issues[1].resolvedByRound, 2);
  assert.equal(issueNote(ledger.issues[1], 'running'), '第 2 轮复审未再报告');
  assert.equal(ledger.issues[2].status, 'resolved', '非阻塞建议在修复推送后的复审未再报告也标为已解决');
  assert.deepEqual(second.resolvedIds, ['i2', 'i3']);
  assert.equal(second.findings[0].status, 'still_open');
  assert.equal(second.findings[0].note, '第 2 轮复审再次报告 · 尚未解决');
  ledger = beginFix(ledger, 2, ['i1']);
  ledger = completeFix(ledger, 2, ['i1'], { outcome: 'pushed', commitSha: 'ccc' });
  const third = recordReview(ledger, 3, 'ccc', [], ['blocker', 'high']);
  ledger = third.ledger;
  assert.deepEqual(ledger.issues.map((item) => item.status), ['resolved', 'resolved', 'resolved']);
  assert.equal(ledger.issues[0].resolvedByRound, 3);
  assert.equal(ledger.issues[2].resolvedByRound, 2);
  const summary = summarizeLedger(ledger, { status: 'clean', reviewRounds: [1, 2, 3], fixRounds: [1, 2] });
  assert.deepEqual(summary.chips, [{ status: 'resolved', label: '已解决', count: 3 }]);
  assert.equal(summary.note, '阻塞问题均已解决。');
});

test('只有已推送修复后的新提交复审才能标绿', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  // 推送了修复，但复审仍基于旧提交 aaa：不能标绿。
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  let result = recordReview(ledger, 2, 'aaa', [A], ['blocker', 'high']);
  assert.equal(result.ledger.issues[1].status, ISSUE_STATUS.ADVISORY, '同一提交复审不能把建议标绿');
  assert.equal(result.ledger.issues[0].status, ISSUE_STATUS.STILL_OPEN);
  // 外部提交（没有推送过修复）也不能把问题标绿。
  let other = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  result = recordReview(other, 2, 'external', [A], ['blocker', 'high']);
  other = result.ledger;
  assert.equal(other.issues[0].status, ISSUE_STATUS.OPEN);
  assert.equal(other.issues[1].status, ISSUE_STATUS.ADVISORY);
});

test('推送失败：unresolved + 本地提交 sha + 说明与摘要', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B, C]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'push_failed', commitSha: 'deadbeefcafe' });
  ledger = finalizeLedger(ledger, { status: 'push_failed' });
  const issue = ledger.issues[0];
  assert.equal(issue.status, ISSUE_STATUS.UNRESOLVED);
  assert.equal(issue.reason, 'push_failed');
  assert.equal(issue.lastFixSha, 'deadbeefcafe');
  assert.equal(issueNote(issue, 'push_failed'), '修复已提交到本地 deadbee，但推送失败，尚未复审');
  assert.equal(ledger.issues[1].status, ISSUE_STATUS.ADVISORY);
  const summary = summarizeLedger(ledger, { status: 'push_failed', reviewRounds: [1], fixRounds: [1] });
  assert.ok(summary.note.includes('#1'));
  assert.ok(summary.note.includes('推送阶段停止'));
  assert.ok(summary.note.includes('尚未复审'));
  assert.deepEqual(summary.chips.map((item) => item.status), ['unresolved', 'advisory']);
  assert.equal(summary.chips[0].label, '未解决');
  assert.equal(summary.chips[1].label, '建议');
});

test('修复中与暂停：状态保持 fixing，说明体现暂停/进度', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  const issue = ledger.issues[0];
  assert.equal(issue.status, ISSUE_STATUS.FIXING);
  assert.equal(issueNote(issue, 'paused'), '第 1 轮修复已暂停，进度已保留');
  assert.equal(issueNote(issue, 'running'), '第 1 轮自动修复进行中…');
  assert.equal(issueNote(issue, 'interrupted'), '第 1 轮修复被中断，可继续审查');
  const summary = summarizeLedger(ledger, { status: 'paused', round: 1, reviewRounds: [1], fixRounds: [1] });
  assert.ok(summary.note.includes('已暂停'));
  assert.ok(summary.note.includes('可继续审查'));
  const running = summarizeLedger(ledger, { status: 'running', phase: 'fixing', round: 1, reviewRounds: [1], fixRounds: [1] });
  assert.ok(running.note.includes('第 1 轮修复进行中'));
  assert.ok(running.note.includes('#1'));
});

test('达到最大修复轮次：仍存在 still_open + reason max_rounds', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  ledger = recordReview(ledger, 2, 'bbb', [A_PARAPHRASE], ['blocker', 'high']).ledger;
  ledger = finalizeLedger(ledger, { status: 'max_rounds', round: 2 });
  const issue = ledger.issues[0];
  assert.equal(issue.status, ISSUE_STATUS.STILL_OPEN);
  assert.equal(issue.reason, 'max_rounds');
  assert.equal(issueNote(issue, 'max_rounds'), '第 2 轮复审再次报告 · 已达最大修复轮次');
  assert.equal(ledger.issues[1].status, ISSUE_STATUS.RESOLVED, '第 1 轮修复后未再报告的非阻塞建议仍按复审规则已解决');
  const summary = summarizeLedger(ledger, { status: 'max_rounds', round: 2, reviewRounds: [1, 2], fixRounds: [1] });
  assert.ok(summary.note.includes('#1'));
  assert.ok(summary.note.includes('仍存在'));
  assert.ok(summary.note.includes('最大修复轮次'));
  assert.deepEqual(summary.chips.map((item) => item.label), ['仍存在', '已解决']);
});

test('取消/中断收口：修复中回到待修复，待复审转为未解决', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  const cancelled = finalizeLedger(ledger, { status: 'cancelled' });
  assert.equal(cancelled.issues[0].status, ISSUE_STATUS.OPEN);
  assert.equal(cancelled.issues[0].reason, 'cancelled');
  assert.equal(issueNote(cancelled.issues[0], 'cancelled'), '审查已取消，尚未修复');
  const pushed = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  const interrupted = finalizeLedger(pushed, { status: 'interrupted' });
  assert.equal(interrupted.issues[0].status, ISSUE_STATUS.UNRESOLVED);
  assert.equal(interrupted.issues[0].reason, 'interrupted');
  assert.equal(issueNote(interrupted.issues[0], 'interrupted'), '流程已中断，尚未复审确认');
});

test('修复未产生改动：回到待修复并说明修复未成功', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = finalizeLedger(ledger, { status: 'blocked', reason: 'fix_failed' });
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.OPEN);
  assert.equal(ledger.issues[0].reason, 'fix_failed');
  assert.equal(issueNote(ledger.issues[0], 'blocked'), '第 1 轮修复未成功，尚未修复');
});

test('已解决的问题在后续复审再次出现：复用编号并累计 reopenCount', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A]).ledger;
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  ledger = recordReview(ledger, 2, 'bbb', [], ['blocker', 'high']).ledger;
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.RESOLVED);
  const reopened = recordReview(ledger, 3, 'ccc', [{ ...A, title: 'Pending acceptance filter hides new submitted work' }], ['blocker', 'high']);
  const issue = reopened.ledger.issues[0];
  assert.equal(reopened.ledger.issues.length, 1);
  assert.equal(issue.id, 'i1');
  assert.equal(issue.no, 1);
  assert.equal(issue.reopenCount, 1);
  assert.equal(issue.resolvedByRound, null);
  assert.equal(issue.status, ISSUE_STATUS.STILL_OPEN);
  assert.equal(issue.occurrences.at(-1).outcome, 'reopened');
  assert.equal(issue.lastReportedRound, 3);
  assert.ok(issue.occurrences.some((item) => item.round === 2 && item.outcome === 'new') === false);
});

test('多轮编号稳定：连续 5 轮改写标题不新增编号', () => {
  let ledger = emptyLedger();
  for (let round = 1; round <= 5; round += 1) {
    const finding = { ...A, line: 12 + round, title: round % 2 ? A.title : A_PARAPHRASE.title };
    const result = recordReview(ledger, round, `sha-${round}`, [finding], ['blocker', 'high']);
    ledger = result.ledger;
    if (round < 5) {
      ledger = beginFix(ledger, round, ['i1']);
      ledger = completeFix(ledger, round, ['i1'], { outcome: 'pushed', commitSha: `sha-${round + 1}` });
    }
  }
  assert.equal(ledger.issues.length, 1);
  assert.equal(ledger.issues[0].id, 'i1');
  assert.equal(ledger.issues[0].occurrences.length, 5);
  assert.deepEqual(ledger.issues[0].fixRounds, [1, 2, 3, 4]);
});

test('decorateRounds 用台账当前状态刷新历史发现', () => {
  let ledger = recordReview(emptyLedger(), 1, 'aaa', [A, B]).ledger;
  const rounds = [{ round: 0, headSha: 'aaa', findings: [{ ...A, id: 'i1', no: 1 }, { ...B, id: 'i2', no: 2 }] }];
  ledger = beginFix(ledger, 1, ['i1']);
  ledger = completeFix(ledger, 1, ['i1'], { outcome: 'pushed', commitSha: 'bbb' });
  const decorated = decorateRounds(ledger.issues, rounds, 'running');
  assert.equal(decorated[0].findings[0].status, 'pending_review');
  assert.equal(decorated[0].findings[0].note, '修复已推送到 bbb，等待第 2 轮复审');
  assert.equal(decorated[0].findings[1].status, 'advisory');
  assert.equal(rounds[0].findings[0].status, undefined, '不修改入参');
});

test('旧快照迁移：通过链路全部已解决', () => {
  const snapshot = {
    status: 'clean',
    pr: { headSha: 'ccc' },
    reviewRounds: [
      { round: 0, headSha: 'aaa', findings: [A, B, C] },
      { round: 1, headSha: 'bbb', findings: [A_PARAPHRASE, C] },
      { round: 2, headSha: 'ccc', findings: [] },
    ],
    fixRounds: [
      { round: 1, findings: [A.title], commitSha: 'bbb', pushed: true },
      { round: 2, findings: [A_PARAPHRASE.title], commitSha: 'ccc', pushed: true },
    ],
  };
  const { ledger, migrated, hadRounds } = buildLedgerFromSnapshot(snapshot);
  assert.equal(migrated, true);
  assert.equal(hadRounds, true);
  assert.equal(ledger.issues.length, 3);
  assert.deepEqual(ledger.issues.map((item) => item.status), ['resolved', 'resolved', 'resolved']);
  assert.deepEqual(ledger.pushedFixRounds, [1, 2]);
  assert.deepEqual(ledger.pushedFixCommits, { 1: 'bbb', 2: 'ccc' });
  const again = buildLedgerFromSnapshot({ ...snapshot, schemaVersion: 2, issues: ledger.issues, nextIssueNo: ledger.nextNo, pushedFixRounds: ledger.pushedFixRounds });
  assert.equal(again.migrated, false);
  assert.deepEqual(again.ledger.pushedFixCommits, ledger.pushedFixCommits);
  assert.deepEqual(again.ledger.issues.map((item) => item.id), ['i1', 'i2', 'i3']);
  const withoutReviewedHead = buildLedgerFromSnapshot({
    ...snapshot,
    reviewRounds: [...snapshot.reviewRounds.slice(0, 2), { round: 2, findings: [] }],
  }).ledger;
  assert.equal(withoutReviewedHead.issues[0].status, ISSUE_STATUS.UNRESOLVED);
});

test('an unrelated review head and a legacy push without a SHA cannot resolve issues', () => {
  const first = recordReview(emptyLedger(), 1, 'aaa', [A, B]);
  const fixing = beginFix(first.ledger, 1, ['i1']);
  const pushed = completeFix(fixing, 1, ['i1'], { commitSha: 'bbb' });
  assert.deepEqual(recordReview(pushed, 2, 'rewritten', []).resolvedIds, []);
  assert.deepEqual(recordReview(pushed, 2, 'bbb', []).resolvedIds, ['i1', 'i2']);
  const { pushedFixCommits, ...legacy } = pushed;
  assert.deepEqual(recordReview(legacy, 2, 'bbb', []).resolvedIds, []);
});

test('旧快照迁移：推送失败/最大轮次/运行中修复', () => {
  const failed = buildLedgerFromSnapshot({
    status: 'push_failed',
    pr: { headSha: 'aaa' },
    reviewRounds: [{ round: 0, headSha: 'aaa', findings: [A, B] }],
    fixRounds: [{ round: 1, findings: [A.title], commitSha: 'deadbeef', pushed: false }],
  }).ledger;
  assert.equal(failed.issues[0].status, 'unresolved');
  assert.equal(failed.issues[0].reason, 'push_failed');
  assert.equal(failed.issues[0].lastFixSha, 'deadbeef');
  const max = buildLedgerFromSnapshot({
    status: 'max_rounds',
    pr: { headSha: 'bbb' },
    reviewRounds: [
      { round: 0, headSha: 'aaa', findings: [A, B] },
      { round: 1, headSha: 'bbb', findings: [A_PARAPHRASE] },
    ],
    fixRounds: [{ round: 1, findings: [A.title], commitSha: 'bbb', pushed: true }],
  }).ledger;
  assert.equal(max.issues[0].status, 'still_open');
  assert.equal(max.issues[0].reason, 'max_rounds');
  assert.equal(max.issues[1].status, 'resolved');
  const running = buildLedgerFromSnapshot({
    status: 'running',
    pr: { headSha: 'aaa' },
    reviewRounds: [{ round: 0, headSha: 'aaa', findings: [A, B] }],
    fixRounds: [{ round: 1, findings: [A.title], pushed: false }],
  }).ledger;
  assert.equal(running.issues[0].status, 'fixing');
  assert.equal(running.issues[1].status, 'advisory');
  const empty = buildLedgerFromSnapshot({ status: 'running', reviewRounds: [] });
  assert.equal(empty.hadRounds, false);
  assert.deepEqual(empty.ledger.issues, []);
});

test('旧快照迁移：issueIds 优先于标题模糊匹配', () => {
  const { ledger } = buildLedgerFromSnapshot({
    status: 'clean',
    pr: { headSha: 'bbb' },
    reviewRounds: [
      { round: 0, headSha: 'aaa', findings: [A, B] },
      { round: 1, headSha: 'bbb', findings: [] },
    ],
    fixRounds: [{ round: 1, issueIds: ['i1'], findings: ['totally different title'], commitSha: 'bbb', pushed: true }],
  });
  assert.equal(ledger.issues[0].status, 'resolved');
  assert.equal(ledger.issues[1].status, 'resolved');
});

test('空台账与无问题摘要', () => {
  const ledger = emptyLedger();
  const summary = summarizeLedger(ledger, { status: 'running', phase: 'fetching', round: 0 });
  assert.deepEqual(summary.chips, []);
  assert.equal(summary.total, 0);
  assert.ok(summary.note.length > 0);
  assert.equal(summarizeLedger(ledger, { status: 'issues_found' }).note, '发现 0 个阻塞问题，未开启自动修复。');
});

test('日志事件：主文案保持中文可读，原始输出只进 technical 并脱敏', () => {
  const job = { logs: [], logEvents: [], logSeq: 0 };
  const handle = createLogEventHandle(job, {
    source: 'fix', round: 1, phase: 'fix', level: 'running',
    text: '正在修复 1 个阻塞问题', detail: '处理：#1 add 返回差值', next: '等待模型返回',
  }, { maxLogEvents: 300, maxTechnicalChars: 6000 });
  assert.equal(job.logEvents.length, 1);
  assert.equal(job.logEvents[0], handle.event, 'handle must point at the stored event object');
  assert.equal(handle.event.level, 'running');
  handle.appendTechnical('\u001b[31merror: boom\u001b[0m\nAuthorization: Bearer sk-1234567890abcdefghijklmnopqrstuv\n');
  assert.ok(handle.event.technical.includes('error: boom'));
  assert.ok(!handle.event.technical.includes('\u001b['), 'ANSI escapes are stripped from technical');
  assert.ok(!/sk-1234567890abcdefghijklmnopqrstuv/.test(handle.event.technical), 'secrets are redacted from technical');
  handle.finish({ level: 'success', text: '已修复阻塞问题 #1', next: '提交修复并推送' });
  assert.equal(job.logEvents.length, 1, 'finishing updates in place, never appends a duplicate');
  assert.equal(job.logEvents[0].level, 'success');
  assert.equal(job.logEvents[0].text, '已修复阻塞问题 #1');
  assert.equal(job.logEvents[0].next, '提交修复并推送');
  assert.equal(job.logs.length, 1, 'legacy logs mirror is updated in place');
  assert.match(job.logs[0], /已修复阻塞问题 #1$/);
  assert.ok(!job.logs[0].includes('error: boom'), 'raw output never enters the readable logs mirror');
  assert.ok(!/sk-1234567890/.test(JSON.stringify(job)));
});

test('日志保留策略：按 seq 排序，超限保留首尾/进行中/error，技术输出只留尾部', () => {
  const events = [
    { id: 'ev_2', seq: 2, at: '2026-12-21T00:00:02.000Z', source: 'review', round: 1, level: 'info', text: 'b' },
    { id: 'ev_1', seq: 1, at: '2026-12-21T23:59:58.000Z', source: 'review', round: 1, level: 'success', text: 'a' },
    { id: 'ev_4', seq: 4, at: '2026-12-21T00:00:04.000Z', source: 'fix', round: 1, level: 'running', text: 'd' },
    { id: 'ev_3', seq: 3, at: '2026-12-21T00:00:03.000Z', source: 'review', round: 1, level: 'info', text: 'c' },
  ];
  const sorted = sortLogEvents(events);
  assert.deepEqual(sorted.map((event) => event.id), ['ev_1', 'ev_2', 'ev_3', 'ev_4']);
  assert.equal(sorted[0], events[1], 'sorting keeps object references so running handles still update the stored events');
  assert.deepEqual(events.map((event) => event.id), ['ev_2', 'ev_1', 'ev_4', 'ev_3'], 'the input array order is not mutated');

  const job = { logs: [], logEvents: [], logSeq: 0 };
  const options = { maxLogEvents: 20, maxTechnicalChars: 6000 };
  for (let index = 1; index <= 10; index += 1) {
    createLogEventHandle(job, {
      source: index === 7 ? 'fix' : 'review', round: index === 7 ? 1 : null, phase: 'lifecycle',
      level: index === 7 ? 'error' : (index === 4 ? 'running' : 'info'), text: `事件 ${index}`,
    }, options).finish({});
  }
  const pruned = pruneLogEvents(job.logEvents, { ...options, maxEvents: 5 });
  const kept = pruned.map((event) => event.id);
  assert.equal(kept.length, 5);
  assert.ok(kept.includes('ev_1'), 'first event of the review group is kept');
  assert.ok(kept.includes('ev_10'), 'latest event is kept');
  assert.ok(kept.includes('ev_4'), 'running event is kept');
  assert.ok(kept.includes('ev_7'), 'error event is kept');
  assert.ok(!kept.includes('ev_2'), 'oldest non-protected event is dropped first');
  assert.deepEqual(kept, [...kept].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))), 'kept events stay in seq order');

  const long = { id: 'ev_9', seq: 9, technical: `${'x'.repeat(200)}TAIL` };
  applyTechnicalTail(long, 64);
  assert.equal(long.technicalTruncated, true);
  assert.ok(long.technical.startsWith('…（前面已省略）\n'));
  assert.ok(long.technical.endsWith('TAIL'));
  assert.equal(long.technical.length, 64);

  const a = { id: 'ev_a', seq: 1, at: '2026-12-21T00:00:01.000Z', source: 'review', round: 1, level: 'info', text: 'a', technical: 'A'.repeat(700) };
  const b = { id: 'ev_b', seq: 2, at: '2026-12-21T00:00:02.000Z', source: 'review', round: 1, level: 'info', text: 'b', technical: 'B'.repeat(700) };
  const total = pruneLogEvents([a, b], { maxEvents: 20, maxTechnicalChars: 1000, maxTotalTechnicalBytes: 1024 });
  assert.equal(total.length, 2, 'events are never dropped when only the technical budget is exceeded');
  assert.equal(total[0].technical, '');
  assert.equal(total[0].technicalCleared, true);
  assert.ok(total[1].technical.startsWith('B'));
  assert.equal(total[1].technicalCleared, undefined);
});

test('日志分组：按来源与轮次分组并按首事件 seq 排序，标题使用中文轮次标签', () => {
  const job = { logs: [], logEvents: [], logSeq: 0 };
  const options = { maxLogEvents: 50, maxTechnicalChars: 6000 };
  createLogEventHandle(job, { source: 'review', round: 1, phase: 'model', level: 'info', text: '开始第 1 轮审查', at: '2026-12-21T00:00:01.000Z' }, options).finish({});
  createLogEventHandle(job, { source: 'review', round: 1, phase: 'finalize', level: 'warning', text: '发现阻塞问题', at: '2026-12-21T00:00:02.000Z' }, options).finish({});
  createLogEventHandle(job, { source: 'fix', round: 1, phase: 'fix', level: 'success', text: '已修复阻塞问题 #1', at: '2026-12-21T00:00:03.000Z' }, options).finish({});
  createLogEventHandle(job, { source: 'review', round: 2, phase: 'finalize', level: 'success', text: '复审通过', at: '2026-12-21T00:00:04.000Z' }, options).finish({});
  createLogEventHandle(job, { source: 'checkfix', round: 2, phase: 'ci', level: 'success', text: '检查修复通过', at: '2026-12-21T00:00:05.000Z' }, options).finish({});
  createLogEventHandle(job, { source: 'review', round: null, phase: 'comment', level: 'info', text: '审查说明已发布到 PR 评论区', at: '2026-12-21T00:00:06.000Z' }, options).finish({});
  const groups = groupLogEvents(job.logEvents);
  assert.deepEqual(groups.map((group) => group.title), [
    '第 1 轮 · 代码审查', '第 1 轮 · 自动修复', '第 2 轮 · 代码审查', '检查修复 · 第 2 轮', '审查说明发布',
  ]);
  assert.deepEqual(groups.map((group) => group.events.length), [2, 1, 1, 1, 1]);
  assert.equal(groups[0].firstSeq, 1);
  assert.equal(groups[0].running, false);
  const runningJob = { logs: [], logEvents: [], logSeq: 0 };
  createLogEventHandle(runningJob, { source: 'fix', round: 1, phase: 'fix', level: 'running', text: '正在修复 1 个阻塞问题' }, options);
  assert.equal(groupLogEvents(runningJob.logEvents)[0].running, true);
});

test('手动定向修复：推送后记录提交映射，仅该提交的复审未再报告才结案', () => {
  let ledger = recordReview(emptyLedger(), 1, 'sha-a', [A, B], new Set(['high'])).ledger;
  const advisory = ledger.issues.find((issue) => issue.no === 2);
  ledger = beginManualAdvisoryFix(ledger, 2, advisory.id);
  ledger = completeManualAdvisoryFix(ledger, 2, advisory.id, { outcome: 'pushed', commitSha: 'sha-b' });
  assert.equal(ledger.pushedFixCommits[2], 'sha-b');
  assert.equal(ledger.issues.find((issue) => issue.id === advisory.id).status, ISSUE_STATUS.PENDING_REVIEW);

  // 推送后的新提交复审未再报告建议 → 结案。
  const resolved = recordReview(ledger, 3, 'sha-b', [A], new Set(['high'])).ledger;
  const closed = resolved.issues.find((issue) => issue.id === advisory.id);
  assert.equal(closed.status, ISSUE_STATUS.RESOLVED);
  assert.equal(closed.resolvedByRound, 3);

  // 复审仍报告 → 回到 advisory；同一提交重复审查（没有新的修复推送）不能结案。
  const still = recordReview(ledger, 3, 'sha-b', [A, B], new Set(['high'])).ledger;
  assert.equal(still.issues.find((issue) => issue.id === advisory.id).status, ISSUE_STATUS.ADVISORY);
  const repeated = recordReview(still, 4, 'sha-b', [A], new Set(['high'])).ledger;
  assert.equal(repeated.issues.find((issue) => issue.id === advisory.id).status, ISSUE_STATUS.ADVISORY);

  // 已推送但复审未完成 / 推送后取消：仍保留提交映射，供后续重新审查识别。
  for (const outcome of ['review_failed', 'cancelled']) {
    let next = beginManualAdvisoryFix(recordReview(emptyLedger(), 1, 'sha-a', [B], new Set(['high'])).ledger, 2, 'i1');
    next = completeManualAdvisoryFix(next, 2, 'i1', { outcome, commitSha: 'sha-r' });
    assert.equal(next.pushedFixCommits[2], 'sha-r');
    assert.equal(next.issues.find((issue) => issue.id === 'i1').status, ISSUE_STATUS.ADVISORY);
  }
});

test('手动修复全部建议：候选按编号升序，数组形式一次推进多条建议', () => {
  const initial = recordReview(emptyLedger(), 1, 'sha-a', [A, B, C], new Set(['high'])).ledger;
  const candidates = manualAdvisoryCandidates(initial);
  assert.deepEqual(candidates.map((item) => item.no), [2, 3]);
  const ids = candidates.map((item) => item.id);

  const begun = beginManualAdvisoryFix(initial, 2, ids);
  for (const id of ids) {
    const issue = begun.issues.find((item) => item.id === id);
    assert.equal(issue.status, ISSUE_STATUS.FIXING);
    assert.equal(issue.manualFixAttempts, 1);
    assert.deepEqual(issue.manualFixRounds, [2]);
  }
  assert.deepEqual(manualAdvisoryCandidates(begun), [], 'fixing issues are no longer fixable candidates');

  const pushed = completeManualAdvisoryFix(begun, 2, ids, { outcome: 'pushed', commitSha: 'sha-batch' });
  assert.equal(pushed.pushedFixCommits[2], 'sha-batch');
  for (const id of ids) {
    assert.equal(pushed.issues.find((item) => item.id === id).status, ISSUE_STATUS.PENDING_REVIEW);
  }

  // 复审只报告其中一条 → 已解决的一条结案，未解决的一条回到 advisory 可继续修复。
  const still = recordReview(pushed, 3, 'sha-batch', [A, C], new Set(['high'])).ledger;
  assert.deepEqual(manualAdvisoryCandidates(still).map((item) => item.no), [3]);
  assert.equal(still.issues.find((item) => item.no === 2).status, ISSUE_STATUS.RESOLVED);
});

test('target file missing marks advisory stale and excludes it from manual fix', () => {
  const ledger = {
    version: 2,
    nextNo: 3,
    issues: [
      { id: 'a1', no: 1, title: 'missing path', file: 'src\\review-service.js', severity: 'medium', status: ISSUE_STATUS.ADVISORY, lastReportedRound: 1 },
      { id: 'a2', no: 2, title: 'existing path', file: 'review-service.js', severity: 'medium', status: ISSUE_STATUS.ADVISORY, lastReportedRound: 1 },
      { id: 'a3', no: 3, title: 'no file', severity: 'medium', status: ISSUE_STATUS.ADVISORY, lastReportedRound: 1 },
      { id: 'a4', no: 4, title: 'blocker', file: 'src/gone.js', severity: 'high', status: ISSUE_STATUS.OPEN, lastReportedRound: 1 },
    ],
    pushedFixRounds: [],
    pushedFixCommits: {},
  };
  const updated = markStaleIssuesByExistingFiles(ledger, new Set(['review-service.js']));
  assert.equal(updated.issues[0].status, ISSUE_STATUS.STALE);
  assert.equal(updated.issues[0].staleReason, 'file_missing');
  assert.match(issueNote(updated.issues[0]), /目标文件不存在/);
  assert.equal(updated.issues[1].status, ISSUE_STATUS.ADVISORY);
  assert.equal(updated.issues[2].status, ISSUE_STATUS.ADVISORY, 'findings without a file field are not judged');
  assert.equal(updated.issues[3].status, ISSUE_STATUS.OPEN, 'blocking findings are not touched');
  assert.equal(ledger.issues[0].status, ISSUE_STATUS.ADVISORY, 'pure function does not mutate input');
  assert.deepEqual(manualAdvisoryCandidates(updated).map((item) => item.no), [2, 3]);
  assert.equal(canManualAdvisoryFix(updated, 1), false);
  assert.equal(canManualAdvisoryFix(updated, 2), true);
});

console.log(`\nreview-ledger: ${passed} passed`);
