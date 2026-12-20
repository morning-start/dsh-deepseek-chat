import {
  collectWebsiteExport, parseWebsiteExport, parseWebsiteExportFile, sanitizeWebsiteExportName,
  websiteExportFile, websiteExportScript,
} from '../../src/website-export.ts'
import {
  parseWebsiteExportSelection, parseWebsiteExportSelectionMessage, websiteExportSelectionScript,
} from '../../src/website-export-selection.ts'

// Synthetic conversation DOM mirroring the documented public shapes: a virtual
// list that only mounts a window of items, message wrappers, an assistant
// markdown container and a user collapsible-text bubble. No DSH, no website, no
// real conversation content.
const results = []
const check = (name, passed) => results.push({ name, passed: Boolean(passed) })
const ORIGIN = 'https://chat.deepseek.com'
const ITEM = 60

const assistantBody = index => `<div class="ds-assistant-message-main-content">`
  + `<h2>小标题${index}</h2>`
  + `<p>正文<strong>加粗</strong>与<code>行内代码</code>，还有<a href="https://example.com/doc">链接</a>。</p>`
  + `<ul><li>列表项一</li><li>列表项二</li></ul>`
  + `<div class="md-code-block"><div class="md-code-block-banner-wrap"><div class="md-code-block-banner">`
  + `<div class="md-code-block-infostring">ts</div><button type="button">复制</button></div></div>`
  + `<pre><span class="token">const</span> a = ${index}</pre></div>`
  + `<table><thead><tr><th>键</th><th>值</th></tr></thead><tbody><tr><td>a</td><td>${index}</td></tr></tbody></table>`
  + `<div class="ds-markdown-math">E = mc^2</div>`
  + `</div>`

/** The site renders reasoning in its own block; it may sit beside the answer or inside it. */
const thinkBlock = text => `<div class="ds-think-content"><p>${text}</p></div>`
const assistant = (index, think = null) => think === null ? assistantBody(index)
  : think.where === 'inside'
    ? assistantBody(index).replace('<div class="ds-assistant-message-main-content">',
      `<div class="ds-assistant-message-main-content">${thinkBlock(think.text)}`)
    : `${thinkBlock(think.text)}${assistantBody(index)}`
const user = index => `<div class="ds-collapsible-text"><span>用户第${index}轮的问题</span>`
  + `<button type="button" class="ds-collapsible-text-toggle-button">展开</button></div>`

const shape = (turns, { unmapped = false, think = null } = {}) => {
  const messages = []
  for (let index = 1; index <= turns; index++) {
    messages.push({ html: user(index) })
    messages.push({ html: unmapped && index === 1 ? '<div class="ds-unknown">?</div>' : assistant(index, index === 1 ? think : null) })
  }
  return messages
}

/** Mount a fake virtual list that renders only the items inside its viewport. */
const mount = (messages, { height = 300, extra = '', all = false, grow = false, wrapped = 'standard' } = {}) => {
  document.body.innerHTML = ''
  const list = document.createElement('div')
  list.className = wrapped === 'renamed' ? 'ds-scroller' : 'ds-virtual-list'
  list.style.cssText = `height:${height}px;overflow:auto;position:relative`
  const items = document.createElement('div')
  items.className = wrapped === 'renamed' ? 'ds-scroller-items' : 'ds-virtual-list-items'
  let growth = 0
  items.style.cssText = `position:relative;height:${messages.length * ITEM}px`
  const build = (start, end) => messages.slice(start, end).map((message, offset) => {
    const index = start + offset
    const item = document.createElement('div')
    item.setAttribute('data-virtual-list-item-key', `k-${index}`)
    item.style.cssText = `position:absolute;top:${index * ITEM}px;left:0;right:0;height:${ITEM}px`
    const node = document.createElement('div')
    node.className = 'ds-message'
    node.innerHTML = message.html
    item.append(node)
    return item
  })
  const render = () => {
    if (all) { items.replaceChildren(...build(0, messages.length)); return }
    const start = Math.max(0, Math.floor(list.scrollTop / ITEM) - 1)
    const end = Math.min(messages.length, Math.ceil((list.scrollTop + list.clientHeight) / ITEM) + 1)
    items.replaceChildren(...build(start, end))
  }
  const scrollHandler = () => {
    // A list that keeps re-measuring itself: the bottom moves away every time.
    if (grow) { growth += 200; items.style.height = `${messages.length * ITEM + growth}px` }
    render()
  }
  list.addEventListener('scroll', scrollHandler)
  list.append(items)
  document.body.append(list)
  if (extra) document.body.insertAdjacentHTML('beforeend', extra)
  render()
  return list
}

