/** A single timed phase within a workout plan. */
export interface IntervalStep {
  id: string;              // uuid v4
  label: string;           // 1–30 chars
  durationSeconds: number; // 1–5999 (0m0s–99m59s), minimum 1
  stepRepetitions: number; // 1–99
}

/** A named, ordered list of steps with an optional cycle repeat count. */
export interface WorkoutPlan {
  id: string;              // uuid v4
  name: string;            // 1–50 chars, unique across user plans
  steps: IntervalStep[];   // 1–20 items
  cycleRepetitions: number; // 1–99
  weekId: string | null;   // foreign key to ProgressWeek, or null
  createdAt: number;       // Unix epoch ms
  modifiedAt: number;      // Unix epoch ms
  isPreset: boolean;       // true → shown in Preset Plans section only
}

/** A named grouping of workout plans representing a training week. */
export interface ProgressWeek {
  id: string;   // uuid v4
  name: string; // 1–50 chars
}

/** User-configurable app settings. */
export interface AppSettings {
  vibrationEnabled: boolean;
  countdownAlertEnabled: boolean;
  countdownAlertThresholdSeconds: number; // 1–10
}

/** Snapshot of active session state (for display). */
export interface SessionDisplayState {
  stepLabel: string;
  remainingMs: number;
  currentStepRep: number;
  totalStepReps: number;
  currentCycleRep: number;
  totalCycleReps: number;
}
