# 交接说明（当前快照）

> 本文件只记录**当前**状态与最近一轮工作；历史候选细节见 [handoff-archive](handoff-archive.md)，按阶段的工作记录见 [worklog](worklog.md)，需求/架构/路线见 [requirements](requirements.md)、[architecture](architecture.md)、[roadmap](roadmap.md)。

## 2026-12-16 适配 DSH 0.3.0-rc.3 客户端契约（0.1.1，未发布）

用户要求「适配新的 dsh 插件要求」。运行中的 DSH 由 `$DSH_INSTALL_DIR/package.json` 与 `dsh --version` 双向确认为 **0.3.0-rc.3**；旧声明 `>=0.2.x <0.2.3-0` 会让插件在导入前被拒（`dsh_plugin_release check` 的 `release:compatibility` 直接报 `running 0.3.0-rc.3`）。只改版本号不足以放行，因此按官方升级指南做了四处迁移：

- **版本与依赖**：`engines.dsh`、3 个 DSH peers 统一 `^0.3.0-rc.3`，`engines.node` 跟官方 `^24.22.3 || >=26.13.1`，cordis peer `^4.2.1`；全部 DSH 开发 SDK 升到 0.3.0-rc.3（含 cordis 4.2.1、schemastery 3.20.1），React/React DOM 与 `@types/react(-dom)` 升到 19。
- **模块边界（guide `v0.2.3-alpha.2/client-packages-dynamic-plugins`）**：`ui-slots`/`ui-primitives` 在 0.3 是 `immediately` 动态插件包，包根只剩空 Host 入口。值/类型导入改成 `<包名>/client`，`dsh.client.external` 只列 `@deepseek-ai/dsh-client-ui-primitives/client`，baseline 收回 6 个键；`scripts/client-contract.mjs`、`build.mjs`、`check-artifact.mjs` 及其 9 个 fixture 解析器/import 正则同步。
- **React 19（guide `react-19-client-runtime`）**：`inert` 变布尔属性——`<section>` 与 `<webview>` 的交互锁由 `inert=""` 改为 `true`，否则抽屉打开时 guest 仍可获焦（bootstrap fixture 的「drawer interaction lock」项在改动后先红后绿）。
- **SDK 契约检查**：`SlotRegistry` 0.3 起由 renderer 包导出，`check:sdk-contracts` 改为依次执行官方 ui-slots 与 renderer 的真实浏览器工厂再取注册表；11 项断言（含设置图标座、`shell.*`/`main` slot、Browser bridge）全部通过，说明插件的 slot 用法未被 0.3 破坏。
- **工具可移植性**：无头 fixture 在未设 `CHROME_PATH` 时按平台标准安装位置探测 Chrome（新增 `scripts/chrome-path.mjs`，替换 10 处 `google-chrome` 硬编码）。本机此前这些检查一律 `spawn google-chrome ENOENT`。

**本轮验证结果**

- 官方门禁：`dsh_plugin_check` 0 fail / 3 既有 warn / 19 pass；`dsh_project_check` 12/12；`dsh_plugin_release check` 11/11（无阻塞项）。
- `dsh_plugin_release rehearse` 在沙盒 `rc3-check` 完成真实 tarball 安装与组合；随后 `dsh_sandbox start` + `dsh_plugin_ui` 断言：页面无控制台错误、`#root` 挂载、切换器渲染且 **HARNESS 为默认、无桌面桥时 fieldset disabled、CHAT 未被选中**。沙盒为 `dsh web` 形态，没有 Electron webview。
- 项目回归：`pnpm typecheck`；`release:prepare` + `check:distribution`（40 编译文件 / 4 共享模块）；`check:compatibility`（17×4）；`check:sdk-contracts`（11）；`check:window-contracts` / `check:website-links` / `check:website-guest`（14）/ `check:website-export` / `check:website-header` / `check:website-text-avatar`（40）/ `check:sidebar-scroll` / `check:switcher-alignment` / `check:sidebar-022` 全绿；`check:website-bootstrap`（74 项，无失败）+ `--negative-control` 通过；`check:website-header --negative-control` 通过；`check:window-recognition-headless --quick`（119 项，exit 0）；`check:website-downloads` 全绿。
- **仍红（均为既有、与本轮无关）**：`check:sidebar-rows` 的「row height matches the native 32px session row」（Windows 字体/几何）；`check-presentation-settings-browser` 的「settings inputs, selects and buttons share one control height」——0.3 官方 `Button.md` 是 36px、`Input` wrap 32px，而插件设置区用自有 `--dsh-chat-control-height:34px` 归一到 34，fixture 的替身按 36px 渲染。修这条需要改视觉规格（34→36）并同步 fixture 期望，属产品决定，本轮未动。
- 实机未验证：桌面端重开后 CHAT/HARNESS 实际切换、官网登录与登录记忆、原生拖拽/圆角、另存为对话框、以及 CHAT 内 primary+N 是否仍被接管（0.3 的 gesture context 不再文档化 `source:'webview'`，适配器现对未知 context 透传）。

**状态**：`package.json` 仍为 `0.1.1`——注意 npm 上**已存在** 0.1.1（2026-12-12 发布，0.2 契约构建），本轮 0.3 适配与它同号不同内容，**下次发布必须用 0.1.2**；按规则开发期不因改动加号，改号随发布进行。`lib/` 已按新源码重建；Git 已提交（见 worklog）。只读取证副本移出仓库到 `%TEMP%\dsh-deepseek-chat-reference-0.3.0-rc.3\` 与 `%TEMP%\dsh-deepseek-chat-sdk-0.3.0-rc.3\`——放在 `artifacts/` 里会让 `docs:links`/`inject:declared`/`depends:bare-name` 扫描第三方 README 与源码并误报。

**rc.4 复核（2026-12-19）**：重新开工时运行版本已是 **0.3.0-rc.4**（`Runtime.getVersion` 与 `dsh --version` 一致），声明 `^0.3.0-rc.3` 仍放行，rc.4 的官方升级索引没有 `v0.3.0-rc.3` 条目（即 rc.3→rc.4 无文档化插件面变更）。据此把开发 SDK 与 `check:sdk-contracts` 的 pin 升到 0.3.0-rc.4，重跑 `pnpm typecheck`、`check:sdk-contracts`（11 项）、`check:compatibility`（17×4）、`release:prepare`/`check:distribution`（40 文件/4 模块）全绿；其余回归矩阵在 rc.4 上逐条复跑：window-contracts、sidebar-022、website-links、website-guest、website-export、website-header、website-bootstrap（含负对照）、website-downloads、brand-notice、switcher-alignment、sidebar-scroll、website-text-avatar、website-new-layout、title-stability、sidebar-search-guard、header 负对照、window-recognition --quick（119 项）全部 exit 0；仍红的只有既有两项（sidebar-rows 32px 行高、presentation 控件高度 34 vs 36）。
- **live Inspect（rc.4 宿主）**：`Config.listConfigs(name='@morning-start/dsh-deepseek-chat')` 返回唯一挂载行 `include:deepseek-chat`，`status: schema`、`packageDir` 指向本仓库，投影 schema 即本插件 `SwitchPreferences`（switchStyle/switchOrder/chatLabel/websiteReleaseDelay/exportReasoning）。这说明 bundle 在 rc.4 上被接受并实际挂载，不是只过了版本门禁。
- **真实宿主页面**：`ego_dsh_open` 打开运行中宿主的 Web UI 后，`fieldset.dsh-chat-modes` 可见且唯一，HARNESS `aria-pressed=true`、CHAT `false`；因为该页面是普通浏览器（无 `dshDesktop` 桥），切换按钮按设计 disabled。Electron 窗口内（有桥）的 CHAT 切换、官网登录与拖拽仍待用户完整重开后验收。
- 本轮没有改动功能语义：仅 SDK pin、`check:sdk-contracts` 的版本常量与文档同步；`lib/` 因 `package.json` 变更重建（产物内容不变，manifest 版本/哈希更新）。

### 2026-12-19 修复品牌词标被裁成「dee」与选中态白块

用户在桌面端截图报两处：左上角品牌被裁到只剩「dee」，CHAT/HARNESS 选中态是纯白块。定位与修复：

- **词标被裁**：`DshChatWordmark` 用一个 `viewBox="0 0 102 24"` 的外层 svg 包住官方 `BrandWordmark`（0.3 的字母画幅是 156×24，起点 x=26），外层视口把画幅压到 102 单位，于是只剩前三个字母。另外官方品牌按钮在 0.3 是 `flex:1 1 0; min-width:0`，只要旁边的切换器占位，它就会被压到 46.5px——单纯放大词标并不能解决。
  改法：外层改成不重设 viewBox 的裁切 `span`（102×24，`overflow:hidden`），官方 svg 按 156×24 原始比例渲染，正好只露出字母（不含 0.3 的 HARNESS 徽标）；再用 `[class*="logoRow"]:not([class*="collapsed"]):has(> .dsh-chat-brand-control-host) > button:first-child{min-width:136px}` 给品牌一个下限（24 徽标 + 102 词标 + 8 内距），rail 收起态不套用。
- **切换器挤占**：`280px` 侧栏放不下「完整词标 + 两个完整文字标签」。切换器宽度逻辑改为在真实 logo row 上检测 `capacity < 两个标签自然宽 + gap`，放不下就自动退化为图标（`denseBrand`），并在 row 变宽后才恢复文字；`sidebarAdapted === false` 仍强制图标。合成 fixture 的行不是原生 `logoRow`，保持文字以便继续测截断逻辑。控制座位由 `flex:1 1 auto` 保持不变，座位宽度仍由行给出，容量计算不依赖按钮自身宽度。
- **选中态白块**：原先 `background:#fff` 在深色主题里像浅色泄漏；中途换成 `bg-layer-3`（65,75,80）又几乎和轨道（rgba(73,81,86,.5) 叠侧栏 ≈ 59,68,72）分不开，等于“没有选中”。最终改用 DSH 自己的选中配对 `--dsw-alias-accent` / `--dsw-alias-accent-ink`——与原生选中会话行实测完全一致（`rgb(167,192,128)` + `rgb(39,46,51)`），深浅主题都由主题提供，不再自造颜色。

实机复核（运行中的 0.3.0-rc.4 宿主页面）：品牌按钮 136px、`scrollWidth === clientWidth`（不再裁切），词标 102×24 完整落在按钮内（右 147 ≤ 152），切换器 72px 图标态、右缘 232 在行内（行右 272），选中态为 `rgb(167,192,128)`/`rgb(39,46,51)`（与原生选中行一致），未选中保持透明 + 主体文字色；截图见 `tmp/brand-row-letters.png`、`tmp/brand-row-accent.png`。收起 rail（56px）时不注入切换器，与既有行为一致。
回归：`pnpm typecheck`、`release:prepare`/分发 40 文件、presentation（仅剩既有控件高度项）、brand-notice、switcher-alignment、sidebar-022、website-bootstrap、sidebar-scroll、search-guard、title-stability、website-new-layout 全绿；`sidebar-rows` 仍只有既有的 32px 行高项。文档同步：中英 README 的切换器条目补了「窄侧栏自动图标」。

### 2026-12-19 性能体检与第一轮优化

实测（不是估算）：

- `lib/client.js` 原来 **1268.7 KB（gzip 209.2 KB）未压缩**，26900 行、550 段注释；V8 冷编译约 18–19 ms。
- 其中 **zod ≈ 740.7 KB（58%）**：单独打包 `import { z } from 'zod'` + 两个最小 schema 就是 740.7 KB（minify 443.3 KB）。client 侧只用到一次 `authorizationSchema.parse`（`acceptAuthorization`），其余 schema 都在 Host。
- Host 侧 `require('zod')` 实测 **132 ms**，而 Host 入口在应用启动时就会加载 `protocol.ts`。
- 常驻轮询：品牌样式恢复 `250 ms`（主窗口，HARNESS 也存在）、导航同步 `200 ms`（快速窗）或 `1200 ms`、下载轮询 `500 ms`；每次都要跨进程 `executeJavaScript`。另有 11 个 MutationObserver（其中若干覆盖 guest 文档子树）。

本轮已改（行为不变的部分）：

- **client 构建开启 minify + 去掉 legal comments** → `lib/client.js` **716.1 KB（−43.6%）/ gzip 163.5 KB（−21.8%）**；`check:artifact` 与 `check:distribution` 仍通过，实机 reload 后切换器正常渲染。
- 样式恢复轮询 250 → **1000 ms**，并在 `document.hidden` 时跳过（`doc.head` 的 MutationObserver 已覆盖 DOM 层丢失，轮询只兜底 CSSOM 禁用）。
- 导航同步空闲间隔 1200 → **2000 ms**（快速窗仍是 200 ms）。
- 下载轮询 500 → **1000 ms**（guest 会把结果留到被读取，见 `website-downloads`）。

验证：`pnpm typecheck`、`release:prepare`、`check:website-bootstrap`、`check:website-downloads`、`check:website-guest`、`check:sidebar-022` 全绿。

未做、需要决策或更大改动：

1. **下载与导航改成事件驱动**：guest 已经有 console 标记通道（导出选择器就是用它回报的），可以让下载/导航变化只在发生时发一条标记，Host 仅在收到标记后短窗轮询，空闲 IPC 从「每秒 1–2 次」降到接近 0。
2. **zod 体积**：typert 注册表用 `z.toJSONSchema()` 投影我们的 codec schema（`materializeSchema` → registry），所以不能换成手写校验；可行方向是 `zod/mini`（需逐条改写 7 个 schema 并验证投影结果）或让 client 只注册 Host 实际用到的那部分，预计还能降 **~400–500 KB**。
3. **内存**：`websiteLifetime` 默认 `retain`，HARNESS 下 guest 仍常驻（一个完整 chat.deepseek.com 应用）。改成默认 `delayed`（例如 120 s）能把「不开 CHAT 也占内存」降下来，但会让再次进入 CHAT 需要重载——属产品取舍，等用户决定。
4. **Host 启动 132 ms 的 zod 加载**：只有把 protocol 的 schema 构造改为懒加载才能省掉；typert 的 `create()` 是同步的，需要单独的实验。

### 2026-12-19 第二轮：zod → zod/mini（大头落地）

上一节的第 2 项做完了，收益比估计更大：

- `src/protocol.ts` 与 `src/website-session-store.ts` 改用 `zod/mini`（`z.string().check(z.minLength(...))`、`z.nullable(...)`、`z.uuid()` 等），wire 契约逐字不变（7 个 descriptor、参数/结果 codec 相同）。
- **client bundle：716.1 → 292.1 KB（再降 59%）；相对最初 1268.7 KB 降 77%。gzip 163.5 → 79.0 KB。** V8 编译从 18–19 ms 降到 **4.8 ms**。
- **Host 启动**：`require('zod/mini')` 55 ms，对比全量 zod 132 ms；`import lib/index.js` 整体 94 ms。
- 校验：新增 `pnpm check:protocol`（`scripts/check-protocol-schemas.mjs`，18 项）—— metadata/authorization/session/targets 的 accept/reject（多余键、小数时区、越界、坏 uuid、超长 token、101 个 workspace、未知 error）全部符合原语义；**19 个 codec schema 全部通过全量 zod 的 `toJSONSchema()` 投影**（typert 注册表正是这样消费，跨副本可用）。
- 回归：typecheck、release:prepare/分发 40 文件、check:artifact、sdk-contracts、website-guest、sidebar-022、brand-notice、presentation（仅剩既有控件高度）、website-bootstrap（含负对照）、website-downloads 通过；实机 reload 后切换器正常（HARNESS 默认、品牌 136 不裁切、图标态），说明 client 侧 mini schema 解析真实 Host 数据没有问题。
- 注意：**Host 进程仍是启动时加载的旧代码**，新 schema 的 Host 侧解析要等你完整重开 DSH 才算实机验证；probe 覆盖了同一批 schema 的语义。

### 2026-12-19 第三轮：轮询事件化（caption 循环，ledger `docs/caption/continue-optimization.md`）

做法：把“空闲/快窗”策略抽成 `src/poll-scheduler.ts`（时钟与定时器可注入），两处轮询改用它——

- **导航**：`did-navigate-in-page`/`did-stop-loading`/`dom-ready` 已经是主要信号，interval 只作兜底；空闲间隔 2000 → **10000 ms**，状态变化/主题/命令/站内导航处 `notify(8 s)` 进 250 ms 快窗。
- **下载**：guest 下载脚本在出现待取下载时发纯标记 `dsh-chat-download:pending`（复用 webview console-message 通道，无载荷），Host 收到才进 250 ms 快窗并持续 5 s；空闲 1000 → **10000 ms**。
- **观察器**：window-drag 的 body/属性两个观察器合成一个（11 → 10 处 `new MutationObserver`）；guest 侧三个观察器分属独立注入脚本，未合并（理由见 ledger 条目 4）。

实测/门禁：新增 `pnpm check:idle-ipc`（fake clock，含 `--negative-control`）——空闲 60 s 触发 6 次（每 10 s 一次），快窗内 4 次/秒级触发、窗口结束回落；负对照（旧 250 ms 常轮询）10 s 内 40 次，证明检测器有效。空闲跨进程读从约 15 次/10 s 降到 **2 次/10 s**。回归：typecheck、release:prepare（41 文件）、distribution、protocol、website-downloads、website-bootstrap（含负对照）、website-guest、sidebar-022、window-contracts 全绿；presentation 仍只剩既有控件高度项。client bundle 292.6 KB（+0.5 KB，新增调度模块）。

未做：`websiteLifetime` 默认仍为 `retain`（内存大头，需产品决定）。

**回归与修复（2026-12-19，同日）**：实测发现给 client 开 `minify: true` 会破坏所有经 `toString()` 注入 guest 的脚本——真实页面 eval 复现 `ReferenceError: vt is not defined`，CHAT 因此显示「界面识别失败」。已改为 whitespace-only 压缩（client 388.9 KB / gzip 91.1 KB），下载标记在函数内写字面量，并新增 `pnpm check:guest-scripts` 钉住构建选项与脚本形状。若要重新追求更小的 bundle，必须先停止用 `toString()` 传递 guest 脚本（改为显式源码字符串或独立注入文件），否则不要再开 minify。

## 2026-12-12 仓库规范化：换行、忽略与索引

用户要求「先规范一下 git 的配置，把不该提交的先忽略掉」。三项：

- **换行**：新增 [.gitattributes](../.gitattributes)（`* text=auto eol=lf`，png/webp/jpg/ico/gif/tgz/zip/woff 标 `binary`），源码与产物统一 LF；本仓库另设 `core.autocrlf=false`（系统级 gitconfig 是 `autocrlf=true`）。一次性把 **137 个跟踪文件**由 CRLF 转 LF（二进制按 NUL 跳过 6 个）。**收益**：`check-website-bootstrap` 的 `\n` 源码断言在这台 Windows 上由失败转为通过（此前被记为环境问题）。
- **忽略**：`.gitignore` 增加 `.dsh-sandbox.json`（沙盒索引，机器本地）、`tmp/`、`.debug/`、`*.tgz`；`artifacts/` 原本已忽略。
- **索引**：换行转换后 `git status` 出现 186 个「已修改」，而 `git diff` 只有 22 个——根因是索引里残留 CRLF 时代的 stat（`AGENTS.md` 记 21553 字节，实际 21423）。`git update-index --refresh` / `git reset` 都不清，最后用 **`git read-tree HEAD`** 重建索引 stat 恢复正常。这条经验已写进 [AGENTS.md](../AGENTS.md) 的 Git 规则。
- **产物**：`lib/` 按 LF 源重建（manifest 哈希重算），`pnpm release:prepare` + `check:distribution` 通过（41 文件）；`check-website-export` 64 项 + 20 项源码断言仍通过。
- **仍未通过（既有环境问题，与本次改动无关）**：`check-sidebar-rows` 的「row height matches the native 32px session row」（Windows 字体/几何）、`check-shortcut-capture` 的 `enter()` 空节点（在未改动的 HEAD 源码上同样失败）。
- **已确认（2026-12-12）**：用户指定以 `morning-start` 为准。`package.json` 的 `repository`/`homepage`/`bugs` 与中英 README 的安装地址全部改为 `https://github.com/morning-start/dsh-deepseek-chat`；历史文档里的旧地址保留原样（属历史记录）。

## 2026-12-12 未发布改动：移除模式切换快捷键（0.1.1）

用户要求「把快捷键删除了」。整套可配置快捷键功能已移除，而不是隐藏入口：

