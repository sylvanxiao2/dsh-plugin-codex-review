# 代码审查插件 PRD

> 产品：DSH 代码审查（`dsh-plugin-codex-review`）
> 文档版本：v3.6.7（发布版 1.0.0；v3.5.1 已实现基线 + v3.6.0 非阻塞建议手动定向修复已实现 + v3.6.1 推送失败重新推送已实现 + v3.6.2 本地审查仓库解析修复已实现 + v3.6.3 待修复状态继续修复已实现 + v3.6.4 检查修复大日志经 stdin 传递修复已实现 + v3.6.5 真实 DSH 会话目录解析修复已实现 + v3.6.6 检查失败证据不足继续检查并尝试修复已实现 + v3.6.7 审查面板默认显示当前会话工作区目录已实现） ｜ 状态：v3.5.1 已实现基线（代码审查页 PR 自动识别与自动开始 + 手动入口保留 + 自动修复闭环 + 审查历史 + 内置 PR 卡片审查动作 + 完整 URL 去重 + 本地审查 Host API + PR 面板渲染隔离 + 审查模型可见可配 + Codex 额度耗尽自动回退 + 检查失败自动修复 + 暂停/续审/终止 + 面板主题自适应 + **PR 详情原生右栏内嵌双 Tab 面板；自动修复默认关闭、需显式开启；模型工具始终只读；发布包契约测试；轮次问题台账与可读日志；轮次用尽后同一任务追加预算继续修复；真实 DSH 运行时渲染稳定性修复**）；v3.6.0 **「非阻塞建议手动定向修复」已实现**（自动化回归与真实 DSH 渲染冒烟见 [测试报告 §19](./TEST_REPORT.md)）；v3.6.1 **「推送失败后重新推送并续跑复审」已实现**（自动化回归与真实 DSH 渲染冒烟见 [测试报告 §20](./TEST_REPORT.md)）；v3.6.2 **修复本地审查误用全局旧仓库路径**（按会话隔离仓库路径、失效路径回退会话目录、唯一嵌套仓库自动识别、拒绝远端链接、空态刷新不再误报读取失败；见 [测试报告 §23](./TEST_REPORT.md)）；v3.6.3 **「待修复状态继续修复」已实现**（`issues_found` 且自动修复开启、仍有待处理阻塞时，可直接沿用最新审查结论继续自动修复，不追加预算、不重新调用审查模型、不新建任务；见 [测试报告 §22](./TEST_REPORT.md)）；v3.6.4 **修复 Windows 下检查修复调用 Codex 时大日志导致 `spawn ENAMETOOLONG`**（所有 Codex 提示词统一经 stdin 传入，不再放入命令行参数；见 [测试报告 §24](./TEST_REPORT.md)）；v3.6.5 **修复真实 DSH 会话目录解析**（对话顶部代码审查从 DSH 标准 session hooks 解析当前会话 cwd，不再误用 Host `process.cwd()` 导致「当前目录不是 Git 仓库」误报；见 [测试报告 §25](./TEST_REPORT.md)）；v3.6.6 **修复检查失败「证据不足」直接停止修复**（从日志证据提取候选文件、未识别到文件时回退 PR diff，继续检查仓库并尝试最小修复；只有非代码故障直接阻断；见 [测试报告 §26](./TEST_REPORT.md)） ；v3.6.7 **审查面板默认显示当前会话工作区目录**（输入框可见默认目录，只有显式填写其他本地仓库才保存按会话覆盖；见 [测试报告 §30](./TEST_REPORT.md)） ｜ 更新日期：2026-12-21
> 关联材料：[测试用例集](./TEST_CASES.md) · [交互原型](./prototype.html) · [轮次与日志原型](./审查轮次与日志原型.html) · [测试报告](./TEST_REPORT.md)

**文档变更记录**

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
| G6 | 审查模型可见可配 | 本地浮层与 PR 详情内嵌审查面板都提供引擎、模型与自动修复轮次设置；可保存 Codex 模型、DSH provider/model/reasoningEffort；未配置时沿用当前会话模型 |
| G7 | 内置 PR 卡片审查动作与选中 PR 作用域 | 复用代码审查页自带 PR 列表；点击某个卡片上的「Codex 审查」只把该 PR 设为当前审查目标，切换不取消其他 PR 的已有后台任务 |
| G8 | 审查面板只在代码审查页显示 | PR 审查面板内嵌在 PR 详情原生右栏，并配合卡片动作/徽标；普通对话页不渲染 PR 面板，后台任务不中断 |
| G9 | 切 PR / 切平台后状态不串 | PR 身份取自 Forge 卡片 `ownerProps.url`（规范化）而非 DOM 嗅探；切 PR 时旧卡片卸载、新卡片登记，面板随会话重新载入，不再卡在旧 PR；旧浮窗默认不注册，仅保留回退开关 |

### 2.3 非目标（本期不做）

- 不接入 OpenAI 托管的 Codex Code Review 服务，不替代通用 PR 机器人；远程 PR 审查由插件自身驱动引擎完成。v1.4 起可发布审查说明评论，并可在用户开启自动修复时向 PR 源分支推送修复提交；仍不合并 PR。
- 不做非 Git 仓库审查、自动建分支、自动解决合并冲突。
- 不自动生成项目测试；`testCommand` 仅执行用户配置的已有命令。
- 不在未经用户确认时合并到目标分支；`commit` 范围只审查，不自动修复或合并。
- 不自动修复非阻塞建议，也不批量处理建议；仅在用户逐条确认后对选中的一条建议执行手动定向修复，不改变自动修复/只读配置的语义，不自动修复其他建议或阻塞问题。
- 不承诺对所有语言/框架给出无漏报的审查结论；结果仍需开发者判断。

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
- **轮次用尽后继续自动修复（v3.5，2026-12-21 已确认）**：当 PR 审查因 `max_rounds` 结束时，面板提供「继续修复（再给 N 轮）」主按钮。点击后在同一任务上追加修复预算（每次 +3 轮，单任务上限 10 轮），沿用当前已完成的审查结论与问题台账，保留问题编号、历史轮次卡片和日志，直接进入下一轮自动修复与复审，并重新发布 PR 审查说明。用户也可继续选择「重新审查」（新任务）或人工处理。详见 FR-14。
- **非阻塞建议手动定向修复（v3.6.0，2026-12-21 已实现）**：当 PR 审查最近一次结论为通过（`clean`）、无待处理阻塞问题、评论不在发布中、无运行中流程且 check-fix 无活跃写入时，用户可在面板中对任意报告过该问题的轮次里、当前仍为 `advisory` 的建议点击「修复此建议」（已尝试过手动修复且仍存在时为「再次修复」），经确认后只对该条建议执行定向修复、测试、提交、推送与自动复审。该功能不自动处理其他建议或阻塞问题，不自动合并 PR；失败、测试失败、推送失败或取消均不阻塞合并且可重试，只有新提交复审未再报告才标为已解决。详见 FR-15。
- **推送失败后重新推送并续跑复审（v3.6.1，2026-12-21 已实现）**：PR 自动修复已提交但推送失败（`status === 'push_failed'`，隔离工作区保留本地修复提交）时，面板底部主按钮变为「重新推送」。点击后复用本地提交、不重跑模型修复与测试；若远端分支仍停在记录的上次提交则直接普通推送，若远端已有新提交则先 `fetch` 再变基到远端最新后普通推送；成功后沿用当轮轮次续跑复审，复审通过则收口，仍有阻塞则按既有轮次上限继续自动修复。变基冲突时立即 `rebase --abort`，保留本地修复提交、不覆盖远端，任务回到 `push_failed` 并提示人工处理。不自动重试、不自动合并 PR。详见 FR-16。

### 4.2 P1（本期完善）

- 完整自动化测试、PRD、用例、可交互原型、测试报告。
- 大 diff 截断提示、日志行数限制、修复文件数量/大小上限。
- 合并前校验当前分支、已审查分支 HEAD 快照、工作区干净。

### 4.3 后续候选（不在本期承诺）

- PRD 中可选择范围/轮次的图形化高级选项；审查历史对比；通知中心；多人并发仓库锁；DSH 回退的多模型自动重试；审查规则自定义。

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
- 测试失败：作为 high 阻塞问题进入下一轮修复；达到轮次上限仍未解决 → `max_rounds`（可点击「继续修复」在同一任务追加预算，或人工处理/重新审查）。
- 推送当前分支失败：保留本地提交，状态 `push_failed`；PR 审查面板提供「重新推送」，成功后可继续当轮复审（v3.6.1，见 §5.6）。
- 用户取消：终止当前任务的子进程或中断模型流，状态 `cancelled`。
- 合并冲突/脏工作区/分支漂移：拒绝并尽量恢复合并前分支与状态；原 `awaiting_merge` 可重新处理。

### 5.4 代码审查页的 PR 审查（v1.2 引入；v3.1 增加检查失败自动修复；v3.3 主题自适应；当前实现为 PR 详情原生右栏内嵌面板，不再注册独立右侧栏 tab）

