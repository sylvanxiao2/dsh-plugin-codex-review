# 代码审查插件测试用例集

> 对应需求：[PRD v3.9.1](./PRD.md)（v3.9.1「本地工作区审查复用共享 DockPanel 窗口」用例见第 50 节 `TC-V391-01~12`；v3.9.0「普通对话审查弹层收敛为单本地工作区模式」与只读审查 4 项修复用例见第 49 节 `TC-V390-01~08`，其中对话入口行已按 v3.9.1 共享复用更新；v3.8.11「PR 讨论修复分类持续状态」与「普通对话审查面板对齐 PR 右侧审查窗口」用例见第 48 节 `TC-V3811-01~12`，其中 -07/-08 的双模式部分已被 v3.9.0 收敛替代；v3.8.10「PR 未解决讨论修复闭环」用例见第 47 节 `TC-DISCUSSION-01~10`；v3.8.9 本地 diff UTF-8 分块解码回归见第 46 节 `TC-DIFF-UTF8-01~04`；v3.8.8「DSH 修复模型支持删除已提交文件与新建文件」用例见第 45 节 `TC-FIX-FILE-OPS-01~05`；v3.8.7「面板内本地解决分支冲突」用例见第 44 节 `TC-RESOLVE-CONFLICT-01~06`；v3.8.6「修复更新分支在内容冲突时无效」用例见第 43 节 `TC-BRANCH-FIX-01~06`；v3.8.4「修复无需修改仍报错」用例见第 42 节 `TC-NOFIX-01~06`；v3.8.3「建议目标文件不存在时自动标记为过期并禁止定向修复」用例见第 41 节 `TC-EXPIRE-01~06`；v3.8.2「手动定向修复跳过误报旧片段」用例见第 40 节；v3.8.1「check-fix 存在时保留底部标准操作」回归用例见第 39 节；v3.8.0「面板冲突感知与更新分支」方案A用例见第 38 节；v3.7.1「修复问题」请求反馈横幅缺陷修复用例见第 37 节；v3.7.0「修复问题」替换「继续修复」用例见第 36 节；v3.6.16 生产对齐原型交互语义用例见第 35 节；v3.6.15 一键修复全部非阻塞建议用例见第 34 节；v3.6.14 统一原型入口收敛用例见第 33 节；v3.6.13 修复模型设置下拉样式和选项用例见第 31 节；v3.6.12 Codex 修复失败自动回退 DSH 用例见第 29 节；v3.6.11 手动定向修复推送失败重新推送用例见第 28 节；v3.6.9 第二阶段统一审查中心交互原型用例见第 32 节（原型完成、生产待开发）；v3.6.9 本地审查三分区工作台用例见第 27 节；v3.6.8 Codex 模型下拉用例已同步） ｜ 被测版本：`dsh-plugin-codex-review` 1.0.0（v3.5.1 已实现基线：PR 详情页内嵌双 Tab 面板、检查失败自动修复、默认只读、审查台账与可读日志、轮次用尽后同一任务继续修复、真实 DSH 运行时渲染稳定性修复；**v3.6.0「非阻塞建议手动定向修复」已实现，第 18 节按用例给出自动化与实机覆盖情况；v3.6.1「推送失败后重新推送并续跑复审」已实现，第 19 节给出用例与覆盖情况；v3.6.2「本地审查仓库解析与空态刷新修复」已实现，覆盖情况见第 21 节；另含工作副本被占用（EBUSY）回退修复（报告 §21）；v3.6.3「待修复状态继续修复」已实现，第 20 节给出用例与覆盖情况；v3.6.4「检查修复大日志经 stdin 传递修复」已实现，第 22 节给出用例与覆盖情况；v3.6.5「真实 DSH 会话目录解析修复」已实现，第 23 节给出用例与覆盖情况；v3.6.6「检查失败证据不足继续检查并尝试修复」已实现，第 24 节给出用例与覆盖情况；v3.6.7「审查面板默认显示当前会话工作区目录」已实现，第 25 节给出用例与覆盖情况；v3.6.8「Codex 模型目录下拉」为方案确认阶段，文档/原型/测试用例已同步、生产实现待开发，第 26 节给出用例与原型覆盖情况；v3.6.9「本地审查三分区工作台」为方案确认阶段，文档/原型/测试用例已同步、生产实现待开发，第 27 节给出用例与原型覆盖情况；第二阶段统一审查中心为原型阶段，第 32 节给出用例与 29/29 原型覆盖，生产实现待开发；v3.6.10 原地重试与超时诊断、v3.6.11 手动重推、v3.6.12 Codex 修复失败自动回退 DSH、v3.6.13 修复模型设置下拉样式和选项、v3.6.15 一键修复全部非阻塞建议、v3.8.7 面板内本地解决分支冲突、v3.8.8 DSH 修复删除已提交文件与新建文件、v3.8.9 diff UTF-8 分块解码、v3.8.10 PR 未解决讨论修复闭环、v3.8.11 PR 讨论修复分类持续状态均已实现；v3.9.0 对话审查单本地模式与只读审查 4 项修复已实现并通过全量测试与真实 DSH 双入口冒烟，第 49 节给出证据；未覆盖项不代表已执行或已通过**）
> 环境：Windows 11 / Node.js v24.22.1 / Git 2.56.0 / DSH Electron GUI
> 用例编号规则：`TC-<模块>-<序号>`；优先级 P0（发布阻断）、P1（核心回归）、P2（增强/边界）。

## 1. 测试策略

| 层级 | 目标 | 工具/方式 | 覆盖重点 |
| --- | --- | --- | --- |
| L1 单元/组件 | 纯函数、解析、引擎选择、编辑安全、命令路由 | `node --test` + 模拟 LLM/ctx | 分支、异常、边界、确定性 |
| L2 服务集成 | 真实 Git 临时仓库 + 模拟 Codex/DSH | `ReviewService`、`GitService`、fake Codex 可执行脚本、bare origin | 状态机、提交/推送/合并、取消、并发、持久化 |
| L3 原型交互 | 自包含原型的交互与视觉 | Chrome headless + CDP（Node 内置 WebSocket） | 面板、状态切换、确认合并、Esc/遮罩、窄屏、可访问性 |
| L4 插件集成 | 同源 Host API、默认隐藏聊天控件、客户端 locale 包装 | mock Cordis ctx、真实本地 HTTP 服务、加载 `client.js` 模块工厂 | 参数映射、模型选择、文案替换、认证与输入边界 |
| L5 实机验收 | 真实 DSH GUI、真实 Codex CLI、真实 DSH 模型 | GUI 截图/点击、真实引擎运行 | 真实环境可用性、实际模型回退 |
| L6 真实 DSH 渲染冒烟（v3.5.1 新增，**每次测试必跑**） | 真实 React/DSH 运行时中的 `CodexReviewDockPanel` | 真实/隔离 DSH GUI + 无头浏览器或 DevTools，打开代码审查 PR 详情并捕获 `console.error` | 面板是否实际挂载、无运行时异常（尤其 TDZ / `slot entry crashed`）、基础交互可用 |

**通用前置条件**：每个自动化用例使用独立临时目录、临时 Git 仓库与独立 `stateRoot`；Git 用户配置为 `Codex Review Test <test@example.com>`；不访问真实远端；结束后清理子进程与临时目录（保留失败现场供定位）。真实引擎用例使用专用临时仓库，不触碰业务仓库。

**通过判定**：实际结果与期望完全一致；无未处理异常、超时或残留进程；日志/状态无敏感信息；失败用例须有缺陷记录与回归结果。

> **每次测试必跑门禁（v3.5.1 起强制）**：任何一次测试（无论是否改动了 `client.js`、任何一次 `npm test`、发布前检查、DSH 升级后回归）都必须同时完成 L6 的 `TC-RENDER-01/02/03`。`npm test` 全绿、`node --check` 通过、原型测试通过**都不能替代**真实 DSH 渲染冒烟；若面板未实际出现、控制台出现 `Cannot access '...' before initialization`、`slot entry crashed` 或其他异常，本次测试直接判失败。执行步骤见第 17 节，自动化静态防回归为 `test/dock-panel.test.mjs` 的 TDZ 用例。v3.6.0 手动定向修复涉及 PR 面板按钮、确认弹层与状态展示，实现后同样必须执行本门禁并完成第 18 节 `TC-ADV-20`，不得以单测或原型测试替代真实 DSH 冒烟。

## 2. 引擎选择与 DSH 模型调用（ENG）

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-ENG-01 | P0 | auto 优先选择 Codex | 配置 `engine=auto`，模拟 `resolveCodexExecutable` 返回 `codex.exe`，提供 DSH 模型 | 返回 `engine=codex`，`engineLabel=Codex CLI（codex.exe）`，不调用 `llm.stream` | `test/review-service.test.mjs` |
| TC-ENG-02 | P0 | auto 无 Codex 回退 DSH | `engine=auto`，模拟探测失败，llm 可用且有 `{provider,model}` | 返回 `engine=dsh`，label 含 `DSH 模型（provider/model）` | fallback / review-service |
| TC-ENG-03 | P0 | 显式 dsh 不探测 Codex | `engine=dsh`，`resolveCodexExecutable` 抛错或计数 | 成功返回 dsh；探测函数调用次数为 0 | fallback / review-service |
| TC-ENG-04 | P0 | 显式 codex 缺失报错 | `engine=codex`，探测抛“未找到” | 启动失败，错误含未找到 Codex；不静默切 DSH | review-service |
| TC-ENG-05 | P0 | auto 无模型服务报错 | 无 Codex、`llm=null` | 错误提示“未找到 Codex CLI，且 DSH 模型服务不可用” | review-service |
| TC-ENG-06 | P0 | auto 无会话模型报错 | 无 Codex、llm 可用、`modelSelection` 缺 provider/model | 错误提示当前会话没有已选择的 DSH 模型 | review-service |
| TC-ENG-07 | P1 | 非法 engine 配置 | `resolveEngine('bogus')` | 报未知引擎配置，列出 auto/codex/dsh | review-service |
| TC-ENG-08 | P1 | 模型选择规范化与透传 | `{provider:' p ',model:' m ',reasoningEffort:'high'}`；空值/缺字段 | 合法值 trim 后透传到 stream 请求；空值返回 null；缺字段视为无效 | review-service |
| TC-ENG-09 | P0 | DSH 流式文本拼接 | fake llm 依次 yield 两个 `text-delta`、`block-end`、`finish:stop` | 返回完整文本；请求含 system/messages/maxTokens/signal；不因 block 重复拼接 | fallback / review-service |
| TC-ENG-10 | P1 | 仅有 block-end 文本 | 流不发送 text-delta，只发送多个 text block 与 finish | 按 index 顺序拼接 block 文本 | review-service |
| TC-ENG-11 | P1 | finish=error | 流 yield `finish`，`reason={kind:'error',failure:{message:'quota'}}` | 抛 `DSH 模型调用失败：quota`，任务最终 `blocked` | review-service |
| TC-ENG-12 | P1 | 空文本/最大输出截断 | 流无文本；或只有空白并 finish=max-tokens | 无文本报错；max-tokens 且无文本时提示达到上限 | review-service |
| TC-ENG-13 | P1 | max-tokens 有文本 | 返回完整 JSON 后 finish=max-tokens | 返回文本并记录“输出达到上限，结果可能被截断”日志 | review-service |
| TC-ENG-14 | P1 | 取消中断 DSH 流 | 流阻塞等待；调用 cancel | abort 信号触发；状态终态 `cancelled`；不产生修复提交 | review-service |
| TC-ENG-15 | P0 | Codex 模型失败自动回退 | `engine=auto`；Codex CLI 存在；`runCodexPrReview` 抛 `The 'glm-5.3' model is not supported when using Codex with a ChatGPT account.`；DSH llm 可用 | 初始 engine 为 codex，最终 `engine=dsh`、状态 clean、日志含“自动回退 DSH 模型”；显式 codex 不回退 | `fallback.test.mjs` |
| TC-ENG-16 | P0 | Codex 预设模型留空 | 读取 `cordis.patch.yml` | `model: ''`，不含 `glm-5.3`；Codex 使用账号默认可用模型 | `fallback.test.mjs` |
| TC-ENG-17 | P0 | Codex 额度耗尽自动回退 | `engine=auto`；Codex CLI 存在；错误 message 被截断到 prompt echo，完整 stderr 含 `You’ve hit your usage limit. Purchase more credits`；DSH llm 可用 | 最终 `engine=dsh`、状态 clean、日志含“自动回退 DSH 模型”；显式 `engine=codex` 保持 blocked 且不回退 | `fallback.test.mjs` |

## 3. 审查输入、解析与结果归一化（REV）

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-REV-01 | P0 | JSON 代码块与字段别名 | DSH 返回带解释文字/```json 包裹的 issues，字段用 `file_path/lineNumber/suggested fix` 等别名 | 可解析；file/line/suggestion 映射正确；`suggested_fix`、`suggestedFix` 等均识别 | fallback / review-service |
| TC-REV-02 | P0 | 严重级别归一 | 输入 blocker/critical/fatal/p0、high/error/major/p1、low/info/minor/nit/p3、unknown/空 | 分别归一为 blocker、high、low、medium | review-service |
| TC-REV-03 | P0 | 仅有非阻塞建议 → clean | 模型 `verdict=issues`，findings 只有 medium/low | 最终 `verdict=clean`、状态 `clean`，保留建议用于展示 | review-service |
| TC-REV-04 | P0 | issues 但无 findings → 合成阻塞 | `{verdict:'issues',summary:'x',findings:[]}` | 合成 1 条 high finding；verdict=issues；不静默通过 | review-service |
| TC-REV-05 | P1 | verdict=clean 但含 blocker | `{verdict:'clean', findings:[{severity:'blocker',...}]}` | 最终 verdict=issues，阻塞数 1 | review-service |
| TC-REV-06 | P1 | 自定义 blockingSeverities | 配置 `['medium']`，模型只报 medium | medium 被视为阻塞，issues_found（autoFix=false） | review-service |
| TC-REV-07 | P0 | 模型输出非 JSON | DSH 审查返回纯文本“looks good” | 任务 `blocked`，错误含未返回可解析 JSON；不改代码 | review-service |
| TC-REV-08 | P1 | 文本截断上限 | finding title 300 字、description 3000 字、suggestion 2000 字 | title≤160、description≤2400、suggestion≤1200，含省略号 | review-service |
| TC-REV-09 | P1 | 非对象 findings 过滤与默认值 | findings 含 null、字符串、空对象 | 非对象忽略；空对象生成默认标题/medium/line0 | review-service |
| TC-REV-10 | P0 | 未跟踪新目录中的文件进入上下文 | 新建 `src/new-dir/feature.js`（整个目录未跟踪），uncommitted 范围构建上下文 | 上下文包含该文件路径与源码，DSH 可据此审查 | review-service（回归缺陷） |
| TC-REV-11 | P1 | 未跟踪文件过滤与预算 | 新建 node_modules/x.js、dist/y.js、a.png、a.lock、20+ 源码文件，其中一个 >20000 字符 | 依赖/产物/二进制/锁文件被过滤；最多 20 个源码；单文件与总预算受限并标 `[truncated]` | review-service |
| TC-REV-12 | P0 | 未跟踪符号链接不得外泄 | 仓库内未跟踪 symlink 指向仓库外敏感文件；构建 uncommitted 上下文 | 上下文不包含链接目标内容；不抛未处理异常 | review-service |
| TC-REV-13 | P1 | 超大 diff 截断 | 构造 >100000 字符变更，构建上下文 | 结果以截断提示结尾，正文长度受限 | review-service |
| TC-REV-14 | P1 | branch 范围上下文 | 特性分支相对 main 有 1 个提交，工作区干净；scope=branch | 上下文含 `Commits (main..HEAD)` 与 `Diff (main...HEAD)`；启动成功 | review-service |
| TC-REV-15 | P1 | commit 范围上下文且只读 | 传入已有提交 SHA；scope=commit | 启动 autoFix=false；上下文含 `Commit <sha>` 与 show 输出；不改代码不合并 | review-service |
| TC-REV-16 | P1 | 无改动/不存在对象 | 干净工作区 uncommitted；branch 无提交；commit 不存在/缺参数 | 分别给出明确中文错误，不创建任务 | review-service |

## 4. 自动修复、测试与循环（FIX）

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-FIX-01 | P0 | DSH 精确替换与多编辑同文件 | fake llm 审查报 2 个 high；fix 返回同文件两处 edits（含一处替换后偏移） | 两处都正确应用；提交 1 个；复审通过 `awaiting_merge` | fallback / review-service |
| TC-FIX-02 | P0 | oldText 重复 → 原子拒绝 | 文件有重复片段；edits=[合法第一文件, 第二文件重复 oldText] | 抛“出现多次”；第一文件也未被写入（原子性） | review-service |
| TC-FIX-03 | P0 | oldText 不存在 → 拒绝 | oldText 与文件不匹配 | 抛“找不到”；文件保持原样 | review-service |
| TC-FIX-04 | P0 | 路径穿越/绝对越界/.git 拒绝 | `../outside`、`src/../../outside`、`.git/config`、`.GIT/config`、仓库外绝对路径 | 全部抛“拒绝访问”；仓库外与 `.git` 内容不变 | fallback / review-service |
| TC-FIX-05 | P0 | 符号链接逃逸拒绝 | 仓库内链接文件指向仓库外文件，edit.file=链接名；另测链接目录 | 抛“拒绝通过符号链接访问仓库范围外”；目标文件不变 | review-service |
| TC-FIX-06 | P1 | CRLF 归一化匹配 | 文件 CRLF，oldText 用 LF | 能匹配替换；替换后内容正确 | review-service |
| TC-FIX-07 | P1 | 无 edits / 空 edits / 无效 edit | fix 返回 `{edits:[]}`；或只含空对象 | 抛“未提出可应用的代码修改”或“修改为空”；任务 blocked | review-service |
| TC-FIX-08 | P1 | 二进制文件跳过 | blocking finding 指向含 NUL 字节文件 | collectFixContext 不包含该二进制内容 | review-service |
| TC-FIX-09 | P0 | 修复未产生改动 → blocked | 审查报 high，fix 成功返回但 oldText==newText 或替换无净变化 | 状态 blocked，错误含“未产生任何文件改动”；无新提交 | review-service |
| TC-FIX-10 | P0 | 达到最大轮次 | maxRounds=1，审查每轮都报 high，修复每次产生新改动，复审仍 high | 只执行 1 次修复提交；状态 `max_rounds`；不合并 | review-service |
| TC-FIX-11 | P1 | 修复恢复 HEAD → clean | 未提交改动是回归；修复把它恢复为 HEAD 原样 | 状态 clean、无提交、mergeOffered=false、findings=[] | review-service |
| TC-FIX-12 | P0 | 测试命令通过 | testCommand 执行成功脚本；修复后有改动 | 状态含 testResult `{ok:true,skipped:false,code:0}`，提交并复审通过 | review-service |
| TC-FIX-13 | P0 | 测试失败 → 下一轮修复通过 | 第一轮测试失败；模型据此在下一轮修好，测试变通过 | 测试失败作为 high finding 进入下一轮；最终 awaiting_merge；日志与 testResult 正确 | review-service |
| TC-FIX-14 | P0 | 测试失败且修复恢复 HEAD 不得通过 | 修复恢复 HEAD，但配置的测试命令始终失败 | 不得显示 clean；应为 blocked（或明确的非通过终态）并保留失败信息 | review-service（回归缺陷） |
| TC-FIX-15 | P1 | autoFix=false 只读 | 模型报 high；启动 autoFix=false | 状态 issues_found；文件未改；无提交；verdict=issues | fallback / review-service |
| TC-FIX-16 | P1 | 修复提交消息格式 | 审查报多个阻塞问题后修复提交 | HEAD 消息首行 `fix(codex-review): address round 1 findings`；正文列标题；commits[0].round=1 | review-service |
| TC-FIX-17 | P1 | maxRounds 参数夹紧 | 传 maxRounds=0、99、'abc' | 分别夹紧为 1、10、回退默认 3 | review-service |
| TC-FIX-18 | P1 | fixing 阶段 headline 显示当前正在修复的问题标题 | 原型选 fixing-display 场景，面板展开详情 | headline 在 `修复中 · 第 1 轮` 后追加 `· 正在修复：折扣大于小计时结算总额可能为负`（第 1 个阻塞标题）；subline 或 summary 含摘要 | prototype.test |
| TC-FIX-19 | P1 | finding 卡片属于 blockingFindings 时显示“正在修复”药片 | 原型选 fixing-display，查看 findings 卡片 | 阻塞级别 high/blocker 的卡片在红色“阻塞” Chip 旁追加蓝色“正在修复” Chip；非阻塞 medium 卡片不显示；属于当前修复目标的标题与文件位置可见 | prototype.test |
| TC-FIX-20 | P1 | PR 抽屉/面板展示本轮修复目标列表 | 原型选 fixing-display，展开详情 | meta 行中显示 `本轮修复目标：折扣大于小计时结算总额可能为负 · 令牌并发刷新可能覆盖新令牌`（最多 3 个，超出省略）；非 fixing 场景不显示 | prototype.test |

## 5. Git、推送与合并门禁（GIT）

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-GIT-01 | P0 | 无 origin 修复后本地提交 | 临时仓库无 remote；自动修复一轮通过 | commits 长度 1，分支指向新提交；pushed=false，pushNote 含“未配置 origin”；awaiting_merge | review-service |
| TC-GIT-02 | P0 | 有 origin 推送特性分支 | 创建 bare origin，推送 main 与特性分支；自动修复 | `git push -u origin feat` 成功；pushed=true；远端存在修复提交 | review-service |
| TC-GIT-03 | P1 | 推送特性分支失败 | origin 指向不可用路径或 pre-push hook 拒绝 | 状态 `push_failed`；本地修复提交保留；error 含 git push 失败；pushed=false | review-service |
| TC-GIT-04 | P0 | 合并必须显式 confirmed | awaiting_merge；调用 merge 不传或 confirmed=false | 拒绝并提示需要用户明确确认；分支与 HEAD 不变 | review-service |
| TC-GIT-05 | P1 | 非 awaiting_merge 不可合并 | 无记录/clean/issues_found/cancelled 等 | 拒绝；提示只有等待确认合并时允许 | review-service |
| TC-GIT-06 | P0 | 脏工作区拒绝合并 | awaiting_merge 后修改/新建文件 | 拒绝“工作区有未提交的改动”；不切分支、不产生 merge | review-service |
| TC-GIT-07 | P0 | 当前分支不是已审查分支 | awaiting_merge 后切到另一分支 | 拒绝并说明分支不一致；HEAD 不变 | review-service |
| TC-GIT-08 | P0 | 审查后分支 HEAD 漂移 | awaiting_merge 后在特性分支追加提交（工作区干净） | 拒绝“分支在审查通过后已发生变化”；不合并 | review-service |
| TC-GIT-09 | P1 | 缺少 approvedHead | 手工将状态 approvedHead 置空/删除（或加载旧版状态） | 拒绝并提示缺少审查通过时快照，请重新审查 | review-service |
| TC-GIT-10 | P0 | 无 origin 成功本地合并 | awaiting_merge；confirmed=true；无 origin | 切到 main，--no-ff 合并特性分支；status=merged、merged=true、mergeCommit=main HEAD、decision=merged；main 包含修复提交 | review-service |
| TC-GIT-11 | P1 | 有 origin 成功合并并推送 | awaiting_merge 且有 origin；confirmed=true | 本地 main 合并成功并推送；远端 main 指向 mergeCommit；status=merged | review-service |
| TC-GIT-12 | P1 | 合并成功但推送目标失败 | pre-push hook 拒绝 main 推送（或远端不可写） | status=merged_local；merged=true；error 含推送 target 失败；本地 mergeCommit 存在 | review-service |
| TC-GIT-13 | P1 | 合并冲突中止并恢复 | main 与特性分支修改同一行产生冲突；confirmed=true | 抛合并失败；仓库回到特性分支；无 MERGE_HEAD；原 job 仍 awaiting_merge，之后可处理 | review-service |
| TC-GIT-14 | P1 | 暂不合并后不可再合并 | awaiting_merge 调用 skip | status=clean、decision=skipped、mergeOffered=false；再次 merge 被拒；main 未动 | review-service |
| TC-GIT-15 | P1 | skip/merge 非等待状态报错 | clean/issues_found 调用 skip；无记录调用 | 抛明确状态错误 | review-service |
| TC-GIT-16 | P1 | 子目录作为 repoPath | 传入仓库子目录，或路径含空格/引号 | resolveRepo 解析到根目录；状态/操作基于根目录 | git-service / review-service |
| TC-GIT-17 | P1 | 非 Git 目录 | 指向普通目录；执行 status/start | status 返回 null；start 报中文指引（Git 仓库/仓库路径）；提示只进入面板 notice/error，不进入普通对话转录 | review-service / review-api |
| TC-GIT-18 | P1 | detached HEAD | checkout --detach 后启动 | 拒绝并提示先切换特性分支 | review-service |
| TC-GIT-19 | P1 | 位于目标分支 | 在 main 上启动 uncommitted | 拒绝并提示创建/切换到特性分支 | review-service |
| TC-GIT-20 | P1 | branch 范围要求干净/有提交/基准存在 | 脏工作区；无提交；不存在的 target | 分别报明确错误，不创建任务 | review-service |
| TC-GIT-21 | P1 | branch 范围仅有 origin/target | 删除本地 main，仅保留 origin/main，特性分支领先 | 自动以 origin/main 为基准审查，最终可合并回目标 | review-service（若实现支持） |

## 6. 取消、并发、持久化与状态展示（ST）

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-ST-01 | P0 | 同仓库运行中禁止重复启动 | fake Codex 阻塞；第一次 start 后再次 start 同仓库 | 第二次立即拒绝“已有审查任务在运行” | review-service |
| TC-ST-02 | P1 | 不同仓库可并发 | 两个临时仓库各启动阻塞任务 | 两者均 running；各自 jobId/状态独立 | review-service |
| TC-ST-03 | P0 | 取消只终止本仓库子进程 | 两个仓库并发；取消 A | A 最终 cancelled 且子进程退出；B 仍 running 并能正常完成 | review-service |
| TC-ST-04 | P1 | 终态取消幂等/无记录报错 | clean/cancelled 状态调用 cancel；无记录仓库调用 cancel | 前者原样返回快照；后者抛“当前仓库没有审查记录” | review-service |
| TC-ST-05 | P1 | 状态长轮询 | 运行中任务 500ms 后完成；status waitSeconds=2；另测 signal 提前中止 | 前者等待并返回终态；后者尽快返回当前快照 | review-service |
| TC-ST-06 | P0 | 状态持久化与重新加载 | 任务完成后新建同 stateRoot 服务，status 同仓库 | 读取到相同 status/commits/findings/approvedHead；无需重跑 | review-service |
| TC-ST-07 | P0 | 重启后 running 转 interrupted | 写入 status=running 的状态文件，新建服务查询 | 返回 interrupted、phase=done，message 提示上次被中断，可重新启动 | review-service |
| TC-ST-08 | P1 | 损坏/缺失状态文件 | state.json 写非法 JSON；或不存在 | status 返回 null；不崩溃；可正常启动新任务 | review-service |
| TC-ST-09 | P1 | 日志上限/ANSI/超长 | maxLogLines=3，写入 6 条带 ANSI 与 1000 字日志 | 仅保留最后 3 条；无 ANSI 控制符；单条≤500 字符+省略号 | review-service |
| TC-ST-10 | P1 | 日志在终态/跳过/合并后仍持久化 | awaiting_merge 调用 skip 或 merge 后重新加载 | 最后一条“用户选择暂不合并”/合并日志仍在 state.json 中 | review-service（回归缺陷） |
| TC-ST-11 | P1 | 状态目录不可写不崩溃 | stateRoot 指向一个普通文件，启动任务 | logger.warn 记录保存失败；任务仍可完成，内存状态正确 | review-service |
| TC-ST-12 | P1 | 快照脱敏/可序列化 | 任意运行中/终态快照 | 不含 promise/abortController/child/children/dir 等内部字段；JSON 可序列化；无循环引用 | review-service |

## 7. 工具、命令与客户端集成（UI/INT，v1.7 默认隐藏聊天控件）

> 下表工具/命令用例仅在配置 `exposeChatControls: true` 时有效；默认配置见 TC-INT-13、TC-INT-14。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-INT-01 | P0 | 插件导出与条件注册 | 默认配置调用 `apply(ctx, config)`；另以 `exposeChatControls:true` 调用 | `name=codex-review`、inject 含 tools/commands/llm；默认不注册 tools/commands；显式开启才注册 5 个工具与 `/codex-review` 命令；effect 注册 disposer | `review-api.test.mjs` 静态契约 |
| TC-INT-02 | P0 | 工具 start 使用会话目录与模型 | 调用 `codex_review_start.execute(args,{agent:{session.header.cwd, model.current()}})` | 以会话 cwd 为 repo；modelSelection 透传；返回状态文本与后台提示 | index.test |
| TC-INT-03 | P1 | 工具参数显式 repoPath 优先 | args.repoPath 与 session cwd 不同 | 使用 args.repoPath | index.test |
| TC-INT-04 | P1 | 工具 status/cancel/skip/merge 路由 | 分别调用 execute；merge 未确认/已确认 | 路由到 service 对应方法；merge 必须 confirmed=true；错误包装为“无法…” | index.test |
| TC-INT-05 | P1 | 命令帮助与默认 status | `/codex-review help`；空输入/`status` | help 返回用法；默认执行 status；kind=success | index.test |
| TC-INT-06 | P1 | 命令 start 参数解析 | `start branch origin/main --repo "C:\\My Repo"`、`start commit abc123`、`--repo=D:/x`、引号路径 | 正确解析 scope/commit/target/repo；quoted path 完整 | index.test |
| TC-INT-07 | P1 | 命令未知子命令/错误参数 | `frobnicate`；`start commit` 缺 SHA；非 Git 路径 | kind=error，文本含 `[代码审查]` 或用法说明，不抛未捕获异常 | index.test |
| TC-INT-08 | P1 | 命令 state 返回结构化快照（可选） | 显式开启聊天控件后，无记录/有记录时 `/codex-review state` | 返回 success，text 为 `null` 或可 JSON.parse 的快照；默认面板不再依赖该命令 | index.test |
| TC-INT-09 | P0 | 客户端模块加载与插槽注册 | 在 Node 沙箱加载 `client.js` 的模块工厂，调用模块 apply(ctx) | 模块 id `dsh-plugin-codex-review`；inject 含 slots/locale/layout/uiSession/modelDirectories，不含 `remote`/`remote.commands`；注册 `conversation.session.header.utilities` 插槽 id `codex-review-trigger` order 30 | client.test |
| TC-INT-10 | P1 | 内置“代码评审”文案改写 | mock locale 原型 translate，加载模块并 apply | `forgePanel:reviewPage.panel/title` 返回“代码审查”；其他 key 原样委托；重复安装不重复包装；无 locale 不报错 | client.test |
| TC-INT-11 | P1 | formatStatus 文本契约 | 无记录；running；blocked/awaiting_merge；>10 条阻塞；含建议/提交/测试/错误 | 无记录指引新入口；各状态含标签、分支/轮次/引擎/阻塞/建议/提交/下一步；不泄露内部对象 | review-service / index |
| TC-INT-12 | P1 | 客户端状态与交互契约静态检查 | 检查 `client.js` 源码 | 含 dialog role/aria-label、触发器 aria-haspopup/aria-expanded、Esc/backdrop/关闭按钮、二次确认按钮文案、1800ms 轮询、repo localStorage key | client.test |
| TC-INT-13 | P0 | 默认不暴露聊天控件 | 静态检查 `index.js`、`client.js` | `index.js` 含 `config.exposeChatControls !== true` 早退；`client.js` 不含 `remote.commands`、`/codex-review state`、`/codex-review start` | `review-api.test.mjs` |
| TC-INT-14 | P0 | 面板走同源认证 Host API | 注册 `/codex-review/api`；发起 state/start/cancel/skip/merge | 路由 `kind:'exact'`、`auth:'required'`；`credentials:'same-origin'`；错误不写入会话转录；merge 必须 `confirmed:true` | `review-api.test.mjs` |

## 8. 交互原型（PROTO）

> 原型文件：`codex-review/docs/prototype.html`；自动化通过真实 Chrome headless（CDP）打开本地文件执行 DOM 交互与截图。原型模拟 DSH 会话页面，使用与插件一致的文案、状态与视觉变量，不连接真实服务。

| 编号 | 优先级 | 标题 | 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-PROTO-01 | P1 | 初始桌面视图 | 1440×900 打开原型 | 可见会话顶部“代码审查”入口、状态“尚未审查”；面板可打开；无控制台错误/页面错误 | prototype.test |
| TC-PROTO-02 | P1 | 非 Git 提示与路径切换 | 打开面板，仓库为“非 Git 目录”；输入有效路径并点击切换/Enter | 橙色提示包含“不是 Git 仓库”和“仓库路径”；切换后提示消失、显示有效仓库、按钮可开始 | prototype.test |
| TC-PROTO-03 | P1 | 启动审查与运行态 | 点击开始审查 | 状态标签“运行中”、橙色圆点、轮次/阶段变化；按钮变为“取消”；刷新禁用；重复点击不产生重复任务 | prototype.test |
| TC-PROTO-04 | P1 | 完整闭环到等待合并 | 运行场景直至结束（可加快时钟） | 显示“等待确认合并”；详情展示引擎、findings 严重级别、修复提交、测试通过、日志；按钮为“并入 main”“暂不合并” | prototype.test |
| TC-PROTO-05 | P1 | 二次确认合并与“再想想” | awaiting_merge 点击“并入 main”；点“再想想”；再次点击并确认 | 第一次仅进入确认态并显示“确认合并到 main”+“再想想”；再想想回到原按钮；确认后状态“已合并”，main 包含修复提交 | prototype.test |
| TC-PROTO-06 | P1 | 暂不合并 | awaiting_merge 点击“暂不合并” | 状态变“审查通过”，显示暂不合并说明，不再提供合并按钮 | prototype.test |
| TC-PROTO-07 | P1 | 无 Codex 自动回退 DSH | 控制台切换“无 Codex → DSH 模型”并运行 | 详情显示 `DSH 模型（provider/model）`；流程仍可完成修复、复审、等待合并 | prototype.test |
| TC-PROTO-08 | P1 | 自动修复关闭 | 场景切换 issues + autoFix=false | 终态“发现阻塞问题”；findings 可见；不产生修复提交/合并按钮；可重新审查 | prototype.test |
| TC-PROTO-09 | P1 | 失败与边界状态 | 控制台依次选择最大轮次/阻塞/推送失败/中断 | 分别显示“达到最大轮次”“已中止”“推送失败”“已中断”及明确说明/错误详情；无合并按钮 | prototype.test |
| TC-PROTO-10 | P1 | 关闭与重开不丢后台任务 | 运行中按 Esc/点遮罩/点 ✕ 关闭，再点入口打开 | 面板关闭时触发器状态圆点仍为运行中；重开后仍为运行中并继续推进到完成 | prototype.test |
| TC-PROTO-11 | P1 | 窄屏适配 | 视口 390×844 打开面板/展开详情 | 面板宽度不超出视口（左右留边），无页面级横向滚动；按钮可换行且可点击 | prototype.test |
| TC-PROTO-12 | P1 | 可访问性与键盘 | 检查 role/aria/焦点；Tab/Enter/Space/Esc | dialog role+aria-label；触发器 aria-haspopup/aria-expanded 正确；Esc 关闭；焦点可见；状态有文字不只靠颜色 | prototype.test |
| TC-PROTO-13 | P1 | Codex 模型被拒自动回退 DSH | 切换“Codex 模型被拒 → DSH 模型自动回退”场景并运行 | 日志出现 `model is not supported when using Codex with a ChatGPT account` 与“自动回退 DSH 模型”；引擎最终显示 DSH，流程可完成修复/复审/等待合并 | prototype.test |
| TC-PROTO-14 | P0 | 模型设置可见、保存并应用 | 打开原型面板；在「审查模型」区域切换引擎为 DSH、从 Codex 下拉选择目录模型、填写 DSH provider/model；点击保存后开始审查 | 显示“审查模型设置已保存，下次审查即生效”；状态使用保存的 `dsh` 引擎和 `cfg-provider/cfg-model`，证明配置优先于场景默认模型 | prototype.test |
| TC-PROTO-15 | P1 | 内置 PR 卡片审查动作可见 | 切换“代码审查页 · 内置 PR 卡片审查动作”场景 | 内置 PR 列表显示 4 个 PR，每项含状态、编号、标题和“Codex 审查”按钮；右侧抽屉不含评审列表，文案说明“切换 PR 只影响当前审查目标” | prototype.test |
| TC-PROTO-16 | P0 | Codex 目录下拉默认与显式选择（v3.6.8） | 打开面板观察 `#codex-model`；选择目录项 `gpt-6-sol` 保存并开始审查 | 首项为「跟随 CLI 默认 · GPT-6.2-Sol（gpt-6.2-sol）」，隐藏型号（gpt-reserve 等）不出现；显式选择后保存提示生效、快照 `model='gpt-6-sol'` 且传 `-m gpt-6-sol`；跟随默认时 `model=''`、不传 `-m` | prototype.test |
| TC-PROTO-17 | P0 | 自定义模型校验与两端共享（v3.6.8） | 下拉选「自定义模型 ID…」，先空值、再空白保存；填 `private-codex-prod` 保存；打开 PR 抽屉核对；切 DSH-only 后切回 | 空值/含空白显示校验提示且不可保存；合法值保存后提示下次 PR 审查生效；主面板与 PR 抽屉 `#pr-codex-model` 同步；PR 抽屉改存 `my-pr-codex` 后主面板同步；DSH-only 两端下拉禁用但保留值，切回 codex 恢复 | prototype.test |
| TC-PROTO-18 | P1 | 目录缓存、不可用与加载降级（v3.6.8） | 控制台依次切换 catalog 为 cached / unavailable / loading / ready | cached 标注「目录查询失败，显示上次成功缓存（时间）」且不编造默认；unavailable 明确提示目录不可用、保留已保存选择；loading 下拉禁用；ready 恢复完整列表，已保存显式项解析为可读名称 | prototype.test |
| TC-PROTO-19 | P1 | 窄屏下模型设置布局（v3.6.8） | 视口 390×844 打开面板并展开模型设置 | 设置项纵向堆叠、保存按钮独立成行，无横向溢出；下拉与输入框可见可操作 | prototype.test |

