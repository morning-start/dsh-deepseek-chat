# CHAT 对话导出：设计与取证（未实现）

日期：2026-12-12。状态：**P1 + P2 已实现（未实机验收，未发布）**：整段导出与网页内按轮次导出都已完成，剩余实机验收。相关：需求见 [requirements](requirements.md)，当前状态见 [handoff](handoff.md)。

## 1. 目标

CHAT 模式目前只有聊天视图与导航投影，没有导出能力。目标：

- 单个会话可以直接导出为 **Markdown** 或 **JSON**；
- 也可以在一个会话里**按轮次批量导出**（勾选若干「用户提问 + 助手回答」）；
- 保存走官方 `ctx.fileActions`，与现有附件保存同一条通道；
- 保存位置、文件名由用户可见地决定（支持另存为时用 `saveAs`）。

## 2. 已拍板的产品决策

| 决策 | 结论 |
| --- | --- |
| 是否读取正文 | 授权放开，**限定最小范围**：仅用户显式点击导出/进入选择模式时、只读当前会话、只在内存、直接交给保存后即弃；不写日志、不进状态快照、不落盘、不发网络请求、不在后台或模式切换时读取 |
| 入口 | 侧栏「对话」标题行按钮（当前会话）+ 会话行「⋯」菜单「导出此对话」 |
| 轮次选择 | **网页内每条消息旁复选框**（用户选择；比 DSH 弹窗更直观，但脆弱度更高，见 §9） |

由此必须同步改写的既有表述：README 与 [requirements](requirements.md) 的「不读取聊天正文」。新表述统一为「不读取聊天正文；只有在用户显式导出时读取当前会话，读完即弃」。这条不是措辞问题，而是可验证的行为承诺，需在门禁里用源码断言固定（见 §10）。

## 3. 线上证据（本轮实测，非猜测）

2026-12-12 匿名访问 `https://chat.deepseek.com/` 取得当前资源，下载到被忽略的 `artifacts/site-bundles/`（不进 Git）：

- `main.7fa3602dac.js`，1,687,741 bytes，SHA256 `D6DCFF3123DB1D9B5A323D04A6975F9CDC26DC1CE5AD675058733230BA90C91E`
- `main.96f7a8fa3d.css`，372,115 bytes

可依赖的**语义类名**（不含 hash，站点改版也大概率保留）：

| 钩子 | 用途 |
| --- | --- |
| `div.ds-message` | 每条消息的外层包装（React 组件的 `sessionId` / `messageId` 是其 props） |
| `.ds-assistant-message-main-content` | 助手回答正文容器 |
| `.ds-think-content` | 思考过程（深度思考）内容块 |
| `.ds-markdown` / `.ds-markdown-paragraph` / `.ds-markdown-math` / `.ds-markdown-task-list-item` | 富文本正文与段落/公式/任务项 |
| `.md-code-block` | 代码块（已有下载桥在用） |
| `.ds-markdown-code-copy-button` | 代码块复制按钮（可作代码块边界的旁证） |
| `div.ds-virtual-list > div.ds-virtual-list-items` | 消息列表 |
| `[data-virtual-list-item-key]` | 列表项的稳定 key 属性（虚拟列表自身用它做高度缓存） |

必须正视的三个事实：

1. **消息列表是虚拟化的**：bundle 里 `itemMinSize:60`、`itemEstimatedSize:140`，并按 `offsetHeight` 缓存条目高度；CSS 有 `.ds-virtual-list--printable` 与 `itemEstimatedSize` 估算路径。也就是说 DOM 里**只有可视窗口附近的消息**。整段导出必须**滚动采集聚合**，不能假设一次能拿到全文。
2. **用户消息没有专属稳定类**：bundle 里搜不到 `user-message`/`ds-user` 之类。但继续追组件后可以确定它的**渲染形态**（见下表），角色判定有一个可用的结构判据。
3. **站点有 CSS module 的 hash 类名**：标题行 `._2be88ba`、分享按钮 `._57370c5`、用户气泡 `_8.Rq`/`_8.h$` 等。这些是站点自己的构建产物，**不写进导出识别器**。

### 3.1 两类消息的静态判据（本轮新增证据）

两个 `div.ds-message` 使用点（`jsxs)(ps, …)`）分别对应两类消息：