- 删除 `src/shortcuts.ts`、`src/website-shortcuts.ts`；平台判断搬到 `src/dsh-new-session.ts`（`ShortcutPlatform` / `shortcutPlatform`），因为 primary+N「新建会话」的接管仍要用它。
- 偏好删掉 `shortcutEnabled`/`shortcutChat`/`shortcutHarness`（schema 与解析同步；旧值被忽略）。设置页的「快捷键」区块、输入框/录制/恢复默认/冲突提示、`ShortcutKeys` 引用全部删除；样式里 26 条 `.dsh-chat-shortcut-*` 规则移除。
- 宿主不再挂模式切换的全局 keydown；CHAT 网页里注入的 capture 拦截器与 `dsh-chat-shortcut:*` console 标记删除。**保留** DSH 自己的 primary+N 新建会话路径（宿主拦截 + webview 注册表接管）。
- 删除 `scripts/check-shortcuts.mjs`、`scripts/check-shortcut-capture-browser.mjs`、`tests/shortcuts.test.ts`、`tests/website-shortcuts.test.ts`、`tests/browser/shortcut-capture.fixture.js`；`package.json` 去掉两条对应脚本；fixture 里快捷键相关断言与状态字段删除，面板块数断言改为「切换/网页/导出」三块。
- 文档：中英 README 的快捷键章节与限制条目删除；requirements 增 0.1.1 变更记录；AGENTS 验证命令去掉两个脚本。

验证：`pnpm typecheck`；`release:prepare` → 40 compiled files（原 42）；`check:website-export` 76/76；`check:website-bootstrap`、`check:window-contracts` 通过；`check-presentation-settings-browser` 94 项里 1 项失败——「settings inputs … share one control height」是**既有**问题（测试替身把 Button 的 min-height 写成 36px，生产 CSS 是 34px），与本次删除无关；其余 93 项通过。

待实机：桌面端设置页不再出现快捷键区块、切换按钮照常工作、CHAT 内 primary+N 仍新建官网会话。

## 2026-12-12 包名改为 `@morning-start/dsh-deepseek-chat`（0.1.0，未发布）

用户选择用自己的 npm scope 发布，所以包名从 `dsh-deepseek-chat` 改为 `@morning-start/dsh-deepseek-chat`，版本仍是 `0.1.0`（首次发布）。旧包 `dsh-deepseek-chat@0.2.33` 仍留在 npm 上，属于前一任维护者，不受影响。

- `package.json` 的 `name` 改为 scoped 名；`publishConfig` 本来就有 `access: public` + npmjs registry，无需再加。
- `cordis.patch.yml` 的 `name` 同步改为 `"@morning-start/dsh-deepseek-chat"`——**必须加引号**，YAML 里 `@` 不能作为裸标量的首字符。
- 内部标识**一律没改**：slot id、`dshDeepseekChat` 服务名、`HOST_ENTRY_ID`、credential key、`protocol.ts` 里的 `package: 'dsh-deepseek-chat'`、`export const name` 都保持原样。原因是这些是运行时命名空间（设置区 id、登录记忆的 credential key、remote 方法命名），改名会切断既有安装的偏好与登录记忆，而它们与 npm 包名无关。
- README 中英：安装命令改成 `dsh plugin --profile desktop add @morning-start/dsh-deepseek-chat@0.1.0`，本地包示例改成 `morning-start-dsh-deepseek-chat-0.1.0.tgz`，卸载命令同步；顶部版本表述改为「当前版本 **0.1.0**（首次发布）」，因为新包里还没有任何已发布版本。
- `lib/` 重建：`Prebuilt distribution passed: @morning-start/dsh-deepseek-chat@0.1.0; 42 compiled files match source inputs`。

验证：`pnpm typecheck`、`check:distribution`、`check:website-export`（76 fixture + 37 断言）、`check-project` 12/12、`dsh_plugin_check` 0 fail（3 个既有警告）、`dsh_plugin_release check` 11/11；`rehearse` 在沙盒 `rename-check` 里打包（`morning-start-dsh-deepseek-chat-0.1.0.tgz`）、安装、并让 scoped 包进入 profile 的 `dsh.profile.bundles`（组合配置里可见）；沙盒随后起得来（401 alive）。

未验证：① 插件在**真实桌面端**激活（本环境只能到"装进 profile 并组合"这一层）；② npm 上 `@morning-start` 这个 scope 需要你先创建/拥有，否则发布会 E403——`@morning-start/dsh-deepseek-chat` 目前 404 未占用；③ scope 下的发布需要 `--access public`（已在 `publishConfig` 与 release workflow 里）。

## 2026-12-12 版本号更正为 0.1.0（本人首次发布）

用户澄清：**这是他的第一次发布**，之前的 0.2.x 属于前一任维护者，所以版本号回到 `0.1.0`。已作废前一步的 `0.3.0`（提交 `1a18a60`），`package.json` 现为 `0.1.0`，`lib/` 已重建（`Prebuilt distribution passed: dsh-deepseek-chat@0.1.0; 42 compiled files match source inputs`）。

npm 现状（`npm view dsh-deepseek-chat versions` 实测）：已发布 `0.0.0-stage`、`0.1.9`–`0.1.23`、`0.2.3`–`0.2.33`，`latest=0.2.33`；**`0.1.0` 未被占用**，所以从 0.1.0 编号是可行的。但两点需要注意，都会在真正发布时挡路：

1. **包名归属**：`dsh-deepseek-chat` 这个 npm 包仍属于前一任维护者。发布者必须是该包的 owner/maintainer，否则会被 E403 拒绝；若拿不到权限，只能改名（例如 `@morning-start/dsh-deepseek-chat`，该 scope 目前 404 未占用）。
2. **latest 标签**：以默认 `latest` 发布 0.1.0 会把 `latest` 从 0.2.33 指回 0.1.0——更高的 0.2.x 还在，只是默认安装会拿到 0.1.0。若不想让消费者"降级"，发布时改用 `--tag next`，或在说明里写清安装要带版本号。

验证：`pnpm typecheck`、`check:distribution`（42 文件，版本 0.1.0）、`check:website-export`（76 fixture + 37 断言）、`check-project` 12/12 均通过。未发布、未打 tag。

## ~~2026-12-12 版本号升至 0.3.0（未发布）~~（已作废，见上）

## 2026-12-12 版本号升至 0.3.0（未发布）

用户要求「更新到 0.3.0」。`package.json` 由 `0.2.33` 改为 `0.3.0`，`pnpm release:prepare` 重建 `lib/`（含 `lib/build-manifest.json` 的 version 与全部输入哈希），分发检查显示 `dsh-deepseek-chat@0.3.0; 42 compiled files match source inputs`。

这一版相对已发布的 0.2.33 包含：导出功能（整段/按轮次、Markdown/JSON、导出到工作区、入口拆分）、思考链单独区分导出（开关默认开、两态标记）、按 DSH 插件标准做的仓库规范化（`checks.json`、`market.json`、release workflow、图标移到包根、locale 对齐、隐私清理）。

验证：`pnpm typecheck`、`check:distribution`（42 文件）、`check:website-export`（76 fixture + 37 断言）、`check-project` 12/12、`dsh_plugin_release check` 11/11（无阻塞项，版本已是 0.3.0）。

**尚未发布**：npm 的 `latest` 仍是 0.2.33，仓库里中英 README 的「当前发布版」与安装示例也仍写 0.2.33——这是已发布事实，将在真正发布 0.3.0 时同步（AGENTS 的发布流程要求）。未打 tag；推 `v0.3.0` 会触发 `.github/workflows/release.yml` 的 npm 发布（需 NPM_TOKEN 或 npm Trusted Publisher）。

## 2026-12-12 未发布改动：思考导出默认开启（用户后续要求）

交付后用户要求「默认开思考模式导出」。改动与代价：

- 偏好 `exportReasoning` 默认 `true`（默认对象、schema `.default(true)`、解析改为 `v.exportReasoning !== false`，只有显式关闭才关）；设置页开关文案改为「默认开启……」。
- 状态由三态收窄为**两态** `included | none`：默认开启后，"页面没有 `.ds-think-content`"与"这轮模型没思考"在 DOM 上无法区分，保留 `unrecognized` 会把每个普通会话误报成"结构未识别"；相应删除 `export-reasoning-unrecognized` 提示码与中英词条（闭集 21→20）。站点改版导致钩子消失时导出仍成功、标「否」；正文容器读不到仍整份失败。
- 验证：typecheck；`release:prepare`（42 编译文件）；`check:website-export` **76 fixture + 37 断言**全绿；`check-project` 12/12。
- 代价（需知情）：导出文件默认会包含模型思考，隐私面与体积都大于此前默认；想要旧行为需在 Chat 设置里关掉该开关。
- 未验证：真实站点上"页面是否提供思考能力"的稳定证据（用于将来恢复第三态），需要一次只读探针。

## 2026-12-12 未发布改动：思考链单独区分导出（caption 批次 0–4）

用户问「思考链有单独区分吗」→ 设计（`docs/design/01–03`）→ 用户「开始完善」。按 caption 循环逐批落地，仓库门禁每批绿后提交。

- **开关**：偏好 `exportReasoning`（默认 `false`，`parseSwitchPreferences` 只在 `=== true` 时为真），Chat 设置新增「导出思考过程」开关；`web-surface` 从快照读偏好并作为第 7 个参数传给 guest 脚本。
- **采集与分离**：`skipClass` 加入 `ds-think-content`（正文显式剔除，覆盖"思考块嵌在正文容器内"的形状）；`plainText` 改为从 root 子节点起遍历，以便直接读被剔除的容器本身；思考按"消息内 `.ds-think-content`"定位，与正文容器位置无关。
- **文件**：开启时 JSON 给 `assistant.reasoning`（无思考为 `null`）与顶层 `features.reasoning`（`included | none | unrecognized`），Markdown 在「助手」标题后、答案前输出 `<details><summary>思考过程</summary>`，文件头写 `> 含思考过程：是 / 否 / 未识别`；**关闭时完全不写标记**，输出与改动前一致（fixture 以"同一文档有无思考块"对照断言）。
- **降级**：`unrecognized`（页面已无思考钩子）仍导出成功，并提示「本次导出未包含思考过程：站点结构未识别」；正文容器不可读才整份失败（原有 `structure` 路径不变）。
- **门禁加了两道**：① 接线扫描——`exportReasoning` 必须出现在 preferences-schema / preferences / ui / web-surface 四层，allowlist 显式为空，`UNWIRED_BUDGET` ratchet 已降到 0；② 提示码闭集——`WebsiteNotice` 联合类型 ↔ `noticeText` 的 case ↔ 中英词条三处齐（现 21 个码）。两者都做过"红→绿"证明。
- **验证**：`pnpm typecheck`、`pnpm release:prepare` + `check:distribution`（42 编译文件）、`node scripts/check-website-export.mjs`（**76 fixture + 38 源码断言**）全绿；逐批提交 `bbb719f`、`40f0169`、`6a5f1f5`、`624133f`。
- **仍未实机验证**（设计里的未确认项）：真实页面上 `.ds-think-content` 与正文容器的内外关系、折叠态是否保留文字、思考是否流式追加、降级提示在真实界面上的呈现。沙盒只能验"装得上、加载不炸"（`dsh web` 没有官网登录与桌面 webview）。

## 2026-12-12 仓库标准化（按 DSH 插件标准）

用户要求「按照 DSH 插件标准优化当前项目」。三道官方门禁现在全绿，未提交：

- **`dsh_plugin_check`**：0 fail / 3 warn / 19 pass。三项警告均为刻意接受：`patch-scope`（本插件就是全局 CHAT/HARNESS 切换器，挂在所有 preset）、`privacy:emails`（`tests/website-links.test.ts`、`scripts/check-website-bootstrap.mjs` 里的 URL userinfo 是安全测试样例，不是联系人地址）、`security:capabilities`（webview 网络与工作区写盘是功能本身）。
- **`dsh_project_check`（checks.json）**：12/12 通过——`docs:links` 124 条相对链接全解析、`locale:parity` 182/182 对齐、bundle 入口/客户端/manifest 存在、`dsh.bundle.patch` 正确、`manifest:dsh-shape`、`inject:declared`（155 源文件）、`depends:bare-name`、`session:messages`、`session:custom-event`、`release:pipeline`。
- **`dsh_plugin_release check`**：11/11 通过（无阻塞项）；`rehearse` 在一次性沙盒 `rollback` 里打包→安装→读取组合配置成功，并给出回滚命令 `dsh plugin --profile sb-rollback remove dsh-deepseek-chat`。

改动清单：

- **标准文件**：新增 `checks.json`（12 条标准规则）、`market.json`（category dev，中英描述）、`.github/workflows/release.yml`（tag 驱动 check→pack→publish→GitHub Release，NPM_TOKEN 或 OIDC trusted publishing）。**注意：推 `v*` tag 会触发 npm 发布**；未配置 NPM_TOKEN / npm Trusted Publisher 时发布会失败而不是静默跳过。模板生成的那段发布脚本里有一段死代码（`exit 1` 之后还有 `echo` 与多余的 `fi`），已修正。
- **图标**：`assets/icon.svg` 移到包根 `icon.svg`（标准布局），`package.json` 的 `icon`/`files`、`check-distribution`、`check-git-install`、`distribution-manifest`、architecture 说明同步。
- **多语言**：`package.json` 增加 `"./locale/*.json"` 导出（Plugin Manager 取本地化标题/描述用）；两份 locale 的 `meta.description` 补中英；中文补齐 7 个此前只在英文里出现的 key（`快捷键`、`缓存策略`、`保持缓存`、`延迟释放`、`立即释放` 及两条说明），现已 182/182 对齐。
- **隐私**：历史文档里作者本机家目录路径改为 `~`；`DSH` 后面紧跟家目录名的写法改成 `DSH home 与 profile`（检查器会把那串当作家目录路径）；SSH 地址去掉 `git@` 前缀。删除了 ignored 的 `artifacts/site-bundles/`（第三方站点 bundle）与旧检查日志。
- **文档链接**：README / architecture 里的 `(<path>)` 形式统一为 `(path)`（标准规则不解析尖括号目标）；修掉 architecture 里一处相对路径（`src/...` → `../src/...`）；设计文档里一段示例不再写成链接形状。
- **规则取舍**：`checks.json` 的 `docs:links` 排除 `^artifacts/` 与 `^\.\./artifacts/`——历史记录引用的候选包/证据目录本就不入库；`depends:bare-name` 排除 `^scripts/`——脚本是开发工具，不在插件 loader 闭包内（与工具箱仓库自身配置一致）。

未跑：`pnpm check:git-install` 需要 `DSH_CHAT_INSTALL_PNPM` 指向 pnpm 的 **JS 入口**，本机只有 `pnpm.exe` 垫片（Node 会把它当 JS 解析而失败），因此该项未验；图标改动仍由 `check:distribution`（files 白名单全等）与 `rehearse`（真实 tarball 安装）覆盖。`check-sidebar-rows` 的 32px 行高与 `check-shortcut-capture` 的 `enter()` 空节点仍是既有环境问题。

验证：`pnpm typecheck`、`release:prepare` + `check:distribution`（42 编译文件）、`check:website-export`（64 fixture + 28 源码断言）通过；沙盒 `default` 上插件仍正常加载。

## 2026-12-12 未发布改动：导出交互重排（按用户反馈）

用户指出上一版入口不合适，要求：**先选格式，再选工作区；左上角按钮只用于导出到工作区；普通 Markdown/JSON 文件走会话行各自的按钮**。已按此重排（未提交）：

- 标题行按钮改名「导出当前对话到工作区」，菜单改为**格式 → 工作区**两级：多个工作区时 `Markdown`/`JSON` 各带工作区子菜单（官方 `Menu` 的 submenu，单层）；只有一个工作区时菜单顶部是「导出到工作区 · <标题>」，下面直接 `Markdown`/`JSON`；**没有注册工作区时按钮禁用**（`workspaceExportDisabled = exportDisabled || exportTargets.length === 0`）。
- 会话行「⋯」→「导出此对话」保留 `导出为 Markdown` / `导出为 JSON`（系统保存对话框）与 `按轮次导出…`；标题行不再出现这三项。
- 文案：新增「导出当前对话到工作区」中英词条；README 中英、requirements、设计文档 §5.1/§5.2/§11.3 同步。
- 验证：`pnpm typecheck`、`release:prepare` + `check:distribution`（42 编译文件）、`check:website-export`（64 fixture + **28 源码断言**，新增「标题行只做工作区、格式优先」「文件导出与按轮次在会话行」「无工作区时标题行禁用」）通过。
- 仍未实机验收：桌面端两级菜单的点击路径与实际落盘。

## 2026-12-12 未发布改动：导出到工作区

用户追加需求：「导出后希望在对应的工作区里直接用」。实现（未提交，等指令）：

- **Host 侧落盘**：新增 `src/workspace-export.ts`（纯路径策略）+ `server.ts` 两个 Remote：`exportTargets`（只回 `{id,title}`）与 `exportChatToWorkspace`。目录来自官方 `workspaceRegistry.list()` 的 `path`，写到 `<工作区>/.dsh-chat/exports/`；名字在 Host 二次校验（basename、`.md|.json`、≤100 字符、不以点开头），同名自动 `-2…-20`，并写 `.dsh-chat/.gitignore`（`*`）避免进版本库。`workspaceRegistry` 为可选注入，缺失返回 `unsupported`。
- **Renderer 不碰路径**：协议结果 schema 只有 `ok/error`，绝对路径不返回渲染进程；`ui.tsx` 导出菜单按工作区列出「导出到工作区 · <标题>（Markdown/JSON）」，无工作区则不显示。
- **协议**：`protocol.ts` 新增两个严格描述符与 `TypertRemoteMap` 条目；`website-navigation.ts` 的 `export` 命令加可选 `workspace`。
- 验证：`pnpm typecheck`、`pnpm release:prepare` + `check:distribution`（**42 编译文件**）、`check:website-export`（64 fixture + **26 源码断言**）、新增 `tests/workspace-export.test.ts` **4 组**（合法落点/路径逃逸/根路径/字节上限）通过；`dsh web` 沙盒重启后插件正常加载（控制台里的 `conversation.input: sessions service unavailable` 等来自 DSH 自身 composer 槽，与本插件无关）。
- 未实机验收：桌面端真实落盘（需要用户在 CHAT 里点一次「导出到工作区」），以及多工作区时的菜单选择。

## 2026-12-12 未发布改动：CHAT 导出对话（P1 + P2 已实现，未实机验收，未发布）

用户要求 CHAT 增加导出：单会话直接导出、会话内按轮次批量导出，格式 Markdown / JSON。**P1（整段导出）与 P2（网页内按轮次导出）均已实现并过门禁**；剩实机验收。未增版本号、未装 desktop、未提交/发布。

