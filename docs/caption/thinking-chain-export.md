# Caption: 思考链单独区分导出

- Task: 按 `docs/design/01-目标与资源.md`、`02-角色与场景.md`、`03-修复方案.md` 落地「思考链单独区分导出」——默认关闭的偏好、含思考的采集与正文分离、文件标记与站点改版降级；默认导出行为不变。
- Criteria:
  1. 开关关闭时，同一 fixture 的导出输出与改动前逐字一致；
  2. 开关开启时，JSON 的 `assistant.reasoning` 非空且 `assistant.markdown` 不含其文本；Markdown 中思考只出现在折叠段，正文段不含；
  3. 文件自带标记：Markdown 文件头「含思考过程」，JSON 顶层 `features.reasoning`；
  4. think 容器缺失但正文可识别时导出成功并标「未包含思考」；正文容器也缺失时仍是「当前页面结构未识别」；
  5. 门禁全绿，且接线扫描能因单处缺字段/缺词条转红；
  6. 工作区导出与保存对话框导出载荷一致（同含 `features` 与 `reasoning`）。
- Gate: `pnpm typecheck` && `pnpm release:prepare` && `node scripts/check-website-export.mjs`（Windows 需先设 `CHROME_PATH`）。
- Flow: A（改代码）
- Approved: 2026-12-12 用户「开始完善」，依据 `docs/design/` 三份文档（02 的 E2/D1/M1 为 P0）。

## Plan

- [x] 1. 门禁：接线扫描（`exportReasoning` 五层）、allowlist、`UNWIRED_BUDGET` ratchet、提示码闭集校验 —— `scripts/check-website-export.mjs` | check: 删一处字段或一个词条 → 退出码非 0；恢复为 0
- [x] 2. guest 采集与分离：读 `.ds-think-content`、正文显式剔除、JSON `assistant.reasoning`、Markdown 折叠段 —— `src/website-export.ts`、`tests/browser/website-export.fixture.js` | deps: 1 | check: fixture 四例（有/无/混合/折叠）+ 负向断言「正文不含思考文本」
- [x] 3. 开关 `exportReasoning`（默认关）贯通 schema / 默认值与校验 / client / 设置页 / web-surface —— 五个文件 | deps: 2 | check: 关态输出逐字不变；开态字段出现；ratchet 降到 0
- [x] 4. 标记与降级：`features.reasoning`、Markdown 文件头、think 缺失降级与提示码 —— `src/website-export.ts`、`src/web-surface.tsx`、`locale/*` | deps: 3 | check: M1 两条 Given + 中英词条 + 闭集绿
- [x] 5. 工作区一致性与文档：工作区 fixture 断言 + README×2 + requirements + design §11 + handoff + worklog | deps: 4 | check: 工作区载荷含 `features`；全量门禁绿

## Dispatch

（暂无：单文件链式依赖，一批一件，未到并行条件。）
## 1. 门禁：接线扫描与提示码闭集

- Saw: `scripts/check-website-export.mjs` 原有 28 条源码断言，但没有任何一条能发现"偏好字段只接了一半"；`WebsiteNotice` 联合类型有 20 个码，case 与中英词条靠人工保证。
- Decided: 加两段守卫——① `WIRING` 五层扫描（preferences-schema / preferences / client / ui / web-surface）+ 空 allowlist + `UNWIRED_BUDGET` ratchet，当前真实欠账 5，先允许红着脸绿，随实现降到 0；② 提示码闭集：union ↔ `case 'code': return t('文本')` ↔ `locale/zh-CN.json` 与 `en.json` 的键，三处必须齐。
- Did: 重写 `scripts/check-website-export.mjs`，加入上述两段与 allowlist 注释；断言数 28 → 30。
- Evidence: `node artifacts/prove-gate.mjs` —— `budget 5 -> 4: exit=1`（并列出 5 个未接线层）、恢复后 `exit=0`；删掉 zh 的一条词条 `exit=1`（点名「每个失败码都要有 case 与两份词条」）、恢复后 `exit=0`；`restored byte-identical: true`。
- Outcome: done
## 2. guest 采集与分离：读思考、剔正文、JSON reasoning、Markdown 折叠段

