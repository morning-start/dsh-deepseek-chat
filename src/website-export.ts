/**
 * Conversation export: the only path that reads message text. It runs only for
 * an explicit user export gesture, only inside the approved guest, and returns
 * one bounded text payload that the Client hands to the official file saver; the
 * text never enters a view snapshot, a log or a persistent store.
 *
 * The guest half is serialized with `Function#toString`, so every helper it needs
 * lives inside the function itself.
 */

import { normalizeCitationLabel, normalizeExportMarkdown } from './export-markdown.js'

export const WEBSITE_EXPORT_MAX_BYTES = 8 * 1024 * 1024
export const WEBSITE_EXPORT_MAX_TURNS = 400
export const WEBSITE_EXPORT_BUDGET_MS = 12_000

export type WebsiteExportFormat = 'markdown' | 'json'
export type WebsiteExportReason = 'loading' | 'structure' | 'no-messages' | 'busy' | 'too-large' | 'unstable' | 'timeout' | 'empty-selection'
export type WebsiteExport =
  | {
    readonly kind: 'file'; readonly format: WebsiteExportFormat; readonly text: string; readonly turns: number
    /** Only present when the export asked for reasoning. */
    readonly features?: { readonly reasoning: 'included' | 'none' }
  }
  | { readonly kind: 'failed'; readonly reason: WebsiteExportReason; readonly detail?: string }

/** Only the three fields the official saver needs; nothing else leaves this module. */
export interface WebsiteExportFile {
  readonly name: string
  readonly mediaType: string
  readonly text: string
}

const FORMATS: readonly WebsiteExportFormat[] = ['markdown', 'json']
const REASONS: readonly WebsiteExportReason[] = ['loading', 'structure', 'no-messages', 'busy', 'too-large', 'unstable', 'timeout', 'empty-selection']
const MEDIA_TYPES: Record<WebsiteExportFormat, string> = { markdown: 'text/markdown', json: 'application/json' }
const EXTENSIONS: Record<WebsiteExportFormat, string> = { markdown: 'md', json: 'json' }

export function utf8Length(text: string): number {
  let bytes = 0
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
  }
  return bytes
}

const isFormat = (value: unknown): value is WebsiteExportFormat =>
  typeof value === 'string' && (FORMATS as readonly string[]).includes(value)
const isReason = (value: unknown): value is WebsiteExportReason =>
  typeof value === 'string' && (REASONS as readonly string[]).includes(value)

/** A bounded, content-free measurement line for a failed collection. */
const DETAIL = /^(?:time \d{1,6}\.\d+s steps \d{1,4} entries \d{1,6} view \d{1,6}x\d{1,8}|struct list \d{1,6} items \d{1,6} msg \d{1,6} asst \d{1,6} user \d{1,6} keyed \d{1,6}(?: rows (?:none|[a-z?,]+))?)$/

/** Treat guest output as untrusted: only a bounded, well-formed payload converts. */
export function parseWebsiteExport(value: unknown): WebsiteExport | null {
  if (typeof value !== 'object' || value === null || !('kind' in value)) return null
  const record = value as Record<string, unknown>
  if (record.kind === 'failed') {
    if (!isReason(record.reason)) return null
    if (record.detail === undefined) return { kind: 'failed', reason: record.reason }
    if (typeof record.detail !== 'string' || !DETAIL.test(record.detail)) return null
    return { kind: 'failed', reason: record.reason, detail: record.detail }
  }
  if (record.kind !== 'file') return null
  if (!isFormat(record.format)) return null
  if (typeof record.text !== 'string' || record.text.length === 0) return null
  if (record.text.includes('\u0000') || utf8Length(record.text) > WEBSITE_EXPORT_MAX_BYTES) return null
  if (typeof record.turns !== 'number' || !Number.isInteger(record.turns) || record.turns < 1
    || record.turns > WEBSITE_EXPORT_MAX_TURNS) return null
  if (record.features !== undefined) {
    if (typeof record.features !== 'object' || record.features === null) return null
    const state = (record.features as Record<string, unknown>).reasoning
    if (state !== 'included' && state !== 'none') return null
    return { kind: 'file', format: record.format, text: record.text, turns: record.turns, features: { reasoning: state } }
  }
  return { kind: 'file', format: record.format, text: record.text, turns: record.turns }
}

