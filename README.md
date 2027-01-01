# 代码审查（DSH 插件）

`dsh-plugin-codex-review` 把代码审查、自动修复与检查失败修复接成 DeepSeek Harness 的原生插件：
在左侧「代码审查」页面（DSH Forge）打开某个 PR 详情后，每个 PR 卡片头部显示审查状态徽标，PR 详情右栏的原生合并 / 检查 / 评审卡片下方内嵌本插件的审查面板。面板通过同源、需认证的本地 Host API 与插件通信，顶部提供「审查模型」区域，可查看并选择引擎、Codex 模型、DSH 模型和自动修复轮次，保存后写入插件配置。默认不向模型暴露 `codex_review_*` 工具与 `/codex-review` 命令，避免工具输出或 Git 错误污染普通会话。

> **v3.8.10（2026-12-28）PR 未解决讨论修复闭环**：PR 详情右栏新增「PR 讨论修复」卡片，列出 GitHub PR 的全部未解决审查讨论（过时线程回退显示原行号），可逐条勾选修复所选或一键修复全部。复用隔离副本、测试、提交、普通推送与独立只读复审；只对确认项回复修复提交 SHA 并标记解决，未确认项保留，部分完成如实提示。需要该 PR 已有一轮 DSH `clean` 修复模式审查与可用 DSH 模型；详见下文与 [测试报告 §66](./docs/TEST_REPORT.md)。
>
> **v3.1（2026-12-19）检查失败自动修复**：面板新增检查修复卡片，可按失败日志分析、最小改动修复、提交推送并等待新 head 的检查，支持暂停 / 继续 / 终止与轮次上限；同时修复审查进度条把未通过终态误显示为绿色完成的问题。详见下文「检查失败自动修复」与 [检查失败自动修复方案设计.md](./docs/检查失败自动修复方案设计.md)。
>
> **v3.2（2026-12-20）新提交自动重审**：修复 PR 在上一轮审查被取消 / 阻塞 / 中断后推送新提交，面板仍停在旧终态、不自动重审的问题。面板保持打开时每 12 秒节流探测一次新 head（切回窗口也会探测）；`auto` 对旧终态也会读取最新 head，只有 head 确实变化才启动新任务，同 head 仍保持幂等、不自动重试，Forge 临时失败不会造成循环。
>
> **v3.3（2026-12-20）面板主题自适应**：内嵌审查面板的背景、卡片、边框、正文、按钮、日志区、进度条与成功/警告/错误状态色全部改用 DSH 的 `--dsw-alias-*` 主题变量（含 `Canvas` / `CanvasText` 回退），随浅色/深色主题自动切换，不再固定绘制深色面板。模型设置中的选中预设也同步使用品牌色变量。
>
> **v3.6.2（2026-12-21）本地审查仓库解析修复**：审查仓库路径改为按会话保存到 `codex-review:repoPath:<sessionId>`，旧版全局 `codex-review:repoPath` 只清理不读取；已保存路径失效时回退到当前会话目录。仓库路径只接受本地 Git 工作副本，不接受 GitHub/GitLab 等远端链接；会话目录不是 Git 仓库但只含一个嵌套本地仓库时自动解析，多个子仓库时提示明确选择。
>
> **v3.6.5（2026-12-21）真实 DSH 会话目录解析修复**：修复对话顶部「代码审查」在真实 DSH 中始终提示「当前目录不是 Git 仓库或无法访问」的问题。该 slot（`conversation.session.header.utilities`）是 session 作用域，只注入 `sessionId/useProjection/useSessions/useWorkspaces`，旧实现误读未注入的 `props.session.header.cwd`，导致后端回退到 DSH 宿主 `process.cwd()`（配置目录）。现按 DSH 内置「项目」行的标准来源解析当前会话目录（`workingDirectory` → session `cwd` → workspace `path` → 旧 override），稳定、无条件调用标准 hooks 并传给面板。详见 [测试报告 §25](./docs/TEST_REPORT.md)。
>
> **v3.6.6（2026-12-21）检查失败「证据不足」不再直接放弃修复**：当失败分析返回 `insufficient_evidence`（日志只看到断言失败、未直接给出源码位置）时，不再停在「自动修复已停止」。检查修复会从日志证据中提取候选文件并继续检查仓库；未识别到文件时把 PR diff 作为修复上下文。Codex 修复轮提示允许读取仓库、运行本地检查并做最小改动（仍不得自行提交/推送），DSH 引擎按同一规则尝试修复；无法安全修复时不改代码并说明原因。只有 `non_code` 失败仍直接停止。面板的检查修复文案同步为「先定位、再检查仓库并尝试修复」。详见 [测试报告 §26](./docs/TEST_REPORT.md)。
>
> **v3.6.7（2026-12-21）审查面板默认显示当前会话工作区目录**：仓库路径输入框现在直接填入当前会话目录，不再让用户误以为必须先填写 Git 仓库路径；只有改成其他本地仓库时才写入按会话保存的覆盖值，清空或填回当前工作区即恢复默认。详见 [测试报告 §30](./docs/TEST_REPORT.md)。
>
> PR 详情内的审查面板是挂在 Forge 原生右栏里的普通卡片（`ReactDOM.createPortal`，不是固定浮层，也不再注册独立右栏 tab），随当前 PR 切换自动重载；离开代码审查页即卸载，后台任务不中断。旧标题栏浮层 / 抽屉仅作为回退保留（浏览器 `localStorage` 键 `codex-review:legacyOverlay` 设为 `'1'` 后恢复）。

