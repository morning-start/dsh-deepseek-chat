import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Guest scripts travel to the webview as `fn.toString()` strings, so the client
 * bundle must not rename identifiers or fold syntax: a mangled free name becomes
 * "ReferenceError: <x> is not defined" inside the page and CHAT reports
 * 界面识别失败. This check pins the shipping build options and the two script
 * builders that rely on serialization.
 */
const root = path.resolve(import.meta.dirname, '..')
const failures = []
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(name)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

const buildSource = readFileSync(path.join(root, 'scripts/build.mjs'), 'utf8')
check('client build does not enable full minify', !/^\s*minify:\s*true/m.test(buildSource))
check('client build keeps identifiers', !/minifyIdentifiers:\s*true/.test(buildSource))
check('client build does not fold syntax', !/minifySyntax:\s*true/.test(buildSource))

const dir = await mkdtemp(path.join(tmpdir(), 'dsh-chat-guest-'))
try {
  const bundle = async entryPoint => {
    const out = await build({
      absWorkingDir: root,
      entryPoints: [entryPoint],
      bundle: true,
      format: 'esm',
      platform: 'node',
      target: 'es2022',
      minifyWhitespace: true,
      minifySyntax: false,
      minifyIdentifiers: false,
      write: false,
      logLevel: 'silent',
    })
    const file = path.join(dir, `${path.basename(entryPoint)}.mjs`)
    await writeFile(file, out.outputFiles[0].text)
    return import(pathToFileURL(file).href)
  }

  const navigation = await bundle('src/website-navigation.ts')
  const command = navigation.websiteCommandScript({ type: 'snapshot', showOriginal: false, headerInset: 0 }, 14, 'dark', 'zh-CN')
  check('command script keeps readable function names', /function \w+\(/.test(command) && !/\bReferenceError\b/.test(command))
  check('command script carries no bare module constant', !/WEBSITE_[A-Z_]+/.test(command))

  const downloads = await bundle('src/website-downloads.ts')
  const poll = downloads.websiteDownloadScript('poll', true)
  check('download script inlines the pending marker', poll.includes('dsh-chat-download:pending'), 'literal present')
  check('download script has no module constant reference', !/WEBSITE_DOWNLOAD_PENDING_EVENT/.test(poll))
} finally {
  await rm(dir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\n${failures.length} guest-script check(s) failed`)
  process.exit(1)
}
console.log('\nGuest scripts: all checks passed')