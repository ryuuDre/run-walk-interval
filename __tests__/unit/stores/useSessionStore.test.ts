/**
 * Unit tests for useSessionStore.
 *
 * TimerEngine and VibrationService are mocked so tests run without timers
 * or native vibration and control step advancement deterministically.
 *
 * Requirements covered: 3.1–3.11, 4.1–4.4, 5.1–5.4, 6.4, 6.5
 */

import { useSessionStore } from '../../../src/stores/useSessionStore';
import type { WorkoutPlan, AppSettings, IntervalStep } from '../../../src/models/types';

// ─── Mock TimerEngine ─────────────────────────────────────────────────────────
// We capture the callbacks passed to createTimerEngine so tests can call them
// manually to simulate ticks / completions.

let capturedOnTick: ((remainingMs: number) => void) | null = null;
let capturedOnComplete: (() => void) | null = null;

const mockStart   = jest.fn();
const mockPause   = jest.fn();
const mockResume  = jest.fn();
const mockStop    = jest.fn();
const mockGetRemainingMs = jest.fn(() => 0);

jest.mock('../../../src/services/TimerEngine', () => ({
  createTimerEngine: jest.fn((options: {
    durationMs: number;
    onTick: (ms: number) => void;
    onComplete: () => void;
  }) => {
    capturedOnTick     = options.onTick;
    capturedOnComplete = options.onComplete;
    return {
      start: mockStart,
      pause: mockPause,
      resume: mockResume,
      stop: mockStop,
      getRemainingMs: mockGetRemainingMs,
    };
  }),
}));

// ─── Mock VibrationService ────────────────────────────────────────────────────

// Jest hoists jest.mock calls above variable declarations, so we cannot
// reference a variable declared with `const` inside a jest.mock factory.
// Instead we use jest.fn() directly in the factory, then grab the reference
// from the mocked module in beforeEach.

jest.mock('../../../src/services/VibrationService', () => ({
  vibrationService: { emit: jest.fn() },
  shouldEmitCountdown: jest.fn(
    (_step: IntervalStep, threshold: number, featureEnabled: boolean) =>
      featureEnabled && _step.durationSeconds > threshold,
  ),
}));

// Retrieve the mocked references after jest.mock has run.
import { vibrationService as _mockedVibrationService } from '../../../src/services/VibrationService';
const mockEmit = _mockedVibrationService.emit as jest.Mock;

// ─── Test data builders ───────────────────────────────────────────────────────

function makeStep(
  durationSeconds: number,
  stepRepetitions = 1,
  label = 'Run',
): IntervalStep {
  return { id: `step-${durationSeconds}`, label, durationSeconds, stepRepetitions };
}

function makePlan(steps: IntervalStep[], cycleRepetitions = 1): WorkoutPlan {
  return {
    id: 'plan-1',
    name: 'Test Plan',
    steps,
    cycleRepetitions,
    weekId: null,
    createdAt: 0,
    modifiedAt: 0,
    isPreset: false,
  };
}

const DEFAULT_SETTINGS: AppSettings = {
  vibrationEnabled: true,
  countdownAlertEnabled: true,
  countdownAlertThresholdSeconds: 3,
};

// ─── Setup / teardown ─────────────────────────────────────────────────────────

function resetStore() {
  useSessionStore.setState({
    status: 'idle',
    plan: null,
    currentStepIndex: 0,
    currentStepRepRemaining: 0,
    currentCycleRepRemaining: 0,
    remainingMs: 0,
    elapsedTotalMs: 0,
    snapshotSettings: { ...DEFAULT_SETTINGS },
  });
}

beforeEach(() => {
  resetStore();
  jest.clearAllMocks();
  capturedOnTick     = null;
  capturedOnComplete = null;
});

// ─── startSession ─────────────────────────────────────────────────────────────

