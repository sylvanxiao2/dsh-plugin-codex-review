# 代码审查插件测试用例集

> 对应需求：[PRD v3.6.7](./PRD.md) ｜ 被测版本：`dsh-plugin-codex-review` 1.0.0（v3.5.1 已实现基线：PR 详情页内嵌双 Tab 面板、检查失败自动修复、默认只读、审查台账与可读日志、轮次用尽后同一任务继续修复、真实 DSH 运行时渲染稳定性修复；**v3.6.0「非阻塞建议手动定向修复」已实现，第 18 节按用例给出自动化与实机覆盖情况；v3.6.1「推送失败后重新推送并续跑复审」已实现，第 19 节给出用例与覆盖情况；v3.6.2「本地审查仓库解析与空态刷新修复」已实现，覆盖情况见第 21 节；另含工作副本被占用（EBUSY）回退修复（报告 §21）；v3.6.3「待修复状态继续修复」已实现，第 20 节给出用例与覆盖情况；v3.6.4「检查修复大日志经 stdin 传递修复」已实现，第 22 节给出用例与覆盖情况；v3.6.5「真实 DSH 会话目录解析修复」已实现，第 23 节给出用例与覆盖情况；v3.6.6「检查失败证据不足继续检查并尝试修复」已实现，第 24 节给出用例与覆盖情况；v3.6.7「审查面板默认显示当前会话工作区目录」已实现，第 25 节给出用例与覆盖情况；未覆盖项不代表已执行或已通过**）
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
| TC-PROTO-14 | P0 | 模型设置可见、保存并应用 | 打开原型面板；在「审查模型」区域切换引擎为 DSH、填写 Codex 模型与 DSH provider/model；点击保存后开始审查 | 显示“审查模型设置已保存，下次审查即生效”；状态使用保存的 `dsh` 引擎和 `cfg-provider/cfg-model`，证明配置优先于场景默认模型 | prototype.test |
| TC-PROTO-15 | P1 | 内置 PR 卡片审查动作可见 | 切换“代码审查页 · 内置 PR 卡片审查动作”场景 | 内置 PR 列表显示 4 个 PR，每项含状态、编号、标题和“Codex 审查”按钮；右侧抽屉不含评审列表，文案说明“切换 PR 只影响当前审查目标” | prototype.test |

## 9. 真实环境验收（E2E）

| 编号 | 优先级 | 标题 | 步骤 | 期望结果 / 证据 |
| --- | --- | --- | --- | --- |
| TC-E2E-01 | P0 | 插件在真实 DSH 中加载 | 打开 DSH GUI；观察顶部入口与浮层；触发非 Git 提示/切换仓库 | 入口与浮层可见；中文文案为“代码审查”；非 Git 提示只在面板显示、普通对话无 `codex-review · [代码审查] ...`；无控制台阻塞错误；截图留存 |
| TC-E2E-02 | P0 | 真实 Codex CLI 自动审查/修复/复审 | 临时仓库特性分支引入缺陷；真实 Codex 引擎运行（可用 GUI 或直接服务） | 真实模型返回结构化 findings；自动修复并提交；复审通过进入 awaiting_merge；证据记录引擎、模型、提交、耗时 |
| TC-E2E-03 | P0 | 无 Codex 真实 DSH 模型回退 | 临时将插件 engine 设为 dsh（或测试注入无 Codex 的 auto），在真实 DSH 会话启动审查 | 使用当前会话 provider/model；审查→修复→提交→复审通过；GUI 详情显示 DSH 引擎；恢复默认 auto 并重载 |
| TC-E2E-04 | P1 | 真实 GUI 确认合并/暂不合并 | 对真实 awaiting_merge 任务在面板二次确认或暂不合并 | 第一次点击只进入确认态；确认后主分支含合并提交；暂不合并后不提供合并按钮；证据记录提交图 |
| TC-E2E-05 | P1 | 兼容性静态检查 | 在 Linux/macOS 环境或代码审查中核对 `/bin/sh`、`which`、路径分隔符、SIGTERM 分支 | 代码分支完整；本次 Windows 实测通过；其他平台标注“未实机执行” |
| TC-E2E-06 | P0 | 真实 DSH 代码审查页内嵌面板渲染（v3.5.1 新增） | 在真实/隔离 DSH 打开代码审查页，选择存在审查记录的 PR（如 `strategy #57`）进入 PR 详情；打开 DevTools/捕获 `console.error` 与页面异常；观察内嵌审查面板；再点击「正序/倒序」「审查日志」「模型设置」 | 控制台无 `Cannot access 'blockStyle' before initialization`、无 `slot entry crashed in 'shell.overlay'` 等错误；面板实际挂载并显示 PR、轮次时间线、问题编号/状态与底部按钮；排序切换、日志 Tab、模型设置可正常交互；截图与日志留存。自动化防回归：`test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)`（收集 `CodexReviewDockPanel` 顶层 `const`，断言无任何声明前读取） |