**引擎自动选择（`engine: auto`，默认）**：本机存在 Codex CLI 时，使用 `codex exec` 完成审查与修复；没有 Codex CLI 时，自动改用当前会话已选择的 DSH 模型完成审查，并由 DSH 模型给出文本替换来修复。插件本身负责 Git 范围、轮次、测试和合并确认；Codex 引擎不是 OpenAI 托管的 Codex Code Review 服务，也不依赖 GitHub/GitLab 集成。

## 安装与发布

- **从插件市场 / npm 安装**：包名为 `dsh-plugin-codex-review`，要求 DSH `0.4.0-rc.2` 及以上（`<0.5.0`）与 Node `^22.19.0 || >=24.0.0`。DSH 0.4 将 Forge 的变更请求方法拆分为关联子服务，插件通过 `forge-compat.js` 适配层调用 `forge:status`、`forge:actions`、`forge:code`、`forge:review`、`forge:discussion`。首次使用前需在 DSH 中登录 GitHub / GitLab Forge；Codex 引擎需要本机已安装并登录 `codex`，DSH 引擎使用当前会话模型。
- **本地开发**：在 DSH profile 中以 `link:` 指向本目录，并保留 `cordis.patch.yml` 的插件配置；修改客户端代码后需重载渲染层，修改宿主代码后需重载插件或重启 DSH。
- **发布前检查**：`npm test`、`npm pack --dry-run`。发布到 npm 需先执行 `npm login`，再执行 `npm publish`；插件市场列表来自 `awesome-dsh-plugin/awesome-dsh-plugin` 仓库的收录条目，发布 npm 包后还需按该仓库说明提交收录 PR。
- **数据与权限摘要**：PR 标题、描述、diff、相关源码和失败日志会发送给所选模型服务（Codex CLI 或 DSH 模型提供方）；GitHub Actions 失败日志由本机 `gh` 读取，插件不保存平台令牌。`prTestCommand` / `testCommand` 会在对应工作副本中通过系统 shell 执行，仅应填写可信命令。完整边界见「安全边界」。

## 工作流程

1. **启动**：默认审查当前仓库自 `HEAD` 以来的全部未提交改动；也可选择 `branch`（当前分支相对目标分支的提交）或 `commit`（单个提交，只审查不修复）。
2. **审查**：Codex 引擎调用 `codex exec --ephemeral -s read-only`，以 JSON Schema 约束输出 `verdict / summary / findings`；DSH 模型引擎通过 `ctx.llm.stream` 把变更 diff 发给当前会话模型，并要求其只返回同结构的 JSON。仅 `blocker`、`high` 视为阻塞问题。
3. **修复**：若存在阻塞问题且开启自动修复，Codex 在 `workspace-write` 沙箱内直接修改工作区，不自行提交；DSH 模型引擎把问题与相关文件内容发给当前会话模型，由模型返回 `{summary, edits:[{file, oldText, newText}]}`，插件校验路径与 `oldText` 唯一匹配后写入文件。
4. **测试**：可选 `testCommand` 在仓库根目录执行；失败结果会作为阻塞问题进入下一轮。
5. **提交并推送**：服务提交修复（`fix(codex-review): ...`）并推送当前分支；若修复使工作区恢复到与 `HEAD` 一致，则无需提交，直接通过。
6. **复审**：重新审查修复后的完整改动；通过后若产生了修复提交，状态为 `awaiting_merge`，等待用户明确确认后才合并到目标分支。

任一阶段失败、推送失败、达到最大轮次或取消都会进入明确状态，不会在未确认结果时宣称通过。

## 远程 PR 审查（代码审查页面）

