import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import semver from 'semver'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
// DSH app-boot evaluates engines/peers with includePrerelease:true. The declared
// range is the 0.3.0 line from rc.3 onward, as references/dsh-version.md
// prescribes for the running version, so every earlier 0.2.x line and the 0.4
// line stay out. A bare <0.4 would admit 0.4.0-rc.* instead.
const ranges = [pkg.engines.dsh, ...Object.entries(pkg.peerDependencies)
  .filter(([name]) => name.startsWith('@deepseek-ai/dsh-')).map(([, range]) => range)]
assert.equal(ranges.length, 4)
assert(ranges.every(range => range === ranges[0]), 'Host engine and DSH peers must agree')
const cases = [
  ['0.2.0', false], ['0.2.1', false], ['0.2.2', false], ['0.2.3', false],
  ['0.3.0-rc.1', false], ['0.3.0-rc.2', false], ['0.3.0-rc.3', true], ['0.3.0-rc.4', true], ['0.3.0-rc.99', true],
  ['0.3.0', true], ['0.3.1', true], ['0.3.9', true],
  ['0.4.0-0', false], ['0.4.0-alpha.1', false], ['0.4.0-rc.1', false], ['0.4.0', false], ['1.0.0', false],
]
for (const range of ranges) {
  assert(semver.validRange(range), `Invalid range: ${range}`)
  for (const [version, expected] of cases) {
    assert.equal(semver.satisfies(version, range, { includePrerelease: true }), expected, `${version} against ${range}`)
  }
}
for (const [name, version] of Object.entries(pkg.devDependencies)) if (name.startsWith('@deepseek-ai/dsh-')) {
  assert(semver.satisfies(version, pkg.engines.dsh, { includePrerelease: true }), `Development SDK outside supported range: ${name}@${version}`)
}
assert(!semver.satisfies('0.3.0-rc.2', '^0.3.0-rc.3', { includePrerelease: true }), 'The pre-rc.3 exclusion must remain reproducible')
assert(!semver.satisfies('0.2.2', pkg.engines.dsh, { includePrerelease: true }), 'The published range must still exclude the 0.2 line')
console.log(`Compatibility passed: ${cases.length} versions × ${ranges.length} aligned ranges; the 0.3.0 line from rc.3 is allowed; every 0.2.x line, the pre-rc.3 0.3 builds and the 0.4 line are excluded.`)
