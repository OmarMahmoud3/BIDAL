import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, TextInput, View } from 'react-native';

import { AppText, Badge, Button, Card } from '@/components';
import { AuthFeedback } from '@/features/auth';
import { useTheme } from '@/theme';
import {
  cancelConversationTransaction,
  confirmConversationTransaction,
  fetchConversationTransactionState,
  initiateConversationTransaction,
  submitSellerRating,
  updateOwnSellerRating,
} from '../services/ratingsService';
import {
  RATING_LIMITS,
  type ConversationTransactionState,
} from '../types';
import { StarRatingInput } from './StarRatingInput';

export interface ConversationTransactionBarProps {
  conversationId: string;
}

export function ConversationTransactionBar({
  conversationId,
}: ConversationTransactionBarProps) {
  const { colors, radii, spacing, typography } = useTheme();

  const [state, setState] = useState<ConversationTransactionState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [showRatingForm, setShowRatingForm] = useState(false);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');

  const loadState = useCallback(async () => {
    const res = await fetchConversationTransactionState(conversationId);
    if (res.ok && res.data) {
      setState(res.data);
      if (res.data.existingRating) {
        setStars(res.data.existingRating.rating);
        setComment(res.data.existingRating.comment ?? '');
      }
    }
    setIsLoading(false);
  }, [conversationId]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const res = await fetchConversationTransactionState(conversationId);
      if (cancelled) return;
      if (res.ok && res.data) {
        setState(res.data);
        if (res.data.existingRating) {
          setStars(res.data.existingRating.rating);
          setComment(res.data.existingRating.comment ?? '');
        }
      }
      setIsLoading(false);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const handleInitiate = () => {
    if (isBusy) return;
    Alert.alert(
      'بدء تأكيد العملية',
      'سيتم إرسال طلب تأكيد الاستلام للمشتري وحجز الإعلان مؤقتًا حتى يؤكد المشتري إتمام العملية.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'إرسال التأكيد',
          onPress: async () => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setIsBusy(true);
            try {
              const res = await initiateConversationTransaction(conversationId);
              if (!res.ok) {
                setErrorMsg(res.errorMessage ?? 'تعذر بدء تأكيد العملية.');
                return;
              }
              await loadState();
              setSuccessMsg('تم إرسال طلب تأكيد العملية للمشتري.');
            } finally {
              setIsBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleConfirm = () => {
    if (!state?.transaction || isBusy) return;
    const txId = state.transaction.id;
    Alert.alert(
      'تأكيد إتمام العملية',
      'بتأكيدك، سيتم توثيق إتمام العملية وإغلاق الإعلان وإتاحة تقييم البائع.',
      [
        { text: 'إلغاء', style: 'cancel' },
        {
          text: 'تأكيد الإتمام',
          onPress: async () => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setIsBusy(true);
            try {
              const res = await confirmConversationTransaction(txId);
              if (!res.ok) {
                setErrorMsg(res.errorMessage ?? 'تعذر تأكيد العملية.');
                return;
              }
              await loadState();
              setSuccessMsg('تم توثيق إتمام العملية بنجاح. يمكنك الآن تقييم البائع.');
            } finally {
              setIsBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleCancel = () => {
    if (!state?.transaction || isBusy) return;
    const txId = state.transaction.id;
    Alert.alert(
      'إلغاء طلب التأكيد',
      'سيتم إلغاء طلب التأكيد وإعادة الإعلان للحالة النشطة.',
      [
        { text: 'تراجع', style: 'cancel' },
        {
          text: 'إلغاء الطلب',
          style: 'destructive',
          onPress: async () => {
            setErrorMsg(null);
            setSuccessMsg(null);
            setIsBusy(true);
            try {
              const res = await cancelConversationTransaction(txId);
              if (!res.ok) {
                setErrorMsg(res.errorMessage ?? 'تعذر إلغاء طلب التأكيد.');
                return;
              }
              await loadState();
              setSuccessMsg('تم إلغاء طلب تأكيد العملية.');
            } finally {
              setIsBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleSubmitRating = async () => {
    if (!state?.transaction || isBusy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsBusy(true);

    try {
      const res = state.existingRating
        ? await updateOwnSellerRating(state.existingRating.id, {
            rating: stars,
            comment,
          })
        : await submitSellerRating({
            transactionId: state.transaction.id,
            listingId: state.transaction.listingId,
            sellerId: state.transaction.sellerId,
            rating: stars,
            comment,
          });

      if (!res.ok) {
        setErrorMsg(res.errorMessage ?? 'تعذر حفظ التقييم.');
        return;
      }

      await loadState();
      setShowRatingForm(false);
      setSuccessMsg(
        state.existingRating
          ? 'تم تحديث تقييمك بنجاح.'
          : 'شكرًا لك! تم إرسال تقييم البائع بنجاح.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  if (isLoading || !state || !state.currentUserRole) {
    return null;
  }

  const tx = state.transaction;
  const isSeller = state.currentUserRole === 'seller';
  const isBuyer = state.currentUserRole === 'buyer';
  const canSellerInitiate =
    isSeller &&
    (state.listingStatus === 'active' || state.listingStatus === 'reserved') &&
    (!tx || tx.status === 'cancelled');

  // Hide bar if nothing actionable and no active/completed transaction
  if (!canSellerInitiate && (!tx || tx.status === 'cancelled')) {
    return null;
  }

  return (
    <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>
      <Card>
        <View style={[styles.stack, { gap: spacing.xs }]}>
          {errorMsg ? <AuthFeedback tone="error" message={errorMsg} /> : null}
          {successMsg ? (
            <AuthFeedback tone="success" message={successMsg} />
          ) : null}

          {/* State 1: Seller can initiate */}
          {canSellerInitiate ? (
            <View style={[styles.rowBetween, { gap: spacing.sm }]}>
              <View style={styles.flex}>
                <AppText variant="label" color="textPrimary">
                  توثيق إتمام العملية
                </AppText>
                <AppText variant="caption" color="textMuted">
                  ابدأ تأكيد العملية ليؤكد المشتري الاستلام ويتمكن من تقييمك.
                </AppText>
              </View>
              <Button
                label="تأكيد العملية"
                variant="secondary"
                size="sm"
                loading={isBusy}
                disabled={isBusy}
                onPress={handleInitiate}
              />
            </View>
          ) : null}

          {/* State 2: Pending buyer confirmation */}
          {tx && tx.status === 'pending_buyer_confirmation' ? (
            <View style={[styles.stack, { gap: spacing.xs }]}>
              <View style={[styles.rowBetween, { gap: spacing.xs }]}>
                <Badge label="بانتظار تأكيد المشتري" tone="warning" />
                <Button
                  label="إلغاء الطلب"
                  variant="ghost"
                  size="sm"
                  disabled={isBusy}
                  onPress={handleCancel}
                />
              </View>
              {isBuyer ? (
                <>
                  <AppText variant="caption" color="textSecondary">
                    بادر البائع بتأكيد إتمام العملية. اضغط تأكيد فقط بعد الاستلام الفعلي.
                  </AppText>
                  <Button
                    label="تأكيد الاستلام وإتمام العملية"
                    variant="primary"
                    size="sm"
                    fullWidth
                    loading={isBusy}
                    disabled={isBusy}
                    onPress={handleConfirm}
                  />
                </>
              ) : (
                <AppText variant="caption" color="textMuted">
                  تم إرسال طلب التأكيد للمشتري. سيُغلق الإعلان وتُتاح التقييمات فور تأكيده.
                </AppText>
              )}
            </View>
          ) : null}

          {/* State 3: Completed transaction */}
          {tx && tx.status === 'completed' ? (
            <View style={[styles.stack, { gap: spacing.xs }]}>
              <View style={[styles.rowBetween, { gap: spacing.xs }]}>
                <Badge label="تمت العملية بنجاح" tone="success" />
                {isBuyer ? (
                  <Button
                    label={
                      showRatingForm
                        ? 'إغلاق'
                        : state.existingRating
                          ? 'تعديل تقييمي'
                          : 'قيّم البائع'
                    }
                    variant={state.existingRating ? 'outline' : 'primary'}
                    size="sm"
                    disabled={isBusy}
                    onPress={() => setShowRatingForm((prev) => !prev)}
                  />
                ) : null}
              </View>

              {state.existingRating && !showRatingForm ? (
                <View style={[styles.ratingPreview, { gap: spacing.xs }]}>
                  <View style={[styles.starsInline, { gap: 3 }]}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <FontAwesome
                        key={s}
                        name={s <= state.existingRating!.rating ? 'star' : 'star-o'}
                        size={14}
                        color={
                          s <= state.existingRating!.rating
                            ? colors.warning
                            : colors.textMuted
                        }
                      />
                    ))}
                  </View>
                  {state.existingRating.comment ? (
                    <AppText variant="caption" color="textSecondary">
                      {state.existingRating.comment}
                    </AppText>
                  ) : null}
                </View>
              ) : null}

              {isBuyer && showRatingForm ? (
                <View style={[styles.stack, { gap: spacing.sm, marginTop: spacing.xs }]}>
                  <StarRatingInput
                    value={stars}
                    onChange={setStars}
                    disabled={isBusy}
                  />
                  <TextInput
                    value={comment}
                    onChangeText={setComment}
                    placeholder="أضف تعليقًا اختياريًا عن تجربتك مع البائع..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    maxLength={RATING_LIMITS.maxCommentLength}
                    editable={!isBusy}
                    textAlign="right"
                    style={[
                      styles.commentInput,
                      {
                        backgroundColor: colors.surfaceMuted,
                        borderColor: colors.border,
                        borderRadius: radii.md,
                        color: colors.textPrimary,
                        fontSize: typography.bodySmall.fontSize,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.sm,
                      },
                    ]}
                  />
                  <Button
                    label={
                      state.existingRating ? 'حفظ تعديل التقييم' : 'إرسال التقييم'
                    }
                    variant="primary"
                    size="sm"
                    fullWidth
                    loading={isBusy}
                    disabled={isBusy}
                    onPress={() => void handleSubmitRating()}
                  />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  ratingPreview: {
    direction: 'rtl',
  },
  starsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  commentInput: {
    borderWidth: 1,
    minHeight: 68,
    textAlignVertical: 'top',
  },
});
