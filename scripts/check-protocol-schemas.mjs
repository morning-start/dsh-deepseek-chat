import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'

/**
 * The wire schemas use zod/mini so the client bundle stays small, while the
 * typert registry projects them with the full zod copy. This check proves both:
 * the accept/reject semantics are unchanged and every codec schema projects.
 */
const root = path.resolve(import.meta.dirname, '..')
const workdir = await mkdtemp(path.join(tmpdir(), 'dsh-chat-protocol-'))
const failures = []
const check = (name, ok, detail = '') => {
  if (!ok) failures.push(name)
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

try {
  const built = await build({
    absWorkingDir: root,
    entryPoints: ['src/protocol.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    write: false,
    external: ['@deepseek-ai/*'],
    logLevel: 'silent',
  })
  const entry = path.join(workdir, 'protocol.mjs')
  await writeFile(entry, built.outputFiles[0].text)
  const mod = await import(pathToFileURL(entry).href)

  const metadata = { version: '0.1.1', locale: 'zh-CN', timezoneOffsetSeconds: 28_800 }
  check('metadata accepts a valid payload', mod.clientMetadataSchema.safeParse(metadata).success)
  check('metadata rejects an unknown key', !mod.clientMetadataSchema.safeParse({ ...metadata, extra: 1 }).success)
  check('metadata rejects a fractional offset', !mod.clientMetadataSchema.safeParse({ ...metadata, timezoneOffsetSeconds: 1.5 }).success)
  check('metadata rejects an out-of-range offset', !mod.clientMetadataSchema.safeParse({ ...metadata, timezoneOffsetSeconds: 90_000 }).success)

  const authorization = { status: 'authorized', accountId: 'acct-1', epoch: 'e-1', error: null }
  check('authorization accepts a valid payload', mod.authorizationSchema.safeParse(authorization).success)
  check('authorization rejects an unknown status', !mod.authorizationSchema.safeParse({ ...authorization, status: 'ok' }).success)
  check('authorization accepts a null account', mod.authorizationSchema.safeParse({ ...authorization, accountId: null }).success)

  const session = { token: 't', userId: 'u', deviceId: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' }
  check('website session accepts a valid payload', mod.websiteSessionSchema.safeParse(session).success)
  check('website session rejects a malformed uuid', !mod.websiteSessionSchema.safeParse({ ...session, deviceId: 'nope' }).success)
  check('website session rejects an over-long token', !mod.websiteSessionSchema.safeParse({ ...session, token: 'x'.repeat(16_385) }).success)

  check('export targets accepts one workspace', mod.exportTargetsSchema.safeParse({ workspaces: [{ id: 'w', title: 'T' }] }).success)
  check('export targets rejects 101 workspaces', !mod.exportTargetsSchema.safeParse({ workspaces: Array.from({ length: 101 }, (_, index) => ({ id: 'w' + index, title: '' })) }).success)
  check('export result rejects an unknown error', !mod.exportWorkspaceResultSchema.safeParse({ ok: false, error: 'boom' }).success)

  const descriptors = mod.DSH_CHAT_DESCRIPTORS
  check('seven descriptors are declared', descriptors.length === 7, String(descriptors.length))
  let projected = 0
  for (const descriptor of descriptors) {
    for (const parameter of descriptor.parameters) {
      if (parameter.codec?.create) { z.toJSONSchema(parameter.codec.create()); projected++ }
    }
    z.toJSONSchema(descriptor.result.create())
    projected++
  }
  check('every codec schema projects through the full zod', projected >= 10, String(projected))

  const contributions = [mod.DSH_CHAT_REMOTE_CONTRIBUTION, mod.DSH_CHAT_HOST_CONTRIBUTION]
  check('contributions expose the same package', contributions.every(item => item?.package === 'dsh-deepseek-chat'))
} finally {
  await rm(workdir, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`\n${failures.length} protocol check(s) failed`)
  process.exit(1)
}
console.log('\nProtocol schemas: all checks passed')