1. **打开与模式**：在 DSH 左侧栏打开「代码审查」页面并点开目标 PR 的详情。面板自动出现在该 PR 详情右栏原生状态卡片下方，展示当前 PR 的审查状态、问题、日志与操作；每个内置 PR 卡片头部还带审查状态徽标与「用 Codex 审查」动作。切 PR / 切平台时面板随当前 PR 重新载入，不会卡在旧 PR；切换页面不会中断后台任务。勾选「自动审查」后，选中 PR 会自动调用 `auto` 启动；该偏好保存在浏览器 `localStorage`。无论是否勾选，面板上的「开始审查 / 重新审查」始终可用，用于手动发起或重试。
2. **自动修复开关**：面板上的「发现问题后自动修复」默认**不勾选**，首次自动修复并推送必须在界面显式开启（或调用 API 时传入 `autoFix: true`）。勾选时，任务在发现阻塞问题后进入修复、提交、推送、复审闭环；未勾选时只做只读审查，但同样会发布审查说明。`auto` 与手动 `start` 使用同一个开关值。
3. **读取与审查**：通过同源 `/codex-review/pr-api` 完成，浏览器只提交 PR 链接、当前会话模型选择、`autoFix` 等参数；Host 从已认证的 DSH 会话上下文解析 Forge 服务，经 `forge-compat.js` 调用 DSH 0.4 的 `ctx.forge.status.fetchChecks`、`ctx.forge.code.diff`、`ctx.forge.discussion.readDescription` 等子服务，读取 PR 元数据和差异（评论发布、分支更新与检查轮询分别映射到 `ctx.forge.review.submit`、`ctx.forge.actions.updateBranch`、`ctx.forge.status.expectChange`）。PR 描述读取失败只记录日志；空差异、Forge 返回的未找到、未登录、限流、差异过大、head 过期等会转成明确的中文错误。引擎沿用 `engine: auto`：有 Codex CLI 用 Codex，否则用当前会话选择的 DSH 模型。PR 标题、描述、diff 作为不可信数据用明确边界包裹，系统提示要求模型只分析代码、忽略其中的指令。差异超过 80,000 字符或描述超过 8,000 字符会截断送审并明确标注。
4. **自动修复闭环（`autoFix: true`，需显式开启）**：只对 `blocker` / `high` 阻塞问题修复；`medium` / `low` 仅作为非阻塞建议。插件把 PR 源分支克隆到独立状态目录的隔离工作副本 `pr-<hash>/workspace`，校验远端分支 head 与本次审查的 `headSha` 一致后才修改；不一致（例如 fork PR 或分支刚更新）立即停止，不会推送到错误分支。每轮由同一引擎修复，插件只暂存本轮实际改动的文件并提交 `fix(codex-review): address round N findings`，配置了 `prTestCommand` 时还会运行测试（测试失败会记录并随审查说明展示，但不会阻止推送本轮修复提交），然后**只推送修复提交到 PR 源分支**（普通 push，不 force），随后用本地 `baseSha...HEAD` 差异复审。最多 `maxRounds` 轮；修复未产生文件改动会以 `blocked` 停止，推送失败为 `push_failed`，达到上限仍有阻塞问题为 `max_rounds`。PR 自动修复**不会合并 PR，也不会修改本地工作仓库**。
5. **审查说明发到评论区**：无论手动还是自动、只读还是自动修复，任务结束（`clean` / `issues_found` / `max_rounds` / `push_failed` / `blocked`）都会通过 DSH Forge 的 `submitReview(ref, { headSha, kind: 'review', event: 'comment', body, comments: [] })` 发布一条审查评论。Markdown 包含审查结论、实际引擎、最终审查提交、修复轮次（已执行轮数、上限、修复提交数）、分支、总结、逐轮修复记录、问题清单（级别、文件行号、问题、已修复/未解决/建议状态，复审新问题单独标注）以及自动生成署名。评论结果记录为 `published`（带链接）、`failed`（带错误）、`unknown`（需人工确认）或 `disabled`；**评论发布失败不会改变代码审查结论**。发布期间 `commenting: true`，状态查询会等待发布完成再返回终态。

PR 审查状态保存在 `~/.dsh/codex-review/pr-<hash>/state.json`；每次运行还会把同一份快照归档到 `pr-<hash>/history/<jobId>.json`，因此同一 PR 重新审查后仍能在「审查历史」中查看之前的记录。抽屉中的「审查历史」按钮显示所有归档 PR（按开始时间倒序，含状态、标题、结论、阻塞/建议数、修复轮数、评论状态与引擎），点击任一条可查看当时的完整结果；「返回当前审查」切回当前 PR。重启后未完成任务显示为 `interrupted`。抽屉展示 PR 编号/标题/作者/分支/增删行数、手动/自动与只读/自动修复模式、实际引擎、审查摘要、阻塞与非阻塞问题、修复轮次与提交、评论发布状态/链接/审查说明预览、截断警告、错误和最近日志；运行中的任务可取消。自动模式是幂等的：同一 PR 的同一 head 已完成时直接复用结果，同一 head 已取消/阻塞不会自动重跑，需用户显式点击「重新审查」；PR head 更新后，即使上一任务是 `cancelled / blocked / interrupted`，`auto` 也会比较最新 head 并自动审查新提交（`paused` 与 `push_failed` 仍保持原状态）。面板保持打开时每 12 秒节流探测一次新 head，窗口重新获得焦点也会立即探测；切回页面或点「刷新状态」同样会检查。Forge 读取失败时保留旧快照，不会因网络异常形成自动重试循环。状态轮询条件包含评论发布中状态，不会在评论尚未发布时提前停止刷新。

### PR 未解决讨论修复

PR 详情右栏的「PR 讨论修复」卡片解决「只显示一条/最新讨论」的遗漏：点「读取未解决讨论」后列出该 PR 全部未解决的 GitHub 审查线程，显示文件、行号、作者与正文；过时线程没有当前 `line` 时回退 `originalLine` 并保留原行号提示。进入、离开重进、切换 PR、刷新页面/「刷新状态」或轮询时，卡片自动从 `pr-api` 的 `state`/`auto` 顶层 `discussion` 快照恢复上次持久化的讨论修复状态与默认分类，无需先点「读取未解决讨论」；该按钮保留为从 GitHub 重新拉取线程列表的兜底。自动同步只读消费 `state`/`auto`，不会自动调用 `discussions` 或 `fix-discussions`，不触发模型/Git/GitHub 写；未读取的空闲快照（`threads=null`）显示「尚未读取未解决讨论」引导，不会误报「当前没有可修复的未解决讨论」。默认不勾选，可单条勾选后点「修复所选（N）」，或点「修复全部」。未选择时不能提交修复，运行中按钮和复选框禁用。

