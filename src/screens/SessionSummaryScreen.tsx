import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

/**
 * Displayed after a session completes (Requirement 3.5).
 * Shows the total elapsed time and provides a button to return to the plan list.
 */
export default function SessionSummaryScreen({
  route,
  navigation,
}: Props): React.JSX.Element {
  const { elapsedMs } = route.params;
  const totalSeconds = Math.round(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const formatted = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  function handleDone(): void {
    // Navigate to PlanList rather than goBack — we don't want to return to the
    // active session screen (Requirement 3.5).
    navigation.navigate('PlanList');
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading} accessibilityRole="header">
        Session Complete
      </Text>

      <Text style={styles.label}>Total Time</Text>
      <Text
        style={styles.elapsed}
        accessibilityLabel={`Total time ${minutes} minutes ${seconds} seconds`}
        testID="elapsed-time"
      >
        {formatted}
      </Text>

      <TouchableOpacity
        style={styles.button}
        onPress={handleDone}
        accessibilityRole="button"
        accessibilityLabel="Back to Plans"
        testID="back-to-plans-button"
      >
        <Text style={styles.buttonText}>Back to Plans</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  heading: {
    fontSize: 28,
    fontWeight: '700',
    color: '#222',
    marginBottom: 32,
    textAlign: 'center',
  },
  label: {
    fontSize: 16,
    color: '#666',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  elapsed: {
    fontSize: 64,
    fontWeight: '700',
    color: '#2ecc71',
    fontVariant: ['tabular-nums'],
    marginBottom: 48,
  },
  button: {
    backgroundColor: '#3498db',
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 8,
  },
  buttonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
});
