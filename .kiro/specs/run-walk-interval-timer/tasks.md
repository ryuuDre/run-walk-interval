# Implementation Plan: Run-Walk Interval Timer

## Overview

Implementation follows the layered architecture defined in the design: data models and constants first, then services, then Zustand stores, then navigation and screens. Each task builds directly on the previous, ending with full integration. Property-based tests (fast-check) are placed immediately after the logic they validate.

## Tasks

- [x] 1. Set up project structure, dependencies, and core type definitions
  - Initialise a bare React Native Android project (no Expo)
  - Install all dependencies: `@react-navigation/native`, `@react-navigation/native-stack`, `zustand`, `@react-native-async-storage/async-storage`, `react-native-keep-awake`, `fast-check`, Jest, React Native Testing Library
  - Create the full `src/` directory tree: `navigation/`, `screens/`, `components/`, `stores/`, `services/`, `models/`, `constants/`
  - Create `src/models/types.ts` with `IntervalStep`, `WorkoutPlan`, `ProgressWeek`, `AppSettings`, and `SessionDisplayState` interfaces
  - Create `src/constants/validation.ts` with all field constraint exports
  - Create `src/constants/vibration.ts` with `VIBRATION_MS` constants and storage key constants
  - Add `VIBRATE` permission to `AndroidManifest.xml`
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 4.1–4.4, 5.1–5.2, 6.1_

- [x] 2. Implement StorageService and validation utilities
  - [x] 2.1 Implement `src/services/StorageService.ts`
    - Write typed `read<T>`, `write<T>`, and `remove` wrappers around `AsyncStorage`
    - Include JSON serialisation/deserialisation and typed error propagation
    - _Requirements: 7.1, 7.2, 7.6_

  - [x] 2.2 Implement `src/utils/validation.ts` (step and plan validation helpers)
    - Write `validateIntervalStep(label, durationSeconds, stepRepetitions): ValidationResult`
    - Write `validatePlanName(name, existingNames): ValidationResult`
    - Both must use the constants from `validation.ts` and apply identical logic on create and edit paths
    - _Requirements: 1.1, 1.3, 1.4, 1.8_

  - [ ]* 2.3 Write property test for step field validation (Property 2)
    - **Property 2: Interval step field validation is comprehensive**
    - **Validates: Requirements 1.3, 1.4, 1.8**

  - [ ]* 2.4 Write property test for plan name uniqueness (Property 1)
    - **Property 1: Workout plan name uniqueness is enforced**
    - **Validates: Requirements 1.1**

- [x] 3. Implement PresetService and plan persistence round-trip
  - [x] 3.1 Implement `src/services/PresetService.ts`
    - Define the built-in Couch to 5K Week 1 preset (8 alternating run/walk steps, all rep counts set, `isPreset: true`)
    - Implement `getAll()` returning a frozen array
    - Implement `copyAsUserPlan(presetId)` producing a new plan with a fresh UUID and unique name (≤ 100 chars), without mutating the original
    - _Requirements: 8.1, 8.2, 8.3_

  - [ ]* 3.2 Write property test for preset copy (Property 14)
    - **Property 14: Preset copy produces an independent, structurally equal plan**
    - **Validates: Requirements 8.2**

  - [ ]* 3.3 Write property test for plan persistence round-trip (Property 5)
    - **Property 5: Plan persistence round-trip**
    - **Validates: Requirements 1.9, 7.1**

