/**
 * Unit tests for usePlanStore — core CRUD (task 4.1).
 *
 * AsyncStorage is mocked with an in-memory map so tests run without a
 * React Native environment while still exercising the real store logic.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { WorkoutPlan, IntervalStep, ProgressWeek } from '../../../src/models/types';
import {
  usePlanStore,
  PLANS_STORAGE_KEY,
  WEEKS_STORAGE_KEY,
  LAST_STEP_ERROR,
  getSortedPlans,
} from '../../../src/stores/usePlanStore';

// ─── AsyncStorage mock ────────────────────────────────────────────────────────

jest.mock('@react-native-async-storage/async-storage', () => {
  const store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => store[key] ?? null),
      setItem: jest.fn(async (key: string, value: string) => {
        store[key] = value;
      }),
      removeItem: jest.fn(async (key: string) => {
        delete store[key];
      }),
    },
  };
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

const mockSetItem = AsyncStorage.setItem as jest.Mock;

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

function makeWeek(id: string, name = 'Week 1'): ProgressWeek {
  return { id, name };
}

/** Reset Zustand store to empty state between tests. */
function resetStore() {
  usePlanStore.setState({
    plans: [],
    weeks: [],
    isLoading: false,
    loadError: null,
    weeksLoadError: null,
  });
}

// ─── Test suite ───────────────────────────────────────────────────────────────

beforeEach(() => {
  resetStore();
  jest.clearAllMocks();
  // Default: setItem succeeds
  mockSetItem.mockResolvedValue(undefined);
});

// ── addPlan ──────────────────────────────────────────────────────────────────

describe('addPlan', () => {
  it('adds a plan and persists atomically', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0]).toEqual(plan);
    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      PLANS_STORAGE_KEY,
      JSON.stringify([plan]),
    );
  });

  it('sets loadError to null on success', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    expect(usePlanStore.getState().loadError).toBeNull();
  });

  it('rejects a duplicate name (Requirement 1.1)', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));

    const before = usePlanStore.getState().plans.slice();
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'Morning Run'));

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(1); // no new plan added
    expect(state.loadError).toBeTruthy();
    expect(mockSetItem).toHaveBeenCalledTimes(1); // only the first write
    expect(state.plans).toEqual(before);
  });

  it('allows plans with different names', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'Evening Walk'));

    expect(usePlanStore.getState().plans).toHaveLength(2);
  });

  it('rejects a plan with no steps (Requirement 1.10)', async () => {
    const plan = makePlan('plan-1', 'Empty Plan', []);
    await usePlanStore.getState().addPlan(plan);

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(0);
    expect(state.loadError).toBeTruthy();
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('rolls back in-memory state on storage failure (Requirement 1.12)', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(0); // rolled back
    expect(state.loadError).toBeTruthy();
  });

  it('performs exactly one setItem call (atomic write)', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('names are case-sensitive — different case is accepted', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'morning run'));
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'Morning Run'));
    expect(usePlanStore.getState().plans).toHaveLength(2);
  });
});

// ── updatePlan ───────────────────────────────────────────────────────────────

