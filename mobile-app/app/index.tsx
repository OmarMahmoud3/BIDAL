import { Redirect } from 'expo-router';

import { ROUTES } from '@/constants';
import { AuthLoadingScreen, useAuth } from '@/features/auth';

export default function Index() {
  const { status } = useAuth();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Redirect href={ROUTES.tabsRoot} />;
  }

  return <Redirect href={ROUTES.login} />;
}
