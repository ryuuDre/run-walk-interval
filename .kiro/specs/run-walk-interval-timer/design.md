# Design Document

## Overview

The Run-Walk Interval Timer is a React Native Android application that guides runners through structured interval-training workouts. Users compose named workout plans from ordered, timed interval steps (e.g., "Run 2 min, Walk 2 min"), configure repetition counts at both the step and whole-cycle level, and execute those plans as guided sessions driven entirely by haptic (vibration) feedback — no eyes-on-screen required.

The app targets Android only and is built as a bare React Native project (no Expo runtime). The primary user journey is:

1. Create or choose a preset/saved Workout Plan.
2. Start a Session — the timer counts down automatically and vibrates at every transition.
3. When the session ends, view the summary and return to the plan list.

Key design priorities:
- **Timer accuracy**: Use wall-clock (`Date.now()`) diffing rather than trusting `setInterval` tick counts, which can drift under JS-thread load on Android.
- **Offline-first**: All data lives in local device storage; no network dependency.
- **Minimal permissions**: Only `VIBRATE` permission is required.

---

## Architecture

The application follows a layered, feature-sliced architecture:

```
┌─────────────────────────────────────────────┐
│                  UI Layer                   │
│  Screens  ·  Components  ·  Navigation      │
├─────────────────────────────────────────────┤
│               State Layer                   │
│  Zustand stores (plans, session, settings)  │
├─────────────────────────────────────────────┤
│              Service Layer                  │
│  TimerEngine · VibrationService ·           │
│  StorageService · PresetService             │
├─────────────────────────────────────────────┤
│           Infrastructure / RN APIs          │
│  AsyncStorage · Vibration · KeepAwake       │
└─────────────────────────────────────────────┘
```

### Technology Stack

| Concern | Library / API |
|---|---|
| Navigation | `@react-navigation/native` + `@react-navigation/native-stack` v7 |
| State management | `zustand` v5 |
| Persistence | `@react-native-async-storage/async-storage` via Zustand `persist` middleware |
| Haptic / vibration | React Native built-in `Vibration` API |
| Screen-awake | `react-native-keep-awake` |
| Date/time | `Date.now()` (wall clock) — no extra library needed |
| Testing (unit) | Jest + React Native Testing Library |
| Testing (property) | `fast-check` |

### Directory Layout

```
src/
  navigation/
    AppNavigator.tsx       # root stack navigator
  screens/
    PlanListScreen.tsx
    PlanEditorScreen.tsx
    SessionScreen.tsx
    SessionSummaryScreen.tsx
    SettingsScreen.tsx
  components/
    IntervalStepRow.tsx
    ProgressBar.tsx
    VibrationUnavailableAlert.tsx
  stores/
    usePlanStore.ts        # workout plans CRUD + persistence
    useSessionStore.ts     # active session state machine
    useSettingsStore.ts    # app settings + persistence
  services/
    TimerEngine.ts         # wall-clock countdown logic
    VibrationService.ts    # vibration pattern helpers
    StorageService.ts      # raw AsyncStorage wrappers
    PresetService.ts       # built-in preset plan definitions
  models/
    types.ts               # shared TypeScript interfaces
  constants/
    vibration.ts           # vibration duration constants
    validation.ts          # field constraint constants
```

### Navigation Structure

```
AppNavigator (NativeStack)
├── PlanListScreen       (default / home)
├── PlanEditorScreen     (create / edit plan)
├── SessionScreen        (active timer)
├── SessionSummaryScreen (post-session)
└── SettingsScreen       (gear icon from PlanListScreen)
```

### State Flow: Session Execution

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Running : startSession()
    Running --> Paused : pause()
    Paused --> Running : resume()
    Running --> StepComplete : timer reaches 0
    StepComplete --> Running : next step / rep available
    StepComplete --> SessionEnd : all steps + cycles done
    Running --> Idle : stopSession()
    Paused --> Idle : stopSession()
    SessionEnd --> [*]
```

---

## Components and Interfaces

### TimerEngine (`src/services/TimerEngine.ts`)

The core countdown engine. Uses wall-clock diffing to remain accurate regardless of JS-thread scheduling delays.

```typescript
export interface TimerEngineOptions {
  durationMs: number;
  onTick: (remainingMs: number) => void;
  onComplete: () => void;
  tickIntervalMs?: number; // default: 100ms
}

