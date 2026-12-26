import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Divider, EmptyState, Section } from '@/components';
import { ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import { ProfileAvatar } from '@/features/profile';
import { useTheme } from '@/theme';
import { fetchSellerRatingsList } from '../services/ratingsService';
import type { SellerRatingItem, SellerRatingSummary } from '../types';
import { SellerRatingSummaryBadge } from './SellerRatingSummaryBadge';

export interface SellerRatingsSectionProps {
  sellerId: string | undefined;
  refreshSignal?: number;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

function formatRatingDateAr(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${ARABIC_MONTHS[d.getMonth()] ?? ''} ${d.getFullYear()}`;
}

export function SellerRatingsSection({
  sellerId,
  refreshSignal = 0,
}: SellerRatingsSectionProps) {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const [summary, setSummary] = useState<SellerRatingSummary | null>(null);
  const [items, setItems] = useState<SellerRatingItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!sellerId) {
      setIsLoading(false);
      return;
    }
    setErrorMessage(null);
    const res = await fetchSellerRatingsList(sellerId);
    if (!res.ok || !res.data) {
      setErrorMessage(res.errorMessage ?? 'تعذر تحميل التقييمات.');
      setIsLoading(false);
      return;
    }
    setSummary(res.data.summary);
    setItems(res.data.items);
    setIsLoading(false);
  }, [sellerId]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!sellerId) {
        if (!cancelled) setIsLoading(false);
        return;
      }
      const res = await fetchSellerRatingsList(sellerId);
      if (cancelled) return;
      if (!res.ok || !res.data) {
        setErrorMessage(res.errorMessage ?? 'تعذر تحميل التقييمات.');
      } else {
        setSummary(res.data.summary);
        setItems(res.data.items);
        setErrorMessage(null);
      }
      setIsLoading(false);
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [sellerId, refreshSignal]);

  if (!sellerId) {
    return null;
  }

  return (
    <Section
      title={`تقييماتي كبائع (${summary?.ratingsCount ?? 0})`}
      subtitle="تقييمات موثقة من عمليات مكتملة داخل بِدَال"
    >
      {errorMessage ? (
        <View style={{ gap: spacing.sm, marginBottom: spacing.sm }}>
          <AuthFeedback tone="error" message={errorMessage} />
          <Button
            label="إعادة المحاولة"
            variant="outline"
            size="sm"
            onPress={() => void load()}
          />
        </View>
      ) : null}

      {isLoading ? (
        <Card>
          <View style={[styles.centerBox, { gap: spacing.sm }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <AppText variant="bodySmall" color="textMuted" align="center">
              جارٍ تحميل التقييمات...
            </AppText>
          </View>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          badgeLabel="التقييمات"
          title="لا توجد تقييمات بعد"
          description="بعد تأكيد إتمام أي عملية مع مشتري، سيظهر تقييمه الموثق هنا."
        />
      ) : (
        <View style={{ gap: spacing.md }}>
          <Card>
            <View style={[styles.summaryRow, { gap: spacing.sm }]}>
              <AppText variant="label" color="textPrimary">
                متوسط التقييم العام:
              </AppText>
              <SellerRatingSummaryBadge
                averageRating={summary?.averageRating ?? 0}
                ratingsCount={summary?.ratingsCount ?? 0}
              />
            </View>
          </Card>

          {items.map((item) => (
            <Card key={item.id}>
              <View style={[styles.itemWrap, { gap: spacing.xs }]}>
                <View style={[styles.itemHeader, { gap: spacing.sm }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`عرض ملف ${item.raterName}`}
                    onPress={() =>
                      router.push({
                        pathname: ROUTES.userProfile,
                        params: { id: item.raterId },
                      })
                    }
                    style={[styles.raterLink, { gap: spacing.sm }]}
                  >
                    <ProfileAvatar
                      fullName={item.raterName}
                      avatarUrl={item.raterAvatarUrl}
                      size={38}
                    />
                    <View style={styles.flex}>
                      <AppText variant="label" color="textPrimary" numberOfLines={1}>
                        {item.raterName}
                      </AppText>
                      <AppText variant="caption" color="textMuted">
                        {formatRatingDateAr(item.createdAt)}
                      </AppText>
                    </View>
                  </Pressable>
                  <View style={[styles.starsRow, { gap: 2 }]}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <FontAwesome
                        key={s}
                        name={s <= item.rating ? 'star' : 'star-o'}
                        size={13}
                        color={s <= item.rating ? colors.warning : colors.textMuted}
                      />
                    ))}
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push({
                      pathname: ROUTES.listingDetail,
                      params: { id: item.listingId },
                    })
                  }
                >
                  <AppText variant="caption" color="primary" numberOfLines={1}>
                    الإعلان: {item.listingTitle}
                  </AppText>
                </Pressable>

                {item.comment ? (
                  <>
                    <Divider spacingY="xs" />
                    <AppText variant="bodySmall" color="textSecondary">
                      {item.comment}
                    </AppText>
                  </>
                ) : null}
              </View>
            </Card>
          ))}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  itemWrap: {
    direction: 'rtl',
  },
  itemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  raterLink: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'rtl',
  },
});