## 10. 需求追踪矩阵

| 需求 | 覆盖用例 |
| --- | --- |
| FR-01 入口与面板 | TC-INT-09/10/12、TC-PROTO-01~12、TC-E2E-01、TC-E2E-06、TC-RENDER-01~03 |
| FR-02 仓库与路径 | TC-GIT-16/17、TC-PROTO-02、TC-RAPI-02/03、TC-E2E-01 |
| FR-03 引擎与模型 | TC-ENG-01~16、TC-PROTO-07/13/14、TC-E2E-02/03、TC-CFG-01~05 |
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

> 自动化：`codex-review/test/review-config.test.mjs`（6 个场景，全部通过）。验证两处面板都能显示并保存审查模型，且保存只影响后续审查，不改写当前会话模型。

| 编号 | 优先级 | 标题 | 步骤 / 输入 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-CFG-01 | P0 | 默认配置可见 | 调用 `service.getReviewConfig()` | 返回 `engine:'auto'`、`model:''`、`reviewModelSelection` 为空对象；不返回密钥或内部字段 | `exposes explicit default review config` |
| TC-CFG-02 | P0 | 校验并持久化模型设置 | `updateReviewConfig({engine:'dsh',model:'',reviewModelSelection:{provider:'p',model:'m',reasoningEffort:'high'}}, io)`；再传非法 engine/超长字段 | 合法值经 `configEditor.edit(entry, updater)` 持久化且内存同步；非法 engine 报“审查引擎无效”；超长 model/provider 被拒绝 | `validates and persists model settings` |
| TC-CFG-03 | P0 | 两个 Host API 支持 config action | 分别对 `/codex-review/api` 与 `/codex-review/pr-api` POST `config` | 都返回 `ok:true` 与保存后的配置；非法字段返回 400；不创建审查任务 | `config action works through both review APIs` |
| TC-CFG-04 | P0 | 配置模型覆盖临时选择 | 配置 `reviewModelSelection:{provider:'cfg',model:'cfg-model'}`；请求另带 `modelSelection:{provider:'chat',model:'chat-model'}` 发起审查 | 实际 DSH 审查请求使用 `cfg/cfg-model`；未配置时才使用请求中的 `chat/chat-model` | `configured review model overrides transient selection` |
| TC-CFG-05 | P0 | 两处面板都有可见设置 | 静态检查 `client.js` | 本地浮层与 PR 抽屉都渲染 `ModelSettings`，包含引擎下拉、Codex 模型输入、DSH provider/model/reasoningEffort 输入、保存按钮与“下次审查生效”提示；两处 `start/auto` 请求都携带保存的 engine/model | `client exposes model settings in both panels` |
| TC-CFG-06 | P0 | PR 抽屉正确解析会话 ID | 静态检查 `client.js` 的 PR overlay | 从 `uiSession.current` 快照的 `binding.props.sessionId` 读取 SessionId，并以此调用 `loadReviewModelOptions`；不再把 renderer `key` 当作 SessionId | `PR drawer resolves session id from uiSession props` |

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
| TC-RENDER-01 | P0 | 每次 `npm test` 自动执行 | 顶层常量先声明后使用（静态 TDZ 防回归） | 在 `codex-review/` 执行 `node test/dock-panel.test.mjs` | `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 通过：组件体内 71 个顶层 `const` 均不存在声明前的读取；`npm test` 退出码 0 | `test/dock-panel.test.mjs` 最后一项用例；本用例与 `npm test` 绑定，无需手工触发 |
| TC-RENDER-02 | P0 | 每次测试必跑（完整回归 / 任意 `client.js` 改动 / DSH 升级 / 发布前） | 真实 DSH 中审查面板实际挂载，无运行时异常 | 启动真实或隔离 DSH 并加载当前插件；用真实浏览器（桌面 Chrome/Electron 或经 CDP 的无头 Chrome）打开「代码审查」页 → 选择一个存在审查记录的 PR（如 `strategy #57`）进入 PR 详情；保持 DevTools Console 或 CDP `Runtime.exceptionThrown` / `Runtime.consoleAPICalled` 监听，等待面板渲染 | 1) 面板真实出现在 PR 详情原生右栏，显示当前 PR、状态徽标、轮次时间线/问题编号/汇总或明确的空态；2) 控制台**零** `console.error`/未捕获异常，尤其无 `Cannot access '...' before initialization`、`slot entry crashed in 'shell.overlay'`；3) 面板不是被静默移除、不是仅显示 loading；4) 留存控制台无异常截图与面板截图。任一条不满足即本次测试失败 | 实机/隔离 DSH + 无头 Chrome CDP 复验记录见 `docs/TEST_REPORT.md` §10.3；对应 `TC-E2E-06`。事故前此步骤缺失，事故后为强制门禁 |
| TC-RENDER-03 | P0 | 每次测试必跑（同 TC-RENDER-02 同一次会话内完成） | 面板基础交互无异常 | 在 TC-RENDER-02 已打开的面板中依次：点击「正序」/「倒序」；点击「审查日志」Tab；切回「代码审查」Tab；点击「模型设置」展开（不要点击保存/重新审查/继续修复等会触发真实模型或写操作的动作） | 排序切换后卡片 DOM 顺序按预期变化（倒序最新在前、正序最早在前）；日志 Tab 正常显示结构化日志或旧格式回退，无异常；模型设置表单正常展开；全程控制台仍无新增 `console.error` / 未捕获异常；面板保持可见 | 同上；本轮实机已执行排序、日志 Tab、模型设置展开，证据见 `docs/TEST_REPORT.md` §10.3 |