1. **自动识别，自动开始，手动兜底**：用户在 DSH 左侧打开「代码审查」页面并点开 PR 详情，插件把审查面板挂载到该详情原生右栏 `<aside>` 的末尾（原生合并 / 检查 / 评审卡片下方），默认显示「代码审查 / 审查日志」两个 Tab，随原生右栏高度弹性填充剩余空间。PR 身份取自当前 Forge 详情与内置卡片 `ownerProps.url`（规范化），切 PR / 切平台时随当前 PR 重新载入，不靠 DOM 嗅探当前 PR、也不卡在旧 PR。默认自动调用 `auto` 发起审查；取消勾选「自动审查」后仅展示状态，需点击「开始审查 / 重新审查」手动发起；偏好保存在浏览器 `localStorage`（默认开启）。无论开关状态如何，手动按钮始终可用；「审查历史」可回看此前 PR。旧浮窗默认不注册，仅保留回退开关（`localStorage.codex-review:legacyOverlay='1'`）。
2. **自动修复默认关闭，需显式开启**：内嵌面板中的「发现问题后自动修复」默认**不勾选**，Host 配置 `autoFix` / `prAutoFix` 默认均为 `false`。显式开启后，发现 `blocker/high` 阻塞问题才进入修复、提交、推送、复审闭环；关闭时只做只读审查，但仍发布审查说明。自动与手动入口使用同一开关值。模型发起的 `codex_review_pr_start` 工具始终只读，不提供 `autoFix` 参数，只支持可选的 `maxRounds`。本地审查（非 PR）的 `autoFix` 同样默认 `false`，模型发起的 `codex_review_start` 始终只读。
3. **隔离修复与防漂移**：PR 自动修复把源分支克隆到插件状态目录下的独立工作副本 `pr-<hash>/workspace`，不修改用户本地工作仓库。修改前校验远端源分支 head 与已审查的 `headSha` 一致；不一致（如 fork PR、分支刚更新）立即停止。每轮由同一引擎修复，校验有实际文件改动后提交，可选运行 `prTestCommand`，以普通 push（不使用 force）只向 PR 源分支推送修复提交，再以本地 `baseSha...HEAD` 复审。达到 `maxRounds` 仍有阻塞为 `max_rounds`，用户可在面板上对同一任务「继续修复」追加预算（见 FR-14）；修复无有效改动为 `blocked`；推送失败为 `push_failed` 并保留本地提交，用户可点击「重新推送」恢复并续跑当轮复审（v3.6.1，见 §5.6）。插件**不合并 PR**。非阻塞建议不自动修复；用户可按 FR-15 手动定向修复（v3.6.0 已实现）。
4. **审查说明评论**：无论手动/自动、只读/自动修复，任务结束（`clean / issues_found / max_rounds / push_failed / blocked`）都通过 Forge `submitReview(ref, { headSha, kind: 'review', event: 'comment', body, comments: [] })` 发布审查说明到评论区，绑定最终审查提交。Markdown 包含结论、实际引擎、修复轮次（已执行/上限/修复提交数）、分支、总结、逐轮修复记录、问题清单（级别、文件位置、问题、已修复/未解决/建议状态，复审新问题单列）及署名。评论结果 `published / failed / unknown / disabled`，发布失败不改变代码审查结论；发布期间快照 `commenting: true`，状态查询等待发布完成。`prComment: false` 时不发布，结果为 `disabled`。
5. **引擎、上下文与安全**：沿用 `engine=auto`，有 Codex CLI 用 Codex，否则用当前会话 DSH 模型。Codex 审查以只读沙箱、独立状态目录、stdin prompt 运行，PR 审查不允许 bypass；DSH 仅调用 `ctx.llm.stream`，不授予工具。PR 标题、描述、diff 视为不可信数据并用边界包裹；diff 超过 80,000 字符或描述超过 8,000 字符时截断并明确提示。PR 描述读取失败只记日志。模型/引擎/修复能力沿用本地审查的路径与文本替换安全校验。
6. **Host API**：浏览器通过同源、需认证的 `POST /codex-review/pr-api` 提交 `auto/start/state/cancel`、PR 链接、模型选择及自动修复参数（v3.6.0 已新增 `fix-advisory`，见 FR-15；v3.6.1 已新增 `retry-push`，见 FR-16）。模型选择由客户端从当前会话解析 `provider/model/reasoningEffort`，Host 校验结构、长度并转发；不携带密钥或任意端点。Host 通过 `ctx.forge.changeRequestFromUrl` / `latest` 解析变更请求并读取 `fetchChecks`、`diff`、`readDescription`；不执行本地 `git fetch`、不切换用户分支。
7. **幂等与恢复**：同一 PR 同一 head 运行中复用任务，已完成直接复用结果；同一 head 已取消/阻塞/中断不自动重试，需显式「重新审查」。head 变化时，即使上一任务是 `cancelled / blocked / interrupted`，`auto` 也会比较最新 head 并启动新任务；`paused / push_failed` 保持原状态（`push_failed` 需用户显式「重新推送」恢复，见 §5.6）。面板保持打开时每 12 秒节流探测新 head（窗口重新获得焦点也会探测）。自动修复推送后 head 变化时，复审基于该次修复的最终提交，不重复触发新任务。状态持久化到 `~/.dsh/codex-review/pr-<hash>/state.json`，重启后未完成任务标记为 `interrupted`；运行中可取消，取消会中断 Forge 读取、Codex 子进程、DSH 模型流或 Git 操作。
8. **PR 面板渲染隔离（v1.9，v3.0 沿用）**：内嵌面板与会话侧栏面板是两个独立组件；PR 面板必须自行持有审查历史 `historyOpen/historyItems/historyDetailId/historySnapshot/historyLoading/historyError` 等状态，不能引用侧栏组件内部的 state。面板外层设置渲染错误边界，组件异常时显示可读错误堆栈，避免被 DSH slot 静默 abdicate；错误只在代码审查页展示，不进入普通对话。
9. **面板内嵌与身份传递（当前实现）**：PR 面板通过 `shell.overlay` 插槽 + `ReactDOM.createPortal` 挂载到 Forge PR 详情原生右栏 `<aside>` 内的 `#codex-review-dock-host`，不是固定浮层，也不再注册独立右侧栏 tab；仅当代码审查 PR 详情存在时渲染，离开页面即卸载、后台任务不中断。卡片头部保留「用 Codex 审查」动作与状态徽标，卡片挂载时把其 `ownerProps.url` 登记为当前审查目标并写入 `prUiStore`（按 URL 分桶）。旧 `PrOverlay` 浮窗仅在 `localStorage.codex-review:legacyOverlay='1'` 时作为回退注册；默认只渲染内嵌形态。

### 5.5 非阻塞建议手动定向修复（v3.6.0 新增，已实现）

1. **可发起条件**：任务最近一次审查结论为通过（`status === 'clean'`，没有待处理阻塞问题）、审查说明发布不处于 pending（`prCommentPending === false`）、没有正在运行的流程，且检查修复（check-fix）没有活跃写入。
2. **选择建议**：面板中每个 `status === 'advisory'` 的非阻塞建议行都显示「修复此建议」；若该问题已尝试过手动修复且最新一轮复审仍报告它，则显示「再次修复」。按钮可见性与问题出现在第几轮无关，历史轮次中的同一问题也显示同一按钮；已解决或阻塞问题不显示按钮。
3. **确认**：点击按钮弹出「修复建议 #N」确认对话框，展示「仅修复这一条非阻塞建议：<标题>」、执行步骤与不合并/不改其他建议的说明。取消、Esc 或点击遮罩关闭对话框且不改变任何状态；只有点击「开始修复」/「再次修复」才发起请求。
4. **执行**：确认后调用 `fix-advisory`，仅针对选中 `issueId` 准备/重置隔离工作区 → 定向修复 → 运行已配置的测试命令 → 提交 → 推送 PR 源分支 → 基于新提交自动复审。同一任务同一时间只允许一个修复流程运行（包含自动修复、继续修复、手动修复与恢复），重复请求被拒绝且不产生并发写入；不新增独立任务，沿用原 `jobId`、问题编号、时间线、日志与轮次编号。
5. **结果**：推送成功后该建议进入 `pending_review`；下一轮复审未再报告才转为 `resolved`，仍报告则回到 `advisory` 并提示已尝试手动修复，可再次发起。失败、测试失败、推送失败或取消后问题保持/恢复 `advisory`、任务回到 `clean`，不阻塞合并且可重试；推送失败时保留本地提交并明确显示本地 sha、尚未复审与推送失败。若复审发现新的阻塞问题，按既有阻塞流程处理，不自动修复其他问题。详见 FR-15。

### 5.6 推送失败后重新推送并续跑复审（v3.6.1 新增，已实现）

