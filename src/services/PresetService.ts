import { WorkoutPlan, IntervalStep } from '../models/types';

/**
 * Generates a RFC 4122 version-4 UUID without any external dependency.
 * Uses Math.random() which is sufficient for local ID generation on-device.
 */
function uuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Service that owns built-in preset plan definitions.
 *
 * Presets are never written to the user plan store; copying a preset creates
 * a brand-new WorkoutPlan with a fresh uuid.
 */
export interface PresetService {
  /** Returns an immutable array of all built-in preset plans. */
  getAll(): ReadonlyArray<WorkoutPlan>;

  /**
   * Creates an independent user-owned copy of the preset identified by
   * `presetId`. The copy has:
   *   - a fresh uuid
   *   - a unique name derived from the original (≤ 100 chars)
   *   - `isPreset: false`
   *   - deep-copied steps (each with a fresh uuid)
   *   - fresh `createdAt` / `modifiedAt` timestamps
   *
   * The original preset object is never mutated.
   *
   * @throws {Error} if `presetId` does not match any known preset.
   */
  copyAsUserPlan(presetId: string): WorkoutPlan;
}

// ---------------------------------------------------------------------------
// Couch to 5K – Week 1 preset definition
// 8 alternating steps: 60 s Run / 90 s Walk, each repeated once (×1),
// the whole cycle run once (cycleRepetitions: 1).
// All step and cycle counts are set as required by Requirement 8.1.
// ---------------------------------------------------------------------------

const C25K_WEEK1_STEPS: ReadonlyArray<IntervalStep> = Object.freeze(
  Array.from({ length: 8 }, (_, i): IntervalStep =>
    Object.freeze({
      id: `preset-c25k-w1-step-${i + 1}`,
      label: i % 2 === 0 ? 'Run' : 'Walk',
      durationSeconds: i % 2 === 0 ? 60 : 90,
      stepRepetitions: 1,
    }),
  ),
);

const C25K_WEEK1: WorkoutPlan = Object.freeze({
  id: 'preset-c25k-week1',
  name: 'Couch to 5K – Week 1',
  steps: C25K_WEEK1_STEPS as IntervalStep[],
  cycleRepetitions: 1,
  weekId: null,
  createdAt: 0,
  modifiedAt: 0,
  isPreset: true,
});

// Frozen catalogue — add future presets here.
const PRESETS: ReadonlyArray<WorkoutPlan> = Object.freeze([C25K_WEEK1]);

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

class PresetServiceImpl implements PresetService {
  getAll(): ReadonlyArray<WorkoutPlan> {
    return PRESETS;
  }

  copyAsUserPlan(presetId: string): WorkoutPlan {
    const preset = PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      throw new Error(`Preset not found: "${presetId}"`);
    }

    const now = Date.now();

    // Build a unique name capped at DUPLICATE_NAME_MAX (100) chars.
    const rawName = `${preset.name} (copy)`;
    const name = rawName.length > 100 ? rawName.slice(0, 100) : rawName;

    // Deep-copy each step with a fresh uuid so the copy is fully independent.
    const steps: IntervalStep[] = preset.steps.map((step) => ({
      id: uuidV4(),
      label: step.label,
      durationSeconds: step.durationSeconds,
      stepRepetitions: step.stepRepetitions,
    }));

    const copy: WorkoutPlan = {
      id: uuidV4(),
      name,
      steps,
      cycleRepetitions: preset.cycleRepetitions,
      weekId: null,
      createdAt: now,
      modifiedAt: now,
      isPreset: false,
    };

    return copy;
  }
}

/**
 * Singleton instance ready for import throughout the app.
 *
 * @example
 * ```ts
 * import { presetService } from './PresetService';
 *
 * const presets = presetService.getAll();
 * const myPlan  = presetService.copyAsUserPlan('preset-c25k-week1');
 * ```
 */
export const presetService: PresetService = new PresetServiceImpl();