## 9. 真实环境验收（E2E）

| 编号 | 优先级 | 标题 | 步骤 | 期望结果 / 证据 |
| --- | --- | --- | --- | --- |
| TC-E2E-01 | P0 | 插件在真实 DSH 中加载 | 打开 DSH GUI；观察顶部入口与浮层；触发非 Git 提示/切换仓库 | 入口与浮层可见；中文文案为“代码审查”；非 Git 提示只在面板显示、普通对话无 `codex-review · [代码审查] ...`；无控制台阻塞错误；截图留存 |
| TC-E2E-02 | P0 | 真实 Codex CLI 自动审查/修复/复审 | 临时仓库特性分支引入缺陷；真实 Codex 引擎运行（可用 GUI 或直接服务） | 真实模型返回结构化 findings；自动修复并提交；复审通过进入 awaiting_merge；证据记录引擎、模型、提交、耗时 |
| TC-E2E-03 | P0 | 无 Codex 真实 DSH 模型回退 | 临时将插件 engine 设为 dsh（或测试注入无 Codex 的 auto），在真实 DSH 会话启动审查 | 使用当前会话 provider/model；审查→修复→提交→复审通过；GUI 详情显示 DSH 引擎；恢复默认 auto 并重载 |
| TC-E2E-04 | P1 | 真实 GUI 确认合并/暂不合并 | 对真实 awaiting_merge 任务在面板二次确认或暂不合并 | 第一次点击只进入确认态；确认后主分支含合并提交；暂不合并后不提供合并按钮；证据记录提交图 |
| TC-E2E-05 | P1 | 兼容性静态检查 | 在 Linux/macOS 环境或代码审查中核对 `/bin/sh`、`which`、路径分隔符、SIGTERM 分支 | 代码分支完整；本次 Windows 实测通过；其他平台标注“未实机执行” |
| TC-E2E-06 | P0 | 真实 DSH 代码审查页内嵌面板与本地对话共享窗口渲染（v3.5.1 新增；v3.9.1 扩展） | 在真实/隔离 DSH 打开代码审查页，选择存在审查记录的 PR（如 `strategy #57`）进入 PR 详情；打开 DevTools/捕获 `console.error` 与页面异常；观察右栏审查面板并点击「正序/倒序」「轮次与日志」「模型设置」；再回普通对话点击顶部「代码审查」，验证 `[data-codex-review-dialog=conversation]` 内为共享 Dock 形态（双 Tab、模型设置入口、仓库路径行、无 PR 讨论修复卡片），做同样只读交互 | PR 详情右栏与普通对话本地弹层均实际挂载可见：右栏显示当前 PR、状态徽标、轮次时间线/问题/空态与底部按钮；本地弹层显示当前工作区、共享 tab/状态/轮次/仓库路径且无 PR-only 操作；全程控制台零 `console.error`/未捕获异常，无 `Cannot access 'blockStyle' before initialization`、TDZ 或 `slot entry crashed in 'shell.overlay'`；排序、Tab、模型设置可交互；截图与控制台 JSON 留存。自动化防回归：`test/dock-panel.test.mjs` 的 TDZ 门禁与 `test/local-review-window.test.mjs`；真实 DSH 结果须由 QA 记录到测试报告新章节，旧 §70 不替代 v3.9.1 冒烟 |

## 10. 需求追踪矩阵

| 需求 | 覆盖用例 |
| --- | --- |
| FR-01 入口与面板 | TC-INT-09/10/12、TC-PROTO-01~12、TC-E2E-01、TC-E2E-06、TC-RENDER-01~03 |
| FR-02 仓库与路径 | TC-GIT-16/17、TC-PROTO-02、TC-RAPI-02/03、TC-E2E-01 |
| FR-03 引擎与模型 | TC-ENG-01~16、TC-PROTO-07/13/14、TC-E2E-02/03、TC-CFG-01~05、TC-PROTO-16~19、TC-CFG-07~12 |
| FR-03 Codex 模型目录下拉（v3.6.8，方案确认） | TC-PROTO-16~19、TC-CFG-07~12；生产实现后补 TC-E2E-07 真实 DSH 渲染冒烟 |
| FR-17 本地审查三分区工作台（v3.6.9，方案确认） | TC-LOCAL-01~08；生产实现后补真实 DSH 渲染冒烟（§17）与 TDZ 静态门禁 |
| FR-04 审查输出与严重级别 | TC-REV-01~16 |
| FR-05 自动修复 | TC-FIX-01~11、15~20 |
| FR-06 测试、提交、推送 | TC-FIX-12~14、TC-GIT-01~03、16 |
| FR-07 合并确认与防漂移 | TC-GIT-04~15、TC-PROTO-05/06、TC-E2E-04 |
| FR-08 取消、持久化、并发 | TC-ST-01~12、TC-ENG-14 |
| FR-09 工具与命令（默认关闭） | TC-INT-01~14、TC-E2E-02~04 |
| FR-10 配置与安全 | TC-ENG-04~07、TC-ENG-15~17、TC-PROTO-13、TC-FIX-02~05、TC-GIT-04/06~09、TC-ST-11、TC-CFG-01~05 |
| FR-11 内置 PR 卡片审查动作与选中 PR 作用域 | TC-MPR-01~05、TC-PR-13~15、TC-PRAPI-04/05、TC-PROTO-15 |
| FR-15 非阻塞建议手动定向修复（v3.6.0，已实现） | TC-ADV-01~20、TC-E2E-06、TC-RENDER-01~03 |
| 非功能/可访问性/性能 | TC-ST-05/09/11/12、TC-REV-11/13、TC-PROTO-10~12、TC-RENDER-01~03 |

## 11. 远程 PR 审查服务（PR-REVIEW，v1.2 增补；v1.4 兼容只读与自动修复）

> 自动化：`codex-review/test/pr-review.test.mjs`（15 个场景，全部通过）。真实环境证据见 [TEST_REPORT.md](./TEST_REPORT.md)。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-PR-01 | P0 | 无 Codex 自动回退 DSH 审查 PR | 禁用 Codex 探测，mock Forge 返回 PR，mock `ctx.llm.stream` 返回 findings（含 `suggested fix` 别名） | 实际引擎为 DSH；别名规范化为 `suggestion`；仅 blocker/high 阻塞；提示含不可信数据边界 | `PR dsh fallback + normalization + prompt boundary` |
| TC-PR-02 | P0 | 仅非阻塞建议通过 | PR 返回 medium/low findings | `status=clean`、verdict=clean、findings 保留为非阻塞建议 | `PR advisory-only PR passes` |
| TC-PR-03 | P0 | 有 Codex 时优先 Codex，参数只读且永不 bypass | auto 模式，Codex 可用；配置 `allowReviewBypass=true` | 选择 Codex；含 `--ephemeral -s read-only --skip-git-repo-check`，`allowBypass=false` | `PR auto prefers Codex + hardened read-only args` |
| TC-PR-04 | P0 | Codex `-o` 结果文件与真实 spawn/stdin | 假 `codex.exe` 从 `-o` 写结果；另测 37,321 字符 prompt | 正确读取 JSON；prompt 不经 argv，经 stdin 传入，参数 11 个 | `PR Codex -o output file`、`PR real spawn + large prompt over stdin` |
| TC-PR-05 | P0 | Forge 只读错误映射 | `changeRequestFromUrl` 返回 not-found / rate-limited；diff 为空 | `blocked` 且有明确中文错误，不伪造通过 | `PR forge error: not-found / rate-limited / empty-diff` |
| TC-PR-06 | P1 | PR 描述读取失败非致命 | `readDescription` 返回 failure | 审查继续完成并记录描述读取失败日志 | `PR description failure is non-fatal` |
| TC-PR-07 | P1 | 超大 PR 截断与提示 | diff >80,000、description >8,000 字符 | 截断到预算，状态/摘要/界面含“已截断，仅覆盖可见部分”提示 | `PR context truncation is bounded` |
| TC-PR-08 | P0 | 输入校验与服务不可用 | 非法链接、空 diff、缺 Forge/LLM、引擎不可用 | 拒绝启动并返回可读错误；不留 running 假状态 | `PR validation and unavailable services` |
| TC-PR-09 | P0 | 等待、重复启动、取消与重跑 | 运行中再次 start；status waitSeconds；cancel；完成后重跑 | 重复启动拒绝；等待返回终态；取消终止并进入 cancelled；可重跑 | `PR wait + duplicate rejection + cancel + rerun` |
| TC-PR-10 | P1 | 读取阶段取消 | 在 Forge fetch 挂起时取消 | 及时进入 cancelled，不发起模型调用 | `PR cancel during Forge fetch` |
| TC-PR-11 | P1 | 状态持久化与中断恢复 | 写入运行中状态后重新加载服务 | 旧 running 标记 interrupted，可重新发起 | `PR state persistence + interrupted recovery` |
| TC-PR-12 | P0 | 插件卸载/重载清理 | 任务运行时 dispose | 中止运行中 PR 任务，不遗留子进程或轮询 | `PR dispose aborts running PR jobs` |
| TC-PR-13 | P0 | 代码审查页识别 PR 后默认自动开始，手动入口保留 | 打开 DSH 左侧「代码审查」，选中或粘贴 PR（`owner/repo #N`/`owner/repo!N`/完整 URL）；分别在默认状态与取消勾选「自动审查」时观察右下角 | 默认自动调用同源 `auto`，无需二次点击；取消勾选后只展开非模态抽屉并展示状态/空状态，点击「开始审查」调用同源 `start`。手动按钮始终存在；不发送 slash command；收起后胶囊保留状态 | `test/pr-api.test.mjs`、`test/pr-detect.test.mjs`、`test/prototype.test.mjs`；真实 GUI 复验见测试报告 |
| TC-PR-14 | P0 | 代码审查页激活状态识别 | 切换 DSH 左侧导航到/离开「代码审查」，观察插件抽屉 | `layout.activePanelId` 为 `forge-review` 或侧栏「代码审查」处于 `aria-current/aria-selected/active` 时显示抽屉；离开页面后隐藏；DOM 变化和定时轮询均可触发更新 | `test/pr-detect.test.mjs` active fallback 用例；`test/pr-api.test.mjs` 静态契约 |
| TC-PR-15 | P0 | PR 抽屉历史状态与渲染隔离 | 打开代码审查页 PR 抽屉，点击「审查历史」再返回；另在客户端组件注入渲染异常 | 抽屉在代码审查页稳定出现；历史列表/详情可见且「返回当前审查」恢复当前状态；组件渲染异常显示为抽屉内可读错误，不让整个浮层被 slot 静默移除，也不影响普通对话 | `test/pr-detect.test.mjs`；真实 GUI 复验见测试报告 |
| TC-PR-16 | P0 | PR 审查弹窗只在代码审查页显示 | 打开任意普通对话页；切换到代码审查页但不选中 PR；检测到 PR 后再切回普通对话；点击内置卡片「Codex 审查」后切页并返回 | 普通对话页不出现 PR 抽屉或启动胶囊；代码审查页无 PR 时只显示收起的启动按钮；检测到 PR 或点击卡片动作后抽屉展开；离开代码审查页后无论自动检测还是显式选中，抽屉与胶囊都隐藏，后台任务继续；返回后恢复原状态 | `test/pr-detect.test.mjs`：`PR overlay renders only on the code-review page`；真实 GUI 复验见测试报告 |
| TC-MPR-01 | P0 | 内置 PR 卡片审查动作 | 在代码审查页依次选中/粘贴两个不同 PR，或打开含历史 PR 的页面 | Forge 自带 PR 列表显示所有 PR，每个卡片含状态、标题/编号和「Codex 审查」按钮；右侧抽屉不含评审列表 | `test/pr-detect.test.mjs`；真实 GUI 复验见测试报告 |
| TC-MPR-02 | P0 | 点击卡片动作限定当前审查目标 | 一个 PR 已运行、另一个未审查；点击未审查卡片的「Codex 审查」 | 通过 `codex-review:select-pr` 设置唯一显式 URL；自动/手动审查只作用于该 PR；4 秒轮询刷新状态，切换不取消已在运行的任务 | `test/pr-detect.test.mjs`、`test/pr-api.test.mjs` |
| TC-MPR-03 | P0 | PR URL 规范化去重 | 同一 PR 分别以完整 URL、末尾 `/`、`owner/repo#N/`、`owner/repo!N/` 出现 | 统一为同一规范化 URL；审查状态只保留一行；`codex-review:prUrls` 中也只保存规范化 URL | `test/pr-detect.test.mjs`：`PR URLs with trailing slashes normalize to one canonical URL` |
| TC-MPR-05 | P0 | 完整 PR URL 的查询参数与子页面去重 | 同一 PR 分别以 `/pull/43`、`/pull/43/files`、`/pull/43?notification_referrer_id=...`、`/pull/43/commits/<sha>#discussion` 出现 | 全部归一化到同一 PR URL；审查状态只保留一行；从 GitHub 通知或评论区复制的链接不会生成重复任务 | `test/pr-detect.test.mjs`：`full PR URLs ignore query strings and review subpages` |
| TC-MPR-04 | P1 | 历史 PR 自动进入审查状态 | 打开代码审查页，等待历史 API 返回 | 历史中的 PR 自动加入审查状态，历史加载失败不影响手动链接与当前选中 PR | `test/pr-detect.test.mjs`；`test/history.test.mjs` |
| TC-MPR-06 | P0 | 浮层内不再显示并行列表 | 打开代码审查页并展开自动审查抽屉 | 抽屉只显示当前 PR 的操作、模型设置与历史；不存在「评审列表」文本、每项「审查」按钮或并行后台启动入口 | `test/pr-detect.test.mjs`；真实 GUI 复验见测试报告 |
| TC-MPR-07 | P0 | 显式选择 PR 优先于 DOM 检测 | 左侧点击 PR A，页面 DOM 仍检测到 PR B | 自动审查调用 `auto` 使用 PR A 的 URL；不会因 DOM 检测自动切到 PR B | `test/pr-api.test.mjs`：`pr-api.test.mjs` `autoTarget` 契约 |
| TC-UI-01 | P0 | 审查模型下拉框主题一致 | 在真实 DSH 深色主题打开本地浮层与 PR 抽屉，分别展开「审查引擎」「DSH 审查模型」 | 控件与 option 的文字/背景均使用 `--dsw-alias-label-primary`、`--dsw-alias-bg-layer-2`、`--dsw-alias-border-l2`（带 Canvas 回退）；文字清晰可读，展开列表不出现白底浅字 | `test/review-config.test.mjs`：`model pickers use theme-aware select and option styles`；真实 GUI 复验见测试报告 |

## 11.1 PR 面板内嵌右侧栏 tab（v3.0 新增；v3.0.1 补打开入口）

> **历史说明（2026-12-20）**：本节 TC-EMBED 系列是 v3.0 右侧栏 tab 方案的旧用例，已被当前实现取代。当前版本把双 Tab 面板内嵌到 PR 详情原生右栏 `<aside>`，不注册独立右栏 tab；相关契约由 `test/dock-panel.test.mjs`、`test/pr-detect.test.mjs`、`test/review-stepper.test.mjs`、`test/package.test.mjs` 覆盖。当前发布默认只读，自动修复必须显式开启。

> 对应设计：[PR审查面板内嵌方案设计.md](./PR审查面板内嵌方案设计.md)。静态契约：`test/pr-detect.test.mjs`（15 项全过）。真机 GUI 验收为人工复核项，本轮尚未执行。

| 编号 | 优先级 | 用例名称 | 前置/步骤 | 预期结果 | 对应自动化 |
| --- | --- | --- | --- | --- | --- |
| TC-EMBED-00 | P0 | 点击 PR 卡片按钮打开右栏 tab（v3.0.1） | 在代码审查页点击目标 PR 卡片的「用 Codex 审查 / 状态徽标」按钮 | 该 PR 被登记并选中为当前目标，右侧栏自动打开并切到「代码审查」tab（调用 `sidebarRight.openTab('codex-review')`），无需从右栏「+」号菜单里找；若 ctx 未就绪仍有 console.warn 且徽标状态正常 | 真机 GUI 复核 |
| TC-EMBED-01 | P0 | 卡片状态徽标与右侧栏 tab 出现 | 在代码审查页打开含 PR 的 Forge 评审页 | 每个 PR 卡片头部显示审查状态徽标（未审查/审查中/阻塞/通过）；右侧栏出现「代码审查」tab，与出厂「审查」「变更」并列 | `test/pr-detect.test.mjs`：卡片动作静态契约；真机 GUI 复核 |
| TC-EMBED-02 | P0 | 同平台切 PR 面板重载 | 打开 PR #A 的「代码审查」tab，切到同平台 PR #B | tab 显示 #B 的 URL 与状态，不再显示 #A；卡片挂载自动登记新 `ownerProps.url` | `test/pr-detect.test.mjs`：PR 身份规范化/卡片登记；真机 GUI 复核 |
| TC-EMBED-03 | P0 | 跨平台切 PR 无残留 | 从 GitHub PR 切到 GitLab MR | tab 显示新 MR URL/状态，无旧 PR 残留；`normalizePrUrl` 归一 GitHub `/pull/N` 与 GitLab `!N` | `test/pr-detect.test.mjs`：GitHub/GitLab 识别用例；真机 GUI 复核 |
| TC-EMBED-04 | P0 | tab 内操作与徽标同步 | 在「代码审查」tab 点「重新审查/刷新状态」 | 面板与卡片徽标同步更新为最新状态 | `test/pr-detect.test.mjs`：显式选中优先、状态隔离；真机 GUI 复核 |
| TC-EMBED-05 | P1 | 非 PR 会话空态 | 打开无关联 PR 的会话右侧栏 | 「代码审查」tab 显示“当前会话无关联 PR”友好空态，不报错、不占用对话区 | 真机 GUI 复核 |
| TC-EMBED-06 | P0 | 旧浮窗默认不出现 | 全新配置（无 `localStorage` 开关）下打开代码审查页 | 右下角不再出现审查抽屉/启动胶囊；审查面板只在右侧栏 tab 呈现 | `test/pr-detect.test.mjs`：浮窗渲染隔离；真机 GUI 复核 |
| TC-EMBED-07 | P1 | 旧浮窗回退开关 | 设置 `localStorage.codex-review:legacyOverlay='1'` 后重载插件，打开代码审查页 | 恢复 `shell.overlay → PrOverlay` 注册，旧抽屉行为与改造前一致 | 真机 GUI 复核 |

## 12. PR 审查 Host API（PR-API，v1.3 增补；v1.4 回归）

> 自动化：`codex-review/test/pr-api.test.mjs`（16 个场景，全部通过；v3.5 新增 `continue` 动作分发与 409 冲突映射；v3.6.0 新增 `fix-advisory` 动作分发、参数校验与错误映射）。使用真实本地 HTTP 服务、模拟 Forge 与可取消的延迟模拟 DSH 流，不调用真实模型或托管平台；真实 GUI 验收见 [TEST_REPORT.md](./TEST_REPORT.md)。v3.6.0 `fix-advisory` 的覆盖情况见第 18 节 `TC-ADV-03`。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-PRAPI-01 | P0 | 注册受认证的同源路由 | 调用 `registerPrApiRoute(ctx, service)` 并运行 effect/disposer | `ctx.inject` 依赖 `webServer`；`webServer.register` 收到 `kind:'exact'`、`path:'/codex-review/pr-api'`、`auth:'required'`、handler；disposer 正确注册并释放 | `registers an exact auth-required route` |
| TC-PRAPI-02 | P0 | 拒绝非 POST 请求 | 对本地 HTTP 路由发 GET | 返回 405、`Allow: POST`、`Cache-Control: no-store`、`X-Content-Type-Options: nosniff`、`ok:false` | `rejects non-POST with 405 and Allow: POST` |
| TC-PRAPI-03 | P0 | 校验媒体类型、JSON 结构、链接与模型选择 | 依次提交 text/plain、空体、坏 JSON、数组、未知 action、缺 URL、坏 modelSelection、非法 URL、超过 32KB 的请求体；查询/取消不存在的任务 | 分别得到 415、400（各类非法输入）、413；无记录 state 返回 200 且 `snapshot:null`；无记录 cancel 返回 404；不创建后台任务 | `validates method, content type, body size, JSON shape, URL and unknown actions` |
| TC-PRAPI-04 | P0 | 并发自动请求合并并透传模型选择 | 同一 PR 同时发出两个 `auto`，Forge/LLM 延迟返回，模型选择为 `{provider:'fake-provider',model:'fake-model',reasoningEffort:'medium'}` | 两个响应共享同一 jobId 且初始为 running；只读取一次 `fetchChecks`、只调用一次 `llm.stream`；流请求收到 provider/model/reasoningEffort | `concurrent auto requests share one job and forward modelSelection` |
| TC-PRAPI-05 | P0 | 运行中显式重新审查被拒绝 | 自动任务运行中发送 `start` | 返回 409、`error.code='conflict'`，不打断或重复启动原任务 | `explicit start returns 409 while automatic review is running` |
| TC-PRAPI-06 | P0 | 查询到完整终态快照 | 等待任务结束并调用 `state` | 200；`status=issues_found`；findings=1、blockingFindings=1；jobId 与自动任务一致 | `state endpoint exposes the completed snapshot` |
| TC-PRAPI-07 | P0 | 同 head 已完成时复用缓存 | 同一 PR、同一 head 再次 `auto` | 返回原 jobId 与 `issues_found`；仅再次检查 head，不重新 diff、不重新调用 LLM | `auto reuses a completed review for the same head SHA` |
| TC-PRAPI-08 | P0 | head 更新后自动审查新提交 | 修改模拟 Forge 的 head SHA，再发 `auto` 并等待终态 | 新 jobId；新任务 running→issues_found；PR head 为新值；diff 与 LLM 各增加一次调用 | `auto starts a new review when the PR head changes` |
| TC-PRAPI-09 | P0 | 取消中止运行并防止自动循环 | 运行中调用 `cancel`，再调用 `auto` | cancel 后 `status=cancelled`；随后 auto 仍返回同一 cancelled 任务，不增加 LLM 调用、不自动重跑 | `cancel endpoint stops the job and auto does not loop after cancellation` |
| TC-PRAPI-10 | P0 | 取消后显式重试 | cancelled 终态下调用 `start`，再取消新任务 | 产生新 jobId、新任务 running；可再次取消且收敛到 cancelled | `explicit start retries after cancellation` |
| TC-PRAPI-11 | P0 | Forge 临时失败保持终态 | 令 `fetchChecks` 失败后自动启动并等待；再次 auto | 首次终态 blocked 且有可读错误；后续 auto 返回同一 blocked 任务，不自动无限重试 | `failed auto review stays terminal until explicit retry` |
| TC-PRAPI-12 | P0 | head 检查异常时保留已完成缓存 | 完成审查后令 head 检查抛错，再发 `auto` | 仍返回已完成 `issues_found` 与原 jobId；不额外调用 LLM，也不把有效缓存误报为失败 | `head-check failure keeps the last completed review` |
| TC-PRAPI-13 | P0 | 客户端手动/自动入口与同源静态契约 | 静态检查 `client.js` | 使用同源 `/codex-review/pr-api` + `credentials:'same-origin'`；自动审查偏好默认开（`localStorage.getItem('codex-review:prAuto') !== '0'`），识别 PR 后调用 `prApi('auto', detectedUrl, selection)`；手动按钮调用 `prApi('start', target, selection, {autoFix})`；存在「开始审查」「自动审查」「发现问题后自动修复」控件；`aria-modal='false'`；不存在 `pr-backdrop` 与 `runPrCommand`；包含 `computeReviewActive`/`codeReviewNavIsActive` 页面激活回退 | `client auto-start uses same-origin API and non-modal drawer` |
| TC-PRAPI-14 | P0 | 继续修复动作分发与冲突映射 | POST `action:'continue'` 且 `continuePr` 返回成功；再令 `continuePr` 抛出非 `max_rounds` 的状态冲突 | 成功时原样返回 `{ ok:true, snapshot }` 且只调用 `continuePr(url)` 一次；冲突映射为 HTTP 409、`error.code='conflict'`，不修改任务 | `continue action dispatches to continuePr and maps invalid state to 409` |

## 13. PR 自动修复与审查说明（PR-AUTOFIX，v1.4 新增）

> 自动化：`codex-review/test/pr-autofix.test.mjs`（9 个场景，全部通过）。v3.4 起审查说明正文改用「问题与处理结果」表 + 「审查与修复记录」逐轮列表，TC-PRAF-01/05/06/07/08 的评论断言同步更新，仍保留署名与幂等更新验证。使用真实本地 bare Git 远端与真实 clone/commit/push，模拟 Forge `submitReview` 与可取消的 DSH 模型流；不调用真实模型或托管平台，不访问真实远端。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-PRAF-01 | P0 | 显式开启自动修复后的闭环并发布完整审查说明 | 显式配置 `prAutoFix:true`（或 API `autoFix:true`）发起 PR 审查，模拟首轮 1 个 high 问题、修复后复审 clean；Forge mock 接收评论。默认 `false` 时只读由 TC-PRAF-02 覆盖 | 隔离副本修改文件→仅暂存本轮实际改动文件→提交→普通 push 到源分支→复审 clean；远端分支包含修复且新增提交由插件产生；`fixRounds` 长度 1、`reviewRounds` 至少 2；`commentStatus=published`，评论 `event=comment`、`kind=review`、`headSha` 等于最终修复提交；正文含总结、修复轮次、问题清单、已修复状态与署名 | `explicitly enabled auto-fix closes the loop and publishes a full review comment` |
| TC-PRAF-02 | P0 | 手动只读审查仍发布审查说明 | 显式 `autoFix:false` 发起（等价手动关闭「发现问题后自动修复」） | `status=issues_found`、`fixRounds=0`；不提交、不推送、远端 head 不变；仍发布审查说明，`commentStatus=published` | `manual read-only review is preserved and publishes the explanation` |
| TC-PRAF-03 | P1 | 评论发布失败不改变审查结论 | 审查得到 clean 后，mock `submitReview` 返回失败 | `status=clean`；`commentStatus=failed` 且 `commentError` 含平台错误（如 `failed: HTTP 502 Bad Gateway`）；`commentUrl=null`、`commenting=false`；审查说明正文仍生成 | `comment failure is reported without changing the clean verdict` |
| TC-PRAF-04 | P1 | 评论结果未知需人工确认 | 审查得到 clean 后，mock `submitReview` 返回无法识别的结果 | `status=clean`；`commentStatus=unknown`；`commentError` 提示用户到评论区确认是否已发布；`commenting=false` | `unknown comment result is surfaced for manual confirmation` |
| TC-PRAF-05 | P0 | 修复轮次耗尽后发布未解决问题 | `maxRounds=1`，首轮修复后复审仍有阻塞问题 | 不再修复；`status=max_rounds`；`fixRounds=1`；评论仍发布，问题清单标注未解决/仍需处理 | `exhausted fix rounds publish final unresolved findings` |
| TC-PRAF-06 | P0 | 推送失败保留本地提交并说明 | 将源远端改为不可写/非 bare 使 push 失败 | `status=push_failed`；隔离副本保留本地修复提交；`commentStatus=published`，正文说明推送失败且包含本地提交信息 | `push failure keeps local commit and reports it in the PR comment` |
| TC-PRAF-07 | P0 | 修复无有效改动安全停止 | 模型返回空 edits/不产生文件差异 | 不提交不推送；`status=blocked`；仍发布审查说明解释无有效改动 | `a fix with no effective change stops safely and still publishes the explanation` |
| TC-PRAF-08 | P0 | head SHA 不一致在修复前中止 | 克隆后远端源分支 head 与审查快照 `headSha` 不同 | 不修改文件、不提交、不推送；`status=blocked`；仍发布说明（如已有审查轮次） | `head SHA mismatch aborts before any fix or push` |
| TC-PRAF-09 | P1 | 关闭评论不改变审查流程 | `prComment:false`，完成一次 clean 审查 | 不调用 `submitReview`；`commentStatus=disabled`；`commenting=false`；审查结论仍为 clean | `prComment=false skips publishing without affecting review` |

## 14. 本地审查 Host API（REVIEW-API，v1.7 新增）

> 自动化：`codex-review/test/review-api.test.mjs`（7 个场景，全部通过）。使用真实本地 HTTP 服务与模拟服务，验证本地审查浮层不再通过 slash command 污染会话。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-RAPI-01 | P0 | 注册受认证的同源路由 | 调用 `registerReviewApiRoute(ctx, service)` 并运行 effect/disposer | `ctx.inject` 依赖 `webServer`；`webServer.register` 收到 `kind:'exact'`、`path:'/codex-review/api'`、`auth:'required'`；disposer 正确释放 | `registers an exact auth-required route` |
| TC-RAPI-02 | P0 | state 返回快照并支持显式 repoPath | POST `state` 带仓库路径 | 200；返回 `ok:true` 与 service 快照；显式 repoPath 透传 | `returns state snapshot with explicit repo path` |
| TC-RAPI-03 | P0 | 非 Git 仓库映射为 400 | 对普通目录 POST `start` | 400；`error.message` 含中文 Git 仓库/仓库路径指引；不创建任务、不进入会话转录 | `maps non-Git repository errors to 400` |
| TC-RAPI-04 | P0 | start 透传选项与模型选择 | POST `start` 带 scope/repoPath/modelSelection | service 收到全部参数；返回快照；错误路径不抛出未捕获异常 | `forwards start options and model selection` |
| TC-RAPI-05 | P0 | merge 必须二次确认 | 对 `awaiting_merge` POST `merge`；分别不带/带 `confirmed:true` | 未确认返回 400 且不合并；确认后调用 service.merge 并返回终态快照 | `requires explicit merge confirmation` |
| TC-RAPI-06 | P0 | cancel/skip 可路由 | 对运行中和 awaiting_merge 分别 POST `cancel`/`skip` | 返回更新后的快照；无副作用不一致 | `handles cancel and skip` |
| TC-RAPI-07 | P0 | 客户端与入口默认隐藏聊天控件 | 静态检查 `client.js`、`index.js` | `client.js` 无 `remote.commands`、无 `/codex-review state/start`；`index.js` 有 `config.exposeChatControls !== true` 早退 | `client and entry avoid chat-visible controls by default` |

## 15. 审查模型可见配置（CFG，v2.1 新增；v2.2 补充目录加载回归）

> 自动化：`codex-review/test/review-config.test.mjs`（6 个场景，全部通过）。验证两处面板都能显示并保存审查模型，且保存只影响后续审查，不改写当前会话模型。v3.6.8 起 Codex 模型由真目录下拉选择，新增 TC-CFG-07~12（方案确认阶段，生产实现待开发；其中降级与两端共享场景已在 `docs/prototype.html` v2.8.0 由 `test/prototype.test.mjs` 真实浏览器覆盖，见第 26 节）。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-CFG-01 | P0 | 默认配置可见 | 调用 `service.getReviewConfig()` | 返回 `engine:'auto'`、`model:''`、`reviewModelSelection` 为空对象；不返回密钥或内部字段 | `exposes explicit default review config` |
| TC-CFG-02 | P0 | 校验并持久化模型设置 | `updateReviewConfig({engine:'dsh',model:'',reviewModelSelection:{provider:'p',model:'m',reasoningEffort:'high'}}, io)`；再传非法 engine/超长字段 | 合法值经 `configEditor.edit(entry, updater)` 持久化且内存同步；非法 engine 报“审查引擎无效”；超长 model/provider 被拒绝 | `validates and persists model settings` |
| TC-CFG-03 | P0 | 两个 Host API 支持 config action | 分别对 `/codex-review/api` 与 `/codex-review/pr-api` POST `config` | 都返回 `ok:true` 与保存后的配置；非法字段返回 400；不创建审查任务 | `config action works through both review APIs` |
| TC-CFG-04 | P0 | 配置模型覆盖临时选择 | 配置 `reviewModelSelection:{provider:'cfg',model:'cfg-model'}`；请求另带 `modelSelection:{provider:'chat',model:'chat-model'}` 发起审查 | 实际 DSH 审查请求使用 `cfg/cfg-model`；未配置时才使用请求中的 `chat/chat-model` | `configured review model overrides transient selection` |
| TC-CFG-05 | P0 | 两处面板都有可见设置 | 静态检查 `client.js` | 本地浮层与 PR 抽屉都渲染 `ModelSettings`，包含引擎下拉、Codex 模型输入、DSH provider/model/reasoningEffort 输入、保存按钮与“下次审查生效”提示；两处 `start/auto` 请求都携带保存的 engine/model | `client exposes model settings in both panels` |
| TC-CFG-06 | P0 | PR 抽屉正确解析会话 ID | 静态检查 `client.js` 的 PR overlay | 从 `uiSession.current` 快照的 `binding.props.sessionId` 读取 SessionId，并以此调用 `loadReviewModelOptions`；不再把 renderer `key` 当作 SessionId | `PR drawer resolves session id from uiSession props` |
| TC-CFG-07 | P0 | Codex 目录来源与去重（v3.6.8，待实现） | 读取 `codex-app-server model/list` 目录 | 返回真实 CLI 目录；按 slug 去重、过滤隐藏/内部型号；`model` 留空表示跟随默认；目录读取不额外调用模型、不发送代码 | 待生产实现（原型已演示） |
| TC-CFG-08 | P0 | 三态选项与保存语义（v3.6.8，待实现） | 打开两处面板的模型设置 | 「跟随 CLI 默认」为默认项且 `model=''` 不传 `-m`；目录模型写入 `model` 并传 `-m <slug>`；自定义项校验非空、无空白 | 待生产实现（prototype.test 已覆盖） |
| TC-CFG-09 | P0 | 目录加载失败降级（v3.6.8，待实现） | 注入目录加载失败、缓存成功、完全不可用 | 失败回退上次成功缓存并标注时间；完全不可用不编造默认、保留已保存选择并明确提示；不阻断配置保存与其他引擎 | 待生产实现（prototype.test 已覆盖） |
| TC-CFG-10 | P0 | 两处面板共享配置（v3.6.8，待实现） | 主面板保存；PR 抽屉保存；切 DSH-only 后切回 | 任一处保存两端即时一致；DSH-only 禁用 Codex 下拉但保留值，切回后恢复 | 待生产实现（prototype.test 已覆盖） |
| TC-CFG-11 | P1 | 快照 model 与目录解析（v3.6.8，待实现） | 跟随默认/显式/自定义三种方式分别审查 | 快照 `model` 分别为空/slug/自定义 slug；展示名来自目录，目录不可用回退 slug 本身；配置保存后下一次审查生效，当前快照不改写 | 待生产实现 |
| TC-CFG-12 | P0 | 改动渲染后的真实 DSH 冒烟（v3.6.8，强制门禁） | 生产实现后同步插件到隔离 DSH，打开本地面板与 PR dock，展开模型设置、切换下拉、保存并切 Tab | 面板实际挂载可见、下拉与保存可用，`consoleErrors:[]`，无 TDZ / `slot entry crashed`；未触发真实模型或写入 | 待生产实现（见 §17 门禁） |

## 16. 审查轮次问题追踪与日志可读性（TL，v3.4 新增；v3.5 补充继续修复与排序）

