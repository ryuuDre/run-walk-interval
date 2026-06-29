/**
 * useSettingsStore — Zustand store for user-configurable app settings.
 *
 * Write pattern (Requirements 6.2, 6.3):
 *   1. Optimistically update in-memory state.
 *   2. Atomically persist the full settings object to AsyncStorage.
 *   3. On failure: revert to the previous values and surface writeError.
 *
 * Requirements: 6.1, 6.2, 6.3
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { AppSettings } from '../models/types';
import { COUNTDOWN_MIN_S, COUNTDOWN_MAX_S } from '../constants/validation';

/** Storage key for the settings object (Requirement 6.2). */
export const SETTINGS_STORAGE_KEY = '@rwit/settings';

// ─── Default values ───────────────────────────────────────────────────────────

/** Default settings applied on first launch (Requirement 6.1). */
const DEFAULT_SETTINGS: AppSettings = {
  vibrationEnabled: true,
  countdownAlertEnabled: true,
  countdownAlertThresholdSeconds: 3,
};

// ─── State shape ─────────────────────────────────────────────────────────────

interface SettingsStoreState extends AppSettings {
  /** Non-null when the most recent storage write failed (Requirement 6.3). */
  writeError: string | null;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

interface SettingsStoreActions {
  /** Load settings from AsyncStorage on app launch. Falls back to defaults on failure. */
  hydrate(): Promise<void>;
  /**
   * Enable or disable vibration.
   * Optimistically updates state, persists, reverts + sets writeError on failure.
   */
  setVibrationEnabled(value: boolean): Promise<void>;

  /**
   * Enable or disable the countdown alert.
   * Same optimistic-write / rollback pattern.
   */
  setCountdownAlertEnabled(value: boolean): Promise<void>;

  /**
   * Set the countdown alert threshold (1–10 seconds).
   * Values outside the valid range are silently clamped before writing.
   * Same optimistic-write / rollback pattern.
   */
  setCountdownAlertThreshold(seconds: number): Promise<void>;
}

// ─── Combined store type ──────────────────────────────────────────────────────

export type SettingsStore = SettingsStoreState & SettingsStoreActions;

// ─── Atomic write helper ──────────────────────────────────────────────────────

/**
 * Serialise the full settings object and write it in one AsyncStorage call.
 * Returns `true` on success, `false` on failure.
 * The caller is responsible for rollback on `false`.
 */
async function atomicWrite(settings: AppSettings): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}

/** Extract the plain `AppSettings` fields from the full store state. */
function settingsSnapshot(state: SettingsStoreState): AppSettings {
  return {
    vibrationEnabled: state.vibrationEnabled,
    countdownAlertEnabled: state.countdownAlertEnabled,
    countdownAlertThresholdSeconds: state.countdownAlertThresholdSeconds,
  };
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  // ── Initial state ──────────────────────────────────────────────────────────
  ...DEFAULT_SETTINGS,
  writeError: null,

  // ── hydrate ────────────────────────────────────────────────────────────────
  async hydrate(): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        const saved: Partial<AppSettings> = JSON.parse(raw);
        set({
          vibrationEnabled: saved.vibrationEnabled ?? DEFAULT_SETTINGS.vibrationEnabled,
          countdownAlertEnabled: saved.countdownAlertEnabled ?? DEFAULT_SETTINGS.countdownAlertEnabled,
          countdownAlertThresholdSeconds: saved.countdownAlertThresholdSeconds ?? DEFAULT_SETTINGS.countdownAlertThresholdSeconds,
        });
      }
    } catch {
      // Fall back to defaults silently — not a critical failure.
    }
  },

  // ── setVibrationEnabled ────────────────────────────────────────────────────
  async setVibrationEnabled(value: boolean): Promise<void> {
    const previous = settingsSnapshot(get());

    // 1. Optimistic update.
    set({ vibrationEnabled: value, writeError: null });

    // 2. Persist atomically.
    const ok = await atomicWrite(settingsSnapshot(get()));

    if (!ok) {
      // 3. Revert and surface error (Requirement 6.3).
      set({
        vibrationEnabled: previous.vibrationEnabled,
        writeError: 'Failed to save settings. Please try again.',
      });
    }
  },

  // ── setCountdownAlertEnabled ───────────────────────────────────────────────
  async setCountdownAlertEnabled(value: boolean): Promise<void> {
    const previous = settingsSnapshot(get());

    set({ countdownAlertEnabled: value, writeError: null });

    const ok = await atomicWrite(settingsSnapshot(get()));

    if (!ok) {
      set({
        countdownAlertEnabled: previous.countdownAlertEnabled,
        writeError: 'Failed to save settings. Please try again.',
      });
    }
  },

  // ── setCountdownAlertThreshold ─────────────────────────────────────────────
  async setCountdownAlertThreshold(seconds: number): Promise<void> {
    const previous = settingsSnapshot(get());

    // Clamp to valid range (Requirement 6.1: 1–10).
    const clamped = Math.min(
      COUNTDOWN_MAX_S,
      Math.max(COUNTDOWN_MIN_S, Math.round(seconds)),
    );

    set({ countdownAlertThresholdSeconds: clamped, writeError: null });

    const ok = await atomicWrite(settingsSnapshot(get()));

    if (!ok) {
      set({
        countdownAlertThresholdSeconds: previous.countdownAlertThresholdSeconds,
        writeError: 'Failed to save settings. Please try again.',
      });
    }
  },
}));