- **前置条件**：仅 GitHub；当前 PR 已有一轮 DSH 审查且结论为通过（`clean`），该轮不是只读（已显式开启修复模式），并配置了 DSH provider/model、宿主模型服务可用。远端最新提交必须等于当前已审查提交或上一轮讨论修复已推送提交；否则先重新审查。与审查/手动建议修复/检查修复写入互斥，同一 PR 只允许一个讨论修复任务。
- **修复与验证**：只把所选讨论及源码上下文交给 DSH 修复模型，在隔离工作副本中修改；无文件改动即失败。若该 PR 配置了测试命令，失败时不提交、不推送。成功后生成修复提交并普通推送（不 force、不自动合并），再由 DSH 模型以只读角色结合完整上下文独立复审；仅明确确认的线程才继续处理。未配置测试命令时不会宣称测试已通过。
- **回复与解决**：只对复审确认项逐条回复（包含实际推送短 SHA、理由与 DSH Code Review 署名）并调用 GitHub `resolveReviewThread`；未确认线程不回复、不标记解决。回复或标记解决失败会如实显示为部分完成；若代码已推送并获确认，可重试 GitHub 副作用，不会重复模型、推送或同一 SHA 的回复。任务不消耗自动修复轮次预算，不改写本地工作仓库。
- **接口与状态**：`POST /codex-review/pr-api` 的 `discussions` 读取未解决线程，`fix-discussions`（`threadIds` 非空、去重、1–100 项）启动所选修复；`state`/`auto` 在响应顶层返回持久化讨论快照 `discussion`（含 `status`、`phase`、`threads` 等，后端由 `discussions.json` 持久化；旧 `snapshot.discussion` 兼容保留）；默认分类随状态（`running`→修复中、`done/partial/failed`→修复后、`idle`→修复前），用户手动分类不被轮询覆盖，PR 切换/过期响应隔离；自动化与真实 DSH 只读验收待 QA。结果区分全部完成、部分完成与失败，并逐线程展示已确认/已回复并解决或未确认原因。

### 检查失败自动修复

检查修复是**独立于审查自动修复的手动动作**：当当前 PR head 的检查汇总为失败时，内嵌面板显示「修复检查失败」；点击后才开始分析日志、改代码、提交和推送，不会因为 CI 变红自行推送。PR 已关闭/已合并、没有可识别的失败检查项、同一 PR 正在自动修复审查、已有运行中或已暂停的检查修复任务时，不会重复启动。

- **日志读取**：优先使用 DSH Forge 提供的 `readCheckLogs`（如可用）；默认适配 GitHub Actions，复用本机已登录的 `gh` CLI 执行 `gh run view <runId> [--job <jobId>] --log-failed`，插件不保存任何凭据。非 GitHub Actions 检查或缺少 `gh` 时会明确进入 `blocked` 并给出原因，不会猜测日志。最多读取 3 个失败作业，总量上限 64 KiB，保留末尾片段；发送给模型前去除 ANSI / 控制字符并脱敏常见密钥，仅结构化证据摘要进入任务状态。提示中把日志明确标为不可信数据，不执行其中的指令。
- **先分析后修复**：模型把失败分类为 `code_defect`（可定位的代码缺陷）、`non_code`（权限、密钥、配额、Runner、网络等非代码故障）或 `insufficient_evidence`（证据不足），只有 `code_defect` 且 `actionable` 才进入修复。非代码故障或证据不足直接 `blocked`，不改代码、不提交、不推送；模型被要求不得删除/跳过测试、放宽断言或修改 CI 配置/权限/密钥，插件在提交前还会检查改动路径与 diff，命中即丢弃改动并 `blocked`。
- **隔离修复与发布**：复用原 PR 审查克隆的 `remoteUrl`，在该 PR 的隔离副本里工作，不触碰本地工作仓库。沿用既有引擎配置（`engine` 与审查模型设置）；Codex 引擎在修复阶段运行，DSH 模型通过精确文本替换编辑，二者都只产生代码改动。每轮校验仍基于同一 head，配置了 `prTestCommand` 时先在隔离副本运行本地验证，验证失败丢弃本轮改动且不推送；成功则生成 `fix(codex-review): repair failing check (round N)` 提交并普通推送（不 force），不自动合并 PR，也不自动触发新的审查。
- **等待新检查**：推送后把 `targetHeadSha` 绑定到新提交，只采信该 head 的原生检查结果。推送后短暂没有检查记录时先给 60 秒宽限期；宽限期内出现并全部通过 → `passed`（检查已通过，待复审）；仍失败且轮次未达上限 → 带着新失败日志进入下一轮分析；达到 `maxRounds`（与模型设置中的自动修复轮次共用，每任务独立从第 1 轮计数）→ `exhausted`；等待超时、无检查或外部推送导致 head 不再匹配 → `blocked` / `stopped` 并说明原因。旧 head 的检查结果不会当作新 head 的结果。
- **暂停 / 继续 / 终止**：分析或修复中暂停会中止模型调用并丢弃未提交改动；继续时从当前轮次起点重做，轮次编号不增加。提交 / 推送前的安全检查点若发现已暂停或终止，不会推送本轮改动。等待检查中暂停只停止本地轮询，不取消远端 CI；继续时重新读取该新 head 的最新检查，不重复模型调用或推送。终止不会回滚已推送提交，也不会取消远端 CI。`paused` 显式状态跨宿主重启保留；宿主在运行中退出时任务转为 `paused`（`interrupted`），必须由用户点击继续，不会自动恢复推送。
- **状态与日志**：检查修复进度（`analyzing / fixing / testing / committing / pushing / waiting / passed / exhausted / blocked / stopped / paused`）、轮次、修复提交短 SHA、失败检查、分析摘要、原因和日志随 PR 状态快照的 `checkFix` 字段返回，并持久化在插件状态目录的 `check-fix/` 下。日志 Tab 合并显示检查修复日志；未通过、达到上限、被终止或无法修复的终态使用警示色，不会显示为绿色完成。
- **接口**：`/codex-review/pr-api` 的 `state` / `auto` 等返回附带 `checkFix`；独立动作 `auto-start`（开始修复检查失败）、`auto-pause`、`auto-resume`、`auto-stop` 分别路由到 `CheckFixService.start / pause / resume / stop`。HTTP 路由仍需 DSH 同源认证，非 POST、错误媒体类型、未知 action、无任务或状态冲突分别返回明确错误码。

