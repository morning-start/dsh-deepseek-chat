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
- [ ] 2. guest 采集与分离：读 `.ds-think-content`、正文显式剔除、JSON `assistant.reasoning`、Markdown 折叠段 —— `src/website-export.ts`、`tests/browser/website-export.fixture.js` | deps: 1 | check: fixture 四例（有/无/混合/折叠）+ 负向断言「正文不含思考文本」
- [ ] 3. 开关 `exportReasoning`（默认关）贯通 schema / 默认值与校验 / client / 设置页 / web-surface —— 五个文件 | deps: 2 | check: 关态输出逐字不变；开态字段出现；ratchet 降到 0
- [ ] 4. 标记与降级：`features.reasoning`、Markdown 文件头、think 缺失降级与提示码 —— `src/website-export.ts`、`src/web-surface.tsx`、`locale/*` | deps: 3 | check: M1 两条 Given + 中英词条 + 闭集绿
- [ ] 5. 工作区一致性与文档：工作区 fixture 断言 + README×2 + requirements + design §11 + handoff + worklog | deps: 4 | check: 工作区载荷含 `features`；全量门禁绿

## Dispatch

（暂无：单文件链式依赖，一批一件，未到并行条件。）
## 1. 门禁：接线扫描与提示码闭集

- Saw: `scripts/check-website-export.mjs` 原有 28 条源码断言，但没有任何一条能发现"偏好字段只接了一半"；`WebsiteNotice` 联合类型有 20 个码，case 与中英词条靠人工保证。
- Decided: 加两段守卫——① `WIRING` 五层扫描（preferences-schema / preferences / client / ui / web-surface）+ 空 allowlist + `UNWIRED_BUDGET` ratchet，当前真实欠账 5，先允许红着脸绿，随实现降到 0；② 提示码闭集：union ↔ `case 'code': return t('文本')` ↔ `locale/zh-CN.json` 与 `en.json` 的键，三处必须齐。
- Did: 重写 `scripts/check-website-export.mjs`，加入上述两段与 allowlist 注释；断言数 28 → 30。
- Evidence: `node artifacts/prove-gate.mjs` —— `budget 5 -> 4: exit=1`（并列出 5 个未接线层）、恢复后 `exit=0`；删掉 zh 的一条词条 `exit=1`（点名「每个失败码都要有 case 与两份词条」）、恢复后 `exit=0`；`restored byte-identical: true`。
- Outcome: done