describe('updatePlan', () => {
  it('replaces an existing plan by id', async () => {
    const original = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(original);
    jest.clearAllMocks();

    const updated = { ...original, name: 'Updated Run', modifiedAt: Date.now() + 1 };
    await usePlanStore.getState().updatePlan(updated);

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0].name).toBe('Updated Run');
  });

  it('persists atomically on update', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    const updated = { ...plan, name: 'Updated Run' };
    await usePlanStore.getState().updatePlan(updated);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      PLANS_STORAGE_KEY,
      JSON.stringify([updated]),
    );
  });

  it('allows a plan to keep its own name (no self-collision)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    const updated = { ...plan, cycleRepetitions: 3 };
    await usePlanStore.getState().updatePlan(updated);

    expect(usePlanStore.getState().loadError).toBeNull();
    expect(usePlanStore.getState().plans[0].cycleRepetitions).toBe(3);
  });

  it('rejects a name collision with another plan (Requirement 1.1)', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'Evening Walk'));
    jest.clearAllMocks();

    // Try to rename plan-2 to the name of plan-1
    const plan2 = usePlanStore.getState().plans.find(p => p.id === 'plan-2')!;
    await usePlanStore.getState().updatePlan({ ...plan2, name: 'Morning Run' });

    const state = usePlanStore.getState();
    expect(state.loadError).toBeTruthy();
    expect(state.plans.find(p => p.id === 'plan-2')!.name).toBe('Evening Walk'); // unchanged
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('rejects update that would leave the plan with no steps (Requirement 1.10)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().updatePlan({ ...plan, steps: [] });

    const state = usePlanStore.getState();
    expect(state.loadError).toBeTruthy();
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('rolls back in-memory state on storage failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    const updated = { ...plan, name: 'Updated Run' };
    await usePlanStore.getState().updatePlan(updated);

    expect(usePlanStore.getState().plans[0].name).toBe('Morning Run'); // rolled back
    expect(usePlanStore.getState().loadError).toBeTruthy();
  });
});

// ── deletePlan ───────────────────────────────────────────────────────────────

describe('deletePlan', () => {
  it('removes a plan by id', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'Morning Run'));
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'Evening Walk'));
    jest.clearAllMocks();

    await usePlanStore.getState().deletePlan('plan-1');

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(1);
    expect(state.plans[0].id).toBe('plan-2');
  });

  it('persists the updated array atomically', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().deletePlan('plan-1');

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(PLANS_STORAGE_KEY, JSON.stringify([]));
  });

  it('rolls back on storage failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().deletePlan('plan-1');

    expect(usePlanStore.getState().plans).toHaveLength(1); // rolled back
    expect(usePlanStore.getState().loadError).toBeTruthy();
  });

  it('is a no-op for an unknown id', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().deletePlan('does-not-exist');

    expect(usePlanStore.getState().plans).toHaveLength(1); // unchanged
    // Still writes (empty filter produces same array), which is acceptable
  });
});

// ── deleteStep ───────────────────────────────────────────────────────────────

describe('deleteStep', () => {
  it('removes a step when more than one step exists', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().deleteStep('plan-1', 's1');

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.steps).toHaveLength(1);
    expect(updated.steps[0].id).toBe('s2');
  });

  it('persists atomically after step deletion', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().deleteStep('plan-1', 's1');

    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('rejects deletion of the last remaining step (Requirement 1.11)', async () => {
    const plan = makePlan('plan-1', 'Solo Step', [makeStep('s1')]);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().deleteStep('plan-1', 's1');

    const state = usePlanStore.getState();
    expect(state.loadError).toBe(LAST_STEP_ERROR);
    expect(state.plans.find(p => p.id === 'plan-1')!.steps).toHaveLength(1); // unchanged
    expect(mockSetItem).not.toHaveBeenCalled(); // no write attempted
  });

  it('updates modifiedAt when a step is deleted', async () => {
    const earlier = Date.now() - 10_000;
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan: WorkoutPlan = { ...makePlan('plan-1', 'Intervals', steps), modifiedAt: earlier };
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().deleteStep('plan-1', 's1');

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.modifiedAt).toBeGreaterThan(earlier);
  });

  it('rolls back on storage failure', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().deleteStep('plan-1', 's1');

    const state = usePlanStore.getState();
    expect(state.plans.find(p => p.id === 'plan-1')!.steps).toHaveLength(2); // rolled back
    expect(state.loadError).toBeTruthy();
  });

  it('does nothing when planId is not found', async () => {
    await usePlanStore.getState().deleteStep('no-such-plan', 'step-1');
    expect(mockSetItem).not.toHaveBeenCalled();
  });
});

// ── duplicatePlan ─────────────────────────────────────────────────────────────

