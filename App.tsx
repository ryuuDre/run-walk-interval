/**
 * Run-Walk Interval Timer
 *
 * Entry point — mounts AppNavigator inside SafeAreaProvider.
 */

import React, { useEffect } from 'react';
import { StatusBar, useColorScheme } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppNavigator from './src/navigation/AppNavigator';
import { usePlanStore } from './src/stores/usePlanStore';
import { useSettingsStore } from './src/stores/useSettingsStore';

export default function App(): React.JSX.Element {
  const isDarkMode = useColorScheme() === 'dark';
  const hydratePlans = usePlanStore(s => s.hydrate);
  const hydrateSettings = useSettingsStore(s => s.hydrate);

  useEffect(() => {
    hydratePlans();
    hydrateSettings();
  }, [hydratePlans, hydrateSettings]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppNavigator />
    </SafeAreaProvider>
  );
}
