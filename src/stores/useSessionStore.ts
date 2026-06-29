/**
 * useSessionStore — in-memory Zustand store for the active session state machine.
 *
 * This store is NOT persisted. It holds transient session state only, and all
 * counters are reset when a new session starts or when the session ends.
 *
 * State machine transitions:
 *   idle  ──startSession()──►  running
 *   running  ──pause()──►  paused
 *   paused  ──resume()──►  running
 *   running  ──stop()──►  idle
 *   paused  ──stop()──►  idle
 *   running  ──endSession()──►  ended
 *
 * Requirements: 3.1–3.11, 4.1–4.4, 5.1–5.4, 6.4, 6.5
 */

import { create } from 'zustand';
import { createTimerEngine, TimerEngine } from '../services/TimerEngine';
import { vibrationService, shouldEmitCountdown } from '../services/VibrationService';
import { AppSettings, WorkoutPlan, IntervalStep, SessionDisplayState } from '../models/types';

// ─── Default / empty settings snapshot ───────────────────────────────────────

const DEFAULT_SETTINGS: AppSettings = {
  vibrationEnabled: true,
  countdownAlertEnabled: true,
  countdownAlertThresholdSeconds: 3,
};

// ─── State shape ─────────────────────────────────────────────────────────────

export interface SessionStoreState {
  status: 'idle' | 'running' | 'paused' | 'ended';
  plan: WorkoutPlan | null;
  currentStepIndex: number;
  currentStepRepRemaining: number;
  currentCycleRepRemaining: number;
  remainingMs: number;
  elapsedTotalMs: number;
  /** Settings captured at the moment startSession() was called (Requirement 6.4). */
  snapshotSettings: AppSettings;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

export interface SessionStoreActions {
  startSession(plan: WorkoutPlan, settings: AppSettings): void;
  pause(): void;
  resume(): void;
  stop(): void;
  /** Called by TimerEngine.onComplete when the current step's timer expires. */
  advanceStep(): void;
  /** Called by TimerEngine.onTick on every tick. */
  setRemainingMs(ms: number): void;
}

export type SessionStore = SessionStoreState & SessionStoreActions;

// ─── Module-level mutable engine reference ────────────────────────────────────
// Kept outside the store state to avoid Zustand trying to serialise it.

let _engine: TimerEngine | null = null;

/**
 * Per-step flag: tracks whether the countdown alert has already been emitted
 * for the current step to prevent double-firing (Requirement 5.1 / 5.2).
 */
let _countdownEmittedForCurrentStep = false;

/**
 * Wall-clock timestamp of the previous onTick call, used to accumulate
 * elapsedTotalMs incrementally.
 */
let _lastTickTimestamp: number | null = null;

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Stop and discard the current engine (if any).
 */
function destroyEngine(): void {
  if (_engine !== null) {
    _engine.stop();
    _engine = null;
  }
}

/**
 * Reset per-step tracking flags when starting a new step.
 */
function resetStepTracking(): void {
  _countdownEmittedForCurrentStep = false;
  _lastTickTimestamp = Date.now();
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useSessionStore = create<SessionStore>((set, get) => {
  // ── Private: start the timer for the given step ─────────────────────────

  function startTimerForStep(step: IntervalStep): void {
    // Destroy any existing engine before creating a new one.
    destroyEngine();
    resetStepTracking();

    _engine = createTimerEngine({
      durationMs: step.durationSeconds * 1000,
      onTick: (remainingMs: number) => {
        get().setRemainingMs(remainingMs);
      },
      onComplete: () => {
        get().advanceStep();
      },
    });

    _engine.start();
  }

  // ── Private: end the session ─────────────────────────────────────────────

  function endSession(): void {
    destroyEngine();
    vibrationService.emit('sessionEnd');
    set({ status: 'ended' });
  }

  // ── Store definition ─────────────────────────────────────────────────────

  return {
    // Initial state
    status: 'idle',
    plan: null,
    currentStepIndex: 0,
    currentStepRepRemaining: 0,
    currentCycleRepRemaining: 0,
    remainingMs: 0,
    elapsedTotalMs: 0,
    snapshotSettings: { ...DEFAULT_SETTINGS },

    // ── startSession ────────────────────────────────────────────────────────
    startSession(plan: WorkoutPlan, settings: AppSettings): void {
      destroyEngine();

      const firstStep = plan.steps[0];
      const initialStepRepRemaining = firstStep.stepRepetitions - 1;
      const initialCycleRepRemaining = plan.cycleRepetitions - 1;

      set({
        status: 'running',
        plan,
        currentStepIndex: 0,
        currentStepRepRemaining: initialStepRepRemaining,
        currentCycleRepRemaining: initialCycleRepRemaining,
        remainingMs: firstStep.durationSeconds * 1000,
        elapsedTotalMs: 0,
        // Snapshot settings at session start (Requirement 6.4).
        snapshotSettings: { ...settings },
      });

      startTimerForStep(firstStep);
    },

    // ── pause ───────────────────────────────────────────────────────────────
    pause(): void {
      const { status } = get();
      if (status !== 'running') {
        return;
      }
      if (_engine !== null) {
        _engine.pause();
      }
      // Freeze the last-tick timestamp so elapsed does not drift while paused.
      _lastTickTimestamp = null;
      set({ status: 'paused' });
      vibrationService.emit('pause');
    },

    // ── resume ──────────────────────────────────────────────────────────────
    resume(): void {
      const { status } = get();
      if (status !== 'paused') {
        return;
      }
      if (_engine !== null) {
        _engine.resume();
      }
      // Reset the tick timestamp so elapsed tracking resumes cleanly.
      _lastTickTimestamp = Date.now();
      set({ status: 'running' });
      vibrationService.emit('resume');
    },

    // ── stop ────────────────────────────────────────────────────────────────
    stop(): void {
      const { status } = get();
      if (status === 'idle') {
        return;
      }
      destroyEngine();
      _lastTickTimestamp = null;
      set({
        status: 'idle',
        plan: null,
        currentStepIndex: 0,
        currentStepRepRemaining: 0,
        currentCycleRepRemaining: 0,
        remainingMs: 0,
        elapsedTotalMs: 0,
        snapshotSettings: { ...DEFAULT_SETTINGS },
      });
    },

    // ── advanceStep (Session Advancement Algorithm) ─────────────────────────
    advanceStep(): void {
      const {
        plan,
        currentStepIndex,
        currentStepRepRemaining,
        currentCycleRepRemaining,
      } = get();

      if (plan === null) {
        return;
      }

      if (currentStepRepRemaining > 0) {
        // Same step, repeat remaining — decrement rep counter and restart.
        // NOTE: transition vibration fires even for same-step repeats so the
        // runner is notified of the rep tick (per task specification note).
        set({ currentStepRepRemaining: currentStepRepRemaining - 1 });
        vibrationService.emit('transition');
        startTimerForStep(plan.steps[currentStepIndex]);

      } else if (currentStepIndex < plan.steps.length - 1) {
        // Advance to the next step in the sequence.
        const nextIndex = currentStepIndex + 1;
        const nextStep = plan.steps[nextIndex];
        set({
          currentStepIndex: nextIndex,
          currentStepRepRemaining: nextStep.stepRepetitions - 1,
        });
        vibrationService.emit('transition');
        startTimerForStep(nextStep);

      } else if (currentCycleRepRemaining > 0) {
        // All steps done; cycle back to the first step.
        const firstStep = plan.steps[0];
        set({
          currentCycleRepRemaining: currentCycleRepRemaining - 1,
          currentStepIndex: 0,
          currentStepRepRemaining: firstStep.stepRepetitions - 1,
        });
        vibrationService.emit('transition');
        startTimerForStep(firstStep);

      } else {
        // All steps and all cycles are complete — end the session.
        endSession();
      }
    },

    // ── setRemainingMs ──────────────────────────────────────────────────────
    setRemainingMs(ms: number): void {
      const {
        plan,
        currentStepIndex,
        elapsedTotalMs,
        snapshotSettings,
        status,
      } = get();

      // Only update while the session is active.
      if (status !== 'running') {
        return;
      }

      // ── Accumulate elapsed time ──────────────────────────────────────────
      let newElapsed = elapsedTotalMs;
      const now = Date.now();
      if (_lastTickTimestamp !== null) {
        const delta = now - _lastTickTimestamp;
        if (delta > 0) {
          newElapsed += delta;
        }
      }
      _lastTickTimestamp = now;

      // ── Countdown alert check ────────────────────────────────────────────
      if (plan !== null && !_countdownEmittedForCurrentStep && ms > 0) {
        const currentStep = plan.steps[currentStepIndex];
        const thresholdMs =
          snapshotSettings.countdownAlertThresholdSeconds * 1000;

        if (
          ms <= thresholdMs &&
          shouldEmitCountdown(
            currentStep,
            snapshotSettings.countdownAlertThresholdSeconds,
            snapshotSettings.countdownAlertEnabled,
          )
        ) {
          vibrationService.emit('countdown');
          _countdownEmittedForCurrentStep = true;
        }
      }

      set({ remainingMs: ms, elapsedTotalMs: newElapsed });
    },
  };
});

// ─── Default idle display state ───────────────────────────────────────────────

const IDLE_DISPLAY_STATE: SessionDisplayState = {
  stepLabel: '',
  remainingMs: 0,
  currentStepRep: 0,
  totalStepReps: 0,
  currentCycleRep: 0,
  totalCycleReps: 0,
};

/**
 * Derives the session display state from raw store state.
 *
 * Returns an idle/empty state when no plan is active (status === 'idle').
 * Otherwise derives:
 *   - stepLabel        : label of the current step
 *   - remainingMs      : current countdown value from store
 *   - currentStepRep   : 1-indexed completed rep count for the current step
 *   - totalStepReps    : total repetitions configured for the current step
 *   - currentCycleRep  : 1-indexed completed cycle count
 *   - totalCycleReps   : total cycle repetitions configured for the plan
 *
 * Requirements: 3.6
 */
export function getSessionDisplayState(state: SessionStoreState): SessionDisplayState {
  const {
    plan,
    currentStepIndex,
    currentStepRepRemaining,
    currentCycleRepRemaining,
    remainingMs,
  } = state;

  if (plan === null) {
    return IDLE_DISPLAY_STATE;
  }

  const currentStep = plan.steps[currentStepIndex];

  return {
    stepLabel: currentStep.label,
    remainingMs,
    currentStepRep: currentStep.stepRepetitions - currentStepRepRemaining,
    totalStepReps: currentStep.stepRepetitions,
    currentCycleRep: plan.cycleRepetitions - currentCycleRepRemaining,
    totalCycleReps: plan.cycleRepetitions,
  };
}
