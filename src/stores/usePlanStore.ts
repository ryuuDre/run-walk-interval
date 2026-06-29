/**
 * usePlanStore — Zustand store for workout plan CRUD with AsyncStorage persistence.
 *
 * Writes are atomic: the full plans array is serialised in a single
 * AsyncStorage.setItem call. On failure the previous in-memory state is
 * restored and loadError is set.
 *
 * Requirements: 1.1, 1.6, 1.7, 1.9, 1.10, 1.11, 1.12, 2.3, 2.6, 2.7, 2.8, 7.2, 7.5, 7.6
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { WorkoutPlan, ProgressWeek } from '../models/types';
import { validatePlanName } from '../utils/validation';
import { DUPLICATE_NAME_MAX } from '../constants/validation';

/**
 * Generates a RFC 4122 version-4 UUID using Math.random().
 * Matches the same approach used in PresetService.ts.
 */
function uuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** Storage key used for the plans array (Requirement 7.2). */
export const PLANS_STORAGE_KEY = '@rwit/plans';

/** Storage key used for the weeks array (Requirement 2.6). */
export const WEEKS_STORAGE_KEY = '@rwit/weeks';

/** Error shown when the last remaining step deletion is attempted. */
export const LAST_STEP_ERROR =
  'At least one interval step is required. Cannot delete the last step.';

// ─── State shape ─────────────────────────────────────────────────────────────

interface PlanStoreState {
  plans: WorkoutPlan[];
  weeks: ProgressWeek[];
  isLoading: boolean;
  loadError: string | null;
  weeksLoadError: string | null;
}

// ─── Actions ─────────────────────────────────────────────────────────────────

interface PlanStoreActions {
  /**
   * Load plans and weeks from AsyncStorage on app launch (Requirement 7.3).
   * On failure: sets loadError and presents empty list (Requirement 7.4).
   */
  hydrate(): Promise<void>;

  /**
   * Add a new plan.
   * - Enforces unique name (Requirement 1.1).
   * - Atomically persists the updated array (Requirements 1.9, 7.6).
   * - On storage failure: restores previous state, sets loadError (Requirement 1.12, 7.5).
   */
  addPlan(plan: WorkoutPlan): Promise<void>;

  /**
   * Replace an existing plan by id.
   * - Enforces unique name among OTHER plans (Requirement 1.1, 1.8).
   * - Same atomic write / rollback semantics as addPlan.
   */
  updatePlan(plan: WorkoutPlan): Promise<void>;

  /**
   * Delete a plan by id.
   * - Atomically persists the updated array.
   * - On storage failure: restores previous state, sets loadError.
   */
  deletePlan(id: string): Promise<void>;

  /**
   * Remove a single step from a plan.
   * - Rejects (sets loadError, no state change) when only one step remains
   *   (Requirements 1.7, 1.11).
   * - Atomically persists on success.
   */
  deleteStep(planId: string, stepId: string): Promise<void>;

  /**
   * Duplicate a plan by id.
   * - Copies all steps; each step gets a fresh UUID.
   * - The new plan gets a fresh UUID and a unique auto-generated name ≤ 100 chars.
   *   Name format: "<original name> (copy)", with numeric suffix if needed.
   * - Atomically persists on success (Requirement 2.3).
   */
  duplicatePlan(id: string): Promise<void>;

  /**
   * Move the step at index `from` to index `to` within a plan.
   * - All other steps adjust their position accordingly.
   * - Updates `modifiedAt` on the plan and persists atomically (Requirement 1.6).
   */
  reorderSteps(planId: string, from: number, to: number): Promise<void>;

  /**
   * Assign (or un-assign) a plan to a Progress Week.
   * - Sets plan.weekId = weekId and plan.modifiedAt = Date.now().
   * - Persists the full plans array atomically to PLANS_STORAGE_KEY.
   * - On failure: reverts state and sets loadError (Requirements 2.8, 7.5, 7.6).
   */
  assignToWeek(planId: string, weekId: string | null): Promise<void>;

  /**
   * Add a new Progress Week.
   * - Appends to the weeks array and persists atomically to WEEKS_STORAGE_KEY.
   * - On failure: reverts state and sets weeksLoadError (Requirement 2.6).
   */
  addWeek(week: ProgressWeek): Promise<void>;

  /**
   * Delete a Progress Week by id.
   * - Removes from the weeks array and persists atomically to WEEKS_STORAGE_KEY.
   * - On failure: reverts state and sets weeksLoadError (Requirement 2.6).
   */
  deleteWeek(id: string): Promise<void>;
}

// ─── Combined store type ──────────────────────────────────────────────────────

export type PlanStore = PlanStoreState & PlanStoreActions;

// ─── Atomic write helper ──────────────────────────────────────────────────────

/**
 * Serialise `newPlans` and write to AsyncStorage in one call.
 * Returns `true` on success, `false` on failure (the caller is responsible
 * for rollback).
 */
