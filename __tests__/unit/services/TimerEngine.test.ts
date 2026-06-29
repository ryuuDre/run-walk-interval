/**
 * Unit tests for TimerEngine.
 *
 * Uses Jest fake timers (`jest.useFakeTimers()`) and mocks `Date.now()` to
 * control wall-clock time deterministically.
 *
 * Requirements covered: 3.1, 3.9, 3.10
 */

import { createTimerEngine } from '../../../src/services/TimerEngine';

// ---------------------------------------------------------------------------
// Fake timer setup
// ---------------------------------------------------------------------------

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Advance both the fake JS timer clock and `Date.now()` by `ms` milliseconds.
 *
 * In Jest 29, `jest.useFakeTimers()` uses `@sinonjs/fake-timers` under the
 * hood.  `jest.advanceTimersByTime(ms)` already advances the fake system clock
 * (i.e. `Date.now()`) by exactly `ms`, so we must NOT also call
 * `jest.setSystemTime()` — doing so would double-count the increment and make
 * TimerEngine's wall-clock diff twice as large as expected.
 */
function advanceTime(ms: number): void {
  jest.advanceTimersByTime(ms);
}

// ---------------------------------------------------------------------------
// start() — Requirement 3.1
// ---------------------------------------------------------------------------

describe('TimerEngine — start()', () => {
  it('begins counting down immediately on start (Requirement 3.1)', () => {
    const onTick = jest.fn();
    const onComplete = jest.fn();

    const timer = createTimerEngine({ durationMs: 1000, onTick, onComplete });
    timer.start();

    // After 100 ms the first tick should fire with ~900 ms remaining.
    advanceTime(100);
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(onTick.mock.calls[0][0]).toBeCloseTo(900, -1);
  });

  it('calls onTick on every tick interval', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 5000, onTick, onComplete: jest.fn() });
    timer.start();

    advanceTime(300);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it('calls onComplete and onTick(0) when duration elapses', () => {
    const onTick = jest.fn();
    const onComplete = jest.fn();

    const timer = createTimerEngine({ durationMs: 500, onTick, onComplete });
    timer.start();

    advanceTime(500);
    expect(onComplete).toHaveBeenCalledTimes(1);
    // The last onTick call should pass 0
    const lastTickArg = onTick.mock.calls[onTick.mock.calls.length - 1][0];
    expect(lastTickArg).toBe(0);
  });

  it('does not tick again after completion', () => {
    const onTick = jest.fn();
    const onComplete = jest.fn();

    const timer = createTimerEngine({ durationMs: 200, onTick, onComplete });
    timer.start();

    advanceTime(200);
    const ticksBefore = onTick.mock.calls.length;
    advanceTime(500);
    // No additional ticks after completion
    expect(onTick.mock.calls.length).toBe(ticksBefore);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('respects a custom tickIntervalMs', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({
      durationMs: 5000,
      onTick,
      onComplete: jest.fn(),
      tickIntervalMs: 500,
    });
    timer.start();

    advanceTime(1000);
    expect(onTick).toHaveBeenCalledTimes(2);
  });

  it('ignores a second start() call when already running', () => {
    const onComplete = jest.fn();
    const timer = createTimerEngine({ durationMs: 1000, onTick: jest.fn(), onComplete });
    timer.start();
    timer.start(); // should be ignored

    advanceTime(1000);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// pause() — Requirement 3.9
// ---------------------------------------------------------------------------

describe('TimerEngine — pause()', () => {
  it('stops the countdown after pause (Requirement 3.9)', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 5000, onTick, onComplete: jest.fn() });
    timer.start();

    advanceTime(200); // 2 ticks
    timer.pause();
    const ticksAfterPause = onTick.mock.calls.length;

    advanceTime(1000); // should produce no further ticks
    expect(onTick.mock.calls.length).toBe(ticksAfterPause);
  });

  it('getRemainingMs() returns paused value while paused', () => {
    const timer = createTimerEngine({ durationMs: 1000, onTick: jest.fn(), onComplete: jest.fn() });
    timer.start();
    advanceTime(300);
    timer.pause();

    // Remaining should be ~700 ms; check it doesn't change over time
    const remaining1 = timer.getRemainingMs();
    advanceTime(500);
    const remaining2 = timer.getRemainingMs();

    expect(remaining1).toBeCloseTo(700, -1);
    expect(remaining1).toBe(remaining2); // frozen while paused
  });

  it('ignores pause() when not running', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 1000, onTick, onComplete: jest.fn() });
    // pause before start — should not throw
    expect(() => timer.pause()).not.toThrow();
    timer.start();
    advanceTime(100);
    expect(onTick).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// resume() — Requirement 3.10
// ---------------------------------------------------------------------------

describe('TimerEngine — resume()', () => {
  it('continues from the exact pause point (Requirement 3.10)', () => {
    const onTick = jest.fn();
    const onComplete = jest.fn();

    const timer = createTimerEngine({ durationMs: 1000, onTick, onComplete });
    timer.start();

    // Advance 400 ms → remaining ≈ 600 ms
    advanceTime(400);
    timer.pause();
    const remainingAtPause = timer.getRemainingMs();

    // Wait 2 seconds while paused — should not affect remaining
    advanceTime(2000);
    expect(timer.getRemainingMs()).toBe(remainingAtPause);

    // Resume: remaining should still be ~600 ms
    timer.resume();
    expect(timer.getRemainingMs()).toBeCloseTo(remainingAtPause, -1);
  });

  it('completes after exactly the remaining time following resume', () => {
    const onComplete = jest.fn();
    // Use a duration that divides evenly into tick steps to avoid boundary issues.
    // 1000 ms total, pause at 400 ms → 600 ms remaining after resume.
    const timer = createTimerEngine({ durationMs: 1000, onTick: jest.fn(), onComplete });

    timer.start();
    advanceTime(400);   // 400 ms elapsed, 600 ms remaining
    timer.pause();
    advanceTime(5000);  // sit paused for a long time
    timer.resume();

    // After 500 ms of resumed running, ~100 ms still remain — not done yet.
    advanceTime(500);
    expect(onComplete).not.toHaveBeenCalled();

    // After the full 600 ms of resumed running, it should complete.
    advanceTime(100);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it('fires onTick on each tick interval after resume', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 5000, onTick, onComplete: jest.fn() });

    timer.start();
    advanceTime(200);   // 2 ticks
    timer.pause();
    onTick.mockClear();
    timer.resume();

    advanceTime(300);
    expect(onTick).toHaveBeenCalledTimes(3);
  });

  it('ignores resume() when not paused', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 1000, onTick, onComplete: jest.fn() });
    // resume before ever starting — should not throw
    expect(() => timer.resume()).not.toThrow();
    timer.start();
    advanceTime(100);
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it('can pause and resume multiple times', () => {
    const onComplete = jest.fn();
    // 1000 ms total; pause at 300 ms, resume, pause at 600 ms total elapsed, resume.
    // After resume #2 we need 400 ms more of running time to finish.
    const timer = createTimerEngine({ durationMs: 1000, onTick: jest.fn(), onComplete });

    timer.start();
    advanceTime(300);
    timer.pause();
    advanceTime(1000); // paused
    timer.resume();
    advanceTime(300);  // 600 ms of running time used total
    timer.pause();
    advanceTime(1000); // paused again
    timer.resume();

    // 300 ms into 3rd run period — 100 ms still remaining. Should not complete.
    advanceTime(300);
    expect(onComplete).not.toHaveBeenCalled();
    // 100 ms more → completion.
    advanceTime(100);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// stop()
// ---------------------------------------------------------------------------

describe('TimerEngine — stop()', () => {
  it('cancels the interval and stops ticking', () => {
    const onTick = jest.fn();
    const timer = createTimerEngine({ durationMs: 5000, onTick, onComplete: jest.fn() });
    timer.start();
    advanceTime(200);
    timer.stop();
    onTick.mockClear();

    advanceTime(2000);
    expect(onTick).not.toHaveBeenCalled();
  });

  it('does not call onComplete after stop()', () => {
    const onComplete = jest.fn();
    const timer = createTimerEngine({ durationMs: 500, onTick: jest.fn(), onComplete });
    timer.start();
    advanceTime(100);
    timer.stop();
    advanceTime(1000);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('resets getRemainingMs() to the original duration after stop', () => {
    const timer = createTimerEngine({ durationMs: 1000, onTick: jest.fn(), onComplete: jest.fn() });
    timer.start();
    advanceTime(300);
    timer.stop();
    expect(timer.getRemainingMs()).toBe(1000);
  });

  it('can be restarted after stop()', () => {
    const onTick = jest.fn();
    const onComplete = jest.fn();
    const timer = createTimerEngine({ durationMs: 500, onTick, onComplete });
    timer.start();
    advanceTime(200);
    timer.stop();
    timer.start();
    advanceTime(500);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// getRemainingMs()
// ---------------------------------------------------------------------------

describe('TimerEngine — getRemainingMs()', () => {
  it('returns full duration before start', () => {
    const timer = createTimerEngine({ durationMs: 2000, onTick: jest.fn(), onComplete: jest.fn() });
    expect(timer.getRemainingMs()).toBe(2000);
  });

  it('decreases while running', () => {
    const timer = createTimerEngine({ durationMs: 2000, onTick: jest.fn(), onComplete: jest.fn() });
    timer.start();
    advanceTime(500);
    expect(timer.getRemainingMs()).toBeCloseTo(1500, -1);
  });

  it('returns 0 after completion', () => {
    const timer = createTimerEngine({ durationMs: 200, onTick: jest.fn(), onComplete: jest.fn() });
    timer.start();
    advanceTime(500);
    expect(timer.getRemainingMs()).toBe(0);
  });
});
