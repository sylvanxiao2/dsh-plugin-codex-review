# 代码审查插件测试报告

> 被测版本：`dsh-plugin-codex-review` 1.0.0（含 v1.4 PR 自动修复与审查说明评论、v1.5 真实 DSH 模型选择接线修复、v1.6 PR 审查历史、v1.7 本地审查 API 与默认隐藏聊天控件、v1.8 代码审查页 PR 自动识别/自动开始与手动入口保留、v1.9 PR 面板渲染隔离、v2.0 Codex 拒绝模型自动回退、v2.1 可见审查模型与额度耗尽回退、v2.2 DSH 模型目录读取修复、v2.3 多 PR 列表、v2.4 完整 PR URL 去重、v2.5 审查模型下拉框主题一致、v2.6 列表位置纠偏与选中 PR 作用域、v2.7 撤销并列侧栏并改为内置 PR 卡片动作、v2.8 PR 面板按上下文显示、v2.9 PR 面板只在代码审查页显示，以及 **v3.0 PR 审查面板内嵌右侧栏 tab + 卡片状态徽标，修复切 PR 后浮窗卡旧 PR**）  
> 对应文档：[PRD v3.2](./PRD.md) · [测试用例集](./TEST_CASES.md) · [交互原型](./prototype.html) · [内嵌方案设计](./PR审查面板内嵌方案设计.md)  
> 执行日期：2026-12-17（v1.x–v2.9 回归）／2026-12-18（v3.0 静态回归）／2026-12-19（v3.0.1 打开入口修复静态检查）｜ 环境：Windows 11 / Node.js v24.22.1 / Git 2.56.0 / DSH Electron GUI `http://127.0.0.1:65459`

## 1. 结论

> **阅读说明（2026-12-20，v1.0.0 发布审查）**：以下 v1.4–v3.3 段落是历史验收记录，其中“自动修复默认开启 / 自动推送 / 旧版右侧栏 tab”等描述是当时版本的行为，不代表当前默认值或当前界面。当前发布版本默认只读（`autoFix=false`、`prAutoFix=false`、`allowReviewBypass=false`），PR 详情原生右栏内嵌双 Tab 面板，模型发起的工具始终只读；以本报告顶部“v1.0.0 发布前审查”和 README 为准。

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

### 2.3 交互原型（6 个场景）

- 1440×900 初始桌面视图、入口打开、dialog/aria 语义，无页面异常；截图 [prototype-desktop.png](./assets/prototype-desktop.png)。
- Codex 完整流程到 `awaiting_merge`，验证修复提交、第一次点击仅进入二次确认、返回、再次确认合并、展开详情显示 findings 与日志。
- DSH 自动回退场景完成到 `awaiting_merge`，显示 DSH 引擎。
- 非 Git 场景显示橙色提示，输入有效 Git 路径并切换后恢复可审查。
- 运行中取消、Esc 与关闭按钮。
- 390×844 窄屏面板不超出视口；截图 [prototype-mobile.png](./assets/prototype-mobile.png)。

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

## 6. 复现

```powershell
npm --prefix codex-review test
```

原型测试若未找到 Chrome/Edge 会输出 `PROTOTYPE_TEST_SKIPPED` 并跳过；可用环境变量 `CHROME_PATH` 指定浏览器。测试产物只写入临时目录或 `docs/assets/`。