1. **触发条件**：PR 自动修复任务以 `push_failed` 结束时（修复已提交到隔离工作区、远端源分支尚未更新），面板底部主按钮显示「重新推送」；「重新审查」「刷新状态」为次按钮。只有用户点击后才发起，插件不会自动重试。手动定向修复的推送失败按 FR-15 收口为 `clean`，不进入本流程。
2. **复用本地提交**：点击「重新推送」调用 `retry-push`，任务立即进入 `running / pushing`（徽标「重新推送中」）。服务端校验隔离工作区的 HEAD 仍等于该轮记录的本地提交 `commitSha` 后直接复用，不重跑模型修复、测试或重新提交；若工作区缺失或 HEAD 不一致，则按已审查的 `headSha` 重新准备工作区并重跑该轮修复作为兜底。
3. **普通推送与远端新提交**：先以普通 push（不使用 force）推送到 PR 源分支；若远端分支仍等于记录的上次 head，推送直接成功。若远端已有新提交导致非快进，则 `git fetch origin <branch>` 后把本地修复提交变基到远端最新（`git rebase FETCH_HEAD`），成功后再普通推送。
4. **变基冲突**：立即 `git rebase --abort`，本地修复提交恢复到变基前并保留；远端分支不被改写、不执行 push；任务回到 `push_failed`，日志与面板提示变基冲突及处理建议（人工处理或重新审查）。
5. **成功续跑复审**：推送成功后以实际推送的提交更新 `job.pr.headSha` 与修复记录（变基后 sha 可能变化），`pushedFixRounds/pushedFixCommits` 记入实际提交；随后直接进入当轮复审，不重复修复已推送提交、不新增任务或重置轮次编号。复审基于新 head 的 diff：无阻塞则按既有成功路径收口；仍有阻塞且自动修复开启、轮次未用尽则继续下一轮自动修复，否则进入既有 `max_rounds / issues_found` 等终态。PR 审查说明仍按既有链路幂等更新。
6. **取消与暂停**：重新推送运行中支持「暂停审查」「终止审查」；终止收敛为 `cancelled` 且不推送，暂停在安全边界生效。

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
- **提示词传输（v3.6.4）**：所有 Codex 调用的提示词（PR/本地审查、自动/手动修复、检查修复的分析与修复）一律经子进程 stdin 传入，不放入 argv；`runCodex` 未显式提供 `stdinPrompt` 时默认使用 `prompt`，命令行只保留可执行文件与沙箱/输出等参数，避免 Windows 约 32,767 字符的命令行上限导致 `spawn ENAMETOOLONG`，也避免大提示词泄露到进程列表。
- 面板内「审查模型」区域直接暴露引擎与模型设置：引擎可选 `auto/codex/dsh`；Codex 模型写入 `model`；DSH 模型写入 `reviewModelSelection`。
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
- 最大轮次 `maxRounds` 取 1–10，默认 3，只统计已推送的自动修复轮次（手动定向修复不占自动预算）；达到上限仍有阻塞 → `max_rounds`。自动修复开启时，手动修复建议后的复审发现新阻塞会停在 `issues_found`（待修复）并可直接「继续修复」，预算未用尽不追加。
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
| `model` | `""` | 仅 Codex 的 `-m` 参数；留空沿用本机 Codex 当前账号支持的默认模型，避免预设模型被 ChatGPT 账号拒绝 |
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
- 状态转移：首次报告 → 阻塞 `open` / 非阻塞 `advisory`；开始修复 → `fixing`；推送成功 → `pending_review`；本地提交但推送失败 → `unresolved`（`reason: push_failed`）；修复失败/取消/中断 → `open`；下一轮复审未再报告 → `resolved`；再次报告阻塞 → `still_open`（此前有修复）或 `open`；再次报告但级别变为非阻塞 → `advisory`；仍阻塞且继续修复 → `fixing`；轮次用尽仍报告 → `still_open`（`reason: max_rounds`）。以上为阻塞项/自动修复口径；非阻塞建议手动定向修复的失败、测试失败、推送失败、取消均保持或恢复 `advisory`（不转 `unresolved`），见 FR-15。
- 待修复/轮次用尽后的继续（v3.6.3）：自动修复开启且仍有待处理阻塞时，用户在 `issues_found`（待修复）或 `max_rounds` 点击「继续修复」→ 任务在同一 `jobId` 上回到 `running`，沿用最近一轮审查结论，不重复调用模型审查同一提交；`issues_found` 且已推送自动修复轮次未达 `maxRounds` 时不追加预算、不写预算事件，`max_rounds` 或预算已用尽时追加 3 轮（上限 10）。进入下一轮修复时，`open` / `still_open` 的阻塞问题按原编号重新进入 `fixing`，`advisory` 非阻塞建议不自动修复，保持原编号与「建议 · 非阻塞」状态随新提交复审更新。复审未再报告的问题按原规则转为 `resolved`；达到上限仍有阻塞时停在 `max_rounds`。详见 FR-14。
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
- 日志界面：工具栏提供 `关键事件`（默认） / `含技术输出` 分段控件与事件数；按「第 N 轮 · 代码审查」「第 N 轮 · 自动修复」「检查修复 · 第 N 轮」分组；事件行含级别图标、正文、时间、可选的详情与下一步提示；默认折叠单条技术详情，点击「技术详情」展开/收起（`aria-expanded`）；「含技术输出」展开全部并隐藏单事件按钮；空态为「暂无运行日志」；旧格式日志回退到「历史记录（旧格式）」分组。用户上翻查看历史时暂停自动跟随，并提供「回到最新 ↓」。

**PR 评论区同步（已确认提前至本期）**

- PR 审查说明改用与面板一致的台账口径：`问题与处理结果` 表（编号、级别、位置、问题、当前状态）+ `审查与修复记录` 逐轮列表（每轮审查结论、修复动作/提交/测试/推送结果、复审后哪些编号已解决或仍存在）+ 总结。
- 推送失败时评论标题与正文必须写明原因、本地提交 sha 与「尚未复审」；未解决/仍存在的问题不得写成已解决。保留现有 marker 幂等更新与「由 DSH 代码审查插件自动生成」署名。
- 面板、PR 评论、持久化快照三处问题状态与编号必须一致。

- **入口与显示条件**：自动修复开启（`autoFix === true`）、非只读（`readOnly !== true`），且满足以下任一条件时，底部显示继续修复按钮：①`status === 'max_rounds'` 且当前 `maxRounds < 10`，显示「继续修复（再给 N 轮）」，`N = min(3, 10 - maxRounds)`；②`status === 'issues_found'` 且台账仍有 `open/still_open` 的阻塞项：若已推送的自动修复轮次未达 `maxRounds`，显示「继续修复」；若预算已用尽且 `maxRounds < 10`，按 ① 追加预算。只读、自动修复关闭、`issues_found` 但无待修复阻塞、已到单任务上限或其它终态不显示该按钮。按钮在请求处理中显示「正在继续…」并禁用防重复点击；「重新审查」在显示继续按钮时降为次按钮，「刷新状态」保留。
- **预算口径与追加**：`maxRounds` 是自动修复预算，只统计 `fixRounds` 中 `mode !== 'manual_advisory' && pushed === true` 的轮次；手动定向修复不占用自动预算。`issues_found` 且预算未用尽时继续不追加预算、`maxRounds` 不变；预算用尽或 `max_rounds` 时每次在**同一任务**（`jobId` 不变）上追加 3 轮，`maxRounds = min(currentMax + 3, 10)`，即 3→6、6→9、9→10、10 不再追加；服务端每次按当前已持久化的 `maxRounds` 重新计算，不信任客户端传入的预算数值。单任务 `maxRounds` 硬上限 10 轮；新任务仍按配置默认上限（1–10，默认 3）启动。
- **沿用而非重审**：继续时复用已保存的最后一轮审查结论（`verdict/summary/findings`）和当前 `headSha`，不重复调用模型审查同一提交；若仍有阻塞问题，直接进入下一轮修复（轮次号 = 已审查轮次 + 1）→ 提交 → 推送 → 复审。若保存的最后一轮已无阻塞（例如并发状态下已通过），则直接收口。`issues_found` 的 `open`（新发现）与 `still_open`（复现）阻塞项均按原编号进入 `fixing`，非阻塞建议保持 `advisory` 不自动修复。
- **历史与编号保留**：问题台账 `issues[]`、编号 `nextIssueNo`、历史 `reviewRounds[] / fixRounds[] / logEvents[]` 全部保留；已解决/未解决问题状态连续，不重新编号、不新建时间线。修复轮次卡沿用第 N 轮编号继续递增；复审未再报告的问题按原口径标记为「已解决」并写明「第 N 轮复审未再报告」。
- **前置校验与拒绝**：继续前校验任务处于 `max_rounds` 或 `issues_found`、`autoFix === true`、`readOnly !== true`、`issues_found` 时仍有待处理阻塞项、需追加预算时 `maxRounds < 10`、PR 审查评论不在发布中，且 Forge 远端 PR 当前 `headSha` 必须等于 `job.pr.headSha`。不满足状态/开关时拒绝并说明原因；远端已有新提交时拒绝继续（HTTP 409，`error.code: 'conflict'`），任务状态、预算、评论状态与台账保持不变，提示用户「PR 已有新的提交，无法沿用当前审查结论继续修复；请点击「重新审查」审查最新提交。」。若在读取检查期间 head 再次变化，则回滚本次追加（如有）与评论状态并恢复进入继续流程前的终态（`max_rounds` 或 `issues_found`），记录 warning 事件「PR 已有新的提交，未继续自动修复」。
- **预算日志**：需要追加预算时写入关键日志「用户追加 N 轮修复预算：上限 X → Y」与结构化事件 `{source:'review', phase:'budget', level:'success', text:'追加 N 轮修复预算：上限 X → Y 轮', detail:'沿用第 D 轮审查结论，继续处理仍未解决的阻塞问题', next:'核对 PR 提交并进入下一轮修复'}`。`issues_found` 且预算未用尽时**不写预算事件、不改预算**，只记录「用户请求继续修复待处理阻塞问题（#…），沿用第 D 轮审查结论，不追加预算」，随后记录「继续修复：沿用第 D 轮审查结论，进入后续修复」及详情「修复预算上限仍为 M 轮」。`max_rounds` 终态日志的提醒事件文案为「已达到最大修复轮次（M 轮），仍有 K 个阻塞问题」，下一步提示「点击「继续修复」追加修复轮次（每次 +3，单任务上限 10 轮），或人工处理仍未解决的问题后重新审查」；到 10 轮时提示人工处理。`issues_found` 且自动修复开启时，日志下一步与消息提示可点击「继续修复」沿用本轮结论直接处理；未开启自动修复时仍提示未开启自动修复。
- **PR 评论区同步**：追加预算继续后，若 `prComment !== false`，审查说明重新发布并幂等更新为最新台账（最终状态、修复轮次与上限、逐轮审查/修复记录）。第一次 `max_rounds` 结束时已发布的评论保留；继续完成后更新为最终结论（如审查通过），不会产生重复评论。
- **持久化与恢复**：新 `maxRounds`、继续产生的修复/复审轮次与日志事件随任务状态持久化；进程中断后沿用现有 `interrupted → 继续审查` 恢复链路，不因追加预算跳过既有恢复校验。
- **原型与测试**：原型 `docs/审查轮次与日志原型.html` 的「轮次用尽仍存在」场景提供可点击的「继续修复（再给 3 轮）」，点击后切到「继续修复后通过」场景演示同一任务、预算事件、历史保留与最终通过；v3.6.3 新增「待修复（可继续）」与「待修复后继续通过」场景（`advisory_blocking` / `advisory_continued`）：第 3 轮复审发现新阻塞 #2，点击「继续修复」沿用第 3 轮结论直接进入第 3 轮自动修复，不追加预算，第 4 轮复审通过。`test/review-ledger-service.test.mjs` 的 continue / continue-pending / continue-readonly 场景、`test/pr-api.test.mjs` 的 continue 分发/409 测试与 `test/dock-panel.test.mjs` 的按钮契约/原型断言覆盖本需求。

