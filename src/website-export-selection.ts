/**
 * Turn picking for export. Like the download bridge, this runs only inside the
 * approved guest: it adds a plugin-owned overlay next to each rendered user turn
 * (never a node inside the site's React subtree), and speaks to the host through
 * one fixed console marker. The overlay is disposable and carries no site data.
 */

export const WEBSITE_EXPORT_SELECTION_CHANNEL = 'dsh-chat-export-selection:'

export type WebsiteExportSelectionMessage =
  | { readonly action: 'export'; readonly format: 'markdown' | 'json' }
  | { readonly action: 'cancel' }

/** Only the plugin's own fixed marker converts; page text can never reach this. */
export function parseWebsiteExportSelectionMessage(value: unknown): WebsiteExportSelectionMessage | null {
  if (typeof value !== 'string') return null
  const line = value.trim()
  if (line.length > 200 || !line.startsWith(WEBSITE_EXPORT_SELECTION_CHANNEL)) return null
  let parsed: unknown
  try { parsed = JSON.parse(line.slice(WEBSITE_EXPORT_SELECTION_CHANNEL.length)) } catch { return null }
  if (typeof parsed !== 'object' || parsed === null) return null
  const record = parsed as Record<string, unknown>
  const keys = Object.keys(record)
  if (record.action === 'cancel') return keys.length === 1 ? { action: 'cancel' } : null
  if (record.action === 'export' && (record.format === 'markdown' || record.format === 'json') && keys.length === 2)
    return { action: 'export', format: record.format }
  return null
}

/**
 * Installs, queries or removes the turn-selection overlay. Returns the selected
 * turn keys (empty array when nothing is installed) so the host can gate on it.
 */
