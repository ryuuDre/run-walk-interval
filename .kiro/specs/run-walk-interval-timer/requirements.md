# Requirements Document

## Introduction

A React Native Android application for run-walk interval training. Users create structured workout plans composed of timed interval steps (e.g., run 2 minutes, walk 2 minutes) with configurable repetition counts. The app guides users through workouts using haptic (vibration) feedback at every transition, so users can keep the phone in hand without looking at the screen. Users can save and reuse workout plans and progress week-over-week (e.g., Couch to 5K-style programs).

## Glossary

- **App**: The React Native Android run-walk interval timer application.
- **Workout_Plan**: A named, ordered list of Interval_Steps and an optional repeat count for the whole cycle.
- **Interval_Step**: A single timed phase within a Workout_Plan, defined by a label (e.g., "Run" or "Walk"), a duration in minutes and seconds, and a per-step repetition count.
- **Session**: A single active execution of a Workout_Plan from start to finish.
- **Timer**: The App's countdown engine that tracks elapsed and remaining time for the current Interval_Step.
- **Transition**: The moment the Timer reaches zero for an Interval_Step and the next Interval_Step begins.
- **Vibration_Notification**: A haptic feedback pulse emitted by the device at a Transition or at the end of a Session.
- **Step_Repetition**: The number of times a single Interval_Step repeats before advancing to the next step in the sequence.
- **Cycle_Repetition**: The number of times the entire ordered sequence of Interval_Steps repeats before the Session ends.
- **Progress_Week**: A named grouping of Workout_Plans representing a week in a multi-week training program.

---

## Requirements

### Requirement 1: Workout Plan Creation

**User Story:** As a runner, I want to create a named workout plan with ordered interval steps, so that I can define my training structure once and reuse it.

#### Acceptance Criteria

1. IF the user enters a name that is 1–50 characters AND is unique among all Workout_Plans stored on device, THEN THE App SHALL permit creation of the Workout_Plan.
2. THE App SHALL allow a Workout_Plan to contain between 1 and 20 Interval_Steps in user-defined order.
3. WHEN the user adds an Interval_Step, THE App SHALL require a label of 1–30 characters, a duration, and a Step_Repetition count of 1–99.
4. THE App SHALL allow the user to set a duration for each Interval_Step in whole minutes (0–99) and whole seconds (0–59), with a combined minimum total duration of 1 second.
5. THE App SHALL allow the user to set a Cycle_Repetition count of 1–99 for each Workout_Plan.
6. THE App SHALL allow the user to reorder Interval_Steps within a Workout_Plan.
7. THE App SHALL allow the user to delete an Interval_Step from a Workout_Plan, provided at least one Interval_Step will remain after deletion.
8. WHEN the user edits an existing Interval_Step, THE App SHALL apply the same validation constraints as creation and reject the edit with an error message if any constraint is violated.
9. WHEN the user saves a Workout_Plan, THE App SHALL persist the Workout_Plan to local device storage.
10. IF the user attempts to save a Workout_Plan with no Interval_Steps, THEN THE App SHALL display a validation error and prevent saving.
11. IF the user attempts to delete the last remaining Interval_Step in a Workout_Plan, THEN THE App SHALL preserve the step and display an error message indicating at least one step is required.
12. IF local storage write fails when the user saves a Workout_Plan, THEN THE App SHALL display an error message and retain the unsaved changes in memory so the user may retry.

---

### Requirement 2: Workout Plan Management

**User Story:** As a runner, I want to browse, edit, duplicate, and delete my saved workout plans, so that I can manage my training library and build weekly progressions.

#### Acceptance Criteria

