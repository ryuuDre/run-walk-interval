import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack';

import PlanListScreen from '../screens/PlanListScreen';
import PlanEditorScreen from '../screens/PlanEditorScreen';
import SessionScreen from '../screens/SessionScreen';
import SessionSummaryScreen from '../screens/SessionSummaryScreen';
import SettingsScreen from '../screens/SettingsScreen';

/**
 * Typed parameter list for all routes in the root stack.
 * PlanEditorScreen accepts an optional planId for edit mode.
 */
export type RootStackParamList = {
  PlanList: undefined;
  PlanEditor: { planId?: string } | undefined;
  Session: { planId: string };
  SessionSummary: { elapsedMs: number };
  Settings: undefined;
};

export type RootStackNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const Stack = createNativeStackNavigator<RootStackParamList>();

/**
 * Root navigator for the Run-Walk Interval Timer app.
 * Wraps the NativeStack inside NavigationContainer.
 *
 * Requirements: 2.2, 3.5, 3.11
 */
export default function AppNavigator(): React.JSX.Element {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="PlanList"
        screenOptions={{ headerShown: true }}
      >
        <Stack.Screen
          name="PlanList"
          component={PlanListScreen}
          options={{ title: 'My Plans' }}
        />
        <Stack.Screen
          name="PlanEditor"
          component={PlanEditorScreen}
          options={({ route }) => ({
            title: route.params?.planId ? 'Edit Plan' : 'New Plan',
          })}
        />
        <Stack.Screen
          name="Session"
          component={SessionScreen}
          options={{ title: 'Session', headerBackVisible: false }}
        />
        <Stack.Screen
          name="SessionSummary"
          component={SessionSummaryScreen}
          options={{ title: 'Session Summary', headerBackVisible: false }}
        />
        <Stack.Screen
          name="Settings"
          component={SettingsScreen}
          options={{ title: 'Settings' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
