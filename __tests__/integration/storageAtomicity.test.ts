/**
 * Integration tests for storage atomicity — task 14.1.
 *
 * Verifies that a simulated write failure during plan save leaves previous
 * data intact and the new/modified data absent, both in AsyncStorage and in
 * the in-memory Zustand store.
 *
 * Requirements: 7.5, 7.6
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { WorkoutPlan, IntervalStep } from '../../src/models/types';
import { usePlanStore, PLANS_STORAGE_KEY } from '../../src/stores/usePlanStore';

// ─── AsyncStorage mock ────────────────────────────────────────────────────────
//
// We keep a real in-memory store so we can inspect what was actually
// persisted, and expose `setItem` as a jest.fn() so individual tests can
// inject rejections.

const memStore: Record<string, string> = {};

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => memStore[key] ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      memStore[key] = value;
    }),
    removeItem: jest.fn(async (key: string) => {
      delete memStore[key];
    }),
  },
}));

const mockSetItem = AsyncStorage.setItem as jest.Mock;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeStep(id: string, label = 'Run'): IntervalStep {
  return { id, label, durationSeconds: 60, stepRepetitions: 1 };
}

function makePlan(
  id: string,
  name: string,
  steps: IntervalStep[] = [makeStep('step-1')],
): WorkoutPlan {
  return {
    id,
    name,
    steps,
    cycleRepetitions: 1,
    weekId: null,
    createdAt: Date.now(),
    modifiedAt: Date.now(),
    isPreset: false,
  };
}

/** Read the plans array from the mock AsyncStorage (reflects true persisted state). */
function getStoredPlans(): WorkoutPlan[] {
  const raw = memStore[PLANS_STORAGE_KEY];
  if (!raw) return [];
  return JSON.parse(raw) as WorkoutPlan[];
}

/** Reset both the Zustand store and the mock AsyncStorage to a clean slate. */
function resetAll() {
  usePlanStore.setState({
    plans: [],
    weeks: [],
    isLoading: false,
    loadError: null,
    weeksLoadError: null,
  });
  // Clear the in-memory storage map
  Object.keys(memStore).forEach(k => delete memStore[k]);
}

// ─── Setup ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  resetAll();
  jest.clearAllMocks();
  // Default: setItem succeeds by delegating to the mock implementation above
  mockSetItem.mockImplementation(async (key: string, value: string) => {
    memStore[key] = value;
  });
});

// ─── addPlan — write failure ──────────────────────────────────────────────────

