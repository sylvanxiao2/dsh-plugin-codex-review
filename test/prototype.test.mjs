import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Headless Chromium smoke test for the self-contained prototype. No npm
// dependencies: Node 24's global WebSocket talks CDP directly to Chrome.
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../docs');
const prototypeUrl = pathToFileURL(path.join(docs, '原型.html')).href + '?proto=main';
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chrome = chromeCandidates.find((candidate) => existsSync(candidate));
if (!chrome) {
  console.error('PROTOTYPE_TEST_SKIPPED: Chrome/Edge not found; set CHROME_PATH to run it');
  process.exit(0);
}

const profile = mkdtempSync(path.join(tmpdir(), 'codex-review-prototype-'));
const child = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--disable-background-networking', '--hide-scrollbars',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { cwd: profile, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
const cleanup = () => {
  // Kill the whole process tree: Chromium spawns renderer/GPU children that
  // can outlive the root process and keep their working directory locked.
  if (child.pid && process.platform === 'win32') {
    try { spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); } catch { /* already exited */ }
  } else {
    try { child.kill('SIGKILL'); } catch { /* already exited */ }
  }
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Windows may hold a lock briefly */ }
};
process.on('exit', cleanup);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const port = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Chrome did not open a DevTools port')), 15000);
  let buffer = '';
  child.stderr.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const match = buffer.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (match) { clearTimeout(timer); resolve(Number(match[1])); }
  });
  child.once('exit', (code) => reject(new Error(`Chrome exited early (${code})`)));
});
const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const page = targets.find((target) => target.type === 'page');
assert(page, 'No page target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', () => reject(new Error('CDP WebSocket failed')), { once: true });
});
let nextId = 1;
const pending = new Map();
const pageErrors = [];
ws.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const waiter = pending.get(message.id);
    if (waiter) {
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
    }
  } else if (message.method === 'Runtime.exceptionThrown') {
    pageErrors.push(message.params.exceptionDetails?.text || 'page exception');
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
};
const state = () => evaluate('window.CodeReviewPrototype.getState()');
const click = (selector) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('missing ${selector}'); el.click(); return true; })()`);
const switchTab = (key) => click(`[data-testid="local-tab-${key}"]`);
const loadScenario = (key) => evaluate(`window.CodeReviewPrototype.loadScenario(${JSON.stringify(key)})`);
const setSurface = (value) => evaluate(`window.CodeReviewPrototype.setSurface(${JSON.stringify(value)})`);
const openCenter = () => click('#review-trigger');
const waitFor = async (predicate, label, timeout = 12000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await state();
    if (predicate(value)) return value;
    await sleep(80);
  }
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(await state())}`);
};
const screenshot = async (name) => {
  await sleep(260); // let the 160ms panel-in animation reach full opacity
  const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  mkdirSync(path.join(docs, 'assets'), { recursive: true });
  writeFileSync(path.join(docs, 'assets', name), Buffer.from(data, 'base64'));
};

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push(name); console.log(`PASS prototype ${name}`); }
  catch (error) { console.error(`FAIL prototype ${name}: ${error.message}`); process.exitCode = 1; throw error; }
};

