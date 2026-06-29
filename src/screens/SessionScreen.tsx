/**
 * SessionScreen — active interval timer session display.
 *
 * Responsibilities:
 *  - Look up the plan by planId and start the session on mount.
 *  - Display step label, remaining time (MM:SS), step rep progress, and cycle
 *    progress from getSessionDisplayState().
 *  - Pause/resume and stop controls in fixed positions.
 *  - KeepAwake: activate while running, deactivate while paused, deactivate on
 *    unmount.
 *  - Show VibrationUnavailableAlert before the first step if vibration is not
 *    supported by the device.
 *  - Navigate to SessionSummaryScreen when status transitions to 'ended'.
 *
 * Requirements: 3.1, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 4.6
 */

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  StyleSheet,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { activateKeepAwake, deactivateKeepAwake } from '@sayem314/react-native-keep-awake';

import type { RootStackParamList } from '../navigation/AppNavigator';
import { usePlanStore } from '../stores/usePlanStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useSessionStore, getSessionDisplayState } from '../stores/useSessionStore';
import { vibrationService } from '../services/VibrationService';
import VibrationUnavailableAlert from '../components/VibrationUnavailableAlert';

// ─── Types ────────────────────────────────────────────────────────────────────

type Props = NativeStackScreenProps<RootStackParamList, 'Session'>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Format a millisecond value as "MM:SS" (e.g. 105 000 ms → "01:45").
 * Clamps to 00:00 for negative values.
 *
 * Requirement 3.6
 */
