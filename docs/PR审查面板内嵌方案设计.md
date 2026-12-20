# PR 审查面板内嵌方案设计

> 状态：**历史设计文档（v3.0.1 草案，已被当前实现取代）**。当前发布版（1.0.0）不再注册独立右侧栏 tab，而是通过 `shell.overlay` + `ReactDOM.createPortal` 把双 Tab 审查面板内嵌到 Forge PR 详情原生右栏 `<aside>` 内；默认只读（`autoFix`/`prAutoFix` 为 false），运行中支持暂停/继续/终止、检查失败修复、主题自适应与真实日志。本文中关于右侧栏 tab、`sidebarRight.openTab`、抽屉和旧默认值的描述仅作历史记录；以 [README](../README.md) 与 [PRD](./PRD.md) 为准。
> 背景：用户提出「不要浮窗，直接放在 PR 的界面里；换一个平台/PR 相当于切页面，数据重新载入」。

---

## 1. 结论摘要

**用户的方向是对的，而且能从根上解决当前「切换 PR 后浮窗不变」的问题。**

- 浮窗（`shell.overlay` / `PrOverlay`）是 **root scope 常驻组件**，不随 PR 详情页重新挂载；它拿不到「当前 PR」这一输入，只能靠 DOM 嗅探反推，于是会卡在旧 PR（现场案例：已切到 `ivops-stack#45`，浮窗仍显示 `sylvianxiao2/NovoWork/pull/3`，连嗅探都命中了自己面板里的链接）。
- 页面级组件随 PR 详情页重新挂载，"当前 PR" 作为挂载参数直接传入，**不需要嗅探、不需要跨 PR 同步状态**。

**但有一个 DSH 特定约束**：PR 详情主区域对外只暴露 `forge.review.conversation` 一个 slot，且它是 `single` + `shadows-shipped-ui`（接管会遮蔽出厂对话区），并不提供"往 PR 概要/变更区插一块自定义面板"的 slot。因此不能完全照字面"塞进 PR 详情正文"，需选一个既在 PR 上下文里、又安全可插的落点。

**推荐落点：PR 卡片头部状态徽标 + 右侧栏「代码审查」专属 tab。**
- PR 身份直接取自 `forge.change-request.card.actions` 的 `ownerProps.url`，**彻底删除 DOM 嗅探**。
- 右侧栏 tab 与 forge 自带的 `forge/review`、`forge/changes` 并列，用户切 PR 时它跟随会话重新载入，符合"切页面即重载"的心智模型。
- 浮窗可在验证后下线（或保留为兼容开关，默认关闭）。

---

## 2. 为什么会不同步（根因回顾）

| 环节 | 现状 | 后果 |
|---|---|---|
| 挂载点 | `shell.overlay`（root scope，常驻） | 切 PR / 切会话不重新挂载 |
| PR 身份 | `detectCurrentPrUrl()` 遍历 DOM 找 `/pull/N` 链接 | 命中浮窗自身链接 → 卡在 `NovoWork/pull/3` |
| 数据 | 宿主 `review-service.js` 的 `prJobs` Map **已按 PR keyed**（`resolvePr(url)` 规范化，1334–1366 autoStartPr、1814–1829 statusPr） | 数据层是对的，错的只是 UI 层身份来源 |
| 触发 | 弹窗内「取消审查/刷新状态」写了 `prJobs`，但重渲染的是浮窗自己 | 出现"状态变了但审查详情没更新"的割裂 |

结论：**数据层无需改，改的是 UI 挂载点与身份传递方式。**

---

## 决策记录（2026-12-18）

- ✅ 交互落点：采用「右侧栏代码审查 tab + 卡片状态徽标」方案（用户看过原型后确认）。
- ✅ 旧浮窗：**保留开关过渡一段**——保留 `shell.overlay` 浮窗代码，但默认关闭；需要时通过配置开关切回旧行为，观察一段时间、确认新 tab 稳定后再移除。

### 浮窗开关设计（对应第 2 条决策）

- 配置项：`legacyOverlay: boolean`，默认 `false`，加入 `index.js` 的 Config schema（与 `exposeChatControls` 同级）。
- **关闭（默认）**：不注册 `shell.overlay`，审查面板只在右侧栏 tab + 卡片徽标中呈现——这是切 PR/切平台不再卡旧 PR 的关键。
- **开启**：恢复 `shell.overlay → PrOverlay` 注册，行为与现状完全一致，作为回退/对照路径。
- 开关放在插件配置而非界面上，避免普通用户误触；面向需要回退的调试/观察场景。
- 过渡期结束条件：右侧栏 tab 在「切 PR / 切平台 / 多会话」验收全部通过后，删除开关字段与浮窗相关代码（见 §4.5 阶段 3）。

