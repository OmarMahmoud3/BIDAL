import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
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
import { useTheme } from '@/theme';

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
  const [showReport, setShowReport] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [safetyError, setSafetyError] = useState<string | null>(null);
  const [isBlocking, setIsBlocking] = useState(false);
  const listRef = useRef<FlatList<ChatMessageItem>>(null);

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
      {/* Header */}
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
        <Button
          label="رجوع"
          variant="ghost"
          size="sm"
          onPress={() => router.back()}
        />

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
            {header.listingTitle}
          </AppText>
        </View>

        <Button
          label={showReport ? 'إغلاق' : 'إبلاغ'}
          variant="ghost"
          size="sm"
          onPress={() => setShowReport((prev) => !prev)}
        />
        <Button
          label="حظر"
          variant="outline"
          size="sm"
          loading={isBlocking}
          disabled={isBlocking}
          onPress={() => void handleBlockOtherUser()}
        />
      </View>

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
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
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
          ListEmptyComponent={
            <Card>
              <AppText variant="bodySmall" color="textMuted" align="center">
                ابدأ المحادثة بكتابة رسالة لتنسيق التبادل أو الاستلام بأمان.
              </AppText>
            </Card>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.bubbleWrap,
                item.isMine ? styles.bubbleMineWrap : styles.bubbleOtherWrap,
              ]}
            >
              <View
                style={[
                  styles.bubble,
                  {
                    borderRadius: radii.lg,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    backgroundColor: item.isMine
                      ? colors.primary
                      : colors.surface,
                    borderColor: item.isMine ? colors.primary : colors.border,
                  },
                ]}
              >
                <AppText
                  variant="bodySmall"
                  color={item.isMine ? 'textInverse' : 'textPrimary'}
                >
                  {item.body}
                </AppText>

                <View style={[styles.metaRow, { gap: spacing.xs, marginTop: 4 }]}>
                  <AppText
                    variant="caption"
                    color={item.isMine ? 'primarySoft' : 'textMuted'}
                  >
                    {formatChatTimeAr(item.createdAt)}
                  </AppText>

                  {item.isMine ? (
                    <AppText variant="caption" color="primarySoft">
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
                    onPress={() => void sendMessage(item.body, item.id)}
                    style={{ marginTop: spacing.xs }}
                  >
                    <AppText variant="caption" color="warningSoft">
                      اضغط لإعادة الإرسال
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            </View>
          )}
        />

        {sendError ? (
          <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xs }}>
            <AuthFeedback tone="error" message={sendError} />
          </View>
        ) : null}

        {/* Composer */}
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
                  backgroundColor: colors.background,
                  borderColor: colors.borderStrong,
                  borderRadius: radii.md,
                  color: colors.textPrimary,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                },
              ]}
            />
            {draft.length > CHAT_LIMITS.maxMessageLength - 150 ? (
              <AppText variant="caption" color="textMuted">
                {draft.length} / {CHAT_LIMITS.maxMessageLength}
              </AppText>
            ) : null}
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
              <FontAwesome
                name="paper-plane"
                size={16}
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
  headerText: {
    flex: 1,
    direction: 'rtl',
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
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    direction: 'rtl',
  },
  inputCol: {
    flex: 1,
    gap: 4,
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
