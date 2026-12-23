import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Headless Chromium interaction smoke test for the CI-fix prototype states.
// Set CI_PROTO_SCREENSHOTS=1 to refresh the review screenshots in docs/.
const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../docs');
const prototypeUrl = pathToFileURL(path.join(docs, '原型.html')).href + '?proto=ci';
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
  console.error('CI_PROTO_TEST_SKIPPED: Chrome/Edge not found; set CHROME_PATH to run it');
  process.exit(0);
}

const profile = mkdtempSync(path.join(tmpdir(), 'codex-review-ci-proto-'));
const child = spawn(chrome, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  '--disable-extensions', '--disable-background-networking', '--hide-scrollbars',
  '--window-size=1920,1032', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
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
    pageErrors.push(message.params.exceptionDetails?.exception?.description || message.params.exceptionDetails?.text || 'page exception');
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
const click = (selector) => evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('missing ${selector}'); el.click(); return true; })()`);
const waitFor = async (expression, label, timeout = 15000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await sleep(80);
  }
  throw new Error(`Timed out waiting for ${label}`);
};
const text = (selector) => evaluate(`document.querySelector(${JSON.stringify(selector)})?.textContent || ''`);
const setOutcome = (value) => evaluate(`(() => { const sel = document.querySelector('#ciOutcomeSel'); sel.value = ${JSON.stringify(value)}; sel.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const shot = async (name) => {
  if (process.env.CI_PROTO_SCREENSHOTS !== '1') return;
  const result = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(docs, `验收截图-检查修复原型-${name}.png`), Buffer.from(result.data, 'base64'));
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1032, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: prototypeUrl });
await waitFor(`document.readyState === 'complete' && typeof CI !== 'undefined' && !!document.querySelector('#ciCard')`, 'initial prototype render');

// Initial state: review passed, native check failed, no code changed yet.
assert(await evaluate(`CI.phase`) === 'failed', 'initial phase should be failed');
assert((await text('#ciCard')).includes('待修复'), 'initial card should say 待修复');
assert((await text('#native .native-card:nth-child(2)')).includes('1 项失败'), 'native check card should show failure');
assert((await text('#dock .actions')).includes('修复检查失败'), 'primary action should be 修复检查失败');
assert((await evaluate(`document.querySelectorAll('#ciCard').length`)) === 1, 'only one CI card should render');
await shot('初始');

// Happy path: analyze -> fix -> push -> wait new head -> passed.
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'analyzing'`, 'analyzing');
await waitFor(`CI.phase === 'fixing'`, 'fixing');
await shot('修复中');
await waitFor(`CI.phase === 'waiting'`, 'waiting');
assert((await text('#native .native-card:nth-child(2)')).includes('1 项检查进行中'), 'native check card should show pending');
await shot('等待检查');
await waitFor(`CI.phase === 'passed'`, 'passed');
assert(await evaluate(`CI.round`) === 1 && await evaluate(`CI.commit`) === '9f3a1c2', 'first-round pass should record commit 9f3a1c2');
assert((await text('#ciCard')).includes('新提交待复审'), 'passed card should flag re-review');
assert((await text('#native .native-card:nth-child(2)')).includes('1 项检查全部通过'), 'native check card should show pass');
await shot('通过');

// A second-round pass must only happen after the first recheck fails.
await setOutcome('second');
assert(await evaluate(`CI.phase`) === 'failed', 'changing outcome should reset to failed');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'passed' && CI.round === 2`, 'second-round pass');
assert(await evaluate(`CI.commit`) === '4d8be07', 'second-round pass should record commit 4d8be07');
assert((await text('#ciCard')).includes('共修复 2 轮'), 'second-round pass should report two rounds');

// Exhausted: stops at maxRounds and offers a fresh task.
await setOutcome('exhausted');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'exhausted'`, 'exhausted', 20000);
assert(await evaluate(`CI.round`) === 3 && await evaluate(`CI.maxRounds`) === 3, 'exhausted should stop at 3/3');
assert((await text('#ciCard')).includes('达到上限'), 'exhausted card should say 达到上限');
assert((await text('#dock .actions')).includes('重新修复'), 'exhausted should offer 重新修复');
await shot('达到上限');

// Non-code failure: stop before editing or pushing.
await setOutcome('blocked');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'blocked'`, 'blocked');
assert((await text('#ciCard')).includes('checks:read'), 'blocked reason should explain missing permission');
assert(await evaluate(`CI.commit === null`), 'blocked must not push');
await shot('非代码故障');