- 已获授权放开「不读取聊天正文」，最小范围：仅显式点击导出时、只读当前会话、只在内存、直接交保存后即弃。已同步改写 [requirements](requirements.md) 现行总要求与中英 README 的承诺措辞。
- 用户已拍板：入口＝侧栏标题行按钮 + 会话行「⋯」子菜单；轮次选择＝网页内消息旁复选框（已按此实现）。
- 线上证据（匿名取得，存被忽略的 `artifacts/site-bundles/`）：`main.7fa3602dac.js`（1,687,741 bytes，SHA256 `D6DCFF31…C91E`）、`main.96f7a8fa3d.css`。稳定语义钩子 `div.ds-message`、`.ds-assistant-message-main-content`、`.ds-think-content`、`.ds-markdown*`、`.md-code-block`（语言在 `.md-code-block-infostring`）、`div.ds-virtual-list > div.ds-virtual-list-items`、`[data-virtual-list-item-key]`；站点 hash 类名（`._2be88ba`、`._57370c5`、`_8.Rq`）不用于识别。
- 关键结论：消息列表**虚拟化**（`itemMinSize:60`/`itemEstimatedSize:140` + `offsetHeight` 缓存）→ 整段导出必须滚动采集、按 key 去重、结束恢复滚动位置；角色判据＝助手内容容器优先，其次 `.ds-collapsible-text`，都不满足即整次失败（`.ds-collapsible-text` 是否被复用到气泡之外仍需实机复核）。
- 实现：`src/website-export.ts`（guest 采集 + Markdown/JSON + 严格解析/文件名 + `selectionOnly`）；`src/website-export-selection.ts`（网页内勾选覆盖层、浮动条、条目 key 记账、console 标记、严格解析）；`website-navigation.ts`（`export` / `export-select` 命令）；`web-surface.tsx`（`prepareExportPage` / `runWebsiteExport` / `runWebsiteExportSelection` / `exportBusy` 单次在途 / console 监听先判选择标记）；`client.ts`（`saveWebsiteExport` 二次校验 + `fileActions.save`）；`ui.tsx`（标题行导出菜单三选一 + 会话行子菜单 +「按轮次导出…」）；`locale/*`（12 条中英文案）。
- 设计、格式、失败表与落点见 [chat-export-design.md](chat-export-design.md)（§11.1 / §11.2）。
- 验证：`pnpm typecheck` 通过；`pnpm release:prepare` + `check:distribution` 通过（41 编译文件）；新增 `check:website-export`＝**52 项 fixture + 17 项源码断言全通过**；`tests/website-export.test.ts` **11 组通过**（`pnpm test` 全量基线在本机因宿主视觉 SDK 依赖缺失不可用，用 esbuild 单独打包运行）；downloads / presentation / header / brand / switcher / sidebar-022 / sidebar-scroll / compatibility / sdk / window-contracts / guest / links 通过。
- **本机环境限制（非本轮回归，已在 pristine 源码上复现）**：本 Windows 检出为 CRLF，`check-website-bootstrap` 的 `\n` 源码断言与 CRLF 不匹配（已验证同一断言在 LF 化文本上全部命中，且 `git diff` 未触及该块）；`check-sidebar-rows` 单条「row height matches the native 32px session row」与 `check-shortcut-capture` 的 `enter()` 空节点在**未改动的 HEAD 源码**上同样失败（Windows 字体/几何差异）。`check-shell-ui-browser` 在本机需人工打开其打印的本地地址，脚本本身不自动退出，未纳入本轮门禁。
- 待办：实机验收（真实账号会话整段/按轮次导出 MD·JSON、长对话滚动采集、勾选在真实站点上的位置与点击、结构变化时的失败关闭提示）；`lib/` 已随源码重建但未提交。
- **实机问题（2026-12-12 用户反馈）**：桌面端用 `link:` 装本项目（profile 依赖 `link:E:/Workplace/.../dsh-deepseek-chat`，`lib/client.js` 含 `saveWebsiteExport`），点导出后提示「导出失败，请重试」。**没有可读记录**：`~/.dsh/logs` 只有 `mobile-plugin-update-*.log`，宿主不落盘渲染进程日志，CHAT guest 也开不了 DevTools。该消息是旧的笼统码，覆盖「脚本没执行/超时/载荷未过校验/保存失败」四种。本轮（未发布）修复与改进：① `websiteExportScript` 现在显式传入 `WEBSITE_EXPORT_MAX_BYTES / MAX_TURNS / BUDGET_MS`（此前 P2 调用传了 `undefined`，上限与预算实际失效）；② 失败按阶段分码——`export-not-ready`（页面未就绪，此前静默）、`export-timeout`（guest 预算超时或宿主 24s 期限）、`export-rejected`（载荷未过校验/结构不稳定）、`export-save-failed`（`fileActions` 缺失或保存被拒），保留 `export-failed` 表示脚本本身没跑起来；③ 导出脚本遇到「文档正在替换」类拒绝时自动重试一次（deadline 不重试）。验证：typecheck / release:prepare / distribution（41 文件）/ `check:website-export`（52 fixture + 18 源码断言）通过；新 bundle 在 `dsh web` 沙盒里加载无 console 错误。**结论待用户重开重试后按提示码定位。**
- **超时根因修正（2026-12-12，未发布）**：用户追问「怎么会导出超时」。原实现**无条件**滚动，并且只有「`scrollTop + clientHeight ≥ scrollHeight`」一个终止条件；虚拟列表的 `scrollHeight` 会随渲染重新测量而增长（也可能伴随历史加载），于是永远算不到底 → 一直滚到 12s 预算耗尽 → `timeout`。修复：① **不再无条件滚**——先用几何证据判断「列表已全部挂载」（`spacerHeight === 0 && Σ子项高度 ≥ scroller.scrollHeight - 8`），成立就只读一遍；② 滚动容器改为**向上找真正 `overflow-y: auto/scroll` 且可滚动的祖先**，找不到才用列表自身；③ 终止条件改为「到底 / 滚不动 / 连续两次没有新条目 / 200 步 / 12s」任一；④ 步长 0.8 视口且不小于 160px；⑤ 超时/结构不稳定时返回**无内容的测量行**（`time time…` / `struct list…` 两种固定形状），宿主以 `websiteNoticeDetail` 显示在提示括号里，`parseWebsiteExport` 用固定正则严格校验。新增 fixture：全挂载列表不滚也能导全、自增长列表不会超时、预算耗尽返回带测量行的 timeout、测量行不含内容。
- **结构识别修正（2026-12-12，未发布）**：用户重开后提示变为「当前页面结构未识别」。原识别器的第一个前提是「页面里存在 `div.ds-virtual-list > div.ds-virtual-list-items`，且其下有 `.ds-message`」——**外层包裹类名被站点改掉就整页判为未识别**，而消息项本身的结构其实是稳定的。修复：① 识别锚点改为「**带 `[data-virtual-list-item-key]` 且内含 `.ds-message` 的条目**」，容器取其父节点（要求至少 2 个 keyed 条目共享该父节点，避免把单个嵌套节点当列表），外层包裹类名不再参与判断；② 选择模式的勾选层同步改成同一锚点；③ 失败时回传**只有计数的指纹** `struct list N items N msg N asst N user N keyed N`，宿主以提示括号显示，可一眼看出是外层类名、角色容器还是 key 属性没命中；④ 「有列表但没有消息」与「根本没有列表」分开：前者提示「当前没有可导出的对话」（`export-no-conversation`），后者才是结构未识别。新增 fixture：外层类名改名仍能导出、空会话报 `no-messages`、指纹只含计数、指纹解析接受/拒绝；fixture 增至 **64 项**、源码断言 20 项。typecheck / release:prepare / distribution（41 文件）通过；沙盒加载无 console 错误。
- **沙盒验证（2026-12-12，`dsh web` 沙盒 `default`，端口 3100，profile `sb-default`）**：`dsh_sandbox create` 后 `link:` 安装，profile 的 `bundles` 含 `dsh-deepseek-chat`、无激活失败日志；页面加载后模式切换器正常渲染、无 console 错误（说明新模块与新图标导入在真实 DSH 客户端 bundle 里可加载）。**但 CHAT 在 web 沙盒里点进去会渲染面板随即回落到 HARNESS**（未改动的 `core/mode.ts` / panel 注册路径；插件自述仅支持桌面版），因此侧栏导出按钮与整个导出流程在 web 沙盒里不可达——**导出功能仍未实机验收**。沙盒保留可复用（`dsh_sandbox stop/start`），未删除。
- 未做的验收：**没有实机截图/视觉复核**。`scripts/preview.mjs` 在本机无法构建（它只从已安装 primitives 里取 `FishLogo`/`BrandWordmark` region，启动即报缺少 `IconCloseFillRegular` 等图标导出，属既有问题、与本轮无关），因此标题行按钮与网页内覆盖层只经 `check-sidebar-rows`（真实 React/CSS + CDP 几何/Hover，55/56，唯一失败为上述既有行高项）、`check-website-export`（真实无头 Chrome 中的覆盖层交互）与源码断言验证。





## 2026-11-11 未发布改动：搜索重放防护加固（去掉 slot children 依赖）

用户追问「DSH 大版本更新后是否还会再出现」后的加固：原 guard 除 `locale/component/inject` 外还要求 `sidebar.workspaces` 的 children 具体键名（0.2.2-rc.1 已改过一次），键名再变仍会静默失效。现改为只依据稳定注册事实（`locale === 'workspace'`、组件为函数、声明了 `inject`），并在渲染时检查 `useWorkspaceShortcuts` 是否存在——不存在则原样渲染；slot children 键名不再参与判断。回归改为：无 children 也安装、三种已知 children 形态均安装、渲染时映射首帧 searchRequest、未知组件形态透传、清理恢复。候选 `artifacts/dsh-deepseek-chat-0.2.24-92bd556817d8.tgz`（245781 bytes/47文件）已装 desktop。仍存在无法完全消除的依赖：若 DSH 改掉 `sidebar.workspaces` slot 名、`workspace` locale 命名空间或 WorkspaceBrowser 不再注入 `useWorkspaceShortcuts`，guard 仍会静默失效；DSH 大版本升级后按下方清单验证。

**DSH 升级检查清单（每次大版本/预发升级后）**
1. HARNESS 展开侧栏搜索 → 关闭 → 切 CHAT → 切回 HARNESS，搜索框应保持关闭（重放防护）。
2. CHAT 内按 Cmd/Ctrl+N、或点顶部「新会话」按钮，都应打开 CHAT 新会话，不跳 HARNESS（按钮自 0.2.2-rc.3 起经官方 `sidebar.session.action` HOC slot 接管；无兼容提示）。
3. 切到 CHAT、打开/新建会话后输入框自动聚焦（含先加载后进入）。
4. 切换快捷键在 HARNESS/CHAT 输入框与网页内均生效；设置页录制框可正常改键。
5. 文字头像与图片头像账号都能识别、会话菜单与侧栏折叠正常。
6. CHAT 侧栏「对话」列表行的左右宽度、行距、行高、文本起点与滚动条位置应与 HARNESS 原生会话行一致（rc.2 把 WorkspaceBrowser 改为 listArea 自身滚动；`check:sidebar-rows` 以 rc.2 原生几何为准）。
7. CHAT 侧栏滚动行为与 HARNESS 统一：「对话」标题行固定在顶部，只滚动会话列表，滚动时出现滚动条（外层不再滚动；`check:sidebar-scroll` 覆盖）。
8. 跑 `check:sidebar-search-guard`、`check:sidebar-rows`、`check:sidebar-scroll`、`check:sidebar-022`、`check:shortcuts`、`check:website-bootstrap`、`check:composer-focus` 与全量门禁。

## 2026-11-14 未发布改动：DSH 0.2.2-rc.3 新会话按钮改用官方 HOC slot

DSH 更新到 0.2.2-rc.3 后出现兼容提示（侧栏结构变化，CHAT 顶部新会话仍走后端 HARNESS）：rc.3 把顶部新会话按钮包进 `newSessionRow` 容器，并通过官方 HOC slot `sidebar.session.action` 渲染（`renderSlot('sidebar.session.action', {wide}, {children: 默认按钮})`）；旧 `attachSidebarAdapter` 的按钮分支要求品牌行后紧跟 BUTTON，识别失败 → 兼容提示 + 按钮点击走 DSH 原生新会话（切回 HARNESS）。修复：
- 新增 `DshChatNewSessionAction` HOC 组件并在 client 注册 `sidebar.session.action`（0.2.2-rc.3+ 才存在；旧版本 inject 未触发、回退 DOM adapter）：CHAT 模式在捕获阶段消费点击并调用 `bridge.commandWebsite({type:'new'})`，HARNESS 模式原样透传 children（shipped 按钮，布局/悬停不变）；包装层 `display:contents` 不改变布局。
- `sidebar-adapter` 新增 rc.3 分支：接受 `newSessionRow`（含 `[data-slot="sidebar.session.action"]`、root 直接无 button）结构，只做品牌标记与 panel-region 标记，不再接管按钮点击（交给官方 slot）；兼容提示因此消失。
- 首次候选（d7a5c7f49cba）仍失效：官方 slots 契约要求 HOC 注册必须带 `id`（required），插件漏传导致该 layer 未生效、按钮仍走 DSH 原生；已补 `id: 'dsh-deepseek-chat.new-session-action'`。同时把 DOM adapter 的 rc.3 分支改为**接管 newSessionRow 内的按钮**（点击拦截到 CHAT 新会话、复用禁用/标记逻辑），作为 HOC 的兜底——HOC 未生效时按钮也不会再建 HARNESS 会话。
- 回归：sidebar-022 70 项（rc.3 shell 识别/品牌标记/按钮由 DOM 兜底重定向/HARNESS 恢复/清理 + 源码断言）；sidebar-rows 53 项（HOC 在 CHAT 拦截、HARNESS 透传）。全部门禁/构建 40 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.27-02dd23a0d4ea.tgz`（247529 bytes/48文件）已装 desktop（DSH 0.2.2-rc.3）。未提交/未推送（等用户验收）。

## 2026-11-22 未发布改动：快捷键改为位置语义（设置固定，动作随按钮位置）

按用户澄清修正快捷键语义：① 快捷键设置区**不随反转变化**——左列固定为「左侧快捷键」（shortcutChat 字段/键位设置保持用户原值）、右列固定为「右侧快捷键」（shortcutHarness），上一轮的字段顺序交换已撤销；② 动作按**位置**解释：左侧快捷键始终切换到「左侧按钮现在显示的模式」，右侧快捷键切到右侧模式——未反转时左键→CHAT、右键→HARNESS（与旧行为一致）；反转后左键→HARNESS、右键→CHAT。实现：新增纯函数 `shortcutTarget(action, switchOrder)`（shortcuts.ts），client 全局快捷键分发先 `shortcutAction` 再按 `switchOrder` 映射目标模式；单测覆盖 4 种映射与 toggle；shortcut-capture 断言反转前后字段顺序固定。全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.31-6139fc6118c4.tgz`（247992 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.32）。

## 2026-11-22 未发布改动：选中改主题蓝 + 标签/快捷键输入顺序跟随

按截图反馈：① 顺序开关选中色改用 DSH 主题蓝 `--dsw-alias-state-business-primary`（不再用白色 label-primary，两个状态更易区分）；② 「切换按钮」下方的文字标签输入框（CHAT/HARNESS 文案）顺序随 `switchOrder` 交换（harness-first 时 HARNESS 输入框在左）；③ 快捷键两个字段也随顺序交换位置：**左侧字段对应左侧显示的模式**（harness-first 时左列=切换到 HARNESS 的快捷键），前缀仍固定「左侧/右侧」；快捷键绑定语义仍按字段（shortcutChat→CHAT、shortcutHarness→HARNESS），保存逻辑不变。回归：presentation 97 项（标签输入顺序跟随/恢复）、shortcut-capture（左列字段归属随后顺序 + 前缀固定 + 快捷键绑定不变）；全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.31-3d667ee31821.tgz`（247855 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.32）。

## 2026-11-22 未发布改动：顺序开关图标旋转 90°、选中仅改色、悬停提示

按用户要求：① 顺序互换图标（`IconChevronsUpDownOutlineRegular`）旋转 90° 作为左右互换语义；② 选中态**只改图标颜色**（`aria-pressed=true` 时 `background:transparent` + label-primary），不再显示背景色块；③ 用官方 `Tooltip`（500ms）在悬停/聚焦时显示「反转按钮位置」（中英文案同步）。回归：presentation 增至 97 项（新增"图标旋转 90°""选中态无填充背景"断言）；全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.31-56f7e3419036.tgz`（247768 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.32）。

## 2026-11-22 未发布改动：顺序开关图标移到标题后 + 错误提示间距统一

按截图反馈修正：① 顺序互换小图标从「切换按钮」行右侧移到**标题文字后面**（`dsh-chat-switch-title` 内联 h3 + 图标，gap 8px）；② Chat 设置错误提示（如「CHAT 设置保存失败，请重试。」）去掉异常的上边框/大内边距（`.dsh-chat-presentation-settings .dsh-chat-settings-error` 覆盖为 12px 小字、无上边框），使其与下方分割线的间距同其他区块一致（分割线 margin 16px）；③ 图标仍为 `IconChevronsUpDownOutlineRegular`，待用户确认是否换图标或旋转 90° 作为左右互换语义。回归：presentation 95 项（新增"图标紧跟标题文字"位置断言）；全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.31-ed757b8408fc.tgz`（247651 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.32）。

## 2026-11-22 未发布改动：切换按钮左右顺序互换（DSH 图标开关）

在 Chat 设置页「切换按钮」行新增一个小图标开关（位于样式下拉左侧，使用 DSH 自带 `IconChevronsUpDownOutlineRegular`——图标库无左右交换图标，取最接近的「交换/调换」语义）：
- 默认不选中：CHAT 在左、HARNESS 在右（现状）；
- 选中后：两个切换按钮视觉顺序互换（HARNESS 左、CHAT 右），并立即通过 `setSwitchPreference('switchOrder', …)` 持久化；取消选中恢复；
- 新偏好 `switchOrder: 'chat-first' | 'harness-first'`（默认 `chat-first`）：preferences/schema/client 白名单/`validSwitchPreference` 同步；模式按钮用 CSS `order` 交换视觉位置，测量/宽度分配逻辑不变；快捷键语义（CHAT/HARNESS 各自动作）不受顺序影响。
- 回归：presentation fixture 增至 94 项（默认 CHAT 在左、图标 aria-pressed 状态、点击后持久化 harness-first、按钮视觉互换、再点恢复）；fixture 的持久化模拟改用生产 `validSwitchPreference`。全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.31-0c2ab534770e.tgz`（247620 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.32）。

## 2026-11-26 未发布改动：兼容 DeepSeek 新版页面结构（issue #29）

按 issue #29 反馈的 redacted DOM 修复新版站点识别失败（用户 DSH 0.2.2-rc.5 + 新版网页：侧边栏根 top=41、三个匿名 16×16 图标按钮、账号行为 div[tabindex=0]）：
- 侧边栏根识别 `isNavigationColumn`：top 容差 32 → 48（覆盖宿主 41px 标题栏/新版页面顶部栏），其余条件（left/宽度/高度/无编辑区）不变；
- 紧凑导航匿名按钮尺寸下限 20 → 14（覆盖 16×16 的新版图标按钮），仍要求同一行 3 个、无文本、SVG、左右顺序的完整结构证明；
- 账号行：现有「文本头像」分支（`div[tabindex=0]` + 首子元素头像 + 昵称叶子 + 尾部 16px svg）在新版结构 fixture 下可识别（头像为无子元素 div、昵称 div、尾部 ds-icon svg），返回 nickname 与 authenticated；不新增猜测性分支；
- 回归：新增 `tests/browser/website-new-layout.fixture.js` + `scripts/check-website-new-layout.mjs`（10 项：新版布局识别/账号昵称/不 fallback/侧边栏接管/匿名按钮行/两按钮仍识别/缺 New Chat 拒绝/缺账号行不冒认身份/紧凑 16px 按钮只点一次/重复探测不重复点击），并加 `--negative-control`（内存恢复 top<=32、按钮>=20 时 fixture 失败）；旧版 `check-website-text-avatar` 40 项、bootstrap/header/guest/links/sidebar-* 全部门禁继续通过。候选 `artifacts/dsh-deepseek-chat-0.2.32-dd7e840eb566.tgz`（247989 bytes/47 文件，0.2.32 版本号）已装 desktop。未提交/未发布（下次发布 0.2.33）；实测确认需等新版网页用户验证，不能写成实机验收。

## 2026-11-26 0.2.33 已发布 npm

发布 0.2.33（兼容 DeepSeek 新版页面结构，issue #29）：① 侧边栏根识别 `isNavigationColumn` top 容差 32→48，覆盖新版页面侧边栏根 top=41（宿主 41px 标题栏/顶部栏）；② 紧凑导航匿名图标按钮尺寸下限 20→14，覆盖新版 16×16 匿名 div 按钮，仍要求同一行 3 个、无文本、SVG、左右顺序的完整结构证明；③ 新版账号行（`div[tabindex=0]` + 头像 div + 昵称 div + 尾部 16px svg）经合成 fixture 验证可识别（昵称、authenticated），未新增猜测性分支；④ 新增 `tests/browser/website-new-layout.fixture.js` + `scripts/check-website-new-layout.mjs`（10 项：布局识别/账号昵称/不 fallback/侧边栏接管/匿名按钮行/两按钮仍识别/缺 New Chat 拒绝/缺账号行不冒认身份/紧凑 16px 只点一次/重复探测不重复点击），`--negative-control` 通过；旧版 text-avatar 40 项、bootstrap/header/guest/links/sidebar-* 等全部门禁通过。流程：临时 npm 配置网页登录 → 2FA（前两次 404/403，重新生成链接后成功）→ publish → 校验公开 tarball 与正式包**逐字节一致**（247987 bytes / 47 文件，SHA256 `44bd9e8a013a552c5a2178ad09351ff92107bf62058f9200c790c7ebeeef4065`）；latest/dist-tags=0.2.33；临时凭据 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `dd7e840eb566`（0.2.32 版本号）。新版页面最终实测需等 #29 作者/新版用户验证，不能写成实机验收。Git 改动未提交/未推送（等用户指令）。

## 2026-11-22 0.2.32 已发布 npm

发布 0.2.32（切换按钮左右顺序互换 + 快捷键位置语义）：① 「切换按钮」标题后新增顺序互换图标（`IconChevronsUpDownOutlineRegular` 旋转 90°、选中主题蓝、Tooltip「反转按钮位置」），点击互换 CHAT/HARNESS 按钮左右位置并即时持久化（`switchOrder`，默认 `chat-first`，取消恢复）；② 文字标签输入框顺序随按钮互换；③ 快捷键设置区固定左/右，快捷键改为位置语义——左侧快捷键切左侧显示模式、右侧切右侧模式（未反转左→CHAT/右→HARNESS，反转后左→HARNESS/右→CHAT；`shortcutTarget` 纯函数 + 单测）；④ Chat 设置错误提示与分割线间距统一。流程：临时 npm 配置网页登录 → 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（247992 bytes / 47 文件，SHA256 `e8f2fa8b35e52e78a03ed5844293cb4e0e68134c841a04fbf31890c825258b7f`）；latest/dist-tags=0.2.32；临时凭据 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `6139fc6118c4`（0.2.31 版本号）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-16 0.2.31 已发布 npm