try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: prototypeUrl });
  for (let attempt = 0; attempt < 80; attempt++) {
    if (await evaluate('Boolean(window.CodeReviewPrototype)')) break;
    await sleep(100);
  }
  assert(await evaluate('Boolean(window.CodeReviewPrototype)'), 'Prototype API did not load');
  await setSurface('v1'); // legacy 21 checks exercise the v1 floating-surface surface

  await check('initial desktop view and dialog semantics', async () => {
    let snapshot = await state();
    assert(snapshot.open === false && snapshot.scenario === 'codex-default', 'Unexpected initial state');
    assert(await evaluate(`document.querySelector('#review-trigger').getAttribute('aria-expanded') === 'false'`), 'Trigger should start collapsed');
    await click('#review-trigger');
    snapshot = await state();
    assert(snapshot.open === true, 'Panel did not open');
    assert(await evaluate(`document.querySelector('[data-testid="review-panel"]').getAttribute('role') === 'dialog'`), 'Panel is not a dialog');
    assert(await evaluate(`document.querySelector('#review-trigger').getAttribute('aria-expanded') === 'true'`), 'Trigger aria-expanded should be true');
    await screenshot('prototype-desktop.png');
  });

  await check('Codex flow reaches awaiting_merge, two-step merge and details', async () => {
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await click('[data-action="start"]');
    let snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'awaiting_merge');
    assert(snapshot.snapshot.engine === 'codex', 'Expected Codex engine');
    assert(snapshot.snapshot.commits.length >= 1, 'Expected at least one fix commit');
    await click('[data-action="merge"]');
    snapshot = await state();
    assert(snapshot.confirmMerge === true && snapshot.snapshot.status === 'awaiting_merge', 'First merge click must only arm confirmation');
    await click('[data-action="back"]');
    assert((await state()).confirmMerge === false, 'Back should disarm confirmation');
    await click('[data-action="merge"]');
    await click('[data-action="confirm"]');
    snapshot = await state();
    assert(snapshot.snapshot.status === 'merged' && snapshot.snapshot.merged === true, 'Merge confirmation did not finish');
    await click('[data-action="toggle"]');
    assert((await state()).expanded === true, 'Details did not expand');
    assert(await evaluate(`Boolean(document.querySelector('[data-testid="findings"]'))`), 'Findings not rendered');
    assert(await evaluate(`Boolean(document.querySelector('[data-testid="logs"]'))`), 'Logs not rendered');
  });

  await check('DSH fallback scenario completes without Codex', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('dsh-fallback')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await click('[data-action="start"]');
    const snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'DSH awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh' && snapshot.snapshot.engineLabel.includes('DSH'), 'Expected DSH engine');
  });

  await check('Codex model is a dropdown that follows the real CLI default and applies an explicit choice', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    if (!(await state()).open) await click('#review-trigger');
    assert(await evaluate(`window.CodeReviewPrototype.version === '3.0.0'`), 'Prototype version should be 3.0.0');
    await switchTab('model');
    const info = await evaluate(`(() => {
      const select = document.querySelector('[data-testid="model-settings"] #codex-model');
      return {
        tag: select.tagName,
        options: [...select.options].map((option) => ({ value: option.value, text: option.textContent })),
        hint: document.querySelector('[data-testid="panel-codex-model-hint"]').textContent,
        status: document.querySelector('[data-testid="panel-codex-catalog-state"]').textContent,
        disabled: select.disabled,
      };
    })()`);
    assert(info.tag === 'SELECT', 'Codex model should render as a select, not a free-text input');
    assert(info.options[0].value === '__follow_default__' && info.options[0].text.includes('跟随 CLI 默认') && info.options[0].text.includes('GPT-6.2-Sol') && info.options[0].text.includes('gpt-6.2-sol'), `Default option should show the catalog actual default, got: ${JSON.stringify(info.options[0])}`);
    assert(info.options.some((option) => option.value === 'gpt-6.3-astra') && info.options.some((option) => option.value === 'gpt-6-sol'), 'Catalog models should populate the dropdown');
    assert(info.options.some((option) => option.value === 'gpt-6-luna') && !info.options.some((option) => option.value === 'gpt-5.6-sol'), 'Catalog visibility flags should be respected');
    assert(!info.options.some((option) => /Reserve|codex-auto-review|gpt-5\.6-sol/i.test(option.value + option.text)), 'Hidden catalog models should not be listed');
    assert(info.options.some((option) => option.value === '__custom__'), 'Custom model entry should be available');
    assert(info.options.filter((option) => /^gpt-/.test(option.value)).length === 9, 'Nine visible catalog models expected');
    assert(info.hint.includes('跟随 CLI 默认') && info.hint.includes('不传 -m') && info.hint.includes('当前默认值'), `Default hint should explain -m omission, got: ${info.hint}`);
    assert(info.status.includes('model/list') && info.status.includes('已就绪') && info.disabled === false, 'Ready catalog status should be visible and enabled');
    await screenshot('prototype-codex-model-dropdown.png');
    await evaluate(`(() => { const select = document.querySelector('#codex-model'); select.value = 'gpt-6-sol'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('[data-action="save-model"]');
    let snapshot = await state();
    assert(snapshot.reviewConfig.model === 'gpt-6-sol' && snapshot.configSaved.includes('下次审查即生效'), 'Explicit Codex model was not saved');
    assert(await evaluate(`document.querySelector('#codex-model').value === 'gpt-6-sol'`), 'Explicit choice should stay selected after save');
    assert(await evaluate(`document.querySelector('[data-testid="panel-codex-model-hint"]').textContent.includes('-m gpt-6-sol')`), 'Explicit choice hint should mention -m');
    await click('[data-action="start"]');
    snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'configured Codex review awaiting_merge');
    assert(snapshot.snapshot.engine === 'codex' && snapshot.snapshot.model === 'gpt-6-sol', 'Saved explicit Codex model was not applied to the review');
  });

  await check('Codex custom entry validates, is shared by panel and PR drawer, and DSH-only keeps the saved choice', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    if (!(await state()).open) await click('#review-trigger');
    await switchTab('model');
    await evaluate(`(() => { const select = document.querySelector('#codex-model'); select.value = '__custom__'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert(await evaluate(`Boolean(document.querySelector('#codex-custom-model'))`), 'Choosing custom should reveal the custom slug input');
    await click('[data-action="save-model"]');
    let snapshot = await state();
    assert(snapshot.modelError.includes('请输入自定义模型 ID') && snapshot.configSaved === '', 'Empty custom slug must be rejected with an inline error');
    assert(await evaluate(`document.querySelector('#panel-codex-model-error').getAttribute('role') === 'alert'`), 'Custom validation error should be announced as an alert');
    await evaluate(`(() => { const input = document.querySelector('#codex-custom-model'); input.value = 'bad slug'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="save-model"]');
    snapshot = await state();
    assert(snapshot.modelError.includes('不能包含空白') && snapshot.codexCustomOpen === true, 'Whitespace custom slug must stay in edit mode with an error');
    await evaluate(`(() => { const input = document.querySelector('#codex-custom-model'); input.value = 'private-codex-prod'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="save-model"]');
    snapshot = await state();
    assert(snapshot.reviewConfig.model === 'private-codex-prod' && snapshot.configSaved.includes('下次审查即生效') && snapshot.modelError === '' && snapshot.codexCustomOpen === false, 'Valid custom slug was not saved');
    assert(await evaluate(`document.querySelector('#codex-model').value === '__stored__' && document.querySelector('#codex-model option:checked').textContent.includes('不在目录')`), 'Saved custom slug outside the catalog should stay visible as the stored choice');
    assert(await evaluate(`document.querySelector('[data-testid="panel-codex-model-hint"]').textContent.includes('-m private-codex-prod')`), 'Stored custom hint should explain the -m argument');
    await click('#open-drawer');
    snapshot = await state();
    assert(snapshot.reviewConfig.model === 'private-codex-prod' && snapshot.prDrawerOpen === true, `Opening PR drawer should not lose the saved custom slug (model=${JSON.stringify(snapshot.reviewConfig.model)}, modelError=${JSON.stringify(snapshot.modelError)}, prDrawerOpen=${snapshot.prDrawerOpen}, open=${snapshot.open})`);
    assert(await evaluate(`document.querySelector('#pr-codex-model').value === '__stored__' && document.querySelector('#pr-codex-model option:checked').textContent.includes('private-codex-prod')`), 'PR drawer should reflect the same saved custom slug');
    await screenshot('prototype-pr-codex-model.png');
    await evaluate(`(() => { const select = document.querySelector('#review-engine'); select.value = 'dsh'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    snapshot = await state();
    assert(snapshot.reviewConfig.engine === 'dsh' && snapshot.reviewConfig.model === 'private-codex-prod', 'DSH-only should not clear the saved Codex model');
    const disabled = await evaluate(`(() => {
      const panel = document.querySelector('#codex-model');
      const pr = document.querySelector('#pr-codex-model');
      const state = window.CodeReviewPrototype.getState();
      return { panel: panel.disabled, pr: pr.disabled, panelHint: document.querySelector('[data-testid="panel-codex-model-hint"]').textContent, prHint: document.querySelector('[data-testid="pr-codex-model-hint"]').textContent, cfg: state.reviewConfig };
    })()`);
    assert(disabled.panel === true && disabled.pr === true, 'Codex model controls should be disabled under DSH-only');
    assert(disabled.panelHint.includes('不会生效') && disabled.panelHint.includes('已保存选择保持不变') && disabled.prHint.includes('不会生效'), 'DSH-only explanation should be visible in both entry points');
    assert(disabled.cfg.model === 'private-codex-prod', 'DSH-only state should keep the saved Codex model');
    await evaluate(`(() => { const select = document.querySelector('#pr-engine'); select.value = 'codex'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert(await evaluate(`document.querySelector('#pr-codex-model').disabled === false && document.querySelector('#pr-engine').value === 'codex'`), 'PR drawer engine change should re-enable the Codex selector');
    await evaluate(`(() => { const select = document.querySelector('#pr-codex-model'); select.value = '__custom__'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert(await evaluate(`Boolean(document.querySelector('#pr-codex-custom-model'))`), 'PR drawer custom option should reveal its own custom input');
    await evaluate(`(() => { const input = document.querySelector('#pr-codex-custom-model'); input.value = 'my-pr-codex'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="pr-save-model"]');
    snapshot = await state();
    assert(snapshot.reviewConfig.engine === 'codex' && snapshot.reviewConfig.model === 'my-pr-codex' && snapshot.configSaved.includes('下次 PR 审查即生效'), 'PR drawer custom save was not persisted');
    assert(await evaluate(`document.querySelector('#codex-model').value === '__stored__' && document.querySelector('#codex-model option:checked').textContent.includes('my-pr-codex')`), 'Panel should reflect the PR drawer save');
    await click('[data-action="drawer-close"]');
    assert((await state()).prDrawerOpen === false, 'PR drawer should close after the shared-state check');
  });

  await check('Codex catalog loading, cached and unavailable states degrade honestly without clearing saved settings', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    if (!(await state()).open) await click('#review-trigger');
    await switchTab('model');
    await evaluate(`window.CodeReviewPrototype.setCodexCatalogMode('cached')`);
    const cached = await evaluate(`(() => ({ status: document.querySelector('[data-testid="panel-codex-catalog-state"]').textContent, hint: document.querySelector('[data-testid="panel-codex-model-hint"]').textContent, values: [...document.querySelectorAll('#codex-model option')].map((option) => option.value), defaultText: document.querySelector('#codex-model option').textContent }))()`);
    assert(cached.status.includes('目录查询失败') && cached.status.includes('上次成功缓存') && cached.status.includes('2026-12-22 10:58'), `Cached status should be explicit, got: ${cached.status}`);
    assert(cached.values.filter((value) => /^gpt-/.test(value)).length === 7 && !cached.values.includes('gpt-6-luna'), 'Cached catalog should use the cached subset');
    assert(cached.defaultText.includes('GPT-6.2-Sol') && cached.hint.includes('不传 -m'), 'Cached catalog should still show the cached default and omit -m when following it');
    await screenshot('prototype-codex-catalog-cached.png');
    await evaluate(`window.CodeReviewPrototype.setCodexCatalogMode('unavailable')`);
    const unavailable = await evaluate(`(() => ({ status: document.querySelector('[data-testid="panel-codex-catalog-state"]').textContent, hint: document.querySelector('[data-testid="panel-codex-model-hint"]').textContent, values: [...document.querySelectorAll('#codex-model option')].map((option) => ({ value: option.value, text: option.textContent })), disabled: document.querySelector('#codex-model').disabled }))()`);
    assert(unavailable.status.includes('目录不可用'), `Unavailable status missing: ${unavailable.status}`);
    assert(unavailable.values.length === 2 && unavailable.values[0].value === '__follow_default__' && unavailable.values[0].text.includes('当前默认未知'), 'Unavailable catalog should not invent a default or model entries');
    assert(unavailable.values[1].value === '__custom__' && unavailable.hint.includes('跟随 CLI 默认') && unavailable.hint.includes('不传 -m'), 'Unavailable catalog should still allow following the default or entering a custom ID');
    assert(unavailable.disabled === false, 'Following the default should stay enabled when the catalog is unavailable');
    await screenshot('prototype-codex-catalog-unavailable.png');
    await evaluate(`(() => { const select = document.querySelector('#codex-model'); select.value = '__custom__'; select.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await evaluate(`(() => { const input = document.querySelector('#codex-custom-model'); input.value = 'gpt-6-sol'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="save-model"]');
    let snapshot = await state();
    assert(snapshot.reviewConfig.model === 'gpt-6-sol' && await evaluate(`document.querySelector('#codex-model').value === '__stored__'`), 'Custom entry should save while the catalog is unavailable');
    await evaluate(`window.CodeReviewPrototype.setCodexCatalogMode('ready')`);
    assert(await evaluate(`document.querySelector('#codex-model').value === 'gpt-6-sol'`), 'Saved slug should resolve to its explicit catalog entry when the catalog becomes ready');
    await evaluate(`window.CodeReviewPrototype.setCodexCatalogMode('loading')`);
    snapshot = await state();
    assert(snapshot.reviewConfig.model === 'gpt-6-sol', 'Loading the catalog should not clear the saved slug');
    assert(await evaluate(`document.querySelector('#codex-model').disabled === true && document.querySelector('[data-testid="panel-codex-catalog-state"]').textContent.includes('正在读取')`), 'Loading state should disable editing and say it is loading');
    await evaluate(`window.CodeReviewPrototype.setCodexCatalogMode('ready')`);
    assert(await evaluate(`document.querySelector('#codex-model').disabled === false && document.querySelector('#codex-model').value === 'gpt-6-sol'`), 'Returning to ready should restore the explicit choice');
  });

  await check('every native select option and optgroup has an opaque dark background in real Chromium', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    if (!(await state()).open) await click('#review-trigger');
    await switchTab('model');
    const result = await evaluate(`(() => {
      const panel = document.querySelector('[data-testid="review-panel"]');
      const panelBg = getComputedStyle(panel).backgroundColor;
      const selects = [...document.querySelectorAll('select')];
      const bad = [];
      for (const select of selects) {
        const entries = [{ label: select.id + ' [select]', style: getComputedStyle(select) }];
        for (const option of select.options) entries.push({ label: select.id + ' [option:' + option.value + ']', style: getComputedStyle(option) });
        for (const group of select.querySelectorAll('optgroup')) entries.push({ label: select.id + ' [optgroup:' + group.label + ']', style: getComputedStyle(group) });
        for (const entry of entries) {
          const bg = entry.style.backgroundColor;
          const match = bg.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
          if (!match || Number(match[4] ?? 1) < 1 || [match[1], match[2], match[3]].some((v) => Number(v) > 100)) bad.push(entry.label + ':background=' + bg);
          if (entry.style.colorScheme !== 'dark') bad.push(entry.label + ':colorScheme=' + entry.style.colorScheme);
          if (!entry.style.color || entry.style.color === 'transparent') bad.push(entry.label + ':color=' + entry.style.color);
        }
      }
      return { panelBg, selectCount: selects.length, bad };
    })()`);
    assert(result.selectCount >= 8, 'Expected all native selects on the page');
    assert(result.bad.length === 0, `Native select theme check failed: ${JSON.stringify(result.bad)}`);
    await screenshot('prototype-native-select-dark.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 600, height: 900, deviceScaleFactor: 1, mobile: false });
    const narrow = await evaluate(`(() => {
      const grid = document.querySelector('[data-testid="model-settings"]');
      const button = document.querySelector('[data-testid="save-model"]');
      return { columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length, gridWidth: grid.getBoundingClientRect().width, buttonWidth: button.getBoundingClientRect().width };
    })()`);
    assert(narrow.columns === 1, `Narrow model settings should stack vertically, got ${narrow.columns} columns`);
    assert(narrow.buttonWidth > narrow.gridWidth * 0.8, 'Save button should occupy its own full-width row on narrow screens');
    await screenshot('prototype-model-settings-narrow.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  });

  await check('DSH provider/model are cascading selects that reset model and save the full combination', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    if (!(await state()).open) await click('#review-trigger');
    await switchTab('model');
    await evaluate(`(() => { const s = document.querySelector('#review-engine'); s.value = 'dsh'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const shape = await evaluate(`(() => ({
      providerTag: document.querySelector('#dsh-provider').tagName,
      modelTag: document.querySelector('#dsh-model').tagName,
      providerOptions: [...document.querySelector('#dsh-provider').options].map((o) => ({ value: o.value, text: o.textContent })),
      modelDisabled: document.querySelector('#dsh-model').disabled,
      note: document.querySelector('[data-testid="dsh-cascade-note"]').textContent,
      labels: [document.querySelector('#dsh-provider').getAttribute('aria-label'), document.querySelector('#dsh-model').getAttribute('aria-label')],
    }))()`);
    assert(shape.providerTag === 'SELECT' && shape.modelTag === 'SELECT', 'DSH provider/model must be native selects');
    assert(shape.providerOptions[0].value === '' && shape.providerOptions[0].text.includes('跟随当前会话模型'), 'Provider first option should follow the current session model');
    assert(shape.providerOptions.some((o) => o.value === 'workbuddy-global') && shape.providerOptions.some((o) => o.value === 'codex-partner'), 'Provider catalog should list realistic groups');
    assert(shape.modelDisabled === true, 'Model select should be disabled until a provider is chosen');
    assert(shape.note.includes('级联示意') && shape.note.includes('单一合并选择'), 'Prototype-only cascade disclosure is missing');
    assert(shape.labels.every((label) => label && label.includes('DSH')), 'Selects need readable aria-labels');

    await evaluate(`(() => { const s = document.querySelector('#dsh-provider'); s.value = 'workbuddy-global'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    let snapshot = await state();
    assert(snapshot.reviewConfig.reviewModelSelection.provider === 'workbuddy-global', 'Provider change was not stored');
    assert(snapshot.reviewConfig.reviewModelSelection.model === '' && snapshot.reviewConfig.reviewModelSelection.reasoningEffort === '', 'Provider switch must clear model and reasoningEffort');
    assert(snapshot.notice.includes('已切换 provider') && snapshot.notice.includes('请重新选择模型'), 'Provider switch needs readable feedback');
    const modelInfo = await evaluate(`(() => { const s = document.querySelector('#dsh-model'); return { disabled: s.disabled, values: [...s.options].map((o) => o.value), groups: [...s.querySelectorAll('optgroup')].map((g) => g.label) }; })()`);
    assert(modelInfo.disabled === false && modelInfo.values[0] === '', 'Model select should open with a follow-session option');
    assert(modelInfo.values.includes('deepseek-v4.1-flash') && !modelInfo.values.includes('gpt-6.2-sol'), 'Model options must be filtered by the chosen provider');
    assert(modelInfo.groups.some((label) => label.includes('WorkBuddy Global')), 'Model options should expose a readable provider group');

    await evaluate(`(() => { const s = document.querySelector('#dsh-model'); s.value = 'deepseek-v4.1-flash'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('[data-action="save-model"]');
    snapshot = await state();
    assert(snapshot.modelError === '', `Unexpected save error: ${snapshot.modelError}`);
    assert(snapshot.configSaved.includes('workbuddy-global') && snapshot.configSaved.includes('deepseek-v4.1-flash') && snapshot.configSaved.includes('下次审查即生效'), 'Save confirmation should name the provider+model combination');
    await click('[data-action="start"]');
    snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'configured DSH review awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh', 'Saved DSH engine was not applied');
    assert(snapshot.snapshot.modelSelection.provider === 'workbuddy-global' && snapshot.snapshot.modelSelection.model === 'deepseek-v4.1-flash', 'Saved DSH combination was not applied to the review');
  });

  await check('DSH follow-session reset, half-config validation, and catalog degradation keep saved values visible', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    if (!(await state()).open) await click('#review-trigger');
    await switchTab('model');
    const change = (id, value) => evaluate(`(() => { const s = document.querySelector('#${id}'); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await change('dsh-provider', 'workbuddy-global');
    await change('dsh-model', 'deepseek-v4.1-flash');
    await click('[data-action="save-model"]');
    assert((await state()).configSaved.includes('deepseek-v4.1-flash'), 'Initial full configuration was not saved');

    await change('dsh-provider', 'codex-partner');
    let snapshot = await state();
    assert(snapshot.reviewConfig.reviewModelSelection.model === '' && snapshot.reviewConfig.reviewModelSelection.reasoningEffort === '', 'Second provider switch must not retain the old model');
    await click('[data-action="save-model"]');
    snapshot = await state();
    assert(snapshot.modelError.includes('同时') && snapshot.modelErrorTarget === 'dsh', `Half configuration should be rejected, got: ${snapshot.modelError}`);
    assert(snapshot.configSaved === '', 'Half configuration must not report success');
    assert(await evaluate(`document.querySelector('[data-testid="dsh-model-error"]').getAttribute('role') === 'alert'`), 'DSH validation error should be an alert');

    await change('dsh-provider', '');
    snapshot = await state();
    const selection = snapshot.reviewConfig.reviewModelSelection;
    assert(selection.provider === '' && selection.model === '' && selection.reasoningEffort === '', 'Follow-session option must clear provider, model and reasoningEffort');
    assert(snapshot.notice.includes('跟随当前会话模型'), 'Follow-session feedback missing');
    assert(await evaluate(`document.querySelector('#dsh-model').disabled === true`), 'Model select should stay disabled while following the session');

    await change('dsh-provider', 'workbuddy-global');
    await change('dsh-model', 'deepseek-v4.1-flash');
    await click('[data-action="save-model"]');
    await evaluate(`window.CodeReviewPrototype.setDshCatalogMode('empty')`);
    const degraded = await evaluate(`(() => {
      const provider = document.querySelector('#dsh-provider');
      const model = document.querySelector('#dsh-model');
      return {
        status: document.querySelector('[data-testid="dsh-catalog-state"]').textContent,
        saveDisabled: document.querySelector('[data-testid="save-model"]').disabled,
        providerDisabled: provider.disabled,
        modelDisabled: model.disabled,
        providerOption: provider.options[provider.selectedIndex].textContent,
        modelOption: model.options[model.selectedIndex].textContent,
      };
    })()`);
    assert(degraded.status.includes('目录为空') && !degraded.status.includes('正在读取'), `Empty catalog should explain itself plainly, got: ${degraded.status}`);
    assert(degraded.saveDisabled && degraded.providerDisabled && degraded.modelDisabled, 'Empty catalog should disable editing and saving');
    assert(degraded.providerOption.includes('不在目录') && degraded.modelOption.includes('不在目录'), 'Saved values missing from the catalog must stay visible as read-only options');
    assert((await state()).reviewConfig.reviewModelSelection.model === 'deepseek-v4.1-flash', 'Catalog failure must not silently drop saved values');

    await evaluate(`window.CodeReviewPrototype.setDshCatalogMode('unavailable')`);
    const unavailable = await evaluate(`(() => ({
      status: document.querySelector('[data-testid="dsh-catalog-state"]').textContent,
      saveDisabled: document.querySelector('[data-testid="save-model"]').disabled,
      providerOption: document.querySelector('#dsh-provider').options[document.querySelector('#dsh-provider').selectedIndex].textContent,
    }))()`);
    assert(unavailable.status.includes('读取失败') && !unavailable.status.includes('正在读取'), `Read failure should be explicit, got: ${unavailable.status}`);
    assert(unavailable.saveDisabled && unavailable.providerOption.includes('不在目录'), 'Read failure should disable saving and keep saved values visible');
    await evaluate(`window.CodeReviewPrototype.setDshCatalogMode('ready')`);
    assert(await evaluate(`document.querySelector('[data-testid="save-model"]').disabled === false && document.querySelector('#dsh-provider').value === 'workbuddy-global'`), 'Restoring the catalog should re-enable saving and the saved provider');
  });

  await check('Codex model rejection auto-falls back to DSH', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-model-fallback')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await click('[data-action="start"]');
    const snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'model fallback awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh' && snapshot.snapshot.engineLabel.includes('DSH'), 'Codex model failure should switch to DSH');
    assert(snapshot.snapshot.logs.some((line) => line.includes('model is not supported when using Codex with a ChatGPT account')), 'Codex rejection log missing');
    assert(snapshot.snapshot.logs.some((line) => line.includes('自动回退 DSH 模型')), 'Fallback log missing');
  });

  await check('Codex usage limit auto-falls back to DSH', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-usage-fallback')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await click('[data-action="start"]');
    const snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'usage fallback awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh' && snapshot.snapshot.engineLabel.includes('DSH'), 'Codex usage limit should switch to DSH');
    assert(snapshot.snapshot.logs.some((line) => line.includes("You've hit your usage limit")), 'Usage limit log missing');
    assert(snapshot.snapshot.logs.some((line) => line.includes('自动回退 DSH 模型')), 'Fallback log missing');
  });

  await check('remote PR scenario auto-starts from the code review page', async () => {
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await evaluate(`window.CodeReviewPrototype.loadScenario('remote-pr')`);
    let snapshot = await state();
    assert(snapshot.notice.includes('自动审查已开始'), 'PR detection notice missing');
    assert(snapshot.notice.includes('审查历史'), 'PR overlay history affordance missing');
    snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'remote PR awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh', 'Remote PR auto-start should use the DSH fallback engine');
  });

  await check('built-in PR card action scopes review to the selected PR', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('multi-pr')`);
    if (!(await state()).open) await click('#review-trigger');
    const rows = await evaluate(`document.querySelectorAll('[data-testid="pr-row"]').length`);
    assert(rows === 4, 'Multi-PR list should show four PR rows');
    const text = await evaluate(`document.querySelector('[data-testid="pr-list"]').innerText`);
    assert(text.includes('4 个 PR · 卡片动作审查当前 PR'), 'Built-in PR card action label missing');
    assert(text.includes('点击 PR 卡片的 Codex 审查只影响当前审查目标'), 'Selection scope explanation missing');
    const drawer = await evaluate(`document.querySelector('[data-testid="review-panel"]').innerText`);
    assert(!drawer.includes('评审列表'), 'Review drawer must not contain the PR list');
    await click('[data-action="select-pr"][data-index="0"]');
    const selected = await evaluate(`document.querySelector('[data-testid="pr-row"].selected').innerText`);
    assert(selected.includes('#43'), 'Clicking a built-in PR card action should select that PR');
    const snapshot = await state();
    assert(snapshot.prList.length === 4, 'Prototype state should retain the PR list');
  });

  await check('non-Git warning and repository switch', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('non-git')`);
    let snapshot = await state();
    assert(snapshot.repoIsGit === false && snapshot.notice.includes('不是 Git 仓库'), 'Non-Git warning missing');
    await evaluate(`(() => { const input = document.querySelector('#repo-input'); input.value = 'C:\\\\work\\\\shop-api'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="apply-repo"]');
    snapshot = await state();
    assert(snapshot.repoIsGit === true && snapshot.notice === '', 'Switching to Git repo failed');
  });

  await check('running task cancel and Esc/backdrop close', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    await click('[data-action="start"]');
    await click('[data-action="cancel"]');
    assert((await state()).snapshot.status === 'cancelled', 'Cancel did not stop the task');
    await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    assert((await state()).open === false, 'Escape did not close panel');
    await click('#review-trigger');
    await click('[data-action="close"]');
    assert((await state()).open === false, 'Close button did not close panel');
  });

  await check('narrow viewport keeps dialog inside viewport', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(`window.CodeReviewPrototype.loadScenario('non-git')`);
    await click('#review-trigger');
    const rect = await evaluate(`(() => { const r = document.querySelector('[data-testid="review-panel"]').getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width, viewport: window.innerWidth }; })()`);
    assert(rect.left >= 0 && rect.right <= rect.viewport + 1, `Dialog overflows narrow viewport: ${JSON.stringify(rect)}`);
    await screenshot('prototype-mobile.png');
    await send('Emulation.clearDeviceMetricsOverride');
  });

  await check('fixing display shows current fix target in headline, meta and findings chip', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('fixing-display')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    if (!(await state()).open) await click('#review-trigger');
    // fixing-display 场景加载后已进入 running/fixing 阶段（docs/原型.html?proto=rounds 的 loadScenario），
    // 此时「开始审查」按钮不渲染，无需也不能再点它。
    const snapshot = await waitFor((s) => s.snapshot?.phase === 'fixing', 'fixing phase');
    assert(snapshot.snapshot.status === 'running', 'Fixing scenario should be running');
    assert(snapshot.snapshot.phase === 'fixing', 'Expected fixing phase');
    assert(snapshot.snapshot.blockingFindings.length === 2, 'Expected 2 blocking findings');

    // 场景直接加载 fixing 快照，expanded 为 false；需点「详情」展开才能读到 meta/findings。
    await click('[data-action="toggle"]');
    assert((await state()).expanded === true, 'Details should be expanded');

    // Headline 追加正在修复标题（多个阻塞时显示第一个 + 省略号）
    const headline = await evaluate(`document.querySelector('[data-testid="headline"]').innerText`);
    assert(headline.includes('· 正在修复：'), `Headline should show current fix target, got: ${headline}`);
    assert(headline.includes('折扣大于小计时结算总额可能为负…'), `Headline should show first blocking title with ellipsis, got: ${headline}`);

    // Meta 行显示本轮修复目标（最多 3 个，超出省略）
    const metaText = await evaluate(`document.querySelector('[data-testid="review-panel"] .details .meta-row').innerText`);
    assert(metaText.includes('本轮修复目标：'), `Meta row should show fix targets, got: ${metaText}`);
    assert(metaText.includes('折扣大于小计时结算总额可能为负 · 令牌并发刷新可能覆盖新令牌'), `Meta row should list both blocking titles, got: ${metaText}`);

    // Findings 卡片：2 个阻塞项显示蓝色 Chip，1 个非阻塞项不显示
    const fixingChips = await evaluate(`document.querySelectorAll('.fixing-chip').length`);
    assert(fixingChips === 2, `Expected 2 fixing chips for 2 blocking findings, got: ${fixingChips}`);
    const highLoc = await evaluate(`document.querySelector('.finding .finding-loc').innerText`);
    assert(highLoc.includes('src/checkout/coupon.ts:42'), `First finding loc should be coupon.ts:42, got: ${highLoc}`);

    await screenshot('prototype-fixing-display.png');
  });

  await check('local workbench shows steps, round timeline and issue ledger in the review tab', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('local-workbench')`);
    if (!(await state()).open) await click('#review-trigger');
    let snapshot = await state();
    assert(snapshot.localTab === 'review' && snapshot.snapshot.status === 'awaiting_merge', 'Local workbench should open on the review tab');
    const view = await evaluate(`(() => ({
      tabs: [...document.querySelectorAll('[role="tab"][data-action="local-tab"]')].map((tab) => ({ id: tab.id, selected: tab.getAttribute('aria-selected'), controls: Boolean(document.getElementById(tab.getAttribute('aria-controls'))) })),
      steps: document.querySelectorAll('[data-testid="workbench-step"]').length,
      reviews: document.querySelectorAll('[data-testid="review-round"]').length,
      fixes: document.querySelectorAll('[data-testid="fix-round"]').length,
      issues: document.querySelectorAll('[data-testid="issue-row"]').length,
      repo: Boolean(document.querySelector('[data-testid="repo-input"]')),
      headline: Boolean(document.querySelector('[data-testid="headline"]')),
      buttons: [...document.querySelectorAll('[data-testid="panel-buttons"] [data-action]')].map((el) => el.getAttribute('data-action')),
      legacy: Boolean(document.querySelector('[data-testid="legacy-data-notice"]')),
    }))()`);
    assert(view.tabs.length === 3 && view.tabs[0].selected === 'true' && view.tabs[1].selected === 'false', `Three accessible tabs expected, got ${JSON.stringify(view.tabs)}`);
    assert(view.tabs.every((tab) => tab.controls), 'Each tab must control an existing tabpanel');
    assert(view.steps === 6, `Expected 6 step indicators, got ${view.steps}`);
    assert(view.reviews === 2 && view.fixes === 1, `Expected 2 review rounds and 1 fix round, got ${view.reviews}/${view.fixes}`);
    assert(view.issues === 2, `Expected 2 issue rows, got ${view.issues}`);
    assert(view.repo && view.headline && view.buttons.includes('refresh') && view.buttons.includes('merge') && view.buttons.includes('skip'), `Repo path, headline and state-appropriate controls must stay visible across tabs, got ${JSON.stringify(view.buttons)}`);
    assert(view.legacy === false, 'Structured snapshot should not show the legacy notice');
    await screenshot('prototype-local-workbench-review.png');
  });

  await check('local workbench logs group events, mask technical output and keep model settings separate', async () => {
    let snapshot = await state();
    await switchTab('logs');
    assert((await state()).localTab === 'logs', 'Switching to logs tab failed');
    const groups = await evaluate(`(() => ({
      groups: document.querySelectorAll('[data-testid="log-group"]').length,
      events: document.querySelectorAll('[data-testid="log-event"]').length,
      technicalHidden: [...document.querySelectorAll('[data-testid="log-technical"]')].every((el) => el.hidden),
      bodyHidden: [...document.querySelectorAll('.log-group-body')].every((el) => el.hidden),
      repo: Boolean(document.querySelector('[data-testid="repo-input"]')),
    }))()`);
    assert(groups.groups >= 2 && groups.events >= 6, `Grouped logs expected, got ${JSON.stringify(groups)}`);
    assert(groups.technicalHidden && groups.bodyHidden, 'Log groups and technical details must start collapsed');
    assert(groups.repo, 'Repo row must be visible on the logs tab');
    await click('[data-group="审查引擎#1"][data-action="toggle-log-group"]');
    assert(await evaluate(`[...document.querySelectorAll('.log-group-body')].some((el) => !el.hidden)`), 'Expanding a log group failed');
    await click('[data-group="审查引擎#2"][data-action="toggle-log-group"]');
    await click('[data-key="e6"][data-action="toggle-technical"]');
    const technical = await evaluate(`(() => {
      const visible = [...document.querySelectorAll('[data-testid="log-technical"]')].find((el) => !el.hidden);
      return visible ? visible.textContent : '';
    })()`);
    assert(technical.includes('[已脱敏]') && !technical.includes('sk-demo-secret') && !technical.includes('abcd1234'), `Technical output must be masked, got ${technical}`);
    const before = await state();
    await screenshot('prototype-local-workbench-logs.png');
    await switchTab('model');
    snapshot = await state();
    assert(snapshot.localTab === 'model' && JSON.stringify(snapshot.snapshot) === JSON.stringify(before.snapshot), 'Tab switching must not mutate the review snapshot');
    assert(await evaluate(`Boolean(document.querySelector('[data-testid="model-settings"] #codex-model')) && Boolean(document.querySelector('[data-testid="model-tab-note"]'))`), 'Model settings tab should contain the shared controls and notice');
    await screenshot('prototype-local-workbench-model.png');
  });

  await check('local workbench keyboard navigation and legacy snapshot fallback', async () => {
    await evaluate(`(() => { const tab = document.querySelector('[data-testid="local-tab-model"]'); tab.focus(); tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); })()`);
    assert((await state()).localTab === 'review', 'ArrowRight from the last tab should wrap to review');
    await evaluate(`(() => { const tab = document.querySelector('[data-testid="local-tab-review"]'); tab.focus(); tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); })()`);
    assert((await state()).localTab === 'model', 'End should focus the model tab');
    await switchTab('review');
    await evaluate(`window.CodeReviewPrototype.loadScenario('local-workbench-legacy')`);
    if (!(await state()).open) await click('#review-trigger');
    const legacy = await evaluate(`(() => ({
      localTab: window.CodeReviewPrototype.getState().localTab,
      notice: Boolean(document.querySelector('[data-testid="legacy-data-notice"]')),
      findings: Boolean(document.querySelector('[data-testid="findings"]')),
      commits: Boolean(document.querySelector('[data-testid="review-panel"] .details')),
      issueRows: document.querySelectorAll('[data-testid="issue-row"]').length,
    }))()`);
    assert(legacy.localTab === 'review' && legacy.notice && legacy.findings && legacy.commits && legacy.issueRows === 1, `Legacy fallback missing, got ${JSON.stringify(legacy)}`);
    await switchTab('logs');
    const legacyLogs = await evaluate(`(() => ({
      notice: Boolean(document.querySelector('[data-testid="legacy-logs-notice"]')),
      events: document.querySelectorAll('[data-testid="log-event"]').length,
    }))()`);
    assert(legacyLogs.notice && legacyLogs.events >= 1, `Legacy logs fallback missing, got ${JSON.stringify(legacyLogs)}`);
  });

  await check('prototype shows Codex fix timeout falling back to DSH in the same round', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('fix-timeout-fallback')`);
    if (!(await state()).open) await click('#review-trigger');
    const snapshot = await state();
    assert(snapshot.localTab === 'review' && snapshot.snapshot.status === 'awaiting_merge', 'Fallback scenario should show the successful terminal review state');
    assert(snapshot.snapshot.engine === 'dsh' && snapshot.snapshot.lastEngineFallback?.from === 'codex' && snapshot.snapshot.lastEngineFallback?.to === 'dsh' && snapshot.snapshot.lastEngineFallback?.kind === 'runtime', 'Fallback snapshot metadata should record Codex → DSH runtime fallback');
    assert(snapshot.snapshot.reviewRounds.length === 2 && snapshot.snapshot.fixRounds.length === 1 && snapshot.snapshot.fixRounds[0].round === 1, 'Fallback must reuse round 1 instead of adding a review or fix round');
    const view = await evaluate(`(() => ({
      reviews: document.querySelectorAll('[data-testid="review-round"]').length,
      fixes: document.querySelectorAll('[data-testid="fix-round"]').length,
      engineChip: document.querySelector('[data-testid="fix-engine-chip"]')?.textContent || '',
      fixRound: document.querySelector('[data-testid="fix-round"]')?.innerText || '',
      issueRows: document.querySelectorAll('[data-testid="issue-row"]').length,
      legacy: Boolean(document.querySelector('[data-testid="legacy-data-notice"]')),
      buttons: [...document.querySelectorAll('[data-testid="panel-buttons"] [data-action]')].map((el) => el.getAttribute('data-action')),
      scenarioOptions: [...document.querySelectorAll('#scenario-select option')].map((el) => el.value),
    }))()`);
    assert(view.reviews === 2 && view.fixes === 1 && view.issueRows === 1 && !view.legacy, `Structured fallback timeline expected, got ${JSON.stringify(view)}`);
    assert(view.engineChip === 'DSH 模型修复' && view.fixRound.includes('第 1 轮修复') && view.fixRound.includes('自动修复') && view.fixRound.includes('提交 d8e4a6f2c9'), `DSH fix engine chip and commit should be visible, got ${JSON.stringify(view.fixRound)}`);
    assert(view.buttons.includes('merge') && !view.buttons.includes('start'), `Terminal awaiting_merge controls expected, got ${JSON.stringify(view.buttons)}`);
    assert(view.scenarioOptions.includes('fix-timeout-fallback'), 'Fallback scenario should be selectable from the prototype scenario list');
    await screenshot('prototype-fix-timeout-fallback.png');

    await switchTab('logs');
    assert((await state()).localTab === 'logs', 'Switching to logs tab failed in fallback scenario');
    const logView = await evaluate(`(() => ({
      events: document.querySelectorAll('[data-testid="log-event"]').length,
      warnings: document.querySelectorAll('[data-testid="log-event"][data-level="warning"]').length,
      group: Boolean(document.querySelector('[data-testid="log-group"][data-group="自动修复#1"]')),
      hidden: [...document.querySelectorAll('.log-group-body')].every((el) => el.hidden),
      technicalHidden: [...document.querySelectorAll('[data-testid="log-technical"]')].every((el) => el.hidden),
    }))()`);
    assert(logView.events === 6 && logView.warnings === 2 && logView.group, `Structured fallback logs expected, got ${JSON.stringify(logView)}`);
    assert(logView.hidden && logView.technicalHidden, 'Log groups and technical details should start collapsed');
    await click('[data-testid="log-group"][data-group="自动修复#1"] [data-action="toggle-log-group"]');
    const warningTexts = await evaluate(`[...document.querySelectorAll('[data-testid="log-event"][data-level="warning"]')].map((el) => el.innerText)`);
    assert(warningTexts.length === 2 && warningTexts[0].includes('Codex 修复超时') && warningTexts[1].includes('已自动回退 DSH 模型 workbuddy-global/deepseek-v4.1-flash') && warningTexts[1].includes('不增加审查轮次'), `Fallback warning events should be visible and explain same-round fallback, got ${JSON.stringify(warningTexts)}`);
    await click('[data-key="fb2"][data-action="toggle-technical"]');
    const technical = await evaluate(`(() => { const toggle = document.querySelector('[data-key="fb2"][data-action="toggle-technical"]'); const pre = toggle?.nextElementSibling; return pre ? { hidden: pre.hidden, text: pre.textContent } : null; })()`);
    assert(technical && !technical.hidden && technical.text.includes('codex.timedOut=true'), `Timeout technical detail should expand only on demand, got ${JSON.stringify(technical)}`);
    await screenshot('prototype-fix-timeout-fallback-logs.png');
    await switchTab('review');
  });

  // ---- Phase 2: unified review center (v2) ----
  await check('v2 right center stays collapsed until the top 代码审查 trigger is clicked', async () => {
    await loadScenario('center-local-idle');
    const collapsed = await evaluate(`(() => ({
      visible: getComputedStyle(document.querySelector('#review-center')).display !== 'none',
      expanded: document.querySelector('#review-trigger').getAttribute('aria-expanded'),
      panel: document.querySelectorAll('#center-body [data-testid="review-panel"]').length,
      centerOpen: document.body.getAttribute('data-center-open'),
      mainWidth: Math.round(document.querySelector('.main').getBoundingClientRect().width),
      viewport: window.innerWidth,
    }))()`);
    assert(!collapsed.visible && collapsed.expanded === 'false' && collapsed.panel === 0 && collapsed.centerOpen === 'false', `Center should start collapsed: ${JSON.stringify(collapsed)}`);
    assert(collapsed.mainWidth >= collapsed.viewport - 1, `Conversation should use full width while center collapsed: ${JSON.stringify(collapsed)}`);
    await screenshot('prototype-center-collapsed.png');
    await openCenter();
    const opened = await evaluate(`(() => ({
      visible: getComputedStyle(document.querySelector('#review-center')).display !== 'none',
      width: Math.round(document.querySelector('#review-center').getBoundingClientRect().width),
      expanded: document.querySelector('#review-trigger').getAttribute('aria-expanded'),
      panel: document.querySelectorAll('#center-body [data-testid="review-panel"]').length,
      centerOpen: document.body.getAttribute('data-center-open'),
    }))()`);
    assert(opened.visible && opened.width === 359 && opened.expanded === 'true' && opened.panel === 1 && opened.centerOpen === 'true', `Trigger should reveal center: ${JSON.stringify(opened)}`);
    await screenshot('prototype-center-trigger-open.png');
    await openCenter();
    const closedAgain = await evaluate(`getComputedStyle(document.querySelector('#review-center')).display === 'none' && document.querySelector('#review-trigger').getAttribute('aria-expanded') === 'false'`);
    assert(closedAgain, 'Second trigger click should collapse center again');
  });

  await check('center right column mounts once with unique three-partition tablist', async () => {
    await setSurface('v2');
    await loadScenario('center-local-idle');
    await openCenter();
    const view = await evaluate(`(() => ({
      surface: window.CodeReviewPrototype.getState().surface,
      centerVisible: getComputedStyle(document.querySelector('#review-center')).display !== 'none',
      centerWidth: Math.round(document.querySelector('#review-center').getBoundingClientRect().width),
      nativeSelected: document.querySelector('.center-native-tab[aria-selected="true"]')?.getAttribute('data-native-tab'),
      tablists: document.querySelectorAll('[data-testid="local-tabs"]').length,
      tabs: [...document.querySelectorAll('[data-testid="local-tabs"] [role="tab"]')].map((el) => ({
        key: el.getAttribute('data-tab'), selected: el.getAttribute('aria-selected'),
        controls: el.getAttribute('aria-controls'), tabindex: el.getAttribute('tabindex'),
      })),
      controlsExist: [...document.querySelectorAll('[data-testid="local-tabs"] [role="tab"]')].every((el) => Boolean(document.getElementById(el.getAttribute('aria-controls')))),
      panelRoot: document.querySelector('#panel-root').children.length,
      drawerHidden: getComputedStyle(document.querySelector('#pr-drawer')).display === 'none',
      openDrawerHidden: getComputedStyle(document.querySelector('#open-drawer')).display === 'none',
    }))()`);
    assert(view.surface === 'v2' && view.centerVisible && view.centerWidth === 359, `Expected 359px v2 center, got ${JSON.stringify(view)}`);
    assert(view.nativeSelected === 'code-review' && view.tablists === 1 && view.tabs.length === 3 && view.controlsExist, `Expected unique three-partition tablist, got ${JSON.stringify(view)}`);
    assert(view.tabs[0].selected === 'true' && view.tabs[0].tabindex === '0' && view.tabs.slice(1).every((tab) => tab.tabindex === '-1'), `Expected roving tabindex, got ${JSON.stringify(view.tabs)}`);
    assert(view.panelRoot === 0 && view.drawerHidden && view.openDrawerHidden, 'v1 floating panel and PR drawer must stay hidden in center mode');
    await evaluate(`(() => { const el = document.querySelector('[data-testid="local-tab-review"]'); el.focus(); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); })()`);
    assert((await state()).localTab === 'logs', 'ArrowRight should move to logs tab');
    await evaluate(`(() => { const el = document.querySelector('[data-testid="local-tab-logs"]'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true })); })()`);
    assert((await state()).localTab === 'model', 'End should move to model tab');
    await evaluate(`(() => { const el = document.querySelector('[data-testid="local-tab-model"]'); el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true })); })()`);
    assert((await state()).localTab === 'review', 'Home should move to review tab');
    await screenshot('prototype-center-local.png');
  });

  await check('object chip switches local/PR and preserves per-object viewState', async () => {
    await loadScenario('center-pr-switch');
    await openCenter();
    let s = await state();
    assert(s.object === 'pr' && s.objectKey === 'pr|octo/shop-api#44', `Expected PR object by page context, got ${s.objectKey}`);
    assert((await evaluate(`document.querySelector('[data-testid="object-chip"]').innerText`)).includes('octo/shop-api#44'), 'Object chip should show PR identity');
    await click('[data-testid="object-chip"]');
    const menu = await evaluate(`(() => { const m = document.querySelector('[data-testid="object-menu"]'); return { role: m?.getAttribute('role'), items: [...m.querySelectorAll('[role="menuitemradio"]')].map((i) => ({ text: i.textContent, checked: i.getAttribute('aria-checked') })) }; })()`);
    assert(menu.role === 'menu' && menu.items.length === 2 && menu.items[1].checked === 'true', `Expected object role=menu with PR selected, got ${JSON.stringify(menu)}`);
    await switchTab('logs');
    await click('[data-testid="log-group"][data-group="审查引擎#1"] [data-action="toggle-log-group"]');
    await evaluate(`(() => { const b = document.querySelector('[data-testid="center-body"]'); b.scrollTop = 40; b.dispatchEvent(new Event('scroll')); })()`);
    s = await state();
    assert(s.localTab === 'logs' && s.viewStateByKey['pr|octo/shop-api#44'].tab === 'logs' && s.viewStateByKey['pr|octo/shop-api#44'].scrollTop === 40, `PR viewState not captured: ${JSON.stringify(s.viewStateByKey)}`);
    await click('[data-testid="object-chip"]');
    await click('[data-action="set-object"][data-object="local"]');
    s = await state();
    assert(s.object === 'local' && s.objectKey === 'local|coupon-fix' && s.localTab === 'review', `Local object should restore local viewState, got ${JSON.stringify({ objectKey: s.objectKey, localTab: s.localTab })}`);
    assert(await evaluate(`document.querySelector('[data-testid="center-body"]').scrollTop === 0`), 'Local scrollTop should be 0');
    await click('[data-testid="object-chip"]');
    await click('[data-action="set-object"][data-object="pr"]');
    s = await state();
    assert(s.object === 'pr' && s.localTab === 'logs' && s.viewStateByKey['pr|octo/shop-api#44'].tab === 'logs', 'PR tab should be restored');
    assert(await evaluate(`document.querySelector('[data-testid="center-body"]').scrollTop === 40 && !document.querySelector('[data-testid="log-group"][data-group="审查引擎#1"] .log-group-body').hidden`), 'PR scrollTop and log group state should be restored');
  });

  await check('local and PR step labels and fixed notes never mix', async () => {
    await loadScenario('center-local-idle');
    await openCenter();
    const local = await evaluate(`({ steps: [...document.querySelectorAll('[data-testid="workbench-step"]')].map((el) => el.textContent.trim().replace(/^[^一-龥]+/u, '')), note: document.querySelector('[data-testid="step-note"]')?.textContent || '' })`);
    assert(local.steps.join('→') === '准备→审查中→修复中→测试→本地提交→完成', `Unexpected local steps: ${local.steps.join('→')}`);
    assert(!local.steps.includes('推送') && local.note === '修复仅提交到本地分支，不会推送远端。', `Unexpected local step note: ${local.note}`);
    await loadScenario('center-pr-switch');
    await openCenter();
    const pr = await evaluate(`({ steps: [...document.querySelectorAll('[data-testid="workbench-step"]')].map((el) => el.textContent.trim().replace(/^[^一-龥]+/u, '')), note: document.querySelector('[data-testid="step-note"]')?.textContent || '' })`);
    assert(pr.steps.join('→') === '准备→审查中→修复中→测试→提交→推送→完成', `Unexpected PR steps: ${pr.steps.join('→')}`);
    assert(!pr.steps.includes('本地提交') && pr.note === '修复提交后将推送到 PR 源分支并触发复审。', `Unexpected PR step note: ${pr.note}`);
    await setSurface('v1');
    await loadScenario('push-failed');
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    await click('[data-action="start"]');
    const localOnly = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'local commit without push_failed');
    assert(localOnly.snapshot.pushed === false && localOnly.snapshot.error === null, 'push_failed must not occur outside PR scenarios');
    await setSurface('v2');
  });

  await check('no-PR, non-Git and legacy empty states and fallback render inline', async () => {
    await loadScenario('center-no-pr');
    await openCenter();
    let s = await state();
    assert(s.context.page === 'pr-detail' && s.context.pr === null && s.object === 'local', 'No-PR context should resolve to local object');
    assert((await evaluate(`document.querySelector('[data-testid="object-chip"]').innerText`)).includes('本地'), 'No-PR context should open the center on the local object');
    await click('[data-testid="object-chip"]');
    const menu = await evaluate(`(() => { const items = [...document.querySelectorAll('[data-testid="object-menu"] [role="menuitemradio"]')]; return { labels: items.map((i) => i.textContent.trim()), disabled: items.some((i) => i.disabled), note: document.querySelector('.object-menu-note')?.textContent || '' }; })()`);
    assert(!menu.disabled && menu.labels.some((label) => label.includes('PR · octo/shop-api#44')) && menu.note.includes('工作区 PR 列表'), `Workspace PRs should be selectable when page has no PR, got ${JSON.stringify(menu)}`);
    await click('[data-action="select-workspace-pr"][data-pr-index="0"]');
    s = await state();
    assert(s.object === 'pr' && s.objectKey === 'pr|octo/shop-api#44' && s.context.pr.number === '44', `Workspace PR selection should switch object, got ${JSON.stringify({ object: s.object, objectKey: s.objectKey, context: s.context })}`);
    assert((await evaluate(`document.querySelector('[data-testid="object-chip"]').innerText`)).includes('octo/shop-api#44'), 'Object chip should show selected workspace PR');
    await loadScenario('center-legacy');
    await openCenter();
    const legacy = await evaluate(`({ notice: document.querySelector('[data-testid="legacy-data-notice"]')?.textContent || '', logsNotice: document.querySelector('[data-testid="legacy-logs-notice"]')?.textContent || '', rounds: document.querySelectorAll('[data-testid="review-round"]').length, live: document.querySelector('[data-testid="status-label"]')?.getAttribute('aria-live') })`);
    assert(legacy.notice.includes('旧格式快照') && legacy.logsNotice.includes('旧格式日志') && legacy.rounds === 0, `Legacy fallback expected, got ${JSON.stringify(legacy)}`);
    assert(legacy.live === 'polite', 'Status should announce politely');
    await loadScenario('center-local-idle');
    await openCenter();
    await evaluate(`(() => { const input = document.querySelector('[data-testid="repo-input"]'); input.value = 'C:\\\\Users\\\\demo\\\\Documents\\\\notes'; input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await click('[data-action="apply-repo"]');
    await click('[data-action="start"]');
    const nonGit = await evaluate(`({ role: document.querySelector('[data-testid="feedback"]')?.getAttribute('role'), text: document.querySelector('[data-testid="feedback"]')?.textContent || '' })`);
    assert(nonGit.role === 'alert' && nonGit.text.includes('不是 Git 仓库'), `Non-Git inline alert expected, got ${JSON.stringify(nonGit)}`);
  });

  await check('model settings are global across objects and saving never changes snapshot', async () => {
    await loadScenario('center-pr-switch');
    await openCenter();
    const before = JSON.stringify((await state()).snapshot);
    await switchTab('model');
    await evaluate(`(() => { const s = document.querySelector('#review-engine'); s.value = 'dsh'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await evaluate(`(() => { const s = document.querySelector('#dsh-provider'); s.value = 'workbuddy-global'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await evaluate(`(() => { const s = document.querySelector('#dsh-model'); s.value = 'deepseek-v4.1-flash'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await click('[data-testid="save-model"]');
    let s = await state();
    assert(s.configSaved.includes('下次审查即生效'), `Unexpected save hint: ${s.configSaved}`);
    assert(JSON.stringify(s.snapshot) === before, 'Saving model config must not mutate snapshot');
    assert(s.reviewConfig.engine === 'dsh' && s.reviewConfig.reviewModelSelection.model === 'deepseek-v4.1-flash', 'Model config was not saved');
    assert(await evaluate(`getComputedStyle(document.querySelector('#pr-drawer')).display === 'none'`), 'PR drawer must not provide a separate model settings entry in center mode');
    await evaluate(`window.CodeReviewPrototype.setObject('local')`);
    s = await state();
    assert(s.reviewConfig.engine === 'dsh' && s.localTab === 'review', 'Model config should be global while local restores its own tab');
    await switchTab('model');
    assert((await evaluate(`document.querySelector('#review-engine').value`)) === 'dsh', 'Local object should render the shared model config');
    await evaluate(`window.CodeReviewPrototype.switchSession('order-timeout')`);
    assert((await state()).reviewConfig.engine === 'dsh', 'Model config should stay shared across sessions');
  });

  await check('359px light and dark themes have no horizontal overflow or clipped buttons', async () => {
    await loadScenario('center-narrow-theme');
    await openCenter();
    const measure = () => evaluate(`(() => {
      const center = document.querySelector('#review-center');
      const body = document.querySelector('#center-body');
      const rect = center.getBoundingClientRect();
      const buttons = [...center.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
      return {
        width: Math.round(rect.width),
        bodyScrollWidth: body.scrollWidth, bodyClientWidth: body.clientWidth,
        docScrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
        clipped: buttons.filter((el) => { const r = el.getBoundingClientRect(); return r.width === 0 || r.left < rect.left - 1 || r.right > rect.right + 1; }).map((el) => el.textContent.trim()),
        bg: getComputedStyle(center).backgroundColor,
        theme: document.body.getAttribute('data-theme'),
      };
    })()`);
    const light = await measure();
    assert(light.theme === 'light' && light.width === 359 && light.bodyScrollWidth <= light.bodyClientWidth + 1 && light.docScrollWidth <= light.innerWidth + 1 && light.clipped.length === 0, `Light 359px overflow/clipping: ${JSON.stringify(light)}`);
    await screenshot('prototype-center-narrow-light.png');
    await evaluate(`(() => { const s = document.querySelector('#theme-select'); s.value = 'dark'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const dark = await measure();
    assert(dark.theme === 'dark' && dark.width === 359 && dark.bg !== light.bg && dark.bodyScrollWidth <= dark.bodyClientWidth + 1 && dark.clipped.length === 0, `Dark 359px overflow/clipping: ${JSON.stringify(dark)}`);
    await screenshot('prototype-center-narrow-dark.png');
    await evaluate(`(() => { const s = document.querySelector('#width-select'); s.value = '420'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const wide = await measure();
    assert(wide.width === 420 && wide.clipped.length === 0, `420px clipping: ${JSON.stringify(wide)}`);
  });

  await check('session and PR switches use fresh keys and restore previous viewState', async () => {
    await loadScenario('center-session-switch');
    await openCenter();
    await switchTab('logs');
    await click('[data-testid="log-group"][data-group="审查引擎#1"] [data-action="toggle-log-group"]');
    await evaluate(`(() => { const b = document.querySelector('[data-testid="center-body"]'); b.scrollTop = 30; b.dispatchEvent(new Event('scroll')); })()`);
    let s = await state();
    assert(s.objectKey === 'local|coupon-fix' && s.viewStateByKey['local|coupon-fix'].tab === 'logs' && s.viewStateByKey['local|coupon-fix'].scrollTop === 30, `Session viewState not captured: ${JSON.stringify(s.viewStateByKey)}`);
    await click('[data-session-id="order-timeout"]');
    s = await state();
    assert(s.objectKey === 'local|order-timeout' && s.localTab === 'review' && s.viewStateByKey['local|order-timeout'].scrollTop === 0, `New session should default to review/scroll 0: ${JSON.stringify(s.viewStateByKey)}`);
    await click('[data-session-id="coupon-fix"]');
    s = await state();
    assert(s.localTab === 'logs' && s.viewStateByKey['local|coupon-fix'].scrollTop === 30, `Returning to old session should restore viewState: ${JSON.stringify({ tab: s.localTab, vs: s.viewStateByKey['local|coupon-fix'], domScroll: await evaluate(`document.querySelector('[data-testid="center-body"]').scrollTop`) })}`);
    assert(await evaluate(`!document.querySelector('[data-testid="log-group"][data-group="审查引擎#1"] .log-group-body').hidden`), 'Log group open state should be restored');
    await loadScenario('center-pr-switch');
    await openCenter();
    await switchTab('model');
    await evaluate(`window.CodeReviewPrototype.switchPr({ owner: 'octo', repo: 'shop-api', number: '43', title: '培训工作台' })`);
    s = await state();
    assert(s.objectKey === 'pr|octo/shop-api#43' && s.localTab === 'review' && s.viewStateByKey['pr|octo/shop-api#43'].scrollTop === 0, 'New PR should default to review/scroll 0');
    await evaluate(`window.CodeReviewPrototype.switchPr({ owner: 'octo', repo: 'shop-api', number: '44', title: '优惠券结算边界修复' })`);
    s = await state();
    assert(s.localTab === 'model' && s.viewStateByKey['pr|octo/shop-api#44'].tab === 'model', 'Returning to old PR should restore viewState');
  });

  await check('surface toggle switches between v2 center and v1 floating surface without regression', async () => {
    await loadScenario('center-local-idle');
    await openCenter();
    await setSurface('v1');
    const v1 = await evaluate(`({ panel: document.querySelectorAll('#panel-root [data-testid="review-panel"]').length, centerBody: document.querySelector('#center-body').children.length, centerHidden: getComputedStyle(document.querySelector('#review-center')).display === 'none' })`);
    assert(v1.panel === 1 && v1.centerBody === 0 && v1.centerHidden, `v1 floating surface regression: ${JSON.stringify(v1)}`);
    await setSurface('v2');
    const v2 = await evaluate(`({ panel: document.querySelector('#panel-root').children.length, centerPanel: document.querySelectorAll('#center-body [data-testid="review-panel"]').length, tablists: document.querySelectorAll('[data-testid="local-tabs"]').length })`);
    assert(v2.panel === 0 && v2.centerPanel === 1 && v2.tablists === 1, `v2 center surface regression: ${JSON.stringify(v2)}`);
  });

  await check('stale advisory target file shows expired state and hides targeted fix', async () => {
    await send('Page.navigate', { url: pathToFileURL(path.join(docs, '原型.html')).href + '?proto=rounds' });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await evaluate(`Boolean(document.querySelector('[data-sc="advisory_stale"]'))`)) break;
      await sleep(100);
    }
    await click('[data-sc="advisory_stale"]');
    await sleep(180);
    const stale = await evaluate(`(() => ({
      panel: Boolean(document.querySelector('#pane .ledger')),
      chips: [...document.querySelectorAll('.chip')].map((c) => c.textContent.trim()),
      staleIssues: [...document.querySelectorAll('.issue[data-stale="true"]')].map((el) => ({
        text: el.textContent, fixes: el.querySelectorAll('.issue-fix-btn').length,
      })),
      advisoryFixes: document.querySelectorAll('.issue.advisory .issue-fix-btn').length,
      fixAll: [...document.querySelectorAll('#dockFoot button[data-action="fix-all"]')].map((b) => b.textContent.trim()),
    }))()`);
    assert(stale.panel, 'Stale advisory scenario must render the review panel');
    assert(stale.chips.some((c) => c.includes('已过期 1')), `Expected stale chip, got ${JSON.stringify(stale.chips)}`);
    assert(stale.staleIssues.length === 1, `Expected exactly one stale advisory: ${JSON.stringify(stale.staleIssues)}`);
    assert(/已过期/.test(stale.staleIssues[0].text), 'Stale advisory must show expired state');
    assert(/建议目标文件不存在/.test(stale.staleIssues[0].text), 'Stale advisory must explain missing target file');
    assert(stale.staleIssues[0].fixes === 0, 'Stale advisory must not offer targeted fix');
    assert(stale.advisoryFixes === 1, `Valid advisory retains its targeted fix button: ${JSON.stringify(stale)}`);
    assert(stale.fixAll.length === 0, `Fix-all is hidden when only one advisory is fixable: ${JSON.stringify(stale.fixAll)}`);
  });

  await check('local conversation dialog reuses dock window without PR-only controls', async () => {
    await send('Page.navigate', { url: pathToFileURL(path.join(docs, '原型.html')).href + '?proto=rounds&local=1' });
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await evaluate(`Boolean(document.querySelector('#pane .ledger') && document.querySelector('.local-repo-row'))`)) break;
      await sleep(100);
    }
    const local = await evaluate(`(() => ({
      text: document.querySelector('#dock')?.innerText || '',
      tabs: [...document.querySelectorAll('#dock [role="tab"]')].map((el) => el.textContent.trim()),
      source: document.querySelector('.source-box')?.innerText || '',
      repoLabel: document.querySelector('.local-repo-row input')?.getAttribute('aria-label') || '',
      repoValue: document.querySelector('.local-repo-row input')?.value || '',
      discussions: document.querySelectorAll('.discussion-card').length,
      footer: [...document.querySelectorAll('#dockFoot button')].map((el) => ({ label: el.textContent.trim(), action: el.dataset.action || '' })),
      settings: Boolean(document.querySelector('.settings-btn')),
    }))()`);
    assert(local.tabs.some((t) => t.includes('代码审查')), `Local dialog must keep review tab: ${JSON.stringify(local.tabs)}`);
    assert(local.tabs.some((t) => t.includes('轮次与日志')), `Local dialog must label logs as 轮次与日志: ${JSON.stringify(local.tabs)}`);
    assert(local.settings, 'Local dialog must expose the shared model settings entry');
    assert(local.text.includes('当前工作区') && local.source.includes('当前会话工作区'), `Local source must show workspace, got ${JSON.stringify(local.source)}`);
    assert(local.repoLabel === '仓库路径' && local.repoValue.includes('代码审查'), `Local repo row missing: ${JSON.stringify(local)}`);
    assert(local.discussions === 0 && !local.text.includes('PR 讨论修复'), 'Local dialog must not render PR discussion fix card');
    assert(!local.text.includes('当前 PR') && !/PR 审查窗口|打开 PR|PR 链接/.test(local.text), 'Local dialog must not expose PR mode switch or PR links');
    const actions = local.footer.map((item) => item.action);
    assert(local.footer.some((item) => item.label.includes('重新审查')) && local.footer.some((item) => item.label.includes('刷新状态')), `Local footer actions missing: ${JSON.stringify(local.footer)}`);
    assert(!actions.some((action) => ['fix-blocking', 'retry-push', 'fix-all', 'update-branch', 'resolve-conflict', 'discussion-start'].includes(action)), `PR-only action leaked into local dialog: ${JSON.stringify(local.footer)}`);
    await click('#tabLogs');
    await sleep(100);
    const logs = await evaluate(`({ toolbar: Boolean(document.querySelector('.logs-toolbar')), ledger: Boolean(document.querySelector('#pane .ledger')) })`);
    assert(logs.toolbar && !logs.ledger, `Local logs tab should switch in place: ${JSON.stringify(logs)}`);
    await click('#tabReview');
    await sleep(100);
    assert(await evaluate(`Boolean(document.querySelector('#pane .ledger'))`), 'Local review tab should restore the shared timeline');
    await click('.settings-btn');
    await sleep(100);
    const toast = await evaluate(`document.querySelector('#toast')?.textContent || ''`);
    assert(toast.includes('模型设置'), `Settings entry should stay local and explain shared settings, got ${toast}`);
  });

  assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
  console.log(`PROTOTYPE_TESTS_PASSED ${results.length}`);
} finally {
  try { ws.close(); } catch { /* ignore */ }
  cleanup();
}
