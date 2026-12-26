import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import React from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';

import { useModalMotion } from '@/shared/animations';
import { useTheme } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  iconName?: keyof typeof MaterialIcons.glyphMap;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  destructive = false,
  loading = false,
  iconName,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const { colors, radii, shadows, spacing } = useTheme();
  const { backdropStyle, contentStyle } = useModalMotion(visible);

  const handleDismiss = () => {
    if (!loading) {
      onCancel();
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={handleDismiss}
    >
      <View style={styles.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق النافذة"
            style={StyleSheet.absoluteFill}
            onPress={handleDismiss}
          />
        </Animated.View>

        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.dialog,
            shadows.md,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              borderRadius: radii.xl,
              padding: spacing.xl,
              gap: spacing.md,
            },
            contentStyle,
          ]}
        >
          {iconName ? (
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: destructive
                    ? colors.errorSoft
                    : colors.primarySoft,
                },
              ]}
            >
              <MaterialIcons
                name={iconName}
                size={26}
                color={destructive ? colors.error : colors.primary}
              />
            </View>
          ) : null}

          <View style={{ gap: spacing.xs }}>
            <AppText variant="h3" color="textPrimary" align="center">
              {title}
            </AppText>
            <AppText variant="bodySmall" color="textSecondary" align="center">
              {message}
            </AppText>
          </View>

          <View style={[styles.actionsRow, { gap: spacing.sm, marginTop: spacing.xs }]}>
            <View style={styles.flex}>
              <Button
                label={confirmLabel}
                variant={destructive ? 'danger' : 'primary'}
                size="md"
                fullWidth
                loading={loading}
                disabled={loading}
                onPress={onConfirm}
              />
            </View>

            <View style={styles.flex}>
              <Button
                label={cancelLabel}
                variant="outline"
                size="md"
                fullWidth
                disabled={loading}
                onPress={handleDismiss}
              />
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    backgroundColor: 'rgba(24, 28, 28, 0.52)',
  },
  dialog: {
    width: '100%',
    maxWidth: 380,
    borderWidth: 1,
    alignItems: 'center',
    direction: 'rtl',
  },
  iconBadge: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    direction: 'rtl',
  },
  flex: {
    flex: 1,
  },
});