发布 0.2.31：① 修复含修饰键的快捷键保存失败——`setSwitchPreference` 改为按字段分流校验（`validSwitchPreference`：快捷键走 `validShortcut` 绑定解析，不再被切换按钮文字标签 10 字符宽度限制误伤）；② 快捷键输入字段对齐 DSH：矩形框（34px/12px 圆角/边框/左侧前缀+分割线）、官方 `ShortcutKeys` 键帽显示、点击后框内展开「恢复默认/移除」+ DSH 风格录制按钮，编辑时隐藏前缀/分割线避免撑宽，失焦/完成/Esc 后恢复，提示只在录制按钮内。流程：临时 npm 配置网页登录 → 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（247232 bytes / 47 文件，SHA256 `4f78f8e6c2306bbaedff5841ef7243d3cb8bb7946f84891fd5b95113c15de48d`；tarball 首次 404，等待 CDN 传播后一致）；latest/dist-tags=0.2.31；临时凭据 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `929df9534e40`（0.2.30 版本号）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-16 未发布改动：快捷键编辑态隐藏前缀/分割线并去掉框外提示

按用户反馈继续调整：① 去掉矩形框下方的红色提示文字（「请再按一个主键」等只在录制按钮内展示）；② 进入编辑态时隐藏左侧前缀与竖分割线（`[data-editing] .dsh-chat-shortcut-prefix{display:none}`），为框内「恢复默认/移除/录制按钮」腾出宽度，编辑结束/失焦后前缀与分割线恢复，避免编辑时把矩形框撑宽。回归：shortcut-capture 增至 32 项（前缀编辑时隐藏、编辑结束恢复、编辑态框内不横向溢出）；全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.30-929df9534e40.tgz`（247232 bytes/47 文件）已装 desktop。未提交/未发布。

## 2026-11-16 未发布改动：快捷键字段改回矩形框 + 点击后展开 DSH 内联操作

按用户反馈调整：快捷键字段恢复为与上方标签输入框一致的**矩形框**（34px 高、12px 圆角、`.5px` 边框、左侧/右侧前缀 + 分割线），默认只显示当前快捷键（官方 `ShortcutKeys` 键帽）；**点击框进入编辑后，恢复默认/移除/录制按钮在同一个框内展开**（参考 DSH 点击编辑后才出现这些操作），录制成功/恢复默认/移除/Escape/失焦后收起回显。录制按钮仍是 DSH 26px/10px 圆角样式，键帽为官方 ShortcutKeys 符号。回归：shortcut-capture 29 项（含"非编辑态不显示操作""点击展开在框内""前缀分割线""录制/移除/恢复默认/Escape/失焦收起"），presentation 88 项（字段 34px 框 + 编辑态 recorder 26px/圆角 10px + 内联操作 12px）；全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.30-33c7a9784dd7.tgz`（247327 bytes/47 文件）已装 desktop。未提交/未发布。

## 2026-11-16 未发布改动：快捷键输入组件对齐 DSH 风格

按用户要求把 Chat 设置的快捷键输入控件与 DSH 自带快捷键编辑器对齐，尽可能复用官方组件：
- 捕获控件由文字输入框改为 DSH 风格的**键帽录制按钮**：复用 primitives 官方 `ShortcutKeys` 组件渲染平台键帽符号（macOS `⌘⌥⌃⇧←`、其他平台 `Win/Ctrl/Alt/Shift`），录制按钮沿用 DSH 尺寸/样式（26px 高、10px 圆角、12px 字号、`.5px` 边框、`bg-module-platform` 背景），空闲显示「按下快捷键」，有绑定时显示键帽；
- 增加 DSH 同款内联操作「恢复默认」（重置为默认 `Tab`）与「移除」（清空绑定），12px 次要色文字按钮；提示/无效态用红边 + 12px 提示文本；
- 新增纯函数 `shortcutKeycaps(value, platform)`（`src/shortcuts.ts`）生成键帽标签并加单测；Backspace/Delete 清空后退出录制（与 DSH 编辑器行为一致）；
- 删除旧输入框相关样式（`.dsh-chat-shortcut-field/input/copy/clear` 等）；
- 回归：`shortcut-capture` fixture 重写为键帽录制交互（28 项：前缀/恢复默认/移除/捕获组合键/Backspace 移除/Escape 取消/修饰键提示/保留键/平台键帽/保存/开关），`presentation-settings` 87 项（新增录制按钮 26px/圆角 10px、内联操作 12px 断言）；`check-shortcuts` 源码断言更新。全部门禁/构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.30-101e525c0b34.tgz`（246970 bytes/47 文件）已装 desktop。未提交/未发布。

## 2026-11-16 未发布改动：修复快捷键保存被文字标签校验拒绝

用户反馈在 Chat 设置保存 `Cmd+Alt+ArrowLeft` / `Cmd+Alt+ArrowRight` 时提示「快捷键设置保存失败，请重试。」。根因：`src/client.ts` 的 `setSwitchPreference` 字符串校验把 `shortcutChat` / `shortcutHarness` 也套用了切换按钮文字标签规则 `validSwitchLabel`（显示宽度 ≤10），而快捷键存储值为物理绑定 `Meta+Alt+ArrowLeft`（20 字符）→ 被拒绝；`Tab` 仅 3 字符恰好通过，故此前未暴露。修复：新增 `validSwitchPreference(field, value)`（preferences.ts）按字段分流——快捷键只校验 `validShortcut`（修饰键+主键绑定），`chatLabel/harnessLabel` 保留宽度限制，`switchStyle/websiteLifetime/websiteReleaseDelay/shortcutEnabled` 各按自身规则；client 改用该函数。回归：`tests/shortcuts.test.ts` 新增偏好写入用例（长组合键接受、显示格式/超长拒绝、标签宽度/枚举/数值边界），`check-shortcuts` 增加源码断言；全部门禁通过。候选 `artifacts/dsh-deepseek-chat-0.2.30-1bc0a499f37c.tgz`（246730 bytes/47 文件）已装 desktop。未提交/未发布。

## 2026-11-14 0.2.30 已发布 npm

发布 0.2.30：侧栏不兼容提示改为 DSH 官方系统级 Toast——文案「「DeepSeek Chat」插件与当前DSH版本不兼容，建议更新插件或DSH版本」，黄色警告图标 `IconWarningOutlineRegular`，`holdMs=6000`（6 秒停留 + 1 秒淡出自动消失），无关闭/操作按钮、点击穿透，CHAT/HARNESS 都提示，每次 DSH 启动或插件加载最多一次；删除品牌行下方小提示框、Chat 设置「侧栏兼容提示」卡片/恢复按钮、`brandNoticeDismissed` 持久化偏好与 `brand-notice.tsx`。流程：临时 npm 配置网页登录 → 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（246665 bytes / 47 文件，SHA256 `412bf5bf3ef7b517bcc9cd2832940561b49d7482e2a5c157aa878251f671f59f`）；latest/dist-tags=0.2.30；临时凭据 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `e89da7ea9197`（0.2.29 版本号）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-14 未发布改动：侧栏不兼容提示改为 DSH 系统级 Toast

按用户要求重做兼容提示交互：去掉品牌行下方小提示框与 Chat 设置里的「侧栏兼容提示」卡片/恢复按钮，也去掉 `brandNoticeDismissed` 持久化偏好；改为复用 DSH 官方系统提示组件（`@deepseek-ai/dsh-client-ui-primitives` 的 `Toast`）：
- 新增 `DshChatCompatibilityToast`（ui.tsx），注册到 `shell.overlay`（client.ts，id `dsh-deepseek-chat.compatibility-toast`）；
- 触发：侧栏适配失败（`sidebarAdapted === false`）时显示一次；文案统一为「插件不兼容 DSH 当前版本的侧边栏，请更新插件或 DSH」；图标用 `IconWarningOutlineRegular`（黄色警告，不用绿色对勾）；`holdMs=6000`（6 秒停留 + 1 秒淡出后自动消失）；无关闭/操作按钮、点击穿透；
- CHAT 与 HARNESS 都提示；每次插件加载/DSH 重启最多提示一次（本次加载不再重复；重载后重新判断）；
- 删除 `src/brand-notice.tsx`、相关样式（`.dsh-chat-brand-notice*`、`.dsh-chat-authorization-notice*`）、偏好字段与 i18n 文案；修正 settings 控件共享高度规则（只去掉旧提示按钮选择器）；
- 回归：`check-brand-notice` 重写为系统提示测试（inc. 文案/警告图标/5000ms/无按钮/不重复/自动卸载/重载再提示 + 源码移除断言），`presentation-settings` 85 项更新通过；全部门禁/负对照/构建 39 产物通过。文案最终确定为「「DeepSeek Chat」插件与当前DSH版本不兼容，建议更新插件或DSH版本」、停留 6 秒（+1 秒淡出）；已用临时强制不兼容构建实机预览确认，随后恢复强制改动。正式候选 `artifacts/dsh-deepseek-chat-0.2.29-e89da7ea9197.tgz`（246667 bytes/47 文件）已装 desktop。未提交/未发布（等用户发布指令）。

## 2026-11-14 0.2.29 已发布 npm

发布 0.2.29：① CHAT 侧栏「对话」标题行新增「在浏览器中打开」按钮——复用 DSH 官方图标 `IconRightUpOutlineRegular`（与 HARNESS 变更请求同款，size 14），点击经 `window.open` 用系统默认浏览器打开当前会话 URL（无选中则新会话页 https://chat.deepseek.com/），按钮顺序为「搜索 → 跳转 → 刷新」，尺寸/间距/圆角与 HARNESS header 规范一致（28×28、gap 4px、`--dsw-radius-sm`）；② issue #23 修复——允许默认图标头像（账号行首个 `div` 内 `div.ds-icon > svg`）识别，行内 svg 总数 = 头像内 svg 数 + 1（菜单），文字/空/图片头像与严格行证明不变。流程：临时 npm 配置网页登录 → 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（247728 bytes / 48 文件，SHA256 `652f6c7004dfe78b679a94ec0c80b9e4883ece358889daef82cd50b198080598`）；latest/dist-tags=0.2.29；临时凭据 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `652f6c7004df`。Git 改动未提交/未推送（等用户指令）。

## 2026-11-14 未发布改动：CHAT 跳转浏览器按钮 + issue #23 图标头像修复

用户要求在两处继续优化：① CHAT 侧栏「对话」标题行在搜索/刷新后增加「在浏览器中打开」按钮；② issue #23 用户升级 0.2.28 后仍报「CHAT 界面识别失败」，并提供了真实账号行 DOM。
- 跳转按钮（`src/ui.tsx`）：`dsh-chat-search-actions` 内新增第三个图标按钮（自绘 16px stroke 外链 SVG，与搜索/刷新同风格），点击调用 `window.open(navigation.selectedHref ?? 'https://chat.deepseek.com/', '_blank', 'noopener,noreferrer')`——与 CHAT 外链相同，经 DSH 桌面 window-open 处理器交给系统默认浏览器；已选中会话则打开该会话 URL，新会话/无选中打开新会话页；不处理目标浏览器登录态/账号差异。`sidebar-rows` 增至 56 项（按钮存在/跟随选中会话/无选中回退新会话页）。
- issue #23 根因补充：用户 DOM 显示「空头像」实际是**默认图标头像**——账号行首个 `div.ede5bc47` 内含 `div.ds-icon > svg`（人形图标），行内共 2 个 svg（头像图标 + 菜单图标）；0.2.28 的放宽只接受「空子元素 + 行内 1 个 svg」，因此仍失败。修复：`checkProfile` 允许头像为单个 `div.ds-icon > svg`（或直接 svg 子元素）的默认图标结构，要求行内 svg 总数 = 头像内 svg 数 + 1（菜单 1 个），保留账号行/昵称/几何/无链接输入等严格证明；`website-text-avatar` 增至 40 项（默认图标头像正例 + 双图标/深嵌套/缺菜单图标负对照）。
- 候选 `artifacts/dsh-deepseek-chat-0.2.28-0750c2b5b2b8.tgz`（247827 bytes/48 文件）已装 desktop（DSH 0.2.2-rc.3）。全部门禁/负对照/构建 40 产物通过（`check-website-downloads` 脚本名在仓库不存在，非本轮回归）。未提交/未推送（等用户验收）。

## 2026-11-14 0.2.28 已发布 npm

发布 0.2.28：① DSH 0.2.2-rc.3 顶部「新会话」按钮双路径修复——官方 `sidebar.session.action` HOC 按契约补 required `id`，并由 DOM adapter 兜底接管 `newSessionRow` 内按钮（CHAT 点击打开官网新会话、HARNESS 透传）；② issue #23 修复——官网账号区域文字头像正则放宽为 `^[\p{L}\p{N}]{0,4}$`，允许默认空头像与 1-4 字符文字头像，其余严格证明不变。流程：临时 npm 配置网页登录（首次链接过期后重发）→ 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（247536 bytes / 48 文件，SHA256 `9bdcd23655aa28cfdc39e104614902ab95e01415012d682a598d0a3343036629`）；latest/dist-tags=0.2.28；临时凭据已 logout、目录删除、PTY 关闭。本机 desktop 装同内容候选 `fb3a95144baa`（0.2.27 版本号）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-14 issue #23 修复（空头像/多字符文字头像导致官网账号区域识别失败）

用户 mxujm1 反馈「chat 界面识别失败」（DSH 0.2.2-rc.1/rc.2 + 插件 0.2.27，Windows）：截图显示「暂未识别官网账号区域，新的登录记忆暂无法保存」+「CHAT 界面识别失败」。定位：`src/website-navigation.ts` 的 `checkProfile` 文字头像分支要求头像元素 `DIV`、无子元素、文本匹配 `^[\p{L}\p{N}]$`（恰好一个字母/数字）；用户的官网账号是**默认空头像**（无文字、无 img）→ 空文本不匹配 → 账号区域识别失败 → 导航/身份识别失败 → 整体报错。0.2.24 修复只覆盖了字母/数字文字头像，未覆盖空头像。修复：文字头像正则放宽为 `^[\p{L}\p{N}]{0,4}$`——允许**空文本默认头像**与**1-4 个字母/数字的多字符头像**，其余严格证明保持不变（账号行 `div[tabindex="0"]`、头像为首个空子 DIV、行内恰好 1 个 svg、唯一昵称叶子、行内无链接/输入/menu 等、底部几何/列宽/头像尺寸校验）；proof 仍为 `footer-text-v1`（缓存复验同函数，空↔文字切换仍有效）。回归：website-text-avatar 增至 36 项（空头像认证、多字符头像认证、空头像缺昵称/嵌套内容拒绝、超长标签拒绝，负对照通过）。候选 `artifacts/dsh-deepseek-chat-0.2.27-fb3a95144baa.tgz`（247536 bytes/48文件，含第一问题修复）已装 desktop。未提交/未推送（等用户验收）。

## 2026-11-12 0.2.27 已发布 npm

发布 0.2.27（DSH 0.2.2-rc.2 侧栏统一系列）：① CHAT 模式隐藏全局面板入口（插件/自动化任务/更多）；② CHAT 对话列表宽度按 rc.2 原生几何对齐（root/listArea/list 三层结构，行宽与原生会话行一致、行间距 2px、行高 32px、滚动条边界一致）；③ 滚动行为统一——「对话」标题固定在顶部、只滚动会话列表、滚动时出现滚动条（外层不再滚动）；④ 分组标题（置顶/今天/昨天/7天前）保留 15px 间距。验证：sidebar-rows 51、sidebar-scroll 5、sidebar-022 65、全部门禁/负对照/5组×119、构建 40 产物。流程：临时 npm 配置网页登录 → 2FA → publish → 校验公开 tarball 与正式包**逐字节一致**（247211 bytes / 48 文件，SHA256 `fb1ed63aa870755f60ac53a069f8da455190d154b872f5bf23feddccf57364e6`）；latest/dist-tags=0.2.27；临时凭据已 logout、目录删除、PTY 关闭。本机 desktop 装同内容 0.2.26 候选 `d9cecccb5c59`。Git 改动未提交/未推送（等用户指令）。

## 2026-11-12 未发布改动：CHAT 会话分组标题间距恢复

用户反馈：行间距统一后，CHAT 的「置顶 / 今天 / 昨天 / 7天前」分组贴在一起（之前分组上下有留白）；HARNESS 没有这种分组，分组间距应保留插件自己的视觉。修复：`.dsh-chat-conversation-group h3` 恢复 `margin:15px … 4px`（组间 15px 留白；标题与首行 = 4px + 行间距 2px = 6px，与旧版一致），保留组内行间距 2px（与 HARNESS 行距一致）；去掉此前为对齐 sectionLabel 加的组间 4px 规则。`check-sidebar-rows` 增加分组标题间距断言（15px/4px），51 项通过。候选 `artifacts/dsh-deepseek-chat-0.2.26-d9cecccb5c59.tgz`（247210 bytes/48文件）已装 desktop。全部门禁/构建 40 产物通过。未提交/未推送（等用户验收）。

## 2026-11-12 未发布改动：CHAT 侧栏滚动行为与 HARNESS 统一

用户说明 HARNESS 的滚动形态：先整体侧栏滚动，上方全局面板滚出后「工作区」标题行固定在顶部，只滚动工作区列表并出现滚动条；CHAT 没有上方入口，因此「对话」标题行应直接固定在顶部、只滚会话列表并出现滚动条。实现（`src/styles.ts`）：`html[data-dsh-chat-mode="chat"] [data-sidebar-scrollport]{grid-template-rows:0 0 0 minmax(0,1fr);overflow:hidden}`——CHAT 模式隐藏全局面板行后让工作区行占满侧栏视口（外层不再滚动），由插件导航内部滚动；导航 header 固定、`.dsh-chat-navigation-list-area` 为滚动容器（`scrollbar-gutter:stable`，继承 DSH 全局滚动条皮肤）。新增 `check:sidebar-scroll`（`tests/browser/sidebar-scroll.fixture.js` + `scripts/check-sidebar-scroll.mjs`）：以 rc.2 侧栏 grid + `display:contents` 的 slot outlet 为参考，断言工作区行占满、标题行在列表滚动时固定、列表可滚动并保留滚动条 gutter、外层不滚动，共 5 项。全部门禁/构建 40 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.26-3a29416f5357.tgz`（247218 bytes/48文件）已装 desktop。未提交/未推送（等用户验收）。

## 2026-11-12 未发布改动：CHAT 对话列表宽度与 DSH 0.2.2-rc.2 原生行对齐

