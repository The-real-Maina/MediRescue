
import { useEffect } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AuthProvider, useAuth } from '@/services/AuthContext';
import {
  observeNotificationNavigation,
  registerForPushNotifications,
} from '@/services/notifications';

function NotificationSetup() {
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;

    registerForPushNotifications(token).catch((error) => {
      console.error('Push notification setup failed:', error);
    });

    const subscription = observeNotificationNavigation();
    return () => subscription.remove();
  }, [token]);

  return null;
}

export default function RootLayout() {
  const colorScheme = useColorScheme();

  return (
    <AuthProvider>
      <NotificationSetup />
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DarkTheme}>
        <AnimatedSplashOverlay />

        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="login" />
          <Stack.Screen name="driver-otp" />
        </Stack>
      </ThemeProvider>
    </AuthProvider>
  );
}
