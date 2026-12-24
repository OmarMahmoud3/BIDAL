export const ROUTES = {
  tabsRoot: '/(tabs)',
  home: '/(tabs)',
  search: '/(tabs)/search',
  favorites: '/(tabs)/favorites',
  chat: '/(tabs)/chat',
  profile: '/(tabs)/profile',
  authRoot: '/(auth)',
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];
