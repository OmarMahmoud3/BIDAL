import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Tabs } from 'expo-router';

import { useTheme } from '@/theme';

const TAB_ICON_SIZE = 20;

export default function TabsLayout() {
  const { colors, layout, typography } = useTheme();

  const resolveIconColor = (color: unknown, focused: boolean): string =>
    typeof color === 'string'
      ? color
      : focused
        ? colors.primary
        : colors.textMuted;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: layout.tabBarHeight,
          paddingBottom: 8,
          paddingTop: 6,
          direction: 'rtl',
        },
        tabBarLabelStyle: {
          fontSize: typography.caption.fontSize,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'الرئيسية',
          tabBarAccessibilityLabel: 'الرئيسية',
          tabBarIcon: ({ color, focused }) => (
            <FontAwesome
              name="home"
              size={TAB_ICON_SIZE}
              color={resolveIconColor(color, focused)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: 'البحث',
          tabBarAccessibilityLabel: 'البحث',
          tabBarIcon: ({ color, focused }) => (
            <FontAwesome
              name="search"
              size={TAB_ICON_SIZE}
              color={resolveIconColor(color, focused)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="favorites"
        options={{
          title: 'المفضلة',
          tabBarAccessibilityLabel: 'المفضلة',
          tabBarIcon: ({ color, focused }) => (
            <FontAwesome
              name={focused ? 'heart' : 'heart-o'}
              size={TAB_ICON_SIZE}
              color={resolveIconColor(color, focused)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: 'المحادثات',
          tabBarAccessibilityLabel: 'المحادثات',
          tabBarIcon: ({ color, focused }) => (
            <FontAwesome
              name={focused ? 'comments' : 'comments-o'}
              size={TAB_ICON_SIZE}
              color={resolveIconColor(color, focused)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'حسابي',
          tabBarAccessibilityLabel: 'حسابي',
          tabBarIcon: ({ color, focused }) => (
            <FontAwesome
              name={focused ? 'user' : 'user-o'}
              size={TAB_ICON_SIZE}
              color={resolveIconColor(color, focused)}
            />
          ),
        }}
      />
    </Tabs>
  );
}