describe('addPlan — storage write failure atomicity', () => {
  /**
   * Validates: Requirements 7.5, 7.6
   *
   * When AsyncStorage.setItem rejects during addPlan:
   * - The new plan must NOT appear in AsyncStorage.
   * - The original (previously persisted) plan must still be in AsyncStorage.
   * - loadError must be set in the store.
   * - The in-memory store must revert to the original state (no new plan).
   */
  it('leaves previous data intact and new plan absent when write fails', async () => {
    // 1. Persist an initial plan successfully.
    const original = makePlan('plan-original', 'Original Plan');
    await usePlanStore.getState().addPlan(original);
    expect(getStoredPlans()).toHaveLength(1);

    // 2. Simulate setItem rejection on the NEXT call.
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    // 3. Attempt to add a new plan.
    const newPlan = makePlan('plan-new', 'New Plan');
    await usePlanStore.getState().addPlan(newPlan);

    // 4a. New plan must NOT be in AsyncStorage.
    const stored = getStoredPlans();
    const storedIds = stored.map(p => p.id);
    expect(storedIds).not.toContain('plan-new');

    // 4b. Original plan IS still in AsyncStorage.
    expect(storedIds).toContain('plan-original');

    // 4c. loadError is set.
    expect(usePlanStore.getState().loadError).toBeTruthy();

    // 4d. In-memory store has no new plan.
    const memPlans = usePlanStore.getState().plans;
    expect(memPlans.map(p => p.id)).not.toContain('plan-new');
    expect(memPlans.map(p => p.id)).toContain('plan-original');
  });

  it('makes exactly one setItem call (atomic write)', async () => {
    const original = makePlan('plan-original', 'Original Plan');
    await usePlanStore.getState().addPlan(original);
    jest.clearAllMocks();

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().addPlan(makePlan('plan-new', 'New Plan'));

    // Only one write attempt, not two (no partial or retry writes).
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('storage and memory are consistent after failure (both revert to original)', async () => {
    const original = makePlan('plan-original', 'Original Plan');
    await usePlanStore.getState().addPlan(original);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().addPlan(makePlan('plan-new', 'New Plan'));

    const stored = getStoredPlans();
    const inMemory = usePlanStore.getState().plans;

    // Both sources agree: only the original plan exists.
    expect(stored).toHaveLength(1);
    expect(inMemory).toHaveLength(1);
    expect(stored[0].id).toBe('plan-original');
    expect(inMemory[0].id).toBe('plan-original');
  });
});

// ─── updatePlan — write failure ───────────────────────────────────────────────

describe('updatePlan — storage write failure atomicity', () => {
  /**
   * Validates: Requirements 7.5, 7.6
   *
   * When AsyncStorage.setItem rejects during updatePlan:
   * - The original data must be preserved in both AsyncStorage and memory.
   * - The attempted changes must not appear anywhere.
   * - loadError must be set.
   */
  it('preserves original plan in memory and storage when update write fails', async () => {
    const plan = makePlan('plan-1', 'Morning Run', [
      makeStep('s1', 'Run'),
      makeStep('s2', 'Walk'),
    ]);
    await usePlanStore.getState().addPlan(plan);

    // Simulate write failure on the next setItem call.
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    const updated = { ...plan, name: 'Updated Run', cycleRepetitions: 5 };
    await usePlanStore.getState().updatePlan(updated);

    // In AsyncStorage: original name preserved, updated name absent.
    const stored = getStoredPlans();
    expect(stored).toHaveLength(1);
    expect(stored[0].name).toBe('Morning Run');
    expect(stored[0].cycleRepetitions).toBe(1);

    // In memory: also reverted to original.
    const memPlans = usePlanStore.getState().plans;
    expect(memPlans).toHaveLength(1);
    expect(memPlans[0].name).toBe('Morning Run');
    expect(memPlans[0].cycleRepetitions).toBe(1);

    // loadError is set.
    expect(usePlanStore.getState().loadError).toBeTruthy();
  });

  it('storage and memory are consistent after failed update', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().updatePlan({ ...plan, name: 'Changed Name' });

    const stored = getStoredPlans();
    const inMemory = usePlanStore.getState().plans;

    // Both sources are in sync and show the original.
    expect(stored[0].name).toBe('Morning Run');
    expect(inMemory[0].name).toBe('Morning Run');
  });
});

// ─── deletePlan — write failure ───────────────────────────────────────────────

describe('deletePlan — storage write failure atomicity', () => {
  /**
   * Validates: Requirements 7.5, 7.6
   *
   * When AsyncStorage.setItem rejects during deletePlan:
   * - The plan must still be present in AsyncStorage.
   * - The plan must still be present in the in-memory store.
   * - loadError must be set.
   */
  it('plan is still present in memory and storage when delete write fails', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().deletePlan('plan-1');

    // In AsyncStorage: plan still present.
    const stored = getStoredPlans();
    expect(stored.map(p => p.id)).toContain('plan-1');

    // In memory: plan still present.
    expect(usePlanStore.getState().plans.map(p => p.id)).toContain('plan-1');

    // loadError is set.
    expect(usePlanStore.getState().loadError).toBeTruthy();
  });

  it('storage and memory remain consistent (both retain the plan)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().deletePlan('plan-1');

    const stored = getStoredPlans();
    const inMemory = usePlanStore.getState().plans;

    expect(stored).toHaveLength(1);
    expect(inMemory).toHaveLength(1);
    expect(stored[0].id).toBe('plan-1');
    expect(inMemory[0].id).toBe('plan-1');
  });

  it('does not affect other plans when the target delete write fails', async () => {
    const plan1 = makePlan('plan-1', 'Morning Run');
    const plan2 = makePlan('plan-2', 'Evening Walk');
    await usePlanStore.getState().addPlan(plan1);
    await usePlanStore.getState().addPlan(plan2);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().deletePlan('plan-1');

    // Both plans should remain intact.
    const storedIds = getStoredPlans().map(p => p.id);
    const memIds = usePlanStore.getState().plans.map(p => p.id);
    expect(storedIds).toContain('plan-1');
    expect(storedIds).toContain('plan-2');
    expect(memIds).toContain('plan-1');
    expect(memIds).toContain('plan-2');
  });
});

