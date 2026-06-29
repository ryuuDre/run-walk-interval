/**
 * TimerEngine — wall-clock countdown engine.
 *
 * Uses `Date.now()` diffing instead of trusting `setInterval` tick counts,
 * which can drift under JS-thread load on Android.
 *
 * Requirements: 3.1, 3.9, 3.10
 */

export interface TimerEngineOptions {
  durationMs: number;
  onTick: (remainingMs: number) => void;
  onComplete: () => void;
  /** Interval between ticks. Defaults to 100 ms. */
  tickIntervalMs?: number;
}

export interface TimerEngine {
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  getRemainingMs(): number;
}

type State = 'idle' | 'running' | 'paused' | 'completed';

export function createTimerEngine(options: TimerEngineOptions): TimerEngine {
  const { durationMs, onTick, onComplete, tickIntervalMs = 100 } = options;

  let state: State = 'idle';
  let intervalId: ReturnType<typeof setInterval> | null = null;

  /** Wall-clock timestamp at which the current running period started. */
  let startedAt = 0;
  /** Remaining ms recorded at the moment the current running period began. */
  let remainingMsAtStart = durationMs;
  /** Remaining ms saved when the timer was last paused. */
  let savedRemainingMs = durationMs;

  // -------------------------------------------------------------------------
  // Internal helpers
  // -------------------------------------------------------------------------

  function clearTick(): void {
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }

  function computeRemaining(): number {
    const elapsed = Date.now() - startedAt;
    return remainingMsAtStart - elapsed;
  }

  function startTicking(): void {
    intervalId = setInterval(() => {
      const remaining = computeRemaining();

      if (remaining <= 0) {
        clearTick();
        state = 'completed';
        onTick(0);
        onComplete();
        return;
      }

      onTick(remaining);
    }, tickIntervalMs);
  }

  // -------------------------------------------------------------------------
  // Public interface
  // -------------------------------------------------------------------------

  /** Begin counting down from `durationMs`. Requirement 3.1. */
  function start(): void {
    if (state !== 'idle') {
      return;
    }
    startedAt = Date.now();
    remainingMsAtStart = durationMs;
    savedRemainingMs = durationMs;
    state = 'running';
    startTicking();
  }

  /** Stop the countdown and save the current remaining time. Requirement 3.9. */
  function pause(): void {
    if (state !== 'running') {
      return;
    }
    savedRemainingMs = Math.max(0, computeRemaining());
    clearTick();
    state = 'paused';
  }

  /** Continue from the exact point of pause. Requirement 3.10. */
  function resume(): void {
    if (state !== 'paused') {
      return;
    }
    startedAt = Date.now();
    remainingMsAtStart = savedRemainingMs;
    state = 'running';
    startTicking();
  }

  /** Cancel the timer entirely and reset to initial state. */
  function stop(): void {
    clearTick();
    state = 'idle';
    startedAt = 0;
    remainingMsAtStart = durationMs;
    savedRemainingMs = durationMs;
  }

  /** Return the number of milliseconds remaining right now. */
  function getRemainingMs(): number {
    if (state === 'idle' || state === 'completed') {
      return state === 'idle' ? durationMs : 0;
    }
    if (state === 'paused') {
      return savedRemainingMs;
    }
    // running
    return Math.max(0, computeRemaining());
  }

  return { start, pause, resume, stop, getRemainingMs };
}
