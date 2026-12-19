import { existsSync } from 'node:fs'

/**
 * Locate the installed Chrome for the headless fixtures.
 *
 * `CHROME_PATH` wins; otherwise the platform's standard install locations are
 * probed before falling back to a PATH lookup, so the documented checks run on
 * a fresh Windows or macOS machine without a shell shim.
 * @returns the executable path or command the fixtures should spawn.
 */
export function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (process.platform === 'win32') {
    for (const candidate of [
      `${process.env.ProgramFiles ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env['ProgramFiles(x86)'] ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
      `${process.env.LOCALAPPDATA ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
    ]) if (candidate && existsSync(candidate)) return candidate
  }
  return 'google-chrome'
}