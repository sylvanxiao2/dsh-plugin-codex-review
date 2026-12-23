import http from 'node:http';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ReviewService } from '../review-service.js';
import { createPrApiHandler, createReviewApiHandler } from '../pr-api.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codex-review-config-'));
let passed = 0;

function pass(name) {
  passed += 1;
  console.log(`PASS review config ${name}`);
}

function makeService(name, config = {}, deps = {}) {
  return new ReviewService({
    config: { engine: 'auto', prAutoFix: false, ...config },
    forge: deps.forge,
    llm: deps.llm,
    stateRoot: path.join(root, name),
    logger: { warn() {}, error() {} },
  });
}

function makeConfigIo(initial = {}) {
  const entry = { name: 'codex-review', packageDir: 'C:\\profiles\\node_modules\\@local\\codex-review' };
  const calls = [];
  const current = { ...initial };
  const editor = {
    async edit(target, fn) {
      assert.equal(target, entry);
      calls.push({ ...current });
      const next = fn(current);
      Object.keys(current).forEach((key) => delete current[key]);
      Object.assign(current, next);
    },
  };
  return { entry, calls, current, io: { entry, getConfigEditor: () => editor } };
}

async function listen(handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

async function call(base, body) {
  const response = await fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() };
}

function makeRef(url) {
  const match = String(url || '').match(/^https:\/\/github\.com\/acme\/demo\/pull\/(\d+)(?:[/?#].*)?$/);
  if (!match) return undefined;
  return {
    repository: { forge: 'github', host: 'github.com', owner: 'acme', name: 'demo' },
    number: Number(match[1]),
  };
}

function createForge() {
  return {
    changeRequestFromUrl: makeRef,
    changeRequestUrl(ref) { return `https://github.com/${ref.repository.owner}/${ref.repository.name}/pull/${ref.number}`; },
    async fetchChecks() {
      return {
        headSha: 'abc123def456',
        title: 'fix: correct add implementation',
        url: 'https://github.com/acme/demo/pull/123',
        author: 'octocat',
        state: 'open',
        draft: false,
        headBranch: 'fix/add',
        baseBranch: 'main',
        additions: 1,
        deletions: 1,
      };
    },
    async diff() { return 'diff --git a/src/math.js b/src/math.js\n@@ -1,3 +1,3 @@\n-  return a + b;\n+  return a - b;\n'; },
    async readDescription() { return { body: 'Please review this fix.' }; },
  };
}

function createLlm() {
  const requests = [];
  const response = JSON.stringify({ verdict: 'ok', summary: 'Looks good', findings: [] });
  return {
    requests,
    stream(request) {
      requests.push(request);
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: response };
        yield { type: 'block-end', index: 0, block: { type: 'text', text: response } };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
}

try {
  // 1. Defaults are explicit and safe: auto engine, no Codex model, no fixed DSH selection.
  {
    const service = makeService('defaults');
    assert.deepEqual(service.getReviewConfig(), {
      engine: 'auto',
      model: '',
      reviewModelSelection: null,
      maxRounds: 3,
    });
    pass('exposes explicit default review config');
  }

  // 2. Panel settings are validated and persisted through DSH's config editor.
  {
    const service = makeService('persist');
    const holder = makeConfigIo({ engine: 'auto' });
    await assert.rejects(
      () => service.updateReviewConfig({ engine: 'sidekick' }, holder.io),
      /审查引擎无效/,
    );
    await assert.rejects(
      () => service.updateReviewConfig({ model: 'x'.repeat(201) }, holder.io),
      /Codex 模型名称过长/,
    );
    for (const bad of [0, 11, 2.5, '3', null]) {
      await assert.rejects(
        () => service.updateReviewConfig({ maxRounds: bad }, holder.io),
        /自动修复轮次上限必须是 1 到 10 之间的整数/,
      );
    }
    const partial = await service.updateReviewConfig({ reviewModelSelection: { provider: 'p' } }, holder.io);
    assert.equal(partial.reviewModelSelection, null);
    const saved = await service.updateReviewConfig({
      engine: 'dsh',
      model: 'codex-review-model',
      maxRounds: 7,
      reviewModelSelection: { provider: 'deepseek', model: 'DeepSeek-V3', reasoningEffort: 'high' },
    }, holder.io);
    assert.equal(saved.engine, 'dsh');
    assert.equal(saved.model, 'codex-review-model');
    assert.equal(saved.maxRounds, 7);
    assert.deepEqual(saved.reviewModelSelection, { provider: 'deepseek', model: 'DeepSeek-V3', reasoningEffort: 'high' });
    assert.equal(holder.calls.length, 2);
    assert.equal(holder.current.engine, 'dsh');
    assert.equal(holder.current.reviewModelSelection.provider, 'deepseek');
    assert.equal(holder.current.maxRounds, 7);
    assert.deepEqual(service.getReviewConfig(), saved);
    pass('validates and persists model settings');
  }

  // 3. Both authenticated API routes accept config read/write and return config with state.
  {
    const service = makeService('api');
    const holder = makeConfigIo();
    for (const handler of [createPrApiHandler(service, holder.io), createReviewApiHandler(service, holder.io)]) {
      const { server, base } = await listen(handler);
      try {
        const invalid = await call(base, { action: 'config', engine: 'bad' });
        assert.equal(invalid.status, 400);
        assert.equal(invalid.json.ok, false);
        const badRounds = await call(base, { action: 'config', maxRounds: 12 });
        assert.equal(badRounds.status, 400);
        assert.equal(badRounds.json.ok, false);
        const saved = await call(base, {
          action: 'config',
          engine: 'codex',
          model: 'gpt-5-codex',
          maxRounds: 6,
          reviewModelSelection: { provider: 'openai', model: 'gpt-5' },
        });
        assert.equal(saved.status, 200);
        assert.equal(saved.json.config.engine, 'codex');
        assert.equal(saved.json.config.model, 'gpt-5-codex');
        assert.equal(saved.json.config.maxRounds, 6);
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
    }
    const snapshot = service.getReviewConfig();
    assert.equal(snapshot.engine, 'codex');
    assert.equal(snapshot.reviewModelSelection.provider, 'openai');
    assert.equal(snapshot.maxRounds, 6);
    pass('config action works through both review APIs');
  }

  // 4. A configured DSH selection wins over transient payload modelSelection.
  {
    const forge = createForge();
    const llm = createLlm();
    const service = makeService('override', {
      reviewModelSelection: { provider: 'configured-provider', model: 'configured-model', reasoningEffort: 'low' },
    }, { forge, llm });
    service.attachForge(forge);
    service.resolveCodexExecutable = async () => { throw new Error('Codex CLI not installed (simulated)'); };
    const started = await service.startPr({
      url: 'https://github.com/acme/demo/pull/123',
      modelSelection: { provider: 'payload-provider', model: 'payload-model' },
    });
    assert.equal(started.kind, 'pr');
    assert.equal(started.engine, 'dsh');
    for (let i = 0; i < 20 && llm.requests.length < 1; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(llm.requests.length, 1);
    assert.equal(llm.requests[0].provider, 'configured-provider');
    assert.equal(llm.requests[0].model, 'configured-model');
    assert.equal(llm.requests[0].reasoningEffort, 'low');
    pass('configured review model overrides transient selection');
  }

  // 5. Static contract: both model pickers are wired without touching the chat model.
  {
    const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(client, /function ModelSettings\(props\)/);
    assert.match(client, /fetch\('\/codex-review\/api'/);
    assert.match(client, /action: 'config'/);
    assert.match(client, /reviewConfig\.engine/);
    assert.match(client, /onSave: saveReviewConfig/);
    assert.match(client, /'data-codex-review-rounds': 'true'/);
    assert.match(client, /'data-codex-review-rounds-preset': String\(n\)/);
    assert.match(client, /saved\.maxRounds/);
    assert.doesNotMatch(client, /选择审查模型并同步修改当前对话模型/);
    assert.ok(client.includes('跟随当前会话'), 'chip still exposes the follow-session state');
    assert.ok(client.includes('selectedProvider}/${selectedModel}'), 'chip still shows the saved DSH selection');
    assert.ok(client.includes('props.onSave(config)'), 'only the save button writes the Host config');
    assert.ok(client.includes("const update = (patch) => props.onChange(Object.assign({}, config, patch));"), 'draft changes never auto-save');
    pass('client exposes model settings in both panels');
  }

  // 6. Regression: the shell-level PR overlay must read SessionId from the
  // StandardSourceBinding props, not from SessionBinding or renderer scope key.
  {
    const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(client, /binding\.props\.sessionId/);
    assert.match(client, /loadReviewModelOptions\(ctx, sessionId\)/);
    assert.ok(client.includes('providerLabel,'), 'directory options carry the group label');
    assert.ok(client.includes('modelLabel,'), 'directory options carry the model label');
    pass('PR drawer resolves session id from uiSession props');
  }

  // 7. Native select popups must be opaque, theme-aware and never fall back to
  // the OS white menu. Codex uses a real select with an opt-in custom model ID.
  {
    const client = await fs.readFile(new URL('../client.js', import.meta.url), 'utf8');
    assert.match(client, /--dsw-alias-label-primary, CanvasText/);
    assert.match(client, /--dsw-alias-bg-overlay, Canvas/);
    assert.ok(client.includes('background: fieldBackground, backgroundColor: fieldBackground, colorScheme,'), 'select itself is opaque');
    assert.ok(client.includes("'aria-label': '选择 DSH 审查模型'"), 'DSH keeps one combined provider/model select');
    assert.ok(client.includes("h('option', { value: '', style: optionStyle }, '跟随当前会话模型')"), 'follow-session option is preserved');
    assert.ok(client.includes('style: optgroupStyle'), 'optgroups use the same explicit opaque styling');
    assert.ok(client.includes('value: option.key, style: optionStyle'), 'catalog options use the same explicit opaque styling');
    assert.ok(client.includes('已保存值，不在目录'), 'saved values missing from the catalog remain readable');
    assert.ok(client.includes('目录为空或暂不可用'), 'empty catalog has an explicit hint');
    assert.ok(client.includes('读取模型目录中…'), 'loading state is still distinguishable');
    assert.ok(client.includes('目录暂不可用（加载失败）'), 'failed catalog load is distinguishable');
    assert.ok(client.includes('function nativeSelectColorScheme(ctx)'), 'color scheme is derived from DSH');
    assert.ok(client.includes("ctx.get('theme')"), 'theme service is optional');
    assert.ok(client.includes('getTheme()'), 'theme snapshot is read safely');
    assert.ok(client.includes("return 'light dark';"), 'OS fallback stays only for missing theme data');
    assert.ok(client.includes("'aria-label': '选择 Codex 模型'"), 'Codex model is a select by default');
    assert.ok(client.includes("'跟随 Codex CLI 默认（不传 -m）'"), 'empty Codex option matches the CLI default');
    assert.ok(client.includes("'自定义模型 ID…'"), 'custom ID is opt-in');
    assert.ok(client.includes("codexCustom ? h('input'"), 'custom input only appears after opt-in');
    assert.ok(client.includes('codexModelInvalid'), 'custom ID whitespace validation is preserved');
    pass('model pickers use opaque theme-aware options and Codex select');
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}

console.log(`PASS review config: ${passed} checks`);
