import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Headless Chromium smoke test for the self-contained prototype. No npm
// dependencies: Node 24's global WebSocket talks CDP directly to Chrome.
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../docs');
const prototypeUrl = pathToFileURL(path.join(docs, 'prototype.html')).href;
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

  await check('model settings are visible, saved, and applied to the next review', async () => {
    await evaluate(`window.CodeReviewPrototype.loadScenario('codex-default')`);
    await evaluate(`window.CodeReviewPrototype.setSpeed(16)`);
    if (!(await state()).open) await click('#review-trigger');
    assert(await evaluate(`Boolean(document.querySelector('[data-testid="model-settings"]'))`), 'Model settings not visible');
    await evaluate(`(() => {
      const select = document.querySelector('#review-engine');
      select.value = 'dsh';
      select.dispatchEvent(new Event('input', { bubbles: true }));
      for (const [id, value] of [['codex-model', 'gpt-5-codex'], ['dsh-provider', 'cfg-provider'], ['dsh-model', 'cfg-model']]) {
        const input = document.querySelector('#' + id);
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await click('[data-action="save-model"]');
    let snapshot = await state();
    assert(snapshot.reviewConfig.engine === 'dsh', 'Engine setting was not saved');
    assert(snapshot.reviewConfig.reviewModelSelection.provider === 'cfg-provider', 'DSH provider was not saved');
    assert(snapshot.configSaved.includes('下次审查即生效'), 'Save confirmation missing');
    await click('[data-action="start"]');
    snapshot = await waitFor((s) => s.snapshot?.status === 'awaiting_merge', 'configured review awaiting_merge');
    assert(snapshot.snapshot.engine === 'dsh', 'Saved engine was not applied');
    assert(snapshot.snapshot.modelSelection.provider === 'cfg-provider' && snapshot.snapshot.modelSelection.model === 'cfg-model', 'Saved DSH model was not applied');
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
    // fixing-display 场景加载后已进入 running/fixing 阶段（prototype.html loadScenario），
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

  assert(pageErrors.length === 0, `Page errors: ${pageErrors.join('; ')}`);
  console.log(`PROTOTYPE_TESTS_PASSED ${results.length}`);
} finally {
  try { ws.close(); } catch { /* ignore */ }
  cleanup();
}
