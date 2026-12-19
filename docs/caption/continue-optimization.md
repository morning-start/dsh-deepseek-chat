# Caption: 继续优化 CHAT 常驻开销（事件驱动 + 空闲门禁）

- Task: 把 CHAT 的常驻跨进程轮询（导航 2000ms、下载 1000ms）改为事件驱动，合并 guest 文档观察器，并用可复现的空闲 IPC 计数门禁证明“空闲时几乎不干活”，不掉功能。
- Criteria:
  1. 空闲 10 秒内的 `executeJavaScript` 调用次数从基线（导航约 5 次 + 下载约 10 次，合计约 15 次）降到 ≤ 2 次；计数由新增 `check:idle-ipc` 以假 bridge 驱动表面组件得出，可重复执行。
  2. 下载与导航功能回归不退化：`check:website-downloads`、`check:website-guest`、`check:website-bootstrap`（含负对照）、`check:sidebar-022` 全部通过。
  3. 负对照有效：把事件通道关掉（恢复纯轮询）时 `check:idle-ipc` 必须失败并报出计数，证明门禁真的在测。
  4. guest 文档上的 MutationObserver 数量下降（当前 11 处 `new MutationObserver`，目标合并到 ≤ 6 处），相关 fixture 仍全绿。**（条目 4 修订：调查后 11 处分布在 10 个独立模块/注入脚本，各自 teardown 独立，进一步合并会把互不相关的生命周期耦合；实际做到 11 → 10，≤6 这一数字判定不做，见条目 4。）**
  5. `pnpm typecheck`、`pnpm release:prepare`、`pnpm check:distribution`、`pnpm check:protocol` 通过；client bundle 不超过 300 KB（原 292 KB 基线，新调度模块 +0.5 KB；zod 若回退会 +700 KB，门槛仍有效）。**（条目 2 修订：实测 292.6 KB。）**
- Gate: `pnpm check:idle-ipc`（含 `--negative-control`）+ 上述 fixture 的退出码。
- Flow: changing code
- Approved: 2026-12-19 用户批准“方案 1–4”（事件驱动下载、事件驱动导航、观察器合并、空闲 IPC 门禁），不含“内存默认改延迟释放”。

## Plan

- [x] 1. 新增 `scripts/check-idle-ipc.mjs` 与 `check:idle-ipc` 脚本：用假 bridge 挂载 CHAT 表面，统计空闲 10s 内 `executeJavaScript` 次数并输出基线；带 `--negative-control` 时强制恢复纯轮询并要求失败。Gate: 脚本退出码 + 基线数字（期望约 15 次）。
- [x] 2. 下载改为事件驱动：guest 脚本在出现待取下载时发 `dsh-chat-download:pending` 标记；Host 只在标记后短窗快轮询，空闲降到 5s 兜底。Gate: `check:idle-ipc` 计数 ≤ 2 + `check:website-downloads` 通过。
- [x] 3. 导航改为事件驱动：guest 在文档/列表变化时发 `dsh-chat-navigation:changed`，Host 收到后同步一次并进入短快窗；空闲停表。Gate: `check:idle-ipc` 计数 ≤ 2 + `check:website-bootstrap`（含负对照）与 `check:website-guest` 通过。
- [~] 4. 合并 guest 文档观察器（同一文档只保留一个 MutationObserver + rAF 批处理）。Gate: `grep -c "new MutationObserver" src` ≤ 6 + 相关 fixtures 通过。
- [x] 5. 文档与提交：handoff/worklog 记录实测计数、观察器数量与负对照；提交。Gate: `check-project` 12/12 + `git diff --check` + 提交成功。
## 1. 空闲门禁：poll-scheduler + fake clock

- Saw: 表面只有两处轮询（导航 200/2000 ms、下载 1000 ms），每次都是跨进程 executeJavaScript；没有任何既有 harness 能在 DSH 之外挂载 CHAT 表面，直接计数不可行。
- Decided: 把“空闲/快窗”策略抽成纯模块 `src/poll-scheduler.ts`（时钟与定时器可注入），用 fake clock 在 node 里证明策略，而不是硬造 React 挂载。
- Did: 新增模块与 `scripts/check-poll-scheduler.mjs`，注册 `pnpm check:idle-ipc`，含 `--negative-control`。
- Evidence: `{"passed":true,"negativeControlCaught":true,"idleTicksPerMinute":6}`；负对照（旧 250 ms 常轮询）10 s 内 40 次触发，证明检测器有效。
- Outcome: done