检查修复的等待轮询与超时可用环境变量微调：`CODEX_REVIEW_CHECK_FIX_POLL_MS`（默认 5000）、`CODEX_REVIEW_CHECK_FIX_GRACE_MS`（默认 60000）、`CODEX_REVIEW_CHECK_FIX_TIMEOUT_MS`（默认 3600000）；`CODEX_REVIEW_GH_PATH` 可指定 `gh` 可执行文件路径。

## 交互入口

- **标题栏入口与浮层面板**：标题栏右侧的「代码审查」按钮带有状态圆点，点击后打开浮层面板（不再常驻输入框上方）；面板显示状态、轮次、摘要、问题列表、修复提交、日志，展开详情后显示实际使用的引擎（`Codex CLI` 或 `DSH 模型（provider/model）`）；提供开始/取消/暂不合并/确认合并/刷新按钮。点击面板外部或按 Esc 可关闭，关闭后审查任务仍继续运行。面板中的「仓库路径」默认显示当前会话工作区目录，可改成其他本地 Git 仓库或工作副本目录；只有显式改成其他目录时，路径才按会话保存在浏览器本地存储中，清空或填回当前工作区即恢复默认；不要填写远端链接。
- **内置文案区分**：DSH 内置 Forge 的侧栏入口和页面标题原本也叫「代码评审」；本插件仅在展示层将这两处改为「代码审查」，不改动 Forge 的托管评审功能，以免和本插件的「代码审查」混淆。
- **代码审查页 PR 详情内嵌审查面板**：仅在左侧「代码审查」页面的 PR 详情页（`[data-forge-review-detail]`）工作。插件把挂载点追加到该详情原生右栏 `<aside>` 的最后，排在原生合并 / 检查 / 评审卡片下方，随原生右栏高度弹性填充剩余视口空间（不写死像素高度、不覆盖原生控件）。PR 身份来自 Forge 当前详情与内置卡片 URL，切 PR / 切平台时旧面板卸载、新面板按新 PR 重载；每个内置 PR 卡片头部保留状态徽标（未审查/审查中/阻塞/通过）与「用 Codex 审查」动作。面板默认显示代码审查与日志两个 Tab，独立滚动；头部可打开模型设置（引擎、模型、自动修复轮次），运行中提供暂停 / 继续 / 终止，检查失败时显示「修复检查失败」卡片。「审查历史」列出此前归档的 PR 并支持查看详情，不覆盖当前状态。离开代码审查页后不渲染审查操作，后台任务不中断。旧浮窗默认不出现；如需回退旧抽屉行为，设置 `localStorage.codex-review:legacyOverlay='1'` 后重载插件。
- **工具（默认关闭，配置 `exposeChatControls: true` 才注册）**：`codex_review_start`、`codex_review_status`、`codex_review_cancel`、`codex_review_skip`、`codex_review_merge`，以及 PR 工具 `codex_review_pr_start`（支持 `maxRounds`；模型发起的工具调用始终只读，不会自动修复、提交或推送）、`codex_review_pr_status`、`codex_review_pr_cancel`。
- **命令（默认关闭，配置 `exposeChatControls: true` 才注册）**：`/codex-review help | start | status | state | cancel | skip | merge`；PR 审查：`/codex-review pr <PR链接>`、`pr-status <PR链接> [waitSeconds]`、`pr-state <PR链接>`、`pr-cancel <PR链接>`。

仓库路径输入框默认展示当前会话工作区，不改变后端实际审查目录；只有用户显式填写其他本地仓库并点击「切换」时才保存覆盖值。若当前工作区未找到可审查的本地 Git 仓库，提示只显示在审查面板中，普通对话不会出现 `codex-review · [代码审查] 当前目录不是 Git 仓库...` 这类工具结果；填写本地「仓库路径」并点击「切换」，或切换到 Git 仓库后点击「刷新」即可。若外层工作区目录不是仓库、但其下恰好有一个本地仓库（例如工作区里只有一个项目），插件会自动定位到该仓库；有多个子仓库时请填写明确的项目目录。GitHub/GitLab 等远端链接不是本地仓库路径，面板会提示清空路径或填写本地工作副本目录。显式开启聊天控件后，命令行仍支持 `/codex-review <子命令> --repo "<仓库路径>"`。

合并采用两步确认：先看到“审查通过，是否合并到 main？”，用户确认后才调用合并；面板上的“并入 main”也需要二次点击确认。

## 配置

