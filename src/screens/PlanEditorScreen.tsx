import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { usePlanStore } from '../stores/usePlanStore';
import { validatePlanName, validateIntervalStep } from '../utils/validation';
import {
  CYCLE_REP_MIN,
  CYCLE_REP_MAX,
  STEP_COUNT_MAX,
} from '../constants/validation';
import type { IntervalStep, WorkoutPlan } from '../models/types';
import IntervalStepRow, {
  type IntervalStepRowErrors,
} from '../components/IntervalStepRow';

type Props = NativeStackScreenProps<RootStackParamList, 'PlanEditor'>;

// ─── UUID helper ─────────────────────────────────────────────────────────────

function uuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ─── Default step factory ────────────────────────────────────────────────────

function makeDefaultStep(): IntervalStep {
  return {
    id: uuidV4(),
    label: '',
    durationSeconds: 60,
    stepRepetitions: 1,
  };
}

// ─── Per-step error map ───────────────────────────────────────────────────────

type StepErrorMap = Record<string, IntervalStepRowErrors>;

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * PlanEditorScreen — create or edit a WorkoutPlan.
 *
 * Create mode: no planId param → new plan with empty name, 1 cycle rep, 1 default step.
 * Edit mode:   planId param   → load plan from store and populate form fields.
 *
 * On save:
 *  1. Validate plan name (length + uniqueness).
 *  2. Validate every IntervalStep via validateIntervalStep.
 *  3. Block save with inline errors if anything fails.
 *  4. Call addPlan / updatePlan, then navigate back on success.
 *
 * Requirements: 1.1–1.12
 */