1. THE App SHALL display a list of all saved Workout_Plans sorted by most recently modified date, descending.
2. WHEN the user selects a Workout_Plan from the list, THE App SHALL present two options: start a Session or edit the plan.
3. WHEN the user duplicates a Workout_Plan, THE App SHALL create a new plan with the same Interval_Steps and a new unique name that does not exceed 100 characters.
4. WHEN the user requests deletion of a Workout_Plan, THE App SHALL display a confirmation prompt before permanently removing the plan from local storage.
5. IF the user confirms deletion of the last remaining Workout_Plan, THEN THE App SHALL display an empty state screen indicating no plans exist and prompt the user to create a new plan.
6. THE App SHALL allow the user to organise Workout_Plans into named Progress_Week groups, where each group name is 1–50 characters.
7. IF a Progress_Week group exists, THEN THE App SHALL display its label in the plan list, even when the group contains no Workout_Plans.
8. WHEN the user assigns a Workout_Plan to a Progress_Week, THE App SHALL immediately update the plan's grouping in local storage.

---

### Requirement 3: Session Execution and Timer

**User Story:** As a runner, I want the app to run through my interval steps automatically, so that I can focus on running without interacting with the phone.

#### Acceptance Criteria

1. WHEN the user starts a Session, THE Timer SHALL begin counting down the duration of the first Interval_Step immediately.
2. WHEN the Timer reaches zero for an Interval_Step and the remaining Step_Repetition count is greater than zero, THE Timer SHALL restart for the same Interval_Step and decrement the remaining Step_Repetition count by 1.
3. WHEN the Timer reaches zero for an Interval_Step and the remaining Step_Repetition count is zero, THE Timer SHALL immediately begin counting down the next Interval_Step in sequence.
4. WHEN the Timer completes all Interval_Steps in a cycle and the remaining Cycle_Repetition count is greater than zero, THE Timer SHALL restart from the first Interval_Step and decrement the remaining Cycle_Repetition count by 1.
5. WHEN all Interval_Steps and all Cycle_Repetitions are complete, THE App SHALL end the Session and navigate to a Session Summary screen showing total elapsed time.
6. WHILE a Session is active, THE App SHALL display the current Interval_Step label, remaining time in MM:SS format, current step repetition progress (e.g., "Step 2/3"), and current cycle repetition progress (e.g., "Cycle 1/7").
7. WHILE a Session is active and not paused, THE App SHALL keep the screen on and prevent device sleep.
8. WHILE a Session is paused, THE App SHALL prevent device sleep but allow the screen to turn off.
9. WHEN the user taps the pause button, THE Timer SHALL stop counting down and THE App SHALL display pause and resume controls in a fixed location on the session screen.
10. WHEN the user resumes a paused Session, THE Timer SHALL continue from the remaining time at the exact point of pause.
11. WHEN the user stops a Session, THE App SHALL discard all in-progress session state and navigate back to the Workout_Plan screen.

---

### Requirement 4: Haptic Transition Notifications

**User Story:** As a runner holding my phone, I want to feel a vibration at every interval transition, so that I know when to switch between running and walking without looking at the screen.

#### Acceptance Criteria

1. WHEN a Transition occurs between two Interval_Steps, THE App SHALL emit a Vibration_Notification consisting of a single 200ms pulse.
2. WHEN a Session ends, THE App SHALL emit a Vibration_Notification of at least 400ms duration or a multi-pulse sequence, measurably distinct from the 200ms Transition Vibration_Notification.
3. WHEN the user pauses a Session, THE App SHALL emit a single 100ms Vibration_Notification pulse, which is shorter and therefore distinct from the Transition Vibration_Notification.
4. WHEN the user resumes a Session, THE App SHALL emit a single 100ms Vibration_Notification pulse, which is shorter and therefore distinct from the Transition Vibration_Notification.
5. THE App SHALL emit all Vibration_Notifications regardless of whether the device ringer or notification sound is muted.
6. IF the device does not support haptic feedback, THEN THE App SHALL display an on-screen alert before the first Interval_Step begins informing the user that vibration is unavailable on this device.
7. WHERE the user has disabled vibration in App settings, THE App SHALL suppress all Vibration_Notifications.

