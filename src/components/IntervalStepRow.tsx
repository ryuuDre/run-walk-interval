import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import type { IntervalStep } from '../models/types';

export interface IntervalStepRowErrors {
  label?: string;
  duration?: string;
  stepRepetitions?: string;
}

interface Props {
  step: IntervalStep;
  index: number;
  onUpdate: (updated: IntervalStep) => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  errors?: IntervalStepRowErrors;
}

/**
 * A single editable row representing one IntervalStep in the plan editor.
 *
 * Editable fields:
 *  - label          (1–30 chars)
 *  - duration       minutes (0–99) + seconds (0–59); combined >= 1 s
 *  - stepRepetitions (1–99)
 *
 * Inline validation errors are passed in from the parent and rendered as red
 * text below the relevant field.
 *
 * Requirements: 1.3, 1.4, 1.8
 */
export default function IntervalStepRow({
  step,
  index,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
  errors,
}: Props): React.JSX.Element {
  const minutes = Math.floor(step.durationSeconds / 60);
  const seconds = step.durationSeconds % 60;

  // Local draft strings let the user clear/partially type values without the
  // field snapping back while mid-edit. Committed to the store on blur.
  const [minutesDraft, setMinutesDraft] = useState<string | null>(null);
  const [secondsDraft, setSecondsDraft] = useState<string | null>(null);
  const [repsDraft, setRepsDraft] = useState<string | null>(null);

  function handleLabelChange(text: string): void {
    onUpdate({ ...step, label: text });
  }

  // Minutes: update draft while typing, commit on blur
  function handleMinutesChange(text: string): void {
    setMinutesDraft(text);
  }
  function handleMinutesBlur(): void {
    const parsed = parseInt(minutesDraft ?? '', 10);
    const mins = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(99, parsed));
    setMinutesDraft(null);
    onUpdate({ ...step, durationSeconds: mins * 60 + seconds });
  }

  // Seconds: update draft while typing, commit on blur
  function handleSecondsChange(text: string): void {
    setSecondsDraft(text);
  }
  function handleSecondsBlur(): void {
    const parsed = parseInt(secondsDraft ?? '', 10);
    const secs = Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(59, parsed));
    setSecondsDraft(null);
    onUpdate({ ...step, durationSeconds: minutes * 60 + secs });
  }

  // Repetitions: update draft while typing, commit on blur
  function handleRepetitionsChange(text: string): void {
    setRepsDraft(text);
  }
  function handleRepetitionsBlur(): void {
    const parsed = parseInt(repsDraft ?? '', 10);
    const reps = Number.isNaN(parsed) ? 1 : Math.max(1, Math.min(99, parsed));
    setRepsDraft(null);
    onUpdate({ ...step, stepRepetitions: reps });
  }

  return (
    <View style={styles.container} testID={`step-row-${index}`}>
      {/* Row header: step number + reorder + delete */}
      <View style={styles.header}>
        <Text style={styles.stepNumber}>Step {index + 1}</Text>
        <View style={styles.controls}>
          <TouchableOpacity
            onPress={onMoveUp}
            disabled={!onMoveUp}
            style={[styles.iconButton, !onMoveUp && styles.iconButtonDisabled]}
            accessibilityLabel={`Move step ${index + 1} up`}
            testID={`step-move-up-${index}`}
          >
            <Text style={styles.iconText}>▲</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onMoveDown}
            disabled={!onMoveDown}
            style={[styles.iconButton, !onMoveDown && styles.iconButtonDisabled]}
            accessibilityLabel={`Move step ${index + 1} down`}
            testID={`step-move-down-${index}`}
          >
            <Text style={styles.iconText}>▼</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onDelete}
            style={[styles.iconButton, styles.deleteButton]}
            accessibilityLabel={`Delete step ${index + 1}`}
            testID={`step-delete-${index}`}
          >
            <Text style={[styles.iconText, styles.deleteText]}>✕</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Label field */}
      <View style={styles.field}>
        <Text style={styles.label}>Label</Text>
        <TextInput
          style={[styles.input, errors?.label ? styles.inputError : null]}
          value={step.label}
          onChangeText={handleLabelChange}
          maxLength={30}
          placeholder="e.g. Run"
          accessibilityLabel={`Step ${index + 1} label`}
          testID={`step-label-input-${index}`}
        />
        {errors?.label ? (
          <Text style={styles.errorText} testID={`step-label-error-${index}`}>
            {errors.label}
          </Text>
        ) : null}
      </View>

      {/* Duration field */}
      <View style={styles.field}>
        <Text style={styles.label}>Duration</Text>
        <View style={styles.durationRow}>
          <TextInput
            style={[
              styles.durationInput,
              errors?.duration ? styles.inputError : null,
            ]}
            value={minutesDraft !== null ? minutesDraft : String(minutes)}
            onChangeText={handleMinutesChange}
            onBlur={handleMinutesBlur}
            keyboardType="numeric"
            maxLength={2}
            accessibilityLabel={`Step ${index + 1} minutes`}
            testID={`step-minutes-input-${index}`}
          />
          <Text style={styles.durationSeparator}>m</Text>
          <TextInput
            style={[
              styles.durationInput,
              errors?.duration ? styles.inputError : null,
            ]}
            value={secondsDraft !== null ? secondsDraft : String(seconds)}
            onChangeText={handleSecondsChange}
            onBlur={handleSecondsBlur}
            keyboardType="numeric"
            maxLength={2}
            accessibilityLabel={`Step ${index + 1} seconds`}
            testID={`step-seconds-input-${index}`}
          />
          <Text style={styles.durationSeparator}>s</Text>
        </View>
        {errors?.duration ? (
          <Text style={styles.errorText} testID={`step-duration-error-${index}`}>
            {errors.duration}
          </Text>
        ) : null}
      </View>

      {/* Step repetitions field */}
      <View style={styles.field}>
        <Text style={styles.label}>Repetitions</Text>
        <TextInput
          style={[
            styles.inputSmall,
            errors?.stepRepetitions ? styles.inputError : null,
          ]}
          value={repsDraft !== null ? repsDraft : String(step.stepRepetitions)}
          onChangeText={handleRepetitionsChange}
          onBlur={handleRepetitionsBlur}
          keyboardType="numeric"
          maxLength={2}
          accessibilityLabel={`Step ${index + 1} repetitions`}
          testID={`step-reps-input-${index}`}
        />
        {errors?.stepRepetitions ? (
          <Text style={styles.errorText} testID={`step-reps-error-${index}`}>
            {errors.stepRepetitions}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    padding: 12,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  stepNumber: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  controls: {
    flexDirection: 'row',
    gap: 4,
  },
  iconButton: {
    width: 32,
    height: 32,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#ccc',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonDisabled: {
    opacity: 0.3,
  },
  deleteButton: {
    borderColor: '#e74c3c',
  },
  iconText: {
    fontSize: 12,
    color: '#555',
  },
  deleteText: {
    color: '#e74c3c',
  },
  field: {
    marginBottom: 8,
  },
  label: {
    fontSize: 13,
    color: '#666',
    marginBottom: 4,
  },
  input: {
    height: 40,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    backgroundColor: '#fff',
    color: '#222',
  },
  inputSmall: {
    height: 40,
    width: 80,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    backgroundColor: '#fff',
    color: '#222',
  },
  inputError: {
    borderColor: '#e74c3c',
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  durationInput: {
    height: 40,
    width: 60,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    backgroundColor: '#fff',
    color: '#222',
    textAlign: 'center',
  },
  durationSeparator: {
    fontSize: 15,
    color: '#555',
    marginRight: 4,
  },
  errorText: {
    fontSize: 12,
    color: '#e74c3c',
    marginTop: 3,
  },
});
