import {
  PLAN_NAME_MAX,
  STEP_LABEL_MAX,
  STEP_REP_MIN,
  STEP_REP_MAX,
  DURATION_MIN_S,
  DURATION_MAX_S,
} from '../constants/validation';

/**
 * The result of a validation check. `valid` is true when the input passes all
 * constraints; `error` carries a human-readable message when it does not.
 */
export interface ValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates a single interval step.
 *
 * Rules (Requirements 1.3, 1.4, 1.8):
 *  - label           : 1–30 characters
 *  - durationSeconds : 1–5999 (minimum 1 s, maximum 99 m 59 s)
 *  - stepRepetitions : 1–99
 *
 * This function is the single source of truth for step validation and is used
 * on both the create and edit paths so the constraints are guaranteed to be
 * identical (Requirement 1.8).
 */
export function validateIntervalStep(
  label: string,
  durationSeconds: number,
  stepRepetitions: number,
): ValidationResult {
  if (label.length < 1 || label.length > STEP_LABEL_MAX) {
    return {
      valid: false,
      error: `Step label must be between 1 and ${STEP_LABEL_MAX} characters.`,
    };
  }

  if (
    !Number.isInteger(durationSeconds) ||
    durationSeconds < DURATION_MIN_S ||
    durationSeconds > DURATION_MAX_S
  ) {
    return {
      valid: false,
      error: `Duration must be a whole number of seconds between ${DURATION_MIN_S} and ${DURATION_MAX_S} (99 m 59 s).`,
    };
  }

  if (
    !Number.isInteger(stepRepetitions) ||
    stepRepetitions < STEP_REP_MIN ||
    stepRepetitions > STEP_REP_MAX
  ) {
    return {
      valid: false,
      error: `Step repetitions must be a whole number between ${STEP_REP_MIN} and ${STEP_REP_MAX}.`,
    };
  }

  return { valid: true };
}

/**
 * Validates a workout plan name.
 *
 * Rules (Requirement 1.1):
 *  - name length : 1–50 characters
 *  - name must be unique among `existingNames` (case-sensitive)
 *
 * On the edit path, pass only the names of *other* plans (exclude the plan
 * being edited) so the plan's current name is not treated as a duplicate
 * (Requirement 1.8).
 */
export function validatePlanName(
  name: string,
  existingNames: string[],
): ValidationResult {
  if (name.length < 1 || name.length > PLAN_NAME_MAX) {
    return {
      valid: false,
      error: `Plan name must be between 1 and ${PLAN_NAME_MAX} characters.`,
    };
  }

  if (existingNames.includes(name)) {
    return {
      valid: false,
      error: 'A plan with this name already exists. Please choose a unique name.',
    };
  }

  return { valid: true };
}