> **实施修正（2026-12-18）**：client 插件的 slot 注册在同步 `apply(ctx)` 阶段完成，无法在注册 `shell.overlay` 前等待异步的 config RPC；为保持「默认不注册浮窗」的确定性，实际实现把开关落在浏览器 `localStorage` 键 `codex-review:legacyOverlay`（值为 `'1'` 时开启），未改 `index.js` Config schema。效果与设计一致：默认关闭、开启即回退旧浮窗。这是面向调试/观察的隐藏开关，符合「不放界面、避免误触」的初衷。

> 可行性佐证：实测 slot 树中 `sidebar.right.pane.tab` 与 `.title` 的 occupants 已包含 `registerUi` 注册的 `@deepseek-ai/dsh-experimental-client-ui-forge/review` 与 `/changes`——插件注册右侧栏 tab 类型是可行的；本插件复用同一机制注册 key=`codex-review`（spike 阶段先验证第三方插件调用 `registerUi` 的入口，见 §6 风险 2）。

### 界面位置说明（「右侧这部分功能显示在哪里？」）

用户曾贴出 PR 详情页右侧的「无冲突 / 检查 / 评审」面板截图提问。这里明确两者关系，避免歧义：

- **截图这块是 forge 自带的「审查」tab 内容**：依据实测 slot 树，`sidebar.right.pane.tab` 下已注册 `@deepseek-ai/dsh-experimental-client-ui-forge/review`（审查）与 `/changes`（变更）两个出厂 tab；截图的「无冲突/检查/评审」即「审查」tab 的评审概览。
- **新面板不替换它**：审查面板是在**同一排右侧栏 tab 标签里新增第三个 tab「代码审查」**，与「审查」「变更」并列，排成 `审查 | 变更 | ● 代码审查`。
- **切换效果**：点开「代码审查」tab 后，右侧栏内容区从「无冲突/检查/评审」切换为审查面板（PR 身份、状态、问题清单、日志、操作）；卡片头部的状态徽标负责提示状态，用户点该 tab 查看详情。
- **定位依据的边界**：上述「截图=审查 tab」由 slot 注册数据 + 截图内容推断，未在真实界面逐点核对（读取窗口需桌面访问批准）；实施 spike 时需在真机确认 tab 位置与 key 对应关系。

## 3. 可选落点对比（基于实测 slot 树）

| 落点 | Slot | scope / 风险 | 能否直接拿 PR 身份 | 评价 |
|---|---|---|---|---|
| PR 详情主区域对话区 | `forge.review.conversation` | session / `single`, `shadows-shipped-ui` | ❌ 仅 `headline`, `onWorkspaceSelected` | 会遮蔽出厂对话，**不推荐**做完整面板 |
| PR 卡片头部按钮 | `forge.change-request.card.actions` | session / `list`, `none` | ✅ `ownerProps: { url, ref, headSha, state }` | 权威身份源 + 状态徽标入口，**强烈推荐** |
| 变更页工具栏 | `forge.changes.toolbar` | session / `list`, `none` | ❌ 无 url | 适合放"开始审查"按钮，非面板主体 |
| 右侧栏 tab（body） | `sidebar.right.pane.tab` + `.title` | session / `keyed`, `none` | ⚠️ body 无 url；tab key 开放 | 完整面板主体，**推荐**（与 forge/review 并列） |
| 独立主面板 | `main` keyed | root / `shadows` | ❌ | "切页面"反而脱离 PR 上下文，不推荐 |
| 浮窗（现状） | `shell.overlay` | root / `none` | ❌ | 问题根源，下线 |

> `forge.review.detail` 是 factory/root slot，唯一子槽就是 `forge.review.conversation`；没有"PR 概要区/变更区"的可插 slot。这是必须接受的约束。

---

## 4. 推荐方案详细设计

### 4.1 用户视角交互流程

1. **PR 列表 / 详情卡片头部**多出一枚状态徽标（复用现有 `PrCardAction`，升级为状态按钮）：
   - 未审查：灰色「用 Codex 审查」
   - 审查中：蓝色「审查中 · N 轮」
   - 有阻塞项：橙/红色「N 项待修复」
   - 通过：绿色「审查通过」
2. 点击徽标 → 右侧栏切到 **「代码审查」** tab（与 `forge/review`、`forge/changes` 并列），展示：
   - 当前 PR 标识（来自传入 url，不再嗅探）
   - 审查状态、阶段、轮次、问题清单、日志
   - 「重新审查 / 刷新状态 / 停止」操作（沿用现有 host RPC）
