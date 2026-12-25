import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  ScreenHeader,
} from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import {
  fetchUserConversations,
  formatChatTimeAr,
  type ConversationListItem,
} from '@/features/chat';
import { ProfileAvatar } from '@/features/profile';
import { useResponsive } from '@/hooks';
import { useTheme } from '@/theme';

export default function ChatListScreen() {
  const router = useRouter();
  const { colors, radii, shadows, spacing } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();

  const [conversations, setConversations] = useState<ConversationListItem[]>(
    []
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadConversations = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'initial') {
      setIsLoading(true);
    } else {
      setIsRefreshing(true);
    }
    setErrorMessage(null);

    try {
      const res = await fetchUserConversations();
      if (res.ok) {
        setConversations(res.items);
      } else {
        setErrorMessage(res.errorMessage ?? 'تعذر تحميل المحادثات حاليًا.');
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadConversations('refresh');
    }, [loadConversations])
  );

  const handleOpenChat = (conversationId: string) => {
    router.push({
      pathname: ROUTES.chatRoom,
      params: { id: conversationId },
    });
  };

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingTop: spacing.lg,
            paddingBottom: spacing.xxl,
            maxWidth: contentMaxWidth,
            gap: spacing.md,
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void loadConversations('refresh')}
            tintColor={colors.primary}
          />
        }
      >
        <ScreenHeader
          title="المحادثات"
          subtitle="تواصل مباشر وآمن مع الطلاب لتنسيق التبادل أو الاستلام"
          trailing={
            conversations.length > 0 ? (
              <Badge label={`${conversations.length}`} tone="primary" />
            ) : null
          }
        />

        {isLoading && conversations.length === 0 ? (
          <Card>
            <View style={[styles.centerBox, { gap: spacing.sm }]}>
              <ActivityIndicator size="large" color={colors.primary} />
              <AppText variant="bodySmall" color="textSecondary" align="center">
                جارٍ تحميل المحادثات...
              </AppText>
            </View>
          </Card>
        ) : errorMessage && conversations.length === 0 ? (
          <Card>
            <View style={{ gap: spacing.md }}>
              <AuthFeedback tone="error" message={errorMessage} />
              <Button
                label="إعادة المحاولة"
                variant="secondary"
                size="sm"
                fullWidth
                onPress={() => void loadConversations('initial')}
              />
            </View>
          </Card>
        ) : conversations.length === 0 ? (
          <EmptyState
            badgeLabel="المحادثات"
            title="لا توجد محادثات حاليًا"
            description="افتح أي إعلان واضغط على تواصل مع البائع لبدء محادثة مباشرة."
            actionLabel="تصفح الإعلانات"
            onActionPress={() => router.replace(ROUTES.home)}
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {errorMessage ? (
              <AuthFeedback tone="error" message={errorMessage} />
            ) : null}

            {conversations.map((conv) => (
              <Pressable
                key={conv.id}
                accessibilityRole="button"
                accessibilityLabel={`محادثة مع ${conv.otherUser.fullName} حول ${conv.listingTitle}`}
                onPress={() => handleOpenChat(conv.id)}
                style={({ pressed }) => [
                  styles.rowCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    borderRadius: radii.lg,
                    padding: spacing.md,
                    gap: spacing.md,
                  },
                  shadows.sm,
                  pressed && styles.pressed,
                ]}
              >
                <ProfileAvatar
                  fullName={conv.otherUser.fullName}
                  avatarUrl={conv.otherUser.avatarUrl}
                  size={52}
                />

                <View style={[styles.rowBody, { gap: spacing.xxs }]}>
                  <View style={styles.topLine}>
                    <AppText
                      variant="label"
                      color="textPrimary"
                      numberOfLines={1}
                      style={styles.flexText}
                    >
                      {conv.otherUser.fullName}
                    </AppText>
                    <AppText variant="caption" color="textMuted">
                      {formatChatTimeAr(conv.lastMessageAt)}
                    </AppText>
                  </View>

                  <AppText
                    variant="caption"
                    color="primary"
                    numberOfLines={1}
                  >
                    {conv.listingTitle}
                  </AppText>

                  <View style={styles.bottomLine}>
                    <AppText
                      variant="bodySmall"
                      color={
                        conv.unreadCount > 0 ? 'textPrimary' : 'textSecondary'
                      }
                      numberOfLines={1}
                      style={styles.flexText}
                    >
                      {conv.lastMessageBody ?? 'ابدأ المحادثة الآن...'}
                    </AppText>

                    {conv.unreadCount > 0 ? (
                      <Badge label={`${conv.unreadCount}`} tone="primary" />
                    ) : null}
                  </View>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    direction: 'rtl',
  },
  flex: {
    flex: 1,
  },
  content: {
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    direction: 'rtl',
  },
  pressed: {
    opacity: 0.88,
  },
  rowBody: {
    flex: 1,
    direction: 'rtl',
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    direction: 'rtl',
  },
  bottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    direction: 'rtl',
  },
  flexText: {
    flex: 1,
  },
});
