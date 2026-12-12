import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseWebsiteExport, parseWebsiteExportFile, sanitizeWebsiteExportName, utf8Length,
  websiteExportFile, websiteExportScript, WEBSITE_EXPORT_MAX_BYTES, WEBSITE_EXPORT_MAX_TURNS,
} from '../src/website-export.js'
import {
  parseWebsiteExportSelection, parseWebsiteExportSelectionMessage, websiteExportSelectionScript,
} from '../src/website-export-selection.js'

const at = new Date(2026, 11, 12, 11, 44)
const file = { kind: 'file', format: 'markdown', text: '# 标题\n\n正文\n', turns: 2 } as const

test('a well-formed payload is the only thing that converts', () => {
  assert.deepEqual(parseWebsiteExport(file), { kind: 'file', format: 'markdown', text: file.text, turns: 2 })
  assert.deepEqual(parseWebsiteExport({ kind: 'file', format: 'json', text: '{}', turns: 1 }), { kind: 'file', format: 'json', text: '{}', turns: 1 })
  // Extra page-supplied fields are dropped, never forwarded.
  assert.deepEqual(parseWebsiteExport({ ...file, href: 'https://example.com/x' }), { kind: 'file', format: 'markdown', text: file.text, turns: 2 })
})

test('failure codes stay bounded and carry no page text', () => {
  for (const reason of ['loading', 'structure', 'no-messages', 'busy', 'too-large', 'unstable', 'timeout'] as const)
    assert.deepEqual(parseWebsiteExport({ kind: 'failed', reason }), { kind: 'failed', reason })
  assert.deepEqual(parseWebsiteExport({ kind: 'failed', reason: 'structure', detail: 'page text' }), { kind: 'failed', reason: 'structure' })
})

test('malformed payloads are rejected rather than guessed', () => {
  assert.equal(parseWebsiteExport(null), null)
  assert.equal(parseWebsiteExport('export'), null)
  assert.equal(parseWebsiteExport({}), null)
  assert.equal(parseWebsiteExport({ kind: 'blob' }), null)
  assert.equal(parseWebsiteExport({ kind: 'failed', reason: 'nope' }), null)
  assert.equal(parseWebsiteExport({ ...file, format: 'html' }), null)
  assert.equal(parseWebsiteExport({ ...file, text: '' }), null)
  assert.equal(parseWebsiteExport({ ...file, text: 'a\u0000b' }), null)
  assert.equal(parseWebsiteExport({ ...file, turns: 0 }), null)
  assert.equal(parseWebsiteExport({ ...file, turns: 1.5 }), null)
  assert.equal(parseWebsiteExport({ ...file, turns: WEBSITE_EXPORT_MAX_TURNS + 1 }), null)
  assert.equal(parseWebsiteExport({ ...file, text: 'a'.repeat(WEBSITE_EXPORT_MAX_BYTES + 1) }), null)
})

test('the byte ceiling counts UTF-8, not code units', () => {
  assert.equal(utf8Length('abc'), 3)
  assert.equal(utf8Length('中'), 3)
  assert.equal(utf8Length('😀'), 4)
  // Still accepted exactly at the ceiling.
  const text = 'a'.repeat(WEBSITE_EXPORT_MAX_BYTES)
  assert.ok(parseWebsiteExport({ ...file, text }))
})

test('file names neutralise path and shell hazards', () => {
  assert.equal(sanitizeWebsiteExportName('测试会话 / 名称*?', 'markdown', at), '测试会话 _ 名称__-20261212-1144.md')
  assert.equal(sanitizeWebsiteExportName('  a:b\\c<d>e|f"g  ', 'json', at), 'a_b_c_d_e_f_g-20261212-1144.json')
  assert.equal(sanitizeWebsiteExportName('   ', 'markdown', at), 'chat-export-20261212-1144.md')
  assert.equal(sanitizeWebsiteExportName(null, 'json', at), 'chat-export-20261212-1144.json')
  // Control characters and leading/trailing dots never survive.
  assert.equal(sanitizeWebsiteExportName('..\u0007name..', 'markdown', at), '_name-20261212-1144.md')
  // Length is capped by code points so a surrogate pair is never split.
  const long = sanitizeWebsiteExportName('😀'.repeat(200), 'markdown', at)
  assert.equal([...long.replace(/-20261212-1144\.md$/, '')].length, 80)
})

