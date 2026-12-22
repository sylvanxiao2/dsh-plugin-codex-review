import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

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
  for (const text of ['当前 PR：', '等待', '检查中', '修复中', '完成', '审查问题', '项待修复', '重新审查', '刷新状态', '审查日志']) {
    assert.ok(panel.includes(text), 'missing prototype text: ' + text);
  }
  assert.match(panel, /snapshot\.findings/);
  assert.match(panel, /snapshot\.blockingFindings/);
  assert.match(panel, /snapshot\.reviewRounds/);
  assert.match(panel, /snapshot\.logs/);
  assert.match(panel, /prApi\('state', prUrl\)/);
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
  assert.match(panel, /tabButton\('logs', '审查日志', logCount\)/);
  assert.match(panel, /if \(settingsOpen\) pane = settingsPane;\s*else if \(activeTab === 'logs'\) pane = logsPane;/);
  assert.match(panel, /ref: logRef, role: 'log', 'data-codex-review-log': 'true'/);
  assert.match(panel, /flex: '1 1 auto', minHeight: 0, overflowY: 'auto',\s*fontFamily:/);
  assert.doesNotMatch(panel, /maxHeight: 190/);
  assert.match(panel, /\}, \[logCount, prUrl, activeTab\]\);/);
  assert.match(panel, /setActiveTab\('review'\);\s*setSettingsOpen\(false\);/);
  assert.match(panel, /'data-codex-review-scroll': 'true'/);
  assert.match(panel, /marginTop: 14/);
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

test('dock offers same-task continue fixing for pending blocking work and exhausted budgets', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /controlReview\('continue'\)/);
  assert.match(panel, /const canContinueFix = snapshot && snapshot\.autoFix === true && snapshot\.readOnly !== true\s*&& \(status === 'max_rounds' \|\| status === 'issues_found'\);/);
  assert.match(panel, /const pendingBlocking = ledgerIssues\.filter\(\(issue\) => issue && \(issue\.status === 'open' \|\| issue\.status === 'still_open'\)\);/);
  assert.match(panel, /const autoFixesCompleted = fixRounds\.filter\(\(item\) => item && item\.mode !== 'manual_advisory' && item\.pushed === true\)\.length;/);
  assert.match(panel, /const continueBudgetExhausted = status === 'max_rounds' \|\| autoFixesCompleted >= maxRounds;/);
  assert.match(panel, /const continueAdd = canContinueFix && continueBudgetExhausted\s*\? Math\.min\(3, Math\.max\(0, 10 - maxRounds\)\) : 0;/);
  assert.match(panel, /const continuePending = canContinueFix && status === 'issues_found' && pendingBlocking\.length > 0\s*&& \(!continueBudgetExhausted \|\| maxRounds < 10\);/);
  assert.match(panel, /if \(continuePending \|\| continueAdd > 0\) \{/);
  assert.match(panel, /`继续修复（再给 \$\{continueAdd\} 轮）`/);
  assert.match(panel, /沿用最新一轮审查结论直接修复 \$\{pendingBlocking\.length\} 个待处理阻塞问题，不追加预算、不重新调用审查模型、不新建任务/);
  assert.match(panel, /actionBusy === 'continue' \? '正在继续…'/);
  assert.match(panel, /actionBusy === 'continue' \? '正在继续…' : continueAdd > 0 \? `继续修复（再给 \$\{continueAdd\} 轮）` : '继续修复'/);
  assert.match(panel, /'data-codex-review-action': 'continue'/);
  assert.match(panel, /style: Object\.assign\(actionStyle\('primary', actionDisabled\), \{ flexBasis: '100%' \}\)/);
  assert.match(panel, /flexWrap: 'wrap'/);
  assert.match(panel, /canRetryPush \|\| continueAdd > 0 \|\| continuePending \? 'secondary' : 'primary'/);
  assert.match(panel, /自动修复已开启，可点击「继续修复」沿用本轮结论直接处理/);
  // 继续修复只出现在轮次用尽的 else 分支；运行/暂停/中断分支不得出现该按钮。
  const elseStart = panel.indexOf("} else {\n              // 修复已提交但推送失败");
  const footerStart = panel.indexOf("return h('div', {\n              style: { flex: 'none', display: 'flex', flexWrap: 'wrap'", elseStart);
  assert.ok(elseStart > 0 && footerStart > elseStart, 'continue branch not found');
  assert.equal(panel.slice(0, elseStart).includes("'data-codex-review-action': 'continue'"), false);
});