---

### Requirement 5: Countdown Alert Before Transition

**User Story:** As a runner, I want a brief warning vibration a few seconds before each interval ends, so that I can mentally prepare for the upcoming transition.

#### Acceptance Criteria

1. WHEN the Timer has exactly 3 seconds remaining for an Interval_Step, THE App SHALL emit a preparatory Vibration_Notification exactly once, with a duration between 50ms and 150ms and shorter in duration than the Transition Vibration_Notification.
2. WHERE the user has configured a countdown alert threshold between 1 and 10 seconds in App settings, WHEN the Timer reaches that configured threshold remaining for an Interval_Step, THE App SHALL emit the preparatory Vibration_Notification exactly once, with a duration between 50ms and 150ms and shorter in duration than the Transition Vibration_Notification, overriding the default threshold of 3 seconds.
3. WHERE the user has disabled the countdown alert in App settings, THE App SHALL suppress the preparatory Vibration_Notification for all Interval_Steps.
4. IF the total duration of an Interval_Step is less than or equal to the active countdown alert threshold, THEN THE App SHALL suppress the preparatory Vibration_Notification for that Interval_Step.

---

### Requirement 6: App Settings

**User Story:** As a runner, I want to configure vibration behaviour and alert preferences, so that the app suits my training style.

#### Acceptance Criteria

1. THE App SHALL provide a settings screen with controls for: vibration enabled/disabled (default: enabled), countdown alert enabled/disabled (default: enabled), and countdown alert threshold in seconds (default: 3, range: 1–10).
2. WHEN the user modifies a setting, THE App SHALL persist the new value to local device storage within 500ms.
3. IF local storage write fails when persisting a setting, THEN THE App SHALL display an error message and revert the control to its previous value.
4. WHEN a new Session is started, THE App SHALL apply the settings values that were current at the moment the Session began.
5. WHEN the user modifies a setting during an active Session, THE App SHALL apply the updated setting starting from the next Interval_Step.

---

### Requirement 7: Workout Plan Persistence and Data Integrity

**User Story:** As a runner, I want my workout plans to be reliably saved between app sessions, so that I do not have to re-enter them.

#### Acceptance Criteria

1. THE App SHALL persist all Workout_Plans to local device storage in a format that preserves all Workout_Plan fields and their values.
2. WHEN a Workout_Plan is created or modified, THE App SHALL persist the change to local device storage before returning control to the user.
3. WHEN the App is launched, THE App SHALL load all previously saved Workout_Plans from local device storage within 3 seconds.
4. IF local storage read fails on launch, THEN THE App SHALL display an error message and present the user with an empty plan list.
5. IF local storage write fails when saving a Workout_Plan, THEN THE App SHALL display an error message, preserve the previous saved state, and retain the user's unsaved changes in memory so that the user may retry the save operation.
6. THE App SHALL ensure that a Workout_Plan write operation is atomic: either the complete updated plan is saved, or the previous version is preserved.

---

### Requirement 8: Preset and Example Plans

**User Story:** As a beginner runner, I want to start from a ready-made Couch to 5K-style plan, so that I do not have to build a workout from scratch.

#### Acceptance Criteria

1. THE App SHALL ship with at least one built-in preset Workout_Plan consisting of exactly 8 Interval_Steps alternating between 60 seconds run and 90 seconds walk (Couch to 5K Week 1 structure), with all step and cycle counts set.
2. WHEN the user selects a preset Workout_Plan, THE App SHALL create a copy that includes all Interval_Steps, their durations, step repetition counts, and cycle repetition count, without modifying the original preset.
3. IF the copy creation fails, THEN THE App SHALL display an error message and must not persist any partial plan data to local storage.
4. THE App SHALL display all preset Workout_Plans in a section labelled "Preset Plans", visually separated from user-created plans so that no preset appears in the user plan list and no user plan appears in the Preset Plans section.