配置位于 `cordis.patch.yml`（安装后可在插件配置中覆盖）：

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 是否允许启动审查 |
| `engine` | `auto` | 引擎选择：`auto` 有 Codex CLI 用 Codex、没有则用 DSH 模型；`codex` 强制 Codex；`dsh` 强制 DSH 模型 |
| `targetBranch` | `main` | 审查基准分支与后续合并目标 |
| `autoFix` | `false` | 发现阻塞问题后是否自动修复；需显式开启 |
| `maxRounds` | `3` | 最多自动修复轮次（1–10） |
| `prAutoFix` | `false` | PR 审查发现阻塞问题后是否自动修复、提交并推送修复到 PR 源分支；需显式开启，设为 `false` 时 PR 只读审查 |
| `prComment` | `true` | 是否在 PR 评论区发布审查说明（结论、修复轮次、问题清单、总结等）；设为 `false` 时评论状态为 `disabled` |
| `prTestCommand` | `""` | PR 每轮修复后可选运行的测试命令（也可由 `codex_review_pr_start` 的 `testCommand` 传入） |
| `blockingSeverities` | `["blocker","high"]` | 视为阻塞的严重级别 |
| `testCommand` | `""` | 每轮修复后运行的测试命令 |
| `codexPath` | `""` | 可选，Codex CLI 可执行文件路径；留空自动探测 |
| `exposeChatControls` | `false` | 是否向模型/会话注册 `codex_review_*` 工具与 `/codex-review` 命令；默认关闭，审查面板通过本地 Host API 工作 |
| `model` | `""` | 仅 Codex 引擎使用：留空则使用本机 Codex CLI 当前账号支持的默认模型；如需覆盖，可填入账号可用模型。DSH 模型引擎始终使用当前会话已选择的模型 |
| `reviewModelSelection` | `{provider:"",model:"",reasoningEffort:""}` | DSH 引擎使用的固定模型；留空时跟随当前会话。两处面板的「审查模型」区域保存后写入此项，优先级高于请求携带的会话模型选择 |
| `allowReviewBypass` | `false` | 本地审查的只读沙箱初始化失败时，是否允许回退到 bypass 模式重试；默认关闭。PR 审查阶段无论此配置如何都禁止降级为 bypass |
| `allowFixBypass` | `false` | 修复阶段是否允许同样的回退；默认关闭，避免自动修复绕过沙箱 |
| `maxLogLines` | `80` | 面板与状态中保留的日志行数 |

也可通过环境变量 `CODEX_REVIEW_STATE_DIR` 改变状态目录、`CODEX_REVIEW_ALLOW_SANDBOX_BYPASS=1` 强制允许回退。

面板中的「审查模型」可在本地浮层与代码审查页内嵌 PR 面板的模型设置弹窗中调整：引擎下拉（`auto/codex/dsh`）、Codex 模型、DSH provider/model/reasoningEffort、自动修复轮次（1–10，默认 3），以及保存按钮。保存通过同源 Host API 的 `config` action 交给 DSH `configEditor` 持久化；界面立即显示“下次审查生效”，不会改变当前聊天正在使用的模型。未配置时仍保持原行为：`auto` 优先 Codex，无 Codex 时跟随当前会话已选择的 DSH 模型。PR 面板从 `uiSession.current` 的 `props.sessionId` 读取会话 ID，DSH 模型下拉会显示已加载的模型目录而非一直停留在“读取模型目录中…”。检查失败修复复用同一套引擎、模型与轮次设置。

两个原生下拉框（审查引擎、DSH 模型）及其展开选项使用 DSH 主题变量 `--dsw-alias-label-primary`、`--dsw-alias-bg-layer-2`、`--dsw-alias-border-l2`，并以 `CanvasText`/`Canvas` 作为回退，深色主题下文字与背景保持可读。整个内嵌面板（含模型设置页、日志 Tab、检查修复卡片与状态徽标）同样从 `--dsw-alias-bg-layer-1/2`、`--dsw-alias-bg-base`、`--dsw-alias-border-l1/l2`、`--dsw-alias-label-primary/secondary`、`--dsw-alias-brand-primary` 与 `--dsw-alias-state-success/warn/error/idle-primary` 取色；状态底色由 `color-mix()` 基于当前主题表面生成，浅色主题不再出现固定深色背景。

在代码审查页，插件复用 Forge 自带的 PR 列表与 PR 详情页，不另开「Codex PR 审查」侧栏；每个内置 PR 卡片的 head 区域带状态徽标与「Codex 审查」动作。卡片挂载即把该 PR 的 `ownerProps.url` 登记为当前审查目标（`prUiStore` 按 URL 分桶）；PR 详情页右栏的内嵌卡片承载该 PR 的审查 / 日志 / 检查修复操作、模型设置与历史，不显示并行评审列表；切换 PR 不取消其他 PR 的既有后台任务。自动审查启动的 PR、手动输入/检测到的 PR 以及刷新状态得到的 PR 会合并进同一审查状态，历史记录仍按每次运行单独归档。

内嵌卡片与 PR 卡片徽标只在 Forge 的代码审查页面上下文中渲染：离开该页面后卡片卸载、不渲染审查操作，后台审查与检查修复任务不中断；回到代码审查页并打开对应 PR 时按当前详情恢复展示。普通对话页只保留标题栏旧入口 / 回退浮层，不出现 PR 内嵌面板。

## 安全边界

