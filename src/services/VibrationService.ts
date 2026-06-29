/**
 * VibrationService — haptic feedback for session events.
 *
 * Delegates to React Native's `Vibration` API using the duration constants
 * defined in `src/constants/vibration.ts`.
 *
 * Behaviour:
 *  - `emit(event)` fires the pattern for the given event type.
 *  - If `vibrationEnabled` is `false` in the settings store, ALL calls to
 *    `Vibration.vibrate` are suppressed (Requirement 4.7).
 *  - `isSupported()` returns `true` when the device exposes a callable
 *    `Vibration.vibrate` method (Requirement 4.6).
 *  - `shouldEmitCountdown(step, threshold, featureEnabled)` determines
 *    whether the countdown alert vibration should fire for a given step
 *    (Requirements 5.1, 5.2, 5.3, 5.4).
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 5.1, 5.2, 5.3, 5.4
 */

import { Vibration } from 'react-native';
import { VIBRATION_MS } from '../constants/vibration';
import { useSettingsStore } from '../stores/useSettingsStore';
import type { IntervalStep } from '../models/types';

// ─── Public types ─────────────────────────────────────────────────────────────

/**
 * Named vibration events the service can emit.
 *
 * | Event        | Pattern                       | Requirement |
 * |--------------|-------------------------------|-------------|
 * | transition   | 200 ms single pulse           | 4.1         |
 * | sessionEnd   | [0, 400, 100, 400] multi-pulse | 4.2         |
 * | pause        | 100 ms single pulse           | 4.3         |
 * | resume       | 100 ms single pulse           | 4.4         |
 * | countdown    | 80 ms single pulse            | 5.1         |
 */
export type VibrationEvent =
  | 'transition'
  | 'sessionEnd'
  | 'pause'
  | 'resume'
  | 'countdown';

export interface VibrationService {
  /** Fire the vibration pattern for the given session event. */
  emit(event: VibrationEvent): void;
  /**
   * Returns `true` when the device supports haptic feedback, `false`
   * otherwise.  A return value of `false` should trigger the on-screen
   * alert defined in Requirement 4.6.
   */
  isSupported(): boolean;
}

// ─── Pattern map ──────────────────────────────────────────────────────────────

/**
 * Maps each VibrationEvent to the value passed to `Vibration.vibrate`.
 * Using `number` for single-pulse events and `number[]` for multi-pulse.
 */
const EVENT_PATTERNS: Record<VibrationEvent, number | readonly number[]> = {
  transition: VIBRATION_MS.TRANSITION,
  sessionEnd: VIBRATION_MS.SESSION_END,
  pause:      VIBRATION_MS.PAUSE,
  resume:     VIBRATION_MS.RESUME,
  countdown:  VIBRATION_MS.COUNTDOWN,
};

// ─── Implementation ───────────────────────────────────────────────────────────

class VibrationServiceImpl implements VibrationService {
  /**
   * Emit a haptic feedback pulse for the given event.
   *
   * The call is a no-op when the user has disabled vibration in settings
   * (Requirement 4.7).  Vibration works regardless of ringer/sound mute
   * state because React Native's `Vibration` API bypasses the audio stream
   * (Requirement 4.5).
   */
  emit(event: VibrationEvent): void {
    // Requirement 4.7: respect the user's vibration preference.
    const { vibrationEnabled } = useSettingsStore.getState();
    if (!vibrationEnabled) {
      return;
    }

    const pattern = EVENT_PATTERNS[event];
    try {
      Vibration.vibrate(Array.isArray(pattern) ? [...pattern] : pattern as number);
    } catch {
      // If the device throws (unsupported hardware), swallow the error.
      // The caller should check isSupported() before starting a session.
    }
  }

  /**
   * Returns `true` when `Vibration.vibrate` is a callable function.
   *
   * On Android, the vibrator service is always present in a physical device,
   * but may be absent in emulators or unusual environments.  Checking
   * `typeof Vibration.vibrate === 'function'` is the most reliable static
   * indicator available without making an actual native call.
   *
   * Requirement 4.6
   */
  isSupported(): boolean {
    return typeof Vibration.vibrate === 'function';
  }
}

/** Singleton instance — import this throughout the app. */
export const vibrationService: VibrationService = new VibrationServiceImpl();

// ─── Countdown alert suppression helper ───────────────────────────────────────

/**
 * Determines whether the countdown alert vibration should be emitted for a
 * given interval step.
 *
 * Returns `true` iff ALL of the following hold:
 *  1. `featureEnabled` is `true` — the user has not disabled countdown alerts
 *     in settings (Requirement 5.3).
 *  2. `step.durationSeconds > threshold` — the step is long enough that a
 *     countdown warning makes sense; if the step's total duration is at or
 *     below the threshold the alert is suppressed (Requirement 5.4).
 *
 * The caller is responsible for passing the current threshold value from
 * `AppSettings.countdownAlertThresholdSeconds` (1–10 s, default 3 s), which
 * satisfies Requirements 5.1 and 5.2.
 *
 * @param step           - The interval step about to be started.
 * @param threshold      - Countdown alert threshold in seconds (1–10).
 * @param featureEnabled - Whether the countdown alert feature is enabled.
 *
 * Requirements: 5.1, 5.2, 5.3, 5.4
 */
export function shouldEmitCountdown(
  step: IntervalStep,
  threshold: number,
  featureEnabled: boolean,
): boolean {
  if (!featureEnabled) {
    return false; // Requirement 5.3: suppressed when feature is disabled
  }
  return step.durationSeconds > threshold; // Requirement 5.4: suppress when step ≤ threshold
}
