import React from 'react';
import {
  View,
  Text,
  Switch,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useSettingsStore } from '../stores/useSettingsStore';
import { COUNTDOWN_MIN_S, COUNTDOWN_MAX_S } from '../constants/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Settings'>;

/**
 * Allows the user to configure vibration and countdown alert settings.
 *
 * Each toggle / stepper dispatches directly to the settings store, which
 * optimistically updates state, persists to AsyncStorage, and reverts +
 * surfaces writeError on failure (Requirements 6.1, 6.2, 6.3).
 */
export default function SettingsScreen(_props: Props): React.JSX.Element {
  const vibrationEnabled = useSettingsStore(s => s.vibrationEnabled);
  const countdownAlertEnabled = useSettingsStore(s => s.countdownAlertEnabled);
  const countdownAlertThresholdSeconds = useSettingsStore(
    s => s.countdownAlertThresholdSeconds,
  );
  const writeError = useSettingsStore(s => s.writeError);
  const setVibrationEnabled = useSettingsStore(s => s.setVibrationEnabled);
  const setCountdownAlertEnabled = useSettingsStore(
    s => s.setCountdownAlertEnabled,
  );
  const setCountdownAlertThreshold = useSettingsStore(
    s => s.setCountdownAlertThreshold,
  );

  function decrementThreshold(): void {
    setCountdownAlertThreshold(countdownAlertThresholdSeconds - 1);
  }

  function incrementThreshold(): void {
    setCountdownAlertThreshold(countdownAlertThresholdSeconds + 1);
  }

  const atMin = countdownAlertThresholdSeconds <= COUNTDOWN_MIN_S;
  const atMax = countdownAlertThresholdSeconds >= COUNTDOWN_MAX_S;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* ── Vibration ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Haptic Feedback</Text>

        <View style={styles.row} testID="vibration-row">
          <View style={styles.rowLabel}>
            <Text style={styles.rowTitle}>Vibration</Text>
            <Text style={styles.rowSubtitle}>
              Emit haptic pulses at transitions and alerts
            </Text>
          </View>
          <Switch
            value={vibrationEnabled}
            onValueChange={setVibrationEnabled}
            accessibilityLabel="Vibration enabled"
            testID="vibration-switch"
          />
        </View>

      </View>

      {/* ── Countdown Alert ── */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Countdown Alert</Text>

        <View style={styles.row} testID="countdown-alert-row">
          <View style={styles.rowLabel}>
            <Text style={styles.rowTitle}>Countdown Alert</Text>
            <Text style={styles.rowSubtitle}>
              Brief vibration before each interval ends
            </Text>
          </View>
          <Switch
            value={countdownAlertEnabled}
            onValueChange={setCountdownAlertEnabled}
            accessibilityLabel="Countdown alert enabled"
            testID="countdown-alert-switch"
          />
        </View>

        {/* Threshold stepper — always rendered but visually dimmed when the
            countdown alert is disabled (Requirement 6.1). */}
        <View
          style={[
            styles.row,
            styles.stepperRow,
            !countdownAlertEnabled && styles.rowDisabled,
          ]}
          testID="threshold-row"
        >
          <View style={styles.rowLabel}>
            <Text
              style={[
                styles.rowTitle,
                !countdownAlertEnabled && styles.textDisabled,
              ]}
            >
              Alert Threshold
            </Text>
            <Text
              style={[
                styles.rowSubtitle,
                !countdownAlertEnabled && styles.textDisabled,
              ]}
            >
              Seconds before transition ({COUNTDOWN_MIN_S}–{COUNTDOWN_MAX_S} s)
            </Text>
          </View>

          {/* Stepper: − value + */}
          <View style={styles.stepper} accessibilityRole="adjustable">
            <TouchableOpacity
              style={[styles.stepperButton, atMin && styles.stepperButtonDisabled]}
              onPress={decrementThreshold}
              disabled={!countdownAlertEnabled || atMin}
              accessibilityLabel="Decrease threshold"
              testID="threshold-decrement"
            >
              <Text style={styles.stepperButtonText}>−</Text>
            </TouchableOpacity>

            <Text
              style={[
                styles.stepperValue,
                !countdownAlertEnabled && styles.textDisabled,
              ]}
              accessibilityLabel={`${countdownAlertThresholdSeconds} seconds`}
              testID="threshold-value"
            >
              {countdownAlertThresholdSeconds}
            </Text>

            <TouchableOpacity
              style={[styles.stepperButton, atMax && styles.stepperButtonDisabled]}
              onPress={incrementThreshold}
              disabled={!countdownAlertEnabled || atMax}
              accessibilityLabel="Increase threshold"
              testID="threshold-increment"
            >
              <Text style={styles.stepperButtonText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* ── Write error banner ── */}
      {writeError ? (
        <View style={styles.errorBanner} testID="settings-write-error">
          <Text style={styles.errorText}>{writeError}</Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 32,
    backgroundColor: '#fff',
    flexGrow: 1,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#888',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e0e0e0',
  },
  stepperRow: {
    paddingVertical: 14,
  },
  rowDisabled: {
    opacity: 0.45,
  },
  rowLabel: {
    flex: 1,
    marginRight: 16,
  },
  rowTitle: {
    fontSize: 16,
    color: '#222',
    fontWeight: '500',
  },
  rowSubtitle: {
    fontSize: 13,
    color: '#888',
    marginTop: 2,
  },
  textDisabled: {
    color: '#bbb',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
  },
  stepperButton: {
    width: 36,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#ccc',
    backgroundColor: '#f5f5f5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonDisabled: {
    opacity: 0.3,
  },
  stepperButtonText: {
    fontSize: 20,
    color: '#333',
    lineHeight: 22,
  },
  stepperValue: {
    fontSize: 18,
    fontWeight: '600',
    color: '#222',
    minWidth: 36,
    textAlign: 'center',
  },
  errorBanner: {
    backgroundColor: '#fdecea',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#f5c6c2',
    marginTop: 8,
  },
  errorText: {
    fontSize: 14,
    color: '#c0392b',
    textAlign: 'center',
  },
});