- [x] 4. Implement Plan Store (`usePlanStore`)
  - [x] 4.1 Implement `src/stores/usePlanStore.ts` — core CRUD
    - Create Zustand store with `persist` middleware writing to `@rwit/plans`
    - Implement `addPlan`, `updatePlan`, `deletePlan` with atomic write (single `setItem` of full array)
    - On write failure: restore previous in-memory state and set `loadError`
    - Enforce unique name validation inside `addPlan` and `updatePlan`
    - Guard `deletePlan` / `deleteStep` to reject the last remaining step with an error message
    - _Requirements: 1.1, 1.7, 1.9, 1.10, 1.11, 1.12, 7.2, 7.5, 7.6_

  - [x] 4.2 Implement `duplicatePlan` and `reorderSteps` actions
    - `duplicatePlan`: copy all steps, assign new UUID and a unique auto-generated name ≤ 100 chars
    - `reorderSteps(planId, from, to)`: move step at `from` to `to`, updating `modifiedAt`
    - _Requirements: 1.6, 2.3_

  - [x] 4.3 Implement `assignToWeek` and Progress Week CRUD
    - Implement `assignToWeek(planId, weekId | null)` with atomic persist
    - Add `weeks: ProgressWeek[]` slice with `addWeek`, `deleteWeek`; persist to `@rwit/weeks`
    - Sort plans by `modifiedAt` descending in all list selectors
    - _Requirements: 2.6, 2.7, 2.8_

  - [ ]* 4.4 Write property test for step count invariant under deletion (Property 3)
    - **Property 3: Step count invariant under deletion**
    - **Validates: Requirements 1.7, 1.11**

  - [ ]* 4.5 Write property test for reorder preserves step set (Property 4)
    - **Property 4: Reordering preserves the step set**
    - **Validates: Requirements 1.6**

  - [ ]* 4.6 Write property test for plan list sort order (Property 15)
    - **Property 15: Plan list sort order invariant**
    - **Validates: Requirements 2.1**

- [x] 5. Checkpoint — Ensure all plan store and storage tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement Settings Store (`useSettingsStore`)
  - [x] 6.1 Implement `src/stores/useSettingsStore.ts`
    - Create Zustand store with `persist` middleware writing to `@rwit/settings`
    - Implement `setVibrationEnabled`, `setCountdownAlertEnabled`, `setCountdownAlertThreshold`
    - On write failure: revert to previous value and surface `writeError`
    - _Requirements: 6.1, 6.2, 6.3_

  - [ ]* 6.2 Write property test for settings persistence round-trip (Property 12)
    - **Property 12: Settings persistence round-trip**
    - **Validates: Requirements 6.2**

- [x] 7. Implement VibrationService and countdown suppression logic
  - [x] 7.1 Implement `src/services/VibrationService.ts`
    - Implement `emit(event: VibrationEvent)` delegating to `Vibration.vibrate(pattern)` using `VIBRATION_MS` constants
    - Implement `isSupported()` querying device vibration capability
    - Read `vibrationEnabled` from `useSettingsStore`; if `false`, skip all `Vibration.vibrate` calls
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7_

  - [x] 7.2 Implement `shouldEmitCountdown` helper in `VibrationService` (or a separate util)
    - `shouldEmitCountdown(step, threshold, featureEnabled): boolean` — returns `true` iff `featureEnabled && step.durationSeconds > threshold`
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ]* 7.3 Write property test for vibration event duration ordering (Property 10)
    - **Property 10: Vibration event durations are mutually ordered and within specification**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 5.1**

  - [ ]* 7.4 Write property test for vibration suppression when disabled (Property 11)
    - **Property 11: Vibration is fully suppressed when disabled in settings**
    - **Validates: Requirements 4.7**

  - [ ]* 7.5 Write property test for countdown suppression rule (Property 9)
    - **Property 9: Countdown suppression when step duration ≤ threshold**
    - **Validates: Requirements 5.2, 5.3, 5.4**