| | 助手消息 | 用户消息 |
| --- | --- | --- |
| 正文容器 | `.ds-assistant-message-main-content`（`l2` markdown 渲染器） | `.ds-collapsible-text`（`vd` 纯文本渲染器） |
| 思考过程 | `.ds-think-content` | 无 |
| 代码块 | `.md-code-block` 等在 markdown 内 | 无（纯文本） |
| 折叠行为 | — | 长文本按 `max-height:192px` + `overflow:hidden` 视觉裁剪，配 `.ds-collapsible-text-toggle-button` |

据此可写**严格判据**（仍以实机确认后冻结）：

- 助手：`div.ds-message` 内存在 `.ds-assistant-message-main-content`；
- 用户：无助手内容容器、且存在 `.ds-collapsible-text`；
- 助手容器优先（它同时是正文容器，最严格），两者都不满足 → 该消息判为「不可识别」，整次导出失败，不猜角色；
- 被折叠的用户长文本**文字仍在 DOM 内**（CSS 只是裁剪可见高度），`textContent` 可取全，导出器显式跳过「展开/收起」按钮。

`.ds-collapsible-text` 是否被站点复用到别处（文件列表、工具输出）尚未确认，因此判据里加了「不存在助手内容容器」这一条否定条件；P0 探测需专门复核这一点。

## 4. P0：必须先做的实机结构探测

写选择器之前需要一次**只回收骨架、不回收正文**的探测：标签名、类名集合、层级深度、子节点数量、可见性、`[data-virtual-list-item-key]` 的**格式**（是否 `${sessionId}:${messageId}` 或序号）、消息条数与角色旁证命中情况。

探测输出**不含任何文字内容**（`textContent` 一律不取，只取长度是否为 0、是否含 `.ds-markdown` 等布尔量）。探测脚本形态沿用仓库既有做法：临时候选构建 + 一个受控入口，产出写入 `artifacts/`（忽略目录），不提交。

要回答的清单：

- [ ] 用户消息与助手消息在 DOM 上的**可判定差异**（结构/类/属性/几何/子节点数）：静态已给出候选判据（§3.1），仍需实机复核；
- [ ] `.ds-collapsible-text` 是否被复用到用户气泡之外（文件列表、工具输出等），以及折叠状态是否影响文字可取性；
- [ ] 一条消息是否恒定只有一层 `div.ds-message`，是否有嵌套（引用、重试、分支）；
- [ ] `[data-virtual-list-item-key]` 的取值格式与稳定性（滚动后是否变化）；
- [ ] 思考过程是否默认在 `.ds-think-content` 内、是否可折叠（折叠后 DOM 是否仍保留文本）；
- [ ] 代码块原文是否可从 `.md-code-block` 直接取（`pre code` 与语言标签）；
- [ ] 图片/附件在消息里的表示（`img` 的 `src` 是否签名 URL、是否有文件名节点）；
- [ ] 生成中的消息如何标记（流式态），以及导出时如何判定「未完成」；
- [ ] 长会话（>200 条）滚动采集时，条目 key 是否单调、是否存在复用/占位节点。

**P0 未完成前不写识别器**，这是本项目的既有规则（禁止猜接口）。

## 5. 交互设计

### 5.1 入口（2026-12-12 按用户反馈重排）

- 侧栏标题行「对话」右侧动作组：`搜索` → `浏览器打开` → `刷新` → **`导出`**（`IconDownloadOutlineRegular`）。**这个按钮只做「导出到工作区」**：菜单先给格式、再给工作区——多个工作区时 `Markdown`/`JSON` 各带一个工作区子菜单；只有一个工作区时菜单顶部是「导出到工作区 · <标题>」，下面直接两项 `Markdown`/`JSON`。没有注册工作区时按钮禁用。
- 会话行「⋯」→「导出此对话」子菜单：`导出为 Markdown`、`导出为 JSON`（都走系统保存对话框）、`按轮次导出…`（进入勾选模式）。点击后先打开该会话（复用现有 `{type:'open',href}`），页面就绪后再执行；不做「后台读一个没打开的会话」。

### 5.2 选择方式

两种落点，互不混用：

- **文件**（会话行）：`导出为 Markdown` / `导出为 JSON` 直接采集保存；`按轮次导出…` 进入下面的**选择模式**。
- **工作区**（标题行）：`Markdown` / `JSON` → 工作区，由 Host 写入 `<工作区>/.dsh-chat/exports/`。