用户反馈 CHAT 模式「对话」列表行宽度与侧栏其他元素不一致（DSH rc.2 更新后再次出现）。根因：rc.2 把 WorkspaceBrowser 改为 listArea 自身滚动（`.Kjh-qa_listArea{margin-right:calc(2px - inline);padding-right:calc(inline - scrollbar - 2);scrollbar-gutter:stable;overflow:hidden auto}`，root 无右 padding），而插件 CHAT 导航仍按 rc.1 的两层结构（navigation 根 `padding-right:inline` + list-area `margin-right:-inline` + list `margin-right:2` 并承担滚动），导致对话行比原生行窄约 8px、滚动条位置与 header 顶部各偏 2px。修复（`src/styles.ts`）：按 rc.2 几何重写 `.dsh-chat-navigation`（padding-right 0）、`.dsh-chat-navigation-list-area`（listArea 滚动版：margin-left -4 / margin-right calc(2px - inline) / padding-right calc(inline - 5 - 2) / scrollbar-gutter stable / overflow hidden auto）、`.dsh-chat-navigation-list`（合并为 treeBody/list：padding-bottom 16、overflow visible）、header（去掉 2px top margin 与 -4px 负 margin）。回归：`check-sidebar-rows` 的 native 参考更新为 rc.2 结构，48 项（行 paint 边缘、滚动条水平/垂直边界在 192/280/420 宽度与 inset 12/16 下与原生一致）通过；全部门禁、5组×119、构建 40 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.26-b3a00dd41b0a.tgz`（247086 bytes/48文件）已装 desktop。未提交/未推送（等用户验收）。

## 2026-11-12 0.2.26 已发布 npm

发布 0.2.26（含 rc.2 侧栏全局面板入口隐藏修复：adapter 识别 + html 根标记/CSS 结构兜底双路径；sidebar-022 65 项）。流程：临时 npm 配置网页登录 → 2FA → publish（后台处理后生效）→ 校验公开 tarball 与正式包**逐字节一致**（247123 bytes / 48 文件，SHA256 `bc2287aa52c5fc472ed8309273d9525c57e43bc9cd9bc2dac7448bd0fb8357d2`）；latest/dist-tags=0.2.26；临时凭据已 logout、目录删除、PTY 关闭。本机 desktop 已装同内容候选 `70aa043984a1`（版本号 0.2.25）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-12 未发布改动：DSH 0.2.2-rc.2 侧栏全局面板入口在 CHAT 下隐藏（含首次误判修正）

DSH 更新到 0.2.2-rc.2 后，CHAT 模式侧栏显示出 HARNESS 的「插件」「自动化任务」「更多」三个全局面板入口（截图红框）。根因：rc.2 把全局面板入口从旧的 root 直接子 NAV 移到 scrollArea（grid）内的 panelList（grid-area 2），旧适配只标记 root 直接子元素 NAV 为 panel-region，新入口未被覆盖。修复（`src/sidebar-adapter.ts` + `src/styles.ts`）：在已证实的 root/brand 链内严格识别 rc.2 结构（root > scrollRegion > scrollArea > [panelList, regionArea(data-slot=sidebar.workspaces)]，panelList 为区域前唯一兄弟且含 button），CHAT 模式给 panelList 标记 `data-dsh-chat-panel-list="true"` 并由 CSS 隐藏；HARNESS 恢复可见、dispose 恢复全部属性；未知结构不猜测。两次候选未生效的修正：① 首版识别误把 panelList 当 DIV（实际是 `nav`，aria-label=panels.label），已放宽为 NAV/DIV + aria-label/button；② 实测仍存在，判断侧栏 adapter 可能未 attach（品牌链/dom 结构差异），追加**不依赖 adapter 的兜底**：client publish 时给 `document.documentElement` 设置 `data-dsh-chat-mode`（CHAT/HARNESS 同步，dispose 移除），CSS 增加结构规则 `html[data-dsh-chat-mode="chat"] [data-sidebar-scrollport] > nav[aria-label]{display:none}`（rc.2 展开态 scrollArea 的直接子 NAV 只有 panelList；会话列表在 regionArea 内不受影响）；adapter 的 panel-list 标记仍在（覆盖折叠态）。sidebar-022 增至 65 项（含无 adapter 的兜底隐藏/非 CHAT 可见）。候选 `artifacts/dsh-deepseek-chat-0.2.25-70aa043984a1.tgz`（247122 bytes/48文件，版本号 0.2.25）已装 desktop；全部门禁/5组×119/构建 40 产物通过。DSH 0.2.2-rc.2。未提交/未推送（等用户验收）。另：安装时发现用户环境的 `dsh-codex-subscription@3.2.6` 与 rc.2 不兼容警告（非本插件，未处理）。

## 2026-11-11 0.2.25 已发布 npm

发布 0.2.25（按顺序递增；包含：HARNESS 搜索框重开修复、CHAT 任何状态 Cmd/Ctrl+N 打开 CHAT 新会话（宿主 keydown 拦截 + 可选 shortcuts 服务 registry 的 webview 路径接管）、此前 0.2.24 的自动聚焦/文字头像/设置样式文案等全部内容）。流程：临时 npm 配置网页登录 → 2FA → publish（后台处理后生效）→ 校验公开 tarball 与正式包**逐字节一致**（246755 bytes / 48 文件，SHA256 `89cab74c21458df98f505ede54887c281aeebf74ea1213bbbf5295b9ff44e3cf`）；latest/dist-tags=0.2.25；临时凭据已 logout、目录删除、PTY 关闭。本机 desktop 仍装 0.2.24 本地候选 `46d4661d77cd`（内容与 0.2.25 相同，仅版本号不同）。Git 改动未提交/未推送（等用户指令）。

## 2026-11-11 未发布改动：Cmd+N 最终方案（保留转发 + 接管 registry 的 webview 路径）

用户要求 CHAT 任何状态（含网页输入框聚焦）按 Cmd+N 都打开 CHAT 新会话。方案 C（移除 marker）只能让网页内 Cmd+N 无动作，因为主进程仍会 preventDefault。最终实现：恢复 webview 的 `data-sidebar-browser-frame`（DSH 主进程照常把网页内快捷键转发到 renderer registry），插件通过可选 `ctx.inject(['shortcuts'])` 取得服务实例并包装 `registry.dispatch`：仅当 `context.source === 'webview'` 且 CHAT 激活时，primary+N（macOS Cmd / Windows 与 Linux Ctrl，非 Shift）→ 调用 consume 并 `bridge.commandWebsite({type:'new'})` 打开 CHAT 新会话；其余 webview 输入返回 pass（不执行），保持 CHAT 内 DSH 桌面快捷键不作用于 HARNESS。非 webview 来源与 HARNESS 模式原样转发；teardown 恢复原 dispatch。宿主外壳焦点仍由 renderer keydown 拦截处理。Windows 适配：平台由 `shortcutPlatform(navigator.platform)` 判断（Win32→control），DSH 主进程转发的 input 含 control 字段，单测覆盖两种平台。

风险：依赖 DSH 内部服务实例的 `registry.dispatch`（非公开契约，但 service 通过可选 inject 获取；服务缺失或形状变化时静默跳过，降级为原 DSH 行为——即 Cmd+N 会创建 HARNESS 会话）。已加包装前存在性检查与清理恢复；DSH 升级检查清单包含 Cmd+N 场景。验证：`dsh-new-session` 单测 5、check-shortcuts 17、window-contracts 48（假 shortcuts 服务）、bootstrap marker 断言、全部门禁/负对照/5组×119、构建 40 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.24-46d4661d77cd.tgz`（246756 bytes/48文件）已装 desktop。未提交/未推送（等用户验收）。

## 2026-11-11 未发布改动：方案 C 实施（CHAT guest 退出 DSH HARNESS 快捷键转发）

按用户确认的方案 C：CHAT webview 不再设置 `data-sidebar-browser-frame`（该属性只被 `dsh-client-shortcuts` 用于识别“来自 sidebar webview 的桌面快捷键转发”），因此 DSH 主进程 `before-input-event` 转发到宿主 renderer 的 `shortcutsInput(kind:"webview")` 会被 renderer 的 frame 检查忽略——CHAT 网页内按 Cmd/Ctrl+N 不再创建 HARNESS 新会话，宿主的 renderer 拦截仍然处理外壳焦点场景。预期副作用（已与用户确认可接受）：CHAT 网页焦点时 DSH 桌面快捷键失效——Cmd+N（新建会话）、Cmd+K（搜索会话）、Cmd+O（添加工作区）、Cmd+Alt+G（重命名）、Cmd+Alt+F（fork）、Cmd+Shift+A（归档）；普通输入/复制粘贴/插件切换快捷键/CMD+W 关闭页面不受影响，HARNESS 模式完全不受影响。webview 元素由插件创建，无需 MutationObserver 恢复。回归：bootstrap 断言 guest 无该属性、shortcuts 源码断言不设置该属性；全部门禁/负对照/5组×119、构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.24-709fdafa81eb.tgz`（245957 bytes/47文件）已装 desktop。未提交/未推送（等用户验收）。

## 2026-11-11 未发布改动：CHAT 网页焦点下 Cmd+N 的根因（待定方案）

用户实测：焦点在 CHAT 网页输入框时按 Cmd+N 仍会打开 HARNESS 新会话。已在 `app.asar` 主进程 `/lib/main.js` 定位确切路径：DSH 桌面主进程对 sidebar webview 注册 `attachGuest → before-input-event`，按 renderer 下发的快捷键表匹配后 `event.preventDefault()` 并向宿主 renderer 发送 `DESKTOP_IPC.shortcutsInput { kind: "webview", ... }`；renderer 的 `installNativeKeyboard` 收到后直接 `registry.dispatch` 执行 `session.new`，**不经过 DOM keydown**，因此插件的 renderer capture 拦截无效（仅当焦点在 DSH 外壳、按键走 DOM 时插件拦截有效）。该路径不能通过页面注入或 renderer 层阻止。可行方案：A) 接受（网页焦点下 Cmd+N 由 DSH 处理；外壳焦点下插件拦截）；B) 在 DSH 设置中把 session.new 改为其他键；C) 限定 DOM 规避：CHAT 模式移除 webview 的 `data-sidebar-browser-frame` 使 renderer 的 webview 转发检查失败（副作用：CHAT 内其他桌面层快捷键转发失效，且属于宿主私有 DOM 适配，可撤回）。待用户选择后实施。

## 2026-11-11 未发布改动：HARNESS 搜索框重开与 CHAT 内 Cmd+N

用户报两个问题：① HARNESS 点击侧栏搜索图标展开、关闭后再切 CHAT 回 HARNESS，搜索框又打开；② CHAT 模式按 Cmd+N 跳回 HARNESS 并开 HARNESS 新会话。

① 根因：插件的 `guardHarnessSearchReplay`（拦截 WorkspaceBrowser 重挂载时重放 searchRequest）只匹配旧 slot children（`sidebar.workspaces.session.menu.item`），当前 DSH 0.2.2-rc.1 的 `sidebar.workspaces` children 是 `session.row.action`/`directoryFlow`，所以 guard 从未安装。修复：匹配条件兼容三种 children 形态；实现抽到 `src/search-replay-guard.ts`，新增 `check:sidebar-search-guard`（4 项：当前/旧 slot 形态安装、首帧 searchRequest 映射为 0、清理恢复、无关形态不动）。

② 根因：DSH 在 `dsh-client-ui-workspace` 注册 `session.new` 快捷键（primary+N → `navigation.startSession()`），其 dispatch 会跳过 `defaultPrevented` 的事件。修复：插件在 CHAT 模式的宿主 window keydown capture 中拦截 primary+N（mac Cmd / 其他 Ctrl），preventDefault + stopImmediatePropagation 后 `bridge.commandWebsite({type:'new'})`，DSH 不再启动 HARNESS 会话；CHAT 网页内由注入的 guest 拦截脚本识别 primary+N 并报告 `dsh-chat-shortcut:new`（宿主 console-message 路由到 CHAT 新会话）。若用户把切换快捷键设为同一个键，切换快捷键优先。回归：shortcuts 12、bootstrap 78（guest primary+N 与宿主 new 路由）、guard 4 项及全部门禁/负对照/5组×119、构建 39 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.24-a83ee5f71101.tgz`（245835 bytes/47文件）已装 desktop（本地候选，版本号仍 0.2.24）。未提交/未推送（等用户验收后指令）。

## 2026-11-11 0.2.24 已发布 npm

发布 0.2.24（按顺序递增；含自动聚焦、文字头像识别+两处 proof 补齐、快捷键全局优先（网页内注入拦截）、设置控件/文案/英文翻译、DSH 0.2 全线兼容、README 同步）。流程：临时 npm 配置网页登录 → 2FA → publish（202 处理后生效）→ 校验公开 tarball 与正式包**逐字节一致**（245227 bytes / 46 文件，SHA256 `2161c43f2c4b6bc2e0ee73e395acc9e1c44d1624f35c95e8bd11d6ee14976611`）；`latest`/`dist-tags` 已为 0.2.24；临时凭据已 logout、目录删除、PTY 关闭。本机 desktop 仍装 0.2.23 候选 `a10acda7d424`（内容与 0.2.24 相同，仅版本号不同）。本轮已提交并推送 main。

## 2026-11-11 0.2.24 实现：切换快捷键全局优先（网页内注入拦截）

用户实测：HARNESS 输入框与网页内 Tab 的优先级中，CHAT 网页内仍由网页处理 Tab、未切回 HARNESS。根因：Electron `<webview>` 标签**不转发可取消的 `before-input-event`**（该事件只在主进程 WebContents 上可取消），此前基于它的监听在真实环境不会触发；fixture 用 dispatchEvent 模拟因此是假阳性。改为：在 approved guest 内注入一个 capture 阶段 keydown 监听（`window.__dshChatShortcut`），命中配置的任一快捷键时 `preventDefault` + `stopImmediatePropagation`（网页收不到按键），并通过 `console.log('dsh-chat-shortcut:<action>')` 报告；宿主监听 webview 的 `console-message` 事件解析标记后切换。IME 组合、长按重复不处理；配置变化时重新注入更新。回归改为在 fixture 页面**真实执行注入脚本**并断言 Tab 被拦截/IME 不拦截/宿主按 console 标记切换。全部门禁/负对照/5组×119、构建 38 产物通过；候选 `artifacts/dsh-deepseek-chat-0.2.23-a10acda7d424.tgz`（245227bytes/46文件）已装 desktop。本轮已提交并推送 main。

## 2026-11-11 0.2.24 实现：文字头像修复合并与两处补齐

把外部贡献的文字头像识别合并进本地 main（合并提交 `ab240fa`；冲突仅版本相关的 package.json/lib/build-manifest，版本保持已发布 0.2.23 并按源码重建 lib）。审查发现该修复把 proof 值扩为 `footer-v1`/`footer-text-v1`，但另有两个消费者仍硬编码 `footer-v1`：`src/website-conversation-actions.ts`（文字头像账号下重命名/置顶/分享/删除会报错）与 `src/website-sidebar-collapse.ts`（官网侧栏折叠失效）。已改为按属性存在 `[data-dsh-chat-profile-confirmed]` 匹配两种证明，并在 `check:website-text-avatar` 中加源码回归，防止再次遗漏。随后叠加本地的自动聚焦/设置样式/文案改动，重建 lib，跑 text-avatar 31+负对照、composer 单元/fixture、全部门禁、5 组窗口与构建 37 产物通过。候选 `artifacts/dsh-deepseek-chat-0.2.23-0963f0bc1608.tgz`（243527bytes/45文件）已装 desktop（0.2.23 本地候选）。本轮已提交并推送 main。

## 2026-11-11 0.2.24 实现：文字头像账号的密码登录后空白（外部贡献）

Windows DSH 0.2.2-rc.1、正式插件 0.2.23 实机复现：账号密码登录后官网已经进入 `/`，侧栏、账号区和输入框存在，文档为 complete；账号头像是包含一个字母的 div，旁边另有昵称，整个文档没有 img。旧账号识别只从 img 起步，且昵称读取拒绝第二个文字叶子，随后 profile fallback 将 body 设为透明并让 guest 隐藏，最终适配超时。此证据定位文字头像结构，不把国际账号身份泛化为所有账号的原因。

修复在已有侧栏/页脚几何边界内补充文字头像：只接受可聚焦账号行、首个单字符字母/数字头像、单一昵称及菜单图标，排除链接、输入控件、菜单/弹窗和不合格几何。头像字母不计入昵称；独立 footer-text-v1 证明支持隐藏侧栏后的复用与失效撤销。账号菜单使用已验证头像标记，使文字头像的外观同步和退出登录仍能正常触发。图片头像路径保留；凭据白名单、站点请求及认证协议不变。

验证：新增 `check:website-text-avatar` 31 项基于脱敏现场结构的浏览器回归；修复前失败、修复后通过、移除支持的负对照正确检出。类型、compat、SDK、窗口契约、sidebar-022、外链、下载、品牌、切换器、侧栏、guest、bootstrap、header、快捷键/捕获、presentation、title、5 组窗口识别以及 bootstrap/header 负对照通过。额外运行旧 `check-website-settings-browser.mjs`：42 项中 10 项失败，原作者 origin/main 内存对照逐项同样失败，未将该旧 fixture 计为通过。

实机验收（Windows DSH 0.2.2-rc.1，独立临时 profile）：用户自行完成普通账号密码登录后，聊天页、历史镜像、登录已保存状态正常；输入测试草稿并清空（未发送消息）；CHAT/HARNESS 往返、官网刷新均恢复正常；完整退出进程并重新启动后，无需再次输入凭据即恢复登录和聊天页。最终候选包 SHA256 为 c280b61b8214437e9a44749c30ccd7cbd92cc9bc0c35d96f54650f84c15c7878，原有其他 13 个插件和配置保留。未测试所有账号类型、第三方重新授权或真实消息生成；已随 0.2.24 发布 npm。

## 2026-11-11 0.2.24 实现：DSH 0.2 全线兼容与 README 兼容范围整理

按用户要求把兼容范围从「0.2.0-rc.2 / 0.2.1-rc.1 / 0.2.2-rc.1 分段枚举」扩展为 DSH 0.2 全线：`>=0.2.0-rc.1 <0.2.1-0 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0`（engine 与 3 个 DSH peers 一致），覆盖 0.2.0 / 0.2.1 / 0.2.2 三条发布线（含各线 RC 与正式版），仍排除 0.2.1/0.2.2 早期内部预发与全部 0.2.3 预发。

兼容性核对：下载 0.2.0-rc.1 与 rc.2 官方 SDK 包逐包 diff——除 primitives 在 rc.2 新增 `MenuGroup`/`observeStickyMenuGroups`（插件未使用）外 API 一致；把 node_modules 替换为 0.2.0-rc.1 全套 SDK 类型跑 tsc，修复两处类型/能力差异后通过：①`settings.section.icon` slot 为 0.2.2 新增，旧壳无此 seat，改为 spec 检测 + inject try/catch + DOM fallback；②Menu 的 `minWidthFromAnchor` 为后加 prop，改为兼容 spread。0.2.0/0.2.1 无 `dsh-client-ui-file-actions`（0.2.2-alpha.3 起才有），附件保存在该两线不可用（已有 optional inject 防护，会提示失败），其余功能正常。

验证：rc.1 SDK 类型 tsc 通过；compat 29 版本×4 字段、tsc、sdk 契约、bootstrap/header/guest/window/title/brand/sidebar/presentation/links/downloads/sidebar-022/switcher/shortcuts/capture、两项负对照、5 组窗口×119、构建 36 产物/4 模块全部通过。README 中英兼容范围已改为「0.2.x（从 0.2.0-rc.1 起，三条发布线）」，并补充 0.2.0/0.2.1 附件保存限制。

候选 `artifacts/dsh-deepseek-chat-0.2.24-8cb4ede480c7.tgz`（241253 bytes/44文件，SHA256 `8cb4ede480c73e90221c65269c50fd944a401722037314e06fea5c9149b005a1`）已装 desktop，44/44 同包、依赖与 lock 锁定；未发布 npm、未自动重启。0.2.0-rc.1 无该版本安装包，未实机验证，仅有类型/契约与合成回归证据。

## 2026-11-11 11:10 0.2.23 已公开发布 npm

用户实测第三方登录与常规功能正常后要求发布。中英 README 发布版/安装示例已同步 0.2.23；类型、构建与分发通过；正式包 `artifacts/dsh-deepseek-chat-0.2.23-5e2cd85cbacf.tgz`（240761 bytes/44文件，SHA256 `5e2cd85cbacf86896d5fa165fe3ca71dec0eba1b9d94a9730ff0239765b5710b`）。

用 0700 临时目录 + 0600 独立 npmrc/cache 完成网页登录（whoami=xingxingbk），用户完成本次发布 2FA；唯一一次 `npm publish` 退出 0 并返回 `+ dsh-deepseek-chat@0.2.23`（提示 processing）。传播后匿名核验：完整元数据与 install-v1 的 `dist-tags.latest` 均为 0.2.23 且版本存在（30 个版本）；公开 tarball 下载 240761 bytes，SHA256 与正式包逐字节一致；`shasum=91b3fae722c9ebec550664ae4a7826d8b33acd475`、`integrity=sha512-NChqKLXsryuiP81XrMcxLP2ZayI/VCLW9IbowR5ufTWcAr4A+l1QLnuxLKuJDrDtRfe48brwiCI2e9FMMUPqog==` 与发布输出一致。临时会话已 logout、临时目录删除、PTY 关闭；未使用用户原 npmrc。

本机 desktop 已装同字节的 0.2.23 候选（`5e2cd85cbacf`），无需重装；未自动重启。0.2.23 内容：external provider 登录页通用显示（Google/Apple/微信/Microsoft/企业 SSO；外部 HTTPS 认证页显示并取消适配计时，不执行 DeepSeek 脚本、不冒充登录，返回 DeepSeek 恢复原流程）、Windows 构建路径分隔符与负对照修复，以及 0.2.22 的设置页统一、模式切换快捷键与 README 重写。

## 0.2.23 设置页统一、快捷键切换与 README 重写（2026-11-10 21:50）

需求：设置页控件高度统一、布局保持卡片但统一细节；新增快捷键切换 CHAT/HARNESS（开关、两个捕获输入框、保存、恢复默认、组合键、边界处理、冲突警告、相同=T切换）；README 重写使用说明与限制。