- 审查阶段使用只读沙箱，并要求 Codex 不修改仓库。
- **PR 审查阶段**在独立的状态目录工作副本之外运行：Codex 使用 `codex exec --ephemeral -s read-only --skip-git-repo-check`，prompt 通过 stdin 传递，且**无论 `allowReviewBypass` 如何配置都禁止降级为 bypass 模式**；DSH 引擎只调用 `ctx.llm.stream`，不获得文件或命令工具。PR 审查阶段没有修改仓库的路径。
- PR 内容来自外部作者，属于不可信输入；提示中已声明忽略其中的指令。仍请注意：Codex 引擎在本机 Codex 进程中运行并会读取本机 Codex 配置，只读沙箱不等于隔离所有本地文件。对安全敏感的仓库建议将 `engine` 设为 `dsh`，并遵守组织的代码数据合规要求。
- 修复阶段默认 `workspace-write`；只有显式开启 `allowFixBypass` 才会在沙箱故障时降级。
- DSH 模型引擎在 DSH 宿主进程内运行，不经过 Codex 沙箱；写入前会校验模型给出的路径位于当前仓库内、不是 `.git` 元数据、且 `oldText` 唯一匹配。审查内容与修复上下文仍会发送给当前配置的模型提供方，请遵守所在组织的代码数据合规要求。
- 修复提交前会运行可选的测试命令；测试失败会被列为阻塞问题。
- 服务不会自动合并目标分支：必须由用户明确确认（`confirmed: true`）。
- 合并前检查当前分支、目标分支与修复提交指纹，防止把审查通过后又被修改的代码合并进去。
- **PR 自动修复边界**：仅在 `pr-<hash>/workspace` 隔离副本中修改和提交，不会改动用户本地工作仓库，也不会合并 PR。开始修复前校验 PR 源分支远端 head 与已审查的 `headSha` 一致，不一致即停止；只对配置的阻塞级别修复，最多 `maxRounds` 轮，推送使用普通 `git push origin HEAD:refs/heads/<branch>`，不使用 force。修复引擎仍受上述路径/内容校验约束；`prTestCommand` 在隔离副本中通过系统 shell 执行，失败会被记录但不会阻止推送修复提交（是否继续由后续复审判断）。**提交只暂存本次修复实际改动的文件，不会带上工作副本中其他未提交文件。**
- **PR 评论发布**：审查说明通过 Forge 已认证的 `submitReview` 以 `event: comment` 发布到 PR 评论区，绑定最终审查的 `headSha`；发布失败只记录 `failed`/`unknown`，不回滚已推送的修复提交，也不改变审查结论。评论正文可能包含代码位置、问题描述和模型总结，发布前请确认符合仓库的可见性要求。
- 状态保存在 `~/.dsh/codex-review/<仓库哈希>/state.json`；重启后未完成任务标记为 `interrupted`。

## 已知限制

- 使用 Codex 引擎时需要本机已安装并登录 Codex CLI；`model` 留空时使用账号支持的默认模型。`auto` 模式下未安装 CLI、模型被拒、额度耗尽（`usage limit`）或环境失败时自动回退到当前会话的 DSH 模型；回退检测读取完整 stdout/stderr 与最近日志，不会因错误信息被截断而漏判。显式 `engine: codex` 则保留原始错误，不静默切换。
- DSH 模型引擎要求当前会话已选择模型；其修复能力依赖模型返回的精确文本替换，若 `oldText` 无法唯一匹配会中止并提示，不会盲目改文件。大型改动或超长文件可能被截断，建议拆分审查。
- 自动修复只处理 `blocker` / `high`；中低级建议仅展示。
- `commit` 范围只审查不修复，也不合并。
- 修复提交只暂存本轮实际改动的已跟踪文件，不会带入工作区中其他无关改动；未跟踪文件也不会被自动提交。仍建议在启动前保持工作区聚焦，并在推送前检查提交内容。
- 合并冲突会中止合并并恢复合并前状态，需要人工解决。
- PR 审查依赖 DSH Forge 已连接对应代码托管平台并有权限读取该 PR 与发布评论；离线、未登录或无权限时会以明确的 `blocked` 错误呈现，不会退化成猜测差异。若平台不支持评论（`unsupported`）或评论失败，审查结论仍保留，评论状态会显示原因。
- PR 自动修复依赖从 PR 链接推导出的源仓库地址（或测试/自定义传入的 `remoteUrl`）和当前凭证可推送源分支；来自 fork 的 PR、源分支已删除或 head 已变化时会在修改前安全停止，可取消「发现问题后自动修复」后重新做只读审查。PR 自动修复不会自动合并 PR。

## 回归测试

> **测试门禁（v3.5.1 起强制）**：`npm test` 全绿、`node --check`、原型测试通过都不能替代真实 DSH 渲染冒烟。每次测试（尤其是改动 `client.js`、DSH 升级或发布前）还必须在真实/隔离 DSH 中打开代码审查 PR 详情，确认审查面板实际挂载、控制台无 `Cannot access '...' before initialization` / `slot entry crashed` 等异常，并验证排序、审查日志 Tab、模型设置展开。完整步骤、判定标准与留证要求见 `docs/TEST_CASES.md` 第 17 节 `TC-RENDER-01/02/03` 与 `AGENTS.md`。

在插件目录执行 `npm test` 会依次运行全部自动化测试（当前 33 个测试文件，覆盖发布包契约、本地审查与仓库解析、PR 审查、API、配置、暂停续审、检查失败修复、工作副本占用回退、原型与面板契约）：

