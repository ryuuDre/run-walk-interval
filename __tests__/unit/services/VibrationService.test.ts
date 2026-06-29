/**
 * Unit tests for VibrationService.
 *
 * `Vibration` from react-native and `useSettingsStore` are both mocked so the
 * tests run in a pure JS environment without native modules.
 *
 * Requirements covered: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7
 */

import { Vibration } from 'react-native';
import { vibrationService, shouldEmitCountdown } from '../../../src/services/VibrationService';
import { VIBRATION_MS } from '../../../src/constants/vibration';
import type { IntervalStep } from '../../../src/models/types';

// ---------------------------------------------------------------------------
// Mock react-native Vibration
// ---------------------------------------------------------------------------

jest.mock('react-native', () => ({
  Vibration: {
    vibrate: jest.fn(),
  },
}));

const mockVibrate = Vibration.vibrate as jest.MockedFunction<typeof Vibration.vibrate>;

// ---------------------------------------------------------------------------
// Mock useSettingsStore
// ---------------------------------------------------------------------------

// We store the mocked state here so individual tests can flip vibrationEnabled.
const mockSettingsState = { vibrationEnabled: true };

jest.mock('../../../src/stores/useSettingsStore', () => ({
  useSettingsStore: {
    getState: jest.fn(() => mockSettingsState),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

beforeEach(() => {
  mockVibrate.mockClear();
  mockSettingsState.vibrationEnabled = true; // reset to enabled before each test
});

// ---------------------------------------------------------------------------
// isSupported()
// ---------------------------------------------------------------------------

describe('VibrationService.isSupported', () => {
  it('returns true when Vibration.vibrate is a function', () => {
    expect(vibrationService.isSupported()).toBe(true);
  });

  it('returns false when Vibration.vibrate is not a function', () => {
    const original = Vibration.vibrate;
    // @ts-expect-error – deliberately breaking the type for this test
    Vibration.vibrate = undefined;
    expect(vibrationService.isSupported()).toBe(false);
    Vibration.vibrate = original;
  });
});

// ---------------------------------------------------------------------------
// emit() — correct patterns forwarded to Vibration.vibrate
// ---------------------------------------------------------------------------

describe('VibrationService.emit — vibration patterns', () => {
  it('emits a 200 ms pulse for "transition" (Requirement 4.1)', () => {
    vibrationService.emit('transition');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith(VIBRATION_MS.TRANSITION);
  });

  it('emits the SESSION_END multi-pulse pattern for "sessionEnd" (Requirement 4.2)', () => {
    vibrationService.emit('sessionEnd');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith([...VIBRATION_MS.SESSION_END]);
  });

  it('emits a 100 ms pulse for "pause" (Requirement 4.3)', () => {
    vibrationService.emit('pause');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith(VIBRATION_MS.PAUSE);
  });

  it('emits a 100 ms pulse for "resume" (Requirement 4.4)', () => {
    vibrationService.emit('resume');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith(VIBRATION_MS.RESUME);
  });

  it('emits an 80 ms pulse for "countdown" (Requirement 5.1)', () => {
    vibrationService.emit('countdown');
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith(VIBRATION_MS.COUNTDOWN);
  });
});

// ---------------------------------------------------------------------------
// emit() — duration ordering guarantees (Design Property 10)
// ---------------------------------------------------------------------------

describe('VibrationService — duration ordering', () => {
  it('COUNTDOWN duration is shorter than TRANSITION', () => {
    expect(VIBRATION_MS.COUNTDOWN).toBeLessThan(VIBRATION_MS.TRANSITION);
  });

  it('PAUSE duration is shorter than TRANSITION', () => {
    expect(VIBRATION_MS.PAUSE).toBeLessThan(VIBRATION_MS.TRANSITION);
  });

  it('RESUME duration is shorter than TRANSITION', () => {
    expect(VIBRATION_MS.RESUME).toBeLessThan(VIBRATION_MS.TRANSITION);
  });

  it('COUNTDOWN duration is within the 50–150 ms spec', () => {
    // COUNTDOWN is now a multi-pulse array [wait, vib, wait, vib].
    // Each active pulse must be within 50–150 ms.
    const pattern = VIBRATION_MS.COUNTDOWN as readonly number[];
    const pulses = pattern.filter((_, i) => i % 2 !== 0);
    pulses.forEach(p => {
      expect(p).toBeGreaterThanOrEqual(50);
      expect(p).toBeLessThanOrEqual(150);
    });
  });

  it('SESSION_END total active vibration exceeds TRANSITION (Requirement 4.2)', () => {
    const totalActive = (VIBRATION_MS.SESSION_END as readonly number[])
      .filter((_, i) => i % 2 !== 0)
      .reduce((sum, v) => sum + v, 0);
    expect(totalActive).toBeGreaterThan(VIBRATION_MS.TRANSITION);
  });

  it('SESSION_END has at least two pulses (multi-pulse, Requirement 4.2)', () => {
    // Odd-indexed elements are vibrate durations in the [wait, vib, wait, vib…] pattern.
    const pulses = VIBRATION_MS.SESSION_END.filter((_, i) => i % 2 !== 0);
    expect(pulses.length).toBeGreaterThanOrEqual(2);
  });
});

// ---------------------------------------------------------------------------
// emit() — vibration suppression when disabled (Requirement 4.7)
// ---------------------------------------------------------------------------

describe('VibrationService.emit — suppression when vibration disabled', () => {
  beforeEach(() => {
    mockSettingsState.vibrationEnabled = false;
  });

  const allEvents = ['transition', 'sessionEnd', 'pause', 'resume', 'countdown'] as const;

  it.each(allEvents)(
    'does NOT call Vibration.vibrate for event "%s" when disabled',
    (event) => {
      vibrationService.emit(event);
      expect(mockVibrate).not.toHaveBeenCalled();
    },
  );
});

// ---------------------------------------------------------------------------
// emit() — survives a throwing Vibration.vibrate (defensive)
// ---------------------------------------------------------------------------

describe('VibrationService.emit — error resilience', () => {
  it('does not throw if Vibration.vibrate throws internally', () => {
    mockVibrate.mockImplementationOnce(() => {
      throw new Error('vibrator unavailable');
    });
    expect(() => vibrationService.emit('transition')).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// shouldEmitCountdown() — Requirements 5.1, 5.2, 5.3, 5.4
// ---------------------------------------------------------------------------

/** Helper: build a minimal IntervalStep with a given durationSeconds. */
function makeStep(durationSeconds: number): IntervalStep {
  return {
    id: 'test-id',
    label: 'Run',
    durationSeconds,
    stepRepetitions: 1,
  };
}

describe('shouldEmitCountdown', () => {
  // Requirement 5.3: feature disabled → always false
  describe('when featureEnabled is false', () => {
    it('returns false regardless of step duration vs threshold', () => {
      expect(shouldEmitCountdown(makeStep(10), 3, false)).toBe(false);
      expect(shouldEmitCountdown(makeStep(1), 3, false)).toBe(false);
      expect(shouldEmitCountdown(makeStep(100), 3, false)).toBe(false);
    });
  });

  // Requirement 5.4: step duration ≤ threshold → suppress
  describe('when featureEnabled is true', () => {
    it('returns false when step duration equals the threshold (Requirement 5.4)', () => {
      expect(shouldEmitCountdown(makeStep(3), 3, true)).toBe(false);
    });

    it('returns false when step duration is less than the threshold (Requirement 5.4)', () => {
      expect(shouldEmitCountdown(makeStep(2), 3, true)).toBe(false);
      expect(shouldEmitCountdown(makeStep(1), 3, true)).toBe(false);
    });

    // Requirement 5.1 / 5.2: step duration > threshold → emit
    it('returns true when step duration exceeds the default threshold of 3s (Requirement 5.1)', () => {
      expect(shouldEmitCountdown(makeStep(4), 3, true)).toBe(true);
    });

    it('returns true when step duration exceeds a user-configured threshold (Requirement 5.2)', () => {
      // threshold = 10 (max configurable value)
      expect(shouldEmitCountdown(makeStep(11), 10, true)).toBe(true);
      // threshold = 1 (min configurable value)
      expect(shouldEmitCountdown(makeStep(2), 1, true)).toBe(true);
    });

    it('returns false when step duration equals a user-configured threshold of 10s', () => {
      expect(shouldEmitCountdown(makeStep(10), 10, true)).toBe(false);
    });

    it('returns false when step duration equals a user-configured threshold of 1s', () => {
      expect(shouldEmitCountdown(makeStep(1), 1, true)).toBe(false);
    });

    it('returns true for a long step with any valid threshold (boundary: duration just above threshold)', () => {
      // Any threshold between 1 and 10, step is one second longer
      for (let t = 1; t <= 10; t++) {
        expect(shouldEmitCountdown(makeStep(t + 1), t, true)).toBe(true);
      }
    });

    it('returns false for step duration exactly equal to every valid threshold value', () => {
      for (let t = 1; t <= 10; t++) {
        expect(shouldEmitCountdown(makeStep(t), t, true)).toBe(false);
      }
    });
  });
});
