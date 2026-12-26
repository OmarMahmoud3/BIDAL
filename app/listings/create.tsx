import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  Input,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { APP_CONFIG, ROUTES } from '@/constants';
import { AuthFeedback, useAuth } from '@/features/auth';
import { useCategories } from '@/features/categories';
import {
  createListingWithImages,
  ITEM_CONDITIONS,
  ListingImagePicker,
  TRANSACTION_TYPES,
  validateCreateListingForm,
  type CreateListingFormErrors,
  type ItemCondition,
  type SelectedListingImage,
  type TransactionType,
} from '@/features/listings';
import { EGYPT_GOVERNORATES } from '@/features/profile';
import { useTheme } from '@/theme';

export default function CreateListingScreen() {
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const { profile } = useAuth();
  const {
    categories,
    isLoading: isCategoriesLoading,
    errorMessage: categoriesError,
    reload: reloadCategories,
  } = useCategories();

  const [transactionType, setTransactionType] =
    useState<TransactionType>('exchange');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [selectedParentCategoryId, setSelectedParentCategoryId] = useState('');
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState('');
  const [subject, setSubject] = useState('');
  const [gradeLevel, setGradeLevel] = useState(profile?.grade_level ?? '');
  const [condition, setCondition] = useState<ItemCondition | null>('good');
  const [priceText, setPriceText] = useState('');
  const [governorate, setGovernorate] = useState(profile?.governorate ?? '');
  const [area, setArea] = useState(profile?.city ?? '');
  const [images, setImages] = useState<SelectedListingImage[]>([]);

  const [fieldErrors, setFieldErrors] = useState<CreateListingFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [publishedId, setPublishedId] = useState<string | null>(null);
  const [publishedImagesCount, setPublishedImagesCount] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const selectedParentCategory = useMemo(
    () => categories.find((c) => c.id === selectedParentCategoryId) ?? null,
    [categories, selectedParentCategoryId]
  );

  const effectiveCategoryId =
    selectedSubcategoryId || selectedParentCategoryId;

  const handleSelectTransactionType = (nextType: TransactionType) => {
    setTransactionType(nextType);
    setFieldErrors((prev) => ({ ...prev, priceText: undefined }));
    if (nextType === 'free') {
      setPriceText('0');
    } else if (priceText === '0') {
      setPriceText('');
    }
  };

  const resetFormForAnother = () => {
    setTransactionType('exchange');
    setTitle('');
    setDescription('');
    setSelectedParentCategoryId('');
    setSelectedSubcategoryId('');
    setSubject('');
    setGradeLevel(profile?.grade_level ?? '');
    setCondition('good');
    setPriceText('');
    setGovernorate(profile?.governorate ?? '');
    setArea(profile?.city ?? '');
    setImages([]);
    setFieldErrors({});
    setFormError(null);
    setPublishedId(null);
    setPublishedImagesCount(0);
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    setFormError(null);

    const input = {
      title,
      description,
      categoryId: effectiveCategoryId,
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
      setFormError('يرجى مراجعة الحقول المطلوبة قبل نشر الإعلان.');
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await createListingWithImages(input, images);

      if (!result.ok || !result.listingId) {
        setFormError(
          result.errorMessage ?? 'تعذر نشر الإعلان حاليًا. يرجى المحاولة مرة أخرى.'
        );
        return;
      }

      setPublishedId(result.listingId);
      setPublishedImagesCount(result.uploadedImagesCount ?? 0);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (publishedId) {
    return (
      <ScreenContainer scrollable>
        <ScreenHeader
          title="تم نشر الإعلان"
          subtitle="إعلانك الآن متاح للطلاب على بِدَال"
          trailing={<Badge label="ناجح" tone="success" />}
        />

        <Card>
          <View style={[styles.stack, { gap: spacing.md }]}>
            <AuthFeedback
              tone="success"
              message={`تم نشر "${title.trim()}" بنجاح${publishedImagesCount > 0 ? ` مع ${publishedImagesCount} صور` : ''}.`}
            />

            <Button
              label="عرض إعلاناتي"
              variant="primary"
              size="lg"
              fullWidth
              onPress={() => router.replace(ROUTES.profile)}
            />

            <Button
              label="نشر إعلان آخر"
              variant="secondary"
              size="md"
              fullWidth
              onPress={resetFormForAnother}
            />

            <Button
              label="العودة للرئيسية"
              variant="outline"
              size="md"
              fullWidth
              onPress={() => router.replace(ROUTES.home)}
            />
          </View>
        </Card>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="إضافة إعلان جديد"
        subtitle="شارك كتبك أو أدواتك الدراسية للتبادل أو البيع أو الإهداء"
        trailing={
          <Button
            label="رجوع"
            variant="ghost"
            size="sm"
            disabled={isSubmitting}
            onPress={() => router.back()}
          />
        }
      />

      <Card>
        <View style={[styles.stack, { gap: spacing.md }]}>
          {formError ? <AuthFeedback tone="error" message={formError} /> : null}

          {/* Transaction Type */}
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
                    disabled={isSubmitting}
                    onPress={() => handleSelectTransactionType(item.value)}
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
                      variant="label"
                      color={selected ? 'textInverse' : 'textPrimary'}
                    >
                      {item.labelAr}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Price */}
          <Input
            label={
              transactionType === 'free'
                ? `السعر (${APP_CONFIG.currencySymbol})`
                : transactionType === 'sale'
                  ? `السعر المطلوب (${APP_CONFIG.currencySymbol}) *`
                  : `فرق سعر اختياري (${APP_CONFIG.currencySymbol})`
            }
            placeholder={
              transactionType === 'free'
                ? '0'
                : transactionType === 'sale'
                  ? 'مثال: 75'
                  : 'اختياري (اتركه فارغًا للتبادل المباشر)'
            }
            helperText={
              transactionType === 'free'
                ? 'الإهداء مجاني تمامًا (0 ج.م).'
                : 'يُمنع إدخال أسعار سالبة.'
            }
            value={transactionType === 'free' ? '0' : priceText}
            onChangeText={(text) => {
              setPriceText(text);
              if (fieldErrors.priceText) {
                setFieldErrors((prev) => ({ ...prev, priceText: undefined }));
              }
            }}
            error={fieldErrors.priceText}
            keyboardType="decimal-pad"
            editable={!isSubmitting && transactionType !== 'free'}
          />

          <Input
            label="عنوان الإعلان *"
            placeholder="مثال: كتاب الامتحان فيزياء - الصف الثالث الثانوي"
            value={title}
            onChangeText={(text) => {
              setTitle(text);
              if (fieldErrors.title) {
                setFieldErrors((prev) => ({ ...prev, title: undefined }));
              }
            }}
            error={fieldErrors.title}
            editable={!isSubmitting}
          />

          <Input
            label="الوصف *"
            placeholder="اذكر حالة الكتاب، سنة الطبعة، وهل به ملاحظات أو حلول..."
            value={description}
            onChangeText={(text) => {
              setDescription(text);
              if (fieldErrors.description) {
                setFieldErrors((prev) => ({ ...prev, description: undefined }));
              }
            }}
            error={fieldErrors.description}
            multiline
            numberOfLines={4}
            style={styles.multilineInput}
            editable={!isSubmitting}
          />

          {/* Live Categories Picker */}
          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              التصنيف *
            </AppText>
            {isCategoriesLoading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : categoriesError ? (
              <View style={{ gap: spacing.xs }}>
                <AuthFeedback tone="error" message={categoriesError} />
                <Button
                  label="إعادة تحميل التصنيفات"
                  variant="outline"
                  size="sm"
                  onPress={() => void reloadCategories()}
                />
              </View>
            ) : (
              <View style={[styles.wrapChips, { gap: spacing.xs }]}>
                {categories.map((cat) => {
                  const selected = selectedParentCategoryId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={isSubmitting}
                      onPress={() => {
                        setSelectedParentCategoryId(cat.id);
                        setSelectedSubcategoryId('');
                        setFieldErrors((prev) => ({
                          ...prev,
                          categoryId: undefined,
                        }));
                      }}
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
              </View>
            )}

            {selectedParentCategory &&
            selectedParentCategory.children.length > 0 ? (
              <View style={{ marginTop: spacing.xs, gap: spacing.xs }}>
                <AppText variant="caption" color="textMuted">
                  تصنيف فرعي (اختياري):
                </AppText>
                <View style={[styles.wrapChips, { gap: spacing.xs }]}>
                  {selectedParentCategory.children.map((sub) => {
                    const selected = selectedSubcategoryId === sub.id;
                    return (
                      <Pressable
                        key={sub.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        disabled={isSubmitting}
                        onPress={() =>
                          setSelectedSubcategoryId(selected ? '' : sub.id)
                        }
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
                          color={selected ? 'textInverse' : 'textSecondary'}
                        >
                          {sub.name_ar}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {fieldErrors.categoryId ? (
              <AppText
                variant="caption"
                color="error"
                accessibilityRole="alert"
              >
                {fieldErrors.categoryId}
              </AppText>
            ) : null}
          </View>

          <Input
            label="المادة الدراسية (اختياري)"
            placeholder="مثال: فيزياء، رياضيات، لغة إنجليزية"
            value={subject}
            onChangeText={setSubject}
            error={fieldErrors.subject}
            editable={!isSubmitting}
          />

          <Input
            label="الصف الدراسي (اختياري)"
            placeholder="مثال: الصف الثالث الثانوي"
            value={gradeLevel}
            onChangeText={setGradeLevel}
            error={fieldErrors.gradeLevel}
            editable={!isSubmitting}
          />

          {/* Condition */}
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
                    disabled={isSubmitting}
                    onPress={() => {
                      setCondition(item.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        condition: undefined,
                      }));
                    }}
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
            {fieldErrors.condition ? (
              <AppText
                variant="caption"
                color="error"
                accessibilityRole="alert"
              >
                {fieldErrors.condition}
              </AppText>
            ) : null}
          </View>

          {/* Governorate & Area */}
          <View style={{ gap: spacing.xs }}>
            <AppText variant="label" color="textPrimary">
              المحافظة *
            </AppText>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.horizontalScroll}
              contentContainerStyle={[styles.scrollChips, { gap: spacing.xs }]}
            >
              {EGYPT_GOVERNORATES.map((gov) => {
                const selected = governorate === gov;
                return (
                  <Pressable
                    key={gov}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={isSubmitting}
                    onPress={() => {
                      setGovernorate(gov);
                      setFieldErrors((prev) => ({
                        ...prev,
                        governorate: undefined,
                      }));
                    }}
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
            {fieldErrors.governorate ? (
              <AppText
                variant="caption"
                color="error"
                accessibilityRole="alert"
              >
                {fieldErrors.governorate}
              </AppText>
            ) : null}
          </View>

          <Input
            label="المنطقة العامة (اختياري)"
            placeholder="مثال: مدينة نصر، المعادي، الدقي"
            helperText="المنطقة العامة فقط — لا تكتب عنوانًا تفصيليًا أو رقم هاتف."
            value={area}
            onChangeText={(text) => {
              setArea(text);
              if (fieldErrors.area) {
                setFieldErrors((prev) => ({ ...prev, area: undefined }));
              }
            }}
            error={fieldErrors.area}
            editable={!isSubmitting}
          />

          <Divider spacingY="xs" />

          {/* Multi-image picker with preview, reorder, and remove */}
          <ListingImagePicker
            images={images}
            onChange={(next) => {
              setImages(next);
              if (fieldErrors.images) {
                setFieldErrors((prev) => ({ ...prev, images: undefined }));
              }
            }}
            onError={(msg) => setFormError(msg)}
            disabled={isSubmitting}
            error={fieldErrors.images}
          />

          <Divider spacingY="xs" />

          <Button
            label="نشر الإعلان"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting}
            onPress={() => void handleSubmit()}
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
  multilineInput: {
    minHeight: 100,
    textAlignVertical: 'top',
  },
  wrapChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    direction: 'rtl',
  },
  horizontalScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  scrollChips: {
    flexDirection: 'row',
    direction: 'rtl',
  },
  chip: {
    borderWidth: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
