import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Card,
  EmptyState,
  ScreenContainer,
  ScreenHeader,
  Section,
} from '@/components';
import { APP_CONFIG, LISTING_MODES } from '@/constants';
import { useTheme } from '@/theme';

export default function HomeScreen() {
  const { spacing } = useTheme();

  return (
    <ScreenContainer scrollable>
      <ScreenHeader
        title={APP_CONFIG.arabicName}
        subtitle={APP_CONFIG.tagline}
        trailing={<Badge label={APP_CONFIG.currencySymbol} tone="primary" />}
      />

      <Section title="خيارات التبادل المتاحة">
        <Card>
          <View style={[styles.modesRow, { gap: spacing.sm }]}>
            <Badge label={LISTING_MODES.exchange.labelAr} tone="exchange" />
            <Badge label={LISTING_MODES.sale.labelAr} tone="sale" />
            <Badge label={LISTING_MODES.gift.labelAr} tone="gift" />
          </View>
          <AppText
            variant="bodySmall"
            color="textSecondary"
            style={{ marginTop: spacing.md }}
          >
            البنية الأساسية للتطبيق جاهزة وتدعم العربية من اليمين إلى اليسار (RTL) وعملة الجنيه المصري ({APP_CONFIG.currencyCode}).
          </AppText>
        </Card>
      </Section>

      <EmptyState
        badgeLabel="المرحلة الأساسية"
        title="لا توجد إعلانات بعد"
        description="سيتم ربط عرض الكتب والأدوات الدراسية وإنشاء الإعلانات في المهام القادمة."
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  modesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
});
