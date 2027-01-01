# 代码审查插件 PRD

> 产品：DSH 代码审查（`dsh-plugin-codex-review`）
> 文档版本：v3.10.3（**PR 讨论修复状态与计数调查及前端修复：手动选择「修复中」后任务 running→done/partial/failed 且 choice==='during' 自动清除归「修复后」；显式 before/after 保留；终态后手动再点「修复中」查看过程不被后续轮询覆盖，末步「完成」标 done ✓ 不再 active；再次修复→终态仍复位，PR 切换重置；点击「读取未解决讨论」在请求前立即跳「修复前」，失败也停留并显示可读错误，过期响应隔离保留。自动化与真实隔离 DSH + Chromium 冒烟已通过，见下方 v3.10.3 变更记录、§5.11/§5.12、§9、FR-25/FR-26、§10 验收项 47/59/60、[测试用例集第 57 节](./TEST_CASES.md) 与 [测试报告 §77](./TEST_REPORT.md)**；风险：计数以最终 GitHub 刷新为准，不把本地 state.message 当作 GitHub 已 resolve 的证据；以下为历史版本说明：**v3.10.2 PR 讨论修复自动恢复（需求同步）：PR 详情面板首次进入、离开重进、PR 切换、浏览器刷新/「刷新状态」与轮询时自动从 `state/auto` 顶层 `discussion` 快照恢复讨论修复状态与默认分类，无需再手动点「读取未解决讨论」；自动同步只读消费 `state/auto`，不自动调用 `discussions`/`fix-discussions`，不触发模型/Git/GitHub 写；显式「读取未解决讨论」保留为兜底；未读取的 idle 快照 `threads=null` 不误报空态；默认分类随状态且不覆盖用户手动选择（v3.10.3 已修订手动 during 终态复位）；PR 切换/过期响应隔离，异常保留旧态或可读错误（历史实现与验收状态见下方 v3.10.2 变更记录、§5.11、§5.12、§9、FR-25、§10 验收项 47/59 与 [测试用例集第 56 节](./TEST_CASES.md)**；以下为历史版本说明：**v3.10.1 缺陷修复：DSH 0.4.0-rc.2 下 PR 讨论修复面板「全部修复」失效——根因 `inject` 对象写法导致插件宿主 pending、PR API 落入 405；已实现并通过自动化测试、隔离宿主验证与 QA 真实浏览器「全部修复」点击冒烟（隔离环境，点击到达插件 handler 返回前置条件 500，非 405；夹具与生产实机复验限制见 §74），详见下方 v3.10.1 变更记录、§9 与测试报告 §74**；v3.10.0 控制面已实现：**控制面/API/UI 与受控自动化已实现，受控测试 49/49 通过；真实 git worktree/model/spawner/integrationEngine/DSH subagent 执行器尚未接线，真实宿主与真实浏览器 359px/主题验收待完成**（详见测试报告 §78，默认 `parallel.enabled=false`/`exposeParallelControls=false` 时旧流程零变化）；v3.10.0「代码审查 × 星阵并行化」为提案增量：§2.2 G10、§2.3、§4.4、§5.13、FR-27~FR-29、§7.7、§8.11、§9、§10 验收项 50–58、§11、§12 M5–M8，测试用例第 51–54 节，设计文档 `docs/审查并行化方案设计.md`，原型 `docs/原型.html?proto=rounds` 的 `par-batch` / `par-review` / `par-review-degraded` / `par-fix` / `par-integrate` / `par-conflict` 六个 `data-sc` 场景；发布版 1.0.0；v3.9.1「本地工作区审查复用共享 DockPanel 窗口」见 §5.12、FR-26、验收项 48–49、测试用例第 50 节；v3.9.0「普通对话审查弹层收敛为单本地工作区模式」与只读审查 4 项修复见 FR-25、FR-26、验收项 48、测试用例第 49 节、测试报告 §70；v3.8.11「PR 讨论修复分类持续状态」与「普通对话审查面板对齐 PR 右侧审查窗口」见 FR-25、FR-26、验收项 47–48、测试用例第 48 节、提案原型 `docs/审查轮次与日志原型.html`；v3.8.10「PR 未解决讨论修复闭环」已实现并通过专项测试与真实 DSH 交互冒烟，见 FR-24、验收项 46、测试报告 §66；v3.8.9「本地 diff 送审文本 UTF-8 分块解码与头部保留」见测试报告 §65；v3.8.8「DSH 修复模型支持删除已提交文件与新建文件」已实现并通过全量测试与真实 DSH 渲染冒烟；v3.8.7「面板内本地解决分支冲突」文档、原型与测试用例已同步，生产实现与验证见测试报告；v3.8.6「修复更新分支在内容冲突时无效」已实现并通过全量单元测试与真实 DSH 渲染冒烟；v3.8.4「修复无需修改仍报错」已实现并通过全量单元测试与真实 DSH 渲染冒烟；v3.8.4 补强（2026-12-23 20:47）新增摘要证据兜底与 Codex 回退显式字段边界；v3.8.3「建议目标文件不存在时自动标记为过期并禁止定向修复」已实现并通过门禁；v3.8.2「手动定向修复跳过误报旧片段」稳定性修复；v3.8.1「check-fix 存在时保留底部标准操作」缺陷修复；v3.8.0「面板冲突感知与更新分支」方案A已实现并通过门禁；v3.7.1「修复问题」请求反馈横幅缺陷修复已实现；v3.7.0「修复问题」按钮替换「继续修复」已同步；v3.6.16 生产对齐原型交互语义已实现；v3.6.15 一键修复全部非阻塞建议已实现；v3.6.14 统一原型入口收敛（原型阶段）已实现；v3.6.13 修复模型设置下拉样式和选项已实现 + v3.6.12 Codex 修复失败/无改动自动回退 DSH 模型已实现 + v3.6.11 手动定向修复推送失败支持重新推送（需求调整）已实现 + v3.6.10 自动修复失败原地重试已实现 + v3.5.1 已实现基线 + v3.6.0 非阻塞建议手动定向修复已实现 + v3.6.1 推送失败重新推送已实现 + v3.6.2 本地审查仓库解析修复已实现 + v3.6.3 待修复状态继续修复已实现 + v3.6.4 检查修复大日志经 stdin 传递修复已实现 + v3.6.5 真实 DSH 会话目录解析修复已实现 + v3.6.6 检查失败证据不足继续检查并尝试修复已实现 + v3.6.7 审查面板默认显示当前会话工作区目录已实现 + v3.6.8 Codex 模型下拉方案确认（文档/原型/测试用例已同步，生产实现待开发） + v3.6.9 本地审查三分区工作台方案确认（文档/原型/测试用例已同步，生产实现待开发）） ｜ 状态：v3.10.0 并行化**控制面/API/UI 与受控自动化已实现并通过 49/49 联合测试（见测试报告 §78）；真实执行器接线与真实宿主/浏览器验收待完成，不宣称全项通过或真实宿主已验收**；v3.5.1 已实现基线（代码审查页 PR 自动识别与自动开始 + 手动入口保留 + 自动修复闭环 + 审查历史 + 内置 PR 卡片审查动作 + 完整 URL 去重 + 本地审查 Host API + PR 面板渲染隔离 + 审查模型可见可配 + Codex 额度耗尽自动回退 + 检查失败自动修复 + 暂停/续审/终止 + 面板主题自适应 + **PR 详情原生右栏内嵌双 Tab 面板；自动修复默认关闭、需显式开启；模型工具始终只读；发布包契约测试；轮次问题台账与可读日志；轮次用尽后同一任务追加预算继续修复（v3.7.0 起按钮语义由「修复问题」替换）；真实 DSH 运行时渲染稳定性修复**）；v3.6.0 **「非阻塞建议手动定向修复」已实现**（自动化回归与真实 DSH 渲染冒烟见 [测试报告 §19](./TEST_REPORT.md)）；v3.6.1 **「推送失败后重新推送并续跑复审」已实现**（自动化回归与真实 DSH 渲染冒烟见 [测试报告 §20](./TEST_REPORT.md)）；v3.6.2 **修复本地审查误用全局旧仓库路径**（按会话隔离仓库路径、失效路径回退会话目录、唯一嵌套仓库自动识别、拒绝远端链接、空态刷新不再误报读取失败；见 [测试报告 §23](./TEST_REPORT.md)）；v3.6.3 **「待修复状态继续修复」已实现**（`issues_found` 且自动修复开启、仍有待处理阻塞时，可直接沿用最新审查结论继续自动修复，不追加预算、不重新调用审查模型、不新建任务；见 [测试报告 §22](./TEST_REPORT.md)）；v3.6.4 **修复 Windows 下检查修复调用 Codex 时大日志导致 `spawn ENAMETOOLONG`**（所有 Codex 提示词统一经 stdin 传入，不再放入命令行参数；见 [测试报告 §24](./TEST_REPORT.md)）；v3.6.5 **修复真实 DSH 会话目录解析**（对话顶部代码审查从 DSH 标准 session hooks 解析当前会话 cwd，不再误用 Host `process.cwd()` 导致「当前目录不是 Git 仓库」误报；见 [测试报告 §25](./TEST_REPORT.md)）；v3.6.6 **修复检查失败「证据不足」直接停止修复**（从日志证据提取候选文件、未识别到文件时回退 PR diff，继续检查仓库并尝试最小修复；只有非代码故障直接阻断；见 [测试报告 §26](./TEST_REPORT.md)） ；v3.6.7 **审查面板默认显示当前会话工作区目录**（输入框可见默认目录，只有显式填写其他本地仓库才保存按会话覆盖；见 [测试报告 §30](./TEST_REPORT.md)）；v3.6.8 **Codex 模型目录下拉方案确认**（生产实现待开发）；v3.6.9 **本地审查三分区工作台方案确认**（代码审查 / 审查日志 / 模型设置，过程时间线与问题台账；生产实现待开发）；v3.6.12 **Codex 修复失败自动回退 DSH 模型**（`engine=auto` 时修复超时、退出异常或未产生有效改动，自动切换当前会话所选 DSH 模型重试当前修复步骤，不新增轮次或预算；显式 `engine=codex` 仍不回退；见 [测试报告 §36](./TEST_REPORT.md)）；v3.6.13 **修复模型设置下拉样式和选项**（原生下拉选项改为不透明主题背景、DSH 模型保持单一合并 provider/model 下拉而非两个文本框、Codex 模型改为原生下拉并保留自定义校验；见 [测试报告 §37](./TEST_REPORT.md)） ｜ 更新日期：2026-12-31
> 关联材料：[测试用例集](./TEST_CASES.md)（v3.10.0 并行化新增第 51–54 节：TC-PAR-BATCH-01~06、TC-PAR-READ-01~08、TC-PAR-FIX-01~10、TC-PAR-UI-01~06） · [统一交互原型](./原型.html)（当前唯一交互原型，单文件自包含；顶部导航为「场景总览 + ①–⑦ 七个场景组 + 常规原型 · 主原型 + 常规原型 · CI 修复」；`?proto=rounds|main|ci` 三个模板可直达（分别对应轮次与日志、主原型、检查失败自动修复），`?proto=inline` 已移除；v3.10.0 并行化提案保留在 `?proto=rounds` 的六个 `data-sc` 场景：`par-batch`、`par-review`、`par-review-degraded`、`par-fix`、`par-integrate`、`par-conflict`）；历史名称注记：历史版本记录/测试报告中出现的 `prototype.html`、`审查轮次与日志原型.html`、`PR审查面板双Tab原型.html`、`PR审查面板内嵌原型.html`、`_build_unified_prototype.mjs` 均为已清理的历史名称/命令（旧文件已删除，旧链接与旧构建命令不再可用），当前唯一原型入口为 `docs/原型.html`（`?proto=rounds|main|ci`），以 [`./原型.html`](./原型.html) 为准 · [测试报告](./TEST_REPORT.md) · [审查并行化方案设计（v3.10.0 控制面已实现，真实执行器/真实验收待完成）](./审查并行化方案设计.md)

**文档变更记录**

- **v3.10.3（2026-12-31，缺陷修复与文档同步；前端自动化、真实隔离 DSH + Chromium 冒烟均已通过，见 [测试报告 §77](./TEST_REPORT.md)）**：修复「勾选解决后一直停在『修复中』tab、『完成』步骤未打勾」与「点击『读取未解决讨论』应跳『修复前』」，并同步 PR 讨论修复状态与计数调查结论。① 根因：`discussionCategoryFor(status, choice)` 的手动 `choice` 永久优先，用户在 `running` 期间点「修复中」后即使服务端已终态（`status=done/partial/failed`、`progress.step=4`、最终 `message` 已写）也不会归回「修复后」；步骤条终态末步 `stepNo === discussionCurrentStep` 仍按 `active` 渲染、不显示 `✓`；旧 `loadDiscussions` 未显式切回「修复前」。`discussionCategoryGuardRef is not defined` 来自 14:04:05–14:04:33 磁盘编辑中间态（声明/effect 已删、`loadDiscussions` 引用尚在），14:04:33 后源码已无该符号（当前 `client.js` 出现次数 0）；旧浏览器窗口加载旧模块需刷新一次，当前源码不会再报。② 修复口径：`CodexReviewDockPanel` 顶层声明 `discussionStatusRef` 与 `syncDiscussionState`，所有讨论写入（`applySnapshot`、`applyEnvelope`、`fetchLocalState`、PR 切换 reset、`loadDiscussions`、`controlFixDiscussions`）统一经该函数；仅 `previousStatus==='running' && terminal && choice==='during'` 时清除手动选择归「修复后」，显式 `before/after` 保留；终态后用户手动点「修复中」查看过程不被后续轮询切走，再次启动修复（`running`）后又到终态仍会复位；PR 切换重置 ref 与手动分类。新增 `discussionTerminal`，终态且 `isLastStep && stepNo <= discussionCurrentStep` 时「完成」标 `done ✓` 不再 `active`。`loadDiscussions` 在 `if (!prUrl || discussionBusy) return;` 后、`await prApiData('discussions', ...)` 前立即 `setDiscussionCategoryChoice('before')`，读取成功/失败均停留「修复前」，失败显示可读错误；`requestUrl`/`activePrUrlRef.current !== requestUrl` 过期响应隔离保留。③ 计数口径与风险：服务端 `applyResolutions` 终态一次性写 `status/phase/progress/message` 并 `save`，无「message 终态但 status running」路径；但 PR `sylvanxiao2/strategy#67` GitHub 只读对照显示截图中的「提交 `8293e06` 已推送 / 4/12 / 已回复并解决 4 条」与 GitHub 事实不一致，未解决数 8→10→11→12 的增长来自 ChatGPT Codex connector 自动复审新评论/新线程，非插件写入。**计数以最终 GitHub 刷新为准，不把本地 `state.message` 当作 GitHub 已 resolve 的证据**；4/12 成功记录来源待查，本次只修前端状态展示与 tab，不宣称查清 4/12 成功判定。④ 验证：`client.js` `dc11a053…`；`npm test` 退出 0（80 `ok`、256 `PASS`）；隔离真实 DSH + Chromium `CHECKS 67 total, 67 passed, 0 failed`，`console.error`/`Runtime.exceptionThrown`/forbidden 全 0。详见 §5.11 第 8 条、§5.12 第 6 条、§9、FR-25/FR-26、§10 验收项 47/59/60、[测试用例集第 57 节](./TEST_CASES.md) 与 [测试报告 §77](./TEST_REPORT.md)。
- **v3.10.2（2026-12-31，需求补充/缺陷修复：PR 讨论修复自动恢复；文档已同步，实现见 task-12 的 `codex-review/client.js`，自动化与真实 DSH 只读验收待 QA，不宣称已通过）**：修复用户反馈「PR 详情页每次进入都要手动点『读取未解决讨论』才看得到讨论修复状态」。① 根因（实现背景）：后端 `pr-api.js` 的 `state`/`auto` 响应已返回顶层 `discussion` 快照，`discussion-fix.js` 已将逐线程状态持久化到 `discussions.json`；客户端旧实现 `prApi()` 只返回 `data.snapshot`、丢弃顶层 `discussion`，重进/切换 PR 后 `discussion=null`，轮询不触发；`loadDiscussions` 仅在显式读取时取到，且无条件把分类切回「修复前」。② 行为口径：客户端统一消费 `state/auto` 顶层 `discussion` 信封，首次挂载、离开重进、PR 切换、focus、刷新状态/刷新页面与轮询均自动恢复讨论状态与分类；自动同步只读消费 `state/auto`，不自动调用 `discussions`（非运行态该动作会请求 GitHub 并写盘）或 `fix-discussions`，不触发模型/Git/GitHub 写；显式「读取未解决讨论」保留为兜底；未读取的 idle 快照 `threads=null` 不误显示「当前没有可修复的未解决讨论」；默认分类随状态（`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前），用户手动分类不被轮询覆盖；PR 切换/过期响应隔离（A→B→A 不串），异常保留旧态或显示可读错误，控制台零异常。③ 文档同步：§2.2 G9、§4.1、§5.11、§5.12、§9（新增 state/auto 顶层 discussion 字段表）、FR-25/FR-26、§10 验收项 47 修订与新增 59；测试用例头部、§47/§48/§49 历史限制标注、TC-E2E-06/TC-RENDER-02/03 更新与新增 TC-RENDER-04、新增第 56 节 `TC-DISCUSS-RESTORE-01~12`；README「PR 未解决讨论修复」同步。④ 历史口径保留：v3.8.10/v3.8.11 中「需手动点『读取未解决讨论』才列出/才显示结果」「初始 0 线程」均为旧实现限制，已由本条修复并在测试用例标注为历史；旧实现记录不回改。详见 [测试用例集第 56 节](./TEST_CASES.md)。
- **v3.10.1（2026-12-31，缺陷修复，已实现；自动化、隔离宿主与 QA 真实浏览器点击冒烟均通过，隔离环境夹具限制与生产实机复验见 §74）**：修复 DSH 0.4.0-rc.2 下「PR 讨论修复面板点击『全部修复』无响应/失败」。① 缺陷现象：前端显示红色「✗ PR 审查服务请求失败（HTTP 405）」，`POST /codex-review/pr-api` 与 `/codex-review/api` 落到资源回退路由返回 405 `allow: GET, HEAD`；隔离 mock 曾实测前端点击链路本身正常（点击发出带 10 个 threadIds 的 fix-discussions），问题在插件宿主未激活。② 根因：`codex-review/index.js:9-12`（修复前）的 `export const inject = { required: ['tools','commands','llm','forge'], optional: ['forge:status','forge:actions','forge:code','forge:review','forge:discussion'] };` 为对象写法；DSH 0.4.0-rc.2 的 Cordis `Inject.resolve()` 把对象键直接当服务名，没有 required/optional 分组语义，DSH 启动诊断 `inactiveEntries()` 用 `Object.keys(fiber.inject)` 计算缺失服务得到 `required, optional`；宿主日志（`.tmp/retry-push-dsh/host.err.log`）报 `codex-review (dsh-plugin-codex-review): pending (waiting for services: required, optional)` 与 `dsh: warning: 1 entry did not activate`，插件宿主未激活，`pr-api.js:420-446` 的 `registerPrApiRoute`/`registerReviewApiRoute` 未执行。③ 修复：`codex-review/index.js:9` 改为 9 项 Cordis 字符串数组 `export const inject = ['tools', 'commands', 'llm', 'forge', 'forge:status', 'forge:actions', 'forge:code', 'forge:review', 'forge:discussion'];`（中间实测仅 4 项时 apply 报 `Error: cannot get property "forge:status" without inject`，故保留全部 forge 子服务）；新增 `test/inject-declaration.test.mjs`（2 用例）并在 `test/package.test.mjs` 顶部 `import './inject-declaration.test.mjs';` 使其进入 `npm test` 链；前端、PR API 路由与既有产品行为不变。④ 验证：直接运行新测试 tests 2 / pass 2 / fail 0；完整 `npm test` 退出码 0（274 个 PASS/✔，无 FAIL/AssertionError，末尾 `PR_DISCUSSION_FIX_TESTS_PASSED 22`，日志 `.tmp/retry-push-dsh/npm-test-inject-fix-final.log`）；隔离宿主 `host-inject-fix.err.log` 为空、`pendingLines: []`、`activationWarnings: []`，未认证 `POST /codex-review/pr-api` → 401，带登录 cookie 的 `/codex-review/pr-api` 与 `/codex-review/api` → 插件 handler JSON 400（非 405）；QA 真实浏览器点击「全部修复」端到端（隔离 DSH 0.4.0-rc.2 `127.0.0.1:59321` + Chrome CDP 59322，`run-smoke-verify.ps1`/`smoke-verify-fix-all.mjs`/`smoke-verify-evidence.json`）退出码 0、`allPass=true`（`finishedAt 2026-12-31T02:43:09.514Z`），面板真实挂载、基础交互与 trusted click 均通过；点击经前端真实 POST `/codex-review/pr-api`（`action:"fix-discussions"`、10 个 threadIds）到达插件 handler，因隔离环境无已完成审查记录返回 HTTP 500 插件 JSON 前置条件错误（`internal_error`「请先完成一次 DSH 审查，再修复 GitHub 讨论。」），不再是 405 `allow: GET, HEAD`；`Runtime.exceptionThrown=0`、console error=0、window error/unhandledrejection=0，仅有点击后预期 HTTP 500 的网络层 `Log.entryAdded`；面板快照与讨论列表使用页面内 fixture（非产品数据），未验到 preparing/running 与真实模型/GitHub 写入，生产/桌面真实数据实机点击待重启/重载 DSH 后由用户复验（详见 `TEST_REPORT.md` §74、`TEST_CASES.md` 第 55 节 `TC-INJECT-04`）。⑤ 生效条件：需重启或重载 DSH 使插件宿主重新激活；客户端（`client.js`）无需变更。⑥ 新增实现约束见 §9「插件宿主注入声明（v3.10.1）」。
- **v3.10.0（2026-12-31，控制面/API/UI 与受控自动化已实现，受控测试 49/49 通过；真实执行器接线与真实宿主/浏览器验收待完成）**：源自用户两项需求——「审查分 Agent、修复调用子 Agent 并行」；按用户要求**不新建 PRD 文件**，仅在现有 `docs/PRD.md` 做增量提案。当前已实现 `parallel-core.js`/`parallel-service.js`/`parallel-api.js`、`index.js` 的 `parallel.*` Config/同源路由/`codex_parallel`（opt-in）、`client.js`「并行编队」区与 4 个确定性测试文件（31 项并行专项 + 14 项 core 用例；8 文件 49/49 联合测试通过，见测试报告 §78）；**真实 git worktree/model/spawner/integrationEngine/DSH subagent 执行器尚未接线，真实宿主与真实浏览器 359px/主题验收未做，默认关闭时旧流程零变化，严禁宣称全项已通过**。① §2.2 新增 G10（并行化不弱化可信边界、默认关闭可回退）；§2.3 增补并行红线：`codex-review` 不直接调用星阵、不新增二者 RPC/源码依赖、不让子 Agent 再派生、不突破 DSH 并发硬上限 8、不承诺固定提速/无漏报、不并行写同一文件/同一工作树、v1 不自动解冲突、不 force push、不自动合并、首版本地工作区不做并行修复（列 P2）。② 新增 §4.4「并行化提案范围与阶段」：L1 多 PR 外层并行（首批）、L2 单 PR 只读审查分片（次批）、L3 PR 隔离副本并行修复与集中集成（后续），本地并行修复列 P2。③ 新增 §5.13 并行审查与隔离修复流程（多 PR 外层编排、单 PR 只读分片、隔离并行修复→集中集成→单次普通 push→独立复审），覆盖正常/失败/降级/取消/快照漂移路径。④ 新增 FR-27 多 PR 外层并行编排（每 PR 独立子 Agent/任务、复用现有审查 API；并发默认 4、硬上限 8；429 冷却降并发顺序重试不重复唤醒；单 PR 失败隔离、批次状态聚合；可按单 PR 或整批取消；不自动合并）、FR-28 单 PR 只读审查分片（冻结 `baseSha/headSha/diffHash`；文件/大文件 hunk 绝对行号拆片；默认最多 4 片/worker、硬上限 8；改动文件 ≥12 或 diff ≥40,000 字节才启用，否则单 Agent；全部完成且快照一致才聚合，否则 `partial/failed`，不判 `clean`、不自动修复/合并；去重指纹确定、保留最高严重级与来源；同片自动重试 ≤1，之后重试失败分片或回退单 Agent 完整审查；漂移重启；取消无结论；分片只读不写文件）、FR-29 隔离并行修复与集中集成（仅 PR 模式；仅 `open/still_open` 阻塞项；按独占文件路径分组、同文件 findings 同一 unit、禁止同文件并发写；默认最多 4 worker、硬上限 8；每 unit 独立 worktree/branch；集中集成串行应用、不自动解冲突；冲突/应用失败/测试失败不提交不推送不标 `resolved` 并保留现场；全通过后一次完整测试→单一集成提交→普通 push 一次（`headSha` 校验、不 force、不自动合并）→一轮独立只读复审，只有复审未再报告才 `resolved`；并行修复计 1 轮、现有 10 轮预算不变；取消不推送；单写者/目标锁）。⑤ 新增 §7.7 并行化数据契约（`parallelBatch`、`parallelReview`（shards/aggregate/snapshot）、`parallelFix`（units/integration）与状态枚举/不变量/错误码，现有单 Agent 字段不变）、§8.11 并行编队交互（仅存在并行 run 时显示「并行编队」区，默认关闭不改变旧 UI；多 PR 批次视图、分片/修复单元进度、隔离 worktree 标识、失败横幅与「重试失败分片 / 回退单 Agent」「仅重试失败单元 / 改为串行修复」、集成/推送/复审时间线；359px 窄栏与浅/深色；原型 `docs/原型.html?proto=rounds` 六个 `data-sc` 场景 `par-batch`、`par-review`、`par-review-degraded`、`par-fix`、`par-integrate`、`par-conflict`）、§9 并行 NFR、§10 验收项 50–58、§11 并行风险行与缓解、§12 里程碑 M5–M8 与出口条件。⑥ 关联材料新增 `docs/审查并行化方案设计.md`（接口/状态/算法以其为准并与本文同步评审）、原型并行场景与 `docs/TEST_CASES.md` 第 51–54 节（`TC-PAR-BATCH-01~06`、`TC-PAR-READ-01~08`、`TC-PAR-FIX-01~10`、`TC-PAR-UI-01~05`）。公开包版本仍为 1.0.0；v3.9.1 及之前历史说明全部保留。详见 §4.4、§5.13、FR-27~FR-29、§7.7、§8.11、§10 验收项 50–58、§12。
- **v3.9.1（2026-12-31，缺陷修复/界面一致性，已实现；自动化测试通过，真实 DSH 双入口冒烟待验收）**：修复普通对话顶部「代码审查」弹层未复用 PR 审查窗口的问题。旧对话入口内嵌 `CodexReviewPanel`（v3.6 起的独立实现：仓库路径/引擎/DSH 模型/Codex 模型/自动修复轮次纵向堆叠，无 Dock 的 Tab、步骤条、轮次/问题区与状态横幅），而「代码审查」页 PR 详情使用 `CodexReviewDockPanel`；两者只共享 `ModelSettings` 与配置接口。本次保留 `CodexReviewConversationDialog` 单本地入口（仍无 PR 模式切换/PR 链接/打开 PR），但 `createTrigger(Panel, DockPanel)` 把对话弹层内嵌目标切到共享 `CodexReviewDockPanel` 的 `mode:'local'`：`createTrigger` 在 `createPrOverlay` 解构 `DockPanel` 之后创建；本地模式复用 Dock 的「代码审查 / 轮次与日志」双 Tab +「模型设置」入口、状态徽标/横幅与步骤条、轮次时间线与问题/日志区（缺 `reviewRounds/fixRounds` 时客户端从 `round/findings/summary/commits` 派生），并保留本地仓库路径输入+切换（按会话 key、候选路径校验、过期响应丢弃）、开始/重新审查、取消、刷新、`awaiting_merge` 两步确认合并（`confirmed:true`）与暂不合并。本地首开只调用 `reviewApi('state')` 不自动开始审查，仅 `status==='running'` 时 1500ms 轮询本地状态；所有本地动作走同源 `/codex-review/api`，绝不调用 `prApi`/`prApiData`。PR 专属的讨论修复卡片、暂停/终止、fix-blocking、fix-all-advisories、update-branch、resolve-conflict、retry-push、fix-advisory 及对应弹窗在本地模式不渲染且不执行；PR 路径保持原有 auto/1500ms/focus 探新/discussions 条件轮询。旧 `CodexReviewPanel`/`createPanel` 暂保留供 legacyOverlay 回退，`registerPrReviewTab`/`createPrDock` 不变。自动化：新增 `test/local-review-window.test.mjs`（9 组静态/运行断言）并更新 `test/dock-panel.test.mjs`；dev-coder 报告 `npm test` 退出码 0。真实 DSH 本地弹层与 PR dock 双入口渲染/控制台零异常由后续 QA 验收并写入测试报告新章节，本文档不提前宣称通过。见 §5.12、FR-26、§10 验收项 48–49、[测试用例集第 50 节](./TEST_CASES.md)。
- **v3.9.0（2026-12-30，收敛与质量修复，已实现并通过全量测试与真实 DSH 冒烟）**：按用户反馈「为什么会有两种？留一种本地工作区就可以了吧？对话页面里只要留正常的就行，但是跟代码审查窗口功能尽量保持一致」，取消 v3.8.11 普通对话审查弹层中的「PR 审查窗口 / 本地工作区」模式切换与 PR 链接输入，对话页只保留 `CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`）内嵌本地工作区审查面板；PR 审查窗口仍由「代码审查」页右栏的 `CodexReviewDockPanel` 提供，共享头部状态、轮次日志与模型设置文案和样式，避免误引导与双实现。同步修复只读代码审查发现的 4 项问题：讨论修复运行态接入既有条件轮询、`prApiData` 空值防护、PR 切换清空解冲突弹层状态、GitHub 回复/解决失败与「复审未确认」区分展示（`failed` 状态与 `github-error` 结果行）；修复静态 TDZ 门禁误报与 PR 窗口解构丢失事故。详见 §5.12、FR-25/FR-26、§10 验收项 48、[测试用例集第 49 节](./TEST_CASES.md) 与 [测试报告 §70](./TEST_REPORT.md)。公开包版本仍为 1.0.0。
- **v3.8.11（2026-12-30，需求新增，已实现并通过全量测试与真实 DSH 交互冒烟）**：按用户两张截图与澄清落地两项能力。① **PR 讨论修复分类持续状态**：v3.8.10 已实现讨论修复闭环，但状态只在完成后的 `lastRun` 中一次性出现，用户无法在修复过程中看到逐条进度与分类结果；v3.8.11 改为「修复前 / 修复中 / 修复后」三类组织，服务端在 `fix-discussions` 每个关键步骤（准备副本、修复模型、独立复审、逐条回复/解决、完成）把每条讨论的 `threadStatus` 与动作/理由持久化到 `state.discussion`，面板 1.5s 轮询同步，运行中禁用勾选与修复按钮；每条讨论行内直接显示「正在隔离副本中修复此条讨论」「等待修复模型处理（队列第 N 条）」「复审已确认，正在回复并标记解决…」「已确认修复 · 已回复并解决」「复审未确认已解决：<理由>」等持续状态，不再需要点「读取未解决讨论」才看到结果；「读取未解决讨论」仅用于重新从 GitHub 拉取最新列表。② **普通对话「代码审查」统一审查弹层**：普通对话点击顶部「代码审查」后打开统一弹层 `CodexReviewUnifiedDialog`（`data-codex-review-dialog=unified`），直接复用与代码审查页右侧一致的 `CodexReviewDockPanel`（PR 审查窗口：`代码审查 / 轮次与日志` 双 Tab、审查步骤条、轮次时间线与问题台账、模型设置、状态横幅与标准操作），并保留「PR 审查窗口 / 本地工作区」模式切换，本地模式内嵌原本地审查面板且保持会话 cwd 解析与按会话仓库路径隔离；PR URL 来自当前选型、已保存 PR 链接或会话存储，允许在弹层内直接填写 PR 链接切换审查对象。提案原型见 `docs/审查轮次与日志原型.html` 的 v3.8.11 场景，详见 FR-25、FR-26、§5.11–5.12、§10 验收项 47–48 与 [测试用例集第 48 节](./TEST_CASES.md)；验证证据见 [测试报告 §68](./TEST_REPORT.md) 与 §69。公开包版本仍为 1.0.0。
- **v3.8.10（2026-12-28，需求增补，已实现并通过专项测试与真实 DSH 交互冒烟）**：PR 详情右栏新增「PR 讨论修复」卡片，读取 GitHub PR **全部**未解决审查讨论（包括已过时线程，以 `line ?? originalLine` 回退显示原行号）；用户逐条勾选后修复所选，或一键修复全部。修复复用 DSH 审查隔离工作副本、已有修复锁、测试、普通推送与独立只读复审；只对复审明确确认 `resolved:true` 的线程回复修复提交 SHA 并标记解决，未确认项保持未解决，GitHub 操作失败如实进入部分完成。新增 `discussion-fix.js`、`discussions` / `fix-discussions` PR API、持久化状态与专项测试 `test/pr-discussion-fix.test.mjs`，详见 FR-24、§10 验收项 46、[测试用例集第 47 节](./TEST_CASES.md) 与 [测试报告 §66](./TEST_REPORT.md)。公开包版本仍为 1.0.0；与 v3.8.9（diff UTF-8 分块解码修复，测试报告 §65）连续编号。
- **v3.8.8（2026-12-28，缺陷修复，已实现并通过全量测试与真实 DSH 渲染冒烟）**：修复 PR `sylvanxiao2/livops-stack#57` 的阻塞问题「commits ~40 internal Excel workbooks under `ops-share-data/` containing staff/anchor names, Douyin account identifiers and revenue figures」时，DSH 修复模型只能返回文本替换 `oldText/newText`，无法删除已提交的二进制工作簿或新建 `.gitignore`，只能报「DSH 模型未提出可应用的代码修改」并停在 `blocked`。新能力：① `DSH_FIX_SYSTEM_PROMPT` 支持 `{"file":"...","delete":true}` 删除已提交文件与 `{"file":"...","create":true,"newText":"..."}` 新建文件，并要求删除数据文件时同步新增/追加 `.gitignore` 规则而不是只改 `manifest.json`；② `collectFixContext` 对二进制文件标注 `--- BINARY FILE ---` 及删除写法，暴露 `.gitignore` 内容/不存在提示，并列出 `--- FILES AVAILABLE FOR DELETION ---`（来自 PR 新增文件与 `git status` 的二进制候选，≤80 个）；③ `applyModelEdits` 支持 `delete`/`remove` 与 `create`/`add`（兼容 `action`/`operation` 别名），编辑上限由 40 提到 120，删除前经 `resolveRepoFile`、新建前经 `resolveRepoCreateTarget` 校验仓库边界与 `.git` 保护，冲突时跳过并记录可读原因；④ `runDshFix` 接受含删除/新建的 `edits` 并计入已变更文件。新增 FR-23、§10 验收项 45、§11 风险行、[测试用例集第 45 节](./TEST_CASES.md) `TC-FIX-FILE-OPS-01~05`、`test/fix-delete-files.test.mjs` 与 [测试报告 §64](./TEST_REPORT.md)；`npm test` 全量退出码 0，桌面真实 DSH PR 详情渲染冒烟零异常、面板挂载可见且基础交互无新增异常。
- **v3.8.7（2026-12-28，需求新增，原型已确认）**：用户反馈「与 main 有冲突」且平台不提供自动更新分支方式（`branchUpdates: []`）时，在代码审查面板里无法继续处理；要求不用跳到 PR 页面或本地手动合并，直接在面板内解决冲突并继续审查。新增「解决冲突」入口：① 仅在真内容冲突（`mergeability === 'conflicting'` 且 `branchUpdates` 为空）、任务非 `running`、非 `readOnly` 时，于冲突横幅**上方**显示简洁按钮「解决冲突」；横幅只保留「⚠ 与 main 有冲突」；底部标准操作区不再重复显示外链或解冲突按钮。② 点击按钮弹出二次确认（正文「本地合并 base 并普通推送，完成后自动复审。」，按钮「取消 / 解决冲突」），确认后按钮禁用显示「解决冲突中…」、横幅切换蓝色进度态「正在解决冲突」。③ 服务端 action `resolve-conflict` → `startPrResolveConflict`：在当前 PR 的隔离工作副本中按 `headSha` 校验快照新鲜度，`fetch` base 最新提交并执行 `git merge --no-commit --no-ff <baseHead>`，仅收集 `diff --name-only --diff-filter=U` 的冲突文件（上限 20 文件 / 90,000 字符 / 拒绝二进制），按 `<<<<<<< / ======= / >>>>>>>` 区块精确替换由模型给出的 `hunks`，校验无残留冲突标记后 `git add` + `git commit -m "merge(codex-review): resolve conflicts with <baseBranch>"`，再次核对远端 head 未漂移，只做**普通 push（不 force push、不改写 PR 历史、不自动合并 PR）**，推送成功后在同一任务上自动执行一轮复审（`resume:true, expectedHead: 新 head`），不重跑审查模型、不新建任务、不消耗自动修复 10 轮预算。④ 失败/超限/推送失败均不改写远端、不伪造已解决，展示可读错误并保留「解决冲突」重试入口；只读或运行中禁用。⑤ 原型 `docs/审查轮次与日志原型.html` 新增 `branch_manual_conflict`（入口）、`branch_conflict_resolving`（进行中）、`branch_conflict_resolve_success`（成功）、`branch_conflict_resolve_failed`（失败）四态，并由 `docs/_build_unified_prototype.mjs` 合并到 `docs/原型.html`；同步修订 §4.1、§5.8（新增 §5.10）、§8.10、§9、FR-22、§10 验收项 44，增加 [测试用例集第 44 节](./TEST_CASES.md) `TC-RESOLVE-CONFLICT-01~06`，验证证据见 [测试报告](./TEST_REPORT.md)。
- **v3.8.6（2026-12-24，缺陷修复，已实现并通过全量单元测试与真实 DSH 渲染冒烟）**：修复用户反馈的「更新分支不起作用」——PR `nova-platform #6` 已取消、顶部红字「当前 PR 或平台不支持以『合并』方式更新分支。」且横幅提示「与 main 有冲突，请先点击『更新分支』同步 base」，点「更新分支」无法解决。根因是 v3.8.0 把 `mergeability === 'conflicting'` 当作「可自动更新分支」的充分条件，但真实 DSH Forge 在 `branchUpdates: []`（无 `merge`/`rebase` 能力）时 `updateBranch` 必然失败，且面板在真冲突态仍显示「更新分支」按钮，形成死循环。修正：① `client.js` 底部「更新分支」按钮与二次确认弹窗的可见/可确认条件统一收紧为**仅当 `branchUpdates` 非空**（`dockHasBranchUpdate`），按钮可选方法仅从 `branchUpdates` 中筛选 `merge`/`rebase`；② 当 `mergeability === 'conflicting' && branchUpdates.length === 0` 时，冲突横幅明确提示「当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』」，并展示安全的「打开 PR 页面」外链（`data-codex-review-action='open-pr-conflict'`，仅允许 `http(s)` URL，`target='_blank' rel='noreferrer'`），不再显示「更新分支」；③ `review-service.js` 服务层拒绝更新的错误文案补充「通常因与 base 存在内容冲突，平台未提供自动更新；请到 PR 页面或本地人工解决冲突后点击『刷新状态』」；④ 原型 `docs/审查轮次与日志原型.html` 新增 `branch_manual_conflict` 场景与 v3.8.6 规则，`docs/原型.html` 由 `docs/_build_unified_prototype.mjs` 重建；⑤ 修复用户随后反馈的「冲突已人工解决、审查已通过，但刷新状态也没用」——`review-service.js` 的 `autoStartPr` 在 `current.headSha === reviewedSha` 时直接返回旧快照、不刷新 `mergeability`/`branchUpdates`，而 `statusPr` 的 30 秒节流又被 `refreshState` 的 auto 分支短路，导致人工解冲突后（head 未变化）红底冲突横幅一直挂着。现改为 head 未变时也从 Forge `current` 规范化并更新 `existing.pr.mergeability`/`branchUpdates`，变化时 `save(existing)` 后再返回，点「刷新状态」即可收起过期横幅；需明确「审查通过」只代表代码审查结论，不等于 Git 合并状态，冲突是否解除仍以 Forge 的 `mergeability` 为准；⑥ 原型 `docs/审查轮次与日志原型.html` 新增 `branch_conflict_resolved` 场景（「真冲突 · 刷新后已解决」，从 `branch_manual_conflict` 点「打开 PR 页面」或「刷新状态」进入），演示 head 未变时刷新同步 `mergeability`、红底冲突横幅收起且审查结论/台账不变，并同步侧栏规则，`docs/原型.html` 由 `docs/_build_unified_prototype.mjs` 重建。同步修订 §4.1、§5.8、§8.10、§9、FR-19、§10 验收项 41；新增 [测试用例集第 43 节](./TEST_CASES.md) `TC-BRANCH-FIX-01~05` 与 [测试报告 §54](./TEST_REPORT.md)。红线不变：不自动解冲突内容、不 force push、不自动合并 PR；自动修复循环 10 轮预算与 v3.7.0「修复问题」语义不变。
- **v3.8.4（2026-12-23，缺陷修复，已实现并通过全量单元测试与真实 DSH 渲染冒烟）**：修复 PR 审查面板「修复问题」时修复模型发现原阻塞问题在当前文件中已解决/属误报（例如全局 `[hidden] { display: none !important; }` 已覆盖 `.difControls`）却仍一律报错的问题。旧行为：修复模型返回 `{"edits":[],"noFixNeeded":true,"resolvedFindings":[编号],"summary":"证据说明"}` 时被当作「未提出可应用的代码修改」抛出「DSH 模型未提出可应用的代码修改：…」，任务停在 `blocked` 并显示红色错误横幅，用户反复点「修复问题」都失败。新行为：① `DSH_FIX_SYSTEM_PROMPT` 明确区分「仍有真实缺陷但无法安全修复」（空 `edits`、不带 `noFixNeeded`，继续报错）与「当前文件已解决/确认误报」（空 `edits` + `noFixNeeded:true` + `resolvedFindings` + 证据摘要）；② `runDshFix` 识别 `noFixNeeded:true` 不再抛错，Codex 回退的 `resumingPartialWork` + `existingFixComplete:true` 仍走原有指纹/提交流程，避免丢掉部分改动；③ PR 修复流程 `runPrJob` 在 `noFixNeededResult` 时跳过指纹与 Codex 回退检查，按证据把确认的问题在台账中收口为 `resolved`（`lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`），修复卡与审查卡均显示「已确认无需修改：<证据摘要>」，审查记录摘要显示「其中 N 项经模型确认无需修改」，`client.js` 对 `fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签；全部确认时 `fixRecord.status='no_fix_needed'`、`pushed=false`、`job.status='clean'`、`error=null`，不推送、不追加复审、不显示红色错误横幅、不显示「修复问题」按钮，正常发布审查说明；仅部分确认时其余问题回到 `open` 并收口 `blocked`，给出明确提示；④ `check-fix-service.js` 检查失败修复流程暂未引入该语义，保持原行为。新增 FR-21、§5.9、§10 验收项 43、§11 风险行、[测试用例集第 42 节](./TEST_CASES.md) `TC-NOFIX-01~05`、[测试报告 §53](./TEST_REPORT.md) 与原型状态/场景；新增 `test/no-fix-needed.test.mjs` 并加入 `package.json` test 脚本，`npm test` 全量退出码 0；真实 DSH 渲染冒烟已由主 agent 通过（零控制台异常，截图 `no-fix-needed-review.png` 等）。
- **v3.8.4 补强（2026-12-23 20:47，缺陷修复，已实现）**：保留上述 v3.8.4 记录作为历史，不改写旧口径。用户随后反馈实际模型在 `summary` 写「The finding is stale … no edit is needed」却漏写布尔字段，仍报「DSH 模型未提出可应用的代码修改」。补强内容：① `codex-review/review-service.js:354-363` 新增 `summaryConfirmsNoFixNeeded(summary)`，仅在空 `edits` 且摘要明确含「无需修改/无需改动/无需修复/stale/false positive/already resolved|fixed|addressed|hidden|covered|present|contains/no edit(s) needed/required/necessary/属于误报/已解决/已被…覆盖」等证据措辞、且排除「still a real defect/bug/issue/problem」「cannot/unable to safely fix」「needs/should/requires a fix/change/edit」「manual fix is required」「not safe to fix/edit」「无法安全修复」「仍是真实缺陷/问题」「需要人工/手动修复」等相反表述时识别；② `review-service.js:744-746` `DSH_FIX_SYSTEM_PROMPT` 追加硬性要求，即使判断无需编辑也必须在 JSON 中给出 `"noFixNeeded": true` 与 `"resolvedFindings"`，不得只写在 `summary`；③ `review-service.js:1535-1560` `runDshFix` 空 edits 判定改为 `payload.noFixNeeded === true || payload.noFixNeeded === 'true' || (!options.resumingPartialWork && ((Array.isArray(payload.resolvedFindings) && payload.resolvedFindings.length > 0) || summaryConfirmsNoFixNeeded(payload.summary)))`，判定后写 `job.noFixNeededResult = { summary, nos }`，`nos` 仍仅来自显式 `resolvedFindings`，Codex 回退 `resumingPartialWork` 只认显式 `noFixNeeded` 以避免丢掉 Codex 已落盘改动；④ `codex-review/client.js`（20:33）已同步证据展示（`summaryNote`「其中 N 项经模型确认无需修改」、审查卡绿色证据行「✓ #N 已确认无需修改：<证据>」`data-codex-review-no-fix-needed`、修复卡绿色「已确认无需修改」状态与「无需推送」标签）；⑤ `test/no-fix-needed.test.mjs` 新增 stale summary 漏字段用例与「still a real defect, but no safe fix can be proposed」反例，主 agent 报告 `npm test` 全量退出码 0（job `pwsh-2a16a160d4004122`，20:54 完成）。验收硬边界：普通空 `edits` 或摘要仍为真实缺陷无法安全修复仍报错；Codex 回退只认显式 `noFixNeeded`。新增 `TC-NOFIX-06`（[测试用例集第 42 节](./TEST_CASES.md)）与 [测试报告 §53.4](./TEST_REPORT.md)；现有原型已能表达该 UI 证据，无需新增状态。
- **v3.8.3（2026-12-23，需求补充，已实现并通过门禁）**：用户要求补「建议目标文件不存在时自动标记为过期并禁止定向修复」的校验（用户原话 m05501「我ok就是让你补『建议目标文件不存在时自动标记为过期并禁止定向修复』的校验」）。此前审查台账中的非阻塞建议即使目标文件已被删除/重命名或路径失效，仍保留 `advisory` 状态和「修复此建议」入口，点击后才在修复流程中失败，误导用户反复重试。规则：① 台账新增非阻塞状态 `stale`（标签「已过期」，琥珀色 `⚠`），`markStaleIssuesByExistingFiles` 仅把有 `file` 字段、且不在当前工作区已存在文件集合中的 `advisory` 建议改为 `stale` 并写 `staleReason:'file_missing'` 与说明「建议目标文件不存在 · 已过期，请重新审查」，不改阻塞项、无 `file` 字段的建议不判定；② `review-service.js` 在 `autoStartPr` 已有任务分支、`statusPr` 与 `startManualAdvisoryFix` 调用 `reconcileStaleAdvisories`，仅对 PR、非 `running` 且有 `workspaceDir` 的任务按 `resolveRepoFile` + `fs.stat().isFile()` 核实目标文件；读取失败/目录不可读时暂不误标，只读或无 `workspaceDir` 保持原行为；③ 手动定向修复（单条与 `fix-all-advisories` 一键批量，均复用 `startManualAdvisoryFix`）与一键修复均禁止过期建议，报错「建议 #N 的目标文件不存在，已标记为过期并禁止定向修复；请点击『重新审查』刷新台账。」；④ 面板 `DOCK_ISSUE_STATUS` 新增「⚠ 已过期」琥珀徽章与顶部「已过期 N」Chip，`renderIssueRow` 对过期项不渲染「修复此建议」按钮并以琥珀色说明呈现过期原因，底部标准按钮保持不变；重新审查后按最新工作区文件刷新台账，过期项可随新结论恢复。新增 FR-20、验收项 42、[测试用例集第 41 节](./TEST_CASES.md) 与 [测试报告 §52](./TEST_REPORT.md)，三个定向测试、TDZ 静态门禁、完整 `npm test` 与两次真实隔离 DSH 冒烟均通过。
- **v3.8.2（2026-12-23，缺陷修复，手动定向修复容错）**：用户反馈连续两轮「手动修复 仅针对建议 #5、#6、#7」均报「无法应用修复：在 test/dock-panel.test.mjs 中找不到模型给出的 oldText。」并停在失败。根因是审查模型对源码中正确中文字符串产生误报（description 中混入 U+FFFD 替换字符），修复模型据此构造了不存在的 `oldText`，而 `applyModelEdits` 遇到首条不匹配即整批抛错，连带同批有效建议 #6/#7 一起失败；同时 `collectFixContext` 用 `truncate(raw, 24000)` 会脱敏并截断大文件，可能让目标行不在模型可见上下文内。修复：① `collectFixContext` 改用 `excerptFileForFix`，大文件保留头部并按 finding 行号为中心裁出上下文窗口，不做脱敏；② `applyModelEdits` 逐条容错，单条 `oldText` 不匹配只跳过并记录，同批其余有效修改继续应用；全部跳过才报错；③ 修复提示词对 description 中反引号代码片段做 `snippetVerified` 校验并标注不可信片段，允许模型返回 `skippedFindings` 并在修复摘要中说明跳过数量。红线不变：不模糊匹配、不猜测行内容、不做未校验的替换；本地测试失败仍阻断提交。原型与交互无变化；回归见 [测试用例集第 40 节](./TEST_CASES.md) 与 [测试报告 §51](./TEST_REPORT.md)。
- **v3.8.0（2026-12-23，方案A「面板冲突感知与更新分支」，已实现并通过门禁）**：用户反馈 PR 与 main 有冲突时无法在代码审查里继续处理。确认采用方案A：审查面板读取 Forge 的 `mergeability` 与 `branchUpdates`，展示冲突提示与「更新分支」入口；点击后经二次确认（选择 `merge` / `rebase`），复用 `ctx.forge.updateBranch(ref, {method:'merge'|'rebase', headSha})` 同步 base，带 `headSha` 校验与过期/远端漂移失败提示；成功后引导「重新审查」，Forge 自动合并失败（真冲突）则引导人工解决。红线：不自动解冲突内容、不 force push、不自动合并 PR；自动修复循环 10 轮预算与 v3.7.0「修复问题」按钮语义保持不变。更新 §2.3 范围措辞、§4.1、§5.8、§8.10、FR-19、§9 与 §10 验收项 41；原型 `docs/审查轮次与日志原型.html`（及统一入口 `docs/原型.html`）与 `docs/TEST_CASES.md` 第 38 节同步，验证证据见 [测试报告 §49](./TEST_REPORT.md)（已通过）。
- **v3.7.1（2026-12-22，缺陷修复，已实现）**：用户反馈「点击修复问题没有反应」。根因是失败文案只渲染在「轮次与日志」分区，用户停留在「代码审查」Tab 时看不到，成功时也没有即时反馈；本次在两个 Tab 上方新增共享状态横幅（`data-codex-review-status-banner`），请求中/失败/成功均有可见反馈，失败以 `role=alert` 红底显示服务端可读错误，成功以 `role=status` 蓝底提示可切到「轮次与日志」查看进度。不改变 `fix-blocking` 服务端语义、状态机、预算与写入行为。新增验收项 40 与测试用例第 37 节，证据见 [测试报告 §48](./TEST_REPORT.md)。
- **v3.7.0（2026-12-22，需求变更，文档已同步；实现与验证结果以测试报告为准）**：用统一的「修复问题」按钮**替换**「继续修复」。按钮显示条件只看台账中是否存在未解决的阻塞问题（`open/still_open`），不再看自动修复轮次预算是否用尽，也不再有「单任务 10 轮上限」导致按钮消失的门槛；只读（`readOnly`）不显示。点一次「修复问题」沿用当前审查结论（不重新调用审查模型、不新建任务），**一次修复全部未解决阻塞问题**，推送后只做**一轮复审**，复审后无论结果（修好为 `clean`、仍有阻塞为 `issues_found`）都停下，不再自动循环多轮、不追加轮次预算；复审仍有阻塞时按钮继续可用，等用户再点一次。服务端新增 action `fix-blocking` → `fixBlockingPr`，前端按钮 `data-codex-review-action: 'fix-blocking'`（文案「修复问题」/「正在修复…」）；旧的 `continue` action / `continuePr` 保留兼容但面板不再展示。单任务 10 轮自动修复上限作为**自动修复循环**的预算规则保留，不再限制用户手动点击。手动定向修复非阻塞建议（`fix-advisory` / `fix-all-advisories`）不受影响。详见 FR-14 与 §4.1、§7.2。
- **v3.6.16（2026-12-22，生产交互语义对齐，已实现）**：按统一原型 `docs/原型.html` 的信息架构收紧生产 PR 面板的第二组语义：① 第二个 Tab 文案由「审查日志」改为「轮次与日志」（内部 key 仍为 `logs`，不改变 API、数据字段与会话隔离），让轮次时间线与结构化日志在同一分区呈现；② 检查修复（check-fix）卡片与其开始/暂停/继续/终止操作从「代码审查」分区移入「轮次与日志」分区，与该分区的检查修复事件流放在一起；「代码审查」分区保留审查台账、修复轮次、问题列表与定向修复入口；③ 不改变 DSH overlay 外观、按需挂载（仅 PR 详情页右栏）、模型设置入口位置与 v3.6.15 的全部修复语义，不触发真实模型或写入。新增验收项 39 与测试用例第 35 节，生产改动后已按 §17 跑 TDZ 静态门禁、完整 `npm test` 与真实 DSH 渲染冒烟（控制台零异常），证据见 [测试报告 §46](./TEST_REPORT.md)。
- **v3.6.15（2026-12-22，已实现，体验增强）**：当 PR 审查结论为 `clean`、无待处理阻塞、无运行中流程且最新一轮仍有 2 条及以上可修复非阻塞建议时，面板底部提供「修复全部建议（N 条）」一键入口（与「重新推送」、单条建议入口互斥）。确认对话框列出全部编号与标题（标题「修复全部非阻塞建议（N 条）」、按钮「开始批量修复」）后，一次请求 `POST /codex-review/pr-api` 的 `fix-all-advisories`（`{url, jobId, issueIds}`）把所有选中建议交给模型一次定向修复、一次测试、一个提交、一次普通推送与一轮复审，不自动修复阻塞问题、不自动合并 PR、不进入自动修复循环。服务端复用 `startManualAdvisoryFix`，台账一次把全部选中建议置为 `fixing`，只有新提交复审未再报告才标为 `resolved`；失败/取消/推送失败均保持 `advisory` 并沿用单条建议与「重新推送」的既有恢复路径。原型、测试用例与测试报告同步，详见 FR-18、[测试用例集第 34 节](./TEST_CASES.md)与 [测试报告 §45](./TEST_REPORT.md)。
- **v3.6.14（2026-12-22，原型阶段，信息架构收敛）**：按用户反馈「检查失败自动修复应该在轮次与日志里面有吧？如果没有的话，应该并到轮次与日志里面去吧？」把统一交互原型 `docs/原型.html` 顶部场景从四组收敛为两组：`轮次与日志`（含二级切换「轮次与日志 / 检查失败自动修复」）与 `主原型三分区`；删除顶部 `PR 内嵌面板` 入口（无测试依赖，保留 `?proto=inline` 历史直达）。`docs/_build_unified_prototype.mjs` 同步生成二级切换条、父组高亮与 hash 更新；`test/prototype.test.mjs` 的 `?proto=main`、`test/ci-fix-prototype.test.mjs` 的 `?proto=ci` 均不受影响；真实 Chromium 导航验证 2 个顶部 tab、ci 二级切换、hash 更新、零 console 异常；最终全量 `npm test` 退出码 0（`PROTOTYPE_TESTS_PASSED 30`）。生产 `client.js` 未改动，检查修复在真实面板本就以轮次与日志事件呈现，详见 [测试报告 §42](./TEST_REPORT.md)。 **后续注记（当前事实）**：该历史条目中的 `?proto=inline` 历史直达、顶部两组与 `docs/_build_unified_prototype.mjs` 生成器均已在后续清理；当前只支持 `?proto=rounds|main|ci`，旧原型源文件与旧构建脚本已删除，历史记录不代表现状，当前以 [`./原型.html`](./原型.html) 为准。
- **v3.6.13（2026-12-22，已实现，缺陷修复/体验修复）**：修复用户截图反馈的「Codex 下拉选项白底、DSH 出现两个自由文本框」问题。① 原生 `select`/`option`/`optgroup` 统一使用 `--dsw-alias-bg-overlay, Canvas` 不透明背景与 `--dsw-alias-label-primary, CanvasText` 前景；新增 `nativeSelectColorScheme(ctx)` 从 DSH `theme.active.colorScheme` 推导 `light/dark`（推导失败回退 `light`/`dark`），三个 `ModelSettings` 调用点均传 `ctx`，避免展开选项白底浅字或背景不跟随主题。② 生产 DSH 模型保持**单个合并**的 `provider/model` 选项下拉（按 `providerLabel` 分组 `optgroup`），不改成 provider、model 两个自由文本框；加载目录时保留 `{key,provider,model,label,reasoningEffort}` 并新增可选 `providerLabel/modelLabel`；旧保存值不在目录时追加 `disabled` 只读项并在 Chip 显示原值；目录状态文案区分「读取模型目录中…」→「目录为空或暂不可用」或 `props.error` 时「目录暂不可用（加载失败）」，不编造型号。③ Codex 模型改为原生 `select`：空值项「跟随 Codex CLI 默认（不传 -m）」、已保存值项与「自定义模型 ID…」，仅自定义时显示输入框，空值/含空白禁用保存并以 `role=alert` 提示；所有变更走 `props.onChange`，只有「保存审查设置」按钮写配置。原型 `docs/prototype.html` 同步暗色不透明原生下拉、`#dsh-provider`/`#dsh-model` 级联示意（切换 provider 清空 model/reasoningEffort 并提示「已切换 provider，请重新选择模型」）、半配置/无效组合校验、窄屏单列与保存按钮独立成行，并明确提示「原型为级联示意，生产为单一合并选择（provider + model 合并为一个选项）」；`docs/原型.html` 由统一构建同步。回归：`test/review-config.test.mjs` 7 项检查（含新用例 `model pickers use opaque theme-aware options and Codex select`）通过，`test/prototype.test.mjs` 真实 Chromium 21/21 通过（`PROTOTYPE_TESTS_PASSED 21`），`test/dock-panel.test.mjs` TDZ 静态门禁通过，`node --check client.js` 通过；真实隔离 DSH 冒烟（同步 `client.js` 到隔离插件副本后执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript model-settings-smoke.mjs`）通过，断言三个原生 select 计算背景/前景一致且不透明、无 DSH provider/model 自由文本输入、Codex 自定义输入默认收起、引擎切换后面板仍挂载、零 `console.error`；证据 `.tmp/retry-push-dsh/model-settings-evidence.json`，截图 `model-settings-smoke.png` 与 `model-settings-smoke-after-interaction.png`。环境无模型目录服务时 DSH 下拉在 DSH-only 引擎保持 disabled 并显示「目录为空或暂不可用」属正确降级而非缺陷。最终全量 `npm test` 退出码 0（`PROTOTYPE_TESTS_PASSED 21`、含 `CI_FIX_PROTOTYPE_OK`），详见 [测试报告 §37](./TEST_REPORT.md)。
- **v3.6.12（2026-12-22，已实现，稳定性修复）**：`engine=auto` 下 Codex 修复失败时不再立即停在 `blocked`，自动回退当前会话所选的 DSH 模型重试**当前修复步骤**，不新增审查/修复轮次、不追加预算、不新建任务。覆盖修复阶段异常（超时、非零退出、子进程/解析失败，控制类取消/暂停/终止不触发）以及 Codex 正常退出但阻塞问题仍未产生有效文件改动（此时不再一律报「未产生改动」并停止，而是交给 DSH 模型再试）。回退只发生一次：若 DSH 修复也失败则合并展示两段原因并停在 `blocked`，仍可「重试修复」；此时重试任务引擎已是 DSH。显式 `engine=codex` 或未配置可用 DSH 模型选择时不回退；回退成功后由 DSH 继续该轮提交、推送与后续复审，并把当前实际引擎记入修复记录和快照 `lastEngineFallback`，时间线明确记录回退原因。审查阶段原有的额度/认证等环境异常回退保持不变；`runCodexFix` 为纯 Codex 修复，`runFix` 作为统一入口负责 `auto` 回退与合并错误。原型与回归：`docs/prototype.html` v3.0 新增 `fix-timeout-fallback` 场景（超时/回退 warning、DSH 模型修复标签、同一轮复审通过、结构化日志技术详情）；`prototype.test.mjs` 以真实浏览器验证该场景，`review-ledger-service.test.mjs` 新增 4 个修复回退/守卫场景（超时回退、无改动回退、显式 `codex` 不回退、`auto` 下 DSH 也失败时合并原因；前两项经真实临时 Git 仓库验证），`fallback.test.mjs` 新增本地自动修复无改动回退，`dock-panel.test.mjs` 静态门禁通过，全量 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常，详见 [测试报告 §36](./TEST_REPORT.md)。
- **v3.6.11（2026-12-22，已实现，需求调整；源于手动修复推送失败文案与按钮不一致的缺陷）**：将「重新推送」的适用范围从自动修复扩展到手动定向修复推送失败（需求范围调整，已同步 PRD §4.1/§5.3~§5.6/FR-15/FR-16/§7.2/§7.5/§8.5~§8.6/§9~§11、原型 `docs/审查轮次与日志原型.html`、测试用例集与测试报告）。原实现在手动定向修复推送失败时卡片提示「点击『重新推送』重试」却不提供按钮，按 v3.6.1 / FR-16 既有口径「只作用于自动修复推送失败」不能直接放行，故明确调整需求。服务端 `retryPushPr` 从任务级 `status === 'push_failed'` 改为按「最近一轮未推送的本地修复提交检查点」判定，除自动修复外支持 `status:'clean'` 且 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有 `commitSha` 的检查点（不要求 `autoFix === true`，仍禁止只读）；成功后使用 `completeManualAdvisoryFix` 收口并只执行一轮手动修复复审，不进入自动修复循环；再次失败仍保持 `clean`、建议仍为非阻塞且检查点保留可再试。面板 `canRetryPush` 同步放开。回归：`test/pr-manual-retry-push.test.mjs`（4 项真实 Git 场景）、`test/dock-panel.test.mjs`、全量 `npm test` 与真实隔离 DSH 渲染冒烟零控制台异常，详见 [测试报告 §34](./TEST_REPORT.md)。
- **v3.6.10（2026-12-22，已实现，体验增强）**：自动修复轮次失败（`blocked` 且最近一轮自动修复为 `failed/fix_failed`、尚未推送）后支持**原地重试**。面板在仍有待处理阻塞问题时把继续入口显示为全宽主按钮「重试修复」，沿用已保存的审查结论重跑同一轮修复，不重新调用审查模型、不新建任务、不追加预算；失败轮次不计入已推送预算，重试成功后自动进入复审。其他 `blocked`（如审查模型失败/只读）仍不可重试。`runCodex` 现在显式返回 `timedOut`，修复/审查超时不再被当成普通退出码并显示为“未产生可改动”，失败卡片区分超时、报错与无改动三种事实并给出下一步提示。回归：`review-ledger-service.test.mjs`（failed-fix、blocked-review、timeout）、`dock-panel.test.mjs`、真实隔离 DSH 渲染冒烟零控制台异常，详见测试报告 §33。
- **v3.6.9（2026-12-22，方案确认；文档、原型与测试用例已同步，生产实现待开发）**：把对话顶部「代码审查」浮层升级为本地审查工作台，面板内固定三个分区：`代码审查`、`审查日志`、`模型设置`。`代码审查` Tab 保留仓库路径、开始/取消/刷新等主操作、状态与摘要，并新增阶段步骤条（准备 → 审查中 → 修复中 → 测试 → 提交/推送 → 完成）、按轮次的审查/修复时间线、问题台账（编号/严重度/文件行号/状态）和技术详情折叠；`审查日志` Tab 按 `source + round` 分组展示可读 `logEvents[]`，关键事件默认展开、原始命令与模型输出进入「技术详情」；`模型设置` Tab 承接原面板内联的引擎/模型设置并沿用 v3.6.8 的 Codex 目录下拉。结构化数据以 `reviewRounds[]`、`fixRounds[]`、`issues[]`、`logEvents[]` 为准；旧快照缺少新字段时回退现有 `logs[]`、`findings[]`、`commits[]`，不破坏会话隔离、默认工作区目录与 PR 面板。第一阶段保留当前顶部浮层入口，仅重构本地面板与只读展示；第二阶段可选把工作台统一到右侧栏 slot。交互原型 `docs/prototype.html` 升至 v2.9.0，新增 `local-workbench` 场景与三分区/时间线/日志切换演示；`test/prototype.test.mjs` 新增真实浏览器用例覆盖分区切换、过程展示、日志分组、模型设置与旧数据回退。生产代码未在本版本改动，验收项 35 待实现后以真实 DSH 渲染冒烟复核。
- **第二阶段 · 统一审查中心交互原型（2026-12-22，原型完成；生产实现待开发）**：把本地工作台与 PR 面板统一到右侧栏审查中心 slot。信息架构采用「上下文自动切换 + 头部对象芯片手动覆盖」：PR 详情页默认选 PR 对象（按 `owner/repo#number` 索引），其他会话默认本地对象（按 `sessionId + sessionCwd` 索引），手动覆盖在会话/PR URL 变化时复位。全局仅一条三分区 tablist（`代码审查 | 审查日志 | 模型设置`），对象层不新增第二层 tab；模型设置为跨对象跨会话共享配置，保存只更新下次审查配置、不改当前快照。步骤条按对象区分语义：本地 6 步 `准备 → 审查中 → 修复中 → 测试 → 本地提交 → 完成` 且固定说明「修复仅提交到本地分支，不会推送远端。」；PR 7 步 `准备 → 审查中 → 修复中 → 测试 → 提交 → 推送 → 完成` 且固定说明「修复提交后将推送到 PR 源分支并触发复审。」。每个 objectKey 独立保留 `viewState`（tab/滚动/日志分组/技术展开），会话切换与 PR 切换新 key 复位、切回旧 key 恢复。统一交互原型 [`docs/原型.html`](./原型.html) 升至 v3.0.0（新增场景位于「主原型」分组 `?proto=main`，打开这一个文件即可，无需另开历史源文件）；新增 6 个 `center-*` 场景与对象芯片、唯一 tablist、步语义、空态、359px 明暗主题演示，`test/prototype.test.mjs` 真实 Chromium 29/29 通过（原 21 + 新增 8），全量 `npm test` 退出码 0。生产 `client.js` 未改动，后续落地时必须补 TDZ 静态门禁与真实 DSH 渲染冒烟（控制台零异常），不以原型/单测替代。证据见 [测试报告 §39](./TEST_REPORT.md)。
- **v3.6.8（2026-12-22，方案确认；文档、原型与测试用例已同步，生产实现待开发）**：把 Codex 审查模型从自由文本输入改为单一的真实目录下拉。模型选项来自 `codex-app-server model/list` 返回的 CLI 模型目录：按 slug 去重、过滤隐藏/内部型号；首项「跟随 CLI 默认」（`model` 留空、不传 `-m`，目录就绪时显示实际默认模型名与 slug），其余为目录模型（显式写入 `model` 并传 `-m <slug>`）；另提供「自定义模型 ID…」入口（仅用户选中时出现输入框，空值或含空白时不可保存并给出可读校验提示）。目录加载中禁用下拉；加载失败回退上次成功缓存并标注缓存时间；完全不可用时不编造默认、不显示虚假型号，明确提示目录不可用并保留已保存选择（显式项在目录恢复后可解析为可读名称），不阻断审查配置保存与其他引擎。主面板与 PR 抽屉共享同一审查配置，任一处保存两端即时一致；显式 `engine:dsh` 时禁用 Codex 下拉但保留已保存值，切回 `codex/auto` 后恢复。交互原型 `docs/prototype.html` 升至 v2.8.0，新增 4 个真实浏览器回归场景（下拉默认/显式选择、自定义校验与两端共享、目录缓存/不可用/加载降级、DSH 设置仍可用），`node --test test/prototype.test.mjs` 15 项通过；测试用例集补充对应章节。本版本仅完成方案、PRD、原型与测试用例，生产代码尚未实现，验收项 34 待生产实现后以真实 DSH 渲染冒烟复核。
- **v3.6.7（2026-12-21，已实现，缺陷修复）**：修复对话顶部审查面板让用户误以为必须先填写 Git 仓库路径的问题。「仓库路径」输入框默认显示当前会话工作区目录，`aria-label` 为「仓库路径」，占位文案改为「默认使用当前会话工作区，可填写其他本地 Git 仓库目录」；`defaultRepoInput(storedRepo, sessionCwd)` 只在存在显式覆盖时显示覆盖路径，`normalizeRepoOverride(typed, sessionCwd)` 把空值或与当前工作区相同的输入归一为「无覆盖」，因此 `repoPath` 仍保持空值语义，后端继续按当前会话目录审查未提交改动。会话目录晚于面板挂载解析时通过 effect 同步默认显示；失效覆盖被清除后输入框回到当前工作区；「切换」清空或填回当前工作区即恢复默认，只有其他本地仓库路径才按会话写入 `localStorage`。原型同步默认目录与可访问名称。自动化新增 5 项断言，全量 `npm test` 退出码 0；真实隔离 DSH 本地面板与 PR dock 冒烟均无控制台异常，详见 [测试报告 §30](./TEST_REPORT.md)。
- **v3.6.6（2026-12-21，已实现，缺陷修复）**：修复检查失败自动修复在失败分析返回 `insufficient_evidence`（日志只显示断言失败、未直接给出源码位置）时直接进入 `blocked` 的问题。`normalizeAnalysis` 将 `insufficient_evidence` 视为可继续尝试，并从 `summary/evidence` 中提取仓库内候选文件；`collectFixContext` 对检查修复追加 PR diff 作为修复上下文；Codex 修复轮提示改为允许读取仓库、运行本地检查并做最小源码改动（仍不自行提交/推送），DSH 引擎按同一规则尝试；无法安全修复时不改代码并说明原因。只有 `non_code` 故障仍直接阻断。面板文案同步为「先定位、再检查仓库并尝试修复」。自动化新增两项回归（有证据路径、无路径回退 PR diff），全量 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常，详见 [测试报告 §26](./TEST_REPORT.md)。
- **v3.6.5（2026-12-21，已实现，缺陷修复）**：修复真实 DSH 中对话顶部「代码审查」始终提示「当前目录不是 Git 仓库或无法访问」的问题。`conversation.session.header.utilities` 是 session 作用域标准 slot，只注入 `sessionId/useProjection/useSessions/useWorkspaces`，旧实现误读未注入的 `props.session.header.cwd`，使传给后端 `state`/`start` 的 `repoPath` 为空，后端回退到 DSH 宿主 `process.cwd()`（配置目录，非 Git）并误报。现按 DSH 内置「项目」行的标准来源解析当前会话目录：先 `useProjection('workingDirectory')`，再 `useSessions` 取 `snapshot.byId[sessionId].cwd`，再 `useWorkspaces` 取拥有该会话的 workspace `path`，最后才用旧 `sessionCwd`/`props.session.header.cwd` 兼容回退；三个 hooks 稳定、无条件调用，缺失宿主用无状态回退。v3.6.2 的按会话仓库路径隔离、远端链接拒绝与唯一嵌套仓库解析保持不变。新增 `test/session-cwd.test.mjs` 回归（4 项），全量 `npm test` 退出码 0；真实隔离 DSH 冒烟捕获 `state` 请求 `repoPath` 等于真实会话目录、空态 `ok:true,snapshot:null`、控制台零异常，详见 [测试报告 §25](./TEST_REPORT.md)。
- **v3.6.4（2026-12-21，已实现，缺陷修复）**：修复检查失败自动修复在「重新分析」阶段仍然失败的问题。根因是检查修复调用 Codex 时把包含完整失败日志的提示词直接拼进命令行参数，Windows `CreateProcess` 命令行上限约 32,767 字符，较大 CI 日志触发 `spawn ENAMETOOLONG`。现 `runCodex` 默认把提示词经子进程 stdin 传入，`check-fix-service` 的分析与修复调用均显式走 stdin；命令行参数只保留可执行文件、沙箱与输出参数。已补真实假 `codex.exe` 进程级回归（约 4 万字符提示词/日志）与真实 DSH 渲染冒烟，详见 [测试报告 §24](./TEST_REPORT.md)。
- **v3.6.3（2026-12-21，已实现，缺陷修复）**：修复手动修复非阻塞建议后复审发现新阻塞时停在 `issues_found`（「待修复」）却没有继续修复入口的问题。FR-14 扩展到 `issues_found`：仅当 `autoFix === true`、`readOnly !== true` 且台账仍有 `open/still_open` 阻塞项时，底部显示「继续修复」；预算未用尽时直接沿用最新一轮审查结论进入下一轮自动修复（不追加预算、不重复调用审查模型、不新建任务），预算已用尽则按原规则每次追加 3 轮（上限 10）。`maxRounds` 只统计已推送的自动修复轮次，手动定向修复不占自动预算。只读/自动修复关闭仍停在 `issues_found`，不显示继续入口，服务端也拒绝。详见 [测试报告 §22](./TEST_REPORT.md)。
- **v3.6.2（2026-12-21，已实现，缺陷修复）**：修复对话顶部「代码审查」无法审查当前会话未提交代码的问题。FR-02 改为按会话隔离仓库路径（`codex-review:repoPath:<sessionId>`），旧版全局 `codex-review:repoPath` 不再被读取；面板按 `sessionId` 独立挂载，旧仓库失效时清掉会话内路径并回退到当前会话目录。服务层只接受本地 Git 工作副本路径，拒绝 GitHub/GitLab 等远端链接；当前会话目录本身不是仓库但只含唯一嵌套本地仓库时自动解析到该仓库，多个子仓库则要求明确选择。同时修复尚无审查记录时 `state` 成功返回 `snapshot:null` 被前端误判为「读取状态失败」：点击「刷新」后保持空态，不再显示假错误。详见 [测试报告 §23](./TEST_REPORT.md)。
- **v3.6.1（2026-12-21，已实现）**：新增「推送失败后重新推送并续跑复审」：§4.1 范围条目；§5.3/§5.4/§5.6 用户流程、FR-16 功能需求、§7.2/§7.3/§7.5 状态与数据契约、§8.6 交互规范、§9 非功能需求、§10 验收项 24–28 与 §11 风险项。实现：`review-ledger.js`（`completeFix` 支持 `push_failed → pushed`，阻塞问题恢复为待复审）、`review-service.js`（`retryPushPr` / `runPrRetryPush` / `restorePrFixCheckpoint`，保留本地提交、`fetch` 后变基到远端最新、普通推送、成功后续跑当轮复审、冲突 `rebase --abort` 并保留本地提交）、`pr-api.js`（`retry-push`）、`client.js`（「重新推送」主按钮、失败卡片文案、「重新推送中」徽标）与原型；自动化结果、真实 DSH 冒烟与限制见 [测试报告 §20](./TEST_REPORT.md)。
- **v3.6.0（2026-12-21，已实现）**：新增「非阻塞建议手动定向修复」：§4.1 范围条目；§5.5 用户流程、FR-15 功能需求、§7.4 数据契约、§8.5 交互规范、§10 验收项 19–23 与 §11 风险项；同步 §5.4、FR-12、FR-13、§9 的交叉说明。实现：`review-ledger.js`（`beginManualAdvisoryFix` 等台账动作）、`review-service.js`（`fixAdvisoryPr` / `runManualAdvisoryFix`）、`pr-api.js`（`fix-advisory`）、`client.js`（问题行按钮、确认弹层、手动修复卡与时间线）与原型；测试结果与未覆盖范围见 [测试报告 §19](./TEST_REPORT.md)。
- **v3.5.1（已实现基线）**：真实 DSH 运行时渲染稳定性修复（FR-01、§9、§10 验收项 18）；此前已交付 PR 详情内嵌双 Tab 面板、轮次问题台账与可读日志、轮次用尽后同一任务继续自动修复（FR-13、FR-14）等能力。

## 1. 背景与问题

研发在提交前需要快速发现并修复本次改动引入的缺陷，但常见流程存在四个断点：

1. **审查入口分散**：开发者需要离开当前会话去运行 CLI、复制 diff、整理问题。
2. **环境不统一**：部分开发者安装了 Codex CLI，部分人只有 DSH 已配置的模型；强制依赖 Codex 会让审查能力不可用。
3. **审查与修复脱节**：发现问题后仍要手动修复、运行测试、提交、复审，容易遗漏。
4. **自动化边界不清**：自动修复可以改代码，甚至合并分支；若缺少明确门禁，误改、误合并和代码外泄的风险很高。

本插件把“审查 → 修复 → 测试 → 提交 → 复审 → 用户确认合并”做成 DSH 原生能力，并根据本机环境自动选择审查引擎。

## 2. 产品定位与目标

### 2.1 一句话定位

**在 DSH 会话内完成可信、可追踪、可回退的 AI 代码审查闭环：有 Codex CLI 用 Codex，没有就用当前会话的 DSH 模型。**

### 2.2 产品目标

| 编号 | 目标 | 可验证结果 |
| --- | --- | --- |
| G1 | 降低启动成本 | 用户在会话顶部两次点击内可启动审查；模型默认不通过工具启动，必要时可配置 `exposeChatControls:true` 开放 |
| G2 | 不绑定单一引擎 | `auto` 模式在无 Codex 时使用当前会话的 DSH 模型，不要求用户额外配置密钥 |
| G3 | 自动闭环但可控 | 阻塞问题自动修复并复审；通过后必须用户确认才合并；任意阶段可取消 |
| G4 | 过程可信 | 界面与状态展示实际引擎、轮次、问题、修复提交、测试与日志 |
| G5 | 安全边界清晰 | 路径穿越、`.git`、符号链接逃逸被拦截；合并前校验审查快照；失败状态不会伪装成通过 |
| G6 | 审查模型可见可配 | 本地浮层与 PR 详情内嵌审查面板都提供引擎、模型与自动修复轮次设置；Codex 模型从真实 CLI 目录下拉选择（跟随默认/目录模型/自定义），可保存 DSH provider/model/reasoningEffort；未配置时沿用当前会话模型 |
| G7 | 内置 PR 卡片审查动作与选中 PR 作用域 | 复用代码审查页自带 PR 列表；点击某个卡片上的「Codex 审查」只把该 PR 设为当前审查目标，切换不取消其他 PR 的已有后台任务 |
| G8 | 审查面板只在代码审查页显示 | PR 审查面板内嵌在 PR 详情原生右栏，并配合卡片动作/徽标；普通对话页不渲染 PR 面板，后台任务不中断 |
| G9 | 切 PR / 切平台后状态不串 | PR 身份取自 Forge 卡片 `ownerProps.url`（规范化）而非 DOM 嗅探；切 PR 时旧卡片卸载、新卡片登记，面板随会话重新载入，不再卡在旧 PR；旧浮窗默认不注册，仅保留回退开关；（v3.10.2 补充）PR 讨论修复状态与分类随 `state/auto` 顶层 `discussion` 自动恢复，PR 切换与过期响应隔离（A→B→A 不显示旧 PR 讨论/分类），重进、刷新与轮询不再要求手动点「读取未解决讨论」；（v3.10.3 补充）PR 切换重置 `discussionStatusRef` 与手动分类；仅在 `running→done/partial/failed` 且手动 `during` 时复位归「修复后」，终态后手动查看过程不被轮询覆盖；计数以最终 GitHub 刷新为准，不把本地 `state.message` 当 GitHub 已 resolve 证据 |
| G10 | 并行化不弱化可信边界（v3.10.0 提案） | 并行审查/修复默认关闭、可回退单 Agent；任一分片/单元失败、快照漂移或聚合不完整不产出 `clean` 结论；不完整结果与未复审状态不显示为通过/已解决；同文件不并发写；只做普通 push 且不自动合并；不承诺固定提速或无漏报 |

### 2.3 非目标（本期不做）

- 不接入 OpenAI 托管的 Codex Code Review 服务，不替代通用 PR 机器人；远程 PR 审查由插件自身驱动引擎完成。v1.4 起可发布审查说明评论，并可在用户开启自动修复时向 PR 源分支推送修复提交；仍不合并 PR。
- 不做非 Git 仓库审查、自动建分支、自动解决合并冲突内容；但自 v3.8.0 起提供由用户显式触发、经二次确认调用 Forge 原生「更新分支」以同步 base 的入口（不自动解冲突内容、不 force push、不自动合并 PR）。
- 不自动生成项目测试；`testCommand` 仅执行用户配置的已有命令。
- 不在未经用户确认时合并到目标分支；`commit` 范围只审查，不自动修复或合并。
- 不自动修复非阻塞建议，也不在未经用户确认时批量处理建议；仅在用户显式确认后对选中的一条建议执行手动定向修复，或对选中的多条非阻塞建议执行批量定向修复（v3.6.15，一次修复、一次测试、一个提交与一轮复审），不改变自动修复/只读配置的语义，不自动修复其他建议或阻塞问题，不自动合并 PR。
- 不承诺对所有语言/框架给出无漏报的审查结论；结果仍需开发者判断。
- 不做任意模型名的自由搜索，也不根据仓库/PR 内容自动推荐或自动切换模型；不从第三方渠道抓取/猜测私有型号，自定义模型仅接受用户显式输入。
- 不新增模型供应商，不读取或修改 Codex CLI 的认证凭据；模型目录仅用于展示可用的模型 slug，不用于账号或额度操作。
- 并行化红线（v3.10.0 提案）：`codex-review` 不直接调用星阵（不调用 `star_report`/`team_task_*` 等星阵能力），也不新增二者之间的 RPC 或源码依赖；星阵侧只做外层编排，代码审查侧保持既有 API 契约。并行编队中的子 Agent 不得再派生下一级 Agent（DSH 子 Agent 深度上限 1），不突破 DSH 并发硬上限 8（含所有 worker、分片与修复单元）。
- 并行化红线（v3.10.0 提案）：不承诺固定提速倍数、不承诺无漏报，收益与召回以实测数据为准；不并行写同一文件或同一工作树；v1 不自动解决冲突、不 force push、不自动合并 PR；首版本地工作区不做并行修复（列 P2）。

### 2.4 成功指标（验收目标）

| 指标 | 目标 |
| --- | --- |
| 自动引擎选择 | 有可用 Codex 时选 Codex；无 Codex 且有模型选择时选 DSH；无可用引擎时明确报错 |
| 自动化回归通过率 | P0/P1 自动化用例 100% 通过；环境相关跳过项需记录原因 |
| 闭环正确性 | 阻塞问题经修复并复审后进入 `awaiting_merge`；未通过不得出现合并按钮或合并成功 |
| 安全门禁 | 越界/`.git`/符号链接写入拒绝率 100%；未确认、脏工作区、分支漂移的合并拒绝率 100% |
| 状态一致性 | 终态 `verdict`、`status`、`blockingFindings` 一致；无“有阻塞却显示通过”或反之 |
| 交互可用性 | 非 Git、运行中、通过、等待确认、失败状态均有明确反馈；关闭面板不中断任务 |

## 3. 用户与典型场景

| 角色 | 诉求 | 典型场景 |
| --- | --- | --- |
| 功能开发者 | 提交前发现 bug 并快速修掉 | 在特性分支改完代码，点击“开始审查”，自动修复阻塞问题后确认合并 |
| 无 Codex 的团队成员 | 不安装/不登录 Codex 也能使用 | 当前会话已选择 DSH 模型，`auto` 自动回退并显示实际模型 |
| Tech Lead / 评审者 | 知道改了什么、谁改的、是否可信 | 展开详情查看引擎、问题、提交列表、测试结果与日志 |
| 安全/合规人员 | 自动修复不越权、代码不误发 | 模型只能提出仓库内精确文本替换；合并需确认且校验审查快照 |

## 4. 范围与优先级

### 4.1 P0（本期必须）

- 会话顶部“代码审查”入口与浮层面板；状态圆点、轮次、错误提示、详情展开。
- Git 仓库识别、仓库路径切换与持久化；非 Git 仓库明确提示。
- 三种范围：`uncommitted`（默认）、`branch`、`commit`。
- 引擎 `auto / codex / dsh`；真实引擎标识 `engineLabel`。
- 审查结构化结果、严重级别归一化、仅 `blocker/high` 阻塞。
- 自动修复循环、最大轮次、无改动停止、可选测试命令、提交与推送当前分支。
- 通过后等待用户确认；二次确认合并；暂不合并；取消；状态持久化与中断恢复。
- 工具与 slash command 默认关闭（`exposeChatControls:false`）；审查面板通过同源认证 `/codex-review/api` 工作；路径/符号链接/`.git` 防护。
- 代码审查页（Forge 评审页）PR 审查：插件不新增侧栏，复用 Forge 自带 PR 列表，并在每个 PR 卡片的 head 区域注册「Codex 审查」动作。点击动作按规范化 URL 登记并选中该 PR，只把该 PR 设为当前审查目标并展开右下角非模态抽屉，抽屉不再包含并行评审列表；切换当前 PR 不会取消其他 PR 的已有后台任务，也不会影响其他 PR 的操作目标。默认自动开始审查，无需二次点击；手动「开始审查 / 重新审查」入口始终保留，取消勾选「自动审查」可回到纯手动模式。浏览器只调用同源 `/codex-review/pr-api`，Host 负责读取 PR 元数据与 diff、复用结果与并发去重；沿用 Codex→DSH 自动回退。支持「审查历史」列表与详情回看。开启「发现问题后自动修复」（默认）时在隔离副本中修复、提交、推送源分支并复审；无论只读或修复，结束时向 PR 评论区发布包含修复轮次、问题清单和总结的审查说明。支持取消、显式重审与持久化。
- **轮次问题台账与可读日志（v3.4，2026-12-21 已确认）**：每轮审查发现的问题全部保留并分配稳定编号；问题状态由审查/修复事件推导（待修复、修复中、待复审、已解决、未解决、仍存在、建议 · 非阻塞），修复完成后仍能回看每轮发现与处理结果。审查日志改为按轮次分组的可读事件流，默认只显示关键事件，原始命令/模型输出收进「技术详情」。PR 评论区使用同一套问题结果表与逐轮记录（随本期一起交付）。详见 FR-13。
- **未解决阻塞问题的手动修复（v3.7.0，2026-12-22 需求变更，替换原「轮次用尽后继续自动修复」按钮语义）**：只要台账中仍有未解决的阻塞问题（`open/still_open`），面板底部就显示主按钮「修复问题」（请求中「正在修复…」并禁用），不再看自动修复轮次预算是否用尽，也不再有「单任务 10 轮上限」导致按钮消失的门槛；只读（`readOnly`）不显示。点击后在同一任务上沿用当前审查结论（不重新调用审查模型、不新建任务），一次修复全部未解决阻塞，推送后只做一轮复审，复审后无论结果（修好为 `clean`、仍有阻塞为 `issues_found`）都停下；不再自动循环多轮、不追加轮次预算，复审仍有阻塞时按钮继续可用，等用户再点一次。问题编号、历史轮次卡片与日志保留，PR 审查说明按既有链路更新。服务端 action `fix-blocking` → `fixBlockingPr`（旧 `continue`/`continuePr` 保留兼容但面板不再展示）；单任务 10 轮上限仅作为**自动修复循环**的预算规则保留。用户也可选择「重新审查」（新任务）或人工处理。详见 FR-14。
- **非阻塞建议手动定向修复（v3.6.0，2026-12-21 已实现）**：当 PR 审查最近一次结论为通过（`clean`）、无待处理阻塞问题、评论不在发布中、无运行中流程且 check-fix 无活跃写入时，用户可在面板中对任意报告过该问题的轮次里、当前仍为 `advisory` 的建议点击「修复此建议」（已尝试过手动修复且仍存在时为「再次修复」），经确认后只对该条建议执行定向修复、测试、提交、推送与自动复审。该功能不自动处理其他建议或阻塞问题，不自动合并 PR；失败、测试失败、推送失败或取消均不阻塞合并且可重试，只有新提交复审未再报告才标为已解决；推送失败保留本地提交，可通过「重新推送」复用该提交（v3.6.11，见 FR-15/FR-16）。详见 FR-15。
- **推送失败后重新推送并续跑复审（v3.6.1，2026-12-21 已实现；v3.6.11 范围扩展到手动定向修复）**：PR 修复已提交但推送失败且隔离工作区保留本地修复提交时，面板底部主按钮变为「重新推送」——包括①自动修复 `status === 'push_failed'`（v3.6.1），以及②手动定向修复 `status === 'clean'` 且最近一轮为 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有 `commitSha` 的本地检查点（v3.6.11）。点击后复用本地提交、不重跑模型修复与测试；若远端分支仍停在记录的上次提交则直接普通推送，若远端已有新提交则先 `fetch` 再变基到远端最新后普通推送；成功后沿用当轮轮次复审（自动修复走既有复审/自动循环；手动修复仅走一轮定向复审、不进入自动修复循环、不改动其他建议）。变基冲突时立即 `rebase --abort`，保留本地修复提交、不覆盖远端，自动修复回到 `push_failed`、手动修复回到 `clean` 且建议保持 `advisory`，仍可再次「重新推送」。不自动重试、不自动合并 PR。详见 FR-16。
- **本地审查三分区工作台（v3.6.9 方案确认；已被 v3.9.1 共享 DockPanel 本地模式收敛）**：v3.6.9 曾提出对话顶部「代码审查」浮层改为 `代码审查 / 审查日志 / 模型设置` 三个分区并保留旧本地面板实现；该方案未作为生产形态落地。实际实现以 v3.9.1 为准：对话入口复用共享 `CodexReviewDockPanel` 的 `mode:'local'`，使用「代码审查 / 轮次与日志」双 Tab 与「模型设置」入口，仓库路径、状态、步骤条、派生轮次/问题/日志与本地操作均在共享窗口内，且不触发真实模型或写入操作。详见 §5.12、FR-17 历史说明与 FR-26。
- **面板冲突感知与更新分支（v3.8.0，方案A，已实现并通过门禁；v3.8.6 收紧按钮可见条件）**：PR 审查面板读取 Forge 的 `mergeability` 与 `branchUpdates`，在 `mergeability` 为 `conflicting` 或 `branchUpdates` 非空时展示冲突横幅；**「更新分支」按钮仅在 `branchUpdates` 非空、且任务非 `running`、非 `readOnly` 时显示**（v3.8.6 修正：仅 `mergeability==='conflicting'` 但 `branchUpdates: []` 时属于平台无自动更新方式的内容冲突，按钮不显示，改为「打开 PR 页面」并引导人工解决后「刷新状态」）；点击后弹二次确认框选择 `merge` / `rebase`，复用 `ctx.forge.updateBranch(ref, {method:'merge'|'rebase', headSha})` 同步 base，带 `headSha` 校验与过期/漂移提示；成功后引导「重新审查」，Forge 自动合并失败（真冲突）引导人工解决。不自动解冲突内容、不 force push、不自动合并 PR；自动修复循环 10 轮预算与 v3.7.0「修复问题」语义不变。详见 FR-19。
- **面板内本地解决分支冲突（v3.8.7 新增）**：当 `mergeability === 'conflicting'` 且 `branchUpdates` 为空（平台无自动更新方式、真内容冲突）、任务非 `running`、非 `readOnly` 时，在「⚠ 与 main 有冲突」横幅**上方**显示「解决冲突」按钮（横幅仍保留「刷新状态」提示与「打开 PR 页面」安全外链）；点击后经二次确认，在隔离工作副本中本地合并 base、由模型按冲突区块精确解决冲突、`git add` + `git commit` 后普通推送 PR 源分支，并自动执行一轮复审；只使用普通 push，不 force push、不改写历史、不自动合并 PR；失败、超限或远端漂移不改动远端，保留重试入口。详见 §5.10、§8.10、FR-22。
- **修复模型确认无需修改时正常收口（v3.8.4，已实现并通过自动化门禁）**：用户点击「修复问题」后，若修复模型核实原阻塞问题在当前文件中已解决或属误报，返回空 `edits` + `noFixNeeded:true` + `resolvedFindings` + 证据摘要；系统不再抛「DSH 模型未提出可应用的代码修改」，按证据把确认的问题在台账中收口为 `resolved` 并展示「已确认无需修改：<证据摘要>」。全部确认时任务收口 `clean`、`fixRecord.status='no_fix_needed'`、`pushed=false`、`error=null`，不推送、不追加复审、无红色错误横幅，正常发布审查说明；仅部分确认时其余问题回到 `open` 并收口 `blocked` 且给出明确提示；普通空 `edits`（不带 `noFixNeeded`）仍按真实缺陷报错。详见 §5.9、FR-21。
- **PR 讨论修复分类持续状态（v3.8.11 新增）**：在 v3.8.10 讨论修复闭环基础上，将「PR 讨论修复」按「修复前 / 修复中 / 修复后」三类场景组织；服务端在准备副本、修复模型、独立复审、逐条回复/解决各步骤持久化每条讨论的 `threadStatus`、`detail` 与队列位置，前端 1.5s 自动轮询同步，运行中禁用勾选与修复按钮；每条讨论行内直接呈现当前动作、已解决结果或未解决理由，不自动合并 PR、不强制解决未确认讨论。详见 §5.11、FR-25。
- **PR 讨论修复自动恢复（v3.10.2 新增，需求同步；v3.10.3 修订手动分类复位与读取跳转，自动化与真实隔离 DSH 冒烟已通过）**：PR 详情「PR 讨论修复」在首次进入、离开重进、PR 切换、浏览器刷新、「刷新状态」、focus 与轮询时自动恢复上一状态与逐线程结果，无需用户先手动点「读取未解决讨论」。数据契约是 `state`/`auto` 响应的顶层 `discussion` 快照（后端由 `discussions.json` 持久化）；客户端自动同步只读消费 `state/auto`，不自动调用 `discussions` 或 `fix-discussions`，不触发模型/Git/GitHub 写；显式「读取未解决讨论」保留为从 GitHub 重新拉取的兜底，且点击后在发请求前立即跳「修复前」，失败也停留「修复前」并显示可读错误。未读取的 idle 快照 `threads=null` 不误显示「当前没有可修复的未解决讨论」。默认分类随状态：`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前；用户手动切到 `before`/`after` 后保留，手动 `during` 在任务 `running→done/partial/failed` 时自动清除归「修复后」；终态后手动再点「修复中」查看过程不被后续轮询覆盖，再次修复→终态仍复位，PR 切换重置 ref 与手动分类。终态且末步时「完成」显示 `done ✓` 不再 `active`。旧响应/缺字段兼容保留旧态或可读错误，PR 切换/过期响应不得串写（A→B→A 隔离），控制台零异常。计数以最终 GitHub 刷新为准，不把本地 `state.message` 当 GitHub 已 resolve 证据。详见 §5.11、§5.12、§9、FR-25 与测试用例第 56/57 节。
- **普通对话「代码审查」面板与 PR 右侧审查窗口一致（v3.8.11 提案；v3.9.1 已落地共享复用）**：v3.8.11 曾提出统一弹层 `CodexReviewUnifiedDialog`（含「PR 审查窗口 / 本地工作区」双模式），其双模式已被 v3.9.0 取消；v3.9.1 进一步把普通对话单本地入口改为内嵌共享 `CodexReviewDockPanel`（`mode:'local'`），复用同一套组件与交互（`代码审查 / 轮次与日志` 双 Tab +「模型设置」入口、步骤条、轮次时间线、问题/台账兜底、状态徽标/横幅与本地标准操作），同时保留当前会话工作区、按会话仓库路径隔离、顶部触发按钮及 PR 详情页右栏按需挂载语义；PR 专属能力在本地不显示不调用。详见 §5.12、FR-26 与第 50 节用例。

### 4.2 P1（本期完善）

- 完整自动化测试、PRD、用例、可交互原型、测试报告。
- 大 diff 截断提示、日志行数限制、修复文件数量/大小上限。
- 合并前校验当前分支、已审查分支 HEAD 快照、工作区干净。

### 4.3 后续候选（不在本期承诺）

- PRD 中可选择范围/轮次的图形化高级选项；审查历史对比；通知中心；多人并发仓库锁；DSH 回退的多模型自动重试；审查规则自定义。

### 4.4 并行化提案范围与阶段（v3.10.0）

> 状态：**控制面/API/UI 与受控自动化已实现，受控测试 49/49 通过；真实执行器接线与真实宿主/浏览器验收待完成**（见测试报告 §78）。L1/L2/L3 状态机、规划、聚合门禁、锁/持久化与受控动作已交付；默认关闭，不改变现有单 Agent 审查/修复流程与旧 UI，不宣称真实执行器或真实宿主已验收。

| 阶段 | 范围 | 说明 | 优先级 |
| --- | --- | --- | --- |
| L1 多 PR 外层并行（首批） | 对多个 PR 各自独立发起审查/修复任务，外层编排并发与限流 | 复用现有 PR 审查 API；每个 PR 独立子 Agent/任务；并发默认 4、硬上限 8；429 冷却降并发、顺序重试且不重复唤醒；单 PR 失败隔离；批次状态聚合；可按单 PR 或整批取消；不自动合并。详见 FR-27。 | 首批（提案） |
| L2 单 PR 只读审查分片（次批） | 单个 PR 的只读审查按文件/大文件 hunk 拆分给多个 worker，再确定性聚合 | 仅改动文件 ≥12 或 diff ≥40,000 字节时启用（否则单 Agent）；冻结 `baseSha/headSha/diffHash`；分片只读不写文件；全部完成且快照一致才聚合，否则 `partial/failed`，不得判为 `clean`。详见 FR-28。 | 次批（提案） |
| L3 PR 隔离副本并行修复与集中集成（后续） | 同一 PR 的多个阻塞问题按独占文件路径分组，在各自隔离 worktree 并行修复，再由主流程串行集成、单次推送与独立复审 | 仅 PR 模式；仅 `open/still_open` 阻塞项；同文件 findings 归入同一 unit，禁止同文件并发写；默认最多 4 worker、硬上限 8；集成冲突/失败不提交不推送不标 `resolved`；并行修复计 1 轮、10 轮预算不变。详见 FR-29。 | 后续（提案） |
| 本地工作区并行修复 | 本地审查修复调用子 Agent 并行 | 首版**不做**：本地共享工作区无法提供 PR 隔离副本同等的安全边界，列为 P2 后续评估。 | P2（不承诺） |

阶段出口条件见 §12（M5 设计评审 → M6 L1 → M7 L2 → M8 L3/本地 P2）；数据契约见 §7.7，交互见 §8.11，验收项 50–58，测试用例第 51–54 节，设计文档 `docs/审查并行化方案设计.md`。

## 5. 核心用户流程

### 5.1 主流程：自动引擎审查与修复

1. 用户在特性分支准备好改动，点击顶部“代码审查”，面板打开。
2. 面板读取仓库状态；首次显示“尚未运行审查”。
3. 点击“开始审查”（默认 `uncommitted`）。服务校验：插件启用、仓库可访问、无运行中任务、非目标分支、非 detached HEAD、有可审查改动。
4. `resolveEngine` 选择引擎：
   - `engine=codex`：必须找到 Codex CLI，否则报错。
   - `engine=dsh`：直接使用当前会话模型选择；缺失则报错。
   - `engine=auto`：先探测 Codex；找到则用 Codex；未找到则要求 `ctx.llm.stream` 与 `{provider, model}`，用 DSH 模型。
5. 后台运行循环：审查（reviewing）→ 阻塞问题？→ 修复（fixing）→ 可选测试（testing）→ 提交（committing）→ 有 origin 则推送（pushing）→ 下一轮复审。
6. 复审无阻塞：无修复提交为 `clean`；有修复提交为 `awaiting_merge`，记录 `approvedHead`。
7. 用户点击“并入 main”后按钮变为“确认合并到 main”；确认后服务校验并合并；如有 origin 则推送目标分支。用户也可“暂不合并”。

### 5.2 分支/提交范围

- `branch`：要求工作区干净；基准为目标分支本地或 `origin/<target>`；审查 `base...HEAD` 的提交差异；无提交则拒绝。
- `commit <sha>`：只审查指定提交，强制 `autoFix=false`，不产生合并邀约。

### 5.3 异常流程

- 模型返回无法解析的 JSON / 调用失败 / 进程非零退出：进入 `blocked`，展示错误。
- 修复未改动文件：进入 `blocked`（“未产生任何文件改动”）。
- 修复后工作区恢复到与 HEAD 一致：`clean`，无待合并提交。
- 测试失败：作为 high 阻塞问题进入下一轮修复；达到轮次上限仍未解决 → `max_rounds`（自动修复循环停止，单任务 10 轮预算上限不变；台账仍有未解决阻塞时面板显示「修复问题」，可点一次修完全部未解决阻塞并只做一轮复审后停下，复审仍有阻塞则按钮继续可用，或人工处理/重新审查）。
- 推送当前分支失败：保留本地提交，状态 `push_failed`；PR 审查面板提供「重新推送」，成功后可继续当轮复审（v3.6.1，见 §5.6）。手动定向修复推送失败保留本地提交且任务保持 `clean`，同样提供「重新推送」并仅做一轮定向复审（v3.6.11）。
- 用户取消：终止当前任务的子进程或中断模型流，状态 `cancelled`。
- 合并冲突/脏工作区/分支漂移：拒绝并尽量恢复合并前分支与状态；原 `awaiting_merge` 可重新处理。

### 5.4 代码审查页的 PR 审查（v1.2 引入；v3.1 增加检查失败自动修复；v3.3 主题自适应；当前实现为 PR 详情原生右栏内嵌面板，不再注册独立右侧栏 tab）

1. **自动识别，自动开始，手动兜底**：用户在 DSH 左侧打开「代码审查」页面并点开 PR 详情，插件把审查面板挂载到该详情原生右栏 `<aside>` 的末尾（原生合并 / 检查 / 评审卡片下方），默认显示「代码审查 / 轮次与日志」两个 Tab，随原生右栏高度弹性填充剩余空间。PR 身份取自当前 Forge 详情与内置卡片 `ownerProps.url`（规范化），切 PR / 切平台时随当前 PR 重新载入，不靠 DOM 嗅探当前 PR、也不卡在旧 PR。默认自动调用 `auto` 发起审查；取消勾选「自动审查」后仅展示状态，需点击「开始审查 / 重新审查」手动发起；偏好保存在浏览器 `localStorage`（默认开启）。无论开关状态如何，手动按钮始终可用；「审查历史」可回看此前 PR。旧浮窗默认不注册，仅保留回退开关（`localStorage.codex-review:legacyOverlay='1'`）。
2. **自动修复默认关闭，需显式开启**：内嵌面板中的「发现问题后自动修复」默认**不勾选**，Host 配置 `autoFix` / `prAutoFix` 默认均为 `false`。显式开启后，发现 `blocker/high` 阻塞问题才进入修复、提交、推送、复审闭环；关闭时只做只读审查，但仍发布审查说明。自动与手动入口使用同一开关值。模型发起的 `codex_review_pr_start` 工具始终只读，不提供 `autoFix` 参数，只支持可选的 `maxRounds`。本地审查（非 PR）的 `autoFix` 同样默认 `false`，模型发起的 `codex_review_start` 始终只读。
3. **隔离修复与防漂移**：PR 自动修复把源分支克隆到插件状态目录下的独立工作副本 `pr-<hash>/workspace`，不修改用户本地工作仓库。修改前校验远端源分支 head 与已审查的 `headSha` 一致；不一致（如 fork PR、分支刚更新）立即停止。每轮修复在所选/回退后的引擎内完成（v3.6.12：`engine=auto` 时若 Codex 修复超时、退出异常或正常退出却未产生有效改动，自动回退当前会话所选的 DSH 模型重试当前修复步骤，不新增轮次/预算，见 FR-03），校验有实际文件改动后提交，可选运行 `prTestCommand`，以普通 push（不使用 force）只向 PR 源分支推送修复提交，再以本地 `baseSha...HEAD` 复审。达到 `maxRounds` 仍有阻塞为 `max_rounds`（**自动修复循环**的预算上限，不限制用户手动点击「修复问题」）；台账仍有未解决阻塞且非只读时面板显示「修复问题」，点一次修完全部未解决阻塞并只做一轮复审后停下，复审仍有阻塞则按钮继续可用（见 FR-14）；两个引擎都未产生有效改动或 DSH 回退也失败时为 `blocked`，可查看合并原因后显式「重试修复」或人工处理；推送失败为 `push_failed` 并保留本地提交，用户可点击「重新推送」恢复并续跑当轮复审（v3.6.1，见 §5.6；手动定向修复推送失败见 v3.6.11 与 FR-16）。插件**不合并 PR**。非阻塞建议不自动修复；用户可按 FR-15 手动定向修复（v3.6.0 已实现）。
4. **审查说明评论**：无论手动/自动、只读/自动修复，任务结束（`clean / issues_found / max_rounds / push_failed / blocked`）都通过 Forge `submitReview(ref, { headSha, kind: 'review', event: 'comment', body, comments: [] })` 发布审查说明到评论区，绑定最终审查提交。Markdown 包含结论、实际引擎、修复轮次（已执行/上限/修复提交数）、分支、总结、逐轮修复记录、问题清单（级别、文件位置、问题、已修复/未解决/建议状态，复审新问题单列）及署名。评论结果 `published / failed / unknown / disabled`，发布失败不改变代码审查结论；发布期间快照 `commenting: true`，状态查询等待发布完成。`prComment: false` 时不发布，结果为 `disabled`。
5. **引擎、上下文与安全**：沿用 `engine=auto`，有 Codex CLI 用 Codex，否则用当前会话 DSH 模型。Codex 审查以只读沙箱、独立状态目录、stdin prompt 运行，PR 审查不允许 bypass；DSH 仅调用 `ctx.llm.stream`，不授予工具。PR 标题、描述、diff 视为不可信数据并用边界包裹；diff 超过 80,000 字符或描述超过 8,000 字符时截断并明确提示。PR 描述读取失败只记日志。模型/引擎/修复能力沿用本地审查的路径与文本替换安全校验。
6. **Host API**：浏览器通过同源、需认证的 `POST /codex-review/pr-api` 提交 `auto/start/state/cancel`、PR 链接、模型选择及自动修复参数（v3.6.0 已新增 `fix-advisory`，见 FR-15；v3.6.1 已新增 `retry-push`，v3.6.11 起同时支持手动定向修复本地检查点，见 FR-16）。模型选择由客户端从当前会话解析 `provider/model/reasoningEffort`，Host 校验结构、长度并转发；不携带密钥或任意端点。Host 通过 `ctx.forge.changeRequestFromUrl` / `latest` 解析变更请求并读取 `fetchChecks`、`diff`、`readDescription`；不执行本地 `git fetch`、不切换用户分支。
7. **幂等与恢复**：同一 PR 同一 head 运行中复用任务，已完成直接复用结果；同一 head 已取消/阻塞/中断不自动重启，需显式「重试修复」或「重新审查」。v3.6.12 的 Codex→DSH 回退只发生在当前运行任务的修复步骤内（同一任务、同一轮次、不追加预算、不新建任务），任务一旦进入终止态 `blocked` 不会在后台自动再次运行。head 变化时，即使上一任务是 `cancelled / blocked / interrupted`，`auto` 也会比较最新 head 并启动新任务；`paused / push_failed` 保持原状态（`push_failed` 与手动修复未推送本地检查点均需用户显式「重新推送」恢复，见 §5.6）。面板保持打开时每 12 秒节流探测新 head（窗口重新获得焦点也会探测）。自动修复推送后 head 变化时，复审基于该次修复的最终提交，不重复触发新任务。状态持久化到 `~/.dsh/codex-review/pr-<hash>/state.json`，重启后未完成任务标记为 `interrupted`；运行中可取消，取消会中断 Forge 读取、Codex 子进程、DSH 模型流或 Git 操作；取消/暂停/终止本身不会触发回退。
8. **PR 面板渲染隔离（v1.9，v3.0 沿用）**：内嵌面板与会话侧栏面板是两个独立组件；PR 面板必须自行持有审查历史 `historyOpen/historyItems/historyDetailId/historySnapshot/historyLoading/historyError` 等状态，不能引用侧栏组件内部的 state。面板外层设置渲染错误边界，组件异常时显示可读错误堆栈，避免被 DSH slot 静默 abdicate；错误只在代码审查页展示，不进入普通对话。
9. **面板内嵌与身份传递（当前实现）**：PR 面板通过 `shell.overlay` 插槽 + `ReactDOM.createPortal` 挂载到 Forge PR 详情原生右栏 `<aside>` 内的 `#codex-review-dock-host`，不是固定浮层，也不再注册独立右侧栏 tab；仅当代码审查 PR 详情存在时渲染，离开页面即卸载、后台任务不中断。卡片头部保留「用 Codex 审查」动作与状态徽标，卡片挂载时把其 `ownerProps.url` 登记为当前审查目标并写入 `prUiStore`（按 URL 分桶）。旧 `PrOverlay` 浮窗仅在 `localStorage.codex-review:legacyOverlay='1'` 时作为回退注册；默认只渲染内嵌形态。

### 5.5 非阻塞建议手动定向修复（v3.6.0 新增，已实现）

1. **可发起条件**：任务最近一次审查结论为通过（`status === 'clean'`，没有待处理阻塞问题）、审查说明发布不处于 pending（`prCommentPending === false`）、没有正在运行的流程，且检查修复（check-fix）没有活跃写入。
2. **选择建议**：面板中每个 `status === 'advisory'` 的非阻塞建议行都显示「修复此建议」；若该问题已尝试过手动修复且最新一轮复审仍报告它，则显示「再次修复」。按钮可见性与问题出现在第几轮无关，历史轮次中的同一问题也显示同一按钮；已解决或阻塞问题不显示按钮。
3. **确认**：点击按钮弹出「修复建议 #N」确认对话框，展示「仅修复这一条非阻塞建议：<标题>」、执行步骤与不合并/不改其他建议的说明。取消、Esc 或点击遮罩关闭对话框且不改变任何状态；只有点击「开始修复」/「再次修复」才发起请求。
4. **执行**：确认后调用 `fix-advisory`，仅针对选中 `issueId` 准备/重置隔离工作区 → 定向修复 → 运行已配置的测试命令 → 提交 → 推送 PR 源分支 → 基于新提交自动复审。同一任务同一时间只允许一个修复流程运行（包含自动修复、「修复问题」/原继续修复、手动修复与恢复），重复请求被拒绝且不产生并发写入；不新增独立任务，沿用原 `jobId`、问题编号、时间线、日志与轮次编号。
5. **结果**：推送成功后该建议进入 `pending_review`；下一轮复审未再报告才转为 `resolved`，仍报告则回到 `advisory` 并提示已尝试手动修复，可再次发起。失败、测试失败、推送失败或取消后问题保持/恢复 `advisory`、任务回到 `clean`，不阻塞合并且可重试；推送失败时保留本地提交并明确显示本地 sha、尚未复审与推送失败，用户可点击「重新推送」复用该提交并仅做一轮定向复审（v3.6.11，见 FR-16）。若复审发现新的阻塞问题，按既有阻塞流程处理，不自动修复其他问题。详见 FR-15。

### 5.6 推送失败后重新推送并续跑复审（v3.6.1 新增，v3.6.11 扩展到手动定向修复，已实现）

1. **触发条件**：以下两类情况面板底部主按钮显示「重新推送」；「重新审查」「刷新状态」为次按钮，只有用户点击后才发起，插件不会自动重试：① PR 自动修复任务以 `push_failed` 结束（v3.6.1，修复已提交到隔离工作区、远端源分支尚未更新）；② 手动定向修复推送失败，任务按 FR-15 收口为 `clean`，但最近一轮为 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有本地 `commitSha` 的检查点（v3.6.11）。只读任务、其它终态与无本地提交均不显示入口。
2. **复用本地提交**：点击「重新推送」调用 `retry-push`，任务立即进入 `running / pushing`（徽标「重新推送中」）。服务端校验隔离工作区的 HEAD 仍等于该轮记录的本地提交 `commitSha` 后直接复用，不重跑模型修复、测试或重新提交；若工作区缺失或 HEAD 不一致，则按已审查的 `headSha` 重新准备工作区并重跑该轮修复作为兜底。
3. **普通推送与远端新提交**：先以普通 push（不使用 force）推送到 PR 源分支；若远端分支仍等于记录的上次 head，推送直接成功。若远端已有新提交导致非快进，则 `git fetch origin <branch>` 后把本地修复提交变基到远端最新（`git rebase FETCH_HEAD`），成功后再普通推送。
4. **变基冲突**：立即 `git rebase --abort`，本地修复提交恢复到变基前并保留；远端分支不被改写、不执行 push；自动修复回到 `push_failed`、手动修复保持 `clean` 且建议仍为 `advisory`，本地检查点保留、仍可再次「重新推送」；日志与面板提示变基冲突及处理建议（人工处理或重新审查）。
5. **成功续跑复审**：推送成功后以实际推送的提交更新 `job.pr.headSha` 与修复记录（变基后 sha 可能变化），`pushedFixRounds/pushedFixCommits` 记入实际提交；随后直接进入当轮复审，不重复修复已推送提交、不新增任务或重置轮次编号。复审基于新 head 的 diff：自动修复无阻塞则按既有成功路径收口，仍有阻塞且自动修复开启、轮次未用尽则继续下一轮自动修复，否则进入既有 `max_rounds / issues_found` 等终态；手动定向修复仅执行一轮定向复审，不进入自动修复循环、不改动其他建议，按 FR-15 收口。PR 审查说明仍按既有链路幂等更新。
6. **取消与暂停**：重新推送运行中支持「暂停审查」「终止审查」；终止收敛为 `cancelled` 且不推送，暂停在安全边界生效。

### 5.7 本地审查三分区工作台（v3.6.9 方案确认；历史方案，已由 v3.9.1 共享 DockPanel 本地模式收敛）

> **口径说明（v3.9.1）**：本节三 Tab（`代码审查 / 审查日志 / 模型设置`）与「仅改变信息架构、不复制 PR 面板」是 v3.6.9 的方案记录，不再是当前生产形态或验收目标。当前实现见 §5.12 与 FR-26：普通对话入口内嵌共享 `CodexReviewDockPanel` 本地模式，使用「代码审查 / 轮次与日志」双 Tab 与模型设置入口，组件复用但本地/PR 数据源与动作隔离。下 1–5 条仅作历史追溯。

1. **入口与分区**：用户点击会话顶部「代码审查」按钮后打开同一浮层对话框；面板内容分为 `代码审查`、`审查日志`、`模型设置` 三个 Tab，默认停留在 `代码审查`。关闭/重开保持当前 Tab 与既有任务运行状态；仓库路径输入框、开始/取消/刷新、状态胶囊与摘要行始终可见，不随 Tab 切换丢失。`模型设置` 沿用 FR-03 与 v3.6.8 目录方案，只是从原详情展开区移动到独立 Tab。
2. **代码审查分区**：未开始时显示当前会话工作区目录、状态「尚未运行审查」和空的过程引导；运行中/完成后按 `准备 → 审查中 → 修复中 → 测试 → 提交/推送 → 完成` 高亮当前阶段，未执行阶段保持置灰。下方按时间顺序展示审查轮次卡、修复轮次卡和关键结果（结论、引擎、提交、测试、推送/合并状态）；每个轮次可展开原始命令与模型输出，默认只展示可读摘要。问题台账按稳定编号列出 `blocker/high/medium/low`、文件与行号、状态（待修复 / 修复中 / 待复审 / 已解决 / 未解决 / 仍存在 / 建议 · 非阻塞）及所属轮次，与 PR 面板台账语义一致。
3. **审查日志分区**：以结构化 `logEvents[]` 为主数据源，按 `source`（审查、自动修复、手动修复、检查修复等）和轮次分组；每条事件显示可读短文案、时间、来源和轮次，原始 git/模型输出折叠到「技术详情」并脱敏。同一事件的创建与完成原地更新，不重复刷屏；事件数量上限按 §9 执行。旧任务没有 `logEvents[]` 时回退当前 `logs[]`，按普通文本行展示并标注「旧格式日志」，不空白、不报错。
4. **模型设置分区**：引擎选择、Codex 模型目录下拉、自定义模型 ID、DSH provider/model/reasoningEffort 与保存按钮全部在该 Tab 内；保存后本地面板与 PR 抽屉共享配置并即时一致，显式 `engine:dsh` 时 Codex 控件禁用但保留已保存值。该 Tab 不展示审查结论、问题台账或原始日志。
5. **只读与边界**：三分区重构只改变展示与配置入口，不改变 `state/start/cancel/skip/merge/config` API、自动修复开关默认值、会话目录解析、仓库路径覆盖与 PR 审查流程；演示与自动化不点击保存/开始/修复问题（原继续修复）等会触发真实模型或写入的操作，真实 DSH 冒烟使用只读快照夹具。

### 5.8 PR 与 main 冲突时的分支同步（v3.8.0 新增，方案A）

1. **感知**：审查面板展示 Forge 提供的 `mergeability`（含 `conflicting`）与 `branchUpdates` 信息；当 `mergeability` 为 `conflicting` 或 `branchUpdates` 非空且任务非 `running`、非 `readOnly` 时，显示冲突横幅。**「更新分支」按钮仅在 `branchUpdates` 非空时显示**（v3.8.6 修正）；若 `mergeability` 为 `conflicting` 而 `branchUpdates: []`（平台不支持自动更新、存在真内容冲突），横幅改为「当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』」并提供「打开 PR 页面」安全外链，不显示「更新分支」。只读或旧快照缺少字段时只保留既有入口，不显示按钮，也不报错。人工解决冲突后点击「刷新状态」时，即使 PR head 未变，服务层也必须重新读取并更新 `mergeability`/`branchUpdates`，使横幅随真实合并状态消失或切换（v3.8.6 补强）；「审查通过」不代表冲突已解除。
2. **确认与调用**：用户点击「更新分支」后弹出二次确认框，选择 `merge` 或 `rebase` 并展示当前 `headSha`；确认后复用 Forge 的 `ctx.forge.updateBranch(ref, {method:'merge'|'rebase', headSha})`，以 `headSha` 校验防止在过期快照上误更新。
3. **结果分流**：`stale` 或 `head` 漂移导致更新失败时，提示刷新状态后再试；Forge 自动合并失败（真冲突）时明确提示需人工解决冲突内容，不自动改写冲突文件；更新成功后提示并引导「重新审查」，让审查结论基于新的 base/head。
4. **红线与不变项**：全程不自动解冲突内容、不 force push、不自动合并 PR；自动修复循环单任务 10 轮预算与 v3.7.0「修复问题」按钮语义保持原样，冲突同步入口不改变现有审查/修复/合并流程。

### 5.9 「修复问题」确认无需修改时的收口（v3.8.4 新增，已实现）

1. **触发场景**：用户点击「修复问题」后修复模型检查当前文件，发现原报告阻塞问题已被其他改动解决或属误报（例如全局 `[hidden] { display: none !important; }` 已覆盖 `.difControls`），返回 `{"edits":[],"noFixNeeded":true,"resolvedFindings":[编号],"summary":"证据说明"}`。提示词明确区分此情形与「仍有真实缺陷但无法安全修复」。
2. **识别与区分**：`runDshFix` 识别 `noFixNeeded:true` 不再抛「DSH 模型未提出可应用的代码修改：…」；空 `edits` 且不带 `noFixNeeded` 仍视为真实缺陷未修复并继续报错。Codex 回退中 `resumingPartialWork` + `existingFixComplete:true` 的结果仍走原有指纹/提交流程，避免丢掉部分改动。**v3.8.4 补强（2026-12-23 20:47）**：针对模型在 `summary` 写明「The finding is stale … no edit is needed / 已解决 / 属于误报」却漏写布尔字段的情况，新增 `summaryConfirmsNoFixNeeded(summary)` 摘要证据兜底；仅在空 `edits`、非 `resumingPartialWork` 且摘要明确含「无需修改/无需改动/无需修复/stale/false positive/already resolved|fixed|addressed|hidden|covered|present|contains/no edit(s) needed/required/necessary/属于误报/已解决/已被…覆盖」等证据措辞、且不含「still a real defect/bug/issue/problem」「cannot/unable to safely fix」「needs/should/requires a fix/change/edit」「manual fix is required」「not safe to fix/edit」「无法安全修复」「仍是真实缺陷/问题」「需要人工/手动修复」等相反表述时识别为无需修改；`job.noFixNeededResult` 的 `nos` 仍仅来自显式 `resolvedFindings`。Codex 回退 `resumingPartialWork` 只认显式 `noFixNeeded`（`true` 或 `'true'`），避免「无需进一步修改」被误判为问题不存在而丢掉 Codex 已落盘改动；`DSH_FIX_SYSTEM_PROMPT` 追加硬性要求：即使判断无需编辑，也必须在 JSON 中给出 `"noFixNeeded": true` 与 `"resolvedFindings"`，不得只写在 `summary`。
3. **全部确认**：`runPrJob` 在 `noFixNeededResult` 时跳过指纹比对与 Codex 回退检查，把 `resolvedFindings` 中确认的问题在台账中收口为 `resolved`（`lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`），修复卡与审查卡均显示「已确认无需修改：<证据摘要>」，审查记录摘要显示「其中 N 项经模型确认无需修改」；`client.js` 对 `fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签；本轮 `fixRecord.status='no_fix_needed'`、`pushed=false`，任务 `job.status='clean'`、`error=null`，不推送、不追加复审、不显示红色错误横幅、不显示「修复问题」按钮，按既有链路正常发布审查说明。
4. **部分确认**：`resolvedFindings` 之外仍有未确认阻塞时，仅确认的问题收口为 `resolved`，其余问题回到 `open` 并收口 `blocked`，界面给出明确提示（哪些已确认无需修改、哪些仍需处理），不误报全部通过、不伪造提交或推送。
5. **范围边界**：`check-fix-service.js` 的检查失败修复流程暂未引入 `noFixNeeded` 语义，保持原行为；自动修复循环、手动定向修复、v3.8.3 过期建议与 v3.8.0 冲突更新分支的既有语义不变。

> **v3.8.4 补强（2026-12-23 20:47）历史说明**：上面第 1–5 条为 20:26 初次同步口径；20:47 落盘补强保留显式 `noFixNeeded:true` 主路径，仅新增上述摘要证据兜底与相反表述排除，不改变台账收口、状态机与 UI 证据呈现。补强后「普通空 `edits` 或摘要仍为真实缺陷无法安全修复仍报错；Codex 回退只认显式 `noFixNeeded`」为验收硬边界；用例 `TC-NOFIX-06`（第 42 节）与 `docs/TEST_REPORT.md` §53.4 覆盖。

### 5.10 面板内本地解决分支冲突（v3.8.7 新增）

1. **入口与可见条件**：当 `mergeability === 'conflicting'` 且 `branchUpdates` 为空（平台未提供自动更新分支方式）、任务非 `running`、非 `readOnly` 时，在「⚠ 与 main 有冲突」横幅**上方**显示简洁按钮「解决冲突」；横幅只保留标题「⚠ 与 main 有冲突」以及「刷新状态 / 打开 PR 页面」提示，不重复输出冗长说明与底部按钮。运行中按钮禁用显示「解决冲突中…」，横幅切换蓝色进度态「正在解决冲突」；只读或已有 `branchUpdates` 时不显示该按钮，仍走 FR-19 的「更新分支」路径。
2. **二次确认**：点击「解决冲突」弹出 `role=dialog` 确认框，正文「本地合并 base 并普通推送，完成后自动复审。」，按钮「取消 / 解决冲突」；取消/Esc/遮罩不发起请求。确认后进入进行中态并禁止重复提交。
3. **服务端执行**：`POST /codex-review/pr-api` 白名单 action `resolve-conflict` → `startPrResolveConflict(urlHint, { headSha })`。校验非 `running`、非 `readOnly`、`headSha` 与快照一致、`mergeability === 'conflicting'`、`headBranch`/`baseBranch` 存在；在隔离副本中 `fetch` base 最新提交，`git merge --no-commit --no-ff <baseHead>`，仅收集 `diff --name-only --diff-filter=U -z` 的未解决冲突文件（上限 20 文件 / 90,000 字符 / 拒绝二进制），把 `<<<<<<< … ======= … >>>>>>>` 冲突区块编号交给模型生成 `hunks`，按 `(file, hunk)` 精确区间替换，校验文件无残留冲突标记后 `git add` + `git commit -m "merge(codex-review): resolve conflicts with <baseBranch>"`；推送前再次核对远端 head 仍等于确认时的 `headSha`，仅执行普通 `push`（不 force push）。
4. **成功与复审**：推送成功后更新 `job.pr.headSha` 为新的本地提交 sha，在同一任务上自动执行一轮复审（`resume:true, expectedHead: 新 head`），不重跑审查模型、不新建任务、不消耗自动修复 10 轮预算；冲突横幅随 Forge 最新 `mergeability` 收起，时间线新增「解决冲突 · 已推送」与复审轮次。
5. **失败与红线**：模型无解、冲突标记残留、超限、二进制文件、远端 head 漂移、推送失败或取消，均 abort 合并、不改写远端、不伪造已解决，展示可读错误并保留「解决冲突」重试入口；全程不自动合并 PR、不 force push、不改写 PR 历史；自动修复循环 10 轮预算与 v3.7.0「修复问题」语义不变。

### 5.11 PR 讨论修复分类持续状态（v3.8.11 新增）

1. **三类场景组织**：「PR 讨论修复」卡片按「修复前 / 修复中 / 修复后」三类组织，用户可在分类间切换查看；每类只展示对应分组，不堆叠无关徽标。修复前显示「待处理讨论」一个分组与「读取未解决讨论 / 修复所选（N）/ 修复全部」入口；修复中显示当前流程步骤条（准备副本 → 修复模型 → 独立复审与回复 → 完成）与「处理队列 / 已处理」或「复审与回复中 / 已回复并解决 / 保持未解决」分组；修复后只显示「已回复并解决 / 保持未解决」两组，未解决原因附在原讨论行内。
2. **每步持久化与自动同步**：`state.discussion` 在 `fix-discussions` 的每个关键步骤写入 `phase`、`progress`、`summary`、`message` 及每条讨论的 `threadStatus`（`waiting / queued / running / resolving / resolved / unresolved`）与 `detail`（当前动作或未解决理由），持久化到 PR 状态文件；前端在讨论修复 `status:'running'` 时每 1.5s 轮询 `state`，运行中「读取未解决讨论」显示「自动同步中…」、复选框与修复按钮禁用；宿主重启后运行态按既有中断收口规则处理，不把旧运行态误报为新任务。
3. **行内结果与未解决原因**：结果直接落在原讨论行内，不必再点击「读取未解决讨论」才看到成功与未解决；每条行内显示动作状态与结论，复审未确认项写明理由（如「现有测试未覆盖错误重试路径」「改动涉及文档口径，需人工确认」），不自动回复或强制解决；「读取未解决讨论」仅用于重新从 GitHub 拉取最新列表，不覆盖正在运行的本地状态。
4. **红线与并发**：v3.8.10 的前置校验、互斥写锁、head 新鲜度、独立复审判定、GitHub 回复/解决与部分失败恢复全部保留；不自动合并 PR、不把未确认讨论标为已解决、不重复回复同一 SHA；运行中仍禁止其他并发写入口。

5. **进入/重进/刷新自动恢复（v3.10.2 新增）**：客户端在首次挂载、离开 PR 详情后重进、PR 切换、浏览器刷新/点击「刷新状态」、window focus 与 1.5s 轮询时，统一从 `pr-api` 的 `state`/`auto` 响应顶层 `discussion` 快照恢复「PR 讨论修复」状态与逐线程结果，无需用户先点「读取未解决讨论」。后端持久化契约不变：`discussion-fix.js` 将逐线程状态写入 PR 状态文件 `discussions.json`，`pr-api.js` 在 `state`/`auto` 顶层返回 `discussion`（不只放在 `snapshot` 内）；客户端 `prApi()` 旧实现只返回 `data.snapshot` 导致重进后 `discussion=null`、轮询不触发的问题随之修复。自动同步只读消费 `state/auto`：**不得**自动调用 `pr-api` 的 `discussions`（非运行态该动作会请求 GitHub 并写盘）或 `fix-discussions`，不触发模型、Git/GitHub 写操作；显式「读取未解决讨论」按钮保留，仍用于从 GitHub 重新拉取最新线程列表（作为兜底），不在自动同步白名单内。
6. **默认分类与手动优先级（v3.10.2 新增；v3.10.3 修订）**：未手动选择时，分类默认随讨论状态：`running`→「修复中」、`done/partial/failed`→「修复后」、`idle`→「修复前」；显式点击「读取未解决讨论」（`loadDiscussions`）在 `prUrl/discussionBusy` 守卫后、发 `prApiData('discussions')` 请求前立即 `setDiscussionCategoryChoice('before')`，读取成功或失败均停留「修复前」，失败显示可读错误。用户手动选择 `before`/`after` 后，轮询/自动同步不得覆盖；切换 PR 或重新初始化面板时复位为按状态推导。未读取过的 `idle` 快照 `threads=null` 时，界面显示「尚未读取未解决讨论」类引导（提供「读取未解决讨论」兜底），不得误显示「当前没有可修复的未解决讨论」这种已确认无讨论的空态；`threads` 为空数组才表示已读取且无未解决讨论。`threads` 有内容时保持既有「修复前」分组与行内结果展示。
7. **PR 切换/过期响应隔离与异常恢复（v3.10.2 新增）**：每个请求携带发起时的 PR 作用域，响应返回时若当前 PR 已变化（A→B→A 或快速切换）则丢弃，不得把旧 PR 的 `snapshot`/`discussion` 写入新 PR 的界面状态；切换 PR 时清空旧讨论状态与手动分类。`state/auto` 缺少顶层 `discussion`（旧后端/旧快照）或请求失败时，保留已展示的旧态或显示可读错误信息，不回退为空白误导；控制台零未捕获异常/`console.error`。该条为只读自动同步的异常口径，不改变 v3.8.10 的写锁/持久化与 v3.8.11 的 `status` 轮询语义。
8. **终态自动复位手动「修复中」与末步完成态（v3.10.3 新增）**：`discussionStatusRef` 记录上一次讨论状态，全部讨论写入路径（含 `applySnapshot`、`applyEnvelope`、`fetchLocalState`、PR 切换 reset、`loadDiscussions`、`controlFixDiscussions`）统一走 `syncDiscussionState`。仅当 `previousStatus === 'running'` 且新状态为 `done/partial/failed`（终态）并且当前手动选择为 `'during'` 时，清除该手动选择（`setDiscussionCategoryChoice(choice => choice === 'during' ? null : choice)`），分类归「修复后」；显式 `before`/`after` 不清。终态后用户再手动点「修复中」查看过程，后续终态轮询因 `previousStatus` 已是终态不得再切走；再次启动修复（`running`）后又到终态时应再次复位；PR 切换 reset 调用 `syncDiscussionState(null)` 并把 `discussionStatusRef.current` 置 `null`。纯函数 `discussionCategoryFor(status, choice)` 保持 choice 优先语义不改，状态转换由组件 `syncDiscussionState` 控制。步骤条新增 `discussionTerminal`（`done/partial/failed`），最后一步在 `discussionTerminal && isLastStep && stepNo <= discussionCurrentStep` 时标 `done` 并显示 `✓ 完成`，不再 `active`；运行中保持原 `active` 行为。服务端 `applyResolutions` 终态时一次性写 `status/phase/progress/message` 并 `await save`，不存在「message 终态但 status running」的服务端路径；但前端计数以最终 GitHub 刷新为准，不把本地 `state.message` 当作 GitHub 已 resolve 的证据。

### 5.12 普通对话「代码审查」本地工作区弹层（v3.9.0 收敛；v3.9.1 复用共享 DockPanel）

1. **单一本地入口**：普通对话顶部「代码审查」按钮由 `conversation.session.header.utilities` 的 Trigger 提供，点击后打开 `CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`）；不提供「PR 审查窗口 / 本地工作区」模式切换、PR 链接输入或「打开 PR」按钮（v3.8.11 双模式已移除）。`createPrOverlay(ctx)` 先解构出 `DockPanel`，`createTrigger(Panel, DockPanel)` 将 `DockPanel` 传入对话弹层；`apply(ctx)` 保留 `Panel`/`PrPanel`/`legacyOverlay`/`registerPrReviewTab(ctx, PrPanel)` 等既有路径。
2. **共享窗口（v3.9.1）**：`CodexReviewConversationDialog` 内以 `embedded:true` 渲染 `h(DockPanel, { key: sessionId, mode: 'local', sessionId, sessionCwd, embedded: true })`，不再是旧 `CodexReviewPanel` 的仓库路径/设置表单堆叠。弹层外层保留固定 560×820 右侧卡片；DockPanel 本地嵌入时透明背景、贴合卡片并复用同一 `data-codex-review-panel` 结构、`codex-review / 轮次与日志` 双 Tab 与「模型设置」入口（同一个 `ModelSettings` 与配置接口）、状态徽标/横幅、步骤条、轮次与问题/日志区。
3. **本地数据与动作**：本地模式 `prUrl` 置空、不调用 `prApi`/`prApiData`。首次挂载仅 `reviewApi('state', { repoPath: effectiveRepoPath })` 拉取状态，不自动 `start`；仅 `snapshot.status === 'running'` 时 1500ms 轮询本地 `state`，终态停止。仓库路径输入（`aria-label="仓库路径"`）与「切换」按钮保留 per-session key `codex-review:repoPath:${sessionId}`、候选路径校验/失效回退、过期响应丢弃；沿用 v3.6.5 session cwd 解析、v3.6.2 按会话仓库路径隔离、v3.6.7 默认目录显示。本地操作保留：开始审查/重新审查（`reviewApi('start', { repoPath, engine, model, maxRounds, modelSelection（有值时）, autoFix（config 有值时） })`）、取消、刷新状态、`awaiting_merge` 两步确认合并（第二次确认才发 `reviewApi('merge', { repoPath, confirmed: true })`）与暂不合并（`skip`）。PR 专属的 PR 讨论修复卡片、暂停/终止、fix-blocking、fix-all-advisories、update-branch、resolve-conflict、retry-push、fix-advisory 及对应弹窗在本地模式不渲染、不调用。
4. **本地快照字段适配**：本地 snapshot 无 `reviewRounds/fixRounds/issues/logEvents/readOnly`；客户端从 `snapshot.round/findings/summary/updatedAt` 派生一条 `reviewRounds`，从 `snapshot.commits` 派生 `fixRounds`（`pushed` 状态与 commit sha），缺失时安全回退 `findings/logs/commits` 或明确空态，避免空值异常与永远显示「0 轮审查 · 0 轮修复」的误导；日志仍支持旧格式 `logs[]` 回退。派生仅在本地模式生效，PR 模式继续使用服务端真实字段。
5. **头部与来源**：本地模式头部显示「当前工作区：<basename>」、来源框「来源：当前会话工作区 · 随会话切换自动重载」与 `effectiveRepoPath`，仓库路径行位于来源区；不显示 PR 编号、PR 链接或「打开 PR」。对话页外层头部提示「本地工作区审查 · PR 审查请前往「代码审查」页」保持不变。
6. **PR 审查窗口归位与行为一致**：PR 审查由「代码审查」页右栏的 `CodexReviewDockPanel` 独立提供（按 `[data-forge-review-detail]` 按需挂载，离开页面卸载展示、后台任务继续）；其 `auto` 自动开始、1500ms 轮询与 focus 探新保持原行为；v3.10.2 起其自动同步只读消费 `state/auto` 顶层 `discussion` 快照并自动恢复讨论修复状态与默认分类，不自动调用 `discussions` 或 `fix-discussions`；v3.10.3 起在 `running→done/partial/failed` 且手动 `during` 时自动复位归「修复后」，终态后手动查看过程不被轮询覆盖，终态末步「完成」标 `done ✓`，点击「读取未解决讨论」在请求前立即跳「修复前」（失败亦停留），过期响应隔离保留。显式「修复所选/修复全部」按钮语义保留，旧「`discussions` 条件轮询」口径不再适用（历史）。对话页与 PR 审查窗口共用同一套组件、入口文案、状态徽标、模型设置与样式变量；两者为不同组件实例，本地/PR 数据源与动作由 `mode` 隔离，不向聊天区注入工具结果，不触发真实模型或写入操作。

### 5.13 并行审查与隔离修复（v3.10.0，控制面/API/UI 已实现；真实执行器待接线）

> 状态：**控制面/API/UI 与受控自动化已实现，受控测试 49/49 通过；真实 git worktree/model/spawner/integrationEngine/DSH subagent 执行器尚未接线，真实宿主/浏览器验收待完成**（见测试报告 §78）。并行化默认关闭（`parallel.enabled=false`），仅当用户显式开启对应开关且存在并行 run 时才出现并行 UI 与编队；关闭时与现有单 Agent 流程完全一致。接口/状态/算法以 `docs/审查并行化方案设计.md` 为准。

#### 5.13.1 多 PR 外层编排流程（L1，FR-27）

**正常路径**
1. 用户（或星阵外层编队）选定多个 PR 组成批次并显式开启并行；创建 `parallelBatch`，为每个 PR 生成一个独立子 Agent/任务，复用现有 PR 审查/修复 API 发起执行。
2. 外层调度按并发上限（默认 4、硬上限 8，且不超过 DSH 并发上限）启动 worker，其余 PR 排队（`queued`）；子 Agent 不再派生下一级 Agent。
3. 每个 PR 独立推进并持久化自身状态；某 PR 完成/失败不影响其他 PR，批次聚合各 PR 状态与结论。
4. 全部 PR 收敛后批次到达终态并展示聚合摘要；批次**不自动合并**任何 PR，合并仍需用户在各 PR 内确认。

**失败路径**：单个 PR 审查/修复失败只标记该 PR 为 `failed`（附可读错误），批次最终为 `partial`/`failed` 等如实状态，不把失败 PR 记为通过。
**429/限流路径**：命中 429 时该 PR item 进入冷却（`items[].status='cooldown'`，run 级/batch item 状态），调度降低并发并顺序重试该 PR，不重复唤醒已失败/已取消的 Agent，不形成并发重试风暴。
**降级路径**：开关关闭、宿主并发不足或编排不可用时，排队 PR 顺序执行或回退单 PR 单 Agent 运行，不改变既有审查语义。
**取消路径**：支持按单个 PR 取消（仅取消该 PR 任务并收敛为 `cancelled`，不影响其他 PR）或整批取消（停止调度、向运行中 PR 传播取消、排队项标 `cancelled`）；已推送的提交不撤销，未推送的不推送，不自动合并。
**快照漂移路径**：PR head 在审查/修复期间漂移时按各 PR 既有 `headSha` 校验处理（拒绝并提示刷新/重新审查），并行层不绕过校验、不基于旧 head 推送；漂移错误以 `error.code='PARALLEL_SNAPSHOT_DRIFT'` 标识。

#### 5.13.2 单 PR 只读审查分片流程（L2，FR-28）

**启用判定**：当且仅当改动文件数 ≥12 或 diff ≥40,000 字节时启用分片；否则走单 Agent 完整审查（与旧流程等价）。
**正常路径**
1. 冻结快照：记录 `baseSha`、`headSha`、`diffHash`。
2. 规划分片：按文件拆分；超大文件按 hunk 拆分并保留**绝对行号**；每片只读，每 worker 默认最多 4 片、硬上限 8。
3. 各分片并行审查，只读不写任何文件、不创建提交、不推送；每片返回 findings 与覆盖范围。
4. 全部分片完成且快照一致（`baseSha/headSha/diffHash` 未变）才进入确定性聚合：按去重指纹合并，保留最高严重级与全部来源；结论按既有严重级规则推导。
5. 输出 `parallelReview`（`status: 'completed'`、`aggregate.complete: true`）与聚合 findings，后续修复/评论/状态机沿用现有链路。

**失败路径**：单个分片失败时同片自动重试 ≤1 次；仍失败可由用户「重试失败分片」或「回退单 Agent 完整审查」；修复前不得把不完整结果当完整结论。
**部分结果**：任一分片未完成、重试耗尽或聚合校验不通过 → `parallelReview.status` 为 `partial` 或 `failed`、`aggregate.complete=false`；**不得**产出 `clean` 结论、不自动修复、不自动合并；UI 与评论必须明确「部分结果 / 审查未完成，非通过」。
**取消路径**：取消后 `status: 'cancelled'`，**不产出结论**、不进入修复，已取消分片不再重试。
**快照漂移路径**：分片期间 `baseSha/headSha/diffHash` 任一变化即判定漂移（`error.code='PARALLEL_SNAPSHOT_DRIFT'`），立即丢弃在途/旧分片结果，旧任务收敛为 `failed`/`cancelled`（记录 `error.code` 与原因）或按新快照以新 `reviewId` 重启（重新冻结快照、重新规划分片）；不混用旧快照与新快照的 findings，不把旧结果聚合入结论。
**降级路径**：不满足启用阈值、宿主并发不足或开关关闭时直接走单 Agent；分片不可用不影响单 Agent 流程；回退后以单 Agent 结果为准。

#### 5.13.3 隔离并行修复 → 集中集成 → 单次普通 push → 独立复审（L3，FR-29）

**前提**：仅 PR 模式；仅对 `open/still_open` 的阻塞项；只读或并行修复未开启时不可发起；本地工作区首版不做并行修复（P2）。

**正常路径**
1. **分组**：按 findings 的独占文件路径分组（同文件 findings 归入同一 unit），生成 `parallelFix.units[]`；unit 间文件集合不相交，禁止同文件并发写。
2. **隔离并行修复**：每个 unit 在独立 `worktree`/分支上由子 Agent 执行现有修复引擎（不写主工作树/PR 分支、不推送）；worker 默认最多 4、硬上限 8。
3. **集中集成**：所有 unit 完成后，主流程按确定性顺序串行应用各 unit 结果到集成分支；不自动解冲突。
4. **集成门禁**：全部 unit 应用成功后运行**一次完整测试**；通过才生成**单一集成提交**。
5. **推送**：推送前校验 `headSha`（远端未漂移），每次推送窗口只做**普通 push 一次**（不 force push、不改写历史、不自动合并 PR），并记录推送事实与 sha；成功窗口内 `pushed===true` 时 `pushAttempts===1`。
6. **独立复审**：推送后做**一轮独立只读复审**；只有复审未再报告的问题才标 `resolved`；复审仍报告则保持未解决。
7. **预算**：并行修复整体计 **1 轮**修复，现有单任务 10 轮自动修复预算不变。

**失败路径**：任一 unit 修复/测试失败、集成应用失败或集成测试失败 → 不提交、不推送、不标 `resolved`，保留隔离 worktree 现场与错误信息；push 失败 → `parallelFix.status='push_failed'`、`integration.status='push_failed'`、`error.code='push_failed'`，保留本地集成提交与现场、`pushed:false`，不标 `resolved`、不发布「已修复」评论、不使用 force，用户显式重试前校验 `headSha`（未变则在新推送窗口内普通 push 一次并续跑独立只读复审，漂移则拒推 `PARALLEL_SNAPSHOT_DRIFT`）；head 漂移 → 拒绝推送/重试并保留现场、不标 `resolved`（`error.code='PARALLEL_SNAPSHOT_DRIFT'`）；用户可「仅重试失败单元」或「改为串行修复」。集成冲突**不自动解冲突**，标记冲突文件交回用户处理。
**降级路径**：无法创建隔离 worktree、磁盘不足、并发受限或开关关闭 → 回退现有串行修复流程（单 Agent 顺序修复）；重试失败单元或改为串行修复不改变预算语义。
**取消路径**：取消停止所有运行中 unit、保留或清理现场并按既有规则失败收口；**不推送**、不标 `resolved`；不取消 PR 上其他任务。
**快照漂移路径**：开始时与 push 前均校验 `headSha`；远端 head 已变化则拒绝推送（`error.code='PARALLEL_SNAPSHOT_DRIFT'`）并保留现场，不改写远端、不标已解决，提示刷新/重新审查。
**单写者/目标锁**：同一 PR/同一任务同一时刻仅允许一个并行修复流程运行，与既有自动修复、手动定向修复、讨论修复互斥（重复请求 409）；每个文件路径同一时刻只归属一个 unit。

## 6. 功能需求

### FR-01 入口与面板

- 在 `conversation.session.header.utilities` 注册“代码审查”按钮，带状态圆点和 `aria-haspopup="dialog"` / `aria-expanded`。
- 点击打开浮层 `role="dialog"`，`aria-label="代码审查"`；再次点击、点击遮罩、按 Esc 或点 ✕ 关闭。
- 关闭面板不取消后台任务；重新打开或切回会话可继续查看状态。
- 状态文案：尚未审查、运行中、审查通过、发现阻塞问题、等待确认合并、已合并、已本地合并（未推送）、达到最大轮次、已中止、已取消、已中断、推送失败。
- **渲染稳定性（v3.5.1）**：内嵌审查面板（`CodexReviewDockPanel`）在真实 React/DSH 运行时必须无异常挂载；组件体内使用的模块级常量、样式与辅助函数必须在组件函数执行前完成初始化，不得因先使用后声明触发 TDZ 而导致 slot 静默移除。任何新增或调整面板渲染代码后，需同时通过真实 DSH 界面复验与 `dock-panel.test.mjs` 的「顶层 const 先声明后使用」静态回归。

### FR-02 仓库与路径

- 面板显示“仓库路径”输入框与“切换”按钮；输入框默认直接显示当前会话工作区目录，避免用户误以为必须填写 Git 仓库路径（v3.6.7）。输入框的可见值只是展示与编辑载体：未显式选择其他仓库时，传给 `state/start` 的 `repoPath` 必须保持空值，交给后端按当前会话目录审查；清空输入或填回当前工作区会归一为无覆盖。
- 当前会话目录必须从 DSH 会话宿主标准注入解析：`conversation.session.header.utilities` slot 是 session 作用域，只传 `sessionId/useProjection/useSessions/useWorkspaces`；触发器稳定、无条件调用 `useProjection('workingDirectory')`、`useSessions(snapshot.byId[sessionId].cwd)`、`useWorkspaces(owner workspace.path)`，按此优先级取值后传给面板，旧 `props.session.header.cwd`/`sessionCwd` 仅作兼容回退（v3.6.5）。不得依赖未注入的字段导致后端回退到 Host `process.cwd()`。
- 路径按会话保存到 `localStorage` 的 `codex-review:repoPath:<sessionId>`，切换会话/窗口时不会把上一个仓库的路径带给新会话；旧版全局键 `codex-review:repoPath` 只清理不读取；存储不可用时至少在当前会话内存中生效。每个会话的面板按 `sessionId` 独立挂载。
- 已保存的仓库路径失效时，仅清除当前会话的路径并回退到当前会话目录，输入框也恢复显示当前会话工作区，不阻断对当前未提交代码的审查；非 Git 目录显示橙色说明，引导填写本地 Git 仓库路径或切换后刷新；不暴露原始 `fatal` 堆栈。
- 路径只接受本地 Git 仓库或工作副本目录（如 `D:\Projects\my-app`）；GitHub/GitLab 等远端链接不作为仓库路径，服务层返回可读指引（v3.6.2）。
- 面板通过同源、需认证的 `POST /codex-review/api` 执行 `state/start/cancel/skip/merge`，不再通过 slash command 读写会话转录；Git/非 Git 错误只显示在面板 notice/error，普通对话不出现 `codex-review · [代码审查] ...`。
- 服务层将子目录解析到 Git 仓库根目录；当前会话目录不是 Git 仓库但其下恰好有一个本地仓库（如外层工作区包含插件仓库）时自动解析到该嵌套仓库；存在多个子仓库时不猜测，提示填写明确的本地目录（v3.6.2）。
- 尚无审查记录时 `state` 成功返回 `snapshot:null` 是正常空态；点击「刷新」必须继续显示「尚未运行审查」，不得误报「读取状态失败」；只有网络错误、非 2xx 或 `ok !== true` 才显示失败（v3.6.2）。

### FR-03 引擎与模型

- `engine` 可选 `auto|codex|dsh`，默认 `auto`；未知值报错。
- Codex 探测顺序：配置 `codexPath` → 环境变量 `CODEX_REVIEW_CODEX_PATH` → PATH（Windows 排除 `.cmd/.bat/.ps1`）→ 常见安装目录。
- DSH 模型调用 `ctx.llm.stream`：传 `provider`、`model`、可选 `reasoningEffort`、`system`、单条 user 文本、`maxTokens`、`signal`。
- DSH 审查 `maxTokens=4096`；DSH 修复 `maxTokens=8192`。模型选择来自 `agent.model.current()`；`model` 工具参数仅影响 Codex，不影响 DSH。
- `auto` 启动时优先 Codex；若 Codex 缺失、模型被拒、认证失败、额度耗尽或运行异常，则自动回退当前会话已选择的 DSH 模型；显式 `engine:codex` 不回退，用户也可显式设置 `engine:dsh`。
- **修复阶段回退（v3.6.12）**：`engine=auto` 的自动修复（PR 自动循环与本地自动修复）中，Codex 修复超时、非零退出、子进程/结果解析失败，或 Codex 正常退出但本轮未产生任何有效文件改动时，自动回退当前会话已选择的 DSH 模型，对**同一任务、同一轮次**重新执行当前修复步骤（`runFix` 统一入口；底层纯 Codex 实现为 `runCodexFix`）。回退不调用审查模型、不追加轮次上限或预算、不重复创建失败修复记录；DSH 成功后照常做改动指纹校验、测试、提交、普通推送并由 DSH 继续复审。Codex 超时/异常前可能已在隔离工作副本中落盘部分或完整改动，这些改动**不自动丢弃**；回退的 DSH 修复提示会要求先检查当前文件内容，只补缺失部分，若现有改动已完整解决问题可返回空 `edits` 并在 `summary` 说明，调用方仅在相对本轮起点的改动指纹确有变化时继续测试/提交（不会仅因 DSH 空回复误报失败）。直接使用 DSH（未经历 Codex 回退）或普通手动/本地 DSH 修复仍要求至少一处可应用修改，空回复仍报错。回退只尝试一次：DSH 也失败时错误合并展示两段原因并回到 `blocked`，修复记录标记为 DSH 失败且可在后续「重试修复」中由 DSH 直接再试。控制类取消/暂停/终止不触发回退；显式 `engine=codex`、只读或没有可用 DSH 模型选择（provider/model）时不回退。回退时更新 `job.engine='dsh'`、`engineLabel`、`lastEngineFallback` 并写 warning 时间线事件；实际引擎写入 `fixRounds[].engine/engineLabel`（包括自动修复、手动定向修复、成功与失败记录，手动定向修复从实际执行模型同步）。手动定向修复也复用统一入口，因此异常时同规则回退，但定向修复的无改动/测试失败业务分支保持原有语义。**交互原型**：`docs/原型.html?proto=main`（历史名称 `docs/prototype.html` v3.0，旧文件已清理）的「Codex 修复超时 → DSH 同轮自动回退」场景在本地审查工作台中展示同一任务/第 1 轮修复、warning 回退事件与 `DSH 模型修复` 标签；真实浏览器测试见 `test/prototype.test.mjs`，截图见 `docs/assets/prototype-fix-timeout-fallback.png` 与 `prototype-fix-timeout-fallback-logs.png`。原型仅用于交互审阅，不替代真实隔离 DSH 渲染冒烟。
- **提示词传输（v3.6.4）**：所有 Codex 调用的提示词（PR/本地审查、自动/手动修复、检查修复的分析与修复）一律经子进程 stdin 传入，不放入 argv；`runCodex` 未显式提供 `stdinPrompt` 时默认使用 `prompt`，命令行只保留可执行文件与沙箱/输出等参数，避免 Windows 约 32,767 字符的命令行上限导致 `spawn ENAMETOOLONG`，也避免大提示词泄露到进程列表。
- 面板内「审查模型」区域直接暴露引擎与模型设置：引擎可选 `auto/codex/dsh`；Codex 模型写入 `model`；DSH 模型写入 `reviewModelSelection`。
- **Codex 模型目录下拉（v3.6.8，方案确认，生产实现待开发）**：Codex 模型不再是自由文本框，而是单一原生 `select`。选项来自 `codex-app-server model/list` 的真实 CLI 目录：按 slug 去重、过滤隐藏/内部型号；首项 `__follow_default__` 为「跟随 CLI 默认」（`model` 留空、不传 `-m`，目录就绪时显示实际默认模型名与 slug），目录模型项显式写入 `model` 并传 `-m <slug>`；目录未收录时提供「自定义模型 ID…」开关与输入框，空值或含空白时不可保存并给出可读校验提示。
  - 目录加载中：下拉禁用并提示加载中，不覆盖已保存值；加载失败：回退上次成功缓存并在说明中标注缓存时间；完全不可用：不编造默认模型、不显示虚假型号，明确提示目录不可用并保留已保存选择（显式项在目录恢复后可解析为可读名称），不阻断审查配置保存与其他引擎使用。
  - 主面板与 PR 抽屉使用同一审查配置，任一处保存后两端即时一致；显式 `engine:dsh` 时禁用 Codex 下拉但保留已保存值，切回 `codex/auto` 后恢复。目录读取失败不额外调用模型、不发送代码、不在 UI 暴露原始错误堆栈或凭据。
- **模型设置下拉样式与选项（v3.6.13，已实现）**：三个原生 `select`/`option`/`optgroup` 统一用 `--dsw-alias-bg-overlay, Canvas` 不透明背景与 `--dsw-alias-label-primary, CanvasText` 前景；`nativeSelectColorScheme(ctx)` 从 DSH `theme.active.colorScheme` 推导 `light/dark`（失败回退 `light`/`dark`），三个 `ModelSettings` 调用点均传 `ctx`。生产 DSH 模型保持**单个合并** `provider/model` 选项下拉（按 `providerLabel` 分组 `optgroup`），不改成两个自由文本框；目录项保留 `{key,provider,model,label,reasoningEffort}` 与可选 `providerLabel/modelLabel`；旧保存值不在目录时追加 `disabled` 只读项并在 Chip 显示原值；目录状态为「读取模型目录中…」→「目录为空或暂不可用」或 `props.error` 时「目录暂不可用（加载失败）」，不编造型号。Codex 模型为原生 `select`（空值「跟随 Codex CLI 默认（不传 -m）」/已保存值/「自定义模型 ID…」），仅自定义时显示输入框、空值或含空白禁用保存并 `role=alert` 提示；所有变更走 `props.onChange`，只有「保存审查设置」按钮写配置。v3.6.8/v3.6.9 的方案确认口径保持不变，本条为生产实现补全。
- 模型选择优先级：显式配置的 `reviewModelSelection` > 请求携带的 `modelSelection`（客户端从当前会话解析）> 无 DSH 模型。显式的 `engine:dsh` 不会影响 Codex 模型配置；显式的 `engine:codex` 只使用 `model`。
- 保存走同源 `/codex-review/api` 与 `/codex-review/pr-api` 的 `config` action，由 Host 通过 DSH `configEditor` 持久化到插件配置；保存后UI即时生效，下一次审查使用新配置，不改写当前聊天模型。
- 审查状态以规范化 URL 为唯一键，末尾 `/`、短链接 `owner/repo#N` 与完整 URL 指向同一 PR 时共享同一状态；本地 `codex-review:prUrls` 仅用于诊断与恢复，最多 20 项。PR 卡片动作点击后通过 `codex-review:select-pr` 事件把该 URL 设为唯一审查目标；自动审查优先使用显式选中 URL，未选中时才回退到 DOM 检测到的 URL。

### FR-04 审查输出与严重级别

- 统一结构：`verdict: clean|issues`、`summary`、`findings[]`（`severity,title,file,line,description,suggestion`）。
- 严重级别归一：`blocker/critical/fatal/p0 → blocker`；`high/error/major/p1 → high`；`low/info/minor/nit/p3 → low`；其他 → `medium`。
- 兼容别名字段：`issues`、`file_path/filePath/path/filename`、`lineNumber`、`suggested fix/suggested-fix/suggestedFix/suggested_fix/fix/recommended_fix/recommendation`。
- 兼容 JSON 代码块与前后解释文本。
- `verdict=issues` 但无任何 findings：合成一条 high 阻塞问题，避免静默通过。
- **最终 verdict 由归一化后的阻塞集合决定**：仅当存在 `blocker/high` 为 `issues`，否则为 `clean`（中低级建议不阻塞）。
- 上下文：uncommitted 用 `git diff startHead` + 状态 + 未跟踪源码（过滤依赖/构建/二进制/锁文件等）；branch 用 `base...HEAD` diff+log；commit 用 `git show`；总长上限 100000 字符并附截断提示；未跟踪文件最多 20 个、预算 30000 字符，且不允许通过符号链接读取仓库外文件。

### FR-05 自动修复

- Codex：`codex exec --ephemeral -s workspace-write -C <repo> [-m model]`；要求最小改动、不自行提交/推送；审查阶段使用 `-s read-only` + JSON schema 输出文件。
- DSH：把阻塞问题与最多 8 个引用文件（每文件最多 24000 字符）发给模型；模型返回 `{summary, edits:[{file, oldText, newText}]}`。
- 文本替换约束：路径必须真实位于仓库内、非 `.git`、普通文件；`oldText` 必须非空且唯一匹配；支持 CRLF 归一化；同文件多个 edits 顺序应用；所有 edits 校验成功后再落盘；最多处理 40 条 edits。
- 修复后通过 `git fingerprint` 判断是否产生变化；未变化 → `blocked`。
- 支持 `autoFix=false`：有阻塞直接 `issues_found`，不修改文件。
- 最大轮次 `maxRounds` 取 1–10，默认 3，只统计已推送的自动修复轮次（手动定向修复不占自动预算）；达到上限仍有阻塞 → `max_rounds`。这是**自动修复循环**的预算上限，不限制用户手动点击「修复问题」。手动修复建议后的复审发现新阻塞会停在 `issues_found`（待修复）；只要台账仍有未解决阻塞就显示「修复问题」，点一次修完全部未解决阻塞并只做一轮复审后停下，不再按预算追加轮次。
- **检查失败自动修复的「证据不足」处理（v3.6.6）**：失败分析为 `insufficient_evidence` 时仍进入修复轮，不再直接 `blocked`。分析阶段允许模型把 `actionable` 置为 `true` 并列出候选文件；服务端另从 `summary/evidence` 中提取仓库内相对路径作为候选。修复上下文先读候选文件，检查修复还追加 `baseSha...HEAD` 的 PR diff；Codex 修复轮使用专用提示，允许读取仓库、运行本地检查并做最小源码改动，仍禁止自行提交/推送；DSH 引擎按相同提示尝试最小编辑。修复后照常走改动检测、提交/推送与检查门禁；若无法安全修复则不修改文件并说明原因。只有 `non_code` 故障直接阻断。

### FR-06 测试、提交、推送

- `testCommand` 非空时，在每轮修复后于仓库根目录执行（Windows `cmd /d /s /c`，其他 `/bin/sh -lc`），10 分钟超时。
- 测试失败输出作为 high finding 注入下一轮；成功清除 `testFailure`；最终展示 `testResult`。
- 修复产生变化后 `git add -A` + commit，消息前缀 `fix(codex-review): address round N findings`，标题最多 20 条并截断总长 6000。
- 有 `origin` 则 `git push -u origin <branch>`；无 origin 记录 `pushNote` 并跳过；推送失败 → `push_failed`，保留本地提交。
- 修复后工作区与 HEAD 一致：直接 `clean`，不提交、不合并。

### FR-07 合并确认与防漂移

- `awaiting_merge` 才可合并；面板先展示“并入 target”，第一次点击仅进入确认态，显示“确认合并到 target”和“再想想”；必须第二次点击才执行。
- 工具 `codex_review_merge` 必须 `confirmed:true`；slash command 视为人工明确操作。
- 合并前校验：状态为 `awaiting_merge`；工作区干净；当前分支等于已审查分支；`approvedHead` 存在且等于 `job.branch` 当前 HEAD；目标分支存在（必要时尝试 fetch origin）；否则拒绝。
- 合并后目标分支 HEAD 记为 `mergeCommit`；无 origin → `merged`；origin 推送失败 → `merged_local` 并保留错误说明。
- 冲突或异常：`git merge --abort` 并切回原分支，返回明确错误；原状态保持 `awaiting_merge`。
- “暂不合并”：状态转 `clean`、`decision=skipped`、`mergeOffered=false`，之后不能直接合并。

### FR-08 取消、持久化、并发

- `cancel` 仅终止当前仓库 job 的 Codex 子进程；DSH 流通过 AbortSignal 中断。不得误杀其他仓库并发任务的子进程。
- 取消运行中任务最多等待 5 秒收尾；终态 `cancelled`；对非运行中任务取消是幂等的。
- 状态存于 `~/.dsh/codex-review/<sha1(repoPath)前16位>/state.json`；日志按 `maxLogLines` 保留；日志去除 ANSI、单行截断 500。
- 新服务实例加载到 `status=running` 的持久状态时转为 `interrupted`，提示可重新启动。
- 同一仓库已有运行中任务时再次启动被拒绝；不同仓库可并发。

### FR-09 工具与命令（v1.7 起默认关闭）

默认不注册任何 `codex_review_*` 工具与 `/codex-review` 命令，避免工具结果和错误污染普通对话。只有配置 `exposeChatControls: true` 时才注册下表入口；`/codex-review state` 不再是面板的内部通道。

| 入口 | 行为 |
| --- | --- |
| `codex_review_start` | 启动后台审查，参数 `repoPath, scope, targetBranch, commit, autoFix, maxRounds, testCommand, model`；从 `exec.agent` 读取 DSH 模型选择；返回状态与轮询提示 |
| `codex_review_status` | 查询状态；`waitSeconds` 0–30 长轮询 |
| `codex_review_cancel` | 取消当前仓库任务 |
| `codex_review_skip` | 仅 `awaiting_merge` 时可暂不合并 |
| `codex_review_merge` | 必须 `confirmed:true` 且状态 `awaiting_merge` |
| `/codex-review help` | 用法帮助 |
| `/codex-review start [uncommitted\|branch\|commit <sha>] [target] [--repo path]` | 启动审查；默认范围 uncommitted、目标 main |
| `/codex-review status [waitSeconds]` | 查看进度/结果 |
| `/codex-review state` | 供面板读取结构化快照（内部命令） |
| `/codex-review cancel\|skip\|merge` | 对应操作；`merge` 仅由人工输入 |
| `codex_review_pr_start` | 审查远程 PR/MR 链接；模型工具始终只读（不提供 `autoFix`，不会修复、提交或推送）；可选 `model`、`maxRounds`；结束时发布审查说明；不合并 PR |
| `codex_review_pr_status` | 查询 PR 审查状态；可选 `waitSeconds` 等待终态 |
| `codex_review_pr_cancel` | 取消运行中的 PR 审查 |
| `/codex-review pr <PR链接>` | 审查远程 PR（Codex 优先，否则当前 DSH 模型）；沿用 PR 自动修复与评论配置 |
| `/codex-review pr-status <PR链接> [waitSeconds]` | 查询 PR 审查进度与结果 |
| `/codex-review pr-state <PR链接>` | 返回结构化快照（内部/调试命令） |
| `/codex-review pr-cancel <PR链接>` | 取消运行中的 PR 审查 |

### FR-10 配置与安全

| 键 | 默认（插件预设） | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 禁用后拒绝启动 |
| `engine` | `auto` | `auto/codex/dsh` |
| `targetBranch` | `main` | 基准与合并目标 |
| `autoFix` | `false` | 阻塞问题是否自动修复；需显式开启（commit 范围与模型工具强制只读） |
| `maxRounds` | `3` | 自动修复轮次 1–10 |
| `blockingSeverities` | `["blocker","high"]` | 阻塞级别集合 |
| `testCommand` | `""` | 修复后测试命令 |
| `codexPath` | `""` | Codex 可执行文件路径 |
| `exposeChatControls` | `false` | 是否注册聊天可见的工具与命令；默认关闭，面板走同源 Host API |
| `model` | `""` | 仅 Codex 的 `-m` 参数；留空沿用本机 Codex 当前账号支持的默认模型，避免预设模型被 ChatGPT 账号拒绝；v3.6.8 起由 CLI 目录下拉选择（跟随默认/目录模型/自定义），见 FR-03 |
| `reviewModelSelection` | `{provider:"",model:"",reasoningEffort:""}` | DSH 回退时使用的固定模型；留空则跟随当前会话。面板「审查模型」保存后写入此项 |
| `allowReviewBypass` | `false` | 本地只读审查沙箱初始化失败时是否允许降级重试；默认关闭，PR 审查阶段无论配置如何都禁止 bypass |
| `allowFixBypass` | `false` | 修复阶段是否允许同样降级；默认禁止 |
| `maxLogLines` | `80` | 兼容镜像日志 `logs[]` 上限 |
| `maxLogEvents` | `300` | 结构化日志事件上限（v3.4；超限优先保留进行中/终态/错误事件） |
| `maxTechnicalChars` | `6000` | 单条日志技术详情字符上限（v3.4；超限保留尾部） |

- 环境变量：`CODEX_REVIEW_STATE_DIR` 覆盖状态目录；`CODEX_REVIEW_CODEX_PATH` 提供 Codex 路径；`CODEX_REVIEW_ALLOW_SANDBOX_BYPASS=1` 全局允许降级。
- DSH 引擎在宿主进程内运行、不经过 Codex 沙箱；发送给模型的内容应遵守组织数据合规要求。
- 审查阶段 Codex 只读；修复阶段默认 workspace-write；禁止将密钥、凭据、`.git` 元数据作为修复上下文。

### FR-11 代码审查页 PR 审查入口与 Host API

- 仅在 DSH 代码审查页的 PR 详情处于活动状态时渲染：`createPrDock` 只在 `[data-forge-review-detail]` 存在时识别当前 PR 并挂载内嵌面板，离开页面即隐藏/卸载；普通会话页不出现 PR 面板。识别当前 PR 的规范链接（GitHub `owner/repo #N`、GitLab `owner/repo!N`、完整 URL 与页面 PR 链接）。面板展示已保存状态；**默认自动调用** `POST /codex-review/pr-api` 的 `auto`，无需二次点击。取消勾选「自动审查」（`localStorage` 记忆，默认开启）后才等待手动操作；「开始审查 / 重新审查」手动按钮始终保留并调用 `start`。所有入口不执行 slash command、不向会话追加消息。
- 浏览器只调用同源 API，使用 `credentials: 'same-origin'` 和 JSON；不直接访问 Forge 服务或模型。API 路由通过 `webServer.register({kind:'exact', path:'/codex-review/pr-api', auth:'required'})` 注册，仅接受 POST，媒体类型必须为 `application/json`，请求体上限 32KB；非法 action、链接、模型选择或参数返回 400，无记录取消返回 404，运行中显式 start 返回 409。`auto/start` 接受可选的 `autoFix`（布尔）与 `maxRounds`（1–10）；未传 `autoFix` 时按 Host 的 `prAutoFix` 配置，当前默认 `false`（只读）。`testCommand` 通过 `prTestCommand` 配置；模型工具不提供 `autoFix`/`testCommand`。`config` action 接受 `engine/model/reviewModelSelection`，返回保存后的非敏感配置快照。
- `auto` 在 Host 内幂等协调：同 PR 运行中或评论发布中共享任务；同 head 已完成为 `clean / issues_found / max_rounds` 时复用结果；同 head 的已取消/阻塞/中断保持终态不自动重试。head 变化时，`cancelled / blocked / interrupted` 也会重新启动任务；`paused / push_failed` 保持终态。Forge 读取失败时保留旧快照，不形成自动重试循环。显式 `start` 可重试终态任务；取消通过 `cancel` 中止运行中的 Forge 读取、Codex 子进程、DSH 模型流或 Git 操作。
- 内嵌面板运行中或 `commenting` 时显示进行中状态并每 1.5 秒静默轮询 `state` 且防重入，终态且评论发布完成后停止；运行中提供暂停、继续或终止，展示 PR 信息、模式、引擎、摘要、问题、修复轮次、提交、测试、评论状态/链接/预览、检查修复卡片、错误与日志。收起/离开页面只停止展示，不取消后台任务。
- 错误以可读文案显示在面板内，可重试；后台状态与错误持久化到 `~/.dsh/codex-review/pr-<hash>/state.json`，重启后未完成任务标记为 `interrupted`。
- 本地审查浮层与 PR 内嵌面板采用同一原则：浏览器只调用同源、需认证的 Host API（`state/start/config/cancel/skip/merge` 走 `/codex-review/api`，PR 的 `state/start/auto/cancel/pause/resume/config`、检查修复动作及 v3.6.0 已实现的手动定向修复 `fix-advisory` 走 `/codex-review/pr-api`），不向会话追加 slash command 结果。两处都提供「审查模型」设置，可查看当前会话可用模型并显式改写审查模型；保存提示明确「下次审查生效」。
- Codex 模型取自 `codex-app-server model/list` 的 CLI 目录，DSH 模型取自当前会话已加载的模型目录，二者来源不同、不可混用；v3.6.8 起 Codex 项改为真目录下拉，两处共享同一审查配置，任一处保存后两端即时一致。

### FR-12 PR 自动修复与审查说明（v1.4 增补）

- 客户端默认 `autoMode=true`（检测到 PR 后自动开始）；用户取消勾选「自动审查」后 `autoMode=false` 时才等待手动操作。代码审查页的激活状态与 PR 链接通过 MutationObserver + 1s 轮询持续检测；手动按钮 `start` 始终可用。`autoFixMode` 默认 `false`，只有用户显式勾选才随 `auto/start` 传 `autoFix: true`；PR 服务配置默认 `prAutoFix: false`、`prComment: true`、`prTestCommand: ""`、`maxRounds: 3`。
- PR 自动修复在隔离副本中执行，开始前校验 `headSha`，只处理阻塞问题，最多 1–10 轮；修复无有效改动停止；可选测试命令在隔离副本运行，超时 10 分钟，失败记录但不阻止推送修复提交。推送失败保留本地提交并继续发布审查说明；不合并 PR。以上为自动修复与既有只读流程；v3.6.0 的非阻塞建议手动定向修复另见 FR-15，不改变本节自动修复/只读语义。
- 审查说明发布状态 `commentStatus` 为 `none / pending / published / failed / unknown / disabled`，保存 `commentUrl / commentError / commentBody` 等结果。评论发布中 `commenting: true`，`startPr` 拒绝并发的显式启动，`autoStartPr` 复用任务，`statusPr` 等待发布结束；评论失败不把已通过的代码结论改成失败。
- PR 审查快照新增 `autoFix, readOnly, maxRounds, fixRounds[], commits[], commentStatus, commentUrl, commentError, commenting, commentBody, reviewRounds[], testResult, testFailure` 等字段；`fixRounds` 记录每轮摘要、修复提交 `commitSha`、所针对的阻塞问题标题、测试是否通过 `testOk`、是否已推送 `pushed` 与时间；`reviewRounds` 保存每轮复审的 findings，用于渲染修复记录与问题最终状态（已修复/未解决/建议）。
- 配置说明：`prAutoFix` 默认 `false`，必须显式设为 `true` 或在面板勾选才自动修复并推送，否则 PR 只读但仍发布审查说明；`prComment` 默认 `true`，设为 `false` 不调用评论接口；`prTestCommand` 默认空。所有 PR 评论内容来自 diff 与模型总结，用户应确认符合仓库可见性要求。

### FR-13 审查轮次问题追踪与日志可读性（v3.4 增补，2026-12-21 已确认）

**问题台账**

- 每个 PR 审查任务维护 `issues[]` 问题台账；编号 `#1、#2、#3…` 在任务内按首次出现顺序递增，永不复用。每轮 `reviewRounds[].findings[]` 保留该轮模型返回的全部问题（含已解决、非阻塞建议），并附 `id/no/status/note`。
- 同一问题在后续轮次再次出现时沿用原编号：优先同文件 + 规范化标题精确匹配；否则同文件标题二元组 Dice 相似度 ≥ 0.72，或同文件且行号差 ≤ 5 且相似度 ≥ 0.60，或双方都无文件时相似度 ≥ 0.85。同一轮内一对一匹配；命中保留首次标题，新措辞记入 `aliases`，级别/位置/描述更新为最新值。
- 问题状态共 7 种：`open`（待修复）、`fixing`（修复中）、`pending_review`（待复审）、`resolved`（已解决）、`unresolved`（未解决）、`still_open`（仍存在）、`advisory`（建议 · 非阻塞）。阻塞级别由 `blockingSeverities` 决定（默认 `blocker/high`）；非阻塞问题同样进入台账，但不自动修复、不阻塞合并。
- **已解决口径（已确认）**：阻塞项与非阻塞建议统一按「修复后的复审未再报告」判定为 `resolved`，并在界面/评论中写明「第 N 轮复审未再报告」，不写「已修复」。必须有复审证据：后续轮次的 `headSha` 与上次报告时不同，或期间存在 `pushed === true` 的修复；同一提交重复审查不算复审。未推送、推送失败、轮次用尽、取消、中断或流程中止时，不得标记为已解决。
- 状态转移：首次报告 → 阻塞 `open` / 非阻塞 `advisory`；开始修复 → `fixing`；推送成功 → `pending_review`；本地提交但推送失败 → `unresolved`（`reason: push_failed`）；修复失败/取消/中断 → `open`；下一轮复审未再报告 → `resolved`；再次报告阻塞 → `still_open`（此前有修复）或 `open`；再次报告但级别变为非阻塞 → `advisory`；仍阻塞且发起修复（自动修复循环或「修复问题」）→ `fixing`；轮次用尽仍报告 → `still_open`（`reason: max_rounds`）。以上为阻塞项/自动修复口径；非阻塞建议手动定向修复的失败、测试失败、推送失败、取消均保持或恢复 `advisory`（不转 `unresolved`），见 FR-15。
- 待修复/轮次用尽后的修复（v3.6.3 引入，v3.7.0 需求变更）：台账仍有 `open/still_open` 阻塞且非只读时，面板在 `issues_found`（待修复）或 `max_rounds` 显示「修复问题」（不再看自动修复预算、不再因 `maxRounds=10` 消失）。点击后任务在同一 `jobId` 上回到 `running`，沿用最近一轮审查结论，不重复调用模型审查同一提交、不新建任务、不追加预算；一次修复全部未解决阻塞，推送后只做一轮复审，复审后无论结果都停下（`clean` 或 `issues_found`）。`open` / `still_open` 的阻塞问题按原编号进入 `fixing`，`advisory` 非阻塞建议不自动修复，保持原编号与「建议 · 非阻塞」状态随新提交复审更新。复审未再报告的问题按原规则转为 `resolved`；仍有阻塞则停在 `issues_found` 且按钮继续可用。详见 FR-14。
- 修复轮次 `fixRounds[]` 增加 `startedAt/status/issueIds/testSummary/filesChanged/pushError` 等字段，状态取值 `running/committed/pushed/push_failed/failed/cancelled/interrupted/paused`。
- 旧快照兼容：缺少 `issues` 但有 `reviewRounds/fixRounds` 的快照在读取/更新时按事件重放迁移（只在内存迁移，随下次更新落盘）；无轮次信息的极老快照只显示最新 findings 为「当前问题」，不编造历史轮次或已解决状态。

**时间线与汇总**

- 主面板「代码审查」Tab 顶部显示台账汇总（各状态计数 + 一句结果说明），其下按轮次展示**全部**审查与修复卡片，默认全部展开，单张卡片可手动折叠（仅本次前端会话状态）。修复完成后不得隐藏历史轮次或历史问题。
- 汇总卡提供「排序：倒序 / 正序」分段控件：**默认倒序**（最新轮次在前；同一轮内修复晚于审查，因此倒序时该轮修复卡排在该轮审查卡之前），可切换正序（最早轮次在前，第 1 轮审查 → 第 1 轮修复 → 第 2 轮审查……）。排序只改变卡片展示顺序，不改变问题状态、折叠状态或轮次数据，也不写入状态文件。
- 审查卡片保留该轮结论、提交短 sha 与当轮报告的问题原文（编号、级别、标题、文件:行、当轮状态与说明行）；修复卡片展示事实摘要（修复了哪些编号、提交、测试、推送结果）及状态清单；推送失败卡片显示原因摘要、本地提交 sha 与下一步建议，不展开模型原文。
- 已完成/已推送的修复卡在后续轮次仍保留；问题状态以台账当前值为准，在每张历史审查卡中同步更新。
- 359px 窄栏下时间线与日志均不得横向溢出；支持深/浅主题与键盘操作。

**审查日志**

- 新增结构化事件 `logEvents[]`：`{id, seq, at, source, round, phase, level, text, detail?, next?, technical?, technicalTruncated?}`；`seq` 单调递增，界面按 `seq` 排序（不按时间字符串）。`source` 为 `review / fix / checkfix / lifecycle`；`level` 为 `success / error / warning / info / running`。
- 事件文案使用中文可读短句（见设计文档事件文案表），主文案不得混入原始英文命令输出、JSON 或模型日志；原始输出经清洗后只进入 `technical`。
- 同一事件进行中创建、完成后原地更新（不新增事件）；`running` 事件的技术输出在阶段结束后落盘。
- 日志上限：`maxLogEvents` 默认 300（超限丢最旧；进行中与终态事件不丢，至少保留每组首尾及全部 error）；`maxTechnicalChars` 默认 6000（保留尾部并标记 `technicalTruncated`）；单任务技术输出总量上限 256KB（超限清理最旧技术详情）。
- 旧 `logs[]` 继续维护为关键事件兼容镜像，既有消费方与 `logs` 关键词语义不变。
- 日志界面：工具栏提供 `关键事件`（默认） / `含技术输出` 分段控件与事件数；按「第 N 轮 · 代码审查」「第 N 轮 · 自动修复」「检查修复 · 第 N 轮」分组；事件行含级别图标、正文、时间、可选的详情与下一步提示；默认折叠单条技术详情，点击「技术详情」展开/收起（`aria-expanded`）；「含技术输出」展开全部并隐藏单事件按钮；空态为「暂无运行日志」；旧格式日志回退到「历史记录（旧格式）」分组。用户上翻查看历史时暂停自动跟随，并提供「回到最新 ↓」。检查修复卡片与开始/暂停/继续/终止操作固定显示在「轮次与日志」分区顶部，不放在「代码审查」分区；切换 Tab 不改变任务状态。

**PR 评论区同步（已确认提前至本期）**

- PR 审查说明改用与面板一致的台账口径：`问题与处理结果` 表（编号、级别、位置、问题、当前状态）+ `审查与修复记录` 逐轮列表（每轮审查结论、修复动作/提交/测试/推送结果、复审后哪些编号已解决或仍存在）+ 总结。
- 推送失败时评论标题与正文必须写明原因、本地提交 sha 与「尚未复审」；未解决/仍存在的问题不得写成已解决。保留现有 marker 幂等更新与「由 DSH 代码审查插件自动生成」署名。
- 面板、PR 评论、持久化快照三处问题状态与编号必须一致。

- **入口与显示条件（v3.7.0 需求变更）**：只要问题台账中仍有未解决的阻塞问题（`open/still_open`），且非只读（`readOnly !== true`），面板底部即显示全宽主按钮「修复问题」（`data-codex-review-action: 'fix-blocking'`），与 `status` 是 `issues_found` 还是 `max_rounds` 无关，也不再看自动修复轮次预算是否用尽；即使 `maxRounds === 10` 只要仍有未解决阻塞也照常显示，不再有「单任务 10 轮上限」导致按钮消失的门槛。只读、没有未解决阻塞（含 `clean` / `awaiting_merge` 等）不显示。按钮在请求处理中显示「正在修复…」并禁用防重复点击；「重新审查」降为次按钮，「刷新状态」保留。服务端新增 action `fix-blocking` → `fixBlockingPr`；旧的 `continue` action / `continuePr` 保留兼容但面板不再展示。**请求反馈横幅（v3.7.1 缺陷修复）**：从任一 Tab 点击后，成功、失败与请求中反馈必须显示在两个 Tab 共享的面板顶部（`data-codex-review-status-banner`），不得只渲染在「轮次与日志」分区而让停留在「代码审查」Tab 的用户以为点击无反应；失败横幅为 `role=alert`、红底并显示服务端可读错误，成功通知为 `role=status`、蓝底并提示可切到「轮次与日志」查看进度，请求中显示「正在提交修复请求…」。`snapshot.error` 与本地 `error` 不再只在日志分区渲染。
- **一次修复、一轮复审后停下**：点击「修复问题」后在同一任务（`jobId` 不变）上复用已保存的最后一轮审查结论（`verdict/summary/findings`）和当前 `headSha`，不重新调用审查模型、不新建任务、不追加轮次预算、不再有「再给 N 轮」的概念。由服务端 `fixBlockingPr` 一次性把台账中**全部** `open/still_open` 阻塞项按原编号置为 `fixing` 并修复，修复后提交、普通推送，并以新 head 做**一轮**复审；复审后无论结果如何都停下：无阻塞为 `clean`（有修复提交则按既有 `awaiting_merge` 口径），仍有阻塞为 `issues_found`。不再自动循环多轮。若复审仍有阻塞，按钮继续可用，等用户再点一次「修复问题」。
- **自动修复循环预算口径（保留）**：`maxRounds` 是**自动修复循环**的预算，取 1–10（默认 3），只统计 `fixRounds` 中 `mode !== 'manual_advisory' && pushed === true` 的已推送轮次；手动定向修复不占用自动预算。达到上限仍有阻塞时自动循环停止并进入 `max_rounds`，单任务硬上限 10 轮，新任务按配置默认上限启动。该预算仅约束自动修复循环，不限制用户手动点击「修复问题」，也不会因点击而追加。
- **历史与编号保留**：问题台账 `issues[]`、编号 `nextIssueNo`、历史 `reviewRounds[] / fixRounds[] / logEvents[]` 全部保留；已解决/未解决问题状态连续，不重新编号、不新建时间线。修复轮次卡沿用第 N 轮编号继续递增；复审未再报告的问题按原口径标记为「已解决」并写明「第 N 轮复审未再报告」。
- **前置校验与拒绝**：发起前校验台账仍有待处理阻塞项、`readOnly !== true`、无运行中流程、PR 审查评论不在发布中，且 Forge 远端 PR 当前 `headSha` 必须等于 `job.pr.headSha`。不再校验 `maxRounds < 10`，也不再因预算用尽或 `autoFix === false` 而拒绝。不满足状态时拒绝并说明原因；远端已有新提交时拒绝（HTTP 409，`error.code: 'conflict'`），任务状态、评论状态与台账保持不变，提示用户「PR 已有新的提交，无法沿用当前审查结论修复问题；请点击「重新审查」审查最新提交。」。若读取检查期间 head 再次变化，则回滚评论状态并恢复进入流程前的终态，记录 warning 事件「PR 已有新的提交，未修复问题」。
- **日志**：发起时记录「用户请求修复问题：修复全部未解决阻塞（#…），沿用第 D 轮审查结论」；一次修复全部阻塞、提交、普通推送与一轮复审各按既有事件模型记录，不写 `phase:'budget'` 事件、不追加预算。复审后停下时记录「一轮复审完成：无阻塞，审查通过」或「仍有 K 个阻塞，已停下，可再次点击「修复问题」」。自动修复循环达到上限时的既有提醒「已达到最大修复轮次（M 轮），仍有 K 个阻塞问题」仍保留，下一步提示改为「点击「修复问题」一次修复全部未解决阻塞后复审，或人工处理/重新审查」，不再提示「再给 N 轮」或到 10 轮后提示人工处理。
- **PR 评论区同步**：修复完成后，若 `prComment !== false`，审查说明按既有链路重新发布并幂等更新为最新台账（最终状态、修复轮次与上限、逐轮审查/修复记录）；复审仍有阻塞时写明未解决/仍存在，不得写成已解决，不会产生重复评论。
- **持久化与恢复**：修复/复审轮次与日志事件随任务状态持久化；进程中断后沿用现有 `interrupted → 继续审查` 恢复链路，不因本功能跳过既有恢复校验。
- **原型与测试**：原型 `docs/原型.html?proto=rounds` 的「轮次用尽仍存在」与「待修复（可继续）」场景提供「修复问题」按钮，点击后演示一次修复全部未解决阻塞、一轮复审后停下（修好为 `clean`、仍有阻塞为 `issues_found` 且按钮继续可用）；`maxRounds=10` 场景仍显示按钮，验证不再受 10 轮门槛限制（原型场景名待确认）。自动化以 `test/review-ledger-service.test.mjs`（一次修复全部阻塞、一轮复审后停下、复审仍有阻塞可再次修复）、`test/pr-api.test.mjs`（`fix-blocking` 分发与 409）与 `test/dock-panel.test.mjs`（显示条件、`readOnly` 隐藏、`maxRounds=10` 仍显示、文案「修复问题」/「正在修复…」）覆盖；详见 [测试用例集](./TEST_CASES.md) 第 36 节。
- **失败后原地重试（v3.6.10）**：`blocked` 且 `autoFix === true`、非只读、仍有 `open/still_open` 阻塞，最近一条 `fixRounds` 是当前轮次 `round === job.round` 的非手动自动修复、`status ∈ {failed, fix_failed}` 且 `pushed !== true` 时，服务端 `continuePr` 允许继续；同一 `jobId` 复用该失败修复记录（重置为 `running`、清理旧错误），直接沿用最后已保存的审查结论进入原轮次修复→提交→推送→复审，不调用审查模型、不追加预算、不写预算事件；远端 head 已变化或 PR 评论发布中照常拒绝。复用失败记录不产生新的轮次或问题编号；成功后状态回到 `clean` 或进入下一轮，错误清空；重试期间显示「正在重试修复…」，其余 `blocked`（含首审/复审模型失败）不显示按钮且服务端拒绝。Codex 修复 20 分钟、PR 审查 15 分钟超时后提示「修复超时」/「审查超时」，不把超时 stdout 当错误正文；修复失败卡片区分超时终止、执行失败和未产生文件改动，并说明可重试或人工处理后重新审查。（注：本条为独立的「重试修复」入口，`continue` action / `continuePr` 保留兼容；v3.7.0 后面板不再展示旧「继续修复」按钮，该入口是否随新按钮迁移待确认。）

**配置新增**：`maxLogEvents`（默认 300）、`maxTechnicalChars`（默认 6000）；与 `maxLogLines` 一并透传到 PR 审查与检查修复任务。

### FR-15 非阻塞建议手动定向修复（v3.6.0 增补，2026-12-21 已实现）

> 本 FR 定义新增需求与验收口径，**不表示功能已实现或测试已通过**。实现完成后须按 [TEST_CASES.md](./TEST_CASES.md) 第 18 节执行并留存证据。本功能只作用于 PR 审查任务中的非阻塞建议（台账 `status === 'advisory'`），不改变自动修复、「修复问题」（原继续修复）、只读模式与合并门禁的既有语义。

**入口与按钮可见性**

- **可发起条件（须同时满足）**：任务最近一次审查结论为通过（`status === 'clean'`，没有待处理阻塞问题）；审查说明发布不处于 pending（`prCommentPending === false`）；没有正在运行的流程；检查修复（check-fix）没有活跃写入。任一条件不满足时不可发起：面板不显示按钮或将其禁用，API 返回 409。
- 面板中每个 `status === 'advisory'` 的非阻塞建议行都显示操作按钮：首次为「修复此建议」；该问题已尝试过手动修复且最新一轮复审仍报告它时为「再次修复」。按钮可见性只取决于该问题当前状态和任务是否可发起手动修复，与问题出现在第几轮无关；历史轮次里的同一问题也显示同一按钮（同一 `issueId` 与文案）。
- 同一问题在当前轮被再次报告时仍只显示一个操作按钮，不因重复报告叠加；已解决（`resolved`）或阻塞问题不显示按钮；任务正在自动修复、等待复审或审查说明发布中时，不显示按钮或禁用。请求处理中按钮禁用，防止重复点击。
- 任务回到 `clean` 后，可对仍为 `advisory` 的同一问题再次发起，也可对另一条 `advisory` 建议发起；已 `resolved` 的问题不显示按钮。
- **v3.8.3 补充**：目标文件已从当前 PR 工作区消失（删除、重命名或路径失效）的建议自动转为 `stale`（「⚠ 已过期」），不属于可修复的 `advisory`，不显示「修复此建议」/「再次修复」按钮；单条与批量定向修复均拒绝。完整判定与恢复规则见 FR-20。

**确认对话框**

- 点击「修复此建议」/「再次修复」弹出确认对话框，不直接发起请求：
  - 标题：「修复建议 #N」（如「修复建议 #1」）。
  - 内容：正文「仅修复这一条非阻塞建议：<标题>」；步骤「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」；补充说明「不会自动合并 PR，也不会改动其他未选中的建议。」。
  - 按钮：「取消」「开始修复」；该问题为再次修复时确认按钮为「再次修复」。
- 点击「取消」、按 Esc 或点击遮罩关闭对话框，不发起请求、不改变任务/问题/评论/日志等任何状态；只有点击确认按钮后才调用 API。

**API 契约与错误映射**

- 新增同源认证的 `POST /codex-review/pr-api` action `fix-advisory`，请求体 `{action:'fix-advisory', url, issueId}`；`issueId` 为问题台账 id（如 `i1`，不是展示用序号）。成功返回 `{ok:true, state: snapshot}`，`state` 为更新后的任务快照。
- 错误沿用既有错误体 `{ok:false, error:{code, message}}`；缺少或非法参数（含未知 action）返回 400；任务或问题不存在返回 404 或 409 并给出说明；任务状态不满足入口条件返回 409；`message` 必须用户可读。需将 `fix-advisory` 加入 `pr-api.js` 的 action 白名单并补充对应错误映射，同时保持既有 action 行为不变。
- **并发**：同一任务同一时间只能有一个修复流程在运行，包含自动修复、「修复问题」（`fix-blocking`，兼容 `continue`）、手动修复与恢复。重复的 `fix-advisory` 请求返回 409 或幂等拒绝，不产生并发写入、不重复修复、不新增任务。
- **基于最新 head**：只基于当前 PR 最新提交（`job.pr.headSha`）的隔离工作区执行；发起与执行前校验远端最新 head 与任务记录的 `headSha` 一致。若远端已有新提交，拒绝并提示先「重新审查」最新提交（409），不修改任务、台账、评论或 PR 分支，避免基于过期结论或覆盖远端改动。

**执行流程与成功口径**

1. 准备/重置插件状态目录下的隔离工作区（不操作用户本地仓库，不修改 PR 以外分支）；该工作区对应 `job.pr.headSha`。
2. 仅对选中的一条建议开始定向修复：模型 prompt 明确只修该建议，不处理其他阻塞或其他建议。问题台账中该问题进入 `fixing`，修复记录 `mode` 标明 `manual_advisory`，轮次号与同一任务的既有自动轮次编号连续（不重新从 1 计数）；任务 `status` 为 `running`。
3. 运行已配置的测试命令（若配置，沿用 PR 测试命令配置，如 `prTestCommand`）。手动修复流程的 `phase` 依次经过 `preparing → fixing → testing? → committing → pushing → reviewing`；未配置测试命令时跳过 `testing`。
4. 测试通过后提交，commit message 标明针对该建议，例如 `fix(codex-review): address suggestion #1 (round N)`；只包含本次定向修复的改动，不带入其他未选中建议/阻塞问题的处理。
5. 以普通 push（不使用 force）推送到 PR 源分支，不自动合并 PR。
6. 推送成功后该建议进入 `pending_review`，说明为「手动修复已推送到 <sha>，等待第 N 轮复审」；随后自动基于新提交做下一轮复审（`phase=reviewing`，任务仍为 `running`）。手动修复不会执行自动修复其他阻塞问题的循环，也不会自动开始对其它建议的修复；`autoFix`/只读配置的值与语义保持不变。
7. 下一轮复审基于新 `headSha`：若未再报告该问题 → 问题转为 `resolved`，`resolvedByRound` 为该轮；若仍报告 → 问题回到 `advisory`，`note` 表示「第 N 轮复审仍报告且已尝试手动修复」，可再次发起。**只有新提交的复审未再报告才可标为已解决，不能仅凭推送成功标已解决**；推送成功但尚未完成复审或中断时保持 `pending_review`。
8. 复审后无阻塞问题：任务回到 `clean`。若复审发现新的阻塞问题，按现有规则进入 `issues_found` / `max_rounds` 等阻塞流程，不自动修复，也不启动自动修复循环。

**失败、取消与恢复**

- **模型无改动 / 模型报错 / 测试失败 / 提交失败**：不修改 PR 分支（不推送）；该建议恢复为 `advisory`，修复记录标失败并记录原因，任务回到 `clean`，消息与日志说明原因，用户可再次点击「再次修复」或人工处理。其中本地测试命令失败时明确不提交、不推送，问题恢复 `advisory`，修复记录标失败并记录原因，任务回到 `clean`。以上失败口径只针对手动修复，自动修复现有的测试失败行为不变。
- **推送失败**：保留隔离工作区中的本地提交；该问题仍为 `advisory`（不阻塞合并），记录 `lastFixSha`、`reason`（如 `manual_push_failed`），不标为已解决、不进入待复审；任务回到 `clean`；评论与 UI 显示本地提交 sha、尚未复审、推送失败。用户可再次修复，或点击「重新推送」复用保留的本地提交并仅执行一轮定向复审（v3.6.11，见 FR-16）。
- **用户取消 / 终止**：中止当前修复的子进程（模型/测试/Git 等），不推送，PR 分支不变；问题恢复 `advisory`，修复记录状态为 `cancelled`，任务回到 `clean`；不取消整个审查历史，问题编号、既有轮次与日志保留，可再次修复。
- **暂停 / 中断 / 恢复**：手动修复支持暂停及中断后的恢复/继续，保留台账与已成功推送的修复检查点。未推送（含已本地提交但尚未成功推送）时，恢复后重跑该轮定向修复；已成功推送时，恢复后直接进入基于该新提交的复审，不重复修复与推送。恢复后仍为手动定向修复，不切换成自动修复循环。

**PR 评论区同步**

- 手动修复开始、推送成功、复审完成以及失败/测试失败/推送失败/取消后，评论正文随之更新；已发布的评论也要按既有 marker 幂等更新，不重复新建。
- 评论必须区分「自动修复」与「手动修复（仅建议 #N）」：展示手动修复卡/行、提交 sha、测试结果、推送状态与复审结果；推送失败时写明本地提交 sha、尚未复审与失败原因；复审仍存在时写明仍报告且已尝试手动修复。
- 任务处于 `clean` 且仍有非阻塞建议时，评论写明未处理建议保持非阻塞，可人工处理或逐条手动修复；不得把未复审/推送失败/已取消的建议写成已解决。
- 评论更新失败不回滚代码流程（修复、提交、推送与复审按既定结果继续），记录 `commentStatus: 'failed'` 并保留错误原因。审查说明发布中（`prCommentPending === true`）不允许发起手动修复。

**数据模型与快照（完整契约见 §7.4）**

- 不新增独立 job，仍属同一任务；保留问题编号、时间线、日志与轮次编号。`issues[]` 新增 `lastFixMode`（`'auto' | 'manual_advisory'`）与 `manualFixAttempts`（手动修复尝试次数，或等价的 `manualFixRounds[]`）；状态仍为 `open / fixing / pending_review / unresolved / still_open / advisory / resolved`，v3.8.3 新增非阻塞过期状态 `stale`（「已过期」，附 `staleReason: 'file_missing'` 与过期说明）且不进入定向修复候选。推送失败时记录 `lastFixSha`、`reason`（如 `manual_push_failed`）。
- `fixRounds[]` 新增可选字段：`mode: 'manual_advisory'`、`targetIssueId`、`targetIssueNo`、`issueIds` / `issueNos`（只含选中的建议）、`status`（`running / pushed / fix_failed / push_failed / cancelled / failed` 等）、`error`、`pushError`、`pushed`。自动修复记录保持兼容，无 `mode` 视为 `auto`。
- 旧快照缺少新字段时默认 `lastFixMode: 'auto'`、`manualFixAttempts: 0`；旧 `finalizeLedger` 迁移不破坏。API 返回的 snapshot 中 `issues`、`rounds`/`reviewRounds`、`fixRounds`、`ledgerSummary`、`logEvents` 同步反映手动修复。

**日志与可读性**

- 沿用既有结构化 `logEvents[]` 的 key/technical 规则：主文案为中文可读短句，原始 git/模型输出只进入 `technical`，敏感信息脱敏；同一事件进行中创建、完成后原地更新。时间线与日志分组须区分自动修复与手动定向修复。
- 新增/复用日志事件示例：「用户手动请求修复非阻塞建议 #1」「开始定向修复非阻塞建议 #1」「模型没有产生可提交的改动」「测试命令未通过」「已提交手动修复 <sha>」「已推送手动修复 <sha> 到 PR 分支」「第 N 轮复审完成：建议 #1 已解决 / 建议 #1 仍存在」「建议 #1 仍存在，保持非阻塞建议」「手动修复已取消」；推送失败、测试失败、取消等失败路径均记录原因，原始输出仅在技术详情中。

**测试与验收（已实现并执行；自动化结果与未覆盖范围见 [测试报告 §19](./TEST_REPORT.md)）**

- 验收用例见 [TEST_CASES.md](./TEST_CASES.md) 第 18 节 `TC-ADV-01~20` 与第 28 节 `TC-MANUAL-RETRY-01~03`，覆盖入口/确认、API 校验、并发与 head 过期、只修选中建议、成功与仍存在、测试/模型/提交/推送失败、取消、暂停/恢复、评论同步、日志/快照、旧快照兼容、手动修复推送失败后「重新推送」与真实 DSH 面板冒烟。
- 实现完成后必须满足：`npm test` 全绿（含 `test/dock-panel.test.mjs` 的 TDZ 静态门禁），并完成仓库 `AGENTS.md` 强制要求的真实 DSH 渲染冒烟（`TC-RENDER-01/02/03` 与 `TC-ADV-20`）；`npm test` 通过不能替代真实 DSH 冒烟。测试结论以测试报告中的实际执行证据为准。

### FR-16 推送失败后重新推送并续跑复审（v3.6.1 增补，2026-12-21 已实现；v3.6.11 扩展到手动定向修复）

> 本 FR 作用于 PR 审查任务中两类「已本地提交但推送失败」的检查点：①自动修复 `status === 'push_failed'`（v3.6.1）；②手动定向修复 `status === 'clean'`、最近一轮 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有 `commitSha`（v3.6.11）。不改变只读模式、自动修复开关、手动定向修复与合并门禁的既有语义；不自动重试、不自动合并 PR。

**入口与显示条件**

- 当快照满足以下任一条件且无运行中流程时，底部主按钮显示「重新推送」（全宽），次按钮为「重新审查」「刷新状态」：① `status === 'push_failed'` 且存在带本地 `commitSha` 的自动修复记录（`mode` 为空或 `'auto'`）；② `status === 'clean'` 且最近一轮为 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有本地 `commitSha` 的手动定向修复检查点（v3.6.11）。只读任务、其它终态、没有本地修复提交记录时不显示该入口。
- 请求处理中按钮禁用并显示「正在重新推送…」，防止重复点击。重新推送运行中（`status === 'running'` 且 `retryingPush === true`）顶部状态徽标显示「重新推送中」，底部按钮切为「暂停审查」「终止审查」「刷新状态」；修复轮次卡片状态为「重新推送中」并展示当前阶段与提示。
- 推送失败时修复轮次卡片显示失败原因（`pushError` 原始摘要）、本地提交 sha、「已保留本地提交」及下一步提示「点击「重新推送」重试；本地提交会保留。若远端已有新提交，会先变基到远端最新再普通推送；变基冲突不会覆盖远端。」

**API 契约与错误映射**

- `POST /codex-review/pr-api` 新增 action `retry-push`，请求体 `{action:'retry-push', url}`；成功返回 `{ok:true, state: snapshot}`，`state` 为已进入 `running / pushing / retryingPush: true` 的任务快照。
- 错误沿用 `{ok:false, error:{code, message}}`：缺少 `url`、未知 action 返回 400；任务不存在返回 404；没有可恢复的本地修复检查点（自动修复 `push_failed` 或 v3.6.11 手动定向修复未推送检查点）、评论发布中或任务已有运行中流程返回 409；变基冲突在任务内收敛为自动修复 `push_failed` 或手动修复 `clean`（保留检查点）并给出可读失败原因（不产生未捕获异常）；`message` 必须用户可读。`retry-push` 加入 `pr-api.js` 白名单并映射错误码，既有 action 行为不变。

**执行流程与成功口径**

1. 校验无运行中流程、评论不在发布中，并定位未推送的本地修复检查点（含 `commitSha`）：自动修复任务 `status === 'push_failed'` 且 `fixRecord.status === 'push_failed'`、`pushed !== true`、`mode` 为空或 `'auto'`；或 v3.6.11 手动定向修复任务 `status === 'clean'` 且最近一轮 `mode === 'manual_advisory'`、`status === 'push_failed'`、`pushed !== true`（仍禁止只读）。校验失败抛 409，任务状态、修复记录、台账、评论与 PR 分支保持不变。
2. 通过校验后立即把任务置为 `running`、`phase = 'pushing'`、`retryingPush = true`、清空 `error`，写入关键日志「用户请求重新推送第 N 轮修复提交 <sha>」，API 立即返回快照；后续推送与复审在后台继续（与 `start / continue` 相同的轮询模型）。
3. **准备隔离工作区（不操作用户本地仓库）**：若隔离工作区已存在且 HEAD 等于记录的 `commitSha`，直接复用该本地提交，不重跑模型修复与测试；若工作区缺失或 HEAD 不一致，则按 `job.pr.headSha` 重新检出工作区并重跑该轮修复（模型修复 → 测试 → 提交）作为兜底，再继续推送。
4. **普通 push（不使用 force）** 推送到 PR 源分支（`refs/heads/<branch>`）。若远端仍等于记录的上次 head，推送直接成功；若远端已有新提交（非快进），执行 `git fetch origin <branch>` 并将本地修复提交 `git rebase FETCH_HEAD` 到远端最新后再次普通 push。
5. **变基冲突**：立即 `git rebase --abort`，确认本地修复提交恢复到变基前并保留；远端分支不变；自动修复回到 `push_failed`、手动修复保持 `clean` 且建议仍为 `advisory`，记录失败原因（提示变基冲突，需人工处理或重新审查），修复记录保持 `push_failed` 且 `pushed: false`、本地提交检查点保留，自动修复问题台账仍为未解决（`reason: 'push_failed'`），不进入复审。用户仍可再次点击「重新推送」或改选「重新审查」。
6. **推送成功**：以实际推送后的 HEAD（变基后 sha 可能变化）更新 `job.pr.headSha` 与 `fixRecord.commitSha`；`fixRecord.status = 'pushed'`、`pushed = true`、清除 `pushError`、`retryingPush = false`；`pushedFixRounds / pushedFixCommits` 记录该轮与实际提交；自动修复台账 `completeFix` 对 `push_failed → pushed` 把此前记为 `unresolved (reason: push_failed)` 的阻塞问题恢复为 `pending_review`；手动定向修复使用 `completeManualAdvisoryFix(..., {outcome:'pushed', commitSha})` 收口为 `clean`、建议仍为 `advisory` 等待一轮定向复审；写入「已重新推送修复提交 <sha>」「重新推送成功，进入第 N 轮复审」等日志。**成功推送本身不把问题标为已解决**，仍以复审结果为准。
7. **续跑当轮复审**：不新增 `jobId`，不重置轮次编号与台账；沿用该次修复对应的轮次，直接进入下一轮审查（`phase = 'reviewing'`），基于新 head 的 `base...HEAD` diff 调用同一审查引擎并记录 `reviewRounds`。自动修复复审无阻塞时按既有成功路径收口（`clean`，存在修复提交时按既有 `awaiting_merge` 口径），仍有阻塞且自动修复开启、轮次未用尽时继续下一轮自动修复，否则按既有规则进入 `max_rounds / issues_found`；手动定向修复仅执行 `runManualAdvisoryReview` 一轮复审，未再报告该建议才 `resolved`，仍报告则回 `advisory` 并保留记录，不进入自动修复循环、不改动其他建议。PR 审查说明评论按既有链路幂等更新。
8. **暂停 / 终止**：重新推送运行中支持暂停与终止；终止收敛为 `cancelled` 且不推送；暂停在安全边界生效。进程中断后沿用既有 `interrupted` 恢复链路，已推送的检查点不重复推送。

**数据模型与快照（完整契约见 §7.5）**

- 任务级新增运行期字段 `retryingPush`（布尔，重新推送进行中为 `true`，结束后清除）与 `pushError`（最近一次推送失败原因）；修复记录 `fixRounds[]` 保留 `commitSha`、`status: 'push_failed'`、`pushError`、`pushed: false`（自动修复 `mode` 为空/`'auto'`，手动定向修复 `mode: 'manual_advisory'`），重试成功后更新为 `status: 'pushed'`、`pushed: true`、`commitSha` 为实际提交；`pushedFixRounds / pushedFixCommits` 以实际提交为准。旧快照缺省 `retryingPush: false` 兼容。

**日志与可读性**

- 关键日志包含：「用户请求重新推送第 N 轮修复提交 <sha>」「开始重新推送第 N 轮修复提交 <sha>」「远端分支已有新提交，正在变基后重试推送」「变基冲突，已中止并保留本地修复提交」「已重新推送修复提交 <实际 sha>」「重新推送成功，进入第 N 轮复审」；失败原因与 git 原始输出仅进入技术详情并脱敏，同一事件进行中创建、完成后原地更新。

**原型与测试**

- 原型 `docs/原型.html?proto=rounds` 的 `push_failed` 与 `manual_push_failed` 场景底部主按钮均为「重新推送」，点击演示 `pushing → reviewing → passed`（自动修复场景 `retry-push`）与 `manual_retry_reviewing → manual_retry_passed`（手动修复仅做一轮定向复审）；冲突失败场景 `retry-failed` 演示变基冲突后回到 `push_failed` 并保留本地提交；截图 `docs/prototype-shots/proto-push-failed.png`、`proto-retry-pushing.png`、`proto-retry-reviewing.png`、`proto-retry-passed.png`、`proto-retry-failed.png`、`proto-retry-passed-logs.png`。
- 自动化：`test/pr-retry-push.test.mjs` 覆盖「远端未变：复用保留的本地提交、普通推送成功并复审通过」「远端已有新提交：变基到远端最新后推送成功并复审通过」「变基冲突：中止变基、恢复并保留本地提交、远端不变、仍可重试」「非可重试状态拒绝」四个场景；`test/pr-manual-retry-push.test.mjs`（v3.6.11）覆盖手动定向修复推送失败本地检查点复用重试、变基冲突后 `clean` 收口与建议仍 `advisory`、再次重试成功仅一轮定向复审与只读任务拒绝四项真实 Git 场景；`test/pr-api.test.mjs` 7c 覆盖 `retry-push` 分发与 409 映射；`test/dock-panel.test.mjs` 覆盖 `push_failed` 按钮契约、`retryingPush` 徽标与失败文案；`test/review-ledger-service.test.mjs` 与 `test/review-ledger.test.mjs` 覆盖台账恢复与提示文案；原型测试覆盖 `push_failed / retry-push / retry-failed` 场景。实际结果与未覆盖范围见 [测试报告 §20](./TEST_REPORT.md)。

### FR-17 本地审查三分区工作台（v3.6.9 增补；历史方案，已由 v3.9.1 共享 DockPanel 本地模式收敛）

> **口径说明（v3.9.1）**：本 FR 原描述的旧本地三 Tab 工作台（`代码审查 / 审查日志 / 模型设置`、仅重构旧 `CodexReviewPanel` 而不复用 PR 面板）未作为最终生产形态；v3.9.1 改为普通对话入口复用共享 `CodexReviewDockPanel` 的 `mode:'local'`。当前需求以 §5.12、FR-26、验收项 48–49 与第 50 节测试用例为准，下文保留为历史方案。
>
> 历史边界说明：本 FR 仅作用于对话顶部「代码审查」浮层（`conversation.session.header.utilities` 入口）的本地审查面板；不改变 PR 详情原生右栏内嵌面板的双 Tab 结构与操作语义，不改变 Host API、自动修复默认值和会话目录解析规则。

**分区与入口**

- 面板在顶部行下方固定三个 Tab：`代码审查`（默认）、`审查日志`、`模型设置`。Tab 使用原生 `button`，带 `role="tab"`、`aria-selected`、`aria-controls`，面板内容区带对应 `role="tabpanel"`；键盘方向键可在 Tab 间切换，Esc 仍关闭面板。顶部状态胶囊、摘要、仓库路径、开始/取消/刷新/关闭按钮在所有 Tab 中保持可见且状态一致。
- `代码审查` Tab 容纳阶段步骤条、轮次时间线、问题台账与折叠技术详情；`审查日志` Tab 容纳结构化日志；`模型设置` Tab 容纳引擎、Codex 目录下拉/自定义模型、DSH 模型字段与保存按钮。Tab 切换只改变展示，不取消后台任务、不重发 API、不重置审查状态。

**过程展示**

- 阶段步骤条按 `preflight → reviewing → fixing → testing → committing → pushing → done` 展示；未配置 `testCommand` 时 `testing` 标记为跳过，无 origin 时 `pushing` 标记为跳过或隐藏。当前阶段高亮，已完成阶段显示完成态，失败/中断/取消在对应阶段标注失败原因摘要。
- 轮次时间线以 `reviewRounds[]` 与 `fixRounds[]` 为主：审查轮显示轮次号、结论、引擎、findings 摘要和耗时；修复轮显示轮次号、`mode`（自动/手动定向）、目标问题、文件改动、提交 sha、测试结果与推送状态。无结构化轮次时回退当前 `findings[]`、`commits[]`、`logs[]`，并标注旧格式，不显示空白时间线。
- 问题台账以 `issues[]` 为主，稳定编号不随 Tab 切换或轮询改变；每条显示严重度 Chip、标题、文件与行号、状态、所属轮次、最近修复方式与失败原因摘要。状态语义沿用 FR-13/FR-15，不新增对外状态；折叠区展示原始建议与证据，不暴露原始模型输出或凭据。
- 技术详情默认折叠：原始命令、stdout/stderr、模型原始输出、git 输出只在用户展开后显示，且沿用脱敏规则；同一事件进行中创建、完成后原地更新，不重复追加。

**日志与兼容**

- `审查日志` Tab 以 `logEvents[]` 为主数据源，字段沿用既有 `{id,time,source,round,phase,message,technical,sensitive}`；按 `source → round → time` 分组，组标题可读（如「第 1 轮审查」「自动修复 · 第 1 轮」），支持展开/收起技术输出。日志超过上限时只显示最近 N 条并提示截断，不丢弃当前运行中事件。
- 旧任务没有 `logEvents[]` 时回退 `logs[]`：按行解析时间与文案，标注「旧格式日志」，保留原顺序；没有 `logs[]` 且任务尚未运行时显示明确空态「尚未运行审查，暂无日志」。
- 本地工作台不得复制 PR 详情面板的组件状态或 DOM 选择器；两个面板分别持有 Tab、展开状态与日志筛选状态，避免跨面板串状态。

**原型与测试**

- 原 `docs/prototype.html` v2.9.0 的 `local-workbench` 场景为历史原型；统一原型已合并为 [`docs/原型.html`](./原型.html)，v3.9.1 本地对话共享窗口场景以统一原型与 `test/prototype.test.mjs` 为准（旧 `docs/prototype.html` 已清理，仅保留历史名称；当前以 `docs/原型.html?proto=main` 为准）。原记录中的 `docs/prototype.html` 路径笔误已在此更正。v3.0（v3.6.12）在同一工作台新增 `fix-timeout-fallback` 场景：Codex 修复超时后在当前轮次自动回退 DSH 模型，展示回退 warning、技术详情、实际 DSH 引擎标签与复审通过；截图见 `docs/assets/prototype-fix-timeout-fallback.png`、`prototype-fix-timeout-fallback-logs.png`。
- `test/prototype.test.mjs` 以真实浏览器验证分区切换、过程展示、日志分组、模型设置与旧数据回退；生产实现后还需满足 §10 验收项 35、§17 强制真实 DSH 渲染冒烟与 `test/dock-panel.test.mjs` TDZ 静态门禁。`npm test` 与原型通过不能替代真实 DSH 挂载验证。

## 7. 状态机与数据契约

### 7.1 运行阶段 `phase`

`preflight → reviewing → (fixing → testing? → committing → pushing? → reviewing)* → done`

`testing` 仅在配置 testCommand 时出现；无 origin 时跳过 pushing；commit 范围不进入 fixing。

**修复中状态展示**：`fixing` 阶段时，服务端快照中的 `blockingFindings[]` 即本轮要修复的问题列表；前端须在 headline（状态行）与 findings 卡片上标注“当前正在修复”的问题标题与文件位置，不得只显示泛泛的“修复中”。

**手动定向修复阶段（v3.6.0，已实现）**：非阻塞建议手动修复在同一任务上以 `preparing → fixing → testing? → committing → pushing → reviewing → done` 推进（未配置测试命令时跳过 `testing`），期间任务 `status === 'running'`；推送成功后建议为 `pending_review`，复审完成后任务按结论回到 `clean` 或进入既有阻塞状态。该流程不进入自动修复其他阻塞问题的循环。

### 7.2 终态 `status`

| status | 含义 | 是否可开始新审查 | 是否可合并 |
| --- | --- | --- | --- |
| `clean` | 通过、无待处理阻塞（含无修复提交、用户暂不合并，或手动定向修复失败/取消/推送失败/测试失败后的收口；推送失败保留本地检查点可「重新推送」；问题保持 `advisory`） | 是 | 否 |
| `issues_found` | 有阻塞问题、流程停在待修复：台账仍有未解决阻塞（`open/still_open`）且非只读时显示「修复问题」（点一次修完全部未解决阻塞、一轮复审后停下；复审仍有阻塞则按钮继续可用），不再看自动修复预算；无未解决阻塞或只读时不显示 | 是 | 否 |
| `awaiting_merge` | 通过且存在修复提交，等待确认 | 否（先合并/暂不合并） | 是（满足门禁） |
| `merged` / `merged_local` | 已合并（远端已推送/仅本地） | 是 | 否 |
| `max_rounds` | 已推送的自动修复轮次达到**自动修复循环**预算且仍有阻塞；自动循环停止，但台账仍有未解决阻塞且非只读时仍显示「修复问题」（不受「单任务 10 轮上限」门槛限制，点一次修完全部未解决阻塞、一轮复审后停下）；也可开始新审查/人工处理 | 是 | 否 |
| `blocked` | 修复无改动、模型/CLI 错误、JSON 不可解析等 | 是 | 否 |
| `push_failed` | 修复已提交但推送分支失败；本地提交保留在隔离工作区，面板主按钮「重新推送」可复用本地提交、变基后普通推送并续跑当轮复审（v3.6.1）；手动定向修复推送失败收口为 `clean`，同样提供「重新推送」并仅做一轮定向复审（v3.6.11） | 是 | 否 |
| `cancelled` / `interrupted` | 用户取消 / 上次进程中断 | 是 | 否 |

### 7.3 快照关键字段

`jobId, repoPath, status, phase, message, engine, engineLabel, modelSelection, scope, base, commit?, targetBranch, branch, startHead, approvedHead, autoFix, maxRounds, round, testCommand, model, testFailure, testResult, findings, blockingFindings, verdict, summary, fixSummary, commits[], pushed, pushNote, retryingPush, pushError, merged, mergeOffered, mergeTarget, mergeCommit, mergedAt, decision, error, logs[], startedAt, updatedAt, finishedAt`。

`blockingFindings` 是 `findings` 中 `blocker/high` 的子集，作为“本轮正在修复”的展示源；前端按 `${severity}|${file}|${line}|${title}` 做关键匹配，判断某条 finding 是否属于当前修复目标，并据此在界面上追加“正在修复”标记。

`model` 为本次审查实际使用的 Codex 模型 slug：跟随默认时为空（不传 `-m`），显式选择或自定义时为对应 slug；前端展示名来自 CLI 目录，目录不可用时回退显示 slug 本身，不编造可读名称。该字段与审查配置 `model` 的语义保持一致：配置保存后下一次审查生效，当前运行中的快照不因配置变更而改写。

### 7.4 PR 非阻塞建议手动定向修复契约（v3.6.0，已实现）

- **任务与快照**：不新增独立 job，仍为同一 `jobId`；保留问题编号、时间线、日志与轮次编号。API 返回的 snapshot 中 `issues`、`rounds`/`reviewRounds`、`fixRounds`、`ledgerSummary`、`logEvents` 同步反映手动修复的开始、完成、失败与复审结果。
- **问题台账 `issues[]`**：新增 `lastFixMode`（`null | 'auto' | 'manual_advisory'`，最近一次修复方式；从未修复的问题为 `null`）与 `manualFixAttempts`（手动修复尝试次数；或等价的 `manualFixRounds[]`）。每发起一次手动定向修复尝试，`manualFixAttempts` 加 1、`lastFixMode` 记为 `'manual_advisory'`，失败/取消不回退计数；`manualFixAttempts > 0` 且问题仍为 `advisory` 时按钮显示「再次修复」。推送失败时在问题台账记录 `lastFixSha`（本地提交 sha）与 `reason`（如 `'manual_push_failed'`），并可由对应修复记录还原 `commitSha/status/pushError/pushed`。状态仍沿用 `open / fixing / pending_review / unresolved / still_open / advisory / resolved`，不新增对外 `status`。
- **修复记录 `fixRounds[]`**：新增可选字段 `mode: 'manual_advisory'`、`targetIssueId`、`targetIssueNo`、`issueIds` / `issueNos`（只含选中的建议）、`status`（`running / pushed / fix_failed / push_failed / cancelled / failed` 等）、`error`、`pushError`、`pushed`；并保留 `round`、`commitSha`、`testOk`/`testSummary`、`filesChanged`、`startedAt` 等既有字段。自动修复记录保持兼容，无 `mode` 视为 `auto`。
- **状态流转**：开始尝试 → 问题 `fixing`、任务 `running`、修复记录 `status: 'running'`、`pushed: false`；测试通过并提交后推送成功 → 问题 `pending_review`、修复记录 `status: 'pushed'`、`pushed: true`、`commitSha` 为推送提交；下一轮复审未再报告 → 问题 `resolved`、`resolvedByRound` 为该轮；复审仍报告 → 问题 `advisory` 并更新 `note`，修复记录保留已推送事实；模型无改动/报错、测试失败、提交失败 → 问题 `advisory`、修复记录 `status: 'fix_failed'`（其它内部失败可用 `'failed'`）、`error` 记录原因、`pushed: false`；推送失败 → 问题 `advisory`、修复记录 `status: 'push_failed'`、`pushed: false`、`pushError` 记录原因，问题记录 `lastFixSha` 与 `reason: 'manual_push_failed'`；取消 → 问题 `advisory`、修复记录 `status: 'cancelled'`、`pushed: false`。上述非成功收口时任务均回到 `clean`（复审发现新阻塞时按既有阻塞流程），不阻塞合并。
- **旧快照兼容**：缺少 `lastFixMode`、`manualFixAttempts` 的旧问题默认 `null`（未标记，按自动/未修复语义兼容展示）、`0`；缺少 `mode` 的旧 `fixRounds` 视为自动修复；旧 `finalizeLedger` 迁移不破坏，旧问题编号与轮次保持。旧快照加载、渲染与 API 输出不得因新字段缺失而报错。

### 7.5 推送失败重新推送契约（v3.6.1，v3.6.11 扩展到手动定向修复，已实现）

- **任务与快照**：不新增 `jobId`、不重置轮次；快照新增/使用 `retryingPush`（布尔，重新推送运行中为 `true`，结束或失败后清除；旧快照缺省视为 `false`）与 `pushError`（最近一次推送失败原因）。`status` 沿用既有值，不新增对外状态：重新推送中为 `running`、`phase: 'pushing'`；成功进入复审为 `running`、`phase: 'reviewing'`；变基冲突自动修复回到 `push_failed`、手动修复保持 `clean`；取消为 `cancelled`。
- **修复记录 `fixRounds[]`**：推送失败时该轮自动或手动定向修复记录 `status: 'push_failed'`、`pushed: false`、`commitSha` 为本地提交（手动修复 `mode:'manual_advisory'`）、`pushError` 记录失败原因；重新推送成功后 `status: 'pushed'`、`pushed: true`、`commitSha` 为实际推送后的提交（变基后可能不同于原本地 sha），`pushError` 清除；`pushedFixRounds` 包含该轮、`pushedFixCommits[round]` 记录实际提交。若兜底重跑该轮修复，`fixRounds` 仍沿用同一轮次号，不新增重复轮次。
- **问题台账**：`completeFix(..., 'pushed', commitSha)` 对 `push_failed → pushed` 的恢复把此前因推送失败记为 `unresolved`（`reason: 'push_failed'`）的阻塞问题转回 `pending_review`；仅推送成功不把任何问题标为已解决，后续复审未再报告才由复审流程转 `resolved`。变基冲突自动修复回到 `push_failed` 时问题保持未解决状态，手动修复保持 `advisory` 且检查点可再试。
- **API**：`POST /codex-review/pr-api` 的 `retry-push` 成功返回进入 `running / pushing` 的快照；非法参数 400、任务不存在 404、没有可恢复的本地修复检查点（含手动定向修复检查点）/并发/发布中 409；错误体沿用 `{ok:false, error:{code, message}}`。

### 7.6 本地审查三分区工作台数据契约（v3.6.9，方案确认）

- **展示状态（客户端）**：本地面板新增 `localTab: 'review' | 'logs' | 'model'`，默认 `'review'`；`technicalOpen` 记录技术详情折叠集合，`logGroupOpen` 记录日志分组折叠集合。以上均为 UI 状态，不写入 Host 配置、不进入 API 请求，关闭面板后可保留或按实现重置，切换会话必须重置。
- **结构化过程数据（服务端快照，可选）**：`reviewRounds[]` 每项含 `round, status, verdict, summary, engine, engineLabel, startedAt, finishedAt, findingIds`；`fixRounds[]` 每项含 `round, mode: 'auto'|'manual_advisory', status, targetIssueIds, filesChanged, commitSha, testResult, pushStatus, startedAt, finishedAt`；`issues[]` 每项含 `id, no, severity, title, file, line, status, round, note, lastFixMode`；`logEvents[]` 每项沿用 `{id, time, source, round, phase, message, technical, sensitive}`。`phase` 使用 §7.1 既有枚举，不新增状态值。
- **字段可选与回退**：旧快照没有 `reviewRounds/fixRounds/issues/logEvents` 时，面板从既有 `findings[]`、`commits[]`、`logs[]`、`round`、`phase`、`status` 派生只读展示，并标注「旧格式」；派生过程不得反向写回快照、不得新增/删除问题编号、不得改变既有终态语义。空数组、缺失字段和 `null` 必须渲染为空态或跳过该分组，不得抛出异常。
- **事件与去重**：`logEvents[].id` 或 `time+source+round+message` 作为稳定键；运行中创建、完成后更新同一事件，不重复追加。技术输出只在 `technical` 中保存并默认折叠，原始错误信息脱敏后展示；日志总量上限见 §9。
- **API 不变**：三分区只读展示与 Tab 切换不新增 action，不改变 `/codex-review/api` 与 `/codex-review/pr-api` 请求/响应契约；`config` 的保存与共享遵循 FR-03/FR-10。

### 7.7 并行化数据契约（v3.10.0，控制面/API/UI 已实现；真实执行器待接线）

> 现有单 Agent 字段（§7.1–§7.6 的 `status/phase/findings/issues/fixRounds/...`）**保持不变**，不新增或改写其语义；并行字段均为可选增量，默认关闭且旧快照缺少并行字段时按原单 Agent 流程处理，不报错、不显示并行 UI。字段/枚举/算法与 `docs/审查并行化方案设计.md` 同步评审；如设计文档有细化，以设计文档为准并由主 Agent 统一校对。

- **并行配置（唯一真源）**：并行配置只使用 `parallel.*` 字段：`parallel.enabled`（默认 `false`）、`parallel.multiPr`、`parallel.reviewShards`、`parallel.fixUnits`；以及 `parallel.maxWorkers`（默认 4，硬上限 8）、`parallel.maxShardsPerWorker`（默认 4，硬上限 8）、`parallel.maxAutoRetries`（默认 1，硬上限 1）、`parallel.cooldownBaseMs`（默认 30000）、`parallel.hunkSplitMinBytes`（默认 12000）、`parallel.parallelKeepFailedWorktreeDays`（默认 7）；顶层另设 `exposeParallelControls`（默认 `false`，控制是否向对话/工具面暴露并行控制）。启用规则：L1 需 `parallel.enabled && parallel.multiPr`；L2 需 `parallel.enabled && parallel.reviewShards`（且满足分片门槛）；L3 需 `parallel.enabled && parallel.fixUnits`；默认 `parallel.enabled=false`，关闭时与既有单 Agent 流程完全一致。
- **状态枚举（并行对象）**：并行批次/审查/修复通用 `status`：`queued | running | cooldown | integrating | testing | pushing | push_failed | reviewing | partial | completed | failed | cancelled`（`push_failed` 为可重试状态、不是终态；对象未启用时字段缺省/`null`，不得表现为 `completed`）。`parallelReview.status` 终态取值 `completed | partial | failed | cancelled`；`parallelBatch.status` 允许 `queued | running | cooldown | partial | completed | failed | cancelled`；`parallelFix.status` 额外含 `integrating | testing | pushing | push_failed | reviewing` 过程态。**冷却只作用于 run 级与 batch items**：`shards[].status` 与 `units[].status` 保持五值 `queued | running | completed | failed | cancelled`（不加入 `cooldown`），429 时子项保持 `queued` 或 `running` 并记录 `cooldownUntil?`；run 级 `parallelReview.status` / `parallelFix.status` / `parallelBatch.status` 与 batch items 可为 `cooldown`。
- **`parallelBatch`（L1 多 PR 外层并行，FR-27）**：`{ batchId, status, createdAt, updatedAt, maxWorkers（默认 4，硬上限 8）, maxRetries, items[] }`；`items[]` 每项 `{ prRef（owner/repo#number 或规范化 URL）, jobId?, status（queued/running/cooldown/completed/failed/cancelled）, workerIndex, attempts, cooldownUntil?, error?, startedAt?, finishedAt? }`。不变量：`maxWorkers ≤ 8`；`status==='completed'` 要求全部 items 为 `completed`；含任一 `failed/cancelled` 的批次不得为 `completed`（为 `partial`/`failed`/`cancelled`）；同一 `prRef` 不得同时存在两个运行中 item；批次不包含合并动作与合并结果。
- **`parallelReview`（L2 单 PR 只读审查分片，FR-28）**：`{ reviewId, jobId, mode: 'single' | 'sharded', status, maxShardsPerWorker（默认 4，硬上限 8）, eligibleRule: { minChangedFiles: 12, minDiffBytes: 40000 }, shards[], aggregate, snapshot, fallbackUsed?: boolean, fallbackReason?: string }`；`fallbackUsed` / `fallbackReason` 为可选增量字段：回退单 Agent 完整审查时 `fallbackUsed=true` 并记录原因，未回退时为 `false`/缺省。
  - `snapshot`：`{ baseSha, headSha, diffHash, frozenAt }`；分片与聚合使用同一快照，漂移即失效。
  - `shards[]`：`{ shardId, kind: 'file' | 'hunk', file, hunkIndex?, startLine?, endLine?, status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled', attempts（自动重试 ≤1）, workerIndex, findings[], error?, cooldownUntil?, startedAt?, finishedAt? }`；hunk 分片行号为文件绝对行号；`status` 保持五值，429 冷却时子项保持 `queued` 或 `running` 并记录 `cooldownUntil?`。
  - `aggregate`：`{ complete: boolean, findings[], verdict: 'clean' | 'issues_found' | 'incomplete', generatedAt }`；`findings[]` 每条为 `{ dedupeKey, severityMax, sources[], ... }`（即每条聚合 finding 携带 `dedupeKey`、`severityMax` 与 `sources[]`）；`dedupeKey = 'sha256:' + sha256Hex(normalizePath(file) + '\n' + line + '\n' + normalizeTitle(title))`，**严重级不参与指纹**；同指纹合并为一条，`severityMax` 取最高严重级，`sources[]` 保留全部来源（来源 `shardId` 列表）；排序 `severityRank desc → path → line → dedupeKey`，与分片完成顺序、worker 数、重跑次数无关。不变量：`status==='completed'` ⇔ 全部 shards `completed` 且 `snapshot` 未漂移且 `aggregate.complete===true`；否则 `verdict` 不得为 `clean`，不得进入自动修复/合并；`eligibleRule` 不满足时 `mode:'single'`。
- **`parallelFix`（L3 隔离并行修复与集中集成，FR-29）**：`{ fixRunId, jobId, status, maxWorkers（默认 4，硬上限 8）, maxRoundsBudget（沿用 10）, roundsUsed（并行整体计 1）, units[], integration, fallbackUsed?: boolean, fallbackReason?: string }`；`fallbackUsed` / `fallbackReason` 为可选增量字段（回退串行修复时记录）。
  - `units[]`：`{ unitId, files[]（独占且互不相交）, findingIds[], worktreePath, branch, status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled', attempts, commitSha?, error?, cooldownUntil?, startedAt?, finishedAt? }`。不变量：任意两个 unit 的 `files[]` 无交集；同文件 findings 必在同一 unit；同一文件同一时刻仅一个 unit 写入；unit 不写主工作树/PR 分支、不推送；`status` 保持五值，429 冷却时子项保持 `queued` 或 `running` 并记录 `cooldownUntil?`。
  - `integration`：`{ status: 'pending' | 'applying' | 'applied' | 'conflict' | 'test_failed' | 'committed' | 'pushed' | 'push_failed' | 'reviewing' | 'reviewed' | 'failed' | 'cancelled', applyOrder[], appliedUnits[], conflictFiles[], testResult?, commitSha?, headShaBefore?, pushed: boolean, pushAttempts（当前推送窗口内普通 push 次数）, pushWindow?（整数窗口序号，默认 1）, reviewRound?, resolvedFindingIds[], error? }`。不变量：仅全部 unit `completed` 且应用无冲突才进入测试；测试未通过不提交不推送；**`pushAttempts` 为当前推送窗口内普通 push 次数；成功窗口内 `pushed===true` 时 `pushAttempts===1`，且为普通 push（无 force）**；每次推送窗口仅 1 次普通 push、无 force；`pushWindow` 默认 1，push 失败进入 `push_failed` 后当前窗口结束，用户显式重试开启新窗口 `pushWindow+1`，`pushAttempts` 从 0 计到 1；**push 失败时 `parallelFix.status='push_failed'`、`integration.status='push_failed'`、`error.code='push_failed'`，保留本地集成提交与现场、`pushed:false`，不标 `resolved`、不发布「已修复」评论、不使用 force**；用户显式重试前校验 `headSha`：未变则在新推送窗口内普通 push 一次（`pushWindow+1`、`pushAttempts=1`）并续跑独立只读复审，漂移则拒推并返回 `error.code='PARALLEL_SNAPSHOT_DRIFT'`；只有独立复审未再报告的问题才进入 `resolvedFindingIds` 并标 `resolved`；`status==='cancelled'` 或任一门禁失败时 `pushed===false` 且 `resolvedFindingIds` 不含失败 unit 的 findings；并行修复整体仅增加 1 轮修复计数。
- **语义注（`completed` 不等于 clean/已解决）**：所有并行对象的 `completed` 仅表示流程完成，不代表审查 clean 或全部问题已解决。审查结论看 `aggregate.verdict`（`clean` / `issues_found` / `incomplete`）；修复是否收口看 `integration.status==='reviewed'` 与 `resolvedFindingIds`，未经独立只读复审确认的项保持 `open` / `still_open`（不标 `resolved`）。`parallelFix` 终态聚合规则：全部 unit `completed` → 进入 `integrating`（继续集中集成流程）；存在 `completed` 且同时存在 `failed`/`cancelled` → `parallelFix.status='partial'`；无 `completed` 且含 `failed` → `failed`；整批取消 → `cancelled`；含 `cancelled` 且其余为 `completed` → `partial`。
- **当前验证边界**：v3.10.0 并行化的控制面/API/UI 与 31 项并行专项 + 14 项 core 受控自动化用例已实现并通过（8 文件 49/49，见测试报告 §78）；但真实 git worktree/model/spawner/integrationEngine/DSH subagent 执行器尚未接线，第 51–54 节中真实宿主、真实浏览器 359px 窄栏与浅/深主题、原型六场景的真实浏览器交互仍未实测；既有单 Agent 审查/修复/原型测试结果不得作为真实宿主验收证据；实际真实验收证据以 QA 后续写入测试报告为准。
- **错误码/状态**：沿用 `{ok:false, error:{code, message}}` 结构；建议错误码 `PARALLEL_DISABLED`（开关关闭）、`PARALLEL_LIMIT_EXCEEDED`（并发/分片/worker 超过硬上限 8）、`PARALLEL_RATE_LIMITED`（429 冷却中/重试耗尽）、`PARALLEL_SHARD_INCOMPLETE`（分片不完整/部分结果）、`PARALLEL_SNAPSHOT_DRIFT`（快照/head 漂移）、`PARALLEL_CONFLICT`（集成冲突，不自动解冲突）、`PARALLEL_INTEGRATION_FAILED`（应用/测试/提交失败）、`PARALLEL_LOCKED`（单写者/目标锁冲突，HTTP 409 语义）、`PARALLEL_DEPTH_EXCEEDED`（子 Agent 尝试再派生）。参数非法 400、资源不存在 404、状态/并发冲突 409 与现有 API 一致。

## 8. 交互与视觉规范

- 继承 DSH 主题变量 `--dsw-alias-*`；面板宽度 `min(680px, calc(100vw - 32px))`，距顶 64px、距右 20px，最大高度 `calc(100vh - 88px)`，内部滚动；圆角 14px，浮层阴影。
- 代码审查页自动 PR 抽屉为独立非模态样式：宽 `min(430px, 100vw - 24px)`、高不超过 `min(640px, 100vh - 96px)`，固定右下角，无背景遮罩；右下角收起胶囊显示当前状态/运行中提示，点击只展开抽屉。
- 顶部行：图标 + “代码审查” + 状态圆点/标签 + 单行摘要（省略号）+ 状态相关按钮 + 关闭。
- 状态按钮：
  - 无任务/非运行/非等待合并：`开始审查` 或 `重新审查` + `刷新`。
  - 运行中：`取消`（禁用刷新）。
  - 等待合并：`并入 target` + `暂不合并`；确认态替换为 `确认合并到 target` + `再想想`。
  - 有快照时显示 `详情 ▾ / 收起 ▴`。
- 仓库行：标签 + 输入框 + `切换`；Enter 等同切换。
- 展开详情：分支/目标、范围、轮次、引擎、已推送、测试结果；findings 卡片（严重级别彩色 chip、标题、文件:行、描述、建议）；修复提交列表；最近 60 行日志滚动区；错误信息。
- 运行中每 1.8 秒静默轮询；`busy` 时防重复提交；关闭面板后后台任务继续。
- 原型另提供桌面/窄屏切换与场景控制台，仅用于演示状态，不属于生产 UI。

### 8.4 修复中状态展示（新增 v2.9）

- 当 `phase === 'fixing'` 且 `blockingFindings.length > 0` 时，headline 在现有 `修复中 · 第 N 轮：<engine> 正在修复 M 个阻塞问题…` 基础上，尾部追加 `· 正在修复：<标题1>`；超出 1 个时显示 `· 正在修复：<标题1>…` 或 `· 正在修复：前 N 个阻塞问题`，避免单行溢出。
- PR 面板的“修复轮次”行下方新增 `本轮修复目标：<标题1> · <标题2> · …`（最多 3 个，超出省略），便于用户直接看到本轮针对哪些问题。
- findings 卡片中，属于当前 `blockingFindings` 的项在 `阻塞` 红 Chip 旁追加蓝色“正在修复” Chip（背景 `#dbeafe`、文字 `#2563eb`、圆角 12px、字号 12px），与严重度 Chip 并排，不替换原有严重度级别。
- 非 fixing 阶段下不显示“正在修复”标记；修复完成进入复审后，`blockingFindings` 清空，标记随之消失。

### 8.5 非阻塞建议手动定向修复交互（v3.6.0，已实现）

- 问题行操作：每个 `advisory` 问题行显示「修复此建议」；已尝试过手动修复且最新复审仍报告时显示「再次修复」。所有轮次的问题行采用同一规则（历史轮次同一问题也显示同一按钮），当前轮同一问题只显示一个按钮；`resolved`、阻塞问题不显示；任务不满足可发起条件、正在自动修复/等待复审/评论发布中或请求处理中时隐藏或禁用。
- 确认弹层：标题「修复建议 #N」，正文展示「仅修复这一条非阻塞建议：<标题>」、步骤「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」与补充说明「不会自动合并 PR，也不会改动其他未选中的建议。」；主按钮首次为「开始修复」、再次修复为「再次修复」，次按钮为「取消」。取消、Esc、点击遮罩关闭且无副作用；确认后才显示进行中并调用 `fix-advisory`。
- 状态展示：修复中问题显示 `fixing` 与手动定向修复标识；推送成功后显示「手动修复已推送到 <sha>，等待第 N 轮复审」；推送失败显示本地提交 sha、「尚未复审」「推送失败」及原因，并提供「重新推送」按钮复用本地提交、仅做一轮定向复审（v3.6.11）；复审仍存在显示「第 N 轮复审仍报告且已尝试手动修复」并可再次修复；复审未再报告显示已解决及复审轮次。时间线修复卡/行与日志分组明确区分「自动修复」与「手动修复（仅建议 #N）」，并展示提交 sha、测试结果、推送状态与复审结果。

### 8.6 推送失败重新推送交互（v3.6.1，v3.6.11 扩展到手动定向修复，已实现）

- **顶部徽标**：`status === 'push_failed'` 显示「推送失败」；手动定向修复推送失败按 FR-15 保持 `clean`，以失败卡片与「重新推送」按钮呈现（v3.6.11）；重新推送运行中（`retryingPush === true`）显示蓝色「重新推送中」徽标与运行中提示；推送成功后回到「审查中 / 审查通过」等对应状态。
- **底部操作区**：`status === 'push_failed'`（自动修复）或 `status === 'clean'` 且存在未推送手动定向修复检查点（v3.6.11）时主按钮为全宽「重新推送」（请求中「正在重新推送…」并禁用），次按钮为「重新审查」「刷新状态」；运行/暂停/中断分支不出现「重新推送」。重新推送运行中显示「暂停审查」「终止审查」「刷新状态」。
- **修复轮次卡片**：推送失败的自动修复卡与手动定向修复卡均显示「推送失败」状态、失败原因摘要、本地提交 sha、保留本地提交与下一步提示（点击「重新推送」重试、远端有新提交会先变基再普通推送、变基冲突不会覆盖远端）；重新推送中显示「重新推送中」与当前阶段；成功后显示「已推送」与实际提交，进入下一轮审查卡。
- **审查日志**：按轮次分组展示重新推送关键事件（用户请求、开始重新推送、远端有新提交正在变基、变基冲突已中止、已重新推送、进入复审）；失败事件使用警示色并提供下一步提示，原始 git 输出仅在「含技术输出」中展示。

### 8.7 Codex 模型目录下拉（v3.6.8，方案确认，生产实现待开发）

- 位置与控件：本地浮层与 PR 抽屉的「审查模型」区域各有一个 Codex 模型原生 `select`，主面板 `id="codex-model"`、PR 抽屉 `id="pr-codex-model"`；两处共享同一审查配置，任一处保存后两端显示一致。
- 选项：①「跟随 CLI 默认」——默认项，目录就绪时显示实际默认模型名与 slug（如「跟随 CLI 默认 · GPT-6.2-Sol（gpt-6.2-sol）」），选择后 `model` 留空、不传 `-m`；②目录模型——来自 CLI 目录的可见 slug，选择后传 `-m <slug>`；③「自定义模型 ID…」——仅当用户选择该项时才出现文本输入框，空值或含空白时显示校验提示且不可保存。
- 降级：目录加载中禁用下拉并提示加载中；加载失败使用上次成功缓存并在说明中标注缓存时间；完全不可用时不编造默认、不显示虚假型号，明确提示目录不可用并保留已保存选择。显式 `engine:dsh` 时禁用 Codex 下拉但保留值，切回后恢复。
- 可访问性：`select` 带可读 `aria-label`，校验错误通过 `aria-describedby` 关联错误文案；控件颜色继承 DSH 主题变量，与 §8 既有下拉一致；窄屏下设置项纵向堆叠、保存按钮独立成行，不横向溢出。
- 原型与验收：`docs/原型.html?proto=main`（历史名称 `docs/prototype.html` v2.8.0，旧文件已清理）提供 ready/cached/unavailable/loading 四种目录场景与 PR 抽屉共享状态演示；关键交互由 `test/prototype.test.mjs` 的真实浏览器用例覆盖，截图见 `docs/assets/prototype-codex-model-dropdown.png`、`prototype-pr-codex-model.png`、`prototype-codex-catalog-cached.png`、`prototype-codex-catalog-unavailable.png`。

### 8.8 本地审查三分区工作台交互（v3.6.9 历史方案；已由 v3.9.1 共享 DockPanel 本地模式收敛）

> **口径说明（v3.9.1）**：当前本地对话窗口复用 DockPanel，交互为「代码审查 / 轮次与日志」双 Tab + 模型设置入口，状态/步骤条/轮次/问题/日志区与本地仓库路径行见 §5.12、FR-26；下文三 Tab 细节仅作历史追溯。

- Tab 行位于仓库路径行下方，顺序固定为 `代码审查 | 审查日志 | 模型设置`，默认选中「代码审查」。选中态使用 DSH 主题强调色与下划线/背景区分，未选中态保持可读对比度；窄屏下 Tab 横向等宽、不溢出，必要时可横向滚动但不遮挡关闭按钮。
- `代码审查` Tab：步骤条当前阶段用主题强调色，已完成阶段用对勾/绿色或主题成功色，失败阶段用警示色并附短原因；轮次时间线按时间正序，最新轮次可默认展开或置顶，展开/收起只影响本轮技术详情。问题台账按编号升序，严重度 Chip 与状态 Chip 并列，点击行展开详情；长文件路径以省略号截断并保留 `title`/可访问名称。
- `审查日志` Tab：分组标题显示来源与轮次，默认展开关键事件组，技术输出默认折叠；切换分组、展开技术详情不改变任务状态。旧格式日志显示「旧格式日志」提示，空态显示「尚未运行审查，暂无日志」；日志达到上限时底部提示「仅显示最近 N 条」。
- `模型设置` Tab：引擎与模型控件沿用 v3.6.8 的原生 `select`、自定义输入校验和 DSH-only 禁用规则；保存成功提示明确「下次审查即生效」，不改变当前快照。窄屏下字段纵向堆叠、保存按钮独立成行。
- 可访问性：Tab 使用 `role="tablist"/"tab"/"tabpanel"` 与 `aria-selected/aria-controls`，方向键切换；阶段、严重度、状态不只用颜色表达；所有折叠控件为原生 `button` 并带可读 `aria-label`。切换 Tab 后焦点保持在对应 Tab，不自动跳转或触发模型。

### 8.9 模型设置下拉样式与选项（v3.6.13，已实现）

- 主题一致：审查引擎、DSH 模型、Codex 模型三个原生 `select` 及其 `option`/`optgroup` 统一使用不透明主题背景 `--dsw-alias-bg-overlay, Canvas` 与前景 `--dsw-alias-label-primary, CanvasText`；`nativeSelectColorScheme(ctx)` 从 DSH `theme.active.colorScheme` 推导 `light/dark`，推导失败回退 `light`/`dark`；三个 `ModelSettings` 调用点均传 `ctx`，展开列表不再出现白底浅字或背景不跟随主题。
- DSH 模型：生产保持**单一合并** `provider/model` 选项的下拉，按 `providerLabel` 分组 `optgroup`，不改成 provider 与 model 两个自由文本输入框；目录项携带 `providerLabel/modelLabel` 用于可读展示，结构保留 `{key,provider,model,label,reasoningEffort}`。旧保存值不在目录时追加 `disabled` 只读项并在 Chip 显示原值，不丢失已保存配置。目录状态文案为「读取模型目录中…」→「目录为空或暂不可用」或 `props.error` 时「目录暂不可用（加载失败）」，目录不可用时保持禁用且不编造型号；无模型目录服务时 DSH-only 引擎保持 disabled 属正确降级。
- Codex 模型：原生 `select`，选项为「跟随 Codex CLI 默认（不传 -m）」（空值）、已保存值项与「自定义模型 ID…」；仅选择自定义时显示文本输入框，空值或含空白时禁用保存并以 `role=alert` 给出可读提示；所有变更经 `props.onChange` 上抛，只有「保存审查设置」按钮写配置，切换下拉本身不写盘。
- 原型与生产差异：`docs/原型.html?proto=main` 用暗色不透明原生下拉演示 `#dsh-provider`/`#dsh-model` 级联（切换 provider 清空 model/reasoningEffort 并提示「已切换 provider，请重新选择模型」）、半配置/无效组合校验与窄屏单列；原型明确提示「原型为级联示意，生产为单一合并选择（provider + model 合并为一个选项）」。统一原型已内置该模板（旧文件 `docs/prototype.html` 已清理），无需构建同步。原型仅作交互审阅，不替代真实 DSH 渲染冒烟。

### 8.10 冲突态与更新分支交互（v3.8.0，方案A）

- 冲突横幅：在「代码审查」分区顶部以 `role=alert` 提示当前 PR 与 base 存在冲突或落后于 base，文案给出「更新分支」下一步与「不自动解冲突、不 force push、不自动合并」边界说明；只读或运行中仅展示提示，不提供写入按钮。**v3.8.6 修正**：当 `mergeability === 'conflicting' && branchUpdates.length === 0` 时，横幅明确提示「当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』」，并提供「打开 PR 页面」安全外链（仅 `http(s)` URL，`target='_blank' rel='noreferrer'`），不再显示「更新分支」。
- 「更新分支」按钮与二次确认：与「重新审查」等既有按钮同处于底部按钮区；**仅在 `branchUpdates` 非空、任务非 `running`、非 `readOnly` 时显示**（v3.8.6），可选方法仅从 `branchUpdates` 中筛选 `merge` / `rebase`；点击后弹出确认框，列出 `ref`、当前 `headSha`、可选 `merge` / `rebase` 方式与「更新分支」/「取消」按钮，取消/Esc 不发起请求。
- 失败与成功反馈：请求中禁用防重复点击；`stale`/head 漂移返回可读错误并提示「刷新状态」；Forge 自动合并失败（真冲突）提示「需在本地或 Forge 人工解决冲突后再更新/重新审查」；成功后共享状态横幅提示同步成功并引导「重新审查」。
- 旧快照与原型：`mergeability`/`branchUpdates` 缺失时按钮不显示且不影响既有修复入口；原型 `docs/原型.html?proto=rounds` 提供冲突态场景（含 v3.8.6 `branch_manual_conflict`）与更新分支确认演示；旧源文件与旧构建脚本已清理，统一原型直接维护。
- **面板内「解决冲突」（v3.8.7）**：真内容冲突（`mergeability === 'conflicting'` 且 `branchUpdates` 为空）且非 `running`、非 `readOnly` 时，冲突横幅上方显示「解决冲突」按钮，横幅只保留「⚠ 与 main 有冲突」；点击后弹二次确认「本地合并 base 并普通推送，完成后自动复审。」，确认后按钮禁用显示「解决冲突中…」、横幅为蓝色进度态「正在解决冲突」。成功态收起冲突横幅并新增「解决冲突 · 已推送」与复审轮次；失败态保留按钮可重试，不改写远端。底部标准操作区不再重复显示解冲突入口或外链。

### 8.11 并行编队交互（v3.10.0，控制面/API/UI 已实现；真实浏览器验收待完成）

> **变更注记（v3.10.0 UI 位置修正，2026-12-31）**：按用户确认原型顺序，把「并行编队」从早期设想的独立 tab / 当前实现的滚动区顶部内嵌（状态横幅上方）修正为放在「代码审查」分区**既有审查内容最后的同一滚动区内**，与上方内容共用唯一滚动条上下拉动查看，无独立 tab、无固定高度嵌套小窗口；区块视觉沿用统一原型 `.par-*` 卡片 / 统计卡 / 规则横幅结构。布局位置与滚动保持要求自本条起生效，对应生产代码调整与 `test/dock-panel.test.mjs` 新增断言由后续实现任务（task-49）补齐，本文档先行不代表已通过验证。

- **区块常驻显示与空闲态入口（2026-12-31 用户确认口径更新）**：现有 PR Dock（`CodexReviewDockPanel`）与本地 Dock **常驻显示「并行编队」区块**。无并行 run 时显示「待启动 / 空闲」界面（`data-parallel-state="idle"`，灰色「待启动」状态胶囊、并发 worker 数选择（1–8，默认 4）、「开始并行分片审查（L2）」与「发起多 PR 并行批次（L1）」启动入口，以及执行器能力边界说明——L1 调用现有单 PR 审查引擎，L2 调用 DSH 模型对 diff 分片真实只读审查；L3 自动隔离修复/推送执行器未接线故不提供假修改/假推送按钮）。存在并行 run（`parallelHasRun` 返回 true，判定须为合法非数组对象而非空数组）时，按 batch / review / fix / integration 状态切换对应视图；已完成/失败/已取消的并行记录同样保留展示。若后端开关未启用或后端模块未重启更新，点击启动返回 403 `PARALLEL_DISABLED` 时在 `notice` 条明确提示「并行功能开关未启用或需重启 DSH 加载最新后端模块」。
- **布局与位置规则（v3.10.0 UI 位置修正，2026-12-31 用户确认）**：
  - **位置与 DOM 顺序**：「并行编队」区块（`section[data-codex-review-parallel-section="true"]`，`aria-label="并行编队"`）位于「代码审查」分区的**同一滚动容器** `[data-codex-review-scroll]` 内，排在既有审查内容——工作区/来源信息、步骤条、问题台账 `ledgerBlock`、PR 讨论修复 `discussionsBlock`（本地模式为 `null`）、恢复提示 `resumeInfo`（`[data-codex-review-resume-note]`）——**之后**，即该滚动容器内**最后一个非 `null` 子节点**。
  - **底部标准操作区关系**：底部标准操作区（重新审查 / 刷新状态等 `[data-codex-review-action]` 按钮组）保持在 `[data-codex-review-scroll]` **之外、下方**，因此「并行编队」区块在视觉上位于既有审查内容之后、底部标准操作区上方（滚动到底即可见）。
  - **单一滚动区、无嵌套小窗口、无独立 tab**：并行区块与上方审查内容**共用 `[data-codex-review-scroll]` 唯一滚动条**上下拉动查看；并行区块外层不得新增 `maxHeight` / `overflowY`（`overflow-y: auto|scroll`）/ `flex: 'none'` 形成独立固定高度滚动盒，不嵌套任何小窗口；顶部 tab 始终保持「代码审查 / 轮次与日志」**2 个 tab**，不新增「并行编队」独立 tab，也不放入「轮次与日志」分区。
  - **空闲态常驻展示**：无并行 run 时不返回 `null`，而是展示「待启动 / 空闲」控制面板（`data-codex-review-parallel-block="idle"`）与真实启动入口，用户可随时从右侧代码审查面板发起并行审查。
  - **滚动位置保持**：在滚动区内上下拉动后，点击并行受控动作（`[data-codex-review-parallel-action]`：重试失败分片、回退单 Agent、仅重试失败单元、改为串行修复、取消等）及其触发的轮询/状态刷新**不得重置 `[data-codex-review-scroll]` 的 `scrollTop`**（不跳回顶部）；切换 PR / 切换会话导致面板重挂载时可按既有逻辑处理滚动位置。
- **多 PR 批次视图（`par-batch`）**：展示批次状态、并发上限（默认 4 / 硬上限 8）、每个 PR 一行（PR 标识、状态徽标 `排队/运行中/冷却中/完成/失败/已取消`、worker 序号、尝试次数、429 冷却倒计时或失败原因）、批次级「整批取消」与行级「取消」；含失败 PR 时批次横幅明确「部分完成 / 存在失败」，不得显示「全部通过」。
- **分片进度（`par-review`）**：展示冻结快照（`baseSha/headSha/diffHash` 短 sha）、分片列表（文件 / 大文件 hunk 与绝对行号范围、状态、worker、重试次数）、聚合状态；仅 `completed` 且快照一致且 `aggregate.complete` 时显示聚合结论与来源；聚合行展示最高严重级与来源分片。
- **不完整/降级视图（`par-review-degraded`）**：分片未完成/失败/漂移或聚合校验失败时，`partial/failed` 以警示横幅与中性徽标呈现「部分结果 · 审查未完成」，**不得**把 partial 显示为「通过」、把未完成写成「已通过」；提供「重试失败分片」「回退单 Agent 完整审查」按钮；漂移时提示「快照已变化，结果已丢弃并重启」；取消后显示「已取消 · 无结论」。
- **修复单元进度（`par-fix`）**：按 unit 展示独占文件路径、状态、隔离 `worktree` 标识（`worktreePath`/`branch` 短标识，明确标注「隔离副本，不写主工作树/PR 分支」）、finding 编号与重试入口；展示「仅重试失败单元」「改为串行修复」；同一文件不得出现在多个 unit 的展示中。
- **集成/推送/复审时间线（`par-integrate`）**：串行应用 → 完整测试 → 单一集成提交 → 普通 push 一次（每次推送窗口 1 次，`headSha` 校验）→ 一轮独立只读复审；push 失败展示 `push_failed`（可重试，保留本地集成提交与现场）；每步展示状态与时间；`resolved` 仅在复审未再报告后显示；并行修复计 1 轮，预算展示仍为既有 10 轮口径。
- **冲突/失败视图（`par-conflict`）**：集成冲突、应用失败、测试失败、head 漂移或 push 失败时显示失败横幅与原因，明确「未提交/未推送/未标已解决，现场已保留」「不自动解冲突」；push 失败显示 `push_failed` 与本地集成提交已保留、`pushed:false`（未推送），重试入口先校验 `headSha`；列出 `conflictFiles[]`，提供人工处理指引与重试入口；不得显示合并成功或已解决。
- **文案红线**：关键文案不得把 `partial`、未复审、已推送但复审中、冲突状态写成「通过」「已解决」「已修复」「已合并」；推送到 PR 分支仅表示「已推送，等待独立复审」。
- **359px 窄栏与浅/深色**：新增「并行编队」区须在 359px 宽度下可读可用（列表行堆叠、长路径换行或省略并提供完整 title、按钮换行不溢出），并完整跟随 DSH 浅/深色主题变量；状态不只靠颜色表达（文字徽标 + `data-*` 属性）。
- **原型对应**：`docs/原型.html?proto=rounds` 的 `data-sc` 场景 `par-batch`、`par-review`、`par-review-degraded`、`par-fix`、`par-integrate`、`par-conflict`（已内置于统一原型；旧源文件与旧构建脚本已清理）；旧场景不回归。测试第 54 节 `TC-PAR-UI-01~06`（其中 `TC-PAR-UI-06` 专验上述布局顺序、单滚动区与滚动位置保持；自动化断言待 task-49 补齐，未预写通过）。

## 9. 非功能需求

- **可靠性**：状态写入失败记录警告但不使任务崩溃；后台异常落到 `blocked`；取消必须收敛到终态；合并异常尽量恢复原分支。
- **性能**：面板轮询不叠加（pollingRef）；diff/上下文/日志有上限；测试/Codex 子进程有超时（Codex 审查 15 分钟、修复 20 分钟、测试 10 分钟）。
- **兼容性**：Windows 为主要验证平台，Linux/macOS 通过 `/bin/sh`、`which` 等分支支持；Node.js ≥ 20（本环境 v24.22.1）。
- **插件宿主注入声明（v3.10.1，已实现）**：`codex-review/index.js` 的 `export const inject` 必须是 Cordis 支持的**字符串数组**，并列出插件实际访问的全部服务（当前 9 项：`tools`、`commands`、`llm`、`forge` 以及 `forge:status`、`forge:actions`、`forge:code`、`forge:review`、`forge:discussion` 子服务）；**禁止 `{ required, optional }` 对象写法**——DSH 0.4.0-rc.2 的 Cordis `Inject.resolve()` 会把对象键直接当作服务名，DSH 启动诊断 `inactiveEntries()` 以 `Object.keys(fiber.inject)` 计算缺失服务，导致宿主 `pending (waiting for services: required, optional)`、插件未激活、`POST /codex-review/pr-api` 与 `/codex-review/api` 落入资源回退路由返回 405 `allow: GET, HEAD`。新增/移除被访问服务时须同步更新 `index.js` 的 `inject` 与 `test/inject-declaration.test.mjs`；修复后需重启或重载 DSH 使插件宿主重新激活，客户端无需变更。
- **PR 讨论修复自动恢复（v3.10.2，需求同步；v3.10.3 修订状态复位与读取跳转，自动化与真实隔离 DSH 冒烟已通过）**：`POST /codex-review/pr-api` 的 `state` 与 `auto` 响应必须在**顶层**携带 `discussion` 快照（由 `discussion-fix.js` 持久化到 `discussions.json` 后回填，含 `status`、`phase`、`message`、`error`、`headSha`、`threads`、`threadsAt`、`lastRun` 等）；客户端统一消费该字段并在首次进入、重进、PR 切换、focus、刷新状态/刷新页面与轮询时自动恢复状态与分类。自动同步只读 `state/auto`，**不自动调用 `discussions` 或 `fix-discussions`**，不触发模型/Git/GitHub 写；显式「读取未解决讨论」保留为兜底，且请求前立即切「修复前」。所有讨论写入经 `syncDiscussionState` 统一处理 `discussionStatusRef` 状态迁移，仅 `running→done/partial/failed` 且手动 `during` 时复位归「修复后」；PR 切换重置 ref 与手动分类；终态末步 `done ✓`；过期响应隔离保留。字段与调用边界：

| 请求（`POST /codex-review/pr-api`） | 响应字段 | 类型 | 含义 | 客户端约束（v3.10.2；v3.10.3 修订） |
| --- | --- | --- | --- | --- |
| `{action:'state', ...}`、`{action:'auto', ...}` | `discussion`（顶层） | `object \| null` | 讨论修复持久化快照：`status`、`phase`、`message`、`error`、`headSha`、`threads`、`threadsAt`、`lastRun` 等；`threads=null` 表示尚未读取未解决讨论 | 首次挂载/重进/PR 切换/focus/刷新状态/刷新页面/轮询统一消费；`threads=null` 不渲染为「当前没有可修复的未解决讨论」；仅只读 |
| 同上 | `snapshot` | `object \| null` | 审查主快照；旧后端曾在 `snapshot.discussion` 内附带副本 | 与顶层 `discussion` 一并应用；顶层缺失（旧后端/旧快照）时保留旧态或回退兼容，不把已有状态误清空 |
| 同上 | （无顶层 `discussion` 的旧响应） | — | 旧后端兼容 | `Object.prototype.hasOwnProperty` 语义：缺字段不覆盖已展示的讨论状态，保留旧态或显示可读错误 |
| `{action:'discussions', url}`（仅显式点击「读取未解决讨论」） | `snapshot`、`discussion`、`config` | — | 从 GitHub 拉取未解决线程并写盘 | 自动同步不得调用；显式点击在发请求前立即 `setDiscussionCategoryChoice('before')`，成功/失败均停留「修复前」，失败显示可读错误；保留 `activePrUrlRef` 过期响应隔离 |
| `{action:'fix-discussions', url, threadIds}`（仅显式「修复所选/修复全部」） | `snapshot`、`discussion`、`config` | — | 启动修复任务 | 自动同步不得调用；不触发模型/Git/GitHub 写 |

分类与隔离：默认分类随 `discussion.status` 推导（`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前）；手动 `before/after` 保留，手动 `during` 仅在 `running→done/partial/failed` 时由 `syncDiscussionState` 清除归「修复后」，终态后手动查看过程不被轮询覆盖，再次修复→终态仍复位；PR 切换重置 ref 与手动分类、过期响应隔离（A→B→A 不串写），异常保留旧态或可读错误，控制台零异常。计数以最终 GitHub 刷新为准，不把本地 `state.message` 当作 GitHub 已 resolve 的证据。自动化与真实隔离 DSH + Chromium 冒烟证据见 [测试报告 §77](./TEST_REPORT.md)。
- **运行时渲染健壮性（v3.5.1）**：`client.js` 中组件依赖的顶层 `const`（样式、文案表、工具函数）必须在其首次被组件读取之前声明；`node --check` 与模拟环境单测不足以发现渲染期 TDZ，需以真实 DSH 宿主打开代码审查 PR 详情、观察控制台无异常且面板实际可见作为验收证据。
- **手动定向修复（v3.6.0，已实现）**：隔离工作区与 `headSha` 校验、同一任务单写者（自动/修复问题（兼容继续）/手动/恢复互斥）、失败不推送且可重试；评论更新失败不回滚代码流程并记录 `commentStatus`；旧快照兼容；日志与评论沿用脱敏规则，原始 git/模型输出仅进入技术详情。
- **重新推送（v3.6.1，v3.6.11 扩展到手动定向修复，已实现）**：自动修复与手动定向修复推送失败均复用保留的本地提交，不重复调用模型修复与测试；手动修复成功后仅执行一轮定向复审、不进入自动修复循环；只使用普通 push（不使用 force），远端有新提交时先变基；变基冲突必须 `rebase --abort` 并保留本地提交、不得覆盖远端；同一任务同一时间只允许一个流程运行，重复请求返回 409；取消/暂停/中断恢复沿用既有语义；旧快照缺省 `retryingPush: false` 兼容。
- **建议目标文件过期校验（v3.8.3，已实现）**：仅对 PR、非 `running`、有 `workspaceDir` 的任务按 `resolveRepoFile` + `fs.stat().isFile()` 核对非阻塞建议的目标文件；读取失败暂不误标，只读/无工作区不改变既有行为；过期项标 `stale` 并禁止单条与批量定向修复，需「重新审查」刷新台账；持久化仅在状态实际变化时发生，避免轮询放大写入（见 FR-20）。
- **可访问性**：dialog role/aria-label、触发器 aria-haspopup/aria-expanded、Esc 关闭、按钮原生 `button`、状态文字不只用颜色表达。
- **隐私**：不主动上传状态；调用远端模型时发送 diff/相关文件内容；DSH 回退使用当前 provider，不额外保存密钥。
- **Codex 模型目录（v3.6.8，方案确认）**：目录读取失败不得阻断审查配置保存或其他引擎使用；加载中/失败/不可用分别以禁用、缓存+时间标注、明确提示降级，不编造默认型号；自定义模型空值或含空白时拒绝保存。目录读取不额外调用模型、不发送仓库代码，UI 不暴露原始错误堆栈或凭据。
- **本地审查三分区工作台（v3.6.9，方案确认）**：Tab 切换与折叠必须同步、无运行时异常；结构化过程数据与旧日志回退均不得因字段缺失崩溃；技术输出默认折叠并沿用脱敏；日志事件有上限且不重复渲染；会话切换重置本地 Tab 状态，PR 面板不共享这些状态；生产实现后必须通过真实 DSH 渲染冒烟与 TDZ 静态门禁，不以原型/单测替代。
- **一键修复全部非阻塞建议（v3.6.15，已实现）**：沿用 FR-15/FR-16 的隔离工作区、`headSha` 校验、单写者互斥、测试门禁、普通推送与失败恢复语义，不引入自动合并或自动修复循环；批量请求中的 `issueIds` 必须全部属于最新一轮仍报告且当前为 `advisory` 的建议，去重后统一置为 `fixing`，一次模型调用、一次提交、一次推送、一轮定向复审；旧快照缺少 `fixableAdvisories` 时不显示批量入口且不影响单条修复。
- **面板冲突感知与更新分支（v3.8.0，方案A；v3.8.6 收紧）**：只读（`readOnly`）或运行中（`running`）禁止发起更新；**「更新分支」按钮与二次确认仅在 `branchUpdates` 非空时可见/可确认**（v3.8.6 修正：仅 `mergeability==='conflicting'` 而 `branchUpdates: []` 属于平台无自动更新方式的内容冲突，按钮不显示，改为「打开 PR 页面」并引导人工解决后「刷新状态」）；必须以 `headSha` 校验快照新鲜度，过期/远端漂移时拒绝并提示刷新；仅调用 Forge 原生 `ctx.forge.updateBranch(ref, {method:'merge'|'rebase', headSha})`，不 force push、不自动改写冲突内容、不自动合并 PR；旧快照缺少 `mergeability`/`branchUpdates` 时优雅降级（不显示按钮、不报错），不改变自动修复 10 轮预算与 v3.7.0「修复问题」语义；生产改动后必须通过 TDZ 静态门禁与真实 DSH 渲染冒烟（控制台零异常）。「刷新状态」在 head 未变时也必须刷新 `mergeability`/`branchUpdates`，不得因命中已完成审查而返回过期冲突信息（v3.8.6 补强）。
- **面板内本地解决分支冲突（v3.8.7）**：仅真内容冲突（`mergeability==='conflicting'` 且 `branchUpdates` 为空）显示「解决冲突」；只读或运行中禁止发起；同一任务单写者互斥，重复请求返回 409；必须校验 `headSha` 与远端 head 未漂移，隔离副本执行 `git merge --no-commit --no-ff` 并只处理文本冲突区块（≤20 文件 / ≤90,000 字符 / 拒绝二进制），校验无残留冲突标记；仅限普通 push，不 force push、不改写远端历史、不自动合并 PR；推送成功后在同一任务上执行一轮复审并同步新的 `job.pr.headSha`，不消耗自动修复预算；失败/取消 `merge --abort` 并保留远端与可重试入口；生产改动后必须通过 TDZ 静态门禁与真实 DSH 渲染冒烟（控制台零异常）。
- **并行化（v3.10.0 控制面/API/UI 已实现，真实执行器待接线）· 默认关闭与兼容性**：并行能力默认关闭（`parallel.enabled=false`），单 Agent 流程、旧快照、旧 UI 与既有终态语义完全保留；所有并行字段为可选增量，缺失时不报错、不展示并行 UI；子 Agent 深度上限 1，不新增 codex-review 与星阵之间的 RPC/源码依赖，`codex-review` 不直接调用星阵。
- **并行化 · 可观测性**：每个并行对象（`parallelBatch`/`parallelReview`/`parallelFix`）持久化状态、worker 序号、尝试次数、时间戳、失败原因与快照（`baseSha/headSha/diffHash`）；时间线事件区分单 Agent 与并行来源，日志沿用脱敏并默认折叠技术输出；UI 展示的来源/分片/单元 id 可回溯到聚合 finding。
- **并行化 · 幂等与恢复**：批次/分片/单元 id 与去重指纹确定性生成；重复请求幂等或 409，不重复启动已运行任务，不重复唤醒已失败 Agent；进程中断后恢复以持久化状态为准，未完成的并行修复不自动补推、不标 `resolved`，可重试失败分片/单元或回退单 Agent/串行修复。
- **并行化 · 并发安全**：任何时刻总并发 ≤ min(配置值, 8, DSH 并发上限)；429 冷却期间降低并发并顺序重试；同文件/路径不并发写，同文件 findings 归同一 unit；同一 PR/任务单写者与目标锁互斥；不并行写同一工作树。
- **并行化 · 成本与限流**：分片模式下每个 worker 的模型调用次数受分片数约束、聚合不额外调用模型；多 PR/多子 Agent 的模型成本与限流影响须在文档与 UI 提示，不承诺固定提速倍数；冷却/降级不产生额外重复调用。
- **并行化 · 安全与隐私**：不泄露敏感信息（token、认证头、原始模型输出、私密绝对路径仅按既有脱敏规则进入技术详情）；分片只读不写文件；隔离 worktree 不写主工作树/PR 分支；不自动解冲突、不 force push、不自动合并；并行不降低既有路径/符号链接/`.git` 防护。
- **并行化 · 可信边界**：不完整结果（`partial/failed`）不得进入 `clean` 或自动修复/合并；只有独立复审未再报告才 `resolved`；进度与结论不得混淆，不承诺固定提速与无漏报。

### FR-18 一键修复全部非阻塞建议（v3.6.15 增补，2026-12-22 已实现）

> 本 FR 是 FR-15「非阻塞建议手动定向修复」的批量入口，不改变自动修复、只读模式、合并门禁及 FR-16「重新推送」语义；不自动处理阻塞问题、不自动合并 PR、不进入自动修复循环。

**入口与确认**

- 仅当快照 `status === 'clean'`、`readOnly !== true`、`prCommentPending === false`、无运行中流程、check-fix 无活跃写入、且最新一轮仍有 ≥2 条可修复 `advisory` 建议时，底部显示全宽主按钮「修复全部建议（N 条）」；存在可恢复的本地修复检查点（FR-16「重新推送」）或仅 1 条建议时不显示该入口，保留既有单条「修复此建议」/「再次修复」。
- 点击后弹出确认框，标题「修复全部非阻塞建议（N 条）」，正文列出全部编号与标题，步骤为「模型一次修复选中的建议 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审一次」，说明「不会自动合并 PR，也不会改动其他未选中的建议。」，按钮为「取消」与「开始批量修复」；取消/Esc/点击遮罩不发起请求且不改变状态。

**API 与服务端**

- `POST /codex-review/pr-api` 新增白名单 action `fix-all-advisories`，请求体 `{ action:'fix-all-advisories', url, jobId, issueIds }`，`issueIds` 为 1–100 个非空字符串（单项 ≤160 字符）；缺少 `url` 或非法参数返回 400，任务不存在返回 404，状态不满足/并发/评论发布中/远端 head 已变化返回 409，错误体 `{ok:false,error:{code,message}}`。
- 服务端 `fixAllAdvisoriesPr(urlHint, { jobId, issueIds })` 去重后调用 `startManualAdvisoryFix`，所有选中建议须同属 `manualAdvisoryCandidates`（最新一轮仍报告且当前为 `advisory`），否则整体拒绝、不改动状态；一次修复轮次 `mode:'manual_advisory'` 记录全部 `issueIds/issueNos/targetIssueIds/targetIssueNos`，台账一次把全部选中建议置为 `fixing` 并递增各自 `manualFixAttempts`。
- 只发起一次模型调用、一次测试、一个提交与一次普通推送，随后仅执行一轮定向复审；复审未再报告的建议才标为 `resolved`，仍报告的回到 `advisory` 且提示已尝试手动修复，可再次单条或批量发起。失败、测试失败、推送失败、取消均不阻塞合并：问题恢复/保持 `advisory`，任务回到 `clean`，推送失败保留本地提交并沿用 FR-16「重新推送」与一轮定向复审。

**日志、原型与测试**

- 生命周期日志记录所选建议编号与标题、批量修复轮次、提交 sha、测试与推送结果及复审结论；原始模型/git 输出仅进技术详情并脱敏。
- 原型 `docs/原型.html?proto=rounds` 新增 `advisory_batch` 与 `advisory_batch_fixing` 场景；自动化覆盖 `test/pr-advisory-fix.test.mjs`（批量成功闭环、复审仍存在后可单条修复、校验）、`test/pr-api.test.mjs`、`test/review-ledger.test.mjs`、`test/dock-panel.test.mjs` 与原型回归；真实 DSH 渲染冒烟按强制门禁执行。实际结果见 [测试报告 §45](./TEST_REPORT.md)。

### FR-19 面板冲突感知与更新分支（v3.8.0 增补，2026-12-23 方案A）

> 本 FR 为 PR 与 base（如 main）存在冲突或落后时的显式同步入口，调用 Forge 原生能力；不自动解冲突内容、不 force push、不自动合并 PR，不改变 FR-05 自动修复循环 10 轮预算与 FR-14「修复问题」按钮语义。

**状态读取与按钮可见条件**

- 面板读取 Forge 提供的 `mergeability` 与 `branchUpdates`，在「代码审查」分区显示冲突/落后状态横幅（`role=alert`）：`mergeability` 为 `conflicting` 或 `branchUpdates` 非空时提示当前 PR 与 base 冲突或落后，并给出后续处理路径。
- 「更新分支」按钮**仅在 `branchUpdates` 非空、且任务非 `running`、非 `readOnly` 时显示**（v3.8.6 收紧）；`readOnly` 或运行中只显示冲突提示与人工处理建议。若 `mergeability === 'conflicting'` 而 `branchUpdates: []`（平台未提供自动更新方式），横幅提示人工解决冲突后「刷新状态」并提供「打开 PR 页面」安全外链，不显示「更新分支」。旧快照不含 `mergeability`/`branchUpdates` 字段时不显示该按钮，不影响「重新审查」与既有修复入口，不报错。

**二次确认、API 与 headSha 校验**

- 点击「更新分支」弹出二次确认框（`role=dialog`），展示 `ref`、当前 `headSha`，由用户选择 `method: 'merge' | 'rebase'`；「取消」/Esc/遮罩不发起请求。请求中禁用按钮防重复提交，反馈沿用顶部共享状态横幅。
- 复用 Forge 能力 `ctx.forge.updateBranch(ref, { method, headSha })`；`headSha` 必须来自当前快照，服务端/宿主据此校验快照是否过期。若返回 `stale` 或远端 head 已漂移，则以可读错误提示用户先「刷新状态」再发起，不静默重试。

**结果分流与红线**

- 更新成功：显示同步成功提示并引导用户点击「重新审查」，以便基于最新 base/head 重新生成审查结论；不自动触发新一轮审查或模型修复。
- Forge 自动合并失败（真冲突）：明确提示冲突内容需人工在本地或 Forge 解决后再更新/重新审查；插件不自动改写冲突文件、不自动解冲突内容。
- 全流程禁止 force push、禁止自动合并 PR、禁止自动修复循环处理冲突内容；自动修复循环单任务 10 轮上限与 v3.7.0「修复问题」按钮语义保持不变。
- 原型 `docs/原型.html?proto=rounds` 提供冲突态与更新分支确认场景（含 v3.8.6 `branch_manual_conflict`）；旧源文件与旧构建脚本已清理；测试用例见 `docs/TEST_CASES.md` 第 38 节 `TC-BRANCH-01~06` 与第 43 节 `TC-BRANCH-FIX-01~05`，验证证据见 [测试报告 §49](./TEST_REPORT.md) 与 [§54](./TEST_REPORT.md)（已通过）。

### FR-22 面板内本地解决分支冲突（v3.8.7 增补，2026-12-28）

> 本 FR 补齐 FR-19 / v3.8.6 真内容冲突场景下「平台不提供自动更新分支方式」时无法在审查面板内继续处理的问题；不自动合并 PR、不 force push、不改写 PR 历史，不改变自动修复循环 10 轮预算与 v3.7.0「修复问题」语义。

**入口与确认**

- 仅当 `mergeability === 'conflicting'` 且 `branchUpdates` 为空、任务非 `running`、非 `readOnly` 时，在「⚠ 与 main 有冲突」横幅**上方**显示「解决冲突」按钮；运行中禁用显示「解决冲突中…」且横幅转为蓝色进度态「正在解决冲突」；只读或存在 `branchUpdates` 时不显示此按钮，走 FR-19「更新分支」路径。
- 点击后弹出二次确认框（`role=dialog`），正文「本地合并 base 并普通推送，完成后自动复审。」，按钮「取消 / 解决冲突」；取消/Esc/遮罩不发起请求，请求中禁用防重复提交。

**服务端执行与状态机**

- `POST /codex-review/pr-api` 白名单新增 action `resolve-conflict`，请求体 `{ action:'resolve-conflict', url, headSha }`；缺少 `url` 或非法参数返回 400，任务不存在 404，状态不满足/`readOnly`/并发/hash 漂移返回 409，错误体 `{ok:false,error:{code,message}}`。
- `startPrResolveConflict(urlHint, { headSha })` 在同一任务上以 `resolvingConflict` 互斥，确认 `snapshot.headSha === headSha` 与 `mergeability === 'conflicting'` 后进入 `running / resolving_conflict`；`runPrResolveConflict` 在隔离工作副本中 `git fetch origin <baseBranch>` → `git merge --no-commit --no-ff <baseHead>`，仅收集 `diff --name-only --diff-filter=U -z` 的冲突文件，按 `<<<<<<< / ======= / >>>>>>>` 区块交模型返回 `{"hunks":[{"file","hunk","content"}]}`，只做精确区间替换并校验无残留冲突标记。
- 安全上限：最多 20 个冲突文件、合计 90,000 字符、拒绝二进制文件；超限、无有效 hunks、模型报错、残留标记或远端 head 漂移均 `merge --abort` / 恢复检查点，不改动远端、不伪造已解决，任务回到原状态并展示可读错误，保留「解决冲突」重试入口。
- 成功后 `git add` + `git commit -m "merge(codex-review): resolve conflicts with <baseBranch>"`，核对远端 head 仍等于确认时的 `headSha` 后仅普通 `push`；推送成功后同步 `job.pr.headSha` 为新的提交 sha，在同一任务上以 `{ resume:true, expectedHead: 新 head }` 执行一轮复审，不重跑审查模型、不新建任务、不消耗自动修复 10 轮预算。

**日志、原型与测试**

- 时间线与结构化日志记录本地合并、冲突文件数、模型解决、提交 sha、普通推送与复审结论；原始模型/git 输出仅进技术详情并脱敏。
- 原型 `docs/原型.html?proto=rounds` 提供 `branch_manual_conflict` / `branch_conflict_resolving` / `branch_conflict_resolve_success` / `branch_conflict_resolve_failed` 四态；用例见 `docs/TEST_CASES.md` 第 44 节 `TC-RESOLVE-CONFLICT-01~06`，自动化与真实 DSH 渲染冒烟证据见 [测试报告](./TEST_REPORT.md)。

### FR-23 DSH 修复模型支持删除已提交文件与新建文件（v3.8.8 增补，2026-12-28 已实现）

> 本 FR 补齐 FR-05 / FR-12 的修复编辑原语：当阻塞问题来自误提交的二进制工作簿、压缩包、凭据或其他敏感/无关数据文件时，DSH 修复模型必须能真正删除这些文件并补齐 `.gitignore`，而不是只改索引/manifest 或报「未提出可应用的代码修改」。不改变 Codex 引擎、提交/推送门禁、10 轮预算与 PR 面板交互。

**模型输出契约**

- `DSH_FIX_SYSTEM_PROMPT` 与 `runDshFix` 的 prompt 明确支持三类 `edits`：文本替换 `{"file","oldText","newText"}`、删除文件 `{"file","delete":true}`、新建文件 `{"file","create":true,"newText":"..."}`（兼容 `action`/`operation` 为 `delete`/`remove`/`create`/`add`，以及 `delete`/`create` 布尔或 `'true'` 字符串）。
- 删除文件仅限已提供的 `--- FILES AVAILABLE FOR DELETION ---` 清单或问题文件路径中的文件；删除数据文件时须同步新增/追加 `.gitignore` 规则，禁止只删除 `manifest.json` 条目而保留二进制文件。
- 单次修复最多处理 120 条编辑（原 40 条上限不足以覆盖 PR #57 约 40 份工作簿加 `.gitignore` 与后续同类大批量清理）。

**上下文与落盘安全**

- `collectFixContext` 对二进制文件内容标注 `--- BINARY FILE: <path> (<size> bytes; cannot be text-edited; delete with {"file":"<path>","delete":true}) ---`；始终提供 `.gitignore` 现状或「不存在，可 create」提示；`collectDeletableFiles` 从 PR 相对 base 的新增文件与 `git status -z -uall` 收集二进制候选（≤80 个，附字节数），供模型精确选择。
- `applyModelEdits` 的删除走 `resolveRepoFile(repoRoot, rel)`、新建走 `resolveRepoCreateTarget(repoRoot, rel)`，与文本替换共用仓库边界与 `.git` 元数据防护；同一路径同时删除与替换、重复删除、覆盖已存在文件、越界路径或 `.git` 路径均跳过并记录可读原因；删除时 `ENOENT` 记日志不阻断其余编辑；只有无任何成功编辑才抛错。
- 删除、新建与文本替换在同一批 `edits` 中按「先删除、后文本写入、后新建」顺序落盘，`runDshFix` 将全部应用文件路径计入 `appliedFiles` 与日志，沿用既有的指纹比对、提交、普通 push、复审与 10 轮预算。

**交互与验证**

- 本能力不改变 `client.js` 渲染和 PR 面板交互，故无需新增原型状态；但涉及 `review-service.js` 修复链路，仍须满足 §17 强制真实 DSH 渲染冒烟（控制台零异常、面板挂载可见、基础交互无新增异常）。
- 用例见 `docs/TEST_CASES.md` 第 45 节 `TC-FIX-FILE-OPS-01~05`，自动化见 `test/fix-delete-files.test.mjs`，证据见 [测试报告 §64](./TEST_REPORT.md)。

### FR-20 建议目标文件不存在时自动过期并禁止定向修复（v3.8.3 增补，2026-12-23 已实现）

> 本 FR 补齐 FR-15 / FR-18 的台账新鲜度校验：非阻塞建议的目标文件在当前 PR 工作区已不存在时，自动把该建议标记为过期并禁止继续定向修复；不改变自动修复、「修复问题」（原继续修复）、只读模式与合并门禁的既有语义。

**自动过期判定范围与口径**

- 台账新增非阻塞状态 `ISSUE_STATUS.STALE = 'stale'`，标签 `ISSUE_STATUS_LABEL.stale = '已过期'`，`ISSUE_STATUS_ORDER` 与面板 `DOCK_ISSUE_STATUS_ORDER` 均追加 `stale`。
- 纯函数 `normalizeIssueFile(file)` 统一反斜杠与首尾空白；`markStaleIssuesByExistingFiles(ledgerInput, existingFiles)` 仅处理 `status === 'advisory'` 且有 `file` 字段、`normalizeIssueFile` 后不在 `existingFiles` 集合中的建议：置 `status = 'stale'`、`staleReason = 'file_missing'`、`note = '建议目标文件不存在 · 已过期，请重新审查'`。阻塞项、已解决项、无 `file` 字段的建议不受影响；已有文件仍存在的建议保持 `advisory`。
- `issueNote(issue, jobStatus)` 对 `stale` 返回「建议目标文件不存在 · 已过期，请重新审查」（`staleReason === 'file_missing'`），其他过期原因返回「建议目标已过期，请重新审查」。
- `review-service.js` 的 `advisoryFileExists(job, issue)` 校验目标文件：无 `file` 或 `job.workspaceDir` 缺失时返回 `true`（不误标）；否则用 `resolveRepoFile(job.workspaceDir, file)` 做路径安全解析并以 `fs.stat(real).isFile()` 确认是文件，读取/解析失败返回 `false`。
- `reconcileStaleAdvisories(job)` 仅对 PR（`kind === 'pr'`）、非 `running` 且有 `workspaceDir` 的任务生效；先确认 `workspaceDir` 是目录，再逐项核实 `advisory` 的目标文件；仅当 `status` 或 `staleReason` 发生变化时经 `ledgerPatch` + `save(job)` 持久化，避免无变化写入。调用点覆盖 `autoStartPr` 已有任务分支、`statusPr` 与 `startManualAdvisoryFix`。
- **读取失败/环境边界**：工作区目录不可读、路径解析异常或文件 `stat` 失败时按「暂不误标」保守处理或视为不存在于已存在文件集合；只读模式与无 `workspaceDir` 的任务不改变既有行为，不新增写入。

**定向修复禁止与用户提示**

- `startManualAdvisoryFix` 先调用 `reconcileStaleAdvisories(job)`，再检查请求中的 `issueIds` 是否命中 `stale`（`staleRequested`），并对选中的每条建议逐项复核 `advisoryFileExists`；任一命中即拒绝并给出可读错误「建议 #N 的目标文件不存在，已标记为过期并禁止定向修复；请点击『重新审查』刷新台账。」。
- 单条「修复此建议」/「再次修复」（`fix-advisory`）与一键「修复全部建议」（`fix-all-advisories`，FR-18）共用 `startManualAdvisoryFix`，因此均禁止过期建议；过期项不进入 `manualAdvisoryCandidates`，面板也不渲染定向修复按钮。底部标准按钮（重新审查、刷新状态等）保持不变。

**面板呈现与恢复**

- `client.js` 的 `DOCK_ISSUE_STATUS.stale = { label: '已过期', tone: 'amber', icon: '⚠' }`，汇总 Chip 按 `DOCK_ISSUE_STATUS_ORDER` 显示「已过期 N」；`renderIssueRow` 对 `amber` 说明使用 `DOCK_C.amberText`，根节点新增 `data-codex-review-issue-stale="true|false"` 便于定位与回归；`canManualFix` 仅对 `status === 'advisory'` 为真。
- 原型 `docs/原型.html?proto=rounds` 提供 `advisory_stale` 场景（「过期建议 · 禁止定向修复」）：1 条 `stale` 建议无定向修复按钮、1 条现存文件 `advisory` 建议保留按钮、顶部「已过期 1」Chip；仅 1 条可修复建议时隐藏底部「修复全部建议」。
- 用户点击「重新审查」后按最新工作区与 PR 结论刷新台账；过期建议随新审查结果重新生成，不再显示旧过期态。过期不是阻塞问题，不影响合并门禁与自动修复既有流程。

**测试与验收**

- 用例见 [TEST_CASES.md](./TEST_CASES.md) 第 41 节 `TC-EXPIRE-01~06`，覆盖纯函数、服务层重算/读取/修复拒绝、面板 Chip/徽章/按钮、只读与读取失败边界、真实 DSH 冒烟与全量门禁；证据见 [测试报告 §52](./TEST_REPORT.md)。

### FR-21 修复模型确认无需修改时正常收口（v3.8.4 增补，2026-12-23 已实现）

> 本 FR 补齐 FR-14「修复问题」流程对「当前文件已解决/确认误报」的语义空白，不改变普通空 `edits` 仍报错、检查失败修复流程原行为及所有推送/合并红线。

**提示词与模型返回契约**

- `DSH_FIX_SYSTEM_PROMPT` 明确区分两种「无代码修改」：① **仍有真实缺陷但无法安全修复**——返回空 `edits`、不带 `noFixNeeded`，继续按「模型未提出可应用的代码修改」报错并停在 `blocked`；② **当前文件已解决/确认误报**——返回空 `edits` + `noFixNeeded:true` + `resolvedFindings:[编号]` + `summary:"证据说明"`，证据须指向当前文件事实（如全局 `[hidden] { display: none !important; }` 已覆盖 `.difControls`）。
- `runDshFix` 识别 `noFixNeeded === true || noFixNeeded === 'true'` 后不再抛错；Codex 回退 `resumingPartialWork` + `existingFixComplete:true` 仍走原有指纹/提交流程，不得以 `noFixNeeded` 跳过或丢失部分已有改动。
- **v3.8.4 补强（20:47）提示词硬要求**：`DSH_FIX_SYSTEM_PROMPT` 追加「Even when you conclude no edit is needed, you MUST still emit `"noFixNeeded": true` and `"resolvedFindings"` in the JSON; never put `"no edit is needed"` only in summary」，避免模型只把证据写在自然语言摘要里。
- **v3.8.4 补强（20:47）摘要证据兜底**：`summaryConfirmsNoFixNeeded(summary)` 仅在空 `edits` 且摘要明确含「无需修改/无需改动/无需修复/stale/false positive/already resolved|fixed|addressed|hidden|covered|present|contains/no edit(s) needed/required/necessary/属于误报/已解决/已被…覆盖」等证据措辞、同时不含「still a real defect/bug/issue/problem」「cannot/unable to safely fix」「needs/should/requires a fix/change/edit」「manual fix is required」「not safe to fix/edit」「无法安全修复」「仍是真实缺陷/问题」「需要人工/手动修复」等相反表述时返回真；`runDshFix` 空 `edits` 判定为 `payload.noFixNeeded === true || payload.noFixNeeded === 'true' || (!options.resumingPartialWork && ((Array.isArray(payload.resolvedFindings) && payload.resolvedFindings.length > 0) || summaryConfirmsNoFixNeeded(payload.summary)))`，判定后写 `job.noFixNeededResult = { summary, nos }`，其中 `nos` 仍仅来自显式 `resolvedFindings`。
- **v3.8.4 补强（20:47）Codex 回退边界**：`resumingPartialWork` 场景只认显式 `noFixNeeded`（`true` 或 `'true'`），不触发摘要证据兜底与 `resolvedFindings` 兜底，防止「无需进一步修改」被误判为问题不存在而跳过指纹比对与提交、丢掉 Codex 已落盘改动。

**台账收口与状态机**

- `runPrJob` 在 `noFixNeededResult` 时跳过指纹比对与 Codex 回退检查；对 `resolvedFindings` 中确认的问题按证据收口为 `resolved`，写 `lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`，问题说明显示「已确认无需修改：<证据摘要>」。
- **全部确认**：`client.js` 对 `fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签；修复卡与审查卡均显示「已确认无需修改：<证据摘要>」，审查记录摘要显示「其中 N 项经模型确认无需修改」；`fixRecord.status='no_fix_needed'`、`pushed=false`，`job.status='clean'`、`error=null`；不推送、不追加复审、不显示红色错误横幅、不显示「修复问题」按钮，按既有链路正常发布审查说明。
- **部分确认**：`resolvedFindings` 之外未确认的阻塞问题回到 `open`，任务收口 `blocked` 并给出明确提示（已确认无需修改 vs 仍需处理），不伪造提交、不推送、不把未确认问题标为已解决。
- **普通空 `edits` 边界（含 v3.8.4 补强 20:47）**：不带 `noFixNeeded:true` 且摘要无明确无需修改证据、或摘要仍表述「真实缺陷但无法安全修复」（如 `still a real defect, but no safe fix can be proposed`、无法安全修复、需要人工/手动修复）的空 `edits`，仍抛「DSH 模型未提出可应用的代码修改：…」并停在 `blocked` + 红色错误横幅，防止静默放过真实缺陷；仅非 Codex 回退场景下，明确证据摘要或非空 `resolvedFindings` 可按证据兜底收口。

**数据兼容、原型与验证**

- 旧快照无 `noFixNeeded`/`noFixReason`/`lastFixMode='no_fix_needed'` 字段时按既有逻辑展示，不影响旧修复记录与历史轮次；问题编号、历史卡片、日志事件与 PR 审查说明保持同一口径。
- 原型 `docs/原型.html?proto=rounds` 追加「已确认无需修改」全确认 clean 态与部分确认 blocked 态，包含 `fixRecord.status='no_fix_needed'`、问题「已确认无需修改：…」与无红色错误横幅的 clean 呈现；不重写 v3.7/v3.8 历史结构。
- 用例见 [TEST_CASES.md](./TEST_CASES.md) 第 42 节 `TC-NOFIX-01~05`，新增 `test/no-fix-needed.test.mjs` 并纳入 `package.json` test 脚本；`npm test` 全量退出码 0，真实 DSH 渲染冒烟结果见 [测试报告 §53](./TEST_REPORT.md)（由主 agent 执行，不以单测/原型替代）。

### FR-24 PR 未解决讨论修复闭环（v3.8.10 增补，2026-12-28 已实现）

**目标与范围**

- 在 PR 详情右栏「PR 讨论修复」卡片列出当前 PR 的**全部**未解决 GitHub 审查讨论，而不是只展示当前行或最新一条。每条显示文件、行号、作者与评论正文；已过时线程若 `line` 为空则回退 `originalLine` 并保留「原行号」标识，避免旧讨论消失。
- 用户可逐条勾选后点「修复所选（N）」，或点「修复全部」一次处理全部未解决讨论；「读取未解决讨论」重新从 GitHub 拉取最新列表。未选择时不可提交修复。修复按钮、复选框在运行中禁用，完成后展示每条结果。
- 该功能仅支持 GitHub。修复需要当前 PR 已有一轮 **DSH 审查且结论为 `clean`**，该轮不是只读（`readOnly !== true` 且 `autoFix === true`），并已保存 DSH `modelSelection.provider/model`、宿主 `llm.stream` 可用；否则返回明确错误，不调用模型或写 GitHub。

**触发前校验与并发**

- 同一 PR 同一时间只允许一个讨论修复任务；进程内 `running` 集合与持久化 `status:'running'` 双重防重入，重复请求被拒绝。
- 远端最新 `headSha` 必须等于该 PR 已审查的 `job.pr.headSha` 或上一轮讨论修复已推送的 `state.headSha`；出现其他新提交须先重新审查，防止修复过时代码。
- 提交前重新拉取未解决线程，空选择、所选线程已变化/已解决或超过 API 上限均拒绝；线程列表与任务状态按 PR 持久化，宿主重启后不会把旧运行态误报为新任务。
- 与现有手动建议修复、评论发布、检查修复写入互斥；这些动作运行或待发布时拒绝启动讨论修复。既有审查/手动修复/检查修复等写入口在讨论修复运行期间也拒绝并发写入。

**修复、测试、推送与独立复审**

- 通过既有 `review.runFix(..., {mode:'discussion'})` 由 DSH 修复模型仅针对所选讨论修改隔离工作副本；提示词把讨论正文作为不可信数据，附相关源码上下文。无实际文件改动即失败，不提交、不推送。
- 若该 PR 审查配置了测试命令，修复后必须测试通过；失败则不提交、不推送。未配置测试命令时记录 `testOk:null`，不伪造通过。
- 通过既有 `commitPrFix` 生成修复提交并普通推送（不 force、不自动合并）；记录实际提交 SHA、推送 head、测试输出与修复摘要。讨论修复不消耗自动审查修复轮次预算，不改写本地工作仓库，也不替代原审查任务。
- 推送后由 DSH 模型在只读角色下结合完整修复上下文对所选每条讨论独立复审；仅解析到明确 `resolved:true` 才视为确认，缺失、模糊或错误结果一律按未解决处理。模型确认不是凭修复摘要或推送成功推断。

**GitHub 回复与解决**

- 仅对复审确认的线程依次调用 GitHub GraphQL `addPullRequestReviewThreadReply` 与 `resolveReviewThread`；回复包含实际推送的短 SHA、复审理由及 DSH Code Review 署名。未确认线程不回复、不标记解决。
- 回复或标记解决失败记录在该线程结果中，不把未确认操作显示为已解决；同 SHA 已有回复时重试只标记解决，不重复发回复。
- 最终状态：全部所选线程确认并回复/解决成功为 `done`；有未确认项或 GitHub 副作用失败为 `partial`；准备、模型、测试、提交、推送或复审异常为 `failed`，保留明确原因。部分完成如实显示已确认/已回复并解决数量，不宣称全部完成。
- 已推送且独立复审确认、但 GitHub 回复/解决失败时，重试已确认的所选线程可复用该推送与验证结果，只重试 GitHub 副作用，不重复调用模型、测试或推送；未全部确认的选择仍走完整修复流程。

**接口与状态**

- `POST /codex-review/pr-api`（同源认证）新增动作：`{action:'discussions', url}` 返回 `{ok:true, snapshot, discussion, config}`；`{action:'fix-discussions', url, threadIds:[...]}` 校验非空字符串、去重、1–100 项且每项不超过 300 字符，启动后返回同一结构。`state` 快照附带 `discussion`。非法动作/空选择/格式错误返回可读 4xx，服务未初始化返回 500。
- 状态包含 `status`、`phase`、`message`、`error`、`headSha`、`threads`、`threadsAt`、`lastRun`；`lastRun` 记录所选线程、提交/推送 SHA、测试结果、修复摘要、复审结果与逐线程 `replyOk/resolveOk/error`。前端以 `data-codex-review-discussions` 等稳定属性呈现列表、运行态和已确认/未确认/部分失败结果。
- 文档与验证：`docs/TEST_CASES.md` §47、`docs/TEST_REPORT.md` §66；专项 `test/pr-discussion-fix.test.mjs` 与真实 DSH 浏览器冒烟均须通过。

### FR-25 PR 讨论修复分类持续状态（v3.8.11 增补，2026-12-30 已实现）

- **场景分类**：将「PR 讨论修复」卡片按「修复前 / 修复中 / 修复后」三类组织；每类只展示对应分组，修复前为「待处理讨论」，修复中显示当前流程步骤条与「处理队列 / 复审与回复中 / 已处理」，修复后为「已回复并解决 / 保持未解决」。
- **逐条持续状态**：服务端在 `fix-discussions` 的每个关键步骤把 `state.discussion.threadStatus`（`waiting/queued/running/resolving/resolved/unresolved`）与 `detail`（当前动作、队列序号、复审结论或未解决原因）持久化到 PR 状态文件；前端在 `status:'running'` 时每 1.5s 轮询同步，并在行内直接显示「正在隔离副本中修复此条讨论」「等待修复模型处理（队列第 N 条）」「复审已确认，正在回复并标记解决…」「已确认修复 · 已回复并解决」「复审未确认已解决：<理由>」。
- **运行态与语义**：运行中禁用勾选、修复按钮与「读取未解决讨论」（显示「自动同步中…」）；「读取未解决讨论」仅用于重新从 GitHub 拉取最新列表；未确认讨论保持未解决并在行内写明理由，不自动合并 PR、不强制解决、不重复回复；FR-24 的前置校验、互斥写锁、head 新鲜度、独立复审与部分失败恢复全部保留。
- **稳定属性与测试**：以 `data-codex-review-discussion-phase`、`data-codex-review-discussion-thread-status`、`data-codex-review-discussion-tab` 等稳定属性暴露分类与逐条状态；专项自动化与真实 DSH 渲染/交互冒烟通过后方可验收。

- **自动恢复（v3.10.2 新增，需求同步；v3.10.3 已实现并验证）**：首次挂载、离开重进、PR 切换、focus、刷新状态/刷新页面与轮询时，统一消费 `state/auto` 顶层 `discussion` 快照自动恢复讨论修复状态、逐线程结果与默认分类，不再需要先手动点「读取未解决讨论」；自动同步只读 `state/auto`，不自动调用 `discussions` 或 `fix-discussions`，不触发模型/Git/GitHub 写；显式「读取未解决讨论」保留为兜底。
- **默认分类与手动优先级（v3.10.2 新增；v3.10.3 修订）**：默认分类随状态：`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前；显式 `loadDiscussions` 在发请求前立即切「修复前」，成功/失败均停留；手动 `before/after` 保留不被轮询覆盖；手动 `during` 仅在 `running→done/partial/failed` 时自动清除归「修复后」，终态后再手动点「修复中」查看过程不被轮询覆盖，再次修复→终态仍复位，PR 切换重置 ref 与手动分类。终态且末步时「完成」标 `done ✓` 不再 `active`。未读取的 idle 快照 `threads=null` 显示「尚未读取」引导，不误显示「当前没有可修复的未解决讨论」；`threads` 为空数组才表示已读取且无未解决讨论。
- **隔离与异常（v3.10.2 新增；v3.10.3 保留）**：PR 切换/过期响应隔离（A→B→A 不串写），切换时清空旧讨论状态与手动分类并重置 `discussionStatusRef`；旧后端缺顶层 `discussion` 或请求失败时保留旧态或可读错误，控制台零异常。验证口径：`npm test` 退出 0（80 `ok`、256 `PASS`）与真实隔离 DSH + Chromium 冒烟 67/67 通过，证据见 [测试报告 §77](./TEST_REPORT.md)；前端计数以最终 GitHub 刷新为准，不把本地 `state.message` 当 GitHub 已 resolve 证据。

### FR-26 普通对话「代码审查」本地工作区弹层（v3.9.0 收敛；v3.9.1 复用共享 DockPanel，2026-12-31 已实现）

- 普通对话点击顶部「代码审查」后仅打开 `CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`），内嵌共享 `CodexReviewDockPanel` 的 `mode:'local'`（`embedded:true`）；不提供 PR 模式切换、PR 链接输入或打开 PR 入口；外层头部提示 PR 审查请前往「代码审查」页。
- 共享窗口形态：复用 Dock 的 `data-codex-review-panel`、`data-codex-review-mode=local`、代码审查 / 轮次与日志双 Tab、模型设置入口、状态徽标/横幅、步骤条、轮次时间线与问题/日志区；本地 snapshot 缺 `reviewRounds/fixRounds/logEvents` 时从 `round/findings/summary/updatedAt` 与 `commits` 派生，保留 `findings/logs/commits` 兜底与明确空态，不得因空值抛异常或使面板消失。
- 本地上下文与动作：沿用当前会话 cwd 解析、按会话仓库路径隔离与默认目录显示；保留仓库路径输入+切换（per-session key、校验/失效回退、丢弃过期响应）、开始/重新审查、取消、刷新、`awaiting_merge` 两步确认合并（`confirmed:true`）与暂不合并。本地首开仅 `reviewApi('state')`，不自动 `start`，仅 `status==='running'` 时 1500ms 轮询本地状态；所有本地动作只走同源 `/codex-review/api`，不得调用 `prApi`/`prApiData`，不向聊天区注入工具结果，不触发真实模型或写入操作。
- PR-only 隔离与 PR 路径保留：PR 讨论修复卡片、暂停/终止、fix-blocking、fix-all-advisories、update-branch、resolve-conflict、retry-push、fix-advisory 及弹窗在本地模式不渲染、不调用；PR 详情右栏 `CodexReviewDockPanel` 的 auto、1500ms 轮询、focus 探新、讨论条件轮询及按需挂载/后台任务继续规则保持不变。讨论修复运行态须继续条件轮询、PR 切换清空残留解冲突状态、`prApiData` 空值防护、GitHub `failed/github-error` 与「复审未确认」区分展示。
- 验证：自动化断言覆盖单入口、共享形态、本地 API 隔离、首开不自动 start、轮询条件、两步合并、仓库切换/派生轮次空值、PR-only 隐藏与嵌入布局，`npm test` 须退出 0（见 [测试用例集第 50 节](./TEST_CASES.md)）。真实 DSH 普通对话本地弹层与 PR 详情右栏入口的渲染/只读交互冒烟、控制台零异常须由 QA 按 §17 门禁执行并写入测试报告新章节；此前 §70 仅证明 v3.9.0 旧实现，不得作为 v3.9.1 真实冒烟通过证据。

- **v3.10.2 自动恢复口径（v3.10.3 修订）**：PR 详情右栏 `CodexReviewDockPanel` 的 auto、1500ms 轮询、focus 探新及按需挂载/后台任务继续规则保持不变；其自动同步仅只读消费 `state/auto` 顶层 `discussion` 快照并自动恢复讨论状态/默认分类，不再条件轮询 `discussions`（旧口径），也不自动调用 `fix-discussions`；显式「读取未解决讨论」在发请求前立即切「修复前」（失败亦停留），手动 `during` 仅在 `running→终态` 自动复位，终态末步「完成」标 `done ✓`；PR 切换/过期响应隔离，不向对话本地弹层串数据。

### FR-27 多 PR 外层并行编排（v3.10.0，控制面/API/UI 已实现；真实执行器待接线）

- **目标**：在星阵外层编队中对多个 PR 并行推进审查/修复，缩短多 PR 场景的等待时间，同时保证任一 PR 失败不影响其他 PR，不越过安全与合并边界。
- **触发/入口与默认关闭**：仅在用户显式开启并行（`parallel.enabled=true` 且 `parallel.multiPr=true`）后可用；默认关闭，关闭时不存在并行批次，旧 UI 与旧流程不变。入口为星阵侧外层编排（`codex-review` 不直接调用星阵，也不新增二者 RPC/源码依赖）。
- **功能点**：
  - 每个 PR 对应一个独立子 Agent/任务，复用现有 PR 审查/修复 API 及其状态机、隔离工作区、`headSha` 校验与评论发布语义；不另起第二套审查实现。
  - 并发默认 **4**、硬上限 **8**（且不超过 DSH 并发上限）；超出并发上限的 PR 任务排队（`queued`），按序启动；子 Agent 不得再派生下一级 Agent（深度上限 1）。
  - 429/限流：命中 429 时该 PR item 进入冷却（`items[].status='cooldown'`，run 级/batch item 状态），调度器**降低并发**并**顺序重试**该 PR；**不重复唤醒**已失败/已取消的 Agent；冷却结束后再按剩余并发补位，禁止并发重试风暴。
  - 单 PR 失败隔离：单个 PR 失败只影响自身状态（`failed` + 可读错误），批次继续；批次状态聚合各 PR 状态（`queued/running/cooldown/completed/failed/cancelled/partial`），不得把含失败 PR 的批次聚合为全部通过。
  - 取消：可按单个 PR 取消（收敛该 PR 为 `cancelled`，不影响其他 PR），或整批取消（停止调度、传播取消、排队项 `cancelled`）。
  - **不自动合并**任何 PR；合并仍由用户在各 PR 内二次确认。
- **失败/降级**：开启但并发受限/调度不可用时，顺序执行或回退单 PR 单 Agent；单个 PR 429 冷却失败不阻塞整批；批次结果只做汇总展示，不伪造单 PR 结论。
- **安全红线**：不自动合并、不 force push、不越过各 PR 既有 `headSha` 校验；不重复启动同一 PR 任务；不在不同 PR 间共享工作树。
- **验收引用**：§10 验收项 50（多 PR 外层并行）、51（并发护栏与 429）、58（安全/持久化/取消）；测试第 51 节 `TC-PAR-BATCH-01~06`；数据契约 §7.7 `parallelBatch`；交互 §8.11（`par-batch`）；设计文档 `docs/审查并行化方案设计.md`。

### FR-28 单 PR 只读审查分片（v3.10.0，控制面/API/UI 已实现；真实执行器待接线）

- **目标**：对改动规模较大的单个 PR，把只读审查拆分给多个子 Agent 并行，再确定性聚合成一份可追溯的审查结论；小改动不启用，避免无收益的编队开销。
- **触发/入口与默认关闭**：仅当 `parallel.enabled=true` 且 `parallel.reviewShards=true` 时启用，默认关闭；单 Agent 完整审查始终保留为默认与回退路径。
- **功能点**：
  - **启用阈值**：改动文件数 **≥12** 或 diff **≥40,000 字节** 才启用分片；否则走单 Agent 完整审查。
  - **快照冻结**：开始即冻结 `baseSha`、`headSha`、`diffHash`；分片与聚合均以该快照为准。
  - **拆片**：按文件拆分；大文件按 hunk 拆分并保留**绝对行号**（hunk 行号映射回文件真实行号，便于定位与去重）。
  - **并发**：每 worker 默认最多 **4** 片、硬上限 **8**；子 Agent 不得再派生；分片只读，不写任何文件、不提交、不推送。
  - **完整性与聚合**：全部完成且快照一致才聚合；输出 `parallelReview`（`shards[]`、`aggregate`、`snapshot`）。去重指纹 `dedupeKey = 'sha256:' + sha256Hex(normalizePath(file) + '\n' + line + '\n' + normalizeTitle(title))` 确定性生成（同一 finding 无论来自哪个分片都得到同一指纹，**严重级不参与指纹**），命中时 `severityMax` 取**最高严重级**并保留全部**来源**（分片 id），排序 `severityRank desc → path → line → dedupeKey`；聚合结论按既有严重级规则推导。
  - **重试**：同一分片自动重试 **≤1 次**；之后提供「重试失败分片」或「回退单 Agent 完整审查」。
  - **漂移重启**：运行中 `baseSha/headSha/diffHash` 任一变化即判定漂移（`error.code='PARALLEL_SNAPSHOT_DRIFT'`），立即丢弃在途/旧结果，旧任务收敛为 `failed`/`cancelled`（记录 `error.code` 与原因）或按新快照以新 `reviewId` 重启，不混用旧结果。
  - **取消**：取消后 `status: 'cancelled'`，**不产出结论**、不进入修复。
- **失败/降级**：任一分片未完成、重试耗尽或聚合校验失败 → `parallelReview.status` 为 `partial` 或 `failed`，`aggregate.complete=false`；此时**不判 `clean`**、不自动修复、不自动合并，UI 与评论显式标注「部分结果 / 审查未完成」。可重试失败分片或回退单 Agent 完整审查（回退后以单 Agent 结果为准，不能与部分分片结果混用）。
- **安全红线**：分片只读不写文件；不把不完整结果判为通过；不用旧快照结果拼新快照；不因分片绕过既有越界/`.git`/符号链接防护（分片阶段本就不写）。
- **验收引用**：§10 验收项 52（分片与不完整不通过）、53（聚合去重与降级回退）、57（并行 UI/原型）、58（安全/持久化/取消）；测试第 52 节 `TC-PAR-READ-01~08`；数据契约 §7.7 `parallelReview`；交互 §8.11（`par-review`、`par-review-degraded`）；设计文档 `docs/审查并行化方案设计.md`。

### FR-29 隔离并行修复与集中集成（v3.10.0，控制面/API/UI 已实现；真实执行器待接线）

- **目标**：同一 PR 的多个互不重叠文件的阻塞问题由多个子 Agent 在各自隔离副本并行修复，再由主流程集中集成、单次普通 push 和独立复审；保证不并发写同一文件/同一工作树，不弱化测试、推送与复审门禁。
- **触发/入口与默认关闭**：仅 PR 模式，仅当 `parallel.enabled=true` 且 `parallel.fixUnits=true` 时可用，默认关闭；本地工作区首版**不做**并行修复（列 P2）；只读（`readOnly`）或非 `open/still_open` 阻塞项不可发起。
- **功能点**：
  - **范围**：仅处理台账中 `open/still_open` 的阻塞项（`blocker/high`）；`advisory`、已解决项不进入并行修复。
  - **分组**：按 findings 的**独占文件路径**分组，同文件的 findings 归入同一 unit；unit 之间文件集合不相交，**禁止同文件并发写**。
  - **隔离副本**：每个 unit 使用独立 `worktree`/分支（独立目录与分支名，彼此隔离，也不写主工作树/PR 分支），由子 Agent 执行现有修复引擎（同一编辑/校验语义），不自行推送。
  - **并发**：默认最多 **4** worker、硬上限 **8**；子 Agent 不得再派生。
  - **集中集成**：所有 unit 完成后由主流程串行应用各 unit 改动到集成分支；冲突或应用失败**不自动解冲突**，保留现场并失败收口。
  - **集成门禁**：全部 unit 应用成功后运行**一次完整测试**；测试通过才生成**单一集成提交**（不采用部分 unit 的半成品提交）。
  - **推送**：push 前校验 `headSha`（远端未漂移）；每次推送窗口仅 1 次普通 push（不 force push、不改写历史、不自动合并 PR）；成功窗口内 `pushed===true` 时 `pushAttempts===1`；push 失败时 `parallelFix.status='push_failed'`、`integration.status='push_failed'`、`error.code='push_failed'`，保留本地集成提交与现场、`pushed:false`，不标 `resolved`、不发布「已修复」评论、不使用 force；用户显式重试前校验 `headSha`，未变则开启新推送窗口（`pushWindow+1`）普通 push 一次（`pushAttempts=1`）并续跑独立只读复审，漂移则拒推 `PARALLEL_SNAPSHOT_DRIFT`。
  - **独立复审**：推送后做**一轮独立只读复审**；只有复审未再报告的问题才标 `resolved`（记录复审轮次）；复审仍报告则保持未解决，不宣称已修复。
  - **预算**：一次并行修复整体计 **1 轮**修复；现有单任务 **10 轮**自动修复预算不变（不因 unit 数增加轮次）。
  - **取消**：取消后停止所有运行中 unit，**不推送**、不标 `resolved`，保留或清理现场并返回可读状态；不影响其他任务。
  - **单写者/目标锁**：同一 PR/任务同一时刻仅一个并行修复流程；与自动修复、手动定向修复、讨论修复互斥（重复请求 409）；每个文件路径同一时刻只归属一个 unit。
- **失败/降级**：任一 unit 失败、集成冲突/应用失败、集成测试失败 → 不提交、不推送、不标 `resolved`，保留现场；head 漂移或 push 失败 → 保留现场、不标 `resolved`，其中 push 失败按 `push_failed` 保留本地集成提交与现场（`pushed:false`、不发布「已修复」评论、不使用 force），显式重试先校验 `headSha`（未变在新推送窗口内普通 push 一次并续跑独立只读复审，漂移拒推 `PARALLEL_SNAPSHOT_DRIFT`）；用户可「仅重试失败单元」或「改为串行修复」；无法使用隔离 worktree/磁盘不足/并发受限或开关关闭时回退现有串行修复流程（`fallbackUsed=true` 并记录 `fallbackReason`）。
- **安全红线**：不写主工作树/PR 分支；不推送未集成的 unit 分支；不自动解冲突；不 force push；不自动合并；不突破并发硬上限 8；不重复唤醒失败 Agent；子 Agent 不派生下级 Agent。
- **验收引用**：§10 验收项 54（修复按文件组隔离/单写者）、55（集中集成门禁）、56（并行修复预算与复审语义）、57、58；测试第 53 节 `TC-PAR-FIX-01~10`；数据契约 §7.7 `parallelFix`；交互 §8.11（`par-fix`、`par-integrate`、`par-conflict`）；设计文档 `docs/审查并行化方案设计.md`。

## 10. 验收标准

1. **引擎**：`auto` 在有 Codex 时选 Codex 且不调用 DSH；模拟无 Codex 时自动使用当前会话模型并完整修复、提交、复审通过；`codex/dsh` 显式模式行为正确；缺少引擎/模型时错误可操作。
2. **状态闭环**：`clean / issues_found / awaiting_merge / max_rounds / blocked / cancelled / push_failed / merged / merged_local` 均被自动化测试覆盖。
3. **安全**：路径穿越、绝对越界、`.git`（大小写）、符号链接逃逸、重复/缺失 oldText、未确认合并、脏工作区、分支/HEAD 漂移全部被拒绝且无副作用。
4. **真实运行**：真实 Codex CLI 与真实 DSH 模型各完成一次端到端审查/修复/复审；真实 GUI 入口、非 Git 提示、面板状态、确认合并交互可见。
5. **代码审查页 PR 审查入口**：真实 DSH 代码审查页识别到 PR（包括 `owner/repo #N`）后自动展开抽屉并默认自动发起审查，无需二次点击；取消勾选「自动审查」后点击「开始审查」可手动发起；两种入口都保留，抽屉运行态/终态、收起重开、取消、审查历史与缓存恢复可见；同 head 不重复调用模型，同源 API 未认证请求被拒绝。
6. **交付物**：PRD、测试用例、原型、测试报告齐全；测试结果可由 `npm test` 复现；原型可由桌面/无头浏览器打开并完成关键交互。
7. **代码审查页 PR 自动开始（v1.8）**：在代码审查页识别 `owner/repo #N`/`owner/repo!N`/完整 URL 后默认自动调用 `auto`，无需二次点击；页面激活状态同时兼容 `activePanelId` 与侧栏选中态；手动按钮保留，取消自动开关可回到纯手动；新增 PR 识别单测与原型自动开始场景。
8. **PR 自动修复与评论（v1.4）**：开启自动修复时阻塞问题在隔离副本修复、提交、推送并复审通过，发布含修复轮次、问题清单和总结的审查说明；关闭自动修复仍发布只读审查说明；评论失败/未知不改变结论；修复轮次耗尽、推送失败、无有效改动、head 漂移均安全停止并记录正确终态与说明。
8. **对话隔离（v1.7）**：普通对话中不出现 `codex-review · [代码审查] ...` 工具结果；非 Git/仓库不可达提示只在审查面板显示。默认工具/命令未注册；配置 `exposeChatControls:true` 后才可按 FR-09 调用。
9. **PR 面板渲染隔离（v1.9 起，当前为内嵌面板）**：真实 DSH 代码审查页打开 GitHub/GitLab PR 详情后内嵌面板稳定出现，可打开「审查历史」并返回当前审查；渲染异常显示可读错误，不让 slot 静默移除面板，也不影响普通对话。
10. **Codex 运行时回退（v2.1）**：`auto` 模式在 Codex CLI 缺失、模型被账号拒绝、认证失败、额度耗尽（`usage limit` / 购买额度提示）或环境异常时自动切换到当前会话已选择的 DSH 模型；回退检测读取完整 stdout/stderr 与最近日志，不因截断错误信息漏判；显式 `engine:codex` 不切换，保留原始错误供用户处理。
11. **DSH 模型目录加载（v2.2）**：PR 抽屉从 `uiSession.current` 的 `StandardSourceBinding.props.sessionId` 读取会话 ID，DSH 模型下拉显示已加载模型而不是一直显示“读取模型目录中…”；显式选择的 DSH 模型通过审查配置持久化并用于下一次审查。
12. **内置 PR 卡片与选中 PR 作用域（v2.3–v2.7）**：代码审查页复用 Forge 自带 PR 列表，插件按规范化 URL 维护审查状态；点击卡片上的「Codex 审查」只把该 PR 设为当前审查目标，抽屉不再显示并行列表，切换不取消其他任务的既有运行状态；4 秒轮询刷新状态。
13. **完整 PR URL 去重（v2.4）**：`/pull/N`、`/pull/N/files`、`/pull/N/commits/<sha>`、带查询参数或尾斜杠的 GitHub 链接，以及 GitLab MR 的 `/-/merge_requests/N` 子页面，均归一到同一 PR；GitHub 通知/评论区复制的链接不会生成重复评审行或重复任务。
14. **审查模型下拉框主题一致（v2.5）**：审查引擎与 DSH 模型两个原生 `select` 控件及其 `option` 显式使用 `--dsw-alias-label-primary`、`--dsw-alias-bg-layer-2`、`--dsw-alias-border-l2`（带 `CanvasText`/`Canvas` 回退）；真实 DSH 深色主题下控件与展开列表文字可读，不再出现白底浅字或背景不跟随主题。
15. **评审列表位置纠偏（v2.6–v2.7）**：移除自动审查浮层内的「评审列表」与每项后台审查按钮；v2.6 曾试点独立侧栏，v2.7 根据用户反馈撤销该并列入口，改为在内置 PR 卡片注册动作，点击后通过 `codex-review:select-pr` 事件限定当前审查目标，满足“切到哪个 PR，就是哪个 PR 的审查操作，不会影响其他 PR”。
16. **PR 面板仅存在于代码审查 PR 详情页**：普通对话页不出现 PR 审查面板；只有 `[data-forge-review-detail]` 存在时才在当前 PR 详情的原生右栏 `<aside>` 内挂载 `#codex-review-dock-host`；离开页面即卸载展示但后台任务继续，返回对应 PR 后恢复。
17. **PR 面板内嵌原型对齐（v3.1–v3.3）**：打开代码审查页的 PR 详情，在原生合并/检查/评审卡片下方直接显示本插件面板，默认「代码审查 / 轮次与日志」双 Tab；卡片头部保留状态徽标与「用 Codex 审查」动作，点击只登记/选中 PR（不再打开独立右栏 tab）。从 PR #A 切到 #B（同平台或 GitHub↔GitLab 跨平台）面板立即按新 PR URL 重载、无旧状态残留；面板高度随原生右栏与视口自适应，颜色随 DSH 主题切换。旧浮窗默认不注册，仅 `localStorage.codex-review:legacyOverlay='1'` 回退。
18. **真实 DSH 运行时渲染稳定（v3.5.1）**：真实 DSH 中打开代码审查 PR 详情后，审查面板必须实际渲染，控制台无 `Cannot access '...' before initialization` 或 `slot entry crashed` 类错误；`blockStyle` 等渲染期依赖均在组件函数执行前初始化。`test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 防止回归；实机复验证据见测试报告 §10。
19. **手动定向修复入口与确认（v3.6.0，已实现）**：只有任务最近一次审查为 `clean` 且无待处理阻塞、`prCommentPending === false`、无运行中流程、check-fix 无活跃写入时才可发起；对任意报告过该问题、且当前仍为 `advisory` 的轮次问题行都显示「修复此建议」/「再次修复」按钮（按当前状态与是否已尝试手动修复决定），同一问题当前轮只显示一个按钮，`resolved`/阻塞问题不显示；确认对话框标题为「修复建议 #N」，正文为「仅修复这一条非阻塞建议：<标题>」，步骤为「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」，补充说明为「不会自动合并 PR，也不会改动其他未选中的建议。」，按钮为「取消」与「开始修复」（再次修复时为「再次修复」）；取消/Esc/点击遮罩不发起请求且不改变任何状态。
20. **只修选中建议、并发与最新 head（v3.6.0，已实现）**：确认后只针对选中的一条建议定向修复，不处理其他建议/阻塞问题，不改变 `autoFix`/只读配置语义，不自动开始其它建议的修复；同一任务同一时间仅一个修复流程（自动/修复问题（兼容继续）/手动/恢复）可运行，重复请求返回 409 或幂等拒绝且无并发写入、不新建任务；基于最新 `job.pr.headSha` 的隔离工作区执行，远端最新 head 与记录不一致时 409 拒绝并提示先「重新审查」，不改动状态或分支。
21. **成功闭环与复审判定（v3.6.0，已实现）**：手动修复期间问题为 `fixing`、任务为 `running`，`phase` 按 `preparing/fixing/testing/committing/pushing/reviewing` 推进；测试通过后按建议生成提交（如 `fix(codex-review): address suggestion #1 (round N)`）并普通推送 PR 源分支，成功后问题为 `pending_review` 且说明等待第 N 轮复审；只有基于新提交的下一轮复审未再报告才转为 `resolved` 且 `resolvedByRound` 为该轮；仍报告则回 `advisory`、显示已尝试手动修复并可再次发起；复审发现新阻塞按既有阻塞流程处理且不自动修复；全程不自动合并 PR。
22. **失败、取消、暂停与恢复（v3.6.0，已实现）**：模型无改动/报错、测试失败、提交失败、推送失败或取消均不阻塞合并，问题恢复/保持 `advisory`、任务回到 `clean` 并给出可读原因，可再次修复；其中测试失败不提交不推送，自动修复既有测试失败行为不变；推送失败保留本地提交，记录 `lastFixSha` 与 `reason`（如 `manual_push_failed`），不标已解决/不进入待复审，评论与 UI 显示本地 sha、尚未复审、推送失败并提供「重新推送」复用该提交（v3.6.11）；取消中止子进程、不推送、修复记录 `cancelled`，不取消整个审查历史；暂停/中断恢复保留台账与已推送检查点，未推送重跑该轮、已推送直接复审，仍为手动定向修复而非自动循环。
23. **评论、日志、兼容与质量门禁（v3.6.0，已实现）**：手动修复开始/完成/失败后 PR 评论（含已发布评论）同步更新并区分「自动修复」与「手动修复（仅建议 #N）」，展示手动修复卡/行、sha、测试结果、推送状态与复审结果；`clean` 且仍有建议时说明未处理建议保持非阻塞、可人工处理或手动修复；评论更新失败不回滚代码流程并记录 `commentStatus` 失败；日志事件、快照字段、问题编号与时间线同步且区分自动/手动，原始输出仅入技术详情并脱敏；旧快照问题 `lastFixMode` 缺省为 `null`（视为自动/未标记）、`manualFixAttempts:0`，旧 `finalizeLedger` 迁移与旧自动修复记录兼容；`npm test` 全绿且通过真实 DSH 渲染冒烟（强制门禁，含 `TC-ADV-20` 与 `TC-RENDER-01/02/03`），测试结论以实际执行证据为准。
24. **重新推送入口与 API（v3.6.1，已实现）**：当 `status === 'push_failed'` 且存在带本地 `commitSha` 的自动修复记录，或（v3.6.11）`status === 'clean'` 且最近一轮为 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有本地 `commitSha` 的检查点时，面板底部显示全宽主按钮「重新推送」（请求中「正在重新推送…」并禁用），次按钮「重新审查」「刷新状态」；重新推送运行中徽标显示「重新推送中」，底部为「暂停审查」「终止审查」「刷新状态」且不显示「重新推送」；`POST /codex-review/pr-api` 的 `retry-push` 在 `pr-api.js` 白名单中，合法请求返回进入 `running / pushing / retryingPush: true` 的快照，非法参数 400、不存在 404、状态不满足/并发/发布中 409，错误体为 `{ok:false,error:{code,message}}`。
25. **复用本地提交与普通推送（v3.6.1，已实现）**：隔离工作区 HEAD 等于记录的本地 `commitSha` 时直接复用该提交，不重跑模型修复、测试或重新提交；只使用普通 push（不使用 force）推送到 PR 源分支；远端仍等于记录的上次 head 时直接推送成功；推送失败/变基冲突不改变远端分支、不把问题标为已解决。
26. **远端新提交先变基再推送（v3.6.1，已实现）**：远端源分支已有新提交（非快进）时，先 `git fetch origin <branch>` 并把本地修复提交 `git rebase FETCH_HEAD` 到远端最新，成功后普通 push；推送成功后以实际提交更新 `job.pr.headSha`、修复记录 `commitSha` 与 `pushedFixCommits`，后续复审基于该新 head 的 diff 进行。
27. **变基冲突安全收口（v3.6.1，已实现）**：变基冲突时立即 `git rebase --abort`，本地修复提交恢复到变基前并保留，远端分支不被改写、不 push；任务回到 `push_failed`，修复记录保持 `status: 'push_failed'`、`pushed: false`、`pushError` 记录冲突原因，问题仍为未解决；面板显示可读失败提示与下一步建议，用户可再次「重新推送」或「重新审查」。
28. **成功续跑复审、台账与质量门禁（v3.6.1，已实现）**：推送成功后 `fixRecord.status = 'pushed'`、`pushed: true`、清除 `pushError` 与 `retryingPush`；`completeFix` 把此前因推送失败记为 `unresolved (reason: 'push_failed')` 的阻塞问题恢复为 `pending_review`，仅推送成功不标已解决；沿用同一 `jobId` 与轮次编号直接进入当轮复审（不重复修复已推送提交），复审无阻塞按既有成功路径收口，仍有阻塞且自动修复开启、轮次未用尽则继续下一轮；手动定向修复按 FR-15 仅做一轮定向复审、不进入自动修复循环，冲突仍保持 `clean` 与 `advisory` 检查点可再试；日志含重新推送关键事件且原始输出仅入技术详情；`npm test` 全绿且通过真实 DSH 渲染冒烟（含 `TC-RP-01~12`、`TC-MANUAL-RETRY-01~03`、`TC-RENDER-01/02/03`），测试结论以实际执行证据为准。
29. **本地审查仓库按会话解析（v3.6.2，已实现）**：对话顶部审查面板优先审查当前会话目录的未提交改动，不读取旧版全局 `codex-review:repoPath`；已保存路径失效时回退到当前会话目录，仓库路径按会话隔离。远端 GitHub/GitLab 等链接不作为本地仓库路径，返回可读提示；当前会话目录不是 Git 仓库但恰好包含一个嵌套本地仓库时自动解析，多个子仓库不猜测并提示明确选择。尚无审查记录时点击「刷新」保持正常空态，不把成功的 `snapshot:null` 误报为读取失败。自动化与真实 DSH 冒烟结果见 [测试报告 §23](./TEST_REPORT.md)。
30. **Codex 大提示词经 stdin 传递（v3.6.4，已实现）**：检查失败自动修复（含「重新分析」与后续修复轮）调用 Codex 时，包含完整失败日志/上下文的提示词不得放入命令行参数；PR 审查、自动修复、手动定向修复与检查修复的所有 Codex 提示词均经 stdin 传递，`runCodex` 默认使用 `prompt` 作为 stdin 内容，显式 `stdinPrompt` 优先。Windows 下约 4 万字符的日志/提示词必须能正常启动假 `codex.exe` 并返回结构化分析，不出现 `spawn ENAMETOOLONG`，不因参数过长误判为模型/分析失败。自动化与真实 DSH 冒烟结果见 [测试报告 §24](./TEST_REPORT.md)。
31. **真实 DSH 会话目录解析（v3.6.5，已实现）**：对话顶部「代码审查」在真实 DSH 中从 session 作用域标准 slot 解析当前会话目录，不再因读取未注入字段而把 Host `process.cwd()`（DSH 配置目录）当仓库、误报「当前目录不是 Git 仓库或无法访问」。三个标准 hooks（`useProjection/useSessions/useWorkspaces`）稳定、无条件调用，缺失时用无状态回退；取值优先级 `workingDirectory` → session `cwd` → workspace `path` → 旧 `sessionCwd`/header `cwd`；该值作为未保存仓库路径时的默认值传给面板与 `state/start` 请求。自动化 4 项回归与真实隔离 DSH 冒烟（`state` 请求 `repoPath` 等于会话目录、`ok:true,snapshot:null`、零控制台异常）见 [测试报告 §25](./TEST_REPORT.md)。
32. **检查失败「证据不足」继续检查并尝试修复（v3.6.6，已实现）**：失败分析返回 `insufficient_evidence` 时不再直接停止；服务端从日志证据中提取候选文件（如 `src/math.js:2:10`），修复上下文读取候选文件；未识别到文件时检查修复回退到 PR diff。Codex 修复轮使用允许检查仓库、运行本地检查与最小源码改动的专用提示（仍不得自行提交/推送）；DSH 引擎按同一规则尝试修复。只有 `non_code` 故障直接阻断；修复后仍须通过改动检测、提交/推送与新 head 检查门禁。面板检查修复文案同步说明「先定位、再检查仓库并尝试修复」。自动化新增有证据路径与无路径回退 PR diff 两项回归，非代码故障仍阻断；全量 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常，详见 [测试报告 §26](./TEST_REPORT.md)。
33. **审查面板默认显示当前会话工作区目录（v3.6.7，已实现）**：对话顶部审查面板打开时，「仓库路径」输入框必须直接显示当前会话工作区目录，占位文案为「默认使用当前会话工作区，可填写其他本地 Git 仓库目录」，输入框带 `aria-label="仓库路径"`。无显式覆盖时传给后端 `state/start` 的 `repoPath` 必须为空；清空输入、填写与当前工作区相同路径或失效覆盖被清除后，都恢复为无覆盖并继续显示当前会话工作区。只有显式填写其他本地仓库并点击「切换」才按会话保存覆盖，远端链接仍被拒绝。会话目录晚于挂载解析时输入框自动同步；自动化 5 项新断言与真实隔离 DSH 本地面板、PR dock 冒烟均通过，详见 [测试报告 §30](./TEST_REPORT.md)。
34. **Codex 模型目录下拉（v3.6.8，方案确认；文档、原型与测试用例已同步，生产实现待开发）**：本地浮层与 PR 抽屉的 Codex 模型均为单一原生下拉，选项为「跟随 CLI 默认（不传 `-m`，目录就绪显示实际默认名与 slug）/真实 CLI 目录模型（传 `-m <slug>`）/自定义模型 ID…」；目录按 slug 去重并过滤隐藏型号；加载中禁用、失败回退缓存并标注时间、完全不可用时不编造默认且保留已保存选择；自定义空值/含空白不可保存；两处共享同一配置、一端保存两端一致；显式 `engine:dsh` 时禁用下拉但保留值。原型 `docs/原型.html?proto=main`（历史名称 `docs/prototype.html` v2.8.0，旧文件已清理）与 `test/prototype.test.mjs` 真实浏览器 4 项新用例覆盖上述场景（15 项全通过），截图见 `docs/assets/`。本验收项在对应生产代码交付后需以真实 DSH 渲染冒烟复核，不以原型/单测替代。
35. **本地审查三分区工作台（v3.6.9 历史方案；已由 v3.9.1 共享 DockPanel 本地模式收敛）**：本项原三 Tab/旧本地工作台描述不再作为当前验收目标，实际形态与验收以验收项 49 与 §5.12/FR-26 为准；历史原型已合并至 [`docs/原型.html`](./原型.html)，旧 `docs/prototype.html` 已清理，仅保留历史名称（路径笔误已在 FR-17 更正）。
36. **Codex 修复失败自动回退 DSH 模型（v3.6.12，已实现）**：`engine=auto` 自动修复中，Codex 修复超时/异常退出/子进程或结果解析失败，或正常退出但没有有效文件改动时，系统自动切换当前会话 DSH 模型在同一任务同一轮重试当前修复步骤，不重新审查、不追加轮次预算、不新建任务；回退只尝试一次，DSH 也失败时错误明确包含 Codex 与 DSH 两段原因并进入 `blocked`（随后可「重试修复」），修复记录写入实际生效引擎，时间线可见回退原因。显式 `engine=codex`、只读、取消/暂停/终止及无可用 DSH provider/model 时不回退。自动化覆盖真实 Git 的 PR 修复回退闭环与本地自动修复无改动回退，完整 `npm test` 退出 0，并以真实隔离 DSH 渲染冒烟复核面板状态与时间线，详见 [测试报告 §36](./TEST_REPORT.md)。

37. **修复模型设置下拉样式与选项（v3.6.13，已实现）**：审查引擎、DSH 模型、Codex 模型三个原生 `select`/`option`/`optgroup` 使用不透明主题背景与前景，`nativeSelectColorScheme(ctx)` 从 DSH 主题推导 `light/dark` 且失败回退，三个 `ModelSettings` 调用点均传 `ctx`；生产 DSH 模型保持单一合并 `provider/model` 下拉（按 `providerLabel` 分组 `optgroup`），不出现两个自由文本框，旧值不在目录时保留 `disabled` 只读项与 Chip 原值，目录状态文案区分加载中/空/失败且不编造型号；Codex 模型为原生 `select`（空值跟随 CLI 默认/已保存值/自定义模型 ID），仅自定义时显示输入框、空值或含空白禁用保存并 `role=alert` 提示，变更走 `props.onChange`、仅保存按钮写配置。原型同步暗色不透明下拉与级联示意并显式标注与生产单一合并的差异；`review-config.test.mjs` 7 项、`prototype.test.mjs` 真实 Chromium 21/21、TDZ 静态门禁与 `node --check client.js` 通过，真实隔离 DSH 冒烟断言三个原生 select 计算背景/前景一致且不透明、无 DSH provider/model 自由文本输入、Codex 自定义输入默认收起、引擎切换后面板仍挂载、零 `console.error`；无模型目录服务时 DSH 下拉在 DSH-only 引擎保持 disabled 并显示「目录为空或暂不可用」为正确降级。统一原型 `?proto=ci` 测试引导与生成器已同步修复，全量 `npm test` 退出码 0、无 `not ok`，详见 [测试报告 §37](./TEST_REPORT.md)。

38. **一键修复全部非阻塞建议（v3.6.15，已实现）**：`clean` 且最新一轮有 ≥2 条可修复 `advisory` 建议（无阻塞、无运行中流程、无未推送检查点、非只读）时底部显示「修复全部建议（N 条）」；确认框列出全部编号与标题，确认后调用 `POST /codex-review/pr-api` 的 `fix-all-advisories`（客户端提交 `jobId` 与 `issueIds`），一次请求、一次模型调用、一个提交、一次普通推送与一轮定向复审，不自动修复阻塞问题、不自动合并 PR、不进入自动修复循环；服务端校验全部 `issueIds` 属于最新一轮仍报告的 `advisory`，状态/并发/head 变化返回 409，旧快照缺少批量信息不影响单条修复。失败/取消/推送失败沿用 FR-15/FR-16 的 `advisory` 收口与「重新推送」恢复。自动化与真实 DSH 渲染冒烟结果见 [测试报告 §45](./TEST_REPORT.md)。

39. **生产对齐原型交互语义（v3.6.16，已实现）**：PR 详情右栏面板第二个 Tab 显示为「轮次与日志」（内部 key 仍为 `logs`，不改变数据结构、API、会话隔离与模型设置入口）；检查修复卡片与开始/暂停/继续/终止操作位于「轮次与日志」分区顶部，与检查修复事件流同区；「代码审查」分区不再显示检查修复卡片。切换两个 Tab、展开模型设置、切换审查日志排序/技术输出均不改变任务状态，不触发真实模型或写入。生产改动必须以 `test/dock-panel.test.mjs` 的文案/结构回归、TDZ 静态门禁、完整 `npm test` 与真实 DSH PR 详情冒烟（控制台零异常、面板未静默移除）复核，证据写入 [测试报告 §46](./TEST_REPORT.md)。

 40. **「修复问题」请求反馈横幅（v3.7.1，已实现）**：点击「修复问题」后无论当前处于哪个 Tab，面板顶部共享横幅立即显示请求中、失败或成功反馈；失败来自 `prApi` 抛出的服务端可读错误并以 `role=alert` 呈现，成功以 `role=status` 提示请求已提交并可切到「轮次与日志」查看进度。横幅位于 tablist 与分区之间，两个 Tab 均可见；错误不再只写入日志分区。自动化以 `test/dock-panel.test.mjs` 的共享横幅回归覆盖，真实 DSH 冒烟须停在「代码审查」Tab 验证错误与成功提示均可见且控制台零异常，证据写入 [测试报告 §48](./TEST_REPORT.md)。
41. **面板冲突感知与更新分支（v3.8.0，方案A；已实现并通过门禁；v3.8.6 收紧可见条件）**：`mergeability` 为 `conflicting` 或 `branchUpdates` 非空且非 `running`、非 `readOnly` 时显示冲突横幅；**「更新分支」按钮仅在 `branchUpdates` 非空时显示**，仅 `conflicting` 且 `branchUpdates: []` 时横幅引导人工解决冲突并提供「打开 PR 页面」外链、不显示按钮，旧快照无字段或只读时不显示；点击后经二次确认（仅选择 `branchUpdates` 支持的 `merge`/`rebase`）复用 `ctx.forge.updateBranch(ref, {method, headSha})`，以 `headSha` 校验快照新鲜度；`stale`/head 漂移提示刷新，Forge 自动合并失败（真冲突）提示人工解决，成功后引导「重新审查」；不自动解冲突内容、不 force push、不自动合并 PR，自动修复 10 轮预算与 v3.7.0「修复问题」语义不变。用例 `TC-BRANCH-01~06`（第 38 节）与 `TC-BRANCH-FIX-01~05`（第 43 节）、原型冲突态场景已同步；已按 §17 完成 `npm test` 与真实 DSH 渲染冒烟，结果见 [测试报告 §49](./TEST_REPORT.md) 与 [§54](./TEST_REPORT.md)（已通过），不以原型/单测替代；人工解冲突后点「刷新状态」须更新 `mergeability`/`branchUpdates` 并收起过期横幅（v3.8.6 补强，用例 `TC-BRANCH-FIX-06`）。
42. **建议目标文件不存在时自动过期并禁止定向修复（v3.8.3，已实现）**：台账新增 `stale`（「⚠ 已过期」）状态与 `staleReason:'file_missing'`、说明「建议目标文件不存在 · 已过期，请重新审查」；`markStaleIssuesByExistingFiles` 仅把有 `file` 且目标不在现存文件集合中的 `advisory` 标过期，不改阻塞项与无 `file` 建议；`reconcileStaleAdvisories` 仅对 PR、非 `running`、有 `workspaceDir` 且目录可读的任务按 `resolveRepoFile` + `fs.stat().isFile()` 核对并在变化时保存，只读/无 `workspaceDir`/读取失败不误标、不改变既有行为；`startManualAdvisoryFix`（单条 `fix-advisory` 与批量 `fix-all-advisories`）先重算再拒绝 `stale` 与逐项不存在的文件，给出「建议 #N 的目标文件不存在，已标记为过期并禁止定向修复；请点击『重新审查』刷新台账。」；面板显示「⚠ 已过期」徽章、琥珀色过期说明、顶部「已过期 N」Chip 与 `data-codex-review-issue-stale`，不显示定向修复按钮、保留底部标准按钮，点击「重新审查」刷新台账；用例 `TC-EXPIRE-01~06`（第 41 节）与真实隔离 DSH 冒烟均通过，证据见 [测试报告 §52](./TEST_REPORT.md)。
43. **修复模型确认无需修改时正常收口（v3.8.4，已实现并通过全量单元测试与真实 DSH 渲染冒烟）**：`DSH_FIX_SYSTEM_PROMPT` 区分「真实缺陷但无法安全修复」（空 `edits` 不带 `noFixNeeded`，继续报错）与「当前文件已解决/确认误报」（空 `edits` + `noFixNeeded:true` + `resolvedFindings` + 证据摘要）；`runDshFix` 识别 `noFixNeeded:true` 不抛错，Codex 回退 `resumingPartialWork` + `existingFixComplete:true` 仍走指纹/提交流程避免丢部分改动；`runPrJob` 在 `noFixNeededResult` 跳过指纹与 Codex 回退检查，按证据把确认的问题收口为 `resolved`（`lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`），修复卡与审查卡显示「已确认无需修改：<证据摘要>」，审查记录摘要显示「其中 N 项经模型确认无需修改」；全部确认时 `client.js` 对 `fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签，`fixRecord.status='no_fix_needed'`、`pushed=false`、`job.status='clean'`、`error=null`，不推送、不追加复审、无红色错误横幅、不显示「修复问题」按钮，正常发布审查说明；仅部分确认时其余问题回到 `open` 并收口 `blocked` 且给出明确提示；`check-fix-service.js` 检查失败修复流程保持原行为。用例 `TC-NOFIX-01~05`（第 42 节）与 `test/no-fix-needed.test.mjs` 覆盖，`npm test` 全量退出码 0，真实 DSH 渲染冒烟零控制台异常，证据见 [测试报告 §53](./TEST_REPORT.md)。**v3.8.4 补强（2026-12-23 20:47）**：新增 `summaryConfirmsNoFixNeeded(summary)` 证据兜底以覆盖「summary 明确 stale/no edit needed 却漏写 `noFixNeeded:true`」；提示词硬性要求同时给出 `"noFixNeeded": true` 与 `"resolvedFindings"`；空 `edits` 判定兼容 `'true'` 字符串与非回退场景的非空 `resolvedFindings`，`nos` 仍仅来自显式 `resolvedFindings`；**普通空 `edits` 或摘要仍为真实缺陷无法安全修复（含「still a real defect, but no safe fix can be proposed」「无法安全修复」「需要人工/手动修复」等相反表述）仍报错，Codex 回退 `resumingPartialWork` 只认显式 `noFixNeeded`**；新增 `TC-NOFIX-06`（第 42 节）与反例用例，补强后主 agent 报告 `npm test` 全量退出码 0（job `pwsh-2a16a160d4004122`，20:54），证据见 [测试报告 §53.4](./TEST_REPORT.md)。
44. **面板内本地解决分支冲突（v3.8.7）**：真内容冲突（`mergeability='conflicting'` 且 `branchUpdates` 为空）且非 `running`、非 `readOnly` 时，冲突横幅上方显示「解决冲突」按钮，横幅文案只保留「⚠ 与 main 有冲突」；点击弹二次确认「本地合并 base 并普通推送，完成后自动复审。」，确认后按钮禁用「解决冲突中…」且横幅为蓝色进度态「正在解决冲突」。服务端 `resolve-conflict` 在隔离副本中按 `headSha` 校验、`git merge --no-commit --no-ff`、精确替换模型给出的冲突区块（≤20 文件 / ≤90,000 字符 / 拒绝二进制）、校验无残留冲突标记、普通 `push` 并同步 `job.pr.headSha` 后自动一轮复审；不 force push、不改写历史、不自动合并 PR、不消耗自动修复 10 轮预算。失败/超限/远端漂移不改写远端、保留重试入口；只读或运行中禁用。用例 `TC-RESOLVE-CONFLICT-01~06`（第 44 节）与真实 DSH 渲染冒烟（控制台零异常、面板挂载可见）复核，证据见 [测试报告](./TEST_REPORT.md)。
45. **DSH 修复模型支持删除已提交文件与新建文件（v3.8.8，已实现）**：`DSH_FIX_SYSTEM_PROMPT` 与 `runDshFix` 支持 `{"file","delete":true}` 删除已提交文件、`{"file","create":true,"newText":"..."}` 新建文件（兼容 `action`/`operation` 别名），并提示删除数据文件时同步新增/追加 `.gitignore`；`collectFixContext` 标注二进制文件、`.gitignore` 现状与 `FILES AVAILABLE FOR DELETION` 清单（≤80 个二进制候选）；`applyModelEdits` 编辑上限 40 → 120，删除/新建复用 `resolveRepoFile`/`resolveRepoCreateTarget` 仓库边界与 `.git` 保护，冲突跳过并记录原因，按「先删除、后文本写入、后新建」落盘。用例 `TC-FIX-FILE-OPS-01~05`（第 45 节）与 `test/fix-delete-files.test.mjs` 覆盖，全量 `npm test` 退出码 0，真实 DSH 渲染冒烟零异常，证据见 [测试报告 §64](./TEST_REPORT.md)。

46. **PR 未解决讨论修复闭环（v3.8.10，已实现）**：读取分页未解决讨论并展示全部条目，过时线程原行号回退；默认未选，支持只修所选与全部修复；修复前校验审查结论/模式/DSH 模型、已审查 head、所选线程与互斥写锁；隔离修复后测试失败不提交不推送，成功则提交、普通推送并独立只读复审；只有显式确认的线程回复含 SHA 并标记解决，未确认保留，GitHub 失败为 `partial` 且重试不重复模型/推送/回复；API 校验与状态持久化正确，专项测试、全量 `npm test`、真实 DSH 面板交互与控制台零异常均通过。
47. **PR 讨论修复分类持续状态（v3.8.11；v3.10.3 修订）**：按「修复前 / 修复中 / 修复后」三类展示且每类只出现对应分组；准备副本、修复模型、独立复审与回复每步持久化 `threadStatus`/`detail` 并 1.5s 自动同步，每条讨论行内持续显示当前动作、已解决结果或未解决理由；运行中禁用勾选与修复按钮，「读取未解决讨论」只重新拉取最新列表；不自动合并、不强制解决未确认项、不重复回复；专项测试与真实 DSH 交互/控制台零异常通过。（v3.10.2 修订：以上「读取未解决讨论只重新拉取/运行中才轮询」为 v3.8.11 旧实现口径；进入/重进/刷新自动恢复、默认分类与手动优先级、零写请求白名单由验收项 59 扩展覆盖；v3.10.3 进一步修订：手动 `during` 在 `running→done/partial/failed` 自动复位归「修复后」，显式 `before/after` 保留，终态后手动查看过程不被轮询覆盖，终态末步「完成」`done ✓`，点击「读取未解决讨论」请求前立即跳「修复前」且失败停留，过期响应隔离保留；历史描述保留可追溯，新验收见验收项 60）
48. **普通对话「代码审查」本地工作区弹层（v3.9.0 收敛；v3.9.1 共享复用）**：普通对话顶部「代码审查」仅打开 `CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`），无 PR 模式切换与 PR 链接输入；v3.9.1 起弹层内嵌共享 `CodexReviewDockPanel` 的 `mode:'local'`（`data-codex-review-mode=local`），呈现「代码审查 / 轮次与日志」双 Tab、模型设置入口、状态徽标/步骤条/轮次与问题日志区、仓库路径行及本地起停/刷新/两步合并；PR-only 卡片与动作不渲染不调用，本地首开不自动 start，仅 running 时 1500ms 轮询本地 `reviewState`。沿用会话 cwd 解析与按会话仓库路径隔离；代码审查页右栏 PR dock 正常挂载。自动化结果与真实 DSH 双入口冒烟须分别记录；v3.9.0 的 §70 报告仅作为旧实现历史证据，不替代 v3.9.1 冒烟。
49. **本地对话审查窗口复用共享 DockPanel（v3.9.1，自动化已通过；真实 DSH 冒烟待验收）**：`createPrOverlay` 解构 `DockPanel` 后 `createTrigger(Panel, DockPanel)` 传入并内嵌 `DockPanel({mode:'local',sessionId,sessionCwd,embedded:true})`；本地数据只走同源 `/codex-review/api`，PR-only 能力不调用 `prApi`；仓库路径输入+切换、per-session key、过期响应丢弃、开始/重新审查 payload（engine/model/maxRounds/modelSelection/autoFix 有值时）、取消、刷新、`awaiting_merge` 两步确认合并（`confirmed:true`）与暂不合并保留；本地派生 `reviewRounds/fixRounds` 且 `null` 安全、日志回退旧格式；`embedded` 透明背景且无双 backdrop。`test/local-review-window.test.mjs` 与更新后的 `dock-panel`/`session-cwd` 断言通过，`npm test` 退出码 0（由实现任务报告）；真实 DSH 双入口渲染与只读交互冒烟、控制台零异常须按 §17 执行并记录到测试报告新章节，不得以单测/原型替代。
50. **多 PR 外层并行（v3.10.0：控制面/API/UI 与受控自动化已验证；真实子 Agent/宿主待验证）**：显式开启后多个 PR 各自对应独立任务，通过现有 PR 审查 API 推进；单 PR 失败只影响该 PR 自身并在批次聚合中如实体现，不把含失败的批次标为全部通过；可按单 PR 或整批取消并各自收敛；批次不自动合并任何 PR。**受控验证**：`par-batch.test.mjs`（失败隔离、单/整批取消、幂等、409、恢复）；**待验证**：真实 DSH subagent/模型执行、真实宿主并发与真实 PR API 联动。
51. **并发护栏与 429（v3.10.0：控制面/API/UI 与受控自动化已验证；真实宿主 429 待验证）**：并发默认 4、硬上限 8（不超过 DSH 并发上限），超限排队；429 命中后进入冷却、降低并发并顺序重试，不重复唤醒已失败 Agent；并发上限/硬上限在配置与数据契约中可验证且被拒绝突破；子 Agent 不派生下一级。**受控验证**：`parallel-core.test.mjs`、`par-batch.test.mjs`（默认 4/显式 5/>8 `PARALLEL_LIMIT_EXCEEDED`、429 冷却释放槽位/单一重试通道/耗尽 `PARALLEL_RATE_LIMITED`）；**待验证**：真实宿主 429 限流下的并发与 429 恢复校准。
52. **分片与不完整不通过（v3.10.0：控制面/API/UI 与受控自动化已验证；真实分片模型执行待验证）**：仅当改动文件 ≥12 或 diff ≥40,000 字节启用分片，否则单 Agent；冻结 `baseSha/headSha/diffHash`；文件与大文件 hunk 绝对行号拆片；每 worker 默认最多 4 片、硬上限 8；分片只读不写文件；任一分片未完成/失败/取消/快照漂移或聚合校验失败时结果为 `partial/failed`、`aggregate.complete=false`，不得产出 `clean`、不得自动修复/合并；取消无结论。**受控验证**：`parallel-core.test.mjs`、`par-read.test.mjs`（门槛、planShards 覆盖、不完整 `PARALLEL_SHARD_INCOMPLETE` 且绝不 clean、取消与漂移）；**待验证**：真实分片 worker 只读模型调用与真实宿主快照漂移。
53. **聚合去重与降级回退（v3.10.0：控制面/API/UI 与受控自动化已验证；真实单 Agent 回退执行待验证）**：全部完成且快照一致才聚合；去重指纹 `dedupeKey = 'sha256:' + sha256Hex(normalizePath(file) + '\n' + line + '\n' + normalizeTitle(title))` 确定性生成（同一 finding 跨分片同指纹，**严重级不参与指纹**），`severityMax` 取最高严重级并保留全部来源（`sources[]`），排序 `severityRank desc → path → line → dedupeKey`；同片自动重试 ≤1 次，之后可重试失败分片或回退单 Agent 完整审查（`fallbackUsed=true` 并记录 `fallbackReason`），回退后不混用旧分片结果；漂移（`error.code='PARALLEL_SNAPSHOT_DRIFT'`）立即丢弃在途/旧结果，旧任务收敛为 `failed`/`cancelled` 或按新快照以新 `reviewId` 重启；UI 文案展示部分结果/未完成，不写成通过。**受控验证**：`parallel-core.test.mjs`、`par-read.test.mjs`（dedupeKey/最高严重级/sources/排序、429 与 retries、fallbackUsed/fallbackReason、回退失败不完整）；**待验证**：真实浏览器 UI 文案与真实单 Agent 模型回退。
54. **修复按文件组隔离与单写者（v3.10.0：控制面/API/UI 与受控自动化已验证；真实 git worktree 待接线/待验证）**：仅 PR 模式、仅 `open/still_open` 阻塞项；同文件 findings 同一 unit、unit 文件集合互不相交；每 unit 独立 worktree/branch，不写主工作树/PR 分支、不推送；默认最多 4 worker、硬上限 8；同一 PR/任务单写者与目标锁互斥，重复请求 409，同文件不并发写。**受控验证**：`parallel-core.test.mjs`、`par-fix.test.mjs`（阻塞项过滤、独占分组、独立 worktreePath/branch、PR 目标锁 409、越界 `PARALLEL_CONFLICT`）；**待验证**：真实 git worktree 创建、真实主工作树/PR 分支零写入与真实子 Agent 并发写隔离。
55. **集中集成门禁（v3.10.0：控制面/API/UI 与受控自动化已验证；真实 git 集成/完整测试/push 待接线/待验证）**：所有 unit 完成后串行应用；冲突/应用失败/集成测试失败不提交、不推送、不标 `resolved`，保留现场，不自动解冲突；全通过后一次完整测试通过才生成单一集成提交；push 前校验 `headSha`，每次推送窗口仅 1 次普通 push，不 force push、不自动合并；push 失败时 `parallelFix.status='push_failed'`、`integration.status='push_failed'`、`error.code='push_failed'`，保留本地集成提交与现场（`pushed:false`、不标 `resolved`、不发布已修复评论），用户显式重试前校验 `headSha`，未变则在新推送窗口内普通 push 一次（`pushWindow+1`、`pushAttempts=1`）并续跑独立只读复审，漂移则拒推 `PARALLEL_SNAPSHOT_DRIFT`。**受控验证**：`par-fix.test.mjs`（冲突/测试失败门禁、单一提交/普通 push 一次/pushWindow=1、push_failed 新窗口=2、漂移拒推）；**待验证**：真实 `integrationEngine.applyUnits`/`runTests`/`commit`/`push` 与真实远端 head 校验。
56. **并行修复预算与复审语义（v3.10.0：控制面/API/UI 与受控自动化已验证；真实独立复审模型待验证）**：一次并行修复整体计 1 轮修复，现有 10 轮预算不变；推送后仅做一轮独立只读复审，只有复审未再报告的问题才标 `resolved`；取消不推送、不标 `resolved`；失败可仅重试失败单元或改为串行修复。**受控验证**：`par-fix.test.mjs`（`roundsUsed=1`、`maxRoundsBudget=10`、仅复审未再报告才 `resolved`、advisory 不变、取消不推送、恢复不重推）；**待验证**：真实独立复审执行者/上下文与真实模型判定。
57. **并行 UI 与原型六场景、旧场景不回归（v3.10.0：生产 opt-in Dock 区块与默认关闭门禁已实现；v3.10.0 UI 位置修正 2026-12-31 需求确认、代码调整与断言待 task-49 补齐；真实浏览器/359px/主题待验证）**：「并行编队」区常驻显示（2026-12-31 用户确认口径更新）：存在合法并行 run 数据（非空数组 `parallelFix:[]` 等不算）时展示对应 batch/review/fix/integration 运行视图，无并行 run 时展示「待启动 / 空闲」界面与 L1/L2 启动入口；**布局与滚动可验证要求（2026-12-31 用户确认修正）**：① 并行区块位于「代码审查」分区同一滚动容器 `[data-codex-review-scroll]` 内，DOM 顺序排在工作区/来源、步骤条、问题台账 `ledgerBlock`、PR 讨论修复 `discussionsBlock`、恢复提示 `[data-codex-review-resume-note]` 之后，为该滚动容器最后一个非 `null` 子节点，底部标准操作区（重新审查/刷新状态等）位于该滚动容器之外下方（并行区块在其上方）；② 与上方审查内容共用唯一滚动条上下拉动，并行区块外层无 `maxHeight`/`overflowY`/`flex:'none'`，无嵌套小窗口，顶部 tab 恒为 2 个（代码审查/轮次与日志），无第三「并行编队」tab；③ 滚动区下拉后点击并行受控动作及轮询刷新不重置 `scrollTop`（不跳回顶部），切换 PR/会话按既有逻辑处理；原型 `docs/原型.html?proto=rounds` 的 `par-batch`、`par-review`、`par-review-degraded`、`par-fix`、`par-integrate`、`par-conflict` 六场景可在 359px 窄栏与浅/深色下验证，文案不把 partial/未复审写成通过/已解决；旧场景与旧断言不回归；对应 `TC-PAR-UI-01~06`（新增 `TC-PAR-UI-06` 覆盖上述顺序/单滚动区/无嵌套小窗口/滚动位置保持）。**受控验证**：`dock-panel.test.mjs` 旧 UI/TDZ 门禁无回归、`parallel-api.test.mjs` 10 动作与错误映射（均为 v3.10.0 位置修正前既有结果）；`TC-PAR-UI-06` 对应的 `test/dock-panel.test.mjs` DOM 顺序与样式断言及 `client.js` 位置调整由 task-49 补齐，**当前不预写已通过**；**待验证**：位置修正后的自动化断言、真实浏览器 359px/浅深主题、六 `data-sc` 场景交互、上下拉动与点击并行动作后滚动保持及控制台零异常（`TC-PAR-UI-01~06` 真实浏览器项）。
58. **并行安全、持久化与取消（v3.10.0：控制面/API/UI 与受控自动化已验证；真实宿主持久化恢复待验证）**：并行状态持久化并在中断后可恢复；取消可传播并收敛到终态，不产生推送/合并/已解决副作用；不新增 codex-review 与星阵之间的 RPC/源码依赖、不直接调用星阵、不让子 Agent 再派生；失败/取消/漂移不伪造已解决；日志脱敏且技术输出默认折叠。**受控验证**：`par-batch.test.mjs`（recover 不重复执行已完成项）、`par-fix.test.mjs`（取消/恢复不自动重推）、`parallel-api.test.mjs`（脱敏/同源）、`package.test.mjs`（无跨插件依赖）；**待验证**：真实进程中断恢复、真实日志脱敏审查与真实宿主取消传播。上述 50–58 均为「控制面/API/UI 与受控自动化已验证、真实执行器与真实宿主/浏览器待验证」，**不宣称全项已通过**。

59. **PR 讨论修复自动恢复（v3.10.2 新增；v3.10.3 修订并已通过自动化与真实隔离 DSH 冒烟）**：① 首次挂载：PR 详情内首次进入「PR 讨论修复」即自动显示已持久化的讨论修复状态、逐线程结果与按状态推导的默认分类（`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前），无需先点「读取未解决讨论」；② 重进/刷新：离开 PR 详情后重进、切换审查 Tab 后返回、浏览器刷新及点击「刷新状态」后，状态与结果自动恢复，不退回空白或初始「修复前」；③ PR 切换隔离：快速切换 A→B→A 时只显示当前 PR 的快照，旧 PR 或过期响应不得覆盖新 PR 的状态/分类，切换时清空旧手动分类并重置 `discussionStatusRef`；④ 轮询推进：`status='running'` 时 1.5s 轮询 `state`（或 auto）顶层 `discussion`，修复中→修复后阶段推进与逐线程行内结果实时更新；显式 `before/after` 不被轮询覆盖，手动 `during` 的终态复位按验收项 60 执行；⑤ 空态与异常：未读取的 idle 快照 `threads=null` 不显示「当前没有可修复的未解决讨论」而显示「尚未读取」引导；旧后端缺顶层 `discussion`、请求失败或过期响应时保留旧态或显示可读错误，控制台零未捕获异常/`console.error`；⑥ 零写请求与白名单：自动恢复/自动同步只发起 `state`/`auto` 只读 `pr-api` 请求，不自动调用 `discussions`（非运行态会请求 GitHub 并写盘）或 `fix-discussions`，不产生模型调用、Git 提交/推送/写盘副作用；显式「读取未解决讨论」按钮保留为兜底，点击后在发请求前立即跳「修复前」（失败亦停留）；⑦ 验证证据：`npm test` 退出 0（80 `ok`、256 `PASS`）与真实隔离 DSH + Chromium 冒烟 67/67 PASS，见 [测试报告 §76](./TEST_REPORT.md) 与 §77。
60. **PR 讨论修复终态复位、末步完成态与读取跳转（v3.10.3 新增，已实现并通过自动化与真实隔离 DSH + Chromium 冒烟，见 [测试报告 §77](./TEST_REPORT.md)）**：① 手动 `during` 在 `running→done/partial/failed` 时由 `syncDiscussionState` 自动清除归「修复后」，且「修复后」显示「已回复并解决 / 保持未解决」两组结果；显式 `before`/`after` 在该转换中保留；② 终态后用户手动点「修复中」查看过程，后续终态轮询不得切走，再次启动修复（`running`）后又到终态应再次复位；PR 切换重置 `discussionStatusRef` 与手动分类；③ 终态且末步时最后一步「完成」为 `data-codex-review-discussion-step=done`、文本 `✓ 完成`，不再 `active`；运行中保持原 `active` 行为；④ 点击「读取未解决讨论」在 `await prApiData('discussions')` 前立即跳「修复前」（`data-codex-review-discussion-phase=before`），请求失败也停留「修复前」并显示可读错误；保留 `requestUrl`/`activePrUrlRef` 过期响应隔离；⑤ 组件内不得出现 `discussionCategoryGuardRef`/`prevDiscussionStatusRef`（14:04:05–14:04:33 编辑中间态错误，当前源码出现次数 0），TDZ 静态门禁与真实 DSH 控制台零异常；⑥ 计数以最终 GitHub 刷新为准，不把本地 `state.message` 当作 GitHub 已 resolve 证据，4/12 成功判定来源待查，不宣称查清该历史结论；对应 [测试用例集第 57 节](./TEST_CASES.md) `TC-V3103-01~09`。

## 11. 风险、假设与限制

| 风险/限制 | 影响 | 缓解 |
| --- | --- | --- |
| 模型误报/漏报 | 自动修复偏离预期 | 仅处理 blocker/high；最小改动；独立复审；最多 10 轮；用户确认合并 |
| DSH 修复只能精确文本替换 | 复杂重构无法自动完成 | oldText 唯一校验；失败中止；提示人工处理 |
| 大 diff/文件截断 | 审查覆盖不完整 | 明确截断提示；建议拆分提交/改动 |
| 工作区包含无关未提交改动 | 修复提交一并带上 | README 与 PRD 明示；建议启动前保持工作区聚焦 |
| Codex 存在但账号/模型/额度不可用 | 模型被拒或额度耗尽会导致审查失败 | `model` 默认留空；auto 模式读取完整输出并检测模型/环境/额度失败后自动回退 DSH；显式 `engine:codex` 保留明确错误 |
| DSH 无 Codex 沙箱隔离 | 提示注入/数据外发风险 | 路径/写前校验；模型仅返回编辑方案；合规评估 provider |
| 自动修复提交被后续修改 | 合并未审查代码 | `approvedHead` + 当前分支 + 干净工作区门禁 |
| PR 自动修复误推远端 | 影响协作者分支 | 隔离副本、headSha 校验、只处理阻塞问题、普通 push 不 force、不合并；用户可关闭自动修复 |
| 手动定向修复误改其他建议/代码或覆盖远端新提交 | 引入无关改动或覆盖协作者提交 | 仅针对选中 `issueId`、prompt 明确限定、隔离工作区、同一任务单写者互斥、`headSha` 校验、失败不推送、不自动合并；可人工复核提交 |
| 手动修复失败/推送失败被误显示为已解决 | 用户误以为问题已修复并合并 | 只有新提交复审未再报告才 `resolved`；失败/取消/推送失败保持 `advisory`；UI 与评论明确本地 sha、尚未复审、推送失败；支持再次修复，并可点击「重新推送」复用本地提交（v3.6.11） |
| 重新推送覆盖协作者提交、变基冲突丢失本地修复或重复推送/重复修复 | 远端分支被改写或本地修复丢失 | 只使用普通 push、不使用 force；远端有新提交先 fetch 并变基；冲突立即 `rebase --abort` 并保留本地提交、远端不变；复用工作区本地提交时不重跑模型与测试；同一任务单写者，重复请求 409；变基后 sha 变化以实际 HEAD 记录；手动定向修复推送失败保持 `clean` 与 `advisory`、仅做一轮定向复审不自动循环（v3.6.11） |
| 本地审查沿用旧仓库路径、误填远端链接或选错子仓库；空态刷新误报失败 | 无法审查当前会话未提交代码，审查到错误仓库，或误以为状态读取失败 | 仓库路径按会话隔离并清理旧全局键；失效路径回退当前会话目录；仅接受本地目录；唯一嵌套仓库自动解析，多个子仓库要求明确选择；成功空态 `snapshot:null` 保持空态不报错（v3.6.2） |
| PR 评论发布失败或权限不足 | 审查说明缺失 | 记录 failed/unknown 并保留审查结论；`commenting` 期间等待，可人工确认重发 |
| PR 评论包含敏感代码信息 | 可见性合规风险 | 发布前提示；用户可设 `prComment: false` 关闭 |
| 测试环境 Windows 特有行为 | 跨平台差异 | 抽象命令；Linux/macOS 路径由静态检查覆盖，后续在 CI 补跑 |
| Windows 命令行长度上限（约 32,767 字符）导致大日志/大提示词调用 Codex 失败 | 检查修复重新分析仍报 `spawn ENAMETOOLONG`，大 PR 审查/修复不可用 | 所有 Codex 提示词经 stdin 传递，argv 不含提示词；真实假 `codex.exe` 进程级回归覆盖约 4 万字符日志（v3.6.4） |
| 真实 DSH 会话 slot 与内置「项目」行不同、字段未注入时误用 Host `process.cwd()` | 对话顶部审查始终提示「当前目录不是 Git 仓库或无法访问」，v3.6.2 修复在真实环境失效 | 从 session 作用域 slot 的标准 hooks 解析 `workingDirectory`/session `cwd`/workspace `path`，稳定无条件调用并回退旧字段；自动化断言 `state` 请求 `repoPath` 等于会话目录，真实隔离 DSH 冒烟复核（v3.6.5） |
| 失败日志证据不足时模型过早停止修复，用户只看到「自动修复已停止」 | 本可定位的代码缺陷未被尝试修复，需要人工介入 | `insufficient_evidence` 仍进入修复轮：从日志证据提取候选文件、未识别到文件时回退 PR diff；修复提示允许检查仓库与最小改动，无法安全修复则不改并说明；只有 `non_code` 直接阻断（v3.6.6） |
| 输入框空白让用户误以为必须先手动填写 Git 仓库路径，或把默认显示值误当成显式覆盖 | 无法直接审查当前会话未提交代码，或把当前工作区路径写入本地存储 | 输入框默认显示当前会话目录并标注可访问名称；展示值不参与覆盖判定，空值/与当前工作区相同/失效覆盖统一归一为无覆盖；仅其他本地仓库显式切换才按会话保存（v3.6.7） |
| Codex 模型目录不可用或读取失败 | 用户误选不存在型号、默认模型被账号拒绝，或目录失败导致审查配置不可用 | 只展示 CLI 目录真实 slug 并去重/过滤隐藏项；跟随默认不传 `-m`；加载中禁用、失败回退缓存并标注时间、不可用不编造默认并保留已保存选择；目录失败不阻断保存与其他引擎（v3.6.8） |
| 本地三分区改造把 PR 面板状态串到本地面板，或旧快照缺少过程字段导致空白/报错 | 用户看到错误轮次/问题/日志，甚至面板被运行时异常移除 | 本地浮层与 PR 面板独立持有 Tab/展开状态；结构化字段缺省时回退既有 `findings/logs/commits` 并显示旧格式；技术输出默认折叠脱敏；真实 DSH 渲染冒烟与 TDZ 静态门禁强制验证（v3.6.9） |
| 自定义模型名过长、含空白或来自不可信输入 | 校验错误、参数注入或误用私有型号 | 自定义仅接受用户显式输入，空值/含空白拒绝保存；不抓取/猜测第三方私有模型；仅向 Codex 传 slug，不传认证信息；UI 不暴露原始错误堆栈（v3.6.8） |
| 原生下拉选项出现白底浅字、DSH 模型被拆成两个自由文本框或目录不可用时编造型号 | 用户看不清选项、误填 provider/model，或选中不存在的型号 | 三个原生 `select`/`option`/`optgroup` 用不透明主题背景与前景并按 DSH 主题推导 `colorScheme`（失败回退）；生产 DSH 保持单一合并 provider/model 下拉，旧值不在目录时保留 `disabled` 只读项与 Chip 原值；目录加载中/空/失败有明确文案且不编造型号，无目录服务时禁用为正确降级（v3.6.13） |
| 一键修复全部建议把无关建议或阻塞问题一并改动、重复推送或覆盖协作者提交 | 引入无关改动、丢失人工复核或改写远端分支 | 复用 FR-15/FR-16 的隔离工作区、`headSha` 校验、单写者互斥与普通 push；仅接受最新一轮仍为 `advisory` 的 `issueIds` 并二次确认；一次模型调用、一个提交、一轮定向复审；失败/取消/推送失败保持 `advisory` 且可复用本地提交「重新推送」（v3.6.15） |
| 建议目标文件被删除/重命名或路径失效后仍保留「修复此建议」，点击后才在修复流程失败 | 用户反复重试无效定向修复，误以为审查结论仍有效 | 台账仅将非阻塞 `advisory` 且目标文件不存在的建议标为 `stale`（「⚠ 已过期」，`staleReason:'file_missing'`，说明「建议目标文件不存在 · 已过期，请重新审查」），不改阻塞项；单条与批量定向修复前置拒绝并提示点击「重新审查」刷新台账；工作区目录不可读/无 `workspaceDir`/读取失败不误标、只读行为不变；真实 DSH 冒烟复核面板 Chip、徽章、按钮与零控制台异常（v3.8.3） |
| 修复模型指出阻塞问题在当前文件已解决/属误报，返回空 `edits` 仍被当作「未提出可应用的代码修改」，任务停在 `blocked` + 红色错误横幅 | 用户反复点「修复问题」都失败，真实无需修改的 PR 无法收口 | 提示词区分「真实缺陷无法安全修复」与「已解决/误报」；仅 `noFixNeeded:true` + `resolvedFindings` + 证据摘要才按证据收口为 `resolved` 并展示「已确认无需修改：<证据摘要>」与「其中 N 项经模型确认无需修改」，全部确认时 `fixRounds[].status='no_fix_needed'` 显示绿色状态卡与「无需推送」标签、`fixRecord.status='no_fix_needed'`、`job.status='clean'`、`pushed=false`、`error=null`，不推送/不复审/无红色错误横幅/不显示「修复问题」按钮并正常发布审查说明；部分确认收口 `blocked` 并明确提示；普通空 `edits` 仍报错；检查失败修复流程暂不适用（v3.8.4）。v3.8.4 补强（20:47）：模型在 `summary` 写「stale / no edit is needed」却漏写布尔字段时，由 `summaryConfirmsNoFixNeeded` 按证据兜底收口；同时排除「真实缺陷但无法安全修复 / 需要人工修复」等相反表述，普通空 `edits` 或真实缺陷摘要仍报错；Codex 回退 `resumingPartialWork` 只认显式 `noFixNeeded`，防止丢掉已落盘改动 |
| 平台不提供自动更新分支方式时，冲突无法在审查面板内解决，需跳到 PR 页面或本地手动合并 | 用户无法继续在代码审查里完成闭环，红底冲突横幅持续挂起 | 仅真内容冲突（`mergeability='conflicting'` 且 `branchUpdates` 为空）显示「解决冲突」按钮；隔离副本本地 `git merge --no-commit --no-ff` 后由模型按冲突区块精确替换并校验无残留标记，只做普通 push，不 force push、不改写历史、不自动合并 PR；冲突文件数/字符数/二进制/远端漂移均设上限并失败 abort，保留重试；推送成功同步 `job.pr.headSha` 并自动一轮复审，不消耗自动修复预算（v3.8.7） |
| DSH 修复模型只能做精确文本替换，误提交的二进制工作簿/敏感数据文件无法删除，只能报「未提出可应用的代码修改」 | PR #57 这类误提交内部 Excel 的阻塞问题始终停在 `blocked`，用户只能手工清理 | 修复原语扩展为文本替换 + 删除 + 新建；上下文明确标注二进制文件、`.gitignore` 与可删除文件清单，提示删除数据文件时同步补 `.gitignore`；单次编辑上限提到 120；删除/新建复用仓库边界与 `.git` 保护，冲突跳过并记录原因；误提交的二进制文件真正从工作树移除，再走既有提交/推送/复审门禁（v3.8.8） |
| 讨论修复只显示一条/遗漏过时线程；模型误以为已修复，或测试、推送、GitHub 操作部分失败却被显示为全部解决；重复点击重复调用模型/推送/回复 | 用户漏处理真实意见，协作者收到不实解决状态，产生重复提交或评论 | 全量分页未解决线程、原行号回退、逐条勾选；校验已审查 head/DSH clean 修复模式/写锁与持久化互斥；修复后测试失败不推送；只读独立复审仅认显式 `resolved:true`；逐线程记录 replyOk/resolveOk，失败 `partial`；仅已推送并确认项可恢复为 GitHub 副作用重试且同 SHA 不重复回复（v3.8.10） |
| 讨论修复运行期间界面长期无反馈，只在最后一次性出现结果；用户必须再次点「读取未解决讨论」才能看到每条讨论的处理结论与未解决原因 | 无法判断当前进度与队列，误以为卡死或重复点击，未确认项原因不透明 | 按「修复前 / 修复中 / 修复后」分类，服务端在准备副本、模型、独立复审与回复每步持久化 `threadStatus`/`detail`，前端 1.5s 自动轮询，运行中禁用复核与修复按钮，逐条行内展示动作/结论/未解决理由，保留 FR-24 全部校验与红线（v3.8.11） |
| 普通对话「代码审查」与 PR 详情右侧审查窗口功能割裂，同一插件两套浮层与交互口径 | 用户看不懂为何对话里点开后缺少轮次时间线、问题台账或讨论修复入口 | 统一复用 `CodexReviewDockPanel` 与双 Tab、对象芯片、状态横幅、模型设置与标准操作；保留会话 cwd 解析/按会话仓库隔离与顶部 Trigger；真实 DSH 双入口渲染与交互冒烟验证（v3.8.11） |
| 聊天控件默认关闭 | 模型不能主动启动审查 | 面板始终可用；需要模型驱动时显式设 `exposeChatControls:true` |
| 并行化：多模型/多子 Agent 成本上升与限流（429） | 批次耗时增加、额度消耗上升、重复唤醒导致限流雪崩 | 默认关闭；并发默认 4、硬上限 8；429 冷却、降低并发并顺序重试，不重复唤醒失败 Agent；分片阈值（≥12 文件或 ≥40,000 字节）避免小改动启用；不承诺固定提速（v3.10.0 提案） |
| 并行化：分片漏报或去重错误（指纹碰撞、遗漏来源、行号映射偏差） | 同一问题重复计数或不同问题被误合并，导致结论偏差 | 分片只读、冻结快照；hunk 使用绝对行号；去重指纹确定性生成并保留最高严重级与全部来源；全部完成且快照一致才聚合，否则 `partial/failed` 不判 `clean`；保留单 Agent 完整审查回退（v3.10.0 提案） |
| 并行化：部分结果被误判为通过 | 用户误以为已通过并合并，漏修阻塞问题 | `aggregate.complete=false` 不得产出 `clean`；UI 与评论明确「部分结果 / 审查未完成」；取消无结论；验收项 52/53 覆盖（v3.10.0 提案） |
| 并行化：同文件并发写或同一工作树冲突 | 改动互相覆盖、修复丢失或工作树被污染 | 按独占文件路径分组，同文件 findings 同一 unit；每 unit 独立 worktree/branch；单写者与目标锁互斥；重复请求 409；不并行写同一文件/同一工作树（v3.10.0 提案） |
| 并行化：worktree 冲突、集成失败或磁盘占用增加 | 集成失败、无法创建隔离副本或磁盘耗尽 | 串行应用、不自动解冲突、失败保留现场；worktree 数量受并发硬上限 8 约束并在结束后按策略清理；磁盘不足/并发受限时回退串行修复（v3.10.0 提案） |
| 并行化：head 漂移（分片期间或推送前远端变化） | 基于旧快照给出结论或推送覆盖协作者提交 | 分片冻结 `baseSha/headSha/diffHash`，漂移即丢弃在途结果并重启；推送前校验 `headSha`，漂移拒绝推送并保留现场（v3.10.0 提案） |
| 并行化：旧流程复杂度上升、默认关闭被误改导致回归 | 未开启并行时旧行为、旧 UI 或旧断言受影响 | 默认关闭；旧字段/旧 UI/旧终态不变；旧场景与旧断言不回归；并行字段缺失不报错；控制面/API/UI 已实现且 `dock-panel.test.mjs` 旧门禁无回归（v3.10.0） |
| 并行化：插件耦合诱因（直接调用星阵或新增 RPC/源码依赖） | 两个插件强耦合、升级互相破坏 | 红线禁止 `codex-review` 直接调用星阵、禁止新增二者 RPC/源码依赖；星阵仅做外层编排，复用现有审查 API（v3.10.0 提案） |
| 并行化：子 Agent 深度上限与越界派生 | 嵌套派生产生不可控并发或循环，突破并发护栏 | 子 Agent 不得再派生（深度上限 1），调度/服务端校验并拒绝越界请求；总并发不超过 min(配置, 8, DSH 并发上限)（v3.10.0 提案） |
| 并行化：控制面通过被误读为全项已验收或固定提速 | 用户预期失真，验收口径混乱 | 本文档明确区分「控制面/API/UI 与受控自动化已验证（49/49）」与「真实执行器接线/真实宿主/浏览器待验证」；验收项 50–58 均非全项通过；不承诺固定提速或无漏报（v3.10.0） |

## 12. 里程碑建议

| 阶段 | 内容 | 出口条件 |
| --- | --- | --- |
| M1 需求与设计 | PRD、状态机、交互原型评审 | 本文档与原型通过评审 |
| M2 工程实现 | 服务、引擎、UI、工具/命令 | 功能开发完成，P0 冒烟通过 |
| M3 全面测试 | 自动化 + 真实引擎/GUI 回归 | P0/P1 用例通过，缺陷修复回归 |
| M4 发布 | 文档、配置说明、已知限制 | 测试报告签署，用户可安装使用 |
| M5 并行化设计评审（v3.10.0，已完成） | 评审 `docs/审查并行化方案设计.md`、PRD §4.4/§5.13/FR-27~29/§7.7/§8.11、原型六场景与测试第 51–54 节 | 设计、PRD、原型、用例口径一致并通过评审；控制面/API/UI 随后已实现（见 M6–M8） |
| M6 L1 多 PR 外层并行（v3.10.0：控制面/API/受控测试已实现；真实执行器/宿主待完成） | 已实现 FR-27 控制面：`parallelBatch` 编排、并发默认 4 / 硬上限 8、429 冷却降并发单一重试、单 PR 失败隔离与批次聚合、单 PR/整批取消、`/codex-review/parallel-api` 与 `codex_parallel` | 默认关闭可回退；`par-batch.test.mjs` 受控自动化通过（8/8）；**待完成**：真实宿主并发与 429、真实 DSH subagent/模型执行验证；不自动合并、不宣称固定提速 |
| M7 L2 单 PR 只读审查分片（v3.10.0：控制面/API/受控测试已实现；真实执行器/宿主待完成） | 已实现 FR-28 控制面：冻结快照、文件/hunk 绝对行号拆片与阈值启用、确定性聚合去重（最高严重级 + 全部来源）、重试/回退、漂移重启、取消无结论 | `parallel-core.test.mjs`（14/14）与 `par-read.test.mjs`（7/7）受控自动化通过；`partial/failed` 永不产出 `clean`；**待完成**：真实分片 worker 模型调用、真实宿主快照漂移与回退验证 |
| M8 L3 PR 隔离并行修复与集中集成（v3.10.0：控制面/API/UI/受控测试已实现；真实执行器与真实验收待完成）；本地并行修复列 P2 | 已实现 FR-29 控制面：文件独占分组、独立 worktreePath/branch 元数据、集中集成门禁、单次普通 push、一轮独立只读复审、取消/恢复不重推、opt-in「并行编队」Dock 区；本地并行修复仅评估不承诺 | `par-fix.test.mjs`（10/10）、`parallel-api.test.mjs`（6/6）与 `dock-panel.test.mjs` 旧 UI 门禁通过；**待完成**：真实 git worktree、`integrationEngine` 接线、真实浏览器 359px/浅深主题与真实宿主验收（测试报告 §78） |