**执行与留证要求**：

1. **固定顺序**：先跑 `npm test`（含 TC-RENDER-01），再跑 TC-RENDER-02/03 的真实 DSH 冒烟；两者都通过才能报告“测试通过”。
2. **环境**：优先使用真实 DSH 桌面窗口；无人值守时可用隔离 DSH 实例 + 无头 Chrome/CDP（不得改动用户真实 profile/PR 数据）。打开页面后先清空/记录起始时间，便于只统计本次渲染产生的错误。
3. **失败处理**：若真实 DSH 冒烟失败，不得以单测/原型测试通过为由放行；保留控制台原始错误、堆栈、截图，修复后同时补一条能复现该异常的回归测试（静态或运行时），再重跑全部门禁。
4. **变更范围不豁免**：即使本次只改服务端、文档或样式，也必须在完整测试时跑 TC-RENDER-02/03；这是对“以后每一次测试都测这一块”的落地口径。

## 18. 非阻塞建议手动定向修复（ADV，v3.6.0 新增；已实现，覆盖情况见下表）

> 对应需求：[PRD v3.6.0](./PRD.md) FR-15、§7.4、§8.5、§10 验收项 19–23。**状态说明：功能已实现，下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 全绿；`test/pr-advisory-fix.test.mjs` 覆盖成功闭环、复审仍存在、测试失败与入口校验 4 个场景；`test/pr-api.test.mjs` 新增 7b 场景；真实 DSH 隔离冒烟验证 clean 状态按钮、确认弹层打开/取消、日志/模型设置/排序与控制台零异常（详见 [TEST_REPORT.md §19](./TEST_REPORT.md)）。未在真实 PR 点击确认修复或调用真实模型/推送。通用前置条件、独立临时仓库与清理要求沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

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
| TC-ADV-11 | P0 | 推送失败保留本地提交且不标已解决 | `clean` 任务含 `advisory` #1；模型有效修改、测试通过、本地 commit 成功；令 push 失败（pre-push hook 拒绝或远端不可写）；检查隔离工作区 HEAD、远端 PR 分支、快照、评论与 UI；恢复推送后重试 | 本地提交保留在隔离工作区且等于 `lastFixSha`；PR 源分支远端 head 不变；#1 仍为 `advisory`，不得为 `unresolved`/`pending_review`/`resolved`；任务回 `clean`；修复记录 `status:'push_failed'`、`pushed:false`、`pushError`、保留 `commitSha`；问题台账记录 `lastFixSha` 与 `reason:'manual_push_failed'`；评论与 UI 显示本地提交 sha、「尚未复审」「推送失败」；可再次修复，不阻塞合并 | 未自动化：推送失败保留本地提交/lastFixSha/手动推送失败原因与重试尚无专项测试。 |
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