function formatMMSS(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function SessionScreen({ route, navigation }: Props): React.JSX.Element {
  const { planId } = route.params;

  // ── Store references ─────────────────────────────────────────────────────

  const plan                           = usePlanStore(state => state.plans.find(p => p.id === planId));
  const vibrationEnabled               = useSettingsStore(state => state.vibrationEnabled);
  const countdownAlertEnabled          = useSettingsStore(state => state.countdownAlertEnabled);
  const countdownAlertThresholdSeconds = useSettingsStore(state => state.countdownAlertThresholdSeconds);
  // Stable object rebuilt only when individual primitives change.
  const settings = useMemo(
    () => ({ vibrationEnabled, countdownAlertEnabled, countdownAlertThresholdSeconds }),
    [vibrationEnabled, countdownAlertEnabled, countdownAlertThresholdSeconds],
  );

  // Subscribe to individual primitives — never subscribe to the whole store
  // or return a new object from a selector, as that causes infinite re-renders
  // with useSyncExternalStore (React 19 / Zustand 5).
  const sessionStatus            = useSessionStore(state => state.status);
  const sessionPlan              = useSessionStore(state => state.plan);
  const currentStepIndex         = useSessionStore(state => state.currentStepIndex);
  const currentStepRepRemaining  = useSessionStore(state => state.currentStepRepRemaining);
  const currentCycleRepRemaining = useSessionStore(state => state.currentCycleRepRemaining);
  const remainingMs              = useSessionStore(state => state.remainingMs);
  const elapsedTotalMs           = useSessionStore(state => state.elapsedTotalMs);
  const snapshotSettings         = useSessionStore(state => state.snapshotSettings);
  const startSession             = useSessionStore(state => state.startSession);
  const pause                    = useSessionStore(state => state.pause);
  const resume                   = useSessionStore(state => state.resume);
  const stop                     = useSessionStore(state => state.stop);

  // Reconstruct the state shape that getSessionDisplayState() expects.
  const sessionState: import('../stores/useSessionStore').SessionStoreState = {
    status: sessionStatus,
    plan: sessionPlan,
    currentStepIndex,
    currentStepRepRemaining,
    currentCycleRepRemaining,
    remainingMs,
    elapsedTotalMs,
    snapshotSettings,
  };

  // ── Local state ──────────────────────────────────────────────────────────

  /**
   * Controls the VibrationUnavailableAlert. Set to true once on mount when
   * vibration is not supported; dismissed by the user tapping OK.
   * Requirement 4.6
   */
  const [showVibrationAlert, setShowVibrationAlert] = useState(false);

  /**
   * Guard so we only call startSession once even if the component re-renders
   * before the store status transitions away from 'idle'.
   */
  const sessionStarted = useRef(false);

  // ── Mount: start session + check vibration support ───────────────────────

  useEffect(() => {
    if (plan && !sessionStarted.current) {
      sessionStarted.current = true;

      // Show vibration unavailable alert before the first step (Req 4.6).
      if (!vibrationService.isSupported()) {
        setShowVibrationAlert(true);
      }

      startSession(plan, settings);
    }

    // Cleanup: stop the session and deactivate keep-awake on unmount.
    return () => {
      stop();
      deactivateKeepAwake();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Keep-awake management (Req 3.7, 3.8) ────────────────────────────────

  useEffect(() => {
    if (sessionStatus === 'running') {
      // Running: keep screen on (Requirement 3.7).
      activateKeepAwake();
    } else {
      // Paused, ended, or idle: allow screen to turn off (Requirement 3.8).
      deactivateKeepAwake();
    }
  }, [sessionStatus]);

  // ── Navigate to summary when session ends (Req 3.5) ─────────────────────

  useEffect(() => {
    if (sessionStatus === 'ended') {
      // Clean up store state, then navigate.
      stop();
      navigation.replace('SessionSummary', { elapsedMs: elapsedTotalMs });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionStatus]);

  // ── Handlers ─────────────────────────────────────────────────────────────

  const handlePauseResume = useCallback(() => {
    if (sessionStatus === 'running') {
      pause();
    } else if (sessionStatus === 'paused') {
      resume();
    }
  }, [sessionStatus, pause, resume]);

  const handleStop = useCallback(() => {
    Alert.alert(
      'Stop Session',
      'Are you sure you want to stop and discard this session?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Stop',
          style: 'destructive',
          onPress: () => {
            stop();
            navigation.navigate('PlanList');
          },
        },
      ],
      { cancelable: true },
    );
  }, [stop, navigation]);

  const handleVibrationAlertDismiss = useCallback(() => {
    setShowVibrationAlert(false);
  }, []);

  // ── Derived display state (Req 3.6) ──────────────────────────────────────

  const display = getSessionDisplayState(sessionState);
  const isPaused = sessionStatus === 'paused';
  const isActive = sessionStatus === 'running' || isPaused;

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <View style={styles.container}>
      {/* Vibration unavailable alert (Req 4.6) */}
      <VibrationUnavailableAlert
        visible={showVibrationAlert}
        onDismiss={handleVibrationAlertDismiss}
      />

      {/* Step label — large display text */}
      <Text
        style={styles.stepLabel}
        testID="session-step-label"
        accessibilityRole="header"
      >
        {display.stepLabel}
      </Text>

      {/* Remaining time in MM:SS (Req 3.6) */}
      <Text
        style={styles.timer}
        testID="session-timer"
        accessibilityLabel={`Time remaining: ${formatMMSS(display.remainingMs)}`}
      >
        {formatMMSS(display.remainingMs)}
      </Text>

      {/* Progress indicators (Req 3.6) */}
      {isActive && (
        <View style={styles.progressContainer}>
          <Text
            style={styles.progressText}
            testID="session-step-progress"
            accessibilityLabel={`Step ${display.currentStepRep} of ${display.totalStepReps}`}
          >
            {`Step ${display.currentStepRep}/${display.totalStepReps}`}
          </Text>
          <Text
            style={styles.progressText}
            testID="session-cycle-progress"
            accessibilityLabel={`Cycle ${display.currentCycleRep} of ${display.totalCycleReps}`}
          >
            {`Cycle ${display.currentCycleRep}/${display.totalCycleReps}`}
          </Text>
        </View>
      )}

      {/* Fixed-position controls (Req 3.9, 3.10, 3.11) */}
      <View style={styles.controls}>
        {/* Pause / Resume button */}
        {isActive && (
          <TouchableOpacity
            style={[styles.controlButton, styles.pauseButton]}
            onPress={handlePauseResume}
            accessibilityRole="button"
            accessibilityLabel={isPaused ? 'Resume session' : 'Pause session'}
            testID="session-pause-resume-button"
          >
            <Text style={styles.controlButtonText}>
              {isPaused ? 'Resume' : 'Pause'}
            </Text>
          </TouchableOpacity>
        )}

        {/* Stop button */}
        <TouchableOpacity
          style={[styles.controlButton, styles.stopButton]}
          onPress={handleStop}
          accessibilityRole="button"
          accessibilityLabel="Stop session"
          testID="session-stop-button"
        >
          <Text style={styles.controlButtonText}>Stop</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },

  // Step label — prominent, readable at a glance
  stepLabel: {
    fontSize: 40,
    fontWeight: '700',
    color: '#222',
    textAlign: 'center',
    marginBottom: 16,
    letterSpacing: 1,
  },

  // Countdown timer — extra-large for at-a-glance reading
  timer: {
    fontSize: 72,
    fontWeight: '800',
    color: '#1a1a2e',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    marginBottom: 24,
  },

  // Progress row
  progressContainer: {
    flexDirection: 'row',
    gap: 24,
    marginBottom: 48,
  },
  progressText: {
    fontSize: 18,
    color: '#555',
    fontWeight: '500',
  },

  // Controls — fixed to bottom of layout flow but inside the centred column
  controls: {
    position: 'absolute',
    bottom: 48,
    left: 24,
    right: 24,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
  },
  controlButton: {
    flex: 1,
    maxWidth: 160,
    paddingVertical: 16,
    borderRadius: 10,
    alignItems: 'center',
    elevation: 3,
  },
  pauseButton: {
    backgroundColor: '#3498db',
  },
  stopButton: {
    backgroundColor: '#e74c3c',
  },
  controlButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
});