// Pause during fixing: nothing pushed, resume restarts the same round.
await setOutcome('pass');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'fixing'`, 'fixing before pause');
await click('[data-action="ci-pause"]');
await waitFor(`CI.phase === 'paused'`, 'paused while fixing');
assert(await evaluate(`CI.pausedFrom === 'fixing' && CI.round === 1 && CI.commit === null`), 'pause in fixing should keep round and push nothing');
assert((await text('#ciCard')).includes('尚未推送'), 'paused card should explain uncommitted work is discarded');
await shot('修复中暂停');
await click('[data-action="ci-resume"]');
await waitFor(`CI.phase === 'fixing'`, 'resumed fixing');
await waitFor(`CI.phase === 'passed' && CI.round === 1`, 'passed after resume');

// Pause while waiting: remote CI is not cancelled; resume waits on the same commit.
await setOutcome('pass');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'waiting'`, 'waiting before pause');
await click('[data-action="ci-pause"]');
await waitFor(`CI.phase === 'paused'`, 'paused while waiting');
assert(await evaluate(`CI.pausedFrom === 'waiting' && CI.commit === '9f3a1c2'`), 'pause while waiting should keep pushed commit');
assert((await text('#native .native-card:nth-child(2)')).includes('1 项检查进行中'), 'paused waiting should still show remote check running');
await shot('等待中暂停');
await click('[data-action="ci-resume"]');
await waitFor(`CI.phase === 'passed' && CI.commit === '9f3a1c2'`, 'passed after waiting resume');

// Stop: no further automatic work; already-pushed commit is retained.
await setOutcome('pass');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'waiting'`, 'waiting before stop');
await evaluate(`window.confirm = () => true`);
await click('[data-action="ci-stop"]');
await waitFor(`CI.phase === 'stopped'`, 'stopped');
await sleep(1300);
assert(await evaluate(`CI.phase`) === 'stopped', 'stopped must not auto-resume');
assert(await evaluate(`CI.commit === '9f3a1c2'`), 'stop must keep pushed commit');
assert((await text('#ciCard')).includes('已终止'), 'stopped card should say 已终止');

// Settings budget is reused for a new check-fix task, and each task starts from round 1.
await evaluate(`document.querySelector('[data-settings-toggle]').click()`);
await waitFor(`!!document.querySelector('#roundsInput')`, 'settings open');
await evaluate(`(() => { const input = document.querySelector('#roundsInput'); input.value = '1'; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('[data-save-settings]').click(); return true; })()`);
await evaluate(`document.querySelector('[data-tab="review"]').click()`);
await setOutcome('second');
assert(await evaluate(`CI.maxRounds === 1 && CI.phase === 'failed'`), 'saved budget should apply to a new task');
await click('[data-action="ci-start"]');
await waitFor(`CI.phase === 'exhausted' && CI.round === 1`, 'single-round budget exhaustion');

// Responsive layout: the rail always fits the viewport; the inner review area scrolls if needed.
for (const [width, height] of [[1920, 1032], [1440, 900], [1366, 768]]) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(180);
  const fit = await evaluate(`(() => { const dock = document.querySelector('#dock').getBoundingClientRect(); const facts = document.querySelector('#facts').getBoundingClientRect(); const scroller = document.querySelector('.review-scroll'); const app = document.querySelector('.app'); return { dockBottom: dock.bottom, factsBottom: facts.bottom, innerHeight: window.innerHeight, overflow: scroller.scrollHeight - scroller.clientHeight, pillBad: document.querySelector('#fitPill').classList.contains('bad'), appH: app.getBoundingClientRect().height, appStyleH: getComputedStyle(app).height, bodyH: document.body.getBoundingClientRect().height, styleCount: document.querySelectorAll('style').length, url: location.href.slice(0,40) }; })()`);
  if (process.env.CI_FIT_DEBUG === '1') console.log('FIT', width + 'x' + height, JSON.stringify(fit));
  assert(fit.dockBottom <= fit.factsBottom + 0.5 && fit.factsBottom <= fit.innerHeight + 0.5 && !fit.pillBad, `rail should fit ${width}x${height}: ${JSON.stringify(fit)}`);
}
assert(pageErrors.length === 0, `page errors: ${pageErrors.join('; ')}`);

console.log('CI_FIX_PROTOTYPE_OK: initial, analyzing, fixing, waiting, passed, second-round pass, exhausted, blocked, pause/resume (fixing & waiting), stop, custom rounds, responsive 1920/1440/1366.');
ws.close();
cleanup();
await sleep(150);
