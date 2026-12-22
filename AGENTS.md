# 代码审查插件 · 开发与测试约定

## 测试门禁（强制）

每次测试、每次改动收尾、发布前，都必须跑真实 DSH 渲染冒烟；`npm test` 全绿不等于可以交付。

1. **自动化静态门禁（每次 `npm test` 自动执行）**
   - 在 `codex-review/` 执行 `npm test`，必须退出码 0。
   - 其中 `test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 必须通过。该用例静态检查 `CodexReviewDockPanel` 组件体内所有顶层 `const` 不存在声明前读取。
2. **真实 DSH 渲染冒烟（每次测试必跑，不可跳过）**
   - 启动真实或隔离 DSH 并加载当前插件；用真实浏览器打开「代码审查」页 → 进入一个 PR 详情（有审查记录的 PR 更好）。
   - 捕获 `console.error` 与页面未捕获异常（DevTools Console 或 CDP `Runtime.exceptionThrown` / `Runtime.consoleAPICalled`）。
   - 通过标准：审查面板真实挂载可见（显示 PR、状态、轮次时间线/问题或明确空态）；控制台零异常，特别不得出现 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；面板不是被静默移除。
   - 在同一会话内做基础交互：切换「倒序/正序」、打开「审查日志」Tab、切回「审查代码」Tab、展开「模型设置」；全程无新增异常。除非任务明确要求，不要点击保存、重新审查、继续修复等会触发真实模型或写入的操作。
   - 留存控制台无异常截图与面板截图；记录到 `docs/TEST_REPORT.md`。
3. **失败即阻断**：真实 DSH 冒烟失败时，不得用单测、`node --check`、原型测试或 `npm test` 通过来放行。保留原始错误/堆栈/截图，修复并补回归测试后重跑全部检查。

## 经验教训（v3.5.1 面板消失事故）

- **现象**：新版插件在真实 DSH 中整个审查面板消失，但 `npm test`、`node --check`、原型无头测试全部通过。
- **根因**：`client.js` 的 `CodexReviewDockPanel` 组件函数体先读取了模块级 `const blockStyle`，其声明却在更靠后的日志渲染段。真实 React 执行组件时触发 TDZ `ReferenceError: Cannot access 'blockStyle' before initialization`，DSH 捕获后把整个 slot 移除。
- **为什么漏检**：
  - `node --check` 只做语法检查，不执行代码路径；
  - 模拟单测/源码正则断言不运行真实 React 组件；
  - 原型测试跑的是独立 HTML 原型，不是真实 `client.js`；
  - 之前没有真实 DSH 页面挂载 + 控制台异常捕获的测试步骤。
- **规则**：
  - 组件内所有顶层 `const`（样式表、文案表、辅助函数）必须在使用之前声明；不要依赖变量提升或“运行时才走到”的侥幸。
  - 新增/调整 `client.js` 渲染代码后，除静态 TDZ 测试外，必须真实 DSH 渲染复验。
  - 不能用“静态检查通过/模拟单测通过/原型通过”替代真实运行时验证；凡是 React/DSH 客户端渲染相关改动，测试结论必须包含真实 DSH 挂载与控制台检查结果。

## 对应文档

- `docs/TEST_CASES.md` 第 17 节（`TC-RENDER-01/02/03`）与 `TC-E2E-06`、顶部「每次测试必跑门禁」。
- `docs/TEST_REPORT.md` §10（事故复盘、修复、真实 DSH 复验证据与限制）。
- `docs/PRD.md` v3.5.1 FR-01 / §9 / §10 验收项 18。
