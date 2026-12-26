import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ROUTES } from '@/constants';
import { AuthLoadingScreen, AuthProvider, useAuth } from '@/features/auth';
import { FavoritesProvider } from '@/features/favorites';
import { NotificationsProvider } from '@/features/notifications';
import { ThemeProvider } from '@/theme';
import { ensureRTL } from '@/utils';

ensureRTL();

function AuthNavigator() {
  const { status, isPasswordRecovery } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') {
      return;
    }

    const segmentList = segments as string[];
    const rootSegment = segmentList[0];
    const subSegment = segmentList[1];
    const inAuthGroup = rootSegment === '(auth)';
    const inAuthCallback = rootSegment === 'auth';
    const onResetScreen = inAuthGroup && subSegment === 'reset-password';

    const inRecovery = status === 'password_recovery' || isPasswordRecovery;

    if (inRecovery) {
      if (!onResetScreen) {
        router.replace(ROUTES.resetPassword);
      }
      return;
    }

    if (status === 'unauthenticated' && !inAuthGroup && !inAuthCallback) {
      router.replace(ROUTES.login);
    } else if (status === 'authenticated' && (inAuthGroup || inAuthCallback)) {
      router.replace(ROUTES.tabsRoot);
    }
  }, [status, isPasswordRecovery, segments, router]);

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="profile/edit" />
      <Stack.Screen name="profile/blocked-users" />
      <Stack.Screen name="profile/notifications" />
      <Stack.Screen name="users/[id]" />
      <Stack.Screen name="listings/create" />
      <Stack.Screen name="listings/[id]" />
      <Stack.Screen name="listings/edit/[id]" />
      <Stack.Screen name="chat/[id]" />
      <Stack.Screen name="auth/callback" />
      <Stack.Screen name="auth/reset-password" />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  useEffect(() => {
    ensureRTL();
  }, []);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AuthProvider>
          <FavoritesProvider>
            <NotificationsProvider>
              <StatusBar style="dark" />
              <AuthNavigator />
            </NotificationsProvider>
          </FavoritesProvider>
        </AuthProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