选择模式（在 guest 内实现，见 §6）：

- 每条**用户提问**左侧出现插件自有复选框（按「轮」勾选，勾选后包含其后的助手回答）；助手消息不产生勾选框；
- guest 顶部出现插件自有浮动条：`已选 3 轮 · 全选可见 · 清空 · 导出 Markdown · 导出 JSON · 取消`。勾选数量为 0 时两个导出按钮禁用；窄窗口下浮动条换行；
- **全选可见**只勾选当前已渲染的轮次（虚拟列表外的轮次不在 DOM 里，无法在不滚动的情况下勾选；需要更多时滚动后再点一次或逐轮勾选）；
- 勾选按 `[data-virtual-list-item-key]` 记账，滚动滚出不丢；会话切换或列表容器被替换时清空勾选；
- `Esc` 或点「取消」退出选择模式并清除所有标记与勾选状态；导出发起后由宿主在结束（成功或失败）时统一移除覆盖层；
- 退出 CHAT、切换模式、页面导航、重新加载都会**立即退出选择模式**（与现有 guest 租约生命周期绑定）；
- 选择状态只活在一次选择模式会话内，不持久化。

### 5.3 不做什么

- 不在站点 DOM 里插入可见结构（复选框与浮动条用**插件自有的绝对定位层**，不放进 `.ds-message` 的 React 子树，见 §6.2）；
- 不勾选助手消息单独导出（保持「轮」语义；后续如需再加）；
- 不提供「导出全部会话」，那是官网自带「数据管理 → 导出所有历史对话」的范围。

## 6. 数据通道与 guest 侧实现

### 6.1 与现有下载桥的关系

下载桥（[website-downloads.ts](../src/website-downloads.ts)）把「用户可信点击 → 在 guest 内有界读取字节 → 回主框架严格校验 → `fileActions` 保存」跑通了。导出复用同一套边界，但载荷是**文本**而不是文件字节，差别：

| 项 | 下载桥 | 导出 |
| --- | --- | --- |
| 触发 | 官网自己的下载按钮/菜单 | 插件自己的导出按钮/选择模式 |
| 载荷 | `data:` base64（≤16 MB） | 文本（≤8 MB，UTF-8 计数） |
| 校验 | MIME/文件名/魔数/base64 | JSON schema + 结构版本 + 轮数/字符数上限 + 非法字符 |
| 保存 | `saveAs`/`download` | 同左 |
| 生命周期 | 单次在途，结果只取一次 | 同左，结果只取一次 |

### 6.2 guest 侧

新增 `src/website-export.ts`（纯函数 + 一个序列化进 guest 的入口，和 `manageWebsiteDownloads` 同风格）：

- `manageWebsiteExport(doc, origin, action, mode)`：`install` / `poll` / `dispose`。
  - **选择层**：`document.body` 追加 `div[data-dsh-chat-export-layer]`（`position:fixed; inset:0; pointer-events:none`），每个渲染中的消息 rect 生成一个 `button[data-dsh-chat-export-checkbox]`（`pointer-events:auto`），位置由 `getBoundingClientRect` 计算，`scroll`/`resize`/`MutationObserver`（只观察 `ds-virtual-list-items` 的子节点增删）驱动重排；
  - 勾选状态按 `[data-virtual-list-item-key]` 记账（**不按 DOM 节点引用**），因此虚拟列表滚出滚入不丢选择；
  - `Esc`、浮动条「取消」、页面 `pagehide`、`popstate` 都会 `dispose` 并清空状态；
  - 所有自有节点带 `data-dsh-chat-export-*` 标记，克隆/清理只碰这些节点；站点结构改动时**只读不写**；
  - 采集：`collect()` 先按需滚动遍历列表（见 6.3）把每一轮的 `key → 内容片段` 收集齐，再按勾选顺序输出 `{ schemaVersion, conversation:{title,url}, turns:[...] }` 或 Markdown 文本；
  - 结果对象由 `poll()` 一次性取出（`result` 置空），`dispose()` 释放所有引用。
- 文本转换（`renderMarkdown(block)`）：只依赖 §3 的语义类名与语义标签（h1–h6、p、ul/ol/li、blockquote、table、pre/`.md-code-block`、strong/em/code、a），输出 GFM 子集；**不做** HTML 原样透传。

