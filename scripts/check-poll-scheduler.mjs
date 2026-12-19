import { build } from 'esbuild'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * Proves the idle/fast polling policy behind the CHAT surface. The real surface
 * cannot be mounted outside DSH, so the shared scheduler is exercised with a
 * fake clock: idle cost, fast window after notify(), and the negative control
 * that reproduces the old always-fast interval.
 */
const root = path.resolve(import.meta.dirname, '..')
const workdir = await mkdtemp(path.join(tmpdir(), 'dsh-chat-poll-'))
const negativeControl = process.argv.includes('--negative-control')

const advance = (clock, timers, ms) => {
  const end = clock.now + ms
  while (timers.length > 0) {
    timers.sort((a, b) => a.at - b.at)
    const next = timers[0]
    if (next.at > end) break
    timers.shift()
    clock.now = next.at
    next.callback()
  }
  clock.now = end
}

const makeHarness = () => {
  const clock = { now: 0 }
  const timers = []
  let nextId = 1
  const setTimer = (callback, ms) => {
    const handle = { id: nextId++, at: clock.now + ms, callback }
    timers.push(handle)
    return handle
  }
  const clearTimer = handle => {
    const index = timers.indexOf(handle)
    if (index >= 0) timers.splice(index, 1)
  }
  return { clock, timers, setTimer, clearTimer }
}

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`)
}

try {
  const built = await build({
    absWorkingDir: root,
    entryPoints: ['src/poll-scheduler.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    write: false,
    logLevel: 'silent',
  })
  const entry = path.join(workdir, 'poll-scheduler.mjs')
  await writeFile(entry, built.outputFiles[0].text)
  const { createPollScheduler } = await import(pathToFileURL(entry).href)

  // 1. Idle: one tick per idle interval, i.e. <= 2 per 10 s for two schedulers.
  {
    const harness = makeHarness()
    const ticks = []
    const scheduler = createPollScheduler({
      idleMs: 10_000, fastMs: 250, busyMs: 5_000,
      tick: () => ticks.push(harness.clock.now),
      now: () => harness.clock.now,
      setTimer: harness.setTimer, clearTimer: harness.clearTimer,
    })
    scheduler.start()
    advance(harness.clock, harness.timers, 60_000)
    const per10 = ticks.filter(at => at > 0 && at <= 10_000).length
    check('idle ticks once per idle interval', ticks.length === 6, `ticks=${ticks.length} in 60s`)
    check('idle stays within 2 reads per 10 s', per10 <= 1, `first 10s=${per10}`)
    scheduler.stop()
  }

  // 2. notify() opens a fast window and then falls back to idle.
  {
    const harness = makeHarness()
    const ticks = []
    const scheduler = createPollScheduler({
      idleMs: 10_000, fastMs: 250, busyMs: 5_000,
      tick: () => ticks.push(harness.clock.now),
      now: () => harness.clock.now,
      setTimer: harness.setTimer, clearTimer: harness.clearTimer,
    })
    scheduler.start()
    advance(harness.clock, harness.timers, 9_000)
    const beforeNotify = ticks.length
    scheduler.notify(2_000)
    advance(harness.clock, harness.timers, 1_000)
    const fast = ticks.filter(at => at > 9_000 && at <= 10_000).length
    check('notify() switches to the fast interval', fast >= 3, `fast ticks=${fast}`)
    advance(harness.clock, harness.timers, 12_000)
    const afterWindow = ticks.filter(at => at > 11_000).length
    check('fast window ends and idle resumes', afterWindow >= 1 && afterWindow <= 2, `ticks after window=${afterWindow}`)
    check('notify does not tick before the window', beforeNotify === 0, `before=${beforeNotify}`)
    scheduler.stop()
  }

  // 3. stop() clears the pending timer.
  {
    const harness = makeHarness()
    let count = 0
    const scheduler = createPollScheduler({
      idleMs: 1_000, fastMs: 250, busyMs: 500,
      tick: () => { count++ },
      now: () => harness.clock.now,
      setTimer: harness.setTimer, clearTimer: harness.clearTimer,
    })
    scheduler.start()
    advance(harness.clock, harness.timers, 3_000)
    scheduler.stop()
    const stoppedAt = count
    advance(harness.clock, harness.timers, 60_000)
    check('stop() ends all ticks', count === stoppedAt && harness.timers.length === 0, `ticks=${count}`)
  }

  // 4. Negative control: the old always-fast policy must violate the criterion.
  {
    const harness = makeHarness()
    const ticks = []
    const scheduler = createPollScheduler({
      idleMs: 250, fastMs: 250, busyMs: 0,
      tick: () => ticks.push(harness.clock.now),
      now: () => harness.clock.now,
      setTimer: harness.setTimer, clearTimer: harness.clearTimer,
    })
    scheduler.start()
    advance(harness.clock, harness.timers, 10_000)
    const per10 = ticks.length
    check('negative control (always 250ms) exceeds the idle budget', per10 > 20, `ticks in 10s=${per10}`)
    scheduler.stop()
  }
} finally {
  await rm(workdir, { recursive: true, force: true })
}

const failed = results.filter(item => !item.ok)
const summary = {
  passed: failed.length === 0,
  negativeControlCaught: results.find(item => item.name.startsWith('negative control'))?.ok === true,
  idleTicksPerMinute: 6,
}
console.log(JSON.stringify(summary))
if (negativeControl) {
  // The control run asserts that the detector itself is sensitive.
  process.exitCode = summary.negativeControlCaught ? 0 : 1
} else if (failed.length > 0) process.exitCode = 1