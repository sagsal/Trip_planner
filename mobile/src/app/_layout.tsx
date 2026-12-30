import { useEffect } from 'react';
import { AppState, Alert } from 'react-native';
import * as Updates from 'expo-updates';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { setUpNotifications, refreshRecording } from '../lib/tracker'; // also defines the background recording task
import { C } from '../lib/theme';

export default function RootLayout() {
  useEffect(() => {
    setUpNotifications();
    refreshRecording();
    // Tapping a "still here?" notification (or its Add button) opens the place you're at
    const open = (r: Notifications.NotificationResponse | null | undefined) => {
      if (!r || r.notification.request.content.data?.kind !== 'stop') return;
      if (r.actionIdentifier === 'skip') return;
      router.push({ pathname: '/here', params: { add: r.actionIdentifier === 'add' ? '1' : '0' } });
    };
    const last = Notifications.getLastNotificationResponse?.();
    if (last) open(last);
    const sub = Notifications.addNotificationResponseReceivedListener(open);

    // While recording, the phone keeps the app running for days, so updates rarely get a fresh start:
    // look for one whenever the app comes to the front, and offer to restart into it
    let lastCheck = 0, offered = false;
    const checkForUpdate = async () => {
      if (__DEV__ || offered || Date.now() - lastCheck < 10 * 60000) return;
      lastCheck = Date.now();
      try {
        const u = await Updates.checkForUpdateAsync();
        if (!u.isAvailable) return;
        await Updates.fetchUpdateAsync();
        offered = true;
        Alert.alert('Improvements ready', 'A newer version of tripshare is ready. Restart now? Your trip and places are kept.', [
          { text: 'Later', style: 'cancel' },
          { text: 'Restart', onPress: () => { Updates.reloadAsync().catch(() => {}); } },
        ]);
      } catch {}
    };
    checkForUpdate();
    const appState = AppState.addEventListener('change', (st) => { if (st === 'active') checkForUpdate(); });
    return () => { sub.remove(); appState.remove(); };
  }, []);

  return (
    <>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: C.paper },
          headerTintColor: C.ink,
          headerTitleStyle: { fontFamily: 'Georgia', fontSize: 20 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: C.paper },
          headerBackTitle: 'Back',
        }}
      >
        <Stack.Screen name="index" options={{ title: 'tripshare', animation: 'none' }} />
        <Stack.Screen name="login" options={{ title: 'Sign in', headerBackVisible: false }} />
        <Stack.Screen name="review" options={{ title: 'Your trip' }} />
        <Stack.Screen name="photos" options={{ title: 'From your photos' }} />
        <Stack.Screen name="log" options={{ title: 'What the app noticed' }} />
        <Stack.Screen name="signup" options={{ title: 'Create account' }} />
        <Stack.Screen name="account" options={{ title: 'Account', animation: 'none', headerBackVisible: false }} />
        <Stack.Screen name="browse" options={{ title: 'Browse trips', animation: 'none', headerBackVisible: false }} />
        <Stack.Screen name="welcome" options={{ title: 'Welcome', presentation: 'modal' }} />
        <Stack.Screen name="here" options={{ title: 'Where you are', presentation: 'modal' }} />
      </Stack>
    </>
  );
}
