import { isAbsolute, join, sep } from 'node:path'
import { WEBSITE_EXPORT_MAX_BYTES } from './website-export.js'

/**
 * Host-side landing rules for «export to workspace». Pure path work only, so the
 * risky part (writing inside a user directory) is decided and testable before a
 * single byte is written.
 */

/** Everything this plugin writes lives under one owned folder per workspace. */
export const WORKSPACE_EXPORT_ROOT = '.dsh-chat'
export const WORKSPACE_EXPORT_SUBDIR = 'exports'

const FILE_NAME = /^[^\\/:*?"<>|\u0000-\u001f][^\\/:*?"<>|\u0000-\u001f]{0,99}\.(?:md|json)$/

/** A save-ready base name produced by the Client; never a path. */
export function validWorkspaceExportName(name: unknown): name is string {
  return typeof name === 'string' && FILE_NAME.test(name) && !name.startsWith('.')
}

/** UTF-8 byte length without TextEncoder (Host and guest share this rule). */
export function exportByteLength(text: string): number {
  let bytes = 0
  for (const character of text) {
    const point = character.codePointAt(0) ?? 0
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4
  }
  return bytes
}

/** Whether the exported text may be written at all. */
export function validWorkspaceExportText(text: unknown): text is string {
  return typeof text === 'string' && text.length > 0 && !text.includes('\u0000')
    && exportByteLength(text) <= WEBSITE_EXPORT_MAX_BYTES
}

/**
 * Absolute file path for one export, or null when the workspace path is not a
 * real directory location or the name would escape the owned folder.
 */
export function workspaceExportPath(workspacePath: unknown, name: unknown): string | null {
  if (typeof workspacePath !== 'string' || !isAbsolute(workspacePath) || workspacePath.includes('\u0000')) return null
  if (!validWorkspaceExportName(name)) return null
  // A drive root ("C:\"), a bare "/" or a UNC root is not a workspace we may write into.
  const stripped = workspacePath.replace(/[\\/]+$/, '')
  if (stripped === '' || /^[A-Za-z]:$/.test(stripped) || /^\\\\[^\\]+$/.test(stripped)) return null
  const directory = join(workspacePath, WORKSPACE_EXPORT_ROOT, WORKSPACE_EXPORT_SUBDIR)
  const target = join(directory, name)
  if (!target.startsWith(`${directory}${sep}`)) return null
  return target
}

/** The directory an export lands in; also exposed for the ownership marker. */
export function workspaceExportDirectory(workspacePath: string): string {
  return join(workspacePath, WORKSPACE_EXPORT_ROOT, WORKSPACE_EXPORT_SUBDIR)
}

/** Keep the owned folder out of any repository the workspace belongs to. */
export function workspaceExportIgnoreFile(workspacePath: string): string {
  return join(workspacePath, WORKSPACE_EXPORT_ROOT, '.gitignore')
}