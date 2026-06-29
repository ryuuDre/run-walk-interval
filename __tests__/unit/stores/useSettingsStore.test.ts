/**
 * Unit tests for useSettingsStore (task 6.1).
 *
 * AsyncStorage is mocked with an in-memory map so tests run without a
 * React Native environment while still exercising real store logic.
 *
 * Requirements tested: 6.1, 6.2, 6.3
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  useSettingsStore,
  SETTINGS_STORAGE_KEY,
} from '../../../src/stores/useSettingsStore';

// ─── AsyncStorage mock ────────────────────────────────────────────────────────

jest.mock('@react-native-async-storage/async-storage', () => {
  const store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
    },
  };
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mockSetItem = AsyncStorage.setItem as jest.Mock;

/** Reset the Zustand store to default state between tests. */
function resetStore() {
  useSettingsStore.setState({
    vibrationEnabled: true,
    countdownAlertEnabled: true,
    countdownAlertThresholdSeconds: 3,
    writeError: null,
  });
}

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  resetStore();
  jest.clearAllMocks();
  // Default: setItem succeeds
  mockSetItem.mockResolvedValue(undefined);
});

// ─── Default state (Requirement 6.1) ─────────────────────────────────────────

describe('default state', () => {
  it('vibrationEnabled defaults to true', () => {
    expect(useSettingsStore.getState().vibrationEnabled).toBe(true);
  });

  it('countdownAlertEnabled defaults to true', () => {
    expect(useSettingsStore.getState().countdownAlertEnabled).toBe(true);
  });

  it('countdownAlertThresholdSeconds defaults to 3', () => {
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(3);
  });

  it('writeError defaults to null', () => {
    expect(useSettingsStore.getState().writeError).toBeNull();
  });
});

// ─── setVibrationEnabled ──────────────────────────────────────────────────────

describe('setVibrationEnabled', () => {
  it('updates vibrationEnabled to false', async () => {
    await useSettingsStore.getState().setVibrationEnabled(false);
    expect(useSettingsStore.getState().vibrationEnabled).toBe(false);
  });

  it('updates vibrationEnabled back to true', async () => {
    useSettingsStore.setState({ vibrationEnabled: false });
    await useSettingsStore.getState().setVibrationEnabled(true);
    expect(useSettingsStore.getState().vibrationEnabled).toBe(true);
  });

  it('persists the full settings object atomically (Requirement 6.2)', async () => {
    await useSettingsStore.getState().setVibrationEnabled(false);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        vibrationEnabled: false,
        countdownAlertEnabled: true,
        countdownAlertThresholdSeconds: 3,
      }),
    );
  });

  it('clears writeError on success', async () => {
    useSettingsStore.setState({ writeError: 'previous error' });
    await useSettingsStore.getState().setVibrationEnabled(false);
    expect(useSettingsStore.getState().writeError).toBeNull();
  });

  it('reverts to previous value on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setVibrationEnabled(false);

    // Must revert to true (the default)
    expect(useSettingsStore.getState().vibrationEnabled).toBe(true);
  });

  it('sets writeError on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setVibrationEnabled(false);

    expect(useSettingsStore.getState().writeError).toBeTruthy();
  });

  it('does not call setItem more than once per change', async () => {
    await useSettingsStore.getState().setVibrationEnabled(false);
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });
});

// ─── setCountdownAlertEnabled ─────────────────────────────────────────────────

describe('setCountdownAlertEnabled', () => {
  it('updates countdownAlertEnabled to false', async () => {
    await useSettingsStore.getState().setCountdownAlertEnabled(false);
    expect(useSettingsStore.getState().countdownAlertEnabled).toBe(false);
  });

  it('updates countdownAlertEnabled back to true', async () => {
    useSettingsStore.setState({ countdownAlertEnabled: false });
    await useSettingsStore.getState().setCountdownAlertEnabled(true);
    expect(useSettingsStore.getState().countdownAlertEnabled).toBe(true);
  });

  it('persists the full settings object atomically (Requirement 6.2)', async () => {
    await useSettingsStore.getState().setCountdownAlertEnabled(false);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        vibrationEnabled: true,
        countdownAlertEnabled: false,
        countdownAlertThresholdSeconds: 3,
      }),
    );
  });

  it('clears writeError on success', async () => {
    useSettingsStore.setState({ writeError: 'old error' });
    await useSettingsStore.getState().setCountdownAlertEnabled(false);
    expect(useSettingsStore.getState().writeError).toBeNull();
  });

  it('reverts to previous value on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setCountdownAlertEnabled(false);

    expect(useSettingsStore.getState().countdownAlertEnabled).toBe(true); // reverted
  });

  it('sets writeError on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setCountdownAlertEnabled(false);

    expect(useSettingsStore.getState().writeError).toBeTruthy();
  });
});

// ─── setCountdownAlertThreshold ───────────────────────────────────────────────

describe('setCountdownAlertThreshold', () => {
  it('sets a valid threshold in the 1–10 range', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(7);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(7);
  });

  it('accepts boundary value 1', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(1);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(1);
  });

  it('accepts boundary value 10', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(10);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(10);
  });

  it('clamps values below 1 to 1 (Requirement 6.1)', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(0);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(1);
  });

  it('clamps values above 10 to 10 (Requirement 6.1)', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(15);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(10);
  });

  it('rounds fractional values to nearest integer', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(4.7);
    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(5);
  });

  it('persists the full settings object atomically (Requirement 6.2)', async () => {
    await useSettingsStore.getState().setCountdownAlertThreshold(5);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        vibrationEnabled: true,
        countdownAlertEnabled: true,
        countdownAlertThresholdSeconds: 5,
      }),
    );
  });

  it('clears writeError on success', async () => {
    useSettingsStore.setState({ writeError: 'old error' });
    await useSettingsStore.getState().setCountdownAlertThreshold(5);
    expect(useSettingsStore.getState().writeError).toBeNull();
  });

  it('reverts to previous threshold on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setCountdownAlertThreshold(8);

    expect(useSettingsStore.getState().countdownAlertThresholdSeconds).toBe(3); // reverted to default
  });

  it('sets writeError on storage failure (Requirement 6.3)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await useSettingsStore.getState().setCountdownAlertThreshold(8);

    expect(useSettingsStore.getState().writeError).toBeTruthy();
  });
});

// ─── Cross-field atomicity ────────────────────────────────────────────────────

describe('atomic write includes all settings fields', () => {
  it('write after threshold change includes current vibration and alert state', async () => {
    useSettingsStore.setState({ vibrationEnabled: false, countdownAlertEnabled: false });
    await useSettingsStore.getState().setCountdownAlertThreshold(6);

    expect(mockSetItem).toHaveBeenCalledWith(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        vibrationEnabled: false,
        countdownAlertEnabled: false,
        countdownAlertThresholdSeconds: 6,
      }),
    );
  });

  it('write after vibration change includes current threshold', async () => {
    useSettingsStore.setState({ countdownAlertThresholdSeconds: 7 });
    await useSettingsStore.getState().setVibrationEnabled(false);

    expect(mockSetItem).toHaveBeenCalledWith(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        vibrationEnabled: false,
        countdownAlertEnabled: true,
        countdownAlertThresholdSeconds: 7,
      }),
    );
  });
});

// ─── Storage key ──────────────────────────────────────────────────────────────

describe('SETTINGS_STORAGE_KEY', () => {
  it('equals @rwit/settings', () => {
    expect(SETTINGS_STORAGE_KEY).toBe('@rwit/settings');
  });
});
