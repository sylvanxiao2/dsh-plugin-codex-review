import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// 从统一原型入口 docs/原型.html 提取 proto-rounds 模板内文（剥离模板首尾各 1 个换行；
// 历史独立源文件已清理；提取内容与当前统一模板一致）。
function readRoundsPrototype() {
  const unified = fs.readFileSync(new URL('../docs/原型.html', import.meta.url), 'utf8');
  const openTag = '<template id="proto-rounds">';
  const start = unified.indexOf(openTag);
  const end = unified.indexOf('</template>', start + openTag.length);
  assert.ok(start >= 0 && end > start, 'proto-rounds template not found in docs/原型.html');
  const inner = unified.slice(start + openTag.length, end);
  assert.ok(inner.startsWith('\n') && inner.endsWith('\n'), 'proto-rounds template must be wrapped by newlines');
  return inner.slice(1, -1);
}

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log('ok - ' + name);
  } catch (error) {
    failures += 1;
    console.error('not ok - ' + name);
    console.error(error);
  }
}
process.on('beforeExit', () => { if (failures) process.exitCode = 1; });

const dockStart = source.indexOf('function createPrDock(');
const dockEnd = source.indexOf('return {', dockStart);
const dockSource = dockStart >= 0 && dockEnd > dockStart ? source.slice(dockStart, dockEnd) : '';

test('dock only follows a PR when the forge review detail page is mounted', () => {
  assert.ok(dockSource.length > 0, 'createPrDock not found');
  assert.match(dockSource, /querySelector\('\[data-forge-review-detail\]'\)/);
  assert.match(dockSource, /rail = detailRoot\.querySelector\('aside\[id\]'\) \|\| detailRoot\.querySelector\('aside'\)/);
  assert.match(dockSource, /if \(rail\) next = detectCurrentPrUrl\(\) \|\| ''/);
});

test('dock renders the dedicated prototype panel instead of the legacy settings overlay', () => {
  assert.match(dockSource, /h\(DockPanel, \{ prUrl \}\)/);
  assert.doesNotMatch(dockSource, /h\(PrPanel/);
  assert.match(source, /DockPanel: CodexReviewDockPanel/);
  assert.match(source, /const \{ Overlay: PrOverlay, Panel: PrPanel, DockPanel \} = createPrOverlay\(ctx\)/);
  assert.match(source, /createPrDock\(ctx, DockPanel\)/);
});

test('dock panel follows the prototype structure and uses real snapshot data', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  assert.ok(panelStart > 0 && panelEnd > panelStart, 'CodexReviewDockPanel not found');
  const panel = source.slice(panelStart, panelEnd);
  for (const text of ['当前 PR：', '等待', '检查中', '修复中', '完成', '审查问题', '项待修复', '重新审查', '刷新状态', '轮次与日志']) {
    assert.ok(panel.includes(text), 'missing prototype text: ' + text);
  }
  assert.match(panel, /snapshot\.findings/);
  assert.match(panel, /snapshot\.blockingFindings/);
  assert.match(panel, /snapshot\.reviewRounds/);
  assert.match(panel, /snapshot\.logs/);
  assert.match(panel, /prApi\('state', prUrl/);
  assert.match(panel, /prApi\('auto', prUrl/);
  assert.match(panel, /prApi\('start', prUrl/);
  assert.doesNotMatch(panel, /prototype-faithful|mock|示例数据/);
});

test('dock probes for a new PR head while open so terminal snapshots do not hide new commits', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const probeForNewHead = async \(force = false\) => \{/);
  assert.match(panel, /\['clean', 'issues_found', 'max_rounds', 'cancelled', 'blocked', 'interrupted'\]\.includes\(result\.status\)/);
  assert.match(panel, /const refreshed = await probeForNewHead\(false\)/);
  assert.match(panel, /window\.addEventListener\('focus', onWindowFocus\)/);
  assert.match(panel, /let result = autoProbeRef\.current \? await autoProbeRef\.current\(true\) : null/);
  assert.match(panel, /return await prApi\('auto', prUrl, selection, \{/);
});

test('dock separates code review and logs into two tabs with independent scrolling', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const \[activeTab, setActiveTab\] = useState\('review'\)/);
  assert.match(panel, /'data-codex-review-tab': key/);
  assert.match(panel, /tabButton\('review', '代码审查'\)/);
  assert.match(panel, /tabButton\('logs', '轮次与日志', logCount\)/);
  assert.match(panel, /if \(settingsOpen\) pane = settingsPane;\s*else if \(activeTab === 'logs'\) pane = logsPane;/);
  assert.match(panel, /ref: logRef, role: 'log', 'data-codex-review-log': 'true'/);
  assert.match(panel, /flex: '1 1 auto', minHeight: 0, overflowY: 'auto',\s*fontFamily:/);
  assert.doesNotMatch(panel, /maxHeight: 190/);
  assert.match(panel, /\}, \[logCount, prUrl, activeTab\]\);/);
  assert.match(panel, /setActiveTab\('review'\);\s*setSettingsOpen\(false\);/);
  assert.match(panel, /'data-codex-review-scroll': 'true'/);
  assert.match(panel, /marginTop: 14/);
});

test('dock keeps the check-fix card only in the rounds-and-logs pane', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  assert.ok(panelStart > 0 && panelEnd > panelStart, 'CodexReviewDockPanel not found');
  const panel = source.slice(panelStart, panelEnd);
  const reviewStart = panel.indexOf('const reviewPane = h(');
  const logsStart = panel.indexOf("const logsPane = h('div', {");
  const settingsStart = panel.indexOf('const settingsPane = h(');
  assert.ok(reviewStart > 0 && logsStart > reviewStart && settingsStart > logsStart, 'pane boundaries not found');
  const reviewPane = panel.slice(reviewStart, logsStart);
  const logsPane = panel.slice(logsStart, settingsStart);
  assert.match(logsPane, /'aria-label': '轮次与日志'/);
  assert.match(logsPane, /\n\s+checkFixCard,/);
  assert.match(logsPane, /'data-codex-review-check-fix-actions': 'true'/);
  assert.doesNotMatch(reviewPane, /\n\s+checkFixCard,/);
  assert.match(reviewPane, /检查修复卡片与开始\/暂停\/继续\/终止操作只归入「轮次与日志」分区/);
  assert.match(reviewPane, /key: 'restart', type: 'button'/);
  assert.match(reviewPane, /key: 'refresh', type: 'button'/);
});

test('dock shows fix errors and notices above every tab', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  assert.ok(panelStart > 0 && panelEnd > panelStart, 'CodexReviewDockPanel not found');
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const \[actionNotice, setActionNotice\] = useState\(''\)/);
  assert.match(panel, /setActionNotice\(''\)/);
  assert.match(panel, /setActionNotice\('修复请求已提交，模型正在处理；可切到「轮次与日志」查看进度。'\)/);
  const returnStart = panel.indexOf("return h('div', {\n          'data-codex-review-panel': 'true'");
  const bannerIdx = panel.indexOf("'data-codex-review-status-banner'", returnStart);
  const paneIdx = panel.indexOf('          pane,\n', returnStart);
  assert.ok(returnStart > 0 && bannerIdx > returnStart && bannerIdx < paneIdx, 'status banner must render before the active pane');
  const logsStart = panel.indexOf("const logsPane = h('div', {");
  const settingsStart = panel.indexOf('const settingsPane = h(');
  const logsPane = panel.slice(logsStart, settingsStart);
  assert.doesNotMatch(logsPane, /snapshot && snapshot\.error \? h\('div'/);
});

test('dock marks stale advisory issues expired and hides targeted fix buttons', () => {
  const statusStart = source.indexOf('const DOCK_ISSUE_STATUS = {');
  const statusEnd = source.indexOf('const DOCK_LEVEL = {', statusStart);
  const statusMap = source.slice(statusStart, statusEnd);
  assert.match(statusMap, /stale: \{ label: '已过期', tone: 'amber', icon: '⚠' \}/);
  assert.match(statusMap, /'advisory', 'stale'\]/);
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /'data-codex-review-issue-stale': statusKey === 'stale' \? 'true' : 'false'/);
  assert.match(panel, /const canManualFix = snapshot\?\.readOnly !== true && item\.canFix === true && statusKey === 'advisory'/);
  assert.match(panel, /item\.status === 'advisory' && latestAdvisoryRound > 0/);
});