describe('duplicatePlan', () => {
  it('creates a copy with the same steps content (Requirement 2.3)', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Morning Run', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().duplicatePlan('plan-1');

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(2);

    const copy = state.plans[1];
    expect(copy.steps).toHaveLength(2);
    expect(copy.steps[0].label).toBe('Run');
    expect(copy.steps[1].label).toBe('Walk');
    expect(copy.steps[0].durationSeconds).toBe(steps[0].durationSeconds);
  });

  it('assigns a new UUID to the duplicate plan', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().duplicatePlan('plan-1');

    const state = usePlanStore.getState();
    expect(state.plans[1].id).not.toBe('plan-1');
  });

  it('assigns new UUIDs to all copied steps', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Morning Run', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().duplicatePlan('plan-1');

    const copy = usePlanStore.getState().plans[1];
    expect(copy.steps[0].id).not.toBe('s1');
    expect(copy.steps[1].id).not.toBe('s2');
    // Step IDs on the copy should be unique from each other too
    expect(copy.steps[0].id).not.toBe(copy.steps[1].id);
  });

  it('names the copy "<name> (copy)" (Requirement 2.3)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().duplicatePlan('plan-1');

    expect(usePlanStore.getState().plans[1].name).toBe('Morning Run (copy)');
  });

  it('appends numeric suffix when "(copy)" name is already taken', async () => {
    const plan  = makePlan('plan-1', 'Morning Run');
    const copy1 = makePlan('plan-2', 'Morning Run (copy)');
    await usePlanStore.getState().addPlan(plan);
    await usePlanStore.getState().addPlan(copy1);
    jest.clearAllMocks();

    await usePlanStore.getState().duplicatePlan('plan-1');

    expect(usePlanStore.getState().plans[2].name).toBe('Morning Run (copy 2)');
  });

  it('keeps incrementing the suffix until a unique name is found', async () => {
    await usePlanStore.getState().addPlan(makePlan('plan-1', 'A'));
    await usePlanStore.getState().addPlan(makePlan('plan-2', 'A (copy)'));
    await usePlanStore.getState().addPlan(makePlan('plan-3', 'A (copy 2)'));
    await usePlanStore.getState().addPlan(makePlan('plan-4', 'A (copy 3)'));
    jest.clearAllMocks();

    await usePlanStore.getState().duplicatePlan('plan-1');

    expect(usePlanStore.getState().plans[4].name).toBe('A (copy 4)');
  });

  it('truncates the copy name to 100 characters', async () => {
    const longName = 'A'.repeat(96); // 96 chars; "(copy)" adds 7 → 103 chars total → truncated
    // Seed the store directly to bypass the 50-char name validation limit,
    // which applies to user input but duplicate names can legitimately exceed it.
    const plan = makePlan('plan-1', longName);
    usePlanStore.setState({ plans: [plan], isLoading: false, loadError: null });
    jest.clearAllMocks();
    mockSetItem.mockResolvedValue(undefined);

    await usePlanStore.getState().duplicatePlan('plan-1');

    const copyName = usePlanStore.getState().plans[1].name;
    expect(copyName.length).toBeLessThanOrEqual(100);
  });

  it('persists the updated plans atomically (one setItem call)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().duplicatePlan('plan-1');

    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('sets loadError to null on success', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().duplicatePlan('plan-1');

    expect(usePlanStore.getState().loadError).toBeNull();
  });

  it('rolls back on storage failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().duplicatePlan('plan-1');

    const state = usePlanStore.getState();
    expect(state.plans).toHaveLength(1); // rolled back — only original remains
    expect(state.loadError).toBeTruthy();
  });

  it('does nothing when planId is not found', async () => {
    await usePlanStore.getState().duplicatePlan('no-such-id');
    expect(usePlanStore.getState().plans).toHaveLength(0);
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('does not mutate the original plan', async () => {
    const steps = [makeStep('s1', 'Run'), makeStep('s2', 'Walk')];
    const plan = makePlan('plan-1', 'Morning Run', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().duplicatePlan('plan-1');

    const original = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(original.name).toBe('Morning Run');
    expect(original.steps[0].id).toBe('s1');
    expect(original.steps[1].id).toBe('s2');
  });
});

// ── reorderSteps ──────────────────────────────────────────────────────────────

describe('reorderSteps', () => {
  it('moves a step from index 0 to index 2 (Requirement 1.6)', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B'), makeStep('s3', 'C')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().reorderSteps('plan-1', 0, 2);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.steps.map(s => s.id)).toEqual(['s2', 's3', 's1']);
  });

  it('moves a step from index 2 to index 0 (backward move)', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B'), makeStep('s3', 'C')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().reorderSteps('plan-1', 2, 0);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.steps.map(s => s.id)).toEqual(['s3', 's1', 's2']);
  });

  it('moves a step one position forward (adjacent swap)', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B'), makeStep('s3', 'C')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().reorderSteps('plan-1', 0, 1);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.steps.map(s => s.id)).toEqual(['s2', 's1', 's3']);
  });

  it('preserves all step IDs after reorder (no steps lost or added)', async () => {
    const steps = [makeStep('s1'), makeStep('s2'), makeStep('s3'), makeStep('s4')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().reorderSteps('plan-1', 1, 3);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.steps).toHaveLength(4);
    const ids = updated.steps.map(s => s.id).sort();
    expect(ids).toEqual(['s1', 's2', 's3', 's4']);
  });

  it('updates modifiedAt after reorder', async () => {
    const earlier = Date.now() - 10_000;
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan: WorkoutPlan = { ...makePlan('plan-1', 'Intervals', steps), modifiedAt: earlier };
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().reorderSteps('plan-1', 0, 1);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.modifiedAt).toBeGreaterThan(earlier);
  });

  it('persists the updated plan atomically (one setItem call)', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().reorderSteps('plan-1', 0, 1);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
  });

  it('sets loadError to null on success', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().reorderSteps('plan-1', 0, 1);

    expect(usePlanStore.getState().loadError).toBeNull();
  });

  it('rolls back on storage failure', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B'), makeStep('s3', 'C')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().reorderSteps('plan-1', 0, 2);

    const state = usePlanStore.getState();
    // Rolled back: original order preserved
    expect(state.plans.find(p => p.id === 'plan-1')!.steps.map(s => s.id))
      .toEqual(['s1', 's2', 's3']);
    expect(state.loadError).toBeTruthy();
  });

  it('is a no-op when from === to', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().reorderSteps('plan-1', 1, 1);

    expect(mockSetItem).not.toHaveBeenCalled();
    expect(usePlanStore.getState().plans.find(p => p.id === 'plan-1')!.steps.map(s => s.id))
      .toEqual(['s1', 's2']);
  });

  it('is a no-op when planId is not found', async () => {
    await usePlanStore.getState().reorderSteps('no-such-plan', 0, 1);
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('is a no-op when from index is out of bounds', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().reorderSteps('plan-1', 5, 0);

    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('is a no-op when to index is out of bounds', async () => {
    const steps = [makeStep('s1', 'A'), makeStep('s2', 'B')];
    const plan = makePlan('plan-1', 'Intervals', steps);
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().reorderSteps('plan-1', 0, 10);

    expect(mockSetItem).not.toHaveBeenCalled();
  });
});

// ── assignToWeek ──────────────────────────────────────────────────────────────

describe('assignToWeek', () => {
  it('assigns a plan to a week (sets weekId, Requirement 2.8)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.weekId).toBe('week-1');
  });

  it('unassigns a plan from a week (sets weekId to null)', async () => {
    const plan: WorkoutPlan = { ...makePlan('plan-1', 'Morning Run'), weekId: 'week-1' };
    usePlanStore.setState({ plans: [plan], weeks: [], isLoading: false, loadError: null, weeksLoadError: null });
    jest.clearAllMocks();
    mockSetItem.mockResolvedValue(undefined);

    await usePlanStore.getState().assignToWeek('plan-1', null);

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.weekId).toBeNull();
  });

  it('updates modifiedAt when assigning to a week', async () => {
    const earlier = Date.now() - 10_000;
    const plan: WorkoutPlan = { ...makePlan('plan-1', 'Morning Run'), modifiedAt: earlier };
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    const updated = usePlanStore.getState().plans.find(p => p.id === 'plan-1')!;
    expect(updated.modifiedAt).toBeGreaterThan(earlier);
  });

  it('persists the plans array atomically to PLANS_STORAGE_KEY (Requirement 2.8)', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem.mock.calls[0][0]).toBe(PLANS_STORAGE_KEY);
  });

  it('rolls back and sets loadError on storage failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    const state = usePlanStore.getState();
    expect(state.plans.find(p => p.id === 'plan-1')!.weekId).toBeNull(); // rolled back
    expect(state.loadError).toBeTruthy();
  });

  it('sets loadError to null on success', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    expect(usePlanStore.getState().loadError).toBeNull();
  });

  it('is a no-op when planId is not found', async () => {
    await usePlanStore.getState().assignToWeek('no-such-plan', 'week-1');
    expect(mockSetItem).not.toHaveBeenCalled();
  });

  it('does not affect other plans in the array', async () => {
    const plan1 = makePlan('plan-1', 'Morning Run');
    const plan2 = makePlan('plan-2', 'Evening Walk');
    await usePlanStore.getState().addPlan(plan1);
    await usePlanStore.getState().addPlan(plan2);
    jest.clearAllMocks();

    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');

    const state = usePlanStore.getState();
    expect(state.plans.find(p => p.id === 'plan-2')!.weekId).toBeNull();
  });
});