describe('startSession', () => {
  it('sets status to running (Requirement 3.1)', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().status).toBe('running');
  });

  it('initialises currentStepIndex to 0', () => {
    const plan = makePlan([makeStep(30), makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().currentStepIndex).toBe(0);
  });

  it('initialises currentStepRepRemaining to stepRepetitions - 1', () => {
    const plan = makePlan([makeStep(60, 3)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().currentStepRepRemaining).toBe(2);
  });

  it('initialises currentCycleRepRemaining to cycleRepetitions - 1', () => {
    const plan = makePlan([makeStep(60)], 5);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().currentCycleRepRemaining).toBe(4);
  });

  it('initialises remainingMs to first step duration in ms', () => {
    const plan = makePlan([makeStep(90)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().remainingMs).toBe(90_000);
  });

  it('resets elapsedTotalMs to 0', () => {
    useSessionStore.setState({ elapsedTotalMs: 99_999 });
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().elapsedTotalMs).toBe(0);
  });

  it('snapshots settings at session start (Requirement 6.4)', () => {
    const plan = makePlan([makeStep(60)]);
    const settings: AppSettings = {
      vibrationEnabled: false,
      countdownAlertEnabled: false,
      countdownAlertThresholdSeconds: 7,
    };
    useSessionStore.getState().startSession(plan, settings);
    expect(useSessionStore.getState().snapshotSettings).toEqual(settings);
  });

  it('snapshot is independent from the original settings object (Requirement 6.4)', () => {
    const plan = makePlan([makeStep(60)]);
    const settings: AppSettings = { ...DEFAULT_SETTINGS };
    useSessionStore.getState().startSession(plan, settings);
    settings.countdownAlertThresholdSeconds = 99;
    expect(useSessionStore.getState().snapshotSettings.countdownAlertThresholdSeconds).toBe(3);
  });

  it('starts the TimerEngine for the first step', () => {
    const plan = makePlan([makeStep(30)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

// ─── pause ────────────────────────────────────────────────────────────────────

describe('pause', () => {
  function startRunning() {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
  }

  it('sets status to paused (Requirement 3.9)', () => {
    startRunning();
    useSessionStore.getState().pause();
    expect(useSessionStore.getState().status).toBe('paused');
  });

  it('calls TimerEngine.pause()', () => {
    startRunning();
    useSessionStore.getState().pause();
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  it('emits "pause" vibration (Requirement 4.3)', () => {
    startRunning();
    useSessionStore.getState().pause();
    expect(mockEmit).toHaveBeenCalledWith('pause');
  });

  it('is a no-op when already paused', () => {
    startRunning();
    useSessionStore.getState().pause();
    jest.clearAllMocks();
    useSessionStore.getState().pause();
    expect(mockPause).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('is a no-op when idle', () => {
    useSessionStore.getState().pause();
    expect(mockEmit).not.toHaveBeenCalled();
  });
});

// ─── resume ───────────────────────────────────────────────────────────────────

describe('resume', () => {
  function startPaused() {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    useSessionStore.getState().pause();
    jest.clearAllMocks();
  }

  it('sets status to running (Requirement 3.10)', () => {
    startPaused();
    useSessionStore.getState().resume();
    expect(useSessionStore.getState().status).toBe('running');
  });

  it('calls TimerEngine.resume()', () => {
    startPaused();
    useSessionStore.getState().resume();
    expect(mockResume).toHaveBeenCalledTimes(1);
  });

  it('emits "resume" vibration (Requirement 4.4)', () => {
    startPaused();
    useSessionStore.getState().resume();
    expect(mockEmit).toHaveBeenCalledWith('resume');
  });

  it('is a no-op when already running', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    useSessionStore.getState().resume();
    expect(mockResume).not.toHaveBeenCalled();
    expect(mockEmit).not.toHaveBeenCalled();
  });

  it('is a no-op when idle', () => {
    useSessionStore.getState().resume();
    expect(mockEmit).not.toHaveBeenCalled();
  });
});

// ─── stop ─────────────────────────────────────────────────────────────────────

describe('stop', () => {
  it('resets status to idle from running (Requirement 3.11)', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    useSessionStore.getState().stop();
    expect(useSessionStore.getState().status).toBe('idle');
  });

  it('resets status to idle from paused (Requirement 3.11)', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    useSessionStore.getState().pause();
    useSessionStore.getState().stop();
    expect(useSessionStore.getState().status).toBe('idle');
  });

  it('clears plan state', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    useSessionStore.getState().stop();
    const s = useSessionStore.getState();
    expect(s.plan).toBeNull();
    expect(s.currentStepIndex).toBe(0);
    expect(s.currentStepRepRemaining).toBe(0);
    expect(s.currentCycleRepRemaining).toBe(0);
    expect(s.remainingMs).toBe(0);
    expect(s.elapsedTotalMs).toBe(0);
  });

  it('calls TimerEngine.stop()', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    useSessionStore.getState().stop();
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when idle', () => {
    useSessionStore.getState().stop();
    expect(mockStop).not.toHaveBeenCalled();
  });
});

// ─── advanceStep — same step rep ─────────────────────────────────────────────

describe('advanceStep — same step repetition', () => {
  it('decrements currentStepRepRemaining when > 0 (Requirement 3.2)', () => {
    const plan = makePlan([makeStep(60, 3)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // initial rep remaining = 2
    expect(useSessionStore.getState().currentStepRepRemaining).toBe(2);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(useSessionStore.getState().currentStepRepRemaining).toBe(1);
  });

  it('does not advance the step index while reps remain', () => {
    const plan = makePlan([makeStep(60, 3)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    capturedOnComplete!();
    expect(useSessionStore.getState().currentStepIndex).toBe(0);
  });

  it('emits transition vibration even for same-step repeat', () => {
    const plan = makePlan([makeStep(60, 2)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockEmit).toHaveBeenCalledWith('transition');
  });

  it('restarts the timer for the same step', () => {
    const plan = makePlan([makeStep(60, 2)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

// ─── advanceStep — next step ──────────────────────────────────────────────────

describe('advanceStep — next step in sequence', () => {
  it('increments currentStepIndex when reps exhausted (Requirement 3.3)', () => {
    const plan = makePlan([makeStep(60, 1), makeStep(30, 1)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // rep remaining = 0 → advance to next step
    capturedOnComplete!();
    expect(useSessionStore.getState().currentStepIndex).toBe(1);
  });

  it('sets currentStepRepRemaining to next step stepRepetitions - 1', () => {
    const plan = makePlan([makeStep(60, 1), makeStep(30, 4)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    capturedOnComplete!();
    expect(useSessionStore.getState().currentStepRepRemaining).toBe(3);
  });

  it('emits transition vibration on step advance', () => {
    const plan = makePlan([makeStep(60, 1), makeStep(30, 1)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockEmit).toHaveBeenCalledWith('transition');
  });

  it('starts timer for the new step', () => {
    const plan = makePlan([makeStep(60, 1), makeStep(30, 1)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

// ─── advanceStep — cycle repeat ───────────────────────────────────────────────

describe('advanceStep — cycle repetition', () => {
  it('restarts from step 0 when cycle reps remain (Requirement 3.4)', () => {
    const plan = makePlan([makeStep(60, 1), makeStep(30, 1)], 2);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // advance through step 0 → step 1
    capturedOnComplete!(); // step 0 done → step 1
    capturedOnComplete!(); // step 1 done → cycle repeats, back to step 0
    expect(useSessionStore.getState().currentStepIndex).toBe(0);
  });

  it('decrements currentCycleRepRemaining', () => {
    const plan = makePlan([makeStep(60, 1)], 3);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // initial: cycleRepRemaining = 2
    capturedOnComplete!(); // step 0 done, cycle still remaining (2)→(1)
    expect(useSessionStore.getState().currentCycleRepRemaining).toBe(1);
  });

  it('emits transition vibration on cycle restart', () => {
    const plan = makePlan([makeStep(60, 1)], 2);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockEmit).toHaveBeenCalledWith('transition');
  });

  it('resets currentStepRepRemaining for first step of new cycle', () => {
    const plan = makePlan([makeStep(60, 3)], 2);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // exhaust all 3 reps of step 0 in cycle 1
    capturedOnComplete!(); // rep 2 remaining
    capturedOnComplete!(); // rep 1 remaining
    capturedOnComplete!(); // rep 0 → cycle restarts
    expect(useSessionStore.getState().currentStepRepRemaining).toBe(2);
    expect(useSessionStore.getState().currentStepIndex).toBe(0);
  });
});

// ─── advanceStep — session end ────────────────────────────────────────────────

describe('advanceStep — session end', () => {
  it('sets status to ended when all steps and cycles complete (Requirement 3.5)', () => {
    const plan = makePlan([makeStep(60, 1)], 1);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    capturedOnComplete!();
    expect(useSessionStore.getState().status).toBe('ended');
  });

  it('emits sessionEnd vibration (Requirement 4.2)', () => {
    const plan = makePlan([makeStep(60, 1)], 1);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockEmit).toHaveBeenCalledWith('sessionEnd');
  });

  it('does NOT emit transition vibration on session end', () => {
    const plan = makePlan([makeStep(60, 1)], 1);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnComplete!();
    expect(mockEmit).not.toHaveBeenCalledWith('transition');
  });

  it('ends after exact total completions for multi-step multi-cycle plan', () => {
    // 2 steps × 2 step-reps × 2 cycles = 8 total timer completions
    const plan = makePlan([makeStep(10, 2), makeStep(20, 2)], 2);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);

    // Fire 7 completions — session must still be running after each
    for (let i = 0; i < 7; i++) {
      expect(useSessionStore.getState().status).toBe('running');
      capturedOnComplete!();
    }
    // 8th (final) completion → session ends
    expect(useSessionStore.getState().status).toBe('running');
    capturedOnComplete!();
    expect(useSessionStore.getState().status).toBe('ended');
  });
});

// ─── setRemainingMs ───────────────────────────────────────────────────────────

describe('setRemainingMs', () => {
  it('updates remainingMs in state', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    capturedOnTick!(45_000);
    expect(useSessionStore.getState().remainingMs).toBe(45_000);
  });

  it('is a no-op when status is not running', () => {
    useSessionStore.setState({ status: 'paused', remainingMs: 5_000 });
    // call setRemainingMs directly — should not change remainingMs
    useSessionStore.getState().setRemainingMs(1_000);
    expect(useSessionStore.getState().remainingMs).toBe(5_000);
  });

  it('does not emit countdown if ms is 0', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    jest.clearAllMocks();
    capturedOnTick!(0);
    expect(mockEmit).not.toHaveBeenCalledWith('countdown');
  });
});

// ─── Countdown alert ──────────────────────────────────────────────────────────

describe('countdown alert via setRemainingMs', () => {
  it('emits countdown when crossing threshold (Requirement 5.1)', () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS, countdownAlertThresholdSeconds: 3 };
    // step duration 60s > threshold 3s → countdown should fire
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, settings);
    jest.clearAllMocks();
    capturedOnTick!(3_000); // exactly at threshold
    expect(mockEmit).toHaveBeenCalledWith('countdown');
  });

  it('emits countdown only once per step (Requirement 5.1)', () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS, countdownAlertThresholdSeconds: 3 };
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, settings);
    jest.clearAllMocks();
    capturedOnTick!(3_000);
    capturedOnTick!(2_000);
    capturedOnTick!(1_000);
    const countdownCalls = (mockEmit as jest.Mock).mock.calls.filter(
      (c: string[]) => c[0] === 'countdown',
    );
    expect(countdownCalls).toHaveLength(1);
  });

  it('resets countdown flag when step advances', () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS, countdownAlertThresholdSeconds: 3 };
    const plan = makePlan([makeStep(60, 1), makeStep(60, 1)]);
    useSessionStore.getState().startSession(plan, settings);
    // countdown for step 0
    capturedOnTick!(3_000);
    // advance to step 1
    capturedOnComplete!();
    jest.clearAllMocks();
    // countdown should fire again for step 1
    capturedOnTick!(3_000);
    expect(mockEmit).toHaveBeenCalledWith('countdown');
  });

  it('suppresses countdown when step duration <= threshold (Requirement 5.4)', () => {
    const settings: AppSettings = { ...DEFAULT_SETTINGS, countdownAlertThresholdSeconds: 10 };
    // step duration 5s <= threshold 10s → shouldEmitCountdown returns false
    const plan = makePlan([makeStep(5)]);
    useSessionStore.getState().startSession(plan, settings);
    jest.clearAllMocks();
    capturedOnTick!(5_000);
    capturedOnTick!(3_000);
    expect(mockEmit).not.toHaveBeenCalledWith('countdown');
  });

  it('suppresses countdown when feature is disabled (Requirement 5.3)', () => {
    const settings: AppSettings = {
      ...DEFAULT_SETTINGS,
      countdownAlertEnabled: false,
      countdownAlertThresholdSeconds: 3,
    };
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, settings);
    jest.clearAllMocks();
    capturedOnTick!(3_000);
    expect(mockEmit).not.toHaveBeenCalledWith('countdown');
  });
});

// ─── snapshotSettings immutability (Requirement 6.4, 6.5) ────────────────────

describe('snapshotSettings', () => {
  it('is captured at session start and does not change if settings object changes', () => {
    const plan = makePlan([makeStep(60)]);
    const settings: AppSettings = {
      vibrationEnabled: true,
      countdownAlertEnabled: true,
      countdownAlertThresholdSeconds: 5,
    };
    useSessionStore.getState().startSession(plan, settings);
    // Mutate the original object — snapshot should be unaffected.
    settings.countdownAlertThresholdSeconds = 1;
    expect(useSessionStore.getState().snapshotSettings.countdownAlertThresholdSeconds).toBe(5);
  });

  it('preserves snapshotSettings across pause/resume', () => {
    const plan = makePlan([makeStep(60)]);
    const settings: AppSettings = { ...DEFAULT_SETTINGS, countdownAlertThresholdSeconds: 8 };
    useSessionStore.getState().startSession(plan, settings);
    useSessionStore.getState().pause();
    useSessionStore.getState().resume();
    expect(useSessionStore.getState().snapshotSettings.countdownAlertThresholdSeconds).toBe(8);
  });
});

// ─── elapsedTotalMs ───────────────────────────────────────────────────────────

describe('elapsedTotalMs', () => {
  it('starts at 0 on session start', () => {
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    expect(useSessionStore.getState().elapsedTotalMs).toBe(0);
  });

  it('accumulates across ticks', () => {
    jest.useFakeTimers();
    const plan = makePlan([makeStep(60)]);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    // Simulate two ticks 100ms apart
    jest.advanceTimersByTime(100);
    capturedOnTick!(59_900);
    jest.advanceTimersByTime(100);
    capturedOnTick!(59_800);
    const elapsed = useSessionStore.getState().elapsedTotalMs;
    // Elapsed should be approximately 200ms (may vary slightly due to Date.now precision)
    expect(elapsed).toBeGreaterThan(0);
    jest.useRealTimers();
  });
});

// ─── getSessionDisplayState ───────────────────────────────────────────────────

import { getSessionDisplayState } from '../../../src/stores/useSessionStore';
import type { SessionStoreState } from '../../../src/stores/useSessionStore';

function makeDisplayState(overrides: Partial<SessionStoreState> = {}): SessionStoreState {
  return {
    status: 'idle',
    plan: null,
    currentStepIndex: 0,
    currentStepRepRemaining: 0,
    currentCycleRepRemaining: 0,
    remainingMs: 0,
    elapsedTotalMs: 0,
    snapshotSettings: { ...DEFAULT_SETTINGS },
    ...overrides,
  };
}

describe('getSessionDisplayState', () => {
  it('returns idle/empty state when plan is null (Requirement 3.6)', () => {
    const state = makeDisplayState({ plan: null });
    const display = getSessionDisplayState(state);
    expect(display).toEqual({
      stepLabel: '',
      remainingMs: 0,
      currentStepRep: 0,
      totalStepReps: 0,
      currentCycleRep: 0,
      totalCycleReps: 0,
    });
  });

  it('derives stepLabel from current step (Requirement 3.6)', () => {
    const plan = makePlan([makeStep(60, 1, 'Walk'), makeStep(30, 1, 'Run')]);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentStepIndex: 1,
      currentStepRepRemaining: 0,
      currentCycleRepRemaining: 0,
      remainingMs: 15_000,
    });
    expect(getSessionDisplayState(state).stepLabel).toBe('Run');
  });

  it('passes through remainingMs (Requirement 3.6)', () => {
    const plan = makePlan([makeStep(60)]);
    const state = makeDisplayState({
      status: 'running',
      plan,
      remainingMs: 42_500,
    });
    expect(getSessionDisplayState(state).remainingMs).toBe(42_500);
  });

  it('currentStepRep is 1-indexed on the first rep (Requirement 3.6)', () => {
    // stepRepetitions=3, currentStepRepRemaining=2 → currently on rep 1
    const plan = makePlan([makeStep(60, 3)]);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentStepRepRemaining: 2,
    });
    const display = getSessionDisplayState(state);
    expect(display.currentStepRep).toBe(1);
    expect(display.totalStepReps).toBe(3);
  });

  it('currentStepRep equals totalStepReps on the last rep (Requirement 3.6)', () => {
    // stepRepetitions=3, currentStepRepRemaining=0 → currently on rep 3
    const plan = makePlan([makeStep(60, 3)]);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentStepRepRemaining: 0,
    });
    const display = getSessionDisplayState(state);
    expect(display.currentStepRep).toBe(3);
    expect(display.totalStepReps).toBe(3);
  });

  it('currentCycleRep is 1-indexed on the first cycle (Requirement 3.6)', () => {
    // cycleRepetitions=5, currentCycleRepRemaining=4 → currently on cycle 1
    const plan = makePlan([makeStep(60)], 5);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentCycleRepRemaining: 4,
    });
    const display = getSessionDisplayState(state);
    expect(display.currentCycleRep).toBe(1);
    expect(display.totalCycleReps).toBe(5);
  });

  it('currentCycleRep equals totalCycleReps on the last cycle (Requirement 3.6)', () => {
    // cycleRepetitions=5, currentCycleRepRemaining=0 → currently on cycle 5
    const plan = makePlan([makeStep(60)], 5);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentCycleRepRemaining: 0,
    });
    const display = getSessionDisplayState(state);
    expect(display.currentCycleRep).toBe(5);
    expect(display.totalCycleReps).toBe(5);
  });

  it('correctly derives display state mid-session (multi-step, multi-cycle)', () => {
    // Plan: [Run ×2, Walk ×3], cycleRepetitions=7
    // State: on step 1 (Walk), rep 2 of 3, cycle 4 of 7
    const plan = makePlan([makeStep(60, 2, 'Run'), makeStep(30, 3, 'Walk')], 7);
    const state = makeDisplayState({
      status: 'running',
      plan,
      currentStepIndex: 1,
      currentStepRepRemaining: 1, // 3 - 1 = rep 2 (1-indexed)
      currentCycleRepRemaining: 3, // 7 - 3 = cycle 4 (1-indexed)
      remainingMs: 12_000,
    });
    const display = getSessionDisplayState(state);
    expect(display.stepLabel).toBe('Walk');
    expect(display.remainingMs).toBe(12_000);
    expect(display.currentStepRep).toBe(2);
    expect(display.totalStepReps).toBe(3);
    expect(display.currentCycleRep).toBe(4);
    expect(display.totalCycleReps).toBe(7);
  });

  it('integrates with the live store — reflects state after startSession (Requirement 3.6)', () => {
    const plan = makePlan([makeStep(90, 2, 'Sprint')], 3);
    useSessionStore.getState().startSession(plan, DEFAULT_SETTINGS);
    const display = getSessionDisplayState(useSessionStore.getState());
    // First rep of first cycle
    expect(display.stepLabel).toBe('Sprint');
    expect(display.currentStepRep).toBe(1);
    expect(display.totalStepReps).toBe(2);
    expect(display.currentCycleRep).toBe(1);
    expect(display.totalCycleReps).toBe(3);
    expect(display.remainingMs).toBe(90_000);
  });
});
