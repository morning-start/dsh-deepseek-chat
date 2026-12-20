import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')
const dir = await mkdtemp(path.join(tmpdir(), 'dsh-chat-export-md-'))
const failures = []
const check = (name, passed, detail = '') => {
  if (!passed) failures.push(name)
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

try {
  const out = await build({
    absWorkingDir: root,
    entryPoints: ['src/export-markdown.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  })
  const file = path.join(dir, 'export-markdown.mjs')
  await writeFile(file, out.outputFiles[0].text)
  const { normalizeExportMarkdown: normalize, normalizeCitationLabel: citation } = await import(pathToFileURL(file).href)

  // A whole answer indented by the same margin is the accidental code block.
  const indented = normalize('    ### 核心定位\n\n    **加粗**正文\n\n    普通段落')
  check('an answer indented end to end loses the shared indent', /^### 核心定位$/m.test(indented) && /^\*\*加粗\*\*正文$/m.test(indented))
  check('its paragraphs return to the margin', /^普通段落$/m.test(indented))

  // A heading indented by four spaces must not become code.
  const strayHeading = normalize('说明\n\n    ## 边界规则\n\n    1. 第一条\n2. 第二条')
  check('a four-space heading returns to the margin', /^## 边界规则$/m.test(strayHeading))

  // A local four-space run is a real indented code block and must survive.
  const codeRun = normalize('说明\n\n    my-preset-pack/\n    ├── package.json\n    └── presets/\n\n正文')
  check('a local indented run keeps its four spaces', /^ {4}├── package.json$/m.test(codeRun))
  check('text around the run stays at the margin', /^说明$/m.test(codeRun) && /^正文$/m.test(codeRun))

  // An indented fence is not a fence in CommonMark; lift it, keep its body.
  const indentedFence = normalize('    ```ts\n    const a = 1\n    ```\n说明')
  check('an indented fence becomes a real fence', /^```ts$/m.test(indentedFence))
  check('fenced body keeps its own indentation', /^ {4}const a = 1$/m.test(indentedFence))
  check('text after the fence stays outside it', /说明/.test(indentedFence.split('```').pop() ?? ''))

  // A closing fence indented by four spaces does not close the block.
  const indentedClose = normalize('    ```\n    tree/\n    └── a.yml\n    ```\n说明文字')
  check('an indented closing fence still closes the block', (indentedClose.match(/^```$/gm) ?? []).length === 2)
  check('text after an indented closing fence stays outside', /(^|\n)说明文字$/.test(indentedClose))
  check('the fence body keeps its tree indentation', /^ {4}└── a.yml$/m.test(indentedClose))

  // An unclosed fence must not swallow the rest of the document.
  const unclosed = normalize('前置\n\n```yaml\ncontext_compression:\n  enable: false')
  check('an unclosed fence is closed at the end', (unclosed.match(/^```/gm) ?? []).length === 2)
  check('unclosed fence keeps its body', /\n  enable: false\n```$/.test(unclosed))

  // Whitespace-only lines and stray trailing spaces disappear.
  const spacing = normalize('段一   \n    \n段二')
  check('whitespace-only lines become empty', /^段一\n\n段二$/.test(spacing))
  check('trailing spaces are trimmed', !/ {2,}$/m.test(spacing))

  // Real two-space list nesting survives.
  const list = normalize('- 一\n  - 二\n    - 三')
  check('two-space list nesting is preserved', /^  - 二$/m.test(list) && /^ {4}- 三$/m.test(list))

  // Display math keeps its body untouched.
  const math = normalize('$$\n    a + b\n$$')
  check('display math keeps its body', /^ {4}a \+ b$/m.test(math))

  // Thinking blocks must become plain Markdown blockquotes.
  const details = normalize('<details><summary>思考过程</summary>\n\n想了一会儿\n\n再看看\n\n</details>\n\n正文')
  check('a details block becomes a titled blockquote', /^> \*\*思考过程\*\*$/m.test(details))
  check('no raw details HTML survives', !/<details|<summary|<!\/details/i.test(details))
  check('the thinking body is quoted line by line', /^> 想了一会儿$/m.test(details) && /^> 再看看$/m.test(details))
  check('text after the thinking block stays outside the quote', /(^|\n)正文$/.test(details))
  check('citation label loses only its sign', citation('-1') === '1' && citation('-12') === '12')
  check('non-citation labels are untouched', citation('GitHub') === 'GitHub')
} finally {
  await rm(dir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\n${failures.length} export markdown check(s) failed`)
  process.exit(1)
}
console.log('\nExport markdown: all checks passed')