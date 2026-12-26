import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  Divider,
  Input,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { AuthFeedback, useAuth } from '@/features/auth';
import {
  AVATAR_LIMITS,
  EDUCATION_STAGES,
  EGYPT_GOVERNORATES,
  ProfileAvatar,
  updateCurrentUserProfile,
  uploadCurrentUserAvatar,
  validateProfileForm,
  type EducationStage,
  type ProfileFormErrors,
} from '@/features/profile';
import { useTheme } from '@/theme';

export default function EditProfileScreen() {
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const { profile, refreshProfile } = useAuth();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [governorate, setGovernorate] = useState(profile?.governorate ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [educationStage, setEducationStage] = useState<EducationStage | null>(
    (profile?.education_stage as EducationStage | null) ?? null
  );
  const [gradeLevel, setGradeLevel] = useState(profile?.grade_level ?? '');
  const [schoolName, setSchoolName] = useState(profile?.school_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    profile?.avatar_url ?? null
  );

  const [fieldErrors, setFieldErrors] = useState<ProfileFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);

  const savingRef = useRef(false);
  const uploadingRef = useRef(false);
  const isBusy = isSaving || isUploadingAvatar;

  const handlePickAvatar = async () => {
    if (uploadingRef.current || isSaving) return;

    setFormError(null);
    setSuccessMessage(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setFormError(
        'يرجى السماح بالوصول إلى مكتبة الصور لاختيار صورتك الشخصية.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });

    if (result.canceled || !result.assets?.[0]) {
      return;
    }

    const picked = result.assets[0];
    uploadingRef.current = true;
    setIsUploadingAvatar(true);

    try {
      const uploadRes = await uploadCurrentUserAvatar(
        {
          uri: picked.uri,
          mimeType: picked.mimeType,
          fileSize: picked.fileSize,
          fileName: picked.fileName,
        },
        avatarUrl
      );

      if (!uploadRes.ok || !uploadRes.data) {
        setFormError(uploadRes.errorMessage ?? 'تعذر رفع الصورة الشخصية.');
        return;
      }

      setAvatarUrl(uploadRes.data.avatar_url);
      await refreshProfile();
      setSuccessMessage('تم تحديث الصورة الشخصية بنجاح.');
    } finally {
      uploadingRef.current = false;
      setIsUploadingAvatar(false);
    }
  };

  const handleSave = async () => {
    if (savingRef.current || isUploadingAvatar) return;

    setFormError(null);
    setSuccessMessage(null);

    const input = {
      fullName,
      governorate,
      city,
      educationStage,
      gradeLevel,
      schoolName,
      bio,
    };

    const errors = validateProfileForm(input);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      return;
    }

    savingRef.current = true;
    setIsSaving(true);

    try {
      const result = await updateCurrentUserProfile(input);

      if (!result.ok) {
        setFormError(
          result.errorMessage ?? 'تعذر حفظ التعديلات. يرجى المحاولة مرة أخرى.'
        );
        return;
      }

      await refreshProfile();
      setSuccessMessage('تم حفظ بيانات ملفك الشخصي بنجاح.');
      router.back();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="تعديل الملف الشخصي"
        subtitle="حدّث اسمك ومنطقتك العامة وبياناتك الدراسية"
        trailing={
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            disabled={isBusy}
            onPress={() => router.back()}
          />
        }
      />

      <Card>
        <View style={[styles.stack, { gap: spacing.md }]}>
          {formError ? <AuthFeedback tone="error" message={formError} /> : null}
          {successMessage ? (
            <AuthFeedback tone="success" message={successMessage} />
          ) : null}

          <View style={[styles.avatarBox, { gap: spacing.sm }]}>
            <ProfileAvatar
              fullName={fullName || profile?.full_name}
              avatarUrl={avatarUrl}
              size={88}
              uploading={isUploadingAvatar}
            />
            <Button
              label="اختيار صورة شخصية"
              variant="secondary"
              size="sm"
              loading={isUploadingAvatar}
              disabled={isBusy}
              onPress={() => void handlePickAvatar()}
            />
            <AppText variant="caption" color="textMuted" align="center">
              JPG أو PNG أو WebP — بحد أقصى {AVATAR_LIMITS.maxMegabytesLabel}
            </AppText>
          </View>

          <Divider spacingY="xs" />

          <Input
            label="الاسم الكامل"
            placeholder="مثال: عمر محمود"
            value={fullName}
            onChangeText={(text) => {
              setFullName(text);
              if (fieldErrors.fullName) {
                setFieldErrors((prev) => ({ ...prev, fullName: undefined }));
              }
            }}
            error={fieldErrors.fullName}
            editable={!isBusy}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              المحافظة
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
              contentContainerStyle={[styles.chipsRow, { gap: spacing.xs }]}
            >
              {EGYPT_GOVERNORATES.map((gov) => {
                const selected = governorate === gov;
                return (
                  <Pressable
                    key={gov}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isBusy}
                    onPress={() => setGovernorate(selected ? '' : gov)}
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected ? colors.primary : colors.borderStrong,
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surface,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      color={selected ? 'primary' : 'textSecondary'}
                    >
                      {gov}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <Input
            label="المنطقة العامة"
            placeholder="مثال: مدينة نصر، الدقي، سموحة"
            helperText="اكتب المنطقة العامة فقط — لا تكتب عنوانًا تفصيليًا أو رقم هاتف."
            value={city}
            onChangeText={(text) => {
              setCity(text);
              if (fieldErrors.city) {
                setFieldErrors((prev) => ({ ...prev, city: undefined }));
              }
            }}
            error={fieldErrors.city}
            editable={!isBusy}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              المرحلة الدراسية (اختياري)
            </AppText>
            <View style={[styles.wrapChips, { gap: spacing.xs }]}>
              {EDUCATION_STAGES.map((stage) => {
                const selected = educationStage === stage.value;
                return (
                  <Pressable
                    key={stage.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isBusy}
                    onPress={() =>
                      setEducationStage(selected ? null : stage.value)
                    }
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected ? colors.primary : colors.borderStrong,
                        backgroundColor: selected
                          ? colors.primarySoft
                          : colors.surface,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      color={selected ? 'primary' : 'textSecondary'}
                    >
                      {stage.labelAr}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Input
            label="الصف الدراسي (اختياري)"
            placeholder="مثال: الصف الثالث الثانوي"
            value={gradeLevel}
            onChangeText={setGradeLevel}
            error={fieldErrors.gradeLevel}
            editable={!isBusy}
          />

          <Input
            label="اسم المدرسة أو المؤسسة (اختياري)"
            placeholder="اختياري — غير مطلوب الإفصاح عنه"
            value={schoolName}
            onChangeText={setSchoolName}
            error={fieldErrors.schoolName}
            editable={!isBusy}
          />

          <Input
            label="نبذة مختصرة (اختياري)"
            placeholder="اكتب نبذة قصيرة عن المواد أو الكتب التي تهتم بتبادلها"
            helperText="لا تضع رقم هاتفك أو عنوانك التفصيلي هنا."
            value={bio}
            onChangeText={(text) => {
              setBio(text);
              if (fieldErrors.bio) {
                setFieldErrors((prev) => ({ ...prev, bio: undefined }));
              }
            }}
            error={fieldErrors.bio}
            multiline
            numberOfLines={3}
            style={styles.bioInput}
            editable={!isBusy}
          />

          <Button
            label="حفظ التعديلات"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSaving}
            disabled={isBusy}
            onPress={() => void handleSave()}
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  avatarBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  chipsScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  chipsRow: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  chip: {
    borderWidth: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioInput: {
    minHeight: 88,
    textAlignVertical: 'top',
  },
});
