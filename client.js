window.__ModuleLoader__.load({
  id: 'dsh-plugin-codex-review',
  factory(require) {
    const React = require('react');
    const ReactDOM = require('react-dom');
    const h = React.createElement;
    const { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo } = React;

    const STATUS_META = {
      running: { label: '运行中', color: '#f59e0b' },
      clean: { label: '审查通过', color: '#10b981' },
      issues_found: { label: '发现阻塞问题', color: '#ef4444' },
      awaiting_merge: { label: '等待确认合并', color: '#3b82f6' },
      merged: { label: '已合并', color: '#10b981' },
      merged_local: { label: '已本地合并（未推送）', color: '#f59e0b' },
      max_rounds: { label: '达到最大轮次', color: '#ef4444' },
      blocked: { label: '已中止', color: '#ef4444' },
      cancelled: { label: '已取消', color: '#9ca3af' },
      paused: { label: '已暂停', color: '#f59e0b' },
      interrupted: { label: '已中断', color: '#9ca3af' },
      push_failed: { label: '推送失败', color: '#ef4444' },
    };

    // PR discussion snapshot helpers. `state`/`auto` envelopes carry the
    // persisted discussion snapshot at the top level; an absent field means
    // the caller must keep the previous discussion state, while an explicit
    // null clears it (for example after switching to a PR with none).
    function discussionFromEnvelope(data) {
      if (!data || typeof data !== 'object') return undefined;
      if (!Object.prototype.hasOwnProperty.call(data, 'discussion')) return undefined;
      return data.discussion || null;
    }

    // Default tab: running → 修复中; done/partial/failed → 修复后; otherwise 修复前.
    // A manual choice always wins and is intentionally not cleared by polling.
    function discussionCategoryFor(status, choice) {
      if (choice) return choice;
      const value = status === undefined || status === null ? '' : String(status);
      if (value === 'running') return 'during';
      if (value === 'done' || value === 'partial' || value === 'failed') return 'after';
      return 'before';
    }

    // null means the snapshot has not been read yet (threads missing/null);
    // an array means it was read (possibly empty). Never conflate the two.
    function normalizeDiscussionThreads(state) {
      if (!state || !Array.isArray(state.threads)) return null;
      return state.threads.filter((thread) => thread && thread.id && !thread.isResolved);
    }

    const SEVERITY_COLOR = {
      blocker: '#dc2626',
      high: '#ea580c',
      medium: '#d97706',
      low: '#6b7280',
    };

    const PHASE_LABEL = {
      preflight: '检查仓库',
      reviewing: '审查中',
      fixing: '修复中',
      preparing: '准备修复',
      testing: '运行测试',
      committing: '提交修复',
      pushing: '推送分支',
      done: '完成',
    };

    const softBorder = '1px solid color-mix(in srgb, currentColor 14%, transparent)';
    const softBg = 'color-mix(in srgb, currentColor 5%, transparent)';
    const softBgHover = 'color-mix(in srgb, currentColor 9%, transparent)';

    function Icon(props) {
      const size = props && props.size ? props.size : 16;
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        style: { flex: 'none', opacity: 0.9 },
      },
        h('path', { d: 'M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z' }),
        h('path', { d: 'M18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9.9-2.1z' }),
      );
    }

    // DSH 内置 Forge 的侧栏入口和页面标题都叫「代码评审」。本插件统一把这两处
    // 文案显示为「代码审查」，避免与「Codex 审查」混淆；只改展示，不改 Forge 功能。
    function installReviewWording(ctx) {
      const locale = ctx.locale;
      if (!locale) return;
      // LocaleRuntime.translate 是原型方法，bind() 返回的 t 会在调用时执行
      // this.translate(...)；因此包装原型和实例上的 translate，覆盖已绑定的 t。
      // 用 wrapper 自身的标记判断是否已安装，避免旧版本留在实例上的标记
      // 让新版本误以为已经处理过。
      const proto = Object.getPrototypeOf(locale);
      const renamed = {
        'forgePanel:reviewPage.panel': '代码审查',
        'forgePanel:reviewPage.title': '代码审查',
      };
      const wrap = (target) => {
        if (!target || typeof target.translate !== 'function') return false;
        if (target.translate.__codexReviewWording) return true;
        const originalTranslate = target.translate;
        const patched = function (ns, key, params) {
          const mapped = renamed[ns + ':' + key];
          if (mapped) return mapped;
          return originalTranslate.call(this, ns, key, params);
        };
        patched.__codexReviewWording = true;
        try {
          target.translate = patched;
          return target.translate === patched;
        } catch {
          return false;
        }
      };
      let installed = false;
      try { installed = wrap(proto); } catch { /* ignore */ }
      try { installed = wrap(locale) || installed; } catch { /* ignore */ }
      if (!installed) return;
      // 侧栏可能已经用旧文案完成过一次渲染；触发语言事件让订阅者重新取词。
      try {
        if (typeof locale.publish === 'function' && locale.snapshot) {
          locale.publish(locale.snapshot.active, true);
        }
      } catch { /* 语言服务不可扩展时保持原样，不影响审查功能。 */ }
    }

    function repoStorageKey(sessionId) {
      return sessionId ? `codex-review:repoPath:${sessionId}` : '';
    }

    function readStoredRepo(sessionId) {
      const key = repoStorageKey(sessionId);
      if (!key) return '';
      try {
        return window.localStorage.getItem(key) || '';
      } catch {
        return '';
      }
    }

    function isRepoPathError(message) {
      return /不是 Git 仓库|无法访问|仓库路径|本地 Git 仓库|远端链接/.test(String(message || ''));
    }

    // 输入框默认展示当前会话工作区；只有用户改成别的本地仓库时才写入覆盖值。
    function defaultRepoInput(storedRepo, sessionCwd) {
      const stored = String(storedRepo || '').trim();
      const cwd = String(sessionCwd || '').trim();
      return stored || cwd;
    }

    function normalizeRepoOverride(typed, sessionCwd) {
      const value = String(typed || '').trim();
      const cwd = String(sessionCwd || '').trim();
      if (!value) return '';
      if (cwd && value === cwd) return '';
      return value;
    }

    const panelStore = {
      open: false,
      sessionId: null,
      status: 'idle',
      statusLabel: '尚未审查',
      statusColor: '#9ca3af',
      listeners: new Set(),
    };

    function emitPanelStore() {
      for (const listener of panelStore.listeners) {
        try {
          listener();
        } catch {
          // Ignore a listener that has already been disposed.
        }
      }
    }

    function usePanelStore() {
      const [, setVersion] = useState(0);
      useEffect(() => {
        const listener = () => setVersion((value) => value + 1);
        panelStore.listeners.add(listener);
        return () => { panelStore.listeners.delete(listener); };
      }, []);
    }

    function openPanel(sessionId) {
      const switching = panelStore.sessionId !== sessionId;
      panelStore.open = true;
      panelStore.sessionId = sessionId;
      if (switching) {
        panelStore.status = 'idle';
        panelStore.statusLabel = '尚未审查';
        panelStore.statusColor = '#9ca3af';
      }
      emitPanelStore();
    }

    function closePanel() {
      if (!panelStore.open) return;
      panelStore.open = false;
      emitPanelStore();
    }

    function togglePanel(sessionId) {
      if (panelStore.open && panelStore.sessionId === sessionId) closePanel();
      else openPanel(sessionId);
    }

    function setPanelStatus(sessionId, status, label, color) {
      if (panelStore.sessionId !== sessionId) return;
      if (panelStore.status === status && panelStore.statusLabel === label && panelStore.statusColor === color) return;
      panelStore.status = status;
      panelStore.statusLabel = label;
      panelStore.statusColor = color;
      emitPanelStore();
    }

    function ghostButtonStyle(danger) {
      return {
        appearance: 'none',
        border: softBorder,
        background: 'transparent',
        color: danger ? '#ef4444' : 'inherit',
        borderRadius: 8,
        padding: '4px 10px',
        fontSize: 12,
        lineHeight: '18px',
        fontWeight: 500,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        fontFamily: 'inherit',
      };
    }

    const primaryButtonStyle = {
      appearance: 'none',
      border: '1px solid transparent',
      background: '#2563eb',
      color: '#ffffff',
      borderRadius: 8,
      padding: '4px 12px',
      fontSize: 12,
      lineHeight: '18px',
      fontWeight: 600,
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'inherit',
    };

    function Chip(props) {
      const color = props.color || '#6b7280';
      return h('span', {
        title: props.title,
        style: Object.assign({
          display: 'inline-flex', alignItems: 'center', gap: 4,
          padding: '1px 7px', borderRadius: 999, fontSize: 11, fontWeight: 600,
          color, background: 'color-mix(in srgb, ' + color + ' 14%, transparent)',
          whiteSpace: 'nowrap', flex: 'none',
        }, props.style || {}),
      }, props.children);
    }

    const REVIEW_CONFIG_DEFAULT = {
      engine: 'auto',
      model: '',
      reviewModelSelection: { provider: '', model: '', reasoningEffort: '' },
      maxRounds: 3,
    };

    function normalizeReviewConfig(value) {
      const source = value && typeof value === 'object' ? value : {};
      const engine = ['auto', 'codex', 'dsh'].includes(String(source.engine || '').toLowerCase())
        ? String(source.engine).toLowerCase()
        : REVIEW_CONFIG_DEFAULT.engine;
      const selection = source.reviewModelSelection && typeof source.reviewModelSelection === 'object'
        ? source.reviewModelSelection
        : {};
      const provider = typeof selection.provider === 'string' ? selection.provider.trim() : '';
      const model = typeof selection.model === 'string' ? selection.model.trim() : '';
      const rounds = Number(source.maxRounds);
      return {
        engine,
        model: typeof source.model === 'string' ? source.model.trim() : '',
        maxRounds: Number.isInteger(rounds) && rounds >= 1 && rounds <= 10 ? rounds : REVIEW_CONFIG_DEFAULT.maxRounds,
        reviewModelSelection: provider && model
          ? {
              provider,
              model,
              ...(typeof selection.reasoningEffort === 'string' && selection.reasoningEffort.trim()
                ? { reasoningEffort: selection.reasoningEffort.trim() }
                : {}),
            }
          : { provider: '', model: '', reasoningEffort: '' },
      };
    }

    async function reviewConfigApi(input) {
      let response;
      try {
        response = await fetch('/codex-review/api', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(Object.assign({ action: 'config' }, input || {})),
        });
      } catch {
        throw new Error('无法连接 DSH 的代码审查服务，请确认 DSH 正在运行。');
      }
      let data = null;
      try {
        data = await response.json();
      } catch {
        // Handled below with a useful status message.
      }
      if (!response.ok || !data || data.ok !== true) {
        const message = data && data.error && data.error.message;
        throw new Error(message || ('保存审查模型失败（HTTP ' + response.status + '）'));
      }
      return normalizeReviewConfig(data.config);
    }

    function modelDirectoryService(ctx) {
      try {
        if (ctx.modelDirectories) return ctx.modelDirectories;
        if (typeof ctx.get === 'function') return ctx.get('modelDirectories');
      } catch {
        // Optional service: Codex-only environments do not need model selection.
      }
      return null;
    }

    async function loadReviewModelOptions(ctx, sessionId) {
      if (!sessionId) return [];
      try {
        const resolver = modelDirectoryService(ctx);
        if (!resolver || typeof resolver.directoryFor !== 'function') return [];
        const directory = resolver.directoryFor(sessionId);
        let state = directory && directory.store && directory.store.getSnapshot
          ? directory.store.getSnapshot()
          : null;
        if ((!state || !Array.isArray(state.groups) || !state.groups.length)
          && directory && typeof directory.load === 'function') {
          try {
            const loaded = await directory.load();
            if (loaded && Array.isArray(loaded.groups)) state = loaded;
          } catch {
            // Keep the projected catalog if the directory cannot be refreshed.
          }
        }
        const groups = state && Array.isArray(state.groups) ? state.groups : [];
        const options = [];
        groups.forEach((group) => {
          if (!group || typeof group.id !== 'string') return;
          const models = Array.isArray(group.models) ? group.models : [];
          models.forEach((model) => {
            if (!model || typeof model.id !== 'string') return;
            const providerLabel = group.name || group.id;
            const modelLabel = model.name || model.id;
            const label = [providerLabel, modelLabel].filter(Boolean).join(' / ');
            options.push({
              key: group.id + '\u0000' + model.id,
              provider: group.id,
              model: model.id,
              label,
              providerLabel,
              modelLabel,
              reasoningEffort: model.reasoning && typeof model.reasoning.defaultEffort === 'string'
                ? model.reasoning.defaultEffort
                : '',
            });
          });
        });
        return options;
      } catch {
        return [];
      }
    }

    // Native select popups are painted by the OS, not by the React tree. DSH's
    // theme service tells us whether the active palette is light or dark; when
    // it is unavailable we keep the previous OS-following behaviour.
    function nativeSelectColorScheme(ctx) {
      try {
        const theme = ctx && typeof ctx.get === 'function' ? ctx.get('theme') : null;
        const snapshot = theme && typeof theme.getTheme === 'function' ? theme.getTheme() : null;
        const active = snapshot && snapshot.active ? snapshot.active : null;
        const mode = active && active.colorScheme;
        if (mode === 'dark' || mode === 'light') return mode;
      } catch {
        // Optional service: fall through to the OS-following default.
      }
      return 'light dark';
    }

    function ModelSettings(props) {
      const config = normalizeReviewConfig(props.config);
      const options = Array.isArray(props.options) ? props.options : [];
      const saving = Boolean(props.saving);
      const configSelection = config.reviewModelSelection || {};
      const rawSelection = props.config && props.config.reviewModelSelection && typeof props.config.reviewModelSelection === 'object'
        ? props.config.reviewModelSelection
        : {};
      // Keep the raw provider while the model is being picked: normalizeReviewConfig
      // intentionally drops a provider that has no model yet, but the cascading
      // selects need it to filter the model list.
      const selectedProvider = typeof rawSelection.provider === 'string' ? rawSelection.provider.trim() : (configSelection.provider || '');
      const selectedModel = typeof rawSelection.model === 'string' ? rawSelection.model.trim() : (configSelection.model || '');
      const selectedKey = selectedProvider && selectedModel
        ? selectedProvider + '\u0000' + selectedModel
        : '';
      const rawCodexModel = props.config && typeof props.config.model === 'string' ? props.config.model : '';
      const engineLabel = config.engine === 'codex'
        ? '仅 Codex CLI'
        : config.engine === 'dsh' ? '仅 DSH 模型' : '自动（Codex 优先）';
      // Native select popups are painted by the browser/OS. Use explicit opaque
      // DSH alias backgrounds on the control, options and optgroups so no white
      // OS popup can hide light text, and follow the active DSH theme palette.
      const colorScheme = nativeSelectColorScheme(props.ctx);
      const fieldColor = 'var(--dsw-alias-label-primary, CanvasText)';
      const fieldBackground = 'var(--dsw-alias-bg-overlay, Canvas)';
      const optionStyle = { color: fieldColor, backgroundColor: fieldBackground };
      const optgroupStyle = { color: fieldColor, backgroundColor: fieldBackground };
      const selectStyle = {
        flex: '1 1 130px', minWidth: 0, color: fieldColor, fontFamily: 'inherit', fontSize: 11.5,
        lineHeight: '18px', padding: '4px 7px', borderRadius: 8, outline: 'none',
        border: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
        background: fieldBackground, backgroundColor: fieldBackground, colorScheme,
      };
      const inputStyle = Object.assign({}, selectStyle, { flex: '1 1 120px' });
      const labelStyle = { fontSize: 11.5, opacity: 0.68, whiteSpace: 'nowrap', flex: 'none' };
      const update = (patch) => props.onChange(Object.assign({}, config, patch));
      const alertStyle = { fontSize: 11.5, lineHeight: 1.5, color: '#ef4444', wordBreak: 'break-word' };
      const rounds = config.maxRounds;
      const [roundsText, setRoundsText] = useState(String(rounds));
      const [catalogReady, setCatalogReady] = useState(options.length > 0);
      const [codexCustom, setCodexCustom] = useState(false);
      const [localNotice, setLocalNotice] = useState('');
      useEffect(() => { setRoundsText(String(rounds)); }, [rounds]);
      // No loading flag is passed in: treat a non-empty catalog as ready, and
      // otherwise degrade from "loading" to an explicit empty/unavailable hint.
      useEffect(() => {
        if (options.length > 0) {
          setCatalogReady(true);
          return undefined;
        }
        const timer = setTimeout(() => setCatalogReady(true), 1200);
        return () => clearTimeout(timer);
      }, [options.length]);
      const groupMap = new Map();
      options.forEach((option) => {
        if (!option || typeof option.provider !== 'string') return;
        const groupLabel = option.providerLabel || option.provider;
        if (!groupMap.has(groupLabel)) groupMap.set(groupLabel, []);
        groupMap.get(groupLabel).push(option);
      });
      const groupedOptions = Array.from(groupMap.entries()).map(([label, items]) => ({ label, items }));
      const savedSelectionMissing = Boolean(selectedKey)
        && !options.some((option) => option && option.key === selectedKey);
      const codexModelText = rawCodexModel;
      const codexModelInvalid = codexCustom
        && (!codexModelText.trim() || /\s/.test(codexModelText.trim()));
      const setRounds = (next) => {
        const value = Math.min(10, Math.max(1, Math.round(Number(next) || rounds)));
        update({ maxRounds: value });
      };
      const commitRoundsText = () => {
        const value = Number(roundsText);
        if (Number.isInteger(value) && value >= 1 && value <= 10) update({ maxRounds: value });
        else setRoundsText(String(rounds));
      };
      const roundsButtonStyle = (disabled) => ({
        appearance: 'none', width: 26, height: '100%', border: 'none',
        background: 'var(--dsw-alias-bg-layer-3, rgba(128,128,128,.16))',
        color: fieldColor, fontSize: 14, lineHeight: 1, fontFamily: 'inherit',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.32 : 1,
      });
      const presetStyle = (active) => ({
        appearance: 'none', borderRadius: 6, padding: '1px 8px', fontSize: 11, lineHeight: '18px',
        fontFamily: 'inherit', cursor: saving ? 'default' : 'pointer',
        border: '1px solid ' + (active ? 'var(--dsw-alias-brand-primary, #2563eb)' : 'var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))'),
        background: active ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #2563eb) 14%, var(--dsw-alias-bg-layer-2, Canvas))' : 'var(--dsw-alias-bg-layer-2, transparent)',
        color: active ? 'var(--dsw-alias-brand-primary, #2563eb)' : fieldColor, fontWeight: active ? 600 : 400,
      });
      const chooseModel = (event) => {
        const key = event.target.value;
        if (!key) {
          setLocalNotice('已恢复为跟随当前会话模型。');
          update({ reviewModelSelection: { provider: '', model: '', reasoningEffort: '' } });
          return;
        }
        setLocalNotice('');
        const option = options.find((item) => item.key === key);
        update({
          reviewModelSelection: {
            provider: option ? option.provider : selectedProvider,
            model: option ? option.model : selectedModel,
            ...(option && option.reasoningEffort ? { reasoningEffort: option.reasoningEffort } : {}),
          },
        });
      };
      const chooseCodex = (event) => {
        const value = event.target.value;
        if (value === '__custom__') {
          setCodexCustom(true);
          setLocalNotice('自定义模型 ID 不能为空，也不能包含空白字符。');
          return;
        }
        setCodexCustom(false);
        setLocalNotice('');
        update({ model: value });
      };
      return h('div', {
        style: {
          display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px',
          border: softBorder, borderRadius: 9, background: softBg, minWidth: 0,
        },
      },
        h('div', {
          style: { display: 'flex', alignItems: 'center', gap: 7, rowGap: 4, flexWrap: 'wrap', minWidth: 0, fontSize: 11.5, fontWeight: 650 },
        },
          h('span', { style: { whiteSpace: 'nowrap', flex: 'none' } }, '审查模型'),
          h(Chip, { color: '#7c3aed' }, engineLabel),
          h(Chip, {
            color: '#0ea5e9',
            title: selectedProvider && selectedModel ? `${selectedProvider}/${selectedModel}` : '跟随当前会话',
            style: { maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' },
          }, selectedProvider && selectedModel
            ? `${selectedProvider}/${selectedModel}`
            : selectedProvider ? `${selectedProvider}（待选模型）` : '跟随当前会话'),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('label', { style: labelStyle }, '审查引擎'),
          h('select', {
            'aria-label': '选择审查引擎',
            value: config.engine,
            disabled: saving,
            onChange: (event) => update({ engine: event.target.value }),
            style: selectStyle,
          },
            h('option', { value: 'auto', style: optionStyle }, '自动（Codex 优先，失败回退）'),
            h('option', { value: 'codex', style: optionStyle }, '仅 Codex CLI'),
            h('option', { value: 'dsh', style: optionStyle }, '仅 DSH 模型'),
          ),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('label', { style: labelStyle }, 'DSH 审查模型'),
          h('select', {
            'aria-label': '选择 DSH 审查模型',
            value: selectedKey,
            disabled: saving || (!options.length && !savedSelectionMissing),
            onChange: chooseModel,
            style: selectStyle,
          },
            h('option', { value: '', style: optionStyle }, '跟随当前会话模型'),
            ...groupedOptions.map((group) => h('optgroup', {
              key: group.label, label: group.label, style: optgroupStyle,
            }, ...group.items.map((option) => h('option', {
              key: option.key, value: option.key, style: optionStyle,
            }, option.label)))),
            ...(savedSelectionMissing ? [h('option', {
              value: selectedKey, style: optionStyle, disabled: true,
            }, `${selectedProvider}/${selectedModel}（已保存值，不在目录）`)] : []),
          ),
        ),
        !options.length ? h('div', {
          role: catalogReady ? undefined : 'status',
          style: { fontSize: 11, lineHeight: 1.5, opacity: 0.68 },
        }, catalogReady
          ? (props.error ? '目录暂不可用（加载失败）' : '目录为空或暂不可用')
          : '读取模型目录中…') : null,
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('label', { style: labelStyle }, 'Codex 模型'),
          h('select', {
            'aria-label': '选择 Codex 模型',
            value: codexCustom ? '__custom__' : (config.model || ''),
            disabled: saving,
            onChange: chooseCodex,
            style: inputStyle,
          },
            h('option', { value: '', style: optionStyle }, '跟随 Codex CLI 默认（不传 -m）'),
            ...(config.model ? [h('option', {
              key: 'saved-codex-model', value: config.model, style: optionStyle,
            }, config.model + '（已保存）')] : []),
            h('option', { value: '__custom__', style: optionStyle }, '自定义模型 ID…'),
          ),
          codexCustom ? h('input', {
            type: 'text',
            value: codexModelText,
            disabled: saving,
            placeholder: '例如 gpt-5.1-codex-max；不能包含空白字符',
            spellCheck: false,
            'aria-label': '自定义 Codex 模型 ID',
            onChange: (event) => update({ model: event.target.value }),
            style: inputStyle,
          }) : null,
        ),
        h('div', { style: { height: 1, background: 'color-mix(in srgb, currentColor 12%, transparent)', margin: '2px 0 1px' } }),
        h('div', {
          style: { display: 'flex', alignItems: 'center', gap: 7, rowGap: 4, flexWrap: 'wrap', minWidth: 0, fontSize: 11.5, fontWeight: 650 },
        },
          h('span', { style: { whiteSpace: 'nowrap', flex: 'none' } }, '自动修复'),
          h(Chip, { color: '#d29922' }, `最多修复 ${rounds} 轮`),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
          h('label', { htmlFor: 'codex-review-rounds-input', style: labelStyle }, '修复轮次上限'),
          h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, marginLeft: 'auto' } },
            h('div', {
              role: 'group', 'aria-label': '自动修复轮次上限',
              style: {
                display: 'inline-flex', alignItems: 'center', height: 27, overflow: 'hidden', borderRadius: 8,
                border: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
                background: fieldBackground,
              },
            },
              h('button', {
                type: 'button', 'aria-label': '减少一轮', 'data-codex-review-action': 'rounds-decrease',
                disabled: saving || rounds <= 1, style: roundsButtonStyle(saving || rounds <= 1),
                onClick: () => setRounds(rounds - 1),
              }, '−'),
              h('input', {
                id: 'codex-review-rounds-input', type: 'number', inputMode: 'numeric', min: 1, max: 10, step: 1,
                'aria-label': '自动修复轮次上限', 'data-codex-review-rounds': 'true', disabled: saving,
                value: roundsText,
                onChange: (event) => {
                  const raw = event.target.value;
                  setRoundsText(raw);
                  const value = Number(raw);
                  if (Number.isInteger(value) && value >= 1 && value <= 10) update({ maxRounds: value });
                },
                onBlur: commitRoundsText,
                onKeyDown: (event) => { if (event.key === 'Enter') { commitRoundsText(); event.preventDefault(); } },
                style: {
                  width: 34, height: '100%', padding: 0, border: 'none', outline: 'none', borderRadius: 0,
                  borderLeft: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
                  borderRight: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
                  background: 'transparent', color: fieldColor, textAlign: 'center', fontFamily: 'inherit',
                  fontSize: 12, fontWeight: 650, appearance: 'textfield', MozAppearance: 'textfield',
                },
              }),
              h('button', {
                type: 'button', 'aria-label': '增加一轮', 'data-codex-review-action': 'rounds-increase',
                disabled: saving || rounds >= 10, style: roundsButtonStyle(saving || rounds >= 10),
                onClick: () => setRounds(rounds + 1),
              }, '＋'),
            ),
            h('span', { style: { fontSize: 11.5, opacity: 0.68 } }, '轮'),
          ),
        ),
        h('div', { role: 'group', 'aria-label': '常用修复轮次', style: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' } },
          h('span', { style: { fontSize: 11, opacity: 0.58, marginRight: 1 } }, '常用'),
          ...[1, 2, 3, 5, 10].map((n) => h('button', {
            key: n, type: 'button', disabled: saving, 'data-codex-review-rounds-preset': String(n),
            'aria-pressed': rounds === n, style: presetStyle(rounds === n),
            onClick: () => setRounds(n),
          }, n === 3 ? '3 轮 · 默认' : `${n} 轮`)),
        ),
        h('div', { style: { fontSize: 11, lineHeight: 1.55, opacity: 0.72 } },
          '发现阻塞问题时，每轮自动修复、提交并推送，再复审；达到上限仍有阻塞问题会停止并标记「达到最大轮次」。仅影响自动审查，可设 1–10 轮，默认 3 轮。'),
        h('button', {
          type: 'button', disabled: saving || codexModelInvalid,
          'data-codex-review-action': 'save-config',
          style: Object.assign({}, primaryButtonStyle, {
            alignSelf: 'stretch', textAlign: 'center', padding: '5px 11px', borderRadius: 8,
            fontSize: 11.5, opacity: saving || codexModelInvalid ? 0.55 : 1, cursor: saving || codexModelInvalid ? 'default' : 'pointer',
          }),
          onClick: () => { commitRoundsText(); if (!codexModelInvalid) props.onSave(config); },
        }, saving ? '保存中…' : '保存审查设置'),
        codexModelInvalid ? h('div', { role: 'alert', style: alertStyle }, 'Codex 模型 ID 不能为空或包含空白字符。') : null,
        h('div', { style: { fontSize: 11, lineHeight: 1.5, opacity: 0.62 } },
          '这里只影响代码审查，不会修改当前聊天使用的模型。DSH 模型来自 DSH 模型目录；Codex 模型通过 CLI 的 -m 参数传给 Codex。',
        ),
        localNotice ? h('div', { role: 'status', style: { fontSize: 11, lineHeight: 1.5, opacity: 0.72 } }, localNotice) : null,
        props.error ? h('div', {
          role: 'alert',
          style: alertStyle,
        }, props.error) : null,
      );
    }

    function createPanel(ctx) {
      function panelModelDirectoryService() {
        try {
          if (ctx.modelDirectories) return ctx.modelDirectories;
          if (typeof ctx.get === 'function') return ctx.get('modelDirectories');
        } catch {
          // Optional service: Codex-only environments do not need model selection.
        }
        return null;
      }

      async function resolvePanelModelSelection(sessionId) {
        if (!sessionId) return undefined;
        try {
          const resolver = panelModelDirectoryService();
          if (!resolver || typeof resolver.directoryFor !== 'function') return undefined;
          const directory = resolver.directoryFor(sessionId);
          let current = directory && directory.store && directory.store.getSnapshot
            ? directory.store.getSnapshot().current
            : null;
          if (!current && directory && typeof directory.load === 'function') {
            try {
              const loaded = await directory.load();
              current = loaded && loaded.current ? loaded.current : current;
            } catch {
              // Keep the projected selection if the catalog cannot be refreshed.
            }
          }
          if (!current || !current.provider || !current.model) return undefined;
          return {
            provider: current.provider,
            model: current.model,
            ...(current.reasoningEffort ? { reasoningEffort: current.reasoningEffort } : {}),
          };
        } catch {
          return undefined;
        }
      }

      async function reviewApi(action, extra) {
        const payload = Object.assign({ action }, extra || {});
        let response;
        try {
          response = await fetch('/codex-review/api', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
        } catch {
          throw new Error('无法连接 DSH 的代码审查服务，请确认 DSH 正在运行。');
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
          // Handled below with a useful status message.
        }
        if (!response.ok || !data || data.ok !== true) {
          const message = data && data.error && data.error.message;
          throw new Error(message || ('代码审查服务请求失败（HTTP ' + response.status + '）'));
        }
        const snapshot = data.snapshot || null;
        if (snapshot && data.discussion !== undefined) snapshot.discussion = data.discussion;
        return snapshot;
      }

      return function CodexReviewPanel(props) {
        const sessionId = props.sessionId || (props.session && (props.session.id || (props.session.header && props.session.header.id)));
        const sessionCwd = props.sessionCwd || '';
        const embedded = Boolean(props && props.embedded);
        usePanelStore();
        const [snapshot, setSnapshot] = useState(null);
        const [loaded, setLoaded] = useState(false);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const [notice, setNotice] = useState('');
        const [historyOpen, setHistoryOpen] = useState(false);
        const [historyItems, setHistoryItems] = useState([]);
        const [historyDetailId, setHistoryDetailId] = useState('');
        const [historySnapshot, setHistorySnapshot] = useState(null);
        const [historyLoading, setHistoryLoading] = useState(false);
        const [historyError, setHistoryError] = useState('');
        // 输入框显示当前会话工作区；repoPath 只保留用户显式选择的覆盖值。
        const [repoInput, setRepoInput] = useState(() => defaultRepoInput(readStoredRepo(sessionId), sessionCwd));
        const [repoSelection, setRepoSelection] = useState(() => ({
          path: normalizeRepoOverride(readStoredRepo(sessionId), sessionCwd),
          fromStorage: true,
        }));
        const repoPath = repoSelection.path;
        const effectiveRepoPath = repoPath || sessionCwd;
        const repoSelectionRef = useRef(repoSelection);
        const repoContextRef = useRef(null);
        const sessionCwdRef = useRef(sessionCwd);
        const stateRequestRef = useRef(0);
        const validatedRepoRef = useRef(null);
        const switchingRef = useRef(false);
        const [expanded, setExpanded] = useState(false);
        const [confirmMerge, setConfirmMerge] = useState(false);
        const [reviewConfig, setReviewConfig] = useState(REVIEW_CONFIG_DEFAULT);
        const [modelOptions, setModelOptions] = useState([]);
        const [configSaving, setConfigSaving] = useState(false);
        const [configError, setConfigError] = useState('');
        const aliveRef = useRef(true);
        const pollingRef = useRef(false);

        useLayoutEffect(() => {
          aliveRef.current = true;
          return () => { aliveRef.current = false; };
        }, []);

        // v3.6.1 及以前把仓库路径保存在所有会话共享的旧键里；一个临时目录的残留值
        // 会让其他会话一直打开错误仓库。旧键不再读取，只清理；路径改为按会话保存。
        useEffect(() => {
          try { window.localStorage.removeItem('codex-review:repoPath'); } catch { /* ignore */ }
        }, []);

        useEffect(() => {
          if (!sessionId) return undefined;
          let stale = false;
          Promise.all([
            reviewConfigApi({}),
            loadReviewModelOptions(ctx, sessionId),
          ]).then(([config, options]) => {
            if (stale || !aliveRef.current) return;
            setReviewConfig(normalizeReviewConfig(config));
            setModelOptions(options);
          }).catch((err) => {
            if (!stale && aliveRef.current) {
              setConfigError(err && err.message ? err.message : String(err));
            }
          });
          return () => { stale = true; };
        }, [sessionId, ctx]);

        useLayoutEffect(() => {
          sessionCwdRef.current = sessionCwd;
        }, [sessionCwd]);

        // 会话目录可能比面板挂载稍晚解析出来；没有显式覆盖时同步默认显示值。
        useEffect(() => {
          if (!repoPath && sessionCwd) setRepoInput(sessionCwd);
        }, [sessionCwd, repoPath]);

        const setRepoPath = useCallback((path) => {
          // Invalidate the previous selection before React renders the new one.
          const selection = { path, fromStorage: false };
          repoSelectionRef.current = selection;
          setRepoSelection(selection);
        }, []);

        const getRepoContext = useCallback(() => {
          const context = repoContextRef.current;
          if (aliveRef.current && repoSelectionRef.current === repoSelection
            && context?.sessionId === sessionId && context?.path === effectiveRepoPath) return context;
          return null;
        }, [sessionId, effectiveRepoPath, repoSelection]);

        const fetchState = useCallback(async (silent) => {
          const context = getRepoContext();
          if (!sessionId || !effectiveRepoPath || !context) return;
          const request = ++stateRequestRef.current;
          const isCurrentRequest = () => getRepoContext() === context && stateRequestRef.current === request;
          if (!silent) {
            setError('');
            setNotice('');
          }
          try {
            const result = await reviewApi('state', { repoPath: effectiveRepoPath });
            if (!isCurrentRequest()) return;
            // A successful state response with snapshot=null means this local
            // workspace has no previous review job yet. Refreshing must keep
            // showing the empty state instead of a false "读取状态失败" error.
            if (result) {
              setSnapshot(result);
              setNotice('');
            } else {
              setSnapshot(null);
            }
          } catch (err) {
            if (!isCurrentRequest()) return;
            const message = err && err.message ? err.message : String(err);
            if (!silent) setError(message);
            else if (isRepoPathError(message)) {
              if (repoPath && repoSelection.fromStorage && !switchingRef.current) {
                try {
                  const key = repoStorageKey(sessionId);
                  if (key) window.localStorage.removeItem(key);
                } catch { /* ignore */ }
                setRepoInput(sessionCwdRef.current);
                setRepoPath('');
                return;
              }
              if (repoPath) setError(message);
              else if (message.includes('检测到多个子仓库')) setNotice(message);
              else setNotice('当前会话工作区未找到可审查的本地 Git 仓库。请在「仓库路径」中填写本地 Git 仓库目录，或切换到 Git 仓库后点击「刷新」。');
            }
          } finally {
            if (isCurrentRequest()) setLoaded(true);
          }
        }, [sessionId, effectiveRepoPath, repoPath, repoSelection, getRepoContext, setRepoPath]);

        useLayoutEffect(() => {
          repoContextRef.current = { sessionId, path: effectiveRepoPath };
          const validated = validatedRepoRef.current;
          validatedRepoRef.current = null;
          const hasValidatedState = Boolean(validated) && validated.path === effectiveRepoPath;
          setSnapshot(hasValidatedState ? validated.snapshot : null);
          setLoaded(hasValidatedState);
          setExpanded(false);
          setConfirmMerge(false);
          setError('');
          setNotice('');
          if (!hasValidatedState) fetchState(true);
          return () => { repoContextRef.current = null; };
        }, [sessionId, effectiveRepoPath, fetchState]);

        const applyRepo = useCallback(async () => {
          const context = getRepoContext();
          if (!sessionId || busy || switchingRef.current || !context) return;
          const next = normalizeRepoOverride(repoInput, sessionCwd);
          const candidate = next || sessionCwd;
          if (!candidate) {
            setError('会话工作区尚未就绪，请填写本地 Git 仓库目录。');
            return;
          }
          if (next === repoPath) {
            setRepoInput(candidate);
            return fetchState(false);
          }
          switchingRef.current = true;
          setBusy(true);
          setError('');
          try {
            const result = await reviewApi('state', { repoPath: candidate });
            if (getRepoContext() !== context) return;
            if (!next && sessionCwdRef.current !== candidate) {
              setError('会话工作区已变更，请重新切换。');
              return;
            }
            try {
              const key = repoStorageKey(sessionId);
              if (key && next) window.localStorage.setItem(key, next);
              else if (key) window.localStorage.removeItem(key);
            } catch {
              // The selection still works when localStorage is unavailable.
            }
            setRepoInput(candidate);
            validatedRepoRef.current = { path: candidate, snapshot: result };
            setRepoPath(next);
          } catch (err) {
            if (getRepoContext() === context) setError(err && err.message ? err.message : String(err));
          } finally {
            switchingRef.current = false;
            if (aliveRef.current) setBusy(false);
          }
        }, [sessionId, sessionCwd, repoInput, repoPath, busy, fetchState, getRepoContext, setRepoPath]);

        const saveReviewConfig = useCallback(async (next) => {
          if (configSaving) return;
          setConfigSaving(true);
          setConfigError('');
          try {
            const saved = await reviewConfigApi(next);
            if (!aliveRef.current) return;
            setReviewConfig(saved);
            setNotice('审查模型设置已保存，下次审查即生效。');
          } catch (err) {
            if (aliveRef.current) setConfigError(err && err.message ? err.message : String(err));
          } finally {
            if (aliveRef.current) setConfigSaving(false);
          }
        }, [configSaving]);

        const status = snapshot && snapshot.status;
        useEffect(() => {
          if (status !== 'running') return undefined;
          const timer = setInterval(() => {
            if (pollingRef.current) return;
            pollingRef.current = true;
            fetchState(true).finally(() => { pollingRef.current = false; });
          }, 1800);
          return () => clearInterval(timer);
        }, [status, fetchState]);

        const act = useCallback(async (action, extra, options) => {
          const context = getRepoContext();
          if (!sessionId || !effectiveRepoPath || busy || switchingRef.current || !context) return;
          setBusy(true);
          setError('');
          setConfirmMerge(false);
          try {
            const payload = Object.assign({}, extra || {}, { repoPath: effectiveRepoPath });
            if (action === 'start') {
              const modelSelection = await resolvePanelModelSelection(sessionId);
              if (modelSelection) payload.modelSelection = modelSelection;
              payload.engine = reviewConfig.engine;
              payload.model = reviewConfig.model;
            }
            if (action === 'merge') payload.confirmed = true;
            if (getRepoContext() !== context) return;
            const result = await reviewApi(action, payload);
            if (getRepoContext() !== context) return;
            if (result) setSnapshot(result);
            if (options && options.expand) setExpanded(true);
            await fetchState(true);
          } catch (err) {
            if (getRepoContext() === context) {
              setError(err && err.message ? err.message : String(err));
            }
          } finally {
            if (aliveRef.current) setBusy(false);
          }
        }, [sessionId, effectiveRepoPath, busy, fetchState, getRepoContext, reviewConfig]);

        const meta = STATUS_META[status] || { label: '尚未审查', color: '#9ca3af' };
        useEffect(() => {
          if (!sessionId) return;
          setPanelStatus(sessionId, status || 'idle', meta.label, meta.color);
        }, [sessionId, status, meta.label, meta.color]);

        if (!sessionId || (!embedded && (!panelStore.open || panelStore.sessionId !== sessionId))) return null;

        const running = status === 'running';
        const findings = (snapshot && Array.isArray(snapshot.findings)) ? snapshot.findings : [];
        const blockingCount = (snapshot && Array.isArray(snapshot.blockingFindings)) ? snapshot.blockingFindings.length : 0;
        const panelBlockingFindings = (snapshot && Array.isArray(snapshot.blockingFindings)) ? snapshot.blockingFindings : [];
        const commits = (snapshot && Array.isArray(snapshot.commits)) ? snapshot.commits : [];
        const logs = (snapshot && Array.isArray(snapshot.logs)) ? snapshot.logs : [];
        const target = (snapshot && (snapshot.mergeTarget || snapshot.targetBranch)) || 'main';

        let headline;
        if (!effectiveRepoPath) headline = '正在解析会话工作区…';
        else if (!loaded) headline = '正在读取审查状态…';
        else if (!snapshot) headline = '尚未运行审查';
        else if (running) {
          headline = `${PHASE_LABEL[snapshot.phase] || snapshot.phase || '处理中'}${snapshot.round ? ' · 第 ' + snapshot.round + '/' + snapshot.maxRounds + ' 轮' : ''}`;
          if (snapshot.phase === 'fixing' && panelBlockingFindings.length > 0) {
            const titles = panelBlockingFindings.map((f) => f.title || '未命名问题');
            headline += ` · 正在修复：${titles.length === 1 ? titles[0] : titles[0] + '…'}`;
          }
        }
        else if (snapshot.status === 'clean') headline = '未发现阻塞问题';
        else if (snapshot.status === 'awaiting_merge') headline = `审查通过，${commits.length} 个修复提交待并入 ${target}`;
        else if (snapshot.status === 'merged' || snapshot.status === 'merged_local') headline = snapshot.message || '已合并';
        else if (snapshot.status === 'cancelled' || snapshot.status === 'interrupted') headline = snapshot.message || meta.label;
        else if (blockingCount > 0) headline = `仍有 ${blockingCount} 个阻塞问题`;
        else headline = snapshot.message || meta.label;

        const summaryLine = snapshot && snapshot.summary ? snapshot.summary : '';
        const subline = running && snapshot.message ? snapshot.message : summaryLine;

        const buttons = [];
        if (!snapshot || (!running && status !== 'awaiting_merge')) {
          buttons.push(h('button', {
            key: 'start', type: 'button', disabled: busy || !effectiveRepoPath,
            style: Object.assign({}, primaryButtonStyle, (busy || !effectiveRepoPath) ? { opacity: 0.55, cursor: 'default' } : null),
            title: '审查当前工作区的全部改动（未提交、已暂存、未跟踪）',
            onClick: () => act('start'),
          }, busy ? '处理中…' : (snapshot ? '重新审查' : '开始审查')));
        }
        if (running) {
          buttons.push(h('button', {
            key: 'cancel', type: 'button', disabled: busy,
            style: ghostButtonStyle(true),
            onClick: () => act('cancel'),
          }, '取消'));
        }
        if (status === 'awaiting_merge' && !confirmMerge) {
          buttons.push(h('button', {
            key: 'merge', type: 'button', disabled: busy,
            style: primaryButtonStyle,
            onClick: () => setConfirmMerge(true),
          }, `并入 ${target}`));
          buttons.push(h('button', {
            key: 'skip', type: 'button', disabled: busy,
            style: ghostButtonStyle(false),
            onClick: () => act('skip'),
          }, '暂不合并'));
        }
        if (confirmMerge) {
          buttons.push(h('button', {
            key: 'confirm', type: 'button', disabled: busy,
            style: Object.assign({}, primaryButtonStyle, { background: '#059669' }),
            onClick: () => act('merge'),
          }, `确认合并到 ${target}`));
          buttons.push(h('button', {
            key: 'cancelMerge', type: 'button', disabled: busy,
            style: ghostButtonStyle(false),
            onClick: () => setConfirmMerge(false),
          }, '再想想'));
        }
        buttons.push(h('button', {
          key: 'refresh', type: 'button', disabled: busy || running || !effectiveRepoPath,
          style: Object.assign({}, ghostButtonStyle(false), (busy || running || !effectiveRepoPath) ? { opacity: 0.45, cursor: 'default' } : null),
          title: '刷新状态',
          onClick: () => fetchState(false),
        }, '刷新'));
        if (snapshot) {
          buttons.push(h('button', {
            key: 'toggle', type: 'button',
            style: Object.assign({}, ghostButtonStyle(false), { border: '1px solid transparent', padding: '4px 6px' }),
            onClick: () => setExpanded((value) => !value),
          }, expanded ? '收起 ▴' : '详情 ▾'));
        }

        const topRow = h('div', {
          style: { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' },
        },
          h('span', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 650, fontSize: 12.5, flex: 'none' },
          }, h(Icon), '代码审查'),
          h('span', {
            style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'color-mix(in srgb, currentColor 62%, transparent)', flex: 'none' },
          },
            h('span', {
              style: {
                width: 7, height: 7, borderRadius: '50%', background: meta.color, flex: 'none',
                boxShadow: running ? '0 0 0 3px color-mix(in srgb, ' + meta.color + ' 22%, transparent)' : 'none',
              },
            }),
            meta.label,
          ),
          h('span', {
            style: {
              flex: '1 1 160px', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              fontSize: 12.5, fontWeight: 500, opacity: 0.92,
            },
            title: headline,
          }, headline),
          h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none' } }, buttons),
          h('button', {
            key: 'close', type: 'button', onClick: closePanel, title: '关闭（Esc）', 'aria-label': '关闭代码审查面板',
            style: Object.assign({}, ghostButtonStyle(false), { border: '1px solid transparent', padding: '2px 6px', fontSize: 14, lineHeight: '18px' }),
          }, '✕'),
        );

        const repoRow = h('div', {
          style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 },
        },
          h('span', { style: { fontSize: 11.5, opacity: 0.62, whiteSpace: 'nowrap', flex: 'none' } }, '仓库路径'),
          h('input', {
            type: 'text',
            value: repoInput,
            placeholder: '默认使用当前会话工作区，可填写其他本地 Git 仓库目录',
            spellCheck: false,
            'aria-label': '仓库路径',
            onChange: (event) => setRepoInput(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyRepo();
              }
            },
            style: {
              flex: '1 1 180px', minWidth: 0, color: 'inherit', fontFamily: 'inherit', fontSize: 11.5,
              lineHeight: '18px', padding: '4px 8px', borderRadius: 8, outline: 'none',
              border: softBorder, background: 'color-mix(in srgb, currentColor 5%, transparent)',
            },
          }),
          h('button', {
            type: 'button', disabled: busy,
            style: ghostButtonStyle(false),
            title: '使用填写的仓库路径；清空或填写当前工作区路径可恢复默认',
            onClick: applyRepo,
          }, '切换'),
        );

        const children = [topRow, repoRow, h(ModelSettings, {
          key: 'model-settings',
          config: reviewConfig,
          options: modelOptions,
          saving: configSaving,
          error: configError,
          ctx: ctx,
          onChange: setReviewConfig,
          onSave: saveReviewConfig,
        })];

        if (subline && subline !== headline) {
          children.push(h('div', {
            style: {
              fontSize: 12, lineHeight: 1.5, opacity: 0.72, overflow: 'hidden', textOverflow: 'ellipsis',
              display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
            },
          }, subline));
        }
          const repoIssue = isRepoPathError(error || notice);
        const feedback = error || notice;
        if (feedback) {
          const tone = repoIssue ? '#d97706' : '#ef4444';
          const text = error ? error.replace(/^\[(?:Codex )?代码审查\]\s*/, '') : notice;
          children.push(h('div', {
            style: {
              fontSize: 12, color: tone, background: 'color-mix(in srgb, ' + tone + ' 10%, transparent)',
              borderRadius: 8, padding: '5px 8px', wordBreak: 'break-word',
            },
          }, text));
        }

        if (expanded && snapshot) {
          const details = [];
          details.push(h('div', {
            key: 'meta', style: { display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 11.5, opacity: 0.7 },
          },
            h('span', null, `分支 ${snapshot.branch || '?'} → ${target}`),
            h('span', null, `范围 ${snapshot.scope || 'uncommitted'}`),
            h('span', null, `轮次 ${snapshot.round || 0}/${snapshot.maxRounds || 0}`),
            snapshot.engineLabel ? h('span', null, `引擎 ${snapshot.engineLabel}`) : null,
            snapshot.pushed ? h('span', null, '已推送') : null,
            snapshot.testResult && !snapshot.testResult.skipped ? h('span', null, `测试：${snapshot.testResult.ok ? '通过' : '失败'}`) : null,
            (snapshot.phase === 'fixing' && panelBlockingFindings.length > 0) ? h('span', null, `本轮修复目标：${panelBlockingFindings.map((f) => f.title || '未命名问题').slice(0, 3).join(' · ')}${panelBlockingFindings.length > 3 ? '…' : ''}`) : null,
          ));

          if (findings.length > 0) {
            details.push(h('div', { key: 'findings', style: { display: 'flex', flexDirection: 'column', gap: 6 } },
              findings.map((item, index) => h('div', {
                key: 'f' + index,
                style: {
                  border: softBorder, borderRadius: 8, padding: '6px 9px', background: softBg,
                  display: 'flex', flexDirection: 'column', gap: 3,
                },
              },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                  h(Chip, { color: SEVERITY_COLOR[item.severity] || '#6b7280' }, String(item.severity || 'medium').toUpperCase()),
                  (snapshot.phase === 'fixing' && panelBlockingFindings.some((f) => `${f.severity}|${f.file || ''}|${f.line || ''}|${f.title || ''}` === `${item.severity}|${item.file || ''}|${item.line || ''}|${item.title || ''}`)) ? h(Chip, { color: '#2563eb' }, '正在修复') : null,
                  h('span', { style: { fontWeight: 600, fontSize: 12.5 } }, item.title || '未命名问题'),
                  item.file ? h('span', { style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, opacity: 0.65 } }, `${item.file}${item.line ? ':' + item.line : ''}`) : null,
                ),
                item.description ? h('div', { style: { fontSize: 12, lineHeight: 1.55, opacity: 0.88, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, item.description) : null,
                item.suggestion ? h('div', { style: { fontSize: 12, lineHeight: 1.55, opacity: 0.72, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, `建议：${item.suggestion}`) : null,
              )),
            ));
          }

          if (commits.length > 0) {
            details.push(h('div', { key: 'commits', style: { fontSize: 12, display: 'flex', flexDirection: 'column', gap: 3 } },
              h('div', { style: { fontWeight: 600, opacity: 0.8 } }, `修复提交（${commits.length}）`),
              commits.map((commit) => h('div', { key: commit.sha, style: { display: 'flex', gap: 8, alignItems: 'baseline' } },
                h('code', { style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11.5, opacity: 0.65, flex: 'none' } }, String(commit.sha || '').slice(0, 10)),
                h('span', { style: { wordBreak: 'break-word' } }, commit.message || ''),
              )),
            ));
          }

          if (logs.length > 0) {
            details.push(h('div', { key: 'logs', style: { display: 'flex', flexDirection: 'column', gap: 3 } },
              h('div', { style: { fontSize: 12, fontWeight: 600, opacity: 0.8 } }, '运行日志'),
              h('div', {
                style: {
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11, lineHeight: 1.55,
                  background: softBg, border: softBorder, borderRadius: 8, padding: '6px 9px',
                  maxHeight: 180, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', opacity: 0.85,
                },
              }, logs.slice(-60).join('\n')),
            ));
          }

          if (snapshot.error) {
            details.push(h('div', {
              key: 'err', style: { fontSize: 12, color: '#ef4444', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
            }, `错误：${snapshot.error}`));
          }

          children.push(h('div', {
            style: {
              display: 'flex', flexDirection: 'column', gap: 8,
              borderTop: softBorder, paddingTop: 8, marginTop: 2,
            },
          }, details));
        }

        if (embedded) return h(React.Fragment, null, children);

        return h(React.Fragment, null,
          h('div', {
            key: 'backdrop',
            onClick: closePanel,
            style: { position: 'fixed', inset: 0, zIndex: 2000, background: 'transparent' },
          }),
          h('div', {
            key: 'card',
            role: 'dialog',
            'aria-label': '代码审查',
            style: {
              position: 'fixed', top: 64, right: 20, zIndex: 2001,
              width: 'min(680px, calc(100vw - 32px))', maxHeight: 'calc(100vh - 88px)', overflowY: 'auto',
              padding: '12px 14px', borderRadius: 14,
              border: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
              background: 'var(--dsw-alias-bg-layer-2, #1f1f1f)',
              color: 'var(--dsw-alias-label-primary, inherit)',
              boxShadow: '0 18px 50px rgba(0, 0, 0, 0.35)',
              fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.4,
              display: 'flex', flexDirection: 'column', gap: 6,
            },
          }, children),
        );
      };
    }

    function noSessionCwdHook(selector) {
      return typeof selector === 'function' ? selector(undefined) : undefined;
    }

    // DSH 的 conversation.session.header.utilities 是 session 作用域的标准 slot：
    // 它注入 sessionId/useProjection/useSessions/useWorkspaces，而不是 props.session。
    // 从与内置「项目」行相同的来源取当前会话目录，避免后端误用 Host 的 process.cwd()。
    function pickSessionCwd(values) {
      const candidates = [values.workingDirectory, values.createdIn, values.workspacePath, values.legacyCwd];
      for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
      }
      return '';
    }

    function createTrigger(Panel, DockPanel) {
      return function CodexReviewTrigger(props) {
        usePanelStore();
        const sessionId = props.sessionId || (props.session && (props.session.id || (props.session.header && props.session.header.id)));
        // 三个标准 hooks 必须稳定、无条件地调用；旧版/单测缺少它们时用无状态回退。
        const useProjection = typeof props.useProjection === 'function' ? props.useProjection : noSessionCwdHook;
        const useSessions = typeof props.useSessions === 'function' ? props.useSessions : noSessionCwdHook;
        const useWorkspaces = typeof props.useWorkspaces === 'function' ? props.useWorkspaces : noSessionCwdHook;
        const workingDirectory = useProjection('workingDirectory');
        const createdIn = useSessions((snapshot) => (
          snapshot && snapshot.byId && sessionId && snapshot.byId[sessionId]
            ? snapshot.byId[sessionId].cwd
            : undefined
        ));
        const workspacePath = useWorkspaces((snapshot) => {
          if (!snapshot || !Array.isArray(snapshot.items) || !sessionId) return undefined;
          const owner = snapshot.items.find((item) => item && Array.isArray(item.sessionIds) && item.sessionIds.includes(sessionId));
          return owner ? owner.path : undefined;
        });
        const legacyCwd = props.sessionCwd || (props.session && props.session.header ? props.session.header.cwd : '');
        const sessionCwd = pickSessionCwd({ workingDirectory, createdIn, workspacePath, legacyCwd });
        const active = Boolean(sessionId && panelStore.open && panelStore.sessionId === sessionId);
        const sameSession = Boolean(sessionId && panelStore.sessionId === sessionId);
        const color = sameSession ? panelStore.statusColor : '#9ca3af';
        const label = sameSession ? panelStore.statusLabel : '尚未审查';

        useEffect(() => {
          if (sessionId && panelStore.open && panelStore.sessionId && panelStore.sessionId !== sessionId) closePanel();
        }, [sessionId]);

        useEffect(() => {
          if (!active) return undefined;
          const onKeyDown = (event) => {
            if (event.key === 'Escape') closePanel();
          };
          window.addEventListener('keydown', onKeyDown);
          return () => window.removeEventListener('keydown', onKeyDown);
        }, [active]);

        if (!sessionId) return null;

        const button = h('button', {
          type: 'button',
          'aria-haspopup': 'dialog',
          'aria-expanded': active,
          title: `代码审查 · ${label}`,
          onClick: () => togglePanel(sessionId),
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 6, height: 28, padding: '0 8px',
            borderRadius: 8, border: active ? softBorder : '1px solid transparent',
            background: active ? softBgHover : 'transparent', color: 'inherit',
            cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit', fontSize: 12, lineHeight: '18px',
          },
        },
          h(Icon),
          h('span', null, '代码审查'),
          h('span', {
            style: {
              width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none',
              boxShadow: label === '运行中' ? '0 0 0 3px color-mix(in srgb, ' + color + ' 22%, transparent)' : 'none',
            },
          }),
        );

        const canPortal = typeof document !== 'undefined' && ReactDOM && typeof ReactDOM.createPortal === 'function';
        return h(React.Fragment, null,
          button,
          canPortal ? ReactDOM.createPortal(h(CodexReviewConversationDialog, {
            key: sessionId,
            sessionId,
            Panel,
            DockPanel,
            sessionCwd,
          }), document.body) : null,
        );
      };
    }

    // Normal conversation's "代码审查" button opens the local workspace review
    // dialog only; PR review stays in the code review page's right rail.
    // The shared visual language (status dot, model settings, round/log view,
    // ghost/primary buttons) keeps the two entry points consistent.
    function CodexReviewConversationDialog(props) {
      usePanelStore();
      const sessionId = props.sessionId || '';
      const sessionCwd = props.sessionCwd || '';
      const DockPanel = props.DockPanel || props.Panel;

      if (!sessionId || !panelStore.open || panelStore.sessionId !== sessionId) return null;

      const header = h('div', {
        style: {
          display: 'flex', alignItems: 'center', gap: 8, flex: 'none',
          padding: '10px 14px 8px', borderBottom: softBorder,
        },
      },
        h('div', { style: { fontSize: 13, fontWeight: 650, flex: 'none' } }, '代码审查'),
        h('div', {
          style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary, #9ca3af)', flex: '1 1 auto', minWidth: 0 },
        },
          '本地工作区审查 · PR 审查请前往「代码审查」页',
        ),
        h('button', {
          type: 'button', onClick: closePanel, title: '关闭（Esc）', 'aria-label': '关闭代码审查面板',
          style: Object.assign({}, ghostButtonStyle(false), { border: '1px solid transparent', padding: '2px 6px', fontSize: 14, lineHeight: '18px' }),
        }, '✕'),
      );

      const body = h('div', { style: { flex: '1 1 auto', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
        h(DockPanel, { key: sessionId, mode: 'local', sessionId, sessionCwd, embedded: true }));

      return h(React.Fragment, null,
        h('div', {
          key: 'unified-backdrop', onClick: closePanel,
          style: { position: 'fixed', inset: 0, zIndex: 2000, background: 'transparent' },
        }),
        h('div', {
          key: 'unified-card', role: 'dialog', 'aria-label': '代码审查',
          'data-codex-review-dialog': 'conversation',
          style: {
            position: 'fixed', top: 56, right: 20, zIndex: 2001,
            width: 'min(560px, calc(100vw - 32px))', height: 'min(820px, calc(100vh - 80px))',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
            borderRadius: 14,
            border: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
            background: 'var(--dsw-alias-bg-layer-2, #1f1f1f)',
            color: 'var(--dsw-alias-label-primary, inherit)',
            boxShadow: '0 18px 50px rgba(0, 0, 0, 0.35)',
            fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.4,
          },
        }, header, body),
      );
    }

    function writeStoredPrUrl(value) {
      try {
        if (value) window.localStorage.setItem('codex-review:prUrl', value);
        else window.localStorage.removeItem('codex-review:prUrl');
      } catch {
        // localStorage may be unavailable; the input still works for this session.
      }
    }

    const PR_LIST_KEY = 'codex-review:prUrls';
    const PR_UI_SELECT_EVENT = 'codex-review:select-pr';

    // Shared UI state between the built-in change-request cards and the
    // review overlay. The card owns PR selection; the overlay owns actions.
    const prUiStore = {
      states: new Map(),
      selected: '',
      listeners: new Set(),
      emit() {
        for (const listener of Array.from(this.listeners)) {
          try { listener(); } catch { /* Keep other listeners alive. */ }
        }
      },
      subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
      },
      register(values) {
        let changed = false;
        for (const value of Array.isArray(values) ? values : [values]) {
          const key = normalizePrUrl(value);
          if (!key || this.states.has(key)) continue;
          this.states.set(key, { status: 'none' });
          changed = true;
        }
        if (changed) this.emit();
      },
      list() {
        return Array.from(this.states.keys()).slice(0, 40);
      },
      get(url) {
        const key = normalizePrUrl(url);
        return key ? this.states.get(key) || null : null;
      },
      set(url, state) {
        const key = normalizePrUrl(url);
        if (!key || !state) return;
        this.states.set(key, state);
        this.emit();
      },
      getSelected() {
        return this.selected;
      },
      select(url) {
        const key = normalizePrUrl(url);
        if (!key) return;
        this.selected = key;
        this.emit();
        try {
          if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function' && typeof window.dispatchEvent === 'function') {
            window.dispatchEvent(new window.CustomEvent(PR_UI_SELECT_EVENT, { detail: { url: key } }));
          }
        } catch { /* Selection still works inside this module. */ }
      },
    };

    function readStoredPrUrls() {
      try {
        const raw = window.localStorage.getItem(PR_LIST_KEY) || '';
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? parsed.map((item) => normalizePrUrl(item)).filter((item) => !!item).slice(0, 20)
          : [];
      } catch {
        return [];
      }
    }

    function writeStoredPrUrls(urls) {
      try {
        window.localStorage.setItem(PR_LIST_KEY, JSON.stringify(urls.slice(0, 20)));
      } catch {
        // localStorage may be unavailable; the in-memory list still works.
      }
    }

    function detectReviewListPrUrls() {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return [];
      const values = [];
      try {
        const items = Array.from(document.querySelectorAll('[data-forge-review-item]'));
        for (const item of items) {
          const value = item && item.getAttribute ? item.getAttribute('data-forge-review-item') : '';
          const url = normalizePrUrl(value || elementText(item));
          if (url) values.push(url);
        }
        const detail = document.querySelector('[data-forge-review-detail]');
        if (detail && detail.getAttribute) {
          const current = normalizePrUrl(detail.getAttribute('data-forge-review-detail'));
          if (current) values.unshift(current);
        }
      } catch {
        // The DOM can be replaced during navigation; the next poll will retry.
      }
      return mergePrUrls(values);
    }

    function mergePrUrls(...groups) {
      const seen = new Set();
      const out = [];
      for (const group of groups) {
        for (const value of group || []) {
          const url = normalizePrUrl(value);
          if (!url || seen.has(url)) continue;
          seen.add(url);
          out.push(url);
        }
      }
      return out.slice(0, 20);
    }

    function summarizePrForList(snapshot, fallbackUrl) {
      const state = snapshot || {};
      const pr = state.pr || {};
      return {
        url: normalizePrUrl(state.prUrl || fallbackUrl || ''),
        title: pr.title || state.prUrl || fallbackUrl || 'PR',
        number: pr.number || '',
        repository: pr.repository || '',
        status: state.status || 'none',
        phase: state.phase || '',
        message: state.message || '',
        engineLabel: state.engineLabel || '',
        blockingCount: Array.isArray(state.blockingFindings) ? state.blockingFindings.length : 0,
        findingsCount: Array.isArray(state.findings) ? state.findings.length : 0,
        startedAt: state.startedAt || '',
      };
    }

    function elementText(element) {
      if (!element) return '';
      return String(element.textContent || element.innerText || element.value || '').trim();
    }

    function inferForgeBase(owner, repo) {
      if (typeof document === 'undefined') return 'https://github.com';
      let fallback = '';
      try {
        const anchors = document.querySelectorAll ? Array.from(document.querySelectorAll('a[href]')) : [];
        const here = typeof location !== 'undefined' && location.href ? location.href : undefined;
        for (const anchor of anchors) {
          const href = anchor.getAttribute && anchor.getAttribute('href');
          if (!href) continue;
          let url;
          try { url = new URL(href, here); } catch { continue; }
          if (!/^https?:$/i.test(url.protocol)) continue;
          if (owner && repo && url.pathname.indexOf('/' + owner + '/' + repo) === 0) return url.origin;
          if (/github|gitlab/i.test(url.hostname)) return url.origin;
          if (!fallback && !/dsh|deepseek|localhost|127\.0\.0\.1/i.test(url.hostname)) fallback = url.origin;
        }
      } catch {
        // Fall through to the text hint below.
      }
      try {
        const text = document.body ? (document.body.innerText || document.body.textContent || '') : '';
        if (/gitlab/i.test(text)) return 'https://gitlab.com';
      } catch {
        // Ignore inaccessible body text.
      }
      return fallback || 'https://github.com';
    }

    function normalizePrUrl(value, ownerHint, repoHint) {
      const raw = String(value == null ? '' : value)
        .trim()
        .replace(/[),.;，。]+$/, '')
        .replace(/\/+$/, '');
      if (!raw) return '';
      if (/^https?:\/\/\S+$/i.test(raw)) {
        // Canonicalize full URLs so `/pull/43`, `/pull/43/files`, query strings
        // and trailing slashes all map to one PR row. Detection often finds the
        // same PR in several DOM attributes with slightly different URLs.
        try {
          const parsed = new URL(raw);
          const parts = parsed.pathname.split('/').filter(Boolean);
          if (parts.length >= 4 && /^\d+$/.test(parts[3]) && /^(pull|pulls|merge_requests)$/i.test(parts[2])) {
            const kind = /merge_requests/i.test(parts[2]) ? '/-/merge_requests' : '/pull';
            return parsed.origin + '/' + parts[0] + '/' + parts[1] + kind + '/' + parts[3];
          }
          if (parts.length >= 5 && parts[2] === '-' && /^merge_requests$/i.test(parts[3]) && /^\d+$/.test(parts[4])) {
            return parsed.origin + '/' + parts[0] + '/' + parts[1] + '/-/merge_requests/' + parts[4];
          }
          return parsed.origin + parsed.pathname.replace(/\/+$/, '');
        } catch {
          return raw;
        }
      }
      let match = raw.match(/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\s*(?:#|!|\/pull\/|\/-\/merge_requests\/|\/merge_requests\/)\s*(\d+)/i);
      if (!match && ownerHint && repoHint) {
        const number = raw.match(/(?:#|!|pull\/|merge_requests\/)\s*(\d+)/i);
        if (number) match = ['', ownerHint, repoHint, number[1]];
      }
      if (!match) return '';
      const owner = match[1];
      const repo = match[2];
      const number = match[3];
      const base = inferForgeBase(owner, repo);
      if (!base) return '';
      const gitlab = /gitlab/i.test(base) || (typeof document !== 'undefined' && document.body && /gitlab/i.test(document.body.innerText || document.body.textContent || ''));
      return gitlab
        ? base + '/' + owner + '/' + repo + '/-/merge_requests/' + number
        : base + '/' + owner + '/' + repo + '/pull/' + number;
    }

    function detectCurrentPrUrl() {
      if (typeof document === 'undefined' || !document.querySelector) return '';
      const fromValue = (value, ownerHint, repoHint) => {
        const normalized = normalizePrUrl(value, ownerHint, repoHint);
        return normalized;
      };
      try {
        const detail = document.querySelector('[data-forge-review-detail]');
        if (detail) {
          const value = fromValue(detail.getAttribute('data-forge-review-detail'));
          if (value) return value;
          const textValue = fromValue(elementText(detail));
          if (textValue) return textValue;
        }
        const current = document.querySelector('[data-forge-review-item][aria-current="true"]');
        if (current) {
          const value = fromValue(current.getAttribute('data-forge-review-item'));
          if (value) return value;
          const textValue = fromValue(elementText(current));
          if (textValue) return textValue;
        }
        const selected = document.querySelector('[aria-current="true"],[aria-selected="true"]');
        if (selected) {
          const textValue = fromValue(elementText(selected));
          if (textValue) return textValue;
        }
        const anchors = Array.from(document.querySelectorAll('a[href]'));
        for (const anchor of anchors) {
          // The review overlay renders a link to the PR it is currently showing.
          // Counting that link as a page signal pins detection to the old PR and
          // stops the overlay from following PR switches on the forge page.
          if (typeof anchor.closest === 'function') {
            if (anchor.closest('[data-codex-review-overlay="true"]')) continue;
            if (anchor.closest('[data-codex-review-docked="true"]')) continue;
          }
          const href = anchor.getAttribute && anchor.getAttribute('href');
          if (href && /\/pull\/\d+|\/-\/merge_requests\/\d+|\/merge_requests\/\d+/i.test(href)) {
            const value = fromValue(href);
            if (value) return value;
          }
        }
        const inputs = Array.from(document.querySelectorAll('input,textarea')).filter((input) => !(typeof input.closest === 'function' && input.closest('[data-codex-review-docked="true"]')));
        for (const input of inputs) {
          const label = [input.getAttribute && input.getAttribute('placeholder'), input.getAttribute && input.getAttribute('aria-label'), elementText(input)].join(' ');
          if (!/链接|url|pr|pull|merge/i.test(label)) continue;
          const value = fromValue(input.value || '');
          if (value) return value;
        }
        let bodyText = document.body ? (document.body.innerText || document.body.textContent || '') : '';
        // The docked review panel renders the PR it is showing; never let its
        // own text pin detection to the previous PR.
        try {
          const dockedNode = document.body && document.body.querySelector ? document.body.querySelector('[data-codex-review-docked="true"]') : null;
          if (dockedNode && document.body.cloneNode) {
            const clone = document.body.cloneNode(true);
            const cloneDock = clone.querySelector ? clone.querySelector('[data-codex-review-docked="true"]') : null;
            if (cloneDock && cloneDock.parentNode) cloneDock.parentNode.removeChild(cloneDock);
            bodyText = clone.textContent || '';
          }
        } catch {
          // Keep the plain body text when cloning is unavailable.
        }
        const full = bodyText.match(/https?:\/\/[^\s<>"']+?\/(?:-\/merge_requests|merge_requests|pull)\/\d+/i);
        if (full) {
          const value = fromValue(full[0]);
          if (value) return value;
        }
        const ref = bodyText.match(/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\s*(?:#|!)\s*(\d+)/);
        if (ref) return fromValue(ref[0]);
      } catch {
        // Progressive enhancement only; the URL field is always editable.
      }
      return '';
    }

    function codeReviewNavIsActive() {
      if (typeof document === 'undefined' || !document.querySelectorAll) return false;
      try {
        const nodes = Array.from(document.querySelectorAll('button,[role="button"],a,[data-panel-id]'));
        for (const node of nodes) {
          const text = elementText(node);
          const label = String((node.getAttribute && node.getAttribute('aria-label')) || (node.getAttribute && node.getAttribute('title')) || '').trim();
          const panelId = String((node.getAttribute && node.getAttribute('data-panel-id')) || (node.dataset && node.dataset.panelId) || '');
          if (!(text === '代码审查' || label === '代码审查' || /代码审查/.test(text) || panelId === 'forge-review' || panelId === 'code-review')) continue;
          let current = node;
          for (let depth = 0; current && depth < 5; depth += 1, current = current.parentElement) {
            const ariaCurrent = current.getAttribute && current.getAttribute('aria-current');
            const ariaSelected = current.getAttribute && current.getAttribute('aria-selected');
            if (ariaCurrent === 'true' || ariaCurrent === 'page' || ariaSelected === 'true') return true;
            const className = typeof current.className === 'string' ? current.className : '';
            if (/(^|\s)(active|selected|current|is-active|is-selected)(\s|$)/i.test(className)) return true;
            if (current.dataset && (current.dataset.active === 'true' || current.dataset.selected === 'true' || current.dataset.current === 'true')) return true;
          }
        }
      } catch {
        // Fail closed: no PR overlay when the page shape cannot be inspected.
      }
      return false;
    }

    function computeReviewActive(layoutInfo) {
      let layoutId = '';
      try {
        layoutId = String(layoutInfo && layoutInfo.getSnapshot && layoutInfo.getSnapshot().activePanelId || '');
      } catch {
        // Keep looking at the visible navigation.
      }
      const navActive = codeReviewNavIsActive();
      const active = layoutId === 'forge-review' || layoutId === 'code-review' || layoutId === 'forgeReview' || navActive;
      return active;
    }

    function createPrOverlay(ctx) {
      const PR_PHASE_LABEL = Object.assign({}, PHASE_LABEL, {
        fetching: '读取 PR',
        preparing: '准备修复',
      });

      function modelDirectoryService() {
        try {
          if (ctx.modelDirectories) return ctx.modelDirectories;
          if (typeof ctx.get === 'function') return ctx.get('modelDirectories');
        } catch {
          // Optional service: Codex-only environments do not need model selection.
        }
        return null;
      }

      async function resolveModelSelection(sessionId) {
        if (!sessionId) return undefined;
        try {
          const resolver = modelDirectoryService();
          if (!resolver || typeof resolver.directoryFor !== 'function') return undefined;
          const directory = resolver.directoryFor(sessionId);
          let current = directory && directory.store && directory.store.getSnapshot
            ? directory.store.getSnapshot().current
            : null;
          if (!current && directory && typeof directory.load === 'function') {
            try {
              const loaded = await directory.load();
              current = loaded && loaded.current ? loaded.current : current;
            } catch {
              // Keep the projected selection if the catalog cannot be refreshed.
            }
          }
          if (!current || !current.provider || !current.model) return undefined;
          return {
            provider: current.provider,
            model: current.model,
            ...(current.reasoningEffort ? { reasoningEffort: current.reasoningEffort } : {}),
          };
        } catch {
          return undefined;
        }
      }

      async function prApiEnvelope(action, target, modelSelection, extra) {
        const payload = Object.assign({ action }, extra || {});
        if (target) payload.url = target;
        if (modelSelection) payload.modelSelection = modelSelection;
        let response;
        try {
          response = await fetch('/codex-review/pr-api', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
        } catch {
          throw new Error('无法连接 DSH 的 PR 审查服务，请确认 DSH 正在运行。');
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
          // Handled below with a useful status message.
        }
        if (!response.ok || !data || data.ok !== true) {
          const message = data && data.error && data.error.message;
          throw new Error(message || ('PR 审查服务请求失败（HTTP ' + response.status + '）'));
        }
        return data;
      }

      async function prApi(action, target, modelSelection, extra, returnEnvelope) {
        const data = await prApiEnvelope(action, target, modelSelection, extra);
        return returnEnvelope === true ? data : (data.snapshot || null);
      }

      async function prApiData(action, extra) {
        let response;
        try {
          response = await fetch('/codex-review/pr-api', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({ action }, extra || {})),
          });
        } catch {
          throw new Error('无法连接 DSH 的 PR 审查服务，请确认 DSH 正在运行。');
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
          // Handled below with a useful status message.
        }
        if (!response.ok || !data || data.ok !== true) {
          const message = data && data.error && data.error.message;
          throw new Error(message || ('PR 审查服务请求失败（HTTP ' + response.status + '）'));
        }
        return data;
      }

      // Same-origin local review API, shared by the dock's local mode. PR mode
      // keeps using prApi/prApiData exclusively; local mode never calls them.
      async function reviewApi(action, extra) {
        const payload = Object.assign({ action }, extra || {});
        let response;
        try {
          response = await fetch('/codex-review/api', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
        } catch {
          throw new Error('无法连接 DSH 的代码审查服务，请确认 DSH 正在运行。');
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
          // Handled below with a useful status message.
        }
        if (!response.ok || !data || data.ok !== true) {
          const message = data && data.error && data.error.message;
          throw new Error(message || ('代码审查服务请求失败（HTTP ' + response.status + '）'));
        }
        const snapshot = data.snapshot || null;
        if (snapshot && data.discussion !== undefined) snapshot.discussion = data.discussion;
        return snapshot;
      }

      // Same-origin control plane for the parallel formation. Disabled by
      // default; polling errors stay silent so a missing/closed parallel API
      // never affects the existing single-agent dock.
      async function parallelApi(action, body) {
        let response;
        try {
          response = await fetch('/codex-review/parallel-api', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(Object.assign({}, body || {}, { action })),
          });
        } catch {
          throw new Error('无法连接 DSH 的并行编队服务。');
        }
        let data = null;
        try {
          data = await response.json();
        } catch {
          // Handled below with a status error.
        }
        if (!response.ok || !data || data.ok !== true) {
          const message = data && data.error && data.error.message;
          throw new Error(message || ('并行编队服务请求失败（HTTP ' + response.status + '）'));
        }
        return data;
      }

      // `embedded` renders the very same review panel inside the right sidebar
      // tab. In that mode the PR identity is injected (from the authoritative
      // change-request card), never sniffed from the DOM — that sniffing is the
      // root cause of "switched PR but the panel stayed on the old one".
      function CodexReviewPrOverlayInner(props) {
        const embedded = Boolean(props && props.embedded);
        // forceActive: the docked panel lives outside the forge page's own
        // navigation state, so it tells the inner panel to stay active.
        const forced = Boolean(props && props.forceActive);
        const layoutInfo = ctx.layout && ctx.layout.panelInfo;
        const currentBinding = ctx.uiSession && ctx.uiSession.current;
        const [active, setActive] = useState(() => embedded ? true : computeReviewActive(layoutInfo));
        const [binding, setBinding] = useState(() => {
          try {
            return currentBinding && currentBinding.getSnapshot ? currentBinding.getSnapshot() : null;
          } catch {
            return null;
          }
        });
        const [open, setOpen] = useState(embedded ? true : false);
        const [url, setUrl] = useState('');
        // Authoritative PR source when embedded: the injected url, else the
        // url selected on a change-request card via prUiStore. No DOM query.
        const injectedUrl = embedded
          ? normalizePrUrl((props && props.prUrl) || prUiStore.getSelected())
          : '';
        const detectedUrl = embedded
          ? ((active || forced) ? injectedUrl : '')
          : (active ? detectCurrentPrUrl() : '');
        const [snapshot, setSnapshot] = useState(null);
        const [loaded, setLoaded] = useState(false);
        const [busy, setBusy] = useState(false);
        const [error, setError] = useState('');
        const [notice, setNotice] = useState('');
        const [autoMode, setAutoMode] = useState(() => {
          try { return window.localStorage.getItem('codex-review:prAuto') !== '0'; } catch { return true; }
        });
        const [autoFixMode, setAutoFixMode] = useState(() => {
          try { return window.localStorage.getItem('codex-review:prAutoFix') === '1'; } catch { return false; }
        });
        const [historyOpen, setHistoryOpen] = useState(false);
        const [historyItems, setHistoryItems] = useState([]);
        const [historyDetailId, setHistoryDetailId] = useState('');
        const [historySnapshot, setHistorySnapshot] = useState(null);
        const [historyLoading, setHistoryLoading] = useState(false);
        const [historyError, setHistoryError] = useState('');
        const [prStates, setPrStates] = useState({});
        const [reviewConfig, setReviewConfig] = useState(REVIEW_CONFIG_DEFAULT);
        const [modelOptions, setModelOptions] = useState([]);
        const [configSaving, setConfigSaving] = useState(false);
        const [configError, setConfigError] = useState('');
        const aliveRef = useRef(true);
        const pollingRef = useRef(false);
        const autoUrlRef = useRef('');
        const manualPrRef = useRef('');
        const urlRef = useRef(url.trim());
        urlRef.current = url.trim();
        // uiSession.current is a StandardSourceBinding: the SessionId lives in
        // `props.sessionId`, while `key` is only the renderer scope identity.
        // The model directory service resolves per-session selection by this id.
        const sessionId = props && props.sessionId ? String(props.sessionId) : (binding && binding.props && binding.props.sessionId
          ? String(binding.props.sessionId)
          : (binding && (binding.sessionId || binding.key) ? String(binding.sessionId || binding.key) : ''));

        const rememberPrUrls = useCallback((values) => {
          // Keep the historic list for diagnostics; the visible PR list now
          // lives in the left panel, so only persist, never re-render here.
          try {
            window.localStorage.setItem(PR_LIST_KEY, JSON.stringify(mergePrUrls(values).slice(0, 20)));
          } catch { /* localStorage may be unavailable. */ }
        }, []);

        const putPrState = useCallback((url, value) => {
          const key = normalizePrUrl(url) || String(url || '').trim();
          if (!key) return;
          prUiStore.set(key, value);
          setPrStates((previous) => ({ ...previous, [key]: value }));
        }, []);

        const selectPr = useCallback((targetUrl) => {
          const target = normalizePrUrl(targetUrl) || String(targetUrl || '').trim();
          if (!target || target === urlRef.current) {
            setOpen(true);
            return;
          }
          autoUrlRef.current = '';
          urlRef.current = target;
          setUrl(target);
          setSnapshot(prStates[target] || null);
          setLoaded(false);
          setBusy(false);
          setError('');
          setNotice('');
          setOpen(true);
          let stale = false;
          (async () => {
            try {
              const result = await prApi('state', target);
              if (!stale && aliveRef.current && urlRef.current === target) setSnapshot(result);
            } catch (err) {
              if (!stale && aliveRef.current && urlRef.current === target) {
                setError(err && err.message ? err.message : String(err));
              }
            } finally {
              if (!stale && aliveRef.current && urlRef.current === target) setLoaded(true);
            }
          })();
          return () => { stale = true; };
        }, [prStates]);

        // A click in the left PR-list panel selects exactly one PR. All review
        // buttons in this overlay then operate on that URL only.
        useEffect(() => {
          if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return undefined;
          const onSelect = (event) => {
            const target = normalizePrUrl(event && event.detail && event.detail.url);
            if (!target || !aliveRef.current) return;
            manualPrRef.current = target;
            setActive(true);
            selectPr(target);
          };
          window.addEventListener(PR_UI_SELECT_EVENT, onSelect);
          return () => window.removeEventListener(PR_UI_SELECT_EVENT, onSelect);
        }, [selectPr]);

        useEffect(() => {
          let stale = false;
          Promise.all([
            reviewConfigApi({}),
            loadReviewModelOptions(ctx, sessionId),
          ]).then(([config, options]) => {
            if (stale || !aliveRef.current) return;
            setReviewConfig(normalizeReviewConfig(config));
            setModelOptions(options);
          }).catch((err) => {
            if (!stale && aliveRef.current) {
              setConfigError(err && err.message ? err.message : String(err));
            }
          });
          return () => { stale = true; };
        }, [sessionId, ctx]);

        useEffect(() => {
          aliveRef.current = true;
          return () => { aliveRef.current = false; };
        }, []);

        useEffect(() => {
          if (!layoutInfo || typeof layoutInfo.subscribe !== 'function') return undefined;
          const update = () => {
            if (manualPrRef.current || forced) return;
            try {
              setActive(computeReviewActive(layoutInfo));
            } catch {
              // Keep the previous value while the layout store is being replaced.
            }
          };
          update();
          const dispose = layoutInfo.subscribe(update);
          return typeof dispose === 'function' ? dispose : undefined;
        }, [layoutInfo]);

        // React panel ids are not stable across DSH upgrades and the visible
        // navigation is the source of truth for the user. Watch both.
        useEffect(() => {
          if (typeof document === 'undefined') return undefined;
          const update = () => {
            if (manualPrRef.current || forced) return;
            setActive(computeReviewActive(layoutInfo));
          };
          update();
          let observer;
          try {
            if (typeof MutationObserver !== 'undefined' && (document.body || document.documentElement)) {
              observer = new MutationObserver(update);
              observer.observe(document.body || document.documentElement, {
                subtree: true, childList: true, attributes: true,
                attributeFilter: ['aria-current', 'aria-selected', 'class', 'data-active', 'data-selected', 'data-panel-id'],
              });
            }
          } catch {
            // The interval below is the fallback when observation is unavailable.
          }
          const timer = setInterval(update, 1000);
          return () => {
            if (observer) observer.disconnect();
            clearInterval(timer);
          };
        }, [layoutInfo]);

        useEffect(() => {
          if (!currentBinding || typeof currentBinding.subscribe !== 'function') return undefined;
          const update = () => {
            try {
              setBinding(currentBinding.getSnapshot ? currentBinding.getSnapshot() : null);
            } catch {
              // Keep the previous binding while the session service is being replaced.
            }
          };
          update();
          const dispose = currentBinding.subscribe(update);
          return typeof dispose === 'function' ? dispose : undefined;
        }, [currentBinding]);

        const fetchPr = useCallback(async (silent, overrideUrl) => {
          const target = String(typeof overrideUrl === 'string' ? overrideUrl : urlRef.current).trim();
          if (!target) {
            if (aliveRef.current) {
              setSnapshot(null);
              setLoaded(true);
            }
            return;
          }
          if (!silent) setError('');
          try {
            const result = await prApi('state', target);
            if (!aliveRef.current || urlRef.current !== target) return;
            if (aliveRef.current && urlRef.current === target) {
              setSnapshot(result);
              putPrState(target, result);
            }
            return result;
          } catch (err) {
            if (!silent && aliveRef.current && urlRef.current === target) {
              setError(err && err.message ? err.message : String(err));
            }
          } finally {
            if (aliveRef.current && urlRef.current === target) setLoaded(true);
          }
        }, [putPrState]);

        // Selecting a PR on the built-in code-review page loads its saved state
        // and opens this panel. Auto mode is on by default so no second click
        // is needed; the manual start/review button remains available.
        useEffect(() => {
          if (!active && !forced) return undefined;
          if (manualPrRef.current && (!detectedUrl || detectedUrl === manualPrRef.current)) return undefined;
          if (!detectedUrl) {
            autoUrlRef.current = '';
            if (urlRef.current) {
              urlRef.current = '';
              setUrl('');
              setSnapshot(null);
              setLoaded(true);
              setBusy(false);
              setError('');
              setNotice('');
            }
            if (!manualPrRef.current) setOpen(false);
            return undefined;
          }
          if (detectedUrl === urlRef.current) return undefined;
          manualPrRef.current = '';
          autoUrlRef.current = '';
          urlRef.current = detectedUrl;
          rememberPrUrls([detectedUrl]);
          setUrl(detectedUrl);
          setOpen(true);
          setSnapshot(null);
          setLoaded(false);
          setBusy(false);
          setError('');
          setNotice('');
          let stale = false;
          (async () => {
            try {
              const result = await prApi('state', detectedUrl);
              if (!stale && aliveRef.current && urlRef.current === detectedUrl) setSnapshot(result);
            } catch (err) {
              if (!stale && aliveRef.current && urlRef.current === detectedUrl) {
                setError(err && err.message ? err.message : String(err));
              }
            } finally {
              if (!stale && aliveRef.current && urlRef.current === detectedUrl) setLoaded(true);
            }
          })();
          return () => { stale = true; };
        }, [active, forced, detectedUrl, rememberPrUrls]);

        // Optional auto-review: only when explicitly enabled by the user.
        // The explicit URL selected in the left panel wins over DOM detection.
        const autoTarget = active ? (String(url || '').trim() || detectedUrl) : '';
        useEffect(() => {
          if (!autoTarget || !autoMode) return undefined;
          const autoKey = autoTarget + '|' + sessionId;
          if (autoUrlRef.current === autoKey) return undefined;
          autoUrlRef.current = autoKey;
          setBusy(true);
          setError('');
          setNotice('');
          (async () => {
            try {
              const selection = await resolveModelSelection(sessionId);
              if (!aliveRef.current || urlRef.current !== autoTarget) return;
              const result = await prApi('auto', autoTarget, selection, {
                autoFix: autoFixMode,
                engine: reviewConfig.engine,
                model: reviewConfig.model,
              });
              if (!aliveRef.current || urlRef.current !== autoTarget) return;
              setSnapshot(result);
              rememberPrUrls([autoTarget, result && result.prUrl]);
              writeStoredPrUrl(autoTarget);
            } catch (err) {
              if (aliveRef.current && urlRef.current === autoTarget) {
                setError(err && err.message ? err.message : String(err));
              }
            } finally {
              if (aliveRef.current && urlRef.current === autoTarget) {
                setLoaded(true);
                setBusy(false);
              }
            }
          })();
          return undefined;
        }, [autoTarget, autoMode, sessionId, reviewConfig, rememberPrUrls]);

        const status = snapshot && snapshot.status;
        const commentBusy = Boolean(snapshot && snapshot.commenting);
        useEffect(() => {
          if (!active || (status !== 'running' && !commentBusy) || !urlRef.current) return undefined;
          const timer = setInterval(() => {
            if (pollingRef.current) return;
            pollingRef.current = true;
            fetchPr(true, urlRef.current).then((state) => {
              if (state && state.prUrl) putPrState(state.prUrl, state);
            }).finally(() => { pollingRef.current = false; });
          }, 1500);
          return () => clearInterval(timer);
        }, [active, status, commentBusy, fetchPr, putPrState]);

        useEffect(() => {
          if (!open || embedded) return undefined;
          const onKeyDown = (event) => {
            if (event.key === 'Escape') setOpen(false);
          };
          window.addEventListener('keydown', onKeyDown);
          return () => window.removeEventListener('keydown', onKeyDown);
        }, [open]);

        const changeUrl = (event) => {
          const next = event.target.value;
          setUrl(next);
          setError('');
          setNotice('');
          if (snapshot && snapshot.prUrl !== next.trim()) {
            setSnapshot(null);
            setLoaded(!next.trim());
          }
        };

        const act = useCallback(async (kind) => {
          const target = urlRef.current;
          if (!target || busy) return;
          setBusy(true);
          setError('');
          setNotice('');
          try {
            const selection = kind === 'start' ? await resolveModelSelection(sessionId) : undefined;
            const extra = kind === 'start'
              ? { autoFix: autoFixMode, engine: reviewConfig.engine, model: reviewConfig.model }
              : undefined;
            const result = await prApi(kind === 'start' ? 'start' : 'cancel', target, selection, extra);
            if (!aliveRef.current || urlRef.current !== target) return;
            setSnapshot(result);
            if (kind === 'start') {
              autoUrlRef.current = target + '|' + sessionId;
              rememberPrUrls([target, result && result.prUrl]);
              writeStoredPrUrl(target);
            }
          } catch (err) {
            if (aliveRef.current) setError(err && err.message ? err.message : String(err));
          } finally {
            if (aliveRef.current) setBusy(false);
          }
        }, [sessionId, busy, autoFixMode, reviewConfig, rememberPrUrls]);

        const changeAutoMode = (event) => {
          const next = Boolean(event.target.checked);
          setAutoMode(next);
          try { window.localStorage.setItem('codex-review:prAuto', next ? '1' : '0'); } catch { /* storage unavailable */ }
          if (next) autoUrlRef.current = '';
          setNotice('');
        };

        const changeAutoFixMode = (event) => {
          const next = Boolean(event.target.checked);
          setAutoFixMode(next);
          try { window.localStorage.setItem('codex-review:prAutoFix', next ? '1' : '0'); } catch { /* storage unavailable */ }
        };

        const saveReviewConfig = async (next) => {
          if (configSaving) return;
          setConfigSaving(true);
          setConfigError('');
          try {
            const saved = await reviewConfigApi(next);
            if (!aliveRef.current) return;
            setReviewConfig(saved);
            setNotice('审查模型设置已保存，下次审查即生效。');
          } catch (err) {
            if (aliveRef.current) setConfigError(err && err.message ? err.message : String(err));
          } finally {
            if (aliveRef.current) setConfigSaving(false);
          }
        };

        const loadHistory = useCallback(async () => {
          setHistoryLoading(true);
          setHistoryError('');
          try {
            const data = await prApiData('history');
            const items = Array.isArray(data.history) ? data.history : [];
            if (aliveRef.current) {
              setHistoryItems(items);
              rememberPrUrls(items.map((item) => item.prUrl).filter(Boolean));
            }
          } catch (err) {
            if (aliveRef.current) setHistoryError(err && err.message ? err.message : String(err));
          } finally {
            if (aliveRef.current) setHistoryLoading(false);
          }
        }, [rememberPrUrls]);

        useEffect(() => {
          if (!active || !aliveRef.current) return undefined;
          let stale = false;
          (async () => {
            try {
              const data = await prApiData('history');
              const items = Array.isArray(data.history) ? data.history : [];
              if (!stale && aliveRef.current) {
                setHistoryItems(items);
                rememberPrUrls(items.map((item) => item.prUrl).filter(Boolean));
              }
            } catch {
              // History is optional; the manual list remains usable.
            }
          })();
          return () => { stale = true; };
        }, [active, rememberPrUrls]);

        const openHistory = () => {
          setHistoryOpen(true);
          setHistoryDetailId('');
          setHistorySnapshot(null);
          setHistoryError('');
          loadHistory();
        };

        const openHistoryDetail = useCallback(async (jobId) => {
          setHistoryLoading(true);
          setHistoryError('');
          setHistoryDetailId(jobId);
          setHistorySnapshot(null);
          try {
            const data = await prApiData('history-detail', { jobId });
            if (aliveRef.current) setHistorySnapshot(data.snapshot || null);
          } catch (err) {
            if (aliveRef.current) setHistoryError(err && err.message ? err.message : String(err));
          } finally {
            if (aliveRef.current) setHistoryLoading(false);
          }
        }, []);

        const backToCurrent = () => {
          setHistoryOpen(false);
          setHistoryDetailId('');
          setHistorySnapshot(null);
          setHistoryError('');
        };

        if (!active) return h('div', { key: 'pr-drawer-hidden', style: { display: 'none' } });

        const running = status === 'running';
        const meta = STATUS_META[status] || { label: '尚未审查', color: '#9ca3af' };
        const pr = (snapshot && snapshot.pr) || {};
        const findings = snapshot && Array.isArray(snapshot.findings) ? snapshot.findings : [];
        const blockingFindings = snapshot && Array.isArray(snapshot.blockingFindings) ? snapshot.blockingFindings : [];
        const logs = snapshot && Array.isArray(snapshot.logs) ? snapshot.logs : [];
        const blockingKeys = new Set(blockingFindings.map((item) => `${item.severity}|${item.file}|${item.line}|${item.title}`));
        const phaseText = snapshot ? (PR_PHASE_LABEL[snapshot.phase] || snapshot.phase || '处理中') : '';
        let headline = '';
        if (snapshot) {
          if (running) {
            headline = phaseText + (snapshot.message ? ' · ' + snapshot.message : '');
            if (snapshot.phase === 'fixing' && blockingFindings.length > 0) {
              const titles = blockingFindings.map((f) => f.title || '未命名问题');
              headline += ` · 正在修复：${titles.length === 1 ? titles[0] : titles[0] + '…'}`;
            }
          }
          else if (status === 'clean') headline = snapshot.message || '未发现阻塞问题';
          else if (status === 'issues_found') headline = snapshot.message || `发现 ${blockingFindings.length} 个阻塞问题`;
          else headline = snapshot.message || meta.label;
        }

        // PR review belongs to the code-review page only. A running job may
        // continue in the background, but neither the drawer nor its launcher
        // should follow the user into unrelated conversations.
        if (!active) return null;

        const launcher = h('button', {
          key: 'launcher',
          type: 'button',
          'aria-haspopup': 'dialog',
          'aria-expanded': open,
          title: '展开代码审查（手动或自动）',
          onClick: () => setOpen(true),
          style: {
            position: 'fixed', right: 24, bottom: 24, zIndex: 2100,
            display: 'inline-flex', alignItems: 'center', gap: 7, height: 38, padding: '0 15px',
            borderRadius: 999, border: '1px solid rgba(255,255,255,0.16)',
            background: 'linear-gradient(135deg, #0f766e, #2563eb)', color: '#ffffff',
            boxShadow: '0 8px 24px rgba(37, 99, 235, 0.38)', cursor: 'pointer',
            fontFamily: 'inherit', fontSize: 12.5, fontWeight: 650, whiteSpace: 'nowrap',
          },
        },
          h(Icon),
          h('span', null, snapshot ? '代码审查 · ' + meta.label : (busy ? '正在审查…' : '代码审查')),
          (running || busy || commentBusy) ? h('span', {
            style: {
              width: 7, height: 7, borderRadius: '50%', background: '#fde68a', flex: 'none',
              boxShadow: '0 0 0 3px rgba(253, 230, 138, 0.25)',
            },
          }) : null,
        );

        // Embedded in the right sidebar there is no floating launcher/drawer:
        // the tab body is always visible and fills the available pane.
        if (!embedded && !open) return launcher;

        const urlInput = h('input', {
          id: 'codex-review-pr-url',
          type: 'url',
          value: url,
          placeholder: '等待在代码审查页选择 PR…',
          spellCheck: false,
          'aria-label': 'PR 或 MR 链接',
          onChange: changeUrl,
          onBlur: () => { if (url.trim()) writeStoredPrUrl(url.trim()); },
          onKeyDown: (event) => {
            if (event.key === 'Enter' && !running && url.trim()) {
              event.preventDefault();
              act('start');
            }
          },
          style: {
            flex: '1 1 260px', minWidth: 0, color: 'inherit', fontFamily: 'inherit', fontSize: 12,
            lineHeight: '20px', padding: '7px 10px', borderRadius: 8, outline: 'none',
            border: softBorder, background: 'color-mix(in srgb, currentColor 5%, transparent)',
          },
        });

        const urlRow = h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } },
          h('label', { htmlFor: 'codex-review-pr-url', style: { fontSize: 11.5, opacity: 0.68, whiteSpace: 'nowrap', flex: 'none' } }, '当前 PR'),
          urlInput,
          h('span', { style: { fontSize: 11, opacity: 0.58, whiteSpace: 'nowrap' } }, detectedUrl ? '已选中' : '未选中'),
        );

        const checkboxStyle = { width: 14, height: 14, margin: 0, accentColor: '#2563eb', flex: 'none', cursor: 'pointer' };
        const optionRowStyle = { display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, lineHeight: 1.5, cursor: 'pointer', userSelect: 'none' };
        const modeRow = h('div', {
          style: {
            display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px',
            border: softBorder, borderRadius: 9, background: softBg,
          },
        },
          h('label', { style: optionRowStyle },
            h('input', { type: 'checkbox', checked: autoMode, onChange: changeAutoMode, 'aria-label': '自动审查当前 PR', style: checkboxStyle }),
            h('span', { style: { fontWeight: 600 } }, '自动审查'),
            h('span', { style: { opacity: 0.66, fontSize: 11.5 } }, autoMode ? '选中 PR 后自动开始；也可随时手动重新审查' : '默认关闭；当前为手动审查，点击下方按钮开始'),
          ),
          h('label', { style: optionRowStyle },
            h('input', { type: 'checkbox', checked: autoFixMode, onChange: changeAutoFixMode, 'aria-label': '发现问题后自动修复并推送', style: checkboxStyle }),
            h('span', { style: { fontWeight: 600 } }, '发现问题后自动修复'),
            h('span', { style: { opacity: 0.66, fontSize: 11.5 } }, autoFixMode ? '在远程 PR 的隔离副本中修复、推送修复提交并复审' : '只读审查，不修改或推送代码'),
          ),
        );

        const buttons = [];
        if (running) {
          buttons.push(h('button', {
            key: 'cancel', type: 'button', disabled: busy,
            style: Object.assign({}, ghostButtonStyle(true), { padding: '6px 12px', fontSize: 12.5 }),
            onClick: () => act('cancel'),
          }, busy ? '处理中…' : '取消审查'));
        } else {
          const disabled = busy || !url.trim();
          buttons.push(h('button', {
            key: 'start', type: 'button', disabled,
            style: Object.assign({}, primaryButtonStyle, { padding: '6px 14px', fontSize: 12.5 }, disabled ? { opacity: 0.5, cursor: 'default' } : null),
            onClick: () => act('start'),
          }, busy ? (snapshot ? '处理中…' : '正在审查…') : (snapshot ? '重新审查' : '开始审查')));
        }
        buttons.push(h('button', {
          key: 'refresh', type: 'button', disabled: busy || running || !url.trim(),
          style: Object.assign({}, ghostButtonStyle(false), { padding: '6px 12px', fontSize: 12.5 }, (busy || running || !url.trim()) ? { opacity: 0.45, cursor: 'default' } : null),
          title: running ? '运行中会自动刷新进度' : '刷新审查状态',
          onClick: () => fetchPr(false),
        }, '刷新状态'));
        buttons.push(h('button', {
          key: 'history', type: 'button',
          style: Object.assign({}, ghostButtonStyle(false), { padding: '6px 12px', fontSize: 12.5 }),
          title: '查看此前审查过的 PR',
          onClick: openHistory,
        }, '审查历史'));

        const feedback = [];
        if (error) {
          feedback.push(h('div', {
            key: 'error',
            role: 'alert',
            style: {
              fontSize: 12, lineHeight: 1.55, color: '#ef4444', background: 'color-mix(in srgb, #ef4444 10%, transparent)',
              borderRadius: 8, padding: '7px 9px', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            },
          }, error));
        }
        if (notice) {
          feedback.push(h('div', {
            key: 'notice',
            style: {
              fontSize: 12, lineHeight: 1.55, color: '#2563eb', background: 'color-mix(in srgb, #2563eb 10%, transparent)',
              borderRadius: 8, padding: '7px 9px', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
            },
          }, notice));
        }

        function buildStatusBlocks(viewSnapshot, viewOptions) {
          const snapshot = viewSnapshot;
          const status = snapshot && snapshot.status;
          const running = status === 'running';
          const meta = STATUS_META[status] || { label: '尚未审查', color: '#9ca3af' };
          const pr = (snapshot && snapshot.pr) || {};
          const findings = snapshot && Array.isArray(snapshot.findings) ? snapshot.findings : [];
          const blockingFindings = snapshot && Array.isArray(snapshot.blockingFindings) ? snapshot.blockingFindings : [];
          const logs = snapshot && Array.isArray(snapshot.logs) ? snapshot.logs : [];
          const blockingKeys = new Set(blockingFindings.map((item) => `${item.severity}|${item.file}|${item.line}|${item.title}`));
          const phaseText = snapshot ? (PR_PHASE_LABEL[snapshot.phase] || snapshot.phase || '处理中') : '';
          const busy = viewOptions.busy;
          const loaded = viewOptions.loaded;
          const autoMode = viewOptions.autoMode;
          const url = viewOptions.url;
          let headline = '';
          if (snapshot) {
            if (running) {
              headline = phaseText + (snapshot.message ? ' · ' + snapshot.message : '');
              if (snapshot.phase === 'fixing' && blockingFindings.length > 0) {
                const titles = blockingFindings.map((f) => f.title || '未命名问题');
                headline += ` · 正在修复：${titles.length === 1 ? titles[0] : titles[0] + '…'}`;
              }
            }
            else if (status === 'clean') headline = snapshot.message || '未发现阻塞问题';
            else if (status === 'issues_found') headline = snapshot.message || `发现 ${blockingFindings.length} 个阻塞问题`;
            else headline = snapshot.message || meta.label;
          }
          const statusBlocks = [];
        if (snapshot) {
          const titleText = pr.title || snapshot.prUrl || 'PR';
          const prHref = snapshot.prUrl || pr.url || '';
          const hasSize = pr.additions !== undefined || pr.deletions !== undefined;
          statusBlocks.push(h('div', {
            key: 'summary-card',
            style: {
              border: softBorder, borderRadius: 10, padding: '10px 12px', background: softBg,
              display: 'flex', flexDirection: 'column', gap: 7,
            },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } },
              h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 650, fontSize: 12.5 } },
                h('span', {
                  style: {
                    width: 7, height: 7, borderRadius: '50%', background: meta.color, flex: 'none',
                    boxShadow: running ? '0 0 0 3px color-mix(in srgb, ' + meta.color + ' 22%, transparent)' : 'none',
                  },
                }),
                meta.label,
              ),
              pr.number ? h(Chip, { color: '#6366f1' }, '#' + pr.number) : null,
              snapshot.engineLabel ? h(Chip, { color: '#0d9488' }, '引擎 ' + snapshot.engineLabel) : null,
              snapshot.autoFix ? h(Chip, { color: '#d97706' }, '自动修复') : h(Chip, { color: '#10b981' }, '只读审查'),
              pr.draft ? h(Chip, { color: '#d97706' }, '草稿') : null,
            ),
            h(prHref ? 'a' : 'div', {
              ...(prHref ? { href: prHref, target: '_blank', rel: 'noreferrer' } : {}),
              style: {
                fontSize: 13.5, fontWeight: 650, lineHeight: 1.45, color: 'inherit',
                textDecoration: prHref ? 'underline' : 'none', textUnderlineOffset: 3, wordBreak: 'break-word',
              },
            }, titleText),
            (pr.headBranch || pr.baseBranch) ? h('div', {
              style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px', fontSize: 11.5, opacity: 0.72 },
            },
              h('span', { style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace' } }, `${pr.headBranch || '?'} → ${pr.baseBranch || '?'}`),
              hasSize ? h('span', null,
                h('span', { style: { color: '#10b981', fontWeight: 600 } }, '+' + (pr.additions || 0)),
                ' ',
                h('span', { style: { color: '#ef4444', fontWeight: 600 } }, '-' + (pr.deletions || 0)),
              ) : null,
              pr.author ? h('span', null, '作者 ' + pr.author) : null,
            ) : null,
            headline ? h('div', {
              style: { fontSize: 12, lineHeight: 1.55, fontWeight: running ? 500 : 600, opacity: running ? 0.86 : 0.95, wordBreak: 'break-word' },
            }, headline) : null,
            (!running && snapshot.summary && snapshot.summary !== headline) ? h('div', {
              style: { fontSize: 12, lineHeight: 1.55, opacity: 0.82, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
            }, snapshot.summary) : null,
            (snapshot.autoFix || (snapshot.fixRounds && snapshot.fixRounds.length) || snapshot.maxRounds) ? h('div', {
              style: { fontSize: 11.5, lineHeight: 1.55, opacity: 0.78 },
            }, snapshot.autoFix
              ? `修复轮次：已执行 ${(snapshot.fixRounds || []).length} / ${snapshot.maxRounds ?? 0} 轮 · 已推送修复提交 ${(snapshot.pushed || 0)} 个`
              : '本次为只读审查，不产生修复提交') : null,
            (snapshot.phase === 'fixing' && blockingFindings.length > 0) ? h('div', {
              style: { fontSize: 11.5, lineHeight: 1.55, opacity: 0.82, color: '#2563eb' },
            }, `本轮修复目标：${blockingFindings.map((f) => f.title || '未命名问题').slice(0, 3).join(' · ')}${blockingFindings.length > 3 ? '…' : ''}`) : null,
            pr.mergeability === 'conflicting' ? h('div', {
              key: 'merge-conflict',
              role: 'alert',
              style: {
                fontSize: 11.5, lineHeight: 1.55, color: '#dc2626', fontWeight: 600,
                background: 'color-mix(in srgb, #ef4444 12%, transparent)',
                border: '1px solid color-mix(in srgb, #ef4444 35%, transparent)',
                borderRadius: 7, padding: '6px 9px', wordBreak: 'break-word',
              },
            }, Array.isArray(pr.branchUpdates) && pr.branchUpdates.length > 0
              ? `⚠ 与 ${pr.baseBranch || 'main'} 有冲突 · 可先用「更新分支」同步 base，内容冲突仍需人工解决。`
              : `⚠ 与 ${pr.baseBranch || 'main'} 有内容冲突 · 当前平台不支持自动更新分支，请到 PR 页面或本地人工解决后刷新状态。`) : null,
            snapshot.contextTruncated ? h('div', {
              style: {
                fontSize: 11.5, lineHeight: 1.5, color: '#d97706', background: 'color-mix(in srgb, #d97706 10%, transparent)',
                borderRadius: 7, padding: '5px 8px',
              },
            }, 'PR 描述或差异超过长度上限，审查仅覆盖已提供的部分。') : null,
            snapshot.error ? h('div', {
              style: { fontSize: 12, lineHeight: 1.55, color: '#ef4444', whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
            }, '错误：' + snapshot.error) : null,
          ));

          const commentStatus = snapshot.commentStatus;
          if (commentStatus && commentStatus !== 'none') {
            const commentMeta = {
              pending: { label: '正在发布审查说明…', color: '#2563eb' },
              published: { label: '审查说明已发布到评论区', color: '#10b981' },
              failed: { label: '审查说明发布失败', color: '#ef4444' },
              unknown: { label: '审查说明发布状态未知', color: '#d97706' },
              disabled: { label: '审查说明评论已关闭', color: '#6b7280' },
            }[commentStatus] || { label: '审查说明状态：' + commentStatus, color: '#6b7280' };
            statusBlocks.push(h('div', {
              key: 'pr-comment',
              style: {
                border: softBorder, borderRadius: 10, padding: '9px 11px', background: softBg,
                display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12, lineHeight: 1.55,
              },
            },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', fontWeight: 600 } },
                h('span', { style: { width: 7, height: 7, borderRadius: '50%', background: commentMeta.color, flex: 'none' } }),
                commentMeta.label,
                snapshot.commentUrl ? h('a', {
                  href: snapshot.commentUrl, target: '_blank', rel: 'noreferrer',
                  style: { color: '#2563eb', fontWeight: 500, textDecoration: 'underline', textUnderlineOffset: 2 },
                }, '查看评论 ↗') : null,
              ),
              snapshot.commentError ? h('div', { style: { color: '#ef4444', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 11.5 } }, snapshot.commentError) : null,
              (commentStatus === 'pending' || commentStatus === 'failed' || commentStatus === 'unknown') ? h('div', { style: { opacity: 0.7, fontSize: 11.5 } },
                '审查说明包含结论、总结、修复轮次与问题清单；评论失败不会改变审查结果。') : null,
              snapshot.commentBody ? h('details', { style: { fontSize: 11.5 } },
                h('summary', { style: { cursor: 'pointer', opacity: 0.75, userSelect: 'none', outline: 'none' } }, '预览审查说明'),
                h('div', {
                  style: {
                    marginTop: 6, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 190, overflowY: 'auto',
                    background: 'color-mix(in srgb, currentColor 4%, transparent)', border: softBorder, borderRadius: 7, padding: '7px 9px',
                    fontSize: 11.5, lineHeight: 1.55, opacity: 0.86,
                  },
                }, snapshot.commentBody),
              ) : null,
            ));
          }

          if (findings.length > 0) {
            statusBlocks.push(h('div', {
              key: 'findings',
              style: { display: 'flex', flexDirection: 'column', gap: 7 },
            },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 12, fontWeight: 650 } },
                h('span', null, '审查发现'),
                h('span', { style: { fontWeight: 400, opacity: 0.65 } }, `${blockingFindings.length} 个阻塞 · ${Math.max(0, findings.length - blockingFindings.length)} 条建议`),
              ),
              findings.map((item, index) => {
                const key = `${item.severity}|${item.file}|${item.line}|${item.title}`;
                const blocking = blockingKeys.has(key);
                return h('div', {
                  key: 'finding-' + index,
                  style: {
                    border: softBorder, borderRadius: 9, padding: '8px 10px', background: softBg,
                    display: 'flex', flexDirection: 'column', gap: 4,
                  },
                },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                    h(Chip, { color: SEVERITY_COLOR[item.severity] || '#6b7280' }, String(item.severity || 'medium').toUpperCase()),
                    h(Chip, { color: blocking ? '#ef4444' : '#6b7280' }, blocking ? '阻塞' : '建议'),
                    (snapshot.phase === 'fixing' && blocking) ? h(Chip, { color: '#2563eb' }, '正在修复') : null,
                    h('span', { style: { fontWeight: 600, fontSize: 12.5, lineHeight: 1.45, wordBreak: 'break-word' } }, item.title || '未命名问题'),
                    item.file ? h('span', {
                      style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11, opacity: 0.65, wordBreak: 'break-all' },
                    }, `${item.file}${item.line ? ':' + item.line : ''}`) : null,
                  ),
                  item.description ? h('div', {
                    style: { fontSize: 12, lineHeight: 1.55, opacity: 0.88, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
                  }, item.description) : null,
                  item.suggestion ? h('div', {
                    style: { fontSize: 12, lineHeight: 1.55, opacity: 0.74, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
                  }, '建议：' + item.suggestion) : null,
                );
              }),
            ));
          } else if (!running) {
            statusBlocks.push(h('div', {
              key: 'no-findings',
              style: { fontSize: 12, lineHeight: 1.55, opacity: 0.78, padding: '2px 1px' },
            }, status === 'clean' ? '✓ 未发现需要阻塞合并的问题。' : '没有可展示的问题详情。'));
          }

          if (logs.length > 0) {
            statusBlocks.push(h('details', { key: 'logs', style: { fontSize: 11.5 } },
              h('summary', { style: { cursor: 'pointer', opacity: 0.75, userSelect: 'none', outline: 'none' } }, `运行日志（${logs.length}）`),
              h('div', {
                style: {
                  marginTop: 6, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 11, lineHeight: 1.55,
                  background: softBg, border: softBorder, borderRadius: 8, padding: '7px 9px',
                  maxHeight: 170, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', opacity: 0.85,
                },
              }, logs.slice(-80).join('\n')),
            ));
          }
        } else if (busy) {
          statusBlocks.push(h('div', {
            key: 'auto-starting',
            style: {
              border: softBorder, borderRadius: 10, padding: '14px 12px', background: softBg,
              fontSize: 12, lineHeight: 1.6, opacity: 0.82, textAlign: 'center',
            },
          }, autoMode ? '已识别当前 PR，正在按所选模式发起审查…' : '正在发起审查…'));
        } else if (loaded) {
          statusBlocks.push(h('div', {
            key: 'empty',
            style: {
              border: softBorder, borderRadius: 10, padding: '14px 12px', background: softBg,
              fontSize: 12, lineHeight: 1.6, opacity: 0.78, textAlign: 'center',
            },
          }, url.trim() ? '尚未审查此 PR。点击「开始审查」发起审查；开启「自动审查」后，选中 PR 即自动开始。' : '请先在代码审查页选择一个 PR，或在上方粘贴 PR 链接后点击「开始审查」。'));
        }
          return statusBlocks;
        }

        const statusBlocks = buildStatusBlocks(snapshot, { busy, loaded, autoMode, url });

        const historyBlocks = [];
        if (historyOpen) {
          historyBlocks.push(h('div', {
            key: 'history-nav',
            style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
          },
            h('button', {
              type: 'button',
              style: Object.assign({}, ghostButtonStyle(false), { padding: '5px 11px', fontSize: 12.5 }),
              onClick: backToCurrent,
            }, '返回当前审查'),
            h('span', { style: { fontSize: 11.5, opacity: 0.62 } }, historyDetailId ? '历史详情' : '历次 PR 审查记录'),
          ));
          if (historyDetailId) {
            historyBlocks.push(h('button', {
              key: 'history-back-list', type: 'button',
              style: Object.assign({}, ghostButtonStyle(false), { padding: '4px 10px', fontSize: 12, alignSelf: 'flex-start' }),
              onClick: () => { setHistoryDetailId(''); setHistorySnapshot(null); setHistoryError(''); },
            }, '← 返回历史列表'));
            if (historyLoading) {
              historyBlocks.push(h('div', { key: 'history-loading', style: { fontSize: 12, opacity: 0.7, padding: '12px 2px' } }, '正在读取审查历史…'));
            } else if (!historySnapshot) {
              historyBlocks.push(h('div', { key: 'history-missing', style: { fontSize: 12, opacity: 0.74, padding: '12px 2px' } }, '没有找到该审查记录，可能已被清理。'));
            } else {
              buildStatusBlocks(historySnapshot, {
                busy: historyLoading, loaded: true, autoMode,
                url: historySnapshot.prUrl || '',
              }).forEach((block, index) => historyBlocks.push(block));
            }
          } else {
            historyBlocks.push(h('div', {
              key: 'history-toolbar',
              style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
            },
              h('button', {
                type: 'button', disabled: historyLoading,
                style: Object.assign({}, ghostButtonStyle(false), { padding: '4px 10px', fontSize: 12 }, historyLoading ? { opacity: 0.5, cursor: 'default' } : null),
                onClick: loadHistory,
              }, historyLoading ? '加载中…' : '刷新历史'),
              h('span', { style: { fontSize: 11.5, opacity: 0.6 } }, `共 ${historyItems.length} 条记录`),
            ));
            if (historyError) {
              historyBlocks.push(h('div', {
                key: 'history-error', role: 'alert',
                style: {
                  fontSize: 12, lineHeight: 1.55, color: '#ef4444', background: 'color-mix(in srgb, #ef4444 10%, transparent)',
                  borderRadius: 8, padding: '7px 9px', whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                },
              }, historyError));
            }
            if (historyItems.length === 0 && !historyLoading) {
              historyBlocks.push(h('div', {
                key: 'history-empty',
                style: {
                  border: softBorder, borderRadius: 10, padding: '18px 12px', background: softBg,
                  fontSize: 12, lineHeight: 1.6, opacity: 0.76, textAlign: 'center',
                },
              }, '还没有历史审查记录。发起一次 PR 审查后，这里会保留每次审查的 PR、结论与问题清单。'));
            }
            historyItems.forEach((item) => {
              const itemMeta = STATUS_META[item.status] || { label: item.status || '未知状态', color: '#9ca3af' };
              const label = item.title || item.prUrl || 'PR';
              const when = item.startedAt ? new Date(item.startedAt).toLocaleString('zh-CN', { hour12: false }) : '';
              historyBlocks.push(h('button', {
                key: 'history-' + item.jobId,
                type: 'button',
                onClick: () => openHistoryDetail(item.jobId),
                style: {
                  appearance: 'none', border: softBorder, borderRadius: 10, background: softBg, color: 'inherit',
                  padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 5, textAlign: 'left',
                  cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, lineHeight: 1.5,
                },
              },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                  h('span', { style: { width: 7, height: 7, borderRadius: '50%', background: itemMeta.color, flex: 'none' } }),
                  h(Chip, { color: itemMeta.color }, itemMeta.label),
                  item.number ? h(Chip, { color: '#6366f1' }, '#' + item.number) : null,
                  item.repository ? h('span', { style: { opacity: 0.64, fontSize: 11 } }, item.repository) : null,
                ),
                h('span', { style: { fontWeight: 600, fontSize: 12.5, lineHeight: 1.45, wordBreak: 'break-word' } }, label),
                item.summary ? h('span', { style: { opacity: 0.74, whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, item.summary) : null,
                h('span', { style: { display: 'flex', gap: '4px 10px', flexWrap: 'wrap', opacity: 0.62, fontSize: 11 } },
                  when ? h('span', null, when) : null,
                  h('span', null, `${item.blockingCount || 0} 个阻塞 · ${Math.max(0, (item.findingsCount || 0) - (item.blockingCount || 0))} 条建议`),
                  h('span', null, `修复 ${item.fixRounds || 0} 轮`),
                  item.commentStatus && item.commentStatus !== 'none' ? h('span', null, '评论：' + item.commentStatus) : null,
                  item.engineLabel ? h('span', null, item.engineLabel) : null,
                ),
              ));
            });
          }
        }

        const card = h('div', {
          key: 'drawer',
          role: 'dialog',
          'aria-modal': 'false',
          'aria-label': '代码审查',
          style: {
            width: embedded ? '100%' : 'min(430px, calc(100vw - 24px))',
            maxHeight: embedded ? '100%' : 'min(640px, calc(100vh - 96px))',
            overflow: 'hidden',
            borderRadius: embedded ? 0 : 14,
            border: embedded ? 'none' : '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 16%, transparent))',
            background: embedded ? 'transparent' : 'var(--dsw-alias-bg-layer-2, #1f1f1f)',
            color: 'var(--dsw-alias-label-primary, inherit)',
            boxShadow: embedded ? 'none' : '0 18px 52px rgba(0, 0, 0, 0.42)',
            display: 'flex', flexDirection: 'column',
            fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.45,
          },
        },
          h('div', {
            style: { display: 'flex', alignItems: 'flex-start', gap: 10, padding: '14px 16px 10px', flex: 'none' },
          },
            h('div', {
              style: {
                width: 30, height: 30, borderRadius: 9, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                background: 'color-mix(in srgb, #2563eb 16%, transparent)', color: '#60a5fa', flex: 'none',
              },
            }, h(Icon)),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } },
                h('span', { style: { fontSize: 14, fontWeight: 700, letterSpacing: '0.01em' } }, '代码审查'),
                h(Chip, { color: '#2563eb' }, '代码审查页'),
                h(Chip, { color: '#f59e0b' }, autoMode ? '自动模式' : '手动模式'),
                h(Chip, { color: autoFixMode ? '#d97706' : '#10b981' }, autoFixMode ? '发现问题自动修复' : '只读'),
              ),
              h('div', { style: { marginTop: 2, fontSize: 11.5, lineHeight: 1.5, opacity: 0.64 } },
                '选择 PR 后可手动发起或开启自动审查 · '
                  + (reviewConfig.engine === 'dsh' ? '仅 DSH 模型' : reviewConfig.engine === 'codex' ? '仅 Codex CLI' : 'Codex 优先，DSH 回退')
                  + ' · '
                  + (reviewConfig.reviewModelSelection && reviewConfig.reviewModelSelection.provider
                    ? `${reviewConfig.reviewModelSelection.provider}/${reviewConfig.reviewModelSelection.model}`
                    : '模型跟随当前会话')),
            ),
            !embedded ? h('button', {
              type: 'button', title: '收起（Esc）', 'aria-label': '收起代码审查', onClick: () => setOpen(false),
              style: Object.assign({}, ghostButtonStyle(false), { border: '1px solid transparent', padding: '3px 7px', fontSize: 14, lineHeight: '18px' }),
            }, '✕') : null,
          ),
          h('div', {
            style: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 9 },
          },
            ...(historyOpen ? historyBlocks : [
              urlRow,
              modeRow,
              h(ModelSettings, {
                key: 'pr-model-settings',
                config: reviewConfig,
                options: modelOptions,
                saving: configSaving,
                error: configError,
                ctx: ctx,
                onChange: setReviewConfig,
                onSave: saveReviewConfig,
              }),
              h('div', {
                key: 'review-hint',
                style: {
                  display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 11.5, lineHeight: 1.55, opacity: 0.7,
                  padding: '0 1px',
                },
              }, h('span', { style: { flex: 'none', marginTop: 1 } }, 'ℹ'), h('span', null,
                autoFixMode
                  ? '审查说明会发布到 PR 评论区。开启自动修复时，仅在远程 PR 的隔离工作副本中修复并推送修复提交到 PR 源分支，不会修改本地仓库，也不会合并 PR。'
                  : '审查说明会发布到 PR 评论区。当前为只读审查：不会修改本地仓库，也不会提交、推送或合并 PR。')),
              h('div', { key: 'review-buttons', style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, buttons),
              feedback.length > 0 ? h('div', { key: 'review-feedback', style: { display: 'flex', flexDirection: 'column', gap: 6 } }, feedback) : null,
              statusBlocks.length > 0 ? h('div', { key: 'review-status', style: { display: 'flex', flexDirection: 'column', gap: 9 } }, statusBlocks) : null,
              h('div', { key: 'review-footer', style: { fontSize: 11.5, lineHeight: 1.5, opacity: 0.55, paddingTop: 1 } },
                embedded
                  ? '切换 PR 时本面板会随会话重新载入；审查结果会自动刷新。'
                  : '收起后审查仍在后台运行；结果会自动刷新，可在右下角重新展开。'),
            ]),
          ),
        );

        if (embedded) {
          return h('div', {
            key: 'pr-embedded-pane',
            'data-codex-review-embedded': 'true',
            style: { width: '100%', height: '100%', maxHeight: '100%', display: 'flex', flexDirection: 'column' },
          }, card);
        }
        return h('div', {
          key: 'pr-drawer-layer',
          'data-codex-review-overlay': 'true',
          style: { position: 'fixed', right: 16, bottom: 16, zIndex: 2101, pointerEvents: 'none' },
        }, h('div', { style: { pointerEvents: 'auto' } }, card));
      };

      class CodexReviewPrOverlayBoundary extends React.Component {
        constructor(props) {
          super(props);
          this.state = { error: null };
        }

        static getDerivedStateFromError(error) {
          return { error };
        }

        componentDidCatch(error, info) {
          try {
            console.error('[codex-review] PR overlay render error', error, info);
          } catch {
            // Ignore unavailable console.
          }
        }

        render() {
          if (this.state.error) {
            const detail = String((this.state.error && this.state.error.stack) || this.state.error);
            return h('div', {
              style: {
                position: 'fixed', right: 16, bottom: 16, zIndex: 2101, maxWidth: 440,
                padding: 12, borderRadius: 10, background: '#3b0d0d', color: '#fff',
                fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
                pointerEvents: 'auto',
              },
            }, '代码审查浮层渲染失败：' + detail);
          }
          return this.props.children;
        }
      }

      // `PrOverlay` is the floating/drawer form; `PrPanel` is the very same
      // component embedded in the right sidebar tab. Both share every state,
      // action and host RPC — only the shell differs.
      function CodexReviewPrPanel(props) {
        return h(CodexReviewPrOverlayBoundary, null,
          h(CodexReviewPrOverlayInner, Object.assign({}, props || {}, { embedded: true })));
      }

      // Prototype-faithful dock panel. The legacy PrPanel is a settings-heavy
      // overlay; inside a 372px permanent column it collapses into a cramped
      // form. This compact view follows the current PR dock panel design in docs/原型.html: status
      // header, source, four-step progress, issue list, actions and real logs.
      // Theme-adaptive palette. Every surface, border, text and state color is
      // derived from DSH's light/dark aliases so the embedded card follows the
      // active app theme instead of painting a fixed dark rectangle.
      const DOCK_C = {
        bg: 'var(--dsw-alias-bg-layer-1, Canvas)',
        base: 'var(--dsw-alias-bg-base, Canvas)',
        panel: 'var(--dsw-alias-bg-layer-2, Canvas)',
        button: 'var(--dsw-alias-bg-layer-1, Canvas)',
        line: 'var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 16%, transparent))',
        lineSoft: 'var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 10%, transparent))',
        text: 'var(--dsw-alias-label-primary, CanvasText)',
        muted: 'var(--dsw-alias-label-secondary, color-mix(in srgb, CanvasText 68%, transparent))',
        dim: 'var(--dsw-alias-label-secondary, color-mix(in srgb, CanvasText 68%, transparent))',
        accent: 'var(--dsw-alias-brand-primary, #2563eb)',
        onAccent: '#ffffff',
        green: 'var(--dsw-alias-state-success-primary, #16a34a)',
        greenText: 'var(--dsw-alias-state-success-primary, #16a34a)',
        amber: 'var(--dsw-alias-state-warn-primary, #d97706)',
        amberText: 'var(--dsw-alias-state-warn-primary, #d97706)',
        red: 'var(--dsw-alias-state-error-primary, #dc2626)',
        redText: 'var(--dsw-alias-state-error-primary, #dc2626)',
        blueText: 'var(--dsw-alias-brand-primary, #2563eb)',
        runText: 'var(--dsw-alias-brand-primary, #2563eb)',
        idle: 'var(--dsw-alias-state-idle-primary, color-mix(in srgb, CanvasText 35%, transparent))',
      };
      const dockTint = (color, percent, base) => `color-mix(in srgb, ${color} ${percent}%, ${base})`;
      const FIX_BLOCKING_ACTION = 'fix-blocking';
      const DOCK_BADGE = {
        blue: { bg: dockTint(DOCK_C.accent, 14, DOCK_C.panel), fg: DOCK_C.blueText },
        amber: { bg: dockTint(DOCK_C.amber, 14, DOCK_C.panel), fg: DOCK_C.amberText },
        green: { bg: dockTint(DOCK_C.green, 14, DOCK_C.panel), fg: DOCK_C.greenText },
        red: { bg: dockTint(DOCK_C.red, 12, DOCK_C.panel), fg: DOCK_C.redText },
        gray: { bg: 'var(--dsw-alias-bg-layer-3, color-mix(in srgb, CanvasText 6%, Canvas))', fg: DOCK_C.muted },
      };
      const DOCK_FIX_PHASES = ['fixing', 'preparing', 'testing', 'committing', 'pushing'];
      function dockFindingKey(item) {
        const value = item && typeof item === 'object' ? item : {};
        return `${value.severity || ''}|${value.file || ''}|${value.line || ''}|${value.title || ''}`;
      }
      function dockPrLabel(snapshot, prUrl) {
        const pr = (snapshot && snapshot.pr) || {};
        let repo = pr.repo || pr.repository || pr.repoName || '';
        let num = pr.number ? String(pr.number) : '';
        const raw = String((snapshot && snapshot.prUrl) || prUrl || '');
        if (!repo || !num) {
          try {
            const parsed = new URL(raw);
            const parts = parsed.pathname.split('/').filter(Boolean);
            if (!repo && parts.length >= 2) repo = parts[1];
            if (!num) {
              const match = /\/(?:pull|merge_requests|pulls)\/(\d+)/.exec(parsed.pathname);
              if (match) num = match[1];
            }
          } catch { /* keep fallbacks */ }
        }
        return { repo: repo || 'PR', num };
      }
      function dockErrorText(err) {
        return err && err.message ? err.message : String(err);
      }
      // ---- Review ledger + structured log view helpers (shared by the PR dock) ----
      const DOCK_MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      const DOCK_ISSUE_STATUS = {
        open: { label: '待修复', tone: 'amber', icon: '•' },
        fixing: { label: '修复中', tone: 'blue', icon: '↻' },
        pending_review: { label: '待复审', tone: 'blue', icon: '◷' },
        resolved: { label: '已解决', tone: 'green', icon: '✓' },
        still_open: { label: '仍存在', tone: 'red', icon: '✕' },
        unresolved: { label: '未解决', tone: 'red', icon: '✕' },
        advisory: { label: '建议', tone: 'gray', icon: '•' },
        stale: { label: '已过期', tone: 'amber', icon: '⚠' },
      };
      const DOCK_ISSUE_STATUS_ORDER = ['open', 'fixing', 'pending_review', 'still_open', 'unresolved', 'resolved', 'advisory', 'stale'];
      const DOCK_LEVEL = {
        success: { icon: '✓', color: DOCK_C.greenText, text: DOCK_C.text },
        error: { icon: '✕', color: DOCK_C.redText, text: DOCK_C.redText },
        running: { icon: '↻', color: DOCK_C.runText, text: DOCK_C.blueText },
        warning: { icon: '!', color: DOCK_C.amberText, text: DOCK_C.text },
        info: { icon: '•', color: DOCK_C.dim, text: DOCK_C.text },
      };
      function dockClock(value) {
        if (!value) return '';
        const date = value instanceof Date ? value : new Date(value);
        if (Number.isNaN(date.getTime())) return '';
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
      }
      function dockShortSha(value) {
        return String(value || '').slice(0, 7);
      }
      function dockSeverityLabel(severity) {
        const value = String(severity || '').toLowerCase();
        if (value === 'blocker' || value === 'high') return '高';
        if (value === 'medium') return '中';
        if (value === 'low') return '低';
        return value ? value.toUpperCase() : '中';
      }
      function dockSeverityRank(severity) {
        const value = String(severity || '').toLowerCase();
        if (value === 'blocker') return 0;
        if (value === 'high') return 1;
        if (value === 'medium') return 2;
        if (value === 'low') return 3;
        return 2;
      }
      function dockFindingIsBlocking(finding) {
        const status = finding && finding.status;
        if (status === 'advisory') return false;
        if (status === 'resolved' || status === 'advisory') return false;
      if (status === 'open' || status === 'in_progress' || status === 'in-progress') return true;
        return ['blocker', 'high'].includes(String((finding && finding.severity) || '').toLowerCase());
      }
      function dockStatusPill(tone, text) {
        const palette = DOCK_BADGE[tone] || DOCK_BADGE.gray;
        return h('span', {
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 999,
            background: palette.bg, color: palette.fg, fontSize: 10, fontWeight: 650, lineHeight: 1.6,
            whiteSpace: 'nowrap', verticalAlign: 'middle',
          },
        }, text);
      }
      function dockTag(text, tone, mono) {
        const palette = DOCK_BADGE[tone || 'gray'] || DOCK_BADGE.gray;
        return h('span', {
          style: {
            display: 'inline-flex', alignItems: 'center', padding: '1px 6px', borderRadius: 4,
            background: palette.bg, color: palette.fg, fontSize: 10, fontWeight: 550, lineHeight: 1.6,
            whiteSpace: 'nowrap', fontFamily: mono ? DOCK_MONO : 'inherit',
          },
        }, text);
      }
      // Group structured log events by source + round (one review round, one fix round, one
      // check-fix round). Groups follow the first event's arrival order; events inside a group
      // follow their monotonic seq so in-place updates never reorder rows.
      function dockLogGroups(events) {
        const groups = new Map();
        (Array.isArray(events) ? events : []).forEach((raw, index) => {
          if (!raw || typeof raw !== 'object') return;
          const source = ['review', 'fix', 'checkfix'].includes(raw.source) ? raw.source : 'review';
          const roundKey = raw.round === null || raw.round === undefined || raw.round === '' ? 'none' : String(raw.round);
          const key = `${source}|${roundKey}`;
          if (!groups.has(key)) groups.set(key, { key, source, round: roundKey === 'none' ? null : raw.round, events: [] });
          groups.get(key).events.push({ ...raw, _arrival: index });
        });
        const list = Array.from(groups.values()).map((group) => {
          group.events.sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0) || a._arrival - b._arrival);
          group.order = Math.min(...group.events.map((item) => item._arrival));
          return group;
        });
        list.sort((a, b) => a.order - b.order);
        return list;
      }

      // Timeline cards are built oldest-first (review round N, then its fix round N).
      // The dock defaults to newest-first; reversing the chronological list keeps the
      // ordering stable inside a round as well (a later fix is listed before its review).
      function dockOrderTimeline(items, order) {
        const list = Array.isArray(items) ? items.slice() : [];
        return order === 'asc' ? list : list.reverse();
      }

      // ---- Parallel formation section (production Dock, opt-in via /parallel-api status) ----
      const PARALLEL_POLL_MS = 1500;
      const PARALLEL_STATUS_LABEL = {
        queued: '排队中', running: '运行中', cooldown: '429 冷却中',
        integrating: '集中集成中', applying: '串行应用中', applied: '已应用（未提交）',
        testing: '完整测试中', test_failed: '完整测试未通过',
        committed: '已单一提交（未推送）', pushing: '推送中',
        pushed: '已推送，等待独立复审', push_failed: '推送失败（未推送）',
        reviewing: '独立只读复审中', reviewed: '复审未再报告',
        partial: '部分结果 · 未完成', completed: '流程完成', failed: '失败',
        cancelled: '已取消 · 无结论', pending: '待集成', conflict: '集成冲突',
        incomplete: '不完整 · 未形成结论', clean: '审查结论：clean',
        issues_found: '审查结论：发现阻塞问题',
      };
      function parallelObj(v) {
        return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
      }
      function parallelItemKind(obj) {
        const o = parallelObj(obj);
        if (!o || o.kind === 'lock') return null;
        if (o.batchId && !o.reviewId && !o.fixRunId) return 'batch';
        if (o.reviewId && !o.batchId && !o.fixRunId) return 'review';
        if (o.fixRunId && !o.batchId && !o.reviewId) return 'fix';
        if (Array.isArray(o.items) && !Array.isArray(o.shards) && !Array.isArray(o.units)) return 'batch';
        if (Array.isArray(o.shards) && !Array.isArray(o.items)) return 'review';
        if (Array.isArray(o.units) && !Array.isArray(o.items)) return 'fix';
        return null;
      }
      function parallelHasRun(data) {
        if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
        const kindOf = (v) => {
          if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
          if (v.batchId && !v.reviewId && !v.fixRunId) return 'batch';
          if (v.reviewId && !v.batchId && !v.fixRunId) return 'review';
          if (v.fixRunId && !v.batchId && !v.reviewId) return 'fix';
          if (Array.isArray(v.items)) return 'batch';
          if (Array.isArray(v.shards)) return 'review';
          if (Array.isArray(v.units)) return 'fix';
          return null;
        };
        const singles = [data.parallelBatch, data.parallelReview, data.parallelFix, data.batch, data.review, data.fix];
        const pools = singles.reduce((acc, s) => acc.concat(Array.isArray(s) ? s : [s]), [])
          .concat(Array.isArray(data.batches) ? data.batches : [])
          .concat(Array.isArray(data.reviews) ? data.reviews : [])
          .concat(Array.isArray(data.fixes) ? data.fixes : []);
        return pools.some((cand) => kindOf(cand) !== null);
      }
      function parallelLabel(status, fallback) {
        return PARALLEL_STATUS_LABEL[String(status || '')] || String(status || fallback || '未知状态');
      }
      function parallelTone(status) {
        const s = String(status || '');
        if (['completed', 'clean', 'reviewed'].includes(s)) return 'green';
        if (['failed', 'partial', 'conflict', 'test_failed', 'push_failed', 'incomplete', 'issues_found'].includes(s)) return 'red';
        if (['cancelled', 'pending', 'queued'].includes(s)) return 'gray';
        if (['cooldown'].includes(s)) return 'amber';
        return 'blue';
      }
      function parallelErrorText(err) {
        if (!err) return '';
        return err.message ? String(err.message) : (err.code ? String(err.code) : String(err));
      }
      function parallelCooldownText(until) {
        const target = Number(until);
        if (!Number.isFinite(target) || target <= 0) return '';
        const left = Math.max(0, Math.ceil((target - Date.now()) / 1000));
        return `429 冷却约 ${left}s`;
      }
      function parallelShort(value) {
        return String(value || '').replace(/^.*[/\\]/, '').slice(0, 28);
      }
      function parallelFieldText(value, max) {
        const text = String(value || '').trim();
        const cap = max || 140;
        return text.length > cap ? text.slice(0, cap) + '…' : text;
      }
      function isParallelTerminalStatus(status) {
        return ['completed', 'partial', 'failed', 'cancelled'].includes(String(status || ''));
      }
      function parallelTimeOf(item) {
        const o = parallelObj(item);
        if (!o) return 0;
        for (const key of ['finishedAtMs', 'updatedAtMs', 'createdAtMs']) {
          if (typeof o[key] === 'number' && Number.isFinite(o[key])) return o[key];
        }
        for (const key of ['finishedAt', 'updatedAt', 'createdAt']) {
          if (o[key]) {
            const parsed = Date.parse(o[key]);
            if (Number.isFinite(parsed)) return parsed;
          }
        }
        return 0;
      }
      function parallelSectionMeta(data) {
        const x = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
        const pickKind = (kind, singles, arrays) => {
          const candidates = [];
          const collect = (value) => {
            if (parallelItemKind(value) === kind) candidates.push(parallelObj(value));
          };
          for (const s of singles) collect(s);
          for (const arr of arrays) {
            if (!Array.isArray(arr)) continue;
            for (const item of arr) collect(item);
          }
          // Prefer non-terminal (running/queued) over finished records, then newest timestamp;
          // keep original collection order on exact ties (Array.prototype.sort is stable).
          candidates.sort((a, b) => {
            const ta = isParallelTerminalStatus(a.status);
            const tb = isParallelTerminalStatus(b.status);
            if (ta !== tb) return ta ? 1 : -1;
            return parallelTimeOf(b) - parallelTimeOf(a);
          });
          return candidates.length ? candidates[0] : null;
        };
        const onlyKind = (arr, kind) => (Array.isArray(arr) ? arr.filter((i) => parallelItemKind(i) === kind) : []);
        const batch = pickKind('batch', [x.parallelBatch, x.batch], [x.batches, x.reviews, x.fixes]);
        const review = pickKind('review', [x.parallelReview, x.review], [x.reviews, x.batches, x.fixes]);
        const fix = pickKind('fix', [x.parallelFix, x.fix], [x.fixes, x.reviews, x.batches]);
        return {
          batch,
          review,
          fix,
          effective: parallelObj(x.scheduler) || parallelObj(batch && batch.effective) || null,
          batches: onlyKind(x.batches, 'batch'),
          reviews: onlyKind(x.reviews, 'review'),
          fixes: onlyKind(x.fixes, 'fix'),
        };
      }
      function normalizeParallelStatusData(rawData) {
        const meta = parallelSectionMeta(rawData);
        return {
          parallelBatch: meta.batch,
          parallelReview: meta.review,
          parallelFix: meta.fix,
          batch: meta.batch,
          review: meta.review,
          fix: meta.fix,
          batches: meta.batches,
          reviews: meta.reviews,
          fixes: meta.fixes,
          scheduler: parallelObj(rawData && rawData.scheduler) || meta.effective || null,
        };
      }
      function integStatusOf(fix) {
        const integ = fix && parallelObj(fix.integration);
        return String((integ && integ.status) || 'pending');
      }
      function parallelItemMatchesPr(item, prUrl) {
        const obj = parallelObj(item);
        if (!obj || !prUrl) return true;
        const target = String(prUrl || '').trim();
        const normTarget = typeof normalizePrUrl === 'function' ? normalizePrUrl(target) : target;
        const matchRef = (ref) => {
          const s = String(ref || '').trim();
          if (!s) return false;
          const norm = typeof normalizePrUrl === 'function' ? normalizePrUrl(s) : s;
          return norm === normTarget || s === target;
        };
        if (Array.isArray(obj.items) && obj.items.length > 0) {
          const itemRefs = [];
          obj.items.forEach((it) => {
            if (it && typeof it.prRef === 'string' && it.prRef.trim()) itemRefs.push(it.prRef);
            if (it && typeof it.prUrl === 'string' && it.prUrl.trim()) itemRefs.push(it.prUrl);
          });
          if (itemRefs.length) return itemRefs.some(matchRef);
        }
        const refs = [obj.prRef, obj.prUrl].filter((r) => typeof r === 'string' && r.trim());
        if (!refs.length) return false;
        return refs.some(matchRef);
      }
      function scopeParallelDataToPr(data, prUrl) {
        const meta = parallelSectionMeta(data);
        const batches = meta.batches.filter((b) => parallelItemMatchesPr(b, prUrl));
        const reviews = meta.reviews.filter((r) => parallelItemMatchesPr(r, prUrl));
        const fixes = meta.fixes.filter((f) => parallelItemMatchesPr(f, prUrl));
        const batch = meta.batch && parallelItemMatchesPr(meta.batch, prUrl) ? meta.batch : null;
        const review = meta.review && parallelItemMatchesPr(meta.review, prUrl) ? meta.review : null;
        const fix = meta.fix && parallelItemMatchesPr(meta.fix, prUrl) ? meta.fix : null;
        return normalizeParallelStatusData({
          parallelBatch: batch,
          parallelReview: review,
          parallelFix: fix,
          batches,
          reviews,
          fixes,
          scheduler: meta.effective,
        });
      }

      function CodexReviewParallelSection(props) {
        const [parWorkers, setParWorkers] = useState(4);
        const data = props && props.data;
        const notice = props && typeof props.notice === 'string' ? props.notice.trim() : '';
        const prUrl = String((props && props.prUrl) || '');
        const isLocal = Boolean(props && props.isLocal);
        const prRefsInput = Array.isArray(props && props.prRefs) ? props.prRefs : [];
        const busy = props && props.busy ? String(props.busy) : '';
        const onAction = typeof (props && props.onAction) === 'function' ? props.onAction : () => {};
        const active = parallelSectionMeta(data);
        const { batch, review, fix, effective } = active;
        const monoFont = typeof DOCK_MONO !== 'undefined' ? DOCK_MONO : 'ui-monospace, monospace';
        const wrapText = { overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0 };
        const badgeBorder = (tone) => {
          const color = tone === 'blue' ? DOCK_C.accent : tone === 'green' ? DOCK_C.green
            : tone === 'amber' ? DOCK_C.amber : tone === 'red' ? DOCK_C.red : DOCK_C.line;
          return dockTint(color, 38, DOCK_C.line);
        };
        const leftBarColor = (tone) => {
          if (tone === 'blue') return DOCK_C.accent;
          if (tone === 'green') return DOCK_C.green;
          if (tone === 'amber') return DOCK_C.amber;
          if (tone === 'red') return DOCK_C.red;
          return DOCK_C.dim;
        };
        const parTag = (label, tone, opts) => {
          const palette = DOCK_BADGE[tone || 'gray'];
          const plain = !tone || tone === 'gray';
          return h('span', {
            key: opts && opts.key,
            style: {
              display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%',
              fontSize: (opts && opts.mono) ? 9.5 : 10, lineHeight: 1.45,
              padding: '3px 7px', borderRadius: 6,
              background: palette && !plain ? palette.bg : DOCK_C.panel,
              border: `1px solid ${tone && !plain ? badgeBorder(tone) : DOCK_C.line}`,
              color: palette && !plain ? palette.fg : DOCK_C.muted,
              fontWeight: (opts && opts.ro) ? 700 : 500,
              fontFamily: (opts && opts.mono) ? monoFont : 'inherit',
              whiteSpace: 'normal', overflowWrap: 'anywhere', wordBreak: 'break-word', minWidth: 0,
            },
          }, label);
        };
        const guardBox = (tone, icon, title, text, attrs) => {
          const palette = DOCK_BADGE[tone] || DOCK_BADGE.blue;
          return h('div', {
            ...(attrs || {}),
            style: {
              display: 'flex', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap',
              border: `1px solid ${badgeBorder(tone)}`, background: palette.bg,
              borderRadius: 9, padding: '8px 9px', marginBottom: 10,
              fontSize: 11, lineHeight: 1.55, color: DOCK_C.muted, minWidth: 0, ...wrapText,
            },
          },
            h('span', { style: { flex: 'none', fontWeight: 700, color: palette.fg, lineHeight: 1.55 } }, icon),
            h('span', { style: { flex: '1 1 160px', minWidth: 0, ...wrapText } },
              title ? h('b', { style: { color: palette.fg } }, title) : null, text));
        };
        const errBox = (obj, prefix) => {
          const code = obj && obj.code ? String(obj.code) : '';
          const msg = obj && obj.message ? parallelFieldText(obj.message, 180) : '';
          if (!code && !msg) return null;
          return h('div', {
            'data-codex-review-parallel-error': code || 'true',
            style: {
              marginTop: 5, padding: '6px 7px', border: `1px solid ${badgeBorder('red')}`,
              background: DOCK_BADGE.red.bg, borderRadius: 6, fontSize: 10.5, lineHeight: 1.5,
              color: DOCK_C.redText, ...wrapText,
            },
          }, `✕ ${prefix || '错误'}${code ? ' [' + code + ']' : ''}${msg ? '：' + msg : ''}`);
        };
        const coolBox = (until, workerIndex, attempts) => {
          const target = Number(until);
          if (!Number.isFinite(target) || target <= 0) return null;
          const left = Math.max(0, Math.ceil((target - Date.now()) / 1000));
          return h('div', {
            'data-codex-review-parallel-cooldown': '429',
            'data-cooldown': '429',
            style: {
              display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 6px',
              marginTop: 7, padding: '6px 7px', border: `1px dashed ${badgeBorder('amber')}`,
              background: DOCK_BADGE.amber.bg, borderRadius: 7, fontSize: 10, lineHeight: 1.5,
              color: DOCK_C.muted, minWidth: 0, ...wrapText,
            },
          },
            h('b', { style: { color: DOCK_C.amberText } }, '429 冷却中'),
            h('span', null, `worker ${workerIndex !== undefined && workerIndex !== null && workerIndex >= 0 ? workerIndex : '—'} · attempts=${attempts !== undefined ? attempts : '—'} · 剩余 ${left}s 后可重试`));
        };
        const btn = (action, label, params, disabled, title) => h('button', {
          key: `${action}:${label}`,
          type: 'button',
          'data-codex-review-parallel-action': action,
          'data-busy': busy === action ? 'true' : 'false',
          disabled: Boolean(disabled || busy),
          title: title || (disabled ? '当前状态不可执行此操作' : label),
          onClick: () => onAction(action, params),
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '4px 9px',
            maxWidth: '100%', minWidth: 0, boxSizing: 'border-box',
            borderRadius: 6, border: `1px solid ${disabled || busy ? DOCK_C.line : dockTint(DOCK_C.accent, 45, DOCK_C.line)}`,
            background: disabled || busy ? DOCK_C.button : dockTint(DOCK_C.accent, 10, DOCK_C.panel),
            color: disabled || busy ? DOCK_C.dim : DOCK_C.blueText,
            fontSize: 10.5, fontWeight: 600, lineHeight: 1.5, fontFamily: 'inherit',
            cursor: disabled || busy ? 'not-allowed' : 'pointer',
            whiteSpace: 'normal', textAlign: 'center', overflowWrap: 'anywhere', wordBreak: 'break-word',
            opacity: disabled || busy ? 0.65 : 1,
          },
        }, busy === action ? '提交中…' : label);
        const panel = (key, title, sub, tone, ...children) => h('div', {
          key,
          style: {
            border: `1px solid ${tone ? badgeBorder(tone) : DOCK_C.line}`, borderRadius: 10,
            background: DOCK_C.panel, padding: 10, marginBottom: 10, minWidth: 0, ...wrapText,
          },
        },
          h('div', {
            style: {
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px 8px',
              flexWrap: 'wrap', fontSize: 11.5, fontWeight: 700, color: DOCK_C.text, margin: '0 0 6px', lineHeight: 1.45,
            },
          },
            h('span', null, title),
            sub ? h('span', { style: { fontSize: 10, fontWeight: 400, color: DOCK_C.muted, ...wrapText } }, sub) : null),
          ...children);
        const actionsRow = (...buttons) => h('div', {
          style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, minWidth: 0 },
        }, buttons);
        const metaInfo = (text) => h('div', {
          style: { fontSize: 10, color: DOCK_C.muted, lineHeight: 1.5, marginTop: 6, ...wrapText },
        }, text);
        const body = [];

        if (batch) {
          const items = Array.isArray(batch.items) ? batch.items : [];
          const maxWorkers = Number(batch.maxWorkers || (effective && effective.maxWorkers) || 4) || 4;
          const isCancelled = (i) => Boolean(i && (i.status === 'cancelled' || i.cancelled === true));
          const running = items.filter((i) => i && !isCancelled(i) && (i.status === 'running' || i.status === 'cooldown')).length;
          const clean = items.filter((i) => i && !isCancelled(i) && (i.status === 'clean' || i.status === 'completed')).length;
          const failed = items.filter((i) => i && !isCancelled(i) && ['failed', 'partial', 'issues_found'].includes(String(i.status))).length;
          const cancelled = items.filter(isCancelled).length;
          const activeConcurrency = items.filter((i) => i && i.status === 'running' && !Number(i.cooldownUntil > Date.now())).length;
          const effMax = effective && Number.isFinite(Number(effective.effectiveConcurrency))
            ? Number(effective.effectiveConcurrency) : maxWorkers;
          const effDisplay = activeConcurrency;
          const batchAlert = failed > 0 || cancelled > 0 || batch.status === 'partial' || batch.status === 'failed';
          const statCard = (tone, value, label, keyName) => {
            const palette = DOCK_BADGE[tone] || { bg: DOCK_C.bg, fg: DOCK_C.text };
            return h('div', {
              key: `par-stat-${keyName}`,
              'data-codex-review-parallel-stat': keyName,
              'data-par-tone': tone,
              style: {
                border: `1px solid ${tone === 'gray' ? DOCK_C.line : badgeBorder(tone)}`,
                borderRadius: 8, background: tone === 'gray' ? DOCK_C.bg : palette.bg,
                padding: '7px 7px 6px', minWidth: 0, ...wrapText,
              },
            },
              h('b', {
                style: {
                  display: 'block', fontSize: 14, lineHeight: 1.3, fontFamily: monoFont,
                  color: tone === 'gray' ? DOCK_C.text : palette.fg, overflowWrap: 'anywhere',
                },
              }, String(value)),
              h('span', { style: { display: 'block', fontSize: 10, lineHeight: 1.4, color: DOCK_C.muted, marginTop: 2, overflowWrap: 'anywhere' } }, label));
          };
          const stepTagTone = (item, label) => {
            const st = String(item.status || '');
            if (st === 'failed' || st === 'partial') return 'red';
            if (st === 'completed' || st === 'clean') return 'green';
            if (st === 'cancelled') return 'gray';
            if (/审查中|运行中|冷却/.test(label)) return 'blue';
            return 'gray';
          };
          body.push(h('div', {
            key: 'par-batch',
            'data-codex-review-parallel-block': 'batch',
            'data-parallel-batch-status': String(batch.status || 'unknown'),
            style: { marginBottom: 4, minWidth: 0, ...wrapText },
          },
            panel('batch-panel', '并行批次 · 外层调度', '外层并行编排', null,
              h('div', {
                style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 6 },
              },
                h('span', { style: { fontSize: 12, fontWeight: 700, color: DOCK_C.text } },
                  `批次汇总：进行中 ${running} / 已通过 ${clean} / 需处理 ${failed} / 已取消 ${cancelled}`),
                dockStatusPill(parallelTone(batch.status), parallelLabel(batch.status, '未知'))),
              h('div', {
                'data-codex-review-parallel-stats': 'four',
                style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, marginBottom: 8 },
              },
                statCard('blue', running, '进行中（分片未齐）', 'running'),
                statCard('green', clean, '审查结论通过（clean）', 'clean'),
                statCard('red', failed, '需处理（失败隔离）', 'need'),
                statCard('gray', cancelled, '已取消（不自动合并）', 'cancelled')),
              h('div', {
                'data-codex-review-parallel-concurrency': 'true',
                style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 4, minWidth: 0 },
              },
                parTag(`并发上限 ${maxWorkers}`, 'blue', { ro: true }),
                h('span', {
                  'data-effective-concurrency': String(effDisplay),
                  style: { display: 'inline-flex' },
                }, parTag(`当前有效并发 ${effDisplay} / ${maxWorkers}`, activeConcurrency > 0 ? 'amber' : 'gray')),
                parTag(`当前批次 ${items.length} 个 PR`),
                parTag('每个 PR 独立子 Agent · 独立上下文'),
                parTag('不自动合并', 'amber'),
                parTag('失败不写成通过', 'red')),
              h('div', { style: { fontSize: 10.5, lineHeight: 1.55, color: DOCK_C.muted, marginTop: 6, ...wrapText } },
                `批次 ${parallelFieldText(batch.batchId, 60)}：单 PR 失败只隔离在该 PR，不影响其他 PR 的审查或已形成的结论。当前有效并发只统计正在执行的 PR（${activeConcurrency}，调度槽位上限 ${effMax}）；429 冷却中的 worker 与已取消 PR 不计入。`),
              batchAlert ? h('div', {
                'data-codex-review-parallel-batch-alert': 'partial',
                style: { marginTop: 6, color: DOCK_C.amberText, fontSize: 10.5, fontWeight: 600, ...wrapText },
              }, `部分完成 / 存在失败隔离（需处理 ${failed} · 已取消 ${cancelled}）；不写「全部通过」，不自动合并任何 PR。`) : null,
              errBox(batch.error, '批次错误')),
            h('div', {
              style: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, minWidth: 0, marginBottom: 10 },
            },
              items.map((item, idx) => {
                const st = String(item && item.status || 'unknown');
                const itemCancelled = isCancelled(item);
                const tone = itemCancelled ? 'gray'
                  : st === 'cooldown' ? 'amber'
                    : (st === 'completed' || st === 'clean') ? 'green'
                      : (st === 'failed' || st === 'partial') ? 'red' : 'blue';
                const coolTarget = Number(item && item.cooldownUntil);
                const isCooling = !itemCancelled && Number.isFinite(coolTarget) && coolTarget > Date.now();
                const shortHead = parallelShort(item && (item.headSha || item.snapshotHeadSha || item.head));
                const note = item && (item.note || item.summary || (item.progress && typeof item.progress === 'string' ? item.progress : ''));
                const fallbackNote = st === 'running' ? '子 Agent 正在独立上下文中执行审查，尚未返回最终结论。'
                  : st === 'cooldown' || isCooling ? '触发 429 限流，当前 worker 冷却释放槽位，按顺序等待重试。'
                    : st === 'failed' ? '该 PR 审查失败并隔离；失败不写成通过，不影响其他 PR。'
                      : st === 'cancelled' ? '已取消 · 不自动合并，不影响其他 PR。'
                        : st === 'completed' || st === 'clean' ? '审查流程已返回结论（详见审查结论；合并仍需用户手动确认）。'
                          : '排队等待调度槽位；每个 PR 使用独立子 Agent。';
                const stepLabels = [
                  '独立子 Agent 已分配',
                  isCooling ? '429 冷却等待重试' : `分片/审查${st === 'running' ? '执行中' : st === 'completed' || st === 'clean' ? '已返回' : st === 'cancelled' ? '已终止' : st === 'failed' ? '未通过' : '待执行'}`,
                  st === 'completed' || st === 'clean' ? '结论已汇总（不自动合并）' : '结论未形成 · 不合并',
                ];
                const cancellable = ['queued', 'running', 'cooldown'].includes(st) && !itemCancelled;
                return h('div', {
                  key: `batch-item-${idx}`,
                  'data-codex-review-parallel-item': String(item && item.prRef || idx),
                  'data-codex-review-parallel-row': `batch-item-${idx}`,
                  'data-parallel-item-status': st,
                  'data-codex-review-parallel-card': 'pr',
                  'data-pr-tone': tone,
                  style: {
                    border: `1px solid ${DOCK_C.line}`, borderLeft: `3px solid ${leftBarColor(tone)}`,
                    borderRadius: 10, background: DOCK_C.panel, padding: '9px 10px', minWidth: 0, ...wrapText,
                  },
                },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '5px 6px', flexWrap: 'wrap' } },
                    h('span', { style: { fontSize: 12, fontWeight: 700, color: DOCK_C.text, fontFamily: monoFont, ...wrapText } },
                      parallelFieldText(item && item.prRef, 80) || 'PR'),
                    dockStatusPill(tone, isCooling ? '429 冷却中' : parallelLabel(st, '未知'))),
                  h('div', { style: { fontSize: 10, color: DOCK_C.muted, marginTop: 4, lineHeight: 1.45, ...wrapText } },
                    `head ${shortHead || '—'} · worker ${item && item.workerIndex !== undefined && item.workerIndex !== null && item.workerIndex >= 0 ? item.workerIndex : '—'} · agent ${item && item.agentId ? parallelFieldText(item.agentId, 32) : `PR 子 Agent（独立上下文）`}`),
                  h('div', { style: { fontSize: 11, color: DOCK_C.text, marginTop: 5, lineHeight: 1.5, ...wrapText } },
                    note ? parallelFieldText(note, 160) : fallbackNote),
                  isCooling ? coolBox(coolTarget, item && item.workerIndex, item && item.attempts) : null,
                  errBox(item && item.error, '失败原因'),
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 7 } },
                    stepLabels.map((label, si) => parTag(`${tone === 'green' ? '✓ ' : st === 'failed' ? '✕ ' : '· '}${label}`, stepTagTone(item, label), { key: `step-${idx}-${si}` })),
                    item && item.attempts !== undefined ? parTag(`尝试 ${item.attempts} 次`, 'gray') : null),
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 7 } },
                    btn('cancel', '取消', { batchId: batch.batchId, prRef: item && item.prRef }, !cancellable),
                    h('span', { style: { fontSize: 10, color: DOCK_C.muted, lineHeight: 1.45, flex: '1 1 140px', ...wrapText } },
                      !cancellable ? (itemCancelled ? '已取消 · 不自动合并' : (st === 'completed' || st === 'clean') ? '已完成审查，不可取消；合并仍需用户确认' : '当前状态不可取消')
                        : '取消只停止该 PR，不自动合并、不影响其他 PR / 批次')));
              })),
            h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4, marginBottom: 10 } },
              btn('batch.plan', '刷新/规划批次', { prRefs: items.map((i) => i && i.prRef).filter(Boolean), batchId: batch.batchId }, items.length === 0),
              btn('cancel', '整批取消', { batchId: batch.batchId }, ['completed', 'partial', 'failed', 'cancelled'].includes(String(batch.status || '')))),
            guardBox('amber', '!', '批次规则：', '不自动合并任何 PR；审查通过（clean）只是该 PR 的审查结论，合并仍需用户在 Forge 页面确认；失败 / 隔离不会写成通过。取消只更新本批次当前 PR 状态，不污染其他批次。', {
              'data-codex-review-parallel-batch-rules': 'true',
              style: {
                display: 'flex', alignItems: 'flex-start', gap: 6, flexWrap: 'wrap',
                border: `1px solid ${badgeBorder('amber')}`, background: DOCK_BADGE.amber.bg,
                borderRadius: 9, padding: '8px 9px', marginBottom: 10,
                fontSize: 11, lineHeight: 1.55, color: DOCK_C.muted, minWidth: 0, ...wrapText,
              },
            })));
        }

        if (review) {
          const shards = Array.isArray(review.shards) ? review.shards : [];
          const agg = review.aggregate || {};
          const snap = review.snapshot || {};
          const complete = Boolean(agg.complete) && String(review.status) === 'completed' && review.snapshotMatch !== false;
          const degraded = ['partial', 'failed', 'cancelled'].includes(String(review.status)) || agg.complete === false || review.snapshotMatch === false;
          const before = shards.reduce((n, s) => n + (Array.isArray(s && s.findings) ? s.findings.length : 0), 0);
          const findings = Array.isArray(agg.findings) ? agg.findings : [];
          const total = shards.length;
          const doneCount = shards.filter((s) => s && s.status === 'completed').length;
          const failedCount = shards.filter((s) => s && s.status === 'failed').length;
          const runningCount = shards.filter((s) => s && s.status === 'running').length;
          const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
          const sevRank = { blocker: 5, critical: 5, high: 4, medium: 3, low: 2, info: 1 };
          const sortedFindings = findings.slice().sort((a, b) => (sevRank[String(b && (b.severityMax || b.severity))] || 0) - (sevRank[String(a && (a.severityMax || a.severity))] || 0));
          const highCount = sortedFindings.filter((f) => (sevRank[String(f && (f.severityMax || f.severity))] || 0) >= 4).length;
          const topSev = sortedFindings.length ? String(sortedFindings[0].severityMax || sortedFindings[0].severity || '—') : '—';
          const allSources = [...new Set(sortedFindings.flatMap((f) => Array.isArray(f && f.sources) ? f.sources : []))];
          const secSub = String(review.status) === 'cancelled' ? '已取消 · 无结论'
            : review.fallbackUsed ? `回退单 Agent · ${doneCount}/${total} 分片`
              : failedCount > 0 ? `${doneCount} 完成 ${failedCount} 失败` : `${doneCount} 完成 ${Math.max(0, total - doneCount)} 运行中/待完成`;
          body.push(h('div', {
            key: 'par-review',
            'data-codex-review-parallel-block': 'review',
            'data-parallel-review-status': String(review.status || 'unknown'),
            'data-parallel-aggregate-complete': complete ? 'true' : 'false',
            style: { marginBottom: 4, minWidth: 0, ...wrapText },
          },
            h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 6 } },
              h('span', { style: { fontWeight: 700, fontSize: 11.5, color: DOCK_C.text } }, '只读审查 · 分片并行'),
              dockStatusPill(parallelTone(review.status), parallelLabel(review.status, '未知')),
              review.fallbackUsed ? dockStatusPill('amber', '已回退单 Agent') : null),
            h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 } },
              parTag('只读审查 · 不写代码', 'blue', { ro: true }),
              parTag(`快照 ${parallelShort(snap.headSha) || '—'}`, 'gray', { mono: true }),
              parTag(`模式 ${review.mode || 'sharded'} · 按文件组拆分`, 'gray'),
              parTag('未完成不触发自动修复', 'amber'),
              review.fallbackUsed ? parTag('fallbackUsed=true', 'amber') : parTag('全部完成且快照一致才形成审查结论', 'amber')),
            guardBox(degraded || review.fallbackUsed ? 'amber' : complete ? 'blue' : 'amber', complete ? '✓' : '!',
              degraded
                ? (String(review.status) === 'cancelled' ? '已取消 · 无结论：' : '部分结果 · 审查未完成（非通过）：')
                : review.fallbackUsed ? '已回退单 Agent 完整审查（fallbackUsed=true）：' : complete ? '聚合结论已生成：' : '分片审查进行中：',
              String(review.status) === 'cancelled'
                ? '分片审查已取消，无有效结论；不触发自动修复、不自动合并。'
                : review.snapshotMatch === false ? '快照已漂移，旧分片结果不参与结论汇总，不判 clean、不代表通过。'
                  : review.fallbackUsed ? '已改为单 Agent 全量审查；回退后以单 Agent 结果为准，旧分片仅作参考、不参与汇总；不触发自动修复、不合并。'
                    : complete ? '仅表示分片只读审查结论已汇总（clean 与否见下方 verdict），不自动修复、不自动合并。'
                      : `分片只读运行（${doneCount}/${total} 完成），未写代码、未提交、未推送；未齐前不形成审查结论。`,
              { 'data-codex-review-parallel-degraded': degraded ? 'true' : 'false' }),
            panel('review-panel', '只读审查分片', `${doneCount}/${total} 完成 · ${secSub}`, null,
              h('div', { style: { fontSize: 12, fontWeight: 700, color: DOCK_C.text, marginBottom: 6 } },
                `分片进度：${doneCount}/${total}${doneCount >= total && total > 0 ? ' 完成' : ' 完成（未齐）'}`),
              h('div', {
                'data-codex-review-parallel-progress': 'track',
                style: { height: 5, borderRadius: 3, background: DOCK_C.button, marginTop: 4, marginBottom: 10, overflow: 'hidden' },
              },
                h('i', {
                  'data-codex-review-parallel-progress-bar': 'true',
                  style: { display: 'block', height: '100%', width: `${pct}%`, borderRadius: 3, background: DOCK_C.accent },
                })),
              h('div', {
                style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 5, marginBottom: 8 },
              },
                [['baseSha', parallelShort(snap.baseSha) || '—'], ['headSha', parallelShort(snap.headSha) || '—'],
                  ['diffHash', parallelShort(snap.diffHash) || '—'], ['一致性', review.snapshotMatch === false ? '快照已漂移' : '所有有效分片基于同一冻结快照']].map(([k, v]) => h('div', {
                    key: `snap-${k}`,
                    style: { border: `1px solid ${DOCK_C.line}`, borderRadius: 7, background: DOCK_C.bg, padding: '5px 7px', fontSize: 9.5, lineHeight: 1.45, color: DOCK_C.muted, ...wrapText },
                  }, h('b', { style: { display: 'block', fontWeight: 700, color: DOCK_C.muted } }, k), h('span', { style: { fontFamily: monoFont, color: DOCK_C.text } }, v)))),
              review.fallbackReason ? h('div', { style: { fontSize: 10.5, color: DOCK_C.muted, marginBottom: 6, ...wrapText } }, `回退说明：${parallelFieldText(review.fallbackReason)}`) : null,
              errBox(review.error, '审查错误'),
              shards.map((shard, idx) => {
                const st = String(shard && shard.status || 'unknown');
                const shardTone = st === 'completed' ? 'green' : st === 'failed' ? 'red' : st === 'running' ? 'blue' : st === 'cancelled' ? 'gray' : parallelTone(st);
                const borderColor = shardTone === 'green' ? badgeBorder('green') : shardTone === 'red' ? badgeBorder('red') : shardTone === 'blue' ? badgeBorder('blue') : DOCK_C.line;
                const coverage = [shard && shard.file, shard && shard.startLine !== undefined ? `L${shard.startLine}-${shard.endLine ?? shard.startLine}` : '',
                  shard && shard.kind ? String(shard.kind) : ''].filter(Boolean).join(' · ');
                const shardFindings = Array.isArray(shard && shard.findings) ? shard.findings : [];
                const shardCool = parallelCooldownText(shard && shard.cooldownUntil);
                return h('div', {
                  key: `shard-${idx}`,
                  'data-codex-review-parallel-shard': String(shard && shard.shardId || idx),
                  'data-codex-review-parallel-row': `shard-${idx}`,
                  'data-parallel-shard-status': st,
                  style: {
                    border: `1px solid ${borderColor}`, borderRadius: 9, background: DOCK_C.bg,
                    marginBottom: 7, minWidth: 0, overflow: 'hidden', ...wrapText,
                  },
                },
                  h('div', {
                    style: { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, padding: '8px 9px', background: DOCK_C.panel },
                  },
                    h('span', { style: { fontSize: 11.5, fontWeight: 700, color: DOCK_C.text, minWidth: 0, ...wrapText } },
                      parallelFieldText(shard && (shard.title || shard.name || shard.shardId), 60) || `分片 ${idx + 1}`),
                    coverage ? h('span', { style: { fontFamily: monoFont, fontSize: 9.5, color: DOCK_C.muted, minWidth: 0, ...wrapText } }, parallelFieldText(coverage, 90)) : null,
                    h('span', { style: { marginLeft: 'auto', flex: 'none' } }, dockStatusPill(shardTone, parallelLabel(st, '未知')))),
                  h('div', {
                    style: { display: 'flex', flexWrap: 'wrap', gap: '3px 10px', fontSize: 10, color: DOCK_C.muted, padding: '0 9px 8px', background: DOCK_C.panel, lineHeight: 1.5, ...wrapText },
                  },
                    h('span', null, `worker ${shard && shard.workerIndex !== undefined && shard.workerIndex !== null && shard.workerIndex >= 0 ? shard.workerIndex : '—'}`),
                    h('span', null, `尝试 ${shard && shard.attempts !== undefined ? shard.attempts : 0} 次`),
                    h('span', null, st === 'completed' ? `问题数：返回 ${shardFindings.length} 条` : st === 'failed' ? '问题数：未返回（缺失）' : '问题数：待分片完成后汇总'),
                    shardCool ? h('span', { style: { color: DOCK_C.amberText } }, shardCool) : null),
                  (st === 'failed' || (st === 'completed' && shardFindings.length > 0) || st === 'running')
                    ? h('div', { style: { padding: '8px 9px 9px', borderTop: `1px solid ${DOCK_C.lineSoft}`, background: DOCK_C.bg, ...wrapText } },
                      errBox(shard && shard.error, '分片错误'),
                      st === 'failed' ? h('div', { style: { fontSize: 10.5, color: DOCK_C.muted, marginTop: 5, ...wrapText } }, '可点击「重试失败分片」仅重跑失败分片，或「回退单 Agent 完整审查」；在此之前整体保持未完成，不判通过。') : null,
                      st === 'running' ? h('div', { style: { fontSize: 10.5, color: DOCK_C.muted, ...wrapText } }, '分片运行中… 尚未返回发现；在全部完成且快照一致前不形成审查结论。') : null,
                      st === 'completed' && shardFindings.length > 0
                        ? h('ul', { style: { listStyle: 'none', margin: '4px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 } },
                          shardFindings.slice(0, 5).map((f, fi) => h('li', {
                            key: `sf-${idx}-${fi}`,
                            style: { fontSize: 10, lineHeight: 1.5, padding: '5px 6px', border: `1px solid ${DOCK_C.lineSoft}`, borderRadius: 6, background: DOCK_C.panel, ...wrapText },
                          },
                            h('span', { style: { color: DOCK_C.amberText, fontWeight: 700, marginRight: 5 } }, String(f && (f.severity || f.severityMax) || 'info')),
                            h('span', { style: { fontFamily: monoFont, fontSize: 9.5, color: DOCK_C.muted, marginRight: 5 } }, parallelFieldText(`${f && f.file || ''}${f && f.line ? ':' + f.line : ''}`, 60)),
                            h('span', { style: { color: DOCK_C.text } }, parallelFieldText(f && (f.title || f.summary || f.message) || '发现问题', 120)))))
                        : null)
                    : errBox(shard && shard.error, '分片错误'));
              })),
            h('div', {
              'data-codex-review-parallel-aggregate': 'true',
              'data-parallel-verdict': String(agg.verdict || 'incomplete'),
              style: {
                border: `1px solid ${badgeBorder(complete ? (agg.verdict === 'clean' ? 'green' : 'amber') : 'amber')}`,
                background: DOCK_BADGE[complete && agg.verdict === 'clean' ? 'green' : 'amber'].bg,
                borderRadius: 9, padding: '9px 10px', marginTop: 8, minWidth: 0, ...wrapText,
              },
            },
              h('div', { style: { fontSize: 11.5, fontWeight: 700, color: DOCK_C.text, lineHeight: 1.45, ...wrapText } },
                complete ? `聚合结论：verdict ${agg.verdict || 'incomplete'}（去重前 ${before} → 去重后 ${findings.length} 条）`
                  : `未形成可用聚合结论：去重前 ${before} → 去重后 ${findings.length} 条（仅供定位，不判 clean、不代表通过）`),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px 6px', marginTop: 5 } },
                parTag(`aggregate.complete=${complete ? 'true' : 'false'}`, complete ? 'green' : 'red'),
                parTag(`最高严重级：${topSev === '—' ? '—' : dockSeverityLabel(topSev)}`, 'amber'),
                highCount > 0 ? parTag(`${highCount} 项高优`, 'amber') : null,
                parTag(`去重前 ${before} 条 → 去重后 ${findings.length} 条`, 'gray'),
                parTag(`verdict ${agg.verdict || 'incomplete'}`, complete ? 'blue' : 'red')),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 5 } },
                (allSources.length ? allSources : ['—']).slice(0, 12).map((src, si) => parTag(`来源 ${src}`, 'blue', { key: `src-${si}`, mono: true }))),
              sortedFindings.length > 0 ? h('ul', { style: { listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 } },
                sortedFindings.slice(0, 8).map((f, fi) => h('li', {
                  key: `af-${fi}`,
                  style: { fontSize: 10.5, lineHeight: 1.5, padding: '5px 6px', border: `1px solid ${DOCK_C.lineSoft}`, borderRadius: 6, background: DOCK_C.panel, ...wrapText },
                },
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '3px 6px', alignItems: 'center' } },
                    h('span', { style: { fontFamily: monoFont, fontSize: 9.5, color: DOCK_C.blueText, fontWeight: 700 } }, String(f && (f.id || f.dedupeKey) || `F-${fi + 1}`).slice(0, 18)),
                    h('span', { style: { fontSize: 9.5, fontWeight: 700, color: DOCK_C.amberText } }, `最高严重级：${dockSeverityLabel(String(f && (f.severityMax || f.severity) || 'info'))}`),
                    h('span', { style: { fontFamily: monoFont, fontSize: 9.5, color: DOCK_C.muted } }, parallelFieldText(`${f && f.file || ''}${f && f.line ? ':' + f.line : ''}`, 70)),
                    (Array.isArray(f && f.sources) ? f.sources : []).slice(0, 4).map((src, si) => parTag(`来源 ${src}`, 'blue', { key: `afs-${si}`, mono: true }))),
                  h('div', { style: { color: DOCK_C.text, marginTop: 2, ...wrapText } }, parallelFieldText(f && (f.title || f.summary || f.message) || '', 150))))) : null,
              h('div', { style: { fontSize: 10, color: DOCK_C.muted, marginTop: 6, lineHeight: 1.5, ...wrapText } },
                '聚合保留每条发现的最高严重级与全部来源分片；只有分片全部完成且快照一致才形成聚合结论，clean 也不代表已合并。')),
            actionsRow(
              btn('review.aggregate', '重试失败分片', { reviewId: review.reviewId, subAction: 'retryFailed' },
                String(review.status) === 'cancelled' || review.fallbackUsed === true || !shards.some((s) => s && s.status === 'failed')),
              btn('review.aggregate', '回退单 Agent 完整审查', { reviewId: review.reviewId, subAction: 'fallback' },
                String(review.status) === 'cancelled' || review.fallbackUsed === true),
              btn('review.aggregate', '触发聚合', { reviewId: review.reviewId, subAction: 'aggregate' },
                String(review.status) === 'cancelled' || !shards.length || shards.some((s) => s && s.status !== 'completed')),
              btn('cancel', '取消分片审查', { reviewId: review.reviewId },
                ['completed', 'partial', 'failed', 'cancelled'].includes(String(review.status))))));
        }

        if (fix) {
          const units = Array.isArray(fix.units) ? fix.units : [];
          const integ = fix.integration || {};
          const conf = Array.isArray(integ.conflictFiles) ? integ.conflictFiles : [];
          const failedUnits = units.filter((u) => u && u.status === 'failed');
          const doneUnits = units.filter((u) => u && ['completed', 'applied', 'done'].includes(String(u.status))).length;
          const runningUnits = units.filter((u) => u && String(u.status) === 'running').length;
          const reviewed = String(integ.status) === 'reviewed' && String(fix.status) === 'completed';
          const blocked = ['conflict', 'test_failed', 'push_failed', 'failed'].includes(String(integ.status))
            || ['partial', 'failed', 'push_failed', 'cancelled'].includes(String(fix.status));
          const integStatus = String(integ.status || 'pending');
          const steps = [
            { key: 'applying', label: '串行应用', stateKey: 'applying', done: ['applied', 'committed', 'pushed', 'reviewing', 'reviewed'].includes(integStatus), active: integStatus === 'applying', detail: `顺序 ${(Array.isArray(integ.applyOrder) ? integ.applyOrder : []).join(' → ') || '—'} · 已应用 ${(Array.isArray(integ.appliedUnits) ? integ.appliedUnits : []).length}/${units.length} 个单元到集成工作区` },
            { key: 'testing', label: '完整测试', stateKey: 'testing', done: ['committed', 'pushed', 'reviewing', 'reviewed'].includes(integStatus), active: integStatus === 'testing', detail: integStatus === 'test_failed' ? '完整测试未通过：未提交、未推送' : '全量测试命令验证集成改动' },
            { key: 'committing', label: '单一集成提交', stateKey: 'committing', done: ['committed', 'pushed', 'reviewing', 'reviewed'].includes(integStatus), active: integStatus === 'committing', detail: integ.commitSha ? `提交 ${parallelShort(integ.commitSha)}（一个提交包含全部改动）` : '一个提交包含全部单元改动，不是分别推送各单元提交' },
            { key: 'pushing', label: '普通 push 一次', stateKey: 'pushing', done: Boolean(integ.pushed) || integStatus === 'reviewed', active: integStatus === 'pushing', detail: `推送窗口 ${integ.pushWindow || 1} · 普通 push 次数 ${integ.pushAttempts || 0}（无 force、不自动合并）` },
            { key: 'reviewing', label: '独立只读复审', stateKey: 'reviewing', done: reviewed, active: integStatus === 'reviewing', detail: reviewed ? `已完成（第 ${integ.reviewRound || 1} 轮），仅未再报告项可标已解决` : '未复审，不得标 resolved；复审通过前问题保持待复审' },
          ];
          body.push(h('div', {
            key: 'par-fix',
            'data-codex-review-parallel-block': 'fix',
            'data-parallel-fix-status': String(fix.status || 'unknown'),
            'data-parallel-integration-status': String(integ.status || 'pending'),
            'data-parallel-pushed': integ.pushed === true ? 'true' : 'false',
            'data-parallel-reviewed': reviewed ? 'true' : 'false',
            style: { marginBottom: 4, minWidth: 0, ...wrapText },
          },
            h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 6 } },
              h('span', { style: { fontWeight: 700, fontSize: 11.5, color: DOCK_C.text } }, '隔离并行修复 · 集中集成'),
              dockStatusPill(parallelTone(fix.status), parallelLabel(fix.status, '未知')),
              fix.fallbackUsed ? dockStatusPill('amber', '改为串行修复') : null),
            h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 } },
              parTag(fix.fallbackUsed ? '单一串行工作区 · 按序重放' : '隔离工作区 · 独占文件组', 'blue', { ro: true }),
              parTag(`run ${parallelFieldText(fix.fixRunId, 32) || '—'}`, 'gray', { mono: true }),
              parTag(`workers ${fix.maxWorkers || 4}（上限 8）`, 'gray'),
              parTag(`计 1 轮 · 预算 ${fix.maxRoundsBudget || 10} 轮（已用 ${fix.roundsUsed || 1}）`, 'gray'),
              parTag(integ.pushed ? '已推送 · 待复审/确认' : '尚未推送', 'amber')),
            guardBox(blocked ? 'red' : reviewed ? 'green' : 'amber', blocked ? '✕' : reviewed ? '✓' : '!',
              blocked ? '集成受阻 / 未通过：' : reviewed ? '独立复审通过（不自动合并）：' : '修复与集成受控说明：',
              blocked ? '当前存在失败、冲突或取消状态；未通过前不写成通过、不标已解决。隔离现场保留，不自动解冲突，需人工处理或重试。'
                : reviewed ? '独立只读复审完成；出现「待用户确认合并」，合并需由用户在 Forge 页面手动确认，插件不执行合并。'
                  : `本轮计 1 轮 · 预算 ${fix.maxRoundsBudget || 10} 轮（已用 ${fix.roundsUsed || 1}）。单元完成不等于问题关闭；未集成、未推送、未复审前不显示问题关闭。`),
            panel('fix-units-panel', '修复单元（独占文件组）', `${doneUnits}/${units.length} 单元完成 · ${runningUnits} 运行中 · ${failedUnits.length} 失败`, null,
              units.map((unit, idx) => {
                const st = String(unit && unit.status || 'unknown');
                const uTone = st === 'failed' || st === 'partial' ? 'red'
                  : st === 'running' ? 'blue'
                    : (st === 'completed' || st === 'done') ? 'green'
                      : st === 'cooldown' ? 'amber' : 'gray';
                const files = Array.isArray(unit && unit.files) ? unit.files : [];
                return h('div', {
                  key: `unit-${idx}`,
                  'data-codex-review-parallel-unit': String(unit && unit.unitId || idx),
                  'data-codex-review-parallel-row': `unit-${idx}`,
                  'data-parallel-unit-status': st,
                  style: {
                    border: `1px solid ${uTone === 'red' ? badgeBorder('red') : uTone === 'green' ? badgeBorder('green') : uTone === 'blue' ? badgeBorder('blue') : DOCK_C.line}`,
                    borderLeft: `3px solid ${leftBarColor(uTone)}`,
                    borderRadius: 10, background: DOCK_C.bg, padding: '9px 10px', marginBottom: 7, minWidth: 0, ...wrapText,
                  },
                },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '5px 6px', flexWrap: 'wrap' } },
                    h('span', { style: { fontFamily: monoFont, fontSize: 11.5, fontWeight: 700, color: DOCK_C.text, ...wrapText } },
                      parallelFieldText(unit && unit.unitId, 60) || `单元 ${idx + 1}`,
                      h('small', { style: { fontFamily: 'inherit', fontWeight: 600, color: DOCK_C.muted, marginLeft: 4, fontSize: 10.5 } },
                        `独占 ${parallelFieldText(files[0] || '—', 36)}${files.length > 1 ? ` 等 ${files.length} 文件` : ''}`)),
                    dockStatusPill(uTone, parallelLabel(st, '未知'))),
                  h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2, marginTop: 6, minWidth: 0 } },
                    h('div', { style: { fontSize: 9.5, fontFamily: monoFont, lineHeight: 1.5, color: DOCK_C.muted, ...wrapText } },
                      h('b', { style: { color: DOCK_C.muted, fontWeight: 600, fontFamily: 'inherit' } }, '独占文件 '),
                      parallelFieldText(files.join('、') || '—', 140)),
                    unit && (unit.worktreePath || unit.branch)
                      ? h('div', { style: { fontSize: 9.5, fontFamily: monoFont, lineHeight: 1.5, color: DOCK_C.muted, ...wrapText } },
                        h('b', { style: { fontWeight: 600, fontFamily: 'inherit' } }, unit.worktreePath ? 'worktree ' : 'branch '),
                        parallelFieldText(unit.branch || parallelShort(unit.worktreePath), 110)) : null),
                  h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 } },
                    unit && unit.applyOrder !== undefined ? parTag(`顺序 ${unit.applyOrder}`, 'gray') : null,
                    parTag(unit && unit.attempts !== undefined ? `尝试 ${unit.attempts} 次` : `重试 ${unit.retryCount || 0}`, 'gray'),
                    Array.isArray(unit && unit.findingIds) && unit.findingIds.length
                      ? parTag(`问题 ${unit.findingIds.map((f) => '#' + f).join('、')}`, 'blue') : null,
                    parallelCooldownText(unit && unit.cooldownUntil) ? parTag(parallelCooldownText(unit.cooldownUntil), 'amber') : null),
                  errBox(unit && unit.error, '单元错误'));
              }),
              h('div', { style: { fontSize: 10.5, color: DOCK_C.muted, marginTop: 6, lineHeight: 1.5, ...wrapText } },
                failedUnits.length > 0 ? '存在失败单元：可仅重试失败单元或改为串行修复；不自动合并，未复审前不标已解决。' : '仅 open/still_open 阻塞项进入单元；单元完成不等于问题关闭。')),
            panel('fix-pipe-panel', '集中集成流水线', `${integStatus === 'pending' ? '待集成' : parallelLabel(integStatus)} · 单一集成提交 ${parallelShort(integ.commitSha) || '无'}`, null,
              h('div', {
                'data-codex-review-parallel-integration': 'true',
                'data-par-pipe': 'true',
                style: { display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4, minWidth: 0 },
              },
                steps.map((s, idx) => {
                  const failedStep = (s.key === 'testing' && integStatus === 'test_failed') || (s.key === 'pushing' && integStatus === 'push_failed') || (s.key === 'applying' && integStatus === 'conflict');
                  const iconBg = s.done ? DOCK_BADGE.green.bg : failedStep ? DOCK_BADGE.red.bg : s.active ? DOCK_BADGE.blue.bg : DOCK_C.panel;
                  const iconFg = s.done ? DOCK_C.greenText : failedStep ? DOCK_C.redText : s.active ? DOCK_C.blueText : DOCK_C.muted;
                  return h('div', {
                    key: `pipe-${s.key}`,
                    'data-codex-review-parallel-step': s.stateKey,
                    'data-parallel-step-state': s.done ? 'done' : failedStep ? 'failed' : s.active ? 'active' : 'wait',
                    style: {
                      display: 'flex', gap: 7, alignItems: 'flex-start', minWidth: 0,
                      border: `1px solid ${s.done ? badgeBorder('green') : failedStep ? badgeBorder('red') : s.active ? badgeBorder('blue') : DOCK_C.line}`,
                      borderRadius: 8, background: failedStep ? DOCK_BADGE.red.bg : s.active ? DOCK_BADGE.blue.bg : DOCK_C.bg, padding: '7px 8px', ...wrapText,
                    },
                  },
                    h('span', {
                      style: {
                        flex: 'none', width: 16, height: 16, borderRadius: '50%', display: 'inline-flex',
                        alignItems: 'center', justifyContent: 'center', fontSize: 9.5, fontWeight: 700,
                        background: iconBg, color: iconFg, lineHeight: 1, marginTop: 1,
                      },
                    }, s.done ? '✓' : failedStep ? '✕' : String(idx + 1)),
                    h('div', { style: { flex: 1, minWidth: 0, ...wrapText } },
                      h('div', { style: { fontSize: 11, fontWeight: 700, color: DOCK_C.text, lineHeight: 1.45, ...wrapText } }, s.label),
                      h('div', { style: { fontSize: 10, lineHeight: 1.5, color: DOCK_C.muted, marginTop: 2, ...wrapText } }, s.detail)));
                })),
              metaInfo(`推送状态：${integ.pushed === true ? '已推送' : '未推送'} · 独立复审：${reviewed ? `已完成（第 ${integ.reviewRound || 1} 轮）` : '未复审，不得标 resolved'}${Array.isArray(integ.resolvedFindingIds) && integ.resolvedFindingIds.length ? ' · 已确认 ' + integ.resolvedFindingIds.map((f) => '#' + f).join('、') : ''}`)),
            !blocked && reviewed ? h('div', {
              'data-codex-review-parallel-merge-gate': 'awaiting-user',
              style: { border: `1px solid ${badgeBorder('green')}`, background: DOCK_BADGE.green.bg, borderRadius: 9, padding: '9px 10px', marginBottom: 10, ...wrapText },
            },
              h('div', { style: { fontSize: 11.5, fontWeight: 700, color: DOCK_C.greenText, marginBottom: 3 } }, '✓ 待用户确认合并（不会自动合并）'),
              h('div', { style: { fontSize: 10.5, lineHeight: 1.55, color: DOCK_C.muted, ...wrapText } }, '独立只读复审已完成；合并需由用户手动在 Forge 页面确认，本插件不执行合并，也没有自动合并开关。')) : null,
            !integ.pushed && !blocked ? h('div', {
              'data-codex-review-parallel-unpushed': 'true',
              style: { border: `1px solid ${badgeBorder('amber')}`, background: DOCK_BADGE.amber.bg, borderRadius: 9, padding: '8px 10px', marginBottom: 10, fontSize: 10.5, color: DOCK_C.muted, ...wrapText },
            }, h('b', { style: { color: DOCK_C.amberText } }, '未推送 / 未完成集成：'), '当前尚未完成普通 push 与独立只读复审；未推送、未复审不代表通过或已解决。') : null,
            blocked ? h('div', {
              'data-codex-review-parallel-conflict': 'true',
              style: { border: `1px solid ${badgeBorder('red')}`, background: DOCK_BADGE.red.bg, borderRadius: 9, padding: '9px 10px', marginBottom: 10, ...wrapText },
            },
              h('div', { style: { fontSize: 12, fontWeight: 700, color: DOCK_C.redText, marginBottom: 3, ...wrapText } }, '集成失败 / 冲突 · 未推送 · 问题保持未解决'),
              h('div', { style: { fontSize: 11, lineHeight: 1.55, color: DOCK_C.muted, ...wrapText } },
                `未提交、未推送、未标已解决，隔离现场已保留；不自动解冲突，需人工处理或重试。${conf.length ? ' 冲突文件：' + parallelFieldText(conf.join('、'), 140) : ''}`),
              errBox(integ.error || fix.error, '原因')) : null,
            actionsRow(
              (units.length > 0 && units.every((u) => ['completed', 'done', 'applied'].includes(String(u && u.status)))
                && !['cancelled', 'completed'].includes(String(fix.status))
                && integStatus === 'pending')
                ? btn('fix.integrate', '开始集中集成', { fixRunId: fix.fixRunId }, false) : null,
              integStatus === 'push_failed'
                ? btn('fix.integrate', '重试推送', { fixRunId: fix.fixRunId, retryPush: true }, false) : null,
              btn('fix.retryFailedUnits', '仅重试失败单元', { fixRunId: fix.fixRunId },
                failedUnits.length === 0 || ['cancelled', 'completed'].includes(String(fix.status))),
              (failedUnits.length > 0 || blocked)
                ? btn('fix.integrate', '改为串行修复', { fixRunId: fix.fixRunId, mode: 'serial' },
                  ['cancelled', 'completed'].includes(String(fix.status))) : null,
              btn('cancel', '取消并行修复', { fixRunId: fix.fixRunId },
                ['completed', 'partial', 'failed', 'cancelled'].includes(String(fix.status))))));
        }

        if (body.length === 0) {
          const prRefs = [];
          const seen = new Set();
          for (const raw of [prUrl, ...prRefsInput]) {
            const u = String(raw || '').trim();
            if (!u || seen.has(u)) continue;
            seen.add(u);
            prRefs.push(u);
          }
          body.push(h('div', {
            key: 'par-idle',
            'data-codex-review-parallel-block': 'idle',
            style: { marginBottom: 4, minWidth: 0, ...wrapText },
          },
            panel('par-idle-control', '并行编队 · 空闲', '待启动', 'gray',
              h('div', { style: { fontSize: 11, color: DOCK_C.muted, marginBottom: 8, lineHeight: 1.6, ...wrapText } },
                '当前没有正在运行的并行任务；可发起多 PR 并行审查或当前 PR 的分片只读审查。'),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 } },
                h('label', { style: { fontSize: 10.5, color: DOCK_C.text, fontWeight: 600 } }, `并发 worker 数：${parWorkers}（上限 8）`),
                h('select', {
                  value: String(parWorkers),
                  'data-codex-review-parallel-workers': 'select',
                  disabled: Boolean(busy),
                  onChange: (e) => setParWorkers(Math.max(1, Math.min(8, Number(e && e.target && e.target.value) || 4))),
                  style: { padding: '3px 6px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`, background: DOCK_C.panel, color: DOCK_C.text, fontSize: 11 },
                }, Array.from({ length: 8 }, (_, i) => h('option', { key: `w-${i + 1}`, value: String(i + 1) }, String(i + 1))))),
              parTag(`workers ${parWorkers}（上限 8）`, 'gray'),
              parTag(isLocal ? '本地会话模式' : 'PR 只读审查', 'blue'),
              guardBox('blue', '!', '执行能力说明：',
                '分片审查调用 DSH 模型对每个文件分片真实只读审查；多 PR 批次直接并行调用现有单 PR 审查引擎。隔离修复的自动 worktree/推送执行器当前未接线，不会执行真实修改或合并。'),
              actionsRow(
                btn('review.start', '开始并行分片审查（L2）', { prRef: prUrl, maxWorkers: parWorkers },
                  Boolean(busy) || isLocal || !prUrl,
                  isLocal ? '本地会话请使用多 PR 批次或直接审查' : (!prUrl ? '当前页面未识别到 PR 链接' : '对当前 PR 启动 L2 只读分片审查')),
                btn('batch.plan', '发起多 PR 并行批次（L1）', { prRefs, maxWorkers: parWorkers, idempotencyKey: 'ui-batch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) },
                  Boolean(busy) || prRefs.length === 0,
                  prRefs.length > 0 ? `对 ${prRefs.length} 个 PR 发起多 PR 并行审查` : '未检测到可用 PR 链接')))),
          );
        }

        const isIdle = body.length === 1 && !batch && !review && !fix;
        const headlineStatus = isIdle ? 'idle' : String(
          (batch && batch.status) || (review && review.status)
          || (fix ? (integStatusOf(fix) !== 'pending' ? integStatusOf(fix) : fix.status) : '') || '',
        );
        const activeTone = isIdle ? 'gray' : parallelTone(headlineStatus);
        const bannerPalette = DOCK_BADGE[activeTone] || DOCK_BADGE.gray;
        const noticeIsError = notice.includes('未执行') || notice.includes('失败');
        return h('section', {
          'data-codex-review-parallel-section': 'true',
          'data-parallel-active': 'true',
          'data-parallel-state': isIdle ? 'idle' : String((batch && batch.status) || (review && review.status) || (fix && fix.status) || headlineStatus || 'active'),
          'data-parallel-headline-status': headlineStatus || 'active',
          'data-parallel-tone': activeTone,
          'aria-label': '并行编队',
          style: {
            padding: '0 0 14px', marginBottom: 14, borderBottom: `1px solid ${DOCK_C.lineSoft}`,
            color: DOCK_C.text, fontSize: 11, lineHeight: 1.5,
            minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere',
          },
        },
          h('div', {
            'data-codex-review-parallel-banner': 'status',
            style: {
              display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 7px',
              padding: '7px 9px', marginBottom: 10, border: `1px dashed ${badgeBorder(activeTone)}`,
              background: bannerPalette.bg, borderRadius: 8, fontSize: 10.5, lineHeight: 1.5,
              color: DOCK_C.muted, minWidth: 0, ...wrapText,
            },
          },
            h('span', { style: { fontWeight: 700, color: bannerPalette.fg, whiteSpace: 'nowrap' } }, '并行编队 · 实时状态'),
            h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', flex: '1 1 200px', minWidth: 0 } },
              dockStatusPill(activeTone, isIdle ? '待启动' : parallelLabel(headlineStatus, '进行中')),
              h('span', null, '由 /parallel-api 同步；受控动作需显式触发。partial、未复审、冲突与取消均不代表通过、已解决或完成合并。'))),
          notice ? h('div', {
            'data-codex-review-parallel-notice': 'true',
            style: {
              padding: '6px 9px', marginBottom: 10, borderRadius: 7, fontSize: 10.5, lineHeight: 1.5,
              border: `1px solid ${noticeIsError ? badgeBorder('red') : badgeBorder('blue')}`,
              background: noticeIsError ? DOCK_BADGE.red.bg : DOCK_BADGE.blue.bg,
              color: noticeIsError ? DOCK_C.redText : DOCK_C.blueText,
              minWidth: 0, ...wrapText,
            },
          }, notice) : null,
          h('div', { style: { display: 'flex', flexDirection: 'column', minWidth: 0 } }, body));
      }
      function CodexReviewDockPanel(props) {
        const isLocal = (props && props.mode) === 'local';
        const embedded = Boolean(props && props.embedded);
        const propSessionId = String((props && props.sessionId) || '');
        const localSessionCwd = isLocal ? String((props && props.sessionCwd) || '') : '';
        const prUrl = isLocal ? '' : String((props && props.prUrl) || '');
        const [snapshot, setSnapshot] = useState(null);
        const [loaded, setLoaded] = useState(false);
        const [busy, setBusy] = useState(false);
        const [refreshing, setRefreshing] = useState(false);
        const [actionBusy, setActionBusy] = useState('');
        const [error, setError] = useState('');
        const [actionNotice, setActionNotice] = useState('');
        const [activeTab, setActiveTab] = useState('review');
        const [reviewConfig, setReviewConfig] = useState(REVIEW_CONFIG_DEFAULT);
        const [modelOptions, setModelOptions] = useState([]);
        const [configSaving, setConfigSaving] = useState(false);
        const [configError, setConfigError] = useState('');
        const [configNotice, setConfigNotice] = useState('');
        const [settingsOpen, setSettingsOpen] = useState(false);
        // Presentation-only state for the round timeline and structured log view. Collapsed
        // rounds and expanded technical blocks live in this component session and are never
        // written to the review state file.
        const [collapsedRounds, setCollapsedRounds] = useState({});
        const [expandedEvents, setExpandedEvents] = useState({});
        const [logMode, setLogMode] = useState('key');
        const [timelineOrder, setTimelineOrder] = useState('desc');
        const [showJump, setShowJump] = useState(false);
        const [pendingFix, setPendingFix] = useState(null);
        const [discussion, setDiscussion] = useState(null);
        const [discussionBusy, setDiscussionBusy] = useState(false);
        const [discussionNotice, setDiscussionNotice] = useState('');
        const [discussionSelected, setDiscussionSelected] = useState({});
        const [discussionCategoryChoice, setDiscussionCategoryChoice] = useState(null);
        const discussionStatusRef = useRef(null);
        const syncDiscussionState = (nextDiscussion) => {
          const nextStatus = nextDiscussion && typeof nextDiscussion === 'object' ? String(nextDiscussion.status || '') : '';
          discussionStatusRef.current = nextStatus;
          setDiscussion(nextDiscussion);
        };
        const [pendingUpdateBranch, setPendingUpdateBranch] = useState(null);
        const [updateBranchMethod, setUpdateBranchMethod] = useState('merge');
        const [pendingResolveConflict, setPendingResolveConflict] = useState(null);
        // Parallel formation polling: the section renders only while a real
        // parallel run exists. No placeholder and no DOM change by default.
        const [parallelData, setParallelData] = useState(null);
        const [parallelBusy, setParallelBusy] = useState('');
        const [parallelNotice, setParallelNotice] = useState('');
        const parallelPrRefs = useMemo(() => {
          const detected = typeof detectReviewListPrUrls === 'function' ? detectReviewListPrUrls() : [];
          const list = Array.isArray(detected) ? detected : [];
          return mergePrUrls(isLocal ? list : [prUrl, ...list]);
        }, [prUrl, isLocal]);
        const parallelHasRunNow = parallelHasRun(parallelData);
        const parallelAliveRef = useRef(true);
        const parallelBusyRef = useRef(false);
        const parallelPollRef = useRef(false);
        const parallelPollTokenRef = useRef(0);
        const parallelPollVersionRef = useRef(0);
        const parallelPollDelayRef = useRef(PARALLEL_POLL_MS);
        const parallelPollStoppedRef = useRef(false);
        // Local-workspace state. PR mode leaves these unused so its behavior
        // stays byte-for-byte equivalent to the original dock.
        const [repoInput, setRepoInput] = useState(() => defaultRepoInput(isLocal ? readStoredRepo(propSessionId) : '', localSessionCwd));
        const [repoSelection, setRepoSelection] = useState(() => ({
          path: isLocal ? normalizeRepoOverride(readStoredRepo(propSessionId), localSessionCwd) : '',
          fromStorage: true,
        }));
        const repoPath = repoSelection.path;
        const effectiveRepoPath = repoPath || localSessionCwd;
        const repoSelectionRef = useRef(repoSelection);
        const repoContextRef = useRef(null);
        const sessionCwdRef = useRef(localSessionCwd);
        const stateRequestRef = useRef(0);
        const validatedRepoRef = useRef(null);
        const switchingRef = useRef(false);
        const [confirmMerge, setConfirmMerge] = useState(false);
        const [notice, setNotice] = useState('');
        const aliveRef = useRef(true);
        const pollingRef = useRef(false);
        const autoProbeRef = useRef(null);
        const logRef = useRef(null);
        const followRef = useRef(true);
        const activePrUrlRef = useRef(prUrl);
        activePrUrlRef.current = prUrl;
        // `state` returns the review snapshot with an attached `checkFix`
        // snapshot. Other review actions return only the review snapshot, so
        // keep the latest check-fix slice until the next state poll.
        const applySnapshot = (result) => {
          if (!result) return;
          if (result.discussion !== undefined) syncDiscussionState(result.discussion);
          setSnapshot((prev) => {
            const next = Object.assign({}, prev || {}, result);
            if (prev && prev.checkFix !== undefined && result.checkFix === undefined) next.checkFix = prev.checkFix;
            if (result.phase && result.phase !== 'resolving_conflict' && result.resolvingConflict === undefined) {
              next.resolvingConflict = false;
            }
            return next;
          });
        };
        // `state` and `auto` return an envelope with both the review snapshot
        // and the persisted discussion snapshot. Apply both sides together so
        // re-entering a PR restores the discussion UI without a manual read,
        // while responses missing `discussion` keep the previous value.
        const applyEnvelope = (data, expectedUrl) => {
          if (!data || typeof data !== 'object') return null;
          if (expectedUrl !== undefined && activePrUrlRef.current !== expectedUrl) return null;
          const snapshotPart = data.snapshot || null;
          if (snapshotPart) applySnapshot(snapshotPart);
          const nextDiscussion = discussionFromEnvelope(data);
          if (nextDiscussion !== undefined) syncDiscussionState(nextDiscussion);
          return snapshotPart;
        };
        const applyCheckFixSnapshot = (task) => {
          if (!task) return;
          setSnapshot((prev) => Object.assign({}, prev || { prUrl }, { checkFix: task.checkFix !== undefined ? task.checkFix : task }));
        };
        let sessionId = String((props && props.sessionId) || '');
        if (!sessionId) {
          try {
            const current = ctx.uiSession && ctx.uiSession.current;
            const binding = current && current.getSnapshot ? current.getSnapshot() : current;
            if (binding) {
              sessionId = String((binding.props && binding.props.sessionId) || binding.sessionId || binding.key || '');
            }
          } catch { sessionId = ''; }
        }

        useEffect(() => {
          aliveRef.current = true;
          parallelAliveRef.current = true;
          return () => {
            aliveRef.current = false;
            parallelAliveRef.current = false;
          };
        }, []);

        const pollParallelStatus = useCallback(async () => {
          if (!parallelAliveRef.current || parallelPollRef.current) return;
          parallelPollRef.current = true;
          const token = ++parallelPollTokenRef.current;
          const version = parallelPollVersionRef.current;
          const expectedPr = isLocal ? '' : prUrl;
          try {
            const data = await parallelApi('status');
            if (!parallelAliveRef.current) return;
            if (version !== parallelPollVersionRef.current) return;
            if (String(isLocal ? '' : (activePrUrlRef.current || '')) !== String(expectedPr || '')) return;
            const norm = normalizeParallelStatusData(data);
            const scoped = (!isLocal && expectedPr) ? scopeParallelDataToPr(norm, expectedPr) : norm;
            setParallelData(parallelHasRun(scoped) ? scoped : {});
            parallelPollDelayRef.current = PARALLEL_POLL_MS;
            parallelPollStoppedRef.current = false;
          } catch (err) {
            // Disabled or unavailable parallel API stays silent and leaves the old UI intact.
            // Back off on transient errors and stop polling when the feature is disabled.
            const msg = parallelErrorText(err);
            if (/PARALLEL_DISABLED|默认关闭|并行能力默认关闭|只读审查分片默认关闭|HTTP 403|HTTP 404/.test(msg)) {
              // Treat disabled/unavailable responses as a long backoff instead of a
              // permanent stop so transient 403/404s (e.g. during DSH reload) recover.
              parallelPollDelayRef.current = Math.min(Math.max(parallelPollDelayRef.current * 2, 60000), 300000);
            } else {
              parallelPollDelayRef.current = Math.min(parallelPollDelayRef.current * 2, 60000);
            }
          } finally {
            if (parallelPollTokenRef.current === token) parallelPollRef.current = false;
          }
        }, [prUrl, isLocal]);

        useEffect(() => {
          setParallelData(null);
          parallelPollDelayRef.current = PARALLEL_POLL_MS;
          parallelPollStoppedRef.current = false;
          let timer = null;
          let cancelled = false;
          const schedule = () => {
            if (cancelled || parallelPollStoppedRef.current) return;
            timer = window.setTimeout(async () => {
              if (cancelled || parallelPollStoppedRef.current) return;
              await pollParallelStatus();
              if (cancelled || parallelPollStoppedRef.current) return;
              schedule();
            }, parallelPollDelayRef.current);
          };
          void (async () => {
            await pollParallelStatus();
            if (!cancelled) schedule();
          })();
          return () => {
            cancelled = true;
            if (timer !== null) window.clearTimeout(timer);
          };
        }, [prUrl, isLocal, pollParallelStatus]);

        const onParallelAction = useCallback(async (action, params) => {
          if (parallelBusyRef.current) return;
          parallelBusyRef.current = true;
          setParallelBusy(action);
          setParallelNotice('');
          try {
            const data = await parallelApi(action, params || {});
            if (!parallelAliveRef.current) return;
            const next = normalizeParallelStatusData(data);
            if (next.batch || next.review || next.fix) {
              setParallelData((prev) => ({
                ...parallelSectionMeta(prev),
                ...(next.batch ? { parallelBatch: next.batch, batch: next.batch } : {}),
                ...(next.review ? { parallelReview: next.review, review: next.review } : {}),
                ...(next.fix ? { parallelFix: next.fix, fix: next.fix } : {}),
                batches: next.batches.length ? next.batches : (prev && prev.batches) || [],
                reviews: next.reviews.length ? next.reviews : (prev && prev.reviews) || [],
                fixes: next.fixes.length ? next.fixes : (prev && prev.fixes) || [],
                scheduler: next.scheduler || (prev && prev.scheduler) || null,
              }));
            }
            setParallelNotice(`已提交 ${action}；等待控制面状态更新。`);
          } catch (err) {
            const msg = parallelErrorText(err);
            const disabledHint = /PARALLEL_DISABLED|默认关闭|并行能力默认关闭|只读审查分片默认关闭|HTTP 403/.test(msg)
              ? '（并行功能开关未启用或需重启 DSH 加载最新后端模块）' : '';
            if (parallelAliveRef.current) setParallelNotice(`并行操作 ${action} 未执行：${msg}${disabledHint}`);
          } finally {
            parallelPollVersionRef.current += 1;
            parallelPollRef.current = false;
            await pollParallelStatus().catch(() => {});
            parallelBusyRef.current = false;
            if (parallelAliveRef.current) setParallelBusy('');
          }
        }, [pollParallelStatus]);

        const setRepoPath = useCallback((path) => {
          const selection = { path, fromStorage: false };
          repoSelectionRef.current = selection;
          setRepoSelection(selection);
        }, []);

        const getRepoContext = useCallback(() => {
          const context = repoContextRef.current;
          if (isLocal && aliveRef.current && repoSelectionRef.current === repoSelection
            && context && context.sessionId === sessionId && context.path === effectiveRepoPath) return context;
          return null;
        }, [isLocal, sessionId, effectiveRepoPath, repoSelection]);

        const fetchLocalState = useCallback(async (silent) => {
          if (!isLocal) return;
          if (!sessionId) return;
          if (!effectiveRepoPath) {
            setLoaded(true);
            setNotice('当前会话没有可用的工作区路径。请在「仓库路径」中填写本地 Git 仓库目录后点击「刷新」。');
            return;
          }
          const context = getRepoContext();
          if (!context) return;
          const request = ++stateRequestRef.current;
          const isCurrentRequest = () => getRepoContext() === context && stateRequestRef.current === request;
          if (!silent) {
            setError('');
            setNotice('');
          }
          try {
            const result = await reviewApi('state', { repoPath: effectiveRepoPath });
            if (!isCurrentRequest()) return;
            if (result) {
              applySnapshot(result);
              syncDiscussionState(null);
              setNotice('');
            } else {
              setSnapshot(null);
              syncDiscussionState(null);
            }
          } catch (err) {
            if (!isCurrentRequest()) return;
            const message = dockErrorText(err);
            if (!silent) setError(message);
            else if (isRepoPathError(message)) {
              if (repoPath && repoSelection.fromStorage && !switchingRef.current) {
                try {
                  const key = repoStorageKey(sessionId);
                  if (key) window.localStorage.removeItem(key);
                } catch { /* ignore */ }
                setRepoInput(sessionCwdRef.current);
                setRepoPath('');
                return;
              }
              if (repoPath) setError(message);
              else if (message.includes('检测到多个子仓库')) setNotice(message);
              else setNotice('当前会话工作区未找到可审查的本地 Git 仓库。请在「仓库路径」中填写本地 Git 仓库目录，或切换到 Git 仓库后点击「刷新」。');
            }
          } finally {
            if (isCurrentRequest()) setLoaded(true);
          }
        }, [isLocal, sessionId, effectiveRepoPath, repoPath, repoSelection, getRepoContext, setRepoPath]);

        useLayoutEffect(() => {
          sessionCwdRef.current = localSessionCwd;
        }, [localSessionCwd]);

        useEffect(() => {
          if (!isLocal) return undefined;
          try { window.localStorage.removeItem('codex-review:repoPath'); } catch { /* ignore */ }
          return undefined;
        }, [isLocal]);

        useEffect(() => {
          if (!isLocal || repoPath || !localSessionCwd) return;
          setRepoInput(localSessionCwd);
        }, [isLocal, localSessionCwd, repoPath]);

        useLayoutEffect(() => {
          if (!isLocal) return undefined;
          repoContextRef.current = { sessionId, path: effectiveRepoPath };
          const validated = validatedRepoRef.current;
          validatedRepoRef.current = null;
          const hasValidatedState = Boolean(validated) && validated.path === effectiveRepoPath;
          setSnapshot(hasValidatedState ? validated.snapshot : null);
          setLoaded(hasValidatedState);
          setConfirmMerge(false);
          setError('');
          setNotice('');
          if (!hasValidatedState) fetchLocalState(true);
          return () => { repoContextRef.current = null; };
        }, [isLocal, sessionId, effectiveRepoPath, fetchLocalState]);

        const applyRepo = useCallback(async () => {
          if (!isLocal) return;
          const context = getRepoContext();
          if (!sessionId || busy || switchingRef.current || !context) return;
          const next = normalizeRepoOverride(repoInput, localSessionCwd);
          const candidate = next || localSessionCwd;
          if (!candidate) {
            setError('会话工作区尚未就绪，请填写本地 Git 仓库目录。');
            return;
          }
          if (next === repoPath) {
            setRepoInput(candidate);
            await fetchLocalState(false);
            return;
          }
          switchingRef.current = true;
          setBusy(true);
          setError('');
          setNotice('');
          try {
            const result = await reviewApi('state', { repoPath: candidate });
            if (getRepoContext() !== context || !aliveRef.current) return;
            if (!next && sessionCwdRef.current !== candidate) {
              setError('会话工作区已变更，请重新切换。');
              return;
            }
            try {
              const key = repoStorageKey(sessionId);
              if (key && next) window.localStorage.setItem(key, next);
              else if (key) window.localStorage.removeItem(key);
            } catch {
              // The selection still works when localStorage is unavailable.
            }
            setRepoInput(candidate);
            validatedRepoRef.current = { path: candidate, snapshot: result };
            setRepoPath(next);
          } catch (err) {
            if (getRepoContext() === context && aliveRef.current) setError(dockErrorText(err));
          } finally {
            switchingRef.current = false;
            if (aliveRef.current) setBusy(false);
          }
        }, [isLocal, sessionId, localSessionCwd, repoInput, repoPath, busy, fetchLocalState, getRepoContext, setRepoPath]);

        useEffect(() => {
          if (!sessionId) return undefined;
          let stale = false;
          Promise.all([
            reviewConfigApi({}),
            loadReviewModelOptions(ctx, sessionId),
          ]).then(([config, options]) => {
            if (stale || !aliveRef.current) return;
            setReviewConfig(normalizeReviewConfig(config));
            setModelOptions(options);
            setConfigError('');
          }).catch((err) => {
            if (!stale && aliveRef.current) setConfigError(dockErrorText(err));
          });
          return () => { stale = true; };
        }, [sessionId, ctx]);

        useEffect(() => {
          if (!prUrl) return undefined;
          let stale = false;
          aliveRef.current = true;
          setSnapshot(null);
          setLoaded(false);
          setBusy(false);
          setRefreshing(false);
          setActionBusy('');
          setActionNotice('');
          setError('');
          setActiveTab('review');
          setSettingsOpen(false);
          setConfigNotice('');
          setCollapsedRounds({});
          setExpandedEvents({});
          setLogMode('key');
          setShowJump(false);
          setPendingFix(null);
          syncDiscussionState(null);
          discussionStatusRef.current = null;
          setDiscussionBusy(false);
          setDiscussionNotice('');
          setDiscussionSelected({});
          setDiscussionCategoryChoice(null);
          setPendingUpdateBranch(null);
          setPendingResolveConflict(null);
          setUpdateBranchMethod('merge');
          followRef.current = true;
          let autoMode = true;
          try { autoMode = window.localStorage.getItem('codex-review:prAuto') !== '0'; } catch { /* default on */ }
          let autoProbeBusy = false;
          let lastAutoProbeAt = Date.now();
          const probeForNewHead = async (force = false) => {
            if (!autoMode || autoProbeBusy || stale || !aliveRef.current) return null;
            const now = Date.now();
            if (!force && now - lastAutoProbeAt < 12000) return null;
            lastAutoProbeAt = now;
            autoProbeBusy = true;
            try {
              const config = await reviewConfigApi({});
              if (stale || !aliveRef.current) return null;
              const selection = await resolveModelSelection(sessionId);
              if (stale || !aliveRef.current) return null;
              let autoFix = false;
              try { autoFix = window.localStorage.getItem('codex-review:prAutoFix') === '1'; } catch { /* opt-in only */ }
              return await prApi('auto', prUrl, selection, {
                autoFix, engine: config.engine, model: config.model,
              }, true);
            } catch (err) {
              if (!stale && aliveRef.current) setError(dockErrorText(err));
              return null;
            } finally {
              autoProbeBusy = false;
            }
          };
          autoProbeRef.current = probeForNewHead;
          const poll = async () => {
            if (pollingRef.current) return;
            pollingRef.current = true;
            try {
              const data = await prApi('state', prUrl, undefined, undefined, true);
              const current = !stale && aliveRef.current && activePrUrlRef.current === prUrl;
              const result = current ? applyEnvelope(data, prUrl) : null;
              if (current) setLoaded(true);
              // A new commit can arrive while this PR page stays open. The old
              // terminal snapshot is bound to the old head, so periodically ask
              // `auto` to compare the remote head and start a fresh review.
              if (autoMode && result && ['clean', 'issues_found', 'max_rounds', 'cancelled', 'blocked', 'interrupted'].includes(result.status)) {
                const refreshed = await probeForNewHead(false);
                if (refreshed && !stale && aliveRef.current && activePrUrlRef.current === prUrl) {
                  applyEnvelope(refreshed, prUrl);
                  setLoaded(true);
                }
              }
              // Discussion state is restored from the top-level `discussion`
              // field of the state/auto envelope above; never fetch it through
              // the GitHub-reading `discussions` action on the polling path.
            } catch (err) {
              if (!stale && aliveRef.current) setError(dockErrorText(err));
            } finally {
              pollingRef.current = false;
            }
          };
          (async () => {
            if (!autoMode) { await poll(); return; }
            if (stale || !aliveRef.current) return;
            setBusy(true);
            try {
              const config = await reviewConfigApi({});
              if (stale || !aliveRef.current) return;
              const selection = await resolveModelSelection(sessionId);
              if (stale || !aliveRef.current) return;
              let autoFix = false;
              try { autoFix = window.localStorage.getItem('codex-review:prAutoFix') === '1'; } catch { /* opt-in only */ }
              const data = await prApi('auto', prUrl, selection, {
                autoFix, engine: config.engine, model: config.model,
              }, true);
              if (stale || !aliveRef.current || activePrUrlRef.current !== prUrl) return;
              applyEnvelope(data, prUrl);
              setLoaded(true);
              lastAutoProbeAt = Date.now();
            } catch (err) {
              if (!stale && aliveRef.current) {
                setError(dockErrorText(err));
                setLoaded(true);
              }
            } finally {
              if (!stale && aliveRef.current) setBusy(false);
            }
          })();
          const onWindowFocus = async () => {
            const data = await probeForNewHead(false);
            if (data && !stale && aliveRef.current && activePrUrlRef.current === prUrl) {
              applyEnvelope(data, prUrl);
              setLoaded(true);
            }
          };
          window.addEventListener('focus', onWindowFocus);
          const timer = setInterval(poll, 1500);
          return () => {
            stale = true;
            clearInterval(timer);
            window.removeEventListener('focus', onWindowFocus);
            if (autoProbeRef.current === probeForNewHead) autoProbeRef.current = null;
          };
        }, [prUrl, sessionId]);

        // Local mode polls only while a local review job is running. It never
        // calls the PR auto/probe/discussion endpoints.
        useEffect(() => {
          if (!isLocal) return undefined;
          const localStatus = snapshot && snapshot.status;
          if (localStatus !== 'running') return undefined;
          const timer = setInterval(() => {
            if (pollingRef.current) return;
            pollingRef.current = true;
            fetchLocalState(true).finally(() => { pollingRef.current = false; });
          }, 1500);
          return () => clearInterval(timer);
        }, [isLocal, snapshot && snapshot.status, fetchLocalState]);

        useEffect(() => {
          if (isLocal && confirmMerge && snapshot && snapshot.status !== 'awaiting_merge') setConfirmMerge(false);
        }, [isLocal, confirmMerge, snapshot && snapshot.status]);

        const startReview = async () => {
          if (busy) return;
          if (!isLocal && !prUrl) return;
          setBusy(true);
          setError('');
          setActionNotice('');
          try {
            if (isLocal) {
              const context = getRepoContext();
              if (!sessionId || !effectiveRepoPath || switchingRef.current || !context) return;
              const config = await reviewConfigApi({});
              if (getRepoContext() !== context || !aliveRef.current) return;
              const selection = await resolveModelSelection(sessionId);
              if (getRepoContext() !== context || !aliveRef.current) return;
              const result = await reviewApi('start', Object.assign({
                repoPath: effectiveRepoPath,
              },
              config.engine ? { engine: config.engine } : {},
              typeof config.model === 'string' && config.model.trim() ? { model: config.model.trim() } : {},
              Number(config.maxRounds) > 0 ? { maxRounds: config.maxRounds } : {},
              selection ? { modelSelection: selection } : {},
              config.autoFix !== undefined ? { autoFix: config.autoFix === true } : {}));
              if (getRepoContext() !== context || !aliveRef.current) return;
              setConfirmMerge(false);
              if (result) applySnapshot(result);
              return;
            }
            const config = await reviewConfigApi({});
            const selection = await resolveModelSelection(sessionId);
            let autoFix = false;
            try { autoFix = window.localStorage.getItem('codex-review:prAutoFix') === '1'; } catch { /* opt-in only */ }
            const result = await prApi('start', prUrl, selection, {
              autoFix, engine: config.engine, model: config.model,
            });
            if (!aliveRef.current) return;
            applySnapshot(result);
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setBusy(false);
          }
        };

        const refreshState = async () => {
          if (refreshing) return;
          if (isLocal) {
            if (!effectiveRepoPath || busy || actionBusy) return;
            setRefreshing(true);
            try {
              await fetchLocalState(false);
            } finally {
              if (aliveRef.current) setRefreshing(false);
            }
            return;
          }
          if (!prUrl) return;
          const requestUrl = prUrl;
          setRefreshing(true);
          setError('');
          try {
            let result = autoProbeRef.current ? await autoProbeRef.current(true) : null;
            if (!result) result = await prApi('state', requestUrl, undefined, undefined, true);
            if (!aliveRef.current || activePrUrlRef.current !== requestUrl) return;
            applyEnvelope(result, requestUrl);
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setRefreshing(false);
          }
        };

        const controlLocalReview = async (action) => {
          if (!isLocal || busy || actionBusy || !effectiveRepoPath) return;
          const context = getRepoContext();
          if (!context) return;
          setActionBusy(action);
          setError('');
          setActionNotice('');
          try {
            const extra = action === 'merge' ? { confirmed: true } : {};
            const result = await reviewApi(action, Object.assign({ repoPath: effectiveRepoPath }, extra));
            if (!aliveRef.current || getRepoContext() !== context) return;
            if (result) applySnapshot(result);
            if (action === 'merge') {
              setConfirmMerge(false);
              setActionNotice('已合并到目标分支。');
            } else if (action === 'skip') {
              setConfirmMerge(false);
              setActionNotice('已跳过本次合并，审查结果已保留。');
            }
          } catch (err) {
            if (aliveRef.current && getRepoContext() === context) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const controlReview = async (action) => {
          if (!prUrl || busy || actionBusy) return;
          if (action === 'cancel') {
            let confirmed = true;
            try {
              if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                confirmed = window.confirm('终止本次审查？\n\n将立即停止当前修复进程；已推送的修复和审查记录会保留，尚未完成的本轮改动不会保留，之后不会自动继续。');
              }
            } catch { confirmed = true; }
            if (!confirmed) return;
          }
          setActionBusy(action);
          setError('');
          setActionNotice('');
          try {
            const result = await prApi(action, prUrl);
            if (!aliveRef.current) return;
            applySnapshot(result);
            if (action === FIX_BLOCKING_ACTION) {
              setActionNotice('修复请求已提交，模型正在处理；可切到「轮次与日志」查看进度。');
            }
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const controlFixAdvisory = async ({ no: issueNo, jobId, issueId }) => {
          if (!prUrl || busy || actionBusy) return;
          setPendingFix(null);
          setActionBusy(`fix-advisory:${issueNo}`);
          setError('');
          try {
            const result = await prApi('fix-advisory', prUrl, undefined, { issueNo, jobId, issueId });
            if (!aliveRef.current) return;
            applySnapshot(result);
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const controlFixAllAdvisories = async ({ jobId, issueIds }) => {
          if (!prUrl || busy || actionBusy) return;
          setPendingFix(null);
          setActionBusy('fix-all-advisories');
          setError('');
          try {
            const result = await prApi('fix-all-advisories', prUrl, undefined, { jobId, issueIds });
            if (!aliveRef.current) return;
            applySnapshot(result);
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const loadDiscussions = async () => {
          if (!prUrl || discussionBusy) return;
          setDiscussionCategoryChoice('before');
          const requestUrl = prUrl;
          setDiscussionBusy(true);
          setError('');
          setDiscussionNotice('');
          try {
            const data = await prApiData('discussions', { url: requestUrl });
            if (!aliveRef.current || activePrUrlRef.current !== requestUrl) return;
            const nextDiscussion = (data && data.discussion) || null;
            syncDiscussionState(nextDiscussion);
            setDiscussionSelected({});
            setDiscussionNotice((data && data.discussion && data.discussion.message) || '');
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setDiscussionBusy(false);
          }
        };

        const toggleDiscussion = (threadId) => {
          setDiscussionSelected((prev) => {
            const next = Object.assign({}, prev);
            if (next[threadId]) delete next[threadId];
            else next[threadId] = true;
            return next;
          });
        };

        const controlFixDiscussions = async (threadIds) => {
          if (!prUrl || discussionBusy || busy || actionBusy) return;
          if (!Array.isArray(threadIds) || !threadIds.length) return;
          const requestUrl = prUrl;
          setDiscussionBusy(true);
          setError('');
          setDiscussionNotice('');
          try {
            const data = await prApiData('fix-discussions', { url: requestUrl, threadIds });
            if (!aliveRef.current || activePrUrlRef.current !== requestUrl) return;
            syncDiscussionState((data && data.discussion) || null);
            setDiscussionCategoryChoice(null);
            setDiscussionSelected({});
            setDiscussionNotice((data && data.discussion && data.discussion.message) || '讨论修复已开始。');
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setDiscussionBusy(false);
          }
        };

        const controlUpdateBranch = async ({ method, headSha }) => {
          if (!prUrl || busy || actionBusy) return;
          setPendingUpdateBranch(null);
          if (!headSha) {
            setError('当前快照缺少 head SHA，请点击「刷新状态」后再试。');
            return;
          }
          setActionBusy('update-branch');
          setError('');
          setActionNotice('');
          try {
            const result = await prApi('update-branch', prUrl, undefined, { method, headSha });
            if (!aliveRef.current) return;
            applySnapshot(result);
            setActionNotice(result
              ? '分支已更新，请点击「重新审查」基于最新提交审查。'
              : '分支更新请求已提交，请点击「刷新状态」获取最新快照后再重新审查。');
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const controlResolveConflict = async ({ headSha }) => {
          if (!prUrl || busy || actionBusy) return;
          setPendingResolveConflict(null);
          if (!headSha) {
            setError('当前快照缺少 head SHA，请点击「刷新状态」后再试。');
            return;
          }
          setActionBusy('resolve-conflict');
          setError('');
          setActionNotice('');
          try {
            const result = await prApi('resolve-conflict', prUrl, undefined, { headSha });
            if (!aliveRef.current) return;
            applySnapshot(result);
            setActionNotice('已开始本地合并 base 并解决冲突，完成后会自动推送并复审；可在「轮次与日志」查看进度。');
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const controlCheckFix = async (action) => {
          if (!prUrl || busy || actionBusy) return;
          if (action === 'stop') {
            let confirmed = true;
            try {
              if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
                confirmed = window.confirm('终止检查修复？\n\n将停止本地修复任务，不再等待检查结果或自动继续。已推送的提交不会回滚，远端 CI 可能仍会完成；本轮尚未推送的改动会被丢弃。');
              }
            } catch { confirmed = true; }
            if (!confirmed) return;
          }
          setActionBusy(`auto-${action}`);
          setError('');
          try {
            const result = await prApi(`auto-${action}`, prUrl);
            if (!aliveRef.current) return;
            applyCheckFixSnapshot(result);
          } catch (err) {
            if (aliveRef.current) setError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setActionBusy('');
          }
        };

        const saveReviewConfig = async (next) => {
          if (configSaving) return;
          setConfigSaving(true);
          setConfigError('');
          setConfigNotice('');
          try {
            const saved = await reviewConfigApi(next);
            if (!aliveRef.current) return;
            setReviewConfig(saved);
            setConfigNotice(`审查设置已保存：自动修复最多 ${saved.maxRounds} 轮，下次审查即生效。`);
          } catch (err) {
            if (aliveRef.current) setConfigError(dockErrorText(err));
          } finally {
            if (aliveRef.current) setConfigSaving(false);
          }
        };

        const status = snapshot && snapshot.status;
        const running = status === 'running';
        const meta = STATUS_META[status] || null;
        const pr = (snapshot && snapshot.pr) || {};
        const findings = snapshot && Array.isArray(snapshot.findings) ? snapshot.findings : [];
        const blocking = snapshot && Array.isArray(snapshot.blockingFindings) ? snapshot.blockingFindings : [];
        // Local snapshots predate the PR ledger shape: derive one review round
        // and commit-backed fix entries so the shared dock never shows a
        // misleading "0 轮审查 · 0 轮修复" after a local review completes.
        const derivedRounds = isLocal && snapshot && !Array.isArray(snapshot.reviewRounds) && Number(snapshot.round) > 0
          ? [{
              round: Math.max(0, Number(snapshot.round) - 1),
              findings,
              summary: snapshot.summary || '',
              at: snapshot.updatedAt,
              headSha: snapshot.startHead || snapshot.commit || '',
            }]
          : [];
        const rounds = snapshot && Array.isArray(snapshot.reviewRounds) ? snapshot.reviewRounds : derivedRounds;
        const checkFix = snapshot && snapshot.checkFix && typeof snapshot.checkFix === 'object' ? snapshot.checkFix : null;
        const reviewLogs = snapshot && Array.isArray(snapshot.logs) ? snapshot.logs : [];
        const fixLogs = checkFix && Array.isArray(checkFix.logs) ? checkFix.logs : [];
        const logs = reviewLogs.concat(fixLogs).sort((a, b) => String(a).localeCompare(String(b), 'zh-CN'));
        const doneStatus = ['clean', 'awaiting_merge', 'merged', 'merged_local'].includes(status);
        const badStatus = ['issues_found', 'max_rounds', 'blocked', 'push_failed'].includes(status);
        const stoppedStatus = ['cancelled', 'interrupted'].includes(status);
        const pausedStatus = status === 'paused';
        const resumableStatus = pausedStatus || status === 'interrupted';
        const pausing = running && Boolean(snapshot && snapshot.pausing);
        const derivedFixRounds = isLocal && snapshot && !Array.isArray(snapshot.fixRounds) && Array.isArray(snapshot.commits)
          ? snapshot.commits.map((commit, index) => {
              const rawRound = commit && commit.round !== undefined && commit.round !== null ? Number(commit.round) : NaN;
              return Object.assign({
                round: Number.isFinite(rawRound) ? rawRound : index,
                status: snapshot.pushed === true ? 'pushed' : 'done',
                pushed: snapshot.pushed === true,
                commitSha: commit && commit.sha ? commit.sha : '',
                message: commit && commit.message ? commit.message : '',
              });
            })
          : [];
        const fixRounds = snapshot && Array.isArray(snapshot.fixRounds) ? snapshot.fixRounds : derivedFixRounds;
        const pushedFixCount = fixRounds.filter((item) => item && item.pushed === true).length;
        const label = dockPrLabel(snapshot, prUrl);
        const localTarget = (snapshot && (snapshot.mergeTarget || snapshot.targetBranch)) || 'main';

        let badge = { tone: 'gray', label: '尚未审查', dot: DOCK_C.dim };
        if (snapshot) {
          if (running && pausing) {
            badge = { tone: 'amber', label: '正在暂停…', dot: DOCK_C.amber };
          } else if (running) {
            const fixing = DOCK_FIX_PHASES.includes(snapshot.phase);
            const roundText = snapshot.round ? ` · 第 ${snapshot.round} 轮` : '';
            badge = snapshot.retryingPush === true
              ? { tone: 'blue', label: '重新推送中', dot: DOCK_C.accent }
              : fixing
                ? { tone: 'blue', label: `修复中${roundText}`, dot: DOCK_C.accent }
                : { tone: 'blue', label: `审查中${roundText}`, dot: DOCK_C.accent };
          } else if (doneStatus) {
            const text = status === 'clean' ? '审查通过'
              : status === 'awaiting_merge' ? '等待确认合并'
                : status === 'merged' ? '已合并' : '已本地合并';
            badge = { tone: 'green', label: text, dot: DOCK_C.green };
          } else if (badStatus) {
            const count = blocking.length || (status === 'issues_found' ? findings.length : 0);
            if (count > 0 && (status === 'issues_found' || status === 'max_rounds' || status === 'blocked')) {
              badge = { tone: 'amber', label: `待修复 ${count} 项`, dot: DOCK_C.amber };
            } else {
              badge = { tone: 'red', label: meta ? meta.label : '审查未通过', dot: DOCK_C.red };
            }
          } else if (pausedStatus || status === 'interrupted') {
            const count = blocking.length || findings.length;
            if (pausedStatus) {
              const roundText = snapshot.round
                ? ` · 第 ${snapshot.round} 轮`
                : count > 0 ? ` · 待修复 ${count} 项` : '';
              badge = { tone: 'amber', label: `已暂停${roundText}`, dot: DOCK_C.amber };
            } else {
              badge = { tone: 'amber', label: count > 0 ? `已中断 · 待修复 ${count} 项` : '已中断', dot: DOCK_C.amber };
            }
          } else if (stoppedStatus) {
            badge = { tone: 'gray', label: meta ? meta.label : '已停止', dot: DOCK_C.muted };
          } else if (meta) {
            badge = { tone: 'gray', label: meta.label, dot: meta.color };
          }
        }
        const badgeStyle = DOCK_BADGE[badge.tone] || DOCK_BADGE.gray;

        const stepNames = ['等待', '检查中', '修复中', '完成'];
        let curStep = 0;
        if (snapshot) {
          if (running) {
            if (DOCK_FIX_PHASES.includes(snapshot.phase)) curStep = 2;
            else if (snapshot.phase === 'done') curStep = 3;
            else curStep = 1;
          } else {
            curStep = -1;
          }
        }
        const stepStates = stepNames.map((name, index) => {
          if (doneStatus) return 'done';
          if (running) return index < curStep ? 'done' : index === curStep ? 'cur' : 'idle';
          if (!snapshot) return index === 0 ? 'cur' : 'idle';
          if (resumableStatus) {
            if (index === 0) return 'done';
            if (index === 3) return 'idle';
            if (index === 1) return rounds.length > 0 ? 'done' : 'paused';
            if (rounds.length === 0) return 'idle';
            if (snapshot.autoFix === false) return 'done';
            return 'paused';
          }
          // 非成功终态绝不能把未完成的步骤标成绿色：达到轮次上限、中止、
          // 推送失败、取消等只把真正完成的审查步骤标 done，修复步骤明确标红/
          // 警示，完成步骤保持未完成。
          if (badStatus) {
            if (index < 2) return rounds.length > 0 ? 'done' : 'idle';
            if (index === 2) return snapshot.autoFix === false ? 'warn' : 'failed';
            return 'idle';
          }
          if (stoppedStatus) {
            if (index < 2) return rounds.length > 0 ? 'done' : 'idle';
            if (index === 2) return fixRounds.length > 0 ? 'paused' : 'idle';
            return 'idle';
          }
          if (index < 2) return rounds.length > 0 ? 'done' : 'idle';
          return 'idle';
        });

        // The ledger is the source of truth for issue status; reviewRounds keeps each round's
        // original findings and fixRounds keeps every fix attempt, so the timeline is rebuilt
        // from both instead of only rendering the latest findings.
        const ledgerIssues = snapshot && Array.isArray(snapshot.issues) ? snapshot.issues : [];
        // 最新一轮仍报告、且可手动定向修复的非阻塞建议（与服务端 manualAdvisoryCandidates 对齐）。
        const latestAdvisoryRound = ledgerIssues.reduce((max, item) => Math.max(max, Number(item?.lastReportedRound) || 0), 0);
        const fixableAdvisories = status === 'clean'
          ? ledgerIssues
            .filter((item) => item && item.status === 'advisory' && latestAdvisoryRound > 0
              && (Number(item.lastReportedRound) || 0) === latestAdvisoryRound)
            .sort((a, b) => (Number(a.no) || 0) - (Number(b.no) || 0))
          : [];
        const hasLedger = Boolean(snapshot && Array.isArray(snapshot.issues));
        const ledgerSummary = snapshot && snapshot.ledgerSummary && typeof snapshot.ledgerSummary === 'object' ? snapshot.ledgerSummary : null;
        const reviewEntries = rounds.map((round, index) => ({
          ...(round && typeof round === 'object' ? round : {}),
          displayRound: Number.isFinite(Number(round && round.round)) ? Number(round.round) + 1 : index + 1,
        }));
        const fixEntries = fixRounds.map((fix) => ({ ...(fix && typeof fix === 'object' ? fix : {}), round: Number(fix && fix.round) || 0 }));
        const timelineMax = Math.max(0, ...reviewEntries.map((item) => item.displayRound), ...fixEntries.map((item) => item.round));
        const timelineChronological = [];
        for (let n = 1; n <= timelineMax; n += 1) {
          reviewEntries.filter((item) => item.displayRound === n).forEach((item) => timelineChronological.push({ kind: 'review', key: `review:${n}`, round: n, data: item }));
          fixEntries.filter((item) => item.round === n).forEach((item) => timelineChronological.push({ kind: 'fix', key: `fix:${n}`, round: n, data: item }));
        }
        // Same-round manual/advisory fixes can produce several entries with the
        // same round number; keep every fix timeline key unique for React.
        timelineChronological.forEach((entry, index) => {
          if (entry.kind === 'fix') {
            const identity = entry.data && (entry.data.commitSha || entry.data.id) ? (entry.data.commitSha || entry.data.id) : 'fix';
            entry.key = `fix:${entry.round}:${index}:${identity}`;
          }
        });
        const timeline = dockOrderTimeline(timelineChronological, timelineOrder);
        let summaryChips = ledgerSummary && Array.isArray(ledgerSummary.chips) ? ledgerSummary.chips : null;
        let summaryNote = ledgerSummary && ledgerSummary.note ? String(ledgerSummary.note) : '';
        if (!summaryChips) {
          const counts = {};
          if (ledgerIssues.length > 0) {
            ledgerIssues.forEach((issue) => { counts[issue.status] = (counts[issue.status] || 0) + 1; });
          } else {
            findings.forEach((item) => {
              const st = doneStatus ? 'resolved' : (dockFindingIsBlocking(item) ? 'open' : 'advisory');
              counts[st] = (counts[st] || 0) + 1;
            });
          }
          summaryChips = DOCK_ISSUE_STATUS_ORDER.filter((st) => counts[st] > 0).map((st) => ({
            status: st, label: DOCK_ISSUE_STATUS[st].label, count: counts[st],
          }));
          if (!summaryNote) {
            const advisory = counts.advisory || 0;
            const noFixIssues = ledgerIssues.filter((issue) => issue && issue.lastFixMode === 'no_fix_needed');
            if (doneStatus) summaryNote = noFixIssues.length > 0
              ? `阻塞问题均已解决（其中 ${noFixIssues.length} 项经模型确认无需修改）${advisory ? `，剩 ${advisory} 条非阻塞建议` : ''}。`
              : `阻塞问题均已解决${advisory ? `，剩 ${advisory} 条非阻塞建议` : ''}。`;
            else if (status === 'issues_found') {
              const openBlocking = (counts.open || 0) + (counts.still_open || 0);
              summaryNote = snapshot && snapshot.autoFix === true && snapshot.readOnly !== true && !isLocal
                ? `发现 ${openBlocking} 个阻塞问题，可点击「修复问题」沿用本轮结论一次处理全部阻塞问题。`
                : (isLocal && snapshot && snapshot.autoFix === true
                  ? `发现 ${openBlocking} 个阻塞问题，已开启自动修复。`
                  : `发现 ${openBlocking} 个阻塞问题，未开启自动修复。`);
            }
            else if (running) summaryNote = '审查进行中…';
            else if (!loaded) summaryNote = '';
            else summaryNote = `共 ${ledgerIssues.length || findings.length} 个问题。`;
          }
        }
        const pendingCount = hasLedger
          ? ledgerIssues.filter((issue) => !['resolved', 'advisory'].includes(issue.status)).length
          : (doneStatus ? 0 : findings.filter(dockFindingIsBlocking).length);
        let emptyText = '';
        if (!loaded) emptyText = busy ? '正在开始审查…' : '正在加载审查状态…';
        else if (!snapshot) emptyText = busy ? '正在开始审查…' : (isLocal ? '尚未审查，点击「开始审查」开始。' : '尚未审查，点击「重新审查」开始。');
        else if (doneStatus) emptyText = '未发现阻塞问题。';
        else if (running) emptyText = '正在检查，暂无待修复问题。';
        else if (pausedStatus) emptyText = '审查已暂停，暂无待修复问题。';
        else if (status === 'interrupted') emptyText = '审查已中断，暂无待修复问题。';
        else if (stoppedStatus) emptyText = '审查未完成，暂无待修复问题。';
        else emptyText = '暂无待修复问题。';

        // 共享卡片样式。必须在渲染函数（renderReviewCard / renderFixCard / ledgerBlock）
        // 首次读取它之前初始化，否则组件会在渲染时触发 TDZ ReferenceError。
        const blockStyle = {
          background: DOCK_C.panel, border: `1px solid ${DOCK_C.line}`,
          borderRadius: 8, padding: 12, marginBottom: 12,
        };

        const renderIssueRow = (finding, index, fallbackStatus) => {
          const item = finding && typeof finding === 'object' ? finding : {};
          const statusKey = item.status && DOCK_ISSUE_STATUS[item.status]
            ? item.status
            : (fallbackStatus || (dockFindingIsBlocking(item) ? 'open' : 'advisory'));
          const meta = DOCK_ISSUE_STATUS[statusKey] || DOCK_ISSUE_STATUS.open;
          const no = item.no !== undefined && item.no !== null && item.no !== '' ? item.no : index + 1;
          let defaultNote = '尚未解决';
          if (statusKey === 'resolved') defaultNote = fallbackStatus ? '审查已通过，后续未再报告' : '后续复审未再报告';
          else if (statusKey === 'advisory') defaultNote = '非阻塞建议 · 不自动修复';
          else if (fallbackStatus) defaultNote = '历史记录，未经过复审确认';
          const note = item.note ? String(item.note) : defaultNote;
          const noteColor = meta.tone === 'green' ? DOCK_C.greenText
            : meta.tone === 'red' ? DOCK_C.redText
              : meta.tone === 'amber' ? DOCK_C.amberText : DOCK_C.muted;
          const resolved = statusKey === 'resolved';
          const canManualFix = snapshot?.readOnly !== true && item.canFix === true && statusKey === 'advisory' && !isLocal;
          const manualFixDisabled = busy || Boolean(actionBusy) || running
            || (snapshot && (snapshot.commenting === true || snapshot.commentStatus === 'pending'));
          const manualFixLabel = item.fixLabel ? String(item.fixLabel) : '修复此建议';
          return h('div', {
            key: item.id || `issue-${no}-${index}`,
            'data-codex-review-issue': String(no),
            'data-issue-status': statusKey,
            'data-codex-review-issue-stale': statusKey === 'stale' ? 'true' : 'false',
            style: { padding: index > 0 ? '7px 0 0' : '0', marginTop: index > 0 ? 7 : 0, borderTop: index > 0 ? `1px solid ${DOCK_C.lineSoft}` : 'none' },
          },
            h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 6 } },
              h('span', {
                style: {
                  flex: 'none', fontFamily: DOCK_MONO, fontWeight: 700, fontSize: 11.5, lineHeight: 1.6,
                  color: resolved ? DOCK_C.greenText : DOCK_C.blueText,
                },
              }, `#${no}`),
              h('span', {
                style: {
                  flex: '1 1 auto', minWidth: 0, fontSize: 11.5, lineHeight: 1.6, wordBreak: 'break-word',
                  color: resolved ? DOCK_C.muted : DOCK_C.text, fontWeight: 550,
                },
              }, item.title ? String(item.title) : '未命名问题')
            ),
            h('div', { style: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginTop: 4 } },
              dockTag(dockSeverityLabel(item.severity), 'gray'),
              dockStatusPill(meta.tone, `${meta.icon} ${meta.label}`),
              item.file ? dockTag(`${item.file}${item.line ? ':' + item.line : ''}`, 'gray', true) : null
            ),
            note ? h('div', { style: { marginTop: 3, fontSize: 10.5, lineHeight: 1.55, color: noteColor, wordBreak: 'break-word' } }, note) : null,
            item.description ? h('details', { style: { marginTop: 4, fontSize: 11, color: DOCK_C.muted } },
              h('summary', { style: { cursor: 'pointer' }, 'aria-label': `问题 #${no} 详情` }, '问题详情'),
              h('div', { style: { marginTop: 3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, String(item.description))
            ) : null,
            canManualFix ? h('div', { style: { marginTop: 6, display: 'flex', alignItems: 'center', gap: 6 } },
              h('button', {
                type: 'button',
                'data-codex-review-fix-advisory': String(no),
                disabled: manualFixDisabled,
                title: manualFixDisabled ? '当前审查仍在进行，完成后才能发起手动修复' : '仅修复这一条非阻塞建议',
                onClick: () => setPendingFix({
                  no, jobId: snapshot.jobId, issueId: item.id,
                  title: item.title ? String(item.title) : '未命名建议',
                }),
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 9px', borderRadius: 6,
                  border: `1px solid ${manualFixDisabled ? DOCK_C.line : dockTint(DOCK_C.blue, 45, DOCK_C.line)}`,
                  background: manualFixDisabled ? DOCK_C.button : dockTint(DOCK_C.blue, 10, DOCK_C.panel),
                  color: manualFixDisabled ? DOCK_C.dim : DOCK_C.blueText,
                  fontSize: 10.5, fontWeight: 650, lineHeight: 1.5, fontFamily: 'inherit',
                  cursor: manualFixDisabled ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap',
                },
              }, actionBusy === `fix-advisory:${no}` ? '正在开始…' : `✎ ${manualFixLabel}`)
            ) : null
          );
        };

        const renderReviewCard = (entry) => {
          const key = `review:${entry.round}`;
          const collapsed = collapsedRounds[key] === true;
          const roundData = entry.data || {};
          const list = Array.isArray(roundData.findings) ? roundData.findings.slice() : [];
          list.sort((a, b) => dockSeverityRank(a && a.severity) - dockSeverityRank(b && b.severity)
            || (Number(a && a.no) || 0) - (Number(b && b.no) || 0));
          const blockingCount = list.filter(dockFindingIsBlocking).length;
          const advisoryCount = list.length - blockingCount;
          let pillTone = 'green';
          let pillText = '未发现问题';
          if (entry.round > 1) {
            if (blockingCount > 0) { pillTone = 'red'; pillText = `仍有 ${blockingCount} 个阻塞问题`; }
            else if (roundData.diffTruncated) { pillTone = 'red'; pillText = '差异已截断，复审未完成'; }
            else { pillTone = 'green'; pillText = '复审通过'; }
          } else if (list.length > 0) {
            pillTone = 'red';
            pillText = `发现 ${list.length} 个问题`;
          }
          const sha = dockShortSha(roundData.headSha);
          const clock = dockClock(roundData.at);
          const metaParts = [sha ? `提交 ${sha}` : '', clock, `${blockingCount} 项阻塞`, `${advisoryCount} 条建议`].filter(Boolean);
          const resolvedHere = ledgerIssues.filter((issue) => Number(issue.resolvedByRound) === entry.round);
          const noFixHere = ledgerIssues.filter((issue) => issue && issue.lastFixMode === 'no_fix_needed'
            && Number(issue.resolvedByRound) === entry.round);
          const stillHere = ledgerIssues.filter((issue) => issue.status === 'still_open' && Number(issue.lastReportedRound) === entry.round);
          return h('div', {
            key,
            'data-codex-review-card': 'review',
            'data-round': String(entry.round),
            'data-collapsed': collapsed ? 'true' : 'false',
            style: Object.assign({}, blockStyle, { padding: '10px 12px', marginBottom: 10 }),
          },
            h('button', {
              type: 'button',
              'aria-expanded': !collapsed,
              'data-codex-review-toggle': key,
              onClick: () => setCollapsedRounds((prev) => ({ ...prev, [key]: !prev[key] })),
              style: {
                display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: 0, margin: 0,
                border: 'none', background: 'transparent', color: 'inherit', font: 'inherit',
                textAlign: 'left', cursor: 'pointer',
              },
            },
              h('span', {
                style: {
                  flex: 'none', padding: '1px 6px', borderRadius: 5, fontSize: 10.5, fontWeight: 650, lineHeight: 1.6,
                  background: DOCK_BADGE.blue.bg, color: DOCK_BADGE.blue.fg, whiteSpace: 'nowrap',
                },
              }, `第 ${entry.round} 轮`),
              h('span', { style: { fontSize: 12, fontWeight: 650, color: DOCK_C.text, whiteSpace: 'nowrap' } }, '代码审查'),
              h('span', { style: { marginLeft: 'auto', display: 'inline-flex', minWidth: 0 } }, dockStatusPill(pillTone, pillText)),
              h('span', { 'aria-hidden': 'true', style: { flex: 'none', color: DOCK_C.dim, fontSize: 10, marginLeft: 2 } }, collapsed ? '▸' : '▾')
            ),
            collapsed ? null : h('div', null,
              h('div', { style: { marginTop: 5, marginBottom: 8, fontSize: 10.5, color: DOCK_C.dim, lineHeight: 1.6, wordBreak: 'break-word' } }, metaParts.join(' · ')),
              list.length === 0
                ? h('div', { style: { fontSize: 11.5, color: DOCK_C.muted, padding: '2px 0 1px' } }, '本轮未发现任何问题')
                : h('div', null, list.map((item, index) => renderIssueRow(item, index, item && item.status ? undefined : 'open'))),
              resolvedHere.length > 0 ? h('div', {
                style: { marginTop: 8, paddingTop: 7, borderTop: `1px solid ${DOCK_C.lineSoft}`, fontSize: 10.5, lineHeight: 1.6, color: DOCK_C.greenText, wordBreak: 'break-word' },
              }, `✓ 复审已解决 ${resolvedHere.length} 项：${resolvedHere.map((issue) => `#${issue.no}`).join('、')}；后续复审未再报告`) : null,
              noFixHere.length > 0 ? h('div', {
                'data-codex-review-no-fix-needed': 'true',
                style: { marginTop: 6, paddingTop: 6, borderTop: `1px solid ${DOCK_C.lineSoft}`, fontSize: 10.5, lineHeight: 1.6, color: DOCK_C.greenText, wordBreak: 'break-word' },
              }, noFixHere.map((issue) => `✓ #${issue.no} 已确认无需修改：${String(issue.noFixReason || issue.note || '当前文件中已解决，属误报')}`).join('；')) : null,
              stillHere.length > 0 ? h('div', {
                style: { marginTop: 6, fontSize: 10.5, lineHeight: 1.6, color: DOCK_C.redText, wordBreak: 'break-word' },
              }, `✕ 仍有 ${stillHere.length} 个阻塞问题未解决：${stillHere.map((issue) => `#${issue.no}`).join('、')}`) : null
            )
          );
        };

        const renderFixCard = (entry) => {
          const fix = entry.data || {};
          const rawOutcome = fix.status || (fix.pushed === true ? 'pushed' : 'running');
          let outcome = rawOutcome;
          if (outcome === 'running' && status === 'paused') outcome = 'paused';
          else if (outcome === 'running' && status === 'interrupted') outcome = 'interrupted';
          else if (outcome === 'running' && status === 'cancelled') outcome = 'cancelled';
          const manualFix = fix.mode === 'manual_advisory';
          const lastFixRound = fixRounds.length ? fixRounds[fixRounds.length - 1] : null;
          const retryingThisFix = outcome === 'push_failed' && status === 'running'
            && snapshot && snapshot.retryingPush === true && lastFixRound
            && Number(fix.round) === Number(lastFixRound.round);
          const failedOutcome = outcome === 'failed' || outcome === 'fix_failed';
          const noFixOutcome = outcome === 'no_fix_needed';
          const failedRaw = failedOutcome ? String(fix.error || '').trim() : '';
          const failedTimedOut = failedRaw.includes('超时');
          const failedNoChange = !failedRaw || /未产生任何文件改动|没有产生可用的文件改动|未产生可提交的改动/.test(failedRaw);
          const failedThisFix = failedOutcome && !manualFix && status === 'blocked' && lastFixRound
            && Number(fix.round) === Number(lastFixRound.round) && lastFixRound.pushed !== true;
          let tone = 'blue';
          let label = '修复中';
          if (retryingThisFix) { tone = 'blue'; label = '重新推送中'; }
          else if (noFixOutcome) { tone = 'green'; label = '已确认无需修改'; }
          else if (fix.pushed === true || outcome === 'pushed') { tone = 'green'; label = '已推送'; }
          else if (isLocal && outcome === 'done') { tone = 'green'; label = '已提交'; }
          else if (outcome === 'push_failed') { tone = 'red'; label = '推送失败'; }
          else if (outcome === 'failed' || outcome === 'fix_failed') { tone = 'red'; label = '失败'; }
          else if (outcome === 'paused') { tone = 'amber'; label = '已暂停'; }
          else if (outcome === 'interrupted') { tone = 'amber'; label = '已中断'; }
          else if (outcome === 'cancelled') { tone = 'gray'; label = '已取消'; }
          else if (outcome !== 'running') { tone = 'gray'; label = '未完成'; }
          const fixIssueNos = Array.isArray(fix.issueNos) && fix.issueNos.length > 0
            ? fix.issueNos
            : (Array.isArray(fix.issueIds)
              ? fix.issueIds.map((id) => {
                const issue = ledgerIssues.find((candidate) => candidate && candidate.id === id);
                return issue ? issue.no : null;
              }).filter((no) => no !== null && no !== undefined)
              : []);
          const nosText = fixIssueNos.length > 0 ? fixIssueNos.map((no) => `#${no}`).join('、') : '';
          const noFixEvidence = noFixOutcome && fixIssueNos.length > 0
            ? String((ledgerIssues.find((issue) => issue && Number(issue.no) === Number(fixIssueNos[0])) || {}).noFixReason || '')
            : '';
          let fact = '本轮修复尚未完成';
          if (isLocal) {
            if (fix.commitSha) fact = `已生成修复提交 ${dockShortSha(fix.commitSha)}${fix.pushed === true ? '（已推送）' : '（本地提交）'}`;
            else if (outcome === 'running') fact = '正在修复阻塞问题';
            else fact = '本地修复记录';
          } else if (manualFix) {
            if (fix.pushed === true || outcome === 'pushed') fact = `已修复建议 ${nosText} 并推送到 PR 分支，等待复审确认`;
            else if (outcome === 'push_failed') fact = `建议 ${nosText} 的修复已提交到本地，但未能推送`;
            else if (failedOutcome) fact = failedTimedOut
              ? `本轮手动修复超时，尚未提交或推送；建议 ${nosText} 仍待修复`
              : (failedNoChange ? `本轮手动修复未产生可提交的改动，建议 ${nosText} 仍待修复` : `本轮手动修复失败，尚未提交或推送；建议 ${nosText} 仍待修复`);
            else if (outcome === 'paused' || outcome === 'interrupted') fact = `建议 ${nosText} 的手动修复已暂停，尚未推送`;
            else if (outcome === 'cancelled') fact = `建议 ${nosText} 的手动修复已取消，尚未推送`;
            else if (outcome === 'running') fact = `正在定向修复建议 ${nosText}`;
          } else if (fix.pushed === true || outcome === 'pushed') fact = nosText ? `已修复阻塞问题 ${nosText}，并推送到 PR 分支` : '已修复阻塞问题并推送到 PR 分支';
          else if (noFixOutcome) fact = nosText
            ? `已确认阻塞问题 ${nosText} 在当前代码中已解决，无需修改${noFixEvidence ? `：${noFixEvidence}` : ''}`
            : '已确认问题在当前代码中已解决，无需修改';
          else if (outcome === 'push_failed') fact = nosText ? `阻塞问题 ${nosText} 的修复已提交到本地，但未能推送` : '修复已提交到本地，但未能推送';
          else if (failedOutcome) fact = failedTimedOut
            ? '本轮修复超时，尚未提交或推送'
            : (failedNoChange ? '本轮修复未产生可提交的改动' : '本轮修复失败，尚未提交或推送');
          else if (outcome === 'paused' || outcome === 'interrupted') fact = nosText ? `阻塞问题 ${nosText} 的修复已暂停，尚未推送` : '修复已暂停，尚未推送';
          else if (outcome === 'cancelled') fact = '本轮修复已取消，尚未推送';
          else if (outcome === 'running') fact = nosText ? `正在修复阻塞问题 ${nosText}` : '正在修复阻塞问题';
          if (retryingThisFix) fact = nosText ? `正在重新推送阻塞问题 ${nosText} 的修复提交到 PR 分支…` : '正在重新推送修复提交到 PR 分支…';
          const tags = [];
          if (fix.engine === 'dsh' && !manualFix) tags.push(dockTag('DSH 模型修复', 'blue'));
          if (fix.commitSha) tags.push(dockTag(`提交 ${dockShortSha(fix.commitSha)}`, 'gray', true));
          if (fix.testOk === true) tags.push(dockTag('测试通过', 'green'));
          else if (fix.testOk === false) tags.push(dockTag('测试失败', 'red'));
          if (fix.pushed === true || outcome === 'pushed') tags.push(dockTag('已推送', 'green'));
          else if (noFixOutcome) tags.push(dockTag('无需推送', 'green'));
          else if (retryingThisFix) tags.push(dockTag('推送中', 'blue'));
          else if (fix.commitSha || outcome === 'push_failed') tags.push(dockTag('未推送', 'gray'));
          let checklist = null;
          if (outcome === 'running' && status === 'running') {
            const phase = snapshot && snapshot.phase;
            const currentStep = phase === 'preparing' ? 0
              : phase === 'testing' ? 2
                : (phase === 'committing' || phase === 'pushing') ? 3 : 1;
            const steps = ['已准备隔离的修复工作副本', '模型正在修改代码…', '运行本地测试', '提交并推送修复'];
            checklist = h('div', { 'data-codex-review-fix-steps': 'true', style: { marginTop: 8, fontSize: 10.5, lineHeight: 1.6 } },
              steps.map((text, index) => {
                const done = index < currentStep;
                const current = index === currentStep;
                return h('div', {
                  key: text,
                  style: {
                    display: 'flex', alignItems: 'center', gap: 6, padding: '1px 0',
                    color: done ? DOCK_C.greenText : current ? DOCK_C.blueText : DOCK_C.dim,
                    fontWeight: current ? 650 : 400,
                  },
                },
                  h('span', {
                    'aria-hidden': 'true',
                    style: {
                      flex: 'none', width: 12, textAlign: 'center', display: 'inline-block',
                      animation: current ? 'dsh-codex-review-spin 1.2s linear infinite' : undefined,
                    },
                  }, done ? '✓' : current ? '↻' : '○'),
                  h('span', { style: { minWidth: 0, wordBreak: 'break-word' } }, text)
                );
              })
            );
          }
          let failureBox = null;
          if (!retryingThisFix && (outcome === 'push_failed' || outcome === 'failed' || outcome === 'fix_failed')) {
            const rawReason = outcome === 'push_failed'
              ? (fix.pushError || fix.error || (snapshot && snapshot.error) || '远端拒绝了推送')
              : (fix.error || '未产生可提交的改动');
            const reason = String(rawReason).replace(/\s+/g, ' ').trim();
            const reasonShort = reason.length > 200 ? `${reason.slice(0, 200)}…` : reason;
            const now = outcome === 'push_failed'
              ? `提交 ${dockShortSha(fix.commitSha) || '（未知）'} 已保存在本地工作副本，尚未推送，也还没有经过复审；流程已停止。`
              : (manualFix
                ? '建议仍未解决；本轮手动修复已停止。'
                : failedTimedOut
                  ? '本轮修复超时终止，尚未提交或推送；阻塞问题仍未解决。'
                  : failedNoChange
                    ? '阻塞问题仍未解决；本轮未产生可提交的改动，流程已停止。'
                    : '本轮修复失败，尚未提交或推送；阻塞问题仍未解决，流程已停止。');
            const next = outcome === 'push_failed'
              ? '请检查分支保护、推送权限或远端状态后，点击「重新推送」重试；本地提交会保留。远端有新提交时会先变基再普通推送，冲突时不会覆盖远端。'
              : (manualFix
                ? '请查看问题详情，必要时人工修改后重新审查；也可以再次尝试修复这条建议。'
                : failedThisFix
                  ? '可点击「修复问题」重新执行本轮修复（沿用当前审查结论，不重新审查、不追加预算）；也可先查看问题详情或错误信息，必要时人工修改后重新审查。'
                  : '请查看问题详情，必要时手动修复后重新审查。');
            failureBox = h('div', {
              'data-codex-review-fix-failure': outcome,
              style: {
                marginTop: 8, padding: '8px 9px', borderRadius: 6, fontSize: 10.5, lineHeight: 1.6,
                background: dockTint(DOCK_C.red, 8, DOCK_C.panel), border: `1px solid ${dockTint(DOCK_C.red, 28, DOCK_C.line)}`,
              },
            },
              h('div', { style: { color: DOCK_C.redText, fontWeight: 650, wordBreak: 'break-word' } }, outcome === 'push_failed' ? `推送失败：${reasonShort}` : `修复失败：${reasonShort}`),
              h('div', { style: { marginTop: 3, color: DOCK_C.muted, wordBreak: 'break-word' } }, now),
              h('div', { style: { marginTop: 2, color: DOCK_C.muted, wordBreak: 'break-word' } }, next)
            );
          }
          return h('div', {
            key: entry.key || `fix:${entry.round}`,
            'data-codex-review-card': 'fix',
            'data-round': String(entry.round),
            'data-fix-outcome': outcome,
            style: Object.assign({}, blockStyle, { padding: '10px 12px', marginBottom: 10 }),
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
              h('span', {
                style: {
                  flex: 'none', padding: '1px 6px', borderRadius: 5, fontSize: 10.5, fontWeight: 650, lineHeight: 1.6,
                  background: DOCK_BADGE.amber.bg, color: DOCK_BADGE.amber.fg, whiteSpace: 'nowrap',
                },
              }, `第 ${entry.round} 轮`),
              h('span', { style: { fontSize: 12, fontWeight: 650, color: DOCK_C.text, whiteSpace: 'nowrap' } }, manualFix ? '手动修复' : '自动修复'),
              manualFix ? h('span', { style: { fontSize: 10.5, color: DOCK_C.muted, whiteSpace: 'nowrap' } }, `仅针对建议 ${nosText}`) : null,
              h('span', { style: { marginLeft: 'auto', display: 'inline-flex', minWidth: 0 } }, dockStatusPill(tone, label))
            ),
            h('div', { style: { marginTop: 7, fontSize: 11.5, lineHeight: 1.6, color: DOCK_C.text, wordBreak: 'break-word' } }, fact),
            tags.length > 0 ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 } }, tags) : null,
            checklist,
            outcome === 'paused' || outcome === 'interrupted' ? h('div', { style: { marginTop: 6, fontSize: 10.5, color: DOCK_C.muted, lineHeight: 1.6 } }, '继续审查会从本轮起点重做修复，已推送的历史提交不会丢失。') : null,
            failureBox
          );
        };

        let currentIssuesCard = null;
        if (timeline.length === 0 && (ledgerIssues.length > 0 || findings.length > 0)) {
          const list = (ledgerIssues.length > 0 ? ledgerIssues : findings).slice().sort((a, b) => dockSeverityRank(a && a.severity) - dockSeverityRank(b && b.severity)
            || (Number(a && a.no) || 0) - (Number(b && b.no) || 0));
          const fallback = hasLedger ? undefined : (doneStatus ? 'resolved' : undefined);
          currentIssuesCard = h('div', {
            key: 'current-issues',
            'data-codex-review-card': 'current',
            style: Object.assign({}, blockStyle, { padding: '10px 12px', marginBottom: 10 }),
          },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6 } },
              h('span', { style: { fontSize: 12, fontWeight: 650, color: DOCK_C.text } }, '当前问题'),
              h('span', { style: { marginLeft: 'auto', display: 'inline-flex' } }, dockStatusPill(doneStatus ? 'green' : 'amber', doneStatus ? '已解决' : `${list.length} 个问题`))
            ),
            h('div', { style: { marginTop: 8 } }, list.map((item, index) => renderIssueRow(item, index, fallback)))
          );
        }

        const ledgerBlock = !snapshot
          ? h('div', { role: 'region', 'aria-label': '审查问题', style: blockStyle },
            h('div', { style: { fontWeight: 650, fontSize: 12.5, color: DOCK_C.text } }, '审查问题'),
            h('div', { style: { marginTop: 4, fontSize: 11.5, color: DOCK_C.muted, lineHeight: 1.6 } }, emptyText)
          )
          : h('div', { 'data-codex-review-ledger': 'true', role: 'region', 'aria-label': '审查问题', style: { marginBottom: 2 } },
            h('div', { 'data-codex-review-summary': 'true', style: blockStyle },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
                h('span', { style: { fontWeight: 650, fontSize: 12.5, color: DOCK_C.text } }, '审查记录'),
                h('span', { style: { marginLeft: 'auto', fontSize: 10.5, color: DOCK_C.dim, whiteSpace: 'nowrap' } }, `${rounds.length} 轮审查 · ${fixRounds.length} 轮修复`),
                h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, flex: 'none' } },
                  h('span', { style: { fontSize: 10.5, color: DOCK_C.dim, whiteSpace: 'nowrap' } }, '排序'),
                  h('div', {
                    role: 'group', 'aria-label': '审查记录排序', 'data-codex-review-sort-group': 'true',
                    style: {
                      display: 'inline-flex', padding: 2, borderRadius: 6, gap: 2,
                      background: DOCK_C.button, border: `1px solid ${DOCK_C.line}`,
                    },
                  },
                    [['desc', '倒序'], ['asc', '正序']].map(([order, label]) => h('button', {
                      key: order,
                      type: 'button',
                      'data-codex-review-sort': order,
                      'aria-pressed': timelineOrder === order,
                      title: order === 'desc' ? '最新轮次在前' : '最早轮次在前',
                      onClick: () => setTimelineOrder(order),
                      style: {
                        padding: '1px 8px', borderRadius: 4, border: 'none', fontFamily: 'inherit', fontSize: 10.5,
                        lineHeight: 1.7, cursor: 'pointer', whiteSpace: 'nowrap',
                        background: timelineOrder === order ? DOCK_C.panel : 'transparent',
                        color: timelineOrder === order ? DOCK_C.text : DOCK_C.muted,
                        fontWeight: timelineOrder === order ? 650 : 400,
                        boxShadow: timelineOrder === order ? `0 0 0 1px ${DOCK_C.line}` : 'none',
                      },
                    }, label))
                  )
                )
              ),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 8 } },
                summaryChips.map((chip) => {
                  const meta = DOCK_ISSUE_STATUS[chip.status] || DOCK_ISSUE_STATUS.open;
                  const icon = meta.tone === 'green' ? '✓' : meta.tone === 'red' ? '✕' : meta.tone === 'blue' ? '↻' : '•';
                  return h('span', {
                    key: chip.status,
                    'data-codex-review-chip': chip.status,
                    style: {
                      display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 8px', borderRadius: 999,
                      background: DOCK_BADGE[meta.tone].bg, color: DOCK_BADGE[meta.tone].fg, fontSize: 10.5,
                      fontWeight: 600, lineHeight: 1.7, whiteSpace: 'nowrap',
                    },
                  }, `${icon} ${chip.label} ${chip.count}`);
                })
              ),
              summaryNote ? h('div', { style: { marginTop: 7, fontSize: 11.5, color: DOCK_C.text, lineHeight: 1.6, wordBreak: 'break-word' } }, summaryNote) : null,
              h('div', { style: { marginTop: 5, fontSize: 10.5, color: pendingCount > 0 ? DOCK_C.amberText : DOCK_C.dim, fontWeight: pendingCount > 0 ? 600 : 400 } }, `${pendingCount} 项待修复`)
            ),
            timeline.map((item) => (item.kind === 'review' ? renderReviewCard(item) : renderFixCard(item))),
            currentIssuesCard,
            timeline.length === 0 && !currentIssuesCard
              ? h('div', { style: blockStyle }, h('div', { style: { fontSize: 11.5, color: DOCK_C.muted, lineHeight: 1.6 } }, emptyText || '暂无审查记录。'))
              : null
          );

        // Structured logs: review events first, then check-fix events. Snapshots from older
        // versions only have the legacy string mirror, which is rendered as a plain history group.
        const reviewLogEvents = snapshot && Array.isArray(snapshot.logEvents) ? snapshot.logEvents : [];
        const checkFixLogEvents = checkFix && Array.isArray(checkFix.logEvents) ? checkFix.logEvents : [];
        const logEvents = reviewLogEvents.concat(checkFixLogEvents);
        const logGroups = dockLogGroups(logEvents);
        const logCount = logEvents.length > 0 ? logEvents.length : logs.length;
        const jumpToLatest = () => {
          followRef.current = true;
          setShowJump(false);
          const el = logRef.current;
          if (el) {
            try { el.scrollTop = el.scrollHeight; } catch { /* ignore */ }
          }
        };
        const onLogScroll = () => {
          const el = logRef.current;
          if (!el) return;
          const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 28;
          followRef.current = nearBottom;
          setShowJump(!nearBottom);
        };

        useEffect(() => {
          const el = logRef.current;
          if (el && followRef.current) {
            try { el.scrollTop = el.scrollHeight; } catch { /* ignore */ }
          }
        }, [logCount, prUrl, activeTab]);

        const buttonBase = {
          flex: '1 1 0', appearance: 'none', border: `1px solid ${DOCK_C.line}`,
          background: DOCK_C.button, color: DOCK_C.text, padding: '7px 0', borderRadius: 6,
          fontSize: 11.5, fontWeight: 500, lineHeight: 1.5, cursor: 'pointer', fontFamily: 'inherit',
        };
        const actionDisabled = busy || Boolean(actionBusy);
        const actionStyle = (variant, disabled) => {
          const tone = variant === 'primary'
            ? { background: DOCK_C.accent, borderColor: DOCK_C.accent, color: DOCK_C.onAccent, fontWeight: 600 }
            : variant === 'warn'
              ? { background: dockTint(DOCK_C.amber, 12, DOCK_C.bg), borderColor: dockTint(DOCK_C.amber, 42, DOCK_C.line), color: DOCK_C.amberText, fontWeight: 600 }
              : variant === 'danger'
                ? { background: dockTint(DOCK_C.red, 10, DOCK_C.bg), borderColor: dockTint(DOCK_C.red, 38, DOCK_C.line), color: DOCK_C.redText, fontWeight: 500 }
                : {};
          return Object.assign({}, buttonBase, tone, {
            opacity: disabled ? 0.6 : 1, cursor: disabled ? 'default' : 'pointer',
          });
        };
        const discussionState = discussion && typeof discussion === 'object' ? discussion : null;
        const normalizedDiscussionThreads = normalizeDiscussionThreads(discussionState);
        const discussionLoaded = normalizedDiscussionThreads !== null;
        const discussionHasResults = Boolean(discussionState && Array.isArray(discussionState.results));
        const discussionThreads = normalizedDiscussionThreads || [];
        const discussionRunning = Boolean(discussionState && discussionState.status === 'running');
        const discussionLocked = discussionRunning || discussionBusy || actionDisabled || running || refreshing;
        const discussionSelectedIds = discussionThreads.filter((thread) => discussionSelected[thread.id]).map((thread) => thread.id);
        const discussionCanFix = Boolean(snapshot) && status === 'clean' && snapshot.readOnly !== true && snapshot.autoFix === true && !discussionRunning;
        const discussionCategory = discussionCategoryFor(discussionState && discussionState.status, discussionCategoryChoice);
        const discussionProgress = discussionState && discussionState.progress && typeof discussionState.progress === 'object'
          ? discussionState.progress : null;
        const discussionThreadProgress = discussionState && discussionState.threadProgress && typeof discussionState.threadProgress === 'object'
          ? discussionState.threadProgress : {};
        const discussionStepLabels = Array.isArray(discussionProgress?.steps) && discussionProgress.steps.length
          ? discussionProgress.steps : ['准备副本', '修复模型', '独立复审与回复', '完成'];
        const discussionCurrentStep = Number(discussionProgress?.step) || 1;
        const discussionTerminal = Boolean(discussionState && ['done', 'partial', 'failed'].includes(discussionState.status));

        // 冲突感知与更新分支：旧快照可能没有 mergeability/branchUpdates，按 unknown/[] 处理。
        const dockPrInfo = (snapshot && snapshot.pr) || {};
        const dockBranchUpdates = Array.isArray(dockPrInfo.branchUpdates) ? dockPrInfo.branchUpdates : [];
        // DSH Forge 契约：branchUpdates 为空即平台当前无法自动更新（内容冲突、已是最新、无权限均在其中）。
        // 只有非空时才展示「更新分支」，绝不对真实内容冲突发起注定失败的请求。
        const dockHasBranchUpdate = dockBranchUpdates.length > 0;
        const dockHasTrueConflict = dockPrInfo.mergeability === 'conflicting' && dockBranchUpdates.length === 0;
        const dockPrHref = (snapshot && snapshot.prUrl) || dockPrInfo.url || '';
        const dockCanUpdateBranch = Boolean(snapshot) && snapshot.readOnly !== true
          && !['running', 'paused', 'interrupted'].includes(snapshot.status) && !actionDisabled;
        const openUpdateBranchDialog = () => {
          if (!dockCanUpdateBranch || dockBranchUpdates.length === 0) return;
          const nextMethod = dockBranchUpdates.includes('merge') ? 'merge' : 'rebase';
          setUpdateBranchMethod(nextMethod);
          setPendingUpdateBranch({ method: nextMethod });
        };
        // 平台未提供自动更新分支方式且有真实内容冲突时，仍可在面板内本地合并并逐块解决冲突。
        const dockIsResolvingConflict = Boolean(snapshot && (snapshot.resolvingConflict || snapshot.phase === 'resolving_conflict'));
        const dockShowResolveConflict = Boolean(snapshot) && snapshot.readOnly !== true
          && dockHasTrueConflict && Boolean(dockPrInfo.headSha);
        const dockCanResolveConflict = Boolean(snapshot) && snapshot.readOnly !== true
          && dockHasTrueConflict && Boolean(dockPrInfo.headSha)
          && !dockIsResolvingConflict
          && !['running', 'paused', 'interrupted'].includes(snapshot.status) && !actionDisabled;
        const openResolveConflictDialog = () => {
          if (!dockCanResolveConflict) return;
          setPendingResolveConflict({ headSha: dockPrInfo.headSha });
        };

        // 「检查修复」卡片：与 docs/原型.html?proto=ci（常规原型 · CI 修复） 中 ci-card 对齐。
        // 它只在原生检查失败或本 PR 存在修复任务时出现；所有高度都用内容/弹性
        // 布局自适应，不写死像素高度。
        const CF_BADGE = {
          blue: { bg: DOCK_BADGE.blue.bg, fg: DOCK_BADGE.blue.fg, dot: DOCK_C.accent },
          amber: { bg: DOCK_BADGE.amber.bg, fg: DOCK_BADGE.amber.fg, dot: DOCK_C.amber },
          green: { bg: DOCK_BADGE.green.bg, fg: DOCK_BADGE.green.fg, dot: DOCK_C.green },
          red: { bg: DOCK_BADGE.red.bg, fg: DOCK_BADGE.red.fg, dot: DOCK_C.red },
          gray: { bg: DOCK_BADGE.gray.bg, fg: DOCK_BADGE.gray.fg, dot: DOCK_C.idle },
        };
        let checkFixCard = null;
        let checkFixActions = null;
        if (checkFix) {
          const cfPhase = checkFix.phase || 'failed';
          const cfMax = Number(checkFix.maxRounds) || Number(reviewConfig.maxRounds) || 3;
          const cfRound = Number(checkFix.round) || 0;
          const cfCommits = Array.isArray(checkFix.commits) ? checkFix.commits : [];
          const cfLastSha = String((cfCommits.length && cfCommits[cfCommits.length - 1].sha) || checkFix.targetHeadSha || '');
          const cfFailed = (Array.isArray(checkFix.failedChecks) ? checkFix.failedChecks : [])
            .map((item) => (typeof item === 'string' ? item : item && item.name) || '')
            .filter(Boolean);
          const cfFailedText = cfFailed.join('、') || '检查项';
          const cfReason = checkFix.reason && typeof checkFix.reason === 'object'
            ? checkFix.reason
            : { code: '', message: String(checkFix.reason || '') };
          const cfAnalysis = checkFix.analysis && typeof checkFix.analysis === 'object' ? checkFix.analysis : null;
          const cfPausedFrom = checkFix.pausedFrom || 'analyzing';
          const cfRunning = ['analyzing', 'fixing', 'waiting'].includes(cfPhase);
          const cfPausing = cfRunning && checkFix.pausing === true;
          const cfStopping = cfRunning && checkFix.stopping === true;
          const cfDisabled = actionDisabled || cfPausing || cfStopping;
          let cfTone = 'blue';
          let cfLabel = '检查修复';
          let cfTitle = '检查修复';
          let cfDesc = '';
          let cfMeta = '';
          let cfProgress = 0;
          let cfNote = '';
          let cfOkLine = '';
          if (cfPhase === 'analyzing') {
            cfLabel = cfPausing ? '检查修复 · 正在暂停…' : '检查修复 · 分析日志';
            cfDesc = '正在读取失败检查日志并定位原因；随后会检查仓库并尝试自动修复可处理的代码问题。';
            cfProgress = 22;
          } else if (cfPhase === 'fixing') {
            cfTone = 'blue';
            cfLabel = cfPausing ? '检查修复 · 正在暂停…' : `检查修复中 · 第 ${cfRound}/${cfMax} 轮`;
            cfDesc = '正在隔离的工作副本中修复代码并验证；不会放宽测试断言，也不会改动 CI 配置。';
            cfProgress = 52;
          } else if (cfPhase === 'waiting') {
            cfLabel = cfPausing ? '检查修复 · 正在暂停…' : '检查修复 · 等待新检查';
            cfDesc = `已推送修复提交 ${cfLastSha.slice(0, 10) || '（等待回执）'}，正在等待该提交的新检查结果…`;
            cfProgress = 82;
          } else if (cfPhase === 'paused') {
            cfTone = 'amber';
            cfLabel = '检查修复已暂停';
            cfProgress = cfPausedFrom === 'waiting' ? 82 : cfPausedFrom === 'fixing' ? 52 : 22;
            if (cfPausedFrom === 'waiting') {
              cfTitle = `已暂停在第 ${cfRound} 轮，等待新检查`;
              cfDesc = `已推送的提交 ${cfLastSha.slice(0, 10)} 保留；继续后只恢复等待新检查结果，不会重复修复或推送。`;
            } else if (cfPausedFrom === 'fixing') {
              cfTitle = `已暂停在第 ${cfRound} 轮修复`;
              cfDesc = '修复进程已停止，本轮尚未推送的改动已丢弃；继续后从本轮起点重做修复，之前已推送的修复保留。';
            } else {
              cfTitle = `已暂停在第 ${cfRound} 轮分析`;
              cfDesc = '日志分析已停止，尚未修改代码；继续后重新分析本轮失败日志。';
            }
            cfNote = '暂停只停止本地修复流程，不会回滚已推送的提交，也不会取消远端 CI。';
          } else if (cfPhase === 'passed') {
            cfTone = 'green';
            cfLabel = '检查已通过 · 待复审';
            cfProgress = 100;
            cfOkLine = `✓ ${cfFailedText || '检查项'} 已通过，新提交的检查全部通过。`;
            cfMeta = `共修复 ${cfCommits.length} 轮${cfLastSha ? ` · 修复提交 ${cfLastSha.slice(0, 10)}` : ''}`;
            cfNote = '新提交待复审：旧审查结论不适用于新 head，请重新审查。';
          } else if (cfPhase === 'exhausted') {
            cfTone = 'amber';
            cfLabel = '已停止 · 达到轮次上限';
            cfProgress = 100;
            cfDesc = `已自动修复 ${cfCommits.length} 轮，${cfFailedText} 仍失败。`;
            cfMeta = `最大修复轮次 ${cfMax}${cfLastSha ? ` · 最近修复提交 ${cfLastSha.slice(0, 10)}` : ''}`;
            cfNote = '已停止自动修复并保留所有已推送的提交；可在处理后重新分析。';
          } else if (cfPhase === 'blocked') {
            cfTone = 'red';
            cfLabel = '自动修复已停止';
            cfDesc = cfReason.message || '当前失败无法安全地自动修复，已停止并等待手动处理。';
            cfMeta = cfCommits.length > 0
              ? `已推送 ${cfCommits.length} 轮${cfLastSha ? ` · 最近提交 ${cfLastSha.slice(0, 10)}` : ''}`
              : '未修改代码、未提交或推送';
            cfNote = '已停止自动修复；已推送的提交保留，未提交的本轮改动已丢弃。';
          } else if (cfPhase === 'stopped') {
            cfTone = 'gray';
            cfLabel = '已终止检查修复';
            cfDesc = cfReason.message || '已停止本地检查修复任务，不再等待结果或自动继续。';
            cfMeta = cfCommits.length > 0
              ? `已推送 ${cfCommits.length} 轮${cfLastSha ? ` · 最近提交 ${cfLastSha.slice(0, 10)}` : ''}`
              : '尚未产生修复提交';
            cfNote = '已推送的提交不会回滚，远端 CI 可能仍会完成。';
          } else if (cfPhase === 'failed') {
            cfTone = 'red';
            cfLabel = `${cfFailed.length || 1} 项检查失败`;
            cfDesc = '当前 PR 的检查未通过。可读取失败日志并尝试自动修复；证据不足时会继续检查仓库，无法安全修复时保留现状并说明原因。';
          }
          if (!cfMeta && cfRound > 0) cfMeta = `第 ${cfRound}/${cfMax} 轮 · 已推送 ${cfCommits.length} 轮修复`;
          const cfBadgeStyle = CF_BADGE[cfTone] || CF_BADGE.gray;
          const cfBorder = cfTone === 'blue' ? dockTint(DOCK_C.accent, 40, DOCK_C.line)
            : cfTone === 'green' ? dockTint(DOCK_C.green, 42, DOCK_C.line)
              : cfTone === 'amber' ? dockTint(DOCK_C.amber, 42, DOCK_C.line)
                : cfTone === 'red' ? dockTint(DOCK_C.red, 42, DOCK_C.line) : DOCK_C.line;
          const cfBtn = (key, text, action, variant) => h('button', {
            key, type: 'button',
            disabled: action === 'refresh' ? (refreshing || cfDisabled) : cfDisabled,
            'data-codex-review-action': `check-fix-${key}`,
            style: Object.assign({}, actionStyle(variant, action === 'refresh' ? (refreshing || cfDisabled) : cfDisabled), { padding: '7px 10px' }),
            onClick: () => {
              if (action === 'refresh') refreshState();
              else if (action === 'review') startReview();
              else controlCheckFix(action);
            },
          }, action === 'refresh' && refreshing ? '刷新中…' : text);
          const cfButtons = [];
          if (cfRunning) {
            const pauseBusy = actionBusy === 'auto-pause' || cfPausing;
            cfButtons.push(h('button', {
              key: 'pause', type: 'button',
              disabled: cfDisabled || cfPausing || cfStopping,
              'data-codex-review-action': 'check-fix-pause',
              style: Object.assign({}, actionStyle('warn', cfDisabled || cfPausing || cfStopping), { padding: '7px 10px' }),
              onClick: () => controlCheckFix('pause'),
            }, pauseBusy ? '正在暂停…' : '暂停修复'));
            cfButtons.push(cfBtn('stop', actionBusy === 'auto-stop' || cfStopping ? '正在终止…' : '终止修复', 'stop', 'danger'));
          } else if (cfPhase === 'paused') {
            cfButtons.push(cfBtn('resume', actionBusy === 'auto-resume' ? '正在继续…' : '继续修复', 'resume', 'primary'));
            cfButtons.push(cfBtn('stop', actionBusy === 'auto-stop' ? '正在终止…' : '终止修复', 'stop', 'danger'));
          } else if (cfPhase === 'passed') {
            cfButtons.push(cfBtn('review', busy ? '正在审查…' : '重新审查', 'review', 'primary'));
          } else {
            cfButtons.push(cfBtn('start', actionBusy === 'auto-start' ? '正在启动…' : (cfPhase === 'failed' ? '修复检查失败' : '重新分析'), 'start', 'primary'));
          }
          cfButtons.push(cfBtn('refresh', '刷新状态', 'refresh', 'secondary'));
          checkFixActions = cfButtons;
          checkFixCard = h('div', {
            'data-codex-review-check-fix': cfPhase,
            role: 'status', 'aria-label': '检查修复',
            style: {
              background: DOCK_C.panel, border: `1px solid ${cfBorder}`, borderRadius: 8,
              padding: '10px 12px', marginBottom: 12, fontSize: 11.5, lineHeight: 1.55,
            },
          },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 } },
              h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 650, color: DOCK_C.text, minWidth: 0 } },
                h('span', { style: { color: cfTone === 'red' ? DOCK_C.redText : cfTone === 'green' ? DOCK_C.greenText : cfTone === 'amber' ? DOCK_C.amberText : DOCK_C.blueText } }, '⚙'),
                cfTitle),
              h('span', {
                style: {
                  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 7px', borderRadius: 10,
                  background: cfBadgeStyle.bg, color: cfBadgeStyle.fg, fontSize: 10, fontWeight: 600,
                  whiteSpace: 'nowrap', flex: 'none',
                },
              },
                h('span', { style: { width: 5, height: 5, borderRadius: '50%', background: cfBadgeStyle.dot, flex: 'none' } }),
                cfLabel)),
            cfDesc ? h('div', { style: { color: cfTone === 'red' ? DOCK_C.redText : cfTone === 'amber' ? DOCK_C.amberText : DOCK_C.muted, marginBottom: 5 } }, cfDesc) : null,
            cfAnalysis && cfAnalysis.summary && ['analyzing', 'fixing', 'paused'].includes(cfPhase)
              ? h('div', { style: { color: DOCK_C.muted, marginBottom: 5, wordBreak: 'break-word' } }, `分析：${cfAnalysis.summary}`) : null,
            cfOkLine ? h('div', { style: { color: DOCK_C.greenText, marginBottom: 4 } }, cfOkLine) : null,
            cfProgress > 0 ? h('div', {
              'aria-hidden': 'true',
              style: { height: 4, borderRadius: 2, background: DOCK_C.lineSoft, overflow: 'hidden', margin: '6px 0' },
            }, h('div', { style: { width: `${cfProgress}%`, height: '100%', background: cfTone === 'green' ? DOCK_C.green : cfTone === 'amber' ? DOCK_C.amber : cfTone === 'red' ? DOCK_C.red : DOCK_C.accent, borderRadius: 2 } })) : null,
            cfMeta ? h('div', { style: { color: DOCK_C.dim, fontSize: 10.5, marginTop: 4 } }, cfMeta) : null,
            cfNote ? h('div', { style: { color: DOCK_C.dim, fontSize: 10.5, marginTop: 3 } }, cfNote) : null,
          );
        }

        const pausedPhase = (snapshot && (snapshot.pausedPhase || snapshot.phase)) || 'fetching';
        const pausedPhaseLabel = PHASE_LABEL[pausedPhase] || '当前';
        const maxRounds = Number(snapshot && snapshot.maxRounds) || 0;
        const fixProgress = maxRounds > 0
          ? `修复 ${pushedFixCount}/${maxRounds} 轮已推送`
          : `已推送 ${pushedFixCount} 轮修复`;
        let resumeInfo = null;
        if (resumableStatus && snapshot) {
          const round = Number(snapshot.round) || 0;
          const lastFix = fixRounds.length ? fixRounds[fixRounds.length - 1] : null;
          const unpushedFix = Boolean(lastFix && lastFix.pushed === false && Number(lastFix.round) === round);
          const fixInProgress = round > 0 && ['fixing', 'preparing', 'testing'].includes(pausedPhase);
          const pushedAtBoundary = pausedPhase === 'pushing' && pushedFixCount > 0;
          if (unpushedFix) {
            resumeInfo = {
              title: `第 ${round} 轮修复已提交到本地，可继续推送`,
              note: '本地修复提交已保留。继续审查时会先核对远端 head，补推该提交后再进入复审；若远端已有他人新提交，则不会强行覆盖。',
              meta: `检查点：第 ${round} 轮修复待推送 · ${fixProgress}`,
            };
          } else if (pushedAtBoundary) {
            resumeInfo = {
              title: `第 ${round} 轮修复已推送，可继续复审`,
              note: '本轮修复已完整推送并保留。继续审查会核对远端 head 后，从这一轮的复审继续。',
              meta: `检查点：第 ${round} 轮修复已推送 · 阻塞 ${blocking.length} 项待复审`,
            };
          } else if (fixInProgress) {
            resumeInfo = pausedStatus
              ? {
                title: `已暂停在第 ${round} 轮修复，进度已保留`,
                note: `当前修复进程已停止，本轮尚未提交的改动不会保留；继续时从第 ${round} 轮起点重做修复。前 ${pushedFixCount} 轮已推送的修复和审查结果不受影响。`,
                meta: `检查点：第 ${round} 轮审查完成 · ${fixProgress} · 阻塞 ${blocking.length} 项未解决`,
              }
              : {
                title: `第 ${round} 轮审查已完成，可从这里接着修复`,
                note: `发现 ${blocking.length} 项阻塞问题，进程在${pausedPhaseLabel}时中断；尚未产生新的修复提交。继续审查会沿用本轮审查结果，直接从第 ${round} 轮修复继续，不重复跑已完成的审查。`,
                meta: `检查点：第 ${round} 轮审查完成 · ${fixProgress} · 阻塞 ${blocking.length} 项未解决`,
              };
          } else {
            resumeInfo = {
              title: pausedStatus ? '审查已暂停，已保存的进度会保留' : '审查已中断，可继续审查',
              note: `继续审查会先核对检查点与 PR head，再从${pausedPhaseLabel}阶段继续；已保存的审查结果和已推送的修复不会重复执行。`,
              meta: `检查点：已保存 ${rounds.length} 轮审查 · ${fixProgress}`,
            };
          }
        }

        const severityLabel = (severity) => {
          const value = String(severity || 'medium').toLowerCase();
          if (value === 'blocker') return '严重';
          if (value === 'high') return '高';
          if (value === 'low') return '低';
          return '中';
        };

        const tabButton = (key, label, count) => {
          const active = activeTab === key;
          return h('button', {
            type: 'button', role: 'tab', 'aria-selected': active,
            'data-codex-review-tab': key,
            onClick: () => { setActiveTab(key); setSettingsOpen(false); setConfigNotice(''); },
            style: {
              appearance: 'none', border: 'none', background: 'transparent', padding: '0 2px', margin: '0 0 -1px',
              display: 'inline-flex', alignItems: 'center', gap: 6, height: 38, boxSizing: 'border-box',
              borderBottom: `2px solid ${active ? DOCK_C.accent : 'transparent'}`,
              color: active ? DOCK_C.text : DOCK_C.muted,
              fontSize: 12, fontWeight: active ? 600 : 500, lineHeight: 1.2,
              cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
            },
          },
            h('span', {
              style: {
                width: 6, height: 6, borderRadius: '50%', flex: 'none', display: 'inline-block',
                background: active ? DOCK_C.accent : DOCK_C.idle,
              },
            }),
            label,
            count !== undefined ? h('span', {
              style: {
                fontSize: 10, fontWeight: 600, lineHeight: '16px', minWidth: 19, padding: '0 5px', borderRadius: 8,
                background: active ? DOCK_BADGE.blue.bg : DOCK_BADGE.gray.bg, color: active ? DOCK_C.blueText : DOCK_C.muted, textAlign: 'center',
              },
            }, String(count)) : null,
          );
        };

        const discussionButtonStyle = (variant, disabled) => Object.assign(
          actionStyle(variant, disabled),
          { flex: '0 0 auto', padding: '5px 10px', whiteSpace: 'nowrap' },
        );
        const discussionsBlock = h('div', {
          'data-codex-review-discussions': 'true',
          'data-codex-review-discussion-phase': discussionCategory,
          style: {
            marginTop: 12, padding: '10px 12px', borderRadius: 8,
            border: `1px solid ${DOCK_C.line}`, background: DOCK_C.panel,
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('div', { style: { fontSize: 12, fontWeight: 650, color: DOCK_C.text, flex: '1 1 auto' } },
              'PR 讨论修复',
              discussionLoaded && discussionThreads.length
                ? `（${discussionThreads.length} 条未解决）`
                : (!discussionLoaded && discussionState ? '（未读取）' : ''),
            ),
            h('button', {
              type: 'button', 'data-codex-review-action': 'discussions-refresh',
              disabled: discussionBusy || actionBusy || running || discussionRunning,
              onClick: loadDiscussions,
              style: discussionButtonStyle('secondary', discussionBusy || actionBusy || running || discussionRunning),
            }, discussionRunning ? '自动同步中…' : (discussionBusy ? '正在读取…' : '读取未解决讨论')),
            discussionCategory === 'before' && discussionThreads.length ? h('button', {
              type: 'button', 'data-codex-review-action': 'discussions-fix-selected',
              disabled: discussionLocked || !discussionCanFix || !discussionSelectedIds.length,
              onClick: () => controlFixDiscussions(discussionSelectedIds),
              style: discussionButtonStyle('primary', discussionLocked || !discussionCanFix || !discussionSelectedIds.length),
            }, `修复所选（${discussionSelectedIds.length}）`) : null,
            discussionCategory === 'before' && discussionThreads.length ? h('button', {
              type: 'button', 'data-codex-review-action': 'discussions-fix-all',
              disabled: discussionLocked || !discussionCanFix,
              onClick: () => controlFixDiscussions(discussionThreads.map((thread) => thread.id)),
              style: discussionButtonStyle('primary', discussionLocked || !discussionCanFix),
            }, '全部修复') : null,
          ),
          h('div', { style: { marginTop: 6, fontSize: 11, lineHeight: 1.55, color: DOCK_C.muted } },
            '仅处理未解决的 PR 评论：在隔离副本中修复并验证后，只回复和解决已确认修复的线程，不会自动合并；不确定时保持未解决。',
          ),
          h('div', { style: { marginTop: 8, display: 'flex', gap: 4, flexWrap: 'wrap' } },
            [['before', '修复前'], ['during', '修复中'], ['after', '修复后']].map(([key, label]) => {
              const active = discussionCategory === key;
              return h('button', {
                key,
                type: 'button',
                'data-codex-review-discussion-tab': key,
                onClick: () => setDiscussionCategoryChoice(key),
                style: Object.assign({}, actionStyle(active ? 'primary' : 'secondary', false), {
                  flex: '0 0 auto', padding: '4px 10px', whiteSpace: 'nowrap',
                }),
              }, label);
            }),
          ),
          discussionCategory === 'during' ? h('div', {
            'data-codex-review-discussion-steps': 'true',
            style: { marginTop: 8, display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' },
          }, discussionStepLabels.map((label, index) => {
            const stepNo = index + 1;
            const isLastStep = stepNo === discussionStepLabels.length;
            const done = stepNo < discussionCurrentStep
              || (discussionTerminal && isLastStep && stepNo <= discussionCurrentStep);
            const active = stepNo === discussionCurrentStep && !done;
            return h('span', {
              key: label,
              'data-codex-review-discussion-step': done ? 'done' : (active ? 'active' : 'pending'),
              style: {
                fontSize: 10.5, padding: '3px 8px', borderRadius: 999,
                border: `1px solid ${done || active ? DOCK_C.accent : DOCK_C.line}`,
                background: done ? dockTint(DOCK_C.green, 12, DOCK_C.bg)
                  : (active ? DOCK_BADGE.blue.bg : DOCK_C.bg),
                color: done ? DOCK_C.greenText : (active ? DOCK_C.blueText : DOCK_C.muted),
              },
            }, `${done ? '✓ ' : ''}${label}`);
          })) : null,
          discussionState && discussionState.message ? h('div', {
            role: 'status', 'data-codex-review-discussion-message': 'true',
            style: { marginTop: 6, fontSize: 11, lineHeight: 1.55, color: DOCK_C.blueText, whiteSpace: 'pre-wrap', wordBreak: 'break-word' },
          }, String(discussionState.message)) : null,
          !discussionState && discussionNotice ? h('div', {
            role: 'status', style: { marginTop: 6, fontSize: 11, color: DOCK_C.muted, whiteSpace: 'pre-wrap' },
          }, discussionNotice) : null,
          discussionCategory === 'before' ? (
            discussionThreads.length ? h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 } },
              h('div', { style: { fontSize: 11, fontWeight: 650, color: DOCK_C.text } }, '待处理讨论'),
              discussionThreads.map((thread) => {
                const checked = Boolean(discussionSelected[thread.id]);
                const excerpt = String(thread.body || '').replace(/\s+/g, ' ').trim();
                return h('label', {
                  key: thread.id, 'data-codex-review-discussion-thread': thread.id,
                  'data-codex-review-discussion-thread-status': 'waiting',
                  style: {
                    display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 8px', borderRadius: 6,
                    border: `1px solid ${checked ? DOCK_C.accent : DOCK_C.line}`,
                    background: checked ? DOCK_BADGE.blue.bg : DOCK_C.bg,
                    cursor: (discussionLocked || !discussionCanFix) ? 'not-allowed' : 'pointer',
                  },
                },
                  h('input', {
                    type: 'checkbox', checked,
                    disabled: discussionLocked || !discussionCanFix,
                    onChange: () => toggleDiscussion(thread.id),
                    style: { marginTop: 2, flex: 'none' },
                  }),
                  h('div', { style: { minWidth: 0, flex: '1 1 auto' } },
                    h('div', { style: { fontSize: 11, color: DOCK_C.muted, overflowWrap: 'anywhere' } },
                      `${thread.path || 'PR 讨论'}${thread.line ? ':' + thread.line : ''} · ${thread.author || 'reviewer'}`),
                    h('div', { style: { marginTop: 2, fontSize: 11.5, color: DOCK_C.text, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 76, overflow: 'hidden' } },
                      excerpt || '（无正文）'),
                  ),
                );
              }),
            ) : (discussionState ? (discussionLoaded
              ? h('div', { 'data-codex-review-discussions-empty': 'true', style: { marginTop: 8, fontSize: 11, color: DOCK_C.muted } },
                '当前没有可修复的未解决讨论。')
              : h('div', { 'data-codex-review-discussions-unread': 'true', style: { marginTop: 8, fontSize: 11, color: DOCK_C.muted } },
                '尚未读取 PR 讨论，请点击「读取未解决讨论」。')) : null)
          ) : null,
          discussionCategory === 'during' ? h('div', { style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 } },
            discussionThreads.length ? discussionThreads.map((thread) => {
              const entry = discussionThreadProgress[thread.id] || {};
              const status = String(entry.status || 'queued');
              const excerpt = String(thread.body || '').replace(/\s+/g, ' ').trim();
              return h('div', {
                key: thread.id, 'data-codex-review-discussion-thread': thread.id,
                'data-codex-review-discussion-thread-status': status,
                style: { padding: '7px 8px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`, background: DOCK_C.bg },
              },
                h('div', { style: { fontSize: 11, color: DOCK_C.muted, overflowWrap: 'anywhere' } },
                  `${thread.path || 'PR 讨论'}${thread.line ? ':' + thread.line : ''} · ${thread.author || 'reviewer'}`),
                h('div', { style: { marginTop: 2, fontSize: 11.5, color: DOCK_C.text, whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 52, overflow: 'hidden' } },
                  excerpt || '（无正文）'),
                h('div', { style: { marginTop: 4, fontSize: 11, color: status === 'unresolved' || status === 'failed' ? DOCK_C.amberText : DOCK_C.blueText } },
                  entry.detail || '等待修复模型处理…'),
              );
            }) : h('div', { style: { fontSize: 11, color: DOCK_C.muted } }, '正在同步讨论修复进度…'),
          ) : null,
          discussionCategory === 'after' ? (() => {
            const resultsByThread = new Map((Array.isArray(discussionState?.results) ? discussionState.results : [])
              .map((result) => [String(result && result.threadId), result]));
            const threadMap = new Map(discussionThreads.map((thread) => [String(thread.id), thread]));
            for (const [id, result] of resultsByThread) {
              if (!threadMap.has(id)) threadMap.set(id, { id, path: result?.path || '', line: result?.line ?? null, author: '' });
            }
            if (!discussionLoaded && !discussionHasResults && threadMap.size === 0) {
              return h('div', { 'data-codex-review-discussions-unread': 'true', style: { marginTop: 8, fontSize: 11, color: DOCK_C.muted } },
                '尚未读取 PR 讨论，请点击「读取未解决讨论」。');
            }
            const allRows = Array.from(threadMap.values())
              .map((thread) => {
                const result = resultsByThread.get(String(thread.id)) || null;
                const entry = discussionThreadProgress[thread.id] || {};
                const confirmed = Boolean(result && result.verified === true && result.replyOk === true && result.resolveOk === true)
                  || entry.status === 'resolved';
                const githubError = Boolean(result && result.verified === true && (result.error || !result.replyOk || !result.resolveOk));
                const detail = result && (result.error || result.reason)
                  ? (result.error || result.reason) : (entry.detail || '');
                return Object.assign({}, { id: String(thread.id), thread, confirmed, githubError, detail });
              });
            const resolvedRows = allRows.filter((row) => row.confirmed);
            const unresolvedRows = allRows.filter((row) => !row.confirmed);
            const renderResultRow = (row) => h('div', {
              key: row.id,
              'data-codex-review-discussion-thread': row.id,
              'data-codex-review-discussion-result': row.confirmed ? 'resolved' : (row.githubError ? 'github-error' : 'unresolved'),
              style: {
                padding: '7px 8px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`,
                background: row.confirmed ? dockTint(DOCK_C.green, 8, DOCK_C.bg) : dockTint(DOCK_C.amber, 8, DOCK_C.bg),
                color: row.confirmed ? DOCK_C.greenText : DOCK_C.amberText, fontSize: 11, lineHeight: 1.5, overflowWrap: 'anywhere',
              },
            },
              h('div', { style: { fontWeight: 600 } }, row.confirmed ? '✓ 已确认修复 · 已回复并解决' : (row.githubError ? '⚠ 复审已确认 · GitHub 回复或解决失败' : '• 保持未解决')),
              h('div', { style: { color: DOCK_C.muted, marginTop: 2 } },
                `${row.thread.path || 'PR 讨论'}${row.thread.line ? ':' + row.thread.line : ''} · ${row.id}`),
              row.detail ? h('div', { style: { marginTop: 2, color: row.confirmed ? DOCK_C.greenText : DOCK_C.amberText } },
                row.confirmed ? row.detail : (row.githubError ? `GitHub 操作失败：${row.detail}` : `复审未确认已解决：${row.detail}`)) : null,
            );
            return h('div', {
              'data-codex-review-discussion-results': 'true',
              style: { marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 },
            },
              h('div', {},
                h('div', { style: { fontSize: 11, fontWeight: 650, color: DOCK_C.greenText, marginBottom: 4 } }, `已回复并解决（${resolvedRows.length}）`),
                resolvedRows.length ? resolvedRows.map(renderResultRow) : h('div', { style: { fontSize: 11, color: DOCK_C.muted } }, '暂无已解决讨论'),
              ),
              h('div', {},
                h('div', { style: { fontSize: 11, fontWeight: 650, color: DOCK_C.amberText, marginBottom: 4 } }, `保持未解决（${unresolvedRows.length}）`),
                unresolvedRows.length ? unresolvedRows.map(renderResultRow) : h('div', { style: { fontSize: 11, color: DOCK_C.muted } }, '暂无未解决讨论'),
              ),
            );
          })() : null,
        );

        const localRepoName = (() => {
          const raw = String((snapshot && snapshot.repoPath) || effectiveRepoPath || '').replace(/\\/g, '/');
          const parts = raw.split('/').filter(Boolean);
          return parts.length ? parts[parts.length - 1] : '当前工作区';
        })();
        const statusBadgeEl = h('span', {
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '2px 8px',
            borderRadius: 10, fontSize: 10.5, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: 1.6,
            background: badgeStyle.bg, color: badgeStyle.fg, flex: 'none',
          },
        },
          h('span', { style: { width: 6, height: 6, borderRadius: '50%', background: badge.dot, flex: 'none' } }),
          badge.label,
        );
        const localRepoRow = isLocal ? h('div', {
          'data-codex-review-local-repo': 'true',
          style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, marginTop: 8 },
        },
          h('span', { style: { fontSize: 11.5, opacity: 0.62, whiteSpace: 'nowrap', flex: 'none' } }, '仓库路径'),
          h('input', {
            type: 'text',
            value: repoInput,
            placeholder: '默认使用当前会话工作区，可填写其他本地 Git 仓库目录',
            spellCheck: false,
            'aria-label': '仓库路径',
            onChange: (event) => setRepoInput(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applyRepo();
              }
            },
            style: {
              flex: '1 1 180px', minWidth: 0, color: 'inherit', fontFamily: 'inherit', fontSize: 11.5,
              lineHeight: '18px', padding: '4px 8px', borderRadius: 8, outline: 'none',
              border: softBorder, background: 'color-mix(in srgb, currentColor 5%, transparent)',
            },
          }),
          h('button', {
            type: 'button', disabled: busy,
            style: ghostButtonStyle(false),
            title: '使用填写的仓库路径；清空或填写当前工作区路径可恢复默认',
            onClick: applyRepo,
          }, '切换'),
        ) : null;

        const reviewPane = h('div', {
          role: 'tabpanel', 'aria-label': '代码审查', 'data-codex-review-pane': 'review',
          style: {
            flex: '1 1 0', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column',
            overflow: 'hidden', padding: '16px 16px 14px', boxSizing: 'border-box', fontSize: 12, lineHeight: 1.5,
          },
        },
            h('div', {
              'data-codex-review-scroll': 'true',
              style: { flex: '1 1 auto', minHeight: 0, minWidth: 0, overflowY: 'auto' },
            },
              isLocal ? h(React.Fragment, null,
              h('div', {
                style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, minWidth: 0 },
              },
                h('div', {
                  title: effectiveRepoPath || '当前会话工作区',
                  style: {
                    display: 'flex', alignItems: 'baseline', gap: 5, minWidth: 0, fontSize: 12,
                    color: DOCK_C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  },
                },
                  '当前工作区：',
                  h('b', { style: { color: DOCK_C.text, fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis' } }, localRepoName),
                  snapshot && snapshot.branch ? h('span', { style: { color: DOCK_C.muted, fontWeight: 600 } }, ' · ' + snapshot.branch) : null,
                ),
                statusBadgeEl,
              ),
              h('div', {
                style: {
                  border: `1px dashed ${DOCK_C.line}`, background: DOCK_C.base, borderRadius: 5, padding: '5px 8px',
                  fontSize: 10.5, color: DOCK_C.dim, lineHeight: 1.6, marginBottom: 14,
                },
              },
                h('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '来源：当前会话工作区 · 随会话切换自动重载'),
                h('div', { title: effectiveRepoPath, style: { color: DOCK_C.runText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, effectiveRepoPath || '（尚未解析工作区）'),
                localRepoRow,
              ),
            ) : h(React.Fragment, null,
              h('div', {
                style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10, minWidth: 0 },
              },
                h('div', {
                  title: pr.title || prUrl,
                  style: {
                    display: 'flex', alignItems: 'baseline', gap: 5, minWidth: 0, fontSize: 12,
                    color: DOCK_C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  },
                },
                  '当前 PR：',
                  h('b', { style: { color: DOCK_C.text, fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis' } }, label.repo),
                  label.num ? h('span', { style: { color: DOCK_C.muted, fontWeight: 600 } }, '#' + label.num) : null,
                ),
                statusBadgeEl,
              ),
              h('div', {
                style: {
                  border: `1px dashed ${DOCK_C.line}`, background: DOCK_C.base, borderRadius: 5, padding: '5px 8px',
                  fontSize: 10.5, color: DOCK_C.dim, lineHeight: 1.6, marginBottom: 14,
                },
              },
                h('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, '来源：当前页面 PR · 随 PR 切换自动重载'),
                h('div', { title: prUrl, style: { color: DOCK_C.runText, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, prUrl),
              ),
            ),
            h('div', { style: { display: 'flex', gap: 4, marginBottom: 16 } },
              stepNames.map((name, index) => {
                const state = stepStates[index];
                const barColor = state === 'done' ? DOCK_C.green
                  : state === 'cur' ? DOCK_C.accent
                    : state === 'paused' || state === 'warn' ? DOCK_C.amber
                      : state === 'failed' ? DOCK_C.red : DOCK_C.lineSoft;
                const textColor = state === 'done' ? DOCK_C.greenText
                  : state === 'cur' ? DOCK_C.blueText
                    : state === 'paused' || state === 'warn' ? DOCK_C.amberText
                      : state === 'failed' ? DOCK_C.redText : DOCK_C.dim;
                return h('div', { key: name, style: { flex: '1 1 0', textAlign: 'center' } },
                  h('div', { style: { height: 6, borderRadius: 3, background: barColor, marginBottom: 5 } }),
                  h('div', { style: { fontSize: 10, color: textColor } }, name),
                );
              }),
            ),
            h('style', null, '@keyframes dsh-codex-review-spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}'),
            ledgerBlock,
            isLocal ? null : discussionsBlock,
            resumeInfo ? h('div', {
              role: 'status', 'data-codex-review-resume-note': 'true',
              style: {
                display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 10, padding: '8px 10px',
                borderRadius: 7, background: dockTint(DOCK_C.amber, 10, DOCK_C.bg), border: `1px solid ${dockTint(DOCK_C.amber, 30, DOCK_C.line)}`,
                color: DOCK_C.amberText, fontSize: 11, lineHeight: 1.55,
              },
            },
              h('span', { style: { flex: 'none', color: DOCK_C.amberText, fontSize: 13, lineHeight: 1.35 } }, '↻'),
              h('div', { style: { minWidth: 0 } },
                h('b', { style: { display: 'block', color: DOCK_C.amberText, fontSize: 11.5, fontWeight: 650, marginBottom: 1 } }, resumeInfo.title),
                resumeInfo.note,
                h('span', { style: { display: 'block', marginTop: 2, color: DOCK_C.muted } }, resumeInfo.meta),
              ),
            ) : null,
            h('div', {
              key: 'codex-review-parallel-tail',
              'data-codex-review-parallel-tail': 'true',
              style: {
                marginTop: 16, paddingTop: 12,
                borderTop: `2px dashed ${dockTint(DOCK_C.amber, 45, DOCK_C.line) || DOCK_C.line}`,
              },
            },
              h(CodexReviewParallelSection, {
                data: parallelData,
                busy: parallelBusy,
                notice: parallelNotice,
                onAction: onParallelAction,
                prUrl: isLocal ? '' : prUrl,
                isLocal,
                snapshot,
                config: reviewConfig,
                prRefs: parallelPrRefs,
              })),
          ),
          (() => {
            // 检查修复卡片与开始/暂停/继续/终止操作只归入「轮次与日志」分区；
            // 代码审查分区的底部标准操作区（重新审查 / 刷新状态等）始终保留，不随 checkFix 消失。
            const buttons = [];
            if (isLocal) {
              if (!snapshot || (!running && status !== 'awaiting_merge')) {
                const startDisabled = actionDisabled || !effectiveRepoPath;
                buttons.push(h('button', {
                  key: 'start', type: 'button', disabled: startDisabled,
                  style: actionStyle('primary', startDisabled),
                  onClick: startReview,
                  'data-codex-review-action': snapshot ? 'restart' : 'start',
                }, busy ? '处理中…' : (snapshot ? '重新审查' : '开始审查')));
              }
              if (running) {
                buttons.push(h('button', {
                  key: 'stop', type: 'button', style: actionStyle('danger', actionDisabled), disabled: actionDisabled,
                  onClick: () => controlLocalReview('cancel'), 'data-codex-review-action': 'stop',
                }, actionBusy === 'cancel' ? '正在终止…' : '终止审查'));
              }
              if (status === 'awaiting_merge' && !confirmMerge) {
                buttons.push(h('button', {
                  key: 'merge', type: 'button', disabled: actionDisabled,
                  style: actionStyle('primary', actionDisabled),
                  onClick: () => setConfirmMerge(true),
                  'data-codex-review-action': 'merge',
                }, `并入 ${localTarget}`));
                buttons.push(h('button', {
                  key: 'skip', type: 'button', disabled: actionDisabled,
                  style: actionStyle('secondary', actionDisabled),
                  onClick: () => controlLocalReview('skip'),
                  'data-codex-review-action': 'skip',
                }, '暂不合并'));
              }
              if (status === 'awaiting_merge' && confirmMerge) {
                buttons.push(h('button', {
                  key: 'confirm-merge', type: 'button', disabled: actionDisabled,
                  style: actionStyle('primary', actionDisabled),
                  onClick: () => controlLocalReview('merge'),
                  'data-codex-review-action': 'confirm-merge',
                }, actionBusy === 'merge' ? '正在合并…' : `确认合并到 ${localTarget}`));
                buttons.push(h('button', {
                  key: 'cancel-merge', type: 'button', disabled: actionDisabled,
                  style: actionStyle('secondary', actionDisabled),
                  onClick: () => setConfirmMerge(false),
                  'data-codex-review-action': 'cancel-merge',
                }, '再想想'));
              }
              const localRefreshDisabled = refreshing || actionDisabled || busy || running || !effectiveRepoPath;
              buttons.push(h('button', {
                key: 'refresh', type: 'button', style: actionStyle('secondary', localRefreshDisabled), disabled: localRefreshDisabled,
                onClick: refreshState, 'data-codex-review-action': 'refresh',
              }, refreshing ? '刷新中…' : '刷新状态'));
              return h('div', {
                style: { flex: 'none', display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${DOCK_C.lineSoft}` },
              }, buttons);
            }
            const resumeButton = () => h('button', {
              key: 'resume', type: 'button', style: actionStyle('primary', actionDisabled), disabled: actionDisabled,
              onClick: () => controlReview('resume'), 'data-codex-review-action': 'resume',
            }, actionBusy === 'resume' ? '正在继续…' : '继续审查');
            const stopButton = () => h('button', {
              key: 'stop', type: 'button', style: actionStyle('danger', actionDisabled), disabled: actionDisabled,
              onClick: () => controlReview('cancel'), 'data-codex-review-action': 'stop',
            }, actionBusy === 'cancel' ? '正在终止…' : '终止审查');
            if (running) {
              const pauseDisabled = actionDisabled || pausing;
              buttons.push(h('button', {
                key: 'pause', type: 'button', style: actionStyle('warn', pauseDisabled), disabled: pauseDisabled,
                onClick: () => controlReview('pause'), 'data-codex-review-action': 'pause',
              }, actionBusy === 'pause' || pausing ? '正在暂停…' : '暂停审查'));
              buttons.push(stopButton());
            } else if (pausedStatus) {
              buttons.push(resumeButton());
              buttons.push(stopButton());
            } else if (status === 'interrupted') {
              buttons.push(resumeButton());
              buttons.push(h('button', {
                key: 'restart', type: 'button', style: actionStyle('secondary', actionDisabled), disabled: actionDisabled,
                onClick: startReview, 'data-codex-review-action': 'restart',
              }, busy ? '处理中…' : '重新审查'));
            } else {
              // 修复已提交但推送失败：主按钮改为「重新推送」，保留本地修复提交并续跑复审。
              const lastFix = fixRounds.length ? fixRounds[fixRounds.length - 1] : null;
              const manualAdvisoryPushCheckpoint = Boolean(lastFix && lastFix.mode === 'manual_advisory'
                && lastFix.status === 'push_failed' && lastFix.pushed === false && Boolean(lastFix.commitSha));
              const canRetryPush = snapshot && snapshot.readOnly !== true
                && lastFix && lastFix.status === 'push_failed' && lastFix.pushed === false && Boolean(lastFix.commitSha)
                && (status === 'push_failed' || (status === 'clean' && manualAdvisoryPushCheckpoint))
                && (snapshot.autoFix === true || manualAdvisoryPushCheckpoint);
              if (canRetryPush) {
                buttons.push(h('button', {
                  key: 'retry-push', type: 'button',
                  title: '保留本地修复提交并核对远端：远端未前进时直接推送；有新提交时先变基再普通推送，成功后自动进入下一轮复审；冲突时不会覆盖远端',
                  style: Object.assign(actionStyle('primary', actionDisabled), { flexBasis: '100%' }),
                  disabled: actionDisabled, onClick: () => controlReview('retry-push'),
                  'data-codex-review-action': 'retry-push',
                }, actionBusy === 'retry-push' ? '正在重新推送…' : '重新推送'));
              }
              // 只要仍有未解决的阻塞问题，就提供统一的「修复问题」按钮：沿用当前审查结论，
              // 一次修复全部未解决阻塞项，复审后停下等待再次点击；不受自动修复轮次上限约束。
              // readOnly 时模型无写权限，无法修复。具体可否修复仍以服务端校验为准。
              const pendingBlocking = ledgerIssues.filter((issue) => issue && (issue.status === 'open' || issue.status === 'still_open'));
              const canFixBlocking = Boolean(snapshot) && snapshot.readOnly !== true && !canRetryPush && pendingBlocking.length > 0;
              if (canFixBlocking) {
                buttons.push(h('button', {
                  key: 'fix-blocking', type: 'button',
                  title: `沿用最新一轮审查结论，一次修复全部 ${pendingBlocking.length} 个未解决的阻塞问题，复审后停下等待下一步；不追加预算、不新建任务、不受轮次上限约束`,
                  style: Object.assign(actionStyle('primary', actionDisabled), { flexBasis: '100%' }),
                  disabled: actionDisabled, onClick: () => controlReview('fix-blocking'),
                  'data-codex-review-action': 'fix-blocking',
                }, actionBusy === 'fix-blocking' ? '正在修复…' : '修复问题'));
              }
              if (!canRetryPush && status === 'clean' && snapshot && snapshot.readOnly !== true && fixableAdvisories.length >= 2) {
                buttons.push(h('button', {
                  key: 'fix-all-advisories', type: 'button',
                  title: `把最新一轮仍报告的 ${fixableAdvisories.length} 条非阻塞建议（${fixableAdvisories.map((item) => `#${item.no}`).join('、')}）交给模型一次修复，只提交一个提交并复审一次`,
                  style: Object.assign(actionStyle(buttons.length ? 'secondary' : 'primary', actionDisabled), { flexBasis: '100%' }),
                  disabled: actionDisabled,
                  onClick: () => setPendingFix({
                    kind: 'all',
                    jobId: snapshot.jobId,
                    issueIds: fixableAdvisories.map((item) => item.id),
                    nos: fixableAdvisories.map((item) => item.no),
                    titles: fixableAdvisories.map((item) => item.title ? String(item.title) : '未命名建议'),
                  }),
                  'data-codex-review-action': 'fix-all-advisories',
                }, actionBusy === 'fix-all-advisories' ? '正在开始…' : `✎ 修复全部建议（${fixableAdvisories.length} 条）`));
              }
              buttons.push(h('button', {
                key: 'restart', type: 'button', style: actionStyle(canRetryPush || canFixBlocking ? 'secondary' : 'primary', actionDisabled), disabled: actionDisabled,
                onClick: startReview, 'data-codex-review-action': 'restart',
              }, busy ? (snapshot ? '处理中…' : '正在审查…') : '重新审查'));
              if (dockHasBranchUpdate && dockCanUpdateBranch) {
                buttons.push(h('button', {
                  key: 'update-branch', type: 'button',
                  title: '调用 DSH Forge 原生「更新分支」把 base 合入 PR 源分支；成功后需点击「重新审查」',
                  style: Object.assign(actionStyle(buttons.length ? 'secondary' : 'primary', actionDisabled), { flexBasis: '100%' }),
                  disabled: actionDisabled,
                  onClick: openUpdateBranchDialog,
                  'data-codex-review-action': 'update-branch',
                }, '更新分支'));
              }
            }
            const refreshDisabled = refreshing || actionDisabled;
            buttons.push(h('button', {
              key: 'refresh', type: 'button', style: actionStyle('secondary', refreshDisabled), disabled: refreshDisabled,
              onClick: refreshState, 'data-codex-review-action': 'refresh',
            }, refreshing ? '刷新中…' : '刷新状态'));
            return h('div', {
              style: { flex: 'none', display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${DOCK_C.lineSoft}` },
            }, buttons);
          })(),
        );

        const renderLogEvent = (ev, groupKey, index) => {
          const key = `${groupKey}:${ev.id || ev.seq || index}`;
          const meta = DOCK_LEVEL[ev.level] || DOCK_LEVEL.info;
          const expanded = expandedEvents[key] === true;
          const technical = typeof ev.technical === 'string' && ev.technical.length > 0;
          const clock = dockClock(ev.at || ev.time);
          return h('div', {
            key,
            'data-codex-review-log-event': ev.id || key,
            'data-level': ev.level || 'info',
            style: { display: 'flex', alignItems: 'flex-start', gap: 7, padding: '5px 0', borderTop: `1px solid ${DOCK_C.lineSoft}` },
          },
            h('span', {
              'aria-hidden': 'true',
              style: { flex: 'none', width: 14, textAlign: 'center', color: meta.color, fontWeight: 700, marginTop: 1 },
            }, meta.icon),
            h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
              h('div', { style: { display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' } },
                h('span', { style: { color: meta.color, fontWeight: 600, fontSize: 11.5, lineHeight: 1.6, wordBreak: 'break-word' } }, ev.text || ev.title || ''),
                clock ? h('span', {
                  style: { marginLeft: 'auto', color: DOCK_C.dim, fontSize: 10, fontFamily: DOCK_MONO, whiteSpace: 'nowrap' },
                }, clock) : null
              ),
              ev.detail ? h('div', { style: { marginTop: 1, color: DOCK_C.muted, fontSize: 11, lineHeight: 1.6, wordBreak: 'break-word' } }, ev.detail) : null,
              ev.next ? h('div', { style: { marginTop: 1, color: DOCK_C.blueText, fontSize: 10.5, lineHeight: 1.6, wordBreak: 'break-word' } }, '下一步：' + ev.next) : null,
              technical && logMode !== 'technical' ? h('button', {
                type: 'button',
                'aria-expanded': expanded,
                'data-codex-review-log-technical-toggle': ev.id || key,
                onClick: () => setExpandedEvents((prev) => ({ ...prev, [key]: !prev[key] })),
                style: {
                  marginTop: 4, padding: 0, border: 'none', background: 'transparent', color: DOCK_C.dim,
                  fontFamily: 'inherit', fontSize: 10.5, lineHeight: 1.6, cursor: 'pointer',
                },
              }, expanded ? '▾ 收起技术详情' : '▸ 技术详情') : null,
              technical && (logMode === 'technical' || expanded) ? h('pre', {
                'data-codex-review-log-technical': 'true',
                style: {
                  margin: '5px 0 0', padding: '7px 8px', maxHeight: 180, overflow: 'auto', whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  fontSize: 10, lineHeight: 1.55, color: DOCK_C.muted, background: DOCK_C.panel,
                  border: `1px solid ${DOCK_C.lineSoft}`, borderRadius: 5,
                },
              }, ev.technical) : null
            )
          );
        };

        let logContent;
        if (logEvents.length > 0) {
          logContent = logGroups.map((group) => {
            const visible = logMode === 'technical' ? group.events : group.events.filter((ev) => ev.level !== 'technical');
            if (visible.length === 0) return null;
            let title;
            if (group.source === 'checkfix') title = group.round ? `检查修复 · 第 ${group.round} 轮` : '检查修复';
            else if (group.source === 'fix') title = group.round ? `第 ${group.round} 轮 · 自动修复` : '自动修复';
            else title = group.round ? `第 ${group.round} 轮 · 代码审查` : '代码审查';
            const techCount = group.events.filter((ev) => ev.level === 'technical').length;
            return h('div', {
              key: group.key,
              'data-codex-review-log-group': group.key,
              style: { marginBottom: 10 },
            },
              h('div', {
                style: {
                  display: 'flex', alignItems: 'center', gap: 6, padding: '3px 0 5px',
                  borderBottom: `1px solid ${DOCK_C.line}`, color: DOCK_C.text, fontSize: 11.5, fontWeight: 650,
                },
              },
                h('span', { style: { flex: '1 1 auto', minWidth: 0, wordBreak: 'break-word' } }, title),
                h('span', { style: { flex: 'none', color: DOCK_C.dim, fontSize: 10, fontWeight: 400 } },
                  logMode === 'technical' ? `${visible.length} 条` : (techCount > 0 ? `${visible.length} 条 · ${techCount} 条技术` : `${visible.length} 条`))
              ),
              visible.map((ev, index) => renderLogEvent(ev, group.key, index))
            );
          });
        } else if (logs.length > 0) {
          logContent = h('div', { 'data-codex-review-log-legacy': 'true' },
            h('div', { style: { color: DOCK_C.dim, fontSize: 10.5, marginBottom: 4 } }, '历史记录（旧格式）'),
            logs.slice(-60).map((line, index, list) => {
              const text = String(line);
              const isError = /失败|错误|异常|中止|✗|error|failed/i.test(text);
              const isOk = /通过|完成|成功|已发布|已修复|✓/i.test(text);
              const isActive = running && index === list.length - 1;
              const color = isError ? DOCK_C.redText : isActive ? DOCK_C.runText : isOk ? DOCK_C.greenText : DOCK_C.muted;
              const prefix = isError ? '✗ ' : isActive ? '▶ ' : isOk ? '✓ ' : '· ';
              return h('div', { key: index, style: { color, whiteSpace: 'pre-wrap' } }, prefix + text);
            })
          );
        } else {
          logContent = h('div', { style: { color: DOCK_C.dim } }, '暂无运行日志');
        }

        const logsPane = h('div', {
          role: 'tabpanel', 'aria-label': '轮次与日志', 'data-codex-review-pane': 'logs',
          style: {
            flex: '1 1 0', minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column',
            overflow: 'hidden', padding: 14, boxSizing: 'border-box',
          },
        },
          checkFixCard,
          checkFixActions ? h('div', {
            'data-codex-review-check-fix-actions': 'true',
            style: { flex: 'none', display: 'flex', gap: 8, marginBottom: 12 },
          }, checkFixActions) : null,
          h('div', {
            'data-codex-review-log-toolbar': 'true',
            style: { flex: 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 },
          },
            h('div', {
              role: 'group', 'aria-label': '日志显示范围',
              style: {
                display: 'inline-flex', padding: 2, borderRadius: 6, gap: 2,
                background: DOCK_C.button, border: `1px solid ${DOCK_C.line}`,
              },
            },
              [['key', '关键事件'], ['technical', '含技术输出']].map(([mode, label]) => h('button', {
                key: mode,
                type: 'button',
                'data-codex-review-log-mode': mode,
                'aria-pressed': logMode === mode,
                onClick: () => setLogMode(mode),
                style: {
                  padding: '1px 8px', borderRadius: 4, border: 'none', fontFamily: 'inherit', fontSize: 10.5,
                  lineHeight: 1.7, cursor: 'pointer',
                  background: logMode === mode ? DOCK_C.panel : 'transparent',
                  color: logMode === mode ? DOCK_C.text : DOCK_C.muted,
                  fontWeight: logMode === mode ? 650 : 400,
                  boxShadow: logMode === mode ? `0 0 0 1px ${DOCK_C.line}` : 'none',
                },
              }, label))
            ),
            h('span', { style: { marginLeft: 'auto', color: DOCK_C.dim, fontSize: 10.5, whiteSpace: 'nowrap' } },
              logEvents.length > 0 ? `${logEvents.length} 条事件` : (logs.length > 0 ? `旧格式 ${logs.length} 条` : ''))
          ),
          h('div', { style: { position: 'relative', flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' } },
            h('div', {
              ref: logRef, role: 'log', 'data-codex-review-log': 'true',
              onScroll: onLogScroll,
              style: {
                flex: '1 1 auto', minHeight: 0, overflowY: 'auto',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 10.5,
                color: DOCK_C.muted, background: DOCK_C.base, border: `1px solid ${DOCK_C.line}`,
                borderRadius: 6, padding: '10px 11px', lineHeight: 1.7, wordBreak: 'break-word',
              },
            },
              logContent,
            ),
            showJump ? h('button', {
              type: 'button',
              'data-codex-review-log-jump': 'true',
              onClick: jumpToLatest,
              style: {
                position: 'absolute', right: 12, bottom: 10, padding: '3px 10px', borderRadius: 999,
                border: `1px solid ${DOCK_C.line}`, background: DOCK_C.panel, color: DOCK_C.text,
                fontFamily: 'inherit', fontSize: 10.5, lineHeight: 1.7, cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(0,0,0,0.12)',
              },
            }, '回到最新 ↓') : null
          )
        );

        const settingsPane = h('div', {
          'data-codex-review-settings': 'true',
          style: {
            flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: 14,
            boxSizing: 'border-box', fontSize: 12, lineHeight: 1.5,
          },
        },
          h(ModelSettings, {
            config: reviewConfig,
            options: modelOptions,
            saving: configSaving,
            error: configError,
            ctx: ctx,
            onChange: (next) => { setReviewConfig(next); setConfigNotice(''); },
            onSave: saveReviewConfig,
          }),
          configNotice ? h('div', {
            role: 'status',
            style: {
              marginTop: 10, padding: '6px 9px', borderRadius: 7, fontSize: 11.5, lineHeight: 1.5,
              color: DOCK_C.greenText, background: dockTint(DOCK_C.green, 12, DOCK_C.bg),
            },
          }, configNotice) : null,
        );

        let pane = reviewPane;
        if (settingsOpen) pane = settingsPane;
        else if (activeTab === 'logs') pane = logsPane;

        const fixAll = Boolean(pendingFix && pendingFix.kind === 'all');
        const fixDialogTitle = pendingFix
          ? (fixAll ? `修复全部非阻塞建议（${pendingFix.nos.length} 条）` : `修复建议 #${pendingFix.no}`)
          : '';
        const fixDialogBody = pendingFix
          ? (fixAll
            ? `一次修复 ${pendingFix.nos.map((no) => `#${no}`).join('、')}：${pendingFix.titles.join('；')}`
            : `仅修复这一条非阻塞建议：${pendingFix.title}`)
          : '';
        const fixDialog = pendingFix ? h('div', {
          'data-codex-review-fix-modal': 'true',
          style: {
            position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 14, boxSizing: 'border-box', background: 'rgba(15, 23, 42, 0.42)',
          },
          onClick: (event) => { if (event.target === event.currentTarget) setPendingFix(null); },
        },
          h('div', {
            role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'codex-review-fix-dialog-title',
            'data-codex-review-fix-dialog': 'true',
            onKeyDown: (event) => { if (event.key === 'Escape') setPendingFix(null); },
            style: {
              width: '100%', maxWidth: 330, maxHeight: '100%', overflow: 'auto', boxSizing: 'border-box',
              padding: '14px 14px 12px', borderRadius: 12, background: DOCK_C.panel,
              border: `1px solid ${DOCK_C.line}`, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.26)',
            },
          },
            h('div', { id: 'codex-review-fix-dialog-title', style: { fontSize: 13, fontWeight: 700, color: DOCK_C.text } }, fixDialogTitle),
            h('div', { style: { marginTop: 8, fontSize: 11.5, lineHeight: 1.6, color: DOCK_C.text, wordBreak: 'break-word' } }, fixDialogBody),
            h('div', { style: { marginTop: 8, fontSize: 11, lineHeight: 1.65, color: DOCK_C.muted } }, '模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审'),
            h('div', { style: { marginTop: 6, fontSize: 10.5, lineHeight: 1.6, color: DOCK_C.muted } }, fixAll
              ? '不会自动合并 PR；一次修复只产生一个提交与一轮复审，部分建议未解决时仍保持非阻塞，不影响合并。'
              : '不会自动合并 PR，也不会改动其他未选中的建议。'),
            h('div', { style: { marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 } },
              h('button', {
                type: 'button', 'data-codex-review-action': 'fix-advisory-cancel',
                onClick: () => setPendingFix(null),
                style: {
                  padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`, background: DOCK_C.button,
                  color: DOCK_C.text, fontSize: 11.5, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                },
              }, '取消'),
              h('button', {
                type: 'button', 'data-codex-review-action': fixAll ? 'fix-all-advisories-confirm' : 'fix-advisory-confirm',
                disabled: Boolean(actionBusy),
                onClick: () => (fixAll ? controlFixAllAdvisories(pendingFix) : controlFixAdvisory(pendingFix)),
                style: {
                  padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.accent}`, background: DOCK_C.accent,
                  color: '#ffffff', fontSize: 11.5, fontWeight: 650, fontFamily: 'inherit',
                  cursor: actionBusy ? 'not-allowed' : 'pointer', opacity: actionBusy ? 0.6 : 1,
                },
              }, (fixAll ? actionBusy === 'fix-all-advisories' : actionBusy === `fix-advisory:${pendingFix.no}`)
                ? '正在开始…'
                : (fixAll ? '开始批量修复' : (pendingFix.label === '再次修复' ? '再次修复' : '开始修复')))
            )
          )
        ) : null;

        // 冲突横幅在「代码审查」「轮次与日志」两个 Tab 上方共享，始终可见。
        // 真内容冲突时在横幅上方显示「解决冲突」按钮（不重复出现在底部操作区）。
        const resolveConflictBar = (dockShowResolveConflict && !dockHasBranchUpdate) ? h('div', {
          'data-codex-review-resolve-conflict-bar': 'true',
          style: { flex: 'none', display: 'flex', justifyContent: 'flex-end', marginBottom: 6 },
        }, h('button', {
          type: 'button',
          'data-codex-review-action': 'resolve-conflict',
          disabled: !dockCanResolveConflict,
          title: '本地合并 base 并普通推送，完成后自动复审',
          onClick: openResolveConflictDialog,
          style: Object.assign(actionStyle('primary', !dockCanResolveConflict), { height: 28, padding: '0 12px', fontSize: 11.5 }),
        }, dockIsResolvingConflict ? '解决冲突中…' : '解决冲突')) : null;
        const updateBranchBarAction = dockHasTrueConflict
          ? (/^https?:\/\//i.test(dockPrHref) ? h('a', {
            href: dockPrHref, target: '_blank', rel: 'noreferrer',
            'data-codex-review-action': 'open-pr-conflict',
            style: Object.assign(actionStyle('secondary', false), {
              padding: '5px 10px',
              borderColor: dockTint(DOCK_C.red, 42, DOCK_C.line), color: DOCK_C.redText,
            }),
          }, '打开 PR 页面') : null)
          : (dockCanUpdateBranch && activeTab !== 'review' ? h('button', {
            type: 'button',
            'data-codex-review-action': 'update-branch',
            title: '调用 DSH Forge 原生「更新分支」把 base 合入 PR 源分支；成功后需点击「重新审查」',
            style: Object.assign(actionStyle('secondary', false), {
              flex: '0 0 auto', padding: '5px 10px',
              borderColor: dockTint(DOCK_C.red, 42, DOCK_C.line), color: DOCK_C.redText,
            }),
            onClick: openUpdateBranchDialog,
          }, '更新分支') : null);

        const updateBranchBar = dockIsResolvingConflict ? h('div', {
          'data-codex-review-conflict-banner': 'resolving',
          role: 'alert',
          style: {
            flex: 'none', display: 'flex', alignItems: 'center', gap: 8,
            padding: '8px 14px', borderBottom: `1px solid ${dockTint(DOCK_C.accent, 35, DOCK_C.line)}`,
            background: DOCK_BADGE.blue.bg,
            color: DOCK_C.blueText, fontSize: 11, lineHeight: 1.55,
          },
        }, h('b', null, '正在解决冲突')) : (dockHasBranchUpdate || dockHasTrueConflict) ? h('div', {
          'data-codex-review-conflict-banner': 'true',
          role: 'alert',
          style: {
            flex: 'none', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
            padding: '8px 14px', borderBottom: `1px solid ${dockTint(DOCK_C.red, 35, DOCK_C.line)}`,
            background: DOCK_BADGE.red.bg, color: DOCK_C.redText, fontSize: 11, lineHeight: 1.55,
          },
        },
            h('div', { style: { flex: '1 1 180px', minWidth: 0, wordBreak: 'break-word' } },
              h('b', null, `⚠ 与 ${dockPrInfo.baseBranch || 'main'} 有冲突`),
              dockHasTrueConflict
                ? h('span', { style: { marginLeft: 6, opacity: 0.9 } }, '刷新状态或打开 PR 页面查看最新合并状态。')
                : h('span', { style: { marginLeft: 6, opacity: 0.9 } }, '可先同步 base；内容冲突仍需人工解决，更新后请点击「重新审查」。'),
            ),
            updateBranchBarAction,
          ) : null;
        const conflictBarSection = resolveConflictBar || updateBranchBar ? h('div', { style: { flex: 'none' } }, resolveConflictBar, updateBranchBar) : null;

        const updateBranchModal = pendingUpdateBranch ? (() => {
          const methods = ['merge', 'rebase'].filter((method) => dockBranchUpdates.includes(method));
          const selectedMethod = methods.includes(updateBranchMethod) ? updateBranchMethod : methods[0];
          const missingHeadSha = !dockPrInfo.headSha;
          const cannotUpdate = methods.length === 0 || missingHeadSha;
          return h('div', {
            'data-codex-review-update-branch-modal': 'true',
            style: {
              position: 'absolute', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: 14, boxSizing: 'border-box', background: 'rgba(15, 23, 42, 0.42)',
            },
            onClick: (event) => { if (event.target === event.currentTarget) setPendingUpdateBranch(null); },
          },
            h('div', {
              role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'codex-review-update-branch-dialog-title',
              'data-codex-review-update-branch-dialog': 'true',
              onKeyDown: (event) => { if (event.key === 'Escape') setPendingUpdateBranch(null); },
              style: {
                width: '100%', maxWidth: 340, maxHeight: '100%', overflow: 'auto', boxSizing: 'border-box',
                padding: '14px 14px 12px', borderRadius: 12, background: DOCK_C.panel,
                border: `1px solid ${DOCK_C.line}`, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.26)',
              },
            },
              h('div', { id: 'codex-review-update-branch-dialog-title', style: { fontSize: 13, fontWeight: 700, color: DOCK_C.text } }, '更新分支'),
              h('div', { style: { marginTop: 8, fontSize: 11.5, lineHeight: 1.6, color: DOCK_C.text, wordBreak: 'break-word' } },
                `调用 DSH Forge 原生「更新分支」把 ${dockPrInfo.baseBranch || 'base'} 合入 ${dockPrInfo.headBranch || 'PR 源分支'}。`),
              h('div', { style: { marginTop: 6, fontSize: 11, lineHeight: 1.65, color: DOCK_C.muted } },
                '不会自动解决内容冲突、不会自动合并 PR；成功后 head 变化，需点击「重新审查」基于最新提交审查。'),
              methods.length === 0 ? h('div', {
                style: { marginTop: 6, fontSize: 11, lineHeight: 1.6, color: DOCK_C.redText },
              }, '当前平台未提供可用的自动更新分支方式，请到 PR 页面或本地人工解决冲突。') : null,
              missingHeadSha ? h('div', {
                style: { marginTop: 6, fontSize: 11, lineHeight: 1.6, color: DOCK_C.redText },
              }, '当前快照缺少 head SHA，请点击「刷新状态」后再试。') : null,
              h('div', { role: 'radiogroup', 'aria-label': '更新分支方式', style: { marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 } },
                methods.map((method) => h('label', {
                  key: method,
                  style: {
                    display: 'flex', alignItems: 'center', gap: 7, padding: '6px 8px', borderRadius: 6, cursor: 'pointer',
                    border: `1px solid ${selectedMethod === method ? DOCK_C.accent : DOCK_C.line}`,
                    background: selectedMethod === method ? DOCK_BADGE.blue.bg : DOCK_C.button,
                    color: DOCK_C.text, fontSize: 11.5,
                  },
                },
                  h('input', {
                    type: 'radio', name: 'codex-review-update-branch-method',
                    checked: selectedMethod === method,
                    'data-codex-review-update-method': method,
                    onChange: () => setUpdateBranchMethod(method),
                  }),
                  method === 'merge' ? 'merge（把 base 合入源分支）' : 'rebase（将源分支变基到 base）',
                )),
              ),
              h('div', { style: { marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 } },
                h('button', {
                  type: 'button', 'data-codex-review-action': 'update-branch-cancel',
                  onClick: () => setPendingUpdateBranch(null),
                  style: {
                    padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`, background: DOCK_C.button,
                    color: DOCK_C.text, fontSize: 11.5, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                  },
                }, '取消'),
                h('button', {
                  type: 'button', 'data-codex-review-action': 'update-branch-confirm',
                  disabled: Boolean(actionBusy) || cannotUpdate,
                  onClick: () => controlUpdateBranch({ method: selectedMethod, headSha: dockPrInfo.headSha }),
                  style: {
                    padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.accent}`, background: DOCK_C.accent,
                    color: '#ffffff', fontSize: 11.5, fontWeight: 650, fontFamily: 'inherit',
                    cursor: (actionBusy || cannotUpdate) ? 'not-allowed' : 'pointer',
                    opacity: (actionBusy || cannotUpdate) ? 0.6 : 1,
                  },
                }, actionBusy === 'update-branch' ? '正在更新分支…' : '更新分支'),
              ),
            ),
          );
        })() : null;

        const resolveConflictModal = pendingResolveConflict ? (() => {
          const headSha = pendingResolveConflict.headSha;
          const cannotResolve = !headSha || Boolean(actionBusy) || !dockCanResolveConflict;
          return h('div', {
            'data-codex-review-resolve-conflict-modal': 'true',
            style: {
              position: 'absolute', inset: 0, zIndex: 61, display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: 14, boxSizing: 'border-box', background: 'rgba(15, 23, 42, 0.42)',
            },
            onClick: (event) => { if (event.target === event.currentTarget) setPendingResolveConflict(null); },
          },
            h('div', {
              role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'codex-review-resolve-conflict-dialog-title',
              'data-codex-review-resolve-conflict-dialog': 'true',
              onKeyDown: (event) => { if (event.key === 'Escape') setPendingResolveConflict(null); },
              style: {
                width: '100%', maxWidth: 360, maxHeight: '100%', overflow: 'auto', boxSizing: 'border-box',
                padding: '14px 14px 12px', borderRadius: 12, background: DOCK_C.panel,
                border: `1px solid ${DOCK_C.line}`, boxShadow: '0 12px 32px rgba(15, 23, 42, 0.26)',
              },
            },
              h('div', { id: 'codex-review-resolve-conflict-dialog-title', style: { fontSize: 13, fontWeight: 700, color: DOCK_C.text } }, '解决冲突'),
              h('div', { style: { marginTop: 8, fontSize: 11.5, lineHeight: 1.6, color: DOCK_C.text, wordBreak: 'break-word' } },
                '本地合并 base 并普通推送，完成后自动复审。'),
              !headSha ? h('div', {
                style: { marginTop: 6, fontSize: 11, lineHeight: 1.6, color: DOCK_C.redText },
              }, '当前快照缺少 head SHA，请点击「刷新状态」后再试。') : null,
              h('div', { style: { marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 } },
                h('button', {
                  type: 'button', 'data-codex-review-action': 'resolve-conflict-cancel',
                  onClick: () => setPendingResolveConflict(null),
                  style: {
                    padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.line}`, background: DOCK_C.button,
                    color: DOCK_C.text, fontSize: 11.5, fontWeight: 600, fontFamily: 'inherit', cursor: 'pointer',
                  },
                }, '取消'),
                h('button', {
                  type: 'button', 'data-codex-review-action': 'resolve-conflict-confirm',
                  disabled: cannotResolve,
                  onClick: () => controlResolveConflict({ headSha }),
                  style: {
                    padding: '5px 12px', borderRadius: 6, border: `1px solid ${DOCK_C.red}`, background: DOCK_C.red,
                    color: '#ffffff', fontSize: 11.5, fontWeight: 650, fontFamily: 'inherit',
                    cursor: cannotResolve ? 'not-allowed' : 'pointer',
                    opacity: cannotResolve ? 0.6 : 1,
                  },
                }, actionBusy === 'resolve-conflict' ? '解决冲突中…' : '解决冲突')),
            ),
          );
        })() : null;

        return h('div', {
          'data-codex-review-panel': 'true',
          'data-codex-review-mode': isLocal ? 'local' : 'pr',
          'data-codex-review-embedded': embedded ? 'true' : 'false',
          style: {
            position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, minWidth: 0,
            background: isLocal && embedded ? 'transparent' : DOCK_C.bg,
            color: DOCK_C.text, fontFamily: 'inherit', fontSize: 12, lineHeight: 1.5, overflow: 'hidden',
          },
        },
          h('div', {
            role: 'tablist', 'aria-label': '代码审查面板',
            style: {
              display: 'flex', alignItems: 'stretch', gap: 20, height: 38, padding: '0 14px',
              borderBottom: `1px solid ${DOCK_C.line}`, flex: 'none', boxSizing: 'border-box',
            },
          },
            tabButton('review', '代码审查'),
            tabButton('logs', '轮次与日志', logCount),
            h('button', {
              type: 'button',
              onClick: () => { setSettingsOpen((open) => !open); setConfigNotice(''); },
              'aria-expanded': settingsOpen,
              'data-codex-review-action': 'model-settings',
              title: '审查模型设置（只影响代码审查）',
              style: {
                marginLeft: 'auto', alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '3px 8px', borderRadius: 6, fontSize: 11, lineHeight: 1.5, cursor: 'pointer',
                fontFamily: 'inherit', whiteSpace: 'nowrap',
                border: `1px solid ${settingsOpen ? DOCK_C.accent : DOCK_C.line}`,
                background: settingsOpen ? DOCK_BADGE.blue.bg : DOCK_C.button,
                color: settingsOpen ? DOCK_C.blueText : DOCK_C.muted,
              },
            }, '⚙ 模型设置'),
          ),
          (() => {
            const statusError = (snapshot && snapshot.error) || error;
            const statusText = statusError
              ? '✗ ' + statusError
              : (actionNotice || (isLocal && notice ? notice : '') || (actionBusy === FIX_BLOCKING_ACTION ? '正在提交修复请求…' : ''));
            if (!statusText) return null;
            return h('div', {
              'data-codex-review-status-banner': statusError ? 'error' : 'info',
              role: statusError ? 'alert' : 'status',
              style: {
                flex: 'none', padding: '8px 14px', borderBottom: `1px solid ${DOCK_C.line}`,
                background: statusError ? DOCK_BADGE.red.bg : DOCK_BADGE.blue.bg,
                color: statusError ? DOCK_C.redText : DOCK_C.blueText,
                fontSize: 11, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
              },
            }, statusText);
          })(),
          isLocal ? null : conflictBarSection,
          pane,
          isLocal ? null : fixDialog,
          isLocal ? null : updateBranchModal,
          isLocal ? null : resolveConflictModal,
        );
      }
      return {
        Overlay: function CodexReviewPrOverlay() {
          return h(CodexReviewPrOverlayBoundary, null, h(CodexReviewPrOverlayInner));
        },
        Panel: CodexReviewPrPanel,
        DockPanel: CodexReviewDockPanel,
        __parallelUi: { parallelApi, parallelHasRun, parallelSectionMeta, normalizeParallelStatusData, CodexReviewParallelSection },
      };
    }

    // Right sidebar tab identity. This mirrors forge's own resource-tab
    // contract (REVIEW_KIND / REVIEW_ID / reviewAddress in forge):
    //   - `kind` names the tab type, `id` is the registry id AND the key its
    //     body/title register under in the keyed seats.
    //   - each PR is a resource address `dsh-resource://codex-review/<url>`,
    //     so switching PRs opens a distinct tab and the body receives the URL
    //     in its navigation params — no DOM sniffing, no shared-selected-PR.
    const REVIEW_KIND = 'codex-review';
  const REVIEW_ID = 'dsh-plugin-codex-review/review';
    const REVIEW_PREFIX = 'dsh-resource://codex-review/';
    function reviewAddress(url) {
      return REVIEW_PREFIX + encodeURIComponent(url || '');
    }
    function parseReviewAddress(address) {
      if (typeof address !== 'string' || !address.startsWith(REVIEW_PREFIX)) return undefined;
      const encoded = address.slice(REVIEW_PREFIX.length);
      if (encoded === '' || encoded.includes('/')) return undefined;
      try { return decodeURIComponent(encoded); } catch (error) { return undefined; }
    }

    // Cached sidebarRight service. It is registered via reflect.provide, so
    // on a context that injects it `ctx.get` works but it is not inject-tracked;
    // probe lazily on first click and reuse. openResource(address) claims the
    // resource through the tab registry, which requires the type to be
    // registered with matching patterns/canOpen (see registerPrReviewTab).
    let cachedSidebarRight = null;
    function openRightReviewTab(ctx, url) {
      let sidebar = cachedSidebarRight;
      if (!sidebar || typeof sidebar.openResource !== 'function') {
        try { sidebar = typeof ctx.get === 'function' ? ctx.get('sidebarRight') : undefined; }
        catch (error) { sidebar = undefined; }
        if (sidebar && typeof sidebar.openResource === 'function') cachedSidebarRight = sidebar;
      }
      if (!sidebar || typeof sidebar.openResource !== 'function') {
        try { console.warn('codex-review: sidebarRight.openResource unavailable'); } catch (ignored) { /* ignore */ }
        return false;
      }
      try { sidebar.openResource(reviewAddress(url)); return true; }
      catch (error) {
        try { console.warn('codex-review: openResource failed', error); } catch (ignored) { /* ignore */ }
        return false;
      }
    }

    function createPrCardAction(ctx) {
      return function CodexPrCardAction(props) {
        const url = normalizePrUrl((props && props.url) || '');
        // Badge reflects the shared review state for this exact PR. The store
        // is keyed by URL, so multiple PR cards can coexist without clobbering
        // one another; clicking one simply marks it as the selected PR.
        const [state, setState] = useState(() => (url ? prUiStore.get(url) : null));
        // 这张卡片是当前 PR 的权威入口。挂载或 url 变化时自动把它登记为
        // 「选中的 PR」，右栏「代码审查」tab 据此加载状态。切 PR = 旧卡片卸载、
        // 新卡片挂载写入新 url —— 不再依赖 DOM 嗅探（设计 §4.2）。
        useEffect(() => {
          if (!url) return undefined;
          prUiStore.register(url);
          prUiStore.select(url);
          return undefined;
        }, [url]);
        useEffect(() => {
          if (!url) { setState(null); return undefined; }
          setState(prUiStore.get(url));
          return prUiStore.subscribe(() => setState(prUiStore.get(url)));
        }, [url]);
        const onClick = (event) => {
          if (event) {
            event.preventDefault();
            event.stopPropagation();
          }
          if (!url) return;
          prUiStore.register(url);
          prUiStore.select(url);
          writeStoredPrUrl(url);
          openRightReviewTab(ctx, url);
        };
        const status = state && state.status;
        const meta = status && STATUS_META[status];
        const color = meta ? meta.color : '#6b7280';
        const rounds = state && state.round ? ' · ' + state.round + ' 轮' : '';
        const label = meta ? (meta.label + rounds) : '用 Codex 审查';
        return h('button', {
          type: 'button',
          title: '在右侧栏打开代码审查 · ' + label,
          'aria-label': '在右侧栏打开代码审查 · ' + label,
          disabled: !url,
          onClick,
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 5, height: 24,
            padding: '0 8px', borderRadius: 6, border: softBorder, background: softBg,
            color: 'inherit', cursor: url ? 'pointer' : 'default', fontFamily: 'inherit',
            fontSize: 11.5, opacity: url ? 1 : 0.5,
          },
        },
          h('span', {
            style: {
              width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none',
            },
          }),
          h(Icon, { size: 14 }),
          label,
        );
      };
    }

    // DSH >=0.2.2-rc.3 requires retaining a session with facets:{conversation:true}
    // for its conversation assembly to run; built-in Forge review-mount.ts retains
    // without facets, leaving the PR conversation tab body empty. Hold our own
    // facet retain references for the session ids currently mounted under
    // [data-forge-review-conversation], releasing them after a grace period once
    // they leave the DOM. Pure side-effect helper (no React state, no inject change).
    function installForgeConversationFacetSupport(ctx) {
      let sessions;
      try {
        sessions = ctx && typeof ctx.get === 'function' ? ctx.get('sessions') : undefined;
      } catch (ignored) {
        sessions = undefined;
      }
      const canRetain = Boolean(sessions && typeof sessions.retain === 'function');
      const getService = (name) => {
        try {
          return ctx && typeof ctx.get === 'function' ? ctx.get(name) : undefined;
        } catch (ignored) {
          return undefined;
        }
      };

      const GRACE_MS = 5000;
      const SYNC_THROTTLE_MS = 200;
      const POLL_MS = 2000;
      const FAILED_RETRY_MS = 30000;
      const entries = new Map(); // sessionId -> { reference, releaseTimer }
      const failedAt = new Map(); // sessionId -> last retain failure timestamp
      const warnedIds = new Set();
      const unarchiveInFlight = new Set();
      const unarchiveDoneIds = new Set();
      const unarchiveWarnedIds = new Set();
      const unarchiveFailedAt = new Map(); // sessionId -> last unarchive failure timestamp
      let disposed = false;
      let observer = null;
      let syncTimer = null;
      let pollTimer = null;

      const warnOnce = (id, error) => {
        if (warnedIds.has(id)) return;
        warnedIds.add(id);
        try {
          console.warn('codex-review: forge conversation facet retain failed for ' + id, error);
        } catch (ignored) { /* ignore */ }
      };

      const releaseEntry = (id, entry) => {
        if (!entry || entries.get(id) !== entry) return;
        entries.delete(id);
        if (entry.releaseTimer !== null) {
          try { clearTimeout(entry.releaseTimer); } catch (ignored) { /* ignore */ }
          entry.releaseTimer = null;
        }
        if (entry.reference && typeof entry.reference.release === 'function') {
          try {
            entry.reference.release();
          } catch (error) {
            try { console.warn('codex-review: forge conversation facet release failed', error); } catch (ignored) { /* ignore */ }
          }
        }
      };

      const readActiveIds = () => {
        const ids = new Set();
        if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return ids;
        let nodes;
        try {
          nodes = document.querySelectorAll('[data-forge-review-conversation]');
        } catch (ignored) {
          return ids;
        }
        for (const node of nodes || []) {
          try {
            const value = node && typeof node.getAttribute === 'function'
              ? node.getAttribute('data-forge-review-conversation')
              : '';
            const id = typeof value === 'string' ? value.trim() : '';
            if (id) ids.add(id);
          } catch (ignored) { /* ignore */ }
        }
        return ids;
      };

      // A Forge chat session accidentally archived via the session.archive hotkey
      // (Ctrl+Alt+A) gets rejected by ArchivedSessionGate on send (turn/end
      // kind:"blocked" with no error). If the mounted conversation session is in
      // the client workspace snapshot's archivedSessionIds, unarchive it once.
      const restoreArchivedIfNeeded = (activeIds) => {
        const ws = getService('workspaces');
        const uiWs = getService('uiWorkspace');
        const unarchiveFn = ws && typeof ws.unarchiveSession === 'function'
          ? (id) => ws.unarchiveSession(id)
          : (uiWs && typeof uiWs.unarchiveSession === 'function' ? (id) => uiWs.unarchiveSession(id) : null);
        if (!unarchiveFn || !ws || !ws.list || typeof ws.list.getSnapshot !== 'function') return;
        let snapshot;
        try { snapshot = ws.list.getSnapshot(); } catch (ignored) { return; }
        const archived = snapshot && Array.isArray(snapshot.archivedSessionIds)
          ? snapshot.archivedSessionIds
          : (snapshot && snapshot.archivedSessionIds && typeof snapshot.archivedSessionIds.has === 'function'
            ? Array.from(snapshot.archivedSessionIds) : null);
        if (!archived) return;
        for (const id of activeIds) {
          if (!archived.includes(id)) continue;
          if (unarchiveDoneIds.has(id) || unarchiveInFlight.has(id)) continue;
          const lastFail = unarchiveFailedAt.get(id);
          if (lastFail !== undefined && Date.now() - lastFail < FAILED_RETRY_MS) continue;
          unarchiveInFlight.add(id);
          const onFailure = (error) => {
            unarchiveInFlight.delete(id);
            unarchiveFailedAt.set(id, Date.now());
            if (!unarchiveWarnedIds.has(id)) {
              unarchiveWarnedIds.add(id);
              try {
                console.warn('codex-review: failed to unarchive forge conversation session ' + id, error);
              } catch (ignored) { /* ignore */ }
            }
          };
          try {
            Promise.resolve(unarchiveFn(id)).then((result) => {
              unarchiveInFlight.delete(id);
              // Model-layer unarchive returns { ok, error } while service-layer
              // returns undefined (throwing on error); treat ok:false as failure.
              if (result && result.ok === false) {
                onFailure(result.error || new Error('unarchive rejected (ok:false)'));
                return;
              }
              unarchiveFailedAt.delete(id);
              if (!disposed) unarchiveDoneIds.add(id);
            }, onFailure);
          } catch (error) {
            onFailure(error);
          }
        }
      };

      const releaseIfStillInactive = (id, entry) => {
        if (disposed || entries.get(id) !== entry) return;
        entry.releaseTimer = null;
        if (readActiveIds().has(id)) return;
        releaseEntry(id, entry);
      };

      const sync = () => {
        if (disposed) return;
        const activeIds = readActiveIds();
        restoreArchivedIfNeeded(activeIds);
        if (!canRetain) return;
        for (const id of activeIds) {
          const existing = entries.get(id);
          if (existing) {
            if (existing.releaseTimer !== null) {
              try { clearTimeout(existing.releaseTimer); } catch (ignored) { /* ignore */ }
              existing.releaseTimer = null;
            }
            continue;
          }
          const lastFailure = failedAt.get(id);
          if (lastFailure !== undefined && Date.now() - lastFailure < FAILED_RETRY_MS) continue;
          try {
            const reference = sessions.retain(id, { source: 'codexReview', facets: { conversation: true } });
            if (!reference || typeof reference.release !== 'function') {
              throw new Error('sessions.retain returned an invalid reference');
            }
            entries.set(id, { reference, releaseTimer: null });
            failedAt.delete(id);
          } catch (error) {
            failedAt.set(id, Date.now());
            warnOnce(id, error);
          }
        }
        for (const [id, entry] of entries) {
          if (!activeIds.has(id) && entry.releaseTimer === null) {
            entry.releaseTimer = setTimeout(() => releaseIfStillInactive(id, entry), GRACE_MS);
          }
        }
      };

      const scheduleSync = () => {
        if (disposed || syncTimer !== null) return;
        syncTimer = setTimeout(() => {
          syncTimer = null;
          sync();
        }, SYNC_THROTTLE_MS);
      };

      sync();
      try {
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body) {
          observer = new MutationObserver(scheduleSync);
          observer.observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ['data-forge-review-conversation'],
          });
        }
      } catch (ignored) {
        if (observer) {
          try { observer.disconnect(); } catch (e) { /* ignore */ }
          observer = null;
        }
      }
      pollTimer = setInterval(sync, POLL_MS);

      return () => {
        if (disposed) return;
        disposed = true;
        if (observer) {
          try { observer.disconnect(); } catch (ignored) { /* ignore */ }
          observer = null;
        }
        if (syncTimer !== null) {
          try { clearTimeout(syncTimer); } catch (ignored) { /* ignore */ }
          syncTimer = null;
        }
        if (pollTimer !== null) {
          try { clearInterval(pollTimer); } catch (ignored) { /* ignore */ }
          pollTimer = null;
        }
        for (const [id, entry] of Array.from(entries)) {
          releaseEntry(id, entry);
        }
      };
    }

    let cachedParallelUi = null;
    if (typeof globalThis !== 'undefined') {
      globalThis.__CODEX_REVIEW_PR_DETECT__ = {
        elementText, inferForgeBase, normalizePrUrl,
        mergePrUrls, summarizePrForList,
        detectCurrentPrUrl, codeReviewNavIsActive, computeReviewActive,
        detectReviewListPrUrls, prUiStore, PR_UI_SELECT_EVENT,
        installForgeConversationFacetSupport,
        __getParallelUi: () => {
          if (!cachedParallelUi) cachedParallelUi = createPrOverlay({}).__parallelUi;
          return cachedParallelUi;
        },
      };
      if (!globalThis.__parallelUi) {
        Object.defineProperty(globalThis, '__parallelUi', {
          configurable: true,
          get() { return globalThis.__CODEX_REVIEW_PR_DETECT__.__getParallelUi(); },
        });
      }
    }

    // Right sidebar tab: the embedded review panel lives here instead of the
    // floating window. Registration mirrors forge's own review/changes tabs:
    // stage one registers the tab *type* into `ctx.sidebarRightTabs` with a
    // resource address contract; stage two registers its body/title into the
    // keyed `sidebar.right.pane.tab(.title)` seats under the same id.
    // `sidebarRightTabs` / `sidebarRight` are declared in this client's inject
    // array below, so they are already resolved when apply() runs.
    function registerPrReviewTab(ctx, PrPanel) {
      const disposers = [];
      let disposed = false;
      let retryTimer = null;

      function TabIcon() {
        return h('span', {
          style: { display: 'inline-flex', width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
        }, h(Icon, { size: 15 }));
      }
      function TabTitle(props) {
        const url = props && parseReviewAddress(props.address || '');
        const number = url ? (String(url).match(/(\d+)(?:\/)?$/) || [])[1] : '';
        return h('span', { title: url || '代码审查' }, number ? ('代码审查 #' + number) : '代码审查');
      }

      // `sidebarRightTabs` is published through `ctx.reflect.provide` by the
      // sidebar-owner plugin, so it is NOT part of cordis inject tracking:
      // `ctx.inject([...])` callbacks never fire for it and — critically —
      // reading the `ctx.sidebarRightTabs` property throws
      // `cannot get property "..." without inject` on this restricted client
      // context, which aborts the whole apply().  Mirror the proven workbuddy
      // pattern: only ever read it through `ctx.get()`, wrapped in try/catch,
      // and poll until the owner publishes it (plugin apply order is random).
      const TAB_RETRY_MS = 250;
      const TAB_RETRIES = 60; // ≈15s, enough to cross ui-sidebar-right's apply
      let tabDispose = null;
      let tabTries = 0;
      let registered = false;

      const tryRegisterTab = () => {
        if (registered) return true;
        let tabs;
        try {
          tabs = typeof ctx.get === 'function' ? ctx.get('sidebarRightTabs') : undefined;
        } catch (error) {
          tabs = undefined;
        }
        if (!tabs || typeof tabs.register !== 'function') return false;
        try {
          const dispose = tabs.register({
            id: REVIEW_ID,
            kind: REVIEW_KIND,
            priority: 'extension',
            title: () => '代码审查',
            // `order` must be present: guide sorting is `left.order - right.order`;
            // omitting it produces NaN and a non-deterministic position.
            guide: [{
              id: REVIEW_ID,
              kind: REVIEW_KIND,
              order: 55,
              title: () => '代码审查',
              description: () => '查看当前 PR 的 Codex 审查状态与结果',
              icon: TabIcon,
            }],
          });
          registered = true;
          tabDispose = typeof dispose === 'function' ? dispose : () => {};
          disposers.push(tabDispose);
          return true;
        } catch (error) {
          try { console.warn('codex-review: right sidebar tab type not registered', error); } catch (ignored) { /* ignore */ }
          return false;
        }
      };
      const pollRegisterTab = () => {
        retryTimer = null;
        if (disposed || tryRegisterTab()) return;
        tabTries += 1;
        if (tabTries >= TAB_RETRIES) {
          try { console.warn('codex-review: sidebarRightTabs never appeared; the right sidebar page stays hidden'); } catch (ignored) { /* ignore */ }
          return;
        }
        if (typeof setTimeout !== 'function') return;
        retryTimer = setTimeout(pollRegisterTab, TAB_RETRY_MS);
        if (retryTimer && typeof retryTimer.unref === 'function') retryTimer.unref();
      };
      if (!tryRegisterTab()) pollRegisterTab();

      const slots = ctx.slots || (typeof ctx.get === 'function' ? ctx.get('slots') : undefined);
      if (slots && typeof slots.register === 'function') {
        const registrations = [
          ['sidebar.right.pane.tab', () => slots.register({ name: 'sidebar.right.pane.tab', key: REVIEW_ID }, PrPanel)],
          ['sidebar.right.pane.tab.title', () => slots.register({ name: 'sidebar.right.pane.tab.title', key: REVIEW_ID }, TabTitle)],
        ];
        for (const [name, register] of registrations) {
          try {
            const dispose = slots.inject(name, () => {
              try { return register(); }
              catch (error) {
                try { console.warn('codex-review: rail slot registration failed', name, error); } catch (ignored) { /* ignore */ }
                return () => {};
              }
            });
            if (typeof dispose === 'function') disposers.push(dispose);
          } catch (error) {
            try { console.warn('codex-review: rail slot unavailable', name, error); } catch (ignored) { /* ignore */ }
          }
        }
      }
      return () => {
        disposed = true;
        if (retryTimer) {
          try { clearTimeout(retryTimer); } catch (ignored) { /* ignore */ }
          retryTimer = null;
        }
        for (const dispose of disposers) {
          try { dispose(); } catch (ignored) { /* ignore */ }
        }
      };
    }

    // Docked review panel: rendered through a portal into the forge page's own
    // right-hand status rail (`aside.facts`), directly below the native merge /
    // checks / review cards. It is a normal card in that rail, not a fixed
    // popup, so it never covers or replaces native forge functionality.
    function createPrDock(ctx, DockPanel) {
      return function CodexReviewPrDock() {
        const [host, setHost] = useState(null);
        const [prUrl, setPrUrl] = useState('');
        useEffect(() => {
          if (typeof document === 'undefined' || !document.body) return undefined;
          const el = document.createElement('div');
          el.id = 'codex-review-dock-host';
          el.setAttribute('data-codex-review-dock-host', 'true');
          el.style.cssText = 'display:flex;flex-direction:column;min-width:0;width:100%;flex:1 1 0;min-height:0;';
          setHost(el);
          let last = '';
          let trailing = null;
          let lastRun = 0;
          let mountedRail = null;
          let railStyleBackup = null;
          const restoreRail = () => {
            if (mountedRail && railStyleBackup) {
              try { mountedRail.style.height = railStyleBackup.height; } catch { /* ignore */ }
            }
            railStyleBackup = null;
          };
          const detach = () => {
            restoreRail();
            try { if (el.parentNode) el.parentNode.removeChild(el); } catch { /* ignore */ }
            mountedRail = null;
          };
          // The native rail is sticky with height:auto (only the merge/checks/
          // review cards). Give the rail a viewport-relative height so its last
          // child (our host) can take exactly the space left below those cards.
          // Nothing here is a fixed pixel height: it is recomputed from the
          // current viewport height and rail top on resize and every refresh.
          const fitRail = (rail) => {
            try {
              const rect = rail.getBoundingClientRect();
              const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
              const bottomGap = 24;
              const railHeight = Math.floor(viewportHeight - rect.top - bottomGap);
              if (railHeight > 0) rail.style.height = railHeight + 'px';
            } catch { /* ignore */ }
          };
          const run = () => {
            lastRun = Date.now();
            let next = '';
            let rail = null;
            try {
              // Only the forge code-review page renders a PR detail root.
              // Other pages may mention PR links in text or anchors; never let
              // those mount the review column outside the code-review page.
              const detailRoot = document.querySelector('[data-forge-review-detail]');
              if (detailRoot) {
                // Native status rail: <aside id=... class="...facts"> holding
                // the merge/checks/review cards. Append our host as its last
                // child so the review panel sits below the review card.
                rail = detailRoot.querySelector('aside[id]') || detailRoot.querySelector('aside');
                if (rail) next = detectCurrentPrUrl() || '';
              }
            } catch { next = ''; rail = null; }
            if (next && rail) {
              try {
                if (mountedRail !== rail || el.parentNode !== rail) {
                  detach();
                  railStyleBackup = { height: rail.style.height };
                  rail.appendChild(el);
                  mountedRail = rail;
                } else if (rail.lastElementChild !== el) {
                  // Keep our host after the React-managed native cards even if
                  // React appended a new card during an update.
                  rail.appendChild(el);
                }
                fitRail(rail);
              } catch { next = ''; }
            } else {
              detach();
              next = '';
            }
            if (next !== last) { last = next; setPrUrl(next); }
          };
          run();
          let observer = null;
          const schedule = () => {
            if (trailing) return;
            const wait = Math.max(120, 600 - (Date.now() - lastRun));
            trailing = setTimeout(() => { trailing = null; run(); }, wait);
          };
          try {
            if (typeof MutationObserver !== 'undefined') {
              observer = new MutationObserver(schedule);
              observer.observe(document.body, { subtree: true, childList: true, characterData: true });
            }
          } catch {
            // The interval below is the fallback when observation is unavailable.
          }
          const timer = setInterval(run, 1000);
          window.addEventListener('resize', schedule);
          return () => {
            if (observer) {
              try { observer.disconnect(); } catch { /* ignore */ }
            }
            if (trailing) clearTimeout(trailing);
            clearInterval(timer);
            window.removeEventListener('resize', schedule);
            detach();
          };
        }, []);
        if (!host || !prUrl) return null;
        return ReactDOM.createPortal(h('div', {
          'data-codex-review-docked': 'true',
          style: {
            position: 'relative', width: '100%', minWidth: 0, boxSizing: 'border-box',
            flex: '1 1 0', minHeight: 0,
            display: 'flex', flexDirection: 'column',
            background: 'var(--dsw-alias-bg-layer-1, Canvas)', color: 'var(--dsw-alias-label-primary, CanvasText)',
            border: '1px solid var(--dsw-alias-border-l2, color-mix(in srgb, CanvasText 16%, transparent))', borderRadius: 8, overflow: 'hidden',
          },
        }, h('div', { style: { flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
          h(DockPanel, { prUrl }))), host);
      };
    }

    return {
      // Do NOT declare `sidebarRightTabs` / `sidebarRight` here: they are
      // reflect.provide'd (not inject-tracked), so a declaration either
      // resolves to undefined or makes the restricted ctx proxy throw on
      // property access. registerPrReviewTab() reads them via ctx.get() only.
      inject: ['slots', 'locale', 'layout', 'uiSession', 'modelDirectories'],
      apply(ctx) {
        installReviewWording(ctx);
        const Panel = createPanel(ctx);
        const { Overlay: PrOverlay, Panel: PrPanel, DockPanel } = createPrOverlay(ctx);
        const Trigger = createTrigger(Panel, DockPanel);
        const PrCardAction = createPrCardAction(ctx);
        ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
          name: 'conversation.session.header.utilities',
          id: 'codex-review-trigger',
          order: 30,
        }, Trigger));
        // legacyOverlay: default off. The floating overlay is root-scope and
        // cannot follow PR changes; keep it only as a documented fallback.
        let legacyOverlay = false;
        try {
          legacyOverlay = window.localStorage.getItem('codex-review:legacyOverlay') === '1';
        } catch (ignored) { /* ignore */ }
        if (legacyOverlay) {
          ctx.slots.inject('shell.overlay', () => ctx.slots.register({
            name: 'shell.overlay',
            id: 'codex-review-pr-overlay',
            order: 40,
          }, PrOverlay));
        } else {
          const PrDock = createPrDock(ctx, DockPanel);
          ctx.slots.inject('shell.overlay', () => ctx.slots.register({
            name: 'shell.overlay',
            id: 'codex-review-pr-dock',
            order: 41,
          }, PrDock));
        }
        ctx.slots.inject('forge.change-request.card.actions', () => ctx.slots.register({
          name: 'forge.change-request.card.actions',
          id: 'codex-review-pr-card-action',
          order: 10,
          label: '用 Codex 审查',
        }, PrCardAction));
        // Register the tab type at apply top-level, NOT inside an effect.
        // SidebarRightTabRegistry.register() calls this.ctx.effect() on the
        // registry's host fiber; doing that while another plugin's effect is the
        // active scope silently stalls registration (see sidebar index.ts:110-117).
        registerPrReviewTab(ctx, PrPanel);
        try {
          const disposeFacetSupport = installForgeConversationFacetSupport(ctx);
          if (typeof ctx.effect === 'function') {
            ctx.effect(() => { return disposeFacetSupport; }, 'codex-review: forge conversation facet support');
          }
        } catch (error) {
          try { console.warn('codex-review: forge conversation facet support failed to start', error); } catch (ignored) { /* ignore */ }
        }
      },
    };
  },
});