> 设计依据：`docs/审查轮次与日志优化设计.md`；交互原型：`docs/审查轮次与日志原型.html`。自动化：`test/review-ledger.test.mjs`（22 项：纯函数台账、旧快照迁移、日志事件/保留策略/分组）、`test/review-ledger-service.test.mjs`（服务集成与七场景：passed、push_failed、fixing、round2、max_rounds、manual、continue）、`test/dock-panel.test.mjs`（16 项：主面板源码/视图断言、排序、继续修复按钮与原型交互）、`test/pr-api.test.mjs`（15 项：含 continue 分发与 409）。以下为已确认口径：阻塞项与非阻塞建议统一按「修复后复审未再报告」判定已解决；时间线默认全部展开；修复卡不展开模型原文；PR 评论同步随本期交付；日志同时保留分段开关与单事件技术详情；轮次用尽后可在同一任务追加修复预算（每次 +3、单任务上限 10）。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-TL-01 | P0 | 两轮复审通过（passed） | 首轮发现 #1 中、#2 中、#3 高；修复推送 #3 后第 2 轮复审只报告 #1；复审 headSha 为修复提交 | 第 1 轮 3 条全部保留；#3、#2 为 `resolved`，说明含「第 2 轮复审未再报告」；#1 为 `advisory`；第 2 轮卡片结论为复审通过并保留 #1；汇总含「已解决 2」「建议 1」；`logs` 兼容镜像与 `logEvents` 均存在 | `passed: two rounds keep history and resolve unreported issues by re-review` |
| TC-TL-02 | P0 | 推送失败（push_failed） | 首轮 #3 高阻塞，修复提交已生成但 push 失败；流程停止并发布评论 | #3 为 `unresolved` 且 `reason='push_failed'`，不得为 `resolved` 或 `pending_review`；`fixRounds[0].status='push_failed'`、`pushed=false`、保留 `commitSha`；评论含推送失败原因、本地短 sha 与尚未复审；日志 error 事件含中文原因、detail 原始 git 报错进 technical | `push_failed: unresolved blocking issue is never marked resolved` |
| TC-TL-03 | P0 | 修复进行中（fixing） | 首轮 #3 阻塞，进入自动修复；在模型返回前读取快照 | #3 为 `fixing`；`fixRounds[0].status='running'`；修复卡步骤含运行中；汇总含「修复中 1」「建议 2」；日志最后一个事件为 running；同一事件完成后原地更新、事件数不增加 | `fixing: issues and fix card show running state and finalize in place` |
| TC-TL-04 | P0 | 第 2 轮仍存在并新增（round2） | 第 1 轮 #3 高阻塞；修复推送；第 2 轮再次报告 #3（标题轻微改写）并新增 #4 高阻塞；第 2 轮修复开始 | #3 沿用原编号，状态 `fixing`，说明含「第 2 轮复审再次报告」；#4 新编号且 `fixing`；#2 `resolved`；#1 `advisory`；第 1 轮卡片仍在；汇总含「修复中 2」「已解决 1」「建议 1」 | `round2: recurring issue keeps number, new issue gets new number` |
| TC-TL-05 | P0 | 轮次用尽（max_rounds） | maxRounds=1，首轮修复推送后复审仍报告 #3 阻塞 | #3 为 `still_open` 且 `reason='max_rounds'`；流程结束；评论含「仍存在」或「未解决」；日志 warning 含「已达到最大修复轮次（M 轮），仍有 K 个阻塞问题」，detail 提示可继续修复追加轮次或人工处理 | `max_rounds: exhausted flow keeps still_open issues and reports warning` |
| TC-TL-06 | P0 | 匹配单测 | 同标题不同行号/级别；轻微改写；同文件不同行号小改；不同文件同标题；无文件标题；空台账 | 同标题沿用编号；轻微改写（Dice≥阈值）沿用编号并保留首次标题、新措辞进 aliases；不同文件同标题→新编号；无文件同标题→沿用；同一轮重复报告只匹配一次并新建第二条；新编号从 1 递增不复用 | `标题与路径归一化`、`相似度阈值：同义改写可匹配，不同问题不匹配`、`匹配规则：同文件+标题/行号阈值，缺文件需更高相似度`、`多轮编号稳定：连续 5 轮改写标题不新增编号` |
| TC-TL-07 | P0 | 状态机单测 | 覆盖阻塞/非阻塞首次报告、beginFix、推送成功、推送失败、修复失败/取消/中断、复审未再报告、复审再次报告阻塞/变为非阻塞、同 headSha 重复审查、轮次用尽、终态收敛 | 每一行转移符合 FR-13；未推送/取消/中断/轮次用尽不得 `resolved`；同一 `headSha` 重复审查不算复审；`pending_review` 只在推送成功后出现；`resolved` 仅由有复审证据的后续轮次产生 | `review-ledger.test.mjs` 中 `首轮记录…`、`同一提交重复审查…`、`完整通过链路…`、`只有已推送修复后的新提交复审才能标绿`、`推送失败…`、`修复中与暂停…`、`达到最大修复轮次…`、`取消/中断收口…`、`修复未产生改动…`、`已解决的问题在后续复审再次出现…`、`decorateRounds…` |
| TC-TL-08 | P0 | 日志主文案不混入原始输出 | mock `runCodex` 输出英文 stdout/stderr/JSON 与错误；检查事件 text/detail/next 与 technical | 主文案为中文短句，不含原始英文/JSON 行；原始内容经清洗保留在 `technical`（超长只留尾部）；level 正确；fallback 等事件保留旧关键词；`logs` 兼容镜像仍含既有测试所需关键词 | `日志事件：主文案保持中文可读，原始输出只进 technical 并脱敏`；服务级 `push_failed`（主文案中文、Git 报错仅在 technical）与 `max_rounds` |
| TC-TL-09 | P0 | 日志排序与保留策略 | 构造 23:59:58 与 00:00:02 的事件；超过 maxLogEvents；technical 超过 maxTechnicalChars；技术总量超 256KB | 排序按 `seq` 而非时间字符串；超限丢最旧事件但保留进行中/终态/每组首尾/全部 error；technical 超 6000 保留尾部并 `technicalTruncated=true`；总量超限清理最旧 technical | `日志保留策略：按 seq 排序，超限保留首尾/进行中/error，技术输出只留尾部`（技术总量上限由实现常量 `MAX_TECHNICAL_TOTAL_BYTES=256KB` 控制，单测覆盖单事件尾部截断与总量清理） |
| TC-TL-10 | P0 | 旧快照兼容 | 无 `issues/logEvents` 的旧快照：clean、push_failed、max_rounds、无 reviewRounds 的极老快照；分别经迁移与面板视图渲染 | 不抛错；有 reviewRounds 时按轮次/修复重放得到正确状态（push_failed 目标为 unresolved；max_rounds 末轮阻塞为 still_open；clean 未再报告为 resolved）；无 reviewRounds 只显示「当前问题」不编造轮次/已解决；旧 `logs` 回退到「历史记录（旧格式）」分组 | `旧快照迁移：通过链路全部已解决`、`旧快照迁移：推送失败/最大轮次/运行中修复`、`旧快照迁移：issueIds 优先于标题模糊匹配`、`空台账与无问题摘要`；旧日志回退由 `dock-panel.test.mjs` 源码断言 |
| TC-TL-11 | P0 | 兼容旧消费方 | 运行全量既有测试；检查 `snapshot.findings/blockingFindings/logs/phase/status` 语义 | 旧字段语义与结构不变；`logs` 保留关键事件镜像；既有测试全部通过（评论格式断言按新口径同步） | `npm test` 全量回归 |
| TC-TL-12 | P0 | PR 评论同步（已提前至本期） | 分别对 passed、push_failed、max_rounds、issues_found 生成 `buildPrReviewComment` | 标题/总结正确；含「问题与处理结果」表（编号、级别、位置、问题、当前状态）与「审查与修复记录」逐轮列表；已解决写明第 N 轮复审未再报告；推送失败写明原因、本地短 sha、尚未复审；保留 marker、`---` 与署名；同 job 重复生成正文稳定（幂等） | 服务级 `passed`（两轮评论表/逐轮记录/无问题轮次）、`push_failed`（未解决+本地 sha+尚未复审）、`max_rounds`（仍存在）、`manual`（非阻塞建议）对评论正文断言；`pr-autofix`、`pr-pause-resume` 评论断言同步为新口径 |
| TC-TL-13 | P0 | 日志界面与交互 | 面板视图模型对 passed/fixing 日志构建分组；切换关键事件/含技术输出；单条展开；空日志；旧格式；检查修复日志 | 默认只显示关键事件且技术详情折叠；`含技术输出` 展开全部并隐藏单事件按钮；单事件按钮有 `aria-expanded` 正确切换；分组按首事件 seq 排序；事件数=logEvents.length；空态「暂无运行日志」；旧格式回退；`checkFix.logEvents` 或旧 logs 正确并入 | `日志分组：…` 纯函数单测 + `dock-panel.test.mjs` 对主面板源码的分段开关/技术详情/旧格式断言 + 原型无头 Chrome 交互检查 |
| TC-TL-14 | P1 | 视觉与窄栏 | 真实浏览器/原型 359px 宽度下 6 个场景 × 2 个 Tab；深浅主题 | 无横向溢出；文本可读；键盘可操作折叠、技术详情、分段开关、日志 Tab；时间线默认全部展开且卡片可折叠；`max_rounds` 场景底部「继续修复（再给 N 轮）」宽主按钮与次按钮换行排布 | 原型自动检查 + 本次 6 场景×2 Tab 无头实拍（记录于测试报告与 `docs/prototype-shots/`）；真实 DSH 宿主内已复验面板实际渲染与排序/日志 Tab/模型设置交互（v3.5.1，见测试报告 §10）；未在真实宿主内重跑完整 6 场景×2 Tab 截图矩阵 |
| TC-TL-15 | P0 | 审查记录排序 | 打开含多轮审查与修复的记录；查看默认顺序；点击「正序」「倒序」；再次点击当前选项；检查问题状态、折叠状态与状态文件 | 汇总卡头部有「排序：倒序 / 正序」分段控件（`aria-pressed` 正确），**默认倒序**：最新轮次在最上，同一轮内修复卡在该轮审查卡之前；切到正序后为第 1 轮审查 → 第 1 轮修复 → 第 2 轮审查……；排序只改展示顺序，不改问题状态/折叠键/轮次数据，不写状态文件，不产生重复卡片 | `test/dock-panel.test.mjs`：`dock sorts the ledger timeline descending by default and can switch to ascending`（默认状态、构建顺序、分段控件与纯函数行为断言）+ 原型交互检查 |
| TC-TL-16 | P0 | 轮次用尽后同一任务继续修复（continue，v3.5 新增） | `maxRounds=1`、`autoFix=true`，首轮修复推送后复审仍报告 #1 与 #3 阻塞（#2 为非阻塞建议）；流程停在 `max_rounds` 后调用 `continuePr`；再让模型在追加预算内复审通过 | 同一 `jobId`、`maxRounds` 1 → 4、`reviewRounds=3`、`fixRounds=2`；第 2 轮审查不重复调用模型（沿用已保存结论），仅追加 1 次修复与 1 次复审；#1/#3 保留原编号最终 `resolved`，#2 保持编号 `resolved`；历史轮次卡片与 `logEvents` 保留并含「追加 3 轮修复预算：上限 1 → 4 轮」与「沿用第 2 轮审查结论」；PR 评论重新发布且同一 marker 幂等更新；非法状态/只读/自动修复关闭/上限已满/远端 head 已变化均抛冲突且任务不变；追加后的预算仍用尽则再次 `max_rounds`，单任务 10 轮封顶 | `continue: same job extends budget 1 → 4, keeps issue numbers, history and republishes comment`；`pr-api` continue 分发；`dock-panel` 继续修复按钮显示条件与原型交互 |

## 17. 真实 DSH 渲染冒烟门禁（RENDER，v3.5.1 新增；每次测试必跑）

> **为什么单列这一节**：真实 DSH 面板消失事故的根因是 `client.js` 中 `CodexReviewDockPanel` 先读取模块级 `const blockStyle`、后声明，真实 React 渲染时触发 TDZ `ReferenceError`，DSH 捕获后移除了整个 slot。此前 `node --check` 只查语法、模拟单测不执行真实组件、原型测试运行的是独立 HTML 而不是真实 `client.js`，所以全部通过仍然漏掉了线上问题。**经验：UI 改动不能只看静态检查与模拟单测，必须在真实 DSH 运行时让组件真正挂载一次，并检查控制台与面板可见性。** 本节用例为强制门禁，不因改动范围小而跳过。

| 编号 | 优先级 | 频率 | 标题 | 步骤 / 输入 | 期望结果 | 自动化 / 证据映射 |
| --- | --- | --- | --- | --- | --- | --- |
| TC-RENDER-01 | P0 | 每次 `npm test` 自动执行 | 顶层常量先声明后使用（静态 TDZ 防回归） | 在 `codex-review/` 执行 `node test/dock-panel.test.mjs` | `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过：`CodexReviewDockPanel` 函数体内所有顶层 `const`（含 v3.9.1 新增本地状态）均不存在声明前的读取；`npm test` 退出码 0 | `test/dock-panel.test.mjs` 最后一项用例；本用例与 `npm test` 绑定，无需手工触发 |
| TC-RENDER-02 | P0 | 每次测试必跑（完整回归 / 任意 `client.js` 改动 / DSH 升级 / 发布前） | 真实 DSH 中审查面板实际挂载，无运行时异常 | 启动真实或隔离 DSH 并加载当前插件；用真实浏览器（桌面 Chrome/Electron 或经 CDP 的无头 Chrome）打开「代码审查」页 → 选择一个存在审查记录的 PR（如 `strategy #57`）进入 PR 详情；保持 DevTools Console 或 CDP `Runtime.exceptionThrown` / `Runtime.consoleAPICalled` 监听，等待面板渲染 | 1) 面板真实出现在 PR 详情原生右栏，显示当前 PR、状态徽标、轮次时间线/问题编号/汇总或明确的空态；2) 控制台**零** `console.error`/未捕获异常，尤其无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；3) 面板不是被静默移除、不是仅显示 loading；4) 留存控制台无异常截图与面板截图。任一条不满足即本次测试失败 | 实机/隔离 DSH + 无头 Chrome CDP 复验记录见 `docs/TEST_REPORT.md` §10.3；对应 `TC-E2E-06`。事故前此步骤缺失，事故后为强制门禁 |
| TC-RENDER-03 | P0 | 每次测试必跑（同 TC-RENDER-02 同一次会话内完成） | 面板基础交互无异常 | 在 TC-RENDER-02 已打开的面板中依次：点击「正序」/「倒序」；点击「轮次与日志」Tab；切回「代码审查」Tab；点击「模型设置」展开；v3.9.1 起在普通对话本地弹层同样执行上述只读交互并核对仓库路径行存在（不要点击保存/开始/重新审查/终止审查/合并/修复/继续修复等会触发真实模型或写操作的动作） | 排序切换后卡片 DOM 顺序按预期变化（倒序最新在前、正序最早在前）；日志 Tab 正常显示结构化日志或旧格式回退，无异常；模型设置表单正常展开；v3.9.1 本地弹层共享 Dock 结构可见、无 PR-only 卡片/按钮、无 PR 模式切换或 PR 链接输入；全程控制台仍无新增 `console.error` / 未捕获异常；两入口面板保持可见 | 历史实机记录见 `docs/TEST_REPORT.md` §10.3/§70；v3.9.1 双入口真实 DSH 复验须由 QA 记录到报告新章节，不得仅引用旧记录 |

**执行与留证要求**：

1. **固定顺序**：先跑 `npm test`（含 TC-RENDER-01），再跑 TC-RENDER-02/03 的真实 DSH 冒烟；两者都通过才能报告“测试通过”。
2. **环境**：优先使用真实 DSH 桌面窗口；无人值守时可用隔离 DSH 实例 + 无头 Chrome/CDP（不得改动用户真实 profile/PR 数据）。打开页面后先清空/记录起始时间，便于只统计本次渲染产生的错误。
3. **失败处理**：若真实 DSH 冒烟失败，不得以单测/原型测试通过为由放行；保留控制台原始错误、堆栈、截图，修复后同时补一条能复现该异常的回归测试（静态或运行时），再重跑全部门禁。
4. **变更范围不豁免**：即使本次只改服务端、文档或样式，也必须在完整测试时跑 TC-RENDER-02/03；这是对“以后每一次测试都测这一块”的落地口径。

## 18. 非阻塞建议手动定向修复（ADV，v3.6.0 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.0](./PRD.md) FR-15、§7.4、§8.5、§10 验收项 19–23；推送失败后的「重新推送」按 v3.6.11 需求调整扩展到手动定向修复，见第 28 节 `TC-MANUAL-RETRY-01~03`。**状态说明：功能已实现，下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 全绿；`test/pr-advisory-fix.test.mjs` 覆盖成功闭环、复审仍存在、测试失败与入口校验 4 个场景；`test/pr-api.test.mjs` 新增 7b 场景；真实 DSH 隔离冒烟验证 clean 状态按钮、确认弹层打开/取消、日志/模型设置/排序与控制台零异常（详见 [TEST_REPORT.md §19](./TEST_REPORT.md)）。未在真实 PR 点击确认修复或调用真实模型/推送。通用前置条件、独立临时仓库与清理要求沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-ADV-01 | P0 | 入口条件与全轮次按钮可见性 | 构造 PR 任务：最近一次审查 `status='clean'`、无待处理阻塞、`prCommentPending=false`、无运行中流程、check-fix 无活跃写入；台账含 `advisory` #1（首次）与 #2（已尝试手动修复且最新复审仍报告），另以独立夹具包含 `resolved` 与阻塞问题。展开面板查看当前轮与历史轮问题行；再分别令自动修复运行中、等待复审、`prCommentPending=true`、check-fix 活跃写入、任务非 `clean`、请求处理中 | 条件满足时所有轮次的每个 `advisory` 行均显示按钮：历史轮次同一问题显示同一按钮（同一 `issueId` 与文案），当前轮同一问题重复报告仍只有一个按钮；#1 为「修复此建议」，#2 为「再次修复」；`resolved`、阻塞问题不显示；任一条件不满足或请求处理中隐藏或禁用且不可发起；任务 `clean` 后仍可对另一条 `advisory` 发起，已 `resolved` 无按钮 | 部分自动化：`pr-advisory-fix.test.mjs` 场景 1/2 覆盖 clean 只读入口、两轮问题行 canFix/fixLabel；真实 DSH 冒烟验证 clean 状态按钮可见；自动修复运行中、评论发布中、check-fix 活跃写入、请求处理中禁用未自动化。 |
| TC-ADV-02 | P0 | 确认对话框文案与取消无副作用 | 条件满足，点击 #1「修复此建议」；核对弹层；点「取消」；重开按 Esc；重开点击遮罩；监控 `fix-advisory` 请求与快照/评论/日志；再对已尝试的 #2 打开弹层核对主按钮 | 弹层标题「修复建议 #1」，正文「仅修复这一条非阻塞建议：<标题>」；步骤「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」；补充说明「不会自动合并 PR，也不会改动其他未选中的建议。」；首次按钮「取消」「开始修复」，再次修复时确认按钮为「再次修复」；取消/Esc/遮罩均关闭弹层，不发送 `fix-advisory` 请求，任务/问题/评论/日志等状态不变；仅点击确认按钮才发送一次请求 | 原型自动化：`dock-panel.test.mjs` 检查弹层标题/正文/步骤/按钮、Esc/取消/遮罩与确认文案；真实 DSH 冒烟验证打开与取消无副作用；真实 DSH 中逐项文案核对与请求计数未自动化。 |
| TC-ADV-03 | P0 | `fix-advisory` API 校验、白名单与错误映射 | 启动真实本地 HTTP 路由与模拟 Forge/服务；POST 合法 `{action:'fix-advisory', url, issueId}`；分别提交缺 `url`、缺 `issueId`、非法 `issueId`、未知 action、任务不存在、问题不存在、任务非 `clean`、评论发布中、有运行中流程、check-fix 活跃写入；静态/行为检查 `pr-api.js` 白名单与错误映射 | 合法请求返回 200、`{ok:true, state:snapshot}`，`state` 反映任务/问题/修复记录更新；错误体为 `{ok:false,error:{code,message}}`；参数问题 400；任务/问题不存在 404 或 409 并说明；状态不满足 409；`message` 用户可读；`fix-advisory` 在白名单中；所有拒绝路径无状态/分支/评论副作用，不新建任务 | 部分自动化：`pr-api.test.mjs` 7b 覆盖合法请求、非法 issueNo、未知/非法 action、任务/问题不存在、评论发布中、运行中；`pr-advisory-fix.test.mjs` 场景 4 覆盖非 clean 409 与非法 issueNo。缺 url、check-fix 活跃写入未单独自动化。 |
| TC-ADV-04 | P0 | 同一任务单写者与重复请求拒绝 | 令任务分别处于自动修复运行中、等待复审、继续修复运行中、手动修复运行中、恢复运行中；在各状态发送 `fix-advisory`；另对同一 `clean` 任务并发发送两次 `fix-advisory`（慢模型/慢测试放大窗口），观察 `jobId`、修复记录、提交/推送次数与 PR head | 同一任务同一时间仅一个修复流程运行；上述运行中/等待复审/发布中/check-fix 写入状态下发起被拒（409 或幂等拒绝）；并发重复请求最多一个实际执行，其余 409 或幂等拒绝；不产生并发写入、重复 commit/push 或额外修复记录；`jobId` 不变，不自动处理其它 `advisory` | 未自动化：并发重复请求与自动/继续/恢复运行中互斥依赖现有锁与代码审查；仅覆盖评论发布中/运行中拒绝。 |
| TC-ADV-05 | P0 | 过期 head 拒绝并提示重新审查 | `clean` 任务记录 `job.pr.headSha=A`；将模拟 Forge 远端最新 head 改为 B（或向隔离远端源分支追加提交）；在发起前及准备/执行前分别调用 `fix-advisory`；检查任务、台账、评论、日志、隔离工作区与远端分支 | 返回 409，`message` 提示先「重新审查」最新提交；不修改任务/台账/评论/日志，不改 PR 分支；不基于旧 head 修改文件、提交或推送；不覆盖远端新提交 | 未自动化：head 漂移 409 与执行前校验尚无专项测试。 |
| TC-ADV-06 | P0 | 只定向修复选中建议且不改变配置语义 | `clean` 任务含 #1、#2 两条 `advisory`（不同文件）及已解决历史阻塞 #3；分别以 `autoFix:false` 与 `autoFix:true` 运行；确认修复 #1；mock 模型捕获 prompt/edits，测试通过；检查 diff、commit、`fixRounds`、台账与配置/后续行为 | 模型 prompt 明确只修 #1、不处理 #2 或阻塞问题；仅 #1 对应文件被修改并提交，commit 只包含本次定向修复改动；#1 进入 `fixing` 后转 `pending_review`；#2 保持 `advisory`、无修复记录、仍可「修复此建议」；#3 不变；`autoFix`/只读配置未被改写，后续自动修复/只读语义保持原配置；不自动开始 #2 或其它修复，不合并 PR | 部分自动化：场景 1/2 验证只读配置（autoFix=false）下仅选中 #1 修复、不改其他建议；prompt 只修选中建议与 autoFix:true 对照未单独断言。 |
| TC-ADV-07 | P0 | 成功闭环、推送成功与复审已解决 | `clean` 任务含 `advisory` #1；配置通过的测试命令；确认修复；mock 模型产生有效修改，测试成功，普通 push 成功；下一轮复审基于新 head 且不再报告 #1；轮询阶段/状态并在结束后检查 PR、评论与台账 | 同一 `jobId`；任务 `running`，`phase` 依次出现 `preparing/fixing/testing/committing/pushing/reviewing`；#1 先 `fixing`；commit 首行为 `fix(codex-review): address suggestion #1 (round N)`，轮次与既有自动轮次连续；推送后 #1 为 `pending_review`，说明「手动修复已推送到 <sha>，等待第 N 轮复审」；复审 `headSha` 为新提交且未再报告 → #1 `resolved`、`resolvedByRound=N`、说明含「第 N 轮复审未再报告」；任务回 `clean`；`lastFixMode='manual_advisory'`、`manualFixAttempts=1`；`fixRounds` 记录 `mode:'manual_advisory'`、`targetIssueId/targetIssueNo`、仅含 #1 的 `issueIds/issueNos`、`status:'pushed'`、`pushed:true`、`commitSha`、`testOk:true`；`merged=false`，不自动合并 PR | 已自动化（核心闭环）：场景 1 验证同 jobId、只读→手动修复→测试→推送→新 head 复审 clean、#1 resolved、resolvedByRound、manualFixAttempts=1、lastFixMode=manual_advisory、fixRounds mode/pushed/issueNos、不自动合并；阶段序列与提交标题未逐项断言。 |
| TC-ADV-08 | P0 | 复审仍报告可再次修复，并保持其他建议可选 | 在已推送手动修复 #1 后，令下一轮复审仍报告 #1（非阻塞）；完成后检查状态、说明、计数、按钮；点击「再次修复」并确认，模型有效修改、测试通过、推送，再下一轮复审不再报告 #1；另准备仍为 `advisory` 的 #2，检查 #1 `resolved` 后的按钮 | 首次复审仍报告 → #1 回 `advisory`，`note` 表示「第 N 轮复审仍报告且已尝试手动修复」，`manualFixAttempts=1`，已推送修复记录保留，任务回 `clean`，按钮为「再次修复」；再次修复确认按钮为「再次修复」，同 `jobId`、编号仍为 #1、`manualFixAttempts=2`、轮次连续；二次复审未再报告 → #1 `resolved`、`resolvedByRound` 为该轮、不再显示按钮；#2 仍为 `advisory` 且显示「修复此建议」，不自动开始处理 #2 | 部分自动化：场景 2 验证复审仍报告→advisory、计数 1、保留推送记录、两轮均 canFix 且第 2 轮 fixLabel=再次修复；再次修复成功闭环未自动化。 |
| TC-ADV-09 | P0 | 测试失败不提交不推送，可重试 | `clean` 任务含 `advisory` #1；配置失败测试命令（fake test 非零退出）；模型产生改动后确认修复；检查快照、隔离工作区 HEAD、远端 PR 分支、评论与日志；再将测试命令改为通过并重试 | 测试失败后不 commit、不 push，PR 源分支与远端 head 不变；#1 恢复 `advisory`；修复记录失败（`fix_failed`）、`pushed:false`、`error` 记录测试失败原因、测试结果失败；任务回 `clean`；消息/评论/日志显示测试未通过，日志含「测试命令未通过」；按钮为「再次修复」，重试可成功；自动修复原有测试失败行为仍符合 TC-FIX-13/14，不被本次改动改变 | 部分自动化：场景 3 验证测试失败不提交/不推送/远端不变、fix_failed、可重试；再次修复成功与日志文案未自动化。 |
| TC-ADV-10 | P0 | 模型无改动/报错与提交失败均安全收口 | 分别构造：模型返回空 edits 或无净改动；模型调用报错；隔离仓库提交失败（如 pre-commit hook 拒绝或 git commit 失败）；每次在 `clean` 的 #1 `advisory` 上发起手动修复；检查工作区 HEAD、PR 分支、台账、评论与日志 | 三种情况均不推送、PR 分支不变；#1 恢复 `advisory`；修复记录标失败（`fix_failed`，其它内部失败可为 `failed`）并记录 `error` 原因、`pushed:false`；任务回 `clean`；模型无改动日志含「模型没有产生可提交的改动」；模型报错/提交失败的消息与日志可读，原始 git/模型输出仅在技术详情并脱敏；提交失败时本地 HEAD 不前进；仍可再次修复或人工处理 | 未自动化：模型无改动/报错、提交失败的专项手动修复用例尚未补。 |
| TC-ADV-11 | P0 | 推送失败保留本地提交且不标已解决 | `clean` 任务含 `advisory` #1；模型有效修改、测试通过、本地 commit 成功；令 push 失败（pre-push hook 拒绝或远端不可写）；检查隔离工作区 HEAD、远端 PR 分支、快照、评论与 UI；恢复推送后重试 | 本地提交保留在隔离工作区且等于 `lastFixSha`；PR 源分支远端 head 不变；#1 仍为 `advisory`，不得为 `unresolved`/`pending_review`/`resolved`；任务回 `clean`；修复记录 `status:'push_failed'`、`pushed:false`、`pushError`、保留 `commitSha`；问题台账记录 `lastFixSha` 与 `reason:'manual_push_failed'`；评论与 UI 显示本地提交 sha、「尚未复审」「推送失败」；可再次修复并通过「重新推送」复用该本地提交（v3.6.11 需求调整，见 TC-MANUAL-RETRY-01~03），不阻塞合并 | 部分自动化：v3.6.11 `test/pr-manual-retry-push.test.mjs` 与 `test/dock-panel.test.mjs` 已覆盖推送失败保留本地提交、显示「重新推送」与单轮复审；评论与日志逐项文案未自动化。 |
| TC-ADV-12 | P0 | 取消/终止手动修复不取消审查历史 | `clean` 任务含 `advisory` #1；启动手动修复，在模型或测试阶段阻塞时点击取消/终止；检查子进程/流、PR 分支、台账、历史轮次、日志；随后重试 | 中止当前修复子进程/模型流，不推送、PR 分支不变；#1 恢复 `advisory`；修复记录 `status:'cancelled'`、`pushed:false`；任务回 `clean`；历史轮次、问题编号、已解决问题与日志保留，不取消整个审查历史；日志含「手动修复已取消」；可再次修复 | 未自动化：取消/终止手动修复尚无专项测试。 |
| TC-ADV-13 | P0 | 暂停与未推送中断恢复重跑该轮 | `clean` 任务含 `advisory` #1；启动手动修复，在未推送阶段（模型/测试中，或仅本地提交未推送）暂停或模拟进程中断并重启；执行继续修复/恢复；检查问题/任务/配置、模型与测试调用、轮次与计数 | 台账、历史与问题编号保留；恢复时重跑该轮手动定向修复，不将未推送的本地提交当作已推送检查点；恢复后仍为 `manual_advisory`，不切换为自动修复循环，不处理其它建议/阻塞；同一次尝试恢复不重复递增 `manualFixAttempts`，修复轮次不跳号；最终可成功推送并进入复审 | 未自动化：暂停/未推送中断恢复尚无专项测试。 |
| TC-ADV-14 | P0 | 已推送检查点中断恢复直接复审 | `clean` 任务含 `advisory` #1；手动修复完成并成功 push，进入复审前或复审中暂停/模拟进程中断，重启后恢复；检查远端提交、模型/测试/推送调用、台账与历史 | 已推送提交保留在 PR 源分支与检查点；恢复后直接进入基于新提交的复审，不重复修复、提交、推送（不重跑模型修复与测试）；复审前 #1 保持 `pending_review`；复审未再报告 → `resolved`，仍报告 → `advisory` 可再次修复；历史与编号保留；仍为手动定向修复，不自动修复其他问题 | 未自动化：已推送检查点中断恢复尚无专项测试。 |
| TC-ADV-15 | P0 | 复审出现新阻塞按既有阻塞流程处理 | `clean` 任务含 `advisory` #1；手动修复推送并复审，mock 复审新增 high 阻塞 #2（分别覆盖 #1 已不再报告与仍报告两种）；观察任务状态、后续模型/修复调用、台账与配置 | #1 按复审结果转 `resolved` 或回 `advisory`；新阻塞 #2 按既有阻塞流程处理，任务进入 `issues_found` / `max_rounds` 等对应状态（按既有规则判定），不自动修复 #2 或其它阻塞，不启动自动修复循环；不新增 `jobId`、不自动合并 PR；`autoFix` 配置值未被改写；用户可按既有阻塞流程处理或重新审查 | 未自动化：复审出现新阻塞不自动修复尚无专项测试。 |
| TC-ADV-16 | P0 | PR 评论同步与更新失败降级 | 已发布审查说明的 `clean` 任务含 `advisory` #1/#2；手动修复 #1，分别捕获开始、测试通过并推送成功、复审已解决、复审仍存在、测试失败、推送失败、取消后的评论正文；另令评论更新接口失败一次，检查代码流程与 `commentStatus`；检查 `clean` 且仍有 `advisory` 时的评论 | 各关键节点评论正文更新；已发布评论按既有 marker 幂等更新，不重复新建；评论区分「自动修复」与「手动修复（仅建议 #1）」，展示手动修复卡/行、提交 sha、测试结果、推送状态与复审结果；推送失败显示本地 sha、尚未复审、推送失败；仍存在显示仍报告且已尝试手动修复；`clean` 且仍有建议时写明未处理建议保持非阻塞、可人工处理或手动修复；评论更新失败不回滚修复/提交/推送/复审，记录 `commentStatus` 失败及错误原因；发布中不可发起 | 部分自动化：场景 1/2/3 验证 clean 评论同步含手动修复、仅建议 #1、已解决/仍报告、测试失败；评论更新失败降级、推送失败/取消文案未自动化。 |
| TC-ADV-17 | P0 | 日志、快照、时间线与编号一致性 | 在同一任务中先有自动修复（可选）再进行手动修复 #1，覆盖成功、仍存在、推送失败、取消等场景；检查 API `state` 快照的 `issues`、`rounds`/`reviewRounds`、`fixRounds`、`ledgerSummary`、`logEvents` 与面板时间线/日志分组；注入模型/git 原始输出与敏感串（如 token） | 手动修复日志包含「用户手动请求修复非阻塞建议 #1」「开始定向修复非阻塞建议 #1」「已提交手动修复 <sha>」「已推送手动修复 <sha> 到 PR 分支」「第 N 轮复审完成：建议 #1 已解决/仍存在」「建议 #1 仍存在，保持非阻塞建议」「手动修复已取消」等对应事件；主文案为中文短句，原始输出仅进入 `technical` 且敏感串脱敏；时间线同时展示自动修复与手动修复，并标明「自动修复」与「手动修复（仅建议 #1）」；问题编号跨自动/手动保持不变；`fixRounds` 含 `mode/targetIssueId/targetIssueNo/issueIds/issueNos/status/pushed` 等；`ledgerSummary` 与台账一致；同一 `jobId` | 部分自动化：场景 1/2 验证日志事件、fixRounds 字段、reviewRounds 连续与历史行 resolved；推送失败/取消日志与脱敏专项未自动化。 |
| TC-ADV-18 | P0 | 旧快照与旧自动修复记录兼容 | 准备旧快照：问题无 `lastFixMode`/`manualFixAttempts`；`fixRounds` 无 `mode`；含仅能由旧 `finalizeLedger` 迁移的 `reviewRounds/fixRounds`；分别加载、查询 API、渲染面板，并在 `clean` 旧快照的 `advisory` 行触发一次手动修复后重载 | 加载/渲染/API 不因新字段缺失报错；旧问题缺省 `lastFixMode` 为 `null`（未标记）、`manualFixAttempts:0`；旧 `fixRounds` 视为自动修复；旧 `finalizeLedger` 迁移结果、问题编号与状态不被破坏；旧 `clean` 快照的 `advisory` 行可按规则显示「修复此建议」；手动修复保存后新字段持久化，旧字段、历史轮次与编号保留 | 部分自动化：既有 review-ledger 兼容/迁移测试通过；手动修复后保存重载的旧快照专项未自动化。 |
| TC-ADV-19 | P0 | 既有自动修复与只读语义回归 | 运行既有自动修复与只读用例（含自动修复测试失败后按原逻辑继续/下一轮、只读启动、推送/合并门禁）；在手动修复前后对比 `autoFix`/只读配置与后续行为；实现完成后执行 `npm test` | 自动修复既有行为不变（TC-FIX-13/14、TC-GIT-01~03、TC-PRAF 等口径保持）；只读启动仍为 `issues_found`、不改文件不推送；手动修复不会把 `autoFix` 改为 `true` 或改写只读配置语义；`npm test` 退出码 0（已执行并记录，见 TEST_REPORT §19） | 已自动化：`npm test` 全量退出码 0（既有自动修复/只读/PR API 回归 + 新增 4 场景）；autoFix 配置未被改写由代码与场景 1/2 间接验证。 |
| TC-ADV-20 | P0 | 真实 DSH 面板渲染与手动修复交互冒烟（强制门禁） | 实现完成后先在 `codex-review/` 执行 `npm test`（须 exit 0，含 `TC-RENDER-01`）；按第 17 节启动真实或隔离 DSH、加载当前插件，用真实浏览器/CDP 打开代码审查 PR 详情并监听 `console.error` 与未捕获异常；使用隔离 DSH 夹具快照或隔离测试仓库（不触碰真实业务 PR/远端）验证：多轮 `advisory` 行按钮（含历史轮次与「再次修复」）、点击打开确认弹层并核对文案、取消/Esc/遮罩无副作用、进行中（`fixing/running`）、失败（测试失败/推送失败，含本地 sha 与尚未复审）、复审仍存在状态展示、已解决无按钮、时间线区分自动/手动；同时复验排序、审查日志 Tab、模型设置展开 | `npm test` 全绿；真实 DSH 中面板实际挂载可见，按钮、确认弹层、进行中/失败/仍存在状态展示正确，无横向溢出或遮挡（含 359px 窄栏）；控制台零 `console.error`/未捕获异常，尤其无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；面板不被静默移除；证据截图与控制台记录留存至测试报告。`TC-RENDER-01/02/03` 与 `TC-E2E-06` 同步回归 | 部分执行：真实 DSH 隔离冒烟已通过（面板挂载、clean 状态按钮、确认弹层打开/取消、日志/模型设置/排序、控制台零异常，截图见 TEST_REPORT §19）；进行中/失败/仍存在/已解决等状态展示未在真实 DSH 中逐一演练。 |