test('dock renders every review/fix round as a readable ledger timeline', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /'data-codex-review-ledger': 'true'/);
  assert.match(panel, /'data-codex-review-summary': 'true'/);
  assert.match(panel, /'data-codex-review-card': 'review'/);
  assert.match(panel, /'data-codex-review-card': 'fix'/);
  assert.match(panel, /'data-codex-review-chip': chip\.status/);
  assert.match(panel, /'data-issue-status': statusKey/);
  assert.match(panel, /'data-fix-outcome': outcome/);
  assert.match(panel, /'data-codex-review-fix-failure': outcome/);
  assert.match(panel, /'data-codex-review-fix-steps': 'true'/);
  assert.match(panel, /setCollapsedRounds\(\(prev\) => \(\{ \.\.\.prev, \[key\]: !prev\[key\] \}\)\)/);
  assert.match(panel, /dockFindingIsBlocking/);
  assert.match(panel, /DOCK_ISSUE_STATUS_ORDER/);
  assert.doesNotMatch(panel, /fix\.summary/, 'fix cards must not dump the raw model summary');
});

test('dock sorts the ledger timeline descending by default and can switch to ascending', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const \[timelineOrder, setTimelineOrder\] = useState\('desc'\)/);
  assert.match(panel, /const timelineChronological = \[\]/);
  assert.match(panel, /reviewEntries\.filter\(\(item\) => item\.displayRound === n\)\.forEach\(\(item\) => timelineChronological\.push\(\{ kind: 'review'/);
  assert.match(panel, /fixEntries\.filter\(\(item\) => item\.round === n\)\.forEach\(\(item\) => timelineChronological\.push\(\{ kind: 'fix'/);
  assert.match(panel, /const timeline = dockOrderTimeline\(timelineChronological, timelineOrder\)/);
  assert.match(panel, /'data-codex-review-sort-group': 'true'/);
  assert.match(panel, /\['desc', '倒序'\], \['asc', '正序'\]/);
  assert.match(panel, /'data-codex-review-sort': order/);
  assert.match(panel, /'aria-pressed': timelineOrder === order/);
  assert.match(panel, /setTimelineOrder\(order\)/);
  assert.match(panel, /title: order === 'desc' \? '最新轮次在前' : '最早轮次在前'/);
  const helperStart = source.indexOf('function dockOrderTimeline(');
  const helperEnd = source.indexOf('function CodexReviewDockPanel(', helperStart);
  assert.ok(helperStart > 0 && helperEnd > helperStart, 'dockOrderTimeline not found');
  const dockOrderTimeline = new Function(source.slice(helperStart, helperEnd) + '\nreturn dockOrderTimeline;')();
  const chronological = [
    { kind: 'review', round: 1 }, { kind: 'fix', round: 1 },
    { kind: 'review', round: 2 }, { kind: 'fix', round: 2 },
    { kind: 'review', round: 3 },
  ];
  const frozen = JSON.stringify(chronological);
  const keys = (list) => list.map((item) => `${item.kind}${item.round}`);
  assert.deepEqual(keys(dockOrderTimeline(chronological, 'desc')), ['review3', 'fix2', 'review2', 'fix1', 'review1']);
  assert.deepEqual(keys(dockOrderTimeline(chronological, undefined)), ['review3', 'fix2', 'review2', 'fix1', 'review1']);
  assert.deepEqual(keys(dockOrderTimeline(chronological, 'asc')), ['review1', 'fix1', 'review2', 'fix2', 'review3']);
  assert.equal(JSON.stringify(chronological), frozen, 'ordering must not mutate the source timeline');
  assert.deepEqual(dockOrderTimeline(null, 'desc'), []);
});

test('dock renders structured logs with key/technical modes and per-event details', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const \[logMode, setLogMode\] = useState\('key'\)/);
  assert.match(panel, /'data-codex-review-log-mode': mode/);
  assert.match(panel, /\['key', '关键事件'\], \['technical', '含技术输出'\]/);
  assert.match(panel, /'data-codex-review-log-group': group\.key/);
  assert.match(panel, /'data-codex-review-log-event': ev\.id \|\| key/);
  assert.match(panel, /ev\.text \|\| ev\.title/);
  assert.match(panel, /dockClock\(ev\.at \|\| ev\.time\)/);
  assert.match(panel, /'data-codex-review-log-technical-toggle': ev\.id \|\| key/);
  assert.match(panel, /'data-codex-review-log-technical': 'true'/);
  assert.match(panel, /'data-codex-review-log-jump': 'true'/);
  assert.match(panel, /'data-codex-review-log-legacy': 'true'/);
  assert.match(panel, /历史记录（旧格式）/);
  assert.match(panel, /const logGroups = dockLogGroups\(logEvents\)/);
  assert.match(panel, /const logCount = logEvents\.length > 0 \? logEvents\.length : logs\.length/);
  assert.match(panel, /onScroll: onLogScroll/);
  assert.match(panel, /followRef\.current/);
});

test('dock exposes finding descriptions in a native disclosure', () => {
  const start = source.indexOf('const renderIssueRow = ');
  const end = source.indexOf('const renderReviewCard = ', start);
  assert.ok(start >= 0 && end > start, 'finding renderer not found');
  assert.match(source.slice(start, end), /item\.description \? h\('details',[\s\S]*?h\('summary',[\s\S]*?String\(item\.description\)/);
});

test('dock keeps review model settings reachable from the auto-review panel', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  for (const text of ['模型设置', '审查模型设置（只影响代码审查）']) {
    assert.ok(panel.includes(text), 'missing settings entry: ' + text);
  }
  assert.match(panel, /setSettingsOpen\(\(open\) => !open\)/);
  assert.match(panel, /'data-codex-review-settings': 'true'/);
  assert.match(panel, /h\(ModelSettings, \{\s*config: reviewConfig,\s*options: modelOptions,\s*saving: configSaving,\s*error: configError,/);
  assert.match(panel, /onSave: saveReviewConfig/);
  assert.match(panel, /const saved = await reviewConfigApi\(next\)/);
  assert.match(panel, /Promise\.all\(\[\s*reviewConfigApi\(\{\}\),\s*loadReviewModelOptions\(ctx, sessionId\),/);
  assert.match(panel, /审查设置已保存：自动修复最多 \$\{saved\.maxRounds\} 轮，下次审查即生效。/);
  assert.match(panel, /setSettingsOpen\(false\)/);
});

test('dock exposes pause, resume and stop controls driven by the real PR snapshot', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(source, /paused: \{ label: '已暂停'/);
  assert.match(panel, /const \[actionBusy, setActionBusy\] = useState\(''\)/);
  assert.match(panel, /const controlReview = async \(action\) => \{/);
  assert.match(panel, /const result = await prApi\(action, prUrl\)/);
  assert.match(panel, /window\.confirm\('终止本次审查？/);
  assert.match(panel, /controlReview\('pause'\)/);
  assert.match(panel, /controlReview\('resume'\)/);
  assert.match(panel, /controlReview\('cancel'\)/);
  assert.match(panel, /if \(running\) \{\s*const pauseDisabled = actionDisabled \|\| pausing;/);
  assert.match(panel, /else if \(pausedStatus\) \{\s*buttons\.push\(resumeButton\(\)\);\s*buttons\.push\(stopButton\(\)\);/);
  assert.match(panel, /else if \(status === 'interrupted'\) \{\s*buttons\.push\(resumeButton\(\)\);/);
  assert.match(panel, /pausing \? '正在暂停…' : '暂停审查'/);
  assert.match(panel, /actionBusy === 'resume' \? '正在继续…' : '继续审查'/);
  assert.match(panel, /actionBusy === 'cancel' \? '正在终止…' : '终止审查'/);
  assert.match(panel, /data-codex-review-resume-note/);
  assert.match(panel, /setActionBusy\(''\)/);
  assert.match(panel, /if \(resumableStatus\) \{\s*if \(index === 0\) return 'done';\s*if \(index === 3\) return 'idle';/);
});

test('dock offers one-click fix blocking for any pending blocking work regardless of budget', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /controlReview\('fix-blocking'\)/);
  assert.match(panel, /const pendingBlocking = ledgerIssues\.filter\(\(issue\) => issue && \(issue\.status === 'open' \|\| issue\.status === 'still_open'\)\);/);
  assert.match(panel, /const canFixBlocking = Boolean\(snapshot\) && snapshot\.readOnly !== true && !canRetryPush && pendingBlocking\.length > 0;/);
  assert.match(panel, /if \(canFixBlocking\) \{/);
  assert.match(panel, /key: 'fix-blocking', type: 'button'/);
  assert.match(panel, /沿用最新一轮审查结论，一次修复全部 \$\{pendingBlocking\.length\} 个未解决的阻塞问题/);
  assert.match(panel, /不追加预算、不新建任务、不受轮次上限约束/);
  assert.match(panel, /actionBusy === 'fix-blocking' \? '正在修复…' : '修复问题'/);
  assert.match(panel, /'data-codex-review-action': 'fix-blocking'/);
  assert.match(panel, /style: Object\.assign\(actionStyle\('primary', actionDisabled\), \{ flexBasis: '100%' \}\)/);
  assert.match(panel, /flexWrap: 'wrap'/);
  assert.match(panel, /canRetryPush \|\| canFixBlocking \? 'secondary' : 'primary'/);
  // 旧版「继续修复 / 追加预算 / 重试修复」按钮逻辑必须彻底移除。
  assert.doesNotMatch(panel, /controlReview\('continue'\)/);
  assert.doesNotMatch(panel, /canContinueFix/);
  assert.doesNotMatch(panel, /retryingFailedFix|continueAdd|continueBudgetExhausted|continuePending/);
  assert.doesNotMatch(panel, /'data-codex-review-action': 'continue'/);
  // 「修复问题」只出现在终态 else 分支；运行/暂停/中断分支不得出现该按钮。
  const elseStart = panel.indexOf("} else {\n              // 修复已提交但推送失败");
  const footerStart = panel.indexOf("return h('div', {\n              style: { flex: 'none', display: 'flex', flexWrap: 'wrap'", elseStart);
  assert.ok(elseStart > 0 && footerStart > elseStart, 'fix blocking branch not found');
  assert.equal(panel.slice(0, elseStart).includes("'data-codex-review-action': 'fix-blocking'"), false);
});

test('canFixBlocking expression is executable with real null/empty values', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  const expr = "const pendingBlocking = ledgerIssues.filter((issue) => issue && (issue.status === 'open' || issue.status === 'still_open')); const canFixBlocking = Boolean(snapshot) && snapshot.readOnly !== true && !canRetryPush && pendingBlocking.length > 0; return { pendingBlocking, canFixBlocking };";
  const evaluate = new Function('snapshot', 'ledgerIssues', 'canRetryPush', expr);
  const open = { no: 34, status: 'still_open', severity: 'high' };
  assert.equal(evaluate({ readOnly: false }, [open], false).canFixBlocking, true, 'unresolved blocking issue must enable fix');
  assert.equal(evaluate(null, [open], false).canFixBlocking, false, 'missing snapshot must not throw or enable fix');
  assert.equal(evaluate({ readOnly: true }, [open], false).canFixBlocking, false, 'read-only snapshot must not offer fix');
  assert.equal(evaluate({ readOnly: false }, [open], true).canFixBlocking, false, 'retry-push takes precedence over fix blocking');
  assert.equal(evaluate({ readOnly: false }, [{ no: 1, status: 'resolved' }], false).canFixBlocking, false, 'resolved issues must not enable fix');
  assert.equal(evaluate({ readOnly: false }, [], false).canFixBlocking, false, 'empty ledger must not enable fix');
});

test('dock offers retry push for push_failed snapshots with a preserved local fix commit', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /controlReview\('retry-push'\)/);
  assert.match(panel, /status === 'push_failed' \|\| \(status === 'clean' && manualAdvisoryPushCheckpoint\)/);
  assert.match(panel, /const manualAdvisoryPushCheckpoint = Boolean\(lastFix && lastFix\.mode === 'manual_advisory'/);
  assert.match(panel, /lastFix\.status === 'push_failed' && lastFix\.pushed === false && Boolean\(lastFix\.commitSha\)/);
  assert.match(panel, /'data-codex-review-action': 'retry-push'/);
  assert.match(panel, /actionBusy === 'retry-push' \? '正在重新推送…' : '重新推送'/);
  assert.match(panel, /snapshot\.retryingPush === true\s*\? \{ tone: 'blue', label: '重新推送中'/);
  assert.match(panel, /const retryingThisFix = outcome === 'push_failed' && status === 'running'/);
  assert.match(panel, /label = '重新推送中'/);
  assert.match(panel, /if \(!retryingThisFix && \(outcome === 'push_failed' \|\| outcome === 'failed' \|\| outcome === 'fix_failed'\)\)/);
  assert.match(panel, /点击「重新推送」重试；本地提交会保留/);
  // 重新推送入口只在 else 分支（终态操作区），运行/暂停/中断分支不得出现。
  const elseStart = panel.indexOf("} else {\n              // 修复已提交但推送失败");
  const footerStart = panel.indexOf("return h('div', {\n              style: { flex: 'none', display: 'flex', flexWrap: 'wrap'", elseStart);
  assert.ok(elseStart > 0 && footerStart > elseStart, 'retry push branch not found');
  assert.equal(panel.slice(0, elseStart).includes("'data-codex-review-action': 'retry-push'"), false);
});

test('dock offers retry push for manual advisory push failure while the review stays clean', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  const exprStart = panel.indexOf('const lastFix = fixRounds.length ? fixRounds[fixRounds.length - 1] : null;', panel.indexOf("} else {\n              // 修复已提交但推送失败"));
  const exprEnd = panel.indexOf('if (canRetryPush) {', exprStart);
  assert.ok(exprStart > 0 && exprEnd > exprStart, 'canRetryPush expression not found');
  const evaluate = new Function('status', 'snapshot', 'fixRounds', `${panel.slice(exprStart, exprEnd)}\nreturn canRetryPush;`);
  const fix = { mode: 'manual_advisory', status: 'push_failed', pushed: false, commitSha: 'c7e13ce0e81d84170bf73849cb6fba8abb837655', targetIssueNo: 1 };
  const base = { autoFix: true, readOnly: false };
  assert.equal(evaluate('clean', base, [fix]), true, 'manual advisory push_failed on a clean review must offer retry push');
  assert.equal(evaluate('clean', { autoFix: false, readOnly: false }, [fix]), true, 'manual advisory retry does not require autoFix');
  assert.ok(!evaluate('clean', base, []), 'clean review without a checkpoint must not offer retry push');
  assert.ok(!evaluate('clean', { autoFix: true, readOnly: true }, [fix]), 'read-only review must not offer retry push');
  assert.ok(!evaluate('clean', base, [{ ...fix, commitSha: null }]), 'missing local commit must not offer retry push');
  assert.equal(evaluate('push_failed', base, [{ ...fix, mode: undefined }]), true, 'automatic fix push_failed keeps its retry button');
  assert.ok(!evaluate('clean', base, [{ ...fix, status: 'fix_failed' }]), 'failed manual fix without commit must not offer retry push');
});

test('dock explains why the failed fix card stopped and points to one-click fix blocking', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  // 失败轮次统一由「修复问题」按钮兜底，不再有单独的「重试修复」按钮。
  assert.match(panel, /const canFixBlocking = Boolean\(snapshot\) && snapshot\.readOnly !== true && !canRetryPush && pendingBlocking\.length > 0;/);
  assert.doesNotMatch(panel, /retryingFailedFix|canContinueFix|continueAdd/);
  // 失败卡片按原因区分超时、报错和“确实没有改动”，不再一律说未产生改动。
  assert.match(panel, /const failedTimedOut = failedRaw\.includes\('超时'\);/);
  assert.match(panel, /const failedNoChange = !failedRaw \|\| \/未产生任何文件改动\|没有产生可用的文件改动\|未产生可提交的改动\/\.test\(failedRaw\);/);
  assert.match(panel, /const failedThisFix = failedOutcome && !manualFix && status === 'blocked' && lastFixRound\s*&& Number\(fix\.round\) === Number\(lastFixRound\.round\) && lastFixRound\.pushed !== true;/);
  assert.match(panel, /'本轮修复超时，尚未提交或推送'/);
  assert.match(panel, /'本轮修复失败，尚未提交或推送'/);
  assert.ok(panel.includes("'本轮修复未产生可提交的改动'"));
  assert.match(panel, /'本轮修复超时终止，尚未提交或推送；阻塞问题仍未解决。'/);
  assert.match(panel, /'本轮修复失败，尚未提交或推送；阻塞问题仍未解决，流程已停止。'/);
  assert.match(panel, /可点击「修复问题」重新执行本轮修复（沿用当前审查结论，不重新审查、不追加预算）/);
  assert.match(panel, /if \(fix\.engine === 'dsh' && !manualFix\) tags\.push\(dockTag\('DSH 模型修复', 'blue'\)\);/);
});

test('prototype demonstrates one-click fix blocking in the same task with preserved rounds', () => {
  const prototype = readRoundsPrototype();
  assert.match(prototype, /label:'修复问题',cls:'primary wide',action:'fix-blocking'/);
  assert.match(prototype, /if \(t\.dataset\.action === 'fix-blocking'\) \{\s*state\.cur = 'continued';/);
  assert.match(prototype, /DATA\.continued = \{/);
  assert.match(prototype, /一键修复：沿用第 2 轮审查结论，一次修复全部未解决阻塞问题/);
  assert.match(prototype, /不受轮次上限约束/);
  assert.match(prototype, /\.btn\.wide\{flex-basis:100%\}/);
  assert.match(prototype, /\.dock-foot\{display:flex;flex-wrap:wrap;gap:8px/);
  const continued = prototype.slice(prototype.indexOf('DATA.continued = {'));
  assert.match(continued, /type:'fix', round:2/);
  assert.match(continued, /type:'review', round:3/);
  assert.match(continued, /ledgerSub:'3 轮审查 · 2 轮修复'/);
  assert.match(continued, /id:'#3'[\s\S]*?st:'resolved'[\s\S]*?id:'#2'[\s\S]*?st:'resolved'/);
  assert.doesNotMatch(continued, /text:'追加 3 轮修复预算/);
});

test('prototype offers same-task one-click fix blocking after a manual advisory re-review', () => {
  const prototype = readRoundsPrototype();
  assert.match(prototype, /DATA\.advisory_blocking = \{/);
  assert.match(prototype, /DATA\.advisory_continued = \{/);
  const blockingStart = prototype.indexOf('DATA.advisory_blocking = {');
  const continuedStart = prototype.indexOf('DATA.advisory_continued = {');
  assert.ok(blockingStart > 0 && continuedStart > blockingStart, 'new advisory blocking prototype scenarios not found');
  const blocking = prototype.slice(blockingStart, continuedStart);
  assert.match(blocking, /badge:\{ tone:'red', text:'待修复 1' \}/);
  assert.match(blocking, /label:'修复问题',cls:'primary wide',action:'fix-blocking'/);
  assert.match(blocking, /id:'#4', title:T\.D, sev:'高', sevCls:'high', st:'open'/);
  assert.match(blocking, /不受轮次上限约束/);
  assert.match(blocking, /无需重新审查/);
  assert.match(blocking, /未自动继续修复/);
  assert.match(prototype, /const fixBlockingFromAdvisory = state\.cur === 'advisory_blocking';/);
  assert.match(prototype, /if \(t\.dataset\.action === 'fix-blocking'\) \{\s*state\.cur = 'continued';\s*if \(fixBlockingFromAdvisory\) \{\s*state\.cur = 'advisory_continued';/);
  assert.match(prototype, /同一任务一键修复：沿用第 3 轮审查结论，一次修复全部未解决阻塞问题，复审后停下/);
  assert.match(prototype, /<li><b>修复问题（v3\.7\.0 需求变更）<\/b>：只要存在未解决的阻塞问题/);
  const continuedEnd = prototype.indexOf('DATA.retry_pushing = {');
  assert.ok(continuedEnd > continuedStart, 'end of new advisory continued prototype scenario not found');
  const continued = prototype.slice(continuedStart, continuedEnd);
  assert.match(continued, /ledgerSub:'4 轮审查 · 3 轮修复'/);
  assert.match(continued, /type:'fix', round:3/);
  assert.match(continued, /type:'review', round:4/);
  assert.match(continued, /id:'#4', title:T\.D, sev:'高', sevCls:'high', st:'resolved'/);
  assert.match(prototype, /不追加修复预算 · 不重新调用审查模型/);
  assert.match(continued, /不出现「追加 3 轮修复预算」事件/);
  assert.match(prototype, /修复问题：沿用第 3 轮审查结论，一次修复全部未解决阻塞问题/);
  assert.doesNotMatch(continued, /text:'追加 3 轮修复预算/, 'advisory continue path must not append budget');
});

test('prototype demonstrates manual advisory fix with confirmation, targeted fix card and re-review outcomes', () => {
  const prototype = readRoundsPrototype();
  // 入口：是否可手动修复由问题当前状态与任务状态决定，而不是由「是否最新一轮」决定。
  assert.match(prototype, /const fixLabel = d && d\.allowAdvisoryFix && it\.st === 'advisory'/);
  assert.match(prototype, /\? \(d\.advisoryFixAttempted \? '再次修复' : '修复此建议'\)/);
  assert.match(prototype, /\(fixLabel \? '<div class="issue-actions"><button class="issue-fix-btn" type="button" data-fix="' \+ esc\(it\.id\) \+ '"/);
  assert.doesNotMatch(prototype, /canFix/, 'prototype must not mark only the latest round row as fixable');
  assert.match(prototype, /c\.items\.map\(function\(it\)\{ return issueHtml\(it, d\); \}\)/);
  const passed = prototype.slice(prototype.indexOf('passed: {'), prototype.indexOf('fixing: {'));
  assert.match(passed, /allowAdvisoryFix:true/);
  assert.equal((passed.match(/id:'#1', title:T\.C, sev:'中', sevCls:'mid', st:'advisory'/g) || []).length, 2, 'both round 1 and round 2 report unresolved advisory #1');
  assert.match(passed, /所有报告过它的轮次卡片（第 1 轮和第 2 轮）行尾都提供「修复此建议」/);
  const autoFixing = prototype.slice(prototype.indexOf('fixing: {'), prototype.indexOf('push_failed: {'));
  assert.doesNotMatch(autoFixing, /allowAdvisoryFix/, 'busy auto-fix state must not offer a concurrent manual fix');
  assert.match(autoFixing, /id:'#1'[^\n]*st:'advisory'/, 'advisory #1 is still open while auto-fix is running');
  // 确认弹层与交互。
  assert.match(prototype, /id="fixModal" role="dialog" aria-modal="true" aria-labelledby="fixModalTitle"/);
  assert.match(prototype, /data-modal="cancel"/);
  assert.match(prototype, /data-modal="confirm"/);
  assert.match(prototype, /模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审/);
  assert.match(prototype, /不会自动合并 PR，也不会改动其他未选中的建议/);
  assert.match(prototype, /无论从哪一轮卡片点击，修复的都是上方这个问题的当前状态，基于 PR 最新提交/);
  assert.match(prototype, /function openFixModal\(it\)\{/);
  assert.match(prototype, /if \(t\.dataset\.modal === 'confirm'\) \{\s*const pending = state\.pendingFix;[\s\S]*?state\.cur = 'advisory_fixing';/);
  assert.match(prototype, /if \(e\.key === 'Escape' && !fixModal\.classList\.contains\('hidden'\)\) closeFixModal\(\);/);
  // 手动修复卡片使用独立标题，与自动修复区分。
  assert.match(prototype, /\(c\.manual \? '手动修复' : '自动修复'\)/);
  // 场景：进行中、复审后已解决、复审后仍存在。
  assert.match(prototype, /DATA\.advisory_fixing = \{/);
  assert.match(prototype, /DATA\.advisory_resolved = \{/);
  assert.match(prototype, /DATA\.advisory_still = \{/);
  const fixing = prototype.slice(prototype.indexOf('DATA.advisory_fixing = {'), prototype.indexOf('DATA.advisory_resolved = {'));
  assert.match(fixing, /ledgerSub:'2 轮审查 · 2 轮修复'/);
  assert.match(fixing, /type:'fix', round:2, manual:true/);
  assert.match(fixing, /仅针对建议 #1/);
  assert.match(fixing, /st:'fixing'[\s\S]*?st:'fixing'/);
  assert.match(fixing, /events:advisoryFixInProgressLogs\(\)/);
  assert.match(prototype, /用户手动请求修复非阻塞建议 #1/);
  assert.match(prototype, /只把选中的建议交给模型/);
  const resolved = prototype.slice(prototype.indexOf('DATA.advisory_resolved = {'), prototype.indexOf('DATA.advisory_still = {'));
  assert.match(resolved, /ledgerSub:'3 轮审查 · 2 轮修复'/);
  assert.match(resolved, /type:'fix', round:2, manual:true/);
  assert.match(resolved, /type:'review', round:3/);
  assert.match(resolved, /id:'#1'[\s\S]*?st:'resolved'[\s\S]*?第 3 轮复审未再报告/);
  assert.match(resolved, /events:advisoryFixDoneLogs\(\)/);
  assert.match(resolved, /events:r3ReviewLogsResolved\(\)/);
  assert.match(prototype, /第 3 轮复审完成：未发现阻塞问题/);
  assert.match(prototype, /共 3 轮审查、2 轮修复（1 轮自动 \+ 1 轮手动）/);
  const stillStart = prototype.indexOf('DATA.advisory_still = {');
  const still = prototype.slice(stillStart, prototype.indexOf('\nDATA.', stillStart + 10));
  assert.match(still, /allowAdvisoryFix:true/);
  assert.match(still, /advisoryFixAttempted:true/);
  assert.equal((still.match(/id:'#1', title:T\.C, sev:'中', sevCls:'mid', st:'advisory'/g) || []).length, 3, 'round 1, 2 and 3 all report unresolved advisory #1');
  assert.match(still, /所有报告过 #1 且当前仍未解决的轮次卡片上（第 1、2、3 轮都显示）/);
  assert.match(still, /type:'fix', round:2, manual:true/);
  assert.match(still, /type:'review', round:3/);
  assert.match(still, /st:'advisory'[\s\S]*?已尝试手动修复，可再次发起/);
  assert.match(still, /events:r3ReviewLogsStillAdvisory\(\)/);
  assert.match(prototype, /建议 #1 仍存在，保持非阻塞建议/);
  assert.match(prototype, /不会自动继续修复；复审仍报告，因此不标为已解决/);
  assert.match(still, /ledgerSub:'3 轮审查 · 2 轮修复'/);
});

test('prototype demonstrates manual advisory push failure retry push and single targeted review (v3.6.11)', () => {
  const prototype = readRoundsPrototype();
  const start = prototype.indexOf('DATA.manual_push_failed = {');
  const reviewing = prototype.indexOf('DATA.manual_retry_reviewing = {');
  const passed = prototype.indexOf('DATA.manual_retry_passed = {');
  const stateMarker = prototype.indexOf('/* ================= 状态 ================= */');
  assert.ok(start > 0 && reviewing > start && passed > reviewing && stateMarker > passed, 'v3.6.11 prototype scenarios not found in order');
  const failed = prototype.slice(start, reviewing);
  const retrying = prototype.slice(reviewing, passed);
  const done = prototype.slice(passed, stateMarker);
  assert.match(failed, /badge:\{ tone:'green', text:'审查通过' \}/);
  assert.match(failed, /type:'fix', round:2, manual:true, state:\{tone:'red',text:'推送失败'\}/);
  assert.match(failed, /手动修复提交 3d9a6f2 已保存在本地工作副本，尚未推送、尚未复审/);
  assert.match(failed, /buttons:\[ \{label:'重新推送',cls:'primary',action:'retry-push'\}/);
  assert.match(failed, /events:advisoryFixPushFailedLogs\(\)/);
  assert.match(retrying, /type:'review', round:3, verdict:\{tone:'blue',text:'定向复审中',spin:true\}/);
  assert.match(retrying, /仅复审建议 #1/);
  assert.match(retrying, /events:advisoryRetryPushLogs\(\)/);
  assert.match(done, /type:'review', round:3, verdict:\{tone:'green',text:'定向复审通过'\}/);
  assert.match(done, /不进入自动修复循环/);
  assert.match(done, /events:advisoryRetryReviewLogs\(\)/);
  assert.match(prototype, /const manualRetry = state\.cur === 'manual_push_failed';/);
  assert.match(prototype, /state\.cur = manualRetry \? 'manual_retry_reviewing' : 'retry_pushing';/);
  assert.match(prototype, /state\.cur = 'manual_retry_passed'/);
  assert.match(prototype, /<li><b>重新推送（v3\.6\.11 需求调整）<\/b>/);
  assert.match(prototype, /手动定向修复推送失败/);
});

test('dock is a normal card that fills the native rail width', () => {
  assert.match(dockSource, /position: 'relative', width: '100%', minWidth: 0/);
  assert.match(dockSource, /background: 'var\(--dsw-alias-bg-layer-1, Canvas\)', color: 'var\(--dsw-alias-label-primary, CanvasText\)'/);
  assert.match(dockSource, /border: '1px solid var\(--dsw-alias-border-l2, color-mix\(in srgb, CanvasText 16%, transparent\)\)', borderRadius: 8/);
  assert.doesNotMatch(dockSource, /#1b1b1e|#2c2c31|#e6e6e8/);
  assert.doesNotMatch(dockSource, /position: 'fixed'/);
  assert.doesNotMatch(dockSource, /zIndex: 1400/);
});

test('dock surfaces, borders, text and states follow the active DSH light/dark theme', () => {
  const paletteStart = source.indexOf('const DOCK_C = {');
  const paletteEnd = source.indexOf('const DOCK_FIX_PHASES', paletteStart);
  assert.ok(paletteStart > 0 && paletteEnd > paletteStart, 'DOCK_C palette not found');
  const palette = source.slice(paletteStart, paletteEnd);
  for (const token of [
    '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2', '--dsw-alias-bg-base',
    '--dsw-alias-border-l1', '--dsw-alias-border-l2',
    '--dsw-alias-label-primary', '--dsw-alias-label-secondary',
    '--dsw-alias-brand-primary', '--dsw-alias-state-success-primary',
    '--dsw-alias-state-warn-primary', '--dsw-alias-state-error-primary',
    '--dsw-alias-state-idle-primary',
  ]) {
    assert.ok(palette.includes(token), 'missing theme token in DOCK_C: ' + token);
  }
  assert.match(palette, /bg: 'var\(--dsw-alias-bg-layer-1, Canvas\)'/);
  assert.match(palette, /panel: 'var\(--dsw-alias-bg-layer-2, Canvas\)'/);
  assert.match(palette, /text: 'var\(--dsw-alias-label-primary, CanvasText\)'/);
  assert.match(palette, /const dockTint = \(color, percent, base\) => `color-mix\(in srgb, \$\{color\} \$\{percent\}%, \$\{base\}\)`/);
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  for (const old of ['#1b1b1e', '#202024', '#2c2c31', '#e6e6e8', '#232329', '#101012', '#161619', '#183057', '#3a2e10', '#12331f', '#3a1a1a', '#2a2a30']) {
    assert.ok(!panel.includes(old), 'dock still contains a fixed dark-theme color: ' + old);
  }
  assert.match(source, /color: active \? 'var\(--dsw-alias-brand-primary, #2563eb\)' : fieldColor/);
});

test('dock is appended below the native status cards inside the forge right rail', () => {
  assert.doesNotMatch(dockSource, /document\.body\.appendChild\(el\)/);
  assert.match(dockSource, /if \(mountedRail !== rail \|\| el\.parentNode !== rail\) \{\s*detach\(\);\s*railStyleBackup = \{ height: rail\.style\.height \};\s*rail\.appendChild\(el\);/);
  assert.match(dockSource, /else if \(rail\.lastElementChild !== el\) \{\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*rail\.appendChild\(el\);/);
  assert.match(dockSource, /clearInterval\(timer\);\s*window\.removeEventListener\('resize', schedule\);\s*detach\(\);/);
  assert.doesNotMatch(dockSource, /paddingRight|reserveSpace|restoreSpace/);
});

test('dock rail fits the viewport height and the panel fills the remaining space', () => {
  assert.match(dockSource, /flex:1 1 0;min-height:0;/);
  assert.match(dockSource, /const viewportHeight = window\.innerHeight \|\| document\.documentElement\.clientHeight \|\| 0;/);
  assert.match(dockSource, /const railHeight = Math\.floor\(viewportHeight - rect\.top - bottomGap\);/);
  assert.match(dockSource, /if \(railHeight > 0\) rail\.style\.height = railHeight \+ 'px';/);
  assert.match(dockSource, /mountedRail\.style\.height = railStyleBackup\.height;/);
  assert.match(dockSource, /flex: '1 1 0', minHeight: 0,/);
  assert.doesNotMatch(dockSource, /__codexReviewDockDebug/);
  assert.doesNotMatch(source, /__codexReviewDockDebug/);
});

test('dock panel never reads a top-level const before its declaration (no render-time TDZ crash)', () => {
  // Real DSH renders CodexReviewDockPanel through React. Reading a `const` declared later in
  // the same component body throws "Cannot access 'x' before initialization" and the slot
  // renderer drops the whole review panel. Keep declarations ahead of every read.
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim().startsWith('function CodexReviewDockPanel(props) {'));
  // createPrOverlay() closes with a four-space `}`; everything before that is the component body.
  const end = lines.findIndex((line, index) => index > start && /^    }\s*$/.test(line));
  assert.ok(start >= 0 && end > start, 'CodexReviewDockPanel body not found');
  const declarations = [];
  for (let i = start + 1; i < end; i += 1) {
    const match = /^        const ([A-Za-z_$][\w$]*) =/.exec(lines[i]);
    if (match) declarations.push({ name: match[1], line: i + 1 });
  }
  assert.ok(declarations.length > 20, 'expected top-level const declarations in dock panel');
  const violations = [];
  for (const { name, line } of declarations) {
    // Ignore property reads such as `result.status` and object keys such as `{ checkFix: ... }`.
    const pattern = new RegExp('(?<![.\\w$])' + name.replace(/\$/g, '\\$') + '\\b(?!\\s*:)');
    for (let i = start + 1; i < line - 1; i += 1) {
      if (lines[i].trim().startsWith('//')) continue;
      // Strip quoted string literals so status names such as 'running' are not mistaken
      // for reads of a later `const running = ...` declaration.
      const code = lines[i].replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, "''");
      if (pattern.test(code)) {
        violations.push(`${name} declared at line ${line} but read at line ${i + 1}: ${lines[i].trim().slice(0, 120)}`);
        break;
      }
    }
  }
  assert.deepEqual(violations, [], 'const read before declaration:\n' + violations.join('\n'));
});

test('dock panel never dereferences pendingFix before its null guard (no shell.overlay slot crash)', () => {
  // Real DSH renders CodexReviewDockPanel on initial PR load with pendingFix === null.
  // Reading `pendingFix.no` / `.nos` / `.title` before the `pendingFix ? ... : null`
  // modal guard throws "Cannot read properties of null (reading 'no')" and DSH
  // removes the whole `shell.overlay` slot entry, hiding the review panel.
  const panelStart = source.indexOf('function CodexReviewDockPanel(props) {');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  const exprStart = panel.indexOf('const fixAll = Boolean(pendingFix');
  const exprEnd = panel.indexOf('const fixDialog = pendingFix ?');
  assert.ok(exprStart > 0 && exprEnd > exprStart, 'fix dialog pre-guard expressions not found');
  const evaluate = new Function('pendingFix', `${panel.slice(exprStart, exprEnd)}\nreturn { fixDialogTitle, fixDialogBody };`);
  assert.deepEqual(evaluate(null), { fixDialogTitle: '', fixDialogBody: '' });
  assert.equal(evaluate({ no: 3, title: '建议三' }).fixDialogTitle, '修复建议 #3');
  assert.ok(evaluate({ no: 3, title: '建议三' }).fixDialogBody.includes('建议三'));
  assert.equal(evaluate({ kind: 'all', nos: [1, 2], titles: ['A', 'B'] }).fixDialogTitle, '修复全部非阻塞建议（2 条）');
  assert.ok(evaluate({ kind: 'all', nos: [1, 2], titles: ['A', 'B'] }).fixDialogBody.includes('A；B'));
});

test('dock panel offers one-click fix for all fixable advisories in the latest round', () => {
  assert.match(source, /prApi\('fix-all-advisories', prUrl, undefined, \{ jobId, issueIds \}\)/);
  assert.match(source, /const fixableAdvisories = status === 'clean'/);
  assert.match(source, /fixableAdvisories\.length >= 2/);
  assert.match(source, /'data-codex-review-action': 'fix-all-advisories'/);
  assert.match(source, /'data-codex-review-action': fixAll \? 'fix-all-advisories-confirm' : 'fix-advisory-confirm'/);
  assert.match(source, /onClick: \(\) => \(fixAll \? controlFixAllAdvisories\(pendingFix\) : controlFixAdvisory\(pendingFix\)\)/);
  assert.match(source, /fixAll \? '开始批量修复' :/);
  const elseStart = source.indexOf("} else {\n              // 修复已提交但推送失败");
  assert.ok(elseStart > 0, 'terminal action branch not found');
  const buttonPos = source.indexOf("'data-codex-review-action': 'fix-all-advisories'", elseStart);
  const restartPos = source.indexOf("'data-codex-review-action': 'restart'", elseStart);
  assert.ok(buttonPos > elseStart && restartPos > buttonPos, 'batch fix button must appear beside re-review in the terminal branch');
});

test('prototype demonstrates one-click fix for all advisories with a single fix and re-review', () => {
  const prototype = readRoundsPrototype();
  const start = prototype.indexOf('DATA.advisory_batch = {');
  const fixing = prototype.indexOf('DATA.advisory_batch_fixing = {');
  const stateStart = prototype.indexOf('/* ================= 状态 ================= */');
  assert.ok(start > 0 && fixing > start && stateStart > fixing, 'batch fix prototype scenarios not found in order');
  const initial = prototype.slice(start, fixing);
  assert.match(initial, /fixableAdvisories:2/);
  assert.match(initial, /label:'✎ 修复全部建议（2 条）',cls:'primary wide',action:'fix-all'/);
  assert.match(initial, /第 2 轮复审仍有 2 条非阻塞建议（#1、#2）/);
  const inProgress = prototype.slice(fixing, stateStart);
  assert.match(inProgress, /state:\{tone:'blue',text:'修复中',spin:true\}/);
  assert.match(inProgress, /一次手动修复全部非阻塞建议 #1、#2/);
  assert.match(inProgress, /只做一轮定向复审/);
  assert.match(prototype, /const batchBtn = d\.fixableAdvisories >= 2/);
  assert.match(prototype, /function openFixAllModal\(d\)\{/);
  assert.match(prototype, /'修复全部非阻塞建议（' \+ items\.length \+ ' 条）'/);
  assert.match(prototype, /if \(t\.dataset\.action === 'fix-all'\) \{\s*openFixAllModal\(d\);/);
  assert.match(prototype, /if \(pending\.kind === 'all'\) \{\s*closeFixModal\(\);\s*state\.cur = 'advisory_batch_fixing'/);
  assert.match(prototype, /<li><b>一键修复全部建议<\/b>/);
});

test('dock panel offers resolve-conflict above the banner when Forge offers no branch update methods', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const dockHasBranchUpdate = dockBranchUpdates\.length > 0;/);
  assert.match(panel, /const dockHasTrueConflict = dockPrInfo\.mergeability === 'conflicting' && dockBranchUpdates\.length === 0;/);
  assert.match(panel, /if \(!dockCanUpdateBranch \|\| dockBranchUpdates\.length === 0\) return;/);
  assert.match(panel, /const dockShowResolveConflict = Boolean\(snapshot\) && snapshot\.readOnly !== true/);
  assert.match(panel, /'data-codex-review-resolve-conflict-bar': 'true'/);
  assert.match(panel, /'data-codex-review-action': 'resolve-conflict'/);
  assert.match(panel, /'data-codex-review-action': 'open-pr-conflict'/);
  assert.match(panel, /本地合并 base 并普通推送，完成后自动复审。/);
  assert.match(panel, /刷新状态或打开 PR 页面查看最新合并状态。/);
  assert.doesNotMatch(panel, /const dockHasBranchUpdate = dockPrInfo\.mergeability === 'conflicting'/);
  assert.doesNotMatch(panel, /: \['merge'\];/);
  const resolveButtonPos = panel.indexOf("'data-codex-review-action': 'resolve-conflict'");
  const conflictButtonPos = panel.indexOf("'data-codex-review-action': 'open-pr-conflict'");
  assert.ok(resolveButtonPos > 0 && conflictButtonPos > resolveButtonPos, 'resolve-conflict button should appear above the conflict banner');
});

test('dock panel separates PR discussion fix into before/during/after states with step progress', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /'data-codex-review-discussion-phase': discussionCategory/);
  assert.match(panel, /const discussionCategory = discussionCategoryFor\(discussionState && discussionState\.status, discussionCategoryChoice\);/);
  assert.match(panel, /\[\['before', '修复前'\], \['during', '修复中'\], \['after', '修复后'\]\]/);
  assert.match(panel, /'data-codex-review-discussion-steps': 'true'/);
  assert.match(panel, /discussionStepLabels\.map\(\(label, index\)/);
  assert.match(panel, /'data-codex-review-discussion-thread-status': 'waiting'/);
  assert.match(panel, /'data-codex-review-discussion-thread-status': status/);
  assert.match(panel, /'data-codex-review-discussion-results': 'true'/);
  assert.match(panel, /已回复并解决（\$\{resolvedRows\.length\}）/);
  assert.match(panel, /保持未解决（\$\{unresolvedRows\.length\}）/);
  assert.match(panel, /discussionRunning \? '自动同步中…'/);
  const beforePos = panel.indexOf("discussionCategory === 'before' ? (");
  const duringPos = panel.indexOf("discussionCategory === 'during' ? h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 } },");
  const afterPos = panel.indexOf("discussionCategory === 'after' ? (() => {");
  assert.ok(beforePos > 0 && duringPos > beforePos && afterPos > duringPos, 'discussion phases should render in order');
});

test('dock panel derives discussion phase from status and keeps manual category choices', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /const discussionCategory = discussionCategoryFor\(discussionState && discussionState\.status, discussionCategoryChoice\);/);
  assert.doesNotMatch(panel, /prevDiscussionStatusRef|discussionCategoryGuardRef/);
  assert.match(panel, /const discussionCurrentStep = Number\(discussionProgress\?\.step\) \|\| 1;/);
  assert.match(panel, /const threadMap = new Map\(discussionThreads\.map\(/);
  const loadPos = source.indexOf('const loadDiscussions =');
  const controlPos = source.indexOf('const controlFixDiscussions =');
  assert.ok(loadPos > 0 && controlPos > loadPos, 'discussion handlers not found in order');
  const loadHandler = source.slice(loadPos, controlPos);
  const readChoicePos = loadHandler.indexOf("setDiscussionCategoryChoice('before')");
  const readApiPos = loadHandler.indexOf("prApiData('discussions'");
  assert.ok(readChoicePos > 0 && readApiPos > readChoicePos, 'reading unresolved discussions must switch to before tab before the API call');
  assert.match(source.slice(controlPos, controlPos + 900), /setDiscussionCategoryChoice\(null\)/, 'starting fix should resume automatic phase tracking');
  assert.match(panel, /const discussionTerminal = Boolean\(discussionState && \['done', 'partial', 'failed'\]\.includes\(discussionState\.status\)\);/);
  assert.match(panel, /const done = stepNo < discussionCurrentStep\s*\|\|\s*\(discussionTerminal && isLastStep && stepNo <= discussionCurrentStep\);/);
  assert.match(panel, /const active = stepNo === discussionCurrentStep && !done;/);
  assert.match(source, /function discussionCategoryFor\(status, choice\) \{/);
  assert.match(source, /if \(value === 'running'\) return 'during';/);
  assert.match(source, /if \(value === 'done' \|\| value === 'partial' \|\| value === 'failed'\) return 'after';/);
  assert.match(source, /if \(choice\) return choice;/);
});

test('prototypes show the local conversation review reusing DockPanel local mode without PR-only capabilities', () => {
  const prototype = readRoundsPrototype();
  assert.match(prototype, /DATA\.local_dialog = Object\.assign\(\{\}, DATA\.passed, \{/);
  assert.match(prototype, /local:true,/);
  assert.match(prototype, /localWorkspace:'shop-api'/);
  assert.match(prototype, /localRepo:'D:\\\\BaiduSyncdisk\\\\project\\\\DSH插件\\\\代码审查'/);
  assert.match(prototype, /来源：当前会话工作区 · 随会话切换自动重载/);
  assert.match(prototype, /<div class="local-repo-row" data-local-repo="true"><label>仓库路径<\/label><input aria-label="仓库路径"/);
  assert.match(prototype, /const localMode = params\.get\('local'\) === '1';/);
  assert.match(prototype, /cur: localMode \? 'local_dialog' :/);
  assert.match(prototype, /if \(d\.discussion && !d\.local\) html \+= renderDiscussions\(d\.discussion\);/);
  assert.match(prototype, /const localActionAllowed = \{ 'local-restart':1, 'local-refresh':1 \};/);
  assert.match(prototype, /footEl\.innerHTML = \(d\.local \? '' : batchBtn \+ branchBtn\) \+ buttonsHtml;/);
  assert.match(prototype, /local-restart/);
  assert.match(prototype, /local-refresh/);
  assert.doesNotMatch(prototype.slice(prototype.indexOf('DATA.local_dialog ='), prototype.indexOf('/* ================= 状态')), /discussion:|PR 讨论修复：|fix-blocking|retry-push|fix-all|update-branch|resolve-conflict|pause|resume/);
  const embedded = fs.readFileSync(new URL('../docs/原型.html', import.meta.url), 'utf8');
  const templateStart = embedded.indexOf('<template id="proto-rounds">');
  const templateEnd = embedded.indexOf('</template>', templateStart);
  const roundsTemplate = embedded.slice(templateStart, templateEnd);
  assert.match(roundsTemplate, /DATA\.local_dialog = Object\.assign\(\{\}, DATA\.passed, \{/);
  assert.match(roundsTemplate, /const localMode = params\.get\('local'\) === '1';/);
  assert.match(roundsTemplate, /<button class="tab" type="button" role="tab" data-tab="logs" id="tabLogs"><span class="dot hollow"><\/span>轮次与日志/);
});

test('normal conversation trigger opens a single local workspace review dialog', () => {
  assert.match(source, /function createTrigger\(Panel, DockPanel\)/);
  const triggerStart = source.indexOf('function createTrigger(Panel, DockPanel)');
  const dialogStart = source.indexOf('function CodexReviewConversationDialog(props)');
  const trigger = source.slice(triggerStart, dialogStart);
  assert.match(trigger, /ReactDOM\.createPortal\(h\(CodexReviewConversationDialog, \{/);
  assert.match(trigger, /Panel,\n\s*DockPanel,\n\s*sessionCwd,/);
  assert.match(source, /const Trigger = createTrigger\(Panel, DockPanel\);/);
  const dialogEnd = source.indexOf('function writeStoredPrUrl', dialogStart);
  const dialog = source.slice(dialogStart, dialogEnd);
  assert.match(dialog, /h\(DockPanel, \{ key: sessionId, mode: 'local', sessionId, sessionCwd, embedded: true \}\)/);
  assert.match(dialog, /const DockPanel = props\.DockPanel \|\| props\.Panel;/);
  assert.match(dialog, /'data-codex-review-dialog': 'conversation'/);
  assert.doesNotMatch(dialog, /data-codex-review-dialog-mode|PR 审查窗口|打开 PR|prUiStore\.getSelected/);
  assert.match(dialog, /本地工作区审查 · PR 审查请前往「代码审查」页/);
});

test('conversation panel supports embedded rendering with session-scoped cwd', () => {
  const panelStart = source.indexOf('return function CodexReviewPanel(props)');
  const panel = source.slice(panelStart, panelStart + 1200);
  assert.match(panel, /const embedded = Boolean\(props && props\.embedded\);/);
  assert.match(source, /if \(embedded\) return h\(React\.Fragment, null, children\);/);
  assert.match(source, /let sessionId = String\(\(props && props\.sessionId\) \|\| ''\);/);
});

test('parallel section renders last inside the single review scroll container without nested window', () => {
  // 1. tablist keeps only review/logs tabs; no third parallel tab.
  assert.doesNotMatch(source, /tabButton\('parallel'/);
  assert.match(source, /tabButton\('review', '代码审查'\)/);
  assert.match(source, /tabButton\('logs', '轮次与日志', logCount\)/);

  // 2. Single review scroll container renders parallel tail strictly after ledger/discussions/resumeInfo.
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  assert.ok(panelStart > 0 && panelEnd > panelStart, 'CodexReviewDockPanel not found');
  const panel = source.slice(panelStart, panelEnd);
  const reviewStart = panel.indexOf('const reviewPane = h(');
  const logsStart = panel.indexOf("const logsPane = h('div', {");
  assert.ok(reviewStart > 0 && logsStart > reviewStart, 'reviewPane boundaries not found');
  const reviewPane = panel.slice(reviewStart, logsStart);
  const scrollStart = reviewPane.indexOf("'data-codex-review-scroll': 'true'");
  const scrollEnd = reviewPane.indexOf('(() => {', scrollStart);
  assert.ok(scrollStart > 0 && scrollEnd > scrollStart, 'data-codex-review-scroll block not found');
  const scrollBlock = reviewPane.slice(scrollStart, scrollEnd);
  const openEnd = scrollBlock.indexOf('},\n            },');
  assert.ok(openEnd > 0, 'scroll container opening props not found');
  assert.doesNotMatch(scrollBlock.slice(0, openEnd), /key:|parallelData/);

  const ledgerPos = scrollBlock.indexOf('ledgerBlock,');
  const discussionsPos = scrollBlock.indexOf('isLocal ? null : discussionsBlock,');
  const resumePos = scrollBlock.indexOf('resumeInfo ? h(\'div\', {');
  const tailPos = scrollBlock.indexOf("'data-codex-review-parallel-tail': 'true'");
  const sectionPos = scrollBlock.indexOf('h(CodexReviewParallelSection, {');
  assert.ok(ledgerPos > 0, 'ledgerBlock must be inside review scroll container');
  assert.ok(discussionsPos > ledgerPos, 'discussionsBlock must follow ledgerBlock');
  assert.ok(resumePos > discussionsPos, 'resumeInfo must follow discussionsBlock');
  assert.ok(tailPos > resumePos, 'parallel tail wrapper must render after resumeInfo');
  assert.ok(sectionPos > tailPos, 'CodexReviewParallelSection must render inside the last tail wrapper');
  assert.match(scrollBlock.slice(tailPos - 60, tailPos), /key: 'codex-review-parallel-tail',/);
  assert.match(scrollBlock.slice(tailPos, sectionPos), /2px dashed/);
  // Parallel section is always mounted (shows idle start card when there is no run).
  assert.doesNotMatch(scrollBlock, /parallelHasRunNow\s*\?/);
  assert.doesNotMatch(scrollBlock.slice(0, tailPos), /CodexReviewParallelSection/);

  // Scroll position is never reset by parallelData updates.
  assert.doesNotMatch(source, /parallelData[^\n]*scrollTop|scrollTop[^\n]*parallelData/);

  // 3. CodexReviewParallelSection outer section stays in normal flow (no nested scroll window).
  const compStart = source.indexOf('function CodexReviewParallelSection(props) {');
  const compEnd = source.indexOf('function CodexReviewDockPanel(', compStart);
  assert.ok(compStart > 0 && compEnd > compStart, 'CodexReviewParallelSection not found');
  const comp = source.slice(compStart, compEnd);
  const sectionIdx = comp.indexOf("return h('section', {");
  const styleStart = comp.indexOf('style: {', sectionIdx);
  const styleEnd = comp.indexOf('},\n        },', styleStart);
  assert.ok(sectionIdx > 0 && styleStart > sectionIdx && styleEnd > styleStart, 'outer section style not found');
  const outerStyle = comp.slice(styleStart, styleEnd);
  assert.doesNotMatch(outerStyle, /maxHeight/);
  assert.doesNotMatch(outerStyle, /overflowY/);
  assert.doesNotMatch(outerStyle, /flex:\s*'none'/);

  // 4. Prototype visual structure and all 5 controlled action names preserved.
  assert.match(comp, /'data-codex-review-parallel-banner': 'status'/);
  assert.match(comp, /'data-codex-review-parallel-stats': 'four'/);
  assert.match(comp, /borderLeft: `3px solid \$\{leftBarColor\(tone\)\}`/);
  assert.match(comp, /'data-codex-review-parallel-cooldown': '429'/);
  assert.match(comp, /单 PR 失败只隔离在该 PR/);
  assert.match(comp, /'data-codex-review-parallel-integration': 'true'/);
  assert.match(comp, /'data-codex-review-parallel-step': s\.stateKey/);
  for (const action of ['batch.plan', 'cancel', 'review.aggregate', 'fix.integrate', 'fix.retryFailedUnits']) {
    assert.ok(comp.includes(`btn('${action}'`), 'missing parallel action: ' + action);
  }

  // 5. parallelHasRun returns false for null / empty data and true only for real run data.
  const hasRunStart = source.indexOf('function parallelHasRun(data) {');
  const hasRunEnd = source.indexOf('\n      }\n', hasRunStart);
  assert.ok(hasRunStart > 0 && hasRunEnd > hasRunStart, 'parallelHasRun not found');
  const parallelHasRunFn = new Function(`${source.slice(hasRunStart, hasRunEnd + 9)}\nreturn parallelHasRun;`)();
  assert.equal(parallelHasRunFn(null), false);
  assert.equal(parallelHasRunFn(undefined), false);
  assert.equal(parallelHasRunFn({}), false);
  assert.equal(parallelHasRunFn({ batches: [], reviews: [], fixes: [] }), false);
  assert.equal(parallelHasRunFn({ parallelBatch: { batchId: 'b-1' } }), true);
});