// ── addWeek ───────────────────────────────────────────────────────────────────

describe('addWeek', () => {
  it('adds a week to the weeks array (Requirement 2.6)', async () => {
    const week = makeWeek('week-1', 'Week 1');
    await usePlanStore.getState().addWeek(week);

    const state = usePlanStore.getState();
    expect(state.weeks).toHaveLength(1);
    expect(state.weeks[0]).toEqual(week);
  });

  it('persists atomically to WEEKS_STORAGE_KEY', async () => {
    const week = makeWeek('week-1', 'Week 1');
    await usePlanStore.getState().addWeek(week);

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(
      WEEKS_STORAGE_KEY,
      JSON.stringify([week]),
    );
  });

  it('sets weeksLoadError to null on success', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));
    expect(usePlanStore.getState().weeksLoadError).toBeNull();
  });

  it('allows multiple weeks to be added', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));
    await usePlanStore.getState().addWeek(makeWeek('week-2', 'Week 2'));

    expect(usePlanStore.getState().weeks).toHaveLength(2);
  });

  it('rolls back and sets weeksLoadError on storage failure', async () => {
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));

    const state = usePlanStore.getState();
    expect(state.weeks).toHaveLength(0); // rolled back
    expect(state.weeksLoadError).toBeTruthy();
  });

  it('does not affect plans on storage failure', async () => {
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));

    expect(usePlanStore.getState().plans).toHaveLength(1); // plans untouched
  });
});