实现：
- 控件统一 `--dsh-chat-control-height:32px`，设置页输入框/下拉/保存按钮/开关/快捷键输入框同行对齐；保留四张卡并统一下拉标题层级。
- 新增 `src/shortcuts.ts` 纯逻辑：规范化/解析/显示（meta 平台化）、保留键清单、捕获状态机、监听过滤、Toggle/定向语义。
- client 在 `globalThis` capture 监听 keydown：仅窗口聚焦、非编辑元素、非 CHAT 网页、非输入法组合时生效；命中拦截默认行为并切换模式；关闭开关即失效。
- 设置页新增“快捷键切换模式”：开关、两个捕获输入框（聚焦捕获、清空图标、占位与提示）、保存（两框必填）、恢复默认、相同=T 提示；偏好经官方 settings 持久化。
- README 中英重写：核心功能、如何更好地使用（先聊透再动手、省 Token/上下文）、快速开始、功能说明、限制 8 条、隐私、兼容。

验证：快捷键纯逻辑 8 项 + 客户端接线断言；捕获交互浏览器 17 项（组合捕获、Esc、Backspace、纯修饰、保留键、保存、恢复默认、开关持久化）；设置页 83 项（新增控件高度统一）；header 50、bootstrap 51、guest 14、窗口契约 48、title 38、品牌提示 31、侧栏 48、外链、下载 13、负对照、5 组窗口×119 通过；类型与分发 36 产物/4 模块通过。

2026-11-11 01:52 用户决定放弃焦点保护（仍不理想）。已完整回滚：删除 `src/focus-guard.ts` 与 5 项 Node 测试，移除 client 的 `selectModeFromShortcut`/guard 调用与 check:shortcuts 断言，快捷键恢复 `mode.select` 直连；焦点行为交还 DSH 原生（切回 HARNESS 由宿主 composer 自行聚焦）。构建产物回到 36 产物/44 文件，候选 `artifacts/dsh-deepseek-chat-0.2.23-82a754c491f9.tgz`（239279 bytes/44文件，SHA256 `82a754c491f9a426ae09f71186aea8c232e58b6725e64e141471c1d9264b9b32`，与上次回滚版本字节一致）已装 desktop，44/44 同包、依赖与 lock 锁定。未发布 npm、未自动重启。

## 0.2.22 侧栏品牌行与兼容提示修复（2026-11-10 20:45）

问题：部分用户（含装第三方侧栏 UI 插件者）品牌词标被裁成“dee”且出现无法关闭的兼容提示。根因是品牌行视觉依赖接管校验成功：接管失败时不可收缩标记不打，原生容器收缩裁剪词标；提示为常驻 alert、无关闭。

修复：
- `sidebar-adapter` 新增独立的 `markBrandVisual`（可撤回），由品牌组件在识别到 `aria-hidden` 品牌行后自行维护不可收缩标记，接管失败不再影响词标宽度。
- 品牌行结构完全无法识别时，隐藏自有词标，避免半截文字；品牌行保留官网图标。
- 未适配时切换器自动使用图标样式，避免文字胶囊挤压品牌区。
- 兼容提示可关闭并持久化（官方 settings `brandNoticeDismissed`），role 改为 status；Chat 设置新增“重新显示提示”。
- 新增回归：视觉标记独立/可撤回、词标 102px 不裁、未适配图标降级、提示关闭/持久化/恢复（设置页 82 项、品牌提示 31 项）。

类型与分发 35 产物通过；header 50、bootstrap 51、guest 14、窗口契约 48、title 38、品牌提示 31、侧栏 48、设置 82、外链、下载 13、负对照、5 组窗口×119 通过。候选 `artifacts/dsh-deepseek-chat-0.2.22-633d1b997d34.tgz`（232613 bytes/43文件，SHA256 `633d1b997d34d4cbed0e174e204c491cd6aab6a7a56cf31373d11ccaedad87c7`）已装 desktop。未发布 npm、未自动重启。

## 0.2.21 已公开发布 npm（2026-11-09 19:20）

用户明确要求发布。发布前中英 README 的发布版与安装示例同步为 0.2.21；类型与 `release:prepare` 通过；正式包 `artifacts/release-0221/dsh-deepseek-chat-0.2.21.tgz`（231718 bytes/43文件，SHA256 `2fb95234ef3d3bc925a4221b18db1c659e52e1b99bc9f9bc833ec5c35f9ce0d4`）。

经独立临时 npm 配置完成网页登录与发布确认，唯一一次 publish 退出 0（`+ dsh-deepseek-chat@0.2.21`）。注册表传播后核验：`latest` 与 dist-tags 均为 0.2.21；公开 tarball 逐字节同本包、sha512 integrity 与 sha1 shasum 匹配、43 文件、中英 README 均为 0.2.21。临时会话已 logout、目录核实后删除、PTY 关闭；原 `~/.npmrc` 未使用。

本机 desktop 仍装同代码候选 `f1a6c62f964c`（仅 README 版本行不同），未重装/重启。

## 0.2.21 设置文案改为“缓存”（2026-11-09 19:00）

按用户要求调整 Chat 设置文案：标题“离开 CHAT 时网页是否保留”改为“CHAT网页是否缓存”；选项“保留网页”改为“缓存网页”；提示说明改为“缓存网页时，再次切回CHAT模式时无需等待加载，但期间无法打开开发者工具（F12）；立即释放时，在HARNESS下可以使用（F12），但切回CHAT模式时会重新加载网页；延迟释放兼顾两者，会在离开CHAT一段时间后释放缓存。”；下拉 aria-label 同步为“网页缓存方式”。中英 README 与需求现行描述同步使用“缓存”术语。

验证：设置页 77 项（标题/控件/提示交互）通过，其余门禁保持通过。候选 `artifacts/dsh-deepseek-chat-0.2.21-f1a6c62f964c.tgz`（231719 bytes/43文件，SHA256 `f1a6c62f964c4bbba5be5a2a9b9e5885cda85af94c5178408f2aab461b392102`）已装 desktop。未自动重启。

## 0.2.21 下载通道覆盖普通代码块与图片（2026-11-09 18:30）

用户反馈普通代码块（非 Mermaid）右上角“下载”无反应——此前下载通道只识别 Mermaid 的三项导出菜单。扩展同一受限通道：

- 代码块内文本为“下载/Download”、或按钮 `aria-label` 含“下载/download”时授权后续 `a[download]`；Mermaid 仍走原三项菜单路径，普通代码块直接下载。
- 直接点击的 `a[download]` 下载链接无需前置菜单，凭可信点击授权。
- 文本/代码扩展名白名单（py/js/ts/json/yaml/html/sql 等）按 `text/plain` 保存；图片 jpeg/gif/webp/bmp 校验文件头后按实际 MIME 保存；16 MB 上限、文件名与内容校验不变。
- 其他程序化下载（无用户手势）仍不接管，保持宿主策略。
- 二进制附件（pdf/doc/docx/xls/xlsx/ppt/pptx/zip/rar/7z/gz/tar/音视频/电子书等）按 `application/octet-stream` 原样保存；data URL 来源放宽到常见 `image/*`，不再误拒图片。
- `window.open('blob:…'/'data:…')` 不再被当成失效外链报“无法打开该链接”（生成的资源不是可导航链接）。

**未覆盖/待实测**：文件选择上传依赖宿主对话框；语音输入依赖宿主麦克风权限；右键“另存为”、iframe 内下载、无用户手势的程序化下载、非白名单扩展名均不接管。普通“复制”走官网原生剪贴板（只对分享 URL 有 fallback），若复制无反应需另查。

验证：下载通道 13 项（原 9 + 普通代码块 .py、直点 .txt、aria-label .jpeg、二进制 .pdf）；外链新增 blob/data 静默用例；header 50、bootstrap 51、guest 14、窗口契约 48、title 38、品牌 27、侧栏 48、设置 77、外链、负对照、5 组窗口×119 通过；类型与分发 35 产物通过。

候选 `artifacts/dsh-deepseek-chat-0.2.21-5ff291bf1748.tgz`（231681 bytes/43文件，SHA256 `5ff291bf1748f466065d9e7043de156163e47e5a9ee06fe2eac7bcf960a69e74`）已装 desktop，43/43 同包、依赖与 lock 锁定。未发布 npm（0.2.20 为当前公开版）、未自动重启。

## 0.2.20 已公开发布 npm（2026-11-09 14:53）

用户明确要求发布。发布前中英 README 的发布版与安装示例同步为 0.2.20；类型与 `release:prepare` 通过；正式包 `artifacts/release-0220/dsh-deepseek-chat-0.2.20.tgz`（230230 bytes/43文件，SHA256 `efe114d9fc872a1cf2fd35c770216393112a1b97435a682651230735473260d0`）。

经独立临时 npm 配置完成网页登录与发布网页确认，唯一一次 publish 退出 0（`+ dsh-deepseek-chat@0.2.20`）。注册表短暂 404 传播后核验：`latest` 与 dist-tags 均为 0.2.20；公开 tarball 逐字节同本包、sha512 integrity 与 sha1 shasum 匹配、43 文件、中英 README 均为 0.2.20。临时会话已 logout、目录核实后删除、PTY 关闭；原 `~/.npmrc` 未使用。

本机 desktop 仍装同一代码的候选 `b117404ccfea`（仅 README 版本行不同），未重装/重启。代码已合并至 `main/919bb28`。

## 0.2.20 收尾审查：清理残留与补漏（2026-11-09 17:20）

逐项复查本轮改动，处理掉以下遗留：

- **失效注释**：`website-guest` 仍描述“离开 CHAT 释放”，与可配置生命周期不符；`website-navigation` 的就绪注释仍写“只要求身份+隐藏侧栏”，实际还要求顶部行已接管。两处已改为当前行为。
- **常量漂移**：`5/3600/60` 在 client、ui、web-surface 各写一份；统一引用 `preferences.ts` 的 `WEBSITE_RELEASE_DELAY_MIN/MAX` 与 `DEFAULT_SWITCH_PREFERENCES.websiteReleaseDelay`。
- **首帧空值**：延迟输入初值可能为 `undefined` 字符串，改为回退默认 60 秒。
- **重复错误**：保存失败的提示会同时出现在“切换按钮”和“CHAT 网页”两张卡；移除新卡里的重复渲染，统一在偏好卡显示一次。
- **无谓 acquire**：立即释放模式下以 HARNESS 启动时首帧会先创建再释放网页；初始化即置为已释放。
- **旧样式**：确认 `dsh-chat-lifetime-options/choice/delay*` 等上一版类名在样式与 JSX 中均已无残留；9 个启动 Chrome 的测试脚本全部带下载拦截。

验证：类型；构建/分发 35 产物 4 模块；header50、bootstrap51、guest14、窗口契约48、title38、品牌27、侧栏48、设置77、外链、下载9、负对照、5 组窗口×119 全部通过；`git diff --check` 干净。

候选 `artifacts/dsh-deepseek-chat-0.2.20-b117404ccfea.tgz`（230231 bytes/43文件，SHA256 `b117404ccfea87bab25220235e6f1bc933f88418c4c5cd51708a0f319f29bb3b`）已装 desktop，43/43 同包、依赖与 lock 锁定。npm 0.2.20 已发布，代码已合并至 `main/919bb28`；未自动重启。

## 0.2.20 测试脚本不再写入下载目录（2026-11-09 17:00）

用户反馈优化过程会启动多个浏览器并在“下载”文件夹留下大量文件。核查：headless Chrome 测试用例触发了下载，Chrome 默认保存到系统下载目录，强制结束后留下 33 个 53 字节的 `未确认 *.crdownload`；无 headless 进程残留。

处理：清理该 33 个测试残留；给 9 个启动 Chrome 的测试脚本统一加 `Browser.setDownloadBehavior{behavior:'deny'}`，fixture 不再写下载目录。验证依次跑下载/设置/标题/窗口（5 组）测试后，下载目录仍为 0、无 headless 残留。脚本不进入 npm 包，无需重装。

## 0.2.20 提示改为点击展开、移出关闭（2026-11-09 16:40）

按用户要求把 `?` 从悬停 Tooltip 改为点击展开、鼠标移出关闭的说明浮层：`?` 为可聚焦按钮（aria-expanded/Esc 关闭），浮层以标题行相对定位展示在下方，样式沿用卡片描边与主题色；移出标题区域即关闭。

验证：presentation 77 项（点击展开、移出关闭、标题/控件/延迟输入），其余门禁与 5 组窗口×119 通过。候选 `artifacts/dsh-deepseek-chat-0.2.20-480bc247de3f.tgz`（230110 bytes/43文件，SHA256 `480bc247de3f4123ada802fd2094430ec2da9cc2ed2c319a9e2ee78b945fad9c`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 提示文案改为说明取舍（2026-11-09 16:20）

按用户要求把提示图标文案改为说明“保留网页”与“立即释放”的区别：保留时切回 CHAT 无需等待加载，但网页存在期间无法打开开发者工具；立即释放时切回 CHAT 需重新加载，但 HARNESS 下可使用开发者工具；延迟释放兼顾两者。

验证：presentation 75 项通过，其余门禁与 5 组窗口×119 保持通过。候选 `artifacts/dsh-deepseek-chat-0.2.20-fb973ba078d0.tgz`（229851 bytes/43文件，SHA256 `fb973ba078d0ba46ee66073d848c2614679e3378104cea22dbd84373c35790ac`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 设置标题样式与提示文案修正（2026-11-09 16:00）

用户反馈新卡片标题“离开 CHAT 时网页是否保留”字号偏大偏粗，未与“切换按钮”一致；提示图标文案过细。原因：h3 样式作用域只覆盖 `.dsh-chat-presentation-settings`，新卡片类名不同，回退到浏览器默认 h3。修正：把 h3 规则扩展到 `.dsh-chat-website-lifetime`；提示文案简化为“控制离开 CHAT 后网页是否继续保留在内存中。”。presentation 75 项通过，其余门禁与 5 组窗口×119 保持通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-0a3bbbd54b16.tgz`（229731 bytes/43文件，SHA256 `0a3bbbd54b166c88582653f9947ed9bf516e5ebc904fbd7bc8cc83ae0cca3ffb`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 CHAT 网页设置与切换控件对齐（2026-11-09 15:30）

用户反馈：切换选项时出现“切换按钮设置保存失败”；错误文案贴近分割线；选项样式与上方“切换按钮”不一致；要求标题为“离开 CHAT 时网页是否保留”、选项“保留网页/延迟释放/立即释放”，延迟释放时像文字样式一样出现分割线+数字输入（默认60秒）+保存，去掉小字描述，标题后加提示图标悬停显示说明。

修正：
- 保存结果改为与存储快照比对（volatile 写入可能返回 false 但值已生效），错误文案统一为“CHAT 设置保存失败，请重试。”；错误块与分割线间距加大。
- 设置卡改为与“切换按钮”相同的标题行+右侧下拉控件；标题加 `?` 提示图标（Tooltip 显示三种模式的说明）；顺序为保留/延迟/立即；延迟模式显示分割线与数字输入、保存按钮；去掉所有选项下的小字描述。
- 新增样式 `dsh-chat-preference-heading/hint`、`dsh-chat-lifetime-editor`，复用现有 preference-row/divider/labels 布局。

验证：presentation 75项（下拉控件、提示图标、标题文案、延迟输入与分割线、非延迟时隐藏）；bootstrap51、guest14、header50、窗口契约48、title38、品牌27、侧栏48、外链、下载9、负对照、5组窗口×119通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-1dfe5672e7df.tgz`（229818 bytes/43文件，SHA256 `1dfe5672e7df3cf9a2c07a88ff70451f9bdde7e44c40541bb1bbe24f7f8fe8c8`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 CHAT 网页保留方式可配置（2026-11-09 14:50）

用户实测方案 C 后开发者工具仍失效，要求改为可配置：Chat 设置新增“CHAT 网页”，默认保留，可改立即释放或延迟释放（输入秒数），每项带说明。

实现：偏好新增 `websiteLifetime`（retain/immediate/delayed，默认 retain）与 `websiteReleaseDelay`（默认 60，5–3600），经官方 settings 持久化；`holdsWebsiteGuest` 增加 released 参数；web-surface 在 HARNESS 下按偏好保留、立即释放或启动延迟计时（切回 CHAT/设置页会取消计时）。设置卡复用现有 `dsh-chat-settings-card` 布局与 `preference-row`/`note` 样式，选项为单选列表并附说明，延迟输入仅延迟模式显示。

验证：bootstrap 51项（默认保留不释放、立即释放、延迟 5 秒后释放、重进恢复、账号/崩溃/停用仍换租约）；guest14；presentation 74（新卡三选项+延迟输入）；header50、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、负对照、5组窗口×119通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-3c0cbec69bce.tgz`（229828 bytes/43文件，SHA256 `3c0cbec69bcecfea569b6593858f226f01c3174c8ffff083a98848e1f8a302ed`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 切换不再重载（方案 C，2026-11-09 13:30）

用户反馈每次 HARNESS→CHAT 都重新加载，希望恢复秒切。原因：0.2.20 为修 issue #14 在离开 CHAT 时释放网页，再进入必然重建。用户选择方案 C：保留网页进程，切走时主动失焦，尝试兼顾 F12。

修正：`holdsWebsiteGuest` 不再因模式切换返回 false（停用/未授权仍释放）；离开 CHAT 且设置未开时对 webview 调用 `blur()` 并 `window.focus()`，把键盘焦点交还 embedder。页面隐藏但不销毁，切回 CHAT 直接复用同一租约与文档。

验证：bootstrap 47项（离开 CHAT 保留同一 guest、无新 loadURL、重进复用；账号变化/崩溃/停用仍换租约或释放）；guest13（模式不再影响持有，停用/未授权释放）；header50、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、负对照、5组窗口×119通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-8bab8b05886d.tgz`（227995 bytes/43文件，SHA256 `8bab8b05886d0d8ae67be6988514def234b65009f388ba5a64361f482507dbb3`）已装 desktop，43/43 同包、依赖与 lock 锁定。**F12 是否仍可用需要真实 Electron 窗口实测**；若失效则回退释放方案。未自动重启。

## 0.2.20 首次窄窗补采分享尺寸（2026-11-09 13:10）

用户重开后直接最窄切 CHAT、再进会话：分享仍是移动版大尺寸；把窗口调宽再缩窄就正常。

根因：首次宽加载若落在新会话页（无分享），`share-metrics` 未采到；点进会话是站内跳转、视口已窄，需要“同文档补测”。但适配器在发现“窄窗且无尺寸”时**立即**打上一次性标记，而网页侧是否真正启动补测取决于启动控制器是否已就绪；未就绪被跳过时机会已被消耗，该文档永不再试。调宽时宽布局直接采样，故再缩窄正常。

修正：适配器只报告“需要补测”，不再消耗机会；由 Surface 在真正启动补测时计数（每文档≤2 次），新文档重置，站内切换会话重置预算。补测期间保持遮罩，测完恢复。

验证：bootstrap45项（含“未启动不消耗机会”“站内切换重置预算”“新文档重置”），header50、guest13、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、负对照、5组窗口×119通过。fixture 等待上限 3s→8s，避免慢机误报。

候选 `artifacts/dsh-deepseek-chat-0.2.20-bb92409c1656.tgz`（227933 bytes/43文件，SHA256 `bb92409c1656ca9545b12862d0c73cfccd52ce6e00ab5baea9bc9eafdc48a7b7`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 分享几何三档统一（2026-11-09 10:50）

用户确认顶部行已修好，只剩分享按钮：三档宽度下图标大小和悬停背景圆不一致，“分享”二字是官网悬停 tooltip、不需要调整。

根因：上一版只在 ≤767px 归一，且只选 `.ds-button__icon/.ds-icon/svg`；正常宽度仍由官网断点样式控制，窄屏内部结构不匹配时归一等于没盖住，悬停背景也没有尺寸基准。

修正：三档共用同一组实测几何——图标宽高与 `.ds-button__background` 宽高都从桌面按钮采一次，悬停背景以按钮中心对齐；桌面/窄屏都使用这组值，不再分断点。按钮外框仍 28×28，tooltip 保持官网行为。