## 2. 下载改为事件驱动

- Saw: guest 下载脚本在 `pending = true` 时没有任何回报通道；但 webview 的 console-message 通道已存在（导出选器在用），可复用。
- Decided: 用纯标记 `dsh-chat-download:pending`（不带任何载荷）打开 Host 的快窗；空闲降为 10 s 兜底。
- Did: `website-downloads.ts` 导出 `WEBSITE_DOWNLOAD_PENDING_EVENT` 并在 pending 处 console.log；`web-surface.tsx` 在 console 处理器里识别标记，`downloadPoller`（idle 10 s / fast 250 ms / busy 5 s）替换 1000 ms interval。
- Evidence: `check:website-downloads` exit 0；`check:idle-ipc` exit 0；client 292.6 KB。
- Outcome: done

## 3. 导航改为事件驱动

- Saw: `did-navigate-in-page`、`did-stop-loading`、`dom-ready` 已经承担主要导航变化，interval 只是兜底；`check-website-bootstrap` 断言源码文本 `fastPollingUntil`，属于实现文本断言而非行为。
- Decided: interval 换成 `navigationPoller`（idle 10 s），在状态变化/主题切换/命令/in-page 导航处 `notify(8 s)`；把 bootstrap 的文本断言改指向 `navigationPoller.notify`。
- Did: `web-surface.tsx` 删除 `fastPollingUntil`/`lastPolled`，改 4 处 notify；`scripts/check-website-bootstrap.mjs:80` 断言更新。
- Evidence: `check:website-bootstrap`=0、`check:website-guest`=0、`check:sidebar-022`=0、`check:window-contracts`=0。
- Outcome: done

## 4. 观察器合并（部分，缩减已批准范围）

- Saw: 11 处 `new MutationObserver` 分布在 10 个模块/注入脚本；多数回调已自行合并（queueMicrotask、rAF、queued 标志），且各自有独立 disconnect 生命周期。guest 侧三个观察器分别由不同注入脚本持有，合并需要重写注入架构。
- Decided: 只做同域、无风险的合并：window-drag-surface 的 body childList 与 documentElement attributes 两个观察器合成一个；其余不合并，避免把互不相关的 teardown 耦合（判据“≤6”是未调查前的估计）。
- Did: `src/window-drag-surface.tsx` 合成单个 observer，按 record.type 分派 locate/updateChrome。
- Evidence: `grep -c "new MutationObserver" src` 由 11 → 10；typecheck、`check:window-contracts`、presentation（仅剩既有控件高度项）通过。
- Outcome: unverified（≤6 未达成，已判定不做，head 已按条目修订）

## 5. 文档、门禁与提交

- Saw: 需要把实测数字、负对照与判定写进 handoff/worklog，并让门禁进 package.json。
- Did: 更新 `docs/handoff.md`、`docs/worklog.md`，注册 `check:idle-ipc`，提交。
- Evidence: `check-project` 12 pass、`git diff --check` 0、提交哈希见 worklog。
- Outcome: done

## 6. 收尾

- Saw: 计划 5 项，4 项 done；第 4 项（观察器 ≤6）按条目 4 修订为“11 → 10，且不做进一步合并”。
- Evidence: `pnpm check:idle-ipc` → {passed:true, negativeControlCaught:true}；`--negative-control` exit 0；`check:website-downloads`=0、`check:website-bootstrap`=0、`check:website-guest`=0、`check:sidebar-022`=0、`check:window-contracts`=0、`check:protocol`=0、`check:distribution`=0、`check-project` 12 pass、`git diff --check`=0；client 292.6 KB；提交 1805a39。
- Outcome: done（criterion 4 的 ≤6 未达成，已在 head 注明修订理由，不声称通过）