## 19. 推送失败后重新推送并续跑复审（RP，v3.6.1 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.1](./PRD.md) FR-16、§5.6、§7.5、§8.6、§10 验收项 24–28；v3.6.11 将「重新推送」适用范围扩展到手动定向修复推送失败（需求调整，见第 28 节 `TC-MANUAL-RETRY-01~03`）。**状态说明：功能已实现，下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/pr-retry-push.test.mjs` 4 个场景、`test/pr-api.test.mjs` 7c、`test/dock-panel.test.mjs` 与原型测试）；真实隔离 DSH 冒烟使用只读夹具快照并仅 mock `/codex-review/pr-api` 的 `state / retry-push`，验证 push_failed → 重新推送中 → 复审通过、排序、日志、模型设置与控制台零异常（详见 [TEST_REPORT.md §20](./TEST_REPORT.md)）。未在真实 PR 上触发真实模型或真实远端推送。通用前置条件、独立临时仓库与清理要求沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-RP-01 | P0 | 入口条件与按钮/徽标契约 | 构造 PR 任务：A 为 `push_failed` 且存在带本地 `commitSha` 的自动修复记录；B 为重新推送运行中（`running`、`phase:'pushing'`、`retryingPush:true`）；C 为 `clean`；D 为只读或其它终态、无本地提交记录。分别渲染面板并检查底部按钮、顶部徽标与修复卡 | A：底部主按钮为全宽「重新推送」，次按钮「重新审查」「刷新状态」；修复卡显示「推送失败」、失败原因、本地 sha、已保留本地提交与下一步提示；B：徽标「重新推送中」，底部为「暂停审查」「终止审查」「刷新状态」，不显示「重新推送」；C（无未推送本地修复检查点）：不显示「重新推送」；若 `clean` 且存在 `mode:'manual_advisory'`、`status:'push_failed'`、`pushed:false`、有 `commitSha` 的检查点，则显示「重新推送」（v3.6.11）；请求处理中按钮禁用并显示「正在重新推送…」 | 已自动化（静态/原型）：`test/dock-panel.test.mjs` 的 `dock offers retry push for push_failed snapshots with a preserved local fix commit` 与原型场景 `push_failed / retry-push / retry-failed`；真实 DSH 夹具冒烟验证 A/B/C 三态渲染。 |
| TC-RP-02 | P0 | `retry-push` API 分发、白名单与错误映射 | 启动真实本地 HTTP 路由与模拟服务；POST 合法 `{action:'retry-push', url}`；分别提交缺 `url`、未知 action、任务不存在、任务非 `push_failed`、任务运行中/评论发布中；检查 `pr-api.js` 白名单与错误映射 | 合法请求返回 200、`{ok:true, state:snapshot}`，快照 `status:'running'`、`phase:'pushing'`、`retryingPush:true`；错误体 `{ok:false,error:{code,message}}`；参数问题 400；不存在 404；状态不满足/并发/发布中 409 且 `message` 用户可读；`retry-push` 在白名单；拒绝路径无副作用 | 已自动化（核心）：`test/pr-api.test.mjs` 7c 覆盖合法分发、`retryingPush` 与 409 映射；`test/pr-retry-push.test.mjs` 场景 1 覆盖并发重复请求拒绝、场景 4 覆盖非 `push_failed` 拒绝；缺 `url`、404 与评论发布中沿用通用路由测试/未单独断言。 |
| TC-RP-03 | P0 | 复用本地提交、不重跑模型/测试、普通推送成功并复审通过 | 自动修复首次推送失败（模拟远端不可写）留下本地提交；修复推送权限，保持远端分支不变；先调用 `autoStartPr` 检查不会丢弃本地提交；调用 `retryPushPr` 并等待终态；核对工作区/远端 head、修复记录、台账、轮次、模型调用次数与评论 | `autoStartPr` 返回原 `jobId` 与 `push_failed`，本地 `commitSha` 不变；`retryPushPr` 立即返回 `running/pushing/retryingPush:true`；终态 `clean`、`pushed:true`、`retryingPush:false`、同 `jobId`、`fixRounds` 仍 1 条且 `status:'pushed'`、`pushed:true`、`commitSha` 等于原本地提交（无变基）、`pushError` 清除；`job.pr.headSha`、`commits[0].sha`、`pushedFixCommits['1']` 均为该提交；远端 `fix/add` 指向该提交且包含修复；模型审查调用 2 次（原审 + 复审）、修复调用仍 1 次；`reviewRounds` 轮次 `[0,1]`，第 2 次基于新提交且通过；问题 `resolved`、`reason:null`；评论幂等更新为通过说明；`clean` 后再次 `retryPushPr` 被拒绝 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `unchanged remote: retry pushes the preserved commit and re-reviews it clean`。 |
| TC-RP-04 | P0 | 远端已有新提交：变基到远端最新后普通推送并复审 | 自动修复首次推送失败后，向模拟 PR 源分支推送一条不冲突的新提交（修改其它文件），修复推送权限；调用 `retryPushPr` 并等待终态；核对远端提交图、工作区、快照与复审 | 推送成功（普通 push，无 force）；远端新 head ≠ 原本地提交；新 head 的父提交为协作者新提交，远端提交内容保留、本地修复内容保留；`fixRounds[0].status:'pushed'`、`commitSha` 为新 head、`rebasedFromSha` 为原本地提交、`pushed:true`；`job.pr.headSha`、`commits[0].sha`、`pushedFixCommits['1']` 均为新 head；第 2 次复审 `headSha` 为新 head 且通过；问题 `resolved`；模型审查 2 次、修复仍 1 次；评论发布 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `remote advanced: fix is rebased onto the new head and re-reviewed clean`。 |
| TC-RP-05 | P0 | 变基冲突：中止变基、保留本地提交、远端不变、仍可重试 | 自动修复首次推送失败后，向模拟 PR 源分支推送修改同一文件同一区域的冲突提交；调用 `retryPushPr` 并等待终态；核对任务、修复记录、台账、工作区与远端；再次调用 `retryPushPr` | 任务回到 `push_failed`、`pushed:false`、`error` 含「冲突」、`message` 含「重新推送失败」；`job.pr.headSha` 仍为原审查 head（不声称冲突的远端 head）；`fixRounds` 仍 1 条且 `status:'push_failed'`、`pushed:false`、`commitSha` 仍为原本地提交、无 `rebasedFromSha`；工作区 HEAD 恢复为本地提交且内容完整、`git status --porcelain` 为空、无残留 rebase 状态文件（`rebase-merge / rebase-apply / REBASE_HEAD`）；远端分支仍为冲突提交内容，未被覆盖；不进入复审（审查调用仍 1 次、`reviewRounds` 仍 1 条）、问题保持 `unresolved (reason:'push_failed')`、不新增评论；再次重试仍安全失败、远端与本地提交不变 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `conflict: aborts rebase, restores local commit, leaves remote untouched, stays retryable`。 |
| TC-RP-06 | P0 | 重新推送成功后复审仍有阻塞：按既有轮次规则继续自动修复或收口 | 自动修复首次推送失败（当前 `round=1`、`maxRounds=3`、仍有阻塞）；重新推送成功；令第 2 次审查仍报告阻塞；分别覆盖轮次未用尽（`autoFix:true`）与已达上限/自动修复关闭 | 复审基于新 head；仍有阻塞且未达上限时在同一 `jobId` 内继续下一轮自动修复（轮次号连续、问题编号保留）；达到上限进入 `max_rounds`，自动修复关闭进入 `issues_found`；不重复修复已推送提交，不新增任务或重置轮次；评论更新为对应终态 | 未自动化：新增测试只覆盖重新推送后复审直接通过（`clean`）；「复审仍有阻塞 → 继续下一轮 / 收口」路径沿用既有 `runPrJob` 循环，未由专门用例断言。 |
| TC-RP-07 | P0 | 台账恢复：推送成功仅恢复待复审，复审未再报告才标已解决 | 自动修复推送失败后检查台账（阻塞问题 `unresolved`、`reason:'push_failed'`）；重新推送成功瞬间（复审前）与复审完成后分别检查；另构造复审仍报告的场景 | 推送失败时问题 `unresolved`、`reason:'push_failed'`；重新推送成功写入 `pushed` 后 `completeFix` 将其恢复为 `pending_review`、清除推送失败原因，**不得直接标 `resolved`**；复审未再报告才转 `resolved`（`resolvedByRound` 为该轮）；复审仍报告则按既有规则回到未解决；`pushedFixRounds` 包含该轮、`pushedFixCommits[round]` 为实际提交 | 部分自动化：`review-ledger.js` 的 `completeFix` 对 `push_failed → pushed` 的恢复由 `test/review-ledger-service.test.mjs` 覆盖；`pr-retry-push` 场景 1/2 验证最终 `resolved` 与 `pushedFixCommits`；推送成功瞬间的 `pending_review` 与复审仍报告未由新测试直接断言。 |
| TC-RP-08 | P0 | 并发重复请求、只读与工作区缺失兜底 | 重新推送运行中再次调用 `retryPushPr`；对 `clean`、只读或无可恢复本地提交的任务调用；模拟隔离工作区被删除或 HEAD 不等于记录的 `commitSha` 后调用；评论发布中调用 | 运行中/发布中重复请求被拒绝（409 或明确错误）且无并发写入、无重复 commit/push；`clean` 且无可恢复本地检查点/只读被拒绝且状态不变（`clean` 且存在未推送手动修复检查点属于 v3.6.11 合法入口，见 TC-MANUAL-RETRY-01）；工作区缺失或 HEAD 不一致时按已审查 `headSha` 重新准备工作区并重跑该轮修复作为兜底后再推送，不把错误提交当作修复提交推送；只读任务不显示入口、不自动开始修复 | 部分自动化：`pr-retry-push` 场景 1 验证并发重试拒绝、`autoStartPr` 不覆盖本地提交；场景 4 验证 `clean` 拒绝；工作区缺失/HEAD 不一致兜底与评论发布中 409 未自动化。 |
| TC-RP-09 | P0 | 重新推送中取消、终止与暂停 | 令重新推送在推送或复审阶段阻塞；分别点击「终止审查」「暂停审查」；检查子进程、远端分支、任务状态与恢复结果 | 终止：中止当前操作、不推送、任务收敛为 `cancelled`、远端不变、可重新审查；暂停：在安全边界生效，任务为 `paused`，恢复后继续重新推送或复审，不重复修复已推送提交；不自动合并 PR | 未自动化：重新推送运行中的取消/暂停/恢复尚无专项测试；界面运行中按钮存在由 dock 静态测试与真实 DSH 夹具覆盖。 |
| TC-RP-10 | P0 | 日志、失败提示与可读性 | 重新推送成功、远端变基成功、变基冲突、并发拒绝分别检查快照 `logEvents`、面板「审查日志」与失败卡片 | 关键日志含「用户请求重新推送第 N 轮修复提交 <sha>」「开始重新推送第 N 轮修复提交 <sha>」「远端分支已有新提交，正在变基后重试推送」「变基冲突，已中止并保留本地修复提交」「已重新推送修复提交 <实际 sha>」「重新推送成功，进入第 N 轮复审」；主文案为中文可读短句，原始 git 输出仅进入技术详情并脱敏；失败事件为警示色并带下一步提示；失败卡片显示失败原因摘要、本地 sha 与处理建议 | 部分自动化：`dock-panel.test.mjs` 断言失败文案「点击「重新推送」重试；本地提交会保留」；`pr-retry-push` 场景 3 断言 `error/message` 可读；原型日志场景与真实 DSH 夹具验证日志 Tab 显示 4 条分组事件（含失败事件）；服务级逐条 `logEvents` 文案未全部断言。 |
| TC-RP-11 | P0 | 旧快照兼容与既有语义回归 | 加载缺少 `retryingPush`/`pushError` 的旧快照并渲染/查询；运行既有自动修复、继续修复、手动定向修复、只读与合并门禁用例；对比 `autoFix` 配置值 | 旧快照加载、渲染、API 不报错，`retryingPush` 缺省按 `false` 处理；既有自动修复/继续/手动/只读/合并门禁行为不变；重新推送不改变 `autoFix` 或只读语义、不自动重试、不自动合并；`npm test` 退出码 0（已执行，见 TEST_REPORT §20） | 已自动化（回归）：`npm test` 全量退出码 0，含既有 `pr-autofix / pr-advisory-fix / pr-pause-resume / review-ledger*` 套件；旧快照缺省 `retryingPush:false` 由代码缺省与现有快照兼容逻辑保证，未单独新增专项用例。 |
| TC-RP-12 | P0 | 真实 DSH 面板渲染与重新推送交互冒烟（强制门禁） | 先在 `codex-review/` 执行 `npm test`（须 exit 0，含 `TC-RENDER-01`）；按第 17 节启动真实或隔离 DSH、加载当前插件，用真实浏览器/CDP 打开代码审查页并监听 `console.error` 与未捕获异常；使用只读夹具快照并仅 mock `/codex-review/pr-api` 的 `state / retry-push`，在真实插件面板中依次核对 `push_failed` 按钮、点击「重新推送」进入重新推送中、完成后续审通过；同会话切换「正序/倒序」、打开「审查日志」、切回「代码审查」、展开「模型设置」 | `npm test` 全绿；真实 DSH 中面板实际挂载可见；`push_failed` 显示「推送失败」徽标、失败原因/本地提交提示与底部「重新推送」主按钮；点击后显示「重新推送中」徽标、暂停/终止按钮且无「重新推送」；完成后显示「审查通过」与第 3 轮复审通过、底部无「重新推送」；排序、日志（4 条分组事件）、模型设置展开正常；控制台零 `console.error`/未捕获异常，无 TDZ 报错或 `slot entry crashed in 'shell.overlay'`；未触发真实模型、真实推送或写入；截图与控制台记录留存 | 已执行（夹具）：真实隔离 DSH + 无头 Chrome CDP，结果见 TEST_REPORT §20；原生 PR 详情因环境无法连 GitHub GraphQL 未显示真实 PR，使用临时承载 rail 与只读夹具快照。 |

## 20. 待修复状态继续修复（CF，v3.6.3 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.3](./PRD.md) FR-14、§7.2 状态表、§10 验收口径。**状态说明：功能已实现，下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/review-ledger-service.test.mjs` 的 continue / continue-pending / continue-readonly 场景、`test/dock-panel.test.mjs` 新增的待修复继续入口静态与原型断言、既有 `pr-api` continue 分发/409 用例）；真实隔离 DSH 冒烟使用只读夹具快照打开 PR 详情，面板真实挂载并展示 `issues_found` 的「继续修复」入口，全程未触发模型、推送或写入（详见 [TEST_REPORT.md §22](./TEST_REPORT.md)）。通用前置条件、隔离环境与清理要求沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-CF-01 | P0 | `issues_found` 入口条件与按钮契约 | 构造 PR 任务快照：A 为 `issues_found`、`autoFix:true`、`readOnly:false`、仍有 `open/still_open` 阻塞、已推送自动轮次未达 `maxRounds`；B 为 `issues_found` 但预算已用尽且 `maxRounds < 10`；C 为 `issues_found` 且 `maxRounds === 10`；D 为 `issues_found` 但无待处理阻塞；E 为 `autoFix:false` 或 `readOnly:true`；F 为 `max_rounds`；G 为请求处理中。分别渲染真实面板/原型并检查底部按钮、文案、禁用态与窄栏布局 | A：底部主按钮为全宽「继续修复」（不是「再给 N 轮」），次按钮「重新审查」「刷新状态」；B：显示「继续修复（再给 N 轮）」，`N = min(3, 10 - maxRounds)`；C/D/E：不显示继续修复；F：保持既有「继续修复（再给 N 轮）」行为；G：按钮显示「正在继续…」并禁用，防重复点击；「重新审查」在显示继续按钮时降为次按钮；359px 窄栏无横向溢出或遮挡；面板不因渲染异常被移除 | 部分自动化：`test/dock-panel.test.mjs` 的 `dock offers same-task continue fixing for pending blocking work and exhausted budgets` 与原型场景 `advisory_blocking / advisory_continued` 覆盖 A/B/F 及禁用态；真实 DSH 夹具冒烟验证 A（「继续修复」全宽主按钮、摘要/日志提示）；C/D/E 的按钮隐藏分支未逐一专项断言。 |
| TC-CF-02 | P0 | 服务端 `continuePr` 对 `issues_found` 的前置校验与拒绝无副作用 | 构造 `issues_found`、`autoFix:true` 且仍有待处理阻塞的任务；分别令远端 PR head 与 `job.pr.headSha` 不一致、状态为 `clean`、`autoFix:false`、`readOnly:true`、无待处理阻塞、评论发布中，调用 `continuePr`/`continue` API；检查返回码、错误信息、任务快照、预算、台账、评论状态与模型调用 | 合法请求进入同一任务继续流程；远端 head 不一致时拒绝并提示「PR 已有新的提交，无法沿用当前审查结论继续修复；请点击「重新审查」审查最新提交。」（API 409、`error.code:'conflict'`）；其余非法条件按对应原因拒绝（状态不符/未开启自动修复/只读/无待处理阻塞/评论发布中）；所有拒绝路径不修改任务状态、`jobId`、预算、问题台账、评论状态，不调用模型、不写入远端 | 部分自动化：continue-pending 场景验证远端 head 漂移拒绝及状态/预算/台账/评论不变；continue-readonly 与既有 continue 场景验证只读/自动修复关闭及非待修复状态拒绝；评论发布中、无待处理阻塞的专项断言与 API 层逐项错误映射未全部自动化。 |
| TC-CF-03 | P0 | 预算口径：手动修复不占自动预算，`issues_found` 未用尽不追加 | 场景 A：`maxRounds:3`，自动修复未开始，手动定向修复建议 #1 并推送，复审发现新阻塞，任务为 `issues_found`；检查 `maxRounds`、预算日志、修复轮次与后续自动修复次数。场景 B：`max_rounds` 且 `maxRounds:1`，调用继续；检查 1→4 追加与预算事件。场景 C：`maxRounds:10` 且仍有阻塞，调用继续；检查拒绝 | A：手动修复前/后及 `issues_found` 继续期间 `maxRounds` 始终为 3；不写 `phase:'budget'` 事件、不出现「追加 3 轮」日志；后续最多进行 3 轮自动修复（手动修复轮次为 `manual_advisory`，不计入自动预算）；B：`maxRounds` 1→4，日志/事件显示「追加 3 轮修复预算：上限 1 → 4 轮」并沿用当前审查结论；C：拒绝并提示已达到单任务最大修复轮次上限（10 轮），任务与台账不变 | 已自动化：continue-pending 场景验证 A（maxRounds 恒为 3、3 次自动修复 + 1 次手动修复、无 budget 事件）；既有 continue 场景验证 B（1→4、预算事件、评论更新）与 C（maxRounds=10 拒绝）。 |
| TC-CF-04 | P0 | 沿用最新审查结论，不重复调用审查模型，同任务同编号 | `issues_found` 且有剩余预算的任务（含手动修复后的第 3 轮复审）；点击「继续修复」/调用 `continuePr`；核对 `jobId`、`reviewRounds`/`fixRounds` 轮次序列、模型审查与修复调用次数、日志、评论发布次数 | 不新增任务，`jobId` 不变；直接复用该 head 已保存的最新审查结论，不重新调用审查模型审查同一提交；不重复产生该提交的审查轮次；后续修复轮次号连续（手动修复不占自动预算，自动修复从下一轮继续）；问题编号保留，`resolved` 问题不被重置；日志含「继续修复：沿用第 D 轮审查结论，进入后续修复」与详情「修复预算上限仍为 M 轮」，无预算追加事件；完成后评论幂等重发并包含最新结果 | 已自动化：continue-pending 场景验证同 `jobId`、`maxRounds` 不变、`reviewRounds` 轮次 `[0,2,3,4,5]`、`fixRounds` 为 `2:manual_advisory` + `3/4/5:auto`、`llm.reviewCalls()===5`（每个新推送 head 仅一次审查）、`llm.fixCalls()===4`、日志/结构化事件与评论提交次数（3 次）及最终正文。 |
| TC-CF-05 | P0 | 待修复继续后的自动修复循环、复审通过与轮次收口 | 在 `issues_found` 且有剩余预算的任务上继续；令自动修复产生有效修改、测试通过、普通 push 成功；分别令下一轮复审不再报告阻塞（通过）与仍报告阻塞（达到/未达上限）；检查修复范围、推送、复审、最终状态与问题状态 | 仅 `open/still_open` 阻塞问题进入 `fixing` 并按原编号修复；`advisory` 建议不自动修复、编号与状态保留并随新提交复审更新；修复、提交、push、复审沿用同一 `jobId` 与既有自动修复语义，不 force push、不自动合并；复审未再报告 → 阻塞项 `resolved`（记录 `resolvedByRound`）、无阻塞时 `clean`；仍报告且达到上限 → `max_rounds`，未达上限则继续自动修复；PR 评论同步最终结果 | 部分自动化：continue-pending 场景验证仅阻塞 #2 被自动修复（#1 已解决保持、建议 #1 历史保留）、3 轮自动修复后 `clean`、#2 `resolvedByRound:6`、`reopenCount` 未增加、评论更新；「继续后复审仍有阻塞 → 未达上限继续 / 达到上限 `max_rounds`」路径由既有自动修复测试覆盖，但未由新增 continue 专项断言。 |
| TC-CF-06 | P0 | 自动修复关闭/只读时仍不可继续 | 配置 `prAutoFix:false`（或只读）启动审查，得到 `issues_found` 且仍有阻塞；渲染面板并直接调用 `continuePr`；检查按钮、服务端拒绝、任务/修复记录/模型调用与提示文案 | 不显示「继续修复」按钮；服务端拒绝并说明「本次审查未开启自动修复，无法继续修复」（或只读对应提示）；任务保持 `issues_found`、`jobId`/预算/台账不变，`fixRounds` 不增加，修复模型调用为 0；摘要/日志仍提示未开启自动修复；不得把自动修复或只读配置改写为开启 | 已自动化：continue-readonly 场景验证 `autoFix:false` 时拒绝、状态/任务/修复记录不变、`fixCalls()===0`、摘要提示「未开启自动修复」；只读与 `autoFix:false` 共用既有语义，专项只读按钮隐藏未单独断言。 |
| TC-CF-07 | P0 | 继续前/检查期间 head 漂移与竞态回滚 | 任务为 `issues_found`（含需要追加预算与无需追加预算两种）；调用继续前令 Forge 远端 head 变化，或在预算追加/评论状态变更后、进入修复前令 head 再次变化；检查错误、任务状态、`maxRounds`、问题台账、评论状态、日志与模型/修复调用 | 继续前发现 head 漂移：直接拒绝（409 `conflict`），不修改状态/预算/评论/台账，不调用模型或修复；检查期间 head 再次变化：回滚本次追加的预算（如有）与评论状态，恢复进入继续流程前的终态（`max_rounds` 或 `issues_found`），记录 warning 事件「PR 已有新的提交，未继续自动修复」，不启动修复/不写远端 | 部分自动化：continue-pending 场景验证继续前 head 漂移的 409 语义与状态/预算/台账/评论不变；检查期间二次漂移的预算回滚与 warning 事件无专项测试。 |
| TC-CF-08 | P0 | 并发请求、评论发布中与单写者约束 | `issues_found` 任务正在继续执行（修复/推送/复审中）时再次调用 `continuePr`/`continue` API；以及评论发布中调用继续；检查返回、任务状态、`fixRounds`/`reviewRounds`/模型调用与评论提交次数 | 运行中或评论发布中重复请求被拒绝（409 或明确可读错误），不产生并发写入、不重复修复/推送/复审、不重复追加预算或发布评论；任务保持原执行状态；只允许同一任务同一时间一个修复流程 | 未自动化：`issues_found` 继续运行中的并发重复请求、评论发布中 409 尚无专项断言；既有自动修复/暂停恢复的并发保护沿用同一单写者机制。 |
| TC-CF-09 | P0 | 原型、文案与日志可读性（含 359px 窄栏） | 打开 `docs/审查轮次与日志原型.html` 的 `advisory_blocking` / `advisory_continued` 场景，并在真实 DSH 面板的 `issues_found` 夹具中查看：顶部徽标/摘要、待修复提示、按钮、审查记录与日志 Tab、含技术输出切换、模型设置展开 | 顶部显示「待修复」相关徽标/摘要；摘要明确「发现 1 个阻塞问题，自动修复已开启，可点击「继续修复」沿用本轮结论直接处理」；底部主按钮为全宽「继续修复」，「重新审查」「刷新状态」为次按钮；点击原型「继续修复」进入同任务后续修复并最终通过，日志显示「继续修复：沿用第 3 轮审查结论，进入后续修复」「修复预算上限仍为 3 轮」等可读事件，不出现追加预算事件；原始技术输出仅在「含技术输出」/技术详情中；无横向溢出或遮挡；模型设置可展开查看 | 已自动化/已实机：`test/dock-panel.test.mjs` 的原型断言覆盖 `advisory_blocking / advisory_continued` 与按钮契约；真实 DSH 隔离冒烟验证面板挂载、摘要/按钮、审查记录第 1/3 轮、日志分组与可读事件、技术详情切换、排序、切回代码 Tab 与模型设置展开（截图见 TEST_REPORT §22）。 |
| TC-CF-10 | P0 | 真实 DSH 面板渲染与待修复继续入口冒烟（强制门禁） | 先在 `codex-review/` 执行 `npm test`（须 exit 0，含 `TC-RENDER-01`）；按第 17 节启动真实或隔离 DSH、加载当前插件，用真实浏览器/CDP 打开代码审查 PR 详情并监听 `console.error` 与未捕获异常；使用只读夹具快照构造 `issues_found` + 自动修复开启 + 仍有待修复阻塞；同会话复验排序「倒序/正序」、打开「审查日志」、切回「代码审查」、展开「模型设置」 | `npm test` 全绿；真实 DSH 中面板实际挂载可见，顶部待修复徽标/摘要、全宽「继续修复」主按钮、「重新审查」「刷新状态」次按钮显示正确；审查记录显示历史轮次与问题状态，日志显示可读分组事件且技术输出按开关显示；全程控制台零 `console.error`/未捕获异常，无 TDZ 报错或 `slot entry crashed in 'shell.overlay'`；面板不被静默移除；不点击会触发真实模型/写入的按钮；截图与控制台记录留存 | 已执行（夹具）：真实隔离 DSH + 无头 Chrome CDP，结果见 TEST_REPORT §22；使用只读夹具快照，未点击「继续修复」，未触发真实模型、真实推送或写入；原生 PR 详情无法连 GitHub GraphQL 的环境限制见报告。 |
| TC-CF-11 | P1 | 旧快照兼容与既有语义回归 | 加载缺少 v3.6.3 新字段的旧快照并查询/渲染；运行既有 `max_rounds` 继续追加预算、手动定向修复、推送失败重新推送、暂停/恢复、只读与合并门禁用例；检查 `npm test` | 旧快照加载、渲染、API 不报错，缺省字段按既有逻辑兼容；既有 `max_rounds` 继续每次 +3、手动定向修复、`retry-push`、暂停/恢复与只读行为不变；`issues_found` 仅新增在满足条件时可继续，不改变自动修复关闭/只读语义；`npm test` 退出码 0（结果见 TEST_REPORT §22） | 已自动化（回归）：`npm test` 全量退出码 0，含既有 `pr-retry-push / pr-advisory-fix / pr-pause-resume / review-ledger* / dock-panel` 套件及新增 continue 场景；旧快照缺少新字段的专项用例未单独新增（沿用既有快照缺省兼容逻辑）。 |

## 21. 本地审查仓库解析与空态刷新（LR，v3.6.2 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.3](./PRD.md) FR-02、验收项 29、§11 风险表。**状态说明：下表末列逐条标注自动化/实机执行情况；未执行或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/local-repo-path.test.mjs` 8 项与 `dock-panel` 的 TDZ 静态门禁）；真实隔离 DSH + 无头 Chrome 已打开真实对话顶部「代码审查」面板并点击「刷新」，确认当前会话目录自动解析到唯一嵌套仓库、空态刷新无假错误且控制台零异常（详见 [TEST_REPORT.md §23](./TEST_REPORT.md)）。通用前置条件与隔离环境沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-LR-01 | P0 | 当前会话目录非 Git 但含唯一嵌套本地仓库时自动审查该仓库 | 会话目录为普通目录，其下只有一个 Git 子项目且含未提交改动；面板仓库输入留空，打开对话顶部「代码审查」并查询状态 | 后端自动解析到该唯一子仓库，以它为仓库根读取未提交改动状态；不把外层非 Git 目录当作失败直接拒绝；面板正常挂载，无仓库错误 | 已自动化/已实机：`test/local-repo-path.test.mjs` 的 `outer non-Git workspace selects its single nested Git repository`；真实隔离 DSH 冒烟中会话 cwd 为非 Git 外层目录、唯一嵌套 `sample-app` 含 `M README.md` 与 `?? draft.js`，面板 `state` 返回 `ok:true` 且无错误（未点击开始审查触发模型）。 |
| TC-LR-02 | P1 | 明确填写的本地仓库目录（含引号路径）继续可用 | 面板/API 显式填写本地 Git 仓库路径，包含带引号路径；查询状态 | 路径归一化后解析到该仓库，原有显式选择行为不回归 | 已自动化：`explicit local repository path and quoted path remain supported`。真实 DSH 冒烟使用留空默认，不替代本项。 |
| TC-LR-03 | P0 | 远端 GitHub/GitLab 链接不作为本地仓库路径 | 将 GitHub/GitLab 远端 URL 作为仓库路径调用状态/开始审查或填入面板 | 服务层拒绝并返回可读指引：只能填写本地目录，可清空输入点「切换」或填写本地工作副本；不把 URL 当本地路径探测，不泄漏原始异常 | 已自动化：`remote links are rejected with local-directory guidance`；未在真实 DSH 面板逐个输入远端链接（仅服务层断言）。 |
| TC-LR-04 | P1 | 多个嵌套子仓库不猜测 | 会话目录不是 Git 仓库且其下存在两个或更多本地仓库；仓库输入留空 | 返回可读错误并列出候选，提示在「仓库路径」填写明确的本地仓库目录；不自动任选其一，不启动审查 | 已自动化：`multiple nested repositories are never guessed`。 |
| TC-LR-05 | P1 | 缺失目录或非 Git 空目录返回可操作错误 | 显式填写不存在目录或没有任何 Git 子项目的普通目录 | 返回可读的本地目录指引，不暴露原始 `fatal` 堆栈；不创建任务 | 已自动化：`missing or non-Git directories keep an actionable error`。 |
| TC-LR-06 | P0 | 仓库路径按会话隔离，旧全局键不再影响当前会话 | 模拟旧版本遗留全局 `codex-review:repoPath` 为失效/其他目录；切换不同 sessionId 挂载面板并读取/写入路径 | 客户端只读取 `codex-review:repoPath:<sessionId>`；旧全局键仅清理不读取；会话内失效路径被清掉并回退当前会话目录，不串用其他会话的仓库 | 已自动化（静态契约）：`client reads repository paths only from the current session scope`、`client clears legacy and invalid stored overrides before falling back to session cwd`；真实 DSH 仅验证当前会话默认空输入，未做双会话 UI 切换。 |
| TC-LR-07 | P0 | 无历史任务时初始加载与点击「刷新」都保持空态 | 当前会话目录可解析但尚无本地审查任务；打开面板后点击「刷新」，监听后端响应与控制台 | `state` 返回 200 `{ok:true,snapshot:null,config}` 是合法空态；初始与刷新后都显示「尚未审查 / 尚未运行审查」，不出现「读取状态失败」或仓库错误，控制台零异常 | 已自动化/已实机：静态回归 `empty local state is a valid refresh result`；真实隔离 DSH 冒烟记录 `config` + 两次 `state`（初始、刷新）均 200，两个 state 均 `ok:true,snapshot:null`，初始与刷新文本均无「读取状态失败」，`consoleErrors:[]`。 |
| TC-LR-08 | P0 | 改动 `client.js` 后的真实 DSH 面板回归门禁 | 先执行 `npm test`（须 exit 0，含 TDZ 静态门禁）；在真实/隔离 DSH 加载当前插件，打开对话顶部代码审查面板与 PR 详情夹具，做排序、审查日志 Tab、切回审查代码、展开模型设置 | 两个面板均真实挂载可见，不被静默移除；基础交互正常；控制台零 `console.error`/未捕获异常，无 `Cannot access ... before initialization` 或 `slot entry crashed in 'shell.overlay'`；截图与控制台证据留存 | 已执行（真实隔离 DSH）：对话顶部本地审查面板与 PR 详情夹具均通过，排序、4 条日志、切回、模型设置展开正常，控制台零异常；证据见 TEST_REPORT §23，PR 原生详情因隔离环境无法连 GitHub GraphQL 的限制沿用报告 §22。 |

## 22. Codex 大提示词经 stdin 传递（STDIN，v3.6.4 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.4](./PRD.md) FR-03、§10 验收项 30。**状态说明：下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/pr-review.test.mjs` 新增的 `runCodex defaults to stdin for large prompts` 与 `test/check-fix-service.test.mjs` 新增的 Codex 大日志分析场景）；真实隔离 DSH + 无头 Chrome 完成渲染冒烟，详见 [TEST_REPORT.md §24](./TEST_REPORT.md)。通用前置条件沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-STDIN-01 | P0 | Windows 检查修复分析：约 4 万字符失败日志不触发 `ENAMETOOLONG` | 在 `test/check-fix-service.test.mjs` 编译假 `codex.exe`，配置 `engine:'codex'`；`readLogs` 返回 40,000+ 字符失败日志；启动检查失败自动修复并等待分析完成 | 假 `codex.exe` 被真实 `spawn` 成功；提示词经 stdin 传入而非 argv；分析返回 `non_code` 并安全进入 `blocked`，不提交、不推送、不调用 LLM；无 `spawn ENAMETOOLONG` | 已自动化：`Codex check-fix analysis sends large failure logs over stdin without ENAMETOOLONG`，通过。 |
| TC-STDIN-02 | P0 | `runCodex` 默认将 `prompt` 经 stdin 传入，argv 不含提示词 | 在 win32 下直接调用 `ReviewService.runCodex({ prompt: 约 4 万字符标记文本, ... })`，不显式传 `stdinPrompt`；检查子进程 argv 与 stdin | argv 中不出现提示词标记；stdin 与 `prompt` 完全一致；正常返回模型输出；显式 `stdinPrompt` 时以显式值为准 | 已自动化：`runCodex defaults to stdin for large prompts`，通过。 |
| TC-STDIN-03 | P0 | 检查修复修复轮 Codex 分支同样不把提示词拼进 argv | 审查 `check-fix-service.js` 的 `fixWithModel` Codex 分支，确认构造的 `codexPrompt` 同时作为 `prompt` 与 `stdinPrompt` 传给 `runCodex`；共享 `runCodex` 默认 stdin 行为由 TC-STDIN-02 覆盖 | 修复轮提示词（含大 diff/失败日志/上下文）经 stdin 传递，argv 仅保留可执行文件与沙箱/输出参数；不会因提示词长度触发 `ENAMETOOLONG` | 部分自动化：代码审查确认 + 共享 `runCodex` 默认 stdin 用例；未单独用大 diff 跑完整 Codex 修复轮进程级用例。 |
| TC-STDIN-04 | P0 | 改动服务代码后的真实 DSH 渲染冒烟（强制门禁） | 先执行 `npm test` 须退出码 0（含 TDZ 静态门禁）；启动真实/隔离 DSH 加载当前插件，用真实浏览器/CDP 打开代码审查 PR 详情，监听 `console.error`/未捕获异常；同会话切换「倒序/正序」、打开「审查日志」Tab、切回「审查代码」Tab、展开「模型设置」 | 面板真实挂载并显示 PR、状态与轮次时间线；排序、日志/技术输出切换、切回、模型设置均正常；控制台零 `console.error`/未捕获异常，无 TDZ 或 `slot entry crashed in 'shell.overlay'`；未点击保存/重新审查/继续修复等写操作 | 已执行（真实隔离 DSH）：`exceptions=0 consoleErrors=0 consoleWarnings=0 logErrors=0`，证据见 TEST_REPORT §24 与 `docs/prototype-shots/real-dsh-enametoolong-*`。 |
| TC-STDIN-05 | P1 | 既有引擎选择、审查/修复与回退语义回归 | 全量执行 `npm test`，检查 PR 审查、检查修复、PR API、台账、手动建议、重新推送、暂停恢复、工作区占用、本地仓库路径、面板契约与原型等套件 | 全部退出码 0；DSH 引擎路径不读取 stdin；`auto` 回退、Codex 只读审查、自动/手动修复、检查修复既有行为不变；PR review 16 项、check-fix 8 项等通过 | 已自动化（回归）：`npm test` 全量退出码 0（结果见 TEST_REPORT §24）。 |
| TC-STDIN-06 | P1 | 已失败的旧任务需用户重新触发 | 升级/重载插件后查看此前因 `spawn ENAMETOOLONG` 停在失败态的任务，分别点击「重新分析」或「重新发起」 | 旧任务不会自动重跑；用户重新触发后走新代码路径，大日志不再因 argv 超长失败；若仍有模型/权限/日志读取等其他原因则按原有可读错误展示 | 未自动化（交互/升级场景）：本次未对真实 DSH 中旧失败任务点击重试，仅给出操作指引。 |