3. 切 PR / 切平台 → 新会话 → 卡片与 tab 重新挂载，按新 url 加载；**不再出现"切了 PR 面板没变"**。

### 4.2 PR 身份来源与传递（关键机制）

- **权威来源**：`forge.change-request.card.actions` 的 `ownerProps.url`（还有 `ref/headSha/state`）。这是 forge 渲染卡片时传入的规范链接，无需任何 DOM 查询。
- **传递到 tab**：新增模块级 `prContextStore`：

```ts
// key: sessionId, value: { url, ref, headSha, state }
type PrContext = { url: string; ref: ChangeRequestRef | null; headSha: string | null; state: ChangeRequestState | null };
const prContextStore = new Map<string, PrContext>();
// 简化的订阅原语（可用 useSyncExternalStore 或 useState+useEffect）
```

  - **写入方**：`PrCardAction` 组件在 `useEffect([sessionId, url, ...ownerProps])` 中 `prContextStore.set(sessionId, ownerProps)` 并通知订阅者。
  - **读取方**：右侧栏 tab body 用 `usePanelInfo()` 或标准 props 里的 `sessionId` 订阅 `prContextStore.get(sessionId)`。
  - **为什么按 sessionId 分桶**：DSH 中 PR 详情页绑定在"该 change request 的 chat tab 所在的 Session"上（`forge.review.conversation` 的定义即如此）。切 PR = 通常切 Session = slot 重挂载 = 读新桶，天然重载。
  - **兜底**：即便 forge 复用同一 Session 显示不同 PR，`PrCardAction` 的 deps 变化也会覆写桶并通知 tab 刷新——不依赖"一定切 Session"这一假设。

> ⚠️ **待实测**：一个 Session 内是否会同时渲染多个 PR 卡片（若会，多个 `PrCardAction` 争写同一桶，需要按 `url` 而非 `sessionId` 分桶，并由 tab 的激活 PR 决定读哪个）。第一版按 sessionId 实现，验证后调整。

### 4.3 组件拆分与代码映射

现有代码（`codex-review/client.js`）：

| 位置 | 现状 | 改造 |
|---|---|---|
| 2470–2495 `activate` | 注入 `conversation.session.header.utilities`(Trigger)、`shell.overlay`(PrOverlay)、`forge.change-request.card.actions`(PrCardAction) | 新增 `sidebar.right.pane.tab` + `sidebar.right.pane.tab.title` 注册，key=`codex-review` |
| `PrCardAction` | 固定文案「用 Codex 审查」，无状态 | 用 `ownerProps` 渲染徽标 + 写入 `prContextStore` |
| `PrOverlay` | 浮窗，含 `detectCurrentPrUrl` 嗅探 | 下线（或开关控制），面板 UI 抽成 `ReviewPanel` 共用 |
| 2462–2467 全局探针 | 暴露 `detectCurrentPrUrl` 等 | 删除嗅探相关；如需调试探针，改为导出 `prContextStore` 快照 |

新增：
- `ReviewPanel`（共享 UI，供右侧栏 tab 使用；原浮窗内容搬运）
- `PrReviewTab`（body）+ `PrReviewTabTitle`（chip 标题，带状态色点）
- `prContextStore`（按 sessionId 分桶的订阅原语）

宿主侧 **不改**：`review-service.js` 的 `prJobs`、`resolvePr`、`autoStartPr`、`statusPr`、host RPC（例如 `codex_review_pr_status`）原样复用。

### 4.4 "切页面即重载"在 DSH 里的对应

用户的比喻成立，但要精确化：

- DSH 里没有"PR 网页"，PR 详情页是 forge 在会话的 chat tab 里渲染的 **review detail**，绑定到一个 Session。
- 因此"切 PR/切平台"≈ **切 Session**。session-scope slot 随 Session 挂载/卸载 → 状态天然隔离。
- 我们的 `prContextStore` 按 sessionId 分桶，正是把这一语义显式化；不依赖 forge 内部是否复用 Session。

### 4.5 浮窗下线策略（渐进）

| 阶段 | 动作 | 回退 |
|---|---|---|
| 1 | 新增右侧栏 tab + 卡片徽标；浮窗代码保留但默认不注册（`legacyOverlay=false`，默认关闭，即用户「保留开关过渡一段」） | 打开 `legacyOverlay=true` 即回旧行为 |
| 2 | 验证切 PR / 切平台 / 多会话场景 | — |
| 3 | 过渡期结束后移除开关、`shell.overlay` 注册、`PrOverlay`、`detectCurrentPrUrl` | 如需回滚则 revert commit |