async function atomicWrite(newPlans: WorkoutPlan[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(PLANS_STORAGE_KEY, JSON.stringify(newPlans));
    return true;
  } catch {
    return false;
  }
}

/**
 * Serialise `newWeeks` and write to AsyncStorage in one call.
 * Returns `true` on success, `false` on failure.
 */
async function atomicWriteWeeks(newWeeks: ProgressWeek[]): Promise<boolean> {
  try {
    await AsyncStorage.setItem(WEEKS_STORAGE_KEY, JSON.stringify(newWeeks));
    return true;
  } catch {
    return false;
  }
}

// ─── Selector helpers ─────────────────────────────────────────────────────────

/**
 * Returns a new array of plans sorted by `modifiedAt` descending (most
 * recently modified first). The store's internal `plans` array remains in
 * insertion order; callers use this helper for display purposes.
 *
 * Requirement 2.1: display list ordered by most recently modified date,
 * descending.
 *
 * Property 15: planListSort — for every adjacent pair (plans[i], plans[i+1]),
 * plans[i].modifiedAt >= plans[i+1].modifiedAt.
 */
export function getSortedPlans(plans: WorkoutPlan[]): WorkoutPlan[] {
  return [...plans].sort((a, b) => b.modifiedAt - a.modifiedAt);
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const usePlanStore = create<PlanStore>((set, get) => ({
  // ── Initial state ──────────────────────────────────────────────────────────
  plans: [],
  weeks: [],
  isLoading: false,
  loadError: null,
  weeksLoadError: null,
  // ── hydrate ────────────────────────────────────────────────────────────────
  async hydrate(): Promise<void> {
    set({ isLoading: true, loadError: null });
    try {
      const [plansRaw, weeksRaw] = await Promise.all([
        AsyncStorage.getItem(PLANS_STORAGE_KEY),
        AsyncStorage.getItem(WEEKS_STORAGE_KEY),
      ]);
      const plans: WorkoutPlan[] = plansRaw ? JSON.parse(plansRaw) : [];
      const weeks: ProgressWeek[] = weeksRaw ? JSON.parse(weeksRaw) : [];
      set({ plans, weeks, isLoading: false });
    } catch {
      // Requirement 7.4: show error, present empty list.
      set({
        isLoading: false,
        loadError: 'Failed to load plans. Please restart the app.',
      });
    }
  },

  // ── addPlan ────────────────────────────────────────────────────────────────
  async addPlan(plan: WorkoutPlan): Promise<void> {
    const previous = get().plans;

    // Requirement 1.1: enforce unique name.
    const existingNames = previous.map(p => p.name);
    const nameCheck = validatePlanName(plan.name, existingNames);
    if (!nameCheck.valid) {
      set({ loadError: nameCheck.error ?? 'Invalid plan name.' });
      return;
    }

    // Requirement 1.10: block save if plan has no steps.
    if (!plan.steps || plan.steps.length === 0) {
      set({ loadError: 'A workout plan must have at least one interval step.' });
      return;
    }

    const newPlans = [...previous, plan];

    // Optimistically update in-memory state.
    set({ plans: newPlans, loadError: null });

    // Atomic write (Requirements 1.9, 7.6).
    const ok = await atomicWrite(newPlans);
    if (!ok) {
      // Requirement 1.12 / 7.5: rollback and surface error.
      set({
        plans: previous,
        loadError:
          'Failed to save the plan. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── updatePlan ─────────────────────────────────────────────────────────────
  async updatePlan(plan: WorkoutPlan): Promise<void> {
    const previous = get().plans;

    // Requirement 1.1 / 1.8: exclude THIS plan's current name from the
    // uniqueness check so the plan may keep its own name.
    const existingNames = previous
      .filter(p => p.id !== plan.id)
      .map(p => p.name);

    const nameCheck = validatePlanName(plan.name, existingNames);
    if (!nameCheck.valid) {
      set({ loadError: nameCheck.error ?? 'Invalid plan name.' });
      return;
    }

    // Requirement 1.10: block save if plan has no steps.
    if (!plan.steps || plan.steps.length === 0) {
      set({ loadError: 'A workout plan must have at least one interval step.' });
      return;
    }

    const newPlans = previous.map(p => (p.id === plan.id ? plan : p));

    set({ plans: newPlans, loadError: null });

    const ok = await atomicWrite(newPlans);
    if (!ok) {
      set({
        plans: previous,
        loadError:
          'Failed to save the plan. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── deletePlan ─────────────────────────────────────────────────────────────
  async deletePlan(id: string): Promise<void> {
    const previous = get().plans;
    const newPlans = previous.filter(p => p.id !== id);

    set({ plans: newPlans, loadError: null });

    const ok = await atomicWrite(newPlans);
    if (!ok) {
      set({
        plans: previous,
        loadError:
          'Failed to delete the plan. Please try again.',
      });
    }
  },

  // ── deleteStep ─────────────────────────────────────────────────────────────
  async deleteStep(planId: string, stepId: string): Promise<void> {
    const previous = get().plans;
    const target = previous.find(p => p.id === planId);

    if (!target) {
      // Plan not found — nothing to do.
      return;
    }

    // Requirements 1.7, 1.11: guard against removing the last step.
    if (target.steps.length <= 1) {
      set({ loadError: LAST_STEP_ERROR });
      return;
    }

    const updatedPlan: WorkoutPlan = {
      ...target,
      steps: target.steps.filter(s => s.id !== stepId),
      modifiedAt: Date.now(),
    };

    const newPlans = previous.map(p => (p.id === planId ? updatedPlan : p));

    set({ plans: newPlans, loadError: null });

    const ok = await atomicWrite(newPlans);
    if (!ok) {
      set({
        plans: previous,
        loadError:
          'Failed to delete the step. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── duplicatePlan ──────────────────────────────────────────────────────────
  async duplicatePlan(id: string): Promise<void> {
    const previous = get().plans;
    const source = previous.find(p => p.id === id);

    if (!source) {
      return;
    }

    // Build a unique name ≤ DUPLICATE_NAME_MAX (100) chars (Requirement 2.3).
    // Start with "<name> (copy)", then try "<name> (copy 2)", "(copy 3)", etc.
    const existingNames = new Set(previous.map(p => p.name));

    function buildCandidateName(suffix: string): string {
      const candidate = `${source!.name} ${suffix}`;
      return candidate.length > DUPLICATE_NAME_MAX
        ? candidate.slice(0, DUPLICATE_NAME_MAX)
        : candidate;
    }

    let candidateName = buildCandidateName('(copy)');
    let counter = 2;
    while (existingNames.has(candidateName)) {
      candidateName = buildCandidateName(`(copy ${counter})`);
      counter++;
    }

    const now = Date.now();
    const duplicate: WorkoutPlan = {
      ...source,
      id: uuidV4(),
      name: candidateName,
      steps: source.steps.map(step => ({ ...step, id: uuidV4() })),
      createdAt: now,
      modifiedAt: now,
    };

    const newPlans = [...previous, duplicate];
    set({ plans: newPlans, loadError: null });

    const ok = await atomicWrite(newPlans);
    if (!ok) {
      set({
        plans: previous,
        loadError:
          'Failed to duplicate the plan. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── reorderSteps ───────────────────────────────────────────────────────────
  async reorderSteps(planId: string, from: number, to: number): Promise<void> {
    const previous = get().plans;
    const target = previous.find(p => p.id === planId);

    if (!target) {
      return;
    }

    // Clamp indices to valid range — silently ignore out-of-bound calls.
    const len = target.steps.length;
    if (
      from < 0 || from >= len ||
      to   < 0 || to   >= len ||
      from === to
    ) {
      return;
    }

    // Standard splice-based move: remove from `from`, insert at `to`.
    const reordered = [...target.steps];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);

    const updatedPlan: WorkoutPlan = {
      ...target,
      steps: reordered,
      modifiedAt: Date.now(),
    };

    const newPlans = previous.map(p => (p.id === planId ? updatedPlan : p));
    set({ plans: newPlans, loadError: null });

    const ok = await atomicWrite(newPlans);
    if (!ok) {
      set({
        plans: previous,
        loadError:
          'Failed to reorder steps. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── assignToWeek ───────────────────────────────────────────────────────────
  async assignToWeek(planId: string, weekId: string | null): Promise<void> {
    const previous = get().plans;
    const target = previous.find(p => p.id === planId);

    if (!target) {
      return;
    }

    const updatedPlan: WorkoutPlan = {
      ...target,
      weekId,
      modifiedAt: Date.now(),
    };

    const newPlans = previous.map(p => (p.id === planId ? updatedPlan : p));
    set({ plans: newPlans, loadError: null });

    // Atomic write (Requirement 2.8, 7.6).
    const ok = await atomicWrite(newPlans);
    if (!ok) {
      // Revert and surface error (Requirement 7.5).
      set({
        plans: previous,
        loadError:
          'Failed to update plan grouping. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── addWeek ────────────────────────────────────────────────────────────────
  async addWeek(week: ProgressWeek): Promise<void> {
    const previous = get().weeks;
    const newWeeks = [...previous, week];

    set({ weeks: newWeeks, weeksLoadError: null });

    // Atomic write to the separate weeks key (Requirement 2.6).
    const ok = await atomicWriteWeeks(newWeeks);
    if (!ok) {
      set({
        weeks: previous,
        weeksLoadError:
          'Failed to save the week. Your changes are kept in memory — please try again.',
      });
    }
  },

  // ── deleteWeek ─────────────────────────────────────────────────────────────
  async deleteWeek(id: string): Promise<void> {
    const previous = get().weeks;
    const newWeeks = previous.filter(w => w.id !== id);

    set({ weeks: newWeeks, weeksLoadError: null });

    const ok = await atomicWriteWeeks(newWeeks);
    if (!ok) {
      set({
        weeks: previous,
        weeksLoadError:
          'Failed to delete the week. Please try again.',
      });
    }
  },
}));
