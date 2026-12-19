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
    readonly idleMs: number;
    /** Interval used inside the fast window opened by notify(). */
    readonly fastMs: number;
    /** How long a notify() keeps the fast interval. */
    readonly busyMs: number;
    readonly tick: () => void;
    readonly now?: () => number;
    readonly setTimer?: (callback: () => void, ms: number) => unknown;
    readonly clearTimer?: (handle: unknown) => void;
}
export interface PollScheduler {
    /** Open (or extend) the fast window; retimes the running timer. */
    notify(ms?: number): void;
    start(): void;
    stop(): void;
    readonly busy: () => boolean;
}
export declare function createPollScheduler(options: PollSchedulerOptions): PollScheduler;
