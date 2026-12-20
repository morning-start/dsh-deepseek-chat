/**
 * Markdown the website hands us is not always valid Markdown: the model can
 * indent a whole answer by four spaces (which reads as a code block), leave a
 * fence open, or label citations `-1`. The export is a format conversion, so it
 * owns turning that text into a well-formed document.
 *
 * Kept free of DOM and module state: `websiteExportScript` serialises this
 * function with `toString()` and hands it to the guest, so it must not reference
 * anything outside its own body.
 */
export function normalizeExportMarkdown(markdown: string): string {
  const lines = markdown.split('\n')
  const output: string[] = []
  let fence: string | null = null
  let math = false

  for (const line of lines) {
    const trimmed = line.trim()

    if (fence !== null) {
      // A closing fence indented by four spaces does not close anything in
      // CommonMark, so it must land on the margin even when the source had it
      // indented (the website shows such a message as literal text).
      if (trimmed.startsWith(fence)) {
        output.push(fence)
        fence = null
      } else {
        output.push(line.replace(/\s+$/, ''))
      }
      continue
    }
    if (math) {
      output.push(line.replace(/\s+$/, ''))
      if (trimmed === '$$') math = false
      continue
    }

    // An indented fence is not a fence in CommonMark; lift it to the margin.
    const open = trimmed.match(/^(`{3,}|~{3,})/)
    if (open) {
      fence = open[1]!.slice(0, 3)
      output.push(trimmed)
      continue
    }
    if (trimmed === '$$') { math = true; output.push('$$'); continue }
    if (trimmed === '') { output.push(''); continue }

    output.push(line.replace(/\s+$/, ''))
  }

  // Inside a fence the body keeps its indentation, but the website sometimes
  // indents only the first line of a copied tree, which shifts the block.
  {
    let open = false
    let body: number[] = []
    const indentOf = (index: number) => (output[index]!.match(/^ */) ?? [''])[0].length
    const flush = () => {
      if (body.length > 1) {
        const head = body[0]!
        const minRest = Math.min(...body.slice(1).map(indentOf))
        if (indentOf(head) > minRest) output[head] = output[head]!.slice(indentOf(head) - minRest)
      }
      body = []
    }
    for (let index = 0; index < output.length; index++) {
      const trimmed = output[index]!.trim()
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) { flush(); open = !open; continue }
      if (!open || trimmed === '') continue
      body.push(index)
    }
    flush()
  }

  // A whole answer indented by the same margin is the accidental code block; a
  // local four-space run is a real (indented) code block and stays untouched.
  const plain: number[] = []
  let inFence = false
  for (const line of output) {
    const trimmed = line.trim()
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) { inFence = !inFence; continue }
    if (inFence || trimmed === '' || trimmed === '$') continue
    plain.push((line.match(/^ */) ?? [''])[0].length)
  }
  const histogram = new Map<number, number>()
  for (const indent of plain) histogram.set(indent, (histogram.get(indent) ?? 0) + 1)
  const [commonIndent, commonCount] = [...histogram.entries()].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  const shift = commonIndent >= 2 && commonCount >= Math.ceil(plain.length * 0.8) ? commonIndent : 0
  if (shift > 0) {
    let fenceOpen = false
    for (let index = 0; index < output.length; index++) {
      const line = output[index]!
      const trimmed = line.trim()
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) { fenceOpen = !fenceOpen; continue }
      if (fenceOpen || trimmed === '') continue
      const indent = (line.match(/^ */) ?? [''])[0].length
      if (indent >= shift) output[index] = line.slice(shift)
    }
  }

  // A heading indented by four spaces is a mis-indented heading, not code: real
  // code blocks arrive fenced, and their comments never start with a hash. This
  // runs after the whole-body shift so it cannot skew that measurement.
  {
    let fenceOpen = false
    for (let index = 0; index < output.length; index++) {
      const trimmed = output[index]!.trim()
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) { fenceOpen = !fenceOpen; continue }
      if (fenceOpen) continue
      const heading = output[index]!.match(/^ {4}(#{1,6}\s)/)
      if (heading) output[index] = output[index]!.slice(4).replace(/\s+$/, '')
    }
  }

  // Four spaces of indentation on a line of prose (CJK text, or a bold lead-in) is
  // the website's own indentation leaking through, not code: code never starts
  // with CJK, and Markdown read these paragraphs as code blocks.
  {
    let fenceOpen = false
    for (let index = 0; index < output.length; index++) {
      const line = output[index]!
      const trimmed = line.trim()
      if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) { fenceOpen = !fenceOpen; continue }
      if (fenceOpen) continue
      if (!/^ {4}\S/.test(line)) continue
      const body = line.slice(4)
      // A list or quote marker after the indent is nesting only when the line
      // above is itself a list item; otherwise the indent is the website's.
      if (/^([-*+]|\d+[.)]|>)\s/.test(body)) {
        let above = index - 1
        while (above >= 0 && output[above]!.trim() === '') above -= 1
        const owner = above >= 0 && /^\s*([-*+]|\d+[.)])\s/.test(output[above]!)
        if (owner) continue
        output[index] = body.replace(/\s+$/, '')
        continue
      }
      if (/[\u3400-\u9fff]/.test(body) || body.startsWith('**')) output[index] = body.replace(/\s+$/, '')
    }
  }

  // Thinking blocks arrive as raw <details> HTML, which plain Markdown viewers
  // show literally; a titled blockquote renders everywhere.
  const quoted: string[] = []
  for (let index = 0; index < output.length; index++) {
    const line = output[index]!
    const open = line.match(/^<details[^>]*>\s*<summary[^>]*>([\s\S]*?)<\/summary>\s*$/i)
    if (!open) { quoted.push(line); continue }
    const title = open[1]!.replace(/<[^>]+>/g, '').trim() || '思考过程'
    quoted.push(`> **${title}**`, '>')
    index += 1
    while (index < output.length && !/^<\/details>\s*$/i.test(output[index]!)) {
      const body = output[index]!
      quoted.push(body.trim() === '' ? '>' : `> ${body}`)
      index += 1
    }
    quoted.push('>')
  }
  output.length = 0
  output.push(...quoted)

  // Leaving a fence open would swallow the rest of the document.
  if (fence !== null) output.push(fence)

  return output.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** The website labels citations `-1`, `-2`; Markdown would read them as negatives. */
export function normalizeCitationLabel(text: string): string {
  const trimmed = text.trim()
  return /^-\d+$/.test(trimmed) ? trimmed.slice(1) : text
}