### 6.3 虚拟列表的滚动采集

- 从当前滚动位置出发，按视口高度 80% 为步长向上/向下遍历，直到列表首/尾；每步等待两帧（`requestAnimationFrame` ×2 或 60 ms），读取新出现的 `[data-virtual-list-item-key]`；
- 以 key 去重，按 key 的原始顺序（或滚动方向 + 序号）还原真实顺序；
- 采集结束把滚动位置**恢复到进入选择模式前的位置**（记录 `scrollTop`）；
- 上限：8 MB 文本 / 400 轮 / 8 秒采集预算；任一超限 → 失败关闭并给出「请缩小范围」提示，不静默截断；
- 采集期间若检测到列表 key 集合不稳定（同一 key 内容变化、出现占位节点）→ 判为「当前页面结构未识别」，放弃导出。

### 6.4 主框架侧

- `web-surface.tsx`：新增命令 `{type:'export-enter'|'export-collect'|'export-exit', format}`，结果经 `bridge.saveWebsiteExport`/`reportWebsiteNotice` 回传；
- `client.ts`：`saveWebsiteExport(payload)` 做严格校验（`parseWebsiteExport`）后，构造
  `{ url:'data:text/markdown;charset=utf-8,', name, mediaType, read: async () => new Blob([text], {type: mediaType}) }`
  交给 `fileActions.save(..., canSaveAs ? 'saveAs' : 'download')`；同一时刻只允许一个导出在途；
- 文本**不进入** `DshChatViewState`（快照里只有 `exporting`、`exportError` 之类枚举/布尔，避免正文被订阅者、日志或 DevTools 快照带走）。

## 7. 导出格式

### 7.1 Markdown

```markdown
# {会话标题}

> 来源：{会话 URL}
> 导出时间：{YYYY-MM-DD HH:mm}
> 范围：整段（{n} 轮）/ 选中轮次（{k}/{n}）

## 用户

{正文}

## 助手

{正文}
```

- 代码块：```` ```{lang} `` ` 包裹 `.md-code-block` 的原文；
- 表格/列表/引用/行内代码/链接按 GFM 输出；公式保留为 `$...$` / `$$...$$`（`.ds-markdown-math` 内有原文则取原文，否则取可见文本）；
- 思考过程**默认导出**（Chat 设置可关，见 §11.4 的默认值变更记录）：每轮思考单独成段（Markdown 折叠块 / JSON `assistant.reasoning`），文件头与 `features.reasoning` 标注「是 / 否」；关闭时完全不写标记，导出与既有行为逐字一致；
- 图片/附件只输出占位标记（方括号「图片」或附件名），不下载、不带签名 URL。

### 7.2 JSON

```json
{
  "schema": "dsh-chat-export/v1",
  "conversation": { "title": "...", "url": "https://chat.deepseek.com/a/chat/s/...", "exportedAt": "2026-12-12T11:44:00+08:00" },
  "scope": { "kind": "turns", "selected": [1, 3] },
  "turns": [
    { "index": 1, "user": { "markdown": "..." }, "assistant": { "markdown": "...", "reasoning": null },
      "codeBlocks": [ { "language": "ts", "code": "..." } ] }
  ]
}
```

- `markdown` 为转换后的 Markdown 文本（不是 HTML）；如需纯文本，`text` 另给（由 Markdown 反推或直接取 `innerText`），避免二次歧义；
- 不含原始 HTML、不含签名 URL、不含会话 id 之外的应用私有状态。

### 7.3 文件名

`{会话标题}-{YYYYMMDD-HHmm}.md|json`；标题做文件名非法字符清理（`\ / : * ? " < > |` 与控制字符 → `_`），去首尾空白与点，最长 80 字符，空标题回退 `chat-export`。

## 8. 失败与降级

| 情况 | 行为 |
| --- | --- |
| 结构未识别（关键钩子缺失/角色不可判定） | 明确提示「当前页面结构未识别，导出暂不可用」，不导出、不猜 |
| 混合结构（部分消息缺正文容器） | 整体失败，提示「有 N 条消息无法读取」 |
| 采集中断（key 不稳定/超时/超限） | 失败关闭，提示缩小范围，不产出半份文件 |
| 有消息正在生成 | 禁用导出并提示「请等待回答完成」 |
| 未选中任何轮次 | 导出按钮禁用 |
| 保存取消 | 静默（与下载桥一致） |
| 保存失败 | 非阻断提示「导出保存失败，请重试」 |
| 非 chat.deepseek.com / 已登出 | 入口禁用，按现有导航状态处理 |

