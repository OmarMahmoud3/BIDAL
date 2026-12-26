import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText, Button, Card, EmptyState } from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import {
  CHAT_LIMITS,
  formatChatTimeAr,
  useConversationChat,
  type ChatMessageItem,
} from '@/features/chat';
import { ProfileAvatar } from '@/features/profile';
import { ConversationTransactionBar } from '@/features/ratings';
import { blockUser, ReportSheetCard } from '@/features/safety';
import {
  MOTION_DURATIONS,
  MOTION_VALUES,
  useOnceEntrance,
} from '@/shared/animations';
import { useTheme } from '@/theme';

const QUICK_REPLIES = [
  'هل المنتج ما زال متاحًا؟',
  'ممكن صور إضافية؟',
  'ممكن نتقابل في مكان عام؟',
] as const;

interface ChatMessageBubbleProps {
  item: ChatMessageItem;
  animateEntrance: boolean;
  onRetry: (body: string, tempId: string) => void;
}

const ChatMessageBubble = React.memo(function ChatMessageBubble({
  item,
  animateEntrance,
  onRetry,
}: ChatMessageBubbleProps) {
  const { colors, radii, spacing } = useTheme();
  const entranceStyle = useOnceEntrance({
    enabled: animateEntrance,
    duration: MOTION_DURATIONS.chatMessageEnter,
    translateY: MOTION_VALUES.chatMessageTranslateY,
  });

  return (
    <Animated.View
      style={[
        styles.bubbleWrap,
        item.isMine ? styles.bubbleMineWrap : styles.bubbleOtherWrap,
        entranceStyle,
      ]}
    >
      <View
        style={[
          styles.bubble,
          {
            borderRadius: radii.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            backgroundColor: item.isMine ? colors.primarySoft : colors.surface,
            borderColor: item.isMine ? colors.surfaceVariant : colors.border,
          },
        ]}
      >
        <AppText variant="bodySmall" color="textPrimary">
          {item.body}
        </AppText>

        <View style={[styles.metaRow, { gap: spacing.xs, marginTop: 4 }]}>
          <AppText variant="caption" color="textMuted">
            {formatChatTimeAr(item.createdAt)}
          </AppText>

          {item.isMine ? (
            <AppText variant="caption" color="primary">
              {item.deliveryStatus === 'sending'
                ? 'جارٍ الإرسال...'
                : item.deliveryStatus === 'failed'
                  ? 'فشل الإرسال'
                  : item.readAt
                    ? '✓✓ مقروءة'
                    : '✓ تم الإرسال'}
            </AppText>
          ) : null}
        </View>

        {item.deliveryStatus === 'failed' ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => onRetry(item.body, item.id)}
            style={{ marginTop: spacing.xs }}
          >
            <AppText variant="caption" color="error">
              اضغط لإعادة الإرسال
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
});

export default function ChatRoomScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const conversationId = typeof params.id === 'string' ? params.id : '';

  const { colors, layout, radii, spacing, typography } = useTheme();
  const {
    header,
    messages,
    isLoading,
    notFound,
    errorMessage,
    sendError,
    isSending,
    connectionState,
    sendMessage,
    reload,
  } = useConversationChat(conversationId);

  const [draft, setDraft] = useState('');
  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [safetyError, setSafetyError] = useState<string | null>(null);
  const [isBlocking, setIsBlocking] = useState(false);
  const [openedAtMs] = useState(() => Date.now());
  const listRef = useRef<FlatList<ChatMessageItem>>(null);

  const handleRetryMessage = useCallback(
    (body: string, tempId: string) => {
      void sendMessage(body, tempId);
    },
    [sendMessage]
  );

  const renderMessageItem = useCallback(
    ({ item }: { item: ChatMessageItem }) => {
      const createdMs = new Date(item.createdAt).getTime();
      const isNewMessage =
        item.deliveryStatus === 'sending' ||
        (!Number.isNaN(createdMs) && createdMs >= openedAtMs - 1000);

      return (
        <ChatMessageBubble
          item={item}
          animateEntrance={isNewMessage}
          onRetry={handleRetryMessage}
        />
      );
    },
    [handleRetryMessage, openedAtMs]
  );

  const handleBlockOtherUser = async () => {
    if (!header || isBlocking) return;
    setSafetyError(null);
    setSafetyMessage(null);
    setIsBlocking(true);
    try {
      const res = await blockUser(header.otherUser.id);
      if (!res.ok) {
        setSafetyError(res.errorMessage ?? 'تعذر حظر المستخدم.');
        return;
      }
      router.replace(ROUTES.chat);
    } finally {
      setIsBlocking(false);
    }
  };

  const handleSend = async () => {
    const textToSend = draft;
    const ok = await sendMessage(textToSend);
    if (ok) {
      setDraft('');
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.root, { backgroundColor: colors.background }]}
      >
        <View style={[styles.centerBox, { padding: spacing.lg, gap: spacing.sm }]}>
          <ActivityIndicator size="large" color={colors.primary} />
          <AppText variant="bodySmall" color="textSecondary" align="center">
            جارٍ فتح المحادثة...
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  if (notFound || !header) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.root, { backgroundColor: colors.background, padding: spacing.lg }]}
      >
        <EmptyState
          badgeLabel="المحادثات"
          title="تعذر الوصول إلى المحادثة"
          description={
            errorMessage ??
            'هذه المحادثة غير موجودة أو لا تملك صلاحية قراءتها.'
          }
          actionLabel="العودة للمحادثات"
          onActionPress={() => router.replace(ROUTES.chat)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={['top', 'left', 'right', 'bottom']}
      style={[styles.root, { backgroundColor: colors.background }]}
    >
      {/* Stitch _1 Clean Chat Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            gap: spacing.sm,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="رجوع"
          onPress={() => router.back()}
          style={[
            styles.circleBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <MaterialIcons
            name="arrow-forward"
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`عرض الملف الشخصي لـ ${header.otherUser.fullName}`}
          onPress={() =>
            router.push({
              pathname: ROUTES.userProfile,
              params: { id: header.otherUser.id },
            })
          }
          style={({ pressed }) => [
            styles.headerProfileTrigger,
            { gap: spacing.sm, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <ProfileAvatar
            fullName={header.otherUser.fullName}
            avatarUrl={header.otherUser.avatarUrl}
            size={40}
          />

          <View style={styles.headerText}>
            <AppText variant="label" color="textPrimary" numberOfLines={1}>
              {header.otherUser.fullName}
            </AppText>
            <AppText variant="caption" color="primary" numberOfLines={1}>
              عرض الملف والتقييمات
            </AppText>
          </View>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="خيارات الأمان"
          onPress={() => setShowActionsMenu((prev) => !prev)}
          style={[
            styles.circleBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <MaterialIcons
            name="more-vert"
            size={20}
            color={colors.textPrimary}
          />
        </Pressable>
      </View>

      {/* Stitch _1 Linked Listing Context Bar */}
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          router.push({
            pathname: ROUTES.listingDetail,
            params: { id: header.listingId },
          })
        }
        style={[
          styles.listingStrip,
          {
            backgroundColor: colors.surface,
            borderBottomColor: colors.border,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          },
        ]}
      >
        <MaterialIcons name="menu-book" size={18} color={colors.primary} />
        <AppText
          variant="bodySmall"
          color="textPrimary"
          numberOfLines={1}
          style={styles.flex}
        >
          {header.listingTitle}
        </AppText>
        <MaterialIcons
          name="chevron-left"
          size={20}
          color={colors.textMuted}
        />
      </Pressable>

      {/* Collapsible Safety Menu (Profile / Report / Block) */}
      {showActionsMenu ? (
        <View
          style={[
            styles.safetyMenuBar,
            {
              backgroundColor: colors.surfaceLow,
              borderBottomColor: colors.border,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
              gap: spacing.sm,
            },
          ]}
        >
          <Button
            label="الملف الشخصي"
            variant="secondary"
            size="sm"
            onPress={() => {
              setShowActionsMenu(false);
              router.push({
                pathname: ROUTES.userProfile,
                params: { id: header.otherUser.id },
              });
            }}
          />
          <Button
            label={showReport ? 'إغلاق البلاغ' : 'إبلاغ عن المحادثة'}
            variant="outline"
            size="sm"
            onPress={() => {
              setShowReport((prev) => !prev);
              setShowActionsMenu(false);
            }}
          />
          <Button
            label="حظر المستخدم"
            variant="danger"
            size="sm"
            loading={isBlocking}
            disabled={isBlocking}
            onPress={() => void handleBlockOtherUser()}
          />
        </View>
      ) : null}

      {safetyError ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
          <AuthFeedback tone="error" message={safetyError} />
        </View>
      ) : null}

      {safetyMessage ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
          <AuthFeedback tone="success" message={safetyMessage} />
        </View>
      ) : null}

      {showReport ? (
        <View style={{ padding: spacing.md }}>
          <ReportSheetCard
            title="الإبلاغ عن المحادثة أو المستخدم"
            targetConversationId={header.id}
            targetUserId={header.otherUser.id}
            onSuccess={(msg) => {
              setShowReport(false);
              setSafetyMessage(msg);
            }}
            onCancel={() => setShowReport(false)}
          />
        </View>
      ) : null}

      {/* Mutual Transaction Confirmation & Seller Rating */}
      <ConversationTransactionBar conversationId={header.id} />

      {/* Weak Connection / Reconnecting Banner */}
      {connectionState === 'reconnecting' ? (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
          <AuthFeedback
            tone="warning"
            message="الاتصال الفوري ضعيف حاليًا، جارٍ إعادة الاتصال..."
          />
        </View>
      ) : null}

      {errorMessage ? (
        <View style={{ padding: spacing.md, gap: spacing.xs }}>
          <AuthFeedback tone="error" message={errorMessage} />
          <Button
            label="إعادة التحميل"
            variant="outline"
            size="sm"
            onPress={() => void reload()}
          />
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.messagesList,
            { padding: spacing.md, gap: spacing.sm },
          ]}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: true })
          }
          ListHeaderComponent={
            <View
              style={[
                styles.safetyBanner,
                {
                  backgroundColor: colors.infoSoft,
                  borderRadius: radii.md,
                  padding: spacing.sm + 2,
                  marginBottom: spacing.sm,
                },
              ]}
            >
              <AppText variant="caption" color="info" align="center">
                اتفق على المعاينة والتسليم في مكان عام، وتجنب مشاركة أي بيانات شخصية أو مالية.
              </AppText>
            </View>
          }
          ListEmptyComponent={
            <Card>
              <AppText variant="bodySmall" color="textMuted" align="center">
                ابدأ المحادثة بكتابة رسالة لتنسيق التبادل أو الاستلام بأمان.
              </AppText>
            </Card>
          }
          renderItem={renderMessageItem}
        />

        {sendError ? (
          <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xs }}>
            <AuthFeedback tone="error" message={sendError} />
          </View>
        ) : null}

        {/* Stitch _1 Quick Reply Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.quickRepliesBar}
          contentContainerStyle={[
            styles.quickRepliesRow,
            {
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs,
              gap: spacing.xs,
            },
          ]}
        >
          {QUICK_REPLIES.map((chip) => (
            <Pressable
              key={chip}
              accessibilityRole="button"
              onPress={() => setDraft(chip)}
              style={[
                styles.quickChip,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                  borderRadius: radii.full,
                },
              ]}
            >
              <AppText variant="caption" color="textSecondary">
                {chip}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>

        {/* Stitch _1 Pill Composer */}
        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              padding: spacing.sm,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={styles.inputCol}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="اكتب رسالتك هنا..."
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={CHAT_LIMITS.maxMessageLength}
              textAlign="right"
              style={[
                typography.bodySmall,
                styles.input,
                {
                  minHeight: layout.minTouchTarget,
                  maxHeight: 110,
                  backgroundColor: colors.surfaceLow,
                  borderColor: colors.border,
                  borderRadius: radii.xl,
                  color: colors.textPrimary,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs + 2,
                },
              ]}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إرسال الرسالة"
            disabled={isSending || draft.trim().length === 0}
            onPress={() => void handleSend()}
            style={({ pressed }) => [
              styles.sendBtn,
              {
                minWidth: layout.minTouchTarget,
                minHeight: layout.minTouchTarget,
                borderRadius: radii.full,
                backgroundColor: colors.primary,
                opacity:
                  isSending || draft.trim().length === 0
                    ? 0.45
                    : pressed
                      ? 0.85
                      : 1,
              },
            ]}
          >
            {isSending ? (
              <ActivityIndicator size="small" color={colors.textInverse} />
            ) : (
              <MaterialIcons
                name="send"
                size={19}
                color={colors.textInverse}
              />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    direction: 'rtl',
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
    direction: 'rtl',
  },
  headerProfileTrigger: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  listingStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderBottomWidth: 1,
    direction: 'rtl',
  },
  safetyMenuBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    borderBottomWidth: 1,
    direction: 'rtl',
  },
  safetyBanner: {
    width: '100%',
  },
  messagesList: {
    flexGrow: 1,
  },
  bubbleWrap: {
    width: '100%',
    flexDirection: 'row',
    direction: 'rtl',
  },
  bubbleMineWrap: {
    justifyContent: 'flex-start',
  },
  bubbleOtherWrap: {
    justifyContent: 'flex-end',
  },
  bubble: {
    maxWidth: '82%',
    borderWidth: 1,
    direction: 'rtl',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  quickRepliesBar: {
    flexGrow: 0,
    flexShrink: 0,
  },
  quickRepliesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  quickChip: {
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    direction: 'rtl',
  },
  inputCol: {
    flex: 1,
  },
  input: {
    borderWidth: 1,
    writingDirection: 'rtl',
  },
  sendBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