export interface TimerEngine {
  start(): void;
  pause(): void;
  resume(): void;
  stop(): void;
  getRemainingMs(): number;
}
```

**Wall-clock implementation sketch:**
- On `start()` / `resume()`: record `startedAt = Date.now()`, store `remainingMsAtStart`.
- On each `setInterval` tick: compute `elapsed = Date.now() - startedAt`, set `remaining = remainingMsAtStart - elapsed`.
- On `pause()`: cancel interval, save `remainingMs = remainingMsAtStart - elapsed`.
- On `complete`: fire `onComplete()` and cancel interval.

### VibrationService (`src/services/VibrationService.ts`)

```typescript
export type VibrationEvent =
  | 'transition'      // 200 ms single pulse
  | 'sessionEnd'      // [0, 400, 100, 400] pattern
  | 'pause'           // 100 ms single pulse
  | 'resume'          // 100 ms single pulse
  | 'countdown';      // 80 ms single pulse (within 50–150 ms spec)

export interface VibrationService {
  emit(event: VibrationEvent): void;
  isSupported(): boolean;
}
```

Internally delegates to React Native's `Vibration.vibrate(pattern)`. The `isSupported()` check queries whether vibration is available on the device and respects the user's `vibrationEnabled` setting from `useSettingsStore`.

Vibration durations are defined in `src/constants/vibration.ts`:

```typescript
export const VIBRATION_MS = {
  COUNTDOWN:   80,   // 50–150ms range; shorter than TRANSITION
  PAUSE:      100,   // shorter than TRANSITION
  RESUME:     100,   // shorter than TRANSITION
  TRANSITION: 200,
  SESSION_END: [0, 400, 100, 400], // multi-pulse, > 400ms total
} as const;
```

### StorageService (`src/services/StorageService.ts`)

Thin wrapper around `@react-native-async-storage/async-storage` that handles JSON serialization and provides typed read/write/delete. All Zustand stores use this through the `persist` middleware rather than calling it directly.

```typescript
export interface StorageService {
  read<T>(key: string): Promise<T | null>;
  write<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}
```

### Plan Store (`src/stores/usePlanStore.ts`)

Zustand store with `persist` middleware.

```typescript
interface PlanStore {
  plans: WorkoutPlan[];
  addPlan(plan: WorkoutPlan): Promise<void>;
  updatePlan(plan: WorkoutPlan): Promise<void>;
  deletePlan(id: string): Promise<void>;
  duplicatePlan(id: string): Promise<void>;
  reorderSteps(planId: string, from: number, to: number): void;
  assignToWeek(planId: string, weekId: string | null): Promise<void>;
  isLoading: boolean;
  loadError: string | null;
}
```

Writes are **atomic**: the store computes the new full state array and serialises it in one `AsyncStorage.setItem` call. On failure, the previous array is restored in memory and `loadError` is set.

### Session Store (`src/stores/useSessionStore.ts`)

In-memory only (not persisted), manages the active session state machine.

```typescript
interface SessionStore {
  status: 'idle' | 'running' | 'paused' | 'ended';
  plan: WorkoutPlan | null;
  currentStepIndex: number;
  currentStepRepRemaining: number;
  currentCycleRepRemaining: number;
  remainingMs: number;
  elapsedTotalMs: number;
  snapshotSettings: AppSettings; // settings captured at session start

  startSession(plan: WorkoutPlan, settings: AppSettings): void;
  pause(): void;
  resume(): void;
  stop(): void;
  advanceStep(): void;          // called by TimerEngine.onComplete
  setRemainingMs(ms: number): void;
}
```

### Settings Store (`src/stores/useSettingsStore.ts`)

```typescript
interface SettingsStore {
  vibrationEnabled: boolean;
  countdownAlertEnabled: boolean;
  countdownAlertThresholdSeconds: number; // 1–10, default 3
  setVibrationEnabled(value: boolean): Promise<void>;
  setCountdownAlertEnabled(value: boolean): Promise<void>;
  setCountdownAlertThreshold(seconds: number): Promise<void>;
}
```

Writes persist within 500 ms via Zustand `persist` middleware. On write failure the store reverts to the previous value and surfaces an error via a local `writeError` field.

### PresetService (`src/services/PresetService.ts`)

Returns immutable preset plan definitions. Presets are never written to the user plan store; copying a preset creates a brand-new `WorkoutPlan` with a fresh `uuid`.

```typescript
export interface PresetService {
  getAll(): ReadonlyArray<WorkoutPlan>;
  copyAsUserPlan(presetId: string): WorkoutPlan;
}
```

---

## Data Models

All types are defined in `src/models/types.ts`.

```typescript
/** A single timed phase within a workout plan. */
export interface IntervalStep {
  id: string;                  // uuid v4
  label: string;               // 1–30 chars
  durationSeconds: number;     // 1–5999 (0m0s–99m59s), minimum 1
  stepRepetitions: number;     // 1–99
}

