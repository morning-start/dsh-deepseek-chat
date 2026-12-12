import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runHeadlessFixture } from './run-headless-fixture.mjs'

// Production export module driven by a synthetic virtualised transcript. Not an
// Electron, DSH or live-site acceptance: the real page structure is only proven
// by the hand-off checklist in docs/chat-export-design.md.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const code = (await build({
  absWorkingDir: root,
  entryPoints: ['tests/browser/website-export.fixture.js'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: 'chrome130',
})).outputFiles[0].text
const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#fff}</style></head><body><script>${code.replaceAll('</script', '<\\/script')}</script></body></html>`
const result = await runHeadlessFixture(html, { width: 1000, height: 700, timeout: 60_000 })

// Source assertions: the pipeline is one explicit gesture, the transcript never
// becomes UI state, and the recognizer names the hooks it fails closed on.
const read = async file => (await readFile(path.join(root, 'src', file), 'utf8')).replace(/\r\n/g, '\n')
const ui = await read('ui.tsx')
const client = await read('client.ts')
const surface = await read('web-surface.tsx')
const exporter = await read('website-export.ts')
const server = await read('server.ts')
const protocol = await read('protocol.ts')
const exporterPaths = await read('workspace-export.ts')
const preferencesSchema = await read('preferences-schema.ts')
const preferences = await read('preferences.ts')
const source = []
const assert = (name, ok) => source.push({ name, passed: Boolean(ok) })
const state = /export interface DshChatViewState \{([\s\S]*?)\n\}/.exec(ui)?.[1] ?? ''

// Wiring guard: a preference that reaches only some layers is the "written, not
// wired" failure this gate exists for. The scan names every layer that must see
// the switch, an allowlist for entries that are legitimately unwired, and a
// ratchet that may only fall as the switch gets wired.
const WIRING = [
  ['preferences-schema.ts', preferencesSchema],
  ['preferences.ts', preferences],
  ['ui.tsx', ui],
  ['web-surface.tsx', surface],
]
/** Names exempt on purpose. Adding one needs a reason in this file. */
const WIRING_ALLOWLIST = new Set()
/** Ratchet: only ever lowered. 0 once `exportReasoning` is wired end to end. */
const UNWIRED_BUDGET = 0
const unwired = WIRING
  .filter(([name, text]) => !WIRING_ALLOWLIST.has(name))
  .filter(([, text]) => !text.includes('exportReasoning'))
  .map(([name]) => name)
assert(`the reasoning switch is wired in every layer (unwired ${unwired.length}/${UNWIRED_BUDGET}${unwired.length ? `: ${unwired.join(', ')}` : ''})`,
  unwired.length <= UNWIRED_BUDGET)