**配置新增**：`maxLogEvents`（默认 300）、`maxTechnicalChars`（默认 6000）；与 `maxLogLines` 一并透传到 PR 审查与检查修复任务。

### FR-15 非阻塞建议手动定向修复（v3.6.0 增补，2026-12-21 已实现）

> 本 FR 定义新增需求与验收口径，**不表示功能已实现或测试已通过**。实现完成后须按 [TEST_CASES.md](./TEST_CASES.md) 第 18 节执行并留存证据。本功能只作用于 PR 审查任务中的非阻塞建议（台账 `status === 'advisory'`），不改变自动修复、继续修复、只读模式与合并门禁的既有语义。

**入口与按钮可见性**

- **可发起条件（须同时满足）**：任务最近一次审查结论为通过（`status === 'clean'`，没有待处理阻塞问题）；审查说明发布不处于 pending（`prCommentPending === false`）；没有正在运行的流程；检查修复（check-fix）没有活跃写入。任一条件不满足时不可发起：面板不显示按钮或将其禁用，API 返回 409。
- 面板中每个 `status === 'advisory'` 的非阻塞建议行都显示操作按钮：首次为「修复此建议」；该问题已尝试过手动修复且最新一轮复审仍报告它时为「再次修复」。按钮可见性只取决于该问题当前状态和任务是否可发起手动修复，与问题出现在第几轮无关；历史轮次里的同一问题也显示同一按钮（同一 `issueId` 与文案）。
- 同一问题在当前轮被再次报告时仍只显示一个操作按钮，不因重复报告叠加；已解决（`resolved`）或阻塞问题不显示按钮；任务正在自动修复、等待复审或审查说明发布中时，不显示按钮或禁用。请求处理中按钮禁用，防止重复点击。
- 任务回到 `clean` 后，可对仍为 `advisory` 的同一问题再次发起，也可对另一条 `advisory` 建议发起；已 `resolved` 的问题不显示按钮。

**确认对话框**

- 点击「修复此建议」/「再次修复」弹出确认对话框，不直接发起请求：
  - 标题：「修复建议 #N」（如「修复建议 #1」）。
  - 内容：正文「仅修复这一条非阻塞建议：<标题>」；步骤「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」；补充说明「不会自动合并 PR，也不会改动其他未选中的建议。」。
  - 按钮：「取消」「开始修复」；该问题为再次修复时确认按钮为「再次修复」。
- 点击「取消」、按 Esc 或点击遮罩关闭对话框，不发起请求、不改变任务/问题/评论/日志等任何状态；只有点击确认按钮后才调用 API。

**API 契约与错误映射**

- 新增同源认证的 `POST /codex-review/pr-api` action `fix-advisory`，请求体 `{action:'fix-advisory', url, issueId}`；`issueId` 为问题台账 id（如 `i1`，不是展示用序号）。成功返回 `{ok:true, state: snapshot}`，`state` 为更新后的任务快照。
- 错误沿用既有错误体 `{ok:false, error:{code, message}}`；缺少或非法参数（含未知 action）返回 400；任务或问题不存在返回 404 或 409 并给出说明；任务状态不满足入口条件返回 409；`message` 必须用户可读。需将 `fix-advisory` 加入 `pr-api.js` 的 action 白名单并补充对应错误映射，同时保持既有 action 行为不变。
- **并发**：同一任务同一时间只能有一个修复流程在运行，包含自动修复、继续修复、手动修复与恢复。重复的 `fix-advisory` 请求返回 409 或幂等拒绝，不产生并发写入、不重复修复、不新增任务。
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
- **推送失败**：保留隔离工作区中的本地提交；该问题仍为 `advisory`（不阻塞合并），记录 `lastFixSha`、`reason`（如 `manual_push_failed`），不标为已解决、不进入待复审；任务回到 `clean`；评论与 UI 显示本地提交 sha、尚未复审、推送失败。用户可再次修复。
- **用户取消 / 终止**：中止当前修复的子进程（模型/测试/Git 等），不推送，PR 分支不变；问题恢复 `advisory`，修复记录状态为 `cancelled`，任务回到 `clean`；不取消整个审查历史，问题编号、既有轮次与日志保留，可再次修复。
- **暂停 / 中断 / 恢复**：手动修复支持暂停及中断后的「继续修复」/恢复，保留台账与已成功推送的修复检查点。未推送（含已本地提交但尚未成功推送）时，恢复后重跑该轮定向修复；已成功推送时，恢复后直接进入基于该新提交的复审，不重复修复与推送。恢复后仍为手动定向修复，不切换成自动修复循环。

**PR 评论区同步**

- 手动修复开始、推送成功、复审完成以及失败/测试失败/推送失败/取消后，评论正文随之更新；已发布的评论也要按既有 marker 幂等更新，不重复新建。
- 评论必须区分「自动修复」与「手动修复（仅建议 #N）」：展示手动修复卡/行、提交 sha、测试结果、推送状态与复审结果；推送失败时写明本地提交 sha、尚未复审与失败原因；复审仍存在时写明仍报告且已尝试手动修复。
- 任务处于 `clean` 且仍有非阻塞建议时，评论写明未处理建议保持非阻塞，可人工处理或逐条手动修复；不得把未复审/推送失败/已取消的建议写成已解决。
- 评论更新失败不回滚代码流程（修复、提交、推送与复审按既定结果继续），记录 `commentStatus: 'failed'` 并保留错误原因。审查说明发布中（`prCommentPending === true`）不允许发起手动修复。

**数据模型与快照（完整契约见 §7.4）**

- 不新增独立 job，仍属同一任务；保留问题编号、时间线、日志与轮次编号。`issues[]` 新增 `lastFixMode`（`'auto' | 'manual_advisory'`）与 `manualFixAttempts`（手动修复尝试次数，或等价的 `manualFixRounds[]`）；状态仍为 `open / fixing / pending_review / unresolved / still_open / advisory / resolved`，不新增对外 `status`。推送失败时记录 `lastFixSha`、`reason`（如 `manual_push_failed`）。
- `fixRounds[]` 新增可选字段：`mode: 'manual_advisory'`、`targetIssueId`、`targetIssueNo`、`issueIds` / `issueNos`（只含选中的建议）、`status`（`running / pushed / fix_failed / push_failed / cancelled / failed` 等）、`error`、`pushError`、`pushed`。自动修复记录保持兼容，无 `mode` 视为 `auto`。
- 旧快照缺少新字段时默认 `lastFixMode: 'auto'`、`manualFixAttempts: 0`；旧 `finalizeLedger` 迁移不破坏。API 返回的 snapshot 中 `issues`、`rounds`/`reviewRounds`、`fixRounds`、`ledgerSummary`、`logEvents` 同步反映手动修复。

**日志与可读性**

- 沿用既有结构化 `logEvents[]` 的 key/technical 规则：主文案为中文可读短句，原始 git/模型输出只进入 `technical`，敏感信息脱敏；同一事件进行中创建、完成后原地更新。时间线与日志分组须区分自动修复与手动定向修复。
- 新增/复用日志事件示例：「用户手动请求修复非阻塞建议 #1」「开始定向修复非阻塞建议 #1」「模型没有产生可提交的改动」「测试命令未通过」「已提交手动修复 <sha>」「已推送手动修复 <sha> 到 PR 分支」「第 N 轮复审完成：建议 #1 已解决 / 建议 #1 仍存在」「建议 #1 仍存在，保持非阻塞建议」「手动修复已取消」；推送失败、测试失败、取消等失败路径均记录原因，原始输出仅在技术详情中。

