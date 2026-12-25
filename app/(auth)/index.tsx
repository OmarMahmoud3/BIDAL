import { Redirect } from 'expo-router';

import { ROUTES } from '@/constants';

export default function AuthIndex() {
  return <Redirect href={ROUTES.login} />;
}