## 9. 风险（按严重度）

1. **复选框层随站点改版失效**：依附 `[data-virtual-list-item-key]` 与 `.ds-message` 两个钩子。缓解：钩子缺失即失败关闭；选择模式可随时退出；不写站点结构。
2. **往站内注入 UI 的伦理/稳定性边界**：本插件此前只做「限定可撤回的 DOM 适配」，本次是把自有 UI 叠在消息层上。要求：只追加、带自有标记、可一键清理、绝不修改站点节点的 class/属性/文本。
3. **虚拟列表带来顺序/完整性风险**：可能出现重复 key、占位节点、滚动期间新消息插入。缓解：key 去重 + 一致性校验 + 失败关闭。
4. **隐私**：正文会经过 guest 内存与主框架内存一次。要求：不进状态快照、不打日志、不进错误信息、不进 `data-*` 属性；导出结果对象在 `poll()` 后立即置空。
5. **长对话性能**：滚动采集是可见的 UI 运动。允许，但必须显示进度（浮动条「正在读取 12/80」）并可取消。

## 10. 测试与门禁计划

| 类型 | 内容 |
| --- | --- |
| 单测（Node） | `parseWebsiteExport` 严格校验（schema、超限、非法字符、轮次越界）；文件名清理；Markdown 生成器对固定片段的快照 |
| 浏览器 fixture | `tests/browser/website-export.fixture.js`：合成 DOM（含 `ds-message`、`ds-assistant-message-main-content`、`ds-think-content`、`md-code-block`、`data-virtual-list-item-key`）→ 覆盖选择层位置、勾选记账、滚动重排、Esc/取消清理、整段与轮次两种导出、结构缺失失败关闭；含 `--negative-control` |
| 源码断言 | 新脚本 `scripts/check-website-export.mjs`：断言「正文只经此通道」——`src` 里除导出模块外不出现 `textContent` 读取消息容器的代码；`DshChatViewState` 不含正文字段 |
| 既有门禁 | 全量 `pnpm check:*` + 构建 + 分发检查不回退 |
| 实机 | 真账号打开一个多轮会话（含代码块/公式/长对话）→ 导出 MD 与 JSON → 打开核对；另测「结构不识别」时提示；不把合成 fixture 写成实机验收 |

## 11. 分批实施

| 阶段 | 交付 | 退出条件 |
| --- | --- | --- |
| P0 | 结构探测（只回骨架）+ 探测报告 | §4 清单全部有答案；冻结识别器选择器 |
| P1 ✅ | 采集 + 转换 + 保存 + 整段导出（MD/JSON） | 单会话整段导出在实机可用；门禁 3 类通过 |
| P2 ✅ | 选择模式（复选框层 + 浮动条）+ 轮次导出 | 勾选/取消/滚动/虚拟列表场景通过；负对照可用 |
| P3 | 文档（README 中英、requirements、architecture、handoff、worklog）+ 候选安装 | 见 [handoff](handoff.md) 验收清单；不自动提交/发布 |

工作量粗估：P1 与 P2 各是本轮改动的主要部分，P0 是唯一必须等实机的环节；P3 按仓库既有发布流程走。

## 11.1 P1 实现落点（本轮）