test('dock offers retry push for push_failed snapshots with a preserved local fix commit', () => {
  const panelStart = source.indexOf('function CodexReviewDockPanel(');
  const panelEnd = source.indexOf('return {', panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.match(panel, /controlReview\('retry-push'\)/);
  assert.match(panel, /status === 'push_failed' && snapshot && snapshot\.autoFix === true && snapshot\.readOnly !== true/);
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

test('prototype demonstrates continue fixing in the same task with budget event and preserved rounds', () => {
  const prototype = fs.readFileSync(new URL('../docs/审查轮次与日志原型.html', import.meta.url), 'utf8');
  assert.match(prototype, /label:'继续修复（再给 3 轮）',cls:'primary wide',action:'continue'/);
  assert.match(prototype, /if \(t\.dataset\.action === 'continue'\) \{\s*state\.cur = 'continued';/);
  assert.match(prototype, /DATA\.continued = \{/);
  assert.match(prototype, /追加 3 轮修复预算：上限 2 → 4 轮/);
  assert.match(prototype, /沿用第 2 轮审查结论，进入后续修复/);
  assert.match(prototype, /\.btn\.wide\{flex-basis:100%\}/);
  assert.match(prototype, /\.dock-foot\{display:flex;flex-wrap:wrap;gap:8px/);
  const continued = prototype.slice(prototype.indexOf('DATA.continued = {'));
  assert.match(continued, /type:'fix', round:2/);
  assert.match(continued, /type:'review', round:3/);
  assert.match(continued, /ledgerSub:'3 轮审查 · 2 轮修复'/);
  assert.match(continued, /id:'#3'[\s\S]*?st:'resolved'[\s\S]*?id:'#2'[\s\S]*?st:'resolved'/);
});

test('prototype offers same-task continue fixing for pending blocking work after a manual advisory re-review', () => {
  const prototype = fs.readFileSync(new URL('../docs/审查轮次与日志原型.html', import.meta.url), 'utf8');
  assert.match(prototype, /DATA\.advisory_blocking = \{/);
  assert.match(prototype, /DATA\.advisory_continued = \{/);
  const blockingStart = prototype.indexOf('DATA.advisory_blocking = {');
  const continuedStart = prototype.indexOf('DATA.advisory_continued = {');
  assert.ok(blockingStart > 0 && continuedStart > blockingStart, 'new advisory blocking prototype scenarios not found');
  const blocking = prototype.slice(blockingStart, continuedStart);
  assert.match(blocking, /badge:\{ tone:'red', text:'待修复 1' \}/);
  assert.match(blocking, /label:'继续修复',cls:'primary wide',action:'continue'/);
  assert.match(blocking, /id:'#4', title:T\.D, sev:'高', sevCls:'high', st:'open'/);
  assert.match(blocking, /自动修复已开启且预算未用尽/);
  assert.match(blocking, /无需重新审查/);
  assert.match(blocking, /未自动继续修复/);
  assert.match(prototype, /const continueFromAdvisory = state\.cur === 'advisory_blocking';/);
  assert.match(prototype, /if \(t\.dataset\.action === 'continue'\) \{\s*state\.cur = 'continued';\s*if \(continueFromAdvisory\) \{\s*state\.cur = 'advisory_continued';/);
  assert.match(prototype, /同一任务继续自动修复：沿用第 3 轮审查结论，不追加预算/);
  assert.match(prototype, /<li><b>继续修复<\/b>：达到轮次上限时追加 3 轮预算/);
  const continuedEnd = prototype.indexOf('DATA.retry_pushing = {');
  assert.ok(continuedEnd > continuedStart, 'end of new advisory continued prototype scenario not found');
  const continued = prototype.slice(continuedStart, continuedEnd);
  assert.match(continued, /ledgerSub:'4 轮审查 · 3 轮修复'/);
  assert.match(continued, /type:'fix', round:3/);
  assert.match(continued, /type:'review', round:4/);
  assert.match(continued, /id:'#4', title:T\.D, sev:'高', sevCls:'high', st:'resolved'/);
  assert.match(prototype, /不追加修复预算 · 不重新调用审查模型/);
  assert.match(continued, /不出现「追加 3 轮修复预算」事件/);
  assert.match(prototype, /第 3 轮修复开始：处理 1 个阻塞问题（#4）/);
  assert.doesNotMatch(continued, /text:'追加 3 轮修复预算/, 'advisory continue path must not append budget');
});

test('prototype demonstrates manual advisory fix with confirmation, targeted fix card and re-review outcomes', () => {
  const prototype = fs.readFileSync(new URL('../docs/审查轮次与日志原型.html', import.meta.url), 'utf8');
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
      if (pattern.test(lines[i])) {
        violations.push(`${name} declared at line ${line} but read at line ${i + 1}: ${lines[i].trim().slice(0, 120)}`);
        break;
      }
    }
  }
  assert.deepEqual(violations, [], 'const read before declaration:\n' + violations.join('\n'));
});
