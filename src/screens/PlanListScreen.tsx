import React, { useCallback, useLayoutEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SectionList,
  TouchableOpacity,
  Alert,
  Pressable,
  SectionListData,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { usePlanStore, getSortedPlans } from '../stores/usePlanStore';
import { presetService } from '../services/PresetService';
import { WorkoutPlan, ProgressWeek } from '../models/types';

type Props = NativeStackScreenProps<RootStackParamList, 'PlanList'>;

// ─── Section data shapes ──────────────────────────────────────────────────────

type PlanSection = SectionListData<WorkoutPlan, {
  title: string;
  data: WorkoutPlan[];
  isPreset?: boolean;
  isEmpty?: boolean;
}>;

// ─── Per-plan action menu ─────────────────────────────────────────────────────

function showPlanMenu(
  plan: WorkoutPlan,
  onStart: () => void,
  onEdit: () => void,
  onDuplicate: () => void,
  onDelete: () => void,
): void {
  Alert.alert(
    plan.name,
    undefined,
    [
      { text: 'Start', onPress: onStart },
      { text: 'Edit', onPress: onEdit },
      { text: 'Duplicate', onPress: onDuplicate },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            'Delete Plan',
            `Are you sure you want to delete "${plan.name}"?`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: onDelete },
            ],
          );
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ],
  );
}

function showPresetMenu(
  plan: WorkoutPlan,
  onStart: () => void,
  onCopyToMyPlans: () => void,
): void {
  Alert.alert(
    plan.name,
    undefined,
    [
      { text: 'Start', onPress: onStart },
      { text: 'Copy to My Plans', onPress: onCopyToMyPlans },
      { text: 'Cancel', style: 'cancel' },
    ],
  );
}

// ─── Screen ───────────────────────────────────────────────────────────────────

/**
 * PlanListScreen — home screen showing all user plans (sorted by modifiedAt
 * descending, grouped by ProgressWeek) and a "Preset Plans" section.
 *
 * Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 8.4
 */