- Saw: 采集只取 `.ds-assistant-message-main-content`（`:268`）；渲染层对容器里的一切照单全收（`:354`）。fixture 里没有任何思考块形状，`collect` 也不传第七个参数。
- Decided: ① 思考块按"消息内 `.ds-think-content`"定位（无论在正文容器内还是外都能找到），正文遍历把同一类加入 `skipClass` 显式剔除；② `collectWebsiteExport` 增加第 9 个参数 `reasoning`，关时输出与今天一致、不新增任何字段；③ JSON 在开启时给 `assistant.reasoning`（无思考为 `null`），Markdown 在「助手」标题后、答案之前输出 `<details><summary>思考过程</summary>` 折叠段。
- Did: 改 `src/website-export.ts`（skipClass、签名、harvest 记录 `think`、Turn 结构、readTurn、JSON 映射、Markdown 段落、脚本末尾参数）；fixture 新增 8 条用例（开关关/开、嵌套在正文内、无思考、关态一致性）并在 `collect` 里透传 `reasoning`；check 脚本补 3 条源码断言。
- Evidence: `node scripts/check-website-export.mjs` → `passed=True cases=72/72 assertions=33`，exit 0；负向断言「答案段不含思考文本」在开关关/开、嵌套三种形状下都成立。
- Dead end（已修）: 首轮把 `ds-think-content` 加进 `skipClass` 后，`plainText` 对被读的思考节点本身也跳过，导致 `reasoning` 恒为空、4 条用例红。修法：`plainText` 从 root 的子节点开始遍历（root 自身的类仍参与正文剔除，但不再阻止"直接读它"）。
- 偏差记录: 设计里的判据 1「关态逐字等于改动前」在"思考块嵌在正文容器内"这一形状下会不成立——那种形状下今天的导出本来就把思考混在答案里，剔除属于**修正**而非行为保持。故判据 1 精确化为：关态**不新增**思考、且同一份文档"页面有无思考块"时输出一致（fixture 已断言）。
- Outcome: done
## 3. 开关 exportReasoning（默认关）贯通

- Saw: 偏好层没有导出相关字段；`web-surface` 调 `websiteExportScript` 只传 6 个参数；设置页没有该开关。门禁的 WIRING 当初把 `client.ts` 列为必须层，但这一层实际只是转发，不需要知道偏好名。
- Decided: ① `SwitchPreferences` 加 `exportReasoning: boolean`，默认 `false`，`parseSwitchPreferences` 只在严格 `=== true` 时为真；② schema 同步（volatile）；③ 设置页新增「导出思考过程」开关，用官方 `Switch`；④ `web-surface` 从快照读偏好并作为第 7 个参数传进 guest；⑤ WIRING 收窄为「必须知道偏好名的四层」：preferences-schema / preferences / ui / web-surface，`ratchet` 降到 **0**；guest 侧由脚本签名断言与 fixture 行为覆盖，不做假引用。
- Did: `src/preferences.ts`、`src/preferences-schema.ts`、`src/ui.tsx`（`ExportReasoningSettings`）、`src/web-surface.tsx`、`scripts/check-website-export.mjs`（WIRING 四层、budget 0、两条新断言）。
- Evidence: `node scripts/check-website-export.mjs` → `passed=True cases=72/72 assertions=35`，exit 0；`the reasoning switch is wired in every layer (unwired 0/0)`；fixture 仍证明关态与"页面有无思考块"无关。
- 偏差记录: 批 0 的 WIRING 列表把 client.ts 与 website-export.ts 都列进来，实测这两层都不该出现偏好字面量（client 只转发命令、guest 只接收值），若强留会逼出假引用。故收窄为四层，用预算 0 固定。
- Outcome: done
## 4. 文件标记与改版降级