**测试与验收（已实现并执行；自动化结果与未覆盖范围见 [测试报告 §19](./TEST_REPORT.md)）**

- 验收用例见 [TEST_CASES.md](./TEST_CASES.md) 第 18 节 `TC-ADV-01~20`，覆盖入口/确认、API 校验、并发与 head 过期、只修选中建议、成功与仍存在、测试/模型/提交/推送失败、取消、暂停/恢复、评论同步、日志/快照、旧快照兼容与真实 DSH 面板冒烟；自动化映射在实现后补充。
- 实现完成后必须满足：`npm test` 全绿（含 `test/dock-panel.test.mjs` 的 TDZ 静态门禁），并完成仓库 `AGENTS.md` 强制要求的真实 DSH 渲染冒烟（`TC-RENDER-01/02/03` 与 `TC-ADV-20`）；`npm test` 通过不能替代真实 DSH 冒烟。测试结论以测试报告中的实际执行证据为准。

### FR-16 推送失败后重新推送并续跑复审（v3.6.1 增补，2026-12-21 已实现）

> 本 FR 只作用于 PR 审查任务中的自动修复推送失败状态（`status === 'push_failed'`，存在带本地提交的自动修复记录）。不改变只读模式、自动修复开关、手动定向修复与合并门禁的既有语义；不自动重试、不自动合并 PR。

**入口与显示条件**

- 仅当快照 `status === 'push_failed'` 且存在一条自动修复记录（`mode` 为空或 `'auto'`）带有本地提交 `commitSha` 时，底部主按钮显示「重新推送」（全宽），次按钮为「重新审查」「刷新状态」。只读任务、其它终态、没有本地修复提交记录时不显示该入口。
- 请求处理中按钮禁用并显示「正在重新推送…」，防止重复点击。重新推送运行中（`status === 'running'` 且 `retryingPush === true`）顶部状态徽标显示「重新推送中」，底部按钮切为「暂停审查」「终止审查」「刷新状态」；修复轮次卡片状态为「重新推送中」并展示当前阶段与提示。
- 推送失败时修复轮次卡片显示失败原因（`pushError` 原始摘要）、本地提交 sha、「已保留本地提交」及下一步提示「点击「重新推送」重试；本地提交会保留。若远端已有新提交，会先变基到远端最新再普通推送；变基冲突不会覆盖远端。」

**API 契约与错误映射**

- `POST /codex-review/pr-api` 新增 action `retry-push`，请求体 `{action:'retry-push', url}`；成功返回 `{ok:true, state: snapshot}`，`state` 为已进入 `running / pushing / retryingPush: true` 的任务快照。
- 错误沿用 `{ok:false, error:{code, message}}`：缺少 `url`、未知 action 返回 400；任务不存在返回 404；任务不是 `push_failed`、没有可恢复的本地修复提交、评论发布中或任务已有运行中流程返回 409；变基冲突在任务内收敛为 `push_failed` 并给出可读失败原因（不产生未捕获异常）；`message` 必须用户可读。`retry-push` 加入 `pr-api.js` 白名单并映射错误码，既有 action 行为不变。

**执行流程与成功口径**

1. 校验任务状态为 `push_failed`、无运行中流程、评论不在发布中，并定位 `status === 'push_failed'` 且 `pushed !== true` 的自动修复记录（含 `commitSha`）。校验失败抛 409，任务状态、修复记录、台账、评论与 PR 分支保持不变。
2. 通过校验后立即把任务置为 `running`、`phase = 'pushing'`、`retryingPush = true`、清空 `error`，写入关键日志「用户请求重新推送第 N 轮修复提交 <sha>」，API 立即返回快照；后续推送与复审在后台继续（与 `start / continue` 相同的轮询模型）。
3. **准备隔离工作区（不操作用户本地仓库）**：若隔离工作区已存在且 HEAD 等于记录的 `commitSha`，直接复用该本地提交，不重跑模型修复与测试；若工作区缺失或 HEAD 不一致，则按 `job.pr.headSha` 重新检出工作区并重跑该轮修复（模型修复 → 测试 → 提交）作为兜底，再继续推送。
4. **普通 push（不使用 force）** 推送到 PR 源分支（`refs/heads/<branch>`）。若远端仍等于记录的上次 head，推送直接成功；若远端已有新提交（非快进），执行 `git fetch origin <branch>` 并将本地修复提交 `git rebase FETCH_HEAD` 到远端最新后再次普通 push。
5. **变基冲突**：立即 `git rebase --abort`，确认本地修复提交恢复到变基前并保留；远端分支不变；任务回到 `push_failed`，记录失败原因（提示变基冲突，需人工处理或重新审查），修复记录保持 `push_failed` 且 `pushed: false`，问题台账仍为未解决（`reason: 'push_failed'`），不进入复审。用户仍可再次点击「重新推送」或改选「重新审查」。
6. **推送成功**：以实际推送后的 HEAD（变基后 sha 可能变化）更新 `job.pr.headSha` 与 `fixRecord.commitSha`；`fixRecord.status = 'pushed'`、`pushed = true`、清除 `pushError`、`retryingPush = false`；`pushedFixRounds / pushedFixCommits` 记录该轮与实际提交；台账 `completeFix` 对 `push_failed → pushed` 把此前记为 `unresolved (reason: push_failed)` 的阻塞问题恢复为 `pending_review`；写入「已重新推送修复提交 <sha>」「重新推送成功，进入第 N 轮复审」等日志。**成功推送本身不把问题标为已解决**，仍以复审结果为准。
7. **续跑当轮复审**：不新增 `jobId`，不重置轮次编号与台账；沿用该次修复对应的轮次，直接进入下一轮审查（`phase = 'reviewing'`），基于新 head 的 `base...HEAD` diff 调用同一审查引擎并记录 `reviewRounds`。复审无阻塞时按既有成功路径收口（`clean`，存在修复提交时按既有 `awaiting_merge` 口径）；仍有阻塞且自动修复开启、轮次未用尽时继续下一轮自动修复；否则按既有规则进入 `max_rounds / issues_found`。PR 审查说明评论按既有链路幂等更新。
8. **暂停 / 终止**：重新推送运行中支持暂停与终止；终止收敛为 `cancelled` 且不推送；暂停在安全边界生效。进程中断后沿用既有 `interrupted` 恢复链路，已推送的检查点不重复推送。

**数据模型与快照（完整契约见 §7.5）**

- 任务级新增运行期字段 `retryingPush`（布尔，重新推送进行中为 `true`，结束后清除）与 `pushError`（最近一次推送失败原因）；修复记录 `fixRounds[]` 保留 `commitSha`、`status: 'push_failed'`、`pushError`、`pushed: false`，重试成功后更新为 `status: 'pushed'`、`pushed: true`、`commitSha` 为实际提交；`pushedFixRounds / pushedFixCommits` 以实际提交为准。旧快照缺省 `retryingPush: false` 兼容。

**日志与可读性**

- 关键日志包含：「用户请求重新推送第 N 轮修复提交 <sha>」「开始重新推送第 N 轮修复提交 <sha>」「远端分支已有新提交，正在变基后重试推送」「变基冲突，已中止并保留本地修复提交」「已重新推送修复提交 <实际 sha>」「重新推送成功，进入第 N 轮复审」；失败原因与 git 原始输出仅进入技术详情并脱敏，同一事件进行中创建、完成后原地更新。

**原型与测试**

- 原型 `docs/审查轮次与日志原型.html` 的 `push_failed` 场景底部主按钮为「重新推送」，点击演示 `pushing → reviewing → passed`（场景 `retry-push`），冲突失败场景 `retry-failed` 演示变基冲突后回到 `push_failed` 并保留本地提交；截图 `docs/prototype-shots/proto-push-failed.png`、`proto-retry-pushing.png`、`proto-retry-reviewing.png`、`proto-retry-passed.png`、`proto-retry-failed.png`、`proto-retry-passed-logs.png`。
- 自动化：`test/pr-retry-push.test.mjs` 覆盖「远端未变：复用保留的本地提交、普通推送成功并复审通过」「远端已有新提交：变基到远端最新后推送成功并复审通过」「变基冲突：中止变基、恢复并保留本地提交、远端不变、仍可重试」「非 `push_failed` 状态拒绝」四个场景；`test/pr-api.test.mjs` 7c 覆盖 `retry-push` 分发与 409 映射；`test/dock-panel.test.mjs` 覆盖 `push_failed` 按钮契约、`retryingPush` 徽标与失败文案；`test/review-ledger-service.test.mjs` 与 `test/review-ledger.test.mjs` 覆盖台账恢复与提示文案；原型测试覆盖 `push_failed / retry-push / retry-failed` 场景。实际结果与未覆盖范围见 [测试报告 §20](./TEST_REPORT.md)。

## 7. 状态机与数据契约

### 7.1 运行阶段 `phase`

`preflight → reviewing → (fixing → testing? → committing → pushing? → reviewing)* → done`

`testing` 仅在配置 testCommand 时出现；无 origin 时跳过 pushing；commit 范围不进入 fixing。