## 23. 真实 DSH 会话目录解析（SCD，v3.6.5 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.5](./PRD.md) FR-02、§10 验收项 31、§11 风险表。**状态说明：下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含新增 `test/session-cwd.test.mjs` 4 项与 `dock-panel` 的 TDZ 静态门禁）；真实隔离 DSH + 无头 Chrome CDP 打开对话顶部「代码审查」，断言后端 `state` 请求的 `repoPath` 等于会话目录、`ok:true,snapshot:null`、零控制台异常，详见 [TEST_REPORT.md §25](./TEST_REPORT.md)。通用前置条件沿用第 1 节；涉及真实 DSH 的用例必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-SCD-01 | P0 | 从 DSH session 作用域标准 hooks 解析当前会话目录 | `conversation.session.header.utilities` slot 只注入 `sessionId/useProjection/useSessions/useWorkspaces`，不含 `props.session.header.cwd`；挂载对话顶部审查触发器并查询状态 | 触发器稳定、无条件调用三个标准 hooks：`useProjection('workingDirectory')`、`useSessions(snapshot.byId[sessionId].cwd)`、`useWorkspaces(拥有该会话的 workspace.path)`；不读取未注入字段导致后端回退 Host `process.cwd()` | 已自动化：`trigger resolves session cwd from DSH standard session hooks`（静态断言标准 hooks 与取值表达式）。 |
| TC-SCD-02 | P0 | 解析出的会话 cwd 传给面板与后端 `state/start` | 标准 hooks 返回会话目录，面板仓库输入留空；点击「代码审查」并观察 `POST /codex-review/api` 请求体 | `repoPath` 等于会话目录（非 DSH 配置目录）；面板显示「尚未审查」空态，`state` 返回 `ok:true,snapshot:null`，不再出现「当前目录不是 Git 仓库或无法访问」 | 已自动化/已实机：`trigger passes resolved cwd to the panel and keeps props.session only as fallback`；真实隔离 DSH 冒烟记录 `config` + 2 次 `state` 请求 `repoPath` 均为 seeded 会话目录，HTTP 200、`ok:true,snapshot:null`、`consoleErrors:[]`。 |
| TC-SCD-03 | P0 | 取值优先级与空值处理 | `workingDirectory`、`snapshot.byId[sessionId].cwd`、workspace `path`、旧 `props.sessionCwd`/header `cwd` 分别缺失/带空格/同时存在；执行解析函数 | 优先级 `workingDirectory` > session `cwd` > workspace `path` > 旧 `sessionCwd`/header `cwd`；字符串 trim 后使用，空串/空值跳过；全空返回空串；旧字段仅在标准来源全部缺失时作最后兼容回退 | 已自动化：`cwd priority is workingDirectory > session cwd > workspace > legacy, with trimming`（执行解析函数断言 5 组输入）。 |
| TC-SCD-04 | P1 | 旧宿主/单测缺少标准 hooks 时不崩溃 | 注入不含 `useProjection/useSessions/useWorkspaces` 的旧 props；挂载触发器并做基础交互 | 用无状态回退 `noSessionCwdHook` 稳定调用，字符串 key 与 selector 形式都不抛错；按旧的 `sessionCwd`/`props.session.header.cwd` 兼容回退；`npm test` 全绿且真实 DSH 面板未被静默移除 | 已自动化：`stateless hook fallback tolerates string keys and calls selectors with an absent snapshot`；真实隔离 DSH 冒烟确认面板挂载、排序/审查日志/切回/模型设置展开可用、零异常。 |

## 24. 检查失败「证据不足」继续检查并尝试修复（UNCERTAIN，v3.6.6 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.6](./PRD.md) FR-05、§10 验收项 32、§11 风险表。**状态说明：下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/check-fix-service.test.mjs` 新增两项回归）；真实隔离 DSH + 无头 Chrome 完成渲染冒烟，详见 [TEST_REPORT.md §26](./TEST_REPORT.md)。通用前置条件沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-UNCERTAIN-01 | P0 | 证据不足但证据中包含文件路径时继续读取并尝试修复 | `makeLlm` 分析返回 `category:'insufficient_evidence'`、`actionable:false`、`suggestedFiles:[]`，`evidence` 含 `at src/math.js:2:10`；启动检查修复并等待终态 | 归一化后 `actionable:true` 且 `suggestedFiles` 含 `src/math.js`；仍调用一次修复模型，修复提示含该文件源码；提交推送后新 head 检查通过，任务 `passed`；日志含「日志证据不足，继续检查仓库并尝试修复」 | 已自动化：`insufficient evidence still inspects an evidence path, attempts a fix and verifies the new head`，通过。 |
| TC-UNCERTAIN-02 | P0 | 证据未给出文件路径时回退到 PR diff | 分析返回 `insufficient_evidence`，`evidence` 仅含断言失败文本、无任何路径；启动检查修复并等待终态 | `suggestedFiles` 为空但任务仍进入修复；修复提示含 `--- CHANGED CODE (PR diff) ---` 与 PR diff 中的改动源码；提交推送后新 head 检查通过，任务 `passed` | 已自动化：`insufficient evidence with no file path uses the PR diff as repair context`，通过。 |
| TC-UNCERTAIN-03 | P0 | 非代码故障仍直接阻断 | 分析返回 `category:'non_code'`；启动检查修复 | 不调用修复模型、不修改文件、不提交不推送，任务 `blocked` | 已自动化（既有回归）：`non-code failure is reported as blocked with no edits, commits or pushes`，通过。 |
| TC-UNCERTAIN-04 | P0 | Codex 修复轮允许检查仓库但不得自行提交/推送 | 审查 `check-fix-service.js` 的 `CHECK_CODEX_FIX_SYSTEM_PROMPT` 与 `fixWithModel` Codex 分支 | 提示允许读取仓库、运行本地检查、直接修改源码做最小修复，明确不得自行 `git commit`/`git push`，无法安全修复则不改并说明；仍经 `stdinPrompt` 传递提示 | 部分自动化：代码审查确认；未单独用真实 Codex 跑完整检查修复轮（见 TEST_REPORT §26 限制）。 |
| TC-UNCERTAIN-05 | P0 | 改动渲染文案后的真实 DSH 渲染冒烟（强制门禁） | 同步当前工作区插件到隔离副本；启动隔离 DSH Host 与无头 Chrome；打开代码审查 PR 详情，加载只读快照夹具；切换倒序/正序、打开审查日志、切回审查代码、展开模型设置 | 审查面板真实挂载可见，显示 PR、状态与轮次时间线/问题；排序、日志、切回、模型设置均正常；`consoleErrors:[]`，无未捕获异常、无 TDZ 或 `slot entry crashed`；未触发真实模型/写入 | 已执行（真实隔离 DSH）：`DSH_RETRY_PUSH_SMOKE_PASSED`，`consoleErrors:[]`，证据见 TEST_REPORT §26 与 `docs/prototype-shots/v366-dsh-*`。 |
| TC-UNCERTAIN-06 | P1 | 全量自动化回归 | 在 `codex-review/` 执行 `npm test` | 退出码 0；`CHECK_FIX_TESTS_PASSED 10`；TDZ 静态门禁与原型 12 项通过；既有非代码阻断、暂停/恢复、停止、轮次上限、大日志 stdin 等场景不变 | 已自动化：`npm test` 全量退出码 0（结果见 TEST_REPORT §26）。 |

## 25. 审查面板默认显示当前会话工作区目录（DEFAULT-CWD，v3.6.7 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.7](./PRD.md) FR-02、§10 验收项 33、§11 风险表。**状态说明：下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/local-repo-path.test.mjs` 新增的 5 项默认显示/覆盖归一断言）；真实隔离 DSH 本地面板与 PR dock 渲染冒烟均零控制台异常，详见 [TEST_REPORT.md §30](./TEST_REPORT.md)。通用前置条件沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-DEFCWD-01 | P0 | 输入框默认显示当前会话工作区 | 当前会话 `cwd` 为已注入的工作区目录，浏览器无该会话覆盖值；打开对话顶部审查面板 | 输入框可见值等于当前会话目录，占位文案为「默认使用当前会话工作区，可填写其他本地 Git 仓库目录」，输入框 `aria-label="仓库路径"`；`state` 请求的 `repoPath` 为空，交给后端按会话目录审查 | 已自动化：`panel shows session cwd by default and stores only explicit overrides`；真实隔离 DSH 证据 `repoInputValue` 等于会话目录、`apiRequests` 无显式覆盖。 |
| TC-DEFCWD-02 | P0 | 会话目录晚于面板挂载时同步默认值 | 面板先挂载，`sessionCwd` 后续解析完成且无覆盖 | effect 把输入框更新为当前会话目录；`repoPath` 仍为空，不会把默认值当成用户覆盖写入本地存储 | 已自动化：源码校验 effect 存在；真实隔离 DSH 本地冒烟确认面板可见且路径为会话目录。 |
| TC-DEFCWD-03 | P0 | 清空或填回当前工作区恢复默认 | 输入框改为其他本地仓库后点击「切换」，再清空或填回当前工作区并点击「切换」 | 只有其他仓库写入 `codex-review:repoPath:<sessionId>`；清空/同值输入归为无覆盖、删除该会话键、输入框恢复显示当前工作区；`state/start` 继续按当前会话目录审查 | 已自动化：`normalizeRepoOverride` 空值/同值/显式路径三项断言与客户端存储清理断言。 |
| TC-DEFCWD-04 | P1 | 失效覆盖清除后输入框恢复默认 | 预置当前会话失效覆盖路径；打开面板等待状态请求 | 仅清除该会话路径并回退当前会话目录，输入框恢复显示当前工作区；橙色提示不暴露 `fatal` 堆栈，普通对话不出现工具结果错误 | 已自动化：源码校验 `setRepoInput(sessionCwd)` 与提示文案；既有会话隔离/失效回退回归通过。 |
| TC-DEFCWD-05 | P0 | 改动渲染文案后的真实 DSH 渲染冒烟（强制门禁） | 同步最终插件到隔离副本；启动隔离 DSH Host 与无头 Chrome；打开本地审查面板与 PR 详情，加载只读快照夹具；本地面板做刷新/轮次按钮交互，PR dock 做排序/日志/切回/模型设置交互 | 面板真实挂载可见，默认显示当前会话工作区；PR dock 显示状态与轮次时间线/问题；交互正常；CDP `consoleErrors:[]`，无未捕获异常、无 TDZ 或 `slot entry crashed`；未触发真实模型/写入 | 已执行（真实隔离 DSH）：`local-smoke.mjs` 与 `smoke.mjs` 退出码 0，`consoleErrors:[]`，证据见 TEST_REPORT §30 与 `docs/prototype-shots/v367-*`。 |
| TC-DEFCWD-06 | P1 | 全量自动化回归 | 在 `codex-review/` 执行 `npm test` | 退出码 0；TDZ 静态门禁、本地路径/会话目录回归与原型 12 项通过；既有审查/修复/暂停恢复/大日志等场景不变 | 已自动化：`npm test` 全量退出码 0（结果见 TEST_REPORT §30）。 |

## 26. Codex 模型目录下拉（CDM，v3.6.8 新增；方案确认，生产实现待开发）

> 对应需求：[PRD v3.6.8](./PRD.md) FR-03、FR-10、FR-11、§8.7、§10 验收项 34、§11 风险表。**状态说明：本版本仅交付方案、PRD、交互原型与测试用例；生产代码未改动，表中「原型已覆盖」指 `docs/prototype.html` v2.8.0 经 `test/prototype.test.mjs` 真实浏览器执行的用例，不代表生产实现已通过。** 原型实跑：在 `codex-review/` 执行 `node --test test/prototype.test.mjs`，新增 4 个场景、15 项 check 全部通过（`PROTOTYPE_TESTS_PASSED 15`）。通用前置条件沿用第 1 节；生产实现后必须补 §17 强制渲染冒烟与 TC-CFG-12。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-CDM-01 | P0 | 真目录来源与去重过滤 | 读取 `codex-app-server model/list` 目录；切换原型场景为 catalog=ready | 选项来自真实 CLI 目录而非手写列表；按 slug 去重、过滤隐藏/内部型号（如 `gpt-reserve`）；不额外调用模型、不发送代码 | 原型已覆盖目录展示与隐藏过滤（TC-PROTO-16）；生产目录读取待实现（TC-CFG-07）。 |
| TC-CDM-02 | P0 | 三态选项与默认语义 | 打开面板观察 Codex 模型下拉；选择目录项/自定义项并保存 | 首项「跟随 CLI 默认」（`model=''`，不传 `-m`）；目录项写入 `model` 并传 `-m <slug>`；自定义项非空无空白，空值/含空白显示校验提示不可保存 | 原型已覆盖（TC-PROTO-16/17）；生产保存语义待实现（TC-CFG-08）。 |
| TC-CDM-03 | P0 | 目录不可用与缓存降级 | 依次切换 catalog 为 cached / unavailable / loading / ready | cached 标注「目录查询失败，显示上次成功缓存（时间）」且不编造默认；unavailable 明确提示目录不可用、保留已保存选择、不阻断保存；loading 禁用下拉；ready 恢复完整列表 | 原型已覆盖（TC-PROTO-18）；生产降级待实现（TC-CFG-09）。 |
| TC-CDM-04 | P0 | 两处面板共享配置 | 主面板保存；PR 抽屉保存；切 DSH-only 后切回 | 任一处保存两端即时同步；DSH-only 两端下拉禁用但保留值，切回 codex 恢复；配置只影响下一次审查，不改写当前快照 | 原型已覆盖（TC-PROTO-17）；生产共享待实现（TC-CFG-10/11）。 |
| TC-CDM-05 | P1 | 窄屏与可访问性 | 视口 390×844 打开面板展开模型设置；键盘操作下拉与保存 | 设置项纵向堆叠、保存按钮独立成行、无横向溢出；下拉与输入框可见可操作，控件有可读标签 | 原型已覆盖（TC-PROTO-19）；生产布局待实现复核。 |
| TC-CDM-06 | P0 | 改动渲染后的真实 DSH 渲染冒烟（强制门禁） | 生产实现后同步插件到隔离 DSH，打开本地面板与 PR dock，展开模型设置、切换下拉、保存并切 Tab | 面板实际挂载可见、下拉与保存可用，`consoleErrors:[]`，无 TDZ / `slot entry crashed`；未触发真实模型或写入 | 待生产实现（TC-CFG-12，见 §17 门禁）。 |

## 27. 本地审查三分区工作台（LOCAL，v3.6.9 历史方案；已被 v3.9.1 共享 DockPanel 本地模式收敛）

> 对应需求：[PRD v3.6.9](./PRD.md) FR-17、§5.7、§7.6、§8.8、§10 验收项 35、§11 风险表。**状态说明：本节为 v3.6.9 旧方案记录，不再作为当前生产验收目标；v3.9.1 已把普通对话本地审查改为复用共享 `CodexReviewDockPanel`（`mode:'local'`），当前验收以第 50 节 `TC-V391-*` 为准。** 下述「原型已覆盖」「生产实现待复核」均为历史口径；不得据此宣称当前实现通过。通用前置条件沿用第 1 节；真实 DSH 本地弹层与 PR dock 双入口冒烟必须按 §17 执行并记录到测试报告新章节。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-LOCAL-01 | P0 | 默认四分区入口与常驻操作区 | 在真实 DSH 对话顶部点击「代码审查」入口打开本地面板（原型用 `local-workbench` 场景）；分别在无任务、运行中、等待合并、终态四种快照下观察布局 | 面板默认四分区：顶部常驻区 + `代码审查`（默认选中）/ `审查日志` / `模型设置` 三个内容分区；顶部常驻区在各分区均可见且状态一致，始终显示状态胶囊/摘要、仓库路径输入框与「切换」、开始/重新审查、运行中「取消」、「刷新」与关闭，运行中禁用刷新；入口仍走 `conversation.session.header.utilities`，不复制 PR 详情原生右栏面板 | 原型已覆盖三分区与常驻栏；生产实现待复核 |
| TC-LOCAL-02 | P0 | 代码审查分区步骤条、轮次时间线与问题台账 | 加载含 `reviewRounds[]`/`fixRounds[]`/`issues[]` 的结构化快照；检查阶段 `preflight→reviewing→fixing→testing→committing→pushing→done`；分别覆盖未配置 `testCommand`、无 origin、失败阶段；轮询并切换分区 | 步骤条按序展示、当前阶段高亮、已完成阶段显示完成态，未配 `testCommand` 时 `testing` 标跳过、无 origin 时 `pushing` 标跳过或隐藏，失败/中断/取消在对应阶段标注原因摘要；轮次时间线以 `reviewRounds[]`（轮次号/结论/引擎/findings 摘要/耗时）与 `fixRounds[]`（轮次号/`mode` 自动或手动定向/目标问题/文件改动/提交 sha/测试结果/推送状态）为准，默认全部展开；`issues[]` 按编号升序列出严重度 Chip、标题、文件:行、状态、所属轮次、最近修复方式与失败摘要，编号跨分区切换与轮询稳定；折叠区展示原始建议与证据，不暴露原始模型输出或凭据 | 原型已覆盖步骤条/时间线/台账；生产实现待复核 |
| TC-LOCAL-03 | P0 | 审查日志分区按 source+round 分组、脱敏与上限 | 加载含多 `source`/`round` 的 `logEvents[]`；展开/折叠技术详情；注入原始命令、stdout/stderr 与 token；构造超过上限的事件量 | 以 `logEvents[]` 为数据源按 `source→round→time` 分组，组标题可读（如「第 1 轮审查」「自动修复 · 第 1 轮」）；关键事件组默认展开、技术输出默认折叠；原始命令/模型输出/git 输出仅进入 `technical` 且脱敏，不混入主文案；同一事件运行中创建、完成后原地更新、不重复追加；超上限只显示最近 N 条并提示「仅显示最近 N 条」，不丢弃运行中事件；切换分组/展开技术详情不改变任务状态 | 原型已覆盖分组、折叠与脱敏；生产实现待复核 |
| TC-LOCAL-04 | P0 | 模型设置分区承接 v3.6.8 Codex 下拉与 DSH 设置 | 打开模型设置分区；切换引擎、Codex 目录下拉（跟随默认/目录项/自定义）、DSH provider/model/reasoningEffort；保存后观察当前快照并发起下一次审查 | 该分区承接原面板内联的引擎/模型设置并沿用 v3.6.8 Codex 目录下拉（三态选项、目录缓存降级、自定义校验）与 DSH 字段；保存提示明确「下次审查即生效」，当前快照不被改写；配置两端共享沿用 TC-CFG-10/11；DSH-only 禁用 Codex 下拉但保留值，切回恢复；窄屏字段纵向堆叠、保存按钮独立成行 | 原型已覆盖模型设置分区；生产实现待复核（TC-CFG-07~12） |
| TC-LOCAL-05 | P0 | 旧快照 findings/logs/commits 回退并标注旧格式 | 加载缺少 `reviewRounds/fixRounds/issues/logEvents` 的旧快照（含 clean、push_failed、max_rounds、无轮次的极老快照、空数组与 `null`）；分别渲染三个分区并轮询 | 面板从既有 `findings[]`/`commits[]`/`logs[]`、`round`/`phase`/`status` 派生只读展示并标注「旧格式」，不显示空白时间线；极老快照只显示「当前问题」，不编造轮次或已解决；旧 `logs[]` 回退为「历史记录（旧格式）」分组并保留原顺序；空数组/缺失字段/`null` 渲染为空态或跳过分组、不抛异常；派生过程不反向写回快照、不新增/删除问题编号、不改变既有终态语义 | 原型已覆盖旧数据回退（`local-workbench-legacy`）；生产实现待复核 |
| TC-LOCAL-06 | P0 | 分区切换与展开无副作用、API 契约不变 | 在运行中面板反复切换三个分区、展开/折叠技术详情与日志分组、折叠问题行；监听 `/codex-review/api` 请求、本地存储与任务状态；切到 PR 详情面板再切回 | 切换/折叠只改展示，不取消后台任务、不重发 `state/start` 请求、不重置审查状态、不写 Host 配置；`localTab`/`technicalOpen`/`logGroupOpen` 仅为 UI 状态、不进入 API 请求；不新增 action，`/codex-review/api` 与 `/codex-review/pr-api` 请求/响应契约不变；不触发真实模型或写入；本地与 PR 面板分别持有 Tab/展开/筛选状态、互不串状态；会话切换重置本地 Tab 状态 | 原型已覆盖切换无副作用；生产实现待复核 |
| TC-LOCAL-07 | P1 | 窄屏与无障碍 tablist/tab/tabpanel | 视口 390×844（另测 359px 窄栏）打开面板；检查 Tab 语义与键盘操作（Tab/方向键/Enter/Space/Esc）；检查阶段、严重度、状态是否仅靠颜色表达 | Tab 行位于仓库路径行下方、顺序固定为 `代码审查 | 审查日志 | 模型设置`，默认选中「代码审查」；使用 `role="tablist"/"tab"/"tabpanel"` 与 `aria-selected`/`aria-controls`，方向键可切换且切换后焦点保持在对应 Tab，不自动跳转、不触发模型；窄屏 Tab 横向等宽不溢出，必要时可横向滚动但不遮挡关闭按钮；阶段/严重度/状态不只用颜色表达，折叠控件为原生 `button` 并带可读 `aria-label`；Esc 仍关闭面板 | 原型已覆盖窄屏与 Tab 语义；生产实现待复核 |
| TC-LOCAL-08 | P0 | 生产实现后真实 DSH 渲染冒烟与 TDZ 静态门禁（强制门禁） | 先在 `codex-review/` 执行 `npm test`（须 exit 0，含 `TC-RENDER-01` TDZ 静态门禁）；按 §17 同步插件到隔离 DSH，打开对话顶部本地面板与 PR 详情、加载只读快照夹具；同会话切换三个分区、展开步骤条/轮次/问题台账、切换日志分组与技术详情、展开模型设置；监听 `console.error` 与未捕获异常 | `npm test` 全绿；真实 DSH 中面板实际挂载可见，三分区、步骤条、轮次时间线、问题台账、日志分组与模型设置均正常，无横向溢出或遮挡；控制台零 `console.error`/未捕获异常，尤其无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；面板不被静默移除；未触发真实模型、写入或保存；截图与控制台记录留存；`TC-RENDER-01/02/03`、`TC-E2E-06` 与 `TC-CFG-12` 同步回归。不得以 `docs/prototype.html`、`test/prototype.test.mjs` 或单测通过替代 | 待生产实现（见 §17 门禁） |

## 28. 手动定向修复推送失败重新推送（MANUAL，v3.6.11 需求调整；已实现）

> 对应需求：[PRD v3.6.11](./PRD.md)（v3.6.11 变更记录、§4.1、§5.3~§5.6、FR-15/FR-16、§7.5、§8.6、§10 验收项 22/24/28）；将「重新推送」适用范围从自动修复扩展到手动定向修复推送失败。覆盖情况来自 `test/pr-manual-retry-push.test.mjs`、`test/dock-panel.test.mjs` 与真实隔离 DSH 渲染冒烟（[测试报告 §34](./TEST_REPORT.md)）；原型 `docs/审查轮次与日志原型.html` 同步新增 `manual_push_failed / manual_retry_reviewing / manual_retry_passed` 三个演示场景。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-MANUAL-RETRY-01 | P0 | 手动修复推送失败后直接重新推送并单轮复审 | 对仅有非阻塞建议的 `clean` 审查发起手动定向修复；模拟推送网络失败后点击「重新推送」，恢复可推送条件 | 失败时任务仍为 `clean`、建议仍为 `advisory`（`manual_push_failed`），本地提交与工作副本保留；面板显示「重新推送」按钮（即使 `autoFix:false`）；重试保留本地提交、核对远端并普通推送（远端前进时先变基），成功后仅执行一轮复审、不进入自动修复循环、不改动其他建议；复审通过则建议 `resolved`，仍报告则保持非阻塞 | 自动化通过（4 项真实 Git 场景）+ 真实 DSH 只读夹具冒烟通过 |
| TC-MANUAL-RETRY-02 | P1 | 重新推送再次失败仍可继续重试 | 首次失败后点击「重新推送」，再次模拟网络失败，然后恢复推送并第三次重试 | 二次失败仍保持 `clean`/`advisory`，`fixRounds` 检查点仍为 `push_failed` 且 `commitSha` 不变，不调用审查模型，可再次点击「重新推送」；恢复后成功并单轮复审 | 自动化通过 |
| TC-MANUAL-RETRY-03 | P1 | 无检查点与只读场景拒绝重试 | 对无未推送本地检查点的 `clean` 审查调用 `retry-push`；对只读快照检查按钮 | 服务端返回「只有修复已提交但推送失败的 PR 审查可以重新推送」；只读模式不显示「重新推送」按钮，自动修复 `push_failed` 的既有行为与按钮保持兼容 | 自动化通过 |
| TC-MANUAL-RETRY-04 | P1 | 原型与文档需求口径一致性 | 打开 `docs/审查轮次与日志原型.html`，切换「手动修复推送失败」→「重新推送」→「手动修复重新推送后通过」场景，核对失败卡片、底部主按钮、时间线与日志分组；对照 PRD §5.6/FR-16 与本报告 §34 | 手动修复推送失败场景任务徽标仍为「审查通过」、建议 #1 保持非阻塞，失败卡片显示本地提交与下一步提示，底部主按钮为「重新推送」；点击后演示重新推送与第 3 轮定向复审通过、不进入自动修复循环；日志保留失败→重推→复审三段历史；原型 `DATA` 场景名称与 PRD/测试用例口径一致 | 已同步：原型三场景与按钮交互、`PRD.md` 全篇口径、`TEST_CASES.md` 第 18/19/28 节与 `TEST_REPORT.md` §34 已统一为 v3.6.11 需求调整 |


## 29. 自动修复失败后原地重试（RF，v3.6.10 新增；已实现）

> 对应需求：[PRD v3.6.10](./PRD.md)（FR-14「失败后原地重试」）；实现：`review-service.js`、`review-ledger.js`、`client.js`。**状态：已实现；自动化与真实隔离 DSH 冒烟证据见 [TEST_REPORT §33](./TEST_REPORT.md)。**

| 编号 | 优先级 | 场景 | 步骤 | 期望 | 覆盖 |
| --- | --- | --- | --- | --- | --- |
| TC-RF-01 | P0 | `blocked` 失败修复入口条件 | 构造自动修复失败的任务：`status='blocked'`、`autoFix=true`、非只读、当前 `round` 最后一条非手动修复记录 `status='failed'`、`pushed=false`、仍有 `open/still_open` 阻塞；渲染 PR 面板 | 底部显示全宽主按钮「重试修复」（`data-codex-review-action='continue'`），次按钮「重新审查」「刷新状态」；「重新审查」降为次按钮；修复卡显示「失败」与不重复的超时/报错/无改动事实；处理中显示「正在重试修复…」并禁用 | `dock-panel.test.mjs` 静态断言 + 真实 DSH 冒烟 |
| TC-RF-02 | P0 | 非可重试的 `blocked` 不提供入口 | 分别构造首审/复审模型失败导致的 `blocked`、`readOnly=true`、`autoFix=false`、失败记录属于手动定向修复或非当前轮次、台账无待处理阻塞；渲染面板并调用 `POST continue` | 不显示「重试修复」；服务端 `continuePr` 返回 409（只有仍有待处理阻塞问题的失败自动修复可重试），任务保持 `blocked`，`jobId`、预算、记录、台账、评论不变，模型调用为 0 | `review-ledger-service.test.mjs` `continue-blocked-review`；`dock-panel.test.mjs` |
| TC-RF-03 | P0 | 同轮重试不重审、不追加预算 | `reviewRounds` 最后一轮为阻塞结论且失败修复对应当前轮次；调用 `continuePr` 并解除模型故障，令同轮修复成功推送，随后复审通过 | 立即返回 `running`、同一 `jobId`、`maxRounds` 不变、无 budget 事件；修复轮次号复用失败的原轮次、`fixRounds.length` 不增加；不调用审查模型直到新提交推送后的复审；修复成功后复审通过，`reviewCalls=2`（首审+复审）、`fixCalls=1`、`commits=1`、`pushed=true`、失败状态/旧错误清空、阻塞问题 `resolved` | `review-ledger-service.test.mjs` `continue-failed-fix`（#210） |
| TC-RF-04 | P0 | 远端 head 变化与并发保护 | 失败态下令 Forge 远端 `headSha` 与 `job.pr.headSha` 不一致后调用 `continuePr`；恢复 head 后成功进入 `running` | head 不一致时拒绝并提示「PR 已有新的提交，无法沿用当前审查结论继续修复」，任务仍 `blocked`，失败记录/预算/台账保持不变；重试运行中重复请求返回 409/幂等拒绝，不产生并发修复 | `pr-api.test.mjs`（409 映射）、`continue-failed-fix` |
| TC-RF-05 | P0 | 修复超时文案与可操作提示 | 使修复子进程挂起至 20 分钟上限（测试用真实 `runCodex` 短超时 + stub）；随后恢复模型并重试 | `runCodex` 返回 `timedOut:true`、`aborted:false`、非 0 退出；`runFix` reject `error.code='ETIMEDOUT'`，message 包含「Codex 修复超时：超过 20 分钟未完成…可点击「重试修复」重新执行本轮修复，沿用当前审查结论，无需重新审查」，不包含模型 stdout 的 `Reading prompt from stdin`；手动定向修复提示不含重试按钮指引；→ 任务 `blocked` + fix 记录 `failed`/`pushed:false`，面板事实为「本轮修复超时，尚未提交或推送」，不再误报「未产生可提交的改动」，按钮/错误提示允许同轮重试 | `review-ledger-service.test.mjs` `fix-timeout` + 真实 DSH 冒烟 |
| TC-RF-06 | P0 | 审查阶段超时与无改动/报错区分 | 对 `runReview`、`runCodexPrReview` 注入 `timedOut:true`；渲染 DSH 修复轮次失败卡历史 | 审查超时错误包含「Codex PR 审查超时」/「Codex 第 N 轮审查超时」并提示重新审查，不把 prompt 回显当错误；修复失败卡片按 `fix.error` 区分：含「超时」→超时事实、无改动/无该关键字→「本轮修复未产生可提交的改动」或「本轮修复失败，尚未提交或推送」，不再一律归为未改动；只有当前 blocked 轮次展示重试指引，历史失败卡不误导 | `fix-timeout`；`dock-panel.test.mjs`「dock retries a failed automatic fix round…」 |
| TC-RF-07 | P1 | 台账、事件与 PR 评论文案一致 | 失败后查看 `issues[].reason`、`ledgerSummary.note`、关键日志 `next`、PR 评论；再重试成功查看终态 | 失败时问题保持 `open`/`reason='fix_failed'`，摘要「流程已中止：PR 修复失败，请查看错误信息后重试。第 N 轮自动修复未完成，可点击「重试修复」沿用当前审查结论重新执行，不重新审查、不追加预算；也可人工处理后重新审查。」；日志下一步与摘要口径一致；重试成功复审通过后问题 `resolved`、`ledgerSummary` 显示已解决、评论幂等更新为「审查通过」；无重复评论/轮次 | `review-ledger-service.test.mjs`、真实 DSH 冒烟文本断言 |
| TC-RF-08 | P0 | 真实隔离 DSH 渲染冒烟与 TDZ 门禁（强制） | `npm test` 退出码 0（含 `dock panel never reads a top-level const before its declaration`）；把 `client.js`、`review-service.js`、`review-ledger.js` 同步到隔离插件，用真实隔离 DSH + 无头 Chrome/CDP 打开 PR 详情，加载 blocked/failed timed-out 只读夹具；同会话切换倒序/正序、打开审查日志、切回代码审查、展开模型设置；随后点击「重试修复」验证 `continue` 请求、运行态与成功终态 | 面板真实挂载可见，显示 PR、状态、重试按钮、超时失败事实和下一轮时间线；切换排序/日志/模型设置全程无新增 `console.error`/未捕获异常、无 TDZ 或 `slot entry crashed`；点击后请求为 `continue`、运行态显示「正在重试修复…/修复中」、成功后显示「已推送」与「审查通过」，无重试失败遗留错误 | 真实隔离 DSH 冒烟（`retry-fix-*.png`、`dsh-retry-fix-console-20261222.json`） |

## 30. Codex 修复失败自动回退 DSH 模型（FB，v3.6.12 新增；已实现）

> 对应需求：[PRD v3.6.12](./PRD.md) FR-03「修复阶段回退」、§5.4、§10 验收项 36；实现：`review-service.js`、`client.js`、`docs/prototype.html` v3.0。**状态：已实现；原型真实浏览器验证、自动化与真实隔离 DSH 冒烟证据见 [TEST_REPORT §36](./TEST_REPORT.md)。**