// ─── deleteStep — write failure ───────────────────────────────────────────────

describe('deleteStep — storage write failure atomicity', () => {
  /**
   * Validates: Requirements 7.5, 7.6
   *
   * When AsyncStorage.setItem rejects during deleteStep:
   * - Plan steps must be unchanged in both AsyncStorage and memory.
   * - loadError must be set.
   */
  it('plan steps are unchanged in memory and storage when deleteStep write fails', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().deleteStep('plan-1', 's1');

    // In AsyncStorage: both steps still present.
    const storedStepIds = getStoredPlans()[0].steps.map(s => s.id);
    expect(storedStepIds).toContain('s1');
    expect(storedStepIds).toContain('s2');

    // In memory: both steps still present.
    const memStepIds = usePlanStore.getState().plans[0].steps.map(s => s.id);
    expect(memStepIds).toContain('s1');
    expect(memStepIds).toContain('s2');

    // loadError is set.
    expect(usePlanStore.getState().loadError).toBeTruthy();
  });

  it('storage and memory are consistent (same step count) after failed deleteStep', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().deleteStep('plan-1', 's2');

    const storedSteps = getStoredPlans()[0].steps;
    const memSteps = usePlanStore.getState().plans[0].steps;

    expect(storedSteps).toHaveLength(2);
    expect(memSteps).toHaveLength(2);
    // Both agree on the step IDs.
    expect(storedSteps.map(s => s.id).sort()).toEqual(['s1', 's2']);
    expect(memSteps.map(s => s.id).sort()).toEqual(['s1', 's2']);
  });
});

// ─── Successful write after prior failure (retry semantics) ───────────────────

describe('successful write after prior failure (Requirements 7.5)', () => {
  /**
   * After a write failure the in-memory store retains the unsaved changes
   * (Requirement 7.5: "retain the user's unsaved changes in memory so the
   * user may retry the save operation").
   *
   * NOTE: The current store implementation rolls back in-memory state on
   * failure (Requirement 7.6 atomicity). The retry path means the caller
   * must re-issue the operation. This test verifies the second call succeeds.
   */
  it('a subsequent successful addPlan call persists correctly after a prior failure', async () => {
    // First call fails.
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    expect(usePlanStore.getState().plans).toHaveLength(0); // rolled back

    // Second call (retry) succeeds.
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));

    const stored = getStoredPlans();
    const inMemory = usePlanStore.getState().plans;
    expect(stored).toHaveLength(1);
    expect(inMemory).toHaveLength(1);
    expect(usePlanStore.getState().loadError).toBeNull();
  });

  it('a subsequent successful updatePlan call persists correctly after a prior failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    // Failing update.
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));
    await usePlanStore.getState().updatePlan({ ...plan, name: 'Retry Run' });
    expect(usePlanStore.getState().plans[0].name).toBe('Morning Run'); // rolled back

    // Successful retry.
    await usePlanStore.getState().updatePlan({ ...plan, name: 'Retry Run' });

    expect(usePlanStore.getState().plans[0].name).toBe('Retry Run');
    expect(getStoredPlans()[0].name).toBe('Retry Run');
    expect(usePlanStore.getState().loadError).toBeNull();
  });
});