- Saw: 开启开关后，文件里除了思考段本身没有任何"这份含不含思考"的元信息；站点把 `.ds-think-content` 拿掉时，现有代码会静默地什么都不读，用户与下游都无从判断。
- Decided: 三值状态 `included | none | unrecognized`——"要求了思考且读到"、"页面有思考钩子但这几轮没有"、"钩子都不见了（站点改版）"。① JSON 顶层 `features.reasoning`；② Markdown 头部 `> 含思考过程：是 / 否 / 未识别（站点结构未识别）`；③ **开关关闭时完全不写标记**，保住"关态输出等于改动前"；④ `unrecognized` 仍然导出成功，宿主给非阻断提示 `export-reasoning-unrecognized`；正文容器缺失才继续整份失败。
- Did: `src/website-export.ts`（状态计算、JSON `features`、Markdown 头部、结果对象带 `features`、`parseWebsiteExport` 校验三值枚举）；`src/web-surface.tsx`（保存前报降级提示 + 新提示文案）；`src/ui.tsx`（提示码入联合类型）；两份 locale 补词条；fixture 4 例、check 2 条断言。
- Evidence: `node scripts/check-website-export.mjs` → `passed=True cases=76/76 assertions=37`，exit 0；其中 `a page without the reasoning hook degrades instead of failing` 与 `a page that has the hook but no reasoning in these turns says no` 分别锁定两条降级分支；提示码闭集仍为绿（20→21 个码）。
- Outcome: done
## 5. 工作区一致性与文档

- Saw: 工作区导出与保存对话框走同一个 `file` 对象，但没有断言固定这一点；README/requirements 仍写着「思考过程暂不导出」，设计文档 §7.1 与 §12 也停在旧口径。
- Decided: ① 加一条源码断言固定「工作区拿到的是同一个载荷」；② README 中英补开关、折叠段/字段、标记与降级三件事；③ requirements 增「思考过程」与「降级」两条；④ 设计文档把 §7.1 的「默认不导出」改成开关口径、§12 的待定项标记为已决定，并新增 §11.4 落点表。
- Did: `scripts/check-website-export.mjs` +1 断言；`README.md`、`README.en.md`、`docs/requirements.md`、`docs/chat-export-design.md`、`docs/handoff.md`、`docs/worklog.md` 更新；`lib/` 按新 locale 重建。
- Evidence: `pnpm typecheck` 通过；`pnpm release:prepare` → `Prebuilt distribution passed: dsh-deepseek-chat@0.2.33; 42 compiled files match source inputs`；`node scripts/check-website-export.mjs` → `passed=True cases=76/76 assertions=38`，exit 0。
- Outcome: done
## 6. 收尾：判据核对与未验证项

- Saw: 计划 5 项全绿；工作树干净；最近提交 `3d26aff`。
- Decided: 逐条核对判据并把未验证项写清，不再开新批次。
- Criteria（逐条）:
  1. 开关关闭时输出与改动前一致 → fixture `the default export is identical whether or not the page shows reasoning`（时间戳归一化）通过，且关态不写任何标记；
  2. 开态思考与正文分离 → `with the switch on the reasoning is captured separately`、`the answer body outside the block never contains the reasoning`、`a reasoning block nested in the body is read and stripped` 通过；
  3. 文件标记 → `the file states that reasoning is included` 与关态「无标记」两条通过；
  4. 降级 → `a page without the reasoning hook degrades instead of failing`（unrecognized）与 `a page that has the hook but no reasoning in these turns says no`（none）通过；正文不可读仍走既有 `structure` 失败用例；
  5. 门禁全绿且守卫可红 → 接线扫描预算 5→4 红、恢复绿；删一条 zh 词条红、恢复绿（批 0 已记录）；
  6. 工作区载荷一致 → `the workspace target receives the same payload as the save dialog` 断言通过。