// ── deleteWeek ────────────────────────────────────────────────────────────────

describe('deleteWeek', () => {
  it('removes a week by id', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));
    await usePlanStore.getState().addWeek(makeWeek('week-2', 'Week 2'));
    jest.clearAllMocks();

    await usePlanStore.getState().deleteWeek('week-1');

    const state = usePlanStore.getState();
    expect(state.weeks).toHaveLength(1);
    expect(state.weeks[0].id).toBe('week-2');
  });

  it('persists the updated weeks array atomically', async () => {
    const week = makeWeek('week-1', 'Week 1');
    await usePlanStore.getState().addWeek(week);
    jest.clearAllMocks();

    await usePlanStore.getState().deleteWeek('week-1');

    expect(mockSetItem).toHaveBeenCalledTimes(1);
    expect(mockSetItem).toHaveBeenCalledWith(WEEKS_STORAGE_KEY, JSON.stringify([]));
  });

  it('sets weeksLoadError to null on success', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));

    await usePlanStore.getState().deleteWeek('week-1');

    expect(usePlanStore.getState().weeksLoadError).toBeNull();
  });

  it('rolls back and sets weeksLoadError on storage failure', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));
    jest.clearAllMocks();
    mockSetItem.mockRejectedValueOnce(new Error('disk full'));

    await usePlanStore.getState().deleteWeek('week-1');

    const state = usePlanStore.getState();
    expect(state.weeks).toHaveLength(1); // rolled back
    expect(state.weeksLoadError).toBeTruthy();
  });

  it('is a no-op for an unknown id (week array unchanged)', async () => {
    await usePlanStore.getState().addWeek(makeWeek('week-1', 'Week 1'));
    jest.clearAllMocks();

    await usePlanStore.getState().deleteWeek('no-such-week');

    expect(usePlanStore.getState().weeks).toHaveLength(1); // unchanged
  });

  it('a deleted week can still hold plans (plans not affected)', async () => {
    const week = makeWeek('week-1', 'Week 1');
    const plan = makePlan('plan-1', 'Morning Run');
    await usePlanStore.getState().addPlan(plan);
    await usePlanStore.getState().addWeek(week);
    await usePlanStore.getState().assignToWeek('plan-1', 'week-1');
    jest.clearAllMocks();

    // Delete the week — plans' weekId is not automatically cleared
    await usePlanStore.getState().deleteWeek('week-1');

    // Plans still hold reference; UI layer is responsible for handling orphaned weekIds
    expect(usePlanStore.getState().plans.find(p => p.id === 'plan-1')!.weekId).toBe('week-1');
    expect(usePlanStore.getState().weeks).toHaveLength(0);
  });
});