test('the produced file round-trips through the pre-save check', () => {
  const produced = websiteExportFile(file, '标题', at)
  assert.ok(produced)
  assert.equal(produced.name, '标题-20261212-1144.md')
  assert.equal(produced.mediaType, 'text/markdown')
  assert.deepEqual(parseWebsiteExportFile(produced), produced)
  const json = websiteExportFile({ kind: 'file', format: 'json', text: '{}', turns: 1 }, '标题', at)
  assert.ok(json && json.mediaType === 'application/json' && parseWebsiteExportFile(json))
})

test('the pre-save check refuses a mismatched name or media type', () => {
  const produced = websiteExportFile(file, '标题', at)
  assert.ok(produced)
  assert.equal(parseWebsiteExportFile({ ...produced, name: 'x.html' }), null)
  assert.equal(parseWebsiteExportFile({ ...produced, mediaType: 'application/json' }), null)
  assert.equal(parseWebsiteExportFile({ ...produced, name: '../x.md' }), null)
  assert.equal(parseWebsiteExportFile({ ...produced, text: '' }), null)
  assert.equal(parseWebsiteExportFile({ ...produced, text: 'a'.repeat(WEBSITE_EXPORT_MAX_BYTES + 1) }), null)
  assert.equal(parseWebsiteExportFile({ ...produced, name: 'x'.repeat(256) + '.md' }), null)
  assert.equal(parseWebsiteExportFile({ kind: 'file', text: '{}' }), null)
  // A failed export has no file to save.
  assert.equal(websiteExportFile({ kind: 'failed', reason: 'busy' }, '标题', at), null)
})

test('the guest script embeds the format, the title and the origin only', () => {
  const script = websiteExportScript('markdown', '会话 "引号" )(); //注入')
  assert.ok(script.startsWith('('))
  assert.ok(script.includes('location.origin'))
  assert.ok(script.includes(JSON.stringify('markdown')))
  assert.ok(script.includes(JSON.stringify('会话 "引号" )(); //注入')))
  // A title can never inject a second statement: only the JSON-escaped form appears.
  assert.ok(!script.includes('会话 "引号" )();'))
})
test('picker messages accept only the fixed marker and shape', () => {
  assert.deepEqual(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"export","format":"markdown"}'),
    { action: 'export', format: 'markdown' })
  assert.deepEqual(parseWebsiteExportSelectionMessage('  dsh-chat-export-selection:{"action":"cancel"}  '), { action: 'cancel' })
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"export","format":"pdf"}'), null)
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"export","format":"json","href":"x"}'), null)
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"cancel","extra":1}'), null)
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:not json'), null)
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-shortcut:chat'), null)
  assert.equal(parseWebsiteExportSelectionMessage('dsh-chat-export-selection:' + 'x'.repeat(300)), null)
  assert.equal(parseWebsiteExportSelectionMessage({ action: 'cancel' }), null)
})

test('picker results are validated before the host trusts a count or a key', () => {
  assert.deepEqual(parseWebsiteExportSelection({ ok: true, visible: 3, selected: ['k-0', 'k-2'] }),
    { ok: true, visible: 3, selected: ['k-0', 'k-2'] })
  assert.deepEqual(parseWebsiteExportSelection({ ok: false, visible: 0, selected: [] }), { ok: false, visible: 0, selected: [] })
  assert.equal(parseWebsiteExportSelection(null), null)
  assert.equal(parseWebsiteExportSelection({ ok: 'yes', visible: 1, selected: [] }), null)
  assert.equal(parseWebsiteExportSelection({ ok: true, visible: -1, selected: [] }), null)
  assert.equal(parseWebsiteExportSelection({ ok: true, visible: 1.5, selected: [] }), null)
  assert.equal(parseWebsiteExportSelection({ ok: true, visible: 1, selected: [1] }), null)
  assert.equal(parseWebsiteExportSelection({ ok: true, visible: 1, selected: [''] }), null)
  assert.equal(parseWebsiteExportSelection({ ok: true, visible: 1, selected: 'k-0' }), null)
})

test('the picker script carries only the action and the language', () => {
  const script = websiteExportSelectionScript('install', 'en')
  assert.ok(script.includes(JSON.stringify('install')))
  assert.ok(script.includes(JSON.stringify('en')))
  assert.ok(script.includes('location.origin'))
  assert.ok(!script.includes('会话'))
  assert.equal(websiteExportSelectionScript('dispose', null).includes(JSON.stringify('zh')), true)
})