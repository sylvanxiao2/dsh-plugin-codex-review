import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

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

function loadDetectHelpers() {
  const loaded = [];
  const context = {
    console,
    URL,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    location: { href: 'http://localhost:65459/' },
    document: undefined,
    window: {
      __ModuleLoader__: {
        load(spec) {
          loaded.push(spec);
          spec.factory((name) => {
            if (name === 'react') {
              return { useState() {}, useEffect() {}, useCallback() {}, useRef() {}, createElement() {} };
            }
            if (name === 'react-dom') return {};
            throw new Error('unexpected module: ' + name);
          });
        },
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'client.js' });
  assert.equal(loaded.length, 1, 'client.js should register exactly one plugin');
  const helpers = context.__CODEX_REVIEW_PR_DETECT__;
  assert.ok(helpers, 'client.js should expose its PR detection helpers for tests');
  return { context, helpers };
}

function element(tag, options = {}) {
  return {
    tagName: String(tag).toUpperCase(),
    text: options.text || '',
    value: options.value || '',
    className: options.className || '',
    attrs: options.attrs || {},
    parentElement: options.parent || null,
    getAttribute(name) {
      const value = this.attrs[name];
      return value === undefined ? null : value;
    },
    closest(selector) {
      let current = this;
      while (current) {
        if (selector === '[data-codex-review-overlay="true"]' && current.getAttribute('data-codex-review-overlay') === 'true') return current;
        current = current.parentElement;
      }
      return null;
    },
    get textContent() { return this.text; },
    get innerText() { return this.text; },
  };
}

function matches(node, selector) {
  return selector.split(',').some((part) => {
    const text = part.trim();
    if (text === 'a[href]') return node.tagName === 'A' && node.getAttribute('href');
    if (text === '[data-forge-review-detail]') return node.getAttribute('data-forge-review-detail') !== null;
    if (text === '[data-forge-review-item][aria-current="true"]') {
      return node.getAttribute('data-forge-review-item') !== null && node.getAttribute('aria-current') === 'true';
    }
    if (text === '[aria-current="true"]') return node.getAttribute('aria-current') === 'true';
    if (text === '[aria-selected="true"]') return node.getAttribute('aria-selected') === 'true';
    if (text === 'button') return node.tagName === 'BUTTON';
    if (text === 'a') return node.tagName === 'A';
    if (text === '[role="button"]') return node.getAttribute('role') === 'button';
    if (text === '[data-panel-id]') return node.getAttribute('data-panel-id') !== null;
    if (text === 'input,textarea') return ['INPUT', 'TEXTAREA'].includes(node.tagName);
    if (text === 'input') return node.tagName === 'INPUT';
    if (text === 'textarea') return node.tagName === 'TEXTAREA';
    return false;
  });
}

function makeDocument({ elements = [], bodyText = '' } = {}) {
  return {
    body: { innerText: bodyText, textContent: bodyText },
    documentElement: {},
    querySelector(selector) {
      return elements.find((node) => matches(node, selector)) || null;
    },
    querySelectorAll(selector) {
      return elements.filter((node) => matches(node, selector));
    },
  };
}

const { context, helpers } = loadDetectHelpers();

test('detects GitHub PR from owner/repo #number text on the code review page', () => {
  const anchor = element('a', { attrs: { href: 'https://github.com/octo/demo' } });
  context.document = makeDocument({
    elements: [anchor],
    bodyText: '代码审查\n选中 PR octo/demo #44\n',
  });
  assert.equal(helpers.detectCurrentPrUrl(), 'https://github.com/octo/demo/pull/44');
});

test('detects GitLab MR from owner/repo!number text', () => {
  const anchor = element('a', { attrs: { href: 'https://gitlab.example/team/app' } });
  context.document = makeDocument({
    elements: [anchor],
    bodyText: '选中合并请求 team/app!17',
  });
  assert.equal(helpers.detectCurrentPrUrl(), 'https://gitlab.example/team/app/-/merge_requests/17');
});

test('detects a full PR URL from the page body', () => {
  context.document = makeDocument({
    bodyText: '链接：https://github.com/octo/demo/pull/9 已复制',
  });
  assert.equal(helpers.detectCurrentPrUrl(), 'https://github.com/octo/demo/pull/9');
});

test('PR links rendered by the review overlay do not pin detection to the old PR', () => {
  const overlayRoot = element('div', { attrs: { 'data-codex-review-overlay': 'true' } });
  const overlayLink = element('a', {
    attrs: { href: 'https://github.com/octo/demo/pull/44' },
    parent: overlayRoot,
  });
  const plainLink = element('a', { attrs: { href: 'https://github.com/octo/demo' } });
  context.document = makeDocument({
    // The overlay's stale link comes first: it must be skipped so the current
    // PR on the page (#45) is detected instead.
    elements: [overlayLink, plainLink],
    bodyText: '代码审查 选中 PR octo/demo #45',
  });
  assert.equal(helpers.detectCurrentPrUrl(), 'https://github.com/octo/demo/pull/45');
});

test('overlay root is marked and its links are excluded from PR detection', () => {
  assert.ok(
    source.includes("'data-codex-review-overlay': 'true'"),
    'The overlay root must be marked so its own PR link can be excluded',
  );
  assert.ok(
    source.includes("anchor.closest('[data-codex-review-overlay=\"true\"]')"),
    'detectCurrentPrUrl must skip PR links rendered inside the review overlay',
  );
});

test('active state falls back to the visible code review navigation', () => {
  const nav = element('button', { text: '代码审查', className: 'nav-item active' });
  context.document = makeDocument({ elements: [nav], bodyText: '代码审查' });
  const layout = { getSnapshot: () => ({ activePanelId: 'conversation' }) };
  assert.equal(helpers.codeReviewNavIsActive(), true);
  assert.equal(helpers.computeReviewActive(layout), true);
});

test('active state stays false when the code review navigation is not selected', () => {
  const nav = element('button', { text: '代码审查', className: 'nav-item' });
  context.document = makeDocument({ elements: [nav], bodyText: '代码审查' });
  const layout = { getSnapshot: () => ({ activePanelId: 'conversation' }) };
  assert.equal(helpers.codeReviewNavIsActive(), false);
  assert.equal(helpers.computeReviewActive(layout), false);
});

test('PR overlay owns its history state and has a render error boundary', () => {
  const overlayStart = source.indexOf('function CodexReviewPrOverlayInner(');
  const boundaryStart = source.indexOf('class CodexReviewPrOverlayBoundary extends React.Component');
  assert.ok(overlayStart > 0 && boundaryStart > overlayStart, 'Overlay component and boundary should exist');
  const overlay = source.slice(overlayStart, boundaryStart);
  for (const declaration of [
    'const [historyOpen, setHistoryOpen] = useState(false);',
    'const [historyItems, setHistoryItems] = useState([]);',
    'const [historyDetailId, setHistoryDetailId] = useState(\'\');',
    'const [historySnapshot, setHistorySnapshot] = useState(null);',
    'const [historyLoading, setHistoryLoading] = useState(false);',
    'const [historyError, setHistoryError] = useState(\'\');',
  ]) {
    assert.ok(overlay.includes(declaration), `PR overlay is missing history state: ${declaration}`);
  }
  assert.ok(overlay.includes('if (historyOpen) {'), 'Overlay should render its history branch');
  assert.ok(source.includes('代码审查浮层渲染失败：'), 'Render errors should be visible in the overlay');
});

test('PR overlay renders only on the code-review page', () => {
  for (const fragment of [
    'const [open, setOpen] = useState(embedded ? true : false);',
    'if (!active) return null;',
    'if (!manualPrRef.current) setOpen(false);',
    'setOpen(true);',
  ]) {
    assert.ok(source.includes(fragment), `Code-review-page-only PR overlay is missing: ${fragment}`);
  }
  assert.ok(
    !source.includes('const [open, setOpen] = useState(true);'),
    'PR overlay must not default to open on unrelated conversations',
  );
  assert.ok(
    !source.includes('if (!active && !hasPrContext) return null;'),
    'PR overlay must not stay visible outside the code-review page because of leftover PR context',
  );
});

test('PR URLs with trailing slashes normalize to one canonical URL', () => {
  const base = 'https://github.com/octo/demo/pull/43';
  assert.equal(helpers.normalizePrUrl(base + '/'), base);
  assert.equal(helpers.normalizePrUrl('octo/demo#43/'), base);
  assert.equal(
    helpers.mergePrUrls([base, base + '/'], ['octo/demo#43/']).join('|'),
    base,
  );
});

test('full PR URLs ignore query strings and review subpages', () => {
  const base = 'https://github.com/octo/demo/pull/43';
  const variants = [
    base + '?notification_referrer_id=NTYX',
    base + '/files',
    base + '/commits/abc123#discussion_r1',
    base + '/',
  ];
  for (const variant of variants) assert.equal(helpers.normalizePrUrl(variant), base);
  assert.equal(helpers.mergePrUrls([base], variants).length, 1);
});

test('multi-PR list summaries use canonical URLs', () => {
  const base = 'https://github.com/octo/demo/pull/43';
  const item = helpers.summarizePrForList(
    { prUrl: base + '/', status: 'passed', pr: { number: 43, title: 'Demo' } },
    '',
  );
  assert.equal(item.url, base);
  assert.equal(item.number, 43);
  assert.equal(item.status, 'passed');
});

test('Codex review action lives on built-in PR cards instead of a separate sidebar', () => {
  for (const fragment of [
    "const PR_UI_SELECT_EVENT = 'codex-review:select-pr';",
    'function createPrCardAction(ctx)',
    "ctx.slots.inject('forge.change-request.card.actions', () => ctx.slots.register({",
    "name: 'forge.change-request.card.actions',",
    "id: 'codex-review-pr-card-action',",
    "label: '用 Codex 审查',",
    'prUiStore.register(url);',
    'prUiStore.select(url);',
    'writeStoredPrUrl(url);',
    'openRightReviewTab(ctx, url);',
    "detectReviewListPrUrls, prUiStore, PR_UI_SELECT_EVENT,",
  ]) {
    assert.ok(source.includes(fragment), `Built-in PR card action is missing: ${fragment}`);
  }
  for (const fragment of [
    'function createPrListNavIcon()',
    'function createPrListPanel()',
    "ctx.slots.inject('main', () => ctx.slots.register({",
    "ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({",
    "key: 'codex-review-prs',",
    "id: 'codex-review-prs',",
    "label: 'Codex PR 审查',",
  ]) {
    assert.ok(!source.includes(fragment), `Obsolete parallel PR sidebar is still present: ${fragment}`);
  }
});

test('PR floating drawer no longer contains a parallel review list', () => {
  for (const fragment of [
    'const [prList, setPrList] = useState(() => readStoredPrUrls());',
    'const startPrInBackground = useCallback(async (targetUrl) => {',
    "'评审列表'",
    '个 PR · 可并行审查',
  ]) {
    assert.ok(!source.includes(fragment), `Obsolete floating PR list is still present: ${fragment}`);
  }
});

test('automatic review targets the explicitly selected PR first', () => {
  for (const fragment of [
    "const autoTarget = active ? (String(url || '').trim() || detectedUrl) : '';",
    "prApi('auto', autoTarget",
    'window.addEventListener(PR_UI_SELECT_EVENT, onSelect)',
    'manualPrRef.current = target;',
  ]) {
    assert.ok(source.includes(fragment), `Selected-PR auto targeting is missing: ${fragment}`);
  }
});