---

## 5. 数据流

```
forge 渲染 PR 卡片
  │ ownerProps {url, ref, headSha, state}
  ▼
PrCardAction ──写入──▶ prContextStore[sessionId] ──订阅──▶ PrReviewTab (sidebar.right.pane.tab)
  │                                                        │
  │ 点击徽标 → 激活 tab                                     │ host.call('codex_review_pr_status', {url})
  ▼                                                        ▼
状态徽标（卡片头部）                                  ReviewPanel（状态/问题/日志/操作）
                                                             │
                                                             ▼
                                              review-service.js prJobs[resolvePr(url)]
                                              （按 PR keyed，已就绪，零改动）
```

---

## 6. 风险与待验证项

1. **一个 Session 是否只对应一个 PR 卡片** —— 决定 `prContextStore` 按 `sessionId` 还是按 `url` 分桶（见 4.2 ⚠️）。
2. **"从卡片按钮程序化激活右侧栏 tab"的 API** —— 早期实测 `layout` Service 只有 `selectPanel/openRightbar/closeRightbar`，无法按 key 激活 tab，设计阶段一度退化为「徽标只反映状态、用户自行点右栏 tab」。**实施修正（v3.0.1）**：从 ui-sidebar-right 源码确认存在 `sidebarRight` Service，其 `openTab(kind, options?)`（service.ts:267/424）可按 kind 打开 tab；该 Service 与 `sidebarRightTabs` 一样由 `ctx.reflect.provide` 提供（index.ts:186），不参与 inject 追踪，需 `ctx.get('sidebarRight')` 取得。现 `createPrCardAction` 点击后调用 `sidebarRight.openTab('codex-review')`，直接打开并切到审查 tab（见 client.js `openRightReviewTab`），不再依赖用户从右栏「+」号菜单寻找。若 `ctx.get` 尚未就绪，按钮仍会登记/选中 PR，只是不打开 tab，并有 console.warn 提示。
3. **切 PR 是否一定切 Session** —— 已用 `prContextStore` + deps 覆写兜底，不阻塞设计；但需在验收场景中实测确认。
4. **状态徽标的实时性** —— 卡片按钮需订阅现有 host 状态推送（或轮询 `codex_review_pr_status`），避免徽标滞后。
5. **非 PR 会话也会出现 tab** —— `sidebar.right.pane.tab` 是静态注册；tab body 应显示「当前会话无关联 PR」空态，避免困惑。
6. **国际化 / 主题** —— 沿用 `locale` Service（t()）与主题 token，不硬编码颜色文案。

---

## 7. 验收标准

- [ ] 在 PR #A 打开代码审查 tab，切到 PR #B（同平台）→ tab 显示 #B 的 URL 与状态，不再显示 #A。
- [ ] 从 GitHub PR 切到 GitLab PR（跨平台）→ 同上，无残留。
- [ ] 卡片徽标颜色/文案与审查状态一致（未审查/审查中/阻塞/通过）。
- [ ] 在 tab 内点「重新审查/刷新状态」→ 面板与徽标同步更新。
- [ ] 整个流程中 DOM 中不再出现基于 `/pull/N` 链接的当前 PR 嗅探（代码层面删除 `detectCurrentPrUrl` 调用）。
- [ ] 非 PR 会话打开右侧栏，tab 显示友好空态，不报错。
- [ ] 旧浮窗默认不出现；开关打开时仍可工作（阶段 1）。

---

## 8. 备选方案（若推荐方案受阻）

- **B. 对话区顶部内嵌状态条**：用 `forge.review.conversation` 在出厂对话区前追加一块状态条（不遮蔽出厂 UI 的前提下，需确认 slot 是否允许并行渲染）。比右侧栏更"在 PR 界面里"，但空间小、能力有限。
- **C. 变更页工具栏抽屉**：`forge.changes.toolbar` 放按钮，点击后在变更页内展开面板。更贴近"变更"上下文，但仍接近浮窗形态。
- **D. 独立主页面**：`main` keyed 注册完整页面。最彻底但脱离 PR 上下文，与用户"放在 PR 界面里"的诉求相悖。

---

## 9. 建议实施顺序

1. 先做**挂载点与身份传递**的 spike：注册右侧栏 tab + 卡片徽标，只显示 `ownerProps.url` 原文，验证切 PR/切平台是否自动重载（验证风险 1、3）。
2. 通过后再搬运 `ReviewPanel` UI 与 host RPC 调用。
3. 最后做浮窗下线（阶段 1/2/3）。

> 本设计不改动生产代码。确认落点后即可按上述顺序实施。
