import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import {
  exportByteLength, validWorkspaceExportName, validWorkspaceExportText, workspaceExportDirectory,
  workspaceExportIgnoreFile, workspaceExportPath,
} from '../src/workspace-export.js'

const workspace = process.platform === 'win32' ? 'C:\\work\\demo' : '/work/demo'

test('a valid name lands under the plugin folder inside the workspace', () => {
  const target = workspaceExportPath(workspace, '会话-20261212-1200.md')
  assert.ok(target)
  assert.equal(target, join(workspace, '.dsh-chat', 'exports', '会话-20261212-1200.md'))
  assert.equal(workspaceExportDirectory(workspace), join(workspace, '.dsh-chat', 'exports'))
  assert.equal(workspaceExportIgnoreFile(workspace), join(workspace, '.dsh-chat', '.gitignore'))
})

test('names that could escape the folder are refused', () => {
  for (const name of ['../escape.md', 'a/b.md', 'a\\b.md', 'C:\\x.md', 'file.exe', 'file.md.json.exe',
    '.hidden.md', 'x'.repeat(120) + '.md', '', 'con.md\u0000', 'file.txt']) {
    assert.equal(workspaceExportPath(workspace, name), null, name)
  }
  assert.equal(validWorkspaceExportName('ok.json'), true)
})

test('workspace paths must be absolute real locations, never a root', () => {
  for (const path of ['', 'relative/dir', '.', '..', 'C:\\', '/', '\u0000', null, 42]) {
    assert.equal(workspaceExportPath(path as unknown as string, 'x.md'), null, String(path))
  }
})

test('text is bounded exactly like the export payload', () => {
  assert.equal(validWorkspaceExportText('hello'), true)
  assert.equal(validWorkspaceExportText(''), false)
  assert.equal(validWorkspaceExportText('a\u0000b'), false)
  assert.equal(validWorkspaceExportText(undefined), false)
  assert.equal(validWorkspaceExportText('a'.repeat(8 * 1024 * 1024 + 1)), false)
  assert.equal(exportByteLength('中'), 3)
  assert.equal(exportByteLength('😀'), 4)
})