// Closed set: every failure code the UI can raise has one case and one dictionary
// entry per locale. A code that exists in only one place is a message nobody can
// read, which is how document rot starts.
const noticeUnion = /export type WebsiteNotice =([\s\S]*?)\n\nexport interface DshChatUIBridge/.exec(ui)?.[1] ?? ''
const noticeCodes = [...noticeUnion.matchAll(/'([a-z][a-z-]+)'/g)].map(match => match[1])
const noticePairs = [...surface.matchAll(/case '([a-z][a-z-]+)': return t\('([^']+)'\)/g)]
  .map(match => ({ code: match[1], text: match[2] }))
const zh = JSON.parse(await readFile(path.join(root, 'locale', 'zh-CN.json'), 'utf8')).ui
const en = JSON.parse(await readFile(path.join(root, 'locale', 'en.json'), 'utf8')).ui
const codesWithoutCase = noticeCodes.filter(entry => !noticePairs.some(pair => pair.code === entry))
const textsWithoutZh = noticePairs.filter(pair => !(pair.text in zh)).map(pair => pair.code)
const textsWithoutEn = noticePairs.filter(pair => !(pair.text in en)).map(pair => pair.code)
assert(`every failure code has one case and two dictionaries (${noticeCodes.length} codes)`,
  noticeCodes.length > 10 && codesWithoutCase.length === 0 && textsWithoutZh.length === 0 && textsWithoutEn.length === 0)

assert('the header export is workspace-only, format first',
  ui.includes('导出当前对话到工作区') && ui.includes("id: 'format-markdown'") && ui.includes("id: 'format-json'")
  && !/id: 'markdown', label: t\('导出为 Markdown'\)/.test(ui))
assert('plain file exports and the turn picker live on the conversation row',
  ui.includes("label:t('导出为 Markdown')") && ui.includes("label:t('导出为 JSON')") && ui.includes("id:'export-select'"))
assert('a conversation row exports through its own menu entry', ui.includes("id:'export'") && ui.includes("'export-markdown'"))
assert('the bridge only carries a save-ready export file', ui.includes('saveWebsiteExport(file: WebsiteExportFile): void'))
assert('no transcript text is kept in the view state', state.length > 0 && !/exportText|exportBody|transcript/.test(state))
assert('the client re-checks the file before the native saver', /saveWebsiteExport[\s\S]{0,400}parseWebsiteExportFile/.test(client))
assert('the client saves through the official file actions', /saveWebsiteExport[\s\S]{0,900}fileActions\.save|actions\.save\(source/.test(client))
assert('the guest is only read on the approved origin', /runWebsiteExport[\s\S]{0,600}approvedOrigin\(\)/.test(surface))
assert('the export uses the dedicated bounded script', /websiteExportScript\(format, title,\s*WEBSITE_EXPORT_MAX_BYTES, WEBSITE_EXPORT_MAX_TURNS, WEBSITE_EXPORT_BUDGET_MS, selectionOnly, reasoning\)/.test(surface))
assert('failures are reported by stage, not as one vague code',
  ['export-not-ready', 'export-timeout', 'export-rejected', 'export-save-failed']
    .every(entry => surface.includes(`'${entry}'`) || client.includes(`'${entry}'`)))
assert('the turn picker is installed and disposed through its own script',
  surface.includes("websiteExportSelectionScript('install'") && surface.includes("websiteExportSelectionScript('dispose')"))
assert('the picker only exports through the parsed console marker',
  /parseWebsiteExportSelectionMessage\(candidate\)[\s\S]{0,600}selection\.action === 'export'/.test(surface))
assert('only one export runs at a time', /let exportBusy = false[\s\S]{0,400}if \(exportBusy\) return/.test(surface))
assert('the picker result is validated before use', /parseWebsiteExportSelection\(value\)/.test(surface))
assert('picking exports the picked turns only', /selectionOnly\)/.test(surface) && /empty-selection/.test(surface))
assert('the recognizer names its role hooks', exporter.includes('.ds-assistant-message-main-content') && exporter.includes('.ds-collapsible-text'))
assert('the recognizer names its list and key hooks',
  exporter.includes('div.ds-virtual-list') && exporter.includes('data-virtual-list-item-key'))
assert('recognition is anchored on keyed items, not wrapper classes',
  /keyed\[0\]\.parentElement/.test(exporter) && !/lists\.filter\(list => list\.querySelector\('div\.ds-virtual-list-items'\)/.test(exporter))
assert('failure fingerprints carry counts only',
  /struct list \$\{doc\.querySelectorAll\('div\.ds-virtual-list'\)\.length\}/.test(exporter))
assert('the reasoning block is read beside the answer and skipped inside it',
  /skipClass = new Set\(\[[^\]]*'ds-think-content'/.test(exporter)
  && /querySelector\('\.ds-think-content'\)/.test(exporter))
assert('reasoning is a separate JSON field that only appears when asked for',
  /reasoning \? \{ reasoning: turn\.reasoning \|\| null \}/.test(exporter))
assert('markdown keeps the reasoning in its own collapsible block',
  exporter.includes('<details><summary>思考过程</summary>'))
assert('the reasoning switch defaults to off', /exportReasoning: v\.exportReasoning === true/.test(preferences))
assert('the settings page offers the reasoning switch', ui.includes("setSwitchPreference?.('exportReasoning'") && ui.includes('导出思考过程'))
assert('the file states whether reasoning is included', exporter.includes('features: { reasoning: reasoningState }') && exporter.includes('含思考过程'))
assert('a degraded reasoning export still saves and warns', surface.includes("result.features?.reasoning === 'unrecognized'"))

assert('the workspace target receives the same payload as the save dialog', /saveWebsiteExportToWorkspace\(file, workspace\)/.test(surface))
assert('role ambiguity fails closed', exporter.includes("failed('structure')") && exporter.includes("failed('too-large')"))
assert('the export module never touches storage, cookies or the network',
  !/document\.cookie|localStorage|sessionStorage|indexedDB|\bfetch\(/.test(exporter))
assert('workspace export is a Host remote, not a renderer write',
  server.includes('async exportChatToWorkspace(') && server.includes('async exportTargets(')
  && protocol.includes("method: 'exportChatToWorkspace'") && protocol.includes("method: 'exportTargets'"))
assert('the workspace path is derived from the registry and re-validated',
  /workspaceExportPath\(workspace\.path, parsed\.data\.name\)/.test(server)
  && exporterPaths.includes('export function workspaceExportPath'))
assert('absolute workspace paths never reach the renderer',
  !/path: z\.string/.test(protocol) && /workspaces: z\.array\(z\.strictObject\(\{\n\s*id: z\.string/.test(protocol))
assert('logs stay out of the workspace repository',
  server.includes('workspaceExportIgnoreFile') && exporterPaths.includes("'.dsh-chat'"))
assert('the client asks the Host for targets and reports the landing',
  /exportTargets\(metadata, signal\)/.test(client) && /exportChatToWorkspace\(metadata/.test(client)
  && client.includes("'export-workspace-saved'"))
assert('the export menu offers a workspace target per registered workspace',
  ui.includes("`ws:${workspace.id}:markdown`") && ui.includes('listExportTargets'))
assert('the header button stays disabled without a workspace',
  /workspaceExportDisabled = exportDisabled \|\| exportTargets\.length === 0/.test(ui))

const passed = Boolean(result && result.passed && result.actualCases === result.expectedCases
  && source.every(item => item.passed))
console.log(JSON.stringify({
  passed,
  expectedCases: result?.expectedCases,
  actualCases: result?.actualCases,
  source: result?.source,
  results: result?.results,
  sourceAssertions: source,
}, null, 2))
if (!passed) process.exitCode = 1