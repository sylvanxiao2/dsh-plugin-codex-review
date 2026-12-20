import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8');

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
  assert.match(panel, /tabButton\('logs', '审查日志', logs\.length\)/);
  assert.match(panel, /if \(settingsOpen\) pane = settingsPane;\s*else if \(activeTab === 'logs'\) pane = logsPane;/);
  assert.match(panel, /ref: logRef, role: 'log', 'data-codex-review-log': 'true'/);
  assert.match(panel, /flex: '1 1 auto', minHeight: 0, overflowY: 'auto',\s*fontFamily:/);
  assert.doesNotMatch(panel, /maxHeight: 190/);
  assert.match(panel, /\}, \[logs\.length, prUrl, activeTab\]\);/);
  assert.match(panel, /setActiveTab\('review'\);\s*setSettingsOpen\(false\);/);
  assert.match(panel, /'data-codex-review-scroll': 'true'/);
  assert.match(panel, /marginTop: 14/);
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