| 位置 | 内容 |
| --- | --- |
| [src/website-export.ts](../src/website-export.ts) | guest 采集器 `collectWebsiteExport`（严格识别、虚拟列表滚动采集、Markdown 转换、JSON 组装、字节上限）+ 主框架 `parseWebsiteExport` / `parseWebsiteExportFile` / `sanitizeWebsiteExportName` / `websiteExportFile` / `websiteExportScript` |
| [src/website-navigation.ts](../src/website-navigation.ts) | 命令 `{type:'export', format, href?}`；导出不走导航适配器，由 guest owner 单独执行 |
| [src/web-surface.tsx](../src/web-surface.tsx) | `runWebsiteExport`：仅批准源 + 已授权 + 非登录态；`href` 不同则先 `open` 再读；`loading` 在本次手势内有限重试（4s / 带 href 8s）；结构/超限/生成中分别给固定提示；专用 24s 脚本期限 |
| [src/client.ts](../src/client.ts) | `saveWebsiteExport` 二次校验后交官方 `fileActions.save`（`saveAs`/`download`），单次在途，提示只走固定码 |
| [src/ui.tsx](../src/ui.tsx) | 标题行导出按钮 + Markdown/JSON 菜单；会话行「导出此对话」子菜单；`saveWebsiteExport` 桥方法；`WebsiteNotice` 新增导出码（正文不进视图状态） |
| [tests/browser/website-export.fixture.js](../tests/browser/website-export.fixture.js) | 32 项：合成虚拟列表逐轮采集、Markdown/JSON 结构、按钮文本不泄漏、滚动位置恢复、识别失败/超限/生成中失败关闭、载荷与文件名严格校验、保存前二次校验 |
| [tests/website-export.test.ts](../tests/website-export.test.ts) | 8 组 Node 单测：载荷白名单、失败码、UTF-8 上限、文件名清理与码点截断、保存前校验、脚本注入防护 |
| [scripts/check-website-export.mjs](../scripts/check-website-export.mjs) | 上述 fixture（无头 Chrome）+ 12 项源码断言（入口/桥/客户端/批准源/失败关闭/不碰存储与网络/视图状态无正文） |

验证记录见 [handoff](handoff.md)。P2 只在 §5.2 的选择模式上继续，不需要改动 P1 的采集与保存通道。

## 11.2 P2 实现落点（按轮次导出）