| 编号 | 优先级 | 场景 | 步骤 | 期望 | 覆盖 |
| --- | --- | --- | --- | --- | --- |
| TC-FB-01 | P0 | PR 自动修复超时后自动回退 DSH，同轮完成提交推送与复审 | `engine=auto`、PR 自动修复开启、有可用 DSH provider/model；首轮审查由 `runCodexPrReview` stub 返回阻塞问题；Codex 修复超时；DSH 修复返回有效修改，DSH 复审返回 clean | 最终 `status='clean'`、`engine='dsh'`；同一 `jobId`、`fixRounds.length=1` 且 `round=1`、`status='pushed'`、`pushed=true`、`engine='dsh'`、`engineLabel='DSH 模型（fake-provider/fake-model）'`；`reviewRounds.length=2`、`llm.fixCalls()=1`、`llm.reviewCalls()=1`（首轮为 stub）；`lastEngineFallback.kind='runtime'` 且 reason 匹配 `/Codex 修复超时/`；日志含「第 1 轮修复：Codex 未能完成（Codex 修复超时，已终止进程），自动回退 DSH 模型」，时间线 warning 含回退 provider/model 与「不增加审查轮次」；PR 分支被 DSH 修复提交推进，`pr.headSha` 与远端一致 | `test/review-ledger-service.test.mjs` `fallback fix: timed-out Codex repair is finished by DSH in the same round` |
| TC-FB-02 | P0 | Codex 正常退出但无有效改动时回退 DSH | 场景 A：PR 审查 stub 报告阻塞，Codex 修复返回 code 0、stdout「无需改动」且工作区无改动，DSH 修复返回有效修改并复审 clean；场景 B：本地审查自动修复同样在 Codex 无改动后回退 DSH | A：最终 `clean`、`engine='dsh'`、`lastEngineFallback.kind='runtime'` 且 reason 匹配 `/Codex 修复轮次未产生任何文件改动/`，`fixRounds.length=1`、`engine='dsh'`、`status='pushed'`、`reviewRounds.length=2`、`llm.fixCalls()=1`、`llm.reviewCalls()=1`，日志记录「Codex 修复轮次未产生任何文件改动…自动回退 DSH 模型」；B：本地任务 `clean`、`engine='dsh'`，DSH 修复 1 次后仓库无未提交差异，不再调用 DSH 审查模型 | `review-ledger-service.test.mjs` `fallback fix: no-change Codex repair falls back to DSH in the same round`；`test/fallback.test.mjs` `local auto-fix falls back to DSH after Codex made no file changes` |
| TC-FB-03 | P0 | 回退只尝试一次，DSH 也失败时合并两边原因 | `engine=auto`、有 DSH provider/model，Codex 修复退出 1（stderr「Codex exploded」），DSH 模型 stream 抛出 `DSH provider offline`，直接调用 `runFix` | `runFix` reject：message 同时包含 Codex 失败原因（`Codex 修复失败…Codex exploded`）与「已自动回退 DSH 模型，但 DSH 修复仍失败…DSH 模型调用失败…DSH provider offline」；`job.engine='dsh'`、`lastEngineFallback.kind='runtime'` 且 reason 匹配 `/Codex 修复进程异常退出（退出码 1）/`，日志记录回退 provider/model；不出现第二次回退 | `review-ledger-service.test.mjs` `fallback fix: when DSH also fails both causes are preserved` |
| TC-FB-04 | P0 | 显式 Codex 不回退；只读/自动修复关闭/无可用 DSH 模型/取消暂停的守卫 | 显式 `engine='codex'` 且 Codex 修复退出 1；代码守卫检查 `engineMode !== 'auto'`、无 `modelSelection` 或无 `llm.stream`、`cancelRequested/pauseRequested/stopRequested` 时直接返回 false | 显式 Codex：reject 原始 `Codex 修复失败（退出码 1）：Codex exploded`，`job.engine` 仍为 `codex`、`lastEngineFallback` 不存在、DSH 模型调用 0；其他守卫不触发回退；只读与自动修复关闭不会进入修复流程 | `review-ledger-service.test.mjs` `fallback fix: explicit codex does not switch to DSH`；其余守卫由 `fallbackFromCodex` 条件与既有只读/暂停取消回归覆盖，无单独 DSH 缺失回退用例 |
| TC-FB-05 | P0 | 审查阶段既有回退保持兼容，实际引擎写入快照 | 回归 `fallback.test.mjs` 既有场景：Codex 缺失/认证失败/额度耗尽/环境不可用时审查或修复回退；并核对 PR 审查阶段环境失败回退 DSH 后仍生成审查结果 | 审查阶段环境异常仍自动回退 DSH，产生有效结论并记录 warning；修复阶段回退不改写既有环境失败语义；回退后的 `job.engine==='dsh'`、`engineLabel` 正确，历史评审轮次仍保留，无重复任务或额外预算 | `fallback.test.mjs`（10 项 PASS）、`review-ledger-service.test.mjs` |
| TC-FB-06 | P0 | 真实隔离 DSH 渲染冒烟与 TDZ 门禁（强制） | 完整 `npm test` 退出码 0，含 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`；把 `client.js / review-service.js / review-ledger.js` 等同步到隔离插件，真实隔离 DSH 加载只读夹具，呈现「Codex 未能完成 → 已自动回退 DSH 模型 → DSH 修复已推送 / 复审通过」时间线与终态；同会话切排序、打开审查日志、切回代码审查、展开模型设置 | 面板真实挂载可见；成功夹具显示最终审查通过、实际修复记录带 DSH 引擎、时间线含回退 warning 与已解决状态，无重试入口；全程 `consoleErrors: []`、无未捕获异常、无 TDZ 或 `slot entry crashed in 'shell.overlay'`；不触发真实模型或业务仓库写入 | 真实隔离 DSH 冒烟（[TEST_REPORT §36](./TEST_REPORT.md) 留存的截图与控制台 JSON） |
| TC-FB-07 | P1 | 原型「Codex 修复超时 → DSH 同轮自动回退」场景与真实浏览器交互 | 用真实浏览器打开 `docs/prototype.html` v3.0，场景下拉选择 `fix-timeout-fallback`；核对修复轮次与引擎标签；切到「审查日志」Tab，展开自动修复分组与 warning 技术详情；切回「代码审查」 | 状态「待确认合并 / 审查通过」，2 轮审查、1 轮修复、问题台账 #1 已修复；修复卡显示「DSH 模型修复」与提交 `d8e4a6f2c9`；日志 6 条、2 条 warning（Codex 修复超时、已自动回退 DSH 模型且不增加审查轮次），展开技术详情含 `codex.timedOut=true`；页面无未捕获异常；原型仅作交互验证，不替代 TC-FB-06 | `test/prototype.test.mjs` 真实无头浏览器用例（`PROTOTYPE_TESTS_PASSED 19`）；截图 `docs/assets/prototype-fix-timeout-fallback.png`、`prototype-fix-timeout-fallback-logs.png` |
| TC-FB-08 | P0 | 手动定向修复的 Codex 异常回退与实际引擎记录 | `engine=auto` 且仅选出非阻塞建议，先以 Codex 审查得到 `clean`；点击「✎ 修复建议 #1」后 Codex 修复超时/退出 1，DSH 模型返回可应用修改并复审通过 | 同一任务 `final.status='clean'`、`engine='dsh'`；`fixRounds[0]` 为 `mode='manual_advisory'`、`status='pushed'`、`pushed=true`、`engine='dsh'`、`engineLabel='DSH 模型（fake-provider/fake-model）'`；问题 `resolved`、复审 1 轮、`llm.fixCalls()=1`；warning 时间线含手动修复阶段自动回退 DSH；显式 `engine=codex` 仍不回退 | `test/pr-advisory-fix.test.mjs` `manual advisory fix falls back from timed-out Codex to DSH and records the actual engine` |
| TC-FB-09 | P0 | Codex 超时前已落盘完整修复，DSH 回退检查确认后提交 | PR 自动修复中阻塞问题可用 `return a + b` 修复；stub `runCodex` 在返回 `timedOut:true` 前把隔离副本的 `src/math.js` 改为正确代码；DSH 回退模型返回 `{summary:'现有工作副本无需进一步修改。', edits:[]}`，复审 clean | DSH 回退调用带 `resumingPartialWork:true`，空 edits 不抛出「未提出可应用修改」，修复摘要记录「DSH 模型检查现有改动后未提出额外修改」；调用方依据相对本轮起点已变化的指纹继续提交/推送；最终 `status='clean'`、`engine='dsh'`、`fixRounds.length=1`、`status='pushed'`、`engine='dsh'`、问题 `resolved`、远端文件为 `return a + b;`；普通直接 DSH 修复空 edits 仍报错 | `test/review-ledger-service.test.mjs` `fallback fix: DSH confirms the complete edits already left by a timed-out Codex in the same round` |

## 31. 模型设置下拉样式与选项（MSD，v3.6.13 新增；已实现）

> 对应需求：[PRD v3.6.13](./PRD.md) FR-03「模型设置下拉样式与选项」、§8.9、§10 验收项 37、§11 风险表；实现：`client.js`、`docs/prototype.html`、`docs/原型.html`（统一构建同步）。**状态：已实现；自动化定向检查、原型真实浏览器、真实隔离 DSH 冒烟与最终全量 `npm test` 证据见 [TEST_REPORT §37](./TEST_REPORT.md)。**通用前置条件沿用第 1 节；涉及真实 DSH 的用例必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-MSD-01 | P0 | 原生下拉选项不透明且跟随 DSH 主题 | 在真实 DSH（暗色与浅色主题各一次）打开本地面板展开「模型设置」，读取审查引擎、DSH 模型、Codex 模型三个原生 `select` 与其 `option`/`optgroup` 的计算背景/前景；令 DSH `theme.active.colorScheme` 推导失败一次 | 三个 `select`/`option`/`optgroup` 统一使用 `--dsw-alias-bg-overlay, Canvas` 不透明背景与 `--dsw-alias-label-primary, CanvasText` 前景，展开列表无白底浅字、背景不跟随主题；`nativeSelectColorScheme(ctx)` 从 DSH 主题推导 `light/dark`，推导失败回退 `light`/`dark`；三个 `ModelSettings` 调用点均传 `ctx` | `test/review-config.test.mjs` 静态断言（`model pickers use opaque theme-aware options and Codex select`）；真实隔离 DSH 冒烟证据 JSON 记录三个 select 计算色一致且不透明 |
| TC-MSD-02 | P0 | DSH 模型为单一合并下拉而非两个文本框 | 打开 DSH 模型设置，检查控件数量与类型；切换 provider 观察选项分组 | 生产保持**单个合并**的 `provider/model` 选项下拉，按 `providerLabel` 分组 `optgroup`，不出现 provider、model 两个自由文本输入框（`providerInputs=0`）；目录项保留 `{key,provider,model,label,reasoningEffort}` 并带可选 `providerLabel/modelLabel` 用于可读展示 | `review-config.test.mjs` 断言无 DSH 自由文本输入；真实隔离 DSH 冒烟 `providerInputs:0` |
| TC-MSD-03 | P0 | 旧保存值不在目录时保留只读项与 Chip 原值 | 保存一个目录外的 provider/model 值后重新加载面板与目录 | 追加 `disabled` 只读项承载旧值，Chip 显示原值，不丢失已保存配置；目录恢复后显式项可解析为可读名称，不编造型号 | `review-config.test.mjs` 静态断言；原型旧值保留场景 |
| TC-MSD-04 | P0 | 目录状态文案与不编造型号 | 分别令目录加载中、返回空目录、`props.error` 加载失败；并在无模型目录服务环境下切到 DSH-only 引擎 | 文案依次为「读取模型目录中…」→「目录为空或暂不可用」或 `props.error` 时「目录暂不可用（加载失败）」；目录不可用时保持禁用且不显示虚假型号；无目录服务时 DSH-only 引擎保持 disabled 并显示「目录为空或暂不可用」属正确降级而非缺陷 | `review-config.test.mjs` 断言三态文案；真实隔离 DSH 冒烟 `afterDsh.dshDisabled:true` 且文案为「目录为空或暂不可用」 |
| TC-MSD-05 | P0 | Codex 模型原生下拉与自定义校验 | 打开 Codex 模型下拉，依次选空值项、已保存值项、「自定义模型 ID…」；自定义输入空值/含空白后点击保存 | 空值项为「跟随 Codex CLI 默认（不传 -m）」，已保存值项可见，仅选择自定义时显示输入框；空值或含空白时禁用保存并以 `role=alert` 给出可读提示；默认状态自定义输入收起（`customCodexInput:false`） | `review-config.test.mjs` 断言 Codex 原生 select；真实隔离 DSH 冒烟 `customCodexInput:false` |
| TC-MSD-06 | P0 | 变更走 props.onChange，仅保存按钮写配置 | 切换引擎与模型下拉、输入自定义 ID 但不点保存；再点「保存审查设置」 | 所有变更经 `props.onChange` 上抛，切换下拉本身不写 Host 配置；只有点击「保存审查设置」才写配置，配置只影响下一次审查、不改写当前快照 | `review-config.test.mjs` 静态断言；原型保存流程 |
| TC-MSD-07 | P1 | 原型级联示意与生产差异标注、窄屏与半配置校验 | 打开 `docs/prototype.html` 暗色原生下拉场景，切换 `#dsh-provider`/`#dsh-model` 级联，切换 provider 后观察提示；构造半配置/无效组合；视口 390×844 观察布局 | provider/model 级联，切换 provider 清空 model/reasoningEffort 并提示「已切换 provider，请重新选择模型」；半配置/无效组合给出校验；窄屏单列、保存按钮独立成行不溢出；原型明确提示「原型为级联示意，生产为单一合并选择（provider + model 合并为一个选项）」；`docs/原型.html` 由统一构建同步 | `test/prototype.test.mjs` 真实 Chromium 21/21 通过（`PROTOTYPE_TESTS_PASSED 21`） |
| TC-MSD-08 | P0 | 真实隔离 DSH 渲染冒烟与 TDZ 门禁（强制） | `node --check client.js` 通过；`test/dock-panel.test.mjs` TDZ 静态门禁通过；同步 `client.js` 到隔离插件副本后执行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript model-settings-smoke.mjs` | 面板真实挂载可见、引擎切换后面板仍挂载；三个原生 select 计算背景/前景一致且不透明、无 DSH provider/model 自由文本输入、Codex 自定义输入默认收起；全程零 `console.error`、无未捕获异常、无 TDZ 或 `slot entry crashed`；截图与证据 JSON 留存 | `model-settings-evidence.json`、`model-settings-smoke.png`、`model-settings-smoke-after-interaction.png`（见 [TEST_REPORT §37](./TEST_REPORT.md)） |
| TC-MSD-09 | P1 | 全量 `npm test` 与统一原型布局门禁 | 执行完整 `npm test`（含 `test/ci-fix-prototype.test.mjs` 响应式 1920/1440/1366 与 `test/prototype.test.mjs` 真实 Chromium） | 全量退出码 0、无 `not ok`；`CI_FIX_PROTOTYPE_OK`、`PROTOTYPE_TESTS_PASSED 21` 与 TDZ 静态门禁均通过；统一原型生成器与 `docs/原型.html` 使用同一 `document.write(html + '<!--')` 引导，重建不回退 | 通过：`.tmp/retry-push-dsh/test-model-settings-final.log`（见 [TEST_REPORT §37](./TEST_REPORT.md)） |

## 32. 第二阶段统一审查中心交互原型（RC，v3.6.9 第二阶段；原型完成，生产待开发）

> 对应需求：[PRD v3.6.9 第二阶段](./PRD.md)（统一到右侧栏 slot）；原型：[统一交互原型](./原型.html) v3.0.0（打开这一个文件即可，新增场景在「主原型」分组 `?proto=main`；`prototype.html` 等为合并前的历史源文件，仅供构建脚本重建入口使用）；证据：[TEST_REPORT §39](./TEST_REPORT.md)。**状态：仅原型完成，未改生产 `client.js`、未触发真实模型/写入；原型真实 Chromium 29/29、全量 `npm test` 退出码 0。生产落地时必须补 TDZ 静态门禁与真实 DSH 渲染冒烟，不以原型/单测替代。**

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-RC-01 | P0 | 右栏审查中心挂载且全局唯一三分区 tablist | 在 `docs/prototype.html` 选 `center-local-idle`，核对落点为 v2、容器 `#review-center`、右栏原生 tab `审查/变更/代码审查`；统计 `role=tablist` 数量 | 审查中心挂在模拟右栏，与原生 tab 并列；仅一条三分区 tablist（代码审查/审查日志/模型设置），无第二层对象 tab；页面无未捕获异常 | `test/prototype.test.mjs` `center right column mounts once with unique three-partition tablist`；截图 `docs/assets/prototype-center-local.png` |
| TC-RC-02 | P0 | 对象芯片切换与 per-object viewState | 在 `center-pr-switch` 中把 Tab 切到审查日志、展开一个技术详情，再切到本地对象后切回 PR | 对象芯片显示本地/PR 身份与 `aria-haspopup=menu`；PR 项按 `owner/repo#number` 索引；切走再切回恢复 PR 的 tab/滚动/日志分组/技术展开；无 PR 时 PR 菜单项禁用并提示 | `prototype.test.mjs` `object chip switches local/PR and preserves per-object viewState`、`session and PR switches use fresh keys and restore previous viewState` |
| TC-RC-03 | P0 | 本地/PR 步骤条语义严格隔离 | 对比 `center-local-idle`（本地对象）与 `center-pr-switch`（PR 对象）的步骤标签与固定说明 | 本地 6 步含「本地提交」且不含「推送」，固定说明「修复仅提交到本地分支，不会推送远端。」；PR 7 步含「提交→推送」且不含「本地提交」，固定说明「修复提交后将推送到 PR 源分支并触发复审。」；`push_failed` 只在 PR 出现 | `prototype.test.mjs` `local and PR step labels and fixed notes never mix` |
| TC-RC-04 | P0 | 空态、非 Git 与旧快照回退 | 依次选 `center-no-pr`、`non-git`、`center-legacy` | 无 PR 显示「当前会话无关联 PR」并给出打开 PR 详情页指引与「切换到本地对象」；非 Git 仓库行下方内联告警、开始审查禁用；旧快照显示「旧格式快照」提示并回退 `findings/logs/commits`，不空白不报错 | `prototype.test.mjs` `no-PR, non-Git and legacy empty states and fallback render inline` |
| TC-RC-05 | P0 | 模型设置全局共享且保存不改快照 | 在本地对象修改模型设置并保存，再切到 PR 对象核对配置；记录保存前后 snapshot | 两个对象与跨会话看到同一份配置；保存只提示「下次审查即生效」，snapshot 完全不变；PR 侧无独立模型设置入口 | `prototype.test.mjs` `model settings are global across objects and saving never changes snapshot` |
| TC-RC-06 | P1 | 359px 明暗主题与落点切换无回归 | 选 `center-narrow-theme`，切换明暗主题与宽度 359/420；再切回 v1 顶部浮层 | 359px 下无横向溢出、按钮不裁切、步骤条换行正常，明暗主题均可读；v1 顶部浮层与旧场景不受影响；旧 21 项用例保持全绿 | `prototype.test.mjs` `359px light and dark themes have no horizontal overflow or clipped buttons`、`surface toggle switches between v2 center and v1 floating surface without regression`；截图 `prototype-center-narrow-light.png`、`prototype-center-narrow-dark.png` |

## 33. 统一原型入口收敛（UE，v3.6.14 新增；原型阶段）

> 对应需求：[PRD v3.6.14](./PRD.md) 变更记录与关联材料；原型：[统一交互原型](./原型.html)；证据：[TEST_REPORT §42](./TEST_REPORT.md)。**状态：仅原型入口与生成器收敛，生产 `client.js` 未改；最终全量 `npm test` 退出码 0、`PROTOTYPE_TESTS_PASSED 30`。**

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-UE-01 | P0 | 顶部场景仅两组 | 打开 `docs/原型.html`，统计顶部 `role=tab` 数量与文案 | 只有「轮次与日志」和「主原型三分区」两个顶部 tab；不再出现独立的「检查修复」「PR 内嵌面板」顶部入口 | `.tmp/verify-unified-nav.mjs` 真实 Chromium 断言 `tabCount=2` |
| TC-UE-02 | P0 | 检查修复并入轮次与日志二级切换 | 默认进入「轮次与日志」，点击二级「检查失败自动修复」 | 二级条出现且仅 ci 项高亮，顶部父组仍为「轮次与日志」高亮；hash 更新为 `#ci`；原型加载检查修复场景且 console 零异常 | `.tmp/verify-unified-nav.mjs` 断言 `ciLoaded=true`、`roundsTabStillOn=true`、`hashUpdated=true`、`consoleErrors=0` |
| TC-UE-03 | P1 | 主原型与历史直达不受影响 | 切换顶部「主原型三分区」，并用 `?proto=inline` / `?proto=ci` 直达 | 主原型加载、二级条隐藏；历史直达仍可打开对应原型；两场景零 console 异常 | `.tmp/verify-unified-nav.mjs` 断言 `mainLoaded=true`、`subHiddenOnMain=true`；`_verify_unified.mjs` 验证 `ci/main/rounds` 零异常 |
| TC-UE-04 | P1 | 全量门禁与生成器一致 | 执行 `node docs/_build_unified_prototype.mjs` 重建后运行完整 `npm test` | 重建产物 `UNIFIED_PROTOTYPE_WRITTEN` 且顶部两组；`CI_FIX_PROTOTYPE_OK`、`PROTOTYPE_TESTS_PASSED 30`、TDZ 静态门禁通过；无 `not ok` | 日志 `.tmp/retry-push-dsh/test-unified-entry-full-final.log`，详见 TEST_REPORT §42 |

## 34. 一键修复全部非阻塞建议（ADV-BATCH，v3.6.15 新增；已实现）

> 对应需求：[PRD v3.6.15](./PRD.md) FR-18、§8.5、§8.6、§10 验收项 38；沿用第 18 节 `TC-ADV`、第 19 节 `TC-RP`、第 28 节 `TC-MANUAL-RETRY` 与第 17 节强制真实 DSH 渲染冒烟门禁。自动化执行见 [测试报告 §45](./TEST_REPORT.md)；未自动化或仅部分覆盖的用例不代表已通过。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-ADV-BATCH-01 | P0 | 入口条件与确认弹层 | 构造 A：`clean` 且最新一轮有 2 条及以上 `advisory`；B：仅 1 条 `advisory`；C：存在未推送本地修复检查点（`push_failed`）；D：只读/有阻塞/运行中；分别渲染面板并点击「修复全部建议（N 条）」 | A 底部显示全宽「修复全部建议（N 条）」，弹层标题「修复全部非阻塞建议（N 条）」、列出全部编号与标题、按钮「开始批量修复」与「取消」，取消/Esc/遮罩不发起请求；B/C/D 不显示批量入口，保留单条建议或「重新推送」原有入口 | 已自动化（静态/原型）：`test/dock-panel.test.mjs` 入口与确认契约用例、原型 `advisory_batch` 场景；真实 DSH 冒烟待按 §17 执行 |
| TC-ADV-BATCH-02 | P0 | 一次修复、一次提交、一次推送、一轮复审 | 最新一轮 2 条及以上 `advisory`，点击「开始批量修复」，记录审查模型调用次数、修复模型调用次数、提交数、推送数、复审轮次与问题状态 | 请求 `POST /codex-review/pr-api` 的 `fix-all-advisories`（`{url, jobId, issueIds}`）；台账一次把全部选中建议置为 `fixing`；只调用一次修复模型、一个提交、一次普通推送、一轮定向复审；复审未再报告的建议转 `resolved`，仍报告的回 `advisory` 并可再次修复；不自动修复阻塞、不自动合并、不进入自动修复循环 | 已自动化（真实 Git 夹具）：`test/pr-advisory-fix.test.mjs` 批量成功闭环、复审仍存在后单条修复用例；`test/review-ledger.test.mjs` 台账批量推进用例 |
| TC-ADV-BATCH-03 | P0 | 参数校验、并发、状态与 head 变化拒绝 | 提交缺少 `issueIds`/空数组/超长值/未知 `jobId`；在 `running`、评论发布中、远端 head 已变化、包含非最新轮 `advisory` 或阻塞问题的 `issueIds` 时调用 `fix-all-advisories` | 非法参数 400、任务不存在 404、状态/并发/发布中/head 变化/建议不满足返回 `{ok:false,error:{code,message}}`（409）；不发起模型、不提交、不推送、状态与台账不变；重复请求不产生并发写入 | 已自动化：`test/pr-api.test.mjs` 7c 白名单与参数校验、`test/pr-advisory-fix.test.mjs` 入口校验用例；评论发布中 409 未单独自动化 |
| TC-ADV-BATCH-04 | P0 | 失败、测试失败、推送失败、取消与恢复 | 批量修复中令模型失败、测试失败、push 失败或用户取消；push 失败后点击「重新推送」 | 失败/取消均不阻塞合并，全部选中建议回到 `advisory`、任务回 `clean` 并给出可读原因；测试失败不提交不推送；推送失败保留本地提交，可用「重新推送」复用提交并仅做一轮定向复审；日志与评论区分自动/手动批量修复且不泄露原始堆栈 | 部分自动化：`test/pr-advisory-fix.test.mjs` 与 `test/pr-manual-retry-push.test.mjs` 覆盖单条/批量失败与「重新推送」恢复；评论逐项文案未自动化 |
| TC-ADV-BATCH-05 | P1 | 原型、日志与真实 DSH 渲染冒烟 | 打开 `docs/审查轮次与日志原型.html` 的 `advisory_batch` → 点击「修复全部建议（2 条）」→ 确认；在真实 DSH 打开 PR 详情并切换排序/日志/模型设置 | 原型确认框列出 #1、#2，确认后进入 `advisory_batch_fixing`（两条同时 `fixing`、单轮修复卡与批量日志）；真实 DSH 面板实际挂载、控制台零异常（特别是无 TDZ / `slot entry crashed`），基础交互无新增异常 | 原型已自动化：`test/dock-panel.test.mjs` 原型批量场景用例；通过：原型已自动化（`test/dock-panel.test.mjs` 原型批量场景用例）；真实 DSH `smoke-batch.mjs` 控制台零异常，见 TEST_REPORT §45 |

## 35. 生产对齐原型交互语义（IAS，v3.6.16 新增；已实现）

> 对应需求：[PRD v3.6.16](./PRD.md) FR-03/§5.4/§8/验收项 39；原型：[统一交互原型](./原型.html)（第二组为「轮次与日志」）；证据：[TEST_REPORT §46](./TEST_REPORT.md)。**状态：生产 `client.js` 已修改，自动化与真实 DSH 冒烟证据已回填第 46 节。**

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-IAS-01 | P0 | 第二个 Tab 文案与 key 语义 | 打开代码审查页 PR 详情，读取右侧面板 `role=tab` 列表；点击第二个 Tab | 文案为「轮次与日志」（不再是「审查日志」），`data-codex-review-tab="logs"` 保持不变；点击后 `data-codex-review-pane="logs"` 可见，`代码审查` pane 隐藏；无控制台异常 | 待生产修改后由 `test/dock-panel.test.mjs` 断言 `tabButton('logs', '轮次与日志', logCount)`；真实 DSH 冒烟截图 |
| TC-IAS-02 | P0 | 检查修复卡片归入轮次与日志 | 构造 `checkFix` 状态（如 `push_failed`/`fixing`/`success`）分别查看两个 Tab | 检查修复卡片及开始/暂停/继续/终止按钮只出现在「轮次与日志」分区顶部，与检查修复事件流同区；「代码审查」分区不再出现该卡片；轮次日志分组「检查修复 · 第 N 轮」仍可见 | 待生产修改后由 `test/dock-panel.test.mjs` 源码结构断言；真实 DSH 冒烟五态截图 |
| TC-IAS-03 | P1 | Tab/模型设置切换无副作用 | 在 PR 详情依次切换「代码审查 / 轮次与日志」、倒序/正序、审查日志关键/技术、展开与收起「模型设置」 | 面板保持挂载，状态与轮次数据不变，不发送写操作、不触发真实模型；模型设置仍为单一合并 DSH 下拉与 Codex 原生下拉，保存按钮未点击 | 真实 DSH 冒烟按 §17 执行；控制台零 `console.error`、无 TDZ / `slot entry crashed` |
| TC-IAS-04 | P0 | 全量门禁与真实 DSH 冒烟 | 修改 `client.js` 与回归后执行完整 `npm test`，再按 §17 启动隔离 DSH 打开 PR 详情冒烟 | 全量退出码 0、无 `not ok`；TDZ 静态门禁与 `pendingFix` 空值回归通过；`PROTOTYPE_TESTS_PASSED 30`、`CI_FIX_PROTOTYPE_OK`；真实 DSH 面板可见、控制台异常为空 | 日志 `.tmp/retry-push-dsh/test-v316-1902.log`（exit 0）、`.tmp/retry-push-dsh/v316-batch-smoke-7.log`（`BATCH_REAL_DSH_SMOKE_OK console_errors=0`）；截图 `batch-fixing-review-pane.png`、`batch-fixing.png`、`batch-final.png`（见 TEST_REPORT §46） |

## 36. 「修复问题」替换「继续修复」（FIXBLOCK，v3.7.0 新增）

> 对应需求：[PRD v3.7.0](./PRD.md) v3.7.0 变更记录、FR-14、§4.1、§7.2；设计结论：[审查轮次与日志优化设计 §9 第 7 条](./审查轮次与日志优化设计.md)。**本需求替换「继续修复」的按钮可见性与交互语义，不是 bug 修复**；原有自动修复循环预算用例（第 16、20 节等）继续有效，不因本节删除或改写。自动化与真实 DSH 冒烟结论见 [测试报告 §47.3](./TEST_REPORT.md)：UI/静态门禁已通过，服务端真实模型路径待验收。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-FIXBLOCK-01 | P0 | 有未解决阻塞且 `maxRounds=10` 仍显示「修复问题」 | 构造多个台账快照：①`status='max_rounds'`、`maxRounds=10`、有 `open/still_open` 阻塞；②`status='issues_found'`、预算已用尽、有未解决阻塞；③`status='issues_found'`、有未解决阻塞、预算未用尽；④无未解决阻塞（`clean`/`awaiting_merge`） | ①②③均显示主按钮「修复问题」（`data-codex-review-action: 'fix-blocking'`）；不再显示「继续修复」「继续修复（再给 N 轮）」，不再出现「已达到 10 轮上限按钮消失」的门槛；④不显示；请求处理中文案为「正在修复…」并禁用防重复点击 | 通过（UI/静态门禁，`smoke-fix-blocking.mjs` 与 `dock-panel.test.mjs`，见 TEST_REPORT §47.3） |
| TC-FIXBLOCK-02 | P0 | 点一次修完全部未解决阻塞、一轮复审后停下 | 台账有 ≥2 条未解决阻塞（含 `open` 与 `still_open`），点击「修复问题」；记录审查模型调用次数、修复范围、提交/推送次数、复审轮次、轮次预算 `maxRounds` 与任务 ID | 请求 `POST /codex-review/pr-api` 的 `fix-blocking` → 服务端 `fixBlockingPr`；沿用当前审查结论，不重新调用审查模型、不新建任务（`jobId` 不变）、不追加轮次预算、不写 `phase:'budget'` 事件；一次修复**全部** `open/still_open` 阻塞（按原编号进入 `fixing`，`advisory` 建议不自动修复），一次提交、一次普通推送、只做**一轮**复审；无阻塞则 `clean`（有修复提交按既有 `awaiting_merge` 口径），复审后无论结果都停下，不再自动循环多轮 | 部分通过（已验证单次 `fix-blocking` 请求与修复中 UI；服务端真实模型/推送/一轮复审待验收，见 TEST_REPORT §47.3） |
| TC-FIXBLOCK-03 | P0 | 复审后仍有阻塞则按钮继续可用 | 在 TC-FIXBLOCK-02 的一轮复审中仍报告阻塞，查看终态与按钮，再次点击「修复问题」 | 终态为 `issues_found`（不自动进入下一轮自动修复），未再报告的问题按既有口径标 `resolved`、仍报告的保持 `still_open`/`open` 且不得写成已解决；「修复问题」按钮继续可用，等用户再点一次即可再次触发一次修复 + 一轮复审；历史轮次、编号与日志保留 | 部分通过（复审仍阻塞时 UI 按钮继续可用已验证；服务端终态与二次点击待验收，见 TEST_REPORT §47.3） |
| TC-FIXBLOCK-04 | P0 | readOnly 不显示且服务端拒绝 | 构造 `readOnly=true` 且有未解决阻塞的快照渲染面板；并以 `fix-blocking` 直接请求服务端 | 面板不显示「修复问题」按钮（保留「重新审查」等既有入口）；服务端拒绝 `fix-blocking`，不修复、不推送、不改动任务状态与台账 | 部分通过（`readOnly` 不显示按钮已验证；服务端拒绝待验收，见 TEST_REPORT §47.3） |
| TC-FIXBLOCK-05 | P1 | 兼容性、前置校验与手动定向修复不受影响 | ①检查前端不再派发旧 `continue` 按钮，但服务端旧 `continue`/`continuePr` 仍保留兼容；②远端 head 已变化、评论发布中或并发运行时调用 `fix-blocking`；③在 `clean` 且有 `advisory` 时分别执行 `fix-advisory` 与 `fix-all-advisories`；④检查自动修复循环 1–10 轮上限仍生效 | ①面板不再展示旧「继续修复」按钮，旧 action 兼容可用；②拒绝并返回可读错误（409），任务/台账/评论不变；③手动定向修复非阻塞建议的入口、确认弹层、一次修复与一轮定向复审语义完全不变；④自动修复循环的单任务 10 轮预算上限仍按原规则保留，仅不再限制用户手动点击「修复问题」 | 部分通过（旧按钮移除、手动定向修复 UI 与 10 轮预算静态断言已通过；服务端兼容/409 校验待验收，见 TEST_REPORT §47.3） |
| TC-FIXBLOCK-06 | P0 | 全量门禁与真实 DSH 渲染冒烟 | 在插件目录执行 `npm test`，再按 §17 启动真实/隔离 DSH 打开「代码审查」页与 PR 详情，捕获 `console.error` 与未捕获异常，做切换「倒序/正序」、打开/切回「轮次与日志」/「代码审查」、展开「模型设置」等只读交互 | `npm test` 退出码 0（含 TDZ 静态门禁与 `pendingFix` 空值回归）；真实 DSH 审查面板实际挂载可见，显示「修复问题」按钮（有未解决阻塞时）且控制台零异常，无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；基础交互无新增异常；留存截图与控制台证据 | 通过（`npm test` 退出码 0；`smoke-fix-blocking.mjs` 与 `smoke-batch.mjs` 退出码 0、控制台零异常，见 TEST_REPORT §47.3） |

## 37. 「修复问题」请求反馈横幅（FBBANNER，v3.7.1 新增）

> 对应需求：[PRD v3.7.1](./PRD.md) v3.7.1 变更记录、验收项 40；缺陷报告见 [测试报告 §48](./TEST_REPORT.md)。用户反馈「点击修复问题没有反应」：真实原因是 API 失败文案只渲染在「轮次与日志」分区，用户停在「代码审查」Tab 看不到；成功时也没有即时反馈。修复为两个 Tab 共享的顶部状态横幅，不改变 `fix-blocking` 的服务端语义。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-FBBANNER-01 | P0 | 失败反馈在当前 Tab 可见 | 停在「代码审查」Tab，mock `fix-blocking` 返回 `{ok:false,error:{message:'模拟修复失败：CI 检查未完成'}}`，点击「修复问题」 | 面板顶部出现 `data-codex-review-status-banner=error`、`role=alert`、红底横幅，文案显示服务端可读错误；不切换 Tab 也能看到；只发出一次 `fix-blocking` 请求 | 通过（真实隔离 DSH `smoke-fix-banner.mjs`，见 TEST_REPORT §48.2） |
| TC-FBBANNER-02 | P0 | 成功即时反馈与后续查看路径 | mock `fix-blocking` 返回成功快照，点击「修复问题」 | 顶部出现 `data-codex-review-status-banner=info`、`role=status`、蓝底横幅，文案说明「修复请求已提交，模型正在处理；可切到「轮次与日志」查看进度。」；快照进入修复中状态 | 通过（同上） |
| TC-FBBANNER-03 | P1 | 日志分区不再重复渲染错误 | 检查 `client.js` 结构并进行真实 DSH 冒烟 | `logsPane` 内不再单独渲染 `snapshot.error`/`error`，两 Tab 共用顶部横幅；切换 Tab 时横幅仍可见且文案不丢失 | 通过（`dock-panel.test.mjs` 静态回归 + 真实 DSH 冒烟） |
| TC-FBBANNER-04 | P0 | 全量门禁与真实 DSH 冒烟 | 执行 `npm test`，再按 §17 启动真实/隔离 DSH 打开 PR 详情，停在「代码审查」Tab 触发 mock 成功/失败，捕获 `console.error` 与未捕获异常 | `npm test` 退出码 0（含 TDZ 静态门禁与 `pendingFix` 空值回归）；真实面板挂载可见、零控制台异常、无 `Cannot access '...' before initialization` / `slot entry crashed in 'shell.overlay'`；截图与控制台证据齐全 | 通过（`npm test` 退出码 0；`smoke-fix-banner.mjs` 退出码 0、`consoleErrors: []`，见 TEST_REPORT §48） |

## 38. 面板冲突感知与更新分支（BRANCH，v3.8.0 新增）