- [x] 8. Implement TimerEngine
  - [x] 8.1 Implement `src/services/TimerEngine.ts`
    - Implement wall-clock countdown: `start()`, `pause()`, `resume()`, `stop()`, `getRemainingMs()`
    - On `start`/`resume`: record `startedAt = Date.now()` and `remainingMsAtStart`
    - On each `setInterval` tick (100 ms default): compute `remaining = remainingMsAtStart - (Date.now() - startedAt)`, call `onTick(remaining)`
    - On remaining ≤ 0: call `onComplete()` and cancel interval
    - On `pause`: cancel interval, save remaining ms
    - _Requirements: 3.1, 3.9, 3.10_

  - [ ]* 8.2 Write property test for pause/resume round-trip (Property 7)
    - **Property 7: Pause/resume preserves remaining time exactly**
    - **Validates: Requirements 3.10**

- [x] 9. Implement Session Store (`useSessionStore`)
  - [x] 9.1 Implement `src/stores/useSessionStore.ts` — state machine and advancement algorithm
    - In-memory only (no persistence); implement `status`, `plan`, `currentStepIndex`, `currentStepRepRemaining`, `currentCycleRepRemaining`, `remainingMs`, `elapsedTotalMs`, `snapshotSettings`
    - Implement `startSession(plan, settings)`: snapshot settings, initialise counters, start TimerEngine
    - Implement `advanceStep()` following the pseudocode in the design's Session Advancement Algorithm
    - Implement `pause()`, `resume()`, `stop()` wiring to TimerEngine and emitting vibrations via VibrationService
    - Implement `setRemainingMs(ms)` called by TimerEngine `onTick`
    - Emit `VibrationService.emit('transition')` at every step advance
    - Emit `VibrationService.emit('sessionEnd')` when `endSession()` fires
    - Emit `VibrationService.emit('pause')` / `'resume'` on the respective actions
    - Apply countdown alert: inside `setRemainingMs`, check `shouldEmitCountdown` at the threshold crossing
    - _Requirements: 3.1–3.11, 4.1–4.4, 5.1–5.4, 6.4, 6.5_

  - [x] 9.2 Implement `getSessionDisplayState(): SessionDisplayState` selector
    - Derive `stepLabel`, `remainingMs`, `currentStepRep`, `totalStepReps`, `currentCycleRep`, `totalCycleReps` from store state
    - _Requirements: 3.6_

  - [ ]* 9.3 Write property test for step advancement sequence (Property 6)
    - **Property 6: Step advancement sequence is exhaustive and exact**
    - **Validates: Requirements 3.2, 3.3, 3.4, 3.5**

  - [ ]* 9.4 Write property test for session display state range invariants (Property 8)
    - **Property 8: Session display state satisfies range invariants at every tick**
    - **Validates: Requirements 3.6**

  - [ ]* 9.5 Write property test for settings snapshot immutability (Property 13)
    - **Property 13: Session settings snapshot is immutable to mid-session changes**
    - **Validates: Requirements 6.4**

- [x] 10. Checkpoint — Ensure all service and store tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Implement navigation and screen scaffolding
  - [x] 11.1 Implement `src/navigation/AppNavigator.tsx`
    - Set up `NativeStack` navigator with routes: `PlanList`, `PlanEditor`, `Session`, `SessionSummary`, `Settings`
    - _Requirements: 2.2, 3.5, 3.11_

  - [x] 11.2 Implement `PlanListScreen.tsx`
    - Display all user plans sorted by `modifiedAt` descending, grouped by `ProgressWeek` if assigned
    - Show "Preset Plans" section (visually separated) listing all presets
    - Show empty-state screen when no user plans exist
    - Provide per-plan options: start session, edit, duplicate, delete (with confirmation prompt)
    - Gear icon navigates to SettingsScreen
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 8.4_

  - [x] 11.3 Implement `PlanEditorScreen.tsx`
    - Form for plan name (1–50 chars, unique), cycle repetitions (1–99)
    - List of `IntervalStepRow` components with reorder handles and delete buttons
    - Inline validation errors on save attempt; block save if no steps or validation fails
    - _Requirements: 1.1–1.12_

  - [x] 11.4 Implement `IntervalStepRow.tsx` component
    - Editable fields: label (1–30 chars), duration (minutes 0–99, seconds 0–59), step repetitions (1–99)
    - Show inline validation errors
    - _Requirements: 1.3, 1.4, 1.8_