/** A named, ordered list of steps with an optional cycle repeat count. */
export interface WorkoutPlan {
  id: string;                  // uuid v4
  name: string;                // 1–50 chars, unique across user plans
  steps: IntervalStep[];       // 1–20 items
  cycleRepetitions: number;    // 1–99
  weekId: string | null;       // foreign key to ProgressWeek, or null
  createdAt: number;           // Unix epoch ms
  modifiedAt: number;          // Unix epoch ms
  isPreset: boolean;           // true → shown in Preset Plans section only
}

/** A named grouping of workout plans representing a training week. */
export interface ProgressWeek {
  id: string;                  // uuid v4
  name: string;                // 1–50 chars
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
```

### Validation Constants (`src/constants/validation.ts`)

```typescript
export const PLAN_NAME_MAX    = 50;
export const STEP_LABEL_MAX   = 30;
export const STEP_COUNT_MIN   = 1;
export const STEP_COUNT_MAX   = 20;
export const STEP_REP_MIN     = 1;
export const STEP_REP_MAX     = 99;
export const CYCLE_REP_MIN    = 1;
export const CYCLE_REP_MAX    = 99;
export const DURATION_MIN_S   = 1;
export const DURATION_MAX_S   = 5999; // 99m 59s
export const COUNTDOWN_MIN_S  = 1;
export const COUNTDOWN_MAX_S  = 10;
export const DUPLICATE_NAME_MAX = 100;
```

### Storage Keys

```typescript
export const STORAGE_KEYS = {
  PLANS:    '@rwit/plans',
  WEEKS:    '@rwit/weeks',
  SETTINGS: '@rwit/settings',
} as const;
```

### Session Advancement Algorithm

```
Given: currentStepIndex, currentStepRepRemaining, currentCycleRepRemaining, plan

onStepComplete():
  if currentStepRepRemaining > 0:
    currentStepRepRemaining -= 1
    restart timer for same step
  elif currentStepIndex < plan.steps.length - 1:
    currentStepIndex += 1
    currentStepRepRemaining = plan.steps[currentStepIndex].stepRepetitions - 1
    start timer for new step
  elif currentCycleRepRemaining > 0:
    currentCycleRepRemaining -= 1
    currentStepIndex = 0
    currentStepRepRemaining = plan.steps[0].stepRepetitions - 1
    start timer for first step
  else:
    endSession()
```

### Countdown Alert Suppression Rule

```
shouldEmitCountdown(step: IntervalStep, threshold: number): boolean =>
  step.durationSeconds > threshold
```

If `step.durationSeconds <= threshold`, the countdown alert is suppressed for that step (Requirement 5.4).

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Workout plan name uniqueness is enforced

*For any* collection of existing workout plans and any candidate plan name, `addPlan` must accept the plan exactly when the name is absent from the existing collection, and reject it exactly when the name is already present.

**Validates: Requirements 1.1**

---

### Property 2: Interval step field validation is comprehensive

*For any* combination of (label, durationSeconds, stepRepetitions) values, the step validation function must accept the triple if and only if all of the following hold: `label.length ∈ [1, 30]`, `durationSeconds ∈ [1, 5999]`, and `stepRepetitions ∈ [1, 99]`. The same constraint must apply identically on both the create and edit code paths.

**Validates: Requirements 1.3, 1.4, 1.8**

---

### Property 3: Step count invariant under deletion

*For any* workout plan, deleting a step when the plan has more than one step must leave the plan with exactly (`originalCount − 1`) steps. When exactly one step remains, the deletion must be rejected and the plan must remain unchanged with its original single step intact.

**Validates: Requirements 1.7, 1.11**

---

### Property 4: Reordering preserves the step set

*For any* workout plan with two or more steps and any valid (fromIndex, toIndex) pair, calling `reorderSteps` must produce a plan that contains the same set of step IDs as before, with the step at `fromIndex` now located at `toIndex`, and all other relative ordering updated accordingly.

**Validates: Requirements 1.6**

---

### Property 5: Plan persistence round-trip

*For any* valid `WorkoutPlan` object (including arbitrary step lists, durations, repetition counts, weekId assignments, and timestamps), serialising it to JSON and deserialising it must produce an object that is deeply equal to the original, with no fields lost or mutated.

**Validates: Requirements 1.9, 7.1**

---

### Property 6: Step advancement sequence is exhaustive and exact

*For any* workout plan with arbitrary step counts (`1–20`), arbitrary step repetitions (`1–99` per step), and arbitrary cycle repetitions (`1–99`), repeatedly invoking `onStepComplete()` from the initial session state must fire `endSession()` after exactly `(Σ step.stepRepetitions) × plan.cycleRepetitions` total step completions — no more, no fewer — and must never skip a step or repeat a cycle too many times.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5**

---

### Property 7: Pause/resume preserves remaining time exactly

*For any* running session state with an arbitrary `remainingMs` value, calling `pause()` followed by `resume()` must restore `remainingMs` to the exact same value at which the pause occurred, with no drift or truncation.

**Validates: Requirements 3.10**

---

### Property 8: Session display state satisfies range invariants at every tick

*For any* workout plan and any session state reachable during execution, the `SessionDisplayState` produced must satisfy all of: `currentStepRep ∈ [1, totalStepReps]`, `currentCycleRep ∈ [1, totalCycleReps]`, `remainingMs ∈ [0, currentStep.durationSeconds × 1000]`, and `stepLabel` equals the label of the current step in the plan.

**Validates: Requirements 3.6**

---

### Property 9: Countdown suppression when step duration ≤ threshold

*For any* interval step duration `d` (in seconds) and any active countdown threshold `t` (in `[1, 10]`), `shouldEmitCountdown(d, t)` must return `true` if and only if `d > t`. When the countdown feature is disabled, `shouldEmitCountdown` must return `false` for all inputs.

**Validates: Requirements 5.2, 5.3, 5.4**

---

### Property 10: Vibration event durations are mutually ordered and within specification

*For any* pair of vibration event types, the total active vibration duration (sum of all non-zero pattern elements) must satisfy the strict ordering: `COUNTDOWN (50–150 ms) < TRANSITION (200 ms) < SESSION_END (≥ 400 ms or multi-pulse)`; and `PAUSE = RESUME = 100 ms < TRANSITION`. Concretely: `VIBRATION_MS.COUNTDOWN < VIBRATION_MS.TRANSITION`, `VIBRATION_MS.PAUSE < VIBRATION_MS.TRANSITION`, `VIBRATION_MS.RESUME < VIBRATION_MS.TRANSITION`, and the SESSION_END total active duration is greater than `VIBRATION_MS.TRANSITION`.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 5.1**

---

### Property 11: Vibration is fully suppressed when disabled in settings

*For any* vibration event type emitted when `AppSettings.vibrationEnabled = false`, `VibrationService.emit()` must not invoke `Vibration.vibrate()` at all. This suppression must hold unconditionally for all eight event types.

**Validates: Requirements 4.7**

---

### Property 12: Settings persistence round-trip

*For any* valid combination of `AppSettings` field values (`vibrationEnabled`, `countdownAlertEnabled`, `countdownAlertThresholdSeconds ∈ [1, 10]`), writing the settings via the store and then reading them back from mock storage must return values deeply equal to what was written.

**Validates: Requirements 6.2**

---

### Property 13: Session settings snapshot is immutable to mid-session changes

*For any* `AppSettings` value used to start a session and any subsequent mutation of the live settings store, the `snapshotSettings` captured in the session state at the moment `startSession()` was called must remain unchanged throughout the session — it must equal the settings at session start, not the settings at any later point.

**Validates: Requirements 6.4**

---

### Property 14: Preset copy produces an independent, structurally equal plan

*For any* preset `WorkoutPlan`, calling `copyAsUserPlan(presetId)` must produce a new plan that: (a) has a different `id` and a different `name` than the original, (b) has `steps` deeply equal to the original's `steps` (same labels, durations, step repetitions), (c) has the same `cycleRepetitions`, and (d) does not modify the original preset object in any way.

**Validates: Requirements 8.2**

---

### Property 15: Plan list sort order invariant

*For any* collection of `WorkoutPlan` objects with arbitrary `modifiedAt` timestamps, the list returned by the plan store (or the sort helper function) must be ordered such that for every adjacent pair `(plans[i], plans[i+1])`, `plans[i].modifiedAt >= plans[i+1].modifiedAt` — a strict descending-by-recency order.

**Validates: Requirements 2.1**

---

## Error Handling

| Error Scenario | Detection | Response |
|---|---|---|
| Storage write fails (plan save) | `AsyncStorage.setItem` rejects | Display error toast; revert in-memory state to previous; allow retry (Req 1.12, 7.5) |
| Storage read fails (app launch) | `AsyncStorage.getItem` rejects | Display error message; show empty plan list (Req 7.4) |
| Storage write fails (settings) | `persist` middleware catches rejection | Display error; revert control to previous value (Req 6.3) |
| Preset copy fails | Exception during `copyAsUserPlan` | Display error; do **not** persist partial data (Req 8.3) |
| Vibration not supported | `Vibration.vibrate()` call fails or device reports no vibrator | Show one-time alert before first step; continue session without vibration (Req 4.6) |
| Duplicate plan name | Validation before `addPlan` | Reject with inline form error; do not create plan (Req 1.1) |
| Last step deletion | Guard in `usePlanStore.deleteStep` | Show error message; keep step (Req 1.11) |
| Empty plan save | Validation before storage write | Display validation error; block save (Req 1.10) |

All error messages are surfaced through a shared `ToastService` that renders a non-blocking banner at the bottom of the screen. Errors do not navigate the user away from their current screen.

---

## Testing Strategy

### Dual Testing Approach

**Unit tests** (Jest + React Native Testing Library) cover:
- Specific rendering of each screen with mock store state
- Store action logic with valid and invalid inputs (plan CRUD, settings mutations)
- Session advancement algorithm with concrete step/cycle configurations
- Validation utilities

**Property-based tests** (`fast-check`) cover the eight correctness properties above. Each property test runs a minimum of 100 iterations.

### Property-Based Test Tags

Each property test is tagged with a comment referencing the design property:

```
// Feature: run-walk-interval-timer, Property N: <property_text>
```

### Test File Layout

```
__tests__/
  unit/
    stores/
      usePlanStore.test.ts
      useSessionStore.test.ts
      useSettingsStore.test.ts
    services/
      TimerEngine.test.ts
      VibrationService.test.ts
    utils/
      validation.test.ts
  property/
    planNameUniqueness.property.ts        // Property 1
    stepFieldValidation.property.ts       // Property 2
    stepCountInvariant.property.ts        // Property 3
    reorderPreservesSet.property.ts       // Property 4
    planSerialisation.property.ts         // Property 5
    stepAdvancement.property.ts           // Property 6
    pauseResumeRoundTrip.property.ts      // Property 7
    sessionDisplayConsistency.property.ts // Property 8
    countdownSuppression.property.ts      // Property 9
    vibrationDistinctness.property.ts     // Property 10
    vibrationSuppression.property.ts      // Property 11
    settingsPersistence.property.ts       // Property 12
    settingsSnapshot.property.ts          // Property 13
    presetCopy.property.ts                // Property 14
    planListSort.property.ts              // Property 15
  integration/
    storageAtomicity.test.ts
    sessionLifecycle.test.ts
    storageWriteFailure.test.ts
```

### Property Test Configuration

- **Library**: `fast-check` (chosen for TypeScript-first API, composable arbitraries, and no native dependencies)
- **Minimum runs per property**: 100
- **Mocking strategy**: `AsyncStorage` is mocked with an in-memory map for all storage-related property tests; `Vibration` is mocked with a spy for vibration tests

### Integration Tests

Two integration-level suites:
1. **Storage atomicity** — verifies that a simulated write failure during plan save leaves previous data intact and the new data absent.
2. **Session lifecycle** — drives a full session from start to `sessionEnd` through the store API, asserting the correct sequence of state transitions.
