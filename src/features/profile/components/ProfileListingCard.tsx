import React from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card, Divider } from '@/components';
import { LISTING_MODES } from '@/constants';
import { useTheme } from '@/theme';
import { formatEGP } from '@/utils';

import { LISTING_STATUS_META } from '../constants';
import type { ProfileListingSummary } from '../types';

export interface ProfileListingCardProps {
  listing: ProfileListingSummary;
  busy?: boolean;
  onEdit?: (listingId: string) => void;
  onPause?: (listing: ProfileListingSummary) => void;
  onReactivate?: (listing: ProfileListingSummary) => void;
  onMarkSold?: (listing: ProfileListingSummary) => void;
  onDelete?: (listing: ProfileListingSummary) => void;
}

export function ProfileListingCard({
  listing,
  busy = false,
  onEdit,
  onPause,
  onReactivate,
  onMarkSold,
  onDelete,
}: ProfileListingCardProps) {
  const { spacing } = useTheme();
  const modeMeta = LISTING_MODES[listing.listingMode];
  const statusMeta = LISTING_STATUS_META[listing.status];
  const locationText = listing.city
    ? `${listing.governorate} - ${listing.city}`
    : listing.governorate;

  const canPause = listing.status === 'active';
  const canReactivate = listing.status === 'paused' || listing.status === 'draft';
  const canMarkSold =
    listing.status === 'active' ||
    listing.status === 'paused' ||
    listing.status === 'reserved';
  const canEdit =
    listing.status !== 'rejected' &&
    listing.status !== 'sold' &&
    listing.status !== 'completed';

  return (
    <Card padding="md">
      <View style={[styles.stack, { gap: spacing.sm }]}>
        <View style={[styles.badgeRow, { gap: spacing.xs }]}>
          <Badge label={modeMeta.labelAr} tone={listing.listingMode} />
          <Badge label={statusMeta.labelAr} tone={statusMeta.tone} />
          {listing.categoryNameAr ? (
            <Badge label={listing.categoryNameAr} tone="neutral" />
          ) : null}
        </View>

        <AppText variant="h3" color="textPrimary" numberOfLines={2}>
          {listing.title}
        </AppText>

        <View style={[styles.metaRow, { gap: spacing.sm }]}>
          <AppText variant="label" color="primary">
            {listing.listingMode === 'free'
              ? 'مجانًا'
              : listing.listingMode === 'exchange' && !listing.priceEgp
                ? 'للتبادل'
                : formatEGP(listing.priceEgp)}
          </AppText>

          <AppText variant="caption" color="textMuted">
            {locationText}
          </AppText>
        </View>

        {listing.status === 'rejected' ? (
          <AppText variant="caption" color="error">
            تم رفض هذا الإعلان من قِبل الإدارة ولا يمكن إعادة تفعيله.
          </AppText>
        ) : null}

        <Divider spacingY="xs" />

        <View style={[styles.actionsRow, { gap: spacing.xs }]}>
          {canEdit && onEdit ? (
            <Button
              label="تعديل"
              variant="secondary"
              size="sm"
              disabled={busy}
              onPress={() => onEdit(listing.id)}
            />
          ) : null}

          {canPause && onPause ? (
            <Button
              label="إيقاف مؤقت"
              variant="outline"
              size="sm"
              disabled={busy}
              onPress={() => onPause(listing)}
            />
          ) : null}

          {canReactivate && onReactivate ? (
            <Button
              label="إعادة تفعيل"
              variant="secondary"
              size="sm"
              disabled={busy}
              onPress={() => onReactivate(listing)}
            />
          ) : null}

          {canMarkSold && onMarkSold ? (
            <Button
              label="تم البيع"
              variant="outline"
              size="sm"
              disabled={busy}
              onPress={() => onMarkSold(listing)}
            />
          ) : null}

          {onDelete ? (
            <Button
              label="حذف"
              variant="danger"
              size="sm"
              disabled={busy}
              onPress={() => onDelete(listing)}
            />
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
});