> 对应需求：[PRD v3.8.0](./PRD.md) v3.8.0 变更记录、§2.3、§4.1、§5.8、§8.10、§9、FR-19、验收项 41；原型为 `docs/审查轮次与日志原型.html` 冲突态场景（统一入口 `docs/原型.html`）；验证证据见 [测试报告 §49](./TEST_REPORT.md)（`npm test` 与真实 DSH 渲染冒烟已通过）。自动修复循环 10 轮预算与 v3.7.0「修复问题」按钮语义保持不变，原第 36、37 节用例继续有效。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-BRANCH-01 | P0 | 冲突态展示冲突横幅与「更新分支」按钮 | 构造快照：`mergeability='conflicting'`（或 `branchUpdates` 非空）、`status!='running'`、`readOnly=false`，打开「代码审查」Tab | 分区顶部显示冲突/落后提示横幅（`role=alert`），说明当前 PR 与 base 冲突或落后；底部按钮区显示「更新分支」按钮；文案明确「不自动解冲突内容、不 force push、不自动合并」；保留「重新审查」等既有入口 | 已通过（真实 DSH 冒烟） |
| TC-BRANCH-02 | P0 | 二次确认选择 merge/rebase 并带 headSha 调用 updateBranch | 在 TC-BRANCH-01 快照点击「更新分支」；观察确认框，选择 `merge` 与 `rebase` 分别确认；再测试取消/Esc | 弹出二次确认框（`role=dialog`）展示 `ref` 与当前 `headSha`，提供 `merge`/`rebase` 选择；确认后复用 `ctx.forge.updateBranch(ref, {method, headSha})` 发起一次请求，请求中按钮禁用防重复提交；取消/Esc 不发起请求；不自动解冲突、不 force push、不自动合并 PR | 已通过（真实 DSH 冒烟确认弹窗与 `update-branch` 请求载荷） |
| TC-BRANCH-03 | P0 | 更新成功后引导「重新审查」 | mock `ctx.forge.updateBranch` 返回成功，在二次确认框中确认 | 顶部共享状态横幅显示同步成功提示并引导用户点击「重新审查」；不自动触发新一轮审查或模型修复；用户点击「重新审查」后基于新的 base/head 重新生成审查结论 | 已通过（真实 DSH 冒烟；未点击真实「重新审查」以避免写入） |
| TC-BRANCH-04 | P0 | stale / head 漂移失败提示刷新 | mock `ctx.forge.updateBranch` 返回 `stale` 或远端 head 已漂移错误 | 顶部状态横幅显示可读错误，提示先「刷新状态」再发起更新；以 `headSha` 校验阻止在过期快照上误更新；不静默重试、不 force push、不改动冲突内容；刷新后可按新 `headSha` 重试 | 已通过（服务端单测覆盖失败文案与 headSha 校验） |
| TC-BRANCH-05 | P0 | Forge 自动合并失败（真冲突）提示人工解决 | mock `ctx.forge.updateBranch` 返回自动合并失败（真冲突） | 顶部状态横幅明确提示冲突内容需人工在本地或 Forge 解决后再更新/重新审查；插件不自动改写冲突文件、不自动解冲突内容、不自动合并 PR、不触发自动修复循环 | 已通过（服务端单测覆盖真冲突文案） |
| TC-BRANCH-06 | P1 | readOnly / 旧快照无字段时按钮不显示 | ①`readOnly=true` 且 `mergeability='conflicting'`；②`status='running'` 且有 `branchUpdates`；③旧快照完全不含 `mergeability`/`branchUpdates` 字段 | ①②仅显示冲突提示/人工处理建议，不显示「更新分支」按钮；③不显示「更新分支」按钮且不报错；「重新审查」与既有修复入口在适用条件下保持原样；自动修复 10 轮预算与 v3.7.0「修复问题」语义不变 | 已通过（真实 DSH 冒烟只读与旧快照场景） |

> 全量门禁按 §17 执行：`npm test`（含 TDZ 静态门禁与空值回归）与真实 DSH 渲染冒烟（控制台零异常、面板挂载可见、基础只读交互无新增异常），结果已写入 [测试报告 §49](./TEST_REPORT.md)（已通过），不得以原型或单测通过替代。

## 39. check-fix 存在时保留代码审查底部标准操作（回归，v3.8.1）

> 缺陷报告：[测试报告 §50](./TEST_REPORT.md)。v3.6.16 把检查修复卡片与操作移入「轮次与日志」时，误把整个底部标准操作区一并早退隐藏；本节回归覆盖 TC-IAS-02 的边界，原用例继续有效。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-BOTTOM-01 | P0 | 检查修复卡片/操作归入日志区但底部按钮不消失 | 构造 `checkFix` 存在且 `checkFix.phase='failed'`（如「1 项检查失败 / Submission gate」）与 `checkFix.phase='fixing'` 两类快照，打开「代码审查」Tab 与「轮次与日志」Tab | 「代码审查」分区不出现 `data-codex-review-check-fix` 与 `data-codex-review-check-fix-actions`；「轮次与日志」分区显示检查修复卡片与开始/暂停/继续/终止操作；`checkFix.phase='failed'` 时「代码审查」底部仍显示「重新审查」与「刷新状态」等标准操作；`checkFix.phase='fixing'` 且运行中时仍显示「暂停审查 / 终止审查 / 刷新状态」 | 通过（`dock-panel.test.mjs` 结构回归 + `smoke-batch.mjs` 真实 DSH 冒烟，见 TEST_REPORT §50） |
| TC-BOTTOM-02 | P0 | 全量门禁与真实 DSH 冒烟 | 修改 `client.js` 渲染逻辑后执行完整 `npm test`，再按 §17 启动真实/隔离 DSH 打开 PR 详情，构造 check-fix 失败态并捕获 `console.error`/未捕获异常，完成基础只读交互 | `npm test` 退出码 0（含 TDZ 静态门禁与 `pendingFix` 空值回归）；真实面板挂载可见、底部标准按钮齐全、控制台异常为空、无 `Cannot access '...' before initialization` / `slot entry crashed in 'shell.overlay'`；截图与日志证据齐全 | 通过（见 TEST_REPORT §50） |

## 40. 手动定向修复跳过误报旧片段（STALE-SNIPPET，v3.8.2 新增）

> 缺陷报告：[测试报告 §51](./TEST_REPORT.md)。对应 PRD v3.8.2 变更记录。只改服务端修复上下文与 `applyModelEdits` 容错，不改 UI 与交互；原第 36–39 节用例继续有效。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-STALE-01 | P0 | 单条误报 `oldText` 不阻断同批有效修改 | 构造两条 advisory，其中一条 description 含不存在的反引号代码片段（如含 U+FFFD 的乱码断言），fix payload 同时给出该条的坏 `oldText` 与另一条的有效 `oldText` | `applyModelEdits` 跳过坏 edit 并应用有效 edit，提交/推送成功；修复摘要与日志明确写出「已跳过 1 处无法精确定位的修改」；不猜测行内容、不做模糊替换 | 通过（`test/pr-advisory-fix.test.mjs` 场景 9） |
| TC-STALE-02 | P0 | 修复提示词标注不可信片段并允许跳过 | 检查发给模型的修复 prompt 与 system prompt | 当 description 中反引号片段在当前文件中不存在时标注 `snippetVerified: false`；system prompt 明确允许返回 `skippedFindings`；不会因误报描述而强制生成不存在的 `oldText` | 通过（`test/pr-advisory-fix.test.mjs` 场景 9） |
| TC-STALE-03 | P0 | 大文件按 finding 行号提供源码上下文且不脱敏 | 对超过 24000 字符的文件调用 `collectFixContext`，且 finding 位于文件尾部 | `excerptFileForFix` 保留文件头部与以目标行号为中心的上下文窗口，目标行原文（含中文）出现在 prompt 中；不再调用 `truncate` 脱敏源码 | 通过（`excerptFileForFix` 实现 + 定向修复测试） |
| TC-STALE-04 | P0 | 全部 edit 均无法定位时才报错 | fix payload 中所有 `oldText` 都不存在或出现多次 | 整轮修复失败并给出可读错误「无法应用修复：已跳过 N 处无法精确定位的修改：...」，不提交、不推送；`resolveRepoFile` 的禁忌路径安全拒绝保持不变 | 通过（`test/fallback.test.mjs` + `applyModelEdits` 全跳过守卫） |
| TC-STALE-05 | P0 | 全量门禁与真实 DSH 冒烟 | 执行完整 `npm test`，再按 §17 启动真实/隔离 DSH 打开 PR 详情，捕获 `console.error` 与未捕获异常，完成基础只读交互 | `npm test` 退出码 0（含 TDZ 静态门禁）；真实面板挂载可见、零控制台异常；截图与日志证据齐全 | 通过（2026-12-23，证据见 TEST_REPORT §51.3） |

## 41. 建议目标文件不存在自动过期并禁止定向修复（v3.8.3 新增）

> 对应 PRD v3.8.3 FR-20、§10 验收项 42 与 §11 风险表。覆盖 `review-ledger.js` 纯函数、`review-service.js` 文件核实与修复门禁、`client.js` 面板呈现，以及 §17 强制真实 DSH 渲染冒烟。原第 1–40 节用例继续有效；本节独立使用 `TC-EXPIRE-*` 避免与 v3.8.2 第 40 节的 `TC-STALE-*` 重号。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-EXPIRE-01 | P0 | 台账纯函数仅将目标缺失的 advisory 标过期 | 构造含阻塞项、已解决项、无 `file` 建议、文件存在建议、文件缺失建议、`file` 含反斜杠与首尾空白建议的台账，调用 `markStaleIssuesByExistingFiles` 与 `issueNote` | `ISSUE_STATUS.STALE='stale'`、`ISSUE_STATUS_LABEL.stale='已过期'` 且 `ISSUE_STATUS_ORDER` 末尾含 `'stale'`；`normalizeIssueFile` 统一反斜杠并 trim；仅文件缺失的 `advisory` 变为 `stale`、`staleReason='file_missing'`、`note='建议目标文件不存在 · 已过期，请重新审查'`；阻塞项、已解决项、无 `file` 项与文件存在项原样保留；`issueNote` 对 stale 返回同一过期文案，其他原因返回「建议目标已过期，请重新审查」 | 通过（`test/review-ledger.test.mjs` 用例 `target file missing marks advisory stale and excludes it from manual fix`） |
| TC-EXPIRE-02 | P0 | 服务层读取核实与重算范围边界 | 在真实临时工作区构造 `advisory` 建议（目标存在 / 目标删除 / 路径穿越 / 无 `file`），分别调用 `advisoryFileExists` 与 `reconcileStaleAdvisories`，并在非 PR、running、无 `workspaceDir`、只读、目录不可读、无变化等条件下重算 | `advisoryFileExists` 用 `resolveRepoFile` + `fs.stat().isFile()`，无 `file`/无 `workspaceDir` 返回 `true`，异常返回 `false`；`reconcileStaleAdvisories` 仅对 `kind==='pr'`、非 `running`、有可读 `workspaceDir` 的任务生效；缺失目标被标 `stale`、存在目标保持 `advisory`；只读/无 `workspaceDir`/读取失败不误标、不写盘；无状态变化时返回 `false` 且不触发 `save`；`autoStartPr` 已有任务分支与 `statusPr` 均能触发重算 | 通过（`test/review-ledger-service.test.mjs` 用例 `stale advisory target file is marked stale and blocked from targeted fix`） |
| TC-EXPIRE-03 | P0 | 单条与一键定向修复均拒绝过期建议 | 分别对 `staleRequested` 命中、选中项 `advisoryFileExists` 返回 `false`、一键 `fix-all-advisories` 含过期 `issueIds` 发起 `startManualAdvisoryFix` | 在修复开始前即拒绝，错误为「建议 #N 的目标文件不存在，已标记为过期并禁止定向修复；请点击『重新审查』刷新台账。」；不进入 `fixing`、不调用模型、不提交不推送、不改远端；现存文件建议仍可正常定向修复 | 通过（`test/review-ledger-service.test.mjs` 同上用例；`manualAdvisoryCandidates` 排除 stale） |
| TC-EXPIRE-04 | P0 | 面板 Chip、过期徽章、说明与按钮门禁 | 构造过期建议与现存文件建议混排的 PR 快照，打开「代码审查」Tab 与「轮次与日志」Tab 检查问题行、顶部汇总 Chip 与底部按钮；原型 `?proto=rounds` 切换 `advisory_stale` 场景 | `DOCK_ISSUE_STATUS.stale={label:'已过期',tone:'amber',icon:'⚠'}`，汇总 Chip 显示「已过期 1」；过期行显示「⚠ 已过期」与琥珀色说明「建议目标文件不存在 · 已过期，请重新审查」，根节点 `data-codex-review-issue-stale="true"` 且不渲染「修复此建议」；现存文件建议仍显示「修复此建议」；底部标准按钮（重新审查/刷新状态等）仍在；原型仅 1 条有效建议时隐藏「修复全部建议」 | 通过（`test/dock-panel.test.mjs` 用例 `dock marks stale advisory issues expired and hides targeted fix buttons`；`test/prototype.test.mjs` 用例 `stale advisory target file shows expired state and hides targeted fix`；真实 DSH 截图目视确认） |
| TC-EXPIRE-05 | P0 | 真实 DSH 过期建议专项与基础交互冒烟 | 同步插件文件到隔离 DSH 插件副本并核对 SHA-256 一致后，运行 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-stale-advisory.mjs`；另运行 `-SmokeScript smoke-fix-banner.mjs` 复核横幅；捕获 `console.error` 与未捕获异常，执行倒序/正序、审查日志 Tab 切换、模型设置展开 | 输出 `DSH_STALE_ADVISORY_SMOKE_PASSED {"panel":true,"staleCount":1,"staleStatus":"stale","advisoryCount":1,"advisoryFixButtons":1,"fixAllButton":false,"chipStale":true,...}` 与 `DSH_FIX_BANNER_SMOKE_PASSED`；截图确认 #1 过期态无定向修复、#2 保留定向修复、顶部「已过期 1」Chip 与底部标准按钮齐全；零控制台异常；基础交互无新增异常 | 通过（2026-12-23，日志 `.tmp/retry-push-dsh/smoke-stale-advisory-run.log`、`.tmp/retry-push-dsh/smoke-stale-run.log`，证据见 TEST_REPORT §52） |
| TC-EXPIRE-06 | P0 | 全量门禁与 TDZ 静态检查 | 执行三个定向测试、TDZ 静态门禁与完整 `npm test` | `node --test test/review-ledger.test.mjs`、`test/review-ledger-service.test.mjs`、`test/dock-panel.test.mjs` 全绿；TDZ 静态门禁通过；`npm test` 退出码 0、末尾 `PROTOTYPE_TESTS_PASSED 31`（含过期建议原型用例）；结合 TC-EXPIRE-05 真实 DSH 冒烟满足 §17 门禁，不以单测/原型替代 | 通过（2026-12-23，日志 `.tmp/retry-push-dsh/test-stale-final5.log`，证据见 TEST_REPORT §52） |

> 真实 DSH 渲染冒烟按 §17 强制执行：过期建议专项与修复横幅冒烟均已通过、控制台零异常；证据与截图路径见 [测试报告 §52](./TEST_REPORT.md)。

## 42. 修复无需修改时正常收口（v3.8.4 新增）

> 对应 PRD v3.8.4 FR-21、§5.9、§10 验收项 43 与 §11 风险表。覆盖 `DSH_FIX_SYSTEM_PROMPT` 语义区分、`runDshFix` 对显式 `noFixNeeded:true` 与 v3.8.4 补强（2026-12-23 20:47）`summaryConfirmsNoFixNeeded` 摘要证据兜底的识别、`runPrJob` 台账收口与证据展示、无推送/无复审/无红色错误横幅的 clean 态，以及部分确认、真实缺陷仍报错与 Codex 回退只认显式字段的边界。原第 1–41 节用例继续有效；本节独立使用 `TC-NOFIX-*` 避免与 `TC-EXPIRE-*` 重号。主 agent 已于 2026-12-23 22:00 完成最终签署：`npm test` 全量退出码 0（job `pwsh-4f279eff0b9a41e6`，在 20:47 补强之后），同步插件副本 SHA-256 全 `MATCH`，并复跑真实 DSH 渲染冒烟 `DSH_NO_FIX_NEEDED_SMOKE_PASSED`（零控制台异常、4 张截图与 `no-fix-needed-console.json`）。真实模型在真实 PR 上的端到端调用未在本轮重复触发，逐项覆盖范围见下表与 [测试报告 §53.5](./TEST_REPORT.md)。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-NOFIX-01 | P0 | 全部确认无需修改时正常收口 clean | 在 PR 审查台账中保留未解决阻塞问题，点击「修复问题」；修复模型返回 `{"edits":[],"noFixNeeded":true,"resolvedFindings":[全部阻塞编号],"summary":"全局 [hidden] { display: none !important; } 已覆盖 .difControls，原问题在当前文件中已解决"}` | `runDshFix` 不抛「DSH 模型未提出可应用的代码修改：…」；`runPrJob` 跳过指纹与 Codex 回退检查；确认的问题在台账中收口为 `resolved`（`lastFixMode='no_fix_needed'`、`noFixReason=summary`、`resolvedByRound=本轮`）；`fixRounds[].status='no_fix_needed'` 显示绿色「已确认无需修改」状态卡与「无需推送」标签；`fixRecord.status='no_fix_needed'`、`pushed=false`、`job.status='clean'`、`error=null`；无红色错误横幅（`role=alert` 不出现）、不显示「修复问题」按钮，正常发布审查说明 | 通过（`test/no-fix-needed.test.mjs` 端到端收口 clean + 22:00 真实 DSH 渲染冒烟目视确认绿色状态卡/无错误横幅/无「修复问题」按钮；真实模型端到端调用未重复触发，见 TEST_REPORT §53.5） |
| TC-NOFIX-02 | P0 | 仅部分确认时其余问题回到 open 并收口 blocked | 构造 2 条未解决阻塞问题，修复模型仅对其中 1 条返回 `noFixNeeded:true` + `resolvedFindings:[1]` + 证据摘要 | 仅 #1 按证据收口为 `resolved` 并展示「已确认无需修改：<证据摘要>」；#2 回到 `open`，任务收口 `blocked` 并给出明确提示（哪些已确认无需修改、哪些仍需处理）；不误报全部通过、不伪造提交或推送 | 通过（原型 `no_fix_needed_partial` 场景与 `test/no-fix-needed.test.mjs` 台账逻辑覆盖；真实模型端到端未重复触发，见 TEST_REPORT §53.4–53.5） |
| TC-NOFIX-03 | P0 | 普通空 edits / 真实缺陷摘要仍报错，Codex 回退部分改动不丢失 | ① 修复模型返回 `{"edits":[]}`（不带 `noFixNeeded:true`、摘要无明确无需修改证据）或 `{"edits":[],"summary":"The finding is still a real defect, but no safe fix can be proposed."}`；② Codex 回退返回 `resumingPartialWork` + `existingFixComplete:true` | ① 仍视为真实缺陷无法安全修复，抛「DSH 模型未提出可应用的代码修改：…」并停在 `blocked` + 红色错误横幅，防止静默放过真实缺陷（v3.8.4 补强后，仅非回退场景的明确证据摘要可兜底，真实缺陷相反表述一律排除）；② 仍走原有指纹/提交流程，不因 `noFixNeeded` 语义跳过或丢失部分已有改动；`check-fix-service.js` 检查失败修复流程保持原行为 | 通过（`test/no-fix-needed.test.mjs` 拒绝普通空 edits 与真实缺陷反例；Codex 回退判别经代码审查保留原有分支；`npm test` 22:00 全量退出码 0，见 TEST_REPORT §53.4–53.5） |
| TC-NOFIX-04 | P0 | 已确认无需修改的依据展示与问题说明 | 对 TC-NOFIX-01 完成的快照切换「代码审查」与「轮次与日志」Tab，检查问题行说明、顶部汇总与修复轮次卡片；原型 `?proto=rounds` 切换 `no_fix_needed` / `no_fix_needed_partial` 场景 | 修复卡与审查卡均显示「已确认无需修改：<证据摘要>」，证据摘要引用当前文件事实；审查记录摘要显示「其中 N 项经模型确认无需修改」（`summaryNote`）；审查卡绿色证据行「✓ #N 已确认无需修改：<证据>」（`data-codex-review-no-fix-needed`）；`fixRecord.status='no_fix_needed'` 对应修复轮次卡片显示绿色「已确认无需修改」状态卡与「无需推送」标签，不显示红色失败信息；全部确认态无红色错误横幅、不显示「修复问题」按钮、底部标准操作区保持不变；旧快照无新字段时按既有逻辑展示 | 通过（22:00 真实 DSH 冒烟截图 `no-fix-needed-review.png`/`-sorted.png`/`-logs.png`/`-settings.png` 目视确认绿色证据行、修复卡、「无需推送」与摘要「其中 1 项经模型确认无需修改」，`no-fix-needed-console.json` 零异常，见 TEST_REPORT §53.5） |
| TC-NOFIX-05 | P0 | 不推送、不追加复审及全量门禁 | TC-NOFIX-01 全确认后检查远端 head、提交与复审轮次；执行 `npm test` 全量并复核 §17 真实 DSH 渲染冒烟 | 不推送（`pushed=false`）、无新增提交、不追加复审轮次、不进入自动修复循环；`npm test` 退出码 0（含 `test/no-fix-needed.test.mjs` 与 TDZ 静态门禁）；真实 DSH 面板挂载可见、零控制台异常、基础交互无新增异常；不以单测/原型替代真实 DSH 冒烟 | 通过（22:00 `npm test` 全量退出码 0 + `DSH_NO_FIX_NEEDED_SMOKE_PASSED`、零控制台异常；`pushed=false`/不追加复审由单元测试验证，真实 PR 推送未触发，见 TEST_REPORT §53.5） |
| TC-NOFIX-06 | P0 | summary 明确无需修改但漏 `noFixNeeded` 布尔字段时按证据收口（v3.8.4 补强 20:47） | ① 修复模型返回 `{"edits":[],"summary":"The finding is stale ... no edit is needed / already resolved"}`（不带 `noFixNeeded`、不带 `resolvedFindings`）；② 返回 `{"edits":[],"summary":"The finding is still a real defect, but no safe fix can be proposed."}`；③ Codex 回退场景 `resumingPartialWork` 且摘要含「no further edits needed」但无显式 `noFixNeeded` | ① `summaryConfirmsNoFixNeeded(summary)` 识别明确证据且无相反表述，`runDshFix` 不抛错并写 `job.noFixNeededResult = { summary, nos: [] }`，按证据收口 clean、任务 `status='clean'`、`error=null`，无红色错误横幅、不推送、不追加复审，并在修复卡/审查卡展示「已确认无需修改：<证据摘要>」与「其中 N 项经模型确认无需修改」；② 命中相反表述，仍抛「DSH 模型未提出可应用的代码修改：…」并停在 `blocked` + 红色错误横幅；③ Codex 回退只认显式 `noFixNeeded`（`true`/`'true'`），摘要兜底不生效，仍走原有指纹/提交流程，不丢掉 Codex 已落盘改动 | 通过（`test/no-fix-needed.test.mjs` stale summary 漏字段用例与真实缺陷反例；`npm test` 22:00 全量退出码 0，20:47 补强后真实 DSH 冒烟复跑通过；Codex 回退判别保留原有分支，见 TEST_REPORT §53.4–53.5） |

## 43. 修复更新分支在内容冲突时无效与刷新状态不更新冲突信息（BRANCH-FIX，v3.8.6 新增与补强）

> 缺陷报告：[测试报告 §54](./TEST_REPORT.md)。对应 PRD v3.8.6 变更记录、§4.1、§5.8、§8.10、FR-19、§10 验收项 41。真实故障：PR `nova-platform #6` 已取消、顶部红字「当前 PR 或平台不支持以『合并』方式更新分支。」、横幅「与 main 有冲突，请先点击『更新分支』同步 base」，点「更新分支」无法解决。根因是 `mergeability === 'conflicting'` 被当作可自动更新条件，但 `branchUpdates: []` 导致 Forge `updateBranch` 不可用；补强场景：用户已人工解决冲突且审查显示「审查通过」，但红底冲突横幅仍挂着，点「刷新状态」也不消失——根因是 `autoStartPr` 在 `current.headSha === reviewedSha` 时直接返回旧快照，不刷新 `mergeability`/`branchUpdates`。原第 1–42 节用例继续有效；本节独立使用 `TC-BRANCH-FIX-*` 避免与 `TC-BRANCH-*` 重号。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-BRANCH-FIX-01 | P0 | 真冲突且平台无自动更新方式时不显示「更新分支」 | 构造 PR 快照 `mergeability='conflicting'`、`branchUpdates=[]`、`status='clean'`、`readOnly=false`，打开「代码审查」Tab；在隔离 DSH fixture 切换到 `manualConflict` | 顶部冲突横幅（`role=alert`）明确提示「当前平台未提供自动更新分支方式，请到 PR 页面或本地人工解决冲突，完成后点『刷新状态』」，并展示「打开 PR 页面」安全外链（`data-codex-review-action='open-pr-conflict'`，仅 `http(s)` URL，`target='_blank' rel='noreferrer'`）；底部按钮区**不显示**「更新分支」（`data-codex-review-action='update-branch'` 不存在）；「重新审查」「刷新状态」等标准底部按钮仍在 | 通过（`test/dock-panel.test.mjs` 用例 `dock panel hides update-branch when Forge offers no branch update methods and guides manual conflict resolution`；真实 DSH 冒烟 `update-branch-manual-conflict.png` 目视确认） |
| TC-BRANCH-FIX-02 | P0 | `branchUpdates` 非空时更新分支与确认弹窗仅提供受支持方法 | 构造 `branchUpdates=['merge']` / `['rebase']` / `['merge','rebase']`，点击「更新分支」观察确认框并确认 | 按钮仅从 `branchUpdates` 中筛选可选 `merge`/`rebase`（不再出现平台不支持的方法）；确认框展示 `ref` 与当前 `headSha`，确认后仍复用 `ctx.forge.updateBranch(ref, {method, headSha})`；取消/Esc 不发起请求；不 force push、不自动解冲突、不自动合并 PR | 通过（`test/dock-panel.test.mjs` 与 `test/pr-api.test.mjs` 更新分支回归；真实 DSH 冒烟 `update-branch action passed: {action:'update-branch',method:'merge',headSha:'b6268ef',...}`） |
| TC-BRANCH-FIX-03 | P0 | Forge 拒绝更新时给出可操作的人工解决引导 | 调用 `POST /codex-review/pr-api` 的 `update-branch`，mock `ctx.forge.updateBranch` 返回不支持/冲突错误 | 返回可读错误，包含「与 base 存在内容冲突，平台未提供自动更新；请到 PR 页面或本地人工解决冲突后点击『刷新状态』」引导；不静默重试、不 force push、不改写冲突内容 | 通过（`test/pr-api.test.mjs` 失败文案与 `headSha` 校验回归） |
| TC-BRANCH-FIX-04 | P0 | 安全外链与旧快照/只读降级 | ① 真冲突横幅中 `prUrl` 为 `javascript:` 或非 URL；② `readOnly=true`；③ 旧快照不含 `mergeability`/`branchUpdates` | ① `open-pr-conflict` 拒绝非 `http(s)` URL，不渲染恶意链接；② 只读态不提供写入按钮，显示人工处理建议；③ 旧快照不显示「更新分支」且不报错，既有「修复问题」/「重新审查」语义与自动修复 10 轮预算不变 | 通过（`test/dock-panel.test.mjs` `dockHasBranchUpdate` 与只读/旧快照断言，真实 DSH 冒烟） |
| TC-BRANCH-FIX-05 | P0 | 全量门禁与真实 DSH 更新分支冒烟 | 同步工作区插件文件到隔离 DSH 副本并 SHA-256 对比一致，执行 `npm test` 与 `.tmp/retry-push-dsh/run-local-smoke.ps1 -SmokeScript smoke-update-branch.mjs`，捕获 `console.error`/未捕获异常，执行基础只读交互 | `npm test` 退出码 0（含 TDZ 静态门禁与 `pendingFix.no` 回归）；输出 `DSH_UPDATE_BRANCH_SMOKE_PASSED`，`update-branch` 与 `manualConflict` 两态均通过，截图 `update-branch-manual-conflict.png` 无「更新分支」、有「打开 PR 页面」；控制台零异常（`.tmp/retry-push-dsh/update-branch-console.json` `consoleErrors: []`）；面板挂载可见，基础交互无新增异常 | 通过（2026-12-24，证据见 TEST_REPORT §54） |
| TC-BRANCH-FIX-06 | P0 | 人工解决冲突后即使 PR head 未变，点「刷新状态」也刷新冲突信息 | 构造已完成审查快照 `mergeability='conflicting'`、`branchUpdates=[]`，调用 `autoStartPr`/`state` + `refresh`，mock Forge `current.headSha` 与已审查 head 相同、`mergeability='mergeable'` | `autoStartPr` 在 head 未变时仍从 `current` 规范化并更新 `existing.pr.mergeability`/`branchUpdates`，变化时 `save(existing)`；返回的快照不再挂旧冲突横幅，审查结论保持不变；不重新触发模型审查、不重置台账或 10 轮预算；「审查通过」与 Git 合并状态分别表述 | 通过（`test/pr-update-branch.test.mjs` 用例 `autoStartPr refreshes conflict info on explicit refresh even when head is unchanged`；`npm test` 全量退出码 0；原型 `branch_conflict_resolved` 场景目视确认横幅收起，证据见 TEST_REPORT §54.4） |

## 44. 面板内本地解决分支冲突（RESOLVE-CONFLICT，v3.8.7 新增）

> 对应 PRD v3.8.7 变更记录、§4.1、§5.10、§8.10、§9、FR-22、§10 验收项 44；原型 `docs/审查轮次与日志原型.html` 与统一入口 `docs/原型.html` 的 `branch_manual_conflict` / `branch_conflict_resolving` / `branch_conflict_resolve_success` / `branch_conflict_resolve_failed` 四态。前 1–43 节继续有效；本节使用 `TC-RESOLVE-CONFLICT-*` 避免与既有编号冲突。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-RESOLVE-CONFLICT-01 | P0 | 真冲突入口可见性与简洁文案 | 构造 PR 快照 `mergeability='conflicting'`、`branchUpdates=[]`、`status='clean'`、`readOnly=false`，打开「代码审查」Tab；原型切 `branch_manual_conflict` | 冲突横幅**上方**显示「解决冲突」按钮（`data-codex-review-action='resolve-conflict'`）；横幅只保留「⚠ 与 main 有冲突」与「刷新状态 / 打开 PR 页面」提示，不重复冗长说明；底部标准操作区不再重复显示解冲突入口或外链；`branchUpdates` 非空时不显示此按钮，仍走 FR-19「更新分支」 | 通过（`test/pr-resolve-conflict.test.mjs` 用例 `dock panel exposes local resolve-conflict action and confirmation modal`；`test/dock-panel.test.mjs` 断言；真实 DSH 冒烟 `resolve-conflict-manual.png` 与 `resolve-conflict-console.json` `resolveCount=1`、`barCount=1`、`btnAboveBanner=true`，证据见 TEST_REPORT §63） |
| TC-RESOLVE-CONFLICT-02 | P0 | 二次确认与进行中状态 | 点击「解决冲突」，先点「取消」/Esc，再点「解决冲突」确认 | 确认框标题/正文为「本地合并 base 并普通推送，完成后自动复审。」、按钮「取消 / 解决冲突」；取消/Esc 不发起请求；确认后按钮禁用显示「解决冲突中…」、横幅切换蓝色进度态「正在解决冲突」，重复请求被拒（409） | 通过（`test/pr-resolve-conflict.test.mjs` 守卫与面板用例；真实 DSH 冒烟取消不发起请求、确认发起 `{action:'resolve-conflict',headSha:'b6268ef'}`，`resolve-conflict-modal.png`/`-resolving.png` 确认禁用与蓝色进度横幅，证据见 TEST_REPORT §63） |
| TC-RESOLVE-CONFLICT-03 | P0 | 本地合并、模型精确解冲突、普通 push 与自动复审闭环 | 在真实临时 Git 仓库构造 PR 源分支与 base 的真冲突；mock 模型返回 `{"hunks":[{"file","hunk","content"}]}`（`<<<<<<< / ======= / >>>>>>>` 区块 0 与 1），调用 `POST /codex-review/pr-api` 的 `resolve-conflict` | 隔离副本 `git fetch origin <baseBranch>` → `git merge --no-commit --no-ff <baseHead>`，仅针对 `diff --name-only --diff-filter=U` 的冲突文件按 `(file, hunk)` 精确替换；校验无残留冲突标记后 `git add` + `git commit -m "merge(codex-review): resolve conflicts with <baseBranch>"`；核对远端 head 未漂移后仅普通 push（不 force push、不改写历史、不自动合并 PR）；同步 `job.pr.headSha` 为新提交 sha，在同一任务上以 `{resume:true, expectedHead: 新 head}` 自动执行一轮复审，不重跑审查模型、不新建任务、不消耗自动修复 10 轮预算 | 通过（`test/pr-resolve-conflict.test.mjs` 用例 `resolves real git conflict via local merge, normal push and re-review`；push 后同步 `job.pr.headSha` 使 `reconcileResumeState` 自动复审通过，证据见 TEST_REPORT §63） |
| TC-RESOLVE-CONFLICT-04 | P0 | 失败、超限、残留标记与远端漂移安全收口 | 分别构造：模型返回空 hunks / 部分 hunk 导致残留 `<<<<<<<` / 冲突文件 21 个或合计 >90,000 字符 / 二进制冲突文件 / 远端 head 在确认后变化 / push 失败 | 全部 abort 合并、不改写远端、不伪造已解决，任务回到非运行态并展示可读错误，保留「解决冲突」重试入口；只读或运行中拒绝发起；不 force push、不自动合并 PR、不消耗自动修复预算 | 通过（`test/pr-resolve-conflict.test.mjs` 用例 `rejects running/read-only/stale-head/non-conflicting PRs` 与 `aborts without pushing when model leaves conflict markers`；真实 DSH 冒烟 `resolve-conflict-failed.png`/`-readonly.png` 确认失败可重试、只读不显示入口，证据见 TEST_REPORT §63） |
| TC-RESOLVE-CONFLICT-05 | P0 | 快照新鲜度、参数校验与旧快照降级 | ① `headSha` 与当前快照不一致；② `resolve-conflict` 缺少 `url`/`headSha`、任务不存在、`branchUpdates` 非空；③ `readOnly=true`；④ 旧快照无 `mergeability`/`branchUpdates` | ①/②/③ 按 400/404/409 返回 `{ok:false,error:{code,message}}`，不改动状态或远端；④ 不显示「解决冲突」按钮且不报错，既有「修复问题」/「重新审查」语义与自动修复 10 轮预算不变 | 通过（`test/pr-api.test.mjs` 分派与 409 映射、`test/pr-resolve-conflict.test.mjs` 守卫用例、`test/dock-panel.test.mjs` 面板守卫与 `pr-update-branch` 兼容用例；`npm test` 退出码 0，证据见 TEST_REPORT §63） |
| TC-RESOLVE-CONFLICT-06 | P0 | 全量门禁与真实 DSH 渲染冒烟 | 同步工作区插件文件到隔离 DSH 副本并 SHA-256 对比一致，执行 `npm test`（含 `dock-panel.test.mjs` TDZ 静态门禁）与真实 DSH 渲染冒烟，捕获 `console.error`/未捕获异常，执行基础只读交互（倒序/正序、轮次与日志 Tab、模型设置） | `npm test` 退出码 0；真冲突态面板挂载可见、按钮与横幅文案对齐合并原型、控制台零异常（尤其无 `Cannot access '...' before initialization` / `slot entry crashed in 'shell.overlay'`）；基础交互无新增异常；不以单测/原型替代真实 DSH 冒烟 | 通过（2026-12-28 `npm test` 退出码 0、29 个脚本 + 31 项原型检查；`DSH_RESOLVE_CONFLICT_SMOKE_PASSED` 与 `DSH_UPDATE_BRANCH_SMOKE_PASSED` 均退出码 0、`consoleErrors: []`、基础只读交互通过；截图与控制台证据见 TEST_REPORT §63） |

## 45. DSH 修复模型支持删除已提交文件与新建文件（FILE-OPS，v3.8.8 新增）