**修复中状态展示**：`fixing` 阶段时，服务端快照中的 `blockingFindings[]` 即本轮要修复的问题列表；前端须在 headline（状态行）与 findings 卡片上标注“当前正在修复”的问题标题与文件位置，不得只显示泛泛的“修复中”。

**手动定向修复阶段（v3.6.0，已实现）**：非阻塞建议手动修复在同一任务上以 `preparing → fixing → testing? → committing → pushing → reviewing → done` 推进（未配置测试命令时跳过 `testing`），期间任务 `status === 'running'`；推送成功后建议为 `pending_review`，复审完成后任务按结论回到 `clean` 或进入既有阻塞状态。该流程不进入自动修复其他阻塞问题的循环。

### 7.2 终态 `status`

| status | 含义 | 是否可开始新审查 | 是否可合并 |
| --- | --- | --- | --- |
| `clean` | 通过、无待处理阻塞（含无修复提交、用户暂不合并，或手动定向修复失败/取消/推送失败/测试失败后的收口；问题保持 `advisory`） | 是 | 否 |
| `issues_found` | 有阻塞问题、流程停在待修复：自动修复开启且仍有待处理阻塞时可「继续修复」（预算未用尽不追加，已用尽则追加 3 轮）；自动修复关闭/只读时无继续入口 | 是 | 否 |
| `awaiting_merge` | 通过且存在修复提交，等待确认 | 否（先合并/暂不合并） | 是（满足门禁） |
| `merged` / `merged_local` | 已合并（远端已推送/仅本地） | 是 | 否 |
| `max_rounds` | 已推送的自动修复轮次达到预算且仍有阻塞；可在同一任务「继续修复」追加预算（每次 +3，上限 10 轮），或开始新审查/人工处理 | 是 | 否 |
| `blocked` | 修复无改动、模型/CLI 错误、JSON 不可解析等 | 是 | 否 |
| `push_failed` | 修复已提交但推送分支失败；本地提交保留在隔离工作区，面板主按钮「重新推送」可复用本地提交、变基后普通推送并续跑当轮复审（v3.6.1） | 是 | 否 |
| `cancelled` / `interrupted` | 用户取消 / 上次进程中断 | 是 | 否 |

### 7.3 快照关键字段

`jobId, repoPath, status, phase, message, engine, engineLabel, modelSelection, scope, base, commit?, targetBranch, branch, startHead, approvedHead, autoFix, maxRounds, round, testCommand, model, testFailure, testResult, findings, blockingFindings, verdict, summary, fixSummary, commits[], pushed, pushNote, retryingPush, pushError, merged, mergeOffered, mergeTarget, mergeCommit, mergedAt, decision, error, logs[], startedAt, updatedAt, finishedAt`。

`blockingFindings` 是 `findings` 中 `blocker/high` 的子集，作为“本轮正在修复”的展示源；前端按 `${severity}|${file}|${line}|${title}` 做关键匹配，判断某条 finding 是否属于当前修复目标，并据此在界面上追加“正在修复”标记。

### 7.4 PR 非阻塞建议手动定向修复契约（v3.6.0，已实现）

- **任务与快照**：不新增独立 job，仍为同一 `jobId`；保留问题编号、时间线、日志与轮次编号。API 返回的 snapshot 中 `issues`、`rounds`/`reviewRounds`、`fixRounds`、`ledgerSummary`、`logEvents` 同步反映手动修复的开始、完成、失败与复审结果。
- **问题台账 `issues[]`**：新增 `lastFixMode`（`null | 'auto' | 'manual_advisory'`，最近一次修复方式；从未修复的问题为 `null`）与 `manualFixAttempts`（手动修复尝试次数；或等价的 `manualFixRounds[]`）。每发起一次手动定向修复尝试，`manualFixAttempts` 加 1、`lastFixMode` 记为 `'manual_advisory'`，失败/取消不回退计数；`manualFixAttempts > 0` 且问题仍为 `advisory` 时按钮显示「再次修复」。推送失败时在问题台账记录 `lastFixSha`（本地提交 sha）与 `reason`（如 `'manual_push_failed'`），并可由对应修复记录还原 `commitSha/status/pushError/pushed`。状态仍沿用 `open / fixing / pending_review / unresolved / still_open / advisory / resolved`，不新增对外 `status`。
- **修复记录 `fixRounds[]`**：新增可选字段 `mode: 'manual_advisory'`、`targetIssueId`、`targetIssueNo`、`issueIds` / `issueNos`（只含选中的建议）、`status`（`running / pushed / fix_failed / push_failed / cancelled / failed` 等）、`error`、`pushError`、`pushed`；并保留 `round`、`commitSha`、`testOk`/`testSummary`、`filesChanged`、`startedAt` 等既有字段。自动修复记录保持兼容，无 `mode` 视为 `auto`。
- **状态流转**：开始尝试 → 问题 `fixing`、任务 `running`、修复记录 `status: 'running'`、`pushed: false`；测试通过并提交后推送成功 → 问题 `pending_review`、修复记录 `status: 'pushed'`、`pushed: true`、`commitSha` 为推送提交；下一轮复审未再报告 → 问题 `resolved`、`resolvedByRound` 为该轮；复审仍报告 → 问题 `advisory` 并更新 `note`，修复记录保留已推送事实；模型无改动/报错、测试失败、提交失败 → 问题 `advisory`、修复记录 `status: 'fix_failed'`（其它内部失败可用 `'failed'`）、`error` 记录原因、`pushed: false`；推送失败 → 问题 `advisory`、修复记录 `status: 'push_failed'`、`pushed: false`、`pushError` 记录原因，问题记录 `lastFixSha` 与 `reason: 'manual_push_failed'`；取消 → 问题 `advisory`、修复记录 `status: 'cancelled'`、`pushed: false`。上述非成功收口时任务均回到 `clean`（复审发现新阻塞时按既有阻塞流程），不阻塞合并。
- **旧快照兼容**：缺少 `lastFixMode`、`manualFixAttempts` 的旧问题默认 `null`（未标记，按自动/未修复语义兼容展示）、`0`；缺少 `mode` 的旧 `fixRounds` 视为自动修复；旧 `finalizeLedger` 迁移不破坏，旧问题编号与轮次保持。旧快照加载、渲染与 API 输出不得因新字段缺失而报错。

### 7.5 推送失败重新推送契约（v3.6.1，已实现）

- **任务与快照**：不新增 `jobId`、不重置轮次；快照新增/使用 `retryingPush`（布尔，重新推送运行中为 `true`，结束或失败后清除；旧快照缺省视为 `false`）与 `pushError`（最近一次推送失败原因）。`status` 沿用既有值，不新增对外状态：重新推送中为 `running`、`phase: 'pushing'`；成功进入复审为 `running`、`phase: 'reviewing'`；变基冲突回到 `push_failed`；取消为 `cancelled`。
- **修复记录 `fixRounds[]`**：推送失败时该轮自动修复记录 `status: 'push_failed'`、`pushed: false`、`commitSha` 为本地提交、`pushError` 记录失败原因；重新推送成功后 `status: 'pushed'`、`pushed: true`、`commitSha` 为实际推送后的提交（变基后可能不同于原本地 sha），`pushError` 清除；`pushedFixRounds` 包含该轮、`pushedFixCommits[round]` 记录实际提交。若兜底重跑该轮修复，`fixRounds` 仍沿用同一轮次号，不新增重复轮次。
- **问题台账**：`completeFix(..., 'pushed', commitSha)` 对 `push_failed → pushed` 的恢复把此前因推送失败记为 `unresolved`（`reason: 'push_failed'`）的阻塞问题转回 `pending_review`；仅推送成功不把任何问题标为已解决，后续复审未再报告才由复审流程转 `resolved`。变基冲突回到 `push_failed` 时问题保持未解决状态。
- **API**：`POST /codex-review/pr-api` 的 `retry-push` 成功返回进入 `running / pushing` 的快照；非法参数 400、任务不存在 404、状态不满足/并发/发布中 409；错误体沿用 `{ok:false, error:{code, message}}`。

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
- 状态展示：修复中问题显示 `fixing` 与手动定向修复标识；推送成功后显示「手动修复已推送到 <sha>，等待第 N 轮复审」；推送失败显示本地提交 sha、「尚未复审」「推送失败」及原因；复审仍存在显示「第 N 轮复审仍报告且已尝试手动修复」并可再次修复；复审未再报告显示已解决及复审轮次。时间线修复卡/行与日志分组明确区分「自动修复」与「手动修复（仅建议 #N）」，并展示提交 sha、测试结果、推送状态与复审结果。

### 8.6 推送失败重新推送交互（v3.6.1，已实现）

- **顶部徽标**：`status === 'push_failed'` 显示「推送失败」；重新推送运行中（`retryingPush === true`）显示蓝色「重新推送中」徽标与运行中提示；推送成功后回到「审查中 / 审查通过」等对应状态。
- **底部操作区**：`status === 'push_failed'` 时主按钮为全宽「重新推送」（请求中「正在重新推送…」并禁用），次按钮为「重新审查」「刷新状态」；运行/暂停/中断分支不出现「重新推送」。重新推送运行中显示「暂停审查」「终止审查」「刷新状态」。
- **修复轮次卡片**：推送失败的自动修复卡显示「推送失败」状态、失败原因摘要、本地提交 sha、保留本地提交与下一步提示（点击「重新推送」重试、远端有新提交会先变基再普通推送、变基冲突不会覆盖远端）；重新推送中显示「重新推送中」与当前阶段；成功后显示「已推送」与实际提交，进入下一轮审查卡。
- **审查日志**：按轮次分组展示重新推送关键事件（用户请求、开始重新推送、远端有新提交正在变基、变基冲突已中止、已重新推送、进入复审）；失败事件使用警示色并提供下一步提示，原始 git 输出仅在「含技术输出」中展示。

