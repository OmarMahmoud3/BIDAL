import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Tabs, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components';
import { ROUTES } from '@/constants';
import { MOTION_VALUES, usePressScale } from '@/shared/animations';
import { useTheme } from '@/theme';

type TabBarProps = Parameters<
  NonNullable<ComponentProps<typeof Tabs>['tabBar']>
>[0];

const TAB_ROUTE_MAP: Record<string, string> = {
  index: ROUTES.home,
  search: ROUTES.search,
  chat: ROUTES.chat,
  profile: ROUTES.profile,
};

function StitchBottomTabBar({ state }: TabBarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, shadows } = useTheme();
  const {
    animatedStyle: fabScaleStyle,
    onPressIn: handleFabPressIn,
    onPressOut: handleFabPressOut,
  } = usePressScale({ pressedScale: MOTION_VALUES.fabPressScale });

  const currentRouteName = state.routes[state.index]?.name;

  const navigateTab = (name: string) => {
    const targetPath = TAB_ROUTE_MAP[name];
    if (targetPath) {
      router.navigate(targetPath as never);
    }
  };

  const renderTabItem = (
    name: string,
    label: string,
    iconName: keyof typeof MaterialIcons.glyphMap
  ) => {
    const focused = currentRouteName === name;
    const tint = focused ? colors.primary : colors.textMuted;

    return (
      <Pressable
        key={name}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: focused }}
        onPress={() => navigateTab(name)}
        style={styles.tabItem}
      >
        <MaterialIcons name={iconName} size={24} color={tint} />
        <AppText
          variant="caption"
          color={focused ? 'primary' : 'textMuted'}
          style={focused ? styles.activeLabel : undefined}
          numberOfLines={1}
        >
          {label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.barContainer,
        shadows.sm,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {renderTabItem('index', 'الرئيسية', 'home')}
      {renderTabItem('search', 'البحث', 'search')}

      {/* Center Floating Create Listing FAB (Stitch _5 / _2 / _10) */}
      <View style={styles.fabSlot}>
        <Animated.View style={fabScaleStyle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إضافة إعلان جديد"
            onPressIn={handleFabPressIn}
            onPressOut={handleFabPressOut}
            onPress={() => router.push(ROUTES.listingCreate)}
            style={({ pressed }) => [
              styles.fabButton,
              shadows.md,
              {
                backgroundColor: pressed ? colors.primaryDark : colors.primary,
                borderColor: colors.surface,
              },
            ]}
          >
            <MaterialIcons name="add" size={28} color={colors.textInverse} />
          </Pressable>
        </Animated.View>
        <AppText
          variant="caption"
          color="primary"
          style={styles.fabLabel}
          numberOfLines={1}
        >
          إضافة إعلان
        </AppText>
      </View>

      {renderTabItem('chat', 'المحادثات', 'chat-bubble-outline')}
      {renderTabItem('profile', 'حسابي', 'person-outline')}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props) => <StitchBottomTabBar {...props} />}
    >
      <Tabs.Screen name="index" options={{ title: 'الرئيسية' }} />
      <Tabs.Screen name="search" options={{ title: 'البحث' }} />
      <Tabs.Screen
        name="favorites"
        options={{
          title: 'المفضلة',
          href: null,
        }}
      />
      <Tabs.Screen name="chat" options={{ title: 'المحادثات' }} />
      <Tabs.Screen name="profile" options={{ title: 'حسابي' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingHorizontal: 6,
    direction: 'rtl',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 46,
  },
  activeLabel: {
    fontWeight: '700',
  },
  fabSlot: {
    flex: 1.15,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  fabButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -24,
    borderWidth: 3,
  },
  fabLabel: {
    marginTop: 2,
    fontWeight: '600',
  },
});