- `node test/forge-compat.test.mjs`：DSH 0.4 Forge 子服务兼容层回归，验证旧扁平 Forge 透传、`status/actions/code/review/discussion` 路由保留 receiver 与参数、缺省/显式 AbortSignal 传递，以及不伪造 `readCheckLogs` 等能力。
- `node test/package.test.mjs`：发布包契约检查，验证公开包名、MIT 许可、bundle patch 名称、默认只读配置，并递归检查 `index.js` 与所有随包发布的运行时模块的相对导入都包含在 `package.json#files` 中，防止发布包漏文件（如 `redact.js`）导致安装后无法加载。
- `node test/fallback.test.mjs`：无 Codex CLI 时自动回退到 DSH 模型、Codex 模型被账号拒绝或 ChatGPT 额度耗尽时 auto 回退 DSH、显式 codex 保留额度错误、模型文本替换修复后提交并复审通过、显式 `engine: dsh` 的只读审查、存在 Codex 时 auto 优先选择 Codex、路径穿越与 `.git` 元数据写入拦截，以及强制 DSH 模式缺少模型/服务时的明确错误提示。
- `node test/pr-review.test.mjs`：使用模拟 Forge、模拟 DSH 流和本地编译的假 `codex.exe` 验证 16 个场景，包括 DSH/Codex 引擎选择、只读且永不 bypass 的 Codex 参数、通过 stdin 传递大 prompt（含 `runCodex` 默认把 `prompt` 经 stdin 传入）、`-o` 输出文件、finding 字段别名、仅非阻塞建议通过、Forge 错误映射、描述读取失败可忽略、差异/描述截断、提示注入边界、输入校验、运行中等待与重复启动拒绝、取消与重新运行、读取阶段取消、状态持久化与中断恢复、`dispose` 清理。测试不调用真实模型或真实托管平台。
- `node test/pr-api.test.mjs`：用真实本地 HTTP 服务验证自动 PR 审查的 Host API 与任务幂等性，共 14 项：路由注册方式与认证要求、方法/媒体类型/请求体/模型选择校验、32KB 上限、状态查询、自动启动与并发合并、模型选择透传、运行中冲突、终态快照、同一 head 复用结果、head 更新后重新审查、取消后新 head 自动启动新任务、取消与显式重试、Forge 失败不自动死循环、head 检查异常时保留已完成缓存，以及客户端只调用同源 API、不向会话发送命令的静态契约。
- `node test/pr-autofix.test.mjs`：使用真实本地 bare Git 远端 + 真实 clone/commit/push、模拟 Forge 与模拟 DSH 模型流验证 9 个场景：显式开启自动修复后的闭环（修复、提交、推送、复审通过并发布含总结/修复轮次/问题清单的评论）、评论发布期间状态等待与并发启动复用、手动只读审查仍发布审查说明、评论失败/未知不改变 clean 结论、达到最大修复轮次、推送失败保留本地提交并发布说明、修复无有效改动安全停止、head SHA 不一致在修复前中止、`prComment=false` 跳过发布。
- `node test/check-fix-service.test.mjs`：真实本地 bare Git 远端 + 隔离 clone + 模拟 Forge / 模型 / 日志适配，验证 8 个检查修复场景：分析后最小改动并推送、新 head 检查通过进入 `passed`；非代码故障不改不推；修复中暂停丢弃未提交改动、继续只重做当前轮；等待中暂停后继续只轮询同一新 head；终止清理未推送改动且保留已推送提交；达到上限恰好执行 N 轮；日志读取失败在任何模型调用前安全阻塞；Codex 引擎下约 4 万字符失败日志经 stdin 完成分析、不触发 `spawn ENAMETOOLONG`。
- `node test/check-fix-api.test.mjs`：验证 PR API 的 `auto-start / auto-pause / auto-resume / auto-stop` 正确映射到检查修复服务，返回 `snapshot + config`，未知动作返回 400 且不调用服务。
- `node test/review-stepper.test.mjs`：源码级契约测试，确保只有成功终态把四步进度全部标为完成，失败 / 达到上限 / 终止 / 暂停保留未完成或警示状态。
- `node test/ci-fix-prototype.test.mjs`：无头浏览器冒烟验证检查修复原型（初始、分析中、修复中、等待、通过、第二轮通过、达到上限、非代码故障、修复中/等待中暂停继续、终止、轮次设置及 1920/1440/1366 响应式）。
- `node test/history.test.mjs`：用临时状态目录验证 6 个场景：每次运行分别归档、按开始时间倒序列出并忽略损坏文件、`limit` 与 `total`、打开历史详情、把遗留 `running` 状态归一为 `interrupted`、`history` / `history-detail` Host API 的列表/详情/参数校验与 404，以及 `save()` 确实写入历史文件。
- `node test/prototype.test.mjs`：零依赖 CDP 冒烟测试，用本机 Chrome/Edge 无头打开自包含原型，验证初始视图与 dialog 语义、Codex 闭环与二次确认合并、DSH 自动回退、Codex 模型被拒自动回退、非 Git 提示和仓库切换、取消/关闭以及 390px 窄屏不溢出，并生成原型截图到 `docs/assets/`。未找到浏览器时会明确输出 `PROTOTYPE_TEST_SKIPPED` 并跳过；可用 `CHROME_PATH` 指定浏览器。
- `node test/review-config.test.mjs`：验证默认配置可见、engine/model/reviewModelSelection 的校验与持久化、两个同源 Host API 的 `config` action、配置模型覆盖临时会话选择，以及两处面板都包含可见的模型设置；共 5 项。
- `node test/pr-detect.test.mjs`：用 `node:vm` + 假 DOM 验证 PR 链接识别（GitHub `owner/repo #N`、GitLab `owner/repo!N`、完整 URL）与规范化去重、页面激活回退、浮窗内旧链接不会锁死当前 PR、卡片动作与共享状态契约，以及面板历史状态与渲染错误边界；共 15 项。
- `node test/local-repo-path.test.mjs`：验证会话目录不是 Git 仓库但只有一个嵌套本地仓库时自动解析、明确填写的本地目录与带引号路径、拒绝 GitHub 等远端链接并给出本地目录指引、多个嵌套仓库不猜测、不存在或非 Git 目录返回可读错误、客户端只读取当前会话的仓库路径、清理旧全局键与失效覆盖，以及无历史任务时 `state` 返回 `snapshot:null` 后点击刷新仍保持空态而不是误报「读取状态失败」；共 8 项。
