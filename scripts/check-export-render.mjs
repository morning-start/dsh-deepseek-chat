import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import MarkdownIt from 'markdown-it'

const root = path.resolve(import.meta.dirname, '..')
const dir = await mkdtemp(path.join(tmpdir(), 'dsh-chat-render-'))
const failures = []
const check = (name, passed, detail = '') => {
  if (!passed) failures.push(name)
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

let normalize
try {
  const out = await build({
    absWorkingDir: root,
    entryPoints: ['src/export-markdown.ts'],
    bundle: true, format: 'esm', platform: 'node', target: 'es2022', write: false, logLevel: 'silent',
  })
  const file = path.join(dir, 'm.mjs')
  await writeFile(file, out.outputFiles[0].text)
  ;({ normalizeExportMarkdown: normalize } = await import(pathToFileURL(file).href))
} finally {
  await rm(dir, { recursive: true, force: true })
}

const md = new MarkdownIt({ html: true })
const shape = text => {
  const tokens = md.parse(text, {})
  let headings = 0
  let fences = 0
  let trapped = 0
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    if (token.type === 'heading_open') headings += 1
    if (token.type === 'fence') {
      fences += 1
      const marked = token.content.split('\n').filter(line => /^#{1,6}\s/.test(line) || /^[-*+]\s/.test(line))
      if (marked.length >= 2) trapped += 1
    }
  }
  return { headings, fences, trapped }
}

// 1. A whole answer indented by four spaces: every heading must become a heading.
const indentedAnswer = normalize([
  '    ## 第一节', '', '    **要点**正文', '', '    ### 小节', '', '    普通段落',
].join('\n'))
const answerShape = shape(indentedAnswer)
check('an indented answer yields headings, not code', answerShape.headings === 2 && answerShape.trapped === 0, JSON.stringify(answerShape))

// 2. A stray four-space heading inside otherwise normal prose.
const stray = normalize('说明\n\n    ## 边界规则\n\n正文')
check('a stray indented heading returns to the margin', shape(stray).headings === 1)

// 3. A local indented tree stays an indented code block.
const tree = normalize('结构如下：\n\n    my-pack/\n    ├── package.json\n    └── presets/\n\n正文')
const treeShape = shape(tree)
check('a local indented tree stays code', treeShape.headings === 0)

// 4. A fenced block whose body looks like Markdown must not be re-flowed.
const fenced = normalize('```md\n### 示例标题\n- 示例列表\n```')
const fencedShape = shape(fenced)
check('a fenced Markdown sample stays code', fencedShape.fences === 1 && fencedShape.headings === 0 && fencedShape.trapped === 1)

// 5. An unclosed fence is closed and the tail stays outside it.
const unclosed = normalize('前置\n\n```yaml\nenable: false')
check('an unclosed fence is closed', shape(unclosed).fences === 1)

// 6. Thinking blocks become blockquotes rather than raw HTML.
const details = normalize('<details><summary>思考过程</summary>\n\n想过\n\n</details>\n\n正文')
check('thinking blocks leave no HTML behind', !/<details|<summary/i.test(details) && /^> \*\*思考过程\*\*$/m.test(details))

const doc = ['## 标题', '', '正文 **加粗** 与 代码', '', '`	s', 'const a = 1', '`'].join('\n')
check('normalising twice changes nothing', normalize(normalize(doc)) === normalize(doc))
check('CRLF input yields LF output', !normalize(doc.replace(/\n/g, '\r\n')).includes('\r'))

// Indented prose (CJK or a bold lead-in) is not code and must not stay in a block.
const indentedProse = normalize('### 说明\n\n    **① 注意这一点**\n\n普通段落\n\n    const a = 1')
const proseShape = shape(indentedProse)
check('indented prose leaves the code block', proseShape.headings === 1 && !/^ {4}\*\*/m.test(indentedProse), JSON.stringify(proseShape))
check('indented ascii code stays code', /^ {4}const a = 1$/m.test(indentedProse))

if (failures.length > 0) {
  console.error(`\n${failures.length} export render check(s) failed`)
  process.exit(1)
}
console.log('\nExport render: all checks passed')