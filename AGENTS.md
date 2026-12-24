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

## 同类教训（2026-12-22 `pendingFix.no` 空指针事故）

- **现象**：手动定向修复上线后，PR 详情页右侧审查面板再次整体消失；`npm test`、TDZ 静态门禁、会话内冒烟仍全部通过。
- **根因**：`CodexReviewDockPanel` 在 `pendingFix ? ... : null` 弹窗守卫之前无条件计算 `fixDialogTitle`/`fixDialogBody`，初始 `pendingFix === null` 时直接读 `pendingFix.no` 抛 `TypeError`，DSH 捕获后移除 `shell.overlay` slot。
- **规则**：
  - 组件体内任何可能为 `null`/`undefined` 的状态（`pendingFix`、`snapshot`、选中项等），其属性读取必须位于空值守卫内；文案、样式、辅助数据也适用，不能因为“只在弹窗里用”就放在守卫外提前计算。
  - 静态门禁只能覆盖已知模式（如 TDZ）；新增渲染分支时，同步补一个以真实空值运行的回归用例（例如 `new Function` 执行守卫前表达式），不能只加源码正则断言。
  - 面板消失 ≠ TDZ：先看真实 DSH 控制台的异常文本与 slot 崩溃日志，再决定修补方式；`node --check` 和原型测试永远不能作为放行依据。
- **bug 与需求变更的边界**：修 bug 时若顺带改变了用户可见行为（例如把「重新推送」从自动修复扩展到手动定向修复、成功后只做单轮定向复审），必须同时同步 `docs/PRD.md`、原型与 `docs/TEST_CASES.md`；先定性再动手，不要只改代码。

## 同类教训（2026-12-23 `checkFixActions` 早退误删底部按钮）

- **现象**：真实 DSH 中 PR 详情出现「检查 1 项失败 / Submission gate」时，「代码审查」分区底部按钮（重新审查、刷新状态等）整块消失；面板仍挂载、控制台零异常。
- **根因**：`client.js` 底部标准操作区 IIFE 内写了 `if (checkFixActions) return null`，本意是避免检查修复操作在「代码审查」分区重复渲染，却把同一 IIFE 里的标准底部按钮一并跳过；v3.6.16 引入，与 PRD「检查修复归入轮次与日志、代码审查保留底部标准操作」冲突。
- **规则**：
  - 控制「不重复显示某组控件」的早退/守卫必须限定在最小渲染单元内，不得放在包含其他独立入口的公共容器外层；拆分「功能归属」与「公共操作区」的渲染分支。
  - 回归用例要覆盖「守卫条件为真」时的**其他入口仍可见**，而不只断言被移动控件已消失；视觉/结构断言之外，还要在真实 DSH 里构造该状态（如 `checkFix.phase='failed'`）复验。
  - 状态相关按钮集合随阶段变化（运行中显示「暂停审查/终止审查」，非运行显示「重新审查」），断言前先确认目标状态，避免把正确行为误判为失败。

## 工程环境注意

- 工作区位于 `D:\BaiduSyncdisk\project\DSH插件\代码审查`，外部同步进程会改写工作区文件（曾导致 CI 原型布局用例偶发失败、文档被带入未预期的版本段落），且该目录不是 Git 仓库。改动前后核对文件时间戳与内容，区分自己的编辑与外部同步带入的变化；不要仅凭“我在编辑器里写过”认定文件仍是最后版本。
- 排查真实 DSH 行为前先确认它加载的是哪份 `client.js`：桌面 profile 的 `C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review` 是指向工作区的 junction，而隔离冒烟环境读取 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/client.js` 副本。修改工作区后必须先同步副本再跑冒烟，并用 SHA-256 对比确认，否则会测到旧代码并得到假失败/假通过。

## 对应文档

- `docs/TEST_CASES.md` 第 17 节（`TC-RENDER-01/02/03`）与 `TC-E2E-06`、顶部「每次测试必跑门禁」。
- `docs/TEST_REPORT.md` §10（v3.5.1 TDZ 事故复盘）、§43（`pendingFix.no` 空指针事故复盘）、§50（`checkFixActions` 早退误删底部按钮复盘与真实 DSH 复验证据）。
- `docs/PRD.md` v3.5.1 FR-01 / §9 / §10 验收项 18。
