import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Input } from '@/components';
import { AuthFeedback } from '@/features/auth';
import { REPORT_REASONS, type ReportReason } from '@/features/listings';
import { useTheme } from '@/theme';

import { submitSafetyReport } from '../services/safetyService';

export interface ReportSheetCardProps {
  title?: string;
  targetListingId?: string | null;
  targetUserId?: string | null;
  targetConversationId?: string | null;
  onSuccess?: (message: string) => void;
  onCancel?: () => void;
}

export function ReportSheetCard({
  title = 'اختر سبب الإبلاغ',
  targetListingId,
  targetUserId,
  targetConversationId,
  onSuccess,
  onCancel,
}: ReportSheetCardProps) {
  const { colors, radii, spacing } = useTheme();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    setErrorMessage(null);
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const res = await submitSafetyReport({
        targetListingId,
        targetUserId,
        targetConversationId,
        reason,
        details,
      });

      if (!res.ok) {
        setErrorMessage(res.errorMessage ?? 'تعذر إرسال البلاغ.');
        return;
      }

      setDetails('');
      onSuccess?.('تم استلام بلاغك بنجاح وسيتم مراجعته من قِبل الإدارة.');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <View
      style={[
        styles.box,
        {
          borderColor: colors.border,
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          padding: spacing.md,
          gap: spacing.sm,
        },
      ]}
    >
      <AppText variant="label" color="textPrimary">
        {title}
      </AppText>

      {errorMessage ? <AuthFeedback tone="error" message={errorMessage} /> : null}

      <View style={[styles.chips, { gap: spacing.xs }]}>
        {REPORT_REASONS.map((r) => {
          const selected = reason === r.value;
          return (
            <Pressable
              key={r.value}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              disabled={isSubmitting}
              onPress={() => setReason(r.value)}
              style={[
                styles.chip,
                {
                  borderRadius: radii.full,
                  borderColor: selected ? colors.error : colors.borderStrong,
                  backgroundColor: selected ? colors.errorSoft : colors.surface,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                },
              ]}
            >
              <AppText
                variant="caption"
                color={selected ? 'error' : 'textSecondary'}
              >
                {r.labelAr}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <Input
        label="وصف إضافي (اختياري)"
        placeholder="اكتب أي تفاصيل تساعد في مراجعة البلاغ..."
        value={details}
        onChangeText={setDetails}
        multiline
        numberOfLines={2}
        editable={!isSubmitting}
      />

      <View style={[styles.actions, { gap: spacing.sm }]}>
        <View style={styles.flex}>
          <Button
            label="إرسال البلاغ"
            variant="danger"
            size="sm"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting}
            onPress={() => void handleSubmit()}
          />
        </View>
        {onCancel ? (
          <View style={styles.flex}>
            <Button
              label="إلغاء"
              variant="outline"
              size="sm"
              fullWidth
              disabled={isSubmitting}
              onPress={onCancel}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    direction: 'rtl',
    width: '100%',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  chip: {
    borderWidth: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  flex: {
    flex: 1,
  },
});