/** A save-ready file name; the conversation title is the only user text involved. */
export function sanitizeWebsiteExportName(title: string | null | undefined, format: WebsiteExportFormat, at: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`
  const cleaned = String(title ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
  const base = [...cleaned].slice(0, 80).join('').trim() || 'chat-export'
  return `${base}-${stamp}.${EXTENSIONS[format]}`
}

export function websiteExportFile(result: WebsiteExport, title: string | null | undefined, at: Date = new Date()): WebsiteExportFile | null {
  if (result.kind !== 'file') return null
  return { name: sanitizeWebsiteExportName(title, result.format, at), mediaType: MEDIA_TYPES[result.format], text: result.text }
}

/** Re-check everything the host produced before bytes reach the native saver. */
export function parseWebsiteExportFile(value: unknown): WebsiteExportFile | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (typeof record.name !== 'string' || typeof record.mediaType !== 'string' || typeof record.text !== 'string') return null
  if (!/\.(?:md|json)$/.test(record.name) || record.name.length > 255 || /[\\/\u0000-\u001f\u007f]/.test(record.name)) return null
  const extension = /\.[a-z]+$/.exec(record.name)?.[0]
  const mediaType = extension === '.md' ? MEDIA_TYPES.markdown : extension === '.json' ? MEDIA_TYPES.json : null
  if (mediaType === null || record.mediaType !== mediaType) return null
  if (record.text.length === 0 || record.text.includes('\u0000') || utf8Length(record.text) > WEBSITE_EXPORT_MAX_BYTES) return null
  return { name: record.name, mediaType, text: record.text }
}

/**
 * Runs entirely in our guest. Recognition is strict: two stable public class
 * hooks decide the role of a message, the virtual list is walked to its ends,
 * and any ambiguity fails closed instead of guessing a transcript.
 */
export function collectWebsiteExport(doc: Document, origin: string, format: string, title: string,
  maxBytes: number, maxTurns: number, budgetMs: number, selectionOnly: boolean, reasoning: boolean,
  normalizeMarkdown?: (markdown: string) => string, normalizeCitation?: (label: string) => string): Promise<unknown> {
  return (async () => {
    const failed = (reason: string, detail?: string) => ({ kind: 'failed', reason, ...(detail ? { detail } : {}) })
    try {
      if (origin !== 'https://chat.deepseek.com') return failed('structure')
      const view = doc.defaultView
      if (!view) return failed('structure')
      const sleep = (ms: number) => new Promise<void>(resolve => { view.setTimeout(resolve, ms) })
      const frame = () => new Promise<void>(resolve => { view.requestAnimationFrame(() => { resolve() }) })
      const settle = async () => {
        await Promise.race([frame(), sleep(120)])
        await sleep(16)
        await Promise.race([frame(), sleep(120)])
      }
      const visible = (node: Element) => {
        const rect = node.getBoundingClientRect()
        const style = view.getComputedStyle(node)
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'
      }
      const skipClass = new Set(['ds-icon', 'ds-think-content', 'md-code-block-action', 'md-code-block-infostring', 'md-code-block-banner',
        'md-code-block-banner-wrap', 'md-markdown-code-copy-button', 'ds-collapsible-text-toggle-button',
        'ds-markdown-code-copy-button'])
      const skipTag = new Set(['BUTTON', 'SVG', 'SCRIPT', 'STYLE', 'INPUT', 'TEXTAREA', 'SELECT', 'TEMPLATE', 'NOSCRIPT', 'IFRAME'])
      const inlineTag = new Set(['STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'CODE', 'A', 'SPAN', 'BR', 'IMG', 'SMALL', 'SUB', 'SUP',
        'MARK', 'KBD', 'U', 'CITE', 'Q', 'ABBR', 'TIME', 'MATH'])
      const blockTag = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'LI', 'UL', 'OL', 'DL', 'DT', 'DD', 'TABLE',
        'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'HR', 'FIGURE',
        'FIGCAPTION', 'MAIN', 'ASIDE'])
      const lineBreak = (out: string) => out === '' || out.endsWith('\n') ? out : `${out}\n`
      const plainText = (root: Element) => {
        let out = ''
        const walk = (node: Node) => {
          if (node.nodeType === 3) { out += node.nodeValue ?? ''; return }
          if (node.nodeType !== 1) return
          const element = node as Element
          if (skipTag.has(element.tagName) || [...element.classList].some(name => skipClass.has(name))) return
          if (element.tagName === 'BR') { out += '\n'; return }
          const block = blockTag.has(element.tagName)
          if (block) out = lineBreak(out)
          for (const child of element.childNodes) walk(child)
          if (block) out = lineBreak(out)
        }
        // Start below the root: the reasoning block's own class is skipped inside the
        // answer walk, but this function must still be able to read it directly.
        for (const child of root.childNodes) walk(child)
        return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      }
      const codeLanguage = (block: Element) => (block.querySelector('.md-code-block-infostring')?.textContent ?? '').trim()
      const render = (root: Element): string => {
        const walk = (node: Node, depth: number, table: boolean): string => {
          if (node.nodeType === 3) return (node.nodeValue ?? '').replace(/\s+/g, ' ')
          if (node.nodeType !== 1) return ''
          const element = node as Element
          if (skipTag.has(element.tagName) || [...element.classList].some(name => skipClass.has(name))) return ''
          const tag = element.tagName
          if (element.classList.contains('ds-markdown-math')) {
            const body = (element.textContent ?? '').trim()
            return element.classList.contains('ds-markdown-math-display') ? `\n\n$$\n${body}\n$$\n\n` : `$${body}$`
          }
          const children = () => [...element.childNodes].map(child => walk(child, depth, table)).join('')
          const inline = () => [...element.childNodes].map(child => walk(child, depth, table)).join('').replace(/\s+/g, ' ')
          if (tag === 'BR') return '\n'
          if (tag === 'HR') return '\n\n---\n\n'
          if (tag === 'IMG') {
            const alt = (element.getAttribute('alt') ?? '').trim()
            return alt ? `![${alt}](附件：${alt})` : '[图片]'
          }
          if (tag === 'CODE' && element.parentElement?.tagName !== 'PRE') {
            const text = (element.textContent ?? '').replace(/\n/g, ' ')
            return text ? `\`${text.replace(/`/g, '\u02cb')}\`` : ''
          }
          if (tag === 'PRE') {
            const block = element.closest('.md-code-block')
            const language = block ? codeLanguage(block) : ''
            const body = (element.textContent ?? '').replace(/\n+$/, '')
            const fence = body.includes('```') ? '````' : '```'
            return `\n\n${fence}${language}\n${body}\n${fence}\n\n`
          }
          if (tag === 'STRONG' || tag === 'B') return `**${inline()}**`
          if (tag === 'EM' || tag === 'I') return `*${inline()}*`
          if (tag === 'DEL' || tag === 'S') return `~~${inline()}~~`
          if (tag === 'A') {
            const href = element.getAttribute('href') ?? ''
            const text = inline()
            if (!text) return ''
            const label = normalizeCitation ? normalizeCitation(text) : text
            return /^https?:\/\//i.test(href) || /^mailto:/i.test(href) ? `[${label}](${href})` : label
          }
          if (tag === 'H1' || tag === 'H2' || tag === 'H3' || tag === 'H4' || tag === 'H5' || tag === 'H6') {
            return `\n\n${'#'.repeat(Number(tag.slice(1)))} ${inline().trim()}\n\n`
          }
          if (tag === 'UL' || tag === 'OL') {
            const items = [...element.children].filter(child => child.tagName === 'LI')
            const rendered = items.map((item, index) => {
              const marker = tag === 'OL' ? `${index + 1}. ` : '- '
              const body = [...item.childNodes].map(child => walk(child, depth + 1, table)).join('').trim()
              const indented = body.replace(/\n/g, `\n${'  '.repeat(depth + 1)}`)
              return `${'  '.repeat(depth)}${marker}${indented}`
            })
            return `\n\n${rendered.join('\n')}\n\n`
          }
          if (tag === 'LI') return inline()
          if (tag === 'BLOCKQUOTE') {
            const body = children().trim()
            return `\n\n${body.split('\n').map(line => `> ${line}`.trimEnd()).join('\n')}\n\n`
          }
          if (tag === 'TABLE') {
            const rows = [...element.querySelectorAll('tr')].filter(row => row.closest('table') === element)
            const cells = rows.map(row => [...row.children].filter(cell => cell.tagName === 'TH' || cell.tagName === 'TD')
              .map(cell => walk(cell, depth, true).replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim()))
            if (cells.length === 0) return ''
            const width = Math.max(...cells.map(row => row.length))
            const filled = cells.map(row => [...row, ...Array.from({ length: width - row.length }, () => '')])
            const head = filled[0]
            const divider = head.map(() => '---')
            const body = filled.slice(1)
            return `\n\n| ${head.join(' | ')} |\n| ${divider.join(' | ')} |\n${body.map(row => `| ${row.join(' | ')} |`).join('\n')}\n\n`
          }
          if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN') {
            const body = children().trim()
            return body ? `\n\n${body}\n\n` : ''
          }
          if (inlineTag.has(tag)) return children()
          if (blockTag.has(tag)) {
            const body = children().trim()
            return body ? `\n\n${body}\n\n` : ''
          }
          return children()
        }
        const raw = walk(root, 0, false).replace(/\n{3,}/g, '\n\n').trim()
        // The export is a format conversion, so it repairs the Markdown the
        // website DOM implies; the caller passes the concrete normaliser.
        return normalizeMarkdown ? normalizeMarkdown(raw) : raw
      }
      const stop = /^(?:停止|停止生成|停止回答|停止响应|取消生成|Stop|Stop generating|Stop generation|Stop response|Cancel generation)$/i
      for (const button of doc.querySelectorAll('button,[role="button"]')) {
        if (!visible(button)) continue
        const label = button.getAttribute('aria-label') ?? button.getAttribute('title') ?? button.textContent ?? ''
        if (stop.test(label.trim())) return failed('busy')
      }
      if ([...doc.querySelectorAll('[aria-busy="true"]')].some(visible)) return failed('busy')
      // Recognition is anchored on the stable relationship "a keyed list item that
      // holds a message", not on the wrapper's class names: the site has renamed
      // those before, and a rename must not read as an unsupported page.
      const counts = () => `struct list ${doc.querySelectorAll('div.ds-virtual-list').length} items ${doc.querySelectorAll('div.ds-virtual-list-items').length} msg ${doc.querySelectorAll('.ds-message').length} asst ${doc.querySelectorAll('.ds-assistant-message-main-content').length} user ${doc.querySelectorAll('.ds-collapsible-text').length} keyed ${doc.querySelectorAll('[data-virtual-list-item-key]').length}`

      const shapes = () => [...doc.querySelectorAll('[data-virtual-list-item-key]')]
        .map(node => {
          const message = node.querySelector('.ds-message') ? 'm' : 'x'
          const role = node.querySelector('.ds-assistant-message-main-content') ? 'a'
            : node.querySelector('.ds-collapsible-text') ? 'u' : '?'
          const parent = node.parentElement?.className ?? ''
          return message + role + (parent.includes('scroller') ? 's' : parent.includes('virtual') ? 'v' : 'o')
        })
        .join(',')
      const structure = (reason = 'structure') => failed(reason, `${counts()} rows ${shapes() || 'none'}`)
      const messages = doc.querySelectorAll('.ds-message')
      if (messages.length === 0) {
        // A chat page whose list exists but holds no messages is an empty
        // conversation; no list at all is a page whose layout we do not know.
        return structure(doc.querySelectorAll('div.ds-virtual-list').length > 0 ? 'no-messages' : 'loading')
      }
      const keyed = [...doc.querySelectorAll('[data-virtual-list-item-key]')]
        .filter(node => node.querySelector('.ds-message'))
      if (keyed.length === 0) return structure()
      // Two virtual lists can mount at once (a recycled window plus the live one),
      // so a singleton parent is not proof of a broken page: fall back to another
      // parent that does hold several keyed rows before failing closed.
      const count = (parent: Element) => keyed.filter(node => node.parentElement === parent).length
      const needed = Math.min(2, keyed.length)
      const candidates: Element[] = []
      const consider = (parent: Element | null) => {
        if (parent && !candidates.includes(parent)) candidates.push(parent)
      }
      consider(keyed[0].parentElement)
      for (const node of keyed) consider(node.parentElement)
      const container = candidates.find(parent => count(parent) >= needed) ?? null
      if (!container) return structure()
      const list = (container.closest('div.ds-virtual-list') ?? container.parentElement ?? container) as HTMLElement
      const entries = new Map<string, { role: 'user' | 'assistant'; node: Element; think?: Element | null }>()
      const order: string[] = []
          const harvest = () => {
        // Two virtual lists can mount at once, so rows are read from every
        // candidate parent and de-duplicated by key.
        for (const parent of candidates) for (const item of [...parent.children]) {
          const key = item.getAttribute('data-virtual-list-item-key')
          if (!key || entries.has(key)) continue
          const message = item.classList.contains('ds-message') ? item : item.querySelector('.ds-message')
          if (!message) continue
          const assistant = message.querySelector('.ds-assistant-message-main-content')
          if (assistant) {
            // The reasoning block is read beside the body, never out of it: the body
            // walk skips the same class so a nested block cannot leak into the answer.
            entries.set(key, { role: 'assistant', node: assistant, think: message.querySelector('.ds-think-content') })
            order.push(key); continue
          }
          const user = message.querySelector('.ds-collapsible-text')
          if (user) { entries.set(key, { role: 'user', node: user }); order.push(key); continue }
          continue
        }
      }
      // A short conversation is already complete in the DOM: never scroll it. The
      // list only needs walking when the mounted items cannot explain the scroll
      // height (a virtualised window) or when unkeyed spacers sit in the items
      // container. A missing/unscrollable ancestor is handled by the same check.
      const scroller = (() => {
        let node: Element | null = list
        while (node && node !== doc.body && node !== doc.documentElement) {
          const style = view.getComputedStyle(node)
          if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4) return node as HTMLElement
          node = node.parentElement
        }
        return list
      })()
      const originalScroll = scroller.scrollTop
      const started = Date.now()
      const detail = (steps: number) => `time ${((Date.now() - started) / 1000).toFixed(1)}s steps ${steps} entries ${entries.size} view ${scroller.clientHeight}x${scroller.scrollHeight}`
      const heightOf = (node: Element) => (node as HTMLElement).offsetHeight || 0
      const mountedHeight = () => [...container.children].reduce((sum, node) => sum + heightOf(node), 0)
      const spacerHeight = [...container.children]
        .filter(node => !node.getAttribute('data-virtual-list-item-key'))
        .reduce((sum, node) => sum + heightOf(node), 0)
      const completeInDom = spacerHeight === 0 && mountedHeight() >= scroller.scrollHeight - 8
      if (completeInDom) {
        // Everything is already mounted: read once, never scroll.
        harvest()
      } else if (scroller.scrollHeight > scroller.clientHeight + 4) {
        scroller.scrollTop = 0
        await settle()
        harvest()
        let idle = 0
        for (let step = 1; step <= 200; step++) {
          if (Date.now() - started > budgetMs) { scroller.scrollTop = originalScroll; return failed('timeout', detail(step)) }
          if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) break
          const before = scroller.scrollTop
          scroller.scrollTop = Math.min(before + Math.max(160, Math.floor(scroller.clientHeight * 0.8)), scroller.scrollHeight)
          await settle()
          const known = entries.size
          const moved = scroller.scrollTop !== before
          harvest()
          if (!moved) break
          // A list that keeps growing (history loading, re-measured heights) must
          // end on "nothing new twice", not on chasing an ever-moving bottom.
          idle = entries.size === known ? idle + 1 : 0
          if (idle >= 2) break
        }
        harvest()
        scroller.scrollTop = originalScroll
      } else {
        harvest()
      }
      // One odd row must not discard the whole transcript, but a page without a
      // single readable answer is still an unreadable page.
      if (![...entries.values()].some(entry => entry.role === 'assistant')) return structure()
      if (order.length === 0) return structure(container.querySelector('.ds-message') ? 'structure' : 'no-messages')
      type Turn = { key: string; user: Element | null; assistants: { node: Element; think: Element | null }[] }
      const turns: Turn[] = []
      for (const key of order) {
        const entry = entries.get(key)
        if (!entry) continue
        if (entry.role === 'user') turns.push({ key, user: entry.node, assistants: [] })
        else {
          if (turns.length === 0) return structure()
          turns[turns.length - 1].assistants.push({ node: entry.node, think: entry.think ?? null })
        }
      }
      if (turns.length === 0) return structure('no-messages')
      if (turns.length > maxTurns) return failed('too-large')
      // Turn picking lives in the plugin-owned selection layer, keyed by the same
      // virtual-list item key; a missing or empty pick never exports everything.
      const total = turns.length
      let picked = turns
      if (selectionOnly) {
        const layer = (view as unknown as { __dshChatExportSelection?: { selected?: () => string[] } }).__dshChatExportSelection
        const keys = new Set<string>(layer && typeof layer.selected === 'function' ? layer.selected() : [])
        if (keys.size === 0) return failed('empty-selection')
        picked = turns.filter(turn => keys.has(turn.key))
        if (picked.length === 0) return failed('empty-selection')
      }
      const conversationTitle = title.trim() || 'DeepSeek Chat'
      const readTurn = (turn: Turn, index: number) => {
        const user = turn.user ? plainText(turn.user) : ''
        const assistant = turn.assistants.map(entry => render(entry.node)).filter(Boolean).join('\n\n')
        const reasoningText = reasoning
          ? turn.assistants.map(entry => entry.think ? plainText(entry.think) : '').filter(Boolean).join('\n\n')
          : ''
        return { index, user, assistant, reasoning: reasoningText }
      }
      const readTurns = picked.map((turn, index) => readTurn(turn, index + 1))
      // Three states, because "asked for reasoning and got none" has two different
      // causes: the page has the hook but these turns have none, or the hook is gone
      // (site changed) and we must not claim the conversation had no reasoning.
      const reasoningState = !reasoning ? 'off'
        : readTurns.some(turn => Boolean(turn.reasoning)) ? 'included' : 'none'
      let text: string
      if (format === 'json') {
        text = JSON.stringify({
          schema: 'dsh-chat-export/v1',
          conversation: { title: conversationTitle, url: view.location.href, exportedAt: new Date().toISOString() },
          scope: selectionOnly ? { kind: 'selected', turns: readTurns.length, total } : { kind: 'all', turns: readTurns.length },
          ...(reasoning ? { features: { reasoning: reasoningState } } : {}),
          turns: readTurns.map(turn => ({
            index: turn.index, user: { text: turn.user },
            assistant: turn.assistant ? { markdown: turn.assistant, ...(reasoning ? { reasoning: turn.reasoning || null } : {}) } : null,
          })),
        }, null, 2)
      } else {
        const parts = [`# ${conversationTitle}`, '',
          `> 来源：${view.location.href}`,
          `> 导出时间：${new Date().toISOString()}`,
          `> 范围：${selectionOnly ? `选中轮次（${readTurns.length}/${total}）` : `整段（${total} 轮）`}`,
          ...(reasoning
            ? [`> 含思考过程：${reasoningState === 'included' ? '是' : '否'}`]
            : []), '']
        for (const turn of readTurns) {
          parts.push('## 用户', '', turn.user || '（无文字内容）', '')
          if (!turn.assistant) continue
          parts.push('## 助手', '')
          // The reasoning lives in its own collapsible block; the answer follows it.
          if (reasoning && turn.reasoning) parts.push('<details><summary>思考过程</summary>', '', turn.reasoning, '', '</details>', '')
          parts.push(turn.assistant, '')
        }
        text = `${parts.join('\n').trim()}\n`
      }
      const bytes = (() => {
        let size = 0
        for (const character of text) {
          const point = character.codePointAt(0) ?? 0
          size += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
        }
        return size
      })()
      if (bytes > maxBytes) return failed('too-large')
      return { kind: 'file', format, text, turns: readTurns.length, ...(reasoning ? { features: { reasoning: reasoningState } } : {}) }
    } catch {
      return failed('structure')
    }
  })()
}

export function websiteExportScript(format: WebsiteExportFormat, title: string,
  maxBytes = WEBSITE_EXPORT_MAX_BYTES, maxTurns = WEBSITE_EXPORT_MAX_TURNS, budgetMs = WEBSITE_EXPORT_BUDGET_MS,
  selectionOnly = false, reasoning = false): string {
  return `(${collectWebsiteExport.toString()})(document,location.origin,${JSON.stringify(format)},${JSON.stringify(title)},${maxBytes},${maxTurns},${budgetMs},${selectionOnly ? 'true' : 'false'},${reasoning ? 'true' : 'false'},(${normalizeExportMarkdown.toString()}),(${normalizeCitationLabel.toString()}))`
}