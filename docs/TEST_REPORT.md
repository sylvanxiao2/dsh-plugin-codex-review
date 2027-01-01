# 代码审查插件测试报告

> 被测版本：`dsh-plugin-codex-review` 1.0.0（含 v1.4 PR 自动修复与审查说明评论、v1.5 真实 DSH 模型选择接线修复、v1.6 PR 审查历史、v1.7 本地审查 API 与默认隐藏聊天控件、v1.8 代码审查页 PR 自动识别/自动开始与手动入口保留、v1.9 PR 面板渲染隔离、v2.0 Codex 拒绝模型自动回退、v2.1 可见审查模型与额度耗尽回退、v2.2 DSH 模型目录读取修复、v2.3 多 PR 列表、v2.4 完整 PR URL 去重、v2.5 审查模型下拉框主题一致、v2.6 列表位置纠偏与选中 PR 作用域、v2.7 撤销并列侧栏并改为内置 PR 卡片动作、v2.8 PR 面板按上下文显示、v2.9 PR 面板只在代码审查页显示，以及 **v3.0 PR 审查面板内嵌右侧栏 tab + 卡片状态徽标，修复切 PR 后浮窗卡旧 PR**）
> 对应文档：[PRD v3.10.1](./PRD.md)（最新 §74 对应 v3.10.1；以下为历史版本引用，v3.8.10 等） · [测试用例集](./TEST_CASES.md)（最新 §74 对应第 55 节 `TC-INJECT-01~05`；以下为历史引用，第 47 节 `TC-DISCUSSION-01~10` 对应 v3.8.10 PR 未解决讨论修复闭环；第 46 节 `TC-DIFF-UTF8-01~04` 对应 v3.8.9 diff UTF-8 修复；第 45 节 `TC-FIX-FILE-OPS-01~05` 对应 v3.8.8；第 43 节 `TC-BRANCH-FIX-01~06` 对应 v3.8.6；第 42 节 `TC-NOFIX-01~06` 对应 v3.8.4；第 41 节 `TC-EXPIRE-01~06` 对应 v3.8.3） · [统一交互原型](./原型.html)（当前唯一交互原型，单文件自包含；顶部导航为「场景总览 + ①–⑦ 七个场景组 + 常规原型 · 主原型 + 常规原型 · CI 修复」；`?proto=rounds|main|ci` 三个模板可直达（分别对应轮次与日志、主原型、检查失败自动修复），`?proto=inline` 已移除） · [内嵌方案设计](./PR审查面板内嵌方案设计.md) · v3.8.3「建议目标文件不存在时自动标记为过期并禁止定向修复」的实现与验证证据见 §52（已通过）；v3.8.2「手动定向修复跳过误报旧片段」的证据见 §51（已通过）；v3.8.1「check-fix 存在时保留底部标准操作」的证据见 §50（已通过）；v3.8.0「面板冲突感知与更新分支」方案A的实现与验证证据见 §49（已通过）；v3.7.1「修复问题」请求反馈横幅的证据见 §48（已通过）；v3.6.16 生产对齐原型交互语义的证据见 §46（已通过）；v3.6.14 统一原型入口收敛的证据见 §42；v3.6.13 修复模型设置下拉样式和选项的证据见 §37；v3.6.5 会话目录解析修复的自动化与真实 DSH 证据见 §25；v3.6.7 审查面板默认显示当前会话工作区目录的证据见 §30；v3.6.8 Codex 模型目录下拉（方案确认阶段，文档/原型/用例已同步，生产实现待开发）的证据见 §32；v3.6.9 本地审查三分区工作台（方案确认阶段，文档/原型/用例已同步，生产实现待开发）的证据见 §35。
> 历史名称注记：本报告历史测试记录中出现的 `prototype.html`、`审查轮次与日志原型.html`、`PR审查面板双Tab原型.html`、`PR审查面板内嵌原型.html`、`_build_unified_prototype.mjs` 均为已清理的历史名称/命令（旧文件已删除，`?proto=inline` 不再可用）；当前唯一原型入口为 [`docs/原型.html`](./原型.html)（`?proto=rounds|main|ci`；顶部导航「场景总览 + ①–⑦ 七个场景组 + 常规原型 · 主原型 / CI 修复」）。历史记录中的测试数字、命令与结论均为当时实测，不代表旧文件仍存在或旧命令仍可执行。

> 最新回归（2026-12-31）：v3.10.1 修复 DSH 0.4.0-rc.2 下 PR 讨论修复面板「全部修复」失效——`inject` 对象写法导致宿主 pending、PR API 落入 405；自动化、隔离宿主与 QA 真实浏览器点击冒烟通过（隔离环境，点击到达插件 handler 返回前置条件 500，非 405；夹具与生产实机复验限制见 §74），见 §74；对应 PRD v3.10.1、测试用例第 55 节 `TC-INJECT-01~05`。
> 最新回归（2026-12-28）：v3.8.10 PR 未解决讨论修复闭环已实现，专项 22 项、真实 DSH 交互冒烟零异常，见 §66；v3.8.9 本地 diff UTF-8 分块解码修复见 §65；v3.8.8 DSH 修复支持删除已提交文件与新建文件见 §64。
> 最新回归：2026-12-22 17:28 手动定向修复弹窗文案引入的 `pendingFix.no` 空指针导致 PR 详情右侧审查面板再次消失，已修复并完成真实 DSH 复验，见 §43。
> 执行日期：2026-12-17（v1.x–v2.9 回归）／2026-12-18（v3.0 静态回归）／2026-12-19（v3.0.1 打开入口修复静态检查）｜ 环境：Windows 11 / Node.js v24.22.1 / Git 2.56.0 / DSH Electron GUI `http://127.0.0.1:65459`

## 1. 结论

> **阅读说明（2026-12-20，v1.0.0 发布审查）**：以下 v1.4–v3.3 段落是历史验收记录，其中“自动修复默认开启 / 自动推送 / 旧版右侧栏 tab”等描述是当时版本的行为，不代表当前默认值或当前界面。当前发布版本默认只读（`autoFix=false`、`prAutoFix=false`、`allowReviewBypass=false`），PR 详情原生右栏内嵌双 Tab 面板，模型发起的工具始终只读；以本报告顶部“v1.0.0 发布前审查”和 README 为准。

**v3.6.8（2026-12-22，方案确认阶段）**：按已确认方案完成 Codex 模型「真目录下拉」的文档、原型与用例同步——[PRD v3.6.8](./PRD.md) 更新 FR-03/FR-10/FR-11、§8.7、§10 验收项 34 与 §11 风险表；[交互原型](./原型.html?proto=main) v2.8.0 加入真实目录选项、跟随默认、自定义校验、目录缓存/不可用/加载降级与两处面板共享；[测试用例集](./TEST_CASES.md) 新增 TC-PROTO-16~19、TC-CFG-07~12 与第 26 节 TC-CDM-01~06。**本轮未改动生产代码**，原型经 `node --test test/prototype.test.mjs` 真实浏览器执行 15 项 check 全部通过，详见 §32；生产实现后的真实 DSH 渲染冒烟与 TC-CFG-12 仍为待办，不得据此宣称生产已通过。

**v3.6.9（2026-12-22，方案确认阶段）**：按已确认方案完成本地审查工作台三分区的文档、原型与用例同步——[PRD v3.6.9](./PRD.md) 更新 FR-17、§5.7、§7.6、§8.8、§10 验收项 35、§11 风险表；[交互原型](./原型.html?proto=main) v2.9.0 加入 `代码审查 / 审查日志 / 模型设置` 三分区、步骤条/轮次时间线/问题台账、日志分组与脱敏、旧快照回退；[测试用例集](./TEST_CASES.md) 第 27 节新增 TC-LOCAL-01~08。**本轮未改动生产代码**，原型经真实浏览器 18 项 check（含 3 项本地工作台用例）全部通过；完整 `npm test` 退出码 0，隔离 DSH 本地面板与 PR 详情冒烟均退出 0、控制台零异常，详见 §35。生产三分区实现、真实 DSH 三分区交互与 TC-LOCAL-08 仍为待办，不得据此宣称生产已实现。

**自动化回归全部通过：9 套测试、90 个检查项，0 失败；真实 DSH GUI、真实 DSH 模型只读审查和真实 GitHub 评论发布已验证。** v1.4 已实现并回归：开启「发现问题后自动修复」（默认）时在隔离工作副本修复、提交、推送 PR 源分支并复审；结束时向 PR 评论区发布包含总结、修复轮次、问题清单与逐轮状态的审查说明。v1.5 真实环境验收修复了客户端读取 `sessionId` 与插件注入 `modelDirectories` 的接线问题，在真实 GUI 中由 DSH 模型对 PR #43 完成只读审查，并在 GitHub 成功发布审查说明评论（见 4.4）。v1.6 新增 PR 审查历史：每次运行归档到 `pr-<hash>/history/<jobId>.json`，抽屉「审查历史」可列出历次 PR 并按记录查看完整结果。v1.7 将本地审查面板通信改为 `/codex-review/api` 同源认证 Host API，并默认关闭聊天可见的 tools/commands；Git 与非 Git 错误只在审查面板显示，不再污染普通会话。v1.8 针对“复制进代码审查页面后自动开始、不需要二次点击”修复了页面激活判断与 PR 链接识别：同时依据 `activePanelId` 与侧栏选中态，支持 GitHub/GitLab 引用文本和完整 URL；自动审查默认开启，手动按钮始终保留。**v1.9 修复 PR 抽屉引用了会话面板私有 `historyOpen` 导致的 `ReferenceError`：抽屉现在自持全部历史状态，并新增渲染错误边界；真实 DSH GUI 已确认 GitHub PR #44 的右下角抽屉、自动/手动开关、审查历史列表与返回当前审查均可见，历史共 2 条。** **v2.0 修复自动审查报错：Codex 预设 `glm-5.3` 被 ChatGPT 账号拒绝时，`auto` 模式自动回退当前会话 DSH 模型；预设模型改为留空。** **v2.1 在本地浮层与 PR 抽屉加入可见的「审查模型」设置；并修复真实 PR #44 的 Codex ChatGPT 额度耗尽（`You’ve hit your usage limit`）未回退问题：回退检测现在读取完整 stdout/stderr 与最近日志，额度/配额错误也会在 auto 模式切换到 DSH，显式 codex 保留原始错误。** **v2.2 修复 PR 抽屉 DSH 模型下拉一直显示“读取模型目录中…”：`uiSession.current` 是 `StandardSourceBinding`，SessionId 位于 `props.sessionId`，旧代码误读 `sessionId`/`key` 导致目录按空会话加载。** **v2.3 在代码审查页加入多 PR 评审列表：规范化 URL 去重（含尾部 `/`）、最多 20 项，每项独立状态与「审查」按钮，切换/启动其他 PR 不中断后台任务；自动识别、手动输入和刷新状态合并到同一列表。** **v2.4 进一步把完整 PR URL 的查询参数、`/files`、`/commits/<sha>`、GitLab MR 子页面归一到同一 PR，并用函数式状态更新消除并发合并产生的重复行。** **v2.5 修复审查模型两个原生下拉框看不到字/背景不跟随主题：控件与全部 option 显式使用 DSH 主题变量和 `Canvas` 回退；真实 DSH 深色主题中已确认引擎下拉与 DSH 模型下拉展开后文字清晰可读。** **v2.6 按用户反馈把评审列表从自动审查浮层迁到代码审查页左侧独立面板；点击 PR 通过 `codex-review:select-pr` 设为唯一审查目标，自动审查优先显式选中 URL；浮层不再包含并行列表或后台启动按钮。** **v2.7 按用户反馈撤销插件自建的「Codex PR 审查」左侧面板，不再与内置代码审查页并列；改为在 Forge 自带 PR 卡片 head 区域注册「Codex 审查」动作，点击后仍通过 `codex-review:select-pr` 限定当前审查目标，旧侧栏注册已从源码移除。** 真实 PR 自动修复/推送仍未执行，详见第 5 节。

**v2.8/v2.9 按用户反馈修复“任意对话页面都有代码审查弹窗”：PR 面板默认收起，普通对话页完全不显示；代码审查页无 PR 时只显示启动胶囊，检测到 PR 或点击内置卡片动作后展开；v2.9 进一步收紧为离开代码审查页后面板和启动胶囊都隐藏，后台任务继续，返回代码审查页恢复原有状态。**

**v3.3（2026-12-20）面板主题自适应**：用户反馈浅色主题下内嵌审查面板仍是固定深色。已将 `client.js` 内 `DOCK_C`、`DOCK_BADGE`、`CF_BADGE`、按钮、Tab 计数、来源框、步骤条、问题列表、续审提示、日志区、保存提示、模型设置按钮及 dock 根容器全部改为 DSH `--dsw-alias-*` 主题变量；状态色与底色用 `color-mix()` 随主题表面生成，模型设置的选中预设同步使用品牌色变量。`test/dock-panel.test.mjs` 新增主题契约断言（背景/边框/文字/状态 token、无固定深色表面），`test/review-stepper.test.mjs` 同步断言未完成步骤使用主题 `lineSoft`。`node --check client.js` 通过；`node test/dock-panel.test.mjs` 11 项通过；`npm test` 全量 16 个测试脚本退出码 0。已重载 DSH 并在真实浅色主题的 PR #56 内嵌面板中复核：背景、边框、正文、徽标、进度条、日志区和模型设置均随主题显示为浅色，不再出现固定深色面板（验收截图 `docs/验收截图-主题自适应浅色-20261220.png`）。

**v1.0.0 发布前审查（2026-12-20）**：包名改为可公开分发的 `dsh-plugin-codex-review`，补齐 MIT LICENSE、公开描述、发布元数据与依赖清单；收紧默认值为只读审查（`autoFix`/`prAutoFix` 默认 false，模型工具始终只读），修复提交仅暂存本轮实际改动文件，修复无改动/测试失败/推送失败时在审查说明中补充原因，新增日志脱敏，并修复工作区内容被同状态改写时指纹未变化的问题。发布包文件清单遗漏 `redact.js` 的阻断问题已修复：`npm pack` 生成 14 个文件（127,330 bytes），在干净临时目录安装 tarball 后成功 `import('dsh-plugin-codex-review')`，导出 `Config/apply/inject/name`。本地 DSH profile 已改用新包名并建立 Junction，插件重新加载后 Host/Client fiber active。全量 16 个测试脚本退出码 0；`npm audit --omit=dev` 为 0 vulnerabilities；`node --check client.js` 通过。`npm publish` 尚未执行（本机未登录 npm）；真实 CI 失败日志读取与修复推送仍建议在具备失败 Actions 的测试 PR 上做最终人工端到端验收。

**v3.2（2026-12-20）新提交自动重审**：用户反馈 PR #56 推送新提交后面板仍停在旧「已取消」，没有开始自动审查。诊断确认 `state.json` 为旧 job `pr-mxv850l0-t3ng`（head `1898602`，`cancelled`），远端 head 已是 `91d4e4e`；`autoStartPr` 仅对 `clean/issues_found/max_rounds` 比较新 head，`cancelled` 被直接复用，且内嵌面板在终态停止后只轮询 `state`。已修复 `review-service.js`：`cancelled/blocked/interrupted` 也会通过 `forge.fetchChecks` 比较最新 head，变化才启动新任务，同 head 仍保持幂等，`paused/push_failed` 保持原状态；`client.js` DockPanel 增加 12 秒节流的新 head 探测与窗口 focus 触发。新增 `test/pr-api.test.mjs` 的「取消后新 head 自动启动」和 `test/dock-panel.test.mjs` 的终态探测契约测试。`node --check client.js`、`node test/dock-panel.test.mjs`（10 项）与 `node test/pr-api.test.mjs`（14 项）通过；`npm test` 全量 16 个测试脚本通过。真机重载插件后打开 PR #56 页面，面板自动启动 job `pr-mxvfucyj-hh5z`（head `91d4e4e`），随后真实完成 3 轮自动修复并复审通过（`clean`，0 个阻塞问题），最终 head `b361fd9`，审查说明已发布。最终提交上独立执行 `npm run test:server` 为 **131 / 131 PASS**，`npm run typecheck:server` 通过，`npm run lint` 0 errors（2 个既有 warning），`npm run build:web` 通过；工作树干净，远端 PR head 与本地一致。

**v3.0.1（2026-12-19）补上 v3.0 缺失的打开入口**：真实 GUI 反馈「切换 PR 后看不到代码审查功能」，根因是只注册了右栏 tab 类型却没有任何地方调用 `openTab('codex-review')`；现改为点击 PR 卡片「用 Codex 审查 / 状态徽标」按钮时，通过 `ctx.get('sidebarRight').openTab('codex-review')` 直接打开并切到右侧栏 tab（client.js `openRightReviewTab`），并有 ctx 未就绪时的 console.warn 兜底。本轮仅做 `node --check client.js` 静态语法检查（通过）；`npm test` 因沙箱 `spawnSync git EPERM` 未能执行，真机 GUI 验收（卡片按钮能打开 tab、切 PR 仍不串）待人工复核。

**v3.0（2026-12-18）按用户反馈「不要浮窗，直接放在 PR 界面里；切 PR 相当于切页面，数据重新载入」重构交互落点：审查面板从 `shell.overlay` 右下角浮窗搬到右侧栏「代码审查」tab（与出厂「审查」「变更」并列），PR 身份改由 Forge 卡片的 `ownerProps.url`（规范化）登记，切 PR 时旧卡片卸载、新卡片登记，不再靠 DOM 嗅探当前 PR，从根上修复了「切到 ivops-stack#45 后浮窗仍显示 NovoWork/pull/3」的卡旧 PR 问题。卡片头部新增状态徽标，面板 UI 与 host RPC 复用原浮窗逻辑，host 零改动。旧浮窗默认不注册（即不再弹出），需要时通过隐藏开关 `localStorage.codex-review:legacyOverlay='1'` 回退。** **本轮 v3.0 已完成静态回归（pr-detect 15/15、pr-api 13/13、review-config 7/7、history 6/6 + 四文件 `node --check`），但真机 GUI 验收（tab 出现、切 PR/切平台不串、开关回退）尚未执行，见第 5 节遗留项；原 90 项为 v2.9 及以前的历史基线，不代表 v3.0 已全量回归。**

| 测试套件 | 命令 | 结果 | 说明 |
| --- | --- | --- | --- |
| 自动回退与修复安全 | `node codex-review/test/fallback.test.mjs` | **9 / 9 PASS** | 真实临时 Git 仓库 + 模拟 DSH 模型/Codex 探测；覆盖 DSH 审查→文本替换修复→提交→复审、只读审查、auto 优先 Codex、Codex 模型失败自动回退、Codex 额度耗尽从完整 stderr 触发回退、显式 codex 保留额度错误、预设模型留空、路径穿越与 `.git` 写入拦截、强制 DSH 模式缺少模型/服务时的明确错误 |
| PR 只读审查服务 | `node codex-review/test/pr-review.test.mjs` | **15 / 15 PASS** | 模拟 Forge、模拟 DSH 流、本地编译假 `codex.exe`；不调用真实模型或托管平台 |
| PR 审查 Host API | `node codex-review/test/pr-api.test.mjs` | **13 / 13 PASS** | 真实本地 HTTP 服务 + 模拟 Forge/可取消 DSH 流；覆盖认证路由、输入校验、并发合并、模型透传、幂等缓存、head 变化、取消/重试、防自动循环、客户端手动/自动静态契约 |
| PR 自动修复与评论 | `node codex-review/test/pr-autofix.test.mjs` | **9 / 9 PASS** | 真实本地 bare Git 远端 + 真实 clone/commit/push，模拟 Forge `submitReview` 与 DSH 流；覆盖默认修复闭环、只读、评论失败/未知、轮次耗尽、推送失败、无有效改动、head 漂移、关闭评论 |
| 交互原型 | `node codex-review/test/prototype.test.mjs` | **11 / 11 PASS** | 本机 Chrome 无头 + Node 24 原生 WebSocket/CDP；覆盖 PR 自动开始、模型回退、多 PR 列表与窄屏；零 npm 依赖 |
| PR 页面识别 | `node codex-review/test/pr-detect.test.mjs` | **15 / 15 PASS** | `node:vm` + fake DOM；覆盖 GitHub/GitLab 引用、完整 URL、侧栏激活回退、未选中不误触及、PR 面板历史状态/渲染边界、默认隐藏/仅 PR 上下文展开、尾部斜杠与查询参数/子页面去重、内置 PR 卡片动作静态契约、无并列侧栏、浮层无并行列表、显式选中优先，以及 v3.0 内嵌 tab 身份登记与旧浮窗隔离契约 |
| 审查模型配置 | `node codex-review/test/review-config.test.mjs` | **7 / 7 PASS** | 模拟 DSH 配置编辑服务；覆盖默认值、校验与持久化、两个 Host API 的 config 动作、配置覆盖临时选择、双面板可见、PR 抽屉 sessionId 读取，以及主题一致的下拉框 option 样式 |
| PR 审查历史 | `node codex-review/test/history.test.mjs` | **6 / 6 PASS** | 临时状态目录 + 模拟 Forge/DSH/Forge API；归档、列表、详情、异常文件隔离、参数校验、save 写盘 |
| 本地审查 Host API | `node codex-review/test/review-api.test.mjs` | **7 / 7 PASS** | 真实本地 HTTP 服务 + 模拟服务；认证路由、state/start/cancel/skip/二步 merge、非 Git 400、模型透传、客户端与入口默认隐藏聊天控件 |
| 合计 | `npm --prefix codex-review test` | **90 / 90 PASS** | 退出码 0；另 `node --check` 检查 `review-service.js`、`index.js`、`pr-api.js`、`client.js` 通过 |

## 2. 自动化覆盖

### 2.1 回退与修复安全（7 项）

- `PASS fallback review+fix`：无 Codex 时自动回退 DSH，审查→修复→提交→复审进入 `awaiting_merge`（1 次提交、2 次审查、1 次修复）。
- `PASS dsh read-only review`：强制 `engine=dsh` 的只读审查返回 `issues_found`，不修改代码。
- `PASS auto prefers Codex when available`：存在 Codex 时 auto 优先 Codex。
- `PASS DSH edit path guard`：路径穿越和 `.git` 元数据写入被拒绝。
- `PASS engine error messages match forced DSH mode`：强制 `engine=dsh` 时分别提示“DSH 模型服务不可用”和“当前会话没有已选择的 DSH 模型”，便于定位真实接线问题。
- `PASS auto falls back to DSH on Codex model failure`：Codex CLI 存在但账号拒绝 `glm-5.3` 时，auto 从 codex 切到 dsh，最终 `status=clean`。
- `PASS Codex preset leaves model to local CLI configuration`：`cordis.patch.yml` 的 `model` 为空串且不含 `glm-5.3`，避免再次强制使用账号不支持的模型。

### 2.2 PR 只读审查（15 项）

- **引擎与只读边界**：DSH 回退 + `suggested fix` 别名规范化 + 提示注入边界；仅非阻塞建议时通过；auto 优先 Codex；验证 `--ephemeral -s read-only --skip-git-repo-check` 且 `allowBypass=false`；Codex `-o` 输出读取。
- **真实进程边界**：编译假 `codex.exe` 并真实 `spawn`，37,321 字符 prompt 通过 stdin 传递，argv 中无 prompt。
- **Forge 输入与错误**：not-found、rate-limited、empty-diff 均映射为明确阻塞错误；描述读取失败非致命；80,000/8,000 字符预算截断；非法输入、缺失服务与不可用引擎被拒绝。
- **任务生命周期**：等待终态、重复启动拒绝、取消与重跑、读取阶段取消、状态持久化与 `interrupted` 恢复、`dispose` 中止运行中任务。

### 2.3 交互原型（10 个场景，15 项 check）

- 1440×900 初始桌面视图、入口打开、dialog/aria 语义，无页面异常；截图 [prototype-desktop.png](./assets/prototype-desktop.png)。
- Codex 完整流程到 `awaiting_merge`，验证修复提交、第一次点击仅进入二次确认、返回、再次确认合并、展开详情显示 findings 与日志。
- DSH 自动回退场景完成到 `awaiting_merge`，显示 DSH 引擎。
- 非 Git 场景显示橙色提示，输入有效 Git 路径并切换后恢复可审查。
- 运行中取消、Esc 与关闭按钮。
- 390×844 窄屏面板不超出视口；截图 [prototype-mobile.png](./assets/prototype-mobile.png)。
- **v3.6.8 新增**：Codex 模型下拉跟随 CLI 默认、显式选择目录模型并生效（隐藏型号不出现）；自定义模型空值/空白校验、主面板与 PR 抽屉双向同步、DSH-only 保留值后恢复；目录 cached / unavailable / loading / ready 四态降级且不清除已保存选择；DSH 设置保存与修复中显示仍正常。

### 2.4 自动 PR 审查 Host API（13 项）

- **路由与输入边界**：验证 `webServer.register` 使用 exact 路径 `/codex-review/pr-api`、`auth:'required'`；GET 返回 405 + `Allow: POST`；text/plain 返回 415；空体、坏 JSON、数组、未知 action、缺 URL、非法 modelSelection、坏 URL 返回 400；超过 32KB 返回 413；无记录 state 返回 200 且 `snapshot:null`；无记录 cancel 返回 404。
- **自动任务与模型透传**：两个并发 `auto` 请求共享同一 jobId，Forge 只检查一次、LLM 只调用一次，并将 `{provider,model,reasoningEffort:'medium'}` 传入流请求；运行中显式 `start` 返回 409；`state` 最终返回 `issues_found`、1 条 finding/1 条 blocking。
- **幂等与防循环**：同一 head 再次 auto 直接复用已完成 jobId 与结果（不重新 diff、不重调 LLM）；head 改变才启动新 job 并审查新提交；`cancel` 中止运行并进入 cancelled，随后 auto 不重跑；显式 `start` 可在取消后重试；Forge 失败保持 blocked 终态直到显式重试；head 检查异常时保留上次已完成结果；静态检查客户端只用同源 API、自动调用 `auto`、无 backdrop、无 `runPrCommand`。

### 2.5 PR 自动修复与审查说明（9 项，v1.4 新增）

- **显式开启后的自动修复闭环（历史条目，当前默认只读）**：首轮 high 问题→修复→提交→普通 push 到源分支→复审 clean；`fixRounds=1`、`reviewRounds>=2`、最终评论 `headSha` 等于修复提交，正文含总结/修复轮次/问题清单/已修复状态与署名。
- **只读保留并仍说明**：显式 `autoFix=false` 得到 `issues_found`、`fixRounds=0`，不改不推远端，`commentStatus=published`。
- **评论失败不翻案**：`submitReview` 失败时 `status=clean`、`commentStatus=failed`、`commentError=failed: HTTP 502 Bad Gateway`；无法识别结果时 `commentStatus=unknown` 并提示人工确认。
- **轮次与推送异常**：`maxRounds=1` 用尽为 `max_rounds` 并发布未解决问题；push 失败为 `push_failed`，本地修复提交保留且评论发布说明；修复无文件改动为 `blocked`、不提交不推送、`fixRounds=0`、仍发布说明。
- **防误推与可配置**：head SHA 不一致在修复前 `blocked`，修复调用 0 次、远端 head 不变、仍发布中止说明；`prComment=false` 不调用 `submitReview`、`commentStatus=disabled`，结论仍 clean。
- **状态一致性**：评论发布中 `commenting=true`，`statusPr` 等待发布完成；测试通过 `waitTerminal` 等到的终态 `commenting=false`。

### 2.6 PR 审查历史（6 项，v1.6 新增）

- **分别归档**：同一 PR 多次运行分别写入 `pr-<hash>/history/<jobId>.json`；每次 `save()` 都落盘，不覆盖前次记录。
- **列表与排序**：`listPrHistory()` 扫描所有 `pr-*` 目录，合并活跃 `state.json` 与归档文件并按 jobId 去重，按开始时间倒序；损坏的单个历史文件被忽略，不影响其余记录；`limit/total` 返回正确。
- **历史详情**：`getPrHistoryEntry(jobId)` 对已知 jobId 返回完整快照；不存在时返回明确错误。
- **遗留状态归一**：历史中的 `status:'running'` 归一为 `interrupted`、phase done，并提示可重新启动审查，不把已中断任务显示为运行中。
- **Host API**：`history` 不需 PR URL，`history-detail` 需要合法 `jobId`；列表/详情均返回完整快照，缺少 jobId/未知 jobId/GET 分别返回 400/404/405。
- **写盘验证**：真实 `save()` 调用后确认 history 目录与 JSON 文件存在，日志写盘失败不会导致审查状态机异常。

### 2.7 代码审查页 PR 识别与自动开始（5 项，v1.8 新增）

- **GitHub 引用文本**：`octo/demo #44` 配合页面 GitHub 链接被归一为 `https://github.com/octo/demo/pull/44`。
- **GitLab 引用文本**：`team/app!17` 配合页面 GitLab 链接被归一为 `https://gitlab.example/team/app/-/merge_requests/17`。
- **完整 URL**：正文中的 `https://github.com/octo/demo/pull/9` 被直接识别。
- **页面激活回退**：侧栏「代码审查」为 active 时，即使 `activePanelId` 仍是 `conversation`，`computeReviewActive()` 仍返回 true；未选中时不误触。
- **原型自动开始**：`remote-pr` 场景加载后无需点击即进入审查并到达 `awaiting_merge`，同时显示 PR 识别提示；原手动入口与其他场景继续通过。

### 2.8 内置 PR 卡片动作与选中 PR 作用域（7 项，v2.3–v2.7）

- **URL 规范化去重**：`https://github.com/o/r/pull/43/` 与该 PR 的无尾斜杠 URL 归一为同一个键，持久化列表不会重复；本地存储最多保留 20 项。
- **完整 URL 子页面去重**：`/pull/43/files`、`/pull/43/commits/<sha>#discussion`、`?notification_referrer_id=...` 与 GitLab `/-/merge_requests/N/diffs` 均归一到基础 PR URL；并发检测通过函数式 `setPrList` 合并，避免 stale 闭包生成重复行。
- **列表摘要**：状态、PR 编号、标题、分支和回退 URL 从快照提取；无快照时从 URL 生成可读的 `#N` 条目。
- **选中作用域**：每个内置 PR 卡片上的「Codex 审查」点击后通过 `codex-review:select-pr` 设为唯一审查目标；自动审查优先显式选中 URL，未选中时才回退 DOM 检测；切换 PR 不取消其他任务的既有运行状态。
- **位置纠偏**：PR 抽屉不再包含「评审列表」、每项「审查」按钮或后台启动入口；原型在左侧侧栏渲染 4 行列表，无头 Chrome 断言通过，并验证点击行可改变选中项。

## 3. 测试中发现并修复的问题

| 问题 | 影响 | 处理 |
| --- | --- | --- |
| 仅非阻塞 findings 时 verdict 不一致 | 可能把仅有建议的审查显示为阻塞 | 以归一化后的 `blocker/high` 集合决定 verdict/status |
| 合并前未完整校验审查快照与分支 | 审查通过后代码漂移仍可能被合并 | 合并前校验当前分支、目标分支、修复提交指纹及工作区状态 |
| 取消任务可能误杀其他仓库子进程 | 并发仓库间相互影响 | 子进程按 job 归属跟踪，仅终止目标任务 |
| 无记录提示仍指向旧入口 | 引导文案过期 | 更新为标题栏「代码审查」入口 |
| PR advisory 统计用对象身份比较 | 经 JSON 克隆的 snapshot 统计恒为 0 | 按 `findings.length - blocking.length` 计算 |
| PR 描述读取 failure 被静默忽略 | 用户不知道描述未参与审查 | 记录“读取 PR 描述失败，已忽略”日志 |
| Codex 审查返回 `suggested_fix` 等下划线别名 | 修复建议为空，影响自动修复提示质量 | 归一化兼容连字符/驼峰/下划线别名，并加回归断言 |
| v1.3 将选中 PR 改为强制自动发起，导致手动审查入口弱化 | 不符合“保留手动审查，不能只有自动审查”的要求 | 「开始审查 / 重新审查」按钮始终保留并调用 `start`，用户可取消勾选「自动审查」回到纯手动；v1.8 按用户最新要求把默认改回自动开始，但手动入口与静态契约继续保留 |
| 实机评审列表中同一 PR #43 出现两次 | 自动识别 URL 带尾斜杠，手动/历史 URL 不带，按原始字符串入列 | `normalizePrUrl` 去除尾部 `/`；读取本地列表、列表摘要、选择、启动、刷新全部使用规范 URL；新增 3 项去重/摘要/列表契约测试 |
| 页面重渲染/插件重载可能重复发起自动任务 | 可能重复读取 Forge 或重复调用模型 | 客户端以 `detectedUrl|sessionId` 去重；Host `autoStartPr` 同 head 复用运行中或已完成任务；新增并发与幂等回归 |
| 取消或 Forge 失败后自动 effect 可能再次触发 | 可能形成无限重试循环 | 自动模式对 cancelled/blocked 等终态返回原任务；只有用户显式 `start` 才重试；新增防循环测试 |
| 旧 PR 浮层带背景遮罩，阻止继续查看 PR 页面 | 自动触发会打断用户浏览与评审 | 改为右下角非模态抽屉，无 backdrop；关闭仅收起；真实 GUI 验证收起/展开与后台状态 |
| PR 自动修复完成后到评论发布之间存在终态窗口 | 状态轮询可能在评论出现前停止，界面看不到审查说明 | 新增 `prCommentPending`，发布前也返回 `commenting:true`，`startPr/autoStartPr/statusPr` 统一等待或拒绝并发；`pr-api` 测试关闭自动修复以聚焦原职责，新增 `pr-autofix` 测试专门验证等待与发布 |
| PR 默认开启自动修复使旧 API 测试向不可写地址 clone 报 EBUSY | 原有只读 API 回归失败 | 将只读 API 测试显式设为 `prAutoFix:false`，默认自动修复行为由 `pr-autofix` 覆盖；全量 47 项通过 |
| PR 自动修复工具文档声称可传 `testCommand` 但工具 schema 未暴露 | 工具无法覆盖配置中的测试命令 | `codex_review_pr_start` 增加可选 `testCommand` 字符串参数并透传 `service.startPr`；PRD 明确 Host API 仅接受 `autoFix/maxRounds`，测试命令来自配置或工具 |
| `pr-autofix` 首轮回归出现一次竞态失败（期望评论提交计数为 1，实际 0） | 测试在 `commenting=true` 但异步 `update` 尚未调用 `submitReview` 的瞬间断言，属于测试不稳定 | 移除发布前的过早断言，保留发布期间并发复用、终态等待与最终 `submissions.length===1` 断言；全量 47 项通过，单独重复运行 `pr-autofix` 3 次均 9/9 PASS |
| 真实 GUI 强制 `engine=dsh` 审查 PR 时提示“当前会话没有已选择的 DSH 模型” | 真实 DSH 回退不可用，界面看似已选模型却无法审查 | 客户端读取了 `binding.key` 而非 DSH `SessionBinding.sessionId`；改为优先读取 `binding.sessionId` 并兼容 `binding.key`；`pr-api` 继续覆盖模型透传 |
| 真实客户端插件未声明 `modelDirectories` 注入 | `ctx.modelDirectories` 不可用，无法读取当前会话模型 | 客户端插件 `inject` 增加 `'modelDirectories'`；重载并刷新后真实 GUI 成功显示并调用 DSH 模型 |
| 强制 DSH 模式缺少模型时错误提示仍称“未找到 Codex CLI，且…” | 用户误以为问题在 Codex CLI | `review-service.js` 按 `dsh` 与 `auto` 区分提示，并新增 fallback 回归断言 |
| v1.6 新增历史归档写盘后，终态与评论发布之间的窗口变长，自动化观察到 `commenting:true` 但 `commentStatus:'none'` | 审查说明尚在发布时，派生状态不够一致 | `snapshot()` 在 `job.pr` 且 `prCommentPending(job)` 时把 `snapshot.commentStatus==='none'` 显示为 `pending`；真实 job 状态不变，`pr-autofix` 回归全绿 |
| 用户反馈审查完的 PR 找不到、需要查看历史 | 重新审查后无法回看旧结果和评论状态 | 每次运行归档到 `history/<jobId>.json`，新增 `listPrHistory/getPrHistoryEntry`、Host API `history/history-detail`、抽屉「审查历史」列表与详情，并新增 6 项自动化 |
| 复制到代码审查页的 PR 无法自动开始，且页面切换后抽屉不出现 | `activePanelId` 不随 Forge 面板切换；选中 PR 只显示 `owner/repo #N` 文本而非 URL | `computeReviewActive()` 同时读取 `activePanelId` 与侧栏选中态；`detectCurrentPrUrl()` 归一 GitHub/GitLab 引用文本、完整 URL 与页面 PR 链接；自动审查默认开启，手动按钮保留；新增 PR 识别单测与原型场景 |
| 用户反馈普通对话显示 `[代码审查] 当前目录不是 Git 仓库...` 错误 | 审查错误作为工具结果污染对话 | 本地审查面板改走 `/codex-review/api` 同源认证 Host API；`exposeChatControls` 默认 `false`，tools/commands 仅在显式开启时注册；Git 错误写入面板 notice/error，不进入会话转录 |

## 4. 真实环境验证（v1.3 历史记录与 v1.5 复验）

> 4.1–4.3 为 v1.3 自动触发版本的真实验证证据，用于证明真实 DSH 会话/Codex/PR 链路曾可用。v1.4 已改变默认触发方式与 PR 写操作能力，因此其中“无需点击自动发起”“只读/不评论”的描述不代表当前默认行为。v1.5 对真实 GUI 手动只读与真实 DSH 模型评论发布重新做了验收（见 4.4）。

### 4.1 本地审查

- 真实 Codex CLI 在临时 Git 仓库检出故意引入的 SQL 注入与明文密码问题，生成修复并提交，复审流程进入 `awaiting_merge`；真实运行暴露了 `suggested_fix` 别名漏解析，已修复并回归。
- 在真实 DSH 会话中临时切到 DSH 模型，完成审查→修复→提交→复审并进入 `awaiting_merge`（未执行合并）；验证后已恢复 `engine: auto`。

### 4.2 代码审查页与真实 PR

- DSH 左侧「代码审查」打开 Forge 评审页，真实显示 PR #43（`sylvanxiao2/livops-stack`）。改造后重新加载插件，页面上的当前 PR 被自动识别，右下角自动展开非模态抽屉并读取到该 PR 的既有审查结果；收起后胶囊显示 `自动审查 · 发现阻塞问题`，点击可重新展开。
- 真实触发 Codex CLI 引擎审查 PR #43：进程命令行为 `codex exec --ephemeral -s read-only -C <state>/codex-workdir -m glm-5.3 --skip-git-repo-check --output-schema ... -o ...`，无 prompt argv、无 bypass；状态目录 `~/.dsh/codex-review/pr-a7d2526296b13671/`。
- 真实抽屉确认显示 PR 编号/标题/分支/增删行数/作者、`Codex CLI（codex.exe）`、摘要、finding、截断警告（PR 2,125 行新增，超过 80,000 字符预算）与「重新审查/刷新状态」；最终缓存态截图 [pr-auto-review.png](./assets/pr-auto-review.png)。
- 最终结果：见下方“真实 PR 运行结果”记录。

### 4.3 自动触发专项真实验收

1. 重载插件后 `plugin_manager` 两次变更均为 `application:"applied"`、`warnings:[]`。未登录 `curl -X POST http://127.0.0.1:50659/codex-review/pr-api` 返回 `401 Unauthorized`，确认同源 API 已在真实 Host 注册且受认证保护。
2. 为排除旧缓存干扰，先备份 `~/.dsh/codex-review/pr-a7d2526296b13671/state.json`，再删除状态文件并重载插件。**未点击「重新审查/开始审查」**；约 1.8 秒内 CUA 无障碍树已出现 `Window "自动代码审查"`、`Button "取消审查"`、`Text "审查中 · Codex 正在审查 PR #43…"`，截图为运行中抽屉。磁盘新状态 `jobId=pr-mxqy4u25-e4ov`、`status=running`、`phase=reviewing`、`engine=codex`、`engineLabel=Codex CLI（codex.exe）`、`startedAt=2026-12-17T02:34:40.301Z`，且存在真实 `codex.exe` 子进程。这证明自动链路不依赖按钮点击或对话 slash command。
3. 通过无障碍 `invoke` 点击真实「取消审查」；约 1.8 秒内界面变为「已取消」「PR 审查已取消。」，按钮变为「重新审查」；磁盘状态 `jobId=pr-mxqy4u25-e4ov`、`status=cancelled`、`finishedAt=2026-12-17T02:35:00.188Z`。
4. 还原备份的已完成状态并再次重载插件，真实抽屉恢复显示「重新审查」「发现阻塞问题」以及原审查摘要；截图 [pr-auto-review.png](./assets/pr-auto-review.png)。因此自动模式的真实运行态、取消收敛、终态缓存恢复均已实机验证；下方 11 分 19 秒的完整终态结果由改造前真实任务产出并备份恢复，未在自动模式下重新等待一次完整终态。DSH 自动回退仍由自动化与上一轮真实 DSH 会话回退证据覆盖。

<!-- REAL_PR_RESULT_START -->
**真实 PR 运行结果（通过，发现真实问题）**

- 任务：`sylvanxiao2/livops-stack#43`，`codex/training-dashboard → main`，head `5f39e0d014`，`+2,125 / -4`；开始 `10:03:24`，完成 `10:14:43`，耗时 **11 分 19 秒**，日志 80 行，Codex tokens used `191,295`。
- 最终状态：`status=issues_found`、`phase=done`、`verdict=issues`、`findings=1`、`blockingFindings=1`、`error=null`。
- Finding（high）：`portal/api/training_assets/model.js:128` — **Effective/active rates use the synced subset instead of the documented cohort total**。PR 文档与契约规定有效/活跃率的分母应为上月实际在岗总人数（cohort），`goalStats` 却用 `achieved / synced`；例如 cohort=3、已同步 2、达标 1 时页面算 50%，而契约应为 1/3（33.3%）。建议改为 `ratio(achieved, cohort.length)` 或传入的总人数，并保留 synced/pending/complete 独立展示，同时更新错误固化了该分母的测试与文案。
- 结论带截断提示：PR 新增行超过预算，模型摘要明确“仅基于可见变更”；插件未对远端仓库执行任何修复、提交、推送、合并或评论。
- 运行观察：Codex 子进程尝试调用用户配置中的 `codex_apps/github.*` MCP 工具（如 `github.get_repo`），日志记录 `MCP tool ... is not available to the model`，未产生远端写操作。插件本身只启用 Codex 的 `-s read-only` 沙箱并禁止 bypass；若用户环境中配置了可写的 MCP 工具，CLI 仍可能看到它们，这是后续可加固项（例如显式禁用 MCP/工具或提供受限 profile）。
<!-- REAL_PR_RESULT_END -->

### 4.4 v1.5 真实 GUI、DSH 模型与 GitHub 评论复验（通过）

- **触发方式**：插件重载后，在真实 DSH GUI 的「代码审查」PR 抽屉中确认「自动审查当前 PR」与「发现问题后自动修复并推送」均关闭（界面显示 `手动模式 / 只读`），点击「重新审查」。未启用自动修复，未修改或推送任何远端代码。
- **真实 DSH 模型链路**：临时以 `engine: dsh` 验证回退，引擎显示 `DSH 模型（workbuddy-global/deepseek-v4.1-flash-sg）`；约 80 秒完成，`status=clean`、`phase=done`、`reviewRounds=1`、`fixRounds=0`、`findings=1`（`medium`，非阻塞）、`autoFix=false`、`readOnly=true`。验证后已将 `cordis.patch.yml` 恢复为 `engine: auto` 并重载，界面仍保持手动只读。
- **审查内容**：真实 DSH 模型摘要为“可见改动整体逻辑正确，未发现阻断性缺陷；仅有一处 KPI 统计口径与新增文档/PR 说明不一致（非阻断）。”唯一 finding（medium）指出 `portal/api/training_assets/model.js:129` 的有效率/活跃率分母使用“已同步人数”而非口径文档中的“上月实际下组人数”（`goalStats()` 返回 `ratio(achieved, synced)`），建议确认口径后改代码或文档/测试。PR 新增行 2,125，差异共 106,792 字符，超过 80,000 字符预算，日志明确记录截断后送审；结论只覆盖可见差异。
- **真实评论发布**：`commentStatus=published`，`commentUrl=https://github.com/sylvanxiao2/livops-stack/pull/43#pullrequestreview-6384434046`。用 `gh api repos/sylvanxiao2/livops-stack/pulls/43/reviews` 核对 review `6384434046`：用户 `sylvanxiao2`、状态 `COMMENTED`、提交 `5f39e0d01436edad7fc62e7c02af286ad25dc098`、时间 `2026-12-17T03:12:28Z`。正文包含「代码审查说明」、审查引擎、审查提交、修复轮次“已执行 0 轮（上限 3 轮，已提交 0 个修复提交）”、最终状态、分支、总结、修复记录（未启用自动修复）、问题清单（MEDIUM 表格行）、非阻塞建议数量、截断提示与插件署名。
- **界面终态**：真实 GUI 显示 `手动模式 / 只读`、`审查通过`、`引擎 DSH 模型（workbuddy-global/deepseek-v4.1-flash-sg）`、`审查说明已发布到评论区`、`查看评论 ↗`、`预览审查说明`、`审查发现 0 个阻塞 · 1 条建议`、finding 详情与 `运行日志（7）`；页面刷新后保持手动只读且结果仍在。
- **本机 Codex 限制的后续修复**：同一真实 PR 上 Codex 路径两次失败，日志为 `The 'glm-5.3' model is not supported when using Codex with a ChatGPT account.`，当时任务进入 `blocked`；v2.0 已把预设模型改为空串，并为 auto 模式增加 Codex 运行时失败自动回退 DSH 的处理。v2.1 又复现了真实 PR #44 的 `You’ve hit your usage limit. Purchase more credits` 失败：旧逻辑只读取被截断到 1200 字符的 stderr，额度错误位于末尾而被漏判；现已改为抛错携带完整 stdout/stderr，并把最近日志纳入回退检测。自动化用例验证通过。该真实 PR 未在 v2.1 修复后重新触发，避免再次发布 GitHub 评论。

## 5. 未覆盖与已知限制

- 测试用例集是设计目标全集；本次自动化实际执行的是上列 84 个可复现检查项（9 + 15 + 13 + 9 + 6 + 9 + 6 + 7 + 11），未把目标用例逐条全部自动化。真实模型输出具有随机性，不等于对所有语言/仓库无漏报。
- **v1.5 真实 GUI 已验证，但只覆盖手动只读路径**：通过 UIA 无障碍树确认了手动默认、自动修复开关、DSH 引擎、审查结果与评论链接/预览入口的实际渲染；真实模型审查未发现阻塞，因此真实 GUI 下“修复轮次 > 0 / 未解决问题 / 评论失败”等非 happy path 的渲染仍由 `pr-autofix` 自动化（模拟 Forge 与 DSH 流）覆盖，未截图复验。
- **v1.6 审查历史抽屉尚未截图复验**：历史持久化、列表/详情 API、旧状态归一和 6 项自动化已通过。此前真实 GUI 会话中 PR 抽屉未出现，根因是 `activePanelId` 未随 Forge 面板切换且选中态只有 `owner/repo #N` 文本；v1.8 已补充侧栏激活回退与引用文本识别并重载插件，但本轮尚未再次取得历史列表/详情的截图证据。历史 UI 继续由 `history.test.mjs` 与 `pr-api.test.mjs` 的静态/API 契约覆盖。
- **未对真实 PR 执行自动修复或推送**：`pr-autofix.test.mjs` 的 Git clone/commit/push 是真实本地进程，但远端是本地 bare 仓库，Forge `submitReview` 与 DSH 模型是模拟；真实 DSH 只读审查已向真实 GitHub PR 发布过一条审查说明评论，但真实账号的 push 权限、真实模型修复质量与耗时、修复后复审到 clean 的完整闭环尚未在真实 PR 验证。上线真实仓库前建议在测试 PR 上先关闭自动修复做只读审查与评论确认，再开启修复。
- 真实环境历史验收只覆盖 v1.3 自动触发、真实 Codex 子进程启动、取消与缓存恢复；完整终态（11 分 19 秒）复用改造前真实任务产出并恢复展示，未在自动模式下再消耗一次完整模型运行。
- 原型自动化是 7 个关键冒烟场景，不是 `TEST_CASES.md` 中全部 PROTO 用例的逐条执行；未自动验证所有失败场景动画与键盘焦点循环。
- 远程 PR 的自动化使用模拟 Forge/DSH/Codex；真实 PR 冒烟使用本机 Codex CLI（本机模型账号受限）与真实 DSH 模型只读审查。未在 GitLab 等其他托管平台实机验证。
- **当前发布版本（v1.0.0）**：PR 的模型审查阶段始终只读，`prAutoFix` 默认 `false`、`autoFix` 默认 `false`，必须用户显式开启才会自动修复并推送；模型发起的工具调用始终只读。默认发布审查说明（`prComment:true`），`prComment=false` 关闭评论。PR 自动修复只暂存本轮实际改动文件并推送到 PR 源分支，不合并 PR，不改用户本地工作仓库；结论只覆盖传入模型的（可能已截断的）标题、描述与 diff。v1.4–v3.3 历史记录中“默认开启自动修复”的描述是当时行为，已由 v1.0.0 发布审查收紧。
- `codex -s read-only` 约束本地命令沙箱，但不会自动屏蔽用户 `config.toml` 中的 MCP 工具；本次真实运行中 GitHub MCP 工具不可用且未产生远端写入，对配置了可写 MCP 的环境仍需加固。
- 仅 Windows 11 实机验证；Linux/macOS 分支通过代码静态核对，未实机运行。
- 本机 Codex 曾因 `glm-5.3` 被 ChatGPT 账号拒绝，v2.0 已清空预设模型并在 auto 模式自动回退 DSH；v2.1 又修复了 ChatGPT 额度耗尽位于截断 stderr 末尾而未触发回退的问题。真实 PR 未在修复后重新触发。Codex 引擎的自动化使用假 `codex.exe`/模拟 CLI。大 PR 的模型耗时可能较长，任务上限 15 分钟，可取消。
- v2.3/v2.4 多 PR 列表已由 `pr-detect.test.mjs` 与原型无头 Chrome 覆盖去重、摘要、独立入口和状态导出；真实 DSH GUI 的列表在早期曾出现重复 #43，原因是并发 stale 闭包合并与完整 URL 子路径未归一。v2.4 修复后已重载插件并在真实 DSH 代码审查页复验：评审列表从 4 行收敛为 3 行，#43 只剩一条，#44 与 #3 各自保留；未再次触发新 PR 抓取，避免向真实仓库发布新的审查评论。v2.7 根据用户反馈撤销插件自建的并列侧栏，改为复用内置 PR 卡片动作；自动化已覆盖旧侧栏片段不存在。
- **v3.4 轮次问题追踪与日志可读性**：已完成模块、服务接入、主面板与 PR 评论同步，并通过纯函数、服务集成（模拟 Forge/模型/本地 bare 仓库）及面板源码断言。**尚未**在真实 DSH 宿主中重载插件并用真实模型/真实 PR 复验；视觉证据来自交互原型在无头 Chrome 359px 下的实拍，不代表真实宿主内的最终渲染。详见第 7 节。

## 6. 复现

```powershell
npm --prefix codex-review test
```

原型测试若未找到 Chrome/Edge 会输出 `PROTOTYPE_TEST_SKIPPED` 并跳过；可用环境变量 `CHROME_PATH` 指定浏览器。测试产物只写入临时目录或 `docs/assets/`。

## 7. v3.4 审查轮次问题追踪与日志可读性测试记录（2026-12-21）

### 7.1 自动化回归（通过）

执行 `npm test`（工作目录 `codex-review/`），**退出码 0**，全部套件通过。新增与变更覆盖如下：

| 套件 | 结果 | 本轮关注点 |
| --- | --- | --- |
| `test/review-ledger.test.mjs` | 22 passed | 新增 3 项日志测试；原有 19 项台账/迁移测试保持通过 |
| `test/review-ledger-service.test.mjs` | 6 scenarios passed | 新增：`passed`、`push_failed`、`fixing`、`round2`、`max_rounds`、`manual`（PR 评论） |
| `test/pr-autofix.test.mjs` | 9 passed | 旧评论断言同步为「审查与修复记录 / 问题与处理结果」口径 |
| `test/pr-pause-resume.test.mjs` | 6 scenarios passed | 暂停/恢复与 `fixRounds[].status=paused` 台账收口 |
| `test/dock-panel.test.mjs` | 13 项通过 | 主面板：逐轮时间线、分段日志、技术详情、旧格式回退、窄栏样式 |
| `test/prototype.test.mjs` | 12 passed | 既有原型交互回归 |
| 其余既有套件（package、fallback、pr-review 15、pr-api 14、review-api 7、review-config 7、pr-pause-api 4、check-fix 7、check-fix-api 2、review-stepper 1、ci-fix-prototype、history 6、pr-detect 等） | 全部通过 | 兼容旧消费方与旧快照 |

关键断言与实测证据：

- **问题台账**：编号按首次出现顺序递增且跨轮稳定；标题改写（Dice 相似度）沿用编号；同一提交重复审查不标绿；只有「修复已推送 + 新 `headSha` 的复审未再报告」才判 `resolved`，且说明写明「第 N 轮复审未再报告」；非阻塞建议在后续复审未再报告时同样转 `resolved`。
- **异常终态**：`push_failed` 目标问题为 `unresolved`、保留本地提交短 sha、评论写明「尚未复审」；`max_rounds` 为 `still_open` 且 `reason=max_rounds`；修复无改动/取消/中断回到待修复，不产生虚假的已解决。
- **修复中**：模型返回前快照可见 `fixing` 与 `fixRounds[0].status='running'`；同一日志事件完成后**原地更新**，`eventId` 不变（服务级实测：修复中 8 个事件，完成后 14 个事件，进行中的 `ev_8` 被原地收口）。
- **PR 评论同步**：包含「问题与处理结果」表与「审查与修复记录」逐轮列表；无问题轮次写「未发现问题」；推送失败不把原始 Git 报错写进评论或可读日志主文案，原始报错只进入脱敏后的 `technical`；保留 marker 与署名。
- **日志**：主文案为中文短句，ANSI 控制符被去除、Bearer/API Key 等敏感串脱敏；按 `seq` 而非时间字符串排序；超过 `maxLogEvents` 时丢弃最旧的非关键事件，保留每组首尾、进行中与 `error`；`technical` 超长保留尾部并置 `technicalTruncated`；总技术预算超限时从最旧事件开始清空 `technical`。
- **旧快照**：无 `issues/logEvents` 的 `clean`、`push_failed`、`max_rounds`、运行中修复快照经迁移重放得到正确状态；`issueIds` 优先于标题模糊匹配；极老快照只显示当前问题，不编造轮次或已解决状态。

### 7.2 开发过程中发现并修复的缺陷

1. `sortLogEvents` 早期实现为每条事件创建浅拷贝，`pruneLogEvents` 又基于副本过滤，导致运行中事件句柄更新的是旧对象、持久化后的事件永远停在 `running`。已改为排序/过滤时保留原对象引用，并新增「句柄与存储对象同一性」断言。
2. `pruneLogEvents` 早期在超过事件上限时从旧到新挑选普通事件，实际保留了最旧而非最新。已改为从新到旧回填保留名额，并新增「最旧的非关键事件先被丢弃」断言。
3. `push_failed` 的评论与日志主文案曾直接拼接原始 `git push` 错误，违反「主文案可读、原始输出只进技术详情」。已改为中文事实摘要，原始报错仅进入脱敏 `technical`。
4. 修复无改动时曾把 `fixRounds[0].status='failed'` 显示为「推送失败」，已区分为「修复失败/未产生可提交改动」，并同步更新 `pr-autofix` 断言。
5. 非阻塞建议的首次 `resolvedByRound` 语义曾断言错误；统一口径后确认只有「后续复审未再报告」才写轮次，从未被修复过的建议保持 `null`。

### 7.3 原型实拍（359px 窄栏）

使用无头 Chrome 加载 `docs/审查轮次与日志原型.html`，在 359px 宽度下对 5 个场景 × 2 个 Tab（代码审查 / 审查日志）截图，另含深色主题，共 13 张，存放于 `docs/prototype-shots/`：

- 场景：`passed`（两轮通过）、`fixing`（修复进行中）、`push_failed`（推送失败）、`max_rounds`（轮次用尽）、`round2`（复审再次报告 + 新增）；另有手动只读的 `issues_found` 评论场景在服务测试中覆盖。
- 重点目检：时间线默认全部展开、历史轮次与问题编号在修复完成后仍可见；每轮审查卡保留原报告与当前状态说明；修复卡展示事实摘要/提交/测试/推送标签且不展开模型原文；日志默认「关键事件」、可切「含技术输出」、单条技术详情可展开；窄栏与深色主题下卡片和日志行均在 359px 内换行、无横向溢出。
- 证据局限：以上为**交互原型**的浏览器实拍，不是真实 DSH 宿主内加载新客户端后的截图；`docs/prototype-shots/` 目前为未纳入版本跟踪的验证产物，可在合并前决定是否提交。

### 7.4 尚未覆盖（明确遗留）

- 未重载运行中的真实 DSH 宿主，未对真实 PR 触发一次真实模型审查/修复；真实宿主内新面板的渲染、点击交互与真实评论发布仍待实机复验。
- 真实模型输出的标题改写、漏报/误报波动属于概率行为；匹配阈值（同文件标题相似度 ≥ 0.72，或行号差 ≤ 5 且相似度 ≥ 0.60；无文件 ≥ 0.85）目前只由构造样例验证。
- 取消/中断/修复失败的台账收口由单元测试与既有暂停/恢复套件覆盖，未在真实宿主中断网或强杀进程复验。
- 修复卡、日志键盘操作（Enter/Space 切换折叠、`aria-expanded`）通过源码断言与原型目检，未做完整键盘焦点遍历自动化。

## 8. v3.4.1 审查记录排序补充验证（2026-12-21）

- **需求**：用户要求审查记录卡片列表支持正序、倒序，默认倒序（最新轮次在前）。
- **实现**：`client.js` 新增纯函数 `dockOrderTimeline(items, order)`（不改动入参，`asc` 保持正序，其余默认反转）；主面板新增 `timelineOrder` 前端会话状态（默认 `'desc'`），汇总卡头部加入「排序：倒序 / 正序」分段控件（`role="group"`、`aria-pressed`、`data-codex-review-sort`）。时间线仍按第 1 轮审查 → 第 1 轮修复 → 第 2 轮审查构建，倒序整体反转；不修改问题状态、折叠键、轮次数据或状态文件。原型同步加入排序控件、`?order=asc|desc` 参数与点击交互。
- **自动化**：`node --check client.js` 通过；`node test/dock-panel.test.mjs` 14 项通过（新增排序用例，覆盖默认倒序、正序、未传值默认倒序、不修改源数组、空输入、控件绑定）；`npm test` 全量退出码 0；`test/prototype.test.mjs` 12 项通过。
- **原型交互实测**：无头 Chrome 通过 CDP 打开 `passed` 场景并真实点击排序按钮——初始默认倒序为「第 2 轮审查 → 第 1 轮修复 → 第 1 轮审查」，`aria-pressed` 为 `desc`；点击「正序」后变为「第 1 轮审查 → 第 1 轮修复 → 第 2 轮审查」，`aria-pressed` 为 `asc`；再点「倒序」恢复初始顺序，输出 `SORT_CLICK_TEST_PASSED`。
- **原型实拍**：359px 宽 Dock 下 `passed` 场景默认倒序（第 2 轮审查 → 第 1 轮修复 → 第 1 轮审查）与正序（第 1 轮审查 → 第 1 轮修复 → 第 2 轮审查）各一张：`docs/prototype-shots/dock-passed-review-sort-desc.png`、`docs/prototype-shots/dock-passed-review-sort-asc.png`；控件「排序：倒序 / 正序」在汇总卡头部单行显示，无横向溢出。
- **遗留**：真实 DSH 宿主尚未重载复验排序点击；原型截图为无头 Chrome 实拍。

## 9. v3.5 轮次用尽后同一任务继续修复（2026-12-21）

- **需求**：轮次用尽（`max_rounds`）后用户选择「方式一」——由插件继续自动修复，且希望保留原任务的问题编号、轮次记录与日志，而不是调高上限后新建一次审查。
- **实现**：
  - `review-service.js` 新增 `continuePr(urlHint)`：仅在 `max_rounds` 终态、`autoFix===true`、非只读、评论非发布中、`maxRounds < 10` 时允许继续；每次追加 3 轮（3→6、6→9、9→10），单任务硬上限 10 轮。继续前先读取 Forge 远端 `headSha`，必须等于任务记录的 `job.pr.headSha`，否则返回冲突且不改任务。
  - `runPrJob(job, ref, { continue: true, ... })` 沿用已保存的最后一轮审查结论，不重复调用模型审查同一提交；若仍有阻塞，`round = reviewRound + 1` 直接进入修复 → 测试 → 提交 → 推送 → 复审。台账 `beginFix` 把 `still_open` 阻塞项按原编号拉回 `fixing`，`advisory` 保持非阻塞不自动修复；追加预算内复审未再报告则按原口径转 `resolved`。若读取检查期间 head 再次变化，回滚预算与评论状态并写 warning「PR 已有新的提交，未继续自动修复」。
  - 历史 `reviewRounds`/`fixRounds`、`issues` 编号与 `nextIssueNo`、`logEvents` 全部保留；继续成功写关键事件「追加 N 轮修复预算：上限 X → Y 轮」（`phase='budget'`，detail 说明沿用第 D 轮结论，next 提示核对提交并进入下一轮修复）及「继续修复：沿用第 D 轮审查结论，进入后续修复」；`max_rounds` 事件文案更新为「已达到最大修复轮次（M 轮），仍有 K 个阻塞问题」，提示继续修复或人工处理。结束时用同一 marker 幂等更新 PR 评论；`/codex-review/pr-api` 新增 `action:'continue'`，状态/预算/远端 head 冲突映射为 HTTP 409 `conflict`。
  - `client.js` 主面板在 `max_rounds && autoFix!==false && readOnly!==true` 时显示底部宽主按钮「继续修复（再给 N 轮）」（`N = min(3, 10 - maxRounds)`），请求中显示「正在继续…」并禁用；「重新审查」「刷新状态」保留为次按钮。`docs/审查轮次与日志原型.html` 新增 `continued` 场景：在「轮次用尽仍存在」场景点击「继续修复（再给 3 轮）」即切到同一任务追加预算后的通过视图（2 → 4 轮、第 2 轮修复、第 3 轮复审通过、#1/#2/#3 全部已解决、25 条日志事件）。
- **文档同步**：`docs/PRD.md` 升至 v3.5（新增 FR-14）；`docs/审查轮次与日志优化设计.md` 升至 v0.2（新增 3.8 节、事件表与 TL-15）；`docs/TEST_CASES.md` 对应 PRD v3.5（PR-API 增至 15 项、新增 TC-PRAPI-14 与 TC-TL-16，TL-05/TL-14 口径更新）。
- **自动化回归（通过）**：在 `codex-review/` 执行 `npm test`，**退出码 0**；`node --check` 通过 `client.js`、`review-service.js`、`pr-api.js`、`review-ledger.js`。本轮相关套件：

  | 套件 | 结果 | 本轮关注点 |
  | --- | --- | --- |
  | `test/review-ledger-service.test.mjs` | 7 scenarios passed | 新增 `continue` 场景：同一 `jobId`、`maxRounds` 1 → 4、3 轮审查 / 2 轮修复、仅 2 次模型提交（第 2 轮审查不重复调用模型）、#1/#2 保留编号最终均 `resolved`、历史轮次保留并反映最终状态、PR 评论两次提交且 marker 幂等、预算日志事件存在 |
  | `test/dock-panel.test.mjs` | 16 项通过 | 新增「仅 max_rounds 且可自动修复时显示继续修复」与「原型演示同任务追加预算并保留轮次」两项源码/视图断言 |
  | `test/pr-api.test.mjs` | 15 项通过 | 新增 `continue` 动作分发及非法状态 409 映射 |
  | `test/review-ledger.test.mjs` | 22 passed | 台账/迁移/日志事件回归 |
  | `test/pr-autofix.test.mjs` / `test/pr-pause-resume.test.mjs` | 9 passed / 6 scenarios passed | 评论与暂停恢复回归 |
  | `test/prototype.test.mjs` | 12 passed | 既有原型交互回归 |

- **原型交互实测（无头 Chrome + CDP）**：加载 `max_rounds` 场景，初始底部按钮为 `["继续修复（再给 3 轮）","重新审查","刷新状态"]`，汇总「2 轮审查 · 1 轮修复」，问题状态为未解决 1 / 已解决 1 / 建议 1，无横向溢出；点击继续后切换为 `continued`，底部按钮变为重新审查/刷新状态，时间线保留 5 张卡（第 1 轮审查、第 1 轮修复、第 2 轮审查、第 2 轮修复、第 3 轮审查），第 1 轮 #3/#2/#1 与第 2 轮 #3/#1 均显示已解决，汇总变为「3 轮审查 · 2 轮修复」「已解决 3」，日志 5 组 25 条且包含「追加 3 轮修复预算：上限 2 → 4 轮」与「继续修复：沿用第 2 轮审查结论，进入后续修复」。输出 `PROTOTYPE_CONTINUE_PASSED`。
- **原型实拍**：`docs/prototype-shots/proto-continue-max-rounds.png`（继续修复前，底部宽主按钮）、`proto-continue-passed.png`（继续修复后审查时间线）、`proto-continue-passed-logs.png`（继续修复后日志；已等待提示消失后重拍，无遮挡）。
- **未覆盖与限制**：真实 DSH 宿主尚未重载复验新按钮的点击与 `/codex-review/pr-api` 的 `continue` 动作，也未对真实 PR 调用真实模型执行追加预算后的修复；服务级验证使用真实本地 bare Git 远端与 clone/commit/push，模型与 Forge 为可取消的模拟实现。真实模型漏报/改写波动、网络中断或强杀进程时的继续修复恢复仍需实机复验。

## 10. v3.5.1 真实 DSH 运行时渲染稳定性修复（2026-12-21）

### 10.1 问题现象与定位

- **用户反馈**：DSH 更新并加载新版插件后，真实 DSH 中代码审查面板消失；此前原型的无头 Chrome 交互检查、`node --check` 与 17 项面板源码单测均通过，未发现该问题。
- **复现方式**：启动隔离的 DSH 实例，用无头 Chrome 经 CDP 打开代码审查页 → 进入 PR 详情（`strategy #57`），捕获浏览器 `console.error` 与页面异常。控制台报：`ReferenceError: Cannot access 'blockStyle' before initialization`，同时 `slot entry crashed in 'shell.overlay'`，堆栈指向 `CodexReviewDockPanel`。
- **根因**：`codex-review/client.js` 中 `CodexReviewDockPanel` 组件函数体内的审查/修复卡片渲染先读取了模块级 `const blockStyle`，而该声明位于组件代码中更靠后的日志渲染段之后。真实 React 渲染执行到组件函数时触发暂时性死区（TDZ）异常，DSH 捕获后把崩溃的 slot 移除，于是面板不显示；`node --check` 只做语法检查、模拟单测未真正执行组件，所以漏检。检查其他样式/文案/工具常量与 `maxRounds` 等局部变量，未发现同类先使用后声明。
- **修复**：将 `const blockStyle = { background: DOCK_C.panel, border: \`1px solid ${DOCK_C.line}\`, borderRadius: 8, padding: 12, marginBottom: 12, };` 移到 `renderIssueRow` 定义之前（`emptyText` 计算之后）并删除原位置声明，附注释要求后续新增渲染代码不得再把声明放到使用之后。修复仅调整声明位置，不改变样式与渲染逻辑。

### 10.2 回归测试

- 新增 `test/dock-panel.test.mjs` 用例 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`：截取 `CodexReviewDockPanel` 函数体至 `createPrOverlay` 前，收集组件体内 8 空格缩进的顶层 `const NAME =` 声明（共 71 个），逐一检查其声明行之前是否已存在对 `NAME` 的非属性、非对象键读取；有则判定为渲染期 TDZ 风险并使测试失败。
- 该测试在修复前可复现误用（修正扫描边界与对象键 `checkFix:` 的误报后），修复后 `node test/dock-panel.test.mjs` **17 项通过**。
- 修复后在 `codex-review/` 执行 `npm test`，**退出码 0**：`pr-review` 15、`pr-api` 15、`pr-autofix` 9、`pr-pause-resume` 6、`pause-api` 4、`check-fix` 7、`check-fix-api` 2、`stepper` 1、`prototype` 12 等既有套件与新增用例全部通过。说明：首次全套运行因并行启动的隔离 DSH 与无头 Chrome 占用内存导致 `git add -A` 出现 `fatal: Out of memory, malloc failed`；停止复现用隔离进程后单跑 `pr-autofix` 9 项通过、再跑全套退出码 0，确认与本次代码修改无关。

### 10.3 真实界面复验

- 重新加载修复后的插件，在同一隔离 DSH 中再次进入 `strategy #57`：控制台无任何 `console.error`，内嵌审查面板真实出现，显示当前 PR、状态「推送失败」、汇总「1 轮审查 · 1 轮修复」、排序控件「倒序 / 正序」、问题计数「未解决 1 · 建议 2」，以及第 1 轮自动修复卡（修复中、提交 `75d9229`、未推送）与第 1 轮代码审查卡（发现 3 个问题、#1/#2/#3 及「历史记录，未经过复审确认」提示）。
- 真实点击复验：点击「正序」后卡片 DOM 顺序由 `[修复第 1 轮, 审查第 1 轮]` 切换为 `[审查第 1 轮, 修复第 1 轮]`；点击「审查日志」Tab 正常显示结构化日志界面（该旧任务无 `logEvents`，回退为「旧格式 80 条」原始输出），无异常；切回审查 Tab 后点击「模型设置」正常展开模型/轮次设置表单。未点击保存、重新审查、继续修复等会触发真实模型或写入的操作。
- 截图留存：修复前空面板与修复后面板各一张（隔离验证临时目录 `dsh-review-verify/page6.png` 等，未纳入仓库）。

### 10.4 文档同步与剩余限制

- `docs/PRD.md` 升至 v3.5.1：FR-01 增补渲染稳定性约束，§9 增补运行时渲染健壮性要求，§10 增补验收项 18。
- `docs/TEST_CASES.md` 同步 PRD v3.5.1：新增 `TC-E2E-06` 真实 DSH 内嵌面板渲染验收，更新 `TC-TL-14` 的实机复验证据口径。
- 仍待完成：在用户实际桌面 DSH 窗口点击一次「刷新状态/重新审查/继续修复」走完整交互（本轮为避免触发真实模型与推送，仅验证了面板挂载、排序、日志 Tab 与模型设置展开）；v3.5 继续修复按钮的真实点击与真实模型端到端仍未执行；其余 6 场景 × 2 Tab 的窄栏截图矩阵未在真实宿主内重跑。
- **后续强制门禁（v3.5.1）**：本次事故后已将真实 DSH 渲染冒烟固化为每次测试必跑项，见 `docs/TEST_CASES.md` 第 17 节 `TC-RENDER-01/02/03` 与 `TC-E2E-06`、`AGENTS.md` 及 README 回归测试说明；后续不得再以 `npm test` 或原型测试通过替代真实 DSH 挂载与控制台异常检查。

- **同类回归（2026-12-22，§43）**：v3.6.x 手动定向修复弹窗又引入 `pendingFix.no` 空指针，同样使 `shell.overlay` slot 被 DSH 移除；已补运行时表达式单测与真实 DSH 复验，见 §43。

## 11. PR 审查面板回归（2026-12-21）

- `npm test` 退出码 0，面板测试 18 项通过，包含 TDZ 检查。无头 Chrome 在当前 Windows 测试沙箱内需要通过临时预加载脚本追加 `--no-sandbox` 才能运行原型套件。
- 隔离 DSH 加载本次修改后的插件，再通过无头 Chrome 进入代码审查的 PR 详情。环境拒绝访问 GitHub GraphQL，原生 PR 右栏未生成，真实 PR 冒烟门禁仍待通过。
- 在同一 DSH 页面使用临时右栏和只读审查快照。由检查修复服务生成的实时事件和迁移事件均显示正文及时间。用 Enter 展开问题详情可读到完整描述，正序和倒序切换了两轮卡片的顺序，审查日志、审查代码及模型设置均可打开。CDP 记录的 `console.error` 和未捕获异常均为零。
- 本机临时目录 `%TEMP%/dsh-dock-smoke-c0d22d7401184238b91b7184516a1cb3/` 保存了 `finding.png`、`logs.png`、`settings.png` 和 `cdp-console.json`。

## 12. 第 2 轮审查修复：同标题问题匹配（2026-12-21）

- `npm test` 退出码 0，台账 24 项与面板 TDZ 检查均通过。原型套件使用临时预加载脚本为无头 Chrome 追加 `--no-sandbox`。
- 台账回归覆盖同文件同标题问题的精确行号匹配、行号偏移、缺少行号、距离相同及重复报告歧义。复审只报告第 200 行附近的问题时，该问题保留为待修复，第 20 行的问题结案。
- 隔离 DSH 加载了本次插件。在 PR 详情页，GitHub GraphQL 请求被当前环境拒绝，原生右栏未生成，真实 PR 冒烟门禁仍未通过。
- 在同一页面使用临时右栏和只读审查快照，验证面板挂载、正序和倒序切换、审查日志和审查代码切换、模型设置展开。CDP 捕获到的 `console.error` 和未捕获异常均为零。证据保存在本地 `.tmp/ledger-dsh-smoke/` 的 `finding.png`、`logs.png`、`settings.png` 和 `cdp-console.json`。

## 13. 第 3 轮审查修复（2026-12-21）

- `npm test` 退出码 0，台账 26 项和面板 TDZ 检查均通过。无头 Chrome 使用临时预加载脚本追加 `--no-sandbox`。新增回归覆盖大小写不同的 Git 路径各自保留编号，以及第三轮复审通过第二轮记录的标题别名沿用编号。
- 隔离 DSH 加载了本次插件。GitHub GraphQL 请求被当前环境拒绝，PR 详情页未生成原生右栏，真实 PR 冒烟门禁仍未通过。
- 同一页面使用临时右栏和只读审查快照，验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 `console.error` 和未捕获异常均为零。截图和控制台记录保存在 `.tmp/round3-dsh/` 的 `finding.png`、`logs.png`、`settings.png` 和 `cdp-console.json`。
-placeholder

## 14. 第 4 轮审查修复（2026-12-21）

- `npm test` 退出码 0。台账 28 项通过，覆盖跨提交行号重合、复审 SHA 与已推送修复不符、历史记录缺少复审 SHA；面板 TDZ 检查通过。无头 Chrome 使用临时预加载脚本追加 `--no-sandbox`。
- 隔离 DSH 加载当前插件后进入 PR 详情。环境拒绝 GitHub GraphQL 连接，详情显示「无法读取变更请求状态」，未生成原生右栏。真实 PR 渲染门禁未通过。
- 在同一详情页使用临时右栏和只读快照，验证面板挂载、正序与倒序切换、审查日志与审查代码切换、模型设置展开。交互期间 CDP 捕获的 `console.error` 与未捕获异常均为 0。截图和记录保存在 `.tmp/round4-dsh/` 下的 `native-pr.png`、`finding.png`、`logs.png`、`settings.png`、`native-console.json` 和 `cdp-console.json`。

## 15. 第 5 轮审查修复（2026-12-21）

- npm test 退出码 0。台账回归覆盖跨提交仅标题相似时分配新编号并保留候选关联，以及同文件描述一致时复用编号。面板 TDZ 检查通过。无头 Chrome 通过临时预加载脚本使用 --no-sandbox。
- 隔离 DSH 加载当前插件并进入 PR 详情。GitHub GraphQL 连接被当前环境拒绝，详情显示「无法读取变更请求状态」，原生右栏渲染门禁未通过。
- 使用临时右栏和只读快照验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 console.error 和未捕获异常均为 0。截图与控制台记录保存在 .tmp/round5-dsh/ 下的 native-pr.png、finding.png、logs.png、settings.png、native-console.json 和 cdp-console.json。

## 16. 第 6 轮审查修复（2026-12-21）

- `npm test` 退出码 0，面板 TDZ 检查通过。台账回归覆盖连续两次修复推送后描述改写仍沿用编号、描述区分多个同名候选，以及描述无法区分时保留歧义。
- 隔离 DSH 加载当前插件并进入 PR 详情。环境拒绝连接 GitHub GraphQL，详情显示「无法读取变更请求状态」，原生右栏渲染门禁未通过。
- 在同一 DSH 页面使用临时右栏和只读快照，验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 `console.error` 和未捕获异常均为 0。`.tmp/round6-dsh/` 保存了 `native-pr.png`、`finding.png`、`logs.png`、`settings.png`、`native-console.json` 和 `cdp-console.json`。

## 17. 第 7 轮审查修复（2026-12-21）

- `npm test` 退出码 0，面板 TDZ 检查通过。无头 Chrome 使用现有的临时预加载脚本添加 `--no-sandbox`。台账单测 32 项通过，覆盖同文件、同标题但描述指向不同函数时分配独立编号，以及描述一致时跨提交、跨行号复用编号。
- 隔离 DSH 加载当前插件并打开 PR 详情。环境拒绝连接 GitHub GraphQL，详情显示「无法读取变更请求状态」，原生 PR 渲染门禁未通过。
- 在同一 DSH 页面使用临时右栏和只读快照验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 `console.error` 和未捕获异常均为 0。`.tmp/round7-dsh/` 保存了 `native-pr.png`、`finding.png`、`logs.png`、`settings.png`、`native-console.json` 和 `cdp-console.json`。

## 18. 第 8 轮审查修复（2026-12-21）

- `npm test` 重跑退出码 0，面板 TDZ 检查通过。无头 Chrome 使用现有临时预加载脚本添加 `--no-sandbox`。台账单测 34 项通过，覆盖连续两次修复推送后描述改写仍沿用编号、限定代码标识符区分不同位置，以及多个候选共享标识符时保留歧义。
- 隔离 DSH 加载本轮插件并打开 PR 详情。当前环境拒绝连接 GitHub GraphQL，详情显示「无法读取变更请求状态」，原生 PR 渲染门禁未通过。
- 同一 DSH 页面使用临时右栏和只读快照验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 `console.error` 和未捕获异常均为 0。`.tmp/round8-dsh/` 保存了 `native-pr.png`、`finding.png`、`logs.png`、`settings.png`、`native-console.json` 和 `cdp-console.json`。

### 第 9 轮：跨文件重命名保留阻塞问题编号

- 服务级回归通过真实 Git 重命名验证复审沿用原编号并保留「仍存在」状态。台账回归验证重命名后存在两个候选时，两条原问题均保留为「待复审」。
- 隔离 DSH 加载本轮插件并打开 PR 详情。当前环境拒绝连接 GitHub GraphQL，详情显示「无法读取变更请求状态」，原生 PR 渲染门禁未通过。
- 同一 DSH 页面使用临时右栏和只读快照，验证面板挂载、正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 console.error 和未捕获异常均为 0。截图和记录保存在 .tmp/round9-dsh/ 下的 native-pr.png、finding.png、logs.png、settings.png 和 cdp-console.json。

### 第 10 轮：摘要列出尚未确认解决的阻塞问题

- `npm test` 退出码 0，面板 TDZ 检查通过。台账回归覆盖修复推送后复审仅报告一条改写的中等级建议，摘要仍列出未确认解决的原阻塞问题编号。无头 Chrome 通过现有临时脚本添加 `--no-sandbox`。
- 隔离 DSH 加载本轮插件并进入 PR 详情。当前环境拒绝连接 GitHub GraphQL，详情显示「无法读取变更请求状态」，原生 PR 渲染门禁未通过。
- 同一 DSH 页面使用临时右栏和只读快照，确认面板显示未确认解决的编号，并验证正序与倒序切换、审查日志与审查代码切换及模型设置展开。CDP 捕获的 `console.error` 和未捕获异常均为 0。截图与控制台记录保存在 `.tmp/round10-dsh/` 的 `native-pr.png`、`finding.png`、`logs.png`、`settings.png`、`native-console.json` 和 `cdp-console.json`。

## 19. v3.6.0 非阻塞建议手动定向修复（2026-12-21）

### 19.1 需求与实现

- **需求**：用户反馈当前自动修复只处理阻塞问题，非阻塞建议不能修复、影响修复效果；确认原型后要求「更新 PRD、原型和测试用例，然后开始开发并测试」。最终口径：只有当前审查已通过（`clean`、无待处理阻塞、无运行中流程、评论非发布中、check-fix 无活跃写入）时，用户可针对单条非阻塞建议发起**手动定向修复**；不改变 `autoFix` 只读配置语义，不自动修复建议，不自动合并 PR。
- **台账与入口**：`review-ledger.js` 的 `decorateRounds` 为所有报告过该建议且当前仍为 `advisory` 的历史/最新轮次行输出 `canFix`（同一问题编号跨轮保留，当前轮只保留一个按钮；已解决/已修复/已尝试仍报告可再次修复，失败/取消后可重试）。`review-service.js` 的 `canManualAdvisoryFix(job, issue)` 仅在 `job.status === 'clean'`、`issue.status === 'advisory'`、`issue.reportedRound === latestReviewRound`、无活跃手动修复时允许。`lastFixMode` 取 `null | 'auto' | 'manual_advisory'`，`manualFixAttempts` 每次发起即递增，暂停/恢复同一次尝试不重复递增。
- **服务流程**：`fixAdvisoryPr(urlHint, issueNo)` 校验 `issueNo` 为正整数、状态/单写者/最新 `headSha`，通过后复用同一 `jobId` 与已有问题编号：`beginFix` 只把选中的建议置 `fixing`，执行定向提示词（`runDshFix(..., { mode: 'manual_advisory', issue })` 或 Codex 修复）→ 已配置的 `prTestCommand` → 提交（`fix(codex-review): address advisory #N`）→ 推送到 PR 源分支 → 复审。无改动/模型或测试失败/提交失败记 `fix_failed` 且不推送；推送失败记 `push_failed`，保留本地提交 `commitSha`/`lastFixSha`，问题保持 `advisory` 并带 `reason: 'manual_push_failed'`；取消记 `cancelled`；推送成功记 `pushed`、问题 `pending_review`。只有推送后的新提交复审未再报告才转 `resolved`；复审仍报告回到 `advisory`，保留 `lastFixMode: 'manual_advisory'`、`lastFixRound` 与「已尝试手动修复」提示，并可再次修复。若复审出现新阻塞，沿用既有阻塞流程但**不**自动修复。`fixRounds[]` 增加 `mode: 'manual_advisory'`、`issueNos`、`status`、`commitSha`、`testOk`、`pushed`、`lastFixSha` 等字段，旧快照缺省按 `auto`/`null` 兼容。
- **接口与客户端**：`/codex-review/pr-api` 新增 `action: 'fix-advisory'`（参数 `issueNo`），错误映射 400/404/409；`client.js` 在可修复的建议行渲染「修复此建议」（复审仍存在时为「再次修复」），点击打开 `role="dialog"` 确认弹层：标题「修复建议 #N」、正文「仅修复这一条非阻塞建议：<标题>」、步骤「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」、说明「不会自动合并 PR，也不会改动其他未选中的建议。」按钮「取消」与「开始修复」（再次修复时为「再次修复」，请求中显示「正在开始…」并禁用）；Esc/遮罩可取消且无副作用。`fixRounds[]` 中手动记录渲染为「手动修复」卡片，与自动修复区分；进行中、推送失败、已解决、仍存在等状态由台账与修复记录还原。
- **PR 评论**：`buildPrReviewComment` 保留逐轮审查/自动修复记录，并追加手动修复轮次、目标建议编号与最终状态；评论仍使用 marker 幂等更新。原型同步新增确认弹层与 `advisory_fixing` / `advisory_resolved` / `advisory_still` 场景，`PRD.md`、`TEST_CASES.md` 升至 v3.6.0 并标注已实现（覆盖缺口见第 18 节）。

### 19.2 自动化验证（全部通过）

- 在 `codex-review/` 执行 `node --check client.js` 通过；执行 `npm test` **退出码 0**（最终确认时间 2026-12-21 17:53 前，含确认按钮文案「开始修复」改动后复跑）。
- 关键套件结果：`review-ledger` 22；`review-ledger-service` 7 scenarios；`pr-review` 15；`pr-api` **16**（新增 `7b`：`fix-advisory` 分发、非法 issueNo/冲突/未找到等映射）；`review-api` 7；`review-config` 7；`pr-autofix` 9；**`pr-advisory-fix` 4 scenarios 全通过**——`resolves after re-review`（同一 jobId、第 2 轮手动修复、推送后第 3 轮复审未再报告 → `resolved`，历史第 1 轮行同步显示已解决，`lastFixMode: 'manual_advisory'`，`manualFixAttempts: 1`，评论含「手动修复」「仅建议 #1」「已解决」）、`still reporting offers another attempt`（复审仍报告 → 回 `advisory`、`已尝试手动修复`、`fixLabel: '再次修复'`）、`failed local test stops before commit-push and leaves retryable`（`fix_failed`、无提交/推送、远端 head 不变、可重试）、`rejected while blocking issues remain`（仅 `clean` 可发起；`issueNo` 非正整数拒绝且不调用模型）；`pr-pause-resume` 6；`pr-pause-api` 4；`check-fix` 7；`check-fix-api` 2；`review-stepper` 1；`ci-fix-prototype` OK；`history` 6；`pr-detect` 20；`dock-panel` 全部通过（含历史轮次按钮、排序、原型手动建议场景、TDZ 静态门禁）；`prototype` 12 passed；`package contract` files=14 runtime_js=8。

### 19.3 真实 DSH 渲染冒烟（强制门禁，已通过）

- **隔离环境**：启动隔离 DSH Web（`DSH_HOME` 指向临时目录、`CODEX_REVIEW_STATE_DIR` 指向 `strategy #57` 状态快照的临时复制目录，避免读写用户真实插件状态；`codex.patch.yml` 中 `prComment: false`、`prAutoFix: true` 等配置为只读冒烟用），用无头 Chrome（CDP）打开代码审查页 → 粘贴并打开 `https://github.com/sylvanxiao2/strategy/pull/57`，关闭欢迎弹层后进入 PR 详情。
- **挂载与内容**：右侧「代码审查」内嵌面板真实可见，显示「审查通过」、汇总「1 轮审查 · 0 轮修复」「建议 2」「阻塞问题均已解决，剩 2 条非阻塞建议。」以及第 1 轮代码审查卡（发现 2 个问题、`0 项阻塞 · 2 条建议`）；两条非阻塞建议行各显示「修复此建议」。面板未被移除，证明此前 TDZ 修复持续有效且 v3.6.0 新渲染代码未引入新的渲染期错误。
- **交互**：真实点击第一条「修复此建议」→ 弹层标题「修复建议 #1」，正文为「仅修复这一条非阻塞建议：The pending-acceptance filter hides partially accepted stages」，步骤与「不会自动合并 PR，也不会改动其他未选中的建议。」文案齐全，按钮为「取消」「开始修复」；点击「取消」后弹层关闭、仍为 2 个「修复此建议」按钮且无请求副作用。点击「正序」→ `aria-pressed` 为 `倒序 false / 正序 true`；点击「倒序」→ 恢复 `倒序 true / 正序 false`。点击「审查日志 8」→ 显示「关键事件」「含技术输出」分段与「8 条事件」，可见第 1 轮代码审查分组及可读摘要；切回「代码审查」→ 时间线/问题行恢复（2 个修复按钮）；点击「⚙ 模型设置」→ 展开模型与轮次设置（可见「审查引擎」「修复轮次上限」「保存审查设置」）。**全程未点击「开始修复」「保存审查设置」「重新审查」「继续修复」等会触发真实模型或写入的按钮**。
- **控制台**：CDP `Runtime.exceptionThrown`、`Runtime.consoleAPICalled(type=error/warning)`、`Log.entryAdded(level=error)` 从加载到全部交互结束计数均为 **0**；无 `Cannot access '...' before initialization`、无 `slot entry crashed in 'shell.overlay'`。原始记录见 `docs/prototype-shots/real-dsh-advisory-console.json`。
- **截图证据**：`docs/prototype-shots/real-dsh-advisory-dock.png`（面板挂载）、`real-dsh-advisory-fix-modal.png`（确认弹层与「开始修复」）、`real-dsh-advisory-cancelled.png`（取消后）、`real-dsh-advisory-asc.png`（正序）、`real-dsh-advisory-logs.png`（结构化日志）、`real-dsh-advisory-settings.png`（模型设置展开）。

### 19.4 未覆盖与限制

- 自动化服务测试使用真实本地 bare Git 远端与 clone/commit/push，模型与 Forge 为模拟实现；**未在真实 PR 上触发真实模型**执行手动定向修复，未验证真实模型修复质量与评论发布。
- 未自动化覆盖：过期 `headSha` 409、手动修复推送失败、取消/暂停/未推送中断恢复、提交或模型失败后的重试成功路径、复审出现新阻塞后的既有阻塞流程、并发请求竞争窗口；这些路径在服务代码中已实现但仅部分有单元级保证，`TEST_CASES.md` 第 18 节已逐条标注覆盖缺口。
- 真实 DSH 冒烟仅验证 `clean` 状态下入口、确认弹层打开/取消、排序、日志与模型设置展开；进行中/失败/仍存在/已解决等状态的真实界面与点击「开始修复」后的端到端流程未在真实宿主演练。
- v3.6.0 与 v3.6.1 改动已合并为同一提交并推送到远端 PR 分支（历史已包含远端第 1–10 轮自动修复提交）；`TEST_CASES.md` 中标注「部分自动化/未自动化」的用例需在后续迭代补齐。

### 19.5 变基合并后复验（2026-12-21 18:45）

- 将 v3.6.0 提交变基到远端第 1–9 轮自动修复提交 `50f6903` 时，解决 `client.js` 与 `docs/TEST_REPORT.md` 的冲突：保留 `blockStyle` 声明提前、轮次台账/日志/排序/继续修复，以及手动定向修复的确认弹层、问题详情与修复入口。解决冲突后的工作树执行 `npm test`，**退出码 0**，全部套件通过（含 `dock-panel` TDZ 静态门禁、`pr-advisory-fix`、原型 12 项）。
- 在全新隔离 DSH（`DSH_HOME`、`CODEX_REVIEW_STATE_DIR` 均为临时目录，端口 `58615`）加载合并后的插件，用无头 Chrome（CDP 9333）重新打开 `https://github.com/sylvanxiao2/strategy/pull/57`。面板真实挂载并显示「审查通过」「审查与修复记录」「第 1 轮」、2 个可展开的「问题详情」以及 2 个「修复此建议」按钮；点击首条打开 `role="dialog"`，标题「修复建议 #1」，按钮为「取消」「开始修复」，取消后弹层关闭且仍为 2 个按钮。
- 同一会话内切换「正序」「倒序」`aria-pressed` 正确；打开「审查日志 8」可见「关键事件 / 含技术输出」分段、分组「代码审查」「第 1 轮 · 代码审查」与可读事件「开始 PR 审查」「第 1 轮审查完成：发现 2 个问题」「PR 审查通过」；关键模式保留「已调用审查模型」摘要并折叠技术详情（技术 `<pre>` 为 0），切「含技术输出」后技术 `<pre>` 为 1；切回「代码审查」恢复时间线与 2 个修复按钮；展开「模型设置」显示保存按钮、修复轮次上限与审查引擎。**未点击开始修复、保存、重新审查等写入/模型操作**。
- 控制台：CDP `Runtime.exceptionThrown`、`Runtime.consoleAPICalled(type=error/warning)`、`Log.entryAdded(level=error)` 全程均为 **0**；无 TDZ 报错或 `slot entry crashed in 'shell.overlay'`。原始记录见 `docs/prototype-shots/real-dsh-v3.6.0-console.json`。
- 截图证据：`docs/prototype-shots/real-dsh-v3.6.0-dock.png`（面板挂载）、`real-dsh-v3.6.0-fix-modal.png`（确认弹层）、`real-dsh-v3.6.0-cancelled.png`（取消后）、`real-dsh-v3.6.0-asc.png` / `real-dsh-v3.6.0-desc.png`（排序）、`real-dsh-v3.6.0-logs.png`（关键事件日志）、`real-dsh-v3.6.0-logs-technical.png`（含技术输出）、`real-dsh-v3.6.0-settings.png`（模型设置展开）。

## 20. v3.6.1 推送失败后重新推送并续跑复审（2026-12-21，已实现）

> 对应需求：[PRD v3.6.1](./PRD.md) FR-16、§5.6、§7.5、§8.6、§10 验收项 24–28；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 19 节 `TC-RP-01~12`。本轮先用 `docs/审查轮次与日志原型.html` 演示交互，经用户确认后实现；**自动化与真实 DSH 夹具冒烟均已通过，但未在真实 PR 上触发真实模型或真实远端推送，部分边界用例未自动化（见 20.4）**。

### 20.1 需求与实现

- **口径**：仅 `push_failed` 且存在带本地 `commitSha` 的自动修复记录时显示「重新推送」。重新推送**不重跑模型、不重跑测试、不新做提交**：沿用工作区里已保留的本地修复提交；先 `fetch` 远端最新分支，若远端未前进则直接普通推送，若远端已有新提交（如协作者提交）则把本地修复 `rebase` 到 `origin/<源分支>` 最新提交后再普通推送（不用 `--force`）。推送成功后续跑当轮审查（不重复调用模型，复用已保存的该轮审查结论），按既有规则决定通过或继续自动修复；若变基冲突，则 `git rebase --abort` 恢复工作区到本地修复提交并保持 `push_failed`，本地提交保留、远端不变、可再次重试。不改 `autoFix` 或只读语义，不自动重试，不自动合并 PR。
- **服务端（`review-service.js`）**：新增 `retryPushPr(ref)` 入口校验：任务存在、非运行中/非评论发布中、状态为 `push_failed`、自动修复开启、非只读、存在未推送的本地修复记录（`fix.status === 'push_failed'` 且 `fix.commitSha`）；通过后在同一 `job` 上设置 `retryingPush = true`、`status = 'running'`、`phase = 'pushing'`、清空 `error/message`、记录日志「用户请求重新推送第 N 轮修复提交 <sha>」，并异步运行 `runPrRetryPush(job)`。`runPrRetryPush` 先校验任务原工作区 `HEAD` 等于本地修复提交且 `git status --porcelain` 为空，再 `fetch` 远端分支：远端 head 等于本地提交则直接继续，等于持久化的审查 head 则按原逻辑普通推送；若远端在失败后有了新提交（不是本地提交的祖先），则在原工作区执行 `git rebase --onto <remoteHead> <persistedHead>` 把本地修复提交变基到远端最新提交之上（保留原提交说明），成功则普通推送，失败则 `git rebase --abort` 恢复工作区、写回 `push_failed` 与可读错误；推送成功后更新 `job.pr.headSha`、`commits[0].sha`、`fixRecord.commitSha`（变基时另记 `rebasedFromSha`）、`pushedFixCommits[round]` 为实际推送的提交，再进入 `runPrJob(job, ref, { retry: true })` 的当轮复审入口：优先复用已保存的该轮 `review` 结论，基于实际推送后的 head 重新走台账记录与后续自动修复循环，最终发布评论。`snapshot` 增加 `retryingPush` 与 `pushError` 字段；`runPrRetryPush` 对推送成功的情况调用 `completeFix(..., { outcome: 'pushed', commitSha: newHead })`，把 `push_failed` 问题恢复为 `pending_review`（而非直接 `resolved`）。
- **台账（`review-ledger.js`）**：`completeFix(ledger, fix, 'pushed', ...)` 除原有 `fixing → pending_review` 外，支持 `push_failed → pending_review`（清除 `reason:'push_failed'`，保留未解决状态），只有后续复审未再报告才由 `resolvedByRound` 标为已解决；`pushedFixRounds` 与 `pushedFixCommits[round]` 按实际推送提交记录。
- **接口（`pr-api.js`）**：`retry-push` 加入 action 白名单，分发到 `service.retryPushPr(url)`；错误映射沿用 400/404/409/500 分类，409 覆盖「任务运行中/评论发布中/状态不是推送失败/只读或自动修复关闭/无可恢复的本地提交」等。
- **客户端（`client.js`）**：`push_failed` 时底部主按钮为全宽「重新推送」（`data-codex-review-action: 'retry-push'`，请求中显示「正在重新推送…」并禁用），次按钮「重新审查」「刷新状态」；运行中显示「暂停审查」「终止审查」「刷新状态」；`retryingPush === true` 时顶部徽标显示「重新推送中」；推送失败修复卡的失败提示改为「点击「重新推送」重试；本地提交会保留」并显示失败原因、本地短 sha 与尚未复审说明。重新推送成功后由轮询自动进入复审，不再显示「重新推送」。
- **原型与文档**：`docs/审查轮次与日志原型.html` 新增/调整 `push_failed / retry-push / retry-failed` 等可点击场景；`PRD.md` 升至 v3.6.1（新增 §5.6、§7.5、§8.6、FR-16、验收项 24–28），`TEST_CASES.md` 新增第 19 节，本节记录实现与验证。

### 20.2 自动化验证（全部通过）

- 语法检查：`node --check client.js`、`node --check review-service.js`、`node --check pr-api.js`、`node --check review-ledger.js` 均通过；`client.js` 改动后静态 TDZ 门禁（`dock panel never reads a top-level const before its declaration`）通过。
- 在 `codex-review/` 执行 `npm test` **退出码 0**（2026-12-21 19:09 并发实现完成后确认；19:19 在 v3.6.0 + v3.6.1 合并后的最终工作树再次复跑，仍为退出码 0、全部套件通过）；`package.json` 的 test 脚本已纳入新套件 `test/pr-retry-push.test.mjs`。
- 新增 `test/pr-retry-push.test.mjs`（真实本地 bare Git 远端 + 真实 clone/commit/push + 模拟模型/Forge）**4 个场景全部通过**：
  1. `unchanged remote: retry pushes the preserved commit and re-reviews it clean`：自动修复首次推送失败后 `autoStartPr` 不覆盖本地提交；`retryPushPr` 立即返回 `running/pushing/retryingPush:true`；并发重复重试被拒绝；终态 `clean`、`retryingPush:false`、`pushed:true`、`fixRounds` 仍 1 条且 `commitSha` 等于原本地提交（无 `rebasedFromSha`）、`pushError` 清除、`pushedFixCommits['1']` 为该提交、远端 head 为该提交且含修复内容；`reviewRounds` 为 `[0,1]`、第 2 次复审基于该提交且通过；模型审查 2 次、修复仍 1 次；问题 `resolved`、评论更新为「修复已通过复审」；`clean` 后再次重试被拒绝。
  2. `remote advanced: fix is rebased onto the new head and re-reviewed clean`：首次推送失败后远端新增非冲突提交；重新推送成功且为普通 push；新 head 的父提交为远端新提交，远端新内容与本地修复内容均保留；`rebasedFromSha` 为原本地提交，`pr.headSha / commits[0].sha / pushedFixCommits['1']` 均为新 head；第 2 次复审 `headSha` 为新 head 且通过，问题 `resolved`，模型审查 2 次。
  3. `conflict: aborts rebase, restores local commit, leaves remote untouched, stays retryable`：远端修改同一文件同一区域制造冲突；重新推送后任务回到 `push_failed`、`pushed:false`、`error` 含「冲突」、`message` 含「重新推送失败」；`pr.headSha` 仍为原审查 head；`fixRounds` 仍 1 条且 `commitSha` 为原本地提交、无 `rebasedFromSha`；不进入复审（模型审查仍 1 次、`reviewRounds` 仍 1 条）、问题保持 `unresolved / push_failed`、不新增评论；工作区 HEAD 恢复为本地提交且内容完整、`git status --porcelain` 为空、无 `.git/rebase-merge / rebase-apply / REBASE_HEAD` 残留；远端分支仍为冲突提交且未被覆盖；再次重试仍安全失败、本地与远端不变。
  4. `rejects retry-push when the task is not waiting on a push`：`clean` 任务调用 `retryPushPr` 被拒绝，错误含「只有修复已提交但推送失败」。
- `test/pr-api.test.mjs` 新增 `7c`：`retry-push` 分发到 `retryPushPr`，成功返回 `{ jobId:'pr-same', status:'running', phase:'pushing', retryingPush:true }` 且 `snapshot.retryingPush === true`；服务抛出非 `push_failed` 错误映射为 409 与可读 `message`；原有 `continue / fix-advisory` 等用例继续通过。
- `test/review-ledger-service.test.mjs` 同步更新推送失败提示断言（`next` 含「重新推送」），全部场景通过；`test/review-ledger.test.mjs` 37 项通过（含 `completeFix` 对手动定向修复与推送失败的语义）。
- `test/dock-panel.test.mjs` 新增断言「`dock offers retry push for push_failed snapshots with a preserved local fix commit`」：源码含 `controlReview('retry-push')`、`data-codex-review-action: 'retry-push'`、请求中文案「正在重新推送… / 重新推送」、`retryingPush === true` 时徽标「重新推送中」、失败文案「点击「重新推送」重试；本地提交会保留」；且 `retry-push` 只在终态分支出现，运行/暂停/中断分支不显示。整套 `dock-panel` 通过。
- 原型测试：`PROTOTYPE_TESTS_PASSED 12`；`docs/审查轮次与日志原型.html` 的重新推送场景通过 `dock-panel` 原型断言（原型演示手动定向修复、继续修复、重新推送），原型截图见 `docs/prototype-shots/proto-retry-failed.png`、`proto-retry-pushing.png`、`proto-retry-reviewing.png`、`proto-retry-passed.png`、`proto-retry-passed-logs.png`。

### 20.3 真实 DSH 渲染冒烟（强制门禁，已通过，夹具）

- **隔离环境**：隔离 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR`（临时目录）启动隔离 DSH Web（`--no-open --port 59321`），加载当前插件（含本次 `client.js / review-service.js / pr-api.js / review-ledger.js` 改动）；无头 Chrome（`--headless=new --remote-debugging-port=59322`，profile 位于临时目录，窗口 1350×1000）通过 CDP 打开代码审查页并监听控制台。
- **夹具与边界**：隔离环境无法连 GitHub GraphQL，原生 PR 详情返回「Could not resolve to a Repository with the name 'example/dock-smoke'」（见控制台记录 `nativeDetail`）；因此在真实 DSH 页面内用临时承载 rail 挂载**真实插件面板**，仅 mock `/codex-review/pr-api` 的 `state / retry-push` 两个动作，使用只读夹具快照驱动界面状态机：`push_failed → 重新推送中 → 复审通过`。**未触发真实模型、真实远端推送或任何写入操作**。
- **初始 `push_failed` 状态**：面板真实挂载，顶部「代码审查 / 审查日志」双 Tab、模型设置入口可见；状态徽标「推送失败」，底部按钮为「⚙ 模型设置」「重新推送」「重新审查」「刷新状态」（「重新推送」为宽主按钮）；时间线显示第 1 轮修复卡「推送失败」、失败原因、本地提交 sha、已保留本地提交与尚未复审提示；无横向溢出或面板被移除。
- **点击「重新推送」**：仅一次 `retry-push` 请求（请求序列 `state → state → retry-push → state`）；界面进入运行态：徽标「重新推送中」，底部按钮变为「暂停审查」「终止审查」「刷新状态」且**不再出现「重新推送」**；随后轮询到终态：徽标「审查通过」，时间线出现第 3 轮复审通过，底部按钮为「重新审查」「刷新状态」（不再显示「重新推送」）。
- **同会话基础交互**：点击「正序」→ `aria-pressed` 为倒序 false / 正序 true，点击「倒序」→ 恢复倒序 true / 正序 false；打开「审查日志」→ 显示 4 条分组事件（含推送失败警示事件与重新推送/复审事件）；切回「代码审查」→ 时间线恢复；展开「模型设置」→ 显示审查引擎、修复轮次上限与保存按钮。全程未点击保存、重新审查、继续修复等写入/模型操作。
- **控制台**：CDP `Runtime.exceptionThrown`、`Runtime.consoleAPICalled(type=error/warning)`、`Log.entryAdded(level=error)` 全程计数均为 **0**；无 `Cannot access '...' before initialization`、无 `slot entry crashed in 'shell.overlay'`。原始记录：`docs/prototype-shots/real-dsh-retry-push-console.json`（`consoleErrors: []`、`sorted: ['2','1']`、`logRowCount: 4`、`initialButtons: '重新推送'`、`retryingButtons` 无「重新推送」、`successButtons` 无「重新推送」、`calls` 序列如上）。
- **截图证据**：`docs/prototype-shots/real-dsh-retry-push-failed.png`（推送失败态与「重新推送」）、`real-dsh-retry-push-retrying.png`（重新推送中）、`real-dsh-retry-push-success.png`（复审通过后）、`real-dsh-retry-push-logs.png`（审查日志）、`real-dsh-retry-push-settings.png`（模型设置展开）。

### 20.4 未覆盖与限制

- **未在真实 PR 上触发真实模型或真实远端推送**：自动化测试使用真实本地 bare Git 远端与 clone/commit/push，模型与 Forge 为模拟实现；真实 DSH 冒烟只 mock `state / retry-push` 并驱动夹具状态机，未验证真实模型复审质量、真实 GitHub 推送权限、分支保护、真实网络失败与评论发布。
- **未自动化或仅部分自动化的用例**（`TEST_CASES.md` 第 19 节逐条标注）：`TC-RP-06` 重新推送成功后复审仍有阻塞时继续自动修复/收口未自动化；`TC-RP-09` 重新推送中取消、终止、暂停/恢复未自动化；`TC-RP-02` 缺 `url`、404、评论发布中 409 未单独断言；`TC-RP-07` 推送成功瞬间 `pending_review`（复审前）与复审仍报告的中间态未直接断言；`TC-RP-08` 工作区缺失或 HEAD 与记录不一致时的兜底重建、只读/评论发布中拒绝未自动化；`TC-RP-10` 服务级逐条 `logEvents` 文案未全部断言；`TC-RP-11` 缺 `retryingPush` 的旧快照未单独加用例（代码按 `undefined !== true` 缺省处理）。
- 真实 DSH 冒烟中原生 PR 详情因隔离环境无法连 GitHub GraphQL 而显示「变更请求不存在或没有访问权限」，故界面验证使用临时承载 rail + 真实插件面板 + 只读夹具；原生 PR 详情在真实网络下加载本次 `retry-push` 按钮尚未复验。
- v3.6.1 与 v3.6.0 的改动已合并提交并推送到远端 PR 分支（历史已包含远端第 1–10 轮自动修复提交）；合并后的最终工作树 `npm test` 退出码 0。真实 PR 上触发真实模型/真实远端推送的端到端验证仍留待后续迭代，现有结论仅来自本地 Git 集成测试与隔离 DSH 夹具冒烟。

## 21. 手动修复因工作副本被占用失败（EBUSY）修复（2026-12-21）

### 21.1 现象与根因

- **用户反馈**：第 2 轮「手动修复 仅针对建议 #1」失败，界面提示「修复失败：EBUSY: resource busy or locked, rmdir 'C:\Users\a\.dsh\codex-review\pr-bbf9da6b2b49a723\workspace'」，建议 #1 仍待修复。对应状态文件 `state.json` 中 `fixRounds` 仅一条 `{ round: 2, status: 'fix_failed', mode: 'manual_advisory', targetIssueNo: 1, pushed: false, error: 'EBUSY: ...' }`，`workspaceDir` 为空，`workspace` 目录仍完整存在。
- **根因**：`review-service.js` 的 `preparePrWorkspace` 原先无条件执行 `fs.rm(dir, { recursive: true, force: true })`。Windows 不允许删除（或重命名）仍被进程作为当前工作目录或持有句柄的目录，`fs.rm` 直接抛 `EBUSY` 且不删除任何内容。手动修复经 `runManualAdvisoryFix → ensurePrWorkspace`，在 `job.workspaceDir` 为空时调用 `preparePrWorkspace`，因此在调用模型之前就失败。
- **现场排查**：`Win32_Process` 发现 48 个无头 Chrome 残留进程（6 棵进程树，root PID 13092、26420、34472、31284、63468、35232），`--user-data-dir` 位于该工作区的 `.tmp\round*-dsh\browser`，是此前各轮自动修复的 DSH 冒烟脚本遗留的孤儿进程，cwd 指向工作区。已用 `taskkill /PID <root> /T /F` 清理并复查引用该工作区的 Chrome 为 0。实测被锁目录：`fs.rm` → `EBUSY`，`fs.rename` → `EBUSY`，目录内容保持完整；`git init` 可在锁定目录内成功。
- **测试基础设施加固**：`test/prototype.test.mjs`、`test/ci-fix-prototype.test.mjs` 的 Chrome 启动增加 `cwd: profile`（临时 profile 目录），清理在 Windows 改为 `taskkill /PID <pid> /T /F` 终止整棵进程树（其他平台 `SIGKILL`），`ci-fix-prototype` 结束时调用 `cleanup()`，避免浏览器子进程以插件工作区为 cwd 残留。

### 21.2 修复

- **`review-service.js` `preparePrWorkspace`**：`fs.rm(baseDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 })`；捕获 `EBUSY / EPERM / EACCES / ENOTEMPTY / EMFILE / ENFILE` 时不再失败，改为 `fs.mkdtemp(path.join(job.dir, 'workspace-'))` 新建隔离兄弟目录，再执行原有 `git clone` / `fetch` / `checkout -B <branch> <pr.headSha>`。被锁旧目录保持原样，不删除、不重命名；记录日志「旧 PR 工作副本被其他进程占用（EBUSY），改用新的隔离工作副本…」并在就绪日志注明新目录名。进入前 best-effort 清理遗留的 `workspace-*`；新克隆完成后再尝试清理旧 `workspace`（若锁已释放）。
- **新回归测试 `test/pr-workspace-lock.test.mjs`**（已加入 `package.json` 的 `test` 脚本）：使用真实本地 bare 远端与真实 clone/commit/push，完成一轮自动修复后启动子进程以 `cwd=旧 workspace` 持锁，再调用 `preparePrWorkspace`。Windows 断言新目录匹配 `workspace-*`、HEAD 等于 `job.pr.headSha`、`git status --porcelain` 为空、文件含修复后代码、旧目录仍存在且 HEAD 不变、日志含占用提示；非 Windows 断言原地重建。

### 21.3 验证

- `node --check review-service.js`、`node --check test/pr-workspace-lock.test.mjs` 通过；`node test/pr-workspace-lock.test.mjs` 输出 `PASS PR workspace lock: locked workspace falls back to a fresh sibling clone and clones the PR head`。
- `npm test` 退出码 0（2026-12-21 19:57 全量套件通过；新测试纳入脚本后再次全量执行，结果见 `.tmp/full-test-final.log`，末尾 `EXIT=0`）。
- **真实 DSH 渲染冒烟**：重启隔离 DSH（`DSH_HOME`、`CODEX_REVIEW_STATE_DIR` 为临时目录，端口 59321）并同步当前插件代码到隔离 profile，用无头 Chrome（CDP 59322）重跑 `.tmp/retry-push-dsh/smoke.mjs` → `DSH_RETRY_PUSH_SMOKE_PASSED`。面板真实挂载；初始 `push_failed` 按钮为 `['⚙ 模型设置','重新推送','重新审查','刷新状态']`，点击后 `retrying` 按钮为 `['⚙ 模型设置','暂停审查','终止审查','刷新状态']`，终态 `success` 按钮为 `['⚙ 模型设置','重新审查','刷新状态']`；`cdp-console.json` 的 `consoleErrors` 为 `[]`，无 TDZ 报错或 `slot entry crashed in 'shell.overlay'`。证据已刷新到 `docs/prototype-shots/real-dsh-retry-push-{failed,retrying,success,logs,settings}.png` 与 `real-dsh-retry-push-console.json`。冒烟结束后已关闭隔离 DSH 与 Chrome，复查无残留 Chrome、59321/59322 无监听。
- 现场残留 Chrome 清理后，即使未加载新代码也可再次点击「再次修复」；新代码需重载插件或重启 DSH 后生效。本次未替用户在真实 PR 上重新触发手动修复（会调用真实模型并写入远端）。

### 21.4 未覆盖与限制

- 自动化测试在真实本地 Git 仓库中模拟持锁进程（Windows 上实测触发 EBUSY 回退）；未在用户真实 PR 的 DSH 面板上点击「再次修复」触发真实模型调用或远端写入。
- 被锁的旧工作目录不会强行删除，会保留到占用进程退出后由后续准备流程或人工清理；新工作副本位于同一任务目录下的 `workspace-*`，不影响后续修复与推送。

## 22. 待修复状态继续修复（v3.6.3，2026-12-21）

### 22.1 问题、需求与实现

- **现象与根因**：手动修复非阻塞建议 #1 后，基于新提交的复审发现新的阻塞问题，任务停在 `issues_found`（面板徽标「待修复 1 项」、摘要「发现 1 个阻塞问题，自动修复已开启，可点击「继续修复」…」），但底部只有「重新审查」「刷新状态」，没有「继续修复」入口。根因是前端只在 `status === 'max_rounds'` 时渲染继续按钮，后端 `continuePr` 也只接受 `max_rounds`；`summarizeLedger` 对所有 `issues_found` 一律提示「未开启自动修复」，与 `autoFix:true` 的事实不符。用户确认原型（m04630）后实施。
- **需求口径**：`issues_found` 且 `autoFix === true`、`readOnly !== true`、台账仍有 `open/still_open` 阻塞项时，提供同任务「继续修复」。若已推送的自动修复轮次未达 `maxRounds`，直接沿用该 head 已保存的最新审查结论进入下一轮自动修复：**不追加预算、不改 `maxRounds`、不重复调用审查模型、不新建任务**；若预算已用尽且 `maxRounds < 10`，沿用原规则每次追加 3 轮（上限 10）并写预算事件。`maxRounds` 只统计已推送的自动修复轮次，手动定向修复（`manual_advisory`）不占自动预算。自动修复关闭/只读/无待处理阻塞/达到 10 轮仍不可继续，服务端同样拒绝。
- **后端（`review-service.js` / `review-ledger.js`）**：`continuePr` 允许 `max_rounds` 或 `issues_found`，校验自动修复/只读开关、待处理阻塞、预算上限、评论发布中、`job.pr.headSha === 远端 head`；需要追加预算才更新 `maxRounds` 并写 `budget` 事件，`issues_found` 剩余预算时不改预算、不写预算事件。`runPrJob` 继续执行时复用当前 head 的已保存审查结论，只把 `open/still_open` 阻塞项送入下一轮修复（`advisory` 保持非阻塞、不自动修复），保持同一 `jobId`、问题编号、历史轮次与评论幂等更新；若检查期间 head 再次变化，回滚追加的预算与评论状态并恢复进入前的终态。`summarizeLedger` 在 `issues_found` 且自动修复开启时改为提示「自动修复已开启，可点击「继续修复」沿用本轮结论直接处理」；结构化日志的下一步与消息同步给出「继续修复」提示，未开启自动修复时仍提示未开启。
- **前端（`client.js`）**：继续按钮条件扩展为「`max_rounds` 且可追加预算」或「`issues_found` 且自动修复开启、非只读、仍有待处理阻塞」；`issues_found` 未用尽预算时文案为「继续修复」，已用尽预算且可追加时为「继续修复（再给 N 轮）」，请求处理中为「正在继续…」并禁用。显示继续按钮时「重新审查」降为次按钮，「刷新状态」保留；主按钮全宽。摘要/待修复提示与按钮文案一致。保持所有顶层 `const` 在读取前声明，避免 TDZ 导致真实 DSH slot 崩溃。
- **原型与文档**：`docs/审查轮次与日志原型.html` 新增 `advisory_blocking`（第 3 轮复审发现新阻塞 #2，底部全宽「继续修复」，摘要提示沿用本轮结论）与 `advisory_continued`（点击后同一任务进入第 3 轮自动修复，不追加预算，第 4 轮复审通过）；`docs/PRD.md` 升至 v3.6.3（FR-14、状态表、验收口径与测试映射）；`docs/TEST_CASES.md` 新增第 20 节 `TC-CF-01`–`TC-CF-11`。实现文件：`review-service.js`、`review-ledger.js`、`client.js`、`docs/审查轮次与日志原型.html`、`test/review-ledger-service.test.mjs`、`test/dock-panel.test.mjs`。

### 22.2 自动化验证（全部通过）

- 语法检查：`node --check client.js`、`node --check review-service.js`、`node --check review-ledger.js` 通过。
- 在 `codex-review/` 执行 `npm test` **退出码 0**（2026-12-21 20:06 在包含 v3.6.3 及同工作树中 v3.6.2/EBUSY 修复的最终代码上全量执行；日志 `%TEMP%\dsh-review-continue\final-npm-test.log`）。`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过。
- `test/review-ledger-service.test.mjs`：全部 **10 个场景通过**。既有 `continue: same job extends budget 1 → 4, keeps issue numbers, history and republishes comment` 断言 `max_rounds` 追加预算、预算事件、轮次连续、问题编号保留与评论重发；新增 `continue pending: issues_found directly fixes blocking work without re-review, budget or job reset` 覆盖：
  - 手动修复建议 #1 推送后复审新增阻塞 #2，任务 `issues_found`、`autoFix:true`、`maxRounds` 仍为 3、`reviewRounds` 2 条、`fixRounds` 1 条（`round:2, mode:'manual_advisory', pushed:true`）、问题状态 `#1 resolved / #2 open`、摘要与日志下一步提示「继续修复」、评论正文为「发现 1 个阻塞问题（待继续修复）」，审查模型调用 2 次、修复模型调用 1 次。
  - 远端 head 变化时 `continuePr` 拒绝并提示「PR 已有新的提交，无法沿用当前审查结论继续修复」，任务仍为 `issues_found`，`jobId`、`maxRounds`、轮次、修复记录与问题状态均不变。
  - 恢复 head 后继续：立即返回 `running`、同 `jobId`、`maxRounds` 仍 3、轮次与问题状态未重置；最终 `clean`，`reviewRounds` 为 `[0,2,3,4,5]`，`fixRounds` 为 `2:manual_advisory:pushed`、`3/4/5:auto:pushed`，提交 4 次，问题 #1 `resolvedByRound:3`、#2 `resolvedByRound:6`，审查模型共 5 次（每个新 head 一次）、修复模型 4 次（1 次手动 + 3 次自动，自动预算仍 3），日志与结构化事件含「继续修复：沿用第 3 轮审查结论，进入后续修复」「修复预算上限仍为 3 轮」且无 `phase:'budget'` 事件，评论发布 3 次且最终正文一致。
  - 新增 `continue pending: auto-fix disabled still refuses to continue`：`prAutoFix:false` 时 `issues_found` 仍拒绝继续，状态/任务/修复记录不变、修复模型 0 次，摘要提示「未开启自动修复」。
- `test/dock-panel.test.mjs`：新增 `dock offers same-task continue fixing for pending blocking work and exhausted budgets` 与原型断言 `prototype offers same-task continue fixing for pending blocking work after a manual advisory re-review`，覆盖 `issues_found` 全宽「继续修复」、`max_rounds` 追加预算文案、`autoFix:false` 不显示、原型 `advisory_blocking → advisory_continued` 同任务继续、不追加预算且手动修复不占自动预算。既有 `pr-api` 的 `continue action dispatches to continuePr and maps invalid state to 409` 通过。
- 回归：`test/prototype.test.mjs` 输出 `PROTOTYPE_TESTS_PASSED 12`；`pr-retry-push` 4 个场景、`pr-pause-resume` 6 个场景、`pr-workspace-lock`、`pr-advisory-fix` 4 个场景及 `review-ledger` 等既有套件全部通过。

### 22.3 真实 DSH 渲染冒烟（强制门禁，已通过，夹具）

- **隔离环境**：临时根 `%TEMP%\dsh-review-continue`，隔离 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR`，隔离 DSH Web（PID 26172，端口 58121，`--patch codex.patch.yml --no-open --host 127.0.0.1 --port 0`）通过 Junction 加载当前工作区插件（含 `client.js / review-service.js / review-ledger.js` 最新代码）；无头 Chrome（PID 63900，CDP 9341，1600×1000）真实打开 DSH 页面并监听控制台。未触碰用户真实 DSH 宿主或真实状态目录。
- **夹具与边界**：使用只读夹具快照 `pr-continue-smoke-3r`（`status:'issues_found'`、`autoFix:true`、`readOnly:false`、`maxRounds:3`、`round:2`、`reviewRounds` 轮次 `[0,2]`、`fixRounds` 为 `2:manual_advisory:pushed`、问题 `#1 resolved / #2 advisory / #3 open`、12 条 `logEvents`；`job.pr.headSha` 对齐远端 PR #57 当前 head `4b2ec3cc1846eda22d0c2b8ac4bbe553a4f9f17b`，避免缓存快照过期触发自动审查）。真实插件面板通过真实 DSH 代码审查页打开 PR 详情加载；打开后核对状态文件 `updatedAt` 未变化，确认没有触发模型、推送或写入。
- **面板结果**：真实挂载可见，顶部徽标「待修复 1 项」；显示「审查与修复记录」、第 1 轮与第 3 轮、已解决/建议/待修复 chips、摘要「发现 1 个阻塞问题，自动修复已开启，可点击「继续修复」沿用本轮结论直接处理。」；底部为全宽主按钮「继续修复」（`data-codex-review-action="continue"`，非禁用，不是「再给 N 轮」）、次按钮「重新审查」「刷新状态」；359px 窄栏无横向溢出或遮挡。
- **同会话交互**：默认倒序；切「正序」/「倒序」`aria-pressed` 正确；打开「审查日志」显示 12 条分组事件（含「手动修复建议 #1 已推送」「第 3 轮复审完成：发现 1 个阻塞问题」「复审发现新的阻塞问题，任务停在待修复」「点击「继续修复」沿用本轮结论直接修复」），关键模式 `technicalPreCount=0`，切「含技术输出」后为 2 且可见技术详情，再切回关键模式；切回「代码审查」后时间线与继续按钮仍在、日志工具栏消失；展开「模型设置」显示保存按钮/修复轮次上限/审查引擎，未保存。**未点击「继续修复」「重新审查」「保存」等会触发真实模型或写入的按钮**（用户确认原型后进入实现；真实模型端到端留给真实 PR 场景）。
- **控制台与证据**：CDP `exceptions=0`、`consoleErrors=0`、`consoleWarnings=0`、`logErrors=0`，无 `Cannot access '...' before initialization`、无 `slot entry crashed in 'shell.overlay'`。截图与原始报告已归档：`docs/prototype-shots/real-dsh-continue-pending-dock.png`、`real-dsh-continue-pending-sort-asc.png`、`real-dsh-continue-pending-sort-desc.png`、`real-dsh-continue-pending-logs.png`、`real-dsh-continue-pending-logs-technical.png`、`real-dsh-continue-pending-back-to-code.png`、`real-dsh-continue-pending-settings.png`、`real-dsh-continue-pending-console.json`。

### 22.4 未覆盖与限制

- **未在真实 PR 上点击「继续修复」触发真实模型/真实推送**：自动化服务测试使用真实本地 bare Git 远端、真实 clone/commit/push 与模拟模型/Forge，验证了同任务继续、复用审查结论、预算不变、自动修复循环与评论更新；真实 DSH 冒烟只验证入口渲染、提示文案、历史/日志展示与基础交互，未点击继续按钮。真实模型修复质量、真实 GitHub 权限/分支保护/网络异常留待真实 PR 端到端验证。
- **未自动化或仅部分覆盖**（见 `TEST_CASES.md` 第 20 节）：`TC-CF-01` 中无待处理阻塞/只读/达到 10 轮的按钮隐藏分支未逐一断言；`TC-CF-02` 评论发布中与 API 层逐项错误映射未全部专项断言；`TC-CF-05`「继续后复审仍有阻塞 → 未达上限继续 / 达到上限 `max_rounds`」沿用既有自动修复路径但未由新增 continue 专项断言；`TC-CF-07` 检查期间 head 再次变化的预算回滚与 warning 事件未自动化；`TC-CF-08` `issues_found` 继续运行中的并发重复请求/评论发布中 409 未专项测试；`TC-CF-11` 缺少 v3.6.3 新字段的旧快照未单独新增用例。
- 本工作树同时包含同会话并行工作的 v3.6.2 本地审查仓库路径修复与 EBUSY 工作副本回退修复（报告 §21、§23）；上述 `npm test` 与真实 DSH 冒烟在合并后的最终工作树上执行，未回滚这些改动。
- **交付记录**：v3.6.3 与同工作树的 v3.6.2/EBUSY 修复已提交为 `8733168`（`feat: continue pending fixes and harden PR workspace recovery`）并推送到 `origin/feat/review-ledger-and-render-fix`；推送后核对远端 head 与本地一致，工作树干净。

## 23. 对话顶部本地审查仓库解析与空态刷新修复（v3.6.2，2026-12-21）

### 23.1 用户反馈、根因与范围

- **用户反馈**：对话顶部的「代码审查」用于审查当前会话未提交的代码，但打开后提示「当前目录不是 Git 仓库或无法访问：`C:\Users\a\Documents\deepseek-harness\default-workspace\tmp-real-review-repo`」，即使把仓库路径改成 Git 仓库仍无法开始审查。核心诉求是：**在会话里直接审查本地未提交改动，不应先要求用户连接远端 Git 仓库。**
- **根因一：仓库路径被全局旧值污染**。旧版把「仓库路径」保存在所有会话共享的 `localStorage` 键 `codex-review:repoPath`；某个临时会话填过或残留的失效路径会带到其他会话，导致当前会话即使位于 Git 仓库也仍按旧路径解析并报「不是 Git 仓库」。修复后按会话保存为 `codex-review:repoPath:<sessionId>`，旧全局键只清理不读取；会话内保存的路径失效时清除当前会话覆盖并回退当前会话目录，不再阻断本次审查。
- **根因二：服务层只接受显式 Git 目录，缺少本地工作区回退与指引**。原 `resolveRepo` 对非 Git 目录直接抛错，也不区分远端链接与本地路径；外层工作区不是 Git 仓库、但其下只有一个 Git 子项目（例如本插件开发工作区）时不会自动识别，多个子仓库也无明确提示。修复后只接受本地 Git 工作副本：先解析显式路径（含展开 `~` 与去除引号）或当前会话目录，子目录解析到 Git 仓库根；若当前目录不是 Git 仓库但恰有一个嵌套本地仓库则自动解析，多个子仓库不猜测并要求明确选择；GitHub/GitLab 等远端链接返回本地目录指引，不把 URL 当本地路径探测。错误文案仍不暴露原始 `fatal` 堆栈。
- **根因三（真实 DSH 冒烟新发现）：成功空态被前端误报为失败**。尚无本地审查任务时，后端 `state` 成功返回 `{ok:true,snapshot:null,config}`。旧版 `client.js` 的 `fetchState` 把 `data.snapshot || null` 的 `null` 当成请求失败，点击「刷新」会显示「读取状态失败」，让用户误以为仓库仍不可用。现在仅在 `reviewApi` 抛错（网络错误、非 2xx 或 `ok !== true`）时进入失败分支；成功的 `snapshot:null` 清空旧快照并保持「尚未审查 / 尚未运行审查」空态。

### 23.2 实现

- **后端 `review-service.js`**：`resolveRepo(repoHint)` 增加 `isRemoteRepoHint` 拒绝远端链接；使用 `findNestedGitRepos(cwd)` 仅在一个嵌套本地仓库时自动返回其 `toplevel()`，多个候选时列出路径并提示在「仓库路径」明确填写；不存在/非 Git/不可访问时给出本地目录指引。`state` / `start` 均使用解析后的仓库根；显式本地目录、带引号路径和子目录解析保持兼容。
- **前端 `client.js`**：仓库路径读写改为 `repoStorageKey(sessionId)` 作用域的 `codex-review:repoPath:<sessionId>`；挂载时清理旧全局键；无效会话路径清理后回退 `sessionCwd`；不同会话独立挂载。`fetchState` 对成功空态 `setSnapshot(null)`，不再把合法空结果误报为错误。所有新增组件体顶层常量仍先声明后使用，避免 TDZ 导致真实 DSH slot 被移除。
- **回归测试 `test/local-repo-path.test.mjs`（8 项，已加入 `npm test`）**：真实临时 Git 仓库验证外层非 Git 工作区自动选中唯一嵌套仓库、显式本地目录与引号路径、远端链接拒绝及指引、多子仓库不猜测、缺失/非 Git 目录可读错误；静态契约验证客户端只读取当前会话作用域、清理旧全局键与失效覆盖；并静态断言 `fetchState` 不再出现 `if (!result) { if (!silent) setError('读取状态失败'); }`，必须保留成功空态分支。`README.md` 同步测试文件数与覆盖说明；`docs/PRD.md` 补充 FR-02 空态刷新口径、验收项 29 与风险表；`docs/TEST_CASES.md` 新增第 21 节 `TC-LR-01`–`TC-LR-08`。

### 23.3 自动化验证（全部通过）

- `node --check client.js`、`node --check review-service.js` 通过。
- **最终代码上的全量 `npm test` 退出码 0**（2026-12-21 20:11，修复后重新执行；输出覆盖全部 23 个测试脚本）。关键结果：`LOCAL_REPO_PATH_TESTS_PASSED 8`，其中 `empty local state is a valid refresh result` 通过；`dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；`PROTOTYPE_TESTS_PASSED 12`；`review-ledger: 37 passed`、`review ledger service` 10 个场景、PR review 15、PR API 17、PR autofix 9、advisory 4、retry-push 4、workspace lock、pause/resume 6、pause API 4、check-fix 7、check-fix API 2、history 6 等均通过。最终工作树未回退队友的 EBUSY/v3.6.3 改动。
- 测试覆盖边界：自动化真实 Git 仓库验证的是**仓库解析与现有本地审查链路**；本次没有在真实 DSH 中点击「开始审查」触发真实模型，因此不把模拟/静态断言表述为已完成真实模型对未提交改动的端到端审查。

### 23.4 真实 DSH 渲染与交互冒烟（强制门禁，已通过）

- **隔离环境**：临时 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR` 位于 `codex-review/.tmp/retry-push-dsh/`，隔离 DSH Host `http://127.0.0.1:59321`（当前工作区插件经隔离 profile 加载），无头 Chrome CDP `127.0.0.1:59322` 打开真实 DSH Web GUI。未触碰用户真实 DSH 宿主、真实状态目录或模型。
- **本地审查面板夹具**：真实 DSH 存储中注入一个会话 `session-524fc482-8d2e-4b63-b4bb-742554e970e6`，其会话目录 `C:\Users\a\AppData\Local\Temp\codex-review-local-smoke` 是**非 Git 外层目录**，唯一嵌套 Git 仓库为 `sample-app`，含未提交改动 `M README.md`、`?? draft.js`。打开该会话后点击对话顶部「代码审查 · 尚未审查」触发器，真实插件面板挂载；仓库路径输入留空（placeholder「留空使用当前会话目录，例如 D:\Projects\my-app」），说明默认使用当前会话目录而非要求远端仓库。
- **面板结果与交互**：`[role=dialog][aria-label="代码审查"]` 可见，rect `x=620 y=64 width=710 height=424.375`；显示「尚未审查 / 尚未运行审查」、开始审查、刷新、仓库路径切换、模型设置与保存按钮；点击「刷新」后仍保持「尚未运行审查」，初始与刷新文本均无「当前目录不是 Git 仓库」、无「读取状态失败」。同会话调整修复轮次上限 `3 → 2 → 3` 生效，未保存设置、未开始审查。截图见 [`docs/prototype-shots/real-dsh-local-review-panel.png`](./prototype-shots/real-dsh-local-review-panel.png)。
- **真实后端证据**：CDP 捕获到 `POST /codex-review/api` 三次请求：`{"action":"config"}`、`{"action":"state","repoPath":""}`（初始）、`{"action":"state","repoPath":""}`（刷新）；三次均 HTTP 200。config 响应为 `{"ok":true,"config":{"engine":"auto","model":"","reviewModelSelection":null,"maxRounds":3}}`；两次 state 响应均为 `{"ok":true,"snapshot":null,"config":{"engine":"auto","model":"","reviewModelSelection":null,"maxRounds":3}}`。这证明面板实际调用了真实后端、空态是成功响应而不是失败被吞，且刷新后仍正常。原始证据见 [`docs/prototype-shots/real-dsh-local-review-console.json`](./prototype-shots/real-dsh-local-review-console.json)（`checkedAt: 2026-12-21T12:08:08.085Z`，`consoleErrors: []`）。
- **PR 详情面板回归（因本次改动 `client.js` 必须复验）**：同一隔离 DSH 加载只读 `push_failed` 夹具，打开真实 PR 详情 rail 中的审查面板，确认默认「重新推送」主按钮与失败记录可见；在同会话切换「正序/倒序」（`sorted: ["2","1"]`）、打开「审查日志」Tab（4 条分组事件）、切回「审查代码」、展开「模型设置」均正常；随后通过只读 mock 完成 `retry-push → 重推中 → 复审通过` 的按钮状态验证。`cdp-console.json` 记录 `consoleErrors: []`，无 TDZ 或 `slot entry crashed in 'shell.overlay'`。截图与原始记录归档为 [`docs/prototype-shots/real-dsh-v3.6.2-pr-dock.png`](./prototype-shots/real-dsh-v3.6.2-pr-dock.png)、[`docs/prototype-shots/real-dsh-v3.6.2-pr-console.json`](./prototype-shots/real-dsh-v3.6.2-pr-console.json)。原生 PR 详情因隔离环境无法访问 GitHub GraphQL 显示「变更请求不存在或没有访问权限」属于已知环境限制（见 §22）；插件面板由真实插件渲染、使用只读夹具，不涉及真实模型或远端写入。
- **清理**：冒烟脚本在 `finally` 中按 PID 终止自己启动的 DSH Host 与仅匹配该隔离 profile 的无头 Chrome；结束后端口 59321/59322 无残留监听。最终工作树仅包含本任务文档、截图与证据变更。

### 23.5 未覆盖与限制

- 真实 DSH 冒烟验证了对话顶部面板打开、当前会话目录解析、真实 `state` 空态、刷新、轮次调整、控制台零异常；**未点击「开始审查」或「保存审查设置」**，未调用真实审查/修复模型、未写入真实仓库或远端。真实模型对未提交改动的审查质量与用户真实工作区中的最终体验仍需在有模型额度的真实会话中人工确认。
- 未在真实 DSH 面板中逐个输入远端 URL、多子仓库、不存在目录做交互验证；这些分支由 `local-repo-path.test.mjs` 的服务层/静态回归覆盖。未做两个真实会话窗口同时打开并切换的 UI 级存储隔离验证，按会话隔离由静态契约断言覆盖。
- 用户真实 DSH 宿主需要重载插件或重启 DSH 才能加载本修复；本任务未替用户操作其正在使用的真实 GUI 或真实审查任务。
- **交付记录**：最终修复代码与回归测试已随 `8733168` 提交并推送到 `origin/feat/review-ledger-and-render-fix`；本节的文档、截图与证据在后续文档提交中归档。

## 24. 检查修复重新分析仍失败：Codex 大提示词 `spawn ENAMETOOLONG`（v3.6.4，2026-12-21）

> 对应需求：[PRD v3.6.4](./PRD.md) FR-03、§10 验收项 30；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 22 节 `TC-STDIN-01~06`。**结论：根因已定位并修复；自动化与真实 DSH 渲染冒烟均通过；未调用真实模型或真实远端推送。**

### 24.1 问题与根因

- **用户反馈**：检查失败自动修复界面显示「修复失败」，日志为 `检查修复失败: spawn ENAMETOOLONG`、`本轮未改代码、未提交、未推送`；用户点击重新分析后仍然失败（m05091、m05093）。
- **根因**：`check-fix-service.js` 调用 `service.runCodex(...)` 时只传了 `prompt`，未传 `stdinPrompt`；`review-service.js` 的 `runCodex` 在 `useStdin` 为 false 时把 `prompt` 直接加入 Codex 子进程命令行参数。检查修复的提示词包含完整失败日志（最多约 64KB）与上下文，Windows `CreateProcess` 命令行上限约 32,767 字符，因此 `spawn` 阶段即抛 `ENAMETOOLONG`，还没进入模型分析；重新分析会再次携带大日志，所以同样失败。
- **为什么此前未暴露**：PR 审查/修复路径已有 `stdinPrompt` 并传 `-` 读取 stdin，旧测试覆盖的检查修复场景走 DSH 引擎或较小提示词，未在 Windows 用大日志走 Codex 检查修复分支；现有假 `codex.exe` 用例覆盖的是带显式 `stdinPrompt` 的 PR 路径。

### 24.2 修复内容

- **`review-service.js`（`runCodex`）**：未显式提供 `stdinPrompt` 时默认把 `prompt` 作为 stdin 内容：`const stdinText = typeof stdinPrompt === 'string' ? stdinPrompt : (typeof prompt === 'string' ? prompt : undefined); const useStdin = typeof stdinText === 'string';`；使用 stdin 时不再把 prompt 放入 `args`，并通过 `childRef.stdin.end(stdinText)` 写入。显式 `stdinPrompt` 仍优先。PR 审查、PR 自动修复、手动定向修复与检查修复均走同一 `runCodex`，统一受益。
- **`check-fix-service.js`（`analyzeWithModel`、`fixWithModel`）**：Codex 分支构造 `const codexPrompt = ...` 后同时传 `prompt: codexPrompt, stdinPrompt: codexPrompt`；分析（含重新分析）与后续修复轮均不再把提示词放进 argv。DSH 引擎分支保持原样，不读取 stdin。
- **未改动**：未改状态机、重试入口、检查修复轮次/上限、提交/推送条件；仍不自动合并、不绕过测试/路径保护。旧失败任务不会自动重跑，需要用户重载插件后重新分析/重新发起。

### 24.3 自动化验证（全部通过）

- `node --check review-service.js`、`node --check check-fix-service.js` 通过。
- `node --test test/pr-review.test.mjs test/check-fix-service.test.mjs` 通过：PR review 16 项、check-fix 8 项。
- **最终代码上的全量 `npm test` 退出码 0**（2026-12-21 20:34 复跑，日志 `%TEMP%\dsh-review-enametoolong\final-npm-test.log`）。关键结果：`PR runCodex defaults to stdin for large prompts: {"stdinLength":40030,"args":6}`、`PR_REVIEW_TESTS_PASSED 16`；`PASS check-fix Codex check-fix analysis sends large failure logs over stdin without ENAMETOOLONG`、`CHECK_FIX_TESTS_PASSED 8`；`PR_API_TESTS_PASSED 17`、`review-ledger: 37 passed`、`LOCAL_REPO_PATH_TESTS_PASSED 8`、`PROTOTYPE_TESTS_PASSED 12`，以及 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过。
- **新增回归 1（`test/pr-review.test.mjs`）**：win32 下编译假 `codex.exe`，直接调用 `service.runCodex` 仅传 `prompt`（40,030 字符含标记文本），断言 argv 不含提示词标记、stdin 与 prompt 完全一致；结果通过。验证共享 `runCodex` 的默认 stdin 行为，覆盖 PR 审查/修复/检查修复共用入口。
- **新增回归 2（`test/check-fix-service.test.mjs` 场景 8）**：win32 下编译假 `codex.exe`，配置 `engine:'codex'`，`readLogs` 返回 40,000+ 字符失败日志；运行检查修复，验证 Codex 经 stdin 收到大日志、无 `ENAMETOOLONG`、分析为 `non_code` 并安全 `blocked`、不提交/不推送、LLM 未被调用。结果通过。真实 `spawn` 进程边界覆盖用户遇到的「重新分析」路径。
- 说明：`fixWithModel` 的 Codex 分支由代码审查确认显式传 `stdinPrompt`，并复用 `runCodex` 默认 stdin 行为；未单独增加大 diff 的完整 Codex 修复轮进程级用例（见 24.5）。

### 24.4 真实 DSH 渲染冒烟（强制门禁，已通过）

- **隔离环境**：临时根 `C:\Users\a\AppData\Local\Temp\dsh-review-enametoolong`，隔离 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR` 快照；隔离 DSH Host（pid 40728）监听 `127.0.0.1:62900`，无头 Chrome（pid 47872，CDP 9342）打开真实 DSH Web GUI。未触碰用户真实 DSH 宿主、真实状态目录或模型；未点击保存、重新审查、继续修复等会触发真实模型/写入的按钮。
- **面板挂载与内容**：真实插件面板挂载在 PR 详情原生右栏，显示 `strategy #57`、状态「审查中」、审查记录时间线与问题/空态提示；因只读夹具打开后被页面自动检查流程推进，面板显示「正在进行检查」等运行态，而非 `issues_found` 的继续修复按钮（本任务修复的是服务层提示词传输，不改 `client.js`，不要求复验该按钮）。
- **基础交互**：排序默认「倒序」→「正序」→「倒序」`aria-pressed` 正确；打开「审查日志」显示 `关键事件`/`含技术输出` 分段、6 条事件与分组，切「含技术输出」后 `technicalPreCount=1`；切回「审查代码」时间线恢复且日志工具栏消失；展开「模型设置」可见保存按钮、修复轮次上限、审查引擎，未保存。
- **控制台**：CDP `Runtime.exceptionThrown`、`Runtime.consoleAPICalled(type=error/warning)`、`Log.entryAdded(level=error)` 全程均为 **0**（`exceptions=0 consoleErrors=0 consoleWarnings=0 logErrors=0`），无 TDZ、无 `slot entry crashed in 'shell.overlay'`，面板未被静默移除。原始记录见 [`docs/prototype-shots/real-dsh-enametoolong-report.json`](./prototype-shots/real-dsh-enametoolong-report.json)。
- **截图证据**：[`real-dsh-enametoolong-dock.png`](./prototype-shots/real-dsh-enametoolong-dock.png)（面板挂载）、[`real-dsh-enametoolong-sort-asc.png`](./prototype-shots/real-dsh-enametoolong-sort-asc.png)、[`real-dsh-enametoolong-sort-desc.png`](./prototype-shots/real-dsh-enametoolong-sort-desc.png)、[`real-dsh-enametoolong-logs.png`](./prototype-shots/real-dsh-enametoolong-logs.png)、[`real-dsh-enametoolong-logs-technical.png`](./prototype-shots/real-dsh-enametoolong-logs-technical.png)、[`real-dsh-enametoolong-back-to-code.png`](./prototype-shots/real-dsh-enametoolong-back-to-code.png)、[`real-dsh-enametoolong-settings.png`](./prototype-shots/real-dsh-enametoolong-settings.png)；另有 `home`、`review-page` 截图归档。
- **清理**：冒烟结束确认并停止自己启动的隔离 DSH Host（40728）与无头 Chrome（47872）进程；未停止用户真实 DSH 宿主。临时目录保留供定位，不纳入版本库。

### 24.5 未覆盖与限制

- 未在真实 PR/真实失败检查上点击「重新分析」并调用真实 Codex 模型完成端到端修复；自动化使用真实 `spawn` 的假 `codex.exe` 验证了用户遇到的命令行边界与失败日志分析路径。真实模型质量、额度/网络等其他失败原因仍按原有可读错误处理。
- 未单独用超大 diff 跑完整 Codex 修复轮；`fixWithModel` 与 `analyzeWithModel` 共用同一 `runCodex` 默认 stdin 实现，修复轮代码已显式传 `stdinPrompt`，但该分支仅有代码审查与共享入口测试覆盖。
- 旧版本已经失败并停在终态的任务不会自动重跑；用户需重载插件/重启 DSH 后重新分析或重新发起。真实 DSH 中旧任务重试交互未自动化。
- **交付记录**：本轮改动位于工作树（`review-service.js`、`check-fix-service.js`、`test/pr-review.test.mjs`、`test/check-fix-service.test.mjs`、`docs/PRD.md`、`docs/TEST_CASES.md`、`docs/TEST_REPORT.md` 及本节证据截图/JSON），未创建新提交、未推送远端。

## 25. v3.6.5 真实 DSH 会话目录解析修复（2026-12-21）

### 25.1 问题与根因

- 用户反馈：「对话顶部的那个代码审查是对未提交的代码进行审查，但连接 Git 仓库也不行」，页面显示橙色告警「当前目录不是 Git 仓库或无法访问：`C:\Users\...\deepseek-harness\default-workspace\temp-real-review-repo`，请在 Git 仓库中打开会话，或在审查面板的「仓库路径」中填写一个 Git 仓库路径后重试。」
- 根因：`conversation.session.header.utilities` 是 **session 作用域标准 slot**，只注入 `sessionId/useProjection/useSessions/useWorkspaces`，不注入 `props.session`。旧 `CodexReviewTrigger` 把 `sessionCwd` 写成 `props.session && props.session.header ? (props.session.header.cwd || '') : ''`，在真实 DSH 中恒为空，后端收到空 `repoPath` 后回退到 Host `process.cwd()`（DSH 配置目录，非 Git），误报「当前目录不是 Git 仓库」。v3.6.2 的修复在隔离/模拟环境通过，但真实 slot 字段与模拟 props 不同，形成假阳性。
- 修复：`client.js` 的 `CodexReviewTrigger` 稳定、无条件调用三个标准 hooks（`noSessionCwdHook` 为缺失宿主的无状态回退），按 `workingDirectory` → `useSessions` 的 `snapshot.byId[sessionId].cwd` → `useWorkspaces` 中拥有该会话的 workspace `path` → 旧 `sessionCwd`/`props.session.header.cwd` 顺序解析，trim 后把 `sessionCwd` 传给 `Panel`。v3.6.2 的按会话路径隔离、远端链接拒绝、唯一嵌套仓库解析保持不变。

### 25.2 自动化验证（`npm test`，真实 `node --test`）

- 在 `codex-review/` 执行 `npm test`，退出码 0（首次因 Harness 重启期间 `makeRepo` 的 `git commit` 瞬时 access violation 失败，重跑通过）。
- 新增 `test/session-cwd.test.mjs` 4 项全部通过：`trigger resolves session cwd from DSH standard session hooks`、`trigger passes resolved cwd to the panel and keeps props.session only as fallback`、`cwd priority is workingDirectory > session cwd > workspace > legacy, with trimming`、`stateless hook fallback tolerates string keys and calls selectors with an absent snapshot`；输出 `SESSION_CWD_TESTS_PASSED 4`。
- 强制门禁 `test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；`dock-panel` 原型测试 12 项通过。

### 25.3 真实 DSH 渲染冒烟（修复前复现 → 修复后通过）

- **修复前复现**：以旧版隔离插件副本运行同一冒烟脚本，CDP 捕获 `POST /codex-review/api` 的 `state` 请求体为 `{"action":"state","repoPath":""}`，证实空 repoPath；旧脚本只断言请求存在，属假阳性，已在脚本中补 `repoPath` 断言。
- **修复后证据**：同步当前工作区插件到隔离副本后，`local-smoke.mjs` 退出码 0。seeded 会话 `session-524fc482-8d2e-4b63-b4bb-742554e970e6` 的 cwd 为 `C:\Users\a\AppData\Local\Temp\codex-review-local-smoke`（唯一嵌套 Git 仓库 `sample-app`，含未提交 `M README.md` / `?? draft.js`）。
  - 面板真实挂载可见：`rect x=620 y=64 w=710 h=424.375`；仓库输入值为空（默认走会话 cwd），引擎 `auto`，「保存审查设置」「开始审查」「刷新」按钮可见。
  - API 请求 3 条：`{"action":"config"}` + 初始与刷新各 1 条 `{"action":"state","repoPath":"C:\\Users\\a\\AppData\\Local\\Temp\\codex-review-local-smoke"}`；3 条均 HTTP 200，两个 `state` 响应均为 `{"ok":true,"snapshot":null,"config":{"engine":"auto","model":"","reviewModelSelection":null,"maxRounds":3}}`；初始与刷新后均显示「尚未审查 / 尚未运行审查」，无「读取状态失败」与仓库错误；轮次加减可用。
  - `CONSOLE ERRORS: []`，无未捕获异常，无 `Cannot access ... before initialization` 或 `slot entry crashed in 'shell.overlay'`；面板未被静默移除。
  - 证据文件：[`v365-local-review-evidence.json`](./prototype-shots/v365-local-review-evidence.json)（含请求/响应/面板矩形/`consoleErrors:[]`）、[`v365-local-review-panel.png`](./prototype-shots/v365-local-review-panel.png)、[`v365-local-initial.png`](./prototype-shots/v365-local-initial.png)、[`v365-local-session.png`](./prototype-shots/v365-local-session.png)。
- **PR 详情 dock 面板冒烟**：同隔离环境跑 `smoke.mjs`（retry-push 夹具），退出码 0，输出 `DSH_RETRY_PUSH_SMOKE_PASSED`；`initial push_failed UI passed`、`retrying UI passed`、`success UI passed`，零控制台异常，面板挂载与排序/日志/切回/模型设置交互正常。
- **清理**：冒烟脚本在 `finally` 中按 PID 停止自行启动的隔离 DSH Host 与无头 Chrome，未停止用户真实 DSH 宿主；临时目录不纳入版本库。

### 25.4 未覆盖与限制

- 隔离冒烟使用 seeded 会话与非真实远端 PR；原生 GitHub PR 详情仍受隔离环境无法连接 GraphQL 的限制（沿用 §22/§23 说明）。
- 真实 Codex/DSH 模型的端到端审查未触发（按门禁要求不点击会写入/调用真实模型的按钮）；验证聚焦会话目录解析、面板挂载与状态读取。
- 隔离 DSH 的插件副本需与工作区 `client.js` 等文件保持同步；本轮首次带新断言失败即因副本过期，同步后通过。后续改动渲染代码前必须重新同步隔离副本再做冒烟。

## 26. 检查失败「证据不足」直接停止修复（v3.6.6，2026-12-21）

> 对应需求：[PRD v3.6.6](./PRD.md) FR-05、§10 验收项 32、§11 风险表；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 24 节 `TC-UNCERTAIN-01~06`。**结论：已实现；自动化与真实 DSH 渲染冒烟均通过；未调用真实模型或真实远端推送。**

### 26.1 问题与根因

- **用户反馈**：检查失败自动修复在失败分析后直接显示「自动修复已停止 / 需手动处理」，即使失败日志能指向代码问题也没有尝试修复；面板文案只说明「仅修复可确认的代码缺陷」，容易让用户误以为不会继续处理。
- **根因**：`check-fix-service.js` 的 `normalizeAnalysis` 只在 `category === 'code_defect'` 且 `actionable === true` 时才允许修复；模型对日志只看到断言失败、未直接给出源码位置时常返回 `insufficient_evidence` 或 `actionable:false`，`analyzeFailure` 随即进入 `blocked`，修复模型没有机会检查仓库。同时 DSH 修复上下文只读取 `suggestedFiles` 中的文件，未提供 PR diff 回退；Codex 修复轮的系统提示仍限定为只修已确认缺陷，未明确允许检查仓库和运行本地检查。
- **修复原则**：证据不足 ≠ 非代码故障。非代码故障（`non_code`）仍直接阻断；证据不足时继续检查仓库并尝试最小修复，无法安全修复时不修改文件并说明原因，修复后仍须通过改动检测、提交/推送与新 head 检查门禁。

### 26.2 实现内容

- **`check-fix-service.js`**：
  - 分析提示允许 `insufficient_evidence` 时返回 `actionable:true` 并列出候选文件；`normalizeAnalysis` 将 `code_defect` 与 `insufficient_evidence` 视为可继续尝试，并合并模型给出的文件与从 `summary/evidence` 提取的仓库内相对路径（如 `src/math.js:2:10`）。
  - 新增 `CHECK_CODEX_FIX_SYSTEM_PROMPT`：允许读取仓库、运行本地检查并直接修改源码做最小修复，明确不得自行提交/推送，无法安全修复时不改代码并说明原因；Codex 修复轮使用该提示。
  - `buildFixPrompt` 对 `insufficient_evidence` 追加「不要仅因证据不足停止，检查仓库并尝试最小修复」的说明；`analyzeFailure` 仅对 `non_code` 直接阻断，`insufficient_evidence` 记录「日志证据不足，继续检查仓库并尝试修复…」并进入 `fixing`；`runFixRound` 允许该分类。
- **`review-service.js`（`collectFixContext`）**：检查修复在读取候选文件后追加 `git diff --find-renames --no-color <baseSha 或 origin/baseBranch>...HEAD`（截断 30000 字符）；中止/暂停/取消异常继续抛出；非检查修复路径保留原有 `buildReviewContext` 回退。
- **`client.js`**：检查修复状态文案同步为「先读取失败日志并定位原因；随后会检查仓库并尝试自动修复可处理的代码问题」「证据不足时会继续检查仓库，无法安全修复时保留现状并说明原因」「自动修复已停止」「可在处理后重新分析」等；未改动布局、排序、日志或数据契约。
- **未改动**：仍不自动合并、不绕过测试/路径保护；`non_code` 失败仍不调用修复模型、不修改文件、不提交不推送。

### 26.3 自动化验证（全部通过）

- `node --check check-fix-service.js`、`node --check review-service.js`、`node --check client.js` 通过。
- `node --test test/check-fix-service.test.mjs`：`CHECK_FIX_TESTS_PASSED 10`（约 47.7 秒）。既有 8 场景（正常修复、非代码阻断、暂停/恢复、等待检查暂停、停止、轮次上限、日志权限、大日志 stdin）全部通过。
- **新增回归 1（场景 2b）**：分析返回 `insufficient_evidence`、`actionable:false`、`suggestedFiles:[]`，证据含 `at src/math.js:2:10`；断言归一化后 `actionable:true`、`suggestedFiles` 含 `src/math.js`、仅调用一次修复模型、修复提示含文件源码 `return a - b;`、提交推送后新 head 检查通过且任务 `passed`。通过。
- **新增回归 2（场景 2c）**：分析返回 `insufficient_evidence` 且证据无任何路径；断言 `suggestedFiles:[]` 但任务仍进入修复，修复提示含 `--- CHANGED CODE (PR diff) ---` 与 PR diff 源码，提交推送后 `passed`。通过。
- **既有回归（场景 2）**：`non_code` 仍 `blocked`，无修复模型调用、无编辑、无提交推送。通过。
- **最终代码上的全量 `npm test` 退出码 0**（2026-12-21 21:19:51 起执行，日志 `%TEMP%\dsh-review-v365-npm-test.log`；文件名沿用当时临时命名）。关键结果：`CHECK_FIX_TESTS_PASSED 10`、`CHECK_FIX_API_TESTS_PASSED 2`、`PROTOTYPE_TESTS_PASSED 12`，`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过，`DSH` 相关 API/暂停恢复/历史/PR 检测等全部退出码 0。
- **测试期间修正**：新增回归首次断言误读 `fixCall.request.prompt`（DSH 模型请求的提示词实际在 `request.messages[].content[].text`），报 `AssertionError ... Received type undefined`；已改为从 `messages` 拼接文本并重跑通过，不涉及生产代码缺陷。

### 26.4 真实 DSH 渲染冒烟（强制门禁，已通过）

- **环境**：隔离工作区 `.tmp/retry-push-dsh`（隔离 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR=state-local`），先同步当前工作区 `client.js`、`check-fix-service.js`、`review-service.js`、`review-ledger.js`、`pr-api.js`、`index.js`、`package.json`、`cordis.patch.yml` 到隔离 profile 的插件副本并比对 SHA-256 一致；以 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke.mjs` 启动。隔离 DSH Host pid 43960 监听 `127.0.0.1:59321`，无头 Chrome pid 63476（CDP `59322`）打开真实 DSH Web GUI。未触碰用户真实 DSH 宿主、真实状态目录或模型。
- **面板挂载与内容**：真实插件面板挂载在 PR 详情原生右栏（`[data-codex-review-docked]`），使用 `push_failed` 只读快照夹具（两轮审查、两轮修复、轮次台账问题与结构化日志），显示「推送失败」状态、问题/修复记录、轮次时间线与「重新推送」等操作；原生 PR 详情因夹具指向不存在的 `example/dock-smoke` 显示 Forge 自身「变更请求不存在或没有访问权限」，不影响插件面板真实挂载。
- **基础交互**：默认倒序 `['2','1']` → 点击正序得到 `['1','2']` → 点击倒序恢复 `['2','1']`；打开「审查日志」显示 4 条结构化事件并截图；切回「审查代码」；展开「模型设置」可见保存按钮、修复轮次上限、审查引擎，未保存。
- **额外 mock 交互**：点击「重新推送」仅命中页面内 `window.fetch` mock（`calls:['state','state','retry-push','state','state']`），验证「重新推送中」与成功刷新，不触发真实模型、网络写入或 Git 推送。
- **控制台**：CDP `Runtime.exceptionThrown` 与 `Runtime.consoleAPICalled(type=error)` 全程 `consoleErrors: []`，无 `Cannot access '...' before initialization`、无 `slot entry crashed in 'shell.overlay'`，面板未被静默移除。原始记录 [`v366-dsh-console.json`](./prototype-shots/v366-dsh-console.json)。
- **截图证据**：[`v366-dsh-dock.png`](./prototype-shots/v366-dsh-dock.png)（面板挂载与轮次）、[`v366-dsh-logs.png`](./prototype-shots/v366-dsh-logs.png)（审查日志）、[`v366-dsh-settings.png`](./prototype-shots/v366-dsh-settings.png)（模型设置）。
- **清理**：`run-local-smoke.ps1` 的 `finally` 按 PID/命令行停止本次启动的隔离 Host 与无头 Chrome，未停止用户真实 DSH 宿主；`.tmp` 不纳入版本库。

### 26.5 未覆盖与限制

- 未调用真实 Codex/DSH 模型在真实 PR 失败检查上完成端到端修复；自动化用 `makeLlm` 假模型覆盖状态机、上下文与提交/推送/新 head 门禁，验证的是流程不再因 `insufficient_evidence` 提前停止，不代表模型实际修复质量。
- `CHECK_CODEX_FIX_SYSTEM_PROMPT` 允许检查仓库与本地检查，未单独用真实 Codex 进程跑完整检查修复轮；共享 `runCodex` 的 stdin 传输与既有大日志检查修复分析回归仍通过。
- 真实 DSH 冒烟使用只读快照夹具与页面内 mock，不是原生 GitHub PR 数据；隔离环境无法解析 `example/dock-smoke`，原生详情区显示 Forge 自身错误提示。面板挂载、排序、日志、切回、模型设置与零控制台异常已真实验证。
- 日志证据中的文件路径提取基于常见相对路径模式，覆盖不到所有表达方式；未识别到路径时会回退 PR diff，模型仍可通过工具（Codex）或 diff 上下文尝试定位。
- **交付记录**：本轮改动位于工作树（`check-fix-service.js`、`review-service.js`、`client.js`、`test/check-fix-service.test.mjs`、`README.md`、`docs/PRD.md`、`docs/TEST_CASES.md`、`docs/TEST_REPORT.md` 及 `docs/prototype-shots/v366-dsh-*`），未创建新提交、未推送远端。

## 27. 仓库切换时忽略旧状态响应（审查第 1 轮）

- 竞态检查通过。延迟返回的旧路径错误不会清除新选择，旧快照不会覆盖新快照，切回同一路径也不会接受旧请求。当前路径失效时仍会清除覆盖并回退到会话目录。
- `node --check client.js`、仓库路径用例及 Dock TDZ 检查通过。`npm test` 在 `ci-fix-prototype.test.mjs` 的 CDP `Page.enable` 处因未完成的顶层 await 退出，切换到 Edge 重试结果相同。
- 隔离 DSH 使用本次修改的插件启动。无头 Chrome 在建立可用的 CDP 页面前以 `2147483651` 退出，未能采集页面或控制台截图，真实 DSH 渲染门禁未通过。

## 28. 合并远端审查修复后的最终复验（2026-12-21）

- 本分支推送前与远端 `origin/feat/review-ledger-and-render-fix` 的三个审查修复提交（`09e9190`、`b477fd7`、`a1e29e3`）发生分叉，已逐次 rebase 到 `a1e29e3` 之上。远端新增的 `client.js` 变更（仓库切换竞态、阻塞问题判定、手动修复建议过期确认）与 `review-service.js`/`pr-api.js` 变更已与 v3.6.4/v3.6.5 修复合并，未手工丢弃。
- **全量测试**：在 rebase 后的最终代码上执行 `npm test`，退出码 0；`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`PROTOTYPE_TESTS_PASSED 12` 及全部会话目录/提示词传输/检查修复回归通过。
- **对话顶部本地审查面板**：同步最终 `client.js` 等文件到隔离插件副本（SHA-256 一致）后重跑 `local-smoke.mjs`，退出码 0；`state` 请求 `repoPath` 为会话目录 `C:\Users\a\AppData\Local\Temp\codex-review-local-smoke`，两次状态响应均 HTTP 200、`ok:true,snapshot:null`，面板可见且 `consoleErrors: []`。证据已刷新为 [`v365-local-review-evidence.json`](./prototype-shots/v365-local-review-evidence.json) 与 [`v365-local-review-panel.png`](./prototype-shots/v365-local-review-panel.png)（检查时间 2026-12-21T13:58:10.824Z）。
- **PR 详情 dock 面板**：重跑 `smoke.mjs`，退出码 0，`DSH_RETRY_PUSH_SMOKE_PASSED`；初始 `push_failed`、重新推送中、成功三态按钮正确，排序/日志/切回/模型设置交互无异常，`cdp-console.json` 的 `consoleErrors: []`。证据已刷新为 [`v366-dsh-console.json`](./prototype-shots/v366-dsh-console.json)、[`v366-dsh-dock.png`](./prototype-shots/v366-dsh-dock.png)、[`v366-dsh-logs.png`](./prototype-shots/v366-dsh-logs.png)、[`v366-dsh-settings.png`](./prototype-shots/v366-dsh-settings.png)（2026-12-21 21:58 本地时间）。
- **清理**：两次冒烟均在 `finally` 中按 PID 停止自行启动的隔离 DSH Host 与无头 Chrome；未触碰用户真实 DSH 宿主。

## 29. 手动修复建议的过期确认（审查第 1 轮）

- API 与服务回归覆盖缺少标识、审查任务 ID 不匹配及建议 ID 不匹配。过期确认未调用修复模型，也未创建修复轮次。Dock TDZ 检查通过。
- 默认 `npm test` 在无头 Chrome 的 CDP `Page.enable` 处退出。重跑时通过临时启动参数为测试浏览器添加 `--no-sandbox`，两个原型测试完成后通过 CDP 关闭各自的浏览器实例，完整测试退出码为 0。
- 在隔离 DSH 的真实 PR 详情中，用临时右栏和只读快照挂载本次修改的插件。验证建议确认弹层的打开和取消、轮次正序与倒序、审查日志、返回审查代码、展开模型设置。未发起修复或保存设置。CDP 记录的未捕获异常、`console.error` 和浏览器错误日志均为 0。
- 原始 CDP 记录和截图保存在 `%TEMP%/dsh-advisory-pr-bbf9da6/`，包括 `advisory-console.json`、`advisory-dock.png`、`advisory-dialog.png`、`advisory-logs.png` 和 `advisory-settings.png`。

## 30. 审查面板默认显示当前会话工作区目录（v3.6.7，2026-12-21）

> 对应需求：[PRD v3.6.7](./PRD.md) FR-02、§10 验收项 33、§11 风险表；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 25 节 `TC-DEFCWD-01~06`。**结论：已实现；自动化与两次真实隔离 DSH 渲染冒烟均通过；未调用真实模型或未提交审查业务仓库。**

### 30.1 修复内容

- `client.js`：新增 `defaultRepoInput(storedRepo, sessionCwd)` 与 `normalizeRepoOverride(typed, sessionCwd)`，输入框默认展示当前会话工作区；未显式覆盖时传给 `state/start` 的 `repoPath` 仍为空。会话目录晚于挂载解析时通过 effect 同步输入框；失效覆盖清除后 `setRepoInput(sessionCwd)`；「切换」清空或填回当前工作区归一为无覆盖并恢复默认显示。输入框 `aria-label="仓库路径"`，占位文案「默认使用当前会话工作区，可填写其他本地 Git 仓库目录」，「切换」提示说明清空/同值恢复默认。
- `test/local-repo-path.test.mjs`：新增 5 项断言，覆盖 `defaultRepoInput` 有/无覆盖、`normalizeRepoOverride` 空值/同值/显式路径，以及客户端渲染默认值、清理后恢复默认、新占位文案与会话键。
- `docs/prototype.html`：交互原型同步默认目录显示、占位文案与可访问名称。
- 本轮代码提交 `ec5c348`（`fix(codex-review): show current workspace path by default`）已 rebase 到远端审查修复 `b110239` 之上；rebase 后的本地顺序为 `ec5c348 → b110239 → aee6b93 → a1e29e3`，未手工丢弃远端变更。

### 30.2 自动化验证（全部通过）

- 在 `codex-review/` 执行 `npm test *> .tmp/retry-push-dsh/test-final.log`，退出码 0；日志显示全量套件、`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 与 `PROTOTYPE_TESTS_PASSED 12` 均通过。
- `test/local-repo-path.test.mjs` 新增 `panel shows session cwd by default and stores only explicit overrides` 通过；既有按会话隔离、旧全局键只读清理、远端链接拒绝与失效路径回退回归未受影响。
- rebase 前后均同步源码与隔离插件副本并比对 SHA-256 一致：`client.js` 为 `D00FF9A21AD390B99394001546733E59F80350F2409E95D5C7C743419BAC97B3`，`review-service.js` 为 `0BEC2F5AF638630C8DC8660D84245B27D092F3C4857E610607C32633E25C1BB0`。

### 30.3 真实 DSH 渲染冒烟（强制门禁，已通过）

- **环境**：隔离工作区 `.tmp/retry-push-dsh`（独立 `DSH_HOME` 与 `CODEX_REVIEW_STATE_DIR=state-local`）。用 `run-local-smoke.ps1` 分别运行 `local-smoke.mjs` 与 `smoke.mjs`；最终复跑两项均退出码 0。隔离 DSH Host 与无头 Chrome 在 `finally` 中按 PID 停止，未触碰用户真实 DSH 宿主、真实状态目录或模型。
- **对话顶部本地审查面板**：`local-smoke.mjs` 输出 `PASS local DSH review panel` 与 `local-smoke.mjs exit=0`。证据 [`v367-local-review-evidence.json`](./prototype-shots/v367-local-review-evidence.json)（`checkedAt: 2026-12-21T15:24:55.290Z`）记录 `repoInputValue` 为会话目录 `C:\Users\a\AppData\Local\Temp\codex-review-local-smoke`，占位文案为新的默认工作区说明；两次 `state` 请求均带该目录、HTTP 200、`ok:true,snapshot:null`，`consoleErrors: []`。截图 [`v367-local-review-panel.png`](./prototype-shots/v367-local-review-panel.png) 确认面板可见、默认目录显示、开始/刷新/设置按钮正常。刷新与轮次按钮交互未报异常。
- **PR 详情 dock 面板**：`smoke.mjs` 输出 `initial push_failed UI passed`、`retrying UI passed`、`success UI passed`、`DSH_RETRY_PUSH_SMOKE_PASSED`、`smoke.mjs exit=0`。默认倒序 `['2','1']`、正序、审查日志、切回审查代码与模型设置展开均可用；原生 PR 详情因夹具 `example/dock-smoke` 不存在显示 Forge 自身错误，是隔离环境限制，不阻断插件面板验收。CDP 记录 [`v367-dsh-console.json`](./prototype-shots/v367-dsh-console.json) 的 `consoleErrors: []`，`calls` 为 `state → state → retry-push → state → state`，始终在页面内 mock，不触发真实模型、Git 推送或写入。截图见 [`v367-dsh-push-failed.png`](./prototype-shots/v367-dsh-push-failed.png)、[`v367-dsh-retrying.png`](./prototype-shots/v367-dsh-retrying.png)、[`v367-dsh-logs.png`](./prototype-shots/v367-dsh-logs.png)、[`v367-dsh-settings.png`](./prototype-shots/v367-dsh-settings.png)、[`v367-dsh-success.png`](./prototype-shots/v367-dsh-success.png)。
- 未出现 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'` 或面板被静默移除，满足 `TC-RENDER-01/02/03` 与 AGENTS.md 强制门禁。

### 30.4 未覆盖与限制

- 未用真实 Codex/DSH 模型对当前会话未提交代码做端到端实际审查；冒烟验证的是面板默认值、请求参数、可见状态与交互，真实模型审查质量不在本修复范围。
- 隔离环境无法解析夹具指向的 GitHub 仓库，原生 PR 详情显示 Forge 自身错误；插件面板用只读快照验证，不代表真实远端数据。
- 输入框展示当前会话目录只是显示默认值；后端的本地仓库解析、唯一嵌套仓库自动识别、多子仓库拒绝猜测与远端链接拒绝沿用 v3.6.2/v3.6.5 既有行为。

## 31. 重推取消、远端回退与空差异复审（审查第 2 轮）

- 回归用例覆盖取消预检时保留已跟踪和未跟踪文件、远端回退后复审最新提交且不重复推送，以及手动建议修复清空差异后通过复审并结案。
- `npm test` 退出码为 0，Dock TDZ 检查通过。无头 Chrome 使用临时启动参数 `--no-sandbox`，两个原型测试完成后通过 CDP 关闭测试浏览器。
- 隔离 DSH 加载本轮插件，通过无头 Chrome 打开「代码审查」与 PR 详情。GitHub GraphQL 连接被环境拒绝，原生 PR 渲染门禁仍受阻。
- 同一 DSH 会话通过临时右栏与只读快照挂载真实插件面板。可见 PR、审查状态和两轮记录，完成正序与倒序切换、打开审查日志、返回审查代码及展开模型设置。CDP 捕获的未捕获异常、`console.error` 和浏览器错误日志均为 0。
- 证据保存在 `%TEMP%/dsh-review-round2-DQxLug/`。`native-pr.png` 与 `native-console.json` 记录原生详情加载结果，`advisory-dock.png`、`advisory-logs.png`、`advisory-settings.png` 与 `advisory-console.json` 记录面板渲染与交互。

## 32. Codex 模型目录下拉：PRD、原型与测试用例同步（v3.6.8，2026-12-22）

> 对应需求：[PRD v3.6.8](./PRD.md) FR-03/FR-10/FR-11、§8.7、§10 验收项 34、§11 风险表；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 8/15/26 节 TC-PROTO-16~19、TC-CFG-07~12、TC-CDM-01~06。**结论：方案确认阶段的文档、原型与用例交付完成；生产代码未改动，真实 DSH 渲染冒烟待生产实现后补跑，不得据此宣称生产已实现。**

### 32.1 本轮交付内容

- **PRD v3.6.8**：版本头与变更记录更新；G6 改为真目录下拉；非目标新增两条（不做自由搜索/自动推荐、不新增 provider 或改认证）；FR-03 新增 Codex 模型目录下拉条目（真目录来源/去重/隐藏过滤/三态/降级/两端共享/DSH-only）；FR-10 `model` 口径交叉引用；FR-11 明确 Codex 目录与 DSH 目录不可混用；§7.3 补 `model` 快照口径；新增 §8.7 交互与降级说明；§9 加目录可靠性/隐私条目；§10 加验收项 34（方案确认，生产实现后需真实 DSH 冒烟复核）；§11 加两行风险（目录不可用、自定义名非法）。
- **交互原型 v2.8.0**（`docs/prototype.html`）：两处面板加入 Codex 模型下拉，选项含「跟随 CLI 默认」、目录真实型号、自定义模型 ID；隐藏型号不展示；自定义空值/空白校验；目录 cached / unavailable / loading / ready 四态降级；主面板与 PR 抽屉双向同步；DSH-only 禁用但保留值；390×844 窄屏纵向布局。本轮未新增独立截图文件；原型经 CDP 真实浏览器断言验证（见 §32.2）。
- **测试用例集**：头部版本→v3.6.8；TC-PROTO-14 改为下拉、新增 TC-PROTO-16~19；§10 追踪矩阵新增 v3.6.8 行；§15 新增 TC-CFG-07~12；新增 §26 TC-CDM-01~06。

### 32.2 自动化验证（已通过）

- 在 `codex-review/` 执行 `node --test test/prototype.test.mjs`，本机 Chrome 无头 + CDP 真实浏览器执行 15 项 check 全部通过，控制台输出 `PROTOTYPE_TESTS_PASSED 15`；新增 4 个场景覆盖 TC-PROTO-16~19（下拉默认/显式选择、自定义校验与两端共享、目录四态降级、DSH-only 保留恢复）。
- 本轮仅改文档、原型与测试描述，**未改动生产代码**，因此 `npm test` 中依赖生产源码的静态/Dock TDZ 断言沿用既有结果，不作为本轮生产验收依据。

### 32.3 未覆盖与限制（生产实现后必办）

- 真实 DSH 挂载与控制台零异常尚未针对本方案执行；生产实现后必须按 AGENTS.md 强制门禁与 §17 补跑真实 DSH 渲染冒烟（本地面板与 PR dock 展开模型设置、切换下拉、保存并切 Tab），并留存控制台无异常截图与面板截图。
- 目录读取来源（`codex-app-server model/list`）、去重与隐藏过滤、`model` 快照与 `-m` 透传、配置跨面板共享等生产逻辑均待实现（TC-CFG-07~12）。
- 未调用真实 Codex/DSH 模型、未提交或推送任何审查业务仓库；本轮不触发真实模型或写入操作。

## 33. 自动修复失败后原地重试与超时诊断（v3.6.10，2026-12-22）

> 对应需求：[PRD v3.6.10](./PRD.md) FR-14「失败后原地重试」；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 28 节「自动修复失败后原地重试」`TC-RF-01~08`。**结论：已实现；完整 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常。**

### 33.1 现场与根因

- 用户截图中的任务（第 3 轮自动修复）显示 `blocked`、红色「修复失败：Codex 修复失败（退出码 1）」且错误正文夹带 `Reading prompt from stdin...` 与指令原文；卡片称「本轮修复未产生可提交的改动」，底部却只有「重新审查 / 刷新状态」。
- 核对 `state.json`、history 日志、Codex 会话与隔离副本：10:29:58 点击继续修复 → 10:30:02 准备副本 → 10:50:03 被终止，恰好 20:01。`runFix` 给 Codex 修复设置 `timeoutMs = 20 * 60 * 1000`（20 分钟），`runCodex` 到点调用 `killChild`（Windows `taskkill /T /F`），但结果没有 `timedOut` 标记。被杀子进程以退出码 1 结束，被当作普通非零退出；错误信息拼接 `stderr || stdout`，于是把 stdout 里回显的 prompt 当成错误展示。模型实际已在隔离副本修改 `review-service.js`、`test/pr-advisory-fix.test.mjs`、`docs/TEST_REPORT.md` 等文件，只是未提交；「未产生改动」是错误判断。
- 交互与服务端原因：`continuePr` 仅接受 `max_rounds / issues_found`，`blocked` 一律拒绝；客户端也只在这两种终态显示继续修复按钮。因此修复失败只能重新审查，无法沿用已保存的审查结论重试同一轮。

### 33.2 修复内容

- `review-service.js`：`runCodex` 在启动定时器时置 `timedOut`（随子进程 close 结果返回，只有真正的超时路径为 true）；`runReview`、`runCodexPrReview`、`runFix` 显式识别超时并抛出 `error.code = 'ETIMEDOUT'`，修复/审查超时给出中文明确提示，修复超时文案提示可点击「重试修复」、沿用当前审查结论、无需重新审查，不再回显 prompt 或声称「未产生改动」。`continuePr` 新增 `retryingFailedFix`：仅当 `status === 'blocked'`、`autoFix` 开启、非只读、仍有 `open/still_open` 阻塞、最近一条 `fixRounds` 是当前 `round` 的非手动记录且 `pushed !== true`、状态为 `failed/fix_failed` 时放行；复用失败修复记录并把 `status/summary/error/technicalError/testOk/pushed` 等复位，沿用 `reviewRounds` 最新结论，不追加预算、不写 budget 事件、不重新调用审查模型。远端 head 不一致仍拒绝并保持 `blocked`。失败终态 `message` 简化为「PR 修复失败，请查看错误信息后重试。」，生命周期事件 `next` 在修复阶段失败时指向「重试修复」或人工修改后重新审查。
- `review-ledger.js`：`summarizeLedger` 的 `blocked` 摘要在满足上述失败自动修复条件且仍有未解决阻塞时追加口径：「第 N 轮自动修复未完成，可点击「重试修复」沿用当前审查结论重新执行，不重新审查、不追加预算；也可人工处理后重新审查。」
- `client.js`：终态操作区新增 `retryingFailedFix` 判定与服务端条件对齐；命中时显示全宽主按钮「重试修复」（仍复用 `controlReview('continue')` 与 `data-codex-review-action="continue"`），处理中显示「正在重试修复…」，次按钮为「重新审查 / 刷新状态」。`renderFixCard` 按 `fix.error` 区分超时、普通失败与确实无改动：分别显示「本轮修复超时，尚未提交或推送」「本轮修复失败，尚未提交或推送」「本轮修复未产生可提交的改动」，失败说明与下一步提示同步区分；只有当前 `blocked` 轮次展示重试指引，历史失败卡不误导。
- 回归测试：`test/review-ledger-service.test.mjs` 新增/补齐失败自动修复同轮重试成功（同一 `jobId`、`reviewRounds: 2`、`fixRounds: 1`、`reviewCalls: 2`、`fixCalls: 1`）、head 变化拒绝且记录不变、复审失败等非修复 `blocked` 不可重试、真实子进程超时 `timedOut/ETIMEDOUT` 与不泄露 prompt 的文案断言；`test/dock-panel.test.mjs` 更新继续修复静态断言并新增「dock retries a failed automatic fix round in place and explains why the failure card stopped」。无新增依赖、无 API 契约变化（仍为 `continue` 动作）。

### 33.3 验证证据（已通过）

- 完整 `npm test`（`codex-review/`）最终退出码 **0**，日志 `.tmp/retry-push-dsh/test-final-4.log`（264 行、32186 bytes、SHA-256 前缀 `A23D614EC1B1B395`）：`PASS` 计 **157** 条，`not ok` 计 **0** 条。关键行包含 `PASS review ledger service continue failed fix: blocked automatic fix retries the same round without re-review or extra budget: {"jobId":"pr-mxy5ykss-4thu","reviewRounds":2,"fixRounds":1,"reviewCalls":2,"fixCalls":1}`、`PASS review ledger service blocked review failures stay non-retryable`、`PASS review ledger service timeout failures surface actionable retry messages without echoing the prompt`、`ok - dock retries a failed automatic fix round in place and explains why the failure card stopped`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`PROTOTYPE_TESTS_PASSED 18`。
- 排查说明：在同一工作区还有其它自动化 npm test / 隔离 DSH 冒烟并发运行时，前面 3 次全量运行分别偶然卡在既有的 `pr-retry-push.test.mjs` Git `rev-parse`、`local-repo-path.test.mjs` Git `add`、`review-ledger-service.test.mjs` 等待 `preparing → fixing`；这些文件单独复跑均通过（review-ledger-service 14 场景、pr-retry-push 6 项、local-repo-path 9 项），并非本次改动逻辑失败。等并发进程结束后的第 4 次全量运行 exit 0，作为强制门禁依据。
- 真实隔离 DSH 渲染冒烟：同步 `client.js / review-service.js / review-ledger.js` 到隔离 profile 并核对哈希一致，`smoke-retry-fix.mjs` 退出 0、输出 `DSH_RETRY_FIX_SMOKE_PASSED`。真实隔离 DSH 页面 + 真实无头 Chrome/CDP 打开 PR 详情，加载只读夹具（截图从修复失败开始）：blocked 按钮 `['⚙ 模型设置','重试修复','重新审查','刷新状态']`；同会话切换倒序/正序（轮次按 `[3,2]` 排列）、打开审查日志 Tab（3 条事件）、切回代码审查 Tab、展开模型设置，全程 `consoleErrors: []`、无未捕获异常、无 TDZ 或 `slot entry crashed in 'shell.overlay'`。点击「重试修复」只命中页面内 mock 的 `continue` 请求：运行态按钮 `['⚙ 模型设置','暂停审查','终止审查','刷新状态']`，终态显示「已推送」「复审通过」且重试入口消失为 `['⚙ 模型设置','重新审查','刷新状态']`。无重复 banner；修复失败卡事实为「本轮修复超时，尚未提交或推送」而非未产生改动。
- 真实冒烟证据：[`dsh-retry-fix-blocked-20261222.png`](./prototype-shots/dsh-retry-fix-blocked-20261222.png)（1350×1000）、[`dsh-retry-fix-retrying-20261222.png`](./prototype-shots/dsh-retry-fix-retrying-20261222.png)、[`dsh-retry-fix-success-20261222.png`](./prototype-shots/dsh-retry-fix-success-20261222.png)、[`dsh-retry-fix-sorted-20261222.png`](./prototype-shots/dsh-retry-fix-sorted-20261222.png)、[`dsh-retry-fix-settings-20261222.png`](./prototype-shots/dsh-retry-fix-settings-20261222.png)、[`dsh-retry-fix-console-20261222.json`](./prototype-shots/dsh-retry-fix-console-20261222.json)（`consoleErrors: []`）。冒烟脚本使用页面内 fetch mock 与只读夹具，未调用真实模型或写入任何业务仓库。

### 33.4 未覆盖与限制

- 真实 DSH 冒烟使用只读快照夹具 + 页面内 `fetch` mock，验证按钮显示、请求动作及渲染状态切换；未对用户原始失败任务实际点击「重试修复」，也未调用真实 Codex/DSH 模型或真实 Git 推送。服务端真实 Git 流程由 `review-ledger-service` 的临时仓库用例覆盖。
- 模型为何超时前未结束尚未证实；隔离副本 `workspace-77UDkf…` 中遗留的未提交改动是否为完整修复、能否通过项目测试尚未验证，必须保留/先备份，不要直接清理或强制重置。
- 失败重试会重新执行当前轮修复，仍受原 20 分钟超时与最大轮次约束；若根因持续（模型再次超时/代码始终无法修复），仍会回到 `blocked` 且可再次手动重试，不会无限自动循环或消耗额外审查轮次。

## 34. 手动定向修复推送失败后支持「重新推送」（v3.6.11，2026-12-22，需求调整）

> 对应需求：[PRD v3.6.11](./PRD.md)（变更记录明确「需求调整」；§4.1、§5.3~§5.6、FR-15/FR-16、§7.5、§8.6、§10 验收项 22/24/28）；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 28 节 `TC-MANUAL-RETRY-01~04`，并同步第 18 节 `TC-ADV-11`、第 19 节 `TC-RP-01/08`；原型 `docs/审查轮次与日志原型.html` 同步新增 `manual_push_failed / manual_retry_reviewing / manual_retry_passed` 三场景与「重新推送」交互。**结论：已实现；全量 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常。**

### 34.1 问题与判断

- 用户现场（`pr-092e92fcea38c6d2`，`https://github.com/sylvanxiao2/nova-platform/pull/1`）第 3 轮「手动修复 仅针对建议 #1」推送失败，卡片提示「点击『重新推送』重试」，但底部只有「重新审查」与「刷新状态」，没有「重新推送」按钮。
- 状态文件显示 `status:'clean'`、`autoFix:true`、`readOnly:false`，最近 `fixRounds` 为 `mode:'manual_advisory'`、`status:'push_failed'`、`commitSha:'c7e13ce0e81d84170bf73849cb6fba8abb837655'`，技术错误为网络 `Recv failure: Connection was aborted`；本地提交完好、工作区干净、无进程占用。可恢复的推送失败无需重新审查。
- 根因：v3.6.1 的 `retry-push` 仅认 `job.status === 'push_failed'`（自动修复）；手动定向修复推送失败由 `settleManualAdvisoryFailure` 刻意保持 `status:'clean'`（不影响合并判定），客户端与服务端均由任务状态拦截，造成文案与按钮不一致。

### 34.2 定性与同步范围

- **定性：需求范围调整，不是单纯 bug 修复**。起因是手动修复推送失败卡片提示有「重新推送」却无按钮的缺陷，但 v3.6.1 / FR-16 既有口径明确「重新推送」只作用于自动修复 `push_failed`，按原需求补齐按钮会越界，因此先明确需求调整：把「重新推送」的适用范围扩展到手动定向修复保留的本地检查点，成功后仅执行一轮定向复审、不进入自动修复循环，仍保持 `clean` 与非阻塞建议语义。
- **同步范围**：`docs/PRD.md` 正文全篇口径、`docs/审查轮次与日志原型.html`（三场景 + 规则 + 交互）、`docs/TEST_CASES.md`（§28 与 §18/§19 联动条目）、本报告 §34；实现与自动化回归见 §34.3。

### 34.3 修复内容

- `review-service.js`：`retryPushPr` 改为按「最近一轮存在未推送本地修复提交检查点」判定，除自动修复 `push_failed` 外接受 `status:'clean' && fixRecord.mode === 'manual_advisory' && status === 'push_failed' && pushed === false && commitSha`；手动定向修复重试不要求 `autoFix === true`，仍禁止只读模式。`runPrRetryPush` 对手动检查点用 `completeManualAdvisoryFix` 收口台账，成功后走 `runManualAdvisoryReview` 单轮复审（不进入自动修复循环、不改动其他建议），失败仍保持 `clean` 且建议为非阻塞（`manual_push_failed`），检查点与本地提交保留、可再次重试。
- `client.js`：`canRetryPush` 同步允许 `clean` 状态下的 `manual_advisory/push_failed` 检查点，不要求 `autoFix === true`；失败卡片文案与按钮一致。
- 新增 `test/pr-manual-retry-push.test.mjs`（4 个真实 Git 场景：重试成功并单轮复审、二次失败保持 clean 且可再重试、复审仍报告建议保持非阻塞、无检查点的 clean 任务拒绝重试），加入 `package.json`；`test/dock-panel.test.mjs` 新增真实表达式求值断言覆盖按钮判定。

### 34.4 验证证据

- `npm test` 全量退出码 0（日志 `.tmp/full-test-manual-retry.log`；含 `test/pr-manual-retry-push.test.mjs` 4 项、`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`）。需求口径同步后再次执行全量 `npm test` 退出码 0，新增 `dock-panel.test.mjs` 用例 `prototype demonstrates manual advisory push failure retry push and single targeted review (v3.6.11)` 断言原型三场景、按钮与交互；`test/prototype.test.mjs` 真实 Chromium 21/21（`PROTOTYPE_TESTS_PASSED 21`）与全部静态/原型门禁通过。
- 真实 DSH 渲染冒烟：同步 `client.js / review-service.js / review-ledger.js / pr-api.js / index.js / package.json / cordis.patch.yml` 到隔离 profile 并核对 SHA-256 一致；`run-local-smoke.ps1 -SmokeScript smoke.mjs` 退出码 0，输出 `DSH_RETRY_PUSH_SMOKE_PASSED`。自动修复推送失败与手动定向修复推送失败两类快照均真实挂载并显示「重新推送」；手动夹具按钮为 `['⚙ 模型设置','重新推送','重新审查','刷新状态']`，点击只命中页面内 mock 的 `retry-push`，未触发真实模型或 Git 写入。排序正序/倒序、审查日志、切回审查代码、展开模型设置均无异常；CDP `consoleErrors: []`，无 TDZ 或 `slot entry crashed in 'shell.overlay'`。
- 证据：[`real-dsh-manual-retry-push.png`](./prototype-shots/real-dsh-manual-retry-push.png)、[`real-dsh-manual-retry-push-success.png`](./prototype-shots/real-dsh-manual-retry-push-success.png)、[`real-dsh-manual-retry-push-console.json`](./prototype-shots/real-dsh-manual-retry-push-console.json)。隔离 DSH 与无头 Chrome 已按 PID 清理，端口 59321 无残留监听。

### 34.5 未覆盖与限制

- 冒烟使用只读快照夹具与页面内 `fetch` mock，未对用户真实 PR 点击「重新推送」；服务端流程由真实 Git 临时仓库的自动化用例覆盖（本地提交、变基、普通推送、复审）。
- 网络类失败重试仍需远端可访问；若远端已有新提交且与本地修复冲突，会中止变基、恢复本地提交、不覆盖远端；自动修复保持 `push_failed`，手动定向修复按 FR-15 保持 `clean` 且建议仍为 `advisory`，两类均保留本地检查点可再次「重新推送」。

## 35. 本地审查三分区工作台（v3.6.9，2026-12-22，方案确认阶段）

> 对应需求：[PRD v3.6.9](./PRD.md) FR-17、§5.7、§7.6、§8.8、§10 验收项 35、§11 风险表；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 27 节 `TC-LOCAL-01~08`。**结论：方案、PRD、原型与用例已同步；生产代码未改动；原型与强制回归门禁通过，生产实现后的三分区真实 DSH 交互仍待完成。**

### 35.1 变更内容

- PRD 明确本地面板的四个层次：常驻顶部（状态/仓库路径/主操作）+ `代码审查`（默认）/ `审查日志` / `模型设置` 三个内容分区；结构化 `reviewRounds[]/fixRounds[]/issues[]/logEvents[]` 与旧 `findings[]/commits[]/logs[]` 回退口径，会话隔离、PR 面板与 API/自动修复语义不变。
- `docs/prototype.html` 升至 v2.9.0：新增 `local-workbench`、`local-workbench-legacy` 两个只读场景；Tab 行具备 `role="tablist"/"tab"/"tabpanel"`、`aria-selected`/`aria-controls`、方向键切换与焦点保持；工作台展示阶段步骤条、审查/修复轮次、问题台账、日志分组/技术详情折叠；模型设置分区承接 v3.6.8 Codex 下拉；旧格式场景验证缺字段与空值回退。
- `test/prototype.test.mjs` 新增 3 项真实浏览器用例：步骤条/时间线/问题台账、日志分组与脱敏、键盘导航与旧快照回退；原有 Codex 下拉、DSH 设置、PR 抽屉等 15 项继续通过。

### 35.2 验证证据（已通过）

- 完整 `npm test`（`codex-review/`）退出码 **0**，覆盖全部 25 个测试脚本，包括 `test/dock-panel.test.mjs` 的 TDZ 静态门禁（`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`）与 `test/prototype.test.mjs` 的 18 项真实浏览器 check（末尾 `PROTOTYPE_TESTS_PASSED 18`）。
- 真实 DSH 本地面板冒烟：`run-local-smoke.ps1` 默认 `local-smoke.mjs` 退出码 0，输出 `PASS local DSH review panel`；面板真实挂载，仓库路径显示当前会话工作区，控制台零异常。
- 真实 DSH PR 详情面板冒烟：`run-local-smoke.ps1 -SmokeScript smoke.mjs` 退出码 0，输出 `DSH_RETRY_PUSH_SMOKE_PASSED`；`push_failed → retrying → success` 与手动定向修复推送失败/重新推送均通过，排序、日志、切回审查代码与模型设置展开无异常，控制台零异常。本轮只验证现有 PR 面板未被文档/原型改动影响，不代表 v3.6.9 生产三分区已实现。

### 35.3 未覆盖与限制

- v3.6.9 是方案确认版本：生产 `client.js` 尚未实现三个内容分区、结构化过程数据与旧格式回退；TC-LOCAL-01~07 的「生产实现待复核」与 TC-LOCAL-08 的真实 DSH 三分区交互仍为待办。
- 本轮真实 DSH 冒烟使用现有本地面板与 PR 详情夹具，验证文档/原型/测试改动未破坏既有面板；没有对未实现的三分区执行真实 DSH 交互验收，也不得把原型通过当作生产通过。
- 原型截图用于交互审阅，不替代生产验收；生产实现后必须按 §17 与 AGENTS.md 强制门禁重跑真实 DSH 三分区冒烟、留存控制台与面板截图，并再次核对 TDZ 静态门禁。

## 36. Codex 修复失败后自动回退 DSH 模型（v3.6.12，2026-12-22）

> 对应需求：[PRD v3.6.12](./PRD.md) FR-03；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 29 节 `TC-FB-01~09`。**结论：已实现并完成复核补强；最终全量 `npm test` 退出码 0（185 PASS / 0 not ok，原型 21 项通过），真实隔离 DSH 渲染冒烟 `DSH_FALLBACK_SMOKE_PASSED`、控制台零异常。**

### 36.1 问题与取舍

- 用户追问（截图后续）：Codex 长时间未完成/不能修复时，能否让 DSH 模型尝试修复，而不是只能重新审查。上一版 v3.6.10 已支持失败后点击「重试修复」，但仍由同一 Codex 引擎执行；若 Codex 再次超时或退出，用户仍无法完成修复。
- 设计取舍：只在 `engine:auto` / `engineMode:auto` 的自动修复中切换引擎，`engine:codex` 显式选择保持不切换；复用 v3.6.4 已实现的 DSH 模型自动回退与界面配置，不新增依赖、不新增 API 动作、不新增 budget 事件、不增加审查轮次。DSH 与 Codex 修复使用同一工作副本，Codex 失败前已落盘改动不会自动丢弃或强推：回退后的 DSH 会先检查当前文件内容，补齐缺失修改；若现有改动已经完整，DSH 可返回空 `edits` 说明无需再改，调用方再用相对本轮起点的文件指纹确认确实有改动后才进入测试/提交。本地审查直接操作用户仓库，因此更不能擅自回滚；如 `prTestCommand` 配置则仍按 PR 自动修复原流程执行。Codex 仍支持 `autoFix:false` 只读审查回退，本地/PR 审查路径不受影响。

### 36.2 实现内容

- `review-service.js`：`runCodex` 在 close 结果保留 `timedOut`；`runFix` 超时/普通非零退出/进程异常时，自动修复由 `fallbackFromCodex(job, error, stage, { runtimeFailure: true })` 切换到 `job.engine='dsh'` 并执行 `runDshFix`，成功后在修复记录写入 `engine:'dsh'` 与实际 `engineLabel`，日志事件记录「Codex 未能完成，已自动回退 DSH 模型 provider/model」及原因；DSH 也失败时错误合并保留 Codex 原始原因与 DSH 失败原因。PR 自动修复在 Codex 无文件改动时同样回退 DSH；本地自动修复路径也复用该能力，显式 `codex` 不回退。
- 复核补强（2026-12-22）：① 新增 `syncActiveFixEngine(job, round)`，自动修复、手动定向修复、回退成功或二次失败时均把 `engine/engineLabel` 写入当前运行中的修复记录；手动记录初建也带实际初始引擎。② `runDshFix` 识别内部选项 `resumingPartialWork`：仅 Codex 回退后的 DSH 可返回空 `edits` 表示「现有改动已完整」，prompt 要求其先检查当前文件并只补缺失部分；普通直接 DSH 修复仍对空 `edits` 报错，不会把空回复当成功。该选项由 `runFix` 回退路径、PR/手动/本地无改动回退调用传入；最终是否有效仍由外层文件指纹/可提交文件列表决定。
- `review-ledger.js`：失败摘要/失败指引继续兼容原地重试；回退成功后同一轮修复记录标记为实际 DSH 引擎。
- `client.js`：修复卡片为实际由 DSH 完成的自动修复显示「DSH 模型修复」标签；v3.6.10 的「重试修复」、超时/报错/无改动文案继续保留。
- 交互原型与测试：`docs/prototype.html` 升至 v3.0，在本地审查工作台新增 `fix-timeout-fallback`（「Codex 修复超时 → DSH 同轮自动回退」）场景：演示同一任务同一轮回退、回退 warning 与原因、技术详情 `codex.timedOut=true`、实际引擎标签「DSH 模型修复」以及 DSH 修复后的复审通过；`test/prototype.test.mjs` 新增真实浏览器场景用例，验证轮次时间线、问题台账、日志分组/展开技术详情和切回代码审查。`docs/PRD.md`、`docs/TEST_CASES.md`（新增 `TC-FB-07`）与本节同步。
- 测试：`test/review-ledger-service.test.mjs` 新增修复超时自动回退 DSH 并完成提交推送复审、Codex 无改动回退 DSH、显式 `codex` 不回退、`auto` 下 DSH 也失败时保留双方原因，以及「Codex 超时前已落盘完整修复、DSH 空 edits 确认现有改动后继续提交推送复审」等场景；`test/pr-advisory-fix.test.mjs` 新增手动定向修复 Codex 超时后回退 DSH 并记录实际引擎；`test/fallback.test.mjs` 补齐本地无改动回退；`test/dock-panel.test.mjs` 断言 DSH 引擎标签。`docs/PRD.md`、`docs/TEST_CASES.md`（`TC-FB-01~09`）同步 v3.6.12。

### 36.3 验证证据（已通过）

- 最新全量 `npm test`（复核补丁与最终工作区，含原型 v3.0 及并行 CI 修复原型用例）：日志 `.tmp/audit-full-test-2.log`（275 行、44898 bytes、SHA-256 前缀 `D36976554562BBE5`），`PASS` 计 **185** 条、`not ok` 计 **0** 条、`PROTOTYPE_TESTS_PASSED 21`、`NPM_TEST_EXIT=0`。关键行：`PASS review ledger service fallback fix: DSH confirms the complete edits already left by a timed-out Codex in the same round`、`PASS advisory fix manual advisory fix falls back from timed-out Codex to DSH and records the actual engine: {"fixRound":2,"engine":"DSH 模型（fake-provider/fake-model）","status":"resolved"}`、`All review ledger service tests passed (19 scenarios)`、`All advisory fix tests passed (6 scenarios)`、`PASS local auto-fix falls back to DSH after Codex made no file changes`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`CI_FIX_PROTOTYPE_OK`、`PROTOTYPE_TESTS_PASSED 21`、`NPM_TEST_EXIT=0`。更早的 `.tmp/fallback-prototype-full-test.log`（181 PASS、原型 19 项）与 `.tmp/fallback-dsh-test-final.log`（180 PASS）为复核前记录；复核期间第一次全量 `.tmp/audit-full-test.log` 因另一并行任务正在编辑未跟踪的 `docs/原型.html` 而在无关的 `ci-fix-prototype.test.mjs` 布局断言失败，待并行修改结束后不改动该文件重跑 `.tmp/audit-full-test-2.log` 即全部通过；以最终日志为准。
- 真实隔离 DSH 渲染冒烟：`client.js / review-service.js / review-ledger.js` 同步到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` 并核对 SHA-256；`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .tmp\retry-push-dsh\run-local-smoke.ps1 -SmokeScript smoke-fallback.mjs` 退出码 0，日志 `.tmp/fallback-dsh-smoke.log` 末尾 `fallback success UI passed`、`fallback logs passed: 5`、`DSH_FALLBACK_SMOKE_PASSED`、`smoke-fallback.mjs exit=0`。
- 真实页面 + 真实无头 Chrome/CDP 打开 PR 详情，只读夹具为「Codex 修复超时 → 自动回退 DSH（fake-provider/fake-model）→ DSH 推送 ddd4444 → 复审通过」终态：页面显示「审查通过」「已解决 2」「0 项待修复」，修复卡显示「已推送」「已修复阻塞问题 #1，并推送到 PR 分支」「DSH 模型修复」「提交 ddd4444」「测试通过」，底部按钮仅 `['⚙ 模型设置','重新审查','刷新状态']`（无重试/继续修复入口）。同会话切换倒序/正序、打开审查日志 Tab（5 条事件，含 `Codex 未能完成，已自动回退 DSH 模型 fake-provider/fake-model` warning、超时原因、下一步「不增加审查轮次」、DSH 完成、推送与复审通过）、切回代码审查、展开/收起模型设置，全程 `consoleErrors: []`、无未捕获异常、无 TDZ、无 `slot entry crashed in 'shell.overlay'`。页面 `fetch` 仅 mock `state` 返回只读夹具，calls 仅 `state`，未调用真实模型或写入业务仓库。
- 证据：[`dsh-fallback-dsh-success-20261222.png`](./prototype-shots/dsh-fallback-dsh-success-20261222.png)（1350×1000）、[`dsh-fallback-dsh-logs-20261222.png`](./prototype-shots/dsh-fallback-dsh-logs-20261222.png)、[`dsh-fallback-dsh-sorted-20261222.png`](./prototype-shots/dsh-fallback-dsh-sorted-20261222.png)、[`dsh-fallback-dsh-settings-20261222.png`](./prototype-shots/dsh-fallback-dsh-settings-20261222.png)、[`dsh-fallback-dsh-console-20261222.json`](./prototype-shots/dsh-fallback-dsh-console-20261222.json)（`consoleErrors: []`）。隔离 DSH 与无头 Chrome 已清理，59321/59322 无残留监听。
- 原型真实浏览器验证：`node test/prototype.test.mjs` 日志 `.tmp/prototype-fallback-test.log`（20 行、3098 bytes、SHA-256 前缀 `E2F785BE6452811F`），退出码 0，20 条 `PASS`，末尾 `PROTOTYPE_TESTS_PASSED 19`（原 18 + 新增回退场景 1）。新增场景截图：[`prototype-fix-timeout-fallback.png`](./assets/prototype-fix-timeout-fallback.png)（764×485、SHA-256 前缀 `A90C47DCAD96B68A`）显示 2 轮审查、第 1 轮修复带「DSH 模型修复」标签与提交 `d8e4a6f2c9`；[`prototype-fix-timeout-fallback-logs.png`](./assets/prototype-fix-timeout-fallback-logs.png)（764×485、SHA-256 前缀 `77129889476B342C`）显示 6 条结构化事件，其中 2 条 warning 分别记录 Codex 修复超时与自动回退 DSH、不增加审查轮次，展开技术详情含 `codex.timedOut=true`。原型仅作交互验证，不替代真实 DSH 渲染冒烟。

- **复核后的定向回归（2026-12-22）**：`node test/review-ledger-service.test.mjs` 退出码 0，`All review ledger service tests passed (19 scenarios)`，日志 `.tmp/audit-review-ledger.log`（5858 bytes、SHA-256 前缀 `E7D6E0EF93432AE3`），含新增 `PASS review ledger service fallback fix: DSH confirms the complete edits already left by a timed-out Codex in the same round`；`node test/pr-advisory-fix.test.mjs` 在首次全量日志 `.tmp/audit-full-test.log` 中输出 `All advisory fix tests passed (6 scenarios)`，含新增 `PASS advisory fix manual advisory fix falls back from timed-out Codex to DSH and records the actual engine: {"fixRound":2,"engine":"DSH 模型（fake-provider/fake-model）","status":"resolved"}`；另单独复跑 `node test/fallback.test.mjs`（exit 0，`.tmp/audit-fallback.log`、SHA-256 前缀 `474CC7C9F1773B51`）、`node test/dock-panel.test.mjs`（exit 0，`.tmp/audit-dock.log`、前缀 `E09AB072FEEB88B6`，`not ok` 0）、`node test/pr-autofix.test.mjs`（exit 0，`PR_AUTOFIX_TESTS_PASSED 9`，`.tmp/audit-pr-autofix.log`、前缀 `954EA9856D551844`）。
- **复核后的真实隔离 DSH 冒烟**：重新同步复核后的 `client.js`（SHA-256 前缀 `404647E53957B365`）、`review-service.js`（`1F642579D5EB4210`）、`review-ledger.js`（`E8E315B5C333CB86`）到隔离 profile 并核对哈希一致；重跑 `smoke-fallback.mjs` 退出码 0，日志 `.tmp/audit-smoke-fallback.log`（614 bytes、SHA-256 前缀 `AC48689B767F688E`）含 `fallback success UI passed`、`fallback logs passed: 5`、`DSH_FALLBACK_SMOKE_PASSED`、`smoke-fallback.mjs exit=0`。刷新后的证据 JSON `checkedAt=2026-12-22T06:13:43.148Z`、`consoleErrors: []`、`logRowCount: 5`、`final.calls` 去重仅 `state`；截图与控制台证据已刷新到 `docs/prototype-shots/dsh-fallback-dsh-*`，隔离进程退出后 59321/59322 无监听。

### 36.4 未覆盖与限制

- 真实 DSH 冒烟使用只读成功夹具与 `state` mock，验证 UI 能正确呈现 DSH 回退修复后的终态与日志，不证明真实模型一定会修复成功；真实临时 Git 仓库的自动回退提交/推送/复审由 `review-ledger-service.test.mjs` 覆盖，未调用真实 Codex/DSH 模型。
- DSH 也失败时仍会回到 `blocked`，保留原始 Codex 与 DSH 失败原因，可继续原地重试或人工处理；不承诺无限重试，重试仍受现有超时与轮次预算约束。
- 未对用户原始失败工作副本执行真实回退，未清理或覆盖其中的 Codex 遗留改动；若后续需要丢弃/提交这些改动，应单独确认。回退后 DSH 的确认只解决「现有改动已完整」时不再重复修改的问题，最终仍以文件指纹、可提交文件列表与测试配置结果为准；不保证 Codex 留下的任何半成品都可通过测试或被提交。

## 37. 修复模型设置下拉样式和选项（v3.6.13，2026-12-22）

> 对应需求：[PRD v3.6.13](./PRD.md) FR-03「模型设置下拉样式与选项」、§8.9、§10 验收项 37、§11 风险表；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 31 节 `TC-MSD-01~09`。**结论：已实现；`test/review-config.test.mjs` 7 项检查（含新用例 `model pickers use opaque theme-aware options and Codex select`）、`test/prototype.test.mjs` 真实 Chromium 21/21（`PROTOTYPE_TESTS_PASSED 21`）、`test/dock-panel.test.mjs` TDZ 静态门禁与 `node --check client.js` 均通过，真实隔离 DSH 渲染冒烟通过且零 `console.error`。统一原型 `docs/原型.html` 的 `?proto=ci` 引导改为 `document.write(html + '<!--')`，生成器 `docs/_build_unified_prototype.mjs` 已同步；`test/ci-fix-prototype.test.mjs` 响应式 1920/1440/1366 通过（`CI_FIX_PROTOTYPE_OK`）；最终全量 `npm test` 退出码 0（`PROTOTYPE_TESTS_PASSED 21`、含 `CI_FIX_PROTOTYPE_OK`）。**

### 37.1 用户反馈与取舍

- 用户反馈（截图）：Codex 下拉选项呈白底，DSH 出现两个自由文本框；期望原生下拉选项使用 DSH 主题背景，DSH 模型也用下拉而不是填写。
- 取舍：生产 DSH 保持**单一合并**的 `provider/model` 选项下拉（按 `providerLabel` 分组 `optgroup`），不改成两个自由文本框；原型为便于讲解级联关系使用 `#dsh-provider`/`#dsh-model` 两级 `select` 示意，并在原型内明确标注「原型为级联示意，生产为单一合并选择（provider + model 合并为一个选项）」，避免原型与生产口径被误认为一致。主题配色统一走 DSH 主题变量并显式不透明，不依赖浏览器默认 `option` 渲染。

### 37.2 实现内容

- `client.js` 主题与配色：原生 `select`/`option`/`optgroup` 统一使用 `--dsw-alias-bg-overlay, Canvas` 不透明背景与 `--dsw-alias-label-primary, CanvasText` 前景；新增 `nativeSelectColorScheme(ctx)` 从 DSH `theme.active.colorScheme` 推导 `light/dark`，推导失败回退 `light`/`dark`；三个 `ModelSettings` 调用点均传 `ctx`，展开列表不再出现白底浅字或背景不跟随主题。
- `client.js` 生产 DSH 下拉：加载 DSH 模型目录时保留 `{key,provider,model,label,reasoningEffort}`，新增可选 `providerLabel/modelLabel`；保持单个合并 `provider/model` 选项的下拉并按 `providerLabel` 分组 `optgroup`，不改成两个文本框；旧保存值不在目录时追加 `disabled` 只读项并在 Chip 显示原值；目录状态文案为「读取模型目录中…」→「目录为空或暂不可用」或 `props.error` 时「目录暂不可用（加载失败）」，不编造型号。
- `client.js` Codex 下拉：改为原生 `select`，选项为「跟随 Codex CLI 默认（不传 -m）」（空值）、已保存值项与「自定义模型 ID…」；仅自定义时显示输入框，空值或含空白禁用保存并以 `role=alert` 提示；所有变更走 `props.onChange`，只有「保存审查设置」按钮写配置。
- 原型：`docs/prototype.html` 提供暗色不透明原生下拉（select/option/optgroup 的 `color-scheme: dark` 与主题变量）；`#dsh-provider`/`#dsh-model` 由 input 改为带 `aria-label` 的原生 `select`，provider/model 级联，切换 provider 清空 model/reasoningEffort 并提示「已切换 provider，请重新选择模型」；旧值不在目录保留 `disabled` 项，空目录/读取失败禁用 select 与保存并显示状态；补半配置/无效组合校验、窄屏单列与保存按钮独立成行。`docs/原型.html` 由统一构建同步。

### 37.3 验证证据（已通过）

- 自动化定向：`node --test test/review-config.test.mjs` 7 项检查通过，关键行 `PASS review config model pickers use opaque theme-aware options and Codex select`；断言同时覆盖「目录为空或暂不可用」「读取模型目录中…」「目录暂不可用（加载失败）」三态文案与 `function nativeSelectColorScheme(ctx)` 的存在。
- 原型真实浏览器：`test/prototype.test.mjs` 真实 Chromium 21/21 通过，末尾 `PROTOTYPE_TESTS_PASSED 21`；覆盖暗色不透明下拉、级联切换提示、半配置/无效组合校验、窄屏布局及生产/原型差异标注。
- 静态门禁：`test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；`node --check client.js` 通过。
- 真实隔离 DSH 冒烟：同步 `client.js` 到隔离插件副本后，执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript model-settings-smoke.mjs` 通过。证据 `.tmp/retry-push-dsh/model-settings-evidence.json`（`checkedAt: 2026-12-22T06:18:34.787Z`、`host: http://127.0.0.1:59321`、`trigger: 代码审查 · 尚未审查`）：
  - 三个原生 select（引擎/DSH/Codex）计算背景/前景一致且不透明（本次冒烟为浅色主题，`colorScheme: light`、前景 `rgb(15, 17, 21)`、背景 `rgb(233, 236, 242)`），`option` 同色；暗色主题由主题变量与 `nativeSelectColorScheme` 派生，原型暗色场景已覆盖。
  - `providerInputs: 0`：无 DSH provider/model 自由文本输入；`customCodexInput: false`：Codex 自定义输入默认收起；`saveVisible: true`。
  - 引擎切换后面板仍挂载（`afterDsh` 文本可读），`afterDsh.dshDisabled: true` 且文案出现「目录为空或暂不可用」；`consoleErrors: []`。
- 截图：[`model-settings-smoke.png`](../.tmp/retry-push-dsh/model-settings-smoke.png)、[`model-settings-smoke-after-interaction.png`](../.tmp/retry-push-dsh/model-settings-smoke-after-interaction.png)（位于 `.tmp/retry-push-dsh/`）。

### 37.4 未覆盖与限制

- 完整 `npm test`（`codex-review/`）退出码 **0**、无 `not ok`；最终工作树日志 `.tmp/retry-push-dsh/test-model-settings-final.log` 含 `CI_FIX_PROTOTYPE_OK`、`PROTOTYPE_TESTS_PASSED 21` 与 `ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`。原型 21 项单独日志为 `.tmp/retry-push-dsh/test-prototype-21.log`。统一原型引导与生成器已同步为 `document.write(html + '<!--')`，重建 `docs/原型.html` 后再次全量通过；此前「仍在修统一原型布局门禁」的说法作废。
- 冒烟环境无模型目录服务，DSH 下拉在 DSH-only 引擎保持 disabled 并显示「目录为空或暂不可用」，这是正确降级而不是缺陷；未在有真实模型目录服务的环境验证目录项解析与 `providerLabel` 分组 optgroup 的完整展示，相关语义由原型与静态断言覆盖。
- 原型为级联示意、生产为单一合并选择，两者交互不等价；原型通过不替代生产的真实 DSH 渲染冒烟（本节已单独执行）。暗色主题的真实 DSH 计算色未在冒烟中单独取样，仅由主题变量与 `nativeSelectColorScheme(ctx)` 保证并在原型暗色场景验证。
- 未点击「保存审查设置」触发真实配置写盘，也未调用真实 Codex/DSH 模型；`props.onChange` 与仅保存按钮写配置的语义由静态断言与原型保存流程覆盖。

## 38. 原型合并为单一文件与文档同步（2026-12-22，工程整理）

- 用户反馈：交互原型分散在多个 HTML 文件，浏览器里同时打开「审查轮次与日志原型.html」和「prototype.html」造成困惑，要求合并为一个原型文件，并按已确认方案同步 PRD/原型/测试用例（用户选择「两个都做」：**合并原型 + 按方案同步**）。
- 交付：四份历史原型（`prototype.html`、`审查轮次与日志原型.html`、`PR审查面板内嵌原型.html`、`PR审查面板双Tab原型.html`）合并为单一 [`docs/原型.html`](./原型.html)。顶部场景切换条提供「轮次与日志 / 主原型三分区 / 检查失败自动修复 / PR 内嵌面板」四组，支持 `?proto=rounds|main|ci|inline` 直达；构建脚本 `docs/_build_unified_prototype.mjs` 负责内嵌四份原型内容，验证脚本 `_verify_unified.mjs` 检查 ci/main/rounds 场景零异常。历史原型文件仅作溯源保留，不再作为主入口。 **当前状态注记**：以上为 2026-12-22 当时的交付记录；四份旧原型 HTML 与 `docs/_build_unified_prototype.mjs` 均已在后续清理删除，`?proto=inline` 不再可用；当前仅支持 `?proto=rounds|main|ci`，顶部导航为「场景总览 + ①–⑦ 七个场景组 + 常规原型 · 主原型 / CI 修复」，以 [`docs/原型.html`](./原型.html) 为准。
- 测试指向：`test/prototype.test.mjs` 改为加载 `原型.html?proto=main`，`test/ci-fix-prototype.test.mjs` 改为 `原型.html?proto=ci`；`test/dock-panel.test.mjs` 静态读取轮次原型文本做断言（仅源文本溯源；清理后已迁移为从 `docs/原型.html` 的 `<template id="proto-rounds">` 提取同一内容）。
- 文档同步：PRD、TEST_CASES、TEST_REPORT 三份文档版本均为 v3.6.13，关联材料主入口均指向统一原型；修正 §37.4 中「全量 npm test 尚未通过」的陈旧表述，以本节与 §37 顶部结论及全量日志为准。
- 验证：全量 `npm test` 退出码 0，243 项检查全绿，含 `PROTOTYPE_TESTS_PASSED 21`、`CI_FIX_PROTOTYPE_OK`（响应式 1920/1440/1366）、`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`（TDZ 静态门禁）；完整日志 `codex-review/_npm_final_out.txt`。
- 限制：本次为文档/原型工程整理，未改生产代码；合并原型用于展示与回归，生产真实 DSH 渲染冒烟结论仍以 §37 为准。

## 39. 第二阶段统一审查中心交互原型（2026-12-22，原型阶段）

> 对应需求：[PRD v3.6.13](./PRD.md) v3.6.9 变更记录（第二阶段：把工作台统一到右侧栏 slot）；原型：[统一交互原型](./原型.html) v3.0.0（打开这一个文件即可，新增场景在「主原型」分组 `?proto=main`；历史源文件与旧构建脚本已清理，当前无需另行打开旧文件）；用例：[TEST_CASES.md](./TEST_CASES.md) 与 [测试脚本](../test/prototype.test.mjs)。**结论：仅原型完成，生产 `client.js` 未改动、未触发真实模型/写入/git push；真实 Chromium 29/29 通过，全量 `npm test` 退出码 0。**

### 39.1 交付内容

- 信息架构：右侧栏审查中心以「上下文自动切换 + 头部对象芯片手动覆盖」表达本地/PR 两个对象；全局只有一条三分区 tablist（`代码审查 | 审查日志 | 模型设置`），对象层不新增第二行 tab；模型设置为跨对象、跨会话共享的全局配置，保存只更新配置并提示「下次审查即生效」，不改当前快照。
- 统一步骤条：本地 6 步 `准备 → 审查中 → 修复中 → 测试 → 本地提交 → 完成`，固定说明「修复仅提交到本地分支，不会推送远端。」；PR 7 步 `准备 → 审查中 → 修复中 → 测试 → 提交 → 推送 → 完成`，固定说明「修复提交后将推送到 PR 源分支并触发复审。」；本地不出现「推送」、PR 不出现「本地提交」。
- 原型控件：demo bar 新增「落点（v1 顶部浮层 / v2 右栏审查中心，默认 v2）」「宽度（359/420）」「明暗主题」；右栏模拟原生 tab `审查 | 变更 | 代码审查`（仅后者挂载原型）；对象芯片为 `button[aria-haspopup=menu]`，可切本地/PR，无 PR 时禁用并提示。
- 新增场景 6 个：`center-local-idle`、`center-no-pr`、`center-session-switch`、`center-pr-switch`、`center-legacy`、`center-narrow-theme`，复用 `local-workbench` 结构化过程数据与 `remote-pr/multi-pr` 身份；旧 17 个场景保留。
- 测试 API：`setSurface`、`setObject`、`setTheme`、`setWidth`、`switchSession`、`switchPr`；`getState` 增加 `surface/width/theme/centerNativeTab/object/objectOverride/objectKey/context/sessionId/objectMenuOpen/viewStateByKey`，旧 API 全兼容。

### 39.2 验证证据（已通过）

- 原型真实 Chromium：`node --test test/prototype.test.mjs` 退出码 0，日志 `.tmp/retry-push-dsh/test-prototype-center.log`，末尾 `PROTOTYPE_TESTS_PASSED 29`（原 21 项 + 新增 8 项），零 console 异常。新增 8 项覆盖：中心右栏挂载与唯一 tablist、对象芯片切换与 per-object viewState、本地/PR 步骤文案隔离、无 PR/非 Git/legacy 空态与回退、模型设置全局共享且保存不改 snapshot、359px 明暗主题无横向溢出或按钮裁切、会话与 PR 切换的 key 复位与恢复、v1/v2 落点切换无回归。
- 全量门禁：`.tmp/retry-push-dsh/npm-test-center.log`（`npm test` 输出）`NPM_TEST_EXIT=0`，含 `PROTOTYPE_TESTS_PASSED 29`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`，无 `not ok`。
- 截图：[`prototype-center-local.png`](./assets/prototype-center-local.png)（右栏审查中心本地对象，含对象芯片、三分区 tab、本地 6 步步骤条与轮次时间线）、[`prototype-center-narrow-light.png`](./assets/prototype-center-narrow-light.png)、[`prototype-center-narrow-dark.png`](./assets/prototype-center-narrow-dark.png)（359px 明暗主题）。

### 39.3 未覆盖与限制

- 本轮仅交互原型，未改生产 `client.js`，因此未执行 AGENTS.md 要求的真实 DSH 渲染冒烟；进入生产实现时必须补 `test/dock-panel.test.mjs` TDZ 静态门禁与真实 DSH 挂载 + 控制台零异常检查。
- v2 中心模式隐藏顶部浮层与 PR 抽屉；右栏原生「审查/变更」为占位，仅「代码审查」挂载原型；PR 侧不再有独立模型设置入口。
- 模型设置保存只更新原型内存中的共享配置并提示，不写盘、不触发真实模型；场景切换与对象切换均为本地状态模拟，不读取真实仓库或 PR。

## 审查第 1 轮阻塞项回归（2026-12-22）

- 手动重新推送的真实临时 Git 仓库用例共 7 项通过。新增场景覆盖远端已包含本地修复且继续前进、后台刷新保留检查点、推送完成时暂停、复审期间重启，以及变基后的推送阶段重启。复审输入包含后续提交的差异，结果记录在对应 SHA，发现阻塞问题后停在待修复状态。
- DSH 回退回归覆盖缺失或错误类型的 `edits`、没有明确确认的空数组，以及明确确认现有修改已解决问题的空数组。Dock TDZ 检查单独运行通过。
- 全量 `npm test` 退出码 0，Dock TDZ 检查通过，真实 Chromium 原型检查 29 项通过。Windows 受限会话通过临时 Node 启动配置终止测试子进程并为无头 Chrome 添加 `--no-sandbox`，仓库测试命令保持原样。
- 真实隔离 DSH 使用当前工作区插件，复制后核对文件哈希。无头 Chrome 打开 PR 详情，在只读夹具上完成倒序和正序切换、打开审查日志、切回审查代码及展开模型设置。冒烟脚本输出 `DSH_FALLBACK_SMOKE_PASSED` 且退出码 0，CDP 记录的 `console.error` 和页面未捕获异常均为 0。隔离环境无法读取 GitHub GraphQL，原生 PR 区使用临时右栏容器挂载插件，业务接口仅使用只读 `state` 夹具。
- 证据见 [面板截图](./prototype-shots/review-round1-dsh-success.png)、[审查日志截图](./prototype-shots/review-round1-dsh-logs.png)、[模型设置截图](./prototype-shots/review-round1-dsh-settings.png)、[DevTools 控制台截图](./prototype-shots/review-round1-dsh-devtools.png)和 [CDP 控制台原始记录](./prototype-shots/review-round1-dsh-console.json)。

## 40. 审查中心按需显示（2026-12-22，原型阶段）

> 对应用户反馈：「点击代码审查，右侧窗口才出现，不要一直都显示在那里。」结论：仅改第二阶段交互原型 v2，生产 `client.js` 与左侧菜单不动；全量 `npm test` 退出码 0，真实 DSH 渲染冒烟通过且控制台零异常。

### 40.1 实现内容

- `docs/prototype.html`：v2 默认两列布局，`#review-center` 收起且不占宽度；仅在 `body[data-center-open="true"]` 时使用三列并 `display:flex` 显示右栏。`render()` 根据 `state.surface==='v2' && state.open` 写入该属性；`loadScenario()` 在 v2 一律将 `state.open` 置为 `false`，因此切换场景后右栏保持收起。
- 顶部「代码审查」按钮 `#review-trigger` 原有的 toggle 行为保持不变：第一次点击展开右栏并挂载审查面板，再次点击或 Esc/关闭按钮收起；收起时 `#center-body` 清空，不再残留审查 DOM。删除仅在旧语义下可达的 `[data-testid="center-empty"]` 分支。
- 860px/620px 媒体查询同步：右栏收起时主对话占满宽度，展开时才进入双列/移动覆盖布局；避免 764px 视口下主对话被错误压缩到 224px。
- `docs/原型.html` 由 `node docs/_build_unified_prototype.mjs` 重建（4 个原型、`UNIFIED_PROTOTYPE_WRITTEN`）；生成器内的 `document.write(html + '<!--')` 引导未被回退。

### 40.2 验证证据（已通过）

- 原型真实 Chromium：`node --test test/prototype.test.mjs` 退出码 0，末尾 `PROTOTYPE_TESTS_PASSED 30`，日志 `.tmp/retry-push-dsh/test-prototype-center-toggle-3.log`。新增用例覆盖「收起态（右栏 display:none、`aria-expanded=false`、无审查 DOM、主对话占满视口）→ 点击展开（359px、面板挂载）→ 再点击收起」，并把原 v2 center-* 场景改为显式点击顶部按钮后断言，避免隐式依赖右栏常驻。
- 全量门禁：`npm test` 退出码 0，日志 `.tmp/retry-push-dsh/test-center-toggle-full.log`，含 `PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK` 与 `ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`，无 `not ok`。
- 真实 DSH 冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript local-smoke.mjs` 退出码 0，日志 `.tmp/retry-push-dsh/smoke-center-toggle.log`；面板可见、仓库路径解析为会话工作区、`CONSOLE ERRORS: []`。
- 截图：[`prototype-center-collapsed.png`](./assets/prototype-center-collapsed.png)（右栏收起、主对话满宽）、[`prototype-center-trigger-open.png`](./assets/prototype-center-trigger-open.png)（点击顶部按钮后右栏展开）。

### 40.3 未覆盖与限制

- 本轮只改原型，生产 DSH 右侧栏是否按点击显示仍需单独产品决策与 `client.js` 实现；本次真实 DSH 冒烟用于确认未引入渲染回归，不代表生产行为已变更。
- 未点击「开始审查」触发真实模型，也未执行写入操作；原型场景与对象切换均为本地状态模拟。

## 41. 工作区 PR 对象切换补齐（2026-12-22，原型阶段）

> 用户反馈：在「审查中心 · 无关联 PR」场景点开对象菜单只看到「PR · 无关联 PR（已禁用）」，无法切换到 PR。结论：原型对象菜单在无页面关联 PR 时改为列出工作区 PR 并可直接切换；只改原型与测试，未改生产 `client.js`。

### 41.1 实现内容

- `docs/prototype.html`：新增 `WORKSPACE_PRS` 演示列表（`octo/shop-api#44`、`octo/shop-api#43`）。`renderCenter()` 的对象菜单在 `state.context.pr` 为空时渲染可点击的 `select-workspace-pr` 项，提示改为「当前页面无关联 PR；可从工作区 PR 列表选择审查对象。」；仍在 PR 页面时保持原有单条 `set-object` PR 项不变。
- 点击工作区 PR 会把 `state.context` 设为该 PR、`objectOverride`/`object` 置为 `pr`，并通过 `syncActiveViewState()` 保留本地/PR 各自的 tab、滚动与日志展开状态。`setObject('pr')` API 在无页面 PR 时也会回退到列表第一个 PR，不再静默返回 false。
- `docs/原型.html` 由 `node docs/_build_unified_prototype.mjs` 重建（4 个原型）；生成器内的 `document.write(html + '<!--')` 引导保持原样。

### 41.2 验证证据（已通过）

- 原型真实 Chromium：`node --test test/prototype.test.mjs` 退出码 0，`PROTOTYPE_TESTS_PASSED 30`；无 PR 场景断言从「PR 项必须禁用」改为「工作区 PR 项可选且点击后切换对象」，日志 `.tmp/retry-push-dsh/test-prototype-workspace-pr-2.log`。
- 全量门禁：`npm test` 退出码 0，日志 `.tmp/retry-push-dsh/test-workspace-pr-full.log`，含 `PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK` 与 `ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`，无 `not ok`。
- 截图：[`prototype-center-workspace-pr-menu.png`](./assets/prototype-center-workspace-pr-menu.png)（无关联 PR 场景下菜单列出两个工作区 PR）、[`prototype-center-workspace-pr-selected.png`](./assets/prototype-center-workspace-pr-selected.png)（切换后 chip 为 `octo/shop-api#44`，步骤含提交/推送）。旧的 [`prototype-center-pr-menu.png`](./assets/prototype-center-pr-menu.png) 与 [`prototype-center-pr-selected.png`](./assets/prototype-center-pr-selected.png) 继续对应「审查中心 · PR 切换」场景。

### 41.3 未覆盖与限制

- 工作区 PR 列表是原型内置演示数据，不代表插件已实现 GitHub/GitLab PR 发现或 API 查询；生产侧若要做真实切换，仍需单独设计 PR 数据源与权限。
- 本轮未改生产 `client.js`，因此真实 DSH 面板不会出现该菜单；也未点击「开始审查」触发真实模型或写入操作。

## 42. 统一原型入口收敛（v3.6.14，2026-12-22，原型阶段）

> 用户反馈：检查失败自动修复应当在「轮次与日志」中呈现。结论：真实面板本就把检查修复作为轮次与日志事件；统一交互原型的顶部「检查修复」独立入口已并入「轮次与日志」下的二级切换，顶部只剩「轮次与日志 / 主原型三分区」。只改原型与生成器，未改生产 `client.js`。

### 42.1 实现内容

- `docs/_build_unified_prototype.mjs`：原型清单删除 `inline` 顶部 tab，`ci` 标记 `tab:false` 并保留 `?proto=ci` 直达；顶部 `tabs` 由 `protos.filter(p => p.tab !== false)` 生成，标题改「3 合 1」；新增 `.ut-subbar`/`.ut-sub` 二级条，仅在 `rounds` 父组显示，`ci` 点击时父组保持高亮、二级项高亮并更新 hash 为 `#ci`。
- `docs/原型.html` 由 `node docs/_build_unified_prototype.mjs` 重建（373019 bytes，3 prototypes），顶部只有两个 tab；`test/prototype.test.mjs` 的 `?proto=main`、`test/ci-fix-prototype.test.mjs` 的 `?proto=ci` 未改，仍指向各自原型。
- 删除顶部 `PR 内嵌面板` 入口；该原型无测试脚本依赖，`?proto=inline` 历史直达仍可用（**当前状态注记**：该历史直达与 `inline` 原型已清理、不再可用；当前仅支持 `?proto=rounds|main|ci`，以 [`docs/原型.html`](./原型.html) 为准）。

### 42.2 验证证据（已通过）

- 直达加载：`node docs/_verify_unified.mjs` 输出 `ci OK errors=0`、`main OK errors=0`、`rounds OK errors=0`。
- 真实 Chromium 导航：临时脚本 `.tmp/verify-unified-nav.mjs` 输出 `UNIFIED_NAV_OK`，断言 `tabCount=2`、`inlineGone=true`、`ciLoaded=true`、`roundsTabStillOn=true`、`hashUpdated=true`、`consoleErrors=0`；`main` 场景二级条隐藏。
- 全量门禁：`npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-unified-entry-full-final.log`，含 `CI_FIX_PROTOTYPE_OK`、`PROTOTYPE_TESTS_PASSED 30`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`，无 `not ok`。中途一次 `pr-advisory-fix` 断言失败来自并行修复分支，复跑 `node --test test/pr-advisory-fix.test.mjs` 已通过（6 场景，日志 `.tmp/retry-push-dsh/test-advisory-rerun2.log`），最终全量复跑全绿。

### 42.3 未覆盖与限制

- 仅统一原型入口收敛；生产面板的检查修复结果仍以轮次时间线和日志事件呈现（见 §36/§39），本次未改 `client.js`，无需重复触发真实模型或远端推送。
- 未点击「保存审查设置」「开始审查」等会写盘或调用真实模型的交互；二级切换只改变原型展示状态。

## 43. PR 详情右侧审查面板消失：`pendingFix.no` 空指针回归（2026-12-22）

> 用户反馈：「代码审查里边右侧的这一个代码审查窗口怎么又没有了？」（截图 `DeepSeek Harness.exe_20261222_173051.png`，PR `sylvanxiao2/strategy #57`）。结论：**渲染期空指针 bug 修复**（非需求调整，PRD/原型/测试用例口径无需改动）。

### 43.1 复现与根因

- 17:28 改动的 `client.js` 与安装插件符号链接（`C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review` → `codex-review/`）一致；按 `AGENTS.md` 强制门禁启动隔离真实 DSH 并运行 PR 详情冒烟 `.tmp/retry-push-dsh/smoke.mjs`，失败：`Timed out: Boolean(document.querySelector('[data-codex-review-tab=review]'))`。
- 控制台精确异常：`TypeError: Cannot read properties of null (reading 'no')\n    at CodexReviewDockPanel (...dsh-plugin-codex-review/client.js...:4948:33)`，`slot entry crashed in 'shell.overlay': TypeError: Cannot read properties of null (reading 'no') at CodexReviewDockPanel`；DSH 捕获后移除整条 `shell.overlay` slot，因此 PR 详情页右侧只剩原生「无冲突 / 检查 / 评审 / 6 条未解决讨论」卡片。
- 根因位于 `codex-review/client.js:4508-4514`（`CodexReviewDockPanel` 组件体内）：手动定向修复弹窗在 `const fixDialog = pendingFix ? ... : null` 守卫之前无条件计算 `fixDialogTitle`/`fixDialogBody`，初始 `pendingFix === null` 时 `fixAll` 为 false 并执行 `pendingFix.no`（line 4511），直接抛错。`codex-review/client.js:4557` 的 `pendingFix.no` 位于三元分支内，安全。

### 43.2 修复内容

- `codex-review/client.js`：`fixDialogTitle`/`fixDialogBody` 改为 `pendingFix ? (...) : ''` 条件表达式，未打开确认弹窗时不再解引用 `pendingFix`，文案在非空时保持完全一致。
- `codex-review/test/dock-panel.test.mjs` 新增回归用例 `dock panel never dereferences pendingFix before its null guard (no shell.overlay slot crash)`：提取守卫前的 `fixAll`/`fixDialogTitle`/`fixDialogBody` 表达式，用 `new Function('pendingFix', ...)` 分别以 `null`、单条建议、全部建议三种输入执行，断言 `null` 返回空文案不再抛错，非空文案维持原样。

### 43.3 验证证据（已通过）

- `node --test test/dock-panel.test.mjs`：退出码 0；静态 TDZ 门禁与新回归用例均通过。
- 同步修复后的 `client.js` 到隔离插件副本并重跑真实 DSH PR 详情冒烟 `smoke.mjs`：`DSH_RETRY_PUSH_SMOKE_PASSED`、`smoke.mjs exit=0`，覆盖初始 `push_failed UI`、重新推送中、成功、手动定向修复 `push_failed` 与重新推送 5 组状态，控制台零异常、审查面板真实挂载。
- 全量 `npm test`：退出码 **0**，`PROTOTYPE_TESTS_PASSED 30`，无失败用例。
- 用户实际桌面 DSH 窗口刷新页面后即可恢复右侧审查面板；未修改任何需求口径或触发真实模型/写入操作。

## 44. 收尾快检（2026-12-22 18:42–18:49）

> 用户要求「快检查一下有没有问题」。结论：未发现功能问题；外部同步带来的 `pendingFix.no` 空指针修复与 v3.6.14 原型入口收敛均在当前工作区且验证通过。

### 44.1 检查内容

- 外部同步核对：`AGENTS.md` 新增 §43 空指针事故规则；`client.js`（17:48:13）已把 `fixDialogTitle`/`fixDialogBody` 移到 `pendingFix ? (...) : ''` 守卫内（当前 `client.js:4508-4516`），`test/dock-panel.test.mjs:524` 新增 `dock panel never dereferences pendingFix before its null guard` 回归。
- 隔离插件一致性：工作区与 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review` 的 `client.js`、`pr-api.js`、`review-ledger.js`、`review-service.js`、`check-fix-service.js`、`index.js`、`cordis.patch.yml` SHA-256 全部一致。
- v3.6.14 原型入口仍然有效：`docs/原型.html` 含 `.ut-subbar`/`data-proto="ci"`，生成器与产物一致；未发现回退成 4 个顶部 tab。

### 44.2 验证证据（已通过）

- 完整 `npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-quick-check-1842.log`：含 `PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`ok - dock panel never dereferences pendingFix before its null guard (no shell.overlay slot crash)`，无 `not ok`。
- 真实 DSH PR 详情冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke.mjs` 退出码 0，输出 `DSH_RETRY_PUSH_SMOKE_PASSED`；日志 `.tmp/retry-push-dsh/quick-check-smoke-1848.log`。初始 `push_failed`、重新推送中、成功、手动定向修复 `push_failed`、手动重推五组状态均通过；同会话倒序/正序（`sorted: ["2","1"]`）、审查日志（4 条）、模型设置展开正常。
- 控制台：`.tmp/retry-push-dsh/cdp-console.json` 与 `native-console.json` 的 `consoleErrors` 均为 `[]`，无未捕获异常、无 TDZ、无 `slot entry crashed in 'shell.overlay'`，面板未被静默移除。截图留存：`push-failed.png`、`retrying.png`、`success.png`、`logs.png`、`settings.png`、`manual-push-failed.png`、`manual-success.png`、`native-pr.png`（均在 `.tmp/retry-push-dsh/`）。冒烟结束后端口 59321 无监听、隔离 Chrome 与 Host 进程已退出。

### 44.3 未覆盖与限制

- 未点击「保存审查设置」「开始审查」「继续修复」等会触发真实模型或写入的操作；原生 PR 详情因隔离环境无法解析 `example/dock-smoke` 仍属已知环境限制（见 §22），插件面板由只读夹具挂载验证。
- 根目录另有 3 个历史临时日志 `_npm_err.txt`、`_npm_out.txt`、`_npm_final_out.txt`，为早前调试遗留，不影响功能，未在本轮删除。

## 45. 一键修复全部非阻塞建议（v3.6.15，2026-12-22 18:50–18:58）

> 对应需求：[PRD v3.6.15](./PRD.md) FR-18、§8.5、§8.6、§10 验收项 38；用例：[TEST_CASES 第 34 节](./TEST_CASES.md)。本节补齐此前误指向 §43 的自动化与真实 DSH 冒烟证据（§43 为 `pendingFix.no` 空指针事故复盘，§44 为收尾快检）。

### 45.1 实现与自动化覆盖（已通过）

- 客户端：`client.js:3213-3216` 以 `setActionBusy('fix-all-advisories')` 与 `prApi('fix-all-advisories', prUrl, undefined, { jobId, issueIds })` 提交批量请求；`client.js:3376` 计算 `fixableAdvisories`；`client.js:4288-4302` 在 `clean`、无阻塞、无运行中流程且最新一轮有 ≥2 条可修复 `advisory` 时展示「✎ 修复全部建议（N 条）」；`client.js:4508-4561` 在 `pendingFix` 空值守卫内渲染确认框（列出全部编号与标题，按钮「开始批量修复」），并保留 §43 的空指针守卫。
- 服务端：`pr-api.js:253,302-305` 分发 `fix-all-advisories` 并校验 `issueIds`；`review-service.js:3644` `async fixAllAdvisoriesPr(urlHint, { jobId, issueIds } = {})` 复用 `startManualAdvisoryFix`，一次模型调用、一个提交、一次普通推送与一轮定向复审；`review-ledger.js` 一次把全部选中建议置为 `fixing`，只有复审未再报告才标为 `resolved`。
- 自动化用例：`test/pr-advisory-fix.test.mjs`（`fix all advisories resolves both in one fix and one re-review`、`partially resolved batch keeps the remaining advisory non-blocking and retryable`、空/越界 `issueIds` 与 409 校验）；`test/pr-api.test.mjs` 7c；`test/review-ledger.test.mjs` 批量候选与数组推进；`test/dock-panel.test.mjs` 新增入口/分发/确认文案/原型 `advisory_batch` 场景断言及 TDZ、`pendingFix` 空指针门禁；`docs/审查轮次与日志原型.html` 同步 `advisory_batch` / `advisory_batch_fixing`。
- 全量 `npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-batch-final-1850.log`，含 `PROTOTYPE_TESTS_PASSED 30`、TDZ 与 `pendingFix` 静态门禁，零失败。

### 45.2 真实 DSH 渲染冒烟（已通过）

- 隔离插件副本与工作区 `client.js`、`pr-api.js`、`review-ledger.js`、`review-service.js`、`package.json` 的 SHA-256 全部一致（含 `client.js` EDCAEF73FD9A11720B964B943C77E73FE27470A2BE6E9D4426E942296A53BDB3）。
- 执行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File '.\.tmp\retry-push-dsh\run-local-smoke.ps1' -SmokeScript 'smoke-batch.mjs'`，日志 `.tmp/retry-push-dsh/batch-final-1858.log`，退出码 **0**，输出 `BATCH_REAL_DSH_SMOKE_OK console_errors=0`。
- 面板真实挂载可见 `✎ 修复全部建议（2 条）`；确认后发出 `{"action":"fix-all-advisories","jobId":"smoke-batch-job","issueIds":["i1","i2"],"url":"https://github.com/example/dock-smoke/pull/1"}`；修复中状态显示「第 2 轮修复进行中：正在处理 #1、#2。」与单张「手动修复 / 仅针对建议 #1、#2 / 修复中 / 正在定向修复建议 #1、#2」卡片；同会话「倒序/正序」、审查日志（含「一次手动修复全部非阻塞建议 #1、#2」）与「模型设置」展开均无新增异常。
- 控制台零 `console.error`、无未捕获异常、无 TDZ / `slot entry crashed in 'shell.overlay'`，面板未被静默移除。截图留存于 `.tmp/retry-push-dsh/`：`batch-advisories.png`、`batch-confirm.png`、`batch-fixing.png`、`batch-final.png`。

### 45.3 未覆盖与限制

- 冒烟仅 mock `/codex-review/pr-api` 的 `state / fix-all-advisories` 并基于只读夹具快照，未点击真实保存设置、重新审查、继续修复或触发真实模型/远端推送；原生 PR 详情解析 `example/dock-smoke` 的环境限制同 §22。

## 46. 生产对齐原型交互语义（v3.6.16，2026-12-22，已实现）

> 对应需求：[PRD v3.6.16](./PRD.md) 验收项 39；用例：[TEST_CASES 第 35 节](./TEST_CASES.md)。用户先要求「更新文档，然后按照原型修改代码」，并选择「只对齐交互语义」（保留 DSH overlay 现有外观）。

### 46.1 文档先行（已写入）

- PRD：文档版本升 v3.6.16，新增变更记录与验收项 39；§5.4 与日志界面段落明确「代码审查 / 轮次与日志」双 Tab、检查修复卡片归「轮次与日志」。
- TEST_CASES：顶部对应需求升 v3.6.16，新增第 35 节 TC-IAS-01~04。
- 本节的自动化、真实 DSH 冒烟证据已于 19:02–19:16 回填，本节标记已实现。

### 46.2 生产实现（已写入）

- `codex-review/client.js:4584`：第二个 Tab 文案改为「轮次与日志」，内部 key 仍为 `logs`（`tabButton('logs', '轮次与日志', logCount)`）。
- `codex-review/client.js:4412`、`4418-4422`：日志面板 `aria-label` 改为「轮次与日志」；`checkFixCard` 与带 `data-codex-review-check-fix-actions` 的操作条移入该面板顶部，与结构化日志/轮次事件同区。
- `codex-review/client.js:4206-4210`：代码审查面板在有 `checkFixActions` 时返回 `null`，不再重复渲染检查修复操作；其台账中的修复轮次卡片仍正常保留（见截图 `batch-fixing-review-pane.png`）。
- 面板仍一次只挂载一个 pane（`codex-review/client.js:4507-4509`、`4601`），切 Tab 只改 React 状态，不写配置、不触发模型或远端操作；未改 DSH overlay 外观、按需挂载位置、模型设置入口与 v3.6.15 修复语义。
- 新增回归 `test/dock-panel.test.mjs` 的 `dock keeps the check-fix card only in the rounds-and-logs pane`：校验 `checkFixCard` 仅出现在日志面板、代码审查面板不出现、日志面板含操作条且 `aria-label` 正确。

### 46.3 验证证据（已通过）

- 完整 `npm test`（`codex-review/`）退出码 **0**，日志 `.tmp/retry-push-dsh/test-v316-1902.log`（296 行）；`not ok` 计 **0**，`PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK` 均出现；关键行：`ok - dock keeps the check-fix card only in the rounds-and-logs pane`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`ok - dock panel never dereferences pendingFix before its null guard (no shell.overlay slot crash)`。`node --check client.js` 退出 0。
- 真实隔离 DSH + 真实浏览器 PR 详情冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-batch.mjs` 退出码 **0**，日志 `.tmp/retry-push-dsh/v316-batch-smoke-7.log` 含 `BATCH_REAL_DSH_SMOKE_OK console_errors=0`。夹具 `batchFixing` 注入 `checkFix.phase='fixing'` 后，断言：代码审查 pane 中 `data-codex-review-check-fix` 节点数为 0、Tab 文案为「代码审查 / 轮次与日志」；切到日志 pane 后 `aria-label='轮次与日志'`、检查修复卡片可见且文案含「检查修复中」、操作条含「暂停修复 / 终止修复 / 刷新状态」。
- 同会话交互：倒序/正序、切回「代码审查」、再进「轮次与日志」、展开模型设置均通过；未出现 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'` 或未捕获异常，面板未被静默移除。截图留存于 `.tmp/retry-push-dsh/`：`batch-advisories.png`、`batch-confirm.png`、`batch-fixing-review-pane.png`（代码审查分区无检查修复卡片）、`batch-fixing.png`（轮次与日志分区含卡片与操作条）、`batch-final.png`。
- 冒烟结束后端口 59321 无监听、隔离 Chrome 与 Host 进程由脚本 finally 清理；未点击「保存审查设置」「开始审查」「继续修复」等真实写入/模型操作。

### 46.4 未覆盖与限制

- 隔离环境原生 PR 详情解析 `example/dock-smoke` 仍失败（同 §22），因此 PR 详情面板由只读夹具挂载验证；真实用户桌面 DSH 需要在页面刷新后加载更新后的插件包。
- 只同步交互语义，没有按原型整体重做 overlay 外观；模型下拉样式等 v3.6.13 既有实现未在本次重复冒烟。

## 47. 「修复问题」替换「继续修复」（v3.7.0，2026-12-22）

> 对应需求：[PRD v3.7.0](./PRD.md) v3.7.0 变更记录与 FR-14；用例：[TEST_CASES 第 36 节](./TEST_CASES.md) `TC-FIXBLOCK-01~06`；设计结论：[审查轮次与日志优化设计 §9 第 7 条](./审查轮次与日志优化设计.md)。

### 47.1 变更内容

- 需求变更（替换旧需求，非 bug 修复）：把「继续修复」按钮替换成统一的「修复问题」按钮。只要台账中仍有未解决的阻塞问题（`open/still_open`）就显示，不再看自动修复轮次预算、不再有「单任务 10 轮上限」导致按钮消失的门槛；`readOnly` 不显示。
- 点击一次沿用当前审查结论（不重新调用审查模型、不新建任务），一次修复全部未解决阻塞，推送后做一轮复审，复审后无论结果如何都停下（修好为 `clean`、仍有阻塞为 `issues_found` 且按钮继续可用）；不再自动循环多轮、不追加轮次预算。单任务 10 轮上限仅作为自动修复循环的预算规则保留。
- 契约：服务端新增 action `fix-blocking` → `fixBlockingPr`；前端按钮 `data-codex-review-action: 'fix-blocking'`，文案「修复问题」/「正在修复…」；旧 `continue` / `continuePr` 保留兼容但面板不再展示。手动定向修复非阻塞建议（`fix-advisory` / `fix-all-advisories`）不受影响。
- 文档同步：`PRD.md`（v3.7.0 变更记录、版本字段、§4.1/§5.3/§5.4/§5.5/§5.7/FR-05/FR-13/FR-14/FR-15/§7.2/§9/§10）、`审查轮次与日志优化设计.md`（§9 追加第 7 条，保留历史）、`TEST_CASES.md`（对应需求升 v3.7.0，新增第 36 节）、本节。

### 47.2 验证方式

按 `AGENTS.md` 与 `TEST_CASES.md` §17 强制门禁执行：

1. 在 `codex-review/` 执行 `npm test`（含 `test/dock-panel.test.mjs` 的 TDZ 静态门禁与 `pendingFix` 空值回归），要求退出码 0、无 `not ok`。
2. 真实/隔离 DSH 渲染冒烟：加载当前插件，用真实浏览器打开「代码审查」页并进入 PR 详情；捕获 `console.error` 与页面未捕获异常，确认审查面板实际挂载可见（含「修复问题」按钮显示条件）、控制台零异常（特别不得出现 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`）；同会话做切换「倒序/正序」、打开「轮次与日志」/「代码审查」、展开「模型设置」等只读交互；留存控制台无异常截图与面板截图。
3. 用例覆盖：`TC-FIXBLOCK-01`（有未解决阻塞且 `maxRounds=10` 仍显示）、`TC-FIXBLOCK-02`（一次修完全部未解决阻塞 + 一轮复审后停下）、`TC-FIXBLOCK-03`（复审仍有阻塞按钮继续可用）、`TC-FIXBLOCK-04`（`readOnly` 不显示且服务端拒绝）、`TC-FIXBLOCK-05`（兼容性/校验/手动定向修复不受影响）、`TC-FIXBLOCK-06`（全量门禁与真实 DSH 冒烟）。

### 47.3 验证结果

- **全量门禁通过（2026-12-22 21:12 +08:00）**：
  - `npm test` 退出码 0（`PROTOTYPE_TESTS_PASSED 30`、`NOT_OK=0`；含 TDZ 静态门禁、`canFixBlocking` 空值回归与 `test/dock-panel.test.mjs` 中 v3.7.0 按钮契约断言），日志 `.tmp/retry-push-dsh/test-retest2-2058.log`；20:57 那次全量运行曾偶发 `test/pr-manual-retry-push.test.mjs:419` 并行 `AssertionError actual 'clean' expected 'interrupted'`，单独执行该文件 7/7 通过，随后全量重跑恢复全绿。
  - 真实 DSH 渲染冒烟 1（v3.6.15/v3.6.16 批量建议回归）：`smoke-batch.mjs` 退出码 0、`BATCH_REAL_DSH_SMOKE_OK console_errors=0`，日志 `.tmp/retry-push-dsh/batch-smoke-2107.log`；确认 Tab 已为「代码审查 / 轮次与日志」，面板挂载可见。
  - 真实 DSH 渲染冒烟 2（v3.7.0 专项）：`smoke-fix-blocking.mjs` 退出码 0、`DSH_FIX_BLOCKING_SMOKE_PASSED`，控制台异常 `[]`，日志 `.tmp/retry-push-dsh/fixblock-smoke-2112-final.log`、控制台证据 `.tmp/retry-push-dsh/fix-blocking-console.json`、快照 `.tmp/retry-push-dsh/fixtures-fix-blocking.json`。覆盖：`status='max_rounds'` 且 `maxRounds=10` 时仍显示「修复问题」（`TC-FIXBLOCK-01`）；倒序/正序切换、打开「轮次与日志」与「代码审查」、展开/收起「模型设置」；点击「修复问题」只发出一次 `fix-blocking` 请求并显示「修复中 · 第 15 轮」「暂停审查 / 终止审查」（`TC-FIXBLOCK-02` 的请求与 UI 部分）；复审后仍阻塞时按钮继续可用（`TC-FIXBLOCK-03` 的 UI 部分）；`readOnly=true` 不显示「修复问题」（`TC-FIXBLOCK-04` 的 UI 部分）。截图：`.tmp/retry-push-dsh/fix-blocking-max-rounds.png`、`fix-blocking-sorted.png`、`fix-blocking-logs.png`、`fix-blocking-settings.png`、`fix-blocking-fixing.png`、`fix-blocking-still-open.png`、`fix-blocking-readonly.png`。
- **独立复核（2026-12-22 21:37 +08:00）**：在核对隔离插件副本 SHA-256 一致后，重新执行 `smoke-fix-blocking.mjs`，退出码 0、`DSH_FIX_BLOCKING_SMOKE_PASSED`，四阶段按钮序列与上文一致，`fix-blocking-console.json`（`checkedAt=2026-12-22T13:37:09.072Z`）的 `consoleErrors: []`、`calls` 中 `fix-blocking` 恰好 1 次，8 张截图齐全。本轮 `sort` 断言改为只校验顺序方向（不硬编码轮次号），避免 ledger decorate 轮次变化导致假失败。
- **验证边界**：冒烟通过页面内 mock 拦截 `/codex-review/pr-api` 返回台账快照，未触发真实模型、真实推送或服务端 `fixBlockingPr` 执行；服务端「一次修完全部阻塞、只做一轮复审、不追加预算、readOnly 拒绝、并发/远端变化 409 校验」需在真实 PR 上进一步验收，勿将 UI 冒烟通过等同于真实模型端到端通过。
- 不得凭单测、`node --check` 或原型测试通过放行；真实 DSH 冒烟失败即阻断，需保留原始错误/堆栈/截图并补回归后重跑。

## 48. 「修复问题」请求反馈横幅（v3.7.1，2026-12-22 21:39–21:52）

> 对应需求：[PRD v3.7.1](./PRD.md) 验收项 40；用例：[TEST_CASES 第 37 节](./TEST_CASES.md) `TC-FBBANNER-01~04`。用户原话：「点击修复问题没有反应，看一下有什么问题」（m05139）。

### 48.1 根因与修复

- 调用链正常：`client.js` 的「修复问题」按钮 `onClick` → `controlReview('fix-blocking')` → `prApi('fix-blocking')` → `pr-api.js` → `review-service.js` 的 `fixBlockingPr`。失败时 `setError(dockErrorText(err))` 有执行，但错误文案只渲染在 `logsPane`（旧 `client.js:4447-4448`）；用户停留在「代码审查」Tab 时看不到，成功时也没有即时反馈，因此表现为「无反应」。
- `client.js` 改为两个 Tab 共享的顶部状态横幅：新增 `actionNotice` 状态与模块级 `const FIX_BLOCKING_ACTION = 'fix-blocking'`（规避静态门禁把字符串误判为变量），`controlReview` 在请求前清空通知、成功后设置「修复请求已提交，模型正在处理；可切到「轮次与日志」查看进度。」；tablist 与 pane 之间渲染 `data-codex-review-status-banner`，错误为 `role=alert` 红底、成功为 `role=status` 蓝底、请求中为「正在提交修复请求…」；`logsPane` 内不再重复渲染 `snapshot.error`/`error`。未改变 `fix-blocking` 的服务端语义、状态机、预算或写入行为。
- 新增回归 `test/dock-panel.test.mjs` 的 `dock shows fix errors and notices above every tab`，断言 `actionNotice`、横幅在 pane 之前、日志分区不再单独渲染错误；`node --check client.js` 通过。

### 48.2 验证证据（已通过）

- 全量 `npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-fix-banner-full.log`：`PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK`、无 `not ok`，含 TDZ 静态门禁、`pendingFix` 空值回归与新增横幅回归。
- 真实隔离 DSH 冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-fix-banner.mjs` 退出码 0、输出 `DSH_FIX_BANNER_SMOKE_PASSED`，日志 `.tmp/retry-push-dsh/fix-banner-smoke-run.log`；运行前已把工作区 `client.js` 同步到隔离插件目录（SHA-256 `33FBA0A0E7D8A9EC7D09B840F5607E4D286939AD287F71E80A139C110ED65855` 一致）。
- 停在「代码审查」Tab：错误场景显示 `✗ 模拟修复失败：CI 检查未完成`（`role=alert`、`reviewPaneVisible=true`、`fix-blocking` 请求恰好 1 次）；成功场景显示「修复请求已提交，模型正在处理；可切到「轮次与日志」查看进度。」（`role=status`）。证据 `.tmp/retry-push-dsh/fix-banner-console.json` 的 `consoleErrors: []`，截图 `.tmp/retry-push-dsh/fix-banner-error.png`、`.tmp/retry-push-dsh/fix-banner-notice.png`。

### 48.3 未覆盖与限制

- 冒烟通过页面内 mock 拦截 `/codex-review/pr-api` 返回错误与快照，未触发真实模型、真实推送或服务端 `fixBlockingPr` 执行；真实端到端修复仍需在真实 PR 上验收，勿将 UI 冒烟通过等同于真实模型端到端通过。
- 未点击「保存审查设置」「开始审查」等会写入配置或触发真实模型的操作；无新增未知控制台异常。

## 49. 面板冲突感知与更新分支（v3.8.0，2026-12-23）

> 对应需求：[PRD v3.8.0](./PRD.md) v3.8.0 变更记录、§2.3、§4.1、§5.8、§8.10、§9、FR-19、验收项 41；用例：[TEST_CASES 第 38 节](./TEST_CASES.md) `TC-BRANCH-01~06`；原型：`docs/审查轮次与日志原型.html` 冲突态场景与统一入口 `docs/原型.html`；变更结论见 [审查轮次与日志优化设计 §9 第 8 条](./审查轮次与日志优化设计.md)。

### 49.1 本次变更

- 确认采用方案A：审查面板读取 Forge 的 `mergeability` 与 `branchUpdates`，展示冲突/落后提示与「更新分支」入口；点击后经二次确认（选择 `merge` / `rebase`）复用 `ctx.forge.updateBranch(ref, {method:'merge'|'rebase', headSha})` 同步 base，带 `headSha` 校验；成功后引导「重新审查」，Forge 自动合并失败（真冲突）引导人工解决。
- 红线：不自动解冲突内容、不 force push、不自动合并 PR；自动修复循环 10 轮预算与 v3.7.0「修复问题」按钮语义保持不变。
- 生产实现已完成：`review-service.js` 在 PR 快照中规范化透传 `mergeability` / `branchUpdates`，`statusPr` 30s 节流轻量刷新冲突信息（不改 `headSha`、不重跑审查），新增 `updateBranchPr`（`headSha` 校验、方式白名单、stale/真冲突可读失败、成功后刷新并写事件日志）；`pr-api.js` 增加 `update-branch` action；`client.js` 在两 Tab 共享位置渲染冲突横幅与「更新分支」按钮及二次确认弹窗（merge/rebase、红线说明），成功后引导「重新审查」。
- 同步 PRD、测试用例、设计结论与原型（含统一入口重新生成），保留自动修复 10 轮预算与 v3.7.0「修复问题」语义。

### 49.2 验证方式与结果

- 门禁 1（`npm test`）：在 `codex-review/` 执行 `npm test` 退出码 0，26 个测试文件全绿；含新增 `test/pr-update-branch.test.mjs` 6 项断言（快照规范化、statusPr 刷新不改 headSha、updateBranchPr 成功/保护/head 漂移/真冲突、pr-api 分派）、`test/dock-panel.test.mjs` 的 TDZ 静态门禁与 `pendingFix` 空值回归，以及 `test/pr-review.test.mjs` 适配后的 checks 断言（第二次来自冲突状态刷新）。
- 门禁 2（真实 DSH 渲染冒烟）：隔离 DSH（`DSH_HOME=codex-review/.tmp/retry-push-dsh`，端口 59321/59322）加载当前插件副本，headless Chrome 打开「代码审查」页进入 PR 详情 `dock-smoke #1`，CDP 捕获 `Runtime.exceptionThrown` / `Runtime.consoleAPICalled`，`consoleErrors: []`；审查面板真实挂载，显示红色「与 main 有冲突」横幅与「更新分支」按钮（同屏按钮：`⚙ 模型设置`、`修复问题`、`重新审查`、`更新分支`、`刷新状态`），无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`。
- 同一会话只读交互：切换「倒序/正序」（轮次 15→14）、打开「轮次与日志」Tab（冲突横幅仍可见）、切回「审查代码」Tab、展开「模型设置」；点击「更新分支」弹出二次确认框（展示 `merge` / `rebase` 与「不会自动解决内容冲突、不会自动合并 PR」红线），确认后 `pr-api` 收到 `{action:'update-branch', method:'merge', headSha:'b6268ef'}`；mock 成功返回后顶部提示引导「重新审查」；`readOnly=true` 与旧快照无 `mergeability`/`branchUpdates` 字段时不显示「更新分支」按钮。未点击保存设置、重新审查、修复问题等会触发真实模型或写入的操作。
- 证据：`codex-review/.tmp/retry-push-dsh/update-branch-console.json`（`consoleErrors: []`、`sorted: [15,14]`、`updateBranchCall`）、`update-branch-smoke-final.log`（`DSH_UPDATE_BRANCH_SMOKE_PASSED`）、截图 `update-branch-native.png`、`update-branch-conflicting.png`、`update-branch-sorted.png`、`update-branch-logs.png`、`update-branch-settings.png`、`update-branch-modal.png`、`update-branch-updated.png`、`update-branch-readonly.png`。
- 结果：**已通过**（`TC-BRANCH-01~06` 与强制门禁均满足；服务端 `stale`/head 漂移/真冲突失败文案由 `test/pr-update-branch.test.mjs` 覆盖，客户端对应错误横幅展示未在真实 PR 上触发写入）。

## 50. 「代码审查」底部标准按钮随 check-fix 消失（v3.8.1 缺陷修复，2026-12-23）

> 用户反馈：真实 DSH 中 PR 详情显示「检查 1 项失败 / Submission gate」、审查通过时，「代码审查」分区底部按钮全部消失。用例：[TEST_CASES 第 39 节](./TEST_CASES.md) `TC-BOTTOM-01~02`；对应 PRD v3.6.16 信息架构要求（检查修复卡片/操作归入「轮次与日志」，「代码审查」保留底部标准操作）。

### 50.1 根因与修复

- 真实 DSH 桌面 profile 的 `dsh-plugin-codex-review` 指向工作区 `codex-review`，加载的是 v3.8.0 未提交改动。`codex-review/client.js:4264-4268` 在底部标准操作区 IIFE 内存在 `if (checkFixActions) { return null; }` 早退（v3.6.16 引入），本意是避免 check-fix 操作在「代码审查」分区重复显示，却误把同一 IIFE 内的「重新审查 / 刷新状态 / 修复问题 / 更新分支」等底部标准操作一并隐藏。只要 `checkFix` 存在（失败/修复中/成功等），按钮即消失，与 PRD 冲突，属回归 bug 而非需求变更。
- 修复：删除该早退，仅保留注释说明「检查修复卡片与开始/暂停/继续/终止操作只归入「轮次与日志」分区；代码审查分区的底部标准操作区始终保留」。不改 `checkFix` 卡片与操作在「轮次与日志」分区的归属、不改服务端状态机与写入行为。
- 回归：`test/dock-panel.test.mjs` 断言早退已移除且 `reviewPane` 中始终包含 `key: 'restart', type: 'button'` 与 `key: 'refresh', type: 'button'`；`smoke-batch.mjs` 新增 `checkFixFailed` 夹具（`checkFix.phase='failed'`、`failedChecks:['Submission gate']`），断言「代码审查」底部按钮在 `checkFix.phase='fixing'` 与 `failed` 两态均可见，且两个分区都不出现 `data-codex-review-check-fix` / `data-codex-review-check-fix-actions`。

### 50.2 验证证据（已通过）

- 门禁 1（`npm test`）：在 `codex-review/` 执行 `npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-buttons-1116.log`，含 TDZ 静态门禁、`pendingFix` 空值回归与新增底部按钮结构回归；`PROTOTYPE_TESTS_PASSED 30`。
- 门禁 2（真实 DSH 渲染冒烟）：将工作区 `client.js` 同步到隔离 profile 副本后执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-batch.mjs`，退出码 0、`BATCH_REAL_DSH_SMOKE_OK console_errors=0`，日志 `.tmp/retry-push-dsh/batch-buttons-1125.log`。运行中态底部为「暂停审查 / 终止审查 / 刷新状态」，`checkFix.phase='failed'` 态底部为「✎ 修复全部建议（2 条） / 重新审查 / 刷新状态」，且「轮次与日志」Tab 显示检查修复卡片与 1 个日志事件；倒序/正序、Tab 切换、模型设置展开全程零控制台异常。
- 截图：`.tmp/retry-push-dsh/checkfix-buttons-review-pane.png`（check-fix 失败态「代码审查」底部按钮可见）、`.tmp/retry-push-dsh/batch-fixing-review-pane.png`（运行中态底部按钮可见）、`.tmp/retry-push-dsh/batch-final.png`。

### 50.3 未覆盖与限制

- 冒烟通过页面内 mock 拦截 `/codex-review/pr-api` 返回台账快照，未触发真实模型、真实推送或服务端写入；真实 PR 端到端修复仍需在真实环境验收。
- 环境注意：隔离 DSH 冒烟加载的是 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/client.js` 副本，每次改动工作区 `client.js` 后必须先同步再跑冒烟，避免测到旧代码。

## 51. 手动定向修复跳过误报旧片段（v3.8.2 缺陷修复，2026-12-23）

> 用户反馈：PR 详情「轮次与日志」中第 4 轮、第 3 轮「手动修复 仅针对建议 #5、#6、#7」连续失败，错误均为「无法应用修复：在 test/dock-panel.test.mjs 中找不到模型给出的 oldText。」，问题 #5/#6/#7 仍未修复。用例：[TEST_CASES 第 40 节](./TEST_CASES.md) `TC-STALE-01~05`；对应 PRD v3.8.2 变更记录。

### 51.1 根因

- `codex-review/review-service.js` 的 `applyModelEdits` 在任一条 `oldText` 找不到时立即整批抛错，导致同批次其余有效修改（#6/#7）一并回滚，连续两轮卡在同一处。
- 触发源是审查模型的**误报**：`test/dock-panel.test.mjs` 第 320 行实际为正确中文 `'本轮修复超时，尚未提交或推送'`，但问题 #5 的 `description` 中混入了 U+FFFD 替换字符（`  return a�� b;` 样式的乱码断言）；修复模型信任该描述并构造了不存在的 `oldText`。工作副本与远端文件中 U+FFFD 计数均为 0。
- 次要因素：`collectFixContext` 原先用 `truncate(raw, 24000)` 会脱敏并硬截断源码；`test/dock-panel.test.mjs` 超过 24000 字符，目标行可能不在模型可见上下文内。

### 51.2 修复

- 新增 `excerptFileForFix(raw, lines, maxChars = 24000)`：大文件保留头部 4000 字符 + 以 finding 行号为中心的上下文窗口，合并重叠区间并用 `/* ... omitted ... */` 标记省略段，不做脱敏；`collectFixContext` 改用它，传入同一 `rel` 的 finding 行号。
- 新增 `findingSnippetVerified(content, description)`：校验 description 中首个 ≥12 字符的反引号代码片段是否存在于当前文件内容（规范化 CRLF）；不可信片段在修复 prompt 中标注 `snippetVerified: false`，系统提示明确允许模型返回 `skippedFindings`，并提示不可凭描述猜测未校验的 `oldText`。
- `applyModelEdits(job, edits, options = {})` 改为逐条容错：单条 `oldText` 不存在或出现多次时只记入 `skipped` 并继续处理后续 edit，记录日志并通过 `onSkip` 回传；仅当全部 edit 都被跳过时才抛错。`runDshFix` 在 summary 中追加「已跳过 N 处无法精确定位的修改：...」。不模糊匹配、不猜测行内容；`resolveRepoFile` 的禁忌路径拒绝与本地测试失败阻断提交保持不变。
- 导出 `excerptFileForFix`、`findingSnippetVerified` 供单测直接验证；`package.json` 的 `test` 脚本加入 `test/fix-context-excerpt.test.mjs`。

### 51.3 验证证据

- `node --check review-service.js` 退出码 0。
- `node --test test/pr-advisory-fix.test.mjs`：新增场景 9「stale oldText from a false-positive finding is skipped instead of failing the batch」，9/9 通过；断言坏 edit 被跳过、同批有效 edit 应用成功、日志出现「已跳过 1 处无法精确定位的修改」、prompt 含 `snippetVerified: false` 与 `skippedFindings`。
- `node --test test/fix-context-excerpt.test.mjs`：2/2 通过；验证 30000+ 字符 CRLF 文件中第 701 行目标原文出现在裁剪上下文内、中文不被脱敏、短文件原样返回、`findingSnippetVerified` 对存在/不存在片段的判断。
- 门禁 1（全量 `npm test`）：在 `codex-review/` 执行 `npm test` 退出码 **0**，日志 `.tmp\test-stale-oldtext-final4.log`，含新增 `test/fix-context-excerpt.test.mjs`（2/2）、`test/pr-advisory-fix.test.mjs` 场景 9（9/9）、TDZ 静态门禁与 `pendingFix` 空值回归，`PROTOTYPE_TESTS_PASSED 30`；中途一次重跑因 Windows 资源竞争出现 `error launching git` 与 `0x8007000e` 瞬时失败，重跑后全绿，非代码缺陷。
- 门禁 2（真实 DSH 渲染冒烟）：将工作区 `review-service.js`、`package.json` 同步到隔离副本（SHA-256 前缀 `review-service.js=6BDCF00F93DF`、`package.json=39384FD407B0`）后执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-batch.mjs`，退出码 0、`BATCH_REAL_DSH_SMOKE_OK console_errors=0`；日志 `.tmp/retry-push-dsh/stale-snippet-smoke.log`，截图 `batch-final.png`、`batch-fixing-review-pane.png`（15:21 重新生成）。面板真实挂载可见，倒序/正序、Tab 切换、模型设置与修复全部建议交互全程零控制台异常。本次为服务端容错修复，未改动 `client.js` 渲染逻辑。

### 51.4 未覆盖与限制

- 冒烟使用页面内 mock 拦截 `/codex-review/pr-api`，未触发真实模型或真实推送；真实 PR 上重新发起手动修复需在真实环境验收（旧失败轮次保留在历史中，重新点击对应建议即可触发新逻辑）。
- 若同一批次所有 `oldText` 均无法定位，仍会明确报错并停在失败，不会提交猜测性修改。

## 52. 建议目标文件不存在时自动过期并禁止定向修复（v3.8.3 需求补充，2026-12-23）

> 需求来源：用户原话 m05501「我ok就是让你补『建议目标文件不存在时自动标记为过期并禁止定向修复』的校验」。对应 [PRD v3.8.3](./PRD.md) FR-20、§10 验收项 42、§11 风险表与 [TEST_CASES 第 41 节](./TEST_CASES.md) `TC-EXPIRE-01~06`。

### 52.1 用户反馈与取舍

- **问题**：审查台账中的非阻塞建议即使目标文件已被删除、重命名或路径失效，仍保持 `advisory` 状态与「修复此建议」入口，用户点击后才在修复流程中失败，容易反复重试并误以为旧审查结论仍有效。
- **取舍**：① 在台账与服务层主动核对目标文件并标记新状态 `stale`（「⚠ 已过期」），而非仅在修复模型阶段报错；② 仅对 `advisory` 生效，阻塞项、已解决项、无 `file` 字段的建议不判定，避免扩大状态机影响；③ 读取失败、目录不可读、只读或无 `workspaceDir` 时保守处理（不误标、不改既有行为）；④ 单条与一键批量定向修复统一前置拒绝并给出「点击『重新审查』刷新台账」的明确下一步，不自动删除建议、不自动调用模型；⑤ 状态变化才写盘，避免 4 秒状态轮询放大写入；⑥ 底部标准按钮（重新审查、刷新状态等）保留，过期信息通过 Chip/琥珀徽章/说明呈现。

### 52.2 实现内容

- `codex-review/review-ledger.js`：`ISSUE_STATUS.STALE='stale'`、`ISSUE_STATUS_LABEL.stale='已过期'`、`ISSUE_STATUS_ORDER` 追加 `'stale'`；`issueNote` 对 stale 返回「建议目标文件不存在 · 已过期，请重新审查」（`staleReason==='file_missing'`）；新增纯函数 `normalizeIssueFile(file)`（反斜杠转 `/` + trim）与 `markStaleIssuesByExistingFiles(ledgerInput, existingFiles)`（仅把有 `file` 且不在 `existingFiles` 中的 `advisory` 改为 `stale` + `staleReason='file_missing'` + 过期说明，不改阻塞项）。
- `codex-review/review-service.js`：新增 `advisoryFileExists(job, issue)`（无 `workspaceDir` 或无 `file` 返回 `true`；用 `resolveRepoFile(job.workspaceDir, file)` + `fs.stat(real).isFile()`，异常返回 `false`）与 `reconcileStaleAdvisories(job)`（仅 PR、非 `running`、有可读 `workspaceDir`；变化时 `Object.assign(job, this.ledgerPatch(updated)); await this.save(job)`）。调用点：`autoStartPr` existing 分支、`statusPr`、`startManualAdvisoryFix`。`startManualAdvisoryFix` 新增 `staleRequested` 前置检查与选中项逐项 `advisoryFileExists` 检查，错误消息「建议 #N 的目标文件不存在，已标记为过期并禁止定向修复；请点击『重新审查』刷新台账。」，同时覆盖 `fix-advisory` 与 `fix-all-advisories`。
- `codex-review/client.js`：`DOCK_ISSUE_STATUS.stale={ label:'已过期', tone:'amber', icon:'⚠' }`、`DOCK_ISSUE_STATUS_ORDER` 追加 `'stale'`（汇总 Chip 显示「已过期 N」）、`renderIssueRow` 的 `noteColor` 对 amber 用 `DOCK_C.amberText`、根节点新增 `'data-codex-review-issue-stale': statusKey === 'stale' ? 'true' : 'false'`；`canManualFix` 仅对 `status === 'advisory'` 为真，过期项不渲染「修复此建议」，底部标准按钮不变。
- `codex-review/docs/审查轮次与日志原型.html`：`?proto=rounds` 新增 `DATA.advisory_stale` 场景（「过期建议 · 禁止定向修复」），含 1 条 `st:'stale'` 过期建议（无修复按钮）与 1 条有效 `advisory` 建议（保留修复按钮）、`chips` 中「已过期 1」、`fixableAdvisories:1` 隐藏「修复全部建议」；新增 `.chip.warn` 样式与 `ST.stale={ cls:'open', label:'已过期', ico:'⚠' }`、`.issue[data-stale]` 属性。经 `node docs/_build_unified_prototype.mjs` 重建统一 `docs/原型.html`（`UNIFIED_PROTOTYPE_WRITTEN 400079 bytes, 3 prototypes`），生成器与产物一致。`test/prototype.test.mjs` 新增 `stale advisory target file shows expired state and hides targeted fix`。

### 52.3 验证证据

**自动化与静态门禁（已通过）**

- 三个定向测试全部通过：
  - `node --test test/review-ledger.test.mjs`，新增用例 `target file missing marks advisory stale and excludes it from manual fix`；
  - `node --test test/review-ledger-service.test.mjs`，新增用例 `stale advisory target file is marked stale and blocked from targeted fix`；
  - `node --test test/dock-panel.test.mjs`，新增用例 `dock marks stale advisory issues expired and hides targeted fix buttons`；TDZ 静态门禁 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过。
- 完整 `npm test` 退出码 **0**，日志 `.tmp/retry-push-dsh/test-stale-final5.log`（最后将 `docs/审查轮次与日志原型.html` 统一为 LF 并重建统一原型后复跑；此前 `test-stale-final4.log` 亦全绿），末尾 `PROTOTYPE_TESTS_PASSED 31`（含原型新用例）、`CI_FIX_PROTOTYPE_OK` 与 TDZ/`pendingFix` 静态门禁，无 `not ok`；`node --test test/prototype.test.mjs` 单独日志 `.tmp/retry-push-dsh/test-prototype-stale.log`。重建统一原型后一次并行全量运行因 Windows 资源竞争在 `check-fix-service.test.mjs`/`pr-autofix.test.mjs` 超时，单独复跑 `.tmp/retry-push-dsh/test-stale-rerun2.log` 全绿（10/10、9/9），随后全量重跑恢复全绿，非代码缺陷。

**真实隔离 DSH 渲染冒烟（已通过，按 AGENTS.md 强制门禁执行）**

- 同步修改的 plugin 文件到隔离插件副本后以 SHA-256 对比确认一致，包括 `22A3ABF861CED09BE1203C64FD3DE98848519859327705004C33786AD967C5B0` 等；避免测到旧 `client.js` 副本。
- 修复横幅冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-fix-banner.mjs` 输出 `DSH_FIX_BANNER_SMOKE_PASSED`，日志 `.tmp/retry-push-dsh/smoke-stale-run.log`，证据 `.tmp/retry-push-dsh/fix-banner-console.json` 零控制台异常，截图 `fix-banner-error.png` / `fix-banner-notice.png`。
- 过期建议专项冒烟：`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-stale-advisory.mjs` 输出 `DSH_STALE_ADVISORY_SMOKE_PASSED {"panel":true,"staleCount":1,"staleText":"#1旧路径建议：review-service.js 基线恢复中⚠ 已过期src/review-service.js:2075建议目标文件不存在 · 已过期，请重新审查问题详情建议为自动修复轮次恢复参数上限。","staleStatus":"stale","advisoryCount":1,"advisoryFixButtons":1,"fixAllButton":false,"chipStale":true}`，日志 `.tmp/retry-push-dsh/smoke-stale-advisory-run.log`，证据 `.tmp/retry-push-dsh/stale-advisory-console.json` 零控制台异常，截图 `stale-advisory-review.png` 与 `stale-advisory-interaction.png`。
- 目视确认：#1 显示「⚠ 已过期」与过期说明且无「修复此建议」；#2 现存文件建议保留「修复此建议」；顶部「已过期 1」Chip；底部标准按钮仍在；控制台零异常。同一会话内完成倒序/正序切换、审查日志 Tab 切换、模型设置展开，全程无新增异常。

### 52.4 未覆盖与限制

- 真实 DSH 冒烟通过页面内 mock 拦截 `/codex-review/pr-api` 构造过期建议快照，未触发真实模型、真实推送或服务端写盘；过期后的「重新审查」刷新台账流程仍需在实际 PR 上结合最新工作区文件复验。
- 工作区目录不可读、路径解析异常或读取失败时按保守口径暂不误标（或视为目标不在现存文件集合），不会因环境抖动把现存文件建议批量标过期；只读模式与无 `workspaceDir` 的任务保持既有行为。
- 隔离冒烟读取 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/client.js` 副本；后续任何 `client.js` 改动都必须先同步副本并核对 SHA-256，否则冒烟结果无效。

## 53. v3.8.4「修复无需修改仍报错」文档与原型同步记录（2026-12-23）

> 对应 [PRD v3.8.4](./PRD.md) FR-21、§5.9、§10 验收项 43、§11 风险表与 [TEST_CASES 第 42 节](./TEST_CASES.md) `TC-NOFIX-01~06`（含 53.4 的 v3.8.4 补强）。本节记录变更事实、验证方式与结果；自动化单测与真实 DSH 渲染冒烟结论均来自主 agent 报告，本专员未自行运行 `npm test` 或冒烟，冒烟原始日志与截图以主 agent 留存为准。

### 53.1 变更内容

- 用户场景：PR 审查面板「修复问题」时，修复模型发现原阻塞问题在当前文件中已解决或属误报（例如全局 `[hidden] { display: none !important; }` 已覆盖 `.difControls`），返回 `{"edits":[],"noFixNeeded":true,"resolvedFindings":[编号],"summary":"证据说明"}`。旧行为一律抛「DSH 模型未提出可应用的代码修改：…」并停在 `blocked` + 红色错误横幅，用户反复点「修复问题」都失败。
- 实现事实（主 agent 已落盘）：`DSH_FIX_SYSTEM_PROMPT` 区分「仍有真实缺陷但无法安全修复」（空 `edits`、不带 `noFixNeeded`，继续报错）与「当前文件已解决/确认误报」（空 `edits` + `noFixNeeded:true` + `resolvedFindings` + 证据摘要）；`runDshFix` 识别 `noFixNeeded:true` 不抛错，Codex 回退 `resumingPartialWork` + `existingFixComplete:true` 仍走原有指纹/提交流程避免丢部分改动；`runPrJob` 在 `noFixNeededResult` 时跳过指纹与 Codex 回退检查，按证据将确认的问题在台账中收口为 `resolved`（`lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`），修复卡与审查卡均显示「已确认无需修改：<证据摘要>」，审查记录摘要显示「其中 N 项经模型确认无需修改」；`client.js` 对 `fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签；全部确认时 `fixRecord.status='no_fix_needed'`、`pushed=false`、`job.status='clean'`、`error=null`，不推送、不追加复审、无红色错误横幅、不显示「修复问题」按钮，正常发布审查说明；仅部分确认时其余问题回到 `open` 并收口 `blocked` 且给出明确提示。`check-fix-service.js` 检查失败修复流程暂未引入该语义，保持原行为。
- 文档与原型同步：PRD 顶部版本升至 v3.8.4、变更记录、§4.1、§5.9、FR-21、§10 验收项 43、§11 风险行；TEST_CASES 追加第 42 节 `TC-NOFIX-01~05`（结果标「待验证」）；`docs/审查轮次与日志原型.html` 追加「已确认无需修改」全确认 clean 态与部分确认 blocked 态，并用 `docs/_build_unified_prototype.mjs` 重建 `docs/原型.html`；`docs/审查轮次与日志优化设计.md` §9 结论追加第 9 条。原 v3.7/v3.8 历史结构与版本记录保留。

### 53.2 验证方式与结果

- **自动化静态门禁与单元测试（主 agent 报告，已通过）**：新增 `codex-review/test/no-fix-needed.test.mjs` 并加入 `package.json` test 脚本，覆盖台账收口与证据、runDshFix 识别与拒绝普通空 `edits`、PR 一键修复端到端收口 clean；`npm test` 全量退出码 **0**（含 TDZ 静态门禁）。本节未自行运行 `npm test`，结果以主 agent 记录为准。
- **原型语法与生成校验**：`docs/审查轮次与日志原型.html` 追加场景后经 `node docs/_build_unified_prototype.mjs` 重建 `docs/原型.html`，并校验新状态 / 场景已嵌入统一产物、脚本语法无误（详细检查结果见本节末尾与文档同步专员回报）。
- **真实 DSH 渲染冒烟（主 agent 报告，20:33 已通过）**：脚本 `codex-review/.tmp/retry-push-dsh/smoke-no-fix-needed.mjs`（13044 bytes，20:25:26），输出 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`；留存截图 `codex-review/.tmp/retry-push-dsh/no-fix-needed-review.png`、`codex-review/.tmp/retry-push-dsh/no-fix-needed-sorted.png`、`codex-review/.tmp/retry-push-dsh/no-fix-needed-logs.png`、`codex-review/.tmp/retry-push-dsh/no-fix-needed-settings.png`，控制台记录 `codex-review/.tmp/retry-push-dsh/no-fix-needed-console.json`（`checkedAt: 2026-12-23T12:33:30.444Z`，`consoleErrors: []`，`initial.errorBanners: 0`，`initial.buttons` 为「模型设置 / 重新审查 / 刷新状态」）。**当前结论：20:33 冒烟已通过**（以主 agent 报告与留存文件为准）；注意该冒烟早于 20:47 `review-service.js` 补强，补强后最终门禁复跑状态见 53.4。

### 53.3 未覆盖与限制

- `check-fix-service.js` 检查失败修复流程未引入 `noFixNeeded` 语义，保持原报错行为；普通空 `edits`（不带 `noFixNeeded:true`）仍按真实缺陷报错，防止静默放过真实缺陷。
- 真实 DSH 冒烟的原始日志路径与完整截图清单由主 agent 归档，本节仅转述其「零控制台异常、截图 `no-fix-needed-review.png` 等」结论，不补写未核实细节。

### 53.4 v3.8.4 补强验证证据（2026-12-23 20:47）

> 保留 53.1–53.3 原有的显式 `noFixNeeded:true` 口径作为历史记录；本节单独记录 20:47 补强（summary 证据兜底）的落盘事实与实证路径，不改写旧记录。

- **触发问题**：用户反馈实际模型在 `summary` 写「The finding is stale … no edit is needed」却漏写布尔字段，仍报「DSH 模型未提出可应用的代码修改」。
- **代码落盘事实（主 agent 报告，本专员仅核对路径与时间戳，未修改代码）**：
  - `codex-review/review-service.js`（20:47:12，296089 bytes）:354-363 新增 `summaryConfirmsNoFixNeeded(summary)`：仅在空 `edits` 且摘要明确含「无需修改/无需改动/无需修复/stale/false positive/already resolved|fixed|addressed|hidden|covered|present|contains/no edit(s) needed/required/necessary/属于误报/已解决/已被…覆盖」等证据措辞时识别；同时排除「still (is |a )?(a )?real (defect|bug|issue|problem)」「cannot/unable to safely fix」「needs/should/requires a fix/change/edit」「manual fix is required」「not safe to fix/edit」「无法安全修复」「仍(然)?(是|存在)(真实)?(缺陷|问题)」「需要(人工|手动)(修复|修改)」等相反表述，避免放过真实缺陷。
  - `codex-review/review-service.js:744-746` `DSH_FIX_SYSTEM_PROMPT` 追加硬性要求：即使判断无需编辑，也必须在 JSON 中给出 `"noFixNeeded": true` 与 `"resolvedFindings"`，不得只写在 `summary`。
  - `codex-review/review-service.js:1535-1560` `runDshFix` 空 `edits` 判定改为 `payload.noFixNeeded === true || payload.noFixNeeded === 'true' || (!options.resumingPartialWork && ((Array.isArray(payload.resolvedFindings) && payload.resolvedFindings.length > 0) || summaryConfirmsNoFixNeeded(payload.summary)))`；Codex 回退 `resumingPartialWork` 只认显式 `noFixNeeded`，否则「无需进一步修改」会被误判为问题不存在而丢掉 Codex 已落盘改动；判定后写 `job.noFixNeededResult = { summary, nos }`，`nos` 仍仅来自显式 `resolvedFindings`。
  - `codex-review/client.js`（20:33:04，277077 bytes）证据展示：`summaryNote`「其中 N 项经模型确认无需修改」、审查卡绿色证据行「✓ #N 已确认无需修改：<证据>」（`data-codex-review-no-fix-needed`）、修复卡 `no_fix_needed` 绿色「已确认无需修改」状态与「无需推送」标签。
- **测试与验证（主 agent 报告）**：`codex-review/test/no-fix-needed.test.mjs`（20:45:05，8479 bytes）新增 stale summary 漏字段用例与「still a real defect, but no safe fix can be proposed」反例；全量 `npm test` 退出码 **0**，后台作业 `pwsh-2a16a160d4004122` 于 20:54 完成（在 20:47 补强落盘之后）。本专员未自行运行 `npm test`，结果以主 agent 作业记录为准。
- **最终门禁复跑状态：见 §53.5（已复跑）**：20:33 冒烟早于 20:47 `review-service.js` 补强；补强后最终门禁已由主 agent 于 22:00 复跑通过，证据见 §53.5。
- **原型结论**：`docs/审查轮次与日志原型.html` 与 `docs/原型.html` 已包含「已确认无需修改」全确认 clean / 部分确认 blocked、绿色证据行、「无需推送」标签与「其中 N 项经模型确认无需修改」摘要，足以表达补强后的同一 UI 证据，无需新增状态或修改原型。

### 53.5 v3.8.4 补强后最终门禁复跑（2026-12-23 22:00，主 agent 签署）

- **同步核对**：将工作区 10 个插件运行时文件（`check-fix-service.js`、`client.js`、`cordis.patch.yml`、`git-service.js`、`index.js`、`pr-api.js`、`redact.js`、`review-ledger.js`、`review-service.js`、`package.json`）同步到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，逐一 SHA-256 对比全部 `MATCH`；其中 `review-service.js` 为 `F58DD2F61D30BF1AEE57B769F64E3BF6A07D001972EEE8A5E566454C66120EA3`，`client.js` 为 `311B06C49748637A3416364AF425B04D6613E0BDA5874DF0DCED03217401C9C8`。
- **自动化门禁**：在 `codex-review/` 执行全量 `npm test`，作业 `pwsh-4f279eff0b9a41e6` 于 21:59 完成、退出码 **0**；包含 `no-fix-needed.test.mjs`（3 项）、`dock-panel.test.mjs` 的 TDZ 与 `pendingFix.no` 静态/空值回归门禁、`PROTOTYPE_TESTS_PASSED 31`。
- **真实 DSH 渲染冒烟**：执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-no-fix-needed.mjs`，输出 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`、退出码 **0**；证据 `.tmp/retry-push-dsh/no-fix-needed-console.json`（`checkedAt: 2026-12-23T13:59:56.374Z`，`consoleErrors: []`，`initial.errorBanners: 0`，`initial.buttons` 为「⚙ 模型设置 / 重新审查 / 刷新状态」，无「修复问题」按钮）。
- **目视与交互**：截图 `no-fix-needed-review.png`、`no-fix-needed-sorted.png`、`no-fix-needed-logs.png`、`no-fix-needed-settings.png` 确认面板真实挂载、绿色「已确认无需修改」修复卡与「无需推送」标签、审查卡绿色证据行「✓ #1 已确认无需修改：当前文件已有全局 [hidden] { display: none !important; } 规则，覆盖 .difControls { display: flex; }，无需修改 CSS。」、审查记录摘要「其中 1 项经模型确认无需修改」、轮次与日志显示「修复模型确认无需修改」；同一会话完成倒序/正序切换、审查日志 Tab、切回审查代码 Tab、展开模型设置，全程无新增控制台异常。
- **桌面 host 重载**：对 `include:codex-review` 执行 `plugin_manager set_plugin` 禁用再启用，两次均返回 `changed:true, application:"applied", warnings:[]`，使运行中的桌面 host 重新从工作区加载 20:47 版 `review-service.js`。
- **结论**：`TC-NOFIX-01~06` 中可由自动化测试与真实 DSH 渲染冒烟覆盖的门禁已通过；真实模型在真实 PR 上的端到端调用未在本轮重复触发，已在 `TEST_CASES.md` 第 42 节逐项标明覆盖范围。

## 54. 修复更新分支在内容冲突时无效与刷新状态不更新冲突信息（v3.8.6，2026-12-24，已通过）

> 对应 [PRD v3.8.6](./PRD.md) 变更记录、§4.1、§5.8、§8.10、FR-19、§10 验收项 41 与 [测试用例集第 43 节](./TEST_CASES.md) `TC-BRANCH-FIX-01~06`；保留 §49（v3.8.0 方案A 首次门禁）作为历史记录，本节记录 v3.8.6 缺陷修复的完整验证证据。

### 54.1 故障现象与根因

- 用户反馈 PR `nova-platform #6` 已取消、顶部红字「当前 PR 或平台不支持以『合并』方式更新分支。」、横幅「与 main 有冲突，请先点击『更新分支』同步 base」，点击「更新分支」无法解决。
- 根因：v3.8.0 把 `mergeability === 'conflicting'` 当作「可自动更新分支」的充分条件；真实 DSH Forge 在 `branchUpdates: []`（无 `merge`/`rebase` 能力）时 `updateBranch` 必然失败，且面板在真冲突态仍显示「更新分支」按钮，形成死循环。

### 54.2 代码与原型改动

- `codex-review/client.js`：新增 `dockHasBranchUpdate(snapshot)`（仅当 `branchUpdates` 非空）、`dockBranchUpdateMethods(snapshot)`（只从 `branchUpdates` 筛选 `merge`/`rebase`）；底部「更新分支」按钮与二次确认弹窗统一以该条件守卫；`mergeability==='conflicting' && branchUpdates.length===0` 时横幅显示「当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』」与「打开 PR 页面」安全外链（`data-codex-review-action='open-pr-conflict'`，仅允许 `http(s)` URL，`target='_blank' rel='noreferrer'`）。
- `codex-review/review-service.js`：Forge 拒绝更新分支的错误文案补充「通常因与 base 存在内容冲突，平台未提供自动更新；请到 PR 页面或本地人工解决冲突后点击『刷新状态』」。
- `codex-review/test/dock-panel.test.mjs`、`test/pr-api.test.mjs`：新增「dock panel hides update-branch when Forge offers no branch update methods and guides manual conflict resolution」等回归；TDZ 静态门禁与 `pendingFix.no` 空值回归保持通过。
- `codex-review/docs/审查轮次与日志原型.html` 新增 `branch_manual_conflict` 场景与 v3.8.6 规则，`codex-review/docs/原型.html` 由 `docs/_build_unified_prototype.mjs` 重建。

### 54.3 门禁与真实 DSH 冒烟证据

- **自动化门禁**：在 `codex-review/` 执行全量 `npm test`，退出码 **0**（含 TDZ 静态门禁、`pendingFix.no` 空值回归、`PROTOTYPE_TESTS_PASSED 31`、`PR_API_TESTS_PASSED 18`、`CHECK_FIX_TESTS_PASSED 10`、`review-ledger: 39 passed`、`no-fix-needed` 3 项）。
- **副本同步**：工作区 `client.js`、`review-service.js`、`pr-api.js`、`index.js`、`package.json`、`cordis.patch.yml` 同步到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 对比全部 `SYNC=True`（`client.js C34535427D30`、`review-service.js 8F020884C245D1D09FDFAD45580C649A758D08DB1F0E0EEE896959E21BF417AC`（含刷新补强））。
- **真实 DSH 渲染冒烟**：`.tmp/retry-push-dsh/smoke-update-branch.mjs` 扩展 `manualConflict` fixture，执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-update-branch.mjs` 输出 `DSH_UPDATE_BRANCH_SMOKE_PASSED`，退出码 **0**；`conflicting UI passed: ['⚙ 模型设置','修复问题','重新审查','更新分支','刷新状态']`，`update-branch action passed: {action:'update-branch',method:'merge',headSha:'b6268ef',url:'https://github.com/example/dock-smoke/pull/1'}`；`manualConflict {hasOpenPr:true,hasUpdate:false}`。
- **目视与控制台**：截图 `codex-review/.tmp/retry-push-dsh/update-branch-manual-conflict.png`（1350x1000，sha256 `787bbf6d474762d1d5a8a516827eaf970820c28e5db4152b21bef0666d5df52d`）确认红底冲突横幅「与 main 有冲突 当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』。」＋「打开 PR 页面」，底部无「更新分支」按钮；控制台记录 `codex-review/.tmp/retry-push-dsh/update-branch-console.json`（`checkedAt: 2026-12-24T15:19:03.036Z`，`consoleErrors: []`，`sorted [15,14]`）；同一会话完成倒序/正序、审查日志 Tab、切回审查代码 Tab、模型设置展开，无新增异常。
- **结论**：`TC-BRANCH-FIX-01~05` 自动化与真实 DSH 渲染冒烟门禁已通过；真实 PR 上的人工冲突解决仍由用户在 PR 页面或本地完成，插件不自动解冲突内容、不 force push、不自动合并 PR。

### 54.4 补强：人工解决冲突后「刷新状态」仍挂旧冲突横幅（v3.8.6，2026-12-24 23:40，已通过）

- **故障现象**：用户截图 `局部截取_20261224_232943.png`（sha256 `e864197a6f4547c493aee1f9ac7801974c5c101b0a12db9eeb42b9a488afd894`），PR `nova-platform #6` 顶部显示「审查通过」「已解决 1 · 建议 1」「第 1 轮 自动修复 已确认无需修改」，但红底横幅仍显示「与 main 有冲突 当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』。」；用户反馈「刷新状态也没用」。
- **根因**：`codex-review/client.js:3173-3187` `refreshState` 调 `autoProbeRef.current(true)` → `prApi('auto')` → `review-service.js:1881-1926` `autoStartPr`；原 `review-service.js:1902-1907` 在 `current.headSha === reviewedSha` 时直接 `return this.snapshot(existing)`，不刷新 `mergeability`/`branchUpdates`；`statusPr`（`review-service.js:3187-3208`）的 30 秒节流又被 auto 分支短路，导致人工解冲突后（head 未变）横幅一直挂旧快照。「审查通过」只代表代码审查结论，不等于 Git 合并状态。
- **修复**：`codex-review/review-service.js:1902-1927` 在 head 未变时也从 Forge `current` 规范化并更新 `existing.pr.mergeability`/`branchUpdates`，变化时 `await this.save(existing)`，再返回 `this.snapshot(existing)`；点「刷新状态」即可收起过期横幅，不触发模型审查、不重置台账或 10 轮预算。
- **回归用例**：`codex-review/test/pr-update-branch.test.mjs` 新增 `autoStartPr refreshes conflict info on explicit refresh even when head is unchanged`（`TC-BRANCH-FIX-06`）。
- **原型同步**：`codex-review/docs/审查轮次与日志原型.html` 新增 `branch_conflict_resolved` 场景（「真冲突 · 刷新后已解决」），从 `branch_manual_conflict` 点「打开 PR 页面」或「刷新状态」可进入，演示 head 未变（8c41e2d）时刷新同步 `mergeability`/`branchUpdates`、红底横幅收起、审查结论与 10 轮预算不变；侧栏规则第 8 条同步补充「审查通过 ≠ 无冲突」与刷新补强；`docs/原型.html` 由 `docs/_build_unified_prototype.mjs` 重建（425526 bytes，3 prototypes）。原型截图 `codex-review/.tmp/proto-branch-conflict-resolved.png`（sha256 `531dfc17c7c73a69947592fade69a30709d028ccd8b0e3c35b3db5eb360592f4`）目视确认绿色「审查通过 · 无冲突」徽标、无红底冲突横幅、底部仅「重新审查」「刷新状态」。
- **门禁复验**：工作区 `client.js`、`review-service.js`、`pr-api.js`、`index.js`、`package.json`、`cordis.patch.yml` 同步到隔离 DSH 副本并 SHA-256 全部 `SYNC=True`；全量 `npm test` 退出码 **0**（含 `PR update-branch` 8/8、TDZ 与 `pendingFix.no` 静态门禁、`PROTOTYPE_TESTS_PASSED 31`）；`.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-update-branch.mjs` 输出 `DSH_UPDATE_BRANCH_SMOKE_PASSED`，退出码 0；控制台 `codex-review/.tmp/retry-push-dsh/update-branch-console.json`（`checkedAt: 2026-12-24T15:40:14.884Z`）`consoleErrors: []`；截图 `codex-review/.tmp/retry-push-dsh/update-branch-manual-conflict.png`（sha256 `585b00e0b3cdc6148e46178632adc317b376381d23c3ee3d794b12e043e67f21`）确认 `manualConflict` 横幅＋「打开 PR 页面」、无「更新分支」按钮，面板挂载可见且基础交互无新增异常。

> 合并说明：以下 7 节来自 `origin/main`（v3.7.0）的审查第 1/2/3/4/5/6/8 轮回归证据，原编号为 §48–§54；因 v3.8.6 分支的 §48–§54 已用于 v3.7.1–v3.8.6 的记录，为避免编号冲突并与本文档既有交叉引用保持一致，此处顺延为 §55–§61，正文内容保持原样。

## 55. 本地审查仓库选择与状态回归（v3.7.0，审查第 1 轮）

- `npm test` 退出码为 0，Dock TDZ 检查和 30 项原型检查均通过。受限 Windows 环境使用现有测试启动补丁处理测试子进程终止和无头 Chrome 启动。
- 隔离 DSH 使用当前插件副本，`client.js` 的 SHA-256 与工作区一致。无头 Chrome 打开「代码审查」页和 PR 详情，确认审查面板挂载，轮次倒序和正序切换正常，并打开「轮次与日志」、返回「代码审查」及展开「模型设置」。CDP 捕获的 `console.error` 和未捕获异常均为 0。隔离环境的 GitHub GraphQL 连接被拒绝，原生 PR 详情显示读取失败，插件面板使用临时右栏容器和只读快照完成验证。
- 本地审查面板在同一隔离环境中使用模拟会话和可延迟的接口响应验证。工作区路径未就绪时「开始审查」禁用，且没有发送状态或审查请求。旧空状态晚于运行中状态返回时，面板保留运行状态和「取消」。切换工作区后，前一个工作区的迟到响应被忽略。手动输入的路径校验失败时，面板显示具体错误，已选仓库和保存值均保留；校验通过后可恢复使用会话工作区。该用例未调用真实模型。
- 证据保存在本地测试目录 `.tmp/repo-selection-smoke/`，包括 PR 面板截图 `fallback-dsh-success.png`、DevTools 控制台截图 `round1-devtools.png`、CDP 记录 `fallback-dsh-console.json`、本地路径校验截图 `local-repo-selection.png` 和请求记录 `local-repo-selection-console.json`。

## 56. 手动建议修复与复审回归（v3.7.0，审查第 2 轮）

- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁，退出码为 0。Dock TDZ 检查和 30 项原型测试通过。全量日志位于 `.tmp/round2-npm-test-final.log`。
- `node test/pr-advisory-fix.test.mjs` 18 个场景通过，覆盖只读校验、截断复审、目标分支与目标提交变化、评论异常、从原提交恢复推送及 21 条建议的 Codex 提示。手动重新推送的 7 个既有场景也通过。
- 隔离 DSH 加载当前插件，核对 `client.js`、`review-service.js` 和 `review-ledger.js` 的 SHA-256。真实 Chrome 打开「代码审查」页和 PR 详情，确认正常复审和差异截断两种面板均挂载。截断轮次显示「差异已截断，复审未完成」。两次均完成倒序与正序切换、打开「轮次与日志」、返回「代码审查」以及展开「模型设置」。CDP 捕获的 `console.error` 和未捕获异常均为 0。
- 隔离环境无法连接 GitHub GraphQL，PR 详情的插件右栏使用只读 `state` 夹具。截图和 CDP 记录位于 `.tmp/round2-dsh-smoke/`。正常复审证据为 `clean-fallback-dsh-success.png`、`clean-round1-devtools.png` 和 `clean-fallback-dsh-console.json`。截断复审证据为 `fallback-dsh-success.png`、`round1-devtools.png` 和 `fallback-dsh-console.json`。

## 57. 手动建议修复推送核对与回退回归（审查第 3 轮）

- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁重跑，退出码为 0。Dock TDZ 检查、7 个手动重新推送场景和 30 项原型检查均通过。日志为 `.tmp/round3-npm-test-verified.log`。
- `node test/pr-advisory-fix.test.mjs` 22 个场景通过。新增覆盖推送回执丢失、远端已前进且包含修复、远端暂时不可读时保留检查点，以及 Codex 超时后 DSH 空结果无法发布半成品。恢复推送的用例也模拟了回执丢失。
- 隔离 DSH 加载当前插件，核对 `client.js`、`review-service.js` 和 `review-ledger.js` 的 SHA-256。真实 Chrome 打开「代码审查」页并进入 PR 详情，确认面板挂载，验证倒序和正序切换、打开「轮次与日志」、返回「代码审查」及展开「模型设置」。CDP 捕获的 `console.error` 和未捕获异常均为 0。
- 隔离环境的 GitHub GraphQL 连接被拒绝，插件面板通过临时右栏容器和只读 `state` 夹具验证。证据位于 `.tmp/round3-dsh-smoke/`，包括面板截图 `fallback-dsh-success.png`、DevTools 截图 `round1-devtools.png` 和 CDP 记录 `fallback-dsh-console.json`。

## 58. Codex 阻塞问题修复提示词回归（审查第 4 轮）

- `test/pr-autofix.test.mjs` 新增 21 条阻塞问题的回归用例，逐条核对 Codex 提示词中收到的问题。原实现遗漏第 21 条，失败日志为 `.tmp/round4-autofix-before.log`。
- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁，退出码为 0。新增回归、Dock TDZ 检查和 30 项原型测试均通过，日志为 `.tmp/round4-npm-test-final.log`。
- 隔离 DSH 加载了与工作区 SHA-256 一致的插件副本。真实 Chrome 打开「代码审查」页和 PR 详情，确认面板挂载，并完成正序和倒序切换、打开「轮次与日志」、返回「代码审查」及展开「模型设置」。CDP 捕获的 `console.error` 和未捕获异常均为 0。
- 隔离环境的 GitHub GraphQL 连接被拒绝，插件面板使用临时右栏容器和只读 `state` 夹具验证。面板截图 `fallback-dsh-success.png`、DevTools 控制台截图 `round1-devtools.png` 和 CDP 记录 `fallback-dsh-console.json` 均位于 `.tmp/round4-dsh-smoke/`。

## 59. 手动建议修复遇到源分支变化（审查第 5 轮）

- `test/pr-advisory-fix.test.mjs` 新增三个本地 Git 场景，覆盖首次推送、恢复核对及恢复后推送时确认远端分支已变化。修复前首次推送场景停在 `paused`，失败日志为 `.tmp/round5-advisory-before.log`。回归检查任务收口、提示重新审查，以及新审查重新准备工作副本后仍能读取归档提交。
- 隔离 DSH 加载与工作区 SHA-256 一致的插件文件。真实 Chrome 打开「代码审查」页与 PR 详情，隔离环境无法连接 GitHub GraphQL，插件面板通过临时右栏及只读快照夹具挂载。倒序与正序切换、打开「轮次与日志」、切回「代码审查」以及展开「模型设置」均通过。CDP 捕获的 `console.error` 和未捕获异常均为 0。面板截图 `fallback-dsh-success.png`、DevTools 截图 `round1-devtools.png` 和 CDP 记录 `fallback-dsh-console.json` 位于 `.tmp/round5-dsh-smoke/`。

- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁，退出码为 0。25 个手动建议修复场景、Dock TDZ 检查及 30 项原型检查均通过。全量日志为 `.tmp/round5-npm-test-absolute.log`。

## 60. 手动建议修复的推送取消与 DSH 批量回退（审查第 6 轮）

- `test/pr-advisory-fix.test.mjs` 覆盖首次推送、核对推送结果、恢复推送及暂停后停止。验证任务进入 `cancelled`，本地提交保留，远端推送结果记为未知。另验证 Codex 超时后，DSH 收到 21 条选中建议和对应的 21 个文件内容。
- 隔离 DSH 加载了与工作区 SHA-256 一致的插件副本。真实 Chrome 打开「代码审查」页和 PR 详情。因 GitHub GraphQL 连接受限，插件通过临时右栏和只读 `state` 夹具挂载。正序和倒序切换、打开「轮次与日志」、返回「代码审查」及展开「模型设置」均通过，CDP 捕获的 `console.error` 和未捕获异常均为 0。
- 面板截图 `fallback-dsh-success.png`、DevTools 控制台截图 `round1-devtools.png` 和 CDP 记录 `fallback-dsh-console.json` 位于 `.tmp/round6-dsh-smoke/`。
- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁，退出码为 0。29 个手动建议修复场景、Dock TDZ 检查和 30 项原型检查均通过，日志位于 `.tmp/round6-npm-test-final.log`。

## 61. 批量建议复审结果与修复按钮提示（审查第 8 轮）

- 手动建议修复套件 29 个场景通过，覆盖部分成功时的编号、完成提示与日志，以及关闭自动修复时可编辑任务仍显示「修复问题」提示。
- 全量 `npm.cmd test` 使用现有 Windows 测试启动补丁，退出码为 0。台账服务、Dock TDZ 检查和 30 项原型检查均通过，日志位于 `.tmp/round8-npm-test-verified.log`。
- 隔离 DSH 加载了经 SHA-256 核对的当前插件副本。真实 Chrome 在 PR 详情页完成正序和倒序切换、打开「轮次与日志」、返回「代码审查」及展开「模型设置」。CDP 捕获的 `console.error` 和未捕获异常均为 0。
- GitHub GraphQL 连接被拒绝，原生 PR 右栏未通过验证。插件面板通过临时右栏与只读 `state` 夹具挂载。面板截图 `fallback-dsh-success.png`、DevTools 控制台截图 `round1-devtools.png` 和 CDP 记录 `fallback-dsh-console.json` 位于 `.tmp/round8-dsh-smoke/`。

## 62. v3.8.6 与 origin/main 三方合并后最终门禁（2026-12-25 00:42）

- 以 `b16ebb9` 为合并基线、合并 `origin/main`（v3.7.0，含自动修复失败原地重试、一键修复全部非阻塞建议、模型设置下拉、Codex 回退等）与本地 v3.8.6 工作区（面板冲突感知与更新分支、修复问题反馈、手动定向修复 oldText 匹配、无需修改识别、左侧审查记录菜单、手动修复复审失败重试复审入口、刷新状态冲突补强），15 个三方冲突文件及 4 个自动合并测试文件均已语义合并，无冲突标记残留。
- 同步 10 个插件运行时文件至隔离 DSH 副本 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 逐一核对全部 `MATCH`。
- 全量 `npm test` 退出码 **0**（28 个测试脚本，含 dock-panel TDZ 与 31 项原型检查），日志 `.tmp/npm-test-final.log`。
- 真实 DSH 渲染冒烟 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`：隔离 DSH + 真实 Chrome 打开「代码审查」页及 PR 详情，确认面板挂载、倒序/正序切换、「轮次与日志」/「代码审查」Tab 切换、展开「模型设置」；CDP 捕获 `console.error` 与未捕获异常均为 0。证据：`.tmp/retry-push-dsh/no-fix-needed-console.json`、`no-fix-needed-review.png`、`no-fix-needed-sorted.png`、`no-fix-needed-logs.png`、`no-fix-needed-settings.png`。

## 63. v3.8.7 面板内本地解决分支冲突（2026-12-28 00:56）

- 需求：Forge 未提供自动更新分支方式且 PR 与 base 存在真实内容冲突时，在审查面板内本地合并 base、逐块解决冲突、普通 push 并自动复审一轮；不 force push、不改写历史、不自动合并 PR、不消耗自动修复 10 轮预算。对应 PRD v3.8.7 FR-22、§5.10、§8.10、§10 验收项 44 与 TEST_CASES 第 44 节 `TC-RESOLVE-CONFLICT-01~06`。
- 实现：`review-service.js` 新增 `startPrResolveConflict` / `runPrResolveConflict`（隔离副本 `git fetch origin <baseBranch>` → `git merge --no-commit --no-ff <baseHead>` → 仅冲突文件按 `(file, hunk)` 精确替换冲突区块 → 校验残留标记 → `git add` + `git commit` → 远端 head 校验 → 普通 push → 同步 `job.pr.headSha` → 同任务 `runPrJob({resume:true, expectedHead:新 head})` 复审一轮）；`pr-api.js` 新增 `resolve-conflict` 分派；`client.js` 新增横幅上方唯一「解决冲突」入口、简洁二次确认弹窗、蓝色「正在解决冲突」进度横幅与 `applySnapshot` 清理过期 `resolvingConflict` 标记。`package.json` test 脚本加入 `test/pr-resolve-conflict.test.mjs`。
- 自动化门禁：全量 `npm test` 退出码 **0**（29 个测试脚本，含 `test/pr-resolve-conflict.test.mjs` 5 项真实 Git 端到端、`test/dock-panel.test.mjs` TDZ 与 `pendingFix.no` 静态门禁、`PROTOTYPE_TESTS_PASSED 31`）；`test/pr-resolve-conflict.test.mjs` 覆盖守卫拒绝、真实 Git 冲突闭环、残留标记中止且不推送、pr-api 409 映射、dock 面板入口与弹窗。
- 隔离环境同步：7 个运行时文件（含 `client.js` 最终 SHA-256 `E639546E57F7DEB77DD50F30A4831887EF176926B2BFF8554F87D4BE0FDD7AC5`）同步到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` 并 SHA-256 逐一核对一致。
- 真实 DSH 渲染冒烟：`run-local-smoke.ps1 -SmokeScript smoke-resolve-conflict.mjs` 输出 `DSH_RESOLVE_CONFLICT_SMOKE_PASSED`（退出码 0），人工冲突态按钮 `['⚙ 模型设置','解决冲突','打开 PR 页面','重新审查','刷新状态']`、横幅上方仅 1 个入口；取消弹窗不发起请求，确认发送 `{action:'resolve-conflict',headSha:'b6268ef'}`；进行中按钮禁用「解决冲突中…」、蓝色「正在解决冲突」；成功态横幅与入口收起，失败态保留重试入口，只读态不显示入口；倒序/正序、「轮次与日志」Tab、「模型设置」基础交互均无异常。CDP `consoleErrors: []`，控制台截图与记录见 `.tmp/retry-push-dsh/resolve-conflict-console.json`、`resolve-conflict-manual.png`、`resolve-conflict-logs.png`、`resolve-conflict-settings.png`、`resolve-conflict-modal.png`、`resolve-conflict-resolving.png`、`resolve-conflict-success.png`、`resolve-conflict-failed.png`、`resolve-conflict-readonly.png`。
- 回归冒烟：`run-local-smoke.ps1 -SmokeScript smoke-update-branch.mjs` 输出 `DSH_UPDATE_BRANCH_SMOKE_PASSED`（退出码 0），既有「更新分支」与人工冲突引导未受影响。

## 64. v3.8.8 DSH 修复支持删除已提交文件与新建文件（2026-12-28 17:12）

- 触发问题：变更请求 #57（`sylvanxiao2/livops-stack#57`）的阻塞审查结果为「The finding is real: the patch commits ~40 internal Excel workbooks under `ops-share-data/` (e.g. `运营数据更新/01每日必交/2026年经纪人原始数据.xlsx` at 39 MB, `线下主播场观原数据.xlsx` at 91 MB, `嘉年华运营比赛.xlsx` at 43 MB) that contain staff/anchor names, Douyin account identifiers and revenue figures. ... only file supplied is `ops-share-data/manifest.json` ...」。DSH 修复模型只能输出精确文本替换 `oldText/newText`，无法删除二进制工作簿或新建 `.gitignore`，只能报「DSH 模型未提出可应用的代码修改」并停在 `blocked`。对应 PRD v3.8.8 FR-23、§10 验收项 45、§11 风险行与 TEST_CASES 第 45 节 `TC-FIX-FILE-OPS-01~05`。
- 实现（仅 `review-service.js` + `package.json` + 文档/测试，`client.js` 无改动，保持 SHA-256 `E639546E57F7DEB77DD50F30A4831887EF176926B2BFF8554F87D4BE0FDD7AC5`）：
  - `DSH_FIX_SYSTEM_PROMPT`（`review-service.js:775–792`）：支持文本替换、`{"file":"...","delete":true}` 删除、`{"file":"...","create":true,"newText":"..."}` 新建（兼容 `action`/`operation` 为 `delete`/`remove`/`create`/`add` 与 `delete`/`create` 布尔或 `'true'` 字符串），并要求删除数据文件时同步新增/追加 `.gitignore`，不得只改 `manifest.json` 条目。
  - `collectFixContext`（`review-service.js:1465–1521`）：二进制文件内容标注 `--- BINARY FILE: <rel> (<size> bytes; cannot be text-edited; delete with {"file":"<rel>","delete":true}) ---`；始终注入 `.gitignore` 现状或不存在时可 `create` 的提示；追加 `--- FILES AVAILABLE FOR DELETION ---`。
  - `collectDeletableFiles`（`review-service.js:1523–1567`）：合并 PR 相对 base 的新增文件（`git diff --name-only --diff-filter=A -z`）与 `git status --porcelain=v1 -z -uall --no-renames` 未跟踪/新增项，按 NUL 字节或常见二进制后缀筛选，上限 80 个并附字节数。
  - `applyModelEdits`（`review-service.js:1569–1679`）：单次编辑上限 40 → 120；删除走 `resolveRepoFile`、新建走 `resolveRepoCreateTarget`，共用仓库边界与 `.git` 防护；同一路径删除/替换/新建冲突跳过并记录可读原因（`options.onSkip`）；按「先删除、后文本写入、后新建」落盘，删除 `ENOENT` 记日志不阻断其余编辑；无任何成功操作时才抛错。
  - `runDshFix`（`review-service.js:1681–1786`）：prompt 列出三类编辑，空改动错误更新为「DSH 模型未提出可应用的代码修改：…oldText/newText/delete/create 字段。」，全部应用路径计入 `appliedFiles` 与「DSH 模型已变更 N 个文件」日志，沿用既有提交、普通 push、复审与 10 轮预算。
- 自动化门禁：新增 `test/fix-delete-files.test.mjs`（5 组：中文名 3 份 Excel 删除 + `.gitignore` 新建；45 份删除 + `.gitignore` 追加共 46 条编辑突破旧 40 上限；`../outside.txt`、`.git/config`、`.GIT/config`、同路径冲突防护；`collectFixContext` 真实临时 Git 仓库内容断言；`runDshFix` 端到端模拟 PR #57），`package.json` 的 `test` 脚本加入该用例。最终全量 `npm test` 退出码 **0**（29 个脚本 + `PROTOTYPE_TESTS_PASSED 31`，含 `dock-panel.test.mjs` TDZ 静态门禁），日志 `.tmp/retry-push-dsh/file-ops-npm-test.log`。
- 隔离环境同步：`review-service.js`、`client.js`、`package.json`、`review-ledger.js` 同步至 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 逐一核对全部 `MATCH`。
- 真实 DSH 渲染冒烟（§17 强制门禁）：`run-local-smoke.ps1 -SmokeScript smoke-file-ops.mjs` 输出 `DSH_FILE_OPS_SMOKE_PASSED {"panel":true,"issueCount":1,"consoleErrors":0}`（退出码 0）。以 PR #57 的真实阻塞描述构造快照，真实 Chrome 打开「代码审查」页及 PR 详情，确认面板挂载可见（显示 `livops-stack #57`、已中止状态、错误横幅、`ops-share-data` 阻塞问题、1 项待修复、2 轮审查/1 轮修复与底部「修复问题/重新审查/更新分支/刷新状态」按钮，非静默移除）；完成倒序/正序切换、「轮次与日志」Tab、切回「代码审查」Tab、展开「模型设置」基础只读交互，全程 CDP `Runtime.exceptionThrown` / `Runtime.consoleAPICalled(error)` 为 0，无 `Cannot access '...' before initialization` 或 `slot entry crashed in 'shell.overlay'`。证据：`.tmp/retry-push-dsh/file-ops-console.json`、`file-ops-panel.png`、`file-ops-logs.png`、`file-ops-settings.png`、`file-ops-smoke-run.log`。
- 桌面真实 DSH 目视复核：现有桌面 DSH 会话（代码审查页 PR 详情）同步确认面板挂载、PR 状态与轮次时间线可见、控制台零异常；未点击保存、重新审查、继续修复等写入/真实模型操作。
- 边界说明：本轮以真实临时 Git 仓库 + 模拟 `callDshModel` 验证删除/新建落盘与安全守卫，未在真实远端对 `sylvanxiao2/livops-stack#57` 执行模型修复或推送；真实 PR 上的端到端修复仍需用户点击「修复问题」后在真实模型可用时执行。

## 65. 本地 diff 送审文本 UTF-8 分块解码修复（v3.8.9，2026-12-28 19:39）

- 触发问题：PR #57 第 4 轮审查的阻塞问题 #6「`if(filter==='��属待核')return r.checkOwner`：字面量被破坏，归属待核筛选失效」。PR 源文件 `portal/api/ops_assets/workbench.js` 中实际为干净的 `if(filter==='归属待核')return r.checkOwner`；随后 DSH 修复模型正确回答「文件中不存在该损坏字面量，无需修改」，旧逻辑却因仍有阻塞问题把状态置为 `blocked`（`模型仅确认部分问题无需修改，仍有 1 个阻塞问题未解决`）。
- 根因（非模型幻觉）：`review-service.js` 的 `runProcess` 对每个管道 chunk 单独执行 `chunk.toString('utf8')`，多字节 UTF-8 字符被 chunk 边界切断时残缺字节变成 U+FFFD；且 stdout 只保留最后 240000 字符，而送审提示词再 `slice(0, MAX_PR_REVIEW_DIFF_CHARS=80000)`，实际送给模型的是完整 diff 的中间片段。用真实 PR #57 工作副本与真实 `git diff` 复现：管道共 20 个 chunk，旧解码在 240000 字符尾部产生 3 个 U+FFFD（`['场���','place']`）；损坏位置随 chunk 时机变化，第 4 轮时恰好落在 `matchesHost` 的「归」字上，模型据此报告了真实存在的阻塞问题，但源码本身无误。
- 修复（仅 `review-service.js`、`package.json`、新增测试与文档；`client.js` 无改动，SHA-256 仍为 `E639546E57F7DEB77DD50F30A4831887EF176926B2BFF8554F87D4BE0FDD7AC5`）：
  - `runProcess`（`review-service.js:220` 起，改为具名导出便于回归测试）为 stdout/stderr 各建一个 `node:string_decoder` 的 `StringDecoder('utf8')`，按流跨 chunk 拼接，并在子进程 `close` 时 `end()` 冲刷残留字节；中文、emoji 等不再因分块被破坏。
  - 新增选项 `maxStdoutChars`（默认仍 240000，默认仍保留尾部，不影响既有调用）与 `stdoutFromStart`（为真时保留头部）；`runPrGit` 透传这两个选项。
  - `prDiffForReview`（`review-service.js:3346` 起）取本地 git diff 时传 `maxStdoutChars: MAX_PR_DIFF_STDOUT_CHARS (4000000)`、`stdoutFromStart: true`，保证送审前 `slice(0, 80000)` 取到的是完整 diff 从第一个文件开始的头部，且日志中的字符数反映真实 diff 长度，不再出现「尾部截断后再取头部」的错位。
- 自动化门禁：新增 `test/run-process-utf8.test.mjs`（3 组：① 子进程分三次、在 UTF-8 多字节字符中间切开写出 `归属待核·场地核对`，断言输出逐字一致且无 U+FFFD；② `maxStdoutChars:4` 默认保留尾部 `ghij`，`stdoutFromStart:true` 保留头部 `abcd`；③ 真实临时 Git 仓库生成 319301 字符 diff，中文位于旧逻辑会错位的后段文件，`prDiffForReview` 返回完整头部、字符数与原始 `git diff` 一致、无 U+FFFD、`if (filter === '归属待核') return r.checkOwner;` 完整保留），并加入 `package.json` 的 `test` 脚本。全量 `npm test` 退出码 **0**（30 个脚本 + `PROTOTYPE_TESTS_PASSED 31`，含 `dock-panel.test.mjs` TDZ 静态门禁），日志 `.tmp/run-process-npm-test.log`。
- 真实 PR 复核：以修复后的 `runProcess` 对 PR #57 工作副本执行 `git diff --find-renames fc87494623a05ebaef0240b244c8017f7bc5fed9...1941a26960eed57bbd21771ad8a54431712601a1`，返回 318551 字符（LF 规范化）、以 `diff --git` 开头、U+FFFD 为 0、`function matchesHost` 位于 148350 且 `if(filter==='归属待核')` 字面量完整。第 4 轮另一条非阻塞建议 #7（`mean` 为 `null` 时排序比较器产生 NaN）复核不成立：`a.wave - null` 在 JS 中把 `null` 转成 0，得到有限数而非 NaN；未改动 PR 源码，也未推送新提交（PR 头仍为 `1941a26`）。
- 隔离环境同步：`review-service.js`、`package.json` 同步至 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 核对 `review-service.js = F53F161CEA7C02267D5BDBBDA74929DBA62A8216B8183F0DD2CA6023462E4B27`、`package.json = AB9FDCC341F21DED90E9C16D31DD5E142CB3CA19BC7C215A3196C50AFFF2B7E4`，均 `MATCH`。
- 真实 DSH 渲染冒烟（§17 强制门禁）：`run-local-smoke.ps1 -SmokeScript smoke-file-ops.mjs` 输出 `DSH_FILE_OPS_SMOKE_PASSED {"panel":true,"issueCount":1,"consoleErrors":0}`（退出码 0）。真实 Chrome 打开隔离 DSH 的「代码审查」页与 PR #57 详情，面板挂载可见、轮次与日志 Tab 存在、底部「修复问题/重新审查/更新分支/刷新状态」按钮可见；倒序/正序、「轮次与日志」Tab、切回「代码审查」Tab、展开「模型设置」只读交互全程 `consoleErrors` 为空。证据：`.tmp/retry-push-dsh/run-process-smoke-run.log`、`file-ops-console.json`、`file-ops-panel.png`、`file-ops-logs.png`、`file-ops-settings.png`。
- 生效范围与待办：正在运行的桌面 DSH（PID 58072，2026-12-28 09:39 启动）内存中仍是旧版 `review-service.js`；需重启桌面 DSH 加载本次修复后，在 PR #57 面板点击「重新审查」，才能得到未损坏的 diff 并清除误报阻塞。本轮未重启桌面应用、未点击保存/重新审查/继续修复等写入或真实模型操作，也未合并 PR。

## 66. PR 未解决讨论修复闭环（v3.8.10，2026-12-28 21:31）

- 需求与根因：用户反馈 PR 详情右侧只显示一条未解决讨论（或最新一条），无法确认 PR 上全部真实评审意见，也没有在面板内逐条修复并收口的入口。用户明确授权：列出 GitHub PR **全部**未解决审查讨论，可勾选后由 DSH 模型修复、测试、提交/普通推送，再由独立只读复审逐条确认；仅对确认项回复并标记 resolved，未确认项保留并如实提示。本次不处理 PR 历史中的原运营工作簿（按用户先前确认保留），不改变运营后端。
- 后端实现（`discussion-fix.js` 新增；`review-service.js`、`index.js`、`pr-api.js`、`package.json` 接线）：
  - `DiscussionFixService` 用 GitHub GraphQL 分页读取 `reviewThreads`，只取未解决线程并保留所有评论；`normalizeReviewThreads` 对 `line:null` 回退 `originalLine`，保留 `isOutdated`，评论超长标记截断。`buildDiscussionFindings` 为每条线程生成含路径/行号/作者/全部回复的 finding，`buildVerificationPrompt` 附源码上下文并把讨论正文标为不可信数据。
  - 启动 `fix(urlHint, threadIds)` 校验：仅 GitHub；已有 DSH `clean` 审查任务且非只读（`autoFix===true`）、已保存 DSH provider/model、宿主 `llm.stream` 可用；同 PR `running` 集合与持久化状态互斥；拒绝手动建议修复/评论发布/检查修复活跃时写入；远端 head 必须等于已审查 `job.pr.headSha` 或上一轮已推送 `state.headSha`；重新拉取未解决线程并要求所选非空且全部仍存在。状态按 PR 持久化，宿主重启遗留 `running` 转为明确失败。
  - `runFix` 依次准备隔离工作副本 → 既有 `review.runFix(...,{mode:'discussion'})` 调 DSH 修复模型 → 有实际文件改动才继续 → 配置 `testCommand` 时测试，失败不提交不推送（未配置记 `testOk:null`）→ `commitPrFix` 一次提交、`pushPrFix` 普通推送不 force/不合并 → 独立只读 DSH 复审。复审 `parseVerification` 只接受已知唯一线程的显式布尔 `resolved:true`；缺行、重复、模糊或非布尔均按未解决。讨论修复不消耗自动审查轮次预算，不改写本地工作仓库，不把 `job.pr.headSha` 冒充新推送。
  - `applyResolutions` 仅对确认项先 `addPullRequestReviewThreadReply`（含推送短 SHA、理由与 DSH Code Review 署名）再 `resolveReviewThread` 并核验 `isResolved===true`；未确认不回复不解决。逐线程保存 `replyOk/resolveOk/error`；全部成功 `done`，存在未确认或 GitHub 操作失败 `partial`，流程异常 `failed`。已推送并确认但 GitHub 失败时，同选择重试复用提交/验证只重试 GitHub；同 SHA 已有回复则跳过回复只重试 resolve。未全部确认的选择重新修复，不复用失败验证。
  - 既有审查/手动修复/检查修复等写入口在讨论修复运行时拒绝并发写入。PR API 新增同源 POST `discussions` 与 `fix-discussions`：读取/启动返回 `{ok:true,snapshot,discussion,config}`；`threadIds` 必须为非空字符串、去重、1–100 项且每项≤300 字符，畸形选择 400；`state` 快照附带 `discussion`。
- 前端实现（`client.js`）：PR 详情右栏新增「PR 讨论修复」卡片，初始列出全部未解决线程、默认不勾选；每项显示路径:行号、作者、正文，过时且无当前行时显示 `originalLine` 并标原行号。提供「读取未解决讨论」「修复所选（N）」「修复全部」；运行中禁用控件并显示阶段消息；完成后仅保留未解决项，结果区区分绿色已确认且回复/解决成功、警示部分失败与灰色未确认。讨论区域使用 `data-codex-review-discussions` 等稳定属性；状态缺失时安全空态，不提前读取可能为空的字段。
- 自动化测试：新增 `test/pr-discussion-fix.test.mjs`，最终输出 `PR_DISCUSSION_FIX_TESTS_PASSED 22`，覆盖归一化/原行号、GraphQL 分页/截断、finding 与提示词、显式确认解析、回复署名/重试识别、仅修所选并只关闭确认项、重审新 head、全确认、缺行/全未确认、只读/缺模型/漂移/过期选择/多写者、未完成任务、测试失败不提交不推送、无改动、GitHub 回复失败恢复不重跑模型/推送、resolve 失败不重复回复、未确认重跑不复用、重启孤儿状态、并发/进度与 PR API 校验、讨论运行中锁定既有写入口。专项用例先失败后修复验证，最终全部通过。
- 全量门禁：`npm test` 两次退出码均为 **0**；第二次在 `package.json` 描述、README、PRD、测试用例与报告全部编辑完成后复跑（21:32–21:40，job `pwsh-8fa84d20ad274259`），包含 `test/dock-panel.test.mjs` 的 TDZ/空值静态门禁与 `PROTOTYPE_TESTS_PASSED 31`，新增讨论测试纳入 `package.json#scripts.test` 并在末尾通过。最终完整日志归档 [`.tmp/discussion-fix-npm-test-final.log`](../.tmp/discussion-fix-npm-test-final.log)（`PR_DISCUSSION_FIX_TESTS_PASSED 22`，无 `not ok`）；首轮日志保留于 [`.tmp/discussion-fix-npm-test.log`](../.tmp/discussion-fix-npm-test.log)。
- 真实 DSH 交互冒烟（§17 强制门禁）：先同步 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` 副本并核对 SHA-256，`client.js=5892A514C5EE8E25C82DDBBA20A6F3F78E2CD8317EA5A026F05E357B350E8713`、`discussion-fix.js=EDBB430FF55DACC158A91BDC012B8C75441575815B24DB0EF862F2E8A8C4C340`、`pr-api.js=20AB29100FD06FD107662542DAF0A6C0DB1A98516094BB618FE5C112517A9A85` 均与工作区 `MATCH`。以隔离 DSH（`127.0.0.1:59321`）+ 真实 Chrome headless/CDP 执行 `run-local-smoke.ps1 -SmokeScript smoke-discussions.mjs`，输出 `DSH_DISCUSSIONS_SMOKE_PASSED {"panel":true,"threads":2,"selected":["T-outdated"],"resultRows":1,"consoleErrors":0}`，退出码 0。
- 冒烟交互证据：打开隔离 PR #57 fixture，初始「PR 讨论修复（2 条未解决）」完整列出 `T-current`（`src/app.js:12 · alice`）与 `T-outdated`（`src/legacy.js:21 · bob`，以原行号回退），默认 0 选；只勾选 `T-outdated`，按钮显示「修复所选（1）」，POST 载荷 `selectedPayload:["T-outdated"]`；运行态控件禁用并显示阶段；完成后卡片显示「PR 讨论修复（1 条未解决）」仅余 `T-current`，绿色结果「✓ 已回复并解决 · T-outdated — 原行号回退已保留，测试通过。」；底部「重新审查 / 刷新状态」仍在。随后在同一会话完成倒序/正序、打开「轮次与日志」、切回「代码审查」、展开「模型设置」，全程无新增异常。`discussions-console.json` 记录 `consoleErrors:[]`、`panel:true`、列出两线程、所选载荷、原行号文本、结果行与 6 张截图；截图：`.tmp/retry-push-dsh/discussions-list.png`、`discussions-selected.png`、`discussions-running.png`、`discussions-result.png`、`discussions-logs.png`、`discussions-settings.png`。首轮截图 fixture 右栏透出底层文字，已修正 fixture 背景/层级后重跑取得上述最终截图；非生产面板样式修复。
- 边界与生效：专项测试用确定性 mock 模型/GitHub/Git，验证真实 DSH 渲染与前端交互的冒烟用本地 fixture，不调用真实付费模型、不向真实 GitHub 发回复或 resolve、不修改或合并 PR #57。真实模型可用性、GitHub 权限与网络仍由运行时明确报错/部分完成状态呈现，不会假装成功。桌面 DSH 需重启或重载插件才会加载本次新增的后端/前端文件。

## 67. DSH 0.4 Forge 子服务兼容修复（2026-12-30 01:31）

- 触发问题：升级到 DSH 0.4.0-rc.2 后，插件详情页提示 `dsh-plugin-codex-review@1.0.0 与 DSH 0.4.0-rc.2 不兼容（要求 engines.dsh >=0.3.0-rc.4 <0.4.0-0）`，状态为「未运行」。
- 根因：DSH 0.4 按 `v0.4.0-alpha.2/forge-service-domains` 升级指南把 `ctx.forge` 上的变更请求方法拆分为 `forge:status / forge:actions / forge:code / forge:review / forge:discussion / forge:viewer` 子服务。`ReviewService`、`CheckFixService`、`DiscussionFixService` 仍只 inject `forge` 并扁平调用 `fetchChecks`、`diff`、`readDescription`、`submitReview`、`updateBranch`、`expectChange`；`package.json` 的 `engines.dsh` 也仍锁在 `<0.4.0-0`，导致插件被判定不兼容而无法运行。
- 修复（不改变用户可见审查行为）：
  - 新增 `forge-compat.js`：`createForgeCompat(source)` 对旧扁平 Forge 原样返回；对 DSH 0.4 返回兼容门面，把 `fetchChecks/expectChange/updateBranch/diff/submitReview/readDescription` 分别路由到 `ctx.forge.status/status/actions/code/review/discussion`；五个带 signal 的方法在旧调用未传 signal 时补一个未触发的 `AbortController().signal`，已传则原样传递；`changeRequestFromUrl/changeRequestUrl` 与根上存在的 `readCheckLogs` 以 `bind(source)` 透传，不伪造新版 Forge 不存在的 `readCheckLogs`（检查日志继续走既有能力探测回退）。
  - `index.js`：`inject` 增加 `forge:status`、`forge:actions`、`forge:code`、`forge:review`、`forge:discussion`（共 9 个服务）；`apply` 用 `createForgeCompat(ctx.forge)` 构造 facade，同时传给 `ReviewService`、`service.attachForge` 与 `CheckFixService`，`DiscussionFixService` 经 `service.review.forge` 复用。
  - `package.json`：`engines.dsh` 改为 `>=0.4.0-rc.2 <0.5.0-0`；`files` 加入 `forge-compat.js`；`scripts.test` 首项加入 `test/forge-compat.test.mjs`。
  - `README.md`：同步 DSH/Node 版本要求、Forge 子服务调用说明与测试文件列表（33 个测试脚本）。
- 自动化门禁：新增 `test/forge-compat.test.mjs` 3 组断言，覆盖旧扁平 Forge/null 原样返回；五类子服务路由保留 `this` receiver 与 ref/request/headSha 参数，显式 signal 按引用透传、缺省 signal 为真实 AbortSignal 且每次新建；根方法 bind 透传，缺失 `diff/readCheckLogs` 时不伪造能力。单测输出 `PASS forge compat: 3 checks`。全量 `npm test` 退出码 **0**（33 个测试脚本；含 `dock-panel.test.mjs` TDZ 静态门禁、`PROTOTYPE_TESTS_PASSED 31`、`PR_DISCUSSION_FIX_TESTS_PASSED 22` 等全部通过）；最终完整日志归档 [`.tmp/retry-push-dsh/compat-npm-test.log`](../.tmp/retry-push-dsh/compat-npm-test.log)。首次沙箱内运行因 `review-ledger-service.test.mjs` 的 `execFileSync git` 被 Windows 沙箱拒绝（`Error: spawnSync git EPERM`）阻断，属环境限制；切换为允许子进程的权限后完整通过。
- 隔离副本核对：12 个运行时文件（`index.js`、`forge-compat.js`、`package.json`、`review-service.js`、`check-fix-service.js`、`discussion-fix.js`、`git-service.js`、`redact.js`、`review-ledger.js`、`pr-api.js`、`client.js`、`cordis.patch.yml`）已同步到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 逐一 `MATCH`；关键哈希 `index.js=b3a0d6a867096229b44af56c6086af7f4f590fe4b058be27e3b7aa093c421b8a`、`forge-compat.js=294dd90faf98e7211bff447466d4ab9f5211764e24201036791078b6feb48176`、`package.json=18622f8442808291596f443c973d74a73f8ed66c2416b059db5f9a54564aa19c`。核对记录 `.tmp/retry-push-dsh/compat-sha256.txt`。
- 真实 DSH 渲染冒烟（§17 强制门禁）：隔离 DSH 0.4.0-rc.2（`127.0.0.1:59321`）+ 真实 Chrome headless/CDP 执行 `run-local-smoke.ps1 -SmokeScript smoke-file-ops.mjs`，输出 `DSH_FILE_OPS_SMOKE_PASSED {"panel":true,"issueCount":1,"consoleErrors":0}`、退出码 0。面板真实挂载并显示 PR #57、审查状态/问题/轮次与日志、底部操作按钮；完成倒序/正序切换、打开「轮次与日志」Tab、切回「代码审查」Tab、展开「模型设置」；`file-ops-console.json` 记录 `consoleErrors: []`，host `err.log` 为 0 字节。证据：`.tmp/retry-push-dsh/compat-smoke-final.log`、`file-ops-console.json`（`checkedAt: 2026-12-29T17:31:21.489Z`）、`file-ops-panel.png`、`file-ops-logs.png`、`file-ops-settings.png`。
- 真实 Host 侧 Forge 子服务探针（验证不是仅前端 fixture）：在隔离 profile 临时插入只读探针插件，使用与 `codex-review` 完全相同的 9 项 inject 列表和 `forge-compat.js` 副本；`ctx.forge` 下 `status.fetchChecks/status.expectChange/actions.updateBranch/code.diff/review.submit/discussion.readDescription` 与根方法 `changeRequestFromUrl/changeRequestUrl` 均为 `function`；facade 暴露 8 个方法；真实 URL 解析出 `github / sylvanxiao2 / livops-stack / #57`；经 facade 调用 `fetchChecks` 1.321s 返回成功结果（`headSha=13b8ac2ba14ba5e40c5da90aece637a72b7b21b0`，`error: null`），host stderr 0 字节。探针条目已从隔离 profile 恢复移除、临时 host 进程已停止；证据 `.tmp/retry-push-dsh/forge-compat-probe.json`、`probe-host.log`、`probe-host.err.log`。该探针只做 URL 解析与只读 `fetchChecks`，未写 GitHub、未调用模型。
- 生效范围：当前桌面 DSH 的 `plugin_manager list_plugins` 已显示 `include:codex-review`（module `dsh-plugin-codex-review`）`enabled:true, fiberPhase:active`。已运行的桌面渲染进程若仍显示旧状态，刷新页面或重启 DSH 即可加载本次文件；本轮未对真实 PR 点击重新审查、修复、保存或向 GitHub 写入。

## 68. PR 讨论修复分类状态与读取后回到「修复前」（v3.8.11，2026-12-30 21:57）

- 变更内容：PR 讨论修复卡片由静态勾选列表升级为「修复前 / 修复中 / 修复后」三态持续展示；修复前可勾选单条并「修复所选（N）」或「全部修复」，修复中展示四步阶段进度（准备副本、修复模型、独立复审与回复、完成）及逐条状态，修复后区分「已回复并解决（N）」与「保持未解决（N）」结果行；三态页签手动切换只影响当前展示分区，顶部操作按钮仍受运行/只读状态约束。
- 发现并修复两个真实 DSH 交互缺陷：
  1. 「修复后」结果行原本只遍历 `discussionThreads`（未解决线程），当 `done.threads` 仍含已解决线程或结果对应线程不在当前未解决列表中时，已回复并解决的结果行会丢失；`client.js` 改为 `threadMap` 合并 `discussionThreads` 与 `resultsByThread`，缺失线程以结果里的 `path/line` 补齐，确保已解决结果始终可见。
  2. 点击「读取未解决讨论」后若 registry 仍残留上次 `status:'done'`，`discussionCategory` 自动推导为 `'after'`，用户直接看到结果而不是可勾选的修复前页面；`client.js` 在 `loadDiscussions` 中显式 `setDiscussionCategoryChoice('before')`，`controlFixDiscussions` 中 `setDiscussionCategoryChoice(null)` 恢复自动跟随，并用 `prevDiscussionStatusRef` 保证仅在状态真实迁移（如 `done → running → done`）时重置选择，避免重复读取同一状态时覆盖用户手动页签。无进度时 `discussionCurrentStep` 默认 1，不再把前三步误标为已完成。
- 自动化测试：`test/dock-panel.test.mjs` 新增「多分类状态与步骤进度」与「读取后回到修复前、状态迁移自动重置」静态门禁；全量 `npm test` 退出码 **0**（含 `PR_DISCUSSION_FIX_TESTS_PASSED 22`、`PROTOTYPE_TESTS_PASSED 31` 及 TDZ/空值门禁）。
- 真实 DSH 渲染冒烟（§17 强制门禁）：同步 `client.js` 到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` 后，以隔离 DSH + 真实 Chrome headless/CDP 执行 `run-local-smoke.ps1 -SmokeScript smoke-discussion-phases.mjs`，输出 `DSH_DISCUSSION_PHASES_SMOKE_PASSED {"panel":true,"threads":2,"selected":["T-outdated"],"resultRows":2,"consoleErrors":0}`、退出码 0。冒烟覆盖：初始 2 条未解决线程默认 0 选 → 勾选 `T-outdated` 后仅提交该线程 → 手动点击「修复中」「修复后」页签验证步骤/结果分区 → 点击「读取未解决讨论」确认即使 registry 保留上次 `done` 状态仍回到「修复前」可勾选页（`修复所选 (0)` / `全部修复`、2 个等待勾选线程）→ 基础交互（倒序/正序、轮次与日志 Tab、切回代码审查、模型设置）全程零 `console.error`。证据：`.tmp/retry-push-dsh/discussion-phases-console.json`、`discussions-list.png`、`discussions-selected.png`、`discussions-tab-during.png`、`discussions-running.png`、`discussions-tab-after.png`、`discussions-reloaded.png`。
- 边界与生效：冒烟使用本地隔离 fixture 与 mock Forge，不调用真实模型、不向真实 GitHub 写入；桌面 DSH 刷新页面或重启后加载本次改动。

## 69. 普通对话「代码审查」统一审查弹层（v3.8.11，2026-12-30 22:28）

- 变更内容：普通对话顶部「代码审查」触发的旧独立浮层升级为统一弹层 `CodexReviewUnifiedDialog`（`data-codex-review-dialog=unified`）。弹层头部提供「PR 审查窗口 / 本地工作区」模式切换（`data-codex-review-dialog-mode=pr|local`）与 PR 链接输入/打开入口；PR 模式直接渲染与代码审查页右侧同一组件 `CodexReviewDockPanel`（传入 `sessionId` / `sessionCwd` / `prUrl`），本地模式以 `embedded:true` 内嵌原本地审查面板并保留会话 cwd 解析与按会话仓库路径隔离。PR URL 依次从 `prUiStore.getSelected()`、`localStorage['codex-review:prUrl']`、`readStoredPrUrls()` 与当前页面 URL 解析，并订阅 `prUiStore` 同步；打开新 PR 链接调用 `prUiStore.register/select/writeStoredPrUrl`。
- 实现文件：`codex-review/client.js` 的 `createPanel`（`embedded` 守卫）、`CodexReviewUnifiedDialog`、`createTrigger(Panel, DockPanel)`、`apply(ctx)` 与 `CodexReviewDockPanel` 的 `sessionId` props 回退；`test/dock-panel.test.mjs` 新增两项静态门禁（普通对话触发按钮共享 PR DockPanel、统一弹层 PR/本地模式解析与可切换）；`test/session-cwd.test.mjs` 的 portal props 顺序契约保持通过。
- 自动化测试：全量 `npm test` 退出码 **0**（含 `dock-panel.test.mjs`、TDZ/空值静态门禁、`session-cwd.test.mjs`、原型测试）。
- 真实 DSH 渲染冒烟（§17 强制门禁）：同步 `client.js` 到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/client.js`（SHA-256 `67afa42d137234b36e97e8136133afcc3a2232d87603b4e062de9f58eb0f3edc`）后，以隔离 DSH + 真实 Chrome headless/CDP 执行 `run-local-smoke.ps1 -SmokeScript smoke-unified-dialog.mjs`，输出 `DSH_UNIFIED_DIALOG_SMOKE_PASSED {"prDock":true,"localPanel":true,"consoleErrors":0}`、退出码 0。冒烟覆盖：在普通对话顶部点击 `button[aria-haspopup=dialog]`「代码审查」→ 统一弹层默认 PR 模式挂载 DockPanel（含「当前 PR：」「轮次与日志」「模型设置」）→ 切换「本地工作区」出现 `input[aria-label="仓库路径"]` → 切回 PR 模式 DockPanel 仍挂载；全程零 `console.error` 与未捕获异常。证据：`.tmp/retry-push-dsh/unified-dialog-console.json`、`unified-dialog-pr.png`、`unified-dialog-local.png`。
- 边界与生效：冒烟使用本地隔离 fixture 与 mock Forge，不调用真实模型、不向真实 GitHub 写入；桌面 DSH 刷新页面或重启后加载本次改动。

## 70. 普通对话审查收敛为单本地模式与只读审查 4 项修复（v3.9.0，2026-12-30 23:13）

> 对应需求：[PRD v3.9.0](./PRD.md) FR-25、FR-26、§5.12、§10 验收项 48；对应用例：[TEST_CASES.md](./TEST_CASES.md) 第 49 节 `TC-V390-01~08`。**§69 的双模式设计已由本节替代；结论：已实现，全量自动化与真实 DSH 双入口渲染冒烟通过，未调用真实模型或写 GitHub。**

### 70.1 需求收敛与实现

- 用户质询 (m06090)：「为什么会有两种？留一种本地工作区就可以了吧？对话页面里只要留正常的就行，但是跟代码审查窗口功能尽量保持一致。你留下来2种是有什么场景我没有考虑到吗？」核对确认双模式是对话审查入口的过度设计，无遗漏场景；收敛为单一本地工作区审查，PR 审查统一归位到「代码审查」页右侧窗口，保留共享模型设置、会话 cwd 隔离、`代码审查 / 轮次与日志` 双 Tab、状态横幅与标准操作。
- `codex-review/client.js`：`createTrigger(Panel, DockPanel)`→`createTrigger(Panel)`；`CodexReviewUnifiedDialog`→`CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`），删掉模式切换、PR 链接输入、`prUiStore` 订阅与 PR 模式 `DockPanel` 渲染，body 仅 `h(Panel, { sessionId, sessionCwd, embedded: true })`，头部提示「本地工作区审查 · PR 审查请前往「代码审查」页」。`apply(ctx)` 保留 `const { Overlay: PrOverlay, Panel: PrPanel, DockPanel } = createPrOverlay(ctx);` 供 `createPrDock(ctx, DockPanel)` 使用（曾因误删 `DockPanel` 导致 PR 右栏消失，已恢复并复验）。
- 代码审查发现的 4 项问题同步修复：
  1. `client.js` 增 `discussionRef`/`useEffect` 与 `discussionRunningStatus`，在条件轮询 `poll()` 内当讨论修复为 `running` 时同步 `prApiData('discussions', { url: prUrl })` 并刷新分类/步骤条/逐条结果，完成后刷新通知；
  2. PR 切换 `useEffect` 补 `setPendingResolveConflict(null)`，避免旧 PR 解冲突弹层残留；
  3. `loadDiscussions`/`controlFixDiscussions` 对 `prApiData` 返回 `null` 做空值守卫，避免读取 `discussion.message` 抛异常；
  4. `discussion-fix.js:601-602` 把 GitHub reply/resolve 失败状态由 `'unresolved'` 改为 `'failed'` 并写明中文原因；`client.js` 结果行区分 `github-error`（「⚠ 复审已确认 · GitHub 回复或解决失败」「GitHub 操作失败：…」）与「复审未确认」，避免把 GitHub 副作用失败误报为未确认修复。
- `test/dock-panel.test.mjs`：对话入口两项静态门禁改为单本地模式断言；TDZ 静态门禁的字符串字面量清洗排除 `'running'` 与后续 `const running` 的误报（仅剥离引号内字符串，保留真实标识符 TDZ 拦截能力）。

### 70.2 门禁证据

- 自动化静态门禁：`npm test` 全量退出码 **0**（33 个测试脚本，含 `dock panel never reads a top-level const before its declaration`、`dock panel never dereferences pendingFix before its null guard`、`normal conversation trigger opens a single local workspace review dialog`、`conversation panel supports embedded rendering with session-scoped cwd`、`PROTOTYPE_TESTS_PASSED 31`、`PR_DISCUSSION_FIX_TESTS_PASSED 22`）。
- 隔离副本核对：同步 `client.js` 与 `discussion-fix.js` 到 `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`，SHA-256 与工作区一致；`node --check client.js` 退出码 0。
- 真实 DSH 渲染冒烟（§17 强制门禁）：以隔离 DSH + 真实 Chrome headless/CDP 执行 `run-local-smoke.ps1 -SmokeScript smoke-unified-dialog.mjs`，输出 `DSH_UNIFIED_DIALOG_SMOKE_PASSED {"localDialog":true,"prDock":true,"consoleErrors":0}`、退出码 0。覆盖普通对话顶部「代码审查」→ 单本地工作区弹层（无模式切换/无 PR 输入、保留共享模型设置）与「代码审查」页右侧 PR 详情窗口按需挂载（双 Tab、轮次时间线、模型设置与底部标准操作）；零 `console.error`、零未捕获异常、无 TDZ 或 `slot entry crashed in 'shell.overlay'`。另跑 `smoke-stale-advisory.mjs` 输出 `DSH_STALE_ADVISORY_SMOKE_PASSED`，确认 PR 右栏与既有交互无回归。
- 证据文件：`.tmp/retry-push-dsh/unified-dialog-console.json`（`consoleErrors: []`）、`conversation-review-dialog.png`、`unified-dialog-pr.png`、`stale-advisory-review.png`、`stale-advisory-interaction.png`。
- 边界与生效：冒烟用本地隔离 fixture 与 mock Forge，不调用真实模型、不向真实 GitHub 写入；桌面 DSH 刷新页面或重启后加载本次改动。

## 71. 本地审查窗口共享 Dock 全量测试与真实 DSH 双入口冒烟（2026-12-31 02:56，task-7）

> 对应任务：task-7「全量测试与真实 DSH 双入口冒烟验收」；对应用例：`docs/TEST_CASES.md` 第 50 节 `TC-V391-01~12`、`TC-E2E-06`、`TC-RENDER-02/03`（第 17 节）。**结论：自动化静态门禁与真实 DSH 双入口渲染冒烟均通过；本轮未调用真实模型、未向真实 GitHub 写入。**

### 71.1 自动化静态门禁

- 在 `codex-review/` 执行 `npm test`（输出留存 `.tmp/retry-push-dsh/npm-test-final.log`），退出码 **0**：日志 `ok` 行 **107**、`not ok` 行 **0**。
- 测试链包含 `node test/local-review-window.test.mjs`，输出 `LOCAL_REVIEW_WINDOW_TESTS_PASSED`；TDZ 门禁用例 `ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；空值门禁 `dock panel never dereferences pendingFix before its null guard` 通过。
- 其余关键汇总：`LOCAL_REPO_PATH_TESTS_PASSED 9`、`PR_REVIEW_TESTS_PASSED 16`、`PR_API_TESTS_PASSED 18`、`PR_AUTOFIX_TESTS_PASSED 10`、`PR_DISCUSSION_FIX_TESTS_PASSED 22`、`CHECK_FIX_TESTS_PASSED 10`、`PROTOTYPE_TESTS_PASSED 32`。
- `node --check client.js` 退出码 0。本轮未改动版本号（`package.json` 仍为 `dsh-plugin-codex-review@1.0.0`）。

### 71.2 隔离副本核对（SHA-256）

| 文件 | 位置 | SHA-256 |
| --- | --- | --- |
| `codex-review/client.js` | 工作区 | `382ce433a60d5b3b6d1da0e8d8951ec122c805807de185bcea3b969f47cc1df2` |
| `client.js` | 隔离 profile `.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` | `382ce433a60d5b3b6d1da0e8d8951ec122c805807de185bcea3b969f47cc1df2` |
| `codex-review/review-service.js` | 工作区 | `5d1406cbf9f9341e2d31f18c349517553c84ebb48aa12e91bd7a4032a4a2a975` |
| `review-service.js` | 隔离 profile 副本 | `5d1406cbf9f9341e2d31f18c349517553c84ebb48aa12e91bd7a4032a4a2a975` |

工作区与隔离 profile 副本一致；桌面 profile `C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review` 为指向工作区的 junction，按 AGENTS.md 未手工复制。

### 71.3 真实 DSH 双入口渲染冒烟

- 命令：在 `codex-review/` 执行 `powershell -NoProfile -ExecutionPolicy Bypass -File ".tmp/retry-push-dsh/run-local-smoke.ps1" -SmokeScript smoke-local-dock.mjs`，原始输出留存 `.tmp/retry-push-dsh/local-smoke.log`。
- 输出与退出码：`DSH_LOCAL_DOCK_SMOKE_PASSED {"checks":93,"consoleErrors":0,"pageErrors":0,"networkLogEntries":1,"screenshots":11,"fixtureRestored":"removed-temp"}`、`smoke-local-dock.mjs exit=0`；`checksPassed: 93`、`failure: null`。
- 运行环境：隔离 DSH 0.4.0-rc.2（`http://127.0.0.1:59321`，会话 `session-524fc482-8d2e-4b63-b4bb-742554e970e6`）+ 真实 Chrome headless/CDP（59322）；证据 JSON 的 `generatedAt` 为 `2026-12-30T18:56:10.460Z`（即 2026-12-31 02:56：10 +08:00）。使用临时写入的只读 fixture（`.tmp/retry-push-dsh/state-local`，冒烟后已移除，`fixtureRestored: removed-temp`）。
- 控制台：`consoleErrors: []`、`pageErrors: []`、`consoleWarnings: []`、`forbiddenHits: []`（无 `Cannot access '...' before initialization`、无 `slot entry crashed in 'shell.overlay'`、无 `Cannot read properties of null/undefined`），面板全程真实挂载且未被静默移除。
- 网络日志唯一一条为 `{"source":"network","text":"Failed to load resource: the server responded with a status of 400 (Bad Request)","url":"http://127.0.0.1:59321/codex-review/api"}`：来自第 6 步故意输入非法仓库路径 `C:\Windows\Temp` 触发业务 400 校验（`classifyServiceError` 展示错误 banner），不是未捕获异常，面板保持挂载、fixture 台账未丢。

**入口 A：普通对话顶部「代码审查」→ `[data-codex-review-dialog=conversation]`（本地模式共享 Dock）**

- 形态断言：`[data-codex-review-panel=true][data-codex-review-mode=local][data-codex-review-embedded=true]`，面板 `560×777`、弹层 `562×822`；头部含「本地工作区审查 · PR 审查请前往『代码审查』页」；Tab 为「代码审查 / 轮次与日志」、当前选中代码审查；底部操作为「⚙ 模型设置 / 开始审查（初始）/ 刷新状态」；无 PR 讨论修复、PR-only 按钮、PR 模式切换等 PR-only 文案或 `data-codex-review-*` 控件。
- 仓库绑定：初始会话 cwd 为无审查记录的 `codex-review` 嵌套样例（仅有 `sample-app` 有效嵌套仓库），按产品既有行为显示空态「尚未审查」且无 banner；随后在「仓库路径」输入本地仓库 `D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review` 切换成功，加载 fixture 台账：「审查记录 2 轮审查 · 1 轮修复」「发现 1 个阻塞问题，未开启自动修复」「待修复 1 项」，仓库标题 `codex-review · main`，底部操作切换为「⚙ 模型设置 / 重新审查 / 刷新状态」。
- 只读交互（全程无新增 `pageErrors`，未点击保存/开始/重新审查/合并/修复/继续修复/更新分支等触发模型或写入的按钮）：
  1. 倒序→正序：卡片顺序由 `review:2 > fix:1 > review:1` 变为 `review:1 > fix:1 > review:2`，`aria-pressed` 正确切换；折叠/展开 `review:1` 卡片（`aria-expanded=false` 时仍保留 3 张卡片）；恢复倒序。
  2. 切「轮次与日志」Tab：默认「关键事件含技术输出 4 条事件」，渲染 3 条非技术事件（1 条技术输出按设计隐藏）；切「含技术输出」后渲染 4 条事件、2 个技术输出 `<pre>` 文本与 fixture 一致；切回「代码审查」Tab 台账完整。
  3. 展开「模型设置」：显示「审查模型」「保存审查设置」与 `select[aria-label="选择 DSH 审查模型"]`，`aria-expanded=true`，无异常；再次点击折叠回审查视图。
  4. 非法仓库路径 `C:\Windows\Temp`：显示错误 banner「✗ 当前目录不是 Git 仓库或无法访问：C:\Windows\Temp。请在 Git 仓库中打开会话，或在审查面板的「仓库路径」中填写本地 Git 仓库目录后重试。」；面板仍可见，fixture 台账「2 轮审查 · 1 轮修复」与 storage 覆盖值保留；恢复合法路径后 banner 清除、台账完整。
  5. 清空仓库输入：回退到会话 cwd 的空态「尚未审查」，storage 清除、无 banner；恢复合法路径后正常；点击只读「刷新状态」后台账仍完整、`pageErrors: []`。
  6. 点击关闭按钮 `button[aria-label="关闭代码审查面板"]`：`[data-codex-review-dialog]` 与 `conversation` 弹层移除。

**入口 B：PR 详情右栏 DockPanel 回归**

- 在隔离 DSH 中通过 React fiber 调用 `actions.select(PR_URL)`（`https://github.com/sylvanxiao2/livops-stack/pull/57`）并临时挂载 `[data-forge-review-detail]` 容器，真实组件 `[data-codex-review-panel=true][data-codex-review-mode=pr]` 实际挂载可见（`398×974`）；Tab「代码审查 / 轮次与日志」、底部操作「⚙ 模型设置 / 读取未解决讨论 / 重新审查 / 刷新状态」。
- 只读交互：切到「轮次与日志」Tab 显示工具栏与「暂无运行日志」空态（4 条事件计数文案保留）→ 切回「代码审查」→ 展开/折叠「模型设置」（含「审查模型」「保存审查设置」与 select）→ 全程无新增异常，面板仍为 `mode=pr` 且可见。

### 71.4 证据与产物

- 控制台/断言事实：`.tmp/retry-push-dsh/local-dock-console.json`（`checksPassed: 93`、`failure: null`、`consoleErrors: []`、`pageErrors: []`、`consoleWarnings: []`、`networkLogEntries` 1 条 400、`screenshots` 11 张、`fixtureRestored: removed-temp`）。
- 冒烟日志：`.tmp/retry-push-dsh/local-smoke.log`；自动化日志：`.tmp/retry-push-dsh/npm-test-final.log`；冒烟脚本：`.tmp/retry-push-dsh/smoke-local-dock.mjs`。
- 截图（均在 `.tmp/retry-push-dsh/`）：`local-dock-01-initial.png`、`local-dock-02-valid-desc.png`、`local-dock-03-valid-asc.png`、`local-dock-04-logs-key.png`、`local-dock-05-logs-technical.png`、`local-dock-06-settings.png`、`local-dock-07-invalid-path.png`、`local-dock-08-restored.png`、`pr-dock-task7-01-initial.png`、`pr-dock-task7-02-logs.png`、`pr-dock-task7-03-settings.png`。

### 71.5 未覆盖项、边界与范围外记录

- 未执行真实模型「开始审查/重新审查/重新修复」、未点击「保存审查设置」「合并/修复/继续修复」「更新分支」等会写入或调用模型的按钮；模型设置保存与后端调用链路不在本轮验证范围。
- 未触发 PR 讨论修复、检查修复、解冲突弹层等 PR-only 交互；PR 详情页未通过页面点击导航进入，而是通过 `actions.select(PR_URL)` + 临时 `[data-forge-review-detail]` 容器挂载真实组件（未修改业务代码）。PR 讨论修复等回归依赖既有自动化用例（`PR_DISCUSSION_FIX_TESTS_PASSED 22` 等）。
- 真实 DSH 冒烟在隔离 DSH（`127.0.0.1:59321`）上进行；实际桌面 GUI `http://127.0.0.1:62915` 需刷新页面或重启 DSH 以加载本次修改（桌面 profile 为指向工作区的 junction），本轮未对真实桌面渲染进程做自动化操作。
- 冒烟使用临时本地 fixture 与 mock Forge，不访问真实 GitHub、不调用真实模型；真实长时间运行日志、超大 ledger、跨平台/多浏览器渲染未覆盖。
- 范围外观察（仅记录不改）：当会话 cwd 内存在嵌套有效 Git 仓库（如本工作区样例 `sample-app`）且所选仓库无审查记录时，初始状态静默回退为「尚未审查」空态而非错误提示；该行为为既有 `resolveRepo/status` 逻辑，本任务只读未修改。
## 72. DSH 0.4 Forge 子服务兼容修复验证（2026-12-30）

- 修复分支 `fix/dsh-0.4-compat` 基于 `origin/main`（`d7fb3a4`），仅包含兼容修复：新增 `forge-compat.js` 适配层与 `test/forge-compat.test.mjs`，`index.js` 声明并注入 `forge:status`、`forge:actions`、`forge:code`、`forge:review`、`forge:discussion` 后经适配层调用，`package.json` 将 `engines.dsh` 更新为 `>=0.4.0-rc.2 <0.5.0-0` 并把适配层加入 `files`，README 同步说明。
- 全量 `npm test` 退出码 **0**（29 个测试文件，日志 `.tmp/compat-clean-npm-test.log`），新增 `forge-compat.test.mjs` 覆盖子服务路由、接收者绑定、参数与显式 `AbortSignal` 透传、省略 signal 时每次调用独立信号、旧扁平 forge 原样兼容以及不伪造缺失能力。
- 真实渲染冒烟前将干净分支的 `index.js`、`client.js`、`review-service.js`、`forge-compat.js`、`package.json` 等运行时文件同步到隔离 DSH 0.4.0-rc.2 profile，并逐一用 SHA-256 核对全部 `MATCH`（`index.js b7b962de…`、`forge-compat.js 294dd90f…`、`package.json b83d95d6…`、`review-service.js e3bc2370…`、`client.js 863d81d4…`）。
- 隔离 DSH + 真实 Chrome 执行 `smoke-no-fix-needed.mjs` 通过，输出 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`：面板在 PR 详情页真实挂载，完成倒序/正序切换、打开「轮次与日志」后切回「代码审查」、展开「模型设置」，CDP 捕获 `console.error` 与未捕获异常均为 0；日志 `.tmp/retry-push-dsh/clean-branch-smoke.log`（`host.err.log` 为空）。

## 73. v1.0.1 发布候选验证（2026-12-30）

- 发布候选基于已合并 PR #4 的 `origin/main`（`49cce3e`），仅做版本发布准备：`package.json`、`package-lock.json` 版本升至 `1.0.1`，`test/package.test.mjs` 发布契约同步断言 `1.0.1`，并更新本测试报告；功能代码与已通过审查的合并内容一致。
- 发布候选全量 `npm test` 退出码 **0**（29 个测试文件），日志 `codex-review/.tmp/release-npm-test.log`。
- 同步 12 个运行时 JS/JSON/YML/SVG 文件及 README、LICENSE、locale 至隔离 DSH 0.4.0-rc.2 profile，SHA-256 逐一核对全部 `MATCH`（`package.json 22fa967c…`、`index.js f55e7054…`、`forge-compat.js 15b1b85a…`、`review-service.js e3bc2370…`、`client.js 863d81d4…`、`review-ledger.js 6c0c91a1…`、`cordis.patch.yml 0563e81b…`）。
- 隔离 DSH + 真实 Chrome 执行 `smoke-no-fix-needed.mjs` 通过，输出 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`：面板在 PR 详情页真实挂载，倒序/正序切换、打开「轮次与日志」后切回「代码审查」、展开「模型设置」均无新增异常；`no-fix-needed-console.json` 记录 `consoleErrors: []`，日志 `.tmp/retry-push-dsh/release-v1.0.1-smoke.log`，截图 `no-fix-needed-review.png`、`no-fix-needed-sorted.png`、`no-fix-needed-logs.png`、`no-fix-needed-settings.png`。
>>>>>> origin/main

## 74. v3.10.1 PR 讨论修复「全部修复」失效修复报告（inject 声明兼容 DSH 0.4.0-rc.2，2026-12-31）

- **缺陷现象**：DSH 0.4.0-rc.2 下，PR 讨论修复面板点击「全部修复」无响应/失败；前端显示红色「✗ PR 审查服务请求失败（HTTP 405）」。前端按钮点击链路本身正常：隔离 mock 曾实测点击发出带 10 个 threadIds 的 fix-discussions。
- **环境**：DSH 0.4.0-rc.2；Node.js v24.22.1；隔离 profile `codex-review/.tmp/retry-push-dsh/profiles/web/`；工作区 `codex-review/index.js` 与隔离副本 `codex-review/.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/index.js` 的 SHA-256 一致，均为 `61f79d5aebbfcff5baa171268da1824987390b16955616180cf31928b4047cba`（22413 bytes）。
- **根因证据链**：
  1. DSH 启动日志 `codex-review/.tmp/retry-push-dsh/host.err.log` 原文两行：`dsh: warning: 1 entry did not activate`、`codex-review (dsh-plugin-codex-review): pending (waiting for services: required, optional)`。
  2. 机制（`codex-review/.tmp/retry-push-dsh/boot-missing.txt`，DSH `dsh-app-boot` `inactiveEntries`/`pluginState` 源码）：DSH 健康诊断用 `Object.keys(fiber.inject)` 计算缺失服务，得到 missing=`required, optional`。
  3. 机制（`codex-review/.tmp/retry-push-dsh/inject-resolve2.txt`，Cordis `Inject.resolve` 与 DSH 自带插件 inject 声明对照）：Cordis 0.4 的 `Inject.resolve()` 把对象键直接当服务名，没有 `required`/`optional` 分组语义。
  4. 修复前声明（`codex-review/index.js:9-12`）：`export const inject = { required: ['tools','commands','llm','forge'], optional: ['forge:status','forge:actions','forge:code','forge:review','forge:discussion'] };`。
  5. 结果：插件宿主未激活 → `pr-api.js:420-446` 的 `registerPrApiRoute`/`registerReviewApiRoute` 未执行 → `POST /codex-review/pr-api` 与 `/codex-review/api` 落到资源回退路由，返回 405 `allow: GET, HEAD` → 前端显示红色「✗ PR 审查服务请求失败（HTTP 405）」。
- **修复改动**：
  - `codex-review/index.js:9`：`inject` 改为 Cordis 字符串数组 `export const inject = ['tools', 'commands', 'llm', 'forge', 'forge:status', 'forge:actions', 'forge:code', 'forge:review', 'forge:discussion'];`。
  - 中间实测：仅 4 项数组时 pending 消失但 `apply` 失败，host err 为 `codex-review (dsh-plugin-codex-review): Error: cannot get property "forge:status" without inject`（栈 `forge-compat.js:40` hasAnySubservice ← `forge-compat.js:58` ← `index.js:92`）；核对 DSH 官方 forge 客户端插件同样显式 inject 这些 `forge:*` 子服务，故扩为 9 项。
  - 新增 `codex-review/test/inject-declaration.test.mjs`（node:test，2 用例）：① `inject` 必须是 Cordis 字符串数组而非 `{required, optional}` 对象；② 必须声明 9 项核心+forge 子服务。
  - 因 `package.json#scripts.test` 是显式文件清单且不在本次改动范围，已在 `codex-review/test/package.test.mjs` 顶部 `import './inject-declaration.test.mjs';` 使新测试进入 `npm test` 链。
  - 前端 `client.js` 与 PR API 路由契约未改动；产品行为不变。
- **自动化验证**：
  - 直接运行 `test/inject-declaration.test.mjs` → tests 2 / pass 2 / fail 0。
  - 完整 `npm test` → 退出码 **0**；日志 `codex-review/.tmp/retry-push-dsh/npm-test-inject-fix-final.log`：274 个 PASS/✔，无 FAIL/AssertionError，末尾 `PR_DISCUSSION_FIX_TESTS_PASSED 22`。
- **隔离 DSH 宿主验证**（脚本 `codex-review/.tmp/retry-push-dsh/probe-inject-fix.mjs` → `inject-fix-result.json`、`host-inject-fix.err.log`、`host-inject-fix.log`）：
  - `host-inject-fix.err.log` 0 字节；`pendingLines: []`、`activationWarnings: []`；启动日志无 codex-review pending / did not activate。
  - 未认证 `POST /codex-review/pr-api` → 401、`allow: null`、body `unauthorized`。
  - 带登录 cookie `POST /codex-review/pr-api` body `{}` → 400，插件 handler 校验 JSON `{"ok":false,"error":{"code":"invalid_request","message":"不支持的 PR 审查操作。"}}`。
  - 带登录 cookie `POST /codex-review/api` body `{}` → 400，插件 handler 校验 JSON `{"ok":false,"error":{"code":"invalid_request","message":"不支持的审查操作。"}}`。两者均不再是 405 `allow: GET, HEAD` 资源回退。
- **真实浏览器点击「全部修复」端到端（QA 已通过：隔离真实 DSH + 真实 Chromium；含测试夹具与环境限制，如实保留）**：
  - 脚本与证据（均在 `codex-review/.tmp/retry-push-dsh/`）：`run-smoke-verify.ps1`、`smoke-verify-fix-all.mjs`、`smoke-verify-evidence.json`（405846 bytes）、`host-verify.log`、`host-verify.err.log`（0 字节）；隔离 DSH `http://127.0.0.1:59321`、Chrome CDP 59322；最终 exit=0、`allPass=true`（证据 JSON `verdict.allPass=true`）、`finishedAt 2026-12-31T02:43:09.514Z`。
  - 哈希同步 PASS：`index.js` `61f79d5aebbfcff5baa171268da1824987390b16955616180cf31928b4047cba`、`client.js` `9f7fff05cab653995ab653c5790570c9d1c4211e8c284e054352089b35895a7a`、`pr-api.js` `20ab29100fd06fd107662542daf0a6c0db1a98516094bb618fe5c112517a9a85`、`discussion-fix.js` `4a5c62a8a212f81f34fd0398d8f8d6e8d6ba1b0e97c98d773a210e1b9e9dc6d5`、`review-service.js` `5d1406cbf9f9341e2d31f18c349517553c84ebb48aa12e91bd7a4032a4a2a975`、`review-ledger.js` `6c0c91a16f9efed634c15b29bf9c310b8dd7f66aa621797a2bca09559fc2eee2`；工作区与隔离副本逐一 `match=true`。
  - 面板真实挂载 PASS（隔离真实 DSH 页面 + 真实 Chromium 渲染）：Phase A 自然状态 dock mode=pr、visible=true、rect x951 y1 w398 h974，文本含「当前 PR：livops-stack #57」「尚未审查」「PR 讨论修复」；Phase B 使用页面内 fixture 快照（status=clean、autoFix=true、readOnly=false、2 轮审查、10 条未解决讨论；**fixture 非产品数据**，仅用于让面板进入生产等价状态）显示「审查通过 / 审查记录 2 轮审查 / PR 讨论修复（10 条未解决）/ 待处理讨论 10 条」。
  - 基础交互 PASS（fixture 下）：默认倒序 `aria-pressed=true`；点「正序」后顺序变 `[第1轮, 第2轮]`，再点「倒序」恢复；点「轮次与日志」Tab 后 pane=logs 可见；点回「代码审查」pane=review 可见；点「模型设置」`aria-expanded=true`、`settingsOpen=true` 显示设置文案，收起后恢复；全程零新增异常。未点保存/重新审查/继续修复。
  - 核心点击 PASS：点击前「全部修复」disabled=false、viewport 中心 (1119.39, 477.94)、elementFromPoint 命中按钮；CDP `Input.dispatchMouseEvent` 真实 trusted click，React onClick 触发 `{action:'discussions-fix-all', disabled:false, isTrusted:true}`；前端真实 POST `http://127.0.0.1:59321/codex-review/pr-api`（未被 fixture 拦截，mocked=false），postData `{"action":"fix-discussions","url":"https://github.com/sylvanxiao2/livops-stack/pull/57","threadIds":["T-smoke-1"…"T-smoke-10"]}`；响应 HTTP 500、`allow` 头缺失（`allow=null`）、`content-type: application/json; charset=utf-8`，body 精确 `{"ok":false,"error":{"code":"internal_error","message":"请先完成一次 DSH 审查，再修复 GitHub 讨论。"}}`（插件 handler 的 JSON 错误，说明路由已由插件接管，不再是 405 `allow: GET, HEAD`）；UI 顶部显示红色 alert「✗ 请先完成一次 DSH 审查，再修复 GitHub 讨论。」，之后无「HTTP 405」「PR 审查服务请求失败」文案，按钮恢复可点。
  - 控制台异常 PASS：全程 `Runtime.exceptionThrown=0`、`Runtime.consoleAPICalled type=error=0`、window error/unhandledrejection=0、console.warn=0。唯一浏览器日志是点击后预期 HTTP 500 响应对应的网络层 `Log.entryAdded level=error source=network`「Failed to load resource: the server responded with a status of 500 (Internal Server Error)」指向 `http://127.0.0.1:59321/codex-review/pr-api`，属网络响应日志而非 JS 异常/未捕获异常。
  - 截图（均在 `codex-review/.tmp/retry-push-dsh/`）：`smoke-verify-01-natural-panel.png`、`smoke-verify-02-fixture-panel.png`、`smoke-verify-03-logs-tab.png`、`smoke-verify-04-model-settings.png`、`smoke-verify-05-before-fix-all.png`、`smoke-verify-06-after-fix-all.png`、`smoke-verify-07-console-zero-annotated.png`（点击后界面 + 左下角 CDP 运行时计数注释叠加，已标注为注释叠加非 DevTools 界面）。
  - 限制 / 未覆盖（如实保留）：隔离环境无已完成的 DSH 审查记录，真实点击走到插件 handler 后返回 500 前置条件错误，未验到 preparing/running（需真实已审查数据与真实模型/GitHub 写入，按约束未做）；Phase B 的审查快照与讨论列表来自页面内 fetch mock，唯一真实被测链路是 点击→客户端→真实隔离 host→插件 handler→响应→UI 文案；隔离 profile PR 页面无原生右侧 aside，故测试注入 fixture aside 作为挂载 rail（测试脚手架，非产品代码）；生产/桌面真实数据下的实机点击仍需重启/重载 DSH 后由用户复验。
- **历史结论核对（仅追加说明，不删除历史）**：§67 记录「`inject`：增加 `forge:status`、`forge:actions`、`forge:code`、`forge:review`、`forge:discussion`（共 9 个服务）」，服务清单正确；但未说明导出形式。本次确认在 DSH 0.4.0-rc.2 下 `inject` 必须为 Cordis 字符串数组，`{ required, optional }` 对象写法会导致宿主 `pending (waiting for services: required, optional)`；以本节结论为准。
- **生效条件**：需重启或重载 DSH 使插件宿主重新激活；客户端（`client.js`）无需变更。
- **未覆盖 / 后续建议**：
  - 生产/桌面 DSH 重启或重载后的复验尚未执行，待复验宿主日志无 pending、PR 讨论修复面板「全部修复」不再报 HTTP 405。
  - 真实浏览器点击「全部修复」端到端（`TC-INJECT-04`）已在隔离真实 DSH + 真实 Chromium 由 QA 通过（exit=0、`allPass=true`）；隔离环境点击止于插件 handler 500 前置条件错误（未验到 preparing/running），Phase B 快照/讨论为页面内 fixture、aside 为测试脚手架，生产/桌面真实数据实机点击仍需重启/重载 DSH 后由用户复验。
  - 后续可考虑把 `test/inject-declaration.test.mjs` 显式列入 `package.json#scripts.test`（当前经 `test/package.test.mjs` 顶部 import 间接入链；`scripts.test` 不在本次改动范围）。
   - 后续若新增/移除插件实际访问的服务，须同步 `index.js` 的 `inject` 数组与 `test/inject-declaration.test.mjs`。

## 75. QA 收尾复验：inject 回归入链与真实 DSH 门禁（2026-12-31）

- 本节仅补充 §74 之后 QA（verify-final）完成的最小改动与复验证据，不重复 §74 的根因链与端到端点击证据。
- **最小改动**：`codex-review/package.json:30` 的 `scripts.test` 显式前置 `node test/inject-declaration.test.mjs && ...`（此前 §74 记录为经 `test/package.test.mjs` 顶部 import 间接入链；§74 行 1612 与 1636 关于「未列入 `scripts.test`」的说明由本节取代）。`index.js`、`client.js`、`pr-api.js`、`test/inject-declaration.test.mjs` 本轮零修改。
- **同步与 SHA-256**（工作区 ↔ 隔离副本 `codex-review/.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/`）：`index.js` `61f79d5aebbfcff5baa171268da1824987390b16955616180cf31928b4047cba`、`package.json` `525d64ac77a8114c027852e72d26e26563f857f0d7d2973b7a230e727317425b`、`test/inject-declaration.test.mjs` `c9452dbb9cfa4d437f4af2bacc00ff623aa823a3e529fbb9c61fbba259060270`，全部 `MATCH`（另 `client.js` `9f7fff05cab653995ab653c5790570c9d1c4211e8c284e054352089b35895a7a`、`pr-api.js` `20ab29100fd06fd107662542daf0a6c0db1a98516094bb618fe5c112517a9a85`）。
- **npm test**：`.tmp/retry-push-dsh/npm-test-inject-final.log`，EXIT=0；`ok` 107、`not ok` 0；两项 inject 声明测试通过（日志第 5–6、99–100 行）；`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；`PROTOTYPE_TESTS_PASSED 32`。
- **真实 DSH 主冒烟**（隔离 DSH `127.0.0.1:59321` + 真实 Chrome CDP `59322`，`run-local-smoke.ps1 -SmokeScript smoke-batch.mjs`）：`.tmp/retry-push-dsh/inject-smoke-batch.log`，EXIT=0，`BATCH_REAL_DSH_SMOKE_OK console_errors=0`；`Runtime.exceptionThrown=0`、`Runtime.consoleAPICalled type=error=0`；覆盖审查面板真实挂载、批量建议入口与修复中底部按钮、`checkFix.phase='failed'` 状态下底部标准按钮 `[ '读取未解决讨论', '✎ 修复全部建议（2 条）', '重新审查', '刷新状态' ]`、倒序/正序切换、审查日志 Tab、模型设置展开；未点击保存/重新审查/继续修复。
- **附加旧脚本结果（如实记录）**：`model-settings-smoke.mjs` EXIT=1，`.tmp/retry-push-dsh/inject-smoke-model-settings.log` 超时于旧断言 `document.querySelector('[role=dialog][aria-label="代码审查"]')?.innerText.includes('尚未运行审查')`，`CONSOLE ERRORS: []`；截图 `model-settings-smoke-failure.png` 显示弹层可见、文案为「尚未审查，点击「开始审查」开始。」且「⚙ 模型设置」为收起态。判定为 v3.9.0 单本地工作区弹层文案/形态变化导致的旧脚本断言过时，非本次 inject 修复回归；主门禁结论以 `smoke-batch.mjs` 与 §74 端到端脚本为准。
- **隔离日志与 POST 路由复验**：`.tmp/retry-push-dsh/host.err.log` 0 字节，`host.log` 中 `codex-review.*pending` 与 `codex-review` 启动告警 0 命中；重跑 `probe-inject-fix.mjs` → `inject-fix-result.json`：未认证 POST 返回 401、`allow: null`；带登录 cookie 的 `POST /codex-review/pr-api` body `{}` → HTTP 400 `application/json; charset=utf-8`、`allow: null`、`{"ok":false,"error":{"code":"invalid_request","message":"不支持的 PR 审查操作。"}}`；`POST /codex-review/api` body `{}` → HTTP 400、`allow: null`、`{"ok":false,"error":{"code":"invalid_request","message":"不支持的审查操作。"}}`。不再出现 405 `allow: GET, HEAD`；未保存配置、未触发真实模型或 GitHub 写入。
- **生产宿主只读核对**（`http://127.0.0.1:63860`）：`cordis_inspect` `host Config.listConfigs(name="dsh-plugin-codex-review")` 返回 `status:"schema"` 条目 `include:codex-review`；`host Tool.listTools` 列出 9 个 `codex_review_*` 工具（start/status/cancel/pr_start/pr_status/pr_cancel/skip/merge）→ 生产宿主插件已 active。无凭据 `POST /codex-review/api` 与 `/codex-review/pr-api`（无效 action / 空体）均返回 `401 unauthorized`、`allow` 缺失，属宿主连接认证门禁，未进入插件 handler；生产带认证 POST 未执行（未取得生产 token，未擅自重启用户桌面 DSH）。若桌面 GUI 仍显示旧行为，需用户刷新/重载插件或重启 DSH 后再复验。
- **截图留存**（均在 `codex-review/.tmp/retry-push-dsh/`）：面板与底部按钮 `checkfix-buttons-review-pane.png`（checkFix failed 状态下底部三按钮可见）、`batch-final.png`（模型设置展开）、`batch-advisories.png`、`batch-confirm.png`、`batch-fixing.png`、`batch-fixing-review-pane.png`；控制台零异常标注 `smoke-verify-07-console-zero-annotated.png`（CDP 运行时计数：异常 0 / console.error 0 / 未捕获 Promise 拒绝 0，注释叠加非 DevTools 界面）；旧脚本失败态 `model-settings-smoke-failure.png`。
- **结论与限制**：插件 active（隔离激活、生产工具注册）；POST 路由恢复（隔离带认证 400 JSON，非 405）；`npm test` 与真实 DSH 主冒烟全绿；`console.error` 为 0。未覆盖：生产带认证 POST 与桌面 GUI 实机点击；§74 已记录的真实点击止于插件 handler 500 前置条件错误（隔离环境无已完成审查记录），未验到 preparing/running。

## 76. PR 讨论修复自动恢复验收：state/auto 顶层 discussion 自动恢复与真实 DSH 只读冒烟（2026-12-31，task-12 / task-14 / task-15）

> 追加章节（不删除 §1–§75 历史）。本书记录用户反馈「PR 详情页每次进入都要手动点『读取未解决讨论』才看得到状态」的根因、修复、行为测试、并发改动收尾与真实 DSH 只读冒烟验收。最终被测 `client.js` 为 `dc11a0536c2f7d6841d03530fd76b1142ba56acf4b97b04cecf4fdf6632e67f1`（mtime 2026-12-31 16:04:38）；§76.3 的基线 621abd13 证据与 §76.5 的 dc11a053 证据均保留在 `codex-review/.tmp/retry-push-dsh/`。

### 76.1 用户反馈与根因

- **反馈**（截图显示 14 条未解决、自动同步中、阶段/步骤、正在调用修复模型）：每次进入 PR 详情页都要手动点「读取未解决讨论」，否则讨论修复卡片显示未读取。
- **根因**（bug-investigator，task-10 只读定位）：服务端 `pr-api.js:325-330` 的 `state`/`auto` 响应 envelope 已带顶层 `discussion: service.discussionFix.snapshot(url)`（来自已持久化的 discussions 状态），但客户端 `prApi()`（`client.js:1830-1833`）只返回 `data.snapshot`，把顶层 `discussion` 丢弃；`applySnapshot` 收不到 `discussion`，重进挂载后 `discussion=null`、`discussionRef=null`，轮询不触发；而原自动轮询又会调用 `prApiData('discussions')`（非运行态会请求 GitHub 并写盘）。结果：只有用户显式点「读取未解决讨论」后卡片才出现。
- **修复原则**：服务端契约不变（仍由 `state`/`auto` envelope 顶层返回 `discussion`），客户端改为在初始化/重进/PR 切换/focus/刷新状态/1.5s 轮询链路中同时消费 `snapshot` 与顶层 `discussion`；自动同步不再调用 `discussions` 写盘/请求 GitHub；显式「读取未解决讨论」保留且只读。

### 76.2 task-12 修复摘要（client.js）

- `discussionFromEnvelope(data)`（`client.js:28-32`）：区分「字段缺失（返回 `undefined`，保留旧态）」与「显式 `null`（清空）」。
- `prApiEnvelope`（`client.js:1802-1828`）/ `prApi(..., returnEnvelope)`（`client.js:1830-1833`）：自动 PR 路径读取完整 envelope；默认调用方仍拿 `snapshot`，不改服务端。
- `applySnapshot`/`applyPrData`（`client.js:3222`/`3240-3242`）：当 `discussion` 字段存在时同步更新讨论状态；`discussion` 缺失（旧响应）时保留旧态。
- `discussionCategoryFor(status, choice)`（`client.js:36-43`）：默认分类随状态 `running→during（修复中）`、`done/partial/failed→after（修复后）`、其余 `before（修复前）`；用户手动选择优先且不被轮询清空。
- `normalizeDiscussionThreads`（`client.js:47-50`）：`threads` 缺失/`null` 视为未读取（`null`），不与空数组混淆，idle 不误报「当前没有可修复的未解决讨论」。
- 自动轮询/刷新状态/切换 PR 只消费 `state`/`auto` 顶层 `discussion`；`activePrUrlRef` 隔离过期响应，PR 切换/迟到响应不串 PR；`fix-discussions` 等写操作仍需显式点击，不由自动同步触发。

### 76.3 基线 621abd13 的真实 DSH 冒烟证据（首轮，已被最终 dc11a053 取代但仍保留）

- `client.js` SHA-256 `621abd13751fc67689bd5f52ad54424ee8b8bf85cdf6915d9c38bd76a3180bc3`；隔离 profile 副本 SHA 一致。
- 证据目录：`codex-review/.tmp/retry-push-dsh/task14-baseline-621abd13/`（32 个文件：两份脚本副本、运行日志、证据/请求/控制台 JSON、16+9 张截图、`npm-test-task14-final.log`）。
- 结果：`smoke-discussion-auto-restore.mjs` 58/58 PASS、`smoke-discussion-phases.mjs` PASS（退出 0）；首轮 `npm test` 退出 0（111 ok / 1 not ok，唯一失败为并发改动导致的旧 `dock-panel.test.mjs:712` 断言，后续由 task-15 收尾）。
- 说明：该目录是首轮已测副本快照；最终结论以 §76.5 的 dc11a053 复跑为准。

### 76.4 并发改动与 task-15 收尾说明

- 首轮冒烟后工作区 `client.js` 被外部并发改动（短暂出现 `a027abab…`：`loadDiscussions` 强制 `setDiscussionCategoryChoice('before')` 并带重复 `const`），与「手动选择不被覆盖/自动恢复分类」冲突，导致 `npm test` 106 ok/1 fail（`test/dock-panel.test.mjs:712` 断言 `loadDiscussions` 区间不得出现 `setDiscussionCategoryChoice(`）。
- task-15（reconcile-eng）核对后回退了异常的 `a027abab` 并发改动；随后另一条并发改进线落到 `dc11a053…`（非重复代码，见下），并同步更新了测试。**最终保留的是 dc11a053**，不是 621abd13、也不是 a027abab。
- `dc11a053` 相对 621abd13 的改动（client.js）：新增 `discussionStatusRef`/`syncDiscussionState`（`client.js:3179-3188`）——仅当「手动选在 `during` 且状态 `running→done/partial/failed`」时把手动选择归零回自动分类，其余手动选择保留，下次 `fix-discussions` 重新武装；`applySnapshot`/`applyPrData`/重置/加载/`controlFixDiscussions` 改走 `syncDiscussionState`；`loadDiscussions`（`client.js:3716-3718`）显式手动读取时切回 `before` 以回到可勾选页面；终态步骤条（`client.js:4533`、`4885-4888`）让最后一步在 `progress.step` 等于其序号时也显示 `done`。`test/dock-panel.test.mjs`、`test/pr-discussion-auto-restore.test.mjs` 同步更新（后者行为测试由 9 条扩到 12 条）。
- 另一条并发线仍在写 `parallel-service.js`/原型资产，未触及 `client.js`；本验收以运行时实测 SHA 为准。

### 76.5 最终 SHA dc11a053 的真实 DSH 只读冒烟（隔离环境 + 真实 Chrome/CDP + fetch stub 夹具）

- **环境**：隔离 DSH（`DSH_HOME=codex-review/.tmp/retry-push-dsh/task14-home-dc11a053`，由 `.tmp/retry-push-dsh/profiles/web` 复制，非桌面 junction；`CODEX_REVIEW_STATE_DIR` 同目录 `state-local`），宿主 `D:\Program Files\DSH\DeepSeek Harness.exe` + `resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js web --no-open --host 127.0.0.1 --port 59331`；真实 Chrome（159.0.8154.113，`--headless=new --no-sandbox --remote-debugging-port=59332`，独立 `--user-data-dir` 于隔离目录）。未触碰真实桌面 profile（`64500` 等生产端口）、真实模型或真实 GitHub。
- **脚本与路径**：两套冒烟脚本快照位于 `codex-review/.tmp/retry-push-dsh/task14-home-dc11a053/scripts/`，仅把端口改为私有 `59331/59332` 并加入 `runDir/workspaceRoot` 路径参数（逻辑与基线脚本逐行一致，无硬编码 SHA 期望）；运行器 `codex-review/.tmp/retry-push-dsh/run-task14-dc11a053.sh`；因另一成员并发占用共享 `59321/59322` 与共享 `.tmp` 输出文件，本次改用私有端口与私有目录，不 kill 他人进程。
- **副本同步核对**（工作区 ↔ 隔离副本，SHA-256 全部 `SAME`）：`client.js` `dc11a0536c2f7d6841d03530fd76b1142ba56acf4b97b04cecf4fdf6632e67f1`、`package.json` `21d4a37dcfaa71c4a04c40dfac5c597a371a73ce5330b492ed49ccab80b5e0ba`、`review-service.js` `5d1406cb…`、`pr-api.js` `20ab2910…`、`discussion-fix.js` `4a5c62a8…`、`index.js` `61f79d5a…`、`git-service.js`、`review-ledger.js`、`forge-compat.js`、`redact.js`、`check-fix-service.js`、`cordis.patch.yml`、`locale/*` 等；`client.js` 运行前后与证据 JSON `client.equal=true`（`clientSha===profileSha`）。
- **夹具**：页面内 `window.fetch` stub 拦截全部 `/codex-review/pr-api` 请求，仅放行只读 `state`/`auto`/`discussions`，其余动作返回 403 并记录 `blocked`；`state`/`auto` 响应按 `{ok:true, snapshot, discussion, config}` envelope 注入 `running(stage1/stage2)/partial/done/idle(threads:null)/listed(3 条)`、HTTP 500、超时 reject、缺 `discussion` 字段、延迟 4.5s 等场景；`codex-review:prAuto=1`、`prAutoFix` 未开启。未调用真实模型/GitHub。

**断言结果（`smoke-discussion-auto-restore.mjs`：CHECKS 58 total, 58 passed, 0 failed，退出 0）**：

| 场景 | 断言结果（关键事实） |
| --- | --- |
| T1 首次进入 PR A（不点读取） | 自动 `during`（修复中）；标题「PR 讨论修复（14 条未解决）」；4 步步骤 `done,active,pending,pending`（`✓ 准备副本 / 修复模型 / 独立复审与回复 / 完成`）；文案「正在调用修复模型处理 14 条 GitHub 讨论…」；14 条 running/queued 线程；按钮「自动同步中…」禁用；首次仅 `auto` 1 次、0 `discussions`/`fix-discussions` |
| T2 轮询到 partial | 自动 `after`（修复后），无点击；14 条结果 9 resolved / 4 unresolved / 1 github-error；文案「已回复并解决（9）」「保持未解决（5）」；标题「PR 讨论修复（5 条未解决）」；步骤条隐藏；按钮恢复可点「读取未解决讨论」；全程 0 `discussions` |
| T3 手动读取仍有效 | 点击后恰 1 次 `discussions` 只读，显示 3 条 listed、`before` 视图；无 `fix-discussions`/写请求，`blocked=0` |
| T4 `Page.reload` running | 自动恢复 `during`、14 条、4 步、文案与「自动同步中…」；reload 后仅 `auto/state`，0 `discussions`/`fix-discussions` |
| T5 `Page.reload` done | 自动恢复 `after`、14/14 resolved（「已回复并解决（14）」「保持未解决（0）」「暂无未解决讨论」）；标题无未解决计数；按钮可点 |
| T6 A→B→A | B（idle，threads=null）显示「未读取」、0 线程、无 A 的 14 条/阶段；A→B→A 重进自动恢复 A 的 running 14 条；0 `discussions` |
| T7 快速切换迟到响应 | A 延迟 4.5s 的 auto/state 迟到返回后 B 仍为「未读取」、0 线程、无 A 内容；切回 A 正常恢复（`activePrUrlRef` 隔离） |
| T8 轮询序列 running→done | 观测 `during`（stage1，约 2ms）→`during`（stage2，约 2758ms）→`after`（partial，约 5758ms）；终态后 4.2s 内无额外 `auto`/`discussions`，state 轮询保持 1.5s 单飞 |
| T9 state 500 | 显示可读错误横幅「✗ fixture state HTTP 500」，保留旧 partial 状态；下一次轮询恢复到 running |
| T10 轮询超时 | 可读错误「✗ 无法连接 DSH 的 PR 审查服务，请确认 DSH 正在运行。」、不崩、保留 running；恢复为 partial 后离开「自动同步中」 |
| T11 缺 `discussion` 字段 | 旧响应保留旧 partial（`after`、14 条、标题 5 条未解决）；确实有 `state` 响应被 fixture 提供 |
| T12 首次 auto 超时 | 可读错误、未卡「自动同步中」、按钮可点、无 running 残留；健康 state 轮询后自动恢复 running 14 条 |
| T13 请求白名单 + 控制台 | 全部 33 条拦截请求：`auto 14 / state 18 / discussions 1`（唯一 `discussions` 来自 T3 手动点击），`blocked 0`，目标仅 fixture PR A/B；`console.error=0`、`Runtime.exceptionThrown=0`、`forbidden(TDZ/slot crash/null-property)=0`、`Log.entryAdded=0`；最终 dock/panel 可见（`mode=pr`） |

**`smoke-discussion-phases.mjs`（退出 0）**：`DSH_DISCUSSION_PHASES_SMOKE_PASSED {"panel":true,"threads":2,"selected":["T-outdated"],"resultRows":2,"consoleErrors":0}`——新断言：首次进入不点击即自动显示 listed 2 条（`PR 讨论修复（2 条未解决）`、`before`、`autoStateCalls>=1`、0 手动调用）；显式刷新仍触发 1 次 `discussions` 并显示「显式刷新」文案；阶段切换 `before→during→before` 保留；选择 T-outdated 后 `fix-discussions` payload 仅含 `['T-outdated']`；轮询/刷新状态进入 done 后 `after` 结果行 2 条（已回复并解决 1 / 保持未解决 1）；重新读取回到 `before` 可勾选；倒序/正序、日志 Tab、模型设置展开正常。

**旧 `.tmp` 脚本断言更新说明**：`.tmp/retry-push-dsh/smoke-discussion-phases.mjs` 原先断言「初始 0 线程/必须手动点读取」，已按新需求改为「首次进入自动显示 2 条、0 手动调用」，并保留显式刷新、阶段切换、done 结果与重新读取验证。`smoke-discussion-auto-restore.mjs` 为本次新增的行为级只读冒烟（58 项检查）。

### 76.6 自动化门禁 `npm test`（dc11a053）

- 命令：`cd codex-review && npm test`，**退出码 0**；日志 `codex-review/.tmp/retry-push-dsh/task14-final-dc11a053/npm-test-task14-final.log`。
- 结果：`ok` 119、`not ok` 0（`node:test` TAP 行）；另有 `PASS` 256 / `FAIL` 0（pr-discussion-fix 22、discussion phases 等自定义 PASS 行），`PROTOTYPE_TESTS_PASSED 32`、`PR_DISCUSSION_FIX_TESTS_PASSED 22`、`PR_DISCUSSION_AUTO_RESTORE_TESTS_PASSED 12`。测试链含 `test/pr-discussion-auto-restore.test.mjs`（package.json 第 30 行 test 脚本末项）、`test/dock-panel.test.mjs`（`ok - dock panel derives discussion phase from status and keeps manual category choices`、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`）、`test/prototype.test.mjs` 等 36 个测试文件。
- `test/pr-discussion-auto-restore.test.mjs` 的 12 条行为级测试（最终 dc11a053，原 task-12 为 9 条）：state/auto envelope 保留顶层 discussion 且 prApi 默认调用方仍拿 snapshot；首次挂载/重进消费 state envelope 的 discussion 并按状态恢复分类；PR A→B→A 隔离迟到响应并恢复 A；轮询应用 state 讨论迁移、缺字段保留旧值、不调用 discussions/fix 端点；终态 state 轮询应用 auto envelope 的 discussion 并在重进/focus 自动恢复；轮询失败保留旧态并给出可读错误；`discussionCategoryFor` 手动选择优先且 `syncDiscussionState` 仅在 running→terminal 时归零手动 during；`syncDiscussionState` 保留其他手动选择并在下次 fix 重新武装；切换 PR 重置 `discussionStatusRef`；终态步骤条在 `progress.step` 等于序号时最后一步也标 done；idle 缺/null threads 视为未读取不误报空态；自动 PR 路径消费 state/auto envelope 而 discussions 仅用于显式读取/修复动作。

### 76.7 证据路径（均在 `codex-review/.tmp/retry-push-dsh/`）

- 最终 dc11a053 证据目录 `task14-final-dc11a053/`：`discussion-auto-restore-evidence.json`（含 58 项检查、client SHA、请求分段、控制台计数、facts）、`discussion-auto-restore-requests.json`、`discussion-auto-restore-console.json`、`discussion-phases-console.json`、`smoke-discussion-auto-restore-run.log`、`smoke-discussion-phases-run.log`、`npm-test-task14-final.log`、`host.log`/`host.err.log`、`client.js.snapshot` 及测试文件快照；截图 `discussion-auto-01-first-running.png` … `discussion-auto-16-initial-timeout-recovered.png`（16 张）与 `discussions-list.png` … `discussions-settings.png`（9 张）。
- 基线证据目录 `task14-baseline-621abd13/`（32 个文件，首轮 621abd13 脚本副本/日志/JSON/截图）。
- 运行器与脚本：`run-task14-dc11a053.sh`、`run-task14-final.sh`、`task14-home-dc11a053/scripts/smoke-discussion-auto-restore.mjs`、`task14-home-dc11a053/scripts/smoke-discussion-phases.mjs`；共享目录下的 `smoke-discussion-auto-restore.mjs`/`smoke-discussion-phases.mjs` 为基线 621abd13 版本（未覆盖）。
- 失败的中间运行（16:18，共享端口 59321 被另一成员并发占用导致宿主 `EADDRINUSE` 启动失败，仅环境失败、无产品结论，如实记录不计入通过）：原始输出保留于 `task14-final-dc11a053/run-task14-final.out`（`smoke-discussion-auto-restore.mjs exit=1`，`browser prefs auto=0`/`T1` 超时；`smoke-discussion-phases.mjs exit=1`，`code review nav button not found`；`consoleErrors=[]`），宿主启动诊断日志 `codex-review/.tmp/retry-push-dsh/logs/startup-2026-12-31T08-18-10.571Z-15ee9f48-8e18-464a-a057-231affebe758.log`；随后改用私有端口 59331/59332 与私有 `DSH_HOME` 副本重跑（上述 §76.5）。

### 76.8 限制与结论

- **限制**：真实 Chrome/CDP 驱动的是隔离 DSH 宿主 + 页面内 `fetch` stub 夹具（mock 的 `state`/`auto`/`discussions` 响应、固定 PR A/B、fixture 线程/结果文案），**未调用真实模型、未访问真实 GitHub、未改生产桌面 profile、未提交/推送**；因此未覆盖真实 GitHub 讨论读取、真实 `discussion-fix` 运行态、真实模型调用与生产桌面 GUI 实机点击。
- **结论**：最终 `client.js` `dc11a0536c2f7d6841d03530fd76b1142ba56acf4b97b04cecf4fdf6632e67f1` 在真实 DSH 隔离环境中，两套只读冒烟全部 PASS（58/58 + phases），`npm test` 退出 0（119 ok / 0 not ok）；首次进入/重进/`Page.reload`/A→B→A/轮询推进均可自动恢复 `state`/`auto` 顶层 `discussion` 的 running 14 条/阶段/步骤/文案与 done/partial 结果，`state 500`/超时/缺字段不崩不永久自动同步，手动读取仍有效，请求白名单仅只读 `state/auto/discussions`（零 `fix-discussions`/`start`/保存/自动修复写），控制台 `console.error` 与 `exceptionThrown` 为 0、无 TDZ/slot crash。用户反馈的「每次进入都要手动读取」在隔离只读验收下已修复。

## 77. v3.10.3 PR 讨论修复状态与计数调查及前端修复（2026-12-31）

> 追加章节（不删除 §1–§76 历史）。记录用户报障三项（① 勾选解决后一直停在「修复中」tab 且「完成」未打勾；② `discussionCategoryGuardRef is not defined`；③ 新增「读取未解决讨论」跳「修复前」需求）的根因结论、GitHub 只读对照事实、前端修复、自动化与真实隔离 DSH + Chromium 冒烟证据，以及剩余风险。最终被测 `client.js` 为 `dc11a0536c2f7d6841d03530fd76b1142ba56acf4b97b04cecf4fdf6632e67f1`（335927 B）；§76 历史记录完整保留。

### 77.1 根因结论

1. **手动 `during` 永久优先导致终态不归位**：`discussionCategoryFor(status, choice)` 中 `if (choice) return choice;` 让用户在 `running` 期间手动点「修复中」后，即使服务端已终态（`status=done/partial/failed`、`phase=done`、`progress={step:4,phase:'done'}`、最终 `message` 已写），分类仍停在 `during`，不自动回到「修复后」。
2. **`discussionCategoryGuardRef is not defined` 为磁盘编辑中间态**：14:04:05–14:04:33 期间声明/effect 已删除但 `loadDiscussions` 引用尚在，导致该窗口期加载旧模块报错；14:04:33 后源码已无该符号，当前 `client.js` 出现次数 0（含 `prevDiscussionStatusRef` 亦 0）。旧浏览器窗口需刷新一次加载当前模块，当前源码不会再报。
3. **步骤条终态末步未标 done**：终态 `progress.step=4` 等于步骤总数时，`done = stepNo < discussionCurrentStep` 对第 4 步为 false，`active = stepNo === discussionCurrentStep` 为 true，故「完成」仍 active 且无 `✓`。
4. **读取未解决讨论未显式跳「修复前」**：旧 `loadDiscussions` 未设置 `setDiscussionCategoryChoice('before')`，从「修复后」点击后缺少明确跳转语义。
5. **服务端终态写入路径核对**：`applyResolutions` 终态时一次性写 `status=done/partial`、`phase=done`、`progress={step:4,phase:'done'}`、最终 `message` 并 `await save`，**无「message 终态但 status 仍 running」的路径**；本次卡住属前端分类与末步展示问题，不改动后端写路径。

### 77.2 GitHub 只读对照事实（PR `sylvanxiao2/strategy#67`）

- 2026-12-31T06:39:08Z 只读快照：`reviewThreads` 总 50，已解决 38，未解决 12；12 条未解决全部仅含 `chatgpt-codex-connector` 原始首评（各 1 条评论、无插件回复、`resolvedBy=null`）。
- 50 线程评论中 `8293e06` 出现 0 次；PR 61 个提交及提交链无 `8293e06`（GitHub `commits/8293e06` 返回 422 `No commit found`）；PR timeline 无 force-push；13:49:07 后无任何插件新增回复。
- 未解决数时间线：8（13:49:07 后）→ 10（13:56:53 bot 新评论 `wBzT`/`wBzV`）→ 11（14:05:27 bot 新线程 `wIr5`「Protect delivered credit when replacing the coordinator」，actions-monthly-assessment.ts:1362）→ 12（14:25:28 bot 新线程 `wY2h`「Allow allocation corrections after an approved reopening」，同文件 :1544）；新增来自 ChatGPT Codex connector 自动复审，非插件写入。
- 生产 `C:\Users\a\.dsh\codex-review\pr-629e66993fba4c3e\discussions.json` 已被 14:20:33–14:21:26 的 429 失败 run（`discussion-myb6d9cy-40z1`）覆盖：该 run 推 `bf2ec8ead5` 后独立复审遇 workbuddy 429 中断，快照 threads 11 条全未解决（当时 GitHub 11）；用户 14:05 run 的逐条 `results` 已丢失。
- **结论**：截图「提交 `8293e06` 已推送 / 4/12 / 已回复并解决 4 条」与 GitHub 事实不一致；该 4/12 成功记录来源未能证实（不能断言伪造或本地幻影提交）。**计数以最终 GitHub 刷新为准，不把本地 `state.message` 当作 GitHub 已 resolve 的证据**；本次只修前端状态展示与 tab，不宣称查清 4/12 成功判定。

### 77.3 改动文件与测试

| 文件 | 字节 / SHA-256 | 改动摘要 |
| --- | --- | --- |
| `codex-review/client.js` | 335927 B / `dc11a0536c2f7d6841d03530fd76b1142ba56acf4b97b04cecf4fdf6632e67f1` | `CodexReviewDockPanel` 顶层 `discussionStatusRef`/`syncDiscussionState`（~3179–3189）：仅 `previousStatus==='running' && terminal && choice==='during'` 清除手动选择；`applySnapshot` 3222、`applyEnvelope` 3241、`fetchLocalState` 3293/3297、PR reset 3432–3433（含 `discussionStatusRef.current=null`）、`loadDiscussions` 3718/3727、`controlFixDiscussions` 3756 统一经 `syncDiscussionState`；`loadDiscussions` 在 `if (!prUrl || discussionBusy) return;` 后立即 `setDiscussionCategoryChoice('before')`，保留 `requestUrl`/`activePrUrlRef.current !== requestUrl` 过期保护；`discussionTerminal` ~4533 与步骤条 ~4883–4886 让终态末步 `done ✓` 不再 `active`；`discussionCategoryFor` 纯函数语义不变 |
| `codex-review/test/pr-discussion-auto-restore.test.mjs` | 24071 B / `31504c2ba947c79d486075cccc067c7225cd5d280cd7dad1305f58239c11078d` | 切出真实 `syncDiscussionState` 与步骤条片段以 `new Function` 注入执行：覆盖 `running→partial/done/failed` 复位、显式 `before/after` 保留、终态后手动 `during` 不被轮询切走、`terminal→running→terminal` 再复位、切 PR ref 复位、终态末步 `done ✓`；`loadDiscussions` 断言改为 `setDiscussionCategoryChoice('before')` 位于 `await prApiData('discussions'` 之前；纯函数 choice 优先保留 |
| `codex-review/test/dock-panel.test.mjs` | 56401 B / `3114831a6705a11767f828f1ce82a860a0a18ae7f09b6bfb83f5f5d1421ebf30` | 更新过时「manual read must not overwrite the category choice」为验证读取前设 `'before'`；新增 `discussionTerminal`/`done`/`active` 断言；保留 TDZ 门禁、`discussionCategoryGuardRef`/`prevDiscussionStatusRef` 禁用、`controlFixDiscussions` 清 choice 等既有门禁 |
| `codex-review/docs/PRD.md`、`TEST_CASES.md`、`TEST_REPORT.md` | 文档同步（本节） | PRD v3.10.2→v3.10.3 并修订旧口径（§2.2 G9、§4.1、§5.11 第 6/8 条、§5.12 第 6 条、§9、FR-25/FR-26、§10 验收项 47/59 修订与新增 60）；TEST_CASES 新增第 57 节 `TC-V3103-01~09`；本报告追加 §77，历史章节全部保留 |

### 77.4 自动化与真实隔离 DSH 冒烟证据

- **自动化**：`cd codex-review && npm test` **退出码 0**，80 个 `ok -`、256 个 `PASS`，`PR_DISCUSSION_AUTO_RESTORE_TESTS_PASSED 9`；TDZ 静态门禁与 GuardRef 禁用断言通过。
- **真实隔离 DSH + Chromium**：同步 `client.js` 等 6 个产品文件到 `codex-review/.tmp/retry-push-dsh/profiles/web/node_modules/dsh-plugin-codex-review/` 并核对 SHA-256 一致；运行 `powershell -File .tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-discussion-auto-restore.mjs`（隔离 DSH_HOME、端口 59321/59322、headless Chrome；页面内 fetch stub 仅放行 `state`/`auto`/`discussions`，写操作 403 拦截，不触碰生产 GUI/真实 GitHub/模型）→ `CHECKS 67 total, 67 passed, 0 failed`、`DISCUSSION_AUTO_RESTORE_SMOKE_PASSED`、退出码 0；`smoke-discussion-phases.mjs` 退出码 0、`consoleErrors 0`。
- **T14(a)**：running 时手动点「修复中」→ 轮询到 partial 自动切「修复后」，显示「已回复并解决（9）」「保持未解决（5）」（resolved 9 / unresolved 4 / github-error 1）。
- **T14(b)**：终态后手动点「修复中」，随后 3 次 `state` 轮询仍保持 `phase=during`，最后一步 `data-codex-review-discussion-step=done` 且文本 `✓ 完成`，四步全 `done`、无 `active`。
- **T14(c)**：从「修复后」点「读取未解决讨论」立即 `data-codex-review-discussion-phase=before`；`discussions` HTTP 500 时停留 `before` 并显示 `✗ fixture discussions HTTP 500`；恢复后仍 `before` 并列 3 条线程。
- **T14(d)**：`console.error=0`、`Runtime.exceptionThrown=0`、forbidden（TDZ/slot crash/空指针）=0；`client.equal=true`，`clientSha` 与工作区一致。
- **证据路径**（均在 `codex-review/.tmp/retry-push-dsh/`）：`discussion-auto-restore-evidence.json`（268145 B，67 checks、facts.T14_*）、`discussion-auto-restore-console.json`、`discussion-auto-restore-requests.json`、`qa-new-behavior-final.log`、`qa-new-behavior-phases.log`、截图 `qa-14a-running-during.png`、`qa-14a-partial-after.png`、`qa-14b-terminal-during-done.png`、`qa-14b-after-polls.png`、`qa-14c-failed-before.png`、`qa-14c-success-before.png`。

### 77.5 剩余风险

1. **4/12 成功判定来源待查**：截图中的 `8293e06` 推送与「已回复并解决 4 条」与 GitHub 只读事实不符，不能断言其来源（既不宣称伪造，也不宣称真实成功）；生产 `discussions.json` 已被后续 429 失败 run 覆盖，14:05 run 的逐条 `results` 无法从本地快照复原。
2. **计数权威口径**：前端 UI 展示的逐条 `results`/`state.message` 仅代表本地持久化快照，**不得作为 GitHub 已 resolve 的证据**；最终未解决计数必须以 GitHub 刷新（`discussions` 显式读取或 GitHub 侧核对）为准；ChatGPT Codex connector 自动复审会持续新增评论/线程，计数随外部活动变化。
3. **验证边界**：真实 DSH 冒烟使用隔离宿主 + 页面内 fetch stub 夹具，未调用真实模型、未访问真实 GitHub、未改生产桌面 profile、未提交/推送；生产桌面 GUI 实机与真实 GitHub 刷新结果仍需用户侧复核。14:04:05–14:04:33 期间已打开旧模块的浏览器窗口需刷新一次才能加载当前无 GuardRef 源码。

## 78. v3.10.0 并行编队实现验证（当前阶段）

> 结论：**部分 PASS（受控自动化层 PASS；真实宿主/真实浏览器/真实执行器验收待做）**。本节仅覆盖当前已实现的并行控制面、状态机、受控 HTTP/工具动作与 opt-in UI 展示；**不把 fake store/clock/engine/unitEngine/integrationEngine 的自动化通过写成真实 DSH 宿主验收，也不宣称第 51–54 节中真实宿主、真实浏览器或真实模型/Git 项目已通过**。本节为新增末尾章节，历史 §1–§77 全部保留。
> 证据目录：`codex-review/.tmp/parallel-verify/`（`syntax.log`、`test-matrix.log`、`npm-test.log`、`sha256.txt`、`invariants.md`）。环境：Windows 11 / Node.js v24.22.1 / DSH file policy = `workspace-write`（沙箱禁用子进程 spawn）。

### 78.1 精确命令与输出摘要

| 编号 | 命令（工作目录 `codex-review/`） | 结果摘要 | 判定 |
| --- | --- | --- | --- |
| V1 | `node --check parallel-core.js && node --check parallel-service.js && node --check parallel-api.js && node --check index.js && node --check client.js` | 输出 `SYNTAX_5_OK`；5 个文件语法全部通过 | PASS |
| V2 | `NODE_OPTIONS=--test-isolation=none node --test test/parallel-core.test.mjs test/par-batch.test.mjs test/par-read.test.mjs test/par-fix.test.mjs test/parallel-api.test.mjs test/dock-panel.test.mjs test/package.test.mjs test/inject-declaration.test.mjs` | `tests 49 / pass 49 / fail 0 / cancelled 0 / skipped 0 / todo 0`，`duration_ms ≈ 293`；含 31 个新增并行专项用例（par-batch 8、par-read 7、par-fix 10、parallel-api 6）、14 个 `parallel-core` 用例、12 个 `dock-panel` 检查、2 个 `inject-declaration` 用例与 `PACKAGE_CONTRACT_OK files=19 runtime_js=13`。日志 `.tmp/parallel-verify/test-matrix.log` | PASS |
| V3 | `npm test` | 退出码 1；在既有 `test/review-ledger-service.test.mjs:22` 的 `spawnSync git` 处报 `Error: spawnSync git EPERM (errno -4048)`，未执行到链尾。**环境限制，非本次新增测试失败**，不宣称全量 `npm test` 通过。日志 `.tmp/parallel-verify/npm-test.log` | 环境阻断（如实记录） |

- 使用 `NODE_OPTIONS=--test-isolation=none` 的原因：本沙箱 spawn 子进程受限，Node 默认测试隔离会触发 EPERM；该选项在同一进程内执行各测试文件，全部状态由各文件自建 fake store/clock/engine 隔离，无真实模型、git、浏览器或网络调用。
- 新增并行专项脚本已追加至 `package.json#scripts.test` 末尾，并在 `files` 数组加入 `parallel-core.js`、`parallel-service.js`、`parallel-api.js`（`test/package.test.mjs` 发布契约 PASS）。

### 78.2 通过 / 失败 / 阻断清单

| 项目 | 状态 | 说明 |
| --- | --- | --- |
| 5 个生产文件 `node --check` | PASS | `parallel-core.js` / `parallel-service.js` / `parallel-api.js` / `index.js` / `client.js` |
| 8 文件 49 用例矩阵（`--test-isolation=none`） | PASS | 49/49，0 失败；`dock-panel.test.mjs` TDZ / `pendingFix.no` 等既有门禁无回归 |
| 新增 4 个确定性测试文件 | PASS | 全部 `node:assert/strict` + fake store/clock/engine/unitEngine/integrationEngine；31/31 |
| 发布包契约与 inject 声明 | PASS | `PACKAGE_CONTRACT_OK files=19 runtime_js=13`；`inject` 字符串数组 9 项 |
| `npm test` 全链 | 环境阻断 | `spawnSync git EPERM`，未跑到新增 4 文件；已用 V2 等价覆盖新增与关键既有回归，其余历史脚本本轮未全量执行 |
| 真实 DSH 宿主挂载 / 真实浏览器交互 | 未实测 | 未启动真实或隔离 DSH、未用 Chromium/CDP 打开面板；不计入 PASS |
| 真实 git worktree / 模型 / spawner / DSH subagent 执行器 | 未接线 / 未实测 | 见 78.4 边界 |

### 78.3 不变量逐条核查（源码 + 测试断言证据）

详细逐项映射见 `.tmp/parallel-verify/invariants.md`；摘要如下：

1. **默认关闭语义不变**（成立）：`index.js:43-55` `parallel.enabled=false`、`exposeParallelControls=false`；`index.js:427` 仅显式开启时注册 `codex_parallel` 工具；`client.js:6249` 仅 `parallelHasRun(data)` 为真才渲染「并行编队」区，`client.js:1890-1916/3643-3669` 轮询失败静默。对应 `par-batch`/`par-read`/`par-fix` 默认关闭用例与 `dock-panel.test.mjs`。
2. **并发默认 4 / 硬上限 8、429 冷却与单一重试**（成立）：`parallel-core.js:27,40-52`；`parallel-service.js:1167-1176` 显式 >8 返回 `PARALLEL_LIMIT_EXCEEDED`；`parallel-service.js:456-472,506-541,1314-1350` 释放槽位、降并发、冷却期内不重复唤醒、到期单一重试通道。对应 `parallel-core.test.mjs` 与 `par-batch.test.mjs`。
3. **缺片/漂移/取消不 clean、不修复、不合并**（成立）：`parallel-core.js:391-498`、`parallel-service.js:1639-1671,1885-2006,2243-2280` 输出 `complete:false` / `verdict:'incomplete'` 或 `PARALLEL_SHARD_INCOMPLETE`/`PARALLEL_SNAPSHOT_DRIFT`/`PARALLEL_CANCELLED`。对应 `par-read.test.mjs`、`par-batch.test.mjs`、`parallel-core.test.mjs`。
4. **同文件不并发写与 worktree 隔离**（成立，状态机层）：`parallel-core.js:515-623` 并查集独占分组、不相交与越界校验；`parallel-service.js:2372-2388,2444-2450,2656-2663` PR 目标锁、每 unit 独立 `worktreePath`/`branch`、越界即失败。对应 `par-fix.test.mjs` 与 `parallel-core.test.mjs`；**真实 git worktree 创建/应用尚未接线或实测**。
5. **单一提交 / 普通 push 一次 / 不 force / 不自动合并**（成立，受控层）：`parallel-service.js:2931-2989,2748-2824` 最终集成一次 commit、校验 `headSha` 后每个推送窗口普通 push 一次（`pushWindow=2` 仅用户显式重试触发）；源码无 `--force`/自动合并调用，`summary.autoMerge:false`（`parallel-service.js:1302`）。对应 `par-fix.test.mjs`。
6. **仅独立只读复审未再报告才 resolved**（成立，受控层）：`parallel-service.js:2992-3040,2391-2442`，复审 inconclusive/仍报告/失败不标 `resolved`；`par-fix.test.mjs` 验证 f3 仍报告保持 `open`、f1/f2 未报告才 `resolved`，`advisory` 不变。
7. **并行整体 1 轮、10 轮预算不变**（成立，状态机层）：`parallel-service.js:50,2508-2509,3046-3068`、`parallel-core.js:511-587`；`par-fix.test.mjs` 断言 `roundsUsed=1`、`maxRoundsBudget=10`、失败单元重试不重复计轮。
8. **不新增 codex-review↔星阵源码/RPC 依赖**（成立，静态核查）：`parallel-core.js` 仅 `node:crypto`；`parallel-service.js` 仅 `node:crypto`/`node:fs/promises`/`node:path`/`./redact.js`/`./parallel-core.js`；`parallel-api.js` 仅 `./redact.js`；`package.json#dependencies` 仅 `@deepseek-ai/schemastery`；`index.js` 仅调用本地 `ParallelService` 与同源 `/codex-review/parallel-api`。

### 78.4 已实现 vs 未接线 / 未验证边界

**已实现并通过 fake 自动化验证的控制面**：
- `ParallelStore`/`ParallelLockManager`/`ParallelScheduler`/`ParallelService` 状态机（L1 多 PR 批次、L2 分片只读审查与确定性聚合、L3 隔离修复与集中集成）、`PARALLEL_ACTION_MAP` 10 动作与 `PARALLEL_ERROR_STATUS` HTTP 映射、`/codex-review/parallel-api` 精确 auth 路由、`codex_parallel` opt-in 工具、`client.js` opt-in「并行编队」Dock 区块与受控动作按钮。
- 默认关闭；显式开启后才可用；所有测试注入 fake store/clock/engine/unitEngine/integrationEngine，不触达真实模型、git、GitHub 或浏览器。

**尚未接线 / 尚未实测（不得宣称通过）**：
- `index.js:119-129` 构造 `ParallelService` 时**未注入** `spawner`/`shardEngine`/`singleAgentEngine`/`unitEngine`/`integrationEngine`/`git`；真实 git worktree 创建、真实模型调用、真实 `integrationEngine.applyUnits`/`runTests`/`commit`/`push`/`review`、以及基于 DSH subagent 的真实执行器均未接线，当前仅有状态机与受控上报/动作入口。
- 真实浏览器 359px 窄栏、浅/深主题、`data-codex-review-parallel-section` 与按钮可点击性、控制台零异常未实测；本轮未运行真实或隔离 DSH 渲染冒烟。
- `docs/TEST_CASES.md` 第 51–54 节中涉及真实宿主、真实浏览器、真实 git/模型/子 Agent 的验收项仍为「待验证」；§78 的 PASS 仅指受控自动化层与静态不变量核查。

### 78.5 关键文件指纹（SHA-256，详见 `.tmp/parallel-verify/sha256.txt`）

| 文件 | 字节 | SHA-256 |
| --- | ---: | --- |
| `parallel-core.js` | 30224 | `f3acf1a9994ff26b9040b5c84f2aee7d60119ff71cd5fa9031ba4a72bbfc21c3` |
| `parallel-service.js` | 144216 | `b73cab5c09b1b73172b03649d57ee0628b2ae3d656d1f51727b73520f6cea3b0` |
| `parallel-api.js` | 10021 | `4ddc8f669974c78f17670f32afb07a8b13fd0ce084fe9e5a85f666d015c1ff25` |
| `index.js` | 27525 | `fa7dc83e9abd0aff41b19107181e62cb32f1e6f4f2d6f8f9233648317b8680c6` |
| `client.js` | 376284 | `dbea56eb09dc0534b3a8ef8e67568edb2f5fbc3cd97e1ac6e928afb56414f187` |
| `test/par-batch.test.mjs` | 13588 | `6967531ad09d794c68cda9b59e69455e8ff92845535ad296e23f9ad82342c1d3` |
| `test/par-read.test.mjs` | 15589 | `cdbed30656e8af75333c1ee32201b878b1281d0f046b2e59f0b3b9a1c4b2e8f2` |
| `test/par-fix.test.mjs` | 17880 | `e17030238cff522d36cf53db8d1c923148700e667d2dc0f63a41d610a779ec4a` |
| `test/parallel-api.test.mjs` | 10849 | `66a1aa781b75ff5acfa3573826d57318a24f14f870800a14e5b8b97a3d0d6967` |
| `package.json` | 3499 | `c4a692d05210a8dd68d898d6c0bd36ca0dae7a2b941f60c2771b1dae090e21e0` |


## 79. task-14 最终验收：冻结基线 84cbfebb 的讨论自动恢复真实 DSH 只读冒烟与全量门禁（2026-12-31，task-14）

> 本节为 task-14 的最终结论章（追加于 §76–§78 之后，不删除任何历史）。§76 记录的是 task-14 过程稿与多轮并发证据（621abd13 / dc11a053 / a934e0df / ab35c1d5），其中 §76.5–76.6 的「最终」字样由本节取代：**最终冻结讨论基线为 `84cbfebbed8b90f7ebd7e28e0d2c1859e759400a1d3fe9857e01c553e0754ca9`**（375662 B，mtime 2026-12-31 17:16:54）。

### 79.1 最终基线与并发收敛说明

- 最终 `client.js` SHA-256 `84cbfebbed8b90f7ebd7e28e0d2c1859e759400a1d3fe9857e01c553e0754ca9`；`index.js` `fa7dc83e9abd0aff41b19107181e62cb32f1e6f4f2d6f8f9233648317b8680c6`；`package.json` `c4a692d05210a8dd68d898d6c0bd36ca0dae7a2b941f60c2771b1dae090e21e0`（41 条 `scripts.test`、18 个 `files`、无重复项）；`parallel-core.js` `f3acf1a9994ff26b9040b5c84f2aee7d60119ff71cd5fa9031ba4a72bbfc21c3`、`parallel-service.js` `b73cab5c09b1b73172b03649d57ee0628b2ae3d656d1f51727b73520f6cea3b0`、`parallel-api.js` `4ddc8f669974c78f17670f32afb07a8b13fd0ce084fe9e5a85f666d015c1ff25`；`review-service.js` `5d1406cb…`、`pr-api.js` `20ab2910…`、`discussion-fix.js` `4a5c62a8…` 自 2026-12-28 未变。以上全部同步到私有隔离副本并 SHA-256 逐一核对 `SAME`（`task14-final-84cbfebb/client.js.snapshot` 与 `task14-home-84cbfebb/profiles/web/node_modules/dsh-plugin-codex-review/client.js` 一致，证据 JSON `client.equal=true`）。
- 相对 54a0852f 的差异仅 -56 行 parallel 编队 UI 布局调整（去掉折叠按钮、把并行 section 移入滚动区），不涉及 discussion/PR Dock/本地窗口语义；`diff` 无 `discussion` 关键词命中。
- 并发收敛过程中确认的历史：`621abd13`（task-12 首轮实现 + 冒烟 58/58）→ 外部异常 `a027abab`（task-15 回退）→ `dc11a053`（`discussionStatusRef`/`syncDiscussionState`、`loadDiscussions` 切 `before`、终态步骤条 done；两套冒烟 PASS + `npm test` 119 ok/0 not ok）→ `a934e0df`（Forge 对话 facet/unarchive 线 +200 行；冒烟 PASS）→ `ab35c1d5`（facet unarchive `result.ok===false` 失败分支；冒烟 PASS，期间 npm test 因中途改写失败 1 条 `pr-detect.test.mjs:211`，改后已通过）→ `54a0852f`（parallel 编队 UI；两套冒烟 PASS + `npm test` 退出 0）→ **`84cbfebb`**（parallel UI 布局微调；本节证据）。所有历史轮次目录均保留：`task14-baseline-621abd13/`、`task14-final-dc11a053/`、`task14-final-a934e0df/`、`task14-final-ab35c1d5/`、`task14-final-54a0852f/`、`task14-final-84cbfebb/`。
- 并行线风险（不属于本次讨论修复范围，但如实记录）：另一条并行线在验收期间持续修改 `client.js` 的 parallel 编队 UI、`parallel-service.js`/`parallel-*.js`、`package.json` 与 `par-*.test.mjs`/`docs`；`ab35c1d5` 首跑曾因 `index.js` 已 import `parallel-core.js` 而隔离副本缺该文件导致插件未激活（`ERR_MODULE_NOT_FOUND`，已同步 parallel 三文件后通过；该失败证据保存在 `task14-final-a934e0df/run1-import-fail/`）。验收时 `package.json` 为 `c4a692d0…`（18 files、无重复）；lead 16:44 曾观察到 `package.json=9f1d2cb7` 时 `files` 出现 3 个重复项，随后已被并行线修正，本次实测无重复且 `package.test.mjs` 通过。

### 79.2 最终 SHA 84cbfebb 的真实 DSH 只读冒烟（隔离环境 + 真实 Chrome/CDP + fetch stub 夹具）

- **环境**：隔离 DSH（`DSH_HOME=codex-review/.tmp/retry-push-dsh/task14-home-84cbfebb`，由 `.tmp/retry-push-dsh/profiles/web` 复制的私有副本；`CODEX_REVIEW_STATE_DIR=<home>/state-local`），宿主 `D:\Program Files\DSH\DeepSeek Harness.exe` + `resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js web --no-open --host 127.0.0.1 --port 59331`；真实 Chrome 159.0.8154.113（`--headless=new --no-sandbox --remote-debugging-port=59332 --user-data-dir=<home>/browser-84cbfebb`）。因共享 `.tmp/retry-push-dsh/` 的 59321/59322 与输出文件被其他成员并发占用，全程使用私有端口 59331/59332、私有 `DSH_HOME` 与私有脚本副本（仅改端口常量与 `runDir/workspaceRoot` 路径，逻辑与基线脚本逐行一致，无硬编码 SHA 期望），未 kill 他人进程，未触碰真实桌面 profile、真实模型或真实 GitHub。运行器 `codex-review/.tmp/retry-push-dsh/run-task14-84cbfebb.sh`，脚本 `task14-home-84cbfebb/scripts/smoke-discussion-auto-restore.mjs`、`smoke-discussion-phases.mjs`。
- **夹具**：页面内 `window.fetch` stub 拦截全部 `/codex-review/pr-api` 请求，仅放行只读 `state`/`auto`/`discussions`，其余动作 403 并记录 `blocked`；按 `{ok:true, snapshot, discussion, config}` envelope 注入 `running(stage1/stage2)/partial/done/idle(threads:null)/listed(3 条)`、HTTP 500、超时 reject、缺 `discussion` 字段、延迟 4.5s 等场景；`codex-review:prAuto=1`、`prAutoFix` 未开启。
- **`smoke-discussion-auto-restore.mjs`：CHECKS 58 total, 58 passed, 0 failed，退出 0**（`DISCUSSION_AUTO_RESTORE_SMOKE_PASSED`，at `2026-12-31T09:19:57.652Z`）：

| 场景 | 关键事实（84cbfebb 实测） |
| --- | --- |
| T1 首次进入 PR A 不点读取 | `during`（修复中）；标题「PR 讨论修复（14 条未解决）」；4 步 `done,active,pending,pending`；文案「正在调用修复模型处理 14 条 GitHub 讨论…」；14 条 running/queued；按钮「自动同步中…」禁用；首次仅 1 次 `auto`、0 `discussions`/`fix-discussions` |
| T2 轮询到 partial | 自动 `after`；14 条结果 9 resolved / 4 unresolved / 1 github-error；「已回复并解决（9）」「保持未解决（5）」；标题「PR 讨论修复（5 条未解决）」；步骤条隐藏；按钮恢复可点「读取未解决讨论」；0 `discussions` |
| T3 手动读取 | 点击后恰 1 次 `discussions` 只读，显示 3 条 listed、`before`；无 `fix-discussions`/写请求，`blocked=0` |
| T4 `Page.reload` running | 自动 `during`、14 条、4 步、文案、「自动同步中…」；仅 `auto/state`，0 `discussions`/`fix-discussions` |
| T5 `Page.reload` done | 自动 `after`、14/14 resolved；标题「PR 讨论修复」无未解决计数；按钮可点 |
| T6 A→B→A | B（idle，threads=null）「未读取」、0 线程、无 A 内容；A→B→A 自动恢复 A running 14 条；0 `discussions` |
| T7 快速切换迟到响应 | A 延迟 4.5s 的 auto/state 返回后 B 仍「未读取」、0 线程；切回 A 正常恢复 |
| T8 轮询序列 | `during`(stage1, ~1ms) → `during`(stage2, ~2638ms) → `after`(partial, ~5699ms)；终态后 4.2s 内 `auto 5→5`、`disc 0→0`，state 单飞 1.5s 节律（4→6） |
| T9 state 500 | 可读错误「✗ fixture state HTTP 500」，保留旧 partial 14 条；下一次轮询恢复到 running |
| T10 轮询超时 | 可读错误「✗ 无法连接 DSH 的 PR 审查服务，请确认 DSH 正在运行。」、不崩、保留 running；恢复 partial 后离开「自动同步中」 |
| T11 缺 `discussion` 字段 | 旧响应保留旧 partial（`after`、14 条、标题 5 条未解决）；`state` 响应确实由 fixture 提供 |
| T12 首次 auto 超时 | 可读错误、未卡「自动同步中」、按钮可点、无 running 残留；健康 state 轮询后自动恢复 running 14 条 |
| T13 请求白名单 + 控制台 | 33 条拦截请求：`auto 14 / state 19 / discussions 1`（唯一 `discussions` 来自 T3 手动点击），`blocked 0`，目标仅 fixture PR A/B；`console.error=0`、`Runtime.exceptionThrown=0`、`forbidden(TDZ/slot crash/null-property)=0`、`Log.entryAdded=0`；最终 dock/panel 可见（`mode=pr`） |

- **`smoke-discussion-phases.mjs`：退出 0**，`DSH_DISCUSSION_PHASES_SMOKE_PASSED {"panel":true,"threads":2,"selected":["T-outdated"],"resultRows":2,"consoleErrors":0}`——首次进入不点击即自动显示 listed 2 条（`PR 讨论修复（2 条未解决）`、`before`、`autoStateCalls>=1`、0 手动调用）；显式刷新仍触发 1 次 `discussions` 并显示「显式刷新」；阶段 `before→during→before`；`fix-discussions` payload 仅 `['T-outdated']`；done 后 `after` 2 条结果行（已回复并解决 1 / 保持未解决 1）；重新读取回到 `before` 可勾选；倒序/正序、日志 Tab、模型设置展开正常。
- 宿主 `host.err.log` 0 字节，无插件启动告警。

### 79.3 自动化门禁 `npm test`（84cbfebb，2026-12-31 17:20:18–17:26:19）

- 命令：`cd codex-review && npm test`，**退出码 0**；日志 `codex-review/.tmp/retry-push-dsh/task14-final-84cbfebb/npm-test-task14.log`（运行前后 `client.js` 均为 `84cbfebb…`，`package.json` 为 `c4a692d0…`）。
- 结果：`node:test` `ok 119` / `not ok 0`；自定义 `PASS 256` / `FAIL 0`；`✔ 48` / `✖ 0`。关键行：`ok - PR overlay renders only on the code-review page`（`pr-detect`）、`ok - dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`、`ok - dock panel derives discussion phase from status and keeps manual category choices`、`PROTOTYPE_TESTS_PASSED 32`、`PR_DISCUSSION_FIX_TESTS_PASSED 22`、`PR_DISCUSSION_AUTO_RESTORE_TESTS_PASSED 9`（测试文件 `test/pr-discussion-auto-restore.test.mjs` SHA `31504c2ba947c79d4860…` 实际含 12 条 `await test(...)` 断言：task-12 原有 9 条 + dc11a053 新增的 `discussionStatusRef`/`syncDiscussionState`/终态步骤条 3 条；脚本尾部的汇总行 `PR_DISCUSSION_AUTO_RESTORE_TESTS_PASSED 9` 未随新增断言更新，属计数文案滞后，12 条 `ok - ` 行均通过，日志第 429–440 行）、`forge-conversation-facet` `ℹ tests 11 / pass 11 / fail 0`；41 条测试脚本全部执行通过，`package.test.mjs` 通过（`files` 18 项无重复）。
- 运行期间无失败；历史轮次 `ab35c1d5` 的 `pr-detect.test.mjs:211` 失败（中途改写导致）证据保留在 `task14-final-ab35c1d5/npm-test-task14.log`，不作为最终结论。

### 79.4 证据路径（均在 `codex-review/.tmp/retry-push-dsh/`）

- 最终目录 `task14-final-84cbfebb/`（42 个文件）：`discussion-auto-restore-evidence.json`（58 项检查、client SHA、请求分段、控制台计数、facts）、`discussion-auto-restore-requests.json`、`discussion-auto-restore-console.json`、`discussion-phases-console.json`、`smoke-discussion-auto-restore-run.log`、`smoke-discussion-phases-run.log`、`npm-test-task14.log`、`host.log`/`host.err.log`、`client.js.snapshot`、`index.js`/`package.json`/测试文件快照；截图 `discussion-auto-01-first-running.png` … `discussion-auto-16-initial-timeout-recovered.png`（16 张）与 `discussions-list.png` … `discussions-settings.png`（9 张）。
- 历史轮次：`task14-baseline-621abd13/`（32 文件）、`task14-final-dc11a053/`、`task14-final-a934e0df/`（含 `run1-import-fail/`）、`task14-final-ab35c1d5/`（含失败 npm 日志）、`task14-final-54a0852f/`。
- 运行器与私有 home：`run-task14-84cbfebb.sh`、`run-task14-54a0852f.sh`、`run-task14-ab35c1d5.sh`、`run-task14-a934e0df.sh`、`run-task14-dc11a053.sh`、`run-task14-final.sh`；`task14-home-84cbfebb/scripts/*.mjs` 等。
- 失败的中间运行（16:18 共享端口 `EADDRINUSE`、16:34 a934e0df 缺 parallel 模块）原始输出保留在 `task14-final-dc11a053/run-task14-final.out` 与 `task14-final-a934e0df/run1-import-fail/`，均不计入通过。

### 79.5 限制、残余风险与结论

- **限制**：真实 Chrome/CDP 驱动隔离 DSH 宿主 + 页面内 `fetch` stub 夹具（mock 的 `state`/`auto`/`discussions` 响应、固定 PR A/B、fixture 线程/结果文案），**未调用真实模型、未访问真实 GitHub、未改生产桌面 profile、未提交/推送**；未覆盖真实 GitHub 讨论读取、真实 `discussion-fix` 运行态、真实模型调用与生产桌面 GUI 实机点击。
- **残余风险**：① 验收期间并行线持续修改 `client.js` 的 parallel 编队 UI 与 `parallel-*.js`/`package.json`/`docs`，本结论仅对 `84cbfebb`（client）/`fa7dc83e`（index）/`c4a692d0`（package）冻结时刻有效；若之后 `client.js` 再变需重新冒烟。② `package.json` 曾出现 `files` 重复项（lead 16:44 观察），已由并行线修正，本次实测 18 项无重复。③ 共享 `.tmp/retry-push-dsh/` 下 59321/59322 端口与其他成员脚本/输出文件仍可能被并发使用，本轮已改用私有端口与私有目录隔离。
- **结论**：最终 `client.js` `84cbfebbed8b90f7ebd7e28e0d2c1859e759400a1d3fe9857e01c553e0754ca9` 在真实 DSH 隔离环境中两套只读冒烟全部 PASS（58/58 + phases），`npm test` 退出 0（ok 119 / not ok 0，PASS 256 / FAIL 0）；首次进入/重进/`Page.reload`/A→B→A/轮询推进均自动恢复 `state`/`auto` 顶层 `discussion` 的 running 14 条/阶段/步骤/文案与 done/partial 结果，`state 500`/超时/缺字段不崩不永久自动同步，手动读取仍有效，请求白名单仅只读 `state/auto/discussions`（零 `fix-discussions`/`start`/保存/自动修复写），控制台 `console.error` 与 `exceptionThrown` 为 0、无 TDZ/slot crash。用户反馈「每次进入都要手动读取」在隔离只读验收下已修复。

## 80. 并行编队 UI（`client.js` task-44）真实 DSH 渲染冒烟尝试与环境阻断记录（2026-12-31，task-45）

> **结论声明：真实 DSH 渲染冒烟未完成（环境阻断），单测/DOM-stub 不可代替放行。**
> 本节按 `AGENTS.md` 强制门禁如实记录对最新并行编队 UI（`client.js` SHA-256 `c29010b37f21a5d8eacf853f199e5b6c72136dd09059979a27c6526603233924`）执行真实/隔离 DSH + Chrome 渲染冒烟的尝试结果。受当前子 Agent 沙箱进程创建与浏览器子进程权限限制，未能完成真实 Chrome 挂载、交互与截图，故不得据此放行；单测与 DOM-stub 结果仅为参考证据，不能替代 `AGENTS.md` 的真实 DSH 冒烟门禁。

### 80.1 被测代码与隔离环境前提（未修改任何生产代码）

- 被测文件：`codex-review/client.js`（`CodexReviewParallelSection` 位于 3235–3850 行），SHA-256 `c29010b37f21a5d8eacf853f199e5b6c72136dd09059979a27c6526603233924`；`index.js` SHA-256 `fa7dc83e9abd0aff41b19107181e62cb32f1e6f4f2d6f8f9233648317b8680c6`；`package.json` SHA-256 `c4a692d05210a8dd68d898d6c0bd36ca0dae7a2b941f60c2771b1dae090e21e0`。
- 桌面 profile 插件路径 `C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review` 经 `Get-Item` 确认为 Junction，Target 指向 `D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review`（桌面 DSH 若重载会读取工作区最新代码，本次未对桌面 GUI 做写入或重启操作）。
- 本机已有桌面 DSH 在 `http://127.0.0.1:64500/` 监听，未带 token 探测返回 `HTTP 401`；未获取桌面 token，也未操作生产桌面窗口（避免误触真实模型或写操作）。
- 隔离冒烟证据与脚本均写入工作区 `.tmp/parallel-smoke/`（`probe-env.mjs`、`env-probe-results.json`、`logs/*.log`），未修改任何 `codex-review/*.js` 或既有测试文件。

### 80.2 限时尝试过程、执行命令与原始错误

总尝试耗时控制在约 2 分钟内，未长时间空转或重试卡死。

#### 尝试 A：Node `child_process.spawnSync` 直接启动子进程 → 全部 `spawnSync ... EPERM`

脚本：`.tmp/parallel-smoke/probe-env.mjs`，完整结果 `.tmp/parallel-smoke/env-probe-results.json` 与 `.tmp/parallel-smoke/logs/<name>.log`。5 项探测全部返回 `status: null, signal: null, error.code = "EPERM"`：

| 探测项 | 命令摘要 | 结果 |
| --- | --- | --- |
| `isolated-dsh-host-version` | `D:/Program Files/DSH/DeepSeek Harness.exe --version`（env `ELECTRON_RUN_AS_NODE=1`） | `Error: spawnSync D:/Program Files/DSH/DeepSeek Harness.exe EPERM`（栈位于 `node:internal/child_process:1191:20`） |
| `chrome-headless-default` | `C:/Program Files/Google/Chrome/Application/chrome.exe --headless=new --no-sandbox --disable-gpu --user-data-dir=.tmp/parallel-smoke/chrome-probe-default --dump-dom about:blank` | `Error: spawnSync ... chrome.exe EPERM` |
| `chrome-headless-disable-breakpad` | 同上，加 `--disable-breakpad --no-zygote --single-process` | `Error: spawnSync ... chrome.exe EPERM` |
| `edge-headless-default` | `C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe --headless=new --no-sandbox --user-data-dir=.tmp/parallel-smoke/edge-probe --dump-dom about:blank` | `Error: spawnSync ... msedge.exe EPERM` |
| `win32-process-cim-query` | `powershell -NoProfile -Command "Get-CimInstance Win32_Process ..."`（另在 bash 中查进程命令行） | Node spawnSync 报 `EPERM`；bash 内 `Get-CimInstance` 报 `拒绝访问 (PermissionDenied: root\cimv2:Win32_Process, HRESULT 0x80041003)` |

典型错误栈（完整栈见 `env-probe-results.json`）：
```
Error: spawnSync C:/Program Files/Google/Chrome/Application/chrome.exe EPERM
    at Object.spawnSync (node:internal/child_process:1191:20)
    at spawnSync (node:child_process:929:24)
    at file:///.../.tmp/parallel-smoke/probe-env.mjs:46:13
```

#### 尝试 B：经外层 bash exec 启动隔离 DSH Web Host → Host 可启动并返回 token URL（25s 超时回收）

命令：
```bash
ELECTRON_RUN_AS_NODE=1 DSH_HOME="$PWD/.tmp/parallel-smoke/dsh-home" \
CODEX_REVIEW_STATE_DIR="$PWD/.tmp/parallel-smoke/state" \
timeout 25 "D:/Program Files/DSH/DeepSeek Harness.exe" web --no-open --host 127.0.0.1 --port 59531
```
（注：首次尝试传入硬编码 `bin.js` 路径 `D:/Program Files/DSH/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js` 提示不存在，随即改为直接 `DeepSeek Harness.exe web ...` 启动成功。）

- 结果：隔离 host 正常启动并输出 `dsh web: http://127.0.0.1:59531/?token=mVedcDCvreLabxq6oHO5Ovfjrrs5sxnIzA1g0Xa8GB0`，`curl http://127.0.0.1:59531/` 返回 HTML 页面；25s 后由 `timeout` 正常终止（`wait rc=124`）。日志保留在 `.tmp/parallel-smoke/logs/host.log`、`host.err.log`。
- 说明：**仅 host 启动成功，不代表插件渲染门禁通过**；因没有可用浏览器渲染器完成挂载，该 host 未进入业务断言。

#### 尝试 C：经外层 bash 直接启动 Chrome / Edge（含 4 组参数绕过尝试）→ 全部 crashpad `OpenProcess(0x5)` 与 Mojo `0x5` 崩溃退出

命令摘要（完整日志 `.tmp/parallel-smoke/logs/chrome-probe.log`、`chrome-flag-test.log`、`edge-try.log`）：
1. `chrome.exe --headless=new --no-sandbox --disable-gpu --user-data-dir=.../.tmp/parallel-smoke/chrome-probe --dump-dom about:blank` → 退出码 `-36863`
2. `chrome.exe --headless=old --disable-breakpad --no-zygote ...` → 退出码 `-36863`
3. `chrome.exe --headless=new --disable-breakpad --no-zygote --single-process ...` → 退出码 `-36863`
4. `chrome.exe --headless --no-sandbox --disable-features=Crashpad ...` → 退出码 `-36863`
5. `msedge.exe --headless=new --no-sandbox --disable-breakpad ...` → 退出码 `-2147483645`

原始 stderr（各次一致）：
```
[1231/173756.604:ERROR:third_party\crashpad\crashpad\client\crashpad_client_win.cc:431] OpenProcess: 拒绝访问。 (0x5)
[58236:55400:1231/173756.903:FATAL:mojo\public\cpp\platform\platform_channel.cc:112] Check failed: . : 拒绝访问。 (0x5)
[1231/173756.903:ERROR:third_party\crashpad\crashpad\client\crashpad_client_win.cc:145] crash server failed to launch, self-terminating
```
Edge 报错位于 `crashpad_client_win.cc:457` 与 `mojo\public\cpp\platform\platform_channel.cc:187`，同为 `OpenProcess: 拒绝访问。 (0x5)` / `Check failed: . : 拒绝访问。 (0x5)`。

### 80.3 已通过的自动化/静态证据（仅作参考，不替代真实 DSH 冒烟放行）

- `node --check codex-review/client.js`：通过（exit 0）。
- `cd codex-review && node test/dock-panel.test.mjs`：**37 ok / 0 not ok**（含 TDZ 静态门禁与 `pendingFix` 空值守卫回归）。
- `par-batch` / `par-fix` / `par-read` / `parallel-api` / `parallel-core` 测试文件直接以 `node test/<file>.test.mjs` 运行退出码均为 0。
- DOM-stub 运行时断言（`new Function` 加载 `client.js` 3235–3850 区间组件代码 + stub `h`/`DOCK_C`/`DOCK_BADGE`/`dockTint`）全部通过：空 data 返回 `null`；mock `parallelBatch` 5 个 PR（`running` / `cooldown` / `clean` / `failed` / `cancelled`）+ partial review + conflict fix 场景下存在 4 个彩色统计卡、批次规则横幅、3px 左边框 PR 卡、429 冷却虚线框、review 进度条、5 张流水线步骤卡、reviewed 场景「待用户确认合并」门禁；外层无 `maxHeight`/`overflowY`/`flex:'none'`，无「提案原型」字样与写死 hex 色。

### 80.4 未完成项与后续放行要求

- **未完成**：真实/隔离 Chrome 打开代码审查页进入 PR 详情 → 挂载含并行 run 的 DockPanel → 核对 4 统计卡、批次规则横幅、PR 卡、429 冷却框在同一 `[data-codex-review-scroll]` pane 内 → 切换 Tab / 展开模型设置 / 窄屏 359px 与浅深主题检查 → 采集 `Runtime.exceptionThrown` 与 `console.error` 为 0 的证据及 PNG 截图。因此本节**无新增截图**（非漏存，而是 Chrome 未能启动）。
- **放行要求（交回 lead / 用户在非受限环境执行）**：
  1. 在允许创建浏览器子进程的本机环境（非当前 EPERM/OpenProcess(0x5) 沙箱）运行隔离 DSH + Chrome（可复用 `codex-review/.tmp/retry-push-dsh/run-local-smoke.ps1` 模式，注意先同步隔离 profile 下 `profiles/web/node_modules/dsh-plugin-codex-review/` 副本的 `client.js` / `index.js` / `parallel-*.js` 并核对 SHA-256）。
  2. 通过 `Page.addScriptToEvaluateOnNewDocument` 或 CDP `Fetch` 拦截 `/codex-review/parallel-api`（POST，`action:'status'` 返回 `{ ok: true, parallelBatch, parallelReview, parallelFix }`），注入只读并行夹具（不触发真实模型/推送）。
  3. 确认面板挂载无 TDZ/slot crash、控制台零异常并留存截图追加到本节或第 81 节，方可按 `AGENTS.md` 放行本次 `client.js` UI 改动。

## 81. v3.10.0 并行编队单滚动区最后位置验证

> 日期：2026-12-31（QA：`test-order-qa`，task-50 独立复核）
> **结论：自动化静态与直接测试通过；真实 DSH 浏览器渲染冒烟因环境 crashpad EPERM 未完成，不可替代放行；桌面 profile 插件 Junction 已指向工作区，用户重载 DSH 即可加载新 client.js。**
> 按 `AGENTS.md` 强制门禁：单测、DOM 顺序探针、`node --check` 通过均**不能替代**真实 DSH + 真实浏览器挂载验收，故本次结论为「自动化验证通过、真实浏览器放行未完成」。

### 81.1 被测版本与自动化实跑结果

- 被测文件：`codex-review/client.js`（SHA-256 `b51f8ffb31308c02871f9414635263872c1b74103ecd9e7e4093f57bfae0d1b0`，mtime `2026-12-31T10:54:14.947Z`）。
- 执行目录：`codex-review/`（避免 `node --test` 默认子进程隔离触发 `spawn EPERM`）。
- 原始日志保存在工作区 `.tmp/parallel-order-verify/*.log`。

| 命令（cwd=`codex-review`） | 退出码 | 实测通过 / 失败计数 | 说明 |
| --- | --- | --- | --- |
| `node --check client.js` | 0 | 语法检查通过 | 无 stderr |
| `node test/dock-panel.test.mjs` | 0 | **38 ok / 0 not ok** | 第 38 条为 `ok - parallel section renders last inside the single review scroll container without nested window`（测试源码 `test/dock-panel.test.mjs` L776–852）；TDZ 静态门禁 `dock panel never reads a top-level const before its declaration` 与 `pendingFix` 空值守卫用例均 ok |
| `node test/par-batch.test.mjs` | 0 | **pass 8 / fail 0**（tests 8） | 与基线 8 一致 |
| `node test/par-read.test.mjs` | 0 | **pass 7 / fail 0**（tests 7） | 与基线 7 一致 |
| `node test/par-fix.test.mjs` | 0 | **pass 10 / fail 0**（tests 10） | 与基线 10 一致 |
| `node test/parallel-api.test.mjs` | 0 | **pass 6 / fail 0**（tests 6） | 与基线 6 一致 |
| `NODE_OPTIONS=--test-isolation=none node --test test/parallel-core.test.mjs` | 0 | **pass 14 / fail 0**（tests 14） | 与基线 14 一致；输出中 tests 14 为 `--test` 汇总计数（含子测试层级汇总口径），`✔` 用例明细与基线 14 一致 |

- 合计并行专项通过：dock-panel 新增位置断言 1 条通过（整文件 38/38 通过）；`par-batch` 8 + `par-read` 7 + `par-fix` 10 + `parallel-api` 6 + `parallel-core` 14 = **45 项并行专项测试全部通过，0 失败**。

### 81.2 独立 DOM 顺序与样式探针结论

- 探针脚本：`.tmp/parallel-order-verify/verify-order.mjs`；结果 JSON：`.tmp/parallel-order-verify/probe-result.json`；运行 `node .tmp/parallel-order-verify/verify-order.mjs` 退出码 0，**8/8 检查通过**。
- 关键行号（`client.js`）：
  - `CodexReviewParallelSection` 定义 L3235，外层 `section[data-codex-review-parallel-section="true"]` L3825–3835。
  - `reviewPane` L5843，`[data-codex-review-scroll]` L5851（style `{ flex: '1 1 auto', minHeight: 0, minWidth: 0, overflowY: 'auto' }`，props 无 `key`/`parallelData` 重挂载）。
  - 滚动容器子节点源码顺序：`ledgerBlock` L5926 → `isLocal ? null : discussionsBlock` L5927 → `resumeInfo ? h('div', … 'data-codex-review-resume-note')` L5928–5942 → `parallelHasRunNow ? h('div', { key: 'codex-review-parallel-tail', 'data-codex-review-parallel-tail': 'true' })` L5943–5956（内嵌 `h(CodexReviewParallelSection, …)` L5951）。
  - 滚动容器闭合于 L5957 前（`parallel-tail` 三元结束于 L5956），底部标准操作区 IIFE 紧随其后 L5958–6110（本地按钮容器 L6011–6013，PR 按钮容器 L6107–6109，`style` 含 `flex: 'none'`、`marginTop: 14`、顶部分隔线），确认底部标准按钮位于 `[data-codex-review-scroll]` **之外且 DOM 顺序在其下方**。
  - `logsPane` 定义于 L6206，`tabButton` 调用仅 `tabButton('review', '代码审查')`（L6569）与 `tabButton('logs', '轮次与日志', logCount)`（L6570），无第三 tab；并行区块仅在 `reviewPane` 内。
- 探针实际求值 `[data-codex-review-scroll]` 子参数列表（非仅正则索引）覆盖 4 种场景：
  1. PR + `resumeInfo` + 并行 run：`header/source fragment → step-bar → style → ledgerBlock → discussionsBlock → resumeInfo → parallel-tail`，`parallel-tail` 为最后一个非 `null` 子节点。
  2. PR 无 `resumeInfo` + 并行 run：`parallel-tail` 紧跟 `discussionsBlock` 之后且为最后非 `null` 子节点。
  3. 本地模式 `isLocal=true`（`discussionsBlock` 为 `null`）+ 并行 run：`ledgerBlock → resumeInfo → parallel-tail`，无 `discussionsBlock`，`parallel-tail` 仍为最后非 `null` 子节点。
  4. 无并行 run（`parallelHasRunNow=false`）：子数组不含 `parallel-tail`（条件渲染返回 `null`），零占位节点。
- 样式与滚动重置检查：
  - `parallel-tail` 外层 wrapper style 仅 `marginTop/paddingTop/borderTop`（`2px dashed`），`CodexReviewParallelSection` 根 `section` style 仅 `padding/marginBottom/borderBottom/color/fontSize/lineHeight/minWidth/boxSizing/overflowWrap`；两者均**无 `maxHeight`、无 `overflowY`、无 `flex:'none'`**。祖先链中审查区仅 `[data-codex-review-scroll]`（`overflowY:'auto'`）一层纵向滚动容器。
  - 全文 `scrollTop` 仅出现于 L5259、L5265、L5273 的**日志面板自动滚动 effect**（依赖 `[logCount, prUrl, activeTab]`），无任何 `scrollTop = 0` 或随 `parallelData` / `parallelHasRun` 变化重置 `scrollTop` 的源码。
- 未修改任何生产代码与 `test/*.mjs`；未发现测试断言失败或疑似生产代码缺陷。

### 81.3 桌面 profile 插件 Junction 指向结果

- 路径：`C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review`
- `fs.realpathSync` 与 `fs.lstatSync` 实测：`isSymbolicLink: true`，`realpath = D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review`，`realpath(.../client.js) = D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review\client.js`，与工作区 `client.js` 同一文件（`matchesWorkspace: true`）。
- `fsutil reparsepoint query` 输出（`.tmp/parallel-order-verify/logs/fsutil-junction.log`）：Reparse Tag `0xa0000003`（Mount Point），`Substitute Name: \??\D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review`，`Print Name: D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review`。
- 未修改桌面全局 profile 任何文件或配置；因 Junction 直连工作区，用户重载 DSH（或重新打开/刷新插件面板触发重载）即可加载最新 `client.js`。

### 81.4 真实 DSH 渲染冒烟限时尝试、命令与原始错误（≤90 秒门禁）

本轮限时尝试总计约 **42 秒**（分段 8s + 17s + 16s 及一次 8s 端口探测，单段均在限时内；原始日志在 `.tmp/parallel-order-verify/logs/`）：

1. **Node `child_process.spawnSync` 直接启动 Chrome**（12s timeout）：
   - 命令等价：`spawnSync("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new","--no-sandbox","--disable-gpu","--user-data-dir=.../.tmp/parallel-order-verify/chrome-spawn","--dump-dom","about:blank"], { timeout: 12000 })`
   - 结果（`logs/spawnSync-chrome.json`）：`status: null`，`error.code: "EPERM"`，`error.message: "spawnSync C:/Program Files/Google/Chrome/Application/chrome.exe EPERM"`（`node:internal/child_process` `spawnSync` 层拒绝创建子进程）。

2. **经外层 bash 启动隔离 DSH Web Host 并尝试 Chrome 渲染**：
   - 首次命令：`ELECTRON_RUN_AS_NODE=1 DSH_HOME="$OUT/dsh-home" CODEX_REVIEW_STATE_DIR="$OUT/state" timeout 22 "D:/Program Files/DSH/DeepSeek Harness.exe" web --no-open --host 127.0.0.1 --port 59539` → 8s 内 `host.err.log` 报 `Error: Cannot find module 'D:\BaiduSyncdisk\project\DSH插件\代码审查\web'`。原因：当前 agent 沙箱环境继承了 `ELECTRON_RUN_AS_NODE=1` 或 MSYS bash 环境将其带入，Electron 以 Node 模式运行并把 `web` 当作 CommonJS 模块路径解析。
   - 第二次尝试：`env -u ELECTRON_RUN_AS_NODE DSH_HOME="D:/.../.tmp/parallel-order-verify/dsh-home" CODEX_REVIEW_STATE_DIR="D:/.../state" timeout 25 "D:/Program Files/DSH/DeepSeek Harness.exe" web --no-open --host 127.0.0.1 --port 59539`（不传 `ELECTRON_RUN_AS_NODE=1`）→ 15s 内 `host3.log` 与 `host3.err.log` 均为空，`127.0.0.1:59539` 未监听（未输出 token URL）；在另一端口 `59540` 用 `curl` 探测 8 秒，HTTP 状态均为 `000`（连接未建立），隔离 host 未能在本沙箱完成监听启动。因此未能进入浏览器页面加载阶段。

3. **经外层 bash 直接启动真实 Chrome（Windows 路径 `cygpath -m` 规避 MSYS 路径误解）**：
   - 命令 1：`timeout 10 "C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --no-sandbox --disable-gpu --user-data-dir="D:/BaiduSyncdisk/project/DSH插件/代码审查/.tmp/parallel-order-verify/chrome-win-about" --dump-dom about:blank`
     - 退出码：`-36863`；完整关键 stderr（`logs/chrome-about3.err.log`）：
       ```
       [1231/190623.284:ERROR:third_party\crashpad\crashpad\client\crashpad_client_win.cc:431] OpenProcess: 拒绝访问。 (0x5)
       [46296:55476:1231/190623.415:FATAL:mojo\public\cpp\platform\platform_channel.cc:112] Check failed: . : 拒绝访问。 (0x5)
       [1231/190623.415:ERROR:third_party\crashpad\crashpad\client\crashpad_client_win.cc:145] crash server failed to launch, self-terminating
       ```
   - 补充尝试（加 `--disable-breakpad --no-zygote --single-process`）亦失败（退出码 21，`crashpad_client_win.cc:431 OpenProcess: 拒绝访问。 (0x5)`）。
- **阻断原因定性**：当前 Windows 沙箱禁止 `child_process.spawnSync` 派生浏览器进程（`EPERM`），且即便绕过 Node 派生经 bash 拉起 Chrome，其 crashpad 服务端进程创建与 Mojo 平台通道句柄打开仍被 OS/沙箱策略拒绝（`OpenProcess: 拒绝访问 (0x5)`，crash server self-terminating，退出码 `-36863`）。与 §80 记录的环境阻断一致。
- **未完成的真实浏览器项**（均无真实浏览器证据，未预写通过）：真实 DSH 中「代码审查」面板真实挂载与控制台零异常（`Runtime.exceptionThrown` / `console.error`）、并行区块在 359px 窄栏与浅/深主题下的视觉与无横向溢出、点击并行受控动作（`[data-codex-review-parallel-action]`）及状态轮询后真实 `scrollTop` 保持与滚动手感截图、六个 `data-sc` 原型场景浏览器切换。

### 81.5 最终结论与放行边界

1. **自动化静态与直接测试通过**：`node --check client.js` 退出 0；`dock-panel.test.mjs` **38/38 ok**（含新位置测试 L776–852、TDZ 与 `pendingFix` 门禁）；`par-batch` **8/8**、`par-read` **7/7**、`par-fix` **10/10**、`parallel-api` **6/6**、`parallel-core` **14/14** 全部通过、0 失败；独立 DOM 顺序探针 **8/8** 通过。
2. **真实 DSH 浏览器渲染冒烟未完成，不可替代放行**：因环境 crashpad `OpenProcess(0x5)` 拒绝访问与 `spawnSync EPERM` 阻断，未获得真实浏览器挂载、控制台零异常、359px/浅深主题视觉与真实滚动手感证据；按 `codex-review/AGENTS.md`「失败即阻断」规则，自动化通过不得作为最终放行依据。后续需在非受限本机环境（参考 §80.4 隔离 profile 副本同步流程）补做真实 Chrome/CDP 冒烟并留存截图与控制台记录。
3. **桌面 profile 插件 Junction 已指向工作区**：`C:\Users\a\.dsh\profiles\desktop\node_modules\dsh-plugin-codex-review` → `D:\BaiduSyncdisk\project\DSH插件\代码审查\codex-review`（已核对一致），**用户重载 DSH 即可加载新 `client.js`**。
