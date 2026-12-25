export const ROUTES = {
  tabsRoot: '/(tabs)',
  home: '/(tabs)',
  search: '/(tabs)/search',
  favorites: '/(tabs)/favorites',
  chat: '/(tabs)/chat',
  chatRoom: '/chat/[id]',
  profile: '/(tabs)/profile',
  profileEdit: '/profile/edit',
  blockedUsers: '/profile/blocked-users',
  notifications: '/profile/notifications',
  listingCreate: '/listings/create',
  listingDetail: '/listings/[id]',
  listingEdit: '/listings/edit/[id]',
  authRoot: '/(auth)',
  login: '/(auth)/login',
  register: '/(auth)/register',
  forgotPassword: '/(auth)/forgot-password',
  resetPassword: '/(auth)/reset-password',
  verifyEmail: '/(auth)/verify-email',
  authCallback: '/auth/callback',
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];
