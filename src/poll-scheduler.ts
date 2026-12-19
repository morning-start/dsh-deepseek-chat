/**
 * Shared idle/fast polling policy for the CHAT surface.
 *
 * The shell cannot push most guest signals, so two timers still exist, but they
 * are safety nets: a guest marker (download pending, SPA navigation) calls
 * notify() and switches the same timer to a short fast window. Without a
 * notify the timer only wakes once per idleMs, so an idle CHAT costs ~2
 * cross-process reads per 20 s instead of 3 per second.
 */
export interface PollSchedulerOptions {
  /** Interval used when nothing happened recently. */
  readonly idleMs: number
  /** Interval used inside the fast window opened by notify(). */
  readonly fastMs: number
  /** How long a notify() keeps the fast interval. */
  readonly busyMs: number
  readonly tick: () => void
  readonly now?: () => number
  readonly setTimer?: (callback: () => void, ms: number) => unknown
  readonly clearTimer?: (handle: unknown) => void
}

export interface PollScheduler {
  /** Open (or extend) the fast window; retimes the running timer. */
  notify(ms?: number): void
  start(): void
  stop(): void
  readonly busy: () => boolean
}

export function createPollScheduler(options: PollSchedulerOptions): PollScheduler {
  const now = options.now ?? (() => Date.now())
  const setTimer = options.setTimer
    ?? ((callback: () => void, ms: number) => setTimeout(callback, ms))
  const clearTimer = options.clearTimer
    ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  let handle: unknown = null
  let started = false
  let stopped = false
  let busyUntil = 0

  const schedule = (ms: number) => { handle = setTimer(run, Math.max(1, ms)) }
  const clear = () => {
    if (handle === null) return
    clearTimer(handle)
    handle = null
  }
  const run = () => {
    handle = null
    if (stopped) return
    options.tick()
    if (stopped) return
    schedule(now() < busyUntil ? options.fastMs : options.idleMs)
  }
  const busy = () => now() < busyUntil

  return {
    start() {
      if (started || stopped) return
      started = true
      schedule(busy() ? options.fastMs : options.idleMs)
    },
    notify(ms = options.busyMs) {
      if (stopped) return
      busyUntil = Math.max(busyUntil, now() + ms)
      if (!started) return
      // Retime so a pending download is read within one fast interval.
      clear()
      schedule(options.fastMs)
    },
    stop() {
      stopped = true
      started = false
      clear()
    },
    busy,
  }
}