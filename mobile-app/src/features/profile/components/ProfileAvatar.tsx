import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  View,
} from 'react-native';

import { AppText } from '@/components';
import { useTheme } from '@/theme';

import { getProfileInitials } from '../utils/validation';

export interface ProfileAvatarProps {
  fullName?: string | null;
  avatarUrl?: string | null;
  size?: number;
  uploading?: boolean;
}

export function ProfileAvatar({
  fullName,
  avatarUrl,
  size = 84,
  uploading = false,
}: ProfileAvatarProps) {
  const { colors } = useTheme();
  const [imageError, setImageError] = useState(false);

  const showImage = Boolean(avatarUrl) && !imageError;
  const initials = getProfileInitials(fullName);

  return (
    <View
      accessibilityLabel={`الصورة الشخصية لـ ${fullName ?? 'الطالب'}`}
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primarySoft,
          borderColor: colors.primary,
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: avatarUrl as string }}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          resizeMode="cover"
          onError={() => setImageError(true)}
        />
      ) : (
        <AppText
          variant={size >= 80 ? 'h1' : 'h2'}
          color="primary"
          align="center"
        >
          {initials}
        </AppText>
      )}

      {uploading ? (
        <View
          style={[
            styles.overlay,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
            },
          ]}
        >
          <ActivityIndicator size="small" color={colors.textInverse} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  overlay: {
    position: 'absolute',
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