export function manageWebsiteExportSelection(doc: Document, origin: string, action: string, language: string): unknown {
  if (origin !== 'https://chat.deepseek.com') return null
  const view = doc.defaultView
  if (!view) return null
  type State = { marker: string; visible(): number; selected(): string[]; dispose(): void }
  const marker = 'dsh-chat-export-selection-v1'
  const holder = view as unknown as { __dshChatExportSelection?: State }
  const previous = holder.__dshChatExportSelection
  if (action === 'dispose') { previous?.dispose(); return null }
  if (previous && previous.marker === marker) return { ok: true, visible: previous.visible(), selected: previous.selected() }
  if (previous) return null

  const english = language === 'en'
  const text = english
    ? { count: (count: number) => `${count} selected`, all: 'Select visible', clear: 'Clear',
      markdown: 'Export Markdown', json: 'Export JSON', cancel: 'Cancel', pick: 'Select this turn',
      hint: 'Exports only the turns you tick' }
    : { count: (count: number) => `已选 ${count} 轮`, all: '全选可见', clear: '清空',
      markdown: '导出 Markdown', json: '导出 JSON', cancel: '取消', pick: '选择这一轮',
      hint: '只导出你勾选的轮次' }
  const styleId = 'dsh-chat-export-selection-style'
  const css = `[data-dsh-chat-export-layer]{position:fixed;inset:0;z-index:2147483000;pointer-events:none}
[data-dsh-chat-export-turn]{position:absolute;display:flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;box-sizing:border-box;border:1px solid rgba(127,127,127,.55);border-radius:7px;background:rgba(255,255,255,.94);color:#1f2937;font:12px/1 system-ui,sans-serif;cursor:pointer;pointer-events:auto}
[data-dsh-chat-export-turn][aria-pressed="true"]{background:#4d6bfe;border-color:#4d6bfe;color:#fff}
[data-dsh-chat-export-turn]:focus-visible{outline:2px solid #4d6bfe;outline-offset:1px}
[data-dsh-chat-export-bar]{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:#1f2226;color:#fff;font:12px/1.4 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:auto}
[data-dsh-chat-export-bar][data-dsh-chat-export-split]{max-width:calc(100vw - 32px);flex-wrap:wrap;justify-content:center}
[data-dsh-chat-export-count]{min-width:64px;white-space:nowrap;opacity:.9}
[data-dsh-chat-export-hint]{opacity:.55;white-space:nowrap}
[data-dsh-chat-export-bar] button{pointer-events:auto;padding:4px 9px;border:1px solid rgba(255,255,255,.18);border-radius:6px;background:rgba(255,255,255,.08);color:inherit;font:inherit;cursor:pointer}
[data-dsh-chat-export-bar] button[data-dsh-chat-export-primary]{background:#4d6bfe;border-color:#4d6bfe}
[data-dsh-chat-export-bar] button:disabled{opacity:.45;cursor:default}`
  const layer = doc.createElement('div')
  layer.setAttribute('data-dsh-chat-export-layer', '')
  const bar = doc.createElement('div')
  bar.setAttribute('data-dsh-chat-export-bar', '')
  if (view.innerWidth < 560) bar.setAttribute('data-dsh-chat-export-split', '')
  const count = doc.createElement('span')
  count.setAttribute('data-dsh-chat-export-count', '')
  count.setAttribute('role', 'status')
  const hint = doc.createElement('span')
  hint.setAttribute('data-dsh-chat-export-hint', '')
  hint.textContent = text.hint
  const button = (action: string, label: string, primary = false) => {
    const element = doc.createElement('button')
    element.type = 'button'
    element.setAttribute('data-dsh-chat-export-action', action)
    if (primary) element.setAttribute('data-dsh-chat-export-primary', '')
    element.textContent = label
    return element
  }
  const all = button('select-visible', text.all)
  const clear = button('clear', text.clear)
  const markdown = button('markdown', text.markdown, true)
  const json = button('json', text.json)
  const cancel = button('cancel', text.cancel)
  bar.append(count, hint, all, clear, markdown, json, cancel)
  layer.append(bar)
  const style = doc.createElement('style')
  style.id = styleId
  style.textContent = css
  doc.head.append(style)
  doc.body.append(layer)

  const selectedKeys = new Set<string>()
  const buttons = new Map<string, HTMLButtonElement>()
  let stopped = false
  let frame = 0
  let lastContainer: Element | null = null
  const listOf = (): Element | null => {
    // Same anchor as the exporter: keyed items that hold a message, whatever the
    // wrapper's classes are called.
    const keyed = [...doc.querySelectorAll('[data-virtual-list-item-key]')]
      .filter(node => node.querySelector('.ds-message'))
    if (keyed.length === 0) return null
    const container = keyed[0].parentElement
    if (!container) return null
    if (keyed.filter(node => node.parentElement === container).length < Math.min(2, keyed.length)) return null
    return container
  }
  const turnKey = (item: Element): string | null => {
    const key = item.getAttribute('data-virtual-list-item-key')
    if (!key) return null
    const message = item.classList.contains('ds-message') ? item : item.querySelector('.ds-message')
    if (!message) return null
    // The same strict role proof the exporter uses: an assistant body wins, a
    // plain collapsible bubble is a user turn, anything else gets no checkbox.
    if (message.querySelector('.ds-assistant-message-main-content')) return null
    return message.querySelector('.ds-collapsible-text') ? key : null
  }
  const paint = () => {
    frame = 0
    if (stopped) return
    const container = listOf()
    if (!container) { buttons.forEach(node => node.remove()); buttons.clear(); return }
    if (lastContainer && lastContainer !== container) { selectedKeys.clear(); buttons.clear() }
    lastContainer = container
    const live = new Set<string>()
    for (const item of [...container.children]) {
      const key = turnKey(item)
      if (!key) continue
      const message = item.classList.contains('ds-message') ? item : item.querySelector('.ds-message')
      const rect = (message ?? item).getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > view.innerHeight || rect.width === 0) continue
      live.add(key)
      let node = buttons.get(key)
      if (!node) {
        node = doc.createElement('button')
        node.type = 'button'
        node.setAttribute('data-dsh-chat-export-turn', key)
        node.setAttribute('aria-label', text.pick)
        node.addEventListener('click', event => {
          event.preventDefault()
          event.stopPropagation()
          toggle(key)
        })
        buttons.set(key, node)
        layer.append(node)
      }
      node.textContent = selectedKeys.has(key) ? '✓' : ''
      node.setAttribute('aria-pressed', selectedKeys.has(key) ? 'true' : 'false')
      node.style.left = `${Math.max(4, Math.round(rect.left - 30))}px`
      node.style.top = `${Math.max(4, Math.round(rect.top + 6))}px`
    }
    for (const [key, node] of buttons) {
      if (live.has(key)) continue
      node.remove()
      buttons.delete(key)
    }
    syncCount()
  }
  const schedule = () => { if (!stopped && frame === 0) frame = view.requestAnimationFrame(paint) }
  const syncCount = () => {
    count.textContent = text.count(selectedKeys.size)
    markdown.disabled = selectedKeys.size === 0
    json.disabled = selectedKeys.size === 0
    clear.disabled = selectedKeys.size === 0
    all.disabled = buttons.size === 0
  }
  const toggle = (key: string) => {
    if (selectedKeys.has(key)) selectedKeys.delete(key)
    else selectedKeys.add(key)
    const node = buttons.get(key)
    if (node) {
      node.textContent = selectedKeys.has(key) ? '✓' : ''
      node.setAttribute('aria-pressed', selectedKeys.has(key) ? 'true' : 'false')
    }
    syncCount()
  }
  const post = (message: unknown) => {
    try { view.console.log(`dsh-chat-export-selection:${JSON.stringify(message)}`) } catch { /* console is gone */ }
  }
  const dispose = () => {
    if (stopped) return
    stopped = true
    if (frame) { view.cancelAnimationFrame(frame); frame = 0 }
    for (const [event, handler] of listeners) doc.removeEventListener(event, handler as EventListener, true)
    view.removeEventListener('resize', schedule)
    for (const node of buttons.values()) node.remove()
    buttons.clear()
    layer.remove()
    style.remove()
    if (holder.__dshChatExportSelection === api) delete holder.__dshChatExportSelection
  }
  const listeners: [string, (event: Event) => void][] = [
    ['keydown', (event: Event) => {
      const key = (event as KeyboardEvent).key
      if (key !== 'Escape') return
      event.preventDefault()
      event.stopImmediatePropagation()
      post({ action: 'cancel' })
      dispose()
    }],
    ['scroll', schedule],
  ]
  bar.addEventListener('click', event => {
    const target = event.target
    if (!(target instanceof Element)) return
    const action = target.closest('[data-dsh-chat-export-action]')?.getAttribute('data-dsh-chat-export-action')
    if (!action) return
    event.preventDefault()
    event.stopPropagation()
    if (action === 'cancel') { post({ action: 'cancel' }); dispose(); return }
    if (action === 'clear') { selectedKeys.clear(); paint(); syncCount(); return }
    if (action === 'select-visible') {
      for (const key of buttons.keys()) selectedKeys.add(key)
      paint(); syncCount(); return
    }
    if (action === 'markdown' || action === 'json') {
      if (selectedKeys.size === 0) return
      post({ action: 'export', format: action })
    }
  })
  for (const [event, handler] of listeners) doc.addEventListener(event, handler, { capture: true })
  view.addEventListener('resize', schedule)
  const observer = new MutationObserver(schedule)
  observer.observe(doc.body, { childList: true, subtree: true })
  const api: State = {
    marker,
    visible: () => buttons.size,
    selected: () => [...selectedKeys],
    dispose() { observer.disconnect(); dispose() },
  }
  holder.__dshChatExportSelection = api
  view.addEventListener('pagehide', () => api.dispose(), { once: true })
  paint()
  syncCount()
  if (buttons.size === 0) { api.dispose(); return { ok: false, visible: 0, selected: [] } }
  return { ok: true, visible: buttons.size, selected: api.selected() }
}

export function websiteExportSelectionScript(action: 'install' | 'dispose' | 'state', language: string | null = null): string {
  return `(${manageWebsiteExportSelection.toString()})(document,location.origin,${JSON.stringify(action)},${JSON.stringify(language === 'en' ? 'en' : 'zh')})`
}

export interface WebsiteExportSelectionState {
  readonly ok: boolean
  readonly visible: number
  readonly selected: readonly string[]
}

/** Guest output is untrusted: only bounded boolean/count/key shapes convert. */
export function parseWebsiteExportSelection(value: unknown): WebsiteExportSelectionState | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (typeof record.ok !== 'boolean') return null
  if (typeof record.visible !== 'number' || !Number.isInteger(record.visible) || record.visible < 0 || record.visible > 10_000) return null
  if (!Array.isArray(record.selected) || record.selected.length > 10_000) return null
  const selected = record.selected.filter((key): key is string => typeof key === 'string' && key.length > 0 && key.length <= 200)
  if (selected.length !== record.selected.length) return null
  return { ok: record.ok, visible: record.visible, selected }
}