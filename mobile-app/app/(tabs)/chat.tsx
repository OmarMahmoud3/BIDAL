import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Badge, Button, Card, EmptyState } from '@/components';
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

type ChatFilterTab = 'all' | 'unread';

export default function ChatListScreen() {
  const router = useRouter();
  const { colors, layout, radii, shadows, spacing, typography } = useTheme();
  const { horizontalPadding, contentMaxWidth } = useResponsive();

  const [conversations, setConversations] = useState<ConversationListItem[]>(
    []
  );
  const [searchText, setSearchText] = useState('');
  const [activeTab, setActiveTab] = useState<ChatFilterTab>('all');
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

  const unreadConversationsCount = useMemo(
    () => conversations.filter((c) => c.unreadCount > 0).length,
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return conversations.filter((c) => {
      if (activeTab === 'unread' && c.unreadCount === 0) return false;
      if (!q) return true;
      return (
        c.otherUser.fullName.toLowerCase().includes(q) ||
        c.listingTitle.toLowerCase().includes(q)
      );
    });
  }, [conversations, activeTab, searchText]);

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
            paddingTop: spacing.md,
            paddingBottom: spacing.xxxl,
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
        {/* Stitch _2 Header */}
        <View style={styles.headerRow}>
          <View style={styles.flex}>
            <AppText variant="h1" color="textPrimary">
              المحادثات
            </AppText>
            <AppText variant="caption" color="textMuted">
              تواصل مباشر وهادئ للاتفاق على التبادل أو الاستلام
            </AppText>
          </View>
          {unreadConversationsCount > 0 ? (
            <Badge
              label={`${unreadConversationsCount} غير مقروءة`}
              tone="primary"
            />
          ) : null}
        </View>

        {/* Stitch _2 Pill Search */}
        <View
          style={[
            styles.searchPill,
            shadows.sm,
            {
              minHeight: layout.minTouchTarget + 2,
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.full,
              paddingHorizontal: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          <MaterialIcons name="search" size={20} color={colors.textMuted} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="ابحث باسم الطالب أو الإعلان..."
            placeholderTextColor={colors.textMuted}
            textAlign="right"
            style={[
              typography.bodySmall,
              styles.searchInput,
              { color: colors.textPrimary },
            ]}
          />
        </View>

        {/* Stitch _2 Filter Chips */}
        <View style={[styles.chipsRow, { gap: spacing.sm }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setActiveTab('all')}
            style={[
              styles.chipPill,
              {
                backgroundColor:
                  activeTab === 'all' ? colors.primary : colors.surface,
                borderColor:
                  activeTab === 'all' ? colors.primary : colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <AppText
              variant="bodySmall"
              color={activeTab === 'all' ? 'textInverse' : 'textSecondary'}
              style={styles.chipText}
            >
              الكل ({conversations.length})
            </AppText>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => setActiveTab('unread')}
            style={[
              styles.chipPill,
              {
                backgroundColor:
                  activeTab === 'unread' ? colors.primary : colors.surface,
                borderColor:
                  activeTab === 'unread' ? colors.primary : colors.border,
                borderRadius: radii.full,
              },
            ]}
          >
            <AppText
              variant="bodySmall"
              color={activeTab === 'unread' ? 'textInverse' : 'textSecondary'}
              style={styles.chipText}
            >
              غير مقروءة ({unreadConversationsCount})
            </AppText>
          </Pressable>
        </View>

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
        ) : filteredConversations.length === 0 ? (
          <EmptyState
            badgeLabel="المحادثات"
            title={
              conversations.length === 0
                ? 'لا توجد محادثات حاليًا'
                : 'لا توجد محادثات مطابقة'
            }
            description={
              conversations.length === 0
                ? 'افتح أي إعلان واضغط على ابدأ المحادثة للتواصل مع البائع.'
                : 'جرّب تغيير البحث أو عرض جميع المحادثات.'
            }
            actionLabel={
              conversations.length === 0 ? 'تصفح الإعلانات' : 'عرض الكل'
            }
            onActionPress={() =>
              conversations.length === 0
                ? router.replace(ROUTES.home)
                : (setSearchText(''), setActiveTab('all'))
            }
          />
        ) : (
          <View style={{ gap: spacing.sm }}>
            {errorMessage ? (
              <AuthFeedback tone="error" message={errorMessage} />
            ) : null}

            {filteredConversations.map((conv) => (
              <Pressable
                key={conv.id}
                accessibilityRole="button"
                accessibilityLabel={`محادثة مع ${conv.otherUser.fullName} حول ${conv.listingTitle}`}
                onPress={() => handleOpenChat(conv.id)}
                style={({ pressed }) => [
                  styles.rowCard,
                  {
                    backgroundColor: colors.surface,
                    borderColor:
                      conv.unreadCount > 0 ? colors.borderStrong : colors.border,
                    borderRadius: radii.lg,
                    padding: spacing.md,
                    gap: spacing.md,
                  },
                  shadows.sm,
                  pressed && styles.pressed,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`عرض الملف الشخصي لـ ${conv.otherUser.fullName}`}
                  onPress={(e) => {
                    e.stopPropagation();
                    router.push({
                      pathname: ROUTES.userProfile,
                      params: { id: conv.otherUser.id },
                    });
                  }}
                >
                  <ProfileAvatar
                    fullName={conv.otherUser.fullName}
                    avatarUrl={conv.otherUser.avatarUrl}
                    size={50}
                  />
                </Pressable>

                <View style={[styles.rowBody, { gap: 3 }]}>
                  <View style={styles.topLine}>
                    <AppText
                      variant="label"
                      color="textPrimary"
                      numberOfLines={1}
                      style={styles.flexText}
                    >
                      {conv.otherUser.fullName}
                    </AppText>
                    <AppText
                      variant="caption"
                      color={conv.unreadCount > 0 ? 'primary' : 'textMuted'}
                    >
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
                      <View
                        style={[
                          styles.unreadCircle,
                          { backgroundColor: colors.accentDark },
                        ]}
                      >
                        <AppText
                          variant="caption"
                          color="textInverse"
                          style={styles.unreadText}
                        >
                          {conv.unreadCount}
                        </AppText>
                      </View>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    direction: 'rtl',
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    direction: 'rtl',
  },
  searchInput: {
    flex: 1,
    writingDirection: 'rtl',
    paddingVertical: 10,
  },
  chipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  chipPill: {
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  chipText: {
    fontWeight: '600',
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
    opacity: 0.9,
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
  unreadCircle: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    fontWeight: '700',
    fontSize: 11,
  },
});