- Evidence: `pnpm typecheck` 通过；`pnpm release:prepare` → `42 compiled files match source inputs`；`node scripts/check-website-export.mjs` → `passed=True cases=76/76 assertions=38`，exit 0；`scripts/check-project.mjs` → `12 pass, 0 warn, 0 fail`。
- Gate: 同上三条命令，最终一次为绿。
- 未验证（不得当成已验）:
  - 真实页面上 `.ds-think-content` 与正文容器的内外关系、折叠态是否保留文字、是否流式追加——需要一次只回计数的实机结构探针（设计 03 的未确认项 1–3）；
  - 桌面端真实入口：设置页开关、导出后文件内容与降级提示的实际呈现——本环境无法驱动 DSH 桌面 webview，沙盒（`dsh web`）没有官网登录与 CHAT；
  - 工作区写盘路径上的 reasoning 字段只做了"同一载荷"的结构断言，未在真实工作区落盘核对。
- Outcome: done
## 7. 收尾补证：产物真的带上了这些代码

- Saw: 前一轮只在源码与 fixture 上证过；`lib/client.js` 是提交进仓库的预编译产物，没有单独核对过它是否包含新逻辑。
- Dead end: 第一版产物检查用 `\u601d` 小写匹配，报 `false`；查看实际字节是 `\u601D\u8003\u8FC7\u7A0B`（esbuild 用大写十六进制转义）。是检查写错，不是产物缺代码。
- Did: 大小写不敏感地重跑产物检查，并要求六项全中。
- Evidence: `<details><summary>` / `ds-think-content` / `exportReasoning` / `features: { reasoning: reasoningState }` / `思考过程`（字面或转义）/ `含思考过程` 六项均 `true`，exit 0；随后重跑门禁 `cases=76/76 assertions=38` 与 `check-project` 12/12 仍绿，工作树干净。
- Outcome: done

## 8. 关闭后需求变更：思考导出改为默认开（两态）

- Saw: 交付后用户要求「默认开思考模式导出」。当前 ``exportReasoning`` 默认 ``false``（``src/preferences.ts`` 的默认对象、``src/preferences-schema.ts`` 的 ``.default(false)``、``parseSwitchPreferences`` 的 ``=== true``），并且三态模型里的 ``unrecognized`` 在默认开启后会频繁误报。
- Decided:
  1. 默认改为**开**：默认对象 ``true``、schema ``.default(true)``、解析改为 ``v.exportReasoning !== false``（只有显式 false 才关）。
  2. 状态从三态收窄为**两态**（``included | none``）：默认开启后，"页面没有 ``.ds-think-content``"与"这轮模型没思考"在 DOM 上无法区分，保留 ``unrecognized`` 会让每个普通会话都被标成"结构未识别"。相应移除 ``export-reasoning-unrecognized`` 提示码与其中英词条（提示码闭集 21→20）。
  3. 降级语义不变：没有思考钩子仍导出成功，只标「否」；正文容器读不到仍整份失败。
- Did: ``src/preferences.ts``、``src/preferences-schema.ts``、``src/website-export.ts``（状态与文件头）、``src/web-surface.tsx``（去掉 unrecognized 提示）、``src/ui.tsx``（联合类型与设置说明文案）、两份 locale、fixture（把"降级"用例改为"无钩子仍导出、标为 none"）、check 脚本（默认值断言、删掉提示断言）；README 中英、requirements、设计 §7.1/§11.4/§12、handoff、worklog 同步。
- Evidence: ``pnpm typecheck`` 通过；``pnpm release:prepare`` → ``42 compiled files match source inputs``；``node scripts/check-website-export.mjs`` → ``passed=True cases=76/76 assertions=37``，exit 0（``the reasoning switch defaults to on``、``a page without the reasoning hook still exports and is marked as none``）；``check-project`` 12/12。
- 代价与未验证: 默认开启意味着**导出文件默认会包含模型思考**（隐私与体积都更大），这是用户明确要求的默认值；另外，若将来要恢复"站点改版可识别"的第三态，需要一条实机只读探针找到"页面确实提供思考能力"的稳定证据（例如 composer 的深度思考开关），当前没有该证据，故不写猜测性选择器。
- Outcome: done