验证：`check:website-header` 50项（三档背景统一为同一测量值、图标16、外框28、响应式对话/首页行）；bootstrap42、guest13、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、负对照、5组窗口×119通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-77b0c70ca387.tgz`（227901 bytes/43文件，SHA256 `77b0c70ca3876147d42f3286a7ca6b5135046e17b58f602da0ce42d90413bb3d`）已装 desktop，43/43 同包、依赖与 lock 锁定。未自动重启。

## 0.2.20 响应式顶部行接管（2026-11-09 10:40）

用户重开 DSH 后直接缩小窗口切 CHAT：官网菜单（收起侧栏）图标、新会话图标重新露出，分享图标仍是移动版大尺寸。先宽后窄则正常。

根因：顶部行接管只认桌面结构（`._2be88ba` 等）。窄布局加载时官网给的是响应式 DOM，适配器识别失败并清空标记，官网原始顶部控件直接暴露；首页（无标题行）此前从未被接管。

修正：
- 顶部行识别增加响应式分支：按内容区顶部几何 + 公开语义识别。对话页保留真实标题与唯一分享、隐藏官网菜单按钮；新会话页把该行标记为空行、隐藏其子控件并保留 48px 行高。
- 呈现门槛加“顶部行已接管”：检测到但接管失败时保持等待并可重试，不暴露原始控件；完全检测不到顶部行（中间页）以“缺失”放行，避免死锁。
- 解除桌面最小宽度后立即再适配一次，覆盖站点重建响应式顶部行的瞬间。
- 分享尺寸仍只在桌面采一次、窄屏归一，正常宽度零覆写。

验证：`check:website-header` 50项（新增响应式对话行/首页行、菜单隐藏、48px、标题内缩、分享28px）；bootstrap42、guest13、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、负对照、5组窗口×119均通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-4ddb8e280b43.tgz`（227774 bytes/43文件，SHA256 `4ddb8e280b4354e01027ddbfad33288d95748a0944b2fd86b5f01b290cf035e8`）已装 desktop，43/43 文件同包、依赖与 lock 锁定 hash。未发布 npm、未自动重启；请完整退出重开后按“启动即窄窗切 CHAT”复测。

## 0.2.20 显示门槛与分享样式修正（2026-11-09 10:xx）

用户重开后实测两个问题：首次切换 CHAT 右侧显示“CHAT 界面适配超时”；分享按钮悬停背景偏移、三种宽度不一致。

根因（代码可证）：
- 上一轮把“官网原生收起按钮存在”和“已采到桌面分享尺寸”放进了 `desktopReady` 硬门禁。真实官网可能没有该收起控件，或分享按钮的 `--l` class 假设不成立，于是 `ready` 永远不成立，30 秒后报超时并遮蔽整页。这是呈现门槛过严，不是页面加载失败。
- 宽窗口也被注入了分享 `padding` 和 `.ds-button__background{inset/width/height}` 覆写。该背景在官网使用 `left/top:50% + transform` 居中；覆写与原生 transform 叠加后背景圆被二次偏移，表现为悬停背景跑偏，同时正常宽度被改坏。

修正：
- 呈现门槛收敛为“身份已验证 + 原侧栏已隐藏”（与旧版一致）。标题适配、原生收起控件、分享尺寸样本降级为增强证据，缺失不再阻塞呈现；同文档宽测量只做一次（`data-dsh-chat-desktop-chrome-tried`），失败即放弃，不循环遮蔽。
- 正常宽度完全不覆写分享控件内部（padding/icon/背景/焦点/悬停均保留官网原生）。仅 ≤767px 的响应式替换节点归一为采样图标尺寸，悬停背景同步对齐到固定外框。

验证：类型；显式构建/分发35产物4模块；`check:website-header` 42项（含宽屏原生34px悬停背景不被替换、窄屏归一为28px、无收起/无分享证据仍 desktopReady）；`check:website-bootstrap` 42项；guest13、窗口契约48、title38、品牌27、侧栏48、设置72、外链、下载9、两个负对照通过；窗口识别5组视口×119项通过。

候选 `artifacts/dsh-deepseek-chat-0.2.20-304347d400e5.tgz`（227183 bytes/43文件，SHA256 `304347d400e5e0c0b4be9669096859429c9d73e5f125374ec681ee8527051ded`）已用官方 desktop CLI 安装：43/43 文件同包，dependency 与 lock 锁定 hash。未发布 npm、未自动重启；需完整退出重开 DSH 后实测三种宽度下的分享按钮与首次进入。

## 0.2.20 续审当前快照（2026-11-09）

- 用户报告分享图标仍不一致，窗口/侧栏尺寸变化会重载。重新审查确认：旧 `armWideBootstrap` 捕获 viewport.width 且进入 acquire effect 依赖；列表刷新分支直接 reload 未经过 bootstrap；旧 ready/blank finish/6秒宽度兜底并非新文档适配成功证据。此前8项是正则接线检查，不能证明这些行为。
- 已将 guest、文档、几何分离。CHAT 内 resize/分栏侧栏/抽屉开合仅投影布局，身份/模式/显式进程恢复决定租约。初载、真实列表刷新、重试和凭据恢复统一走文档事务；新页面先保持不小于1024px，DOM/主文档加载/桌面隐藏侧栏与标题尺寸证明通过后，确认 guest 的真实尺寸回执再显示。30秒超时遮蔽并给出重试，不露原始网页。headerless首页的首条会话/SPA登录返回可同文档临时测量，不重载。
- 分享控件按已验证的桌面 `--l` 分支实际 SVG/padding 取基准，保留原28px外框，不再写死20px；排除旧 `--xl`、隐藏重名Share、附近匿名图标。补充骨架标题行保护，以及迟到下载/凭据恢复/旧导航错误的 owner/document fence。
- 已通过：类型；显式构建与分发35文件/4共享模块；controller+生产React Surface行为42项；响应式标题/Share33项；两个内存负对照能抓回旧bug；guest规则13、title38、兼容/SDK/sidebar022/窗口契约48、品牌27/侧栏48/切换器、设置72、外链、下载9。完整5组窗口/DPI各119项（共595）通过，日志为证据目录的`window-final.log`。前置失败属于旧fixture的冻结时钟/文档事件与假guest尺寸回执未更新，已修正fixture并保留失败日志，不当成原生验收。
- 证据目录：`artifacts/audit-0220-qBWSpM/`。本轮仍为0.2.20连续调试；正式候选`artifacts/dsh-deepseek-chat-0.2.20-c452c39c5dc7.tgz`，227045 bytes/43文件，SHA256 `c452c39c5dc768ae3868a0eba0f620653234ba38760f978904d793a2b2fdf762`。逐项核对包与源码/产物后，经官方desktop CLI安装；43/43安装文件同包，持久dependency与lock指向不可变hash包。未发布npm、未Git提交/推送、未自动重启；当前运行中GUI仍需用户完整退出重开才算加载新Client。
- 实际版本：DSH 0.2.2-rc.1（Info.plist），Cordis4.1.0、React18.3.1、TypeScript5.8.3、Node24.21.0；项目显式pnpm10.33.2，官方desktop安装器使用pnpm11.28.5。
- 真实待验收：冷启动直接窄窗、首页首条会话、SPA登录返回、三种原生侧栏状态、反复刷新、分享悬停及Electron/DPI尺寸回执；当前线上站点必须仍满足公开DOM契约。自动化不读取实际聊天或凭据，不能代替实机验收。

## 0.2.19 npm 已公开发布（2026-11-08）

用户明确授权发布0.2.19。中英README版本/安装示例更新为0.2.19后，类型/分发33文件4模块通过；正式包222761bytes/41文件，SHA256 `54a3005fe0fa64bb19ed39694b3d73b52c0d517ac98260a3953d431a72f0cfff`。经独立临时配置网页登录与本次publish确认，唯一一次publish退出0；注册表短暂404传播后核验完整/install-v1 latest均0.2.19，公开tarball逐字节同本包、sha512 integrity匹配、41文件和中英README版本正确。临时npm会话已logout、目录核实后删除、PTY关闭，原npm配置未使用。本机desktop安装的仍是发布前0.2.19候选（与公开包仅两份README不同），未重装/重启；发布文档与版本改动本地未提交。

## 0.2.19 已按用户授权安装（2026-11-08）

用户后续明确要求安装试用。已先核对fa12b7ff7b94包SHA256与0.2.19版本，再经官方 `dsh plugin --profile desktop add <candidate> --save-exact` 安装成功（退出0）；41/41安装文件同包，desktop持久dependency与pnpm-lock均指向此候选。未自动重启、未发布npm或Git提交；需用户完整退出并重开DSH确认新Client实际效果。以下“未安装/已卸载”为安装前阶段记录，现已被此状态替代。

## 0.2.20 初期候选：离开 CHAT 释放网页（历史，2026-11-08）

> 此段保留初期尝试背景，不代表当前实现或验收。旧8项bootstrap仅检查源码字符串；旧6秒恢复宽度、对列表刷新已覆盖的结论已由本页续审纠正。候选指纹以后续实测记录为准。

针对 issue #14 实现方案 A：新增 `src/website-guest.ts`（`holdsWebsiteGuest`/`resumeWebsiteUrl`），`src/web-surface.tsx` 的租约 effect 以 `guestWanted` 为门槛并在离开 CHAT 时释放 guest、卸载 webview；进入时记录/恢复上次官网会话 URL，账号变化时清空。`check:website-guest` 13 项通过（纯规则 + 生产源码接线）；类型、分发34文件4模块、品牌27、UI72、侧栏48、外链、下载9、diff通过。0.2.19→0.2.20；包 `artifacts/dsh-deepseek-chat-0.2.20-3bc17156203e.tgz`（223878bytes/42文件，SHA256 `3bc17156203ea5df8c56eb2d86435301f2239ddf9ca885dcf422253da78d5486`）已装 desktop，42/42文件一致、依赖/lock 正确。未自动重启/发布/Git；F12 恢复需用户完整重开后实测，合成检查不能代替 Electron 窗口验收。代价：切回 CHAT 重载页面、草稿丢失，README 已说明。窄窗口最终方案（按用户指出的根因重做）：此前窄窗口分支是在错误前提上打补丁。实际原因是宽窗口先加载桌面布局再适配并收起官网侧栏，而窄窗口一进入就用响应式布局加载，适配器从未见过桌面 DOM。现在 guest 始终先以 1024px 桌面宽度挂载并完成识别/收起/标题适配，新 guest 完成 did-finish-load 且识别 ready 后才恢复；首次进入、刷新/重载与恢复都会重新进入宽加载（armWideBootstrap），等价于“在 CHAT 中缩窗”这条已验证路径；6 秒未就绪超时恢复。窄窗口专用 adapter 分支、隐藏抽屉与几何兜底全部移除，`src/website-navigation.ts` 回到单一宽布局逻辑；不缩放、不显示官网侧栏。新增 check:website-bootstrap 8项；类型/分发34文件4模块、品牌27、侧栏48、外链、下载9通过。旧候选 101518abf124（224469bytes/42文件，SHA256 101518abf1244af3e28e62608e10272a0fd28bc9df8a2ec51041e10ca64658ac）已装入 desktop（42文件同包、依赖锁定）。

## 0.2.19 当前修复：保存服务提示仅在Chat设置显示（2026-11-08）

用户要求移除品牌切换器下方“无法连接CHAT登录保存服务/重试连接”浮框，因为服务断开不影响普通CHAT使用，设置内已有提示。仅删除DshChatBrandControl中state.error的渲染及重试按钮，保留独立sidebarAdapted=false兼容性警告；Chat设置的error/重试入口及登录/连接状态逻辑不改，同时删除不再使用的followup样式。0.2.18→0.2.19递增一次。本机desktop已卸载此插件（依赖与包文件均无），本轮仅构建打包，不擅自安装/重启，不npm/Git发布。卸载残留生命周期问题另见worklog调查，本次不声称修好热卸载。

验证：类型/分发33文件4模块/品牌及设置27项/UI72/sidebar-rows48/窗口48/diff通过。品牌回归现验证HARNESS和CHAT下均无服务错误浮框、设置错误及重试仍有效、官网账号仍可显示、独立兼容警告仍在body portal且清理正常。包 `artifacts/dsh-deepseek-chat-0.2.19-fa12b7ff7b94.tgz`，222762bytes/41文件，SHA256 `fa12b7ff7b94c7e1a7432096dd9ef061e099193fcf89f94675f0b8134a1ec007`，逐文件同源码/产物。已再次确认desktop仍处于卸载状态；当前窗口中的旧Client残留不会因源码变化自动移除。

## 0.2.18 npm 已公开发布（2026-11-08）

用户明确要求发布0.2.18，完成临时配置网页登录及本次publish网页授权。唯一一次 `npm publish` 已返回 `+ dsh-deepseek-chat@0.2.18` 与 `PUBLISH_EXIT=0`；随后用户要求重新确认，已检查确为成功，未重复publish。经过短暂404传播期后，完整/install-v1索引latest均0.2.18、精确版本可读；公开tarball逐字节同正式包、sha512 integrity匹配、41文件和中英README版本核对通过。中英README已同步0.2.18；正式包222875bytes/41文件，SHA256 `451b5236d214583bc16a94d6083634c5f622892b16b0e72bbd83f405fea60626`，与本机候选仅两份README不同。临时npm会话已logout并核实删除临时目录，PTY已关闭；原npm配置未使用。未重装/重启、未执行本轮Git提交推送。README与发布记录仍为本地未提交修改；后续新修复从0.2.19开始。

## 0.2.18 最新候选：搜索/刷新共用圆角规则（2026-11-08）

用户截图指出刷新与搜索悬停色块圆角可能不同。源码确认：搜索为主题 `--dsw-radius-sm`（8px），通用 icon-button 为写死6px。自有CSS将搜索与header刷新合并为同一条sm圆角规则，不改变更多按钮xs（4px）或其他图标。新增三项计算样式验证（8px一致、改token至10px仍同步、更多保持4px），sidebar-rows共48项全过，UI72/类型/分发通过。仍为同轮0.2.18，当前安装包 `artifacts/dsh-deepseek-chat-0.2.18-cb1983e76d01.tgz`（222876bytes/41文件，SHA256 `cb1983e76d01dc11ad20c6aae89a33b6e262c65cb40f8a622282c271d415e20f`），官方安装退出0，41/41文件同包，持久dependency/lock与构建圆角规则已核对。未自动重启/npm/Git，待用户重开看效果；替代下节ca026候选，listArea修复保留。

## 0.2.18 续修候选：补齐 listArea，统一滚动条与行边界（2026-11-08，当前由上节替代）

- 用户截图否定首候选 `673256bc7100` 的滚动条位置和选项宽度，首轮“与原生对齐”的结论撤回。复核本机官方 WorkspaceBrowser JSX（root → listArea → treeBody → list）发现：`listArea` 通过 `margin-right:-edge-inset` 抵消 root 的右 padding。首轮生产代码与回归参考同时漏掉此层，36 项通过不能证明真实 HARNESS 几何。
- 在 `src/ui.tsx` 补自有 `dsh-chat-navigation-list-area`，在 `src/styles.ts` 对应原生 listArea 的左右 margin/padding、flex/min-height 与 overflow；保留首轮更多按钮的仅变色交互。未改宿主、登录或网页数据。
- 修正回归参考为官方完整层级（含 header、listArea、treeBody），新增滚动条四边界、真实溢出与滚动后检查：45/45 通过。同一修正基准在首候选代码上有 18 项预期失败（含滚动条位置和行边界），不再使用首轮错误基准。280px 合成侧栏中：CHAT 与 HARNESS 可见背景均为 x=11..269，滚动条均为 x=273..278、y=48..274（相对各自侧栏）；仅为浏览器合成数据，非用户窗口采样。
- 类型/分发33文件4模块/UI72/sidebar54/切换器对齐7/浮层20/窗口48通过。仍是本轮 0.2.18，不重复增号。
- 当前安装包 `artifacts/dsh-deepseek-chat-0.2.18-ca026f87cc45.tgz`，222865 bytes / 41 文件；SHA256 `ca026f87cc450701c2efe5ce77667511591969ccb2b49d417eb24c6cdcc85fdb`。官方 desktop CLI 安装成功；41/41同包，持久dependency/lock、listArea markup/CSS已核对。未重启/npm/Git，待用户完整重开复验。

## 0.2.18 首候选历史（已被截图否定，由上节替代）

- 用户要求修复 CHAT 对话行偏长，并让更多图标悬停与 HARNESS 一致（仅变色，不出现独立背景块）。基线 `main/e073147`，工作区此前仅有本轮调查日志；PR #10 已合并，旧节的 OPEN 状态是当时记录。本轮未做 Git 写入。
- 只改自有 `src/styles.ts`：navigation 根补原生 edge-inset 右 padding；list 对齐原生左侧补偿与 5px gutter/2px 外距；行使用主题 md 圆角、透明 paint-inset 边框与 padding-box 背景；selected/hover/menu-open 共用原生 hover fill；标题组、搜索头与折叠 rail 同步适配。更多按钮保留 24px 点击区，独立覆盖通用 icon-button 的填充悬停，默认 tertiary、hover primary、背景始终透明；键盘焦点内缩可见，刷新按钮仍保留原来的背景悬停。
- 新增 `check:sidebar-rows`（生产 React/CSS，Menu API stand-in，原生 0.2.2-rc.1 CSS 几何参考与 CDP 强制 hover/focus）：36/36 通过，覆盖 192/280/420px 宽度、8/12/16px inset、长标题、选中/悬停、更多背景/颜色、焦点/菜单/命令、浅色主题、Windows titlebar 标记、禁用与折叠恢复/清理。用 HEAD 旧样式替换后同套检查出现 17 项预期失败（含行边界与更多按钮背景），证明能检出原问题；不是实机截图验收。
- 0.2.17→0.2.18，本轮只增一次。类型、分发 33 文件/4 模块、兼容 26×4、SDK11、sidebar54、UI72、提示浮层20、切换器对齐7、窗口48 均通过。
- 包 `artifacts/dsh-deepseek-chat-0.2.18-673256bc7100.tgz`：222799 bytes / 41 文件；SHA256 `673256bc7100d202697ed8d5a184ef2312fc30d28886495009989b908d1151e8`。官方 desktop CLI 安装成功，41/41 安装文件与包一致，持久 dependency/lock 及构建 CSS 已核对。
- 未自动重启、未 npm 发布、未 Git stage/commit/push；README 保留已公开 0.2.17。待用户完整重开 DSH 验收列表行宽与更多图标交互；如本轮续调仍用 0.2.18，不再次增号。

## 上轮交付状态（2026-11-07，以下为历史快照）

- **已发布**：`dsh-deepseek-chat@0.2.17` 已公开发布到 npm，完整索引与 install-v1 索引 `latest` 均为 0.2.17；公开 tarball 与正式包逐字节一致（222584 bytes / 41 文件，SHA256 `4cb49a0c0a19c7387b3ff3e5c27af32356c3b426c69bf8adfa79d334ec36ba5c`）。正式包 `artifacts/npm-release-0217/`，同名 hash 副本 `artifacts/dsh-deepseek-chat-0.2.17-4cb49a0c0a19.tgz`（均为 ignored）。
- **本机**：DSH 桌面版 0.2.2-rc.1；desktop profile 安装的是发布前同版本候选（41/41 字节自洽，SHA256 `7af60eed48b0…`），与公开包仅两份 README 不同、运行代码一致，因此未重装、未重启。需要看到圆角/对齐/提示等改动时请完整退出并重开 DSH。
- **Git**：0.2.12–0.2.17 的全部改动已提交并推送（提交 `92ce606`，49 文件），并已合并至 `main`。
- **兼容范围**：engine 与 3 个 DSH peers 均为 `0.2.0-rc.2 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0`。拒绝 0.2.2 早期预发与全部 0.2.3 预发/正式版。
- **验证状态**：类型、分发（33 编译文件 / 4 共享模块）、兼容（26 版本×4 字段）、SDK 契约 11、窗口契约 48、sidebar-022 54、UI 72、标题 38、跨平台裁剪 119×5、外链 35、下载 9（CDP 可信点击）、提示浮层 20、切换器对齐 7 均通过。`tests/authorization.test.ts`、`tests/mode.test.ts` 断言更早行为契约、对应源码未改、不在门禁内，属既有陈旧测试；`pnpm test` 基线因视觉 SDK 依赖缺失不可用。
- **文档结构**：handoff 现只保留当前状态、提交清单与 0.2.12–0.2.17 记录；0.2.11 及更早的旧段落原样归档到 [handoff-archive](handoff-archive.md)。AGENTS 已压缩为入口指南（约 8KB），需求/架构/路线/取证各加了“现行总要求/概览/进度/索引”小节，其余保留为历史记录。
- **待实机验收**：系统默认浏览器外开、Electron 原生“另存为”对话框、真实账号下的外链/附件流程、Windows 原生拖拽与圆角合成。以上均为合成/Node 证据之外的边界，不要写成已验收。

## 提交/合并前检查清单

1. 重新构建并核对产物（源码/版本有改动时必须）：`pnpm release:prepare`，再 `pnpm check:distribution`（应输出 `Prebuilt distribution passed: dsh-deepseek-chat@0.2.17; 33 compiled files match source inputs`）。
2. `git status` 应只包含源码、预编译 `lib/`（含 `lib/types/`、`lib/build-manifest.json`）、`scripts/`、`tests/`、`locale/`、`README*.md`、`docs/`、`AGENTS.md`、`package.json`、`pnpm-lock.yaml`；**不要提交** `artifacts/`、`node_modules/`、`.DS_Store`、任何 `.tgz`、临时目录（均已在 `.gitignore`）。
3. 提交信息建议：`feat: adapt to DSH 0.2.2, fix CHAT links/downloads, align switcher; release 0.2.17`（可按需精简）。
4. 推送后核对 GitHub `main` 与本地 HEAD 一致；`lib/` 必须随源码一起提交，否则 Git 安装会缺预编译产物。
5. 后续新修复从 **0.2.18** 开始；不要覆盖已发布的 0.2.17，npm 发布仍需当轮明确授权。