// ── getSortedPlans ────────────────────────────────────────────────────────────

describe('getSortedPlans', () => {
  it('returns plans sorted by modifiedAt descending (Requirement 2.1)', () => {
    const plans = [
      { ...makePlan('plan-1', 'A'), modifiedAt: 1000 },
      { ...makePlan('plan-2', 'B'), modifiedAt: 3000 },
      { ...makePlan('plan-3', 'C'), modifiedAt: 2000 },
    ];

    const sorted = getSortedPlans(plans);

    expect(sorted.map(p => p.id)).toEqual(['plan-2', 'plan-3', 'plan-1']);
  });

  it('every adjacent pair satisfies plans[i].modifiedAt >= plans[i+1].modifiedAt', () => {
    const plans = [
      { ...makePlan('p1', 'A'), modifiedAt: 500 },
      { ...makePlan('p2', 'B'), modifiedAt: 100 },
      { ...makePlan('p3', 'C'), modifiedAt: 800 },
      { ...makePlan('p4', 'D'), modifiedAt: 300 },
      { ...makePlan('p5', 'E'), modifiedAt: 600 },
    ];

    const sorted = getSortedPlans(plans);

    for (let i = 0; i < sorted.length - 1; i++) {
      expect(sorted[i].modifiedAt).toBeGreaterThanOrEqual(sorted[i + 1].modifiedAt);
    }
  });

  it('returns an empty array when input is empty', () => {
    expect(getSortedPlans([])).toEqual([]);
  });

  it('returns a single-element array unchanged', () => {
    const plan = makePlan('p1', 'Solo');
    expect(getSortedPlans([plan])).toEqual([plan]);
  });

  it('does not mutate the original array', () => {
    const plans = [
      { ...makePlan('p1', 'A'), modifiedAt: 100 },
      { ...makePlan('p2', 'B'), modifiedAt: 500 },
    ];
    const originalOrder = plans.map(p => p.id);

    getSortedPlans(plans);

    expect(plans.map(p => p.id)).toEqual(originalOrder);
  });

  it('handles plans with equal modifiedAt (stable ordering by identity)', () => {
    const ts = Date.now();
    const plans = [
      { ...makePlan('p1', 'A'), modifiedAt: ts },
      { ...makePlan('p2', 'B'), modifiedAt: ts },
    ];

    const sorted = getSortedPlans(plans);

    // Both plans present, adjacent pair satisfies >=
    expect(sorted).toHaveLength(2);
    expect(sorted[0].modifiedAt).toBeGreaterThanOrEqual(sorted[1].modifiedAt);
  });
});