> 对应需求：[PRD v3.6.1](./PRD.md) FR-16、§5.6、§7.5、§8.6、§10 验收项 24–28。**状态说明：功能已实现，下表末列逐条标注自动化/实机执行情况；未自动化或仅部分覆盖的用例不代表已通过。** 实际执行：`npm test` 退出码 0（含 `test/pr-retry-push.test.mjs` 4 个场景、`test/pr-api.test.mjs` 7c、`test/dock-panel.test.mjs` 与原型测试）；真实隔离 DSH 冒烟使用只读夹具快照并仅 mock `/codex-review/pr-api` 的 `state / retry-push`，验证 push_failed → 重新推送中 → 复审通过、排序、日志、模型设置与控制台零异常（详见 [TEST_REPORT.md §20](./TEST_REPORT.md)）。未在真实 PR 上触发真实模型或真实远端推送。通用前置条件、独立临时仓库与清理要求沿用第 1 节；涉及真实 DSH 的用例还必须遵守第 17 节强制渲染冒烟门禁。

| 编号 | 优先级 | 标题 | 前置条件 / 步骤 | 期望结果 | 自动化映射 |
| --- | --- | --- | --- | --- | --- |
| TC-RP-01 | P0 | 入口条件与按钮/徽标契约 | 构造 PR 任务：A 为 `push_failed` 且存在带本地 `commitSha` 的自动修复记录；B 为重新推送运行中（`running`、`phase:'pushing'`、`retryingPush:true`）；C 为 `clean`；D 为只读或其它终态、无本地提交记录。分别渲染面板并检查底部按钮、顶部徽标与修复卡 | A：底部主按钮为全宽「重新推送」，次按钮「重新审查」「刷新状态」；修复卡显示「推送失败」、失败原因、本地 sha、已保留本地提交与下一步提示；B：徽标「重新推送中」，底部为「暂停审查」「终止审查」「刷新状态」，不显示「重新推送」；C/D：不显示「重新推送」；请求处理中按钮禁用并显示「正在重新推送…」 | 已自动化（静态/原型）：`test/dock-panel.test.mjs` 的 `dock offers retry push for push_failed snapshots with a preserved local fix commit` 与原型场景 `push_failed / retry-push / retry-failed`；真实 DSH 夹具冒烟验证 A/B/C 三态渲染。 |
| TC-RP-02 | P0 | `retry-push` API 分发、白名单与错误映射 | 启动真实本地 HTTP 路由与模拟服务；POST 合法 `{action:'retry-push', url}`；分别提交缺 `url`、未知 action、任务不存在、任务非 `push_failed`、任务运行中/评论发布中；检查 `pr-api.js` 白名单与错误映射 | 合法请求返回 200、`{ok:true, state:snapshot}`，快照 `status:'running'`、`phase:'pushing'`、`retryingPush:true`；错误体 `{ok:false,error:{code,message}}`；参数问题 400；不存在 404；状态不满足/并发/发布中 409 且 `message` 用户可读；`retry-push` 在白名单；拒绝路径无副作用 | 已自动化（核心）：`test/pr-api.test.mjs` 7c 覆盖合法分发、`retryingPush` 与 409 映射；`test/pr-retry-push.test.mjs` 场景 1 覆盖并发重复请求拒绝、场景 4 覆盖非 `push_failed` 拒绝；缺 `url`、404 与评论发布中沿用通用路由测试/未单独断言。 |
| TC-RP-03 | P0 | 复用本地提交、不重跑模型/测试、普通推送成功并复审通过 | 自动修复首次推送失败（模拟远端不可写）留下本地提交；修复推送权限，保持远端分支不变；先调用 `autoStartPr` 检查不会丢弃本地提交；调用 `retryPushPr` 并等待终态；核对工作区/远端 head、修复记录、台账、轮次、模型调用次数与评论 | `autoStartPr` 返回原 `jobId` 与 `push_failed`，本地 `commitSha` 不变；`retryPushPr` 立即返回 `running/pushing/retryingPush:true`；终态 `clean`、`pushed:true`、`retryingPush:false`、同 `jobId`、`fixRounds` 仍 1 条且 `status:'pushed'`、`pushed:true`、`commitSha` 等于原本地提交（无变基）、`pushError` 清除；`job.pr.headSha`、`commits[0].sha`、`pushedFixCommits['1']` 均为该提交；远端 `fix/add` 指向该提交且包含修复；模型审查调用 2 次（原审 + 复审）、修复调用仍 1 次；`reviewRounds` 轮次 `[0,1]`，第 2 次基于新提交且通过；问题 `resolved`、`reason:null`；评论幂等更新为通过说明；`clean` 后再次 `retryPushPr` 被拒绝 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `unchanged remote: retry pushes the preserved commit and re-reviews it clean`。 |
| TC-RP-04 | P0 | 远端已有新提交：变基到远端最新后普通推送并复审 | 自动修复首次推送失败后，向模拟 PR 源分支推送一条不冲突的新提交（修改其它文件），修复推送权限；调用 `retryPushPr` 并等待终态；核对远端提交图、工作区、快照与复审 | 推送成功（普通 push，无 force）；远端新 head ≠ 原本地提交；新 head 的父提交为协作者新提交，远端提交内容保留、本地修复内容保留；`fixRounds[0].status:'pushed'`、`commitSha` 为新 head、`rebasedFromSha` 为原本地提交、`pushed:true`；`job.pr.headSha`、`commits[0].sha`、`pushedFixCommits['1']` 均为新 head；第 2 次复审 `headSha` 为新 head 且通过；问题 `resolved`；模型审查 2 次、修复仍 1 次；评论发布 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `remote advanced: fix is rebased onto the new head and re-reviewed clean`。 |
| TC-RP-05 | P0 | 变基冲突：中止变基、保留本地提交、远端不变、仍可重试 | 自动修复首次推送失败后，向模拟 PR 源分支推送修改同一文件同一区域的冲突提交；调用 `retryPushPr` 并等待终态；核对任务、修复记录、台账、工作区与远端；再次调用 `retryPushPr` | 任务回到 `push_failed`、`pushed:false`、`error` 含「冲突」、`message` 含「重新推送失败」；`job.pr.headSha` 仍为原审查 head（不声称冲突的远端 head）；`fixRounds` 仍 1 条且 `status:'push_failed'`、`pushed:false`、`commitSha` 仍为原本地提交、无 `rebasedFromSha`；工作区 HEAD 恢复为本地提交且内容完整、`git status --porcelain` 为空、无残留 rebase 状态文件（`rebase-merge / rebase-apply / REBASE_HEAD`）；远端分支仍为冲突提交内容，未被覆盖；不进入复审（审查调用仍 1 次、`reviewRounds` 仍 1 条）、问题保持 `unresolved (reason:'push_failed')`、不新增评论；再次重试仍安全失败、远端与本地提交不变 | 已自动化：`test/pr-retry-push.test.mjs` 场景 `conflict: aborts rebase, restores local commit, leaves remote untouched, stays retryable`。 |
| TC-RP-06 | P0 | 重新推送成功后复审仍有阻塞：按既有轮次规则继续自动修复或收口 | 自动修复首次推送失败（当前 `round=1`、`maxRounds=3`、仍有阻塞）；重新推送成功；令第 2 次审查仍报告阻塞；分别覆盖轮次未用尽（`autoFix:true`）与已达上限/自动修复关闭 | 复审基于新 head；仍有阻塞且未达上限时在同一 `jobId` 内继续下一轮自动修复（轮次号连续、问题编号保留）；达到上限进入 `max_rounds`，自动修复关闭进入 `issues_found`；不重复修复已推送提交，不新增任务或重置轮次；评论更新为对应终态 | 未自动化：新增测试只覆盖重新推送后复审直接通过（`clean`）；「复审仍有阻塞 → 继续下一轮 / 收口」路径沿用既有 `runPrJob` 循环，未由专门用例断言。 |
| TC-RP-07 | P0 | 台账恢复：推送成功仅恢复待复审，复审未再报告才标已解决 | 自动修复推送失败后检查台账（阻塞问题 `unresolved`、`reason:'push_failed'`）；重新推送成功瞬间（复审前）与复审完成后分别检查；另构造复审仍报告的场景 | 推送失败时问题 `unresolved`、`reason:'push_failed'`；重新推送成功写入 `pushed` 后 `completeFix` 将其恢复为 `pending_review`、清除推送失败原因，**不得直接标 `resolved`**；复审未再报告才转 `resolved`（`resolvedByRound` 为该轮）；复审仍报告则按既有规则回到未解决；`pushedFixRounds` 包含该轮、`pushedFixCommits[round]` 为实际提交 | 部分自动化：`review-ledger.js` 的 `completeFix` 对 `push_failed → pushed` 的恢复由 `test/review-ledger-service.test.mjs` 覆盖；`pr-retry-push` 场景 1/2 验证最终 `resolved` 与 `pushedFixCommits`；推送成功瞬间的 `pending_review` 与复审仍报告未由新测试直接断言。 |
| TC-RP-08 | P0 | 并发重复请求、只读与工作区缺失兜底 | 重新推送运行中再次调用 `retryPushPr`；对 `clean`、只读或无可恢复本地提交的任务调用；模拟隔离工作区被删除或 HEAD 不等于记录的 `commitSha` 后调用；评论发布中调用 | 运行中/发布中重复请求被拒绝（409 或明确错误）且无并发写入、无重复 commit/push；`clean`/只读/无可恢复记录被拒绝且状态不变；工作区缺失或 HEAD 不一致时按已审查 `headSha` 重新准备工作区并重跑该轮修复作为兜底后再推送，不把错误提交当作修复提交推送；只读任务不显示入口、不自动开始修复 | 部分自动化：`pr-retry-push` 场景 1 验证并发重试拒绝、`autoStartPr` 不覆盖本地提交；场景 4 验证 `clean` 拒绝；工作区缺失/HEAD 不一致兜底与评论发布中 409 未自动化。 |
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