## 本轮记录（0.2.12 – 0.2.17）

> 以下各节记录**当时**的候选/发布状态；以顶部“当前状态”为准。当前版本 0.2.17 已发布。

## 0.2.17 已公开发布 npm（2026-11-07）

- 用户要求“现在发布一下 npm 新版本”，本轮仅授权 0.2.17 的 npm 公开发布，不授权 Git 提交/推送。发布前把中英 README 的发布版说明与三处安装示例 0.2.11→0.2.17；兼容说明改为覆盖 0.2.0-rc.2、0.2.1 线（>=0.2.1-rc.1）与 0.2.2 线（>=0.2.2-rc.1），并注明 0.2.2 早期预发与 0.2.3+ 仍需适配；功能/限制补充“外链用系统默认浏览器打开”“仅 Mermaid 代码块导出可保存”。
- 正式包 `artifacts/npm-release-0217/dsh-deepseek-chat-0.2.17.tgz`，222584bytes/41 文件，SHA256=`4cb49a0c0a19c7387b3ff3e5c27af32356c3b426c69bf8adfa79d334ec36ba5c`，同项目逐项一致并冻结同名 hash 副本。
- 发布过程：原 npm 登录态已过期（whoami E401），改用独立临时配置 `/private/tmp/dsh-chat-npm-0217/npmrc` 完成 `npm login --auth-type=web`；首次 publish 触发 EOTP，在真实 PTY 中取得完整浏览器授权链接由用户确认后，唯一一次 `npm publish` 返回 `+ dsh-deepseek-chat@0.2.17`。约 110 秒后完整/install-v1 索引 latest 均为 **0.2.17**、精确版本存在；公开 tarball 与本正式包逐字节一致（222584bytes，SHA256 同上，sha512 integrity 匹配），41 文件、package.json 版本 0.2.17、中英 README 均为新发布版与安装示例。
- 与本机已装候选（7af60eed48b0）比较：仅 `README.md`/`README.en.md` 两份不同，31 个 lib 类型与运行文件一致，因此未重装、未重启 DSH。
- 清理：临时 npm 配置已 `npm logout` 并按绝对路径核实为 `/private/tmp/dsh-chat-npm-0217` 后删除，原 `~/.npmrc` 未改动；PTY 会话已关闭。后续新修复从 0.2.18 开始；Git 仍未 stage/commit/push。

## 0.2.17 切换器与原生「新会话」右对齐（2026-11-07，本机候选已安装）

- 用户指出切换器右边缘与「新会话」按钮不齐，要求右对齐（右侧留白一致）。查 0.2.2 官方侧栏几何：根容器 `padding:6px 8px`，logo 行 `padding:0`，原生「新会话」`margin:0 calc(var(--dsh-sidebar-paint-inset,3px) + 1px) 10px`，即右缩进 4px；插件控制宿主原无右缩进，故整体偏右 4px。修法：`.dsh-chat-brand-control-host` 增加 `margin-right:calc(var(--dsh-sidebar-paint-inset, 3px) + 1px)`，与原生按钮同一表达式，折叠/Windows titlebar/宽度变化时同步，无需写死像素。
- 新增回归 `tests/browser/switcher-alignment.fixture.js` + `scripts/check-switcher-alignment.mjs`（`check:switcher-alignment`，7 项）：用官方 0.2.2 侧栏几何合成 logo 行与原生「新会话」，断言切换器右缘与之相等（≤0.5px）、不压住品牌区、Windows titlebar 与加宽侧栏下仍相等、卸载清理。
- 版本自 0.2.16 增一次至 0.2.17。回归：类型、分发 33 文件/4 模块、对齐 7、UI 72、浮层 20、窗口契约 48 通过；`git diff --check` 干净。
- 产物 `artifacts/dsh-02217-candidate/dsh-deepseek-chat-0.2.17.tgz`，222356bytes/41 文件，SHA256=`7af60eed48b04cbf088f830b04129600b614c70a36ae09e9501b661e92d86fa4`，同项目逐项一致并冻结同名 hash 副本；官方 desktop CLI 安装退出 0，41/41 安装字节同包、版本 0.2.17、构建 CSS 含该 margin 规则。
- 未重启 DSH、未发布 npm、未做 Git 提交推送；实际效果需用户完整重开确认。

## 0.2.16 切换器圆角试改 8px（2026-11-07，本机候选已安装）

- 用户看过 12px 后要求改 8px 再试。仅改自有 CSS：外框 `.dsh-chat-brand-control .dsh-chat-modes` 12→8px，内部按钮 11→7px（1px 内边距后同心）。8px 即 DSH 的 `--dsw-radius-sm`（与右上角 Open In 分体按钮同值）。其余尺寸/配色/行为与宿主样式不变。
- 版本自 0.2.15 增一次至 0.2.16。回归：类型、分发 33 文件/4 模块、UI 72、品牌浮层 20、窗口契约 48 通过；`git diff --check` 干净。
- 产物 `artifacts/dsh-02216-candidate/dsh-deepseek-chat-0.2.16.tgz`，222294bytes/41 文件，SHA256=`72cfd1f2491ac9d2e88c6eec9c712e92bfdbe22da45da8dc6e384dc686d98ec1`，同项目逐项一致并冻结同名 hash 副本；官方 desktop CLI 安装退出 0，41/41 安装字节同包、版本 0.2.16、构建 CSS 含 8px/7px。
- 未重启 DSH、未发布 npm、未做 Git 提交推送；效果需用户完整重开确认，若要再调（含回调 5px/4px 或改只动外框）下一轮 0.2.17。

## 0.2.15 切换器圆角试改 12px（2026-11-07，本机候选已安装）

- 用户要求把侧栏 CHAT/HARNESS 切换器组件的圆角改成 12px 看效果。仅改插件自有样式：外框 `.dsh-chat-brand-control .dsh-chat-modes` 由 5px 改 12px，内部两个按钮由 4px 改 11px（留 1px 内边距后与外框同心，避免选中白块出现方角）。其余尺寸/配色/行为不变，宿主样式未动。查阅 DSH 0.2.2 主题 token 确认 `--dsw-radius-md`=12px，宿主「新会话」按钮正是该值，故 12px 与宿主一致。
- 版本自 0.2.14 增一次至 0.2.15。回归：类型、分发 33 文件/4 模块、UI 72、品牌浮层 20、窗口契约 48、跨平台裁剪 119（quick 单档）通过；`git diff --check` 干净。
- 产物 `artifacts/dsh-02215-candidate/dsh-deepseek-chat-0.2.15.tgz`，222292bytes/41 文件，SHA256=`d02a848ffcebbded3f4afb1ee49429b97aa5332dd65f1898fbbffa95bd1e5f7e`，同项目逐项一致并冻结同名 hash 副本；官方 desktop CLI 安装退出 0，41/41 安装字节同包、版本 0.2.15、构建 CSS 含 12px/11px。
- 未重启 DSH、未发布 npm、未做 Git 提交推送；效果需用户完整重开确认。若觉得 12px 太大或内层也应保持 4px，可再调（下一轮 0.2.16）。

## 0.2.14 提示文案去掉尾部句号（2026-11-07，本机候选已安装）

- 用户指出下载/外链提示条（截图“附件已保存。”）作为短提示带句号不合适。仅改文案：`noticeText` 的五条提示统一去掉末尾“。”，并在 locale 增加中英条目（此前这五条未本地化，英文界面会回落中文）。不改任何行为、结构或权限。
- 版本自 0.2.13 增一次至 0.2.14（本轮唯一一次）。回归：类型、分发 33 文件/4 模块、兼容 26×4、外链 35、下载 9、品牌浮层 20、窗口契约 48、UI 72 全通过；`git diff --check` 干净。
- 产物 `artifacts/dsh-02214-candidate/dsh-deepseek-chat-0.2.14.tgz`，222289bytes/41 文件，SHA256=`0b2b4dedad099f9f5986f1dc4743ead51771507504a1219f8be6fd2a38eebba0`，同项目逐项一致并冻结同名 hash 副本；官方 desktop CLI 安装退出 0，41/41 安装字节同包、版本 0.2.14、持久 dependency/lock 同 hash，安装 Client 的五条提示均无尾部句号。
- 未重启 DSH、未发布 npm、未做 Git 提交推送；需用户完整重开后查看提示文案。

## 0.2.13 CHAT 外链、附件下载与黑条来源（2026-11-07，本机候选已安装，待用户重开复验）

- 用户三张截图实报：CHAT 点外链弹“该链接未在此视图中打开”整页错误；Mermaid 的“下载 SVG/PNG/代码”点击无反应；另报 HARNESS 品牌行下偶发黑色横块。本轮自 0.2.12 递增一次至 0.2.13；仅授权适配与本机安装，不自动重启、不发布 npm、不做 Git 提交推送。基线 HEAD/origin/main=`329e861`，fetch 后 0/0；完整保留上轮 28 项 0.2.12 未提交改动。本机 Desktop 0.2.2-rc.1。
- 外链根因：原 `onOpenRequested` 把非官网 URL 判成官网页面错误。按用户“不得打开 HARNESS 右栏”的要求，内置 Browser 属 right Sidebar/dock，未找到不改变 CHAT 布局的公开入口，改用系统默认浏览器：官方外开实现即 `window.open(url,'_blank','noopener,noreferrer')`，Desktop 主进程 `setWindowOpenHandler` 交给 `shell.openExternal` 并拒绝子窗口，故返回 null 属正常。新增 `src/website-links.ts`：仅绝对 http(s)、空用户名密码、长度≤8192；完整 origin 等于官网才留在原 guest 导航，其余交给系统浏览器；`file/blob/data/javascript/mailto/dsh` 等一律拒绝；失败只做非致命提示，不再遮住网页。
- 下载根因：Desktop 对每个 Browser partition 的 `will-download` 无条件 `preventDefault()`，BrowserBridge 无放行接口。改用官方公开 `ctx.fileActions`：新增 `src/website-downloads.ts`（guest 内运行），只响应用户对 Mermaid 导出菜单的真实手势（可信 click/Enter；`.ds-button[role=button]` 含 `.code-info-button-text`＝下载/Download，且所在 `.md-code-block` 内唯一 `.ds-segmented[role=tablist]` 为图表/代码两页签；随后 portal 到 body 的 `[role=menu]` 必须恰好 3 个 `.ds-dropdown-menu-option` 且标签唯一为 下载 SVG/PNG/代码 或 SVG/PNG/Code）。命中后在捕获阶段同步读取该次点击产生的 `a[download]` blob（官网 200ms 后 revoke，故必须立即读；有界 16MiB + 8s 超时 + 单次在途），经 `FileReader` 转 data URL 回主框架；Client 用 `parseWebsiteDownload`/`websiteDownloadBlob` 严格校验名字、MIME、base64、PNG 签名、SVG 根与 UTF-8，再以 `source.read` 交给官方 `fileActions.save(..., canSaveAs?'saveAs':'download')`，由官方在 app realm 建 Blob URL 并调用 Desktop 保存；`cancelled` 静默，`saved`/`requested`/失败分别给非阻断提示。未改 guest 下载禁令、未注入 preload/IPC、未覆盖 `createObjectURL`/`anchor.click`/fetch 等全局 API、未扫描聊天正文或私有状态。
- 黑条：合成复现确认是**本插件自己的** `.dsh-chat-authorization-notice`（连接错误或侧栏不兼容提示）以 `position:absolute` 挂在 24px 高的模式控件里、被原生 logo 行 `overflow:hidden` 裁成约 230×12px 的圆角背景条，文字全被裁掉；与原生 Tooltip/系统 title 泡无关（无 hover 也复现）。改为新增 `src/brand-notice.tsx`：改用 `document.body` portal + `position:fixed`，锚定模式控件右缘、下方 6px、窗口 12px 夹取，ResizeObserver/属性观察/窗口 resize 与滚动更新位置，脱离裁剪祖先；两种提示合并为一个浮框（错误优先 status，含重试；侧栏不兼容作为追加段落）。原生行结构/overflow 未改。
- 回归（全部通过）：类型；分发 33 编译文件/4 共享模块；兼容 26×4；SDK 契约 11；新增 `check:website-links` 35 项 Node；新增 `check:website-downloads` 9 项（真实生产 gate + 合成公开 DOM，CDP 可信点击，覆盖未可信点击不触发、SVG/PNG/源码字节一致、四选项菜单与缺 Mermaid 页签拒绝、无手势下载不接管、结果只消费一次）；新增 `check:brand-notice` 20 项（portal 脱离裁剪、固定定位、230px、暗/亮 token、合并单框、清理）；`check:window-contracts` 48；`check:sidebar-022` 54；UI 72；标题 38；跨平台裁剪 119×5；`git diff --check` 干净。
- 产物：`artifacts/dsh-02213-candidate/dsh-deepseek-chat-0.2.13.tgz`，221985bytes/41 文件，SHA256=`afcc46c9ae5f411741e7c315d75729113d43e52fef20edb282d93c8477adbc6d`，同项目逐项一致（package.json 按既有规则忽略 packageManager），并冻结同名 hash 副本。官方 desktop CLI 安装退出 0，41/41 安装字节同包、版本 0.2.13、持久 dependency/lock 指向同 hash、`dsh.client.inject` 含 file-actions，安装 Client 含外链/下载/浮层代码。
- 边界：外链与下载的官方依据来自 0.2.2-rc.1 分发与公开静态资源（官网公开 bundle 为 10-18 已确认版本，非本轮 fresh 首页）；Mermaid 菜单标签/结构若与线上实际不同则**不接管**（失败关闭），此时官网自身下载仍被宿主策略阻止，属已知限制。仅覆盖 Mermaid 代码块的 SVG/PNG/源码导出，其它附件/站点下载机制未覆盖。未重启 DSH，Electron 原生保存对话框、系统浏览器外开与真实账号仍需用户重开后实机验收。

## 0.2.12 DSH 0.2.2 系列适配（2026-11-07，本机候选已安装，待用户重开验收）

- 用户要求适配现行 DSH 0.2.2 系列。从已发布 0.2.11 递增一次至 0.2.12；本轮仅授权适配/本机安装，不自动重启、不发布 npm、不做 Git 提交推送。开工 main/HEAD/origin/main=`329e861`，工作区干净，fetch 后 0/0。
- 版本证据：本机 Info.plist、ASAR 根与 DSH package.json 三处均 **0.2.2-rc.1**；官方 npm 的 DSH latest/next、开发包 next 同为 0.2.2-rc.1。旧准入 `<0.2.2-0` 明确排除该版。
- 兼容边界：engine 与 3 个 DSH peers 统一扩为 `0.2.0-rc.2 || >=0.2.1-rc.1 <0.2.2-0 || >=0.2.2-rc.1 <0.2.3-0`，仍拒绝 0.2.2-alpha/beta/rc.0 与全部 0.2.3 预发；`check:compatibility` 改用 26 版本×4 字段并用官方同样的 includePrerelease 语义验证，含“0.2.2-rc.1 必须不被旧范围接受”的可复现断言。开发 SDK 升级到 0.2.2-rc.1 全套（cordis 4.1.0、schemastery 3.19.0、cordis-plugin-group/include 1.1.0）。
- 契约核对（官方 0.2.2-rc.1 分发包 + 本机 ASAR 只读提取，存 ignored `artifacts/dsh-022-rc1-reference`、`artifacts/dsh-022-rc1-npm-reference`、旧版 `artifacts/dsh-021-rc3-reference`）：slots 核心注册/entries/subscribe/inject 与 StoredEntry、layout `panelInfo/selectPanel/toggleSidebar`、settings `configForms`、settings.section 契约、Browser Bridge `protocolVersion=1` + `acquire/release/onOpenRequested`（官方仍只设 name/partition/allowpopups/src）、共享模块表 9 个 baseline 键均保持；typert-protocol/registry 与 api-gateway 只有新增字段（资源解析 resolve、pending events、流压缩），现有调用不受影响。
- 实施的必要适配（均为官方新增能力/真实结构变化，非版本放宽）：
  1. **设置图标改走公开 slot**：0.2.2 起 settings 导航按钮首个子节点由 SVG 变为 `<span aria-hidden>` 包裹 `settings.section.icon` renderSlot，旧 DOM 装饰必然失配。新增 `bindChatSettingsIconSlot`（src/settings-icon.ts）：优先按声明生命周期注册 `settings.section.icon`（id 与 section id 相同，owner props `size/active`），仅在 `ctx.slots.spec('settings.section.icon')` 不存在时才启用原窄 DOM fallback；声明消失时同步回退、注册与观察器成对清理、停止后不再重注册。
  2. **侧栏可选原生新会话按钮**：0.2.2 用 `useRemoteAccess('session/create')` 门控，无权限时 BUTTON 完全缺失且 brand 变为 SPAN。`attachSidebarAdapter` 新增严格正匹配分支（SPAN + 0 个直接 BUTTON + 唯一带 label 的 NAV + 紧跟唯一 DIV region 且其中直接唯一 `sidebar.workspaces` SlotOutlet），旧有唯一紧邻 BUTTON 分支保持；按节点保存/恢复 disabled 与原 marker，动态移除/重建/替换与 owner 重挂均安全，未知结构继续拒绝。
  3. **新抽屉交互锁**：0.2.2 窄窗 drawer 给主区加 `inert`。viewpanel 投影新增可选 `inert`：Panel 读取自身祖先 `[inert]` 并随 viewport 发布（Client 比较含 inert），Surface 同步 inert/aria-hidden/pointer-events，拖拽与采样在该状态下暂停；关闭抽屉后同一 guest/lease 恢复。
  4. **drawer 焦点回归**：原生 drawer 关闭后按 `[data-sidebar-opener]` 找焦点落点，自有展开按钮补该公开标记。
  5. 保留 `guardHarnessSearchReplay` 窄 guard：已核实 0.2.2 workspace 仍是 `useState(0)` + 非 0 retained 请求即展开/聚焦，上游未修复，未扩写 entry.component。
- 回归（全部通过）：类型；分发 30 编译文件/4 共享模块；兼容 26×4；新增 `check:sdk-contracts` 11 项（执行真实官方 SlotRegistry，覆盖旧壳 fallback、晚声明接管、他项隔离、声明撤销回退、重复声明、幂等清理、停止后不重注册、已声明即不启 DOM 观察器，以及 browser bridge/main 槽/icon owner 契约）；`check:window-contracts` 窗口 Node 48（新增 inert-only 发布并撤销 pending 采样、同代次不换 guest）；`check:sidebar-022` 54 项；UI 72 项；标题 38 项；跨平台裁剪 119 项×5 窗口/DPI；`git diff --check` 干净。另：历史 `tests/authorization.test.ts`、`tests/mode.test.ts` 断言的是更早的行为契约（`pending`、`account-profile-unavailable` 等），对应源码本轮未改，`pnpm test` 亦不在门禁脚本内，属既有陈旧测试，未在本轮修复范围。
- 产物：`artifacts/dsh-022-candidate/dsh-deepseek-chat-0.2.12.tgz`，216167bytes/38 文件，SHA256=`570401bd66015acbfdf8f9a145e15011d208df4c5c50c54e1706e433deab94d3`，同项目逐项一致（package.json 按既有规则忽略 packageManager），并冻结同名 hash 副本。官方 desktop CLI 安装退出 0，38/38 安装字节同包、版本 0.2.12、持久 dependency/lock 指向同 hash；安装 Client 含 `settings.section.icon`、`data-sidebar-opener`、`inert` 与 0.2.2 范围。
- 边界：以上是官方静态契约核对 + 合成/Node 回归，**不等** Electron 原生与真实账号实机验收；未重启 DSH。README 保持已发布 0.2.11 的说明不变，发布 0.2.12 时才需把安装示例与兼容说明同步为“支持 0.2.2 发布线”。后续新修复从 0.2.13 开始；npm 发布与 Git 提交推送均需新的明确授权。

---

## 历史（0.2.11 及更早）

已迁至 [handoff-archive](handoff-archive.md)。按阶段的历史记录另见 [worklog](worklog.md)。

## 相关文档

- [requirements](requirements.md)：现行要求与按版本的需求变更记录
- [architecture](architecture.md)：现行架构概览与各阶段技术证据
- [roadmap](roadmap.md)：当前进度与历史路线
- [references](references.md)：官方文档、包与公开资源的取证索引
- [browser-session-capability](browser-session-capability.md)：登录记忆与浏览器能力边界
- [share-copy-investigation](share-copy-investigation.md)：分享复制问题的历史调查