export default function PlanEditorScreen({ route, navigation }: Props): React.JSX.Element {
  const planId = route.params?.planId;
  const isEditMode = Boolean(planId);

  const { plans, addPlan, updatePlan, reorderSteps, loadError } = usePlanStore();

  // ── Load existing plan if in edit mode ──────────────────────────────────────
  const existingPlan = isEditMode ? plans.find(p => p.id === planId) : undefined;

  // ── Form state ──────────────────────────────────────────────────────────────
  const [planName, setPlanName] = useState<string>(existingPlan?.name ?? '');
  const [cycleReps, setCycleReps] = useState<string>(
    String(existingPlan?.cycleRepetitions ?? 1),
  );
  const [steps, setSteps] = useState<IntervalStep[]>(
    existingPlan?.steps ?? [makeDefaultStep()],
  );

  // ── Validation error state ──────────────────────────────────────────────────
  const [planNameError, setPlanNameError] = useState<string | undefined>();
  const [cycleRepsError, setCycleRepsError] = useState<string | undefined>();
  const [stepsError, setStepsError] = useState<string | undefined>(); // "no steps" error
  const [stepErrors, setStepErrors] = useState<StepErrorMap>({});

  // ── Step mutation helpers ───────────────────────────────────────────────────

  const handleAddStep = useCallback(() => {
    if (steps.length >= STEP_COUNT_MAX) {
      Alert.alert('Limit reached', `A plan can have at most ${STEP_COUNT_MAX} steps.`);
      return;
    }
    setSteps(prev => [...prev, makeDefaultStep()]);
  }, [steps.length]);

  const handleUpdateStep = useCallback((index: number, updated: IntervalStep) => {
    setSteps(prev => prev.map((s, i) => (i === index ? updated : s)));
    // Clear per-step errors for this step when user edits it
    setStepErrors(prev => {
      const next = { ...prev };
      delete next[updated.id];
      return next;
    });
  }, []);

  const handleDeleteStep = useCallback(
    (index: number) => {
      if (steps.length <= 1) {
        Alert.alert(
          'Cannot delete',
          'At least one interval step is required. Cannot delete the last step.',
        );
        return;
      }
      setSteps(prev => prev.filter((_, i) => i !== index));
    },
    [steps.length],
  );

  const handleMoveUp = useCallback((index: number) => {
    if (index <= 0) return;
    setSteps(prev => {
      const next = [...prev];
      [next[index - 1], next[index]] = [next[index], next[index - 1]];
      return next;
    });
  }, []);

  const handleMoveDown = useCallback((index: number) => {
    setSteps(prev => {
      if (index >= prev.length - 1) return prev;
      const next = [...prev];
      [next[index], next[index + 1]] = [next[index + 1], next[index]];
      return next;
    });
  }, []);

  // ── Save handler ────────────────────────────────────────────────────────────

  const handleSave = useCallback(async () => {
    let hasErrors = false;

    // 1. Validate plan name
    const otherNames = plans
      .filter(p => p.id !== planId)
      .map(p => p.name);
    const nameResult = validatePlanName(planName.trim(), otherNames);
    if (!nameResult.valid) {
      setPlanNameError(nameResult.error);
      hasErrors = true;
    } else {
      setPlanNameError(undefined);
    }

    // 2. Validate cycle repetitions
    const parsedCycleReps = parseInt(cycleReps, 10);
    if (
      Number.isNaN(parsedCycleReps) ||
      parsedCycleReps < CYCLE_REP_MIN ||
      parsedCycleReps > CYCLE_REP_MAX
    ) {
      setCycleRepsError(
        `Cycle repetitions must be a whole number between ${CYCLE_REP_MIN} and ${CYCLE_REP_MAX}.`,
      );
      hasErrors = true;
    } else {
      setCycleRepsError(undefined);
    }

    // 3. Block save if no steps
    if (steps.length === 0) {
      setStepsError('A workout plan must have at least one interval step.');
      hasErrors = true;
    } else {
      setStepsError(undefined);
    }

    // 4. Validate each step
    const newStepErrors: StepErrorMap = {};
    for (const step of steps) {
      const result = validateIntervalStep(
        step.label,
        step.durationSeconds,
        step.stepRepetitions,
      );
      if (!result.valid) {
        hasErrors = true;
        // Map the error to the appropriate sub-field based on the message
        const err: IntervalStepRowErrors = {};
        const msg = result.error ?? 'Invalid step.';
        if (msg.toLowerCase().includes('label')) {
          err.label = msg;
        } else if (msg.toLowerCase().includes('duration')) {
          err.duration = msg;
        } else if (msg.toLowerCase().includes('repetition')) {
          err.stepRepetitions = msg;
        } else {
          err.label = msg; // fallback
        }
        newStepErrors[step.id] = err;
      }
    }
    setStepErrors(newStepErrors);

    if (hasErrors) return;

    // 5. Build the plan object
    const now = Date.now();
    const plan: WorkoutPlan = {
      id: existingPlan?.id ?? uuidV4(),
      name: planName.trim(),
      steps,
      cycleRepetitions: parsedCycleReps,
      weekId: existingPlan?.weekId ?? null,
      createdAt: existingPlan?.createdAt ?? now,
      modifiedAt: now,
      isPreset: false,
    };

    // 6. Persist via store — store handles its own loadError on failure
    if (isEditMode) {
      await updatePlan(plan);
    } else {
      await addPlan(plan);
    }

    // Check whether store reported an error (e.g. storage failure)
    const currentLoadError = usePlanStore.getState().loadError;
    if (!currentLoadError) {
      navigation.goBack();
    }
    // If there is a loadError the store already set it; the UI renders it below
  }, [
    planName,
    cycleReps,
    steps,
    plans,
    planId,
    existingPlan,
    isEditMode,
    addPlan,
    updatePlan,
    navigation,
  ]);

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      testID="plan-editor-screen"
    >
      {/* Storage error banner */}
      {loadError ? (
        <View style={styles.storageErrorBanner} testID="storage-error-banner">
          <Text style={styles.storageErrorText}>{loadError}</Text>
        </View>
      ) : null}

      {/* Plan name */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Plan Name</Text>
        <TextInput
          style={[styles.input, planNameError ? styles.inputError : null]}
          value={planName}
          onChangeText={text => {
            setPlanName(text);
            if (planNameError) setPlanNameError(undefined);
          }}
          maxLength={50}
          placeholder="Enter plan name"
          accessibilityLabel="Plan name"
          testID="plan-name-input"
        />
        {planNameError ? (
          <Text style={styles.errorText} testID="plan-name-error">
            {planNameError}
          </Text>
        ) : null}
      </View>

      {/* Cycle repetitions */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Cycle Repetitions</Text>
        <TextInput
          style={[styles.inputSmall, cycleRepsError ? styles.inputError : null]}
          value={cycleReps}
          onChangeText={text => {
            setCycleReps(text);
            if (cycleRepsError) setCycleRepsError(undefined);
          }}
          keyboardType="numeric"
          maxLength={2}
          accessibilityLabel="Cycle repetitions"
          testID="cycle-reps-input"
        />
        {cycleRepsError ? (
          <Text style={styles.errorText} testID="cycle-reps-error">
            {cycleRepsError}
          </Text>
        ) : null}
      </View>

      {/* Steps section */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Interval Steps</Text>

        {stepsError ? (
          <Text style={styles.errorText} testID="steps-error">
            {stepsError}
          </Text>
        ) : null}

        {steps.map((step, index) => (
          <IntervalStepRow
            key={step.id}
            step={step}
            index={index}
            onUpdate={updated => handleUpdateStep(index, updated)}
            onDelete={() => handleDeleteStep(index)}
            onMoveUp={index > 0 ? () => handleMoveUp(index) : undefined}
            onMoveDown={
              index < steps.length - 1 ? () => handleMoveDown(index) : undefined
            }
            errors={stepErrors[step.id]}
          />
        ))}

        <TouchableOpacity
          style={[
            styles.addStepButton,
            steps.length >= STEP_COUNT_MAX && styles.addStepButtonDisabled,
          ]}
          onPress={handleAddStep}
          disabled={steps.length >= STEP_COUNT_MAX}
          accessibilityLabel="Add step"
          testID="add-step-button"
        >
          <Text style={styles.addStepButtonText}>+ Add Step</Text>
        </TouchableOpacity>
      </View>

      {/* Save button */}
      <TouchableOpacity
        style={styles.saveButton}
        onPress={handleSave}
        accessibilityLabel="Save plan"
        testID="save-plan-button"
      >
        <Text style={styles.saveButtonText}>Save Plan</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  storageErrorBanner: {
    backgroundColor: '#fdecea',
    borderRadius: 6,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#e74c3c',
  },
  storageErrorText: {
    color: '#c0392b',
    fontSize: 13,
  },
  section: {
    marginBottom: 20,
  },
  sectionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#444',
    marginBottom: 6,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
    color: '#222',
    backgroundColor: '#fafafa',
  },
  inputSmall: {
    height: 44,
    width: 100,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontSize: 15,
    color: '#222',
    backgroundColor: '#fafafa',
  },
  inputError: {
    borderColor: '#e74c3c',
  },
  errorText: {
    fontSize: 12,
    color: '#e74c3c',
    marginTop: 4,
  },
  addStepButton: {
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3498db',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  addStepButtonDisabled: {
    borderColor: '#aaa',
    opacity: 0.5,
  },
  addStepButtonText: {
    fontSize: 15,
    color: '#3498db',
    fontWeight: '600',
  },
  saveButton: {
    height: 50,
    borderRadius: 10,
    backgroundColor: '#2ecc71',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
  },
});