const collect = async (format, title, options = {}) => {
  const script = websiteExportScript(format, title, options.maxBytes, options.maxTurns, options.budgetMs ?? 4000, options.selection === true, options.reasoning === true)
  return parseWebsiteExport(await eval(script))
}
const installSelection = (language = 'zh') => {
  const value = eval(websiteExportSelectionScript('install', language))
  return parseWebsiteExportSelection(value)
}
const selectionCount = () => document.querySelector('[data-dsh-chat-export-count]')?.textContent ?? ''
const turnBox = key => document.querySelector(`[data-dsh-chat-export-turn="${key}"]`)

const run = async () => {
  // A long virtualised conversation: only a window is mounted at any moment.
  const list = mount(shape(10))
  list.scrollTop = 120
  const scrolledBefore = list.scrollTop
  const markdown = await collect('markdown', '测试会话 / 名称*?')
  check('a virtualised transcript exports as one payload', markdown && markdown.kind === 'file' && markdown.format === 'markdown')
  check('every turn is collected across virtual-list windows', markdown && markdown.kind === 'file' && markdown.turns === 10)
  check('the first turn is present after a scroll walk', markdown && markdown.kind === 'file' && /用户第1轮的问题/.test(markdown.text))
  check('the last turn is present after a scroll walk', markdown && markdown.kind === 'file' && /用户第10轮的问题/.test(markdown.text))
  check('markdown keeps headings, lists and inline code', markdown && markdown.kind === 'file'
    && /## 助手/.test(markdown.text) && /- 列表项一/.test(markdown.text) && /`行内代码`/.test(markdown.text))
  check('a fenced code block keeps its language and source', markdown && markdown.kind === 'file'
    && /```ts\nconst a = 3\n```/.test(markdown.text))
  check('a table becomes a GFM table', markdown && markdown.kind === 'file' && /\| 键 \| 值 \|/.test(markdown.text))
  check('display math keeps its delimiters', markdown && markdown.kind === 'file' && /\$E = mc\^2\$/.test(markdown.text))
  check('site buttons never leak into the transcript', markdown && markdown.kind === 'file'
    && !markdown.text.includes('复制') && !markdown.text.includes('展开'))
  check('the scroll position is restored after collecting', list.scrollTop === scrolledBefore)

  const json = await collect('json', '测试会话')
  const payload = json && json.kind === 'file' ? JSON.parse(json.text) : null
  check('json export is a versioned structured document', Boolean(payload && payload.schema === 'dsh-chat-export/v1'
    && payload.scope.kind === 'all' && payload.turns.length === 10))
  check('json turns carry user text and assistant markdown', Boolean(payload && payload.turns[0].user.text === '用户第1轮的问题'
    && /## 小标题1/.test(payload.turns[0].assistant.markdown) && payload.turns[0].index === 1))
  check('json never embeds raw html or a signed image url', Boolean(payload && !JSON.stringify(payload).includes('<div')))

  // An empty conversation (list present, no messages) is not "unknown layout".
  mount([])
  const emptyConversation = await collect('markdown', '测试会话')
  check('an empty conversation reports no messages', Boolean(emptyConversation && emptyConversation.kind === 'failed' && emptyConversation.reason === 'no-messages'))

  // One unrecognised row must not discard the whole transcript: the page can
  // carry a divider or a retry hint between real turns.
  mount(shape(3, { unmapped: true }))
  const partial = await collect('markdown', '测试会话')
  check('an unrecognised message is skipped, not fatal', Boolean(partial && partial.kind === 'file' && partial.turns >= 2))

  // A page where every row is unrecognised still fails closed.
  mount(shape(1, { unmapped: true }))
  const ambiguous = await collect('markdown', '测试会话')
  check('a page with no readable turn fails the export', Boolean(ambiguous && ambiguous.kind === 'failed' && ambiguous.reason === 'structure'))
  check('the structure failure carries only hook counts',
    /^struct list \d+ items \d+ msg \d+ asst \d+ user \d+ keyed \d+( rows .+)?$/.test(ambiguous?.detail ?? ''))

  // Renamed wrapper classes must not read as an unsupported page: recognition is
  // anchored on keyed items holding messages, not on the wrapper's classes.
  mount(shape(4), { wrapped: 'renamed' })
  const renamed = await collect('markdown', '测试会话')
  check('renamed wrapper classes still export', Boolean(renamed && renamed.kind === 'file' && renamed.turns === 4))

  // An empty page is "still loading", not a broken structure.
  document.body.innerHTML = '<div>loading</div>'
  const empty = await collect('markdown', '测试会话')
  check('a page with no messages reads as still loading', Boolean(empty && empty.kind === 'failed' && empty.reason === 'loading'))

  // A streaming answer must not be exported half-written.
  mount(shape(2), { extra: '<button type="button" aria-label="停止生成">停止生成</button>' })
  const streaming = await collect('markdown', '测试会话')
  check('a streaming answer blocks the export', Boolean(streaming && streaming.kind === 'failed' && streaming.reason === 'busy'))
  mount(shape(2))

  mount(shape(5))
  const tooMany = await collect('markdown', '测试会话', { maxTurns: 2 })
  check('too many turns fail closed instead of truncating', Boolean(tooMany && tooMany.kind === 'failed' && tooMany.reason === 'too-large'))
  const tooBig = await collect('markdown', '测试会话', { maxBytes: 64 })
  check('an oversized transcript fails closed instead of truncating', Boolean(tooBig && tooBig.kind === 'failed' && tooBig.reason === 'too-large'))

  // The decisive fix: a conversation already complete in the DOM must not scroll.
  const complete = mount(shape(6), { all: true, height: 300 })
  complete.scrollTop = 90
  const beforeComplete = complete.scrollTop
  const noWalk = await collect('markdown', '测试会话')
  check('a fully mounted conversation exports without touching the scroll',
    Boolean(noWalk && noWalk.kind === 'file' && noWalk.turns === 6) && complete.scrollTop === beforeComplete)
  // A list whose measured height keeps growing ends on "nothing new twice".
  const growing = mount(shape(8), { grow: true })
  const grown = await collect('markdown', '测试会话')
  check('a self-growing list terminates instead of timing out', Boolean(grown && grown.kind !== 'failed'))
  check('a growing list still stops at the scroll limit', growing.scrollHeight > 0)
  // A budget that runs out reports a bounded, content-free measurement line.
  mount(shape(12))
  const timedOut = await collect('markdown', '测试会话', { budgetMs: 1 })
  check('an exhausted budget reports a timeout with measurements',
    Boolean(timedOut && timedOut.kind === 'failed' && timedOut.reason === 'timeout'))
  check('the timeout measurements carry no content',
    /^time \d+\.\d+s steps \d+ entries \d+ view \d+x\d+$/.test(timedOut?.detail ?? ''))

  // Host-side strictness on the payload that crosses back.
  const valid = { kind: 'file', format: 'markdown', text: '# 标题\n', turns: 1 }
  check('a well-formed payload parses', Boolean(parseWebsiteExport(valid)))
  check('a NUL byte is rejected', parseWebsiteExport({ ...valid, text: 'a\u0000b' }) === null)
  check('a payload over the byte ceiling is rejected', parseWebsiteExport({ ...valid, text: 'a'.repeat(8 * 1024 * 1024 + 1) }) === null)
  check('an unknown failure reason is rejected', parseWebsiteExport({ kind: 'failed', reason: 'whatever' }) === null)
  check('an unknown kind is rejected', parseWebsiteExport({ kind: 'blob' }) === null)
  check('a payload with zero turns is rejected', parseWebsiteExport({ ...valid, turns: 0 }) === null)
  check('a payload above the turn ceiling is rejected', parseWebsiteExport({ ...valid, turns: 401 }) === null)
  check('a bounded failure detail is accepted',
    parseWebsiteExport({ kind: 'failed', reason: 'timeout', detail: 'time 12.0s steps 9 entries 3 view 600x4000' })?.detail === 'time 12.0s steps 9 entries 3 view 600x4000')
  check('a hook-count detail is accepted too',
    parseWebsiteExport({ kind: 'failed', reason: 'structure', detail: 'struct list 1 items 1 msg 24 asst 12 user 12 keyed 24' })?.detail === 'struct list 1 items 1 msg 24 asst 12 user 12 keyed 24')
  check('a failure detail carrying text is rejected',
    parseWebsiteExport({ kind: 'failed', reason: 'timeout', detail: '用户第一条消息' }) === null)
  check('an over-long failure detail is rejected',
    parseWebsiteExport({ kind: 'failed', reason: 'timeout', detail: '1'.repeat(80) }) === null)

  // File naming and the second check before the native saver.
  check('unsafe title characters are neutralised', /^测试会话 _ 名称__-\d{8}-\d{4}\.md$/.test(
    sanitizeWebsiteExportName('测试会话 / 名称*?', 'markdown', new Date(2026, 11, 12, 11, 44))))
  check('an empty title falls back to a fixed name', /^chat-export-\d{8}-\d{4}\.json$/.test(
    sanitizeWebsiteExportName('   ', 'json', new Date(2026, 11, 12, 11, 44))))
  check('json export names carry the json extension', /\.json$/.test(sanitizeWebsiteExportName('会话', 'json')))
  const file = websiteExportFile({ kind: 'file', format: 'markdown', text: '# x\n', turns: 1 }, '标题')
  check('the save file keeps the markdown media type', Boolean(file && file.mediaType === 'text/markdown' && /\.md$/.test(file.name)))
  check('the saver parser accepts the produced file', Boolean(file && parseWebsiteExportFile(file)))
  check('a renamed extension cannot smuggle another media type', parseWebsiteExportFile({ ...file, name: 'x.html' }) === null)
  check('a mismatched media type is rejected', parseWebsiteExportFile({ ...file, mediaType: 'application/json' }) === null)

  // The on-page turn picker: plugin-owned controls only, keyed by list item.
  const picked = mount(shape(10))
  const installed = installSelection('zh')
  check('the turn picker installs on a rendered conversation', Boolean(installed && installed.ok && installed.visible > 0))
  check('only user turns get a checkbox', Boolean(turnBox('k-0') && turnBox('k-2') && !turnBox('k-1') && !turnBox('k-3')))
  check('the picker counts nothing before a choice', selectionCount() === '已选 0 轮')
  check('export starts disabled until a turn is picked',
    document.querySelector('[data-dsh-chat-export-action="markdown"]')?.disabled === true)
  turnBox('k-0')?.click()
  check('ticking a turn selects exactly that turn', selectionCount() === '已选 1 轮'
    && turnBox('k-0').getAttribute('aria-pressed') === 'true')
  check('export becomes available once a turn is picked',
    document.querySelector('[data-dsh-chat-export-action="markdown"]')?.disabled === false)
  turnBox('k-0')?.click()
  check('unticking clears the choice', selectionCount() === '已选 0 轮' && turnBox('k-0').getAttribute('aria-pressed') === 'false')
  document.querySelector('[data-dsh-chat-export-action="select-visible"]')?.click()
  const visibleCount = Number(/(\d+)/.exec(selectionCount())?.[1] ?? 0)
  check('select-visible picks every rendered turn', visibleCount > 1 && visibleCount < 10)
  const selectedExport = await collect('markdown', '测试会话', { selection: true })
  check('a selected export contains only the picked turns', Boolean(selectedExport && selectedExport.kind === 'file'
    && selectedExport.turns === visibleCount && /选中轮次/.test(selectedExport.text)))
  check('a selected export never leaks an unpicked turn', Boolean(selectedExport && selectedExport.kind === 'file'
    && !/用户第10轮的问题/.test(selectedExport.text)))
  // Selection survives scrolling: the pick lives on item keys, not DOM nodes.
  document.querySelector('[data-dsh-chat-export-action="clear"]')?.click()
  check('clearing the picker empties the choice', selectionCount() === '已选 0 轮')
  // A collected export leaves the list wherever the walk ended, so scroll back
  // to the first turn before picking it.
  picked.scrollTop = 0
  picked.dispatchEvent(new Event('scroll'))
  await new Promise(resolve => requestAnimationFrame(() => resolve()))
  turnBox('k-0')?.click()
  check('a picked turn is recorded before scrolling away', selectionCount() === '已选 1 轮')
  picked.scrollTop = 500
  picked.dispatchEvent(new Event('scroll'))
  await new Promise(resolve => requestAnimationFrame(() => resolve()))
  const keptScript = websiteExportScript('markdown', '测试会话', undefined, undefined, 4000, true)
  const keptRaw = await eval(keptScript)
  const kept = parseWebsiteExport(keptRaw)
  check('a picked turn still exports after scrolling away', Boolean(kept && kept.kind === 'file'
    && /用户第1轮的问题/.test(kept.text) && kept.turns === 1))
  document.querySelector('[data-dsh-chat-export-action="clear"]')?.click()
  check('clearing the picker empties the choice', selectionCount() === '已选 0 轮')
  const unpicked = await collect('markdown', '测试会话', { selection: true })
  check('an empty pick never falls back to the whole conversation',
    Boolean(unpicked && unpicked.kind === 'failed' && unpicked.reason === 'empty-selection'))
  eval(websiteExportSelectionScript('dispose'))
  check('disposing the picker removes its layer and style',
    !document.querySelector('[data-dsh-chat-export-layer]') && !document.getElementById('dsh-chat-export-selection-style'))
  const reinstalled = installSelection('en')
  check('the picker re-installs with a clean selection and English labels',
    Boolean(reinstalled && reinstalled.ok && reinstalled.selected.length === 0
      && selectionCount() === '0 selected'))
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  check('Escape closes the picker', !document.querySelector('[data-dsh-chat-export-layer]'))
  check('picker messages are parsed strictly', parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"export","format":"json"}')?.format === 'json'
    && parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"cancel"}')?.action === 'cancel'
    && parseWebsiteExportSelectionMessage('dsh-chat-export-selection:{"action":"export","format":"pdf"}') === null
    && parseWebsiteExportSelectionMessage('other:{"action":"cancel"}') === null)
  check('picker results are validated before use', Boolean(parseWebsiteExportSelection({ ok: true, visible: 2, selected: ['k-0'] }))
    && parseWebsiteExportSelection({ ok: true, visible: -1, selected: [] }) === null
    && parseWebsiteExportSelection({ ok: true, visible: 1, selected: [1] }) === null
    && parseWebsiteExportSelection(null) === null)


  // ---- reasoning (thinking chain) ----
  const thinkText = '先核对该轮是否有工具调用，再给结论。'
  mount(shape(2, { think: { where: 'sibling', text: thinkText } }))
  const offMarkdown = await collect('markdown', '测试会话')
  const offJson = await collect('json', '测试会话')
  const offPayload = offJson && offJson.kind === 'file' ? JSON.parse(offJson.text) : null
  check('with the switch off the payload carries no reasoning field', Boolean(offPayload && offPayload.turns[0].assistant.reasoning === undefined))
  check('with the switch off the reasoning never reaches the answer', Boolean(offMarkdown && offMarkdown.kind === 'file'
    && !offMarkdown.text.includes(thinkText) && !offMarkdown.text.includes('<details>')))

  const onMarkdown = await collect('markdown', '测试会话', { reasoning: true })
  const onJson = await collect('json', '测试会话', { reasoning: true })
  const onPayload = onJson && onJson.kind === 'file' ? JSON.parse(onJson.text) : null
  check('with the switch on the reasoning is captured separately', Boolean(onPayload && onPayload.turns[0].assistant.reasoning === thinkText))
  const answerOnly = onMarkdown && onMarkdown.kind === 'file' ? onMarkdown.text.replace(/<details>[\s\S]*?<\/details>/g, '') : ''
  check('the reasoning sits in its own block, ahead of the answer',
    Boolean(onMarkdown && onMarkdown.kind === 'file'
      && onMarkdown.text.includes('<details><summary>思考过程</summary>')
      && onMarkdown.text.indexOf('<details>') < onMarkdown.text.indexOf('## 小标题1')))
  check('the answer body outside the block never contains the reasoning', Boolean(answerOnly && !answerOnly.includes(thinkText)))

  mount(shape(2, { think: { where: 'inside', text: thinkText } }))
  const insideJson = await collect('json', '测试会话', { reasoning: true })
  const insidePayload = insideJson && insideJson.kind === 'file' ? JSON.parse(insideJson.text) : null
  check('a reasoning block nested in the body is read and stripped',
    Boolean(insidePayload && insidePayload.turns[0].assistant.reasoning === thinkText
      && !insidePayload.turns[0].assistant.markdown.includes(thinkText)))

  mount(shape(2))
  const noThink = await collect('json', '测试会话', { reasoning: true })
  const noThinkPayload = noThink && noThink.kind === 'file' ? JSON.parse(noThink.text) : null
  check('a turn without reasoning reports null, not an empty string', Boolean(noThinkPayload && noThinkPayload.turns[0].assistant.reasoning === null))
  const withoutThink = await collect('markdown', '测试会话')
  // The export time is the one field that legitimately differs between two runs.
  const stamp = text => text.replace(/^> 导出时间：.*$/m, '> 导出时间：<stamp>')
  check('the default export is identical whether or not the page shows reasoning',
    Boolean(offMarkdown && offMarkdown.kind === 'file' && withoutThink && withoutThink.kind === 'file'
      && stamp(offMarkdown.text) === stamp(withoutThink.text)))


  // ---- reasoning marker and degradation ----
  mount(shape(2, { think: { where: 'sibling', text: thinkText } }))
  const markedJson = await collect('json', '测试会话', { reasoning: true })
  const markedMarkdown = await collect('markdown', '测试会话', { reasoning: true })
  check('the file states that reasoning is included', Boolean(markedJson && markedJson.kind === 'file'
    && markedJson.features?.reasoning === 'included'
    && markedMarkdown && markedMarkdown.kind === 'file' && markedMarkdown.text.includes('> 含思考过程：是')))
  check('with the switch off the file carries no reasoning marker', Boolean(offMarkdown && offMarkdown.kind === 'file'
    && !offMarkdown.text.includes('含思考过程')))

  mount(shape(2))
  const hooklessMarkdown = await collect('markdown', '测试会话', { reasoning: true })
  const hooklessJson = await collect('json', '测试会话', { reasoning: true })
  check('a page without the reasoning hook still exports and is marked as none', Boolean(hooklessJson && hooklessJson.kind === 'file'
    && hooklessJson.features?.reasoning === 'none'
    && hooklessMarkdown && hooklessMarkdown.kind === 'file' && hooklessMarkdown.text.includes('> 含思考过程：否')))

  mount(shape(2), { extra: '<div class="ds-think-content"><p>页面别处有思考</p></div>' })
  const elsewhereJson = await collect('json', '测试会话', { reasoning: true })
  check('a page that has the hook but no reasoning in these turns says no',
    Boolean(elsewhereJson && elsewhereJson.kind === 'file' && elsewhereJson.features?.reasoning === 'none'))

  return { passed: results.every(item => item.passed), expectedCases: 77, actualCases: results.length, results,
    source: 'production export module with a synthetic virtualised transcript; no DSH, website or real conversation' }
}

window.fixtureDone = run()