export default function PlanListScreen({ navigation }: Props): React.JSX.Element {
  const plans = usePlanStore(s => s.plans);
  const weeks = usePlanStore(s => s.weeks);
  const deletePlan = usePlanStore(s => s.deletePlan);
  const duplicatePlan = usePlanStore(s => s.duplicatePlan);
  const addPlan = usePlanStore(s => s.addPlan);

  // ── Gear icon in header (Requirement 8.4 / Settings nav) ──────────────────
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Pressable
          onPress={() => navigation.navigate('Settings')}
          style={styles.gearButton}
          accessibilityLabel="Settings"
          accessibilityRole="button"
        >
          <Text style={styles.gearIcon}>⚙️</Text>
        </Pressable>
      ),
    });
  }, [navigation]);

  // ── User plan handlers ─────────────────────────────────────────────────────

  const handleStart = useCallback(
    (plan: WorkoutPlan) => {
      navigation.navigate('Session', { planId: plan.id });
    },
    [navigation],
  );

  const handleEdit = useCallback(
    (plan: WorkoutPlan) => {
      navigation.navigate('PlanEditor', { planId: plan.id });
    },
    [navigation],
  );

  const handleDuplicate = useCallback(
    (plan: WorkoutPlan) => {
      duplicatePlan(plan.id);
    },
    [duplicatePlan],
  );

  const handleDelete = useCallback(
    (plan: WorkoutPlan) => {
      deletePlan(plan.id);
    },
    [deletePlan],
  );

  const handlePresetCopy = useCallback(
    (plan: WorkoutPlan) => {
      try {
        const copy = presetService.copyAsUserPlan(plan.id);
        addPlan(copy);
      } catch (e) {
        Alert.alert('Error', 'Failed to copy preset. Please try again.');
      }
    },
    [addPlan],
  );

  // ── Build sections ─────────────────────────────────────────────────────────

  // User plans only (not presets), sorted by modifiedAt desc (Requirement 2.1)
  const userPlans = getSortedPlans(plans.filter(p => !p.isPreset));

  // Group by weekId — plans with no weekId go into an "ungrouped" bucket
  const plansByWeek = new Map<string, WorkoutPlan[]>();
  const ungroupedPlans: WorkoutPlan[] = [];

  for (const plan of userPlans) {
    if (plan.weekId) {
      const bucket = plansByWeek.get(plan.weekId) ?? [];
      bucket.push(plan);
      plansByWeek.set(plan.weekId, bucket);
    } else {
      ungroupedPlans.push(plan);
    }
  }

  // Build sections:
  // 1. Per-week sections (Requirement 2.7: show week label even if empty)
  // 2. Ungrouped plans (no section header / plain header)
  // 3. Preset Plans section (Requirement 8.4)
  const sections: PlanSection[] = [];

  for (const week of weeks) {
    sections.push({
      title: week.name,
      data: plansByWeek.get(week.id) ?? [],
      isPreset: false,
    });
  }

  if (ungroupedPlans.length > 0 || weeks.length === 0) {
    // Only show an ungrouped section when there are ungrouped plans,
    // or when there are no weeks at all (so user plans appear without a group header).
    if (weeks.length > 0 && ungroupedPlans.length > 0) {
      sections.push({ title: 'Other Plans', data: ungroupedPlans });
    } else if (weeks.length === 0) {
      // No weeks configured: show all user plans under an implicit top section.
      // Use an empty title to avoid a visible header for ungrouped plans when
      // there are no week groups — keeps the layout clean.
      sections.push({ title: '', data: ungroupedPlans });
    }
  }

  // Preset Plans section (always visible, Requirement 8.4)
  const presets = presetService.getAll();
  sections.push({
    title: 'Preset Plans',
    data: presets as WorkoutPlan[],
    isPreset: true,
  });

  // ── Empty state (Requirement 2.5) ──────────────────────────────────────────
  const hasUserPlans = userPlans.length > 0;

  // ── Render helpers ─────────────────────────────────────────────────────────

  const renderPlanItem = useCallback(
    ({ item, section }: { item: WorkoutPlan; section: PlanSection }) => {
      const isPreset = (section as { isPreset?: boolean }).isPreset === true;

      if (isPreset) {
        return (
          <TouchableOpacity
            style={styles.planItem}
            onPress={() =>
              showPresetMenu(
                item,
                () => handleStart(item),
                () => handlePresetCopy(item),
              )
            }
            accessibilityRole="button"
            accessibilityLabel={item.name}
          >
            <Text style={styles.planName}>{item.name}</Text>
            <Text style={styles.planMeta}>
              {item.steps.length} step{item.steps.length !== 1 ? 's' : ''}
              {' · '}×{item.cycleRepetitions} cycle{item.cycleRepetitions !== 1 ? 's' : ''}
            </Text>
          </TouchableOpacity>
        );
      }

      return (
        <TouchableOpacity
          style={styles.planItem}
          onPress={() =>
            showPlanMenu(
              item,
              () => handleStart(item),
              () => handleEdit(item),
              () => handleDuplicate(item),
              () => handleDelete(item),
            )
          }
          accessibilityRole="button"
          accessibilityLabel={item.name}
        >
          <Text style={styles.planName}>{item.name}</Text>
          <Text style={styles.planMeta}>
            {item.steps.length} step{item.steps.length !== 1 ? 's' : ''}
            {' · '}×{item.cycleRepetitions} cycle{item.cycleRepetitions !== 1 ? 's' : ''}
          </Text>
        </TouchableOpacity>
      );
    },
    [handleStart, handleEdit, handleDuplicate, handleDelete, handlePresetCopy],
  );

  const renderSectionHeader = useCallback(
    ({ section }: { section: PlanSection }) => {
      const s = section as { title: string; isPreset?: boolean };
      if (!s.title) {
        // No visible header for ungrouped plans when there are no weeks
        return null;
      }
      return (
        <View
          style={[
            styles.sectionHeader,
            s.isPreset && styles.sectionHeaderPreset,
          ]}
        >
          <Text
            style={[
              styles.sectionHeaderText,
              s.isPreset && styles.sectionHeaderTextPreset,
            ]}
          >
            {s.title}
          </Text>
        </View>
      );
    },
    [],
  );

  const renderEmptySection = useCallback(
    ({ section }: { section: PlanSection }) => {
      const s = section as { isPreset?: boolean; data: WorkoutPlan[] };
      // Show inline empty message only for non-preset week sections with 0 plans.
      if (!s.isPreset && s.data.length === 0) {
        return (
          <View style={styles.emptySectionRow}>
            <Text style={styles.emptySectionText}>No plans in this week</Text>
          </View>
        );
      }
      return null;
    },
    [],
  );

  // ── Layout ─────────────────────────────────────────────────────────────────

  const emptyStateHeader = !hasUserPlans && weeks.length === 0 ? (
    <View style={styles.emptyState}>
      <Text style={styles.emptyStateTitle}>No plans yet</Text>
      <Text style={styles.emptyStateSubtitle}>
        Create a plan or copy a preset to get started.
      </Text>
      <TouchableOpacity
        style={styles.createButton}
        onPress={() => navigation.navigate('PlanEditor', {})}
        accessibilityRole="button"
        accessibilityLabel="Create Plan"
      >
        <Text style={styles.createButtonText}>Create Plan</Text>
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={item => item.id}
        renderItem={renderPlanItem}
        renderSectionHeader={renderSectionHeader}
        renderSectionFooter={renderEmptySection}
        ListHeaderComponent={emptyStateHeader}
        contentContainerStyle={styles.listContent}
        stickySectionHeadersEnabled={false}
      />

      {/* New Plan FAB — always visible so users can create plans */}
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('PlanEditor', {})}
        accessibilityRole="button"
        accessibilityLabel="New Plan"
      >
        <Text style={styles.fabIcon}>＋</Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },

  // Header gear button
  gearButton: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  gearIcon: {
    fontSize: 22,
  },

  // List
  listContent: {
    paddingBottom: 88, // clear FAB
  },

  // Section headers
  sectionHeader: {
    backgroundColor: '#e8e8e8',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  sectionHeaderPreset: {
    backgroundColor: '#ddeeff',
    marginTop: 16,
    borderTopWidth: 2,
    borderTopColor: '#99bbdd',
  },
  sectionHeaderText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#555',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sectionHeaderTextPreset: {
    color: '#1a5276',
  },

  // Plan row
  planItem: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#ddd',
  },
  planName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#111',
  },
  planMeta: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },

  // Empty section (inside a week that has no plans)
  emptySectionRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#fafafa',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#eee',
  },
  emptySectionText: {
    fontSize: 13,
    color: '#aaa',
    fontStyle: 'italic',
  },

  // Full empty state (in-flow, above preset section)
  emptyState: {
    alignItems: 'center',
    paddingTop: 60,
    paddingBottom: 32,
    paddingHorizontal: 32,
  },
  emptyStateTitle: {
    fontSize: 22,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  emptyStateSubtitle: {
    fontSize: 14,
    color: '#777',
    textAlign: 'center',
    marginBottom: 24,
  },
  createButton: {
    backgroundColor: '#2a7de1',
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 8,
  },
  createButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },

  // FAB
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2a7de1',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  fabIcon: {
    fontSize: 28,
    color: '#fff',
    lineHeight: 32,
  },
});