> 对应 PRD v3.8.8 变更记录、FR-23、§10 验收项 45、§11 风险表。缺陷触发自 PR `sylvanxiao2/livops-stack#57`：「commits ~40 internal Excel workbooks under `ops-share-data/` that contain staff/anchor names, Douyin account identifiers and revenue figures」；DSH 修复模型仅返回文本替换 `oldText/newText`，无法删除已提交二进制或新建 `.gitignore`，报「DSH 模型未提出可应用的代码修改」并停在 `blocked`。本节覆盖服务端修复提示词、上下文收集、编辑应用与 `runDshFix` 闭环，以及 §17 强制真实 DSH 渲染冒烟。前 1–44 节继续有效；本节独立使用 `TC-FIX-FILE-OPS-*` 避免重号。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-FIX-FILE-OPS-01 | P0 | 删除已提交二进制并新建 `.gitignore` | 在真实临时 Git 仓库创建 `ops-share-data/01每日必交/2026年经纪人原始数据.xlsx`、`线下主播场观原数据.xlsx`、`嘉年华运营比赛.xlsx`（含 NUL 字节）与 `manifest.json`，模型返回 3 条 `{"file":"...","delete":true}` 与 1 条 `{"file":".gitignore","create":true,"newText":"..."}` 调用 `applyModelEdits` | 3 份工作簿从工作树消失，`manifest.json` 未被误删，`.gitignore` 新建并含预期规则；返回 `appliedFiles` 含全部 4 个路径；删除前经 `resolveRepoFile` 校验 | 通过（`test/fix-delete-files.test.mjs` 用例 1） |
| TC-FIX-FILE-OPS-02 | P0 | 超过旧 40 条上限的批量删除 + `.gitignore` 追加 | 构造 45 个 `ops-share-data/*.xlsx` 二进制删除与 1 条 `.gitignore` 文本追加编辑（共 46 条） | 全部 46 条编辑应用成功（编辑上限 40 → 120），`.gitignore` 中既有规则保留并追加 `ops-share-data/`；不再因上限截断导致残留敏感工作簿 | 通过（`test/fix-delete-files.test.mjs` 用例 2） |
| TC-FIX-FILE-OPS-03 | P0 | 删除/新建复用仓库边界与 `.git` 防护，冲突跳过不中断 | 对 `delete` 与 `create` 分别传入 `../outside.txt`、`src/../../outside.txt`、`.git/config`、`.GIT/config`；再构造同路径既删除又替换、重复删除、覆盖已存在 `.gitignore` 与 1 条有效删除混排 | 越界与 `.git` 路径全部被拒绝且仓库外文件未改动；冲突项跳过并记录可读原因，`options.onSkip` 被调用；有效删除仍落盘，不因单条坏编辑整轮失败；全部编辑无效时抛可读错误 | 通过（`test/fix-delete-files.test.mjs` 用例 3；`resolveRepoCreateTarget` 边界守卫） |
| TC-FIX-FILE-OPS-04 | P0 | 修复上下文标注二进制、`.gitignore` 与可删除文件清单 | 在真实临时 Git 仓库提交 2 份含 NUL 的 `.xlsx` 与 `ops-share-data/manifest.json`（`.gitignore` 不存在），调用 `collectFixContext` | prompt 含 `--- BINARY FILE: <path> (<size> bytes; cannot be text-edited; delete with {"file":"<path>","delete":true}) ---`、`(does not exist) … create` 的 `.gitignore` 提示、`--- FILES AVAILABLE FOR DELETION ---` 及带字节数的二进制候选清单；`manifest.json` 文本仍可见；提示词不把 `.gitignore` 与二进制误当可精确替换文本 | 通过（`test/fix-delete-files.test.mjs` 用例 4；`collectDeletableFiles` 合并 `git diff --diff-filter=A` 与 `git status -uall`，≤80 个） |
| TC-FIX-FILE-OPS-05 | P0 | `runDshFix` 端到端闭环与全量门禁/真实 DSH 渲染冒烟 | mock `callDshModel` 返回与 PR #57 类似的阻塞问题加 3 条二进制删除 + 1 条 `.gitignore` 新建，调用 `runDshFix`；执行完整 `npm test`，并在真实 DSH 打开 PR 详情，捕获 `console.error`/未捕获异常，完成倒序/正序、审查日志 Tab、模型设置展开基础只读交互 | `runDshFix` prompt/system prompt 明确三类编辑与 `.gitignore` 要求；工作簿真实删除、`.gitignore` 真实新建，`appliedFiles` 与日志正确，`noFixNeededResult === null`；`npm test` 退出码 0（含 `dock-panel.test.mjs` TDZ 静态门禁）；真实 DSH 面板挂载可见、控制台零异常、基础交互无新增异常；不以单测/原型替代真实 DSH 冒烟 | 通过（`test/fix-delete-files.test.mjs` 用例 5；`npm test` 全量退出码 0；真实 DSH 渲染冒烟零异常，证据见 TEST_REPORT §64） |

## 46. 本地 diff 送审文本 UTF-8 分块解码与头部保留（DIFF-UTF8，v3.8.9 回归）

> 对应 TEST_REPORT §65。缺陷触发自 PR `sylvanxiao2/livops-stack#57` 第 4 轮审查的阻塞问题 #6：`runProcess` 按 chunk 单独 `toString('utf8')`，管道边界切断中文多字节字符产生 U+FFFD，送审 diff 中的 `if(filter==='归属待核')return r.checkOwner` 变成 `if(filter==='��属待核')…`，导致修复模型确认无需修改却被判为仍有阻塞问题。前 1–45 节继续有效；本节独立使用 `TC-DIFF-UTF8-*` 避免重号。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-DIFF-UTF8-01 | P0 | 多字节 UTF-8 字符跨 chunk 不被破坏 | 子进程分三次写出 `Buffer.from('归属待核·场地核对','utf8')`，切点分别落在「归」「核」多字节序列内部，经 `runProcess` 收集 stdout | `stdout === '归属待核·场地核对'`，不含 U+FFFD；旧实现每个切点产生替换字符 | 通过（`test/run-process-utf8.test.mjs` 用例 1） |
| TC-DIFF-UTF8-02 | P1 | stdout 上限默认保留尾部，可选保留头部 | 子进程输出 `abcdefghij`，`runProcess` 分别以 `{maxStdoutChars:4}` 与 `{maxStdoutChars:4, stdoutFromStart:true}` 调用 | 默认得到 `ghij`（既有调用行为不变），显式头部模式得到 `abcd` | 通过（`test/run-process-utf8.test.mjs` 用例 2） |
| TC-DIFF-UTF8-03 | P0 | `prDiffForReview` 保留完整 diff 头部且中文源码无损 | 真实临时 Git 仓库：base 提交后新增 10000 行中文 `docs/notes.md` 与后段 `portal/workbench.js`（含 `if (filter === '归属待核') return r.checkOwner;`），提交后调用 `prDiffForReview(job, {baseSha}, 'HEAD')` | 返回字符数等于原始 `git diff`（>240000，旧逻辑只留尾部 240000 并丢弃头部），以 `diff --git a/docs/notes.md` 开头，后段 `workbench.js` 仍在结果中，字面量完整，U+FFFD 为 0；提示词再截前 80000 字符时从第一个文件开始且字符数日志准确 | 通过（`test/run-process-utf8.test.mjs` 用例 3；真实 PR #57 工作副本复核 318551 字符、0 个 U+FFFD） |
| TC-DIFF-UTF8-04 | P0 | 全量门禁与真实 DSH 渲染冒烟 | 执行 `npm test`；同步隔离 profile 后运行 `run-local-smoke.ps1 -SmokeScript smoke-file-ops.mjs`，真实 Chrome 打开 PR #57 详情并完成只读交互 | `npm test` 退出码 0（30 个脚本 + 原型 31 项 + TDZ 门禁）；`DSH_FILE_OPS_SMOKE_PASSED {"panel":true,"issueCount":1,"consoleErrors":0}`，退出码 0，无面板静默移除或控制台异常；不以单测替代真实 DSH 冒烟 | 通过（TEST_REPORT §65；`.tmp/run-process-npm-test.log`、`.tmp/retry-push-dsh/run-process-smoke-run.log`） |

## 47. PR 未解决讨论修复闭环（DISCUSSION，v3.8.10 新增）

> 对应 PRD v3.8.10 FR-24、§10 验收项 46、§11 风险表。缺陷触发自用户反馈：PR 详情只显示一条/最新讨论，无法在代码审查面板批量处理全部未解决 GitHub 意见。用户确认的闭环为「全量列出 → 勾选或全部 → 隔离修复 → 测试 → 提交/普通推送 → 独立只读复审 → 只对确认项回复并标记解决」。前 1–46 节继续有效；本节独立使用 `TC-DISCUSSION-*`。专项 `test/pr-discussion-fix.test.mjs` 共 22 个 `PASS`，真实 DSH 冒烟结果见 TEST_REPORT §66。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-DISCUSSION-01 | P0 | 全量未解决线程与过时原行号回退 | 输入含已过时 `line:null, originalLine:10` 的未解决线程、普通线程与已解决线程 | 未解决线程全部保留；`line` 为空时回退 `originalLine` 并标为过时；已解决项不作为待修项；缺失评论作者/时间安全归一 | 通过（`normalizeReviewThreads` 专项用例 `keeps every unresolved thread including outdated ones with line fallback`） |
| TC-DISCUSSION-02 | P0 | GraphQL 分页与评论截断 | 多页 `reviewThreads`/`comments` 节点，评论正文超长 | 展平所有页，不因第一页结束遗漏讨论；截断评论有明确标记；一线程全部回复进入 finding 与复审提示 | 通过（`flattens GraphQL pages and marks truncated comments`、`builds one file-aware finding per thread with every reply`、`verification prompt includes all replies and source evidence`） |
| TC-DISCUSSION-03 | P0 | 独立复审只接受明确确认 | 复审 JSON 对已知唯一线程给 `resolved:true/false`、缺行、重复 ID、非布尔值 | 仅显式布尔 `true` 视为确认；缺失/重复/非布尔/未知 ID 不确认；确认项回复含推送短 SHA 与 DSH 署名并可被重试识别 | 通过（`accepts only explicit boolean confirmations for known unique threads`、`reply carries commit evidence and can be recognized on retry`） |
| TC-DISCUSSION-04 | P0 | 所选修复、测试、普通推送与只确认项收口 | 已通过 DSH 审查且开启修复的 PR，mock 模型修改文件、测试通过、独立复审仅确认部分线程 | 只把所选讨论交给修复；生成一次提交、普通推送一次；仅确认线程回复并 resolve；未确认保留且 `partial`；完成态不回退旧推送 head；已重审的新 head 也可作为起点 | 通过（`repairs selected threads, pushes once, and only closes verifier-confirmed threads`、`completes with tests and resolves every confirmed thread`、`accepts the freshly reviewed job head even when persisted discussion head is older`） |
| TC-DISCUSSION-05 | P0 | 测试失败、无改动与零确认阻断 | 配置测试命令且失败；模型无文件改动；复审全部未确认或漏行 | 测试失败或无改动不提交、不推送、不写 GitHub；全部未确认/缺失按未解决，不发回复、不标记解决 | 通过（`failed tests stop before commit, push, reply or resolve`、`no-op model edits are reported as failure without GitHub writes`、`never replies or resolves when verification confirms nothing`、`missing verifier rows default to unresolved`） |
| TC-DISCUSSION-06 | P0 | 前置条件、并发互斥与重启恢复 | 只读/非 `clean`/缺 DSH 模型、远端 head 漂移、空选或线程已变化、检查修复/手动修复等写者活跃；重复并发点击；持久化残留 `running` | 全部给出可读中文拒绝且不调用模型/写 GitHub；同 PR 只一个任务，运行中快照可见；宿主重启遗留运行态转为明确失败而非永久运行 | 通过（`requires a completed review job`、`blocks read-only, missing DSH model, stale head, stale selection and conflicting writers`、`rejects concurrent fixes and serves in-memory progress`、`restart turns an orphaned running state into a clear failure`） |
| TC-DISCUSSION-07 | P0 | GitHub 副作用失败恢复不重复模型/推送/回复 | 已推送并确认，首次 reply 抛错或 reply 成功 resolve 失败后重试同一选择 | 返回 `partial` 并记录逐线程 replyOk/resolveOk；重试复用已推送验证结果，不再次模型/测试/推送；已成功回复同 SHA 不重复发，仅重试 resolve；未全部确认的选择重新修复，不复用失败验证 | 通过（`failed GitHub reply recovers without re-running the model or pushing twice`、`reply succeeded but resolve failed: retry skips duplicate reply and resolves`、`unconfirmed threads are re-fixed instead of reusing a failed verification`） |
| TC-DISCUSSION-08 | P0 | PR API 与快照接线 | `POST /codex-review/pr-api` 调 `discussions`、`fix-discussions`，分别传合法 ID、重复 ID、空数组/非字符串/非法长度；`state` 查询 | 读取返回 `{ok:true,snapshot,discussion,config}`；启动去重并返回任务快照；畸形选择 400 可读错误且不启动；`state` 附讨论状态；服务未初始化 500 | 通过（`PR API lists and starts selected discussions, rejects malformed selections`；`test/pr-api.test.mjs` 既有路由回归） |
| TC-DISCUSSION-09 | P0 | 与既有修复写入口互斥 | 讨论修复运行中分别请求 `continue`、`update-branch` 等既有写入动作；反向在其他写任务活跃时启动讨论修复 | 写入口统一拒绝并提示等待讨论修复完成；反向也拒绝，不产生双写、双推送或重复复审 | 通过（`continue and update-branch are locked while a discussion fix is running`；服务前置互斥用例） |
| TC-DISCUSSION-10 | P0 | 真实 DSH 面板全量展示、选择修复与结果态 | 同步隔离 profile 到工作区最新 `client.js` 并校验 SHA-256；真实 Chrome 打开隔离 DSH 的 PR #57 fixture（2 条未解决，含 `line:null, originalLine:21` 的过时线程）；点「读取未解决讨论」→只勾选过时线程→「修复所选（1）」；再走倒序/正序、审查日志 Tab、切回、展开模型设置 | 面板真实挂载可见，初始列出全部 2 条且默认 0 选，过时项保留原行号；运行态控件禁用；完成后仅余未选 1 条，结果区绿色显示「已回复并解决」及线程/理由，底部标准按钮仍在；所有基础交互 `console.error`/未捕获异常/React 崩溃为 0，留截图与控制台 JSON | 通过（`DSH_DISCUSSIONS_SMOKE_PASSED {"panel":true,"threads":2,"selected":["T-outdated"],"resultRows":1,"consoleErrors":0}`；证据 TEST_REPORT §66） |

## 48. PR 讨论修复分类持续状态与对话审查面板统一（V3811，v3.8.11 新增）

> 对应 PRD v3.8.11 FR-25、FR-26、§5.11–5.12、§10 验收项 47–48、§11 风险表；提案原型 `docs/审查轮次与日志原型.html` 中 `discussion` 场景（`idle` / `running` / `verifying` / `done`）。前 1–47 节继续有效；本节独立使用 `TC-V3811-*`。注意：`TC-V3811-07/08` 的 v3.8.11 双模式方案已被 v3.9.0 取消，并已由 v3.9.1 共享 DockPanel 本地模式落地，当前验收以第 50 节 `TC-V391-01~12` 为准；分类持续状态的其余用例以第 49 节 `TC-V390-05~08` 的实测证据为准。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-V3811-01 | P0 | 修复前分类与分组 | 打开含未解决讨论的 PR 详情审查面板，进入「PR 讨论修复」卡片 | 默认显示「修复前」分类，且只有「待处理讨论」一个分组；条目显示文件/行号/作者/正文与勾选框；不出现「修复中/修复后」无关徽标；默认 0 选 | 待验证 |
| TC-V3811-02 | P0 | 修复中分类与流程步骤条 | 勾选部分讨论并点击「修复所选」后立即查看面板 | 自动切到「修复中」分类，显示「准备副本 → 修复模型 → 独立复审与回复 → 完成」当前步骤条，以及「处理队列 / 复审与回复中 / 已处理」分组；每条讨论行内显示「正在隔离副本中修复此条讨论」「等待修复模型处理（队列第 N 条）」「复审已确认，正在回复并标记解决…」等持续状态 | 待验证 |
| TC-V3811-03 | P0 | 运行状态每步持久化与 1.5s 轮询同步 | mock 服务端在准备副本、修复模型、复审与回复每步更新 `state.discussion`，前端保持打开 | 服务端每步把 `threadStatus`（`waiting/queued/running/resolving/resolved/unresolved`）与 `detail` 持久化到 PR 状态文件；前端 1.5s 轮询同步到界面，无需手工刷新；进程重启后旧运行态不误报为新任务 | 待验证 |
| TC-V3811-04 | P0 | 运行中禁用与「读取未解决讨论」语义 | 讨论修复运行中尝试勾选、点击修复按钮与「读取未解决讨论」 | 复选框与「修复所选/修复全部」禁用；「读取未解决讨论」显示「自动同步中…」且不覆盖运行态；完成后该按钮仅从 GitHub 重新拉取最新列表 | 待验证 |
| TC-V3811-05 | P0 | 修复后行内结果与未解决理由 | 讨论修复结束，部分讨论复审确认、部分未确认 | 自动切到「修复后」分类，仅显示「已回复并解决」与「保持未解决」两组；每条结果直接落在原讨论行内，已解决显示「已确认修复 · 已回复并解决」，未确认显示「复审未确认已解决：<理由>」；用户无需点「读取未解决讨论」才能看到结论 | 待验证 |
| TC-V3811-06 | P0 | 分类状态红线与 FR-24 兼容 | 复审未确认、GitHub 回复/解决失败、同 SHA 重试、并发写入等 v3.8.10 场景叠加分类 UI | 未确认项保持未解决且不自动合并 PR、不强制解决、不重复回复；同 SHA 重试不重复模型/推送/回复；既有写锁、head 新鲜度、前置校验与部分失败恢复全部不变 | 待验证 |
| TC-V3811-07 | P0 | 普通对话入口复用 PR 审查窗口组件 | 真实 DSH 普通对话点击顶部「代码审查」按钮 | 不再出现旧 `CodexReviewPanel` 本地浮层，而是打开共享 `CodexReviewDockPanel` 的 `mode:'local'`（`data-codex-review-dialog=conversation`、`data-codex-review-mode=local`）：`代码审查 / 轮次与日志` 双 Tab、模型设置入口、步骤条、轮次时间线、问题/日志区与状态横幅；无 PR 模式切换/PR 链接输入/打开 PR。v3.9.1 已按此实现，自动化通过；真实 DSH 冒烟见第 50 节 `TC-V391-10` | 自动化通过（`test/local-review-window.test.mjs`、`test/dock-panel.test.mjs`）；真实 DSH 冒烟待 QA 验收 |
| TC-V3811-08 | P0 | 对话审查窗口功能与 PR 右侧一致 | 在普通对话审查窗口与 PR 详情右侧审查窗口分别切换 Tab、倒序/正序、展开技术详情、展开模型设置 | 两处共用同一 Dock 组件、文案与视觉；本地模式保留仓库路径/起停/两步合并/刷新，PR 模式保留 PR 专属讨论修复/暂停/分支更新等；本地不向聊天区注入工具结果、不调用 `prApi`、不触发真实模型或写入；两实例状态按各自组件隔离 | 自动化通过（本地 API 隔离、共享形态、PR-only 隐藏断言）；真实 DSH 双入口冒烟见 `TC-V391-10/11`（待验收） |
| TC-V3811-09 | P1 | 会话上下文、仓库隔离与对象复位 | 在会话 A 打开本地工作区审查与 PR 审查，切 Tab 后切到会话 B，再切回会话 A | 默认显示当前会话工作区目录并按会话仓库路径隔离，不串用旧全局路径；对象 chip 随会话/PR URL 变化自动复位；切回旧对象恢复其 `viewState` | 待验证 |
| TC-V3811-10 | P0 | PR 详情右栏挂载语义不变 | 在代码审查页打开/离开 PR 详情，后台存在运行中的审查任务 | `[data-forge-review-detail]` 右栏按需挂载同一面板，离开页面卸载展示但后台任务继续；重新进入恢复状态 | 待验证 |
| TC-V3811-11 | P0 | 自动化静态门禁与专项测试 | 在 `codex-review/` 执行 `npm test` | 退出码 0；`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过；新增讨论分类状态持久化/轮询与统一面板契约专项用例通过 | 待验证 |
| TC-V3811-12 | P0 | 真实 DSH 双入口渲染冒烟 | 同步工作区 `client.js` 到隔离 profile 并校验 SHA-256；真实 Chrome 打开普通对话与 PR 详情，分别完成 Tab 切换、倒序/正序、日志 Tab、模型设置与讨论修复分类切换 | 两入口面板真实挂载可见，控制台零 `console.error`/未捕获异常，特别不得出现 `Cannot access '...' before initialization` 或 `slot entry crashed in 'shell.overlay'`；保留控制台无异常截图与面板截图并记录到 `docs/TEST_REPORT.md` | 待验证；v3.9.1 起真实 DSH 双入口验收以 `TC-V391-10/11` 为准 |

## 49. 普通对话审查单本地模式与质量修复（V390，v3.9.0 新增；对话入口行按 v3.9.1 共享复用更新）

> 对应 PRD v3.9.0/v3.9.1 FR-25、FR-26、§5.12、§10 验收项 48–49；v3.9.0 历史证据见 [测试报告 §70](./TEST_REPORT.md)。前 1–48 节继续有效；本节独立使用 `TC-V390-*`。**口径更新（v3.9.1）**：对话入口已改为内嵌共享 `CodexReviewDockPanel` 的 `mode:'local'`，下方 `TC-V390-01/02/03/04/08` 已更新期望或覆盖状态；真实 DSH 新实现的双入口冒烟以第 50 节 `TC-V391-10/11` 为准，§70 仅证明 v3.9.0 旧实现，不能替代 v3.9.1 真机验收。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-V390-01 | P0 | 普通对话只保留本地工作区审查 | 真实 DSH 普通对话点击顶部「代码审查」按钮 | 只打开 `CodexReviewConversationDialog`（`data-codex-review-dialog=conversation`）内嵌共享 `CodexReviewDockPanel` 本地模式（`data-codex-review-mode=local`、`embedded:true`）；窗口含「代码审查 / 轮次与日志」双 Tab、模型设置入口、状态/步骤/轮次/问题日志区、仓库路径输入+切换与本地起停/刷新/两步合并；无「PR 审查窗口 / 本地工作区」切换、无 PR 链接输入或「打开 PR」按钮、无 PR 讨论修复卡片/PR-only 按钮；头部提示 PR 审查请前往「代码审查」页 | 自动化通过（`test/local-review-window.test.mjs`、`test/dock-panel.test.mjs`；dev-coder 报告 `npm test` 退出码 0）；真实 DSH 双入口冒烟待 `TC-V391-10/11` 验收（旧 §70 仅历史） |
| TC-V390-02 | P0 | PR 审查窗口不因入口简化消失 | 在同一 DSH 实例进入「代码审查」页并打开 PR 详情 | `apply(ctx)` 保留 `DockPanel` 解构供 `createPrDock(ctx, DockPanel)` 与对话入口 `createTrigger(Panel, DockPanel)` 使用；右栏按需挂载 `CodexReviewDockPanel({prUrl})`，其 auto/1500ms/focus 探新/讨论条件轮询与双 Tab、步骤条、时间线、模型设置、标准操作保持原行为；`npm test` 须退出 0 | 自动化通过（`test/dock-panel.test.mjs`、`test/local-review-window.test.mjs`；dev-coder 报告）；真实 DSH 右栏复验待 `TC-V391-11` |
| TC-V390-03 | P0 | 会话 cwd 与模型设置一致 | 在普通对话本地弹层查看仓库路径、审查模型与修复轮次设置 | 默认显示当前会话工作区目录并按会话仓库路径隔离（per-session `codex-review:repoPath:${sessionId}`，失效回退与过期响应丢弃）；模型设置入口复用同一 `ModelSettings`/配置接口；本地 start 携带 `engine/model/maxRounds/modelSelection`（`autoFix` 仅 config 有值时） | 自动化通过（`test/session-cwd.test.mjs`、`test/local-review-window.test.mjs`）；真实 DSH 交互待 `TC-V391-10` |
| TC-V390-04 | P0 | 静态门禁与 TDZ 防护 | 执行 `npm test` | 全量退出码 0；`dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过：`CodexReviewDockPanel` 内所有顶层 `const`（含 v3.9.1 新增 `isLocal/embedded/propSessionId/localSessionCwd/...`）无声明前读取；`pendingFix` 空值运行时门禁、`local-review-window` 派生轮次空值实跑通过 | 自动化通过（dev-coder 报告 `npm test` 退出码 0）；真实 DSH 冒烟待验收 |
| TC-V390-05 | P0 | 讨论修复运行态轮询不中断 | 启动 `fix-discussions` 后服务端逐阶段更新 `state.discussion` 至完成，前端保持 PR 面板打开 | `poll()` 在 `discussionRef.current.status === 'running'` 时拉取 `discussions` 并刷新分类/步骤条/逐条结果；完成后拉取通知；审查任务状态清理时轮询不提前停止 | 通过（代码审查修复项 1；`DSH_DISCUSSION_PHASES_SMOKE_PASSED`；报告 §70） |
| TC-V390-06 | P0 | `prApiData` 空值与 PR 切换残留状态 | `discussions`/`fix-discussions` 返回 `null`/缺字段；在同一会话从一个 PR 切换到另一个 PR（解冲突弹层曾打开） | 空值按无讨论/可读消息处理不抛异常；PR 切换同步清空 `pendingResolveConflict`，不显示旧 PR 的解冲突确认框 | 通过（代码审查修复项 2、3；报告 §70） |
| TC-V390-07 | P0 | GitHub 副作用失败与复审未确认区分 | 独立复审确认已解决，但 reply 或 resolve 失败；查看「修复后」结果行 | 服务端写 `failed` 状态与明确中文原因；前端结果行 `github-error` 显示「⚠ 复审已确认 · GitHub 回复或解决失败」并把失败原因标为「GitHub 操作失败：…」，不与「复审未确认」混淆 | 通过（代码审查修复项 4；`test/pr-discussion-fix.test.mjs` 与报告 §70） |
| TC-V390-08 | P0 | 真实 DSH 双入口冒烟 | 同步 `client.js`/`discussion-fix.js` 到隔离 profile 并校验 SHA-256；真实 Chrome 验证普通对话单模式弹层与代码审查页右侧 PR 窗口；保留截图与控制台 JSON | 两入口面板真实挂载可见，控制台 `console.error`/未捕获异常为 0，未出现 TDZ 或 `slot entry crashed in 'shell.overlay'` | 历史通过（v3.9.0 旧实现；`DSH_UNIFIED_DIALOG_SMOKE_PASSED {"localDialog":true,"prDock":true,"consoleErrors":0}`、`DSH_STALE_ADVISORY_SMOKE_PASSED`；报告 §70）。v3.9.1 新实现须重新执行并以 `TC-V391-10/11` 为准（待验收） |

## 50. 本地工作区审查窗口复用共享 DockPanel（V391，v3.9.1 新增）

> 对应 PRD v3.9.1 变更记录、§5.12、FR-26、§10 验收项 48–49；实现文件 `codex-review/client.js`（`createTrigger(Panel, DockPanel)`、`CodexReviewConversationDialog`、`CodexReviewDockPanel` `mode:'local'`）；自动化 `test/local-review-window.test.mjs`（9 组）、更新后的 `test/dock-panel.test.mjs`、`test/session-cwd.test.mjs` 与 `package.json` test 链。写实现报告 `npm test` 退出码 0；真实 DSH 双入口冒烟与只读交互必须由 QA 按 §17 独立执行并写入测试报告新章节（旧 §70 不能替代）。前 1–49 节继续有效；本节独立使用 `TC-V391-*`。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 覆盖情况 |
| --- | --- | --- | --- | --- | --- |
| TC-V391-01 | P0 | 普通对话单本地入口内嵌共享 Dock 窗口 | 静态核对 `apply(ctx)`、`createTrigger`、`CodexReviewConversationDialog` 与 `CodexReviewDockPanel`；真实 DSH 点击顶部「代码审查」 | `createPrOverlay(ctx)` 解构 `DockPanel` 后执行 `createTrigger(Panel, DockPanel)`；Dialog 内为 `h(DockPanel, { key: sessionId, mode:'local', sessionId, sessionCwd, embedded:true })`、不再有 `h(Panel,...)` 本地旧浮层；外层保留 `data-codex-review-dialog=conversation` 与「本地工作区审查 · PR 审查请前往「代码审查」页」；面板含 `data-codex-review-panel=true`、`data-codex-review-mode=local`、代码审查/轮次与日志双 Tab、模型设置入口、状态徽标/横幅、步骤条、轮次/问题/日志区；无 PR 模式切换/PR 链接输入/打开 PR | 自动化通过（`local-review-window.test.mjs` `local review mode reuses DockPanel through a single conversation entry`、`dock-panel.test.mjs`）；真实 DSH 待 `TC-V391-10` |
| TC-V391-02 | P0 | 本地 API 隔离：绝不调用 PR API | 打开本地弹层、拉状态、执行本地动作并静态审查 `fetchLocalState`/`startReview`/`controlLocalReview`/渲染分支 | 本地 `state/start/cancel/skip/merge` 全部经同源 `/codex-review/api`（`reviewApi`、`credentials:'same-origin'`、校验 `data.ok===true`）；本地分支不调用 `prApi`/`prApiData`，不触发 `/codex-review/pr-api` 的 auto/discussions/fix-blocking/fix-advisory/fix-all-advisories/update-branch/resolve-conflict/retry-push/pause；PR 路径调用不变 | 自动化通过（`local review API helper is same-origin...`、`local actions stay on the local review API and never call the PR API`）；真实 DSH 只读交互由 `TC-V391-10` 覆盖 |
| TC-V391-03 | P0 | 本地首开只拉状态、不自动开始、仅运行中轮询 | 挂载本地弹层并观察 `/codex-review/api` 请求；构造 `running` 与终态快照 | 首开仅 `reviewApi('state', {repoPath: effectiveRepoPath})`，不调用 `start`/`prApi('auto')`，不自动发起审查或模型调用；仅 `snapshot.status==='running'` 时 1500ms 轮询本地 `state`，终态/卸载停止并防止并发（`pollingRef`）；PR 路径原有 auto、1500ms、focus 探新、`discussions` 条件轮询保持原代码 | 自动化通过（`local mode only refreshes state on open and polls while running`）；真实 DSH 以只读夹具核对零写请求（待验收） |
| TC-V391-04 | P0 | 本地动作语义保留 | 静态审查本地按钮与动作；仅在只读夹具下查看按钮可见性（不点写操作） | 开始/重新审查/取消/刷新按钮与旧本地语义一致；`startReview` 本地先校验 repo/切换状态，读取 `reviewConfigApi` 与 `resolveModelSelection(sessionId)`，发送 `{ repoPath, engine, model, maxRounds, modelSelection（有值）, autoFix（config 有值时） }`；`awaiting_merge` 两步确认：先显示「并入 ${localTarget}」并 `setConfirmMerge(true)`，确认后才 `controlLocalReview('merge')` 发 `reviewApi('merge', { repoPath, confirmed:true })`，另有暂不合并 `skip`；`cancel` 仅本地 API | 自动化通过（`local actions stay on the local review API...`、`local mode hides PR-only cards and actions`）；真实 DSH 不点击保存/开始/合并/修复，待 `TC-V391-10` 只读确认按钮结构 |
| TC-V391-05 | P0 | 仓库路径切换、会话隔离与过期响应防护 | 构造会话 A/B、已保存失效路径、切换仓库时旧请求延迟返回 | 默认 `defaultRepoInput(readStoredRepo(propSessionId), localSessionCwd)` 与 `normalizeRepoOverride(...)`；仓库路径输入 `aria-label="仓库路径"`、`data-codex-review-local-repo` 与「切换」按钮保留；存储 key 按 `repoStorageKey(sessionId)` 隔离；`getRepoContext()` 校验 session/path/selection/alive，`stateRequestRef` + `isCurrentRequest` 丢弃过期响应；失效 stored path 回退本地工作区并给出可读提示；切仓库后旧 snapshot 不覆盖新仓库 | 自动化通过（`local repository switching keeps per-session path isolation and stale-response guards`、`session-cwd.test.mjs`）；真实 DSH 会话切换待 `TC-V391-10/11` |
| TC-V391-06 | P0 | 本地 snapshot 派生轮次/修复记录与空值安全 | 用 `null`、无 `reviewRounds/fixRounds` 的本地旧快照、含 `round/findings/summary/updatedAt/startHead`、含 `commits` 的快照实跑派生表达式 | `derivedRounds` 仅在本地、无 `reviewRounds` 且 `round>0` 时生成一条 `{round:Number(snapshot.round)-1,findings,summary,at:updatedAt,headSha:startHead||commit}`，`snapshot=null` 返回 `[]`，PR 模式不派生；`derivedFixRounds` 从 `commits` 映射 `{round,status,pushed,commitSha,message}`，`snapshot=null` 返回 `[]`、`pushed` 非 true 时状态为 `done/pushed:false`、PR 模式不派生；不抛异常，避免本地已完成后仍显示「0 轮审查 · 0 轮修复」；日志继续支持旧格式 `logs[]` 回退 | 自动化通过（`local snapshots derive readable review/fix rounds without throwing on null`、`local dock shares tabs, status banner, repo display and model settings`）；真实 DSH 空态/旧快照待 `TC-V391-10` |
| TC-V391-07 | P0 | PR-only 能力本地不外泄且 PR 路径不回归 | 本地模式下检查 DOM 与代码路径；PR 模式下检查原有按钮/轮询/讨论修复 | 本地 `isLocal ? null : discussionsBlock/conflictBarSection/updateBranchModal/resolveConflictModal`，本地按钮区不含 `fix-blocking|fix-all-advisories|update-branch|resolve-conflict|retry-push|pause`；PR 模式保留 `prApi('state', prUrl)`、`prApi('auto', prUrl...)`、`prApi('start', prUrl...)`、1500ms、focus 探新、`discussions` 条件轮询与 PR 专属操作；`createPrDock(ctx, DockPanel)` 仍传 `{ prUrl }` 挂载 | 自动化通过（`local mode hides PR-only cards and actions`、`dock-panel.test.mjs` 原 PR 断言）；真实 DSH PR 右栏回归待 `TC-V391-11` |
| TC-V391-08 | P0 | 嵌入布局与样式边界 | 真实/静态核对 `embedded:true` 的本地 Dock 根节点与对话弹层 | 本地嵌入时 `data-codex-review-embedded=true`、背景 `transparent`（复用 `DOCK_C` 其余布局），不再绘制第二层 backdrop/固定定位；对话弹层保留 560×820 右侧固定卡片与内部 flex 滚动；不出现双滚动条、横向溢出或 tab 被遮挡；`embedded` 非本地（若调用）仍按原逻辑 | 自动化通过（`local embedded dock fits the conversation dialog without a second backdrop`）；真实 DSH 尺寸/滚动与视觉待 `TC-V391-10` |
| TC-V391-09 | P0 | 自动化门禁：全量 `npm test` 与新增测试入链 | 在 `codex-review/` 执行 `npm test`；检查 `package.json` scripts 与测试输出 | `npm test` 退出码 0；`test/local-review-window.test.mjs` 在 scripts 链中且输出 `LOCAL_REVIEW_WINDOW_TESTS_PASSED`；`test/dock-panel.test.mjs` 的 TDZ 静态门禁、`pendingFix` 空值门禁与 `session-cwd` 用例通过；新增测试不替代真实 DSH 冒烟 | dev-coder 报告 `npm test` 退出码 0（`LOCAL_REVIEW_WINDOW_TESTS_PASSED`）；QA 需在文档/原型同步后复跑确认 |
| TC-V391-10 | P0 | 真实 DSH 普通对话本地弹层渲染与只读交互（强制门禁） | 同步工作区 `client.js` 到桌面/隔离 profile 并 SHA-256 比对；真实 Chrome/CDP 打开实际 GUI 或隔离 DSH（优先 `http://127.0.0.1:62915`），打开普通对话点击顶部「代码审查」；捕获 `Runtime.exceptionThrown`/`consoleAPICalled`/`pageerror`；同会话只读操作：切「轮次与日志」Tab、切回「代码审查」、倒序/正序（若有）、展开/收起模型设置、查看仓库路径行（不要点击保存/开始/重新审查/终止/合并/修复/继续修复） | `data-codex-review-dialog=conversation` 可见且内部为共享 Dock 形态（Tab、状态/步骤、轮次/问题/日志区或明确空态、仓库路径输入+切换、本地标准按钮结构）；无 PR 讨论修复卡片/PR-only 按钮/PR 模式切换/PR 链接输入；面板不被静默移除；`consoleErrors` 与未捕获异常计数 0，无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`、`Cannot read properties of null/undefined`；全程不触发真实模型或写入；留存截图与控制台 JSON 并记录到 `docs/TEST_REPORT.md` 新章节 | 待验收（QA 执行后更新；旧 §70 的通过记录不适用于 v3.9.1） |
| TC-V391-11 | P0 | 真实 DSH PR 详情右栏 DockPanel 回归与双入口共存 | 同一 DSH 实例进入「代码审查」页打开 PR 详情（可只用只读夹具），确认右栏 `[data-codex-review-panel]` 挂载；同会话切 Tab/倒序正序/展开模型设置/查看日志；与本地对话弹层并存或切换 | PR 右栏 Dock 仍正常挂载可见，`createPrDock` 按需挂载/卸载展示但后台任务继续；按钮、时间线/问题/空态与模型设置正常；本地弹层与 PR 右栏互不串状态/不互相卸载；全程控制台零异常，无 TDZ/slot 崩溃；留存截图与 JSON；不点击真实写操作 | 待验收（QA 执行后更新；历史 §70/`smoke-stale-advisory.mjs` 仅作 PR 旧路径参考） |
| TC-V391-12 | P1 | 文档、原型与用例同步可追溯 | 核对 `docs/PRD.md`、`docs/TEST_CASES.md`、原型与 `docs/TEST_REPORT.md` 对 v3.9.1 的描述 | PRD §5.12/FR-26/验收项 48–49 已更新旧 Panel 描述与历史冲突；TEST_CASES 第 48/49/50 节和 §27 历史说明一致；原型体现本地对话共享 Dock 形态；测试报告新章节含实际证据与未覆盖项，未把未执行的真实 DSH 冒烟写成通过 | 文档任务（本项）同步中/完成；原型由 `dev-ui` 同步；报告由 QA 写；以最终文件核对为准 |
