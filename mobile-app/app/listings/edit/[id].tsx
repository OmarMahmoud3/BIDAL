import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  AppText,
  Button,
  Card,
  Divider,
  EmptyState,
  Input,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { APP_CONFIG, ROUTES } from '@/constants';
import { AuthFeedback } from '@/features/auth';
import { useCategories } from '@/features/categories';
import {
  fetchOwnListingForEdit,
  ITEM_CONDITIONS,
  ListingImagePicker,
  TRANSACTION_TYPES,
  updateOwnListingWithImages,
  validateCreateListingForm,
  type CreateListingFormErrors,
  type ItemCondition,
  type SelectedListingImage,
  type TransactionType,
} from '@/features/listings';
import { EGYPT_GOVERNORATES } from '@/features/profile';
import { useTheme } from '@/theme';

export default function EditListingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const listingId = typeof params.id === 'string' ? params.id : '';

  const { colors, radii, spacing } = useTheme();
  const { flatCategories, isLoading: isCategoriesLoading } = useCategories();

  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [transactionType, setTransactionType] =
    useState<TransactionType>('exchange');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subject, setSubject] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [condition, setCondition] = useState<ItemCondition | null>('good');
  const [priceText, setPriceText] = useState('');
  const [governorate, setGovernorate] = useState('');
  const [area, setArea] = useState('');
  const [images, setImages] = useState<SelectedListingImage[]>([]);
  const [originalImages, setOriginalImages] = useState<SelectedListingImage[]>(
    []
  );

  const [fieldErrors, setFieldErrors] = useState<CreateListingFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const savingRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      if (!listingId) {
        if (!cancelled) {
          setNotFound(true);
          setIsLoading(false);
        }
        return;
      }

      const res = await fetchOwnListingForEdit(listingId);
      if (cancelled) return;

      if (!res.ok || !res.data) {
        setNotFound(Boolean(res.notFound));
        setLoadError(res.errorMessage ?? 'تعذر تحميل بيانات الإعلان.');
        setIsLoading(false);
        return;
      }

      const d = res.data;
      setTransactionType(d.transactionType);
      setTitle(d.title);
      setDescription(d.description);
      setCategoryId(d.categoryId);
      setSubject(d.subject);
      setGradeLevel(d.gradeLevel);
      setCondition(d.condition);
      setPriceText(d.priceText);
      setGovernorate(d.governorate);
      setArea(d.area);
      setImages(d.images);
      setOriginalImages(d.images);
      setIsLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  const handleSave = async () => {
    if (savingRef.current || !listingId) return;
    setFormError(null);

    const input = {
      title,
      description,
      categoryId,
      subject,
      gradeLevel,
      condition,
      priceText: transactionType === 'free' ? '0' : priceText,
      transactionType,
      governorate,
      area,
    };

    const errors = validateCreateListingForm(input, images);
    setFieldErrors(errors);

    if (Object.keys(errors).length > 0) {
      setFormError('يرجى مراجعة الحقول المطلوبة قبل الحفظ.');
      return;
    }

    savingRef.current = true;
    setIsSaving(true);

    try {
      const res = await updateOwnListingWithImages(
        listingId,
        input,
        images,
        originalImages
      );
      if (!res.ok) {
        setFormError(res.errorMessage ?? 'تعذر حفظ التعديلات.');
        return;
      }
      router.back();
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <ScreenContainer>
        <ScreenHeader
          title="تعديل الإعلان"
          trailing={
            <Button
              label="رجوع"
              variant="ghost"
              size="sm"
              onPress={() => router.back()}
            />
          }
        />
        <Card>
          <View style={[styles.centerBox, { gap: spacing.sm }]}>
            <ActivityIndicator size="large" color={colors.primary} />
            <AppText variant="bodySmall" color="textSecondary" align="center">
              جارٍ تحميل بيانات الإعلان...
            </AppText>
          </View>
        </Card>
      </ScreenContainer>
    );
  }

  if (notFound) {
    return (
      <ScreenContainer scrollable>
        <ScreenHeader
          title="تعديل الإعلان"
          trailing={
            <Button
              label="رجوع"
              variant="ghost"
              size="sm"
              onPress={() => router.back()}
            />
          }
        />
        <EmptyState
          badgeLabel="غير مصرح"
          title="لا يمكن تعديل هذا الإعلان"
          description={loadError ?? 'الإعلان غير موجود أو لا تملك صلاحية تعديله.'}
          actionLabel="العودة لحسابي"
          onActionPress={() => router.replace(ROUTES.profile)}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="تعديل الإعلان"
        subtitle="حدّث بيانات إعلانك أو الصور المرفقة"
        trailing={
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            disabled={isSaving}
            onPress={() => router.back()}
          />
        }
      />

      <Card>
        <View style={[styles.stack, { gap: spacing.md }]}>
          {formError ? <AuthFeedback tone="error" message={formError} /> : null}
          {loadError ? <AuthFeedback tone="error" message={loadError} /> : null}

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              نوع العملية *
            </AppText>
            <View style={[styles.wrapChips, { gap: spacing.xs }]}>
              {TRANSACTION_TYPES.map((item) => {
                const selected = transactionType === item.value;
                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isSaving}
                    onPress={() => {
                      setTransactionType(item.value);
                      if (item.value === 'free') setPriceText('0');
                    }}
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected
                          ? colors.primary
                          : colors.borderStrong,
                        backgroundColor: selected
                          ? colors.primary
                          : colors.surface,
                        paddingHorizontal: spacing.md,
                        paddingVertical: spacing.xs,
                      },
                    ]}
                  >
                    <AppText
                      variant="caption"
                      color={selected ? 'textInverse' : 'textPrimary'}
                    >
                      {item.labelAr}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Input
            label={`السعر (${APP_CONFIG.currencySymbol})`}
            value={transactionType === 'free' ? '0' : priceText}
            onChangeText={setPriceText}
            error={fieldErrors.priceText}
            keyboardType="decimal-pad"
            editable={!isSaving && transactionType !== 'free'}
          />

          <Input
            label="عنوان الإعلان *"
            value={title}
            onChangeText={setTitle}
            error={fieldErrors.title}
            editable={!isSaving}
          />

          <Input
            label="الوصف *"
            value={description}
            onChangeText={setDescription}
            error={fieldErrors.description}
            multiline
            numberOfLines={4}
            style={styles.multiline}
            editable={!isSaving}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              الفئة *
            </AppText>
            {isCategoriesLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={[styles.scrollChips, { gap: spacing.xs }]}
              >
                {flatCategories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={isSaving}
                      onPress={() => setCategoryId(cat.id)}
                      style={[
                        styles.chip,
                        {
                          borderRadius: radii.full,
                          borderColor: selected
                            ? colors.primary
                            : colors.borderStrong,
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
                        {cat.name_ar}
                      </AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          <Input
            label="المادة الدراسية (اختياري)"
            value={subject}
            onChangeText={setSubject}
            error={fieldErrors.subject}
            editable={!isSaving}
          />

          <Input
            label="الصف الدراسي (اختياري)"
            value={gradeLevel}
            onChangeText={setGradeLevel}
            error={fieldErrors.gradeLevel}
            editable={!isSaving}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              حالة المنتج *
            </AppText>
            <View style={[styles.wrapChips, { gap: spacing.xs }]}>
              {ITEM_CONDITIONS.map((item) => {
                const selected = condition === item.value;
                return (
                  <Pressable
                    key={item.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isSaving}
                    onPress={() => setCondition(item.value)}
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected
                          ? colors.primary
                          : colors.borderStrong,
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
                      {item.labelAr}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              المحافظة *
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.scrollChips, { gap: spacing.xs }]}
            >
              {EGYPT_GOVERNORATES.map((gov) => {
                const selected = governorate === gov;
                return (
                  <Pressable
                    key={gov}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isSaving}
                    onPress={() => setGovernorate(gov)}
                    style={[
                      styles.chip,
                      {
                        borderRadius: radii.full,
                        borderColor: selected
                          ? colors.primary
                          : colors.borderStrong,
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
            value={area}
            onChangeText={setArea}
            error={fieldErrors.area}
            editable={!isSaving}
          />

          <Divider spacingY="xs" />

          <ListingImagePicker
            images={images}
            onChange={setImages}
            onError={setFormError}
            disabled={isSaving}
            error={fieldErrors.images}
          />

          <Divider spacingY="xs" />

          <Button
            label="حفظ التعديلات"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSaving}
            disabled={isSaving}
            onPress={() => void handleSave()}
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },
  stack: {
    width: '100%',
    direction: 'rtl',
  },
  multiline: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  scrollChips: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  chip: {
    borderWidth: 1,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