## 9. 非功能需求

- **可靠性**：状态写入失败记录警告但不使任务崩溃；后台异常落到 `blocked`；取消必须收敛到终态；合并异常尽量恢复原分支。
- **性能**：面板轮询不叠加（pollingRef）；diff/上下文/日志有上限；测试/Codex 子进程有超时（Codex 审查 15 分钟、修复 20 分钟、测试 10 分钟）。
- **兼容性**：Windows 为主要验证平台，Linux/macOS 通过 `/bin/sh`、`which` 等分支支持；Node.js ≥ 20（本环境 v24.22.1）。
- **运行时渲染健壮性（v3.5.1）**：`client.js` 中组件依赖的顶层 `const`（样式、文案表、工具函数）必须在其首次被组件读取之前声明；`node --check` 与模拟环境单测不足以发现渲染期 TDZ，需以真实 DSH 宿主打开代码审查 PR 详情、观察控制台无异常且面板实际可见作为验收证据。
- **手动定向修复（v3.6.0，已实现）**：隔离工作区与 `headSha` 校验、同一任务单写者（自动/继续/手动/恢复互斥）、失败不推送且可重试；评论更新失败不回滚代码流程并记录 `commentStatus`；旧快照兼容；日志与评论沿用脱敏规则，原始 git/模型输出仅进入技术详情。
- **重新推送（v3.6.1，已实现）**：重新推送复用保留的本地提交，不重复调用模型修复与测试；只使用普通 push（不使用 force），远端有新提交时先变基；变基冲突必须 `rebase --abort` 并保留本地提交、不得覆盖远端；同一任务同一时间只允许一个流程运行，重复请求返回 409；取消/暂停/中断恢复沿用既有语义；旧快照缺省 `retryingPush: false` 兼容。
- **可访问性**：dialog role/aria-label、触发器 aria-haspopup/aria-expanded、Esc 关闭、按钮原生 `button`、状态文字不只用颜色表达。
- **隐私**：不主动上传状态；调用远端模型时发送 diff/相关文件内容；DSH 回退使用当前 provider，不额外保存密钥。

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
17. **PR 面板内嵌原型对齐（v3.1–v3.3）**：打开代码审查页的 PR 详情，在原生合并/检查/评审卡片下方直接显示本插件面板，默认「代码审查 / 审查日志」双 Tab；卡片头部保留状态徽标与「用 Codex 审查」动作，点击只登记/选中 PR（不再打开独立右栏 tab）。从 PR #A 切到 #B（同平台或 GitHub↔GitLab 跨平台）面板立即按新 PR URL 重载、无旧状态残留；面板高度随原生右栏与视口自适应，颜色随 DSH 主题切换。旧浮窗默认不注册，仅 `localStorage.codex-review:legacyOverlay='1'` 回退。
18. **真实 DSH 运行时渲染稳定（v3.5.1）**：真实 DSH 中打开代码审查 PR 详情后，审查面板必须实际渲染，控制台无 `Cannot access '...' before initialization` 或 `slot entry crashed` 类错误；`blockStyle` 等渲染期依赖均在组件函数执行前初始化。`test/dock-panel.test.mjs` 的 `dock panel never reads a top-level const before its declaration (no render-time TDZ crash)` 防止回归；实机复验证据见测试报告 §10。
19. **手动定向修复入口与确认（v3.6.0，已实现）**：只有任务最近一次审查为 `clean` 且无待处理阻塞、`prCommentPending === false`、无运行中流程、check-fix 无活跃写入时才可发起；对任意报告过该问题、且当前仍为 `advisory` 的轮次问题行都显示「修复此建议」/「再次修复」按钮（按当前状态与是否已尝试手动修复决定），同一问题当前轮只显示一个按钮，`resolved`/阻塞问题不显示；确认对话框标题为「修复建议 #N」，正文为「仅修复这一条非阻塞建议：<标题>」，步骤为「模型修改代码 → 运行已配置的测试命令 → 提交并推送到 PR 源分支 → 自动复审」，补充说明为「不会自动合并 PR，也不会改动其他未选中的建议。」，按钮为「取消」与「开始修复」（再次修复时为「再次修复」）；取消/Esc/点击遮罩不发起请求且不改变任何状态。
20. **只修选中建议、并发与最新 head（v3.6.0，已实现）**：确认后只针对选中的一条建议定向修复，不处理其他建议/阻塞问题，不改变 `autoFix`/只读配置语义，不自动开始其它建议的修复；同一任务同一时间仅一个修复流程（自动/继续/手动/恢复）可运行，重复请求返回 409 或幂等拒绝且无并发写入、不新建任务；基于最新 `job.pr.headSha` 的隔离工作区执行，远端最新 head 与记录不一致时 409 拒绝并提示先「重新审查」，不改动状态或分支。
21. **成功闭环与复审判定（v3.6.0，已实现）**：手动修复期间问题为 `fixing`、任务为 `running`，`phase` 按 `preparing/fixing/testing/committing/pushing/reviewing` 推进；测试通过后按建议生成提交（如 `fix(codex-review): address suggestion #1 (round N)`）并普通推送 PR 源分支，成功后问题为 `pending_review` 且说明等待第 N 轮复审；只有基于新提交的下一轮复审未再报告才转为 `resolved` 且 `resolvedByRound` 为该轮；仍报告则回 `advisory`、显示已尝试手动修复并可再次发起；复审发现新阻塞按既有阻塞流程处理且不自动修复；全程不自动合并 PR。
22. **失败、取消、暂停与恢复（v3.6.0，已实现）**：模型无改动/报错、测试失败、提交失败、推送失败或取消均不阻塞合并，问题恢复/保持 `advisory`、任务回到 `clean` 并给出可读原因，可再次修复；其中测试失败不提交不推送，自动修复既有测试失败行为不变；推送失败保留本地提交，记录 `lastFixSha` 与 `reason`（如 `manual_push_failed`），不标已解决/不进入待复审，评论与 UI 显示本地 sha、尚未复审、推送失败；取消中止子进程、不推送、修复记录 `cancelled`，不取消整个审查历史；暂停/中断恢复保留台账与已推送检查点，未推送重跑该轮、已推送直接复审，仍为手动定向修复而非自动循环。
23. **评论、日志、兼容与质量门禁（v3.6.0，已实现）**：手动修复开始/完成/失败后 PR 评论（含已发布评论）同步更新并区分「自动修复」与「手动修复（仅建议 #N）」，展示手动修复卡/行、sha、测试结果、推送状态与复审结果；`clean` 且仍有建议时说明未处理建议保持非阻塞、可人工处理或手动修复；评论更新失败不回滚代码流程并记录 `commentStatus` 失败；日志事件、快照字段、问题编号与时间线同步且区分自动/手动，原始输出仅入技术详情并脱敏；旧快照问题 `lastFixMode` 缺省为 `null`（视为自动/未标记）、`manualFixAttempts:0`，旧 `finalizeLedger` 迁移与旧自动修复记录兼容；`npm test` 全绿且通过真实 DSH 渲染冒烟（强制门禁，含 `TC-ADV-20` 与 `TC-RENDER-01/02/03`），测试结论以实际执行证据为准。
24. **重新推送入口与 API（v3.6.1，已实现）**：仅当 `status === 'push_failed'` 且存在带本地 `commitSha` 的自动修复记录时，面板底部显示全宽主按钮「重新推送」（请求中「正在重新推送…」并禁用），次按钮「重新审查」「刷新状态」；重新推送运行中徽标显示「重新推送中」，底部为「暂停审查」「终止审查」「刷新状态」且不显示「重新推送」；`POST /codex-review/pr-api` 的 `retry-push` 在 `pr-api.js` 白名单中，合法请求返回进入 `running / pushing / retryingPush: true` 的快照，非法参数 400、不存在 404、状态不满足/并发/发布中 409，错误体为 `{ok:false,error:{code,message}}`。
25. **复用本地提交与普通推送（v3.6.1，已实现）**：隔离工作区 HEAD 等于记录的本地 `commitSha` 时直接复用该提交，不重跑模型修复、测试或重新提交；只使用普通 push（不使用 force）推送到 PR 源分支；远端仍等于记录的上次 head 时直接推送成功；推送失败/变基冲突不改变远端分支、不把问题标为已解决。
26. **远端新提交先变基再推送（v3.6.1，已实现）**：远端源分支已有新提交（非快进）时，先 `git fetch origin <branch>` 并把本地修复提交 `git rebase FETCH_HEAD` 到远端最新，成功后普通 push；推送成功后以实际提交更新 `job.pr.headSha`、修复记录 `commitSha` 与 `pushedFixCommits`，后续复审基于该新 head 的 diff 进行。
27. **变基冲突安全收口（v3.6.1，已实现）**：变基冲突时立即 `git rebase --abort`，本地修复提交恢复到变基前并保留，远端分支不被改写、不 push；任务回到 `push_failed`，修复记录保持 `status: 'push_failed'`、`pushed: false`、`pushError` 记录冲突原因，问题仍为未解决；面板显示可读失败提示与下一步建议，用户可再次「重新推送」或「重新审查」。
28. **成功续跑复审、台账与质量门禁（v3.6.1，已实现）**：推送成功后 `fixRecord.status = 'pushed'`、`pushed: true`、清除 `pushError` 与 `retryingPush`；`completeFix` 把此前因推送失败记为 `unresolved (reason: 'push_failed')` 的阻塞问题恢复为 `pending_review`，仅推送成功不标已解决；沿用同一 `jobId` 与轮次编号直接进入当轮复审（不重复修复已推送提交），复审无阻塞按既有成功路径收口，仍有阻塞且自动修复开启、轮次未用尽则继续下一轮；日志含重新推送关键事件且原始输出仅入技术详情；`npm test` 全绿且通过真实 DSH 渲染冒烟（含 `TC-RP-01~12`、`TC-RENDER-01/02/03`），测试结论以实际执行证据为准。
29. **本地审查仓库按会话解析（v3.6.2，已实现）**：对话顶部审查面板优先审查当前会话目录的未提交改动，不读取旧版全局 `codex-review:repoPath`；已保存路径失效时回退到当前会话目录，仓库路径按会话隔离。远端 GitHub/GitLab 等链接不作为本地仓库路径，返回可读提示；当前会话目录不是 Git 仓库但恰好包含一个嵌套本地仓库时自动解析，多个子仓库不猜测并提示明确选择。尚无审查记录时点击「刷新」保持正常空态，不把成功的 `snapshot:null` 误报为读取失败。自动化与真实 DSH 冒烟结果见 [测试报告 §23](./TEST_REPORT.md)。
30. **Codex 大提示词经 stdin 传递（v3.6.4，已实现）**：检查失败自动修复（含「重新分析」与后续修复轮）调用 Codex 时，包含完整失败日志/上下文的提示词不得放入命令行参数；PR 审查、自动修复、手动定向修复与检查修复的所有 Codex 提示词均经 stdin 传递，`runCodex` 默认使用 `prompt` 作为 stdin 内容，显式 `stdinPrompt` 优先。Windows 下约 4 万字符的日志/提示词必须能正常启动假 `codex.exe` 并返回结构化分析，不出现 `spawn ENAMETOOLONG`，不因参数过长误判为模型/分析失败。自动化与真实 DSH 冒烟结果见 [测试报告 §24](./TEST_REPORT.md)。
31. **真实 DSH 会话目录解析（v3.6.5，已实现）**：对话顶部「代码审查」在真实 DSH 中从 session 作用域标准 slot 解析当前会话目录，不再因读取未注入字段而把 Host `process.cwd()`（DSH 配置目录）当仓库、误报「当前目录不是 Git 仓库或无法访问」。三个标准 hooks（`useProjection/useSessions/useWorkspaces`）稳定、无条件调用，缺失时用无状态回退；取值优先级 `workingDirectory` → session `cwd` → workspace `path` → 旧 `sessionCwd`/header `cwd`；该值作为未保存仓库路径时的默认值传给面板与 `state/start` 请求。自动化 4 项回归与真实隔离 DSH 冒烟（`state` 请求 `repoPath` 等于会话目录、`ok:true,snapshot:null`、零控制台异常）见 [测试报告 §25](./TEST_REPORT.md)。
32. **检查失败「证据不足」继续检查并尝试修复（v3.6.6，已实现）**：失败分析返回 `insufficient_evidence` 时不再直接停止；服务端从日志证据中提取候选文件（如 `src/math.js:2:10`），修复上下文读取候选文件；未识别到文件时检查修复回退到 PR diff。Codex 修复轮使用允许检查仓库、运行本地检查与最小源码改动的专用提示（仍不得自行提交/推送）；DSH 引擎按同一规则尝试修复。只有 `non_code` 故障直接阻断；修复后仍须通过改动检测、提交/推送与新 head 检查门禁。面板检查修复文案同步说明「先定位、再检查仓库并尝试修复」。自动化新增有证据路径与无路径回退 PR diff 两项回归，非代码故障仍阻断；全量 `npm test` 退出码 0，真实隔离 DSH 渲染冒烟零控制台异常，详见 [测试报告 §26](./TEST_REPORT.md)。
33. **审查面板默认显示当前会话工作区目录（v3.6.7，已实现）**：对话顶部审查面板打开时，「仓库路径」输入框必须直接显示当前会话工作区目录，占位文案为「默认使用当前会话工作区，可填写其他本地 Git 仓库目录」，输入框带 `aria-label="仓库路径"`。无显式覆盖时传给后端 `state/start` 的 `repoPath` 必须为空；清空输入、填写与当前工作区相同路径或失效覆盖被清除后，都恢复为无覆盖并继续显示当前会话工作区。只有显式填写其他本地仓库并点击「切换」才按会话保存覆盖，远端链接仍被拒绝。会话目录晚于挂载解析时输入框自动同步；自动化 5 项新断言与真实隔离 DSH 本地面板、PR dock 冒烟均通过，详见 [测试报告 §30](./TEST_REPORT.md)。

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
| 手动修复失败/推送失败被误显示为已解决 | 用户误以为问题已修复并合并 | 只有新提交复审未再报告才 `resolved`；失败/取消/推送失败保持 `advisory`；UI 与评论明确本地 sha、尚未复审、推送失败；支持再次修复 |
| 重新推送覆盖协作者提交、变基冲突丢失本地修复或重复推送/重复修复 | 远端分支被改写或本地修复丢失 | 只使用普通 push、不使用 force；远端有新提交先 fetch 并变基；冲突立即 `rebase --abort` 并保留本地提交、远端不变；复用工作区本地提交时不重跑模型与测试；同一任务单写者，重复请求 409；变基后 sha 变化以实际 HEAD 记录 |
| 本地审查沿用旧仓库路径、误填远端链接或选错子仓库；空态刷新误报失败 | 无法审查当前会话未提交代码，审查到错误仓库，或误以为状态读取失败 | 仓库路径按会话隔离并清理旧全局键；失效路径回退当前会话目录；仅接受本地目录；唯一嵌套仓库自动解析，多个子仓库要求明确选择；成功空态 `snapshot:null` 保持空态不报错（v3.6.2） |
| PR 评论发布失败或权限不足 | 审查说明缺失 | 记录 failed/unknown 并保留审查结论；`commenting` 期间等待，可人工确认重发 |
| PR 评论包含敏感代码信息 | 可见性合规风险 | 发布前提示；用户可设 `prComment: false` 关闭 |
| 测试环境 Windows 特有行为 | 跨平台差异 | 抽象命令；Linux/macOS 路径由静态检查覆盖，后续在 CI 补跑 |
| Windows 命令行长度上限（约 32,767 字符）导致大日志/大提示词调用 Codex 失败 | 检查修复重新分析仍报 `spawn ENAMETOOLONG`，大 PR 审查/修复不可用 | 所有 Codex 提示词经 stdin 传递，argv 不含提示词；真实假 `codex.exe` 进程级回归覆盖约 4 万字符日志（v3.6.4） |
| 真实 DSH 会话 slot 与内置「项目」行不同、字段未注入时误用 Host `process.cwd()` | 对话顶部审查始终提示「当前目录不是 Git 仓库或无法访问」，v3.6.2 修复在真实环境失效 | 从 session 作用域 slot 的标准 hooks 解析 `workingDirectory`/session `cwd`/workspace `path`，稳定无条件调用并回退旧字段；自动化断言 `state` 请求 `repoPath` 等于会话目录，真实隔离 DSH 冒烟复核（v3.6.5） |
| 失败日志证据不足时模型过早停止修复，用户只看到「自动修复已停止」 | 本可定位的代码缺陷未被尝试修复，需要人工介入 | `insufficient_evidence` 仍进入修复轮：从日志证据提取候选文件、未识别到文件时回退 PR diff；修复提示允许检查仓库与最小改动，无法安全修复则不改并说明；只有 `non_code` 直接阻断（v3.6.6） |
| 输入框空白让用户误以为必须先手动填写 Git 仓库路径，或把默认显示值误当成显式覆盖 | 无法直接审查当前会话未提交代码，或把当前工作区路径写入本地存储 | 输入框默认显示当前会话目录并标注可访问名称；展示值不参与覆盖判定，空值/与当前工作区相同/失效覆盖统一归一为无覆盖；仅其他本地仓库显式切换才按会话保存（v3.6.7） |
| 聊天控件默认关闭 | 模型不能主动启动审查 | 面板始终可用；需要模型驱动时显式设 `exposeChatControls:true` |

## 12. 里程碑建议

| 阶段 | 内容 | 出口条件 |
| --- | --- | --- |
| M1 需求与设计 | PRD、状态机、交互原型评审 | 本文档与原型通过评审 |
| M2 工程实现 | 服务、引擎、UI、工具/命令 | 功能开发完成，P0 冒烟通过 |
| M3 全面测试 | 自动化 + 真实引擎/GUI 回归 | P0/P1 用例通过，缺陷修复回归 |
| M4 发布 | 文档、配置说明、已知限制 | 测试报告签署，用户可安装使用 |