- [x] 12. Implement SessionScreen and SessionSummaryScreen
  - [x] 12.1 Implement `SessionScreen.tsx`
    - Display `SessionDisplayState`: step label, remaining time in MM:SS, step rep progress (e.g. "Step 2/3"), cycle progress (e.g. "Cycle 1/7")
    - Render pause/resume and stop buttons in fixed positions
    - Enable `KeepAwake` while session is running; disable (but allow screen-off) while paused
    - Show `VibrationUnavailableAlert` before first step if vibration is unsupported
    - Navigate to `SessionSummaryScreen` on session end
    - _Requirements: 3.1, 3.6, 3.7, 3.8, 3.9, 3.10, 3.11, 4.6_

  - [x] 12.2 Implement `SessionSummaryScreen.tsx`
    - Display total elapsed time; provide button to return to plan list
    - _Requirements: 3.5_

  - [x] 12.3 Implement `VibrationUnavailableAlert.tsx` component
    - One-time alert overlay informing user vibration is unavailable; dismissed by tapping OK
    - _Requirements: 4.6_

- [x] 13. Implement SettingsScreen
  - [x] 13.1 Implement `SettingsScreen.tsx`
    - Toggle for vibration enabled/disabled (default on)
    - Toggle for countdown alert enabled/disabled (default on)
    - Numeric input (stepper or slider) for countdown threshold 1–10 s (default 3)
    - Persist immediately on change; revert and show error on write failure
    - _Requirements: 6.1, 6.2, 6.3_

- [x] 14. Implement integration tests and wire error handling
  - [x] 14.1 Write integration test for storage atomicity (`__tests__/integration/storageAtomicity.test.ts`)
    - Simulate `AsyncStorage.setItem` rejection mid-write; assert previous data intact and new data absent
    - _Requirements: 7.5, 7.6_

  - [ ]* 14.2 Write integration test for session lifecycle (`__tests__/integration/sessionLifecycle.test.ts`)
    - Drive a full session start → advance → end through the store API; assert correct state transition sequence
    - _Requirements: 3.1–3.5, 3.11_

  - [ ]* 14.3 Write integration test for storage write failure (`__tests__/integration/storageWriteFailure.test.ts`)
    - Verify plan store reverts in-memory state and surfaces error on AsyncStorage failure
    - _Requirements: 1.12, 7.5_

- [x] 15. Final checkpoint — Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests use `fast-check` with a minimum of 100 iterations per property; each is tagged `// Feature: run-walk-interval-timer, Property N: <text>`
- Unit tests use Jest + React Native Testing Library
- The `TimerEngine` must use `Date.now()` wall-clock diffing — never rely solely on `setInterval` tick counts
- All storage writes are atomic (single `AsyncStorage.setItem` of the full serialised state array)
- `useSessionStore` is not persisted; session state is fully in-memory

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "2.2", "3.1"] },
    { "id": 1, "tasks": ["2.3", "2.4", "3.2", "3.3", "4.1"] },
    { "id": 2, "tasks": ["4.2", "6.1", "7.1"] },
    { "id": 3, "tasks": ["4.3", "4.4", "4.5", "4.6", "6.2", "7.2"] },
    { "id": 4, "tasks": ["7.3", "7.4", "7.5", "8.1"] },
    { "id": 5, "tasks": ["8.2", "9.1"] },
    { "id": 6, "tasks": ["9.2", "9.3", "9.4", "9.5"] },
    { "id": 7, "tasks": ["11.1"] },
    { "id": 8, "tasks": ["11.2", "11.3", "11.4"] },
    { "id": 9, "tasks": ["12.1", "12.2", "12.3", "13.1"] },
    { "id": 10, "tasks": ["14.1", "14.2", "14.3"] }
  ]
}
```
