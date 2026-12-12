import { useEffect } from 'react';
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
    return () => sub.remove();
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
        <Stack.Screen name="index" options={{ title: 'tripshare' }} />
        <Stack.Screen name="login" options={{ title: 'Sign in', headerBackVisible: false }} />
        <Stack.Screen name="review" options={{ title: 'Your trip' }} />
        <Stack.Screen name="photos" options={{ title: 'From your photos' }} />
        <Stack.Screen name="log" options={{ title: 'What the app noticed' }} />
        <Stack.Screen name="here" options={{ title: 'Where you are', presentation: 'modal' }} />
      </Stack>
    </>
  );
}