| 位置 | 内容 |
| --- | --- |
| [src/website-export-selection.ts](../src/website-export-selection.ts) | guest 覆盖层：`manageWebsiteExportSelection`（install / state / dispose）——每轮用户消息一个自有按钮、顶部浮动条、按条目 key 记账、滚动/尺寸/Mutation 重排、`Esc` 与取消退出、`pagehide` 自清；`WEBSITE_EXPORT_SELECTION_CHANNEL` 固定 console 标记与 `parseWebsiteExportSelectionMessage` 严格解析；`parseWebsiteExportSelection` 校验宿主看到的 `{ok, visible, selected}` |
| [src/website-export.ts](../src/website-export.ts) | `collectWebsiteExport` 新增 `selectionOnly`：从 `window.__dshChatExportSelection.selected()` 取勾选 key，只导出命中的轮次；范围写入 Markdown 头（`选中轮次（k/n）`）与 JSON `scope.kind='selected'`；空勾选返回 `empty-selection`，绝不回退整段 |
| [src/website-navigation.ts](../src/website-navigation.ts) | 命令 `{type:'export-select', href?}` |
| [src/web-surface.tsx](../src/web-surface.tsx) | `runWebsiteExportSelection`（安装覆盖层，`ok=false` 提示未识别）；`prepareExportPage` 抽出「先开再读 + 等就绪」；`exportBusy` 保证同一时刻只有一次导出；console 监听先判选择标记再判快捷键；成功/失败/离开 CHAT 都会移除覆盖层 |
| [src/ui.tsx](../src/ui.tsx) | 标题行菜单与会话行子菜单新增「按轮次导出…」；`WebsiteNotice` 增加 `export-empty-selection` |
| [locale/*](../locale/zh-CN.json) | 新增「按轮次导出…」「还没有选择任何轮次」中英文本；覆盖层自身文案随 `language` 切换中英 |
| [tests/browser/website-export.fixture.js](../tests/browser/website-export.fixture.js) | 52 项：在合成虚拟列表上安装覆盖层、只给用户轮次复选框、计数/禁用态、勾选与取消、全选可见、只导出勾选轮次、勾选滚动后仍有效、空勾选失败关闭、dispose 清理、英文标签、`Esc` 退出、标记与结果的严格解析 |
| [tests/website-export.test.ts](../tests/website-export.test.ts) | 11 组 Node 单测（新增 3 组：标记解析、结果校验、选择脚本只带 action + 语言） |

选择模式的产品取舍：**全选可见**而不是「全选整段」，因为虚拟列表外的轮次不在 DOM 里；这是刻意的，避免为了勾选而强制滚动整段会话。

## 11.3 导出到工作区（P3 增量）

用户追加：导出后希望能直接在“对应的工作区”里用（`@` 引用或当上下文）。实现要点：

| 位置 | 内容 |
| --- | --- |
| [src/workspace-export.ts](../src/workspace-export.ts) | 纯路径策略：`workspaceExportPath`（绝对路径、非盘符根/UNC 根、名字不含分隔符且为 `.md|.json`、结果必须落在业务目录内）、`validWorkspaceExportText`（≤8 MB、无 NUL）、`.gitignore`/目录位置 |
| [src/server.ts](../src/server.ts) | `exportTargets`（仅返回 `{id,title}`）与 `exportChatToWorkspace`（用 `workspaceRegistry.list()` 解析 `path`，`mkdir -p` 后以 `wx` 写入，同名加序号，写 `.dsh-chat/.gitignore`）；`workspaceRegistry` 为可选注入，缺失即 `unsupported` |
| [src/protocol.ts](../src/protocol.ts) | 两个严格描述符；结果 schema 只含 `ok/error`，**不回传绝对路径** |
| [src/client.ts](../src/client.ts) | `listExportTargets` / `saveWebsiteExportToWorkspace`（复用 `websiteRequest` 的 12s 与取消），结果映射为固定提示码 |
| [src/ui.tsx](../src/ui.tsx) | 标题行按钮改为「导出当前对话到工作区」的**格式 → 工作区**两级菜单（单个工作区时一级）；普通文件导出与按轮次导出只在会话行；无工作区时标题行按钮禁用 |
| [tests/workspace-export.test.ts](../tests/workspace-export.test.ts) | 4 组：合法落点、路径逃逸拒绝、根路径拒绝、正文字节上限 |

边界：Renderer 不写盘、不接收绝对路径；Host 只按注册表解析目录，不接受渲染进程传来的路径；多工作区时由菜单选择，单一工作区时直接出现一条。

## 11.4 思考链单独区分（2026-12-12 实现）

| 位置 | 内容 |
| --- | --- |
| [src/website-export.ts](../src/website-export.ts) | `skipClass` 含 `ds-think-content`（正文剔除，覆盖"嵌在正文容器内"的形状）；`plainText` 从 root 子节点起遍历，以便直接读被剔除的容器本身；`collectWebsiteExport` 第 9 个参数 `reasoning`；JSON `assistant.reasoning` 与顶层 `features.reasoning`；Markdown 折叠段与文件头标记；两态 `included / none`（2026-12-12 由三态收窄，见下） |
| [src/web-surface.tsx](../src/web-surface.tsx) | 从快照读 `exportReasoning` 并传入脚本（默认值 `true`） |
| [src/preferences.ts](../src/preferences.ts) / [preferences-schema.ts](../src/preferences-schema.ts) | `exportReasoning: boolean`，默认 `false`，解析只在 `=== true` 时为真 |
| [src/ui.tsx](../src/ui.tsx) | Chat 设置「导出思考过程」开关（官方 `Switch`） |
| [tests/browser/website-export.fixture.js](../tests/browser/website-export.fixture.js) | 12 项思考用例：开关关/开、嵌套在正文内、无思考、三种标记状态、关态一致性 |
| [scripts/check-website-export.mjs](../scripts/check-website-export.mjs) | 接线扫描（四层、预算 0）+ 提示码闭集 + 思考相关源码断言 |

判据（现行）：开关关闭时输出与改动前一致且不含任何标记；开启时思考只出现在折叠段/`reasoning` 字段，标为「是 / 否」；没有思考钩子仍导出成功（标「否」）；正文读不到才整份失败。

**默认值与状态数变更（2026-12-12，按用户要求）**：开关改为**默认开**；同时把三态收窄为两态。理由：默认开启后，"页面没有 `.ds-think-content`"既可能是站点改版，也可能只是这轮模型没思考，二者的 DOM 证据无法区分；保留 `unrecognized` 会让每个普通会话都被标成"结构未识别"。若将来找到"页面确实提供思考能力"的稳定证据（例如 composer 的深度思考开关，需一次实机只读探针），可恢复第三态。

## 12. 待定

- ~~思考过程是否导出~~（已决定：**默认开**，Chat 设置可关；见 §11.4）；
- 是否需要「仅导出回答」的第二个勾选维度；
- 是否在浮动条显示文件大小预估；
- 选择模式的进入方式是否还要支持快捷键（避免与现有切换快捷键冲突）。