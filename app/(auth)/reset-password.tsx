import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Divider,
  Input,
  ScreenContainer,
  ScreenHeader,
} from '@/components';
import { ROUTES } from '@/constants';
import {
  AuthFeedback,
  updateUserPassword,
  useAuth,
  validateConfirmPassword,
  validatePassword,
} from '@/features/auth';
import { useTheme } from '@/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const {
    hasRecoverySession,
    authLinkError,
    cancelPasswordRecovery,
    completePasswordRecovery,
  } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);

  const submittingRef = useRef(false);
  const cancellingRef = useRef(false);

  const isBusy = isSubmitting || isCancelling;

  const handleUpdatePassword = async () => {
    if (submittingRef.current || cancellingRef.current) return;

    setFormError(null);
    setSuccessMessage(null);

    const nextPasswordError = validatePassword(newPassword);
    const nextConfirmError = validateConfirmPassword(
      newPassword,
      confirmPassword
    );
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);

    if (nextPasswordError || nextConfirmError) {
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await updateUserPassword(newPassword);

      if (!result.ok) {
        setFormError(
          result.errorMessage ??
            'تعذر تحديث كلمة المرور. يرجى طلب رابط استعادة جديد.'
        );
        return;
      }

      setNewPassword('');
      setConfirmPassword('');

      // Clear pending recovery state and terminate the temporary recovery session
      // locally so the user logs in cleanly with their new password.
      await completePasswordRecovery();

      setSuccessMessage(
        'تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول باستخدام كلمة المرور الجديدة.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleProceedToLoginAfterReset = () => {
    router.replace(ROUTES.login);
  };

  const handleCancelAndNavigate = async (
    destination: typeof ROUTES.login | typeof ROUTES.forgotPassword
  ) => {
    if (cancellingRef.current || submittingRef.current) return;

    setFormError(null);
    cancellingRef.current = true;
    setIsCancelling(true);

    try {
      const result = await cancelPasswordRecovery();
      if (!result.ok) {
        setFormError(
          result.errorMessage ??
            'تعذر إنهاء جلسة الاستعادة. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
        );
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      router.replace(destination);
    } finally {
      cancellingRef.current = false;
      setIsCancelling(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="تعيين كلمة مرور جديدة"
        subtitle="أدخل كلمة مرور جديدة قوية لتأمين حسابك"
        trailing={<Badge label="الاستعادة" tone="primary" />}
      />

      <Card>
        <View style={[styles.stack, { gap: spacing.md }]}>
          {successMessage ? (
            <>
              <AuthFeedback tone="success" message={successMessage} />
              <Button
                label="تسجيل الدخول بكلمة المرور الجديدة"
                variant="primary"
                size="lg"
                fullWidth
                onPress={handleProceedToLoginAfterReset}
              />
            </>
          ) : !hasRecoverySession ? (
            <>
              <AuthFeedback
                tone="error"
                message={
                  authLinkError ??
                  'رابط استعادة كلمة المرور غير صالح أو منتهي الصلاحية أو تم استخدامه بالفعل. يرجى طلب رابط جديد.'
                }
              />
              {formError ? (
                <AuthFeedback tone="error" message={formError} />
              ) : null}
              <Button
                label="طلب رابط استعادة جديد"
                variant="primary"
                size="lg"
                fullWidth
                loading={isCancelling}
                disabled={isBusy}
                onPress={() =>
                  void handleCancelAndNavigate(ROUTES.forgotPassword)
                }
              />
              <Button
                label="العودة لتسجيل الدخول"
                variant="outline"
                size="md"
                fullWidth
                loading={isCancelling}
                disabled={isBusy}
                onPress={() => void handleCancelAndNavigate(ROUTES.login)}
              />
            </>
          ) : (
            <>
              {formError ? (
                <AuthFeedback tone="error" message={formError} />
              ) : null}

              <Input
                label="كلمة المرور الجديدة"
                placeholder="8 أحرف على الأقل (حروف وأرقام)"
                helperText="استخدم 8 أحرف على الأقل تشمل حروفًا وأرقامًا."
                value={newPassword}
                onChangeText={(text) => {
                  setNewPassword(text);
                  if (passwordError) setPasswordError(null);
                  if (formError) setFormError(null);
                }}
                error={passwordError ?? undefined}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!isBusy}
              />

              <Input
                label="تأكيد كلمة المرور الجديدة"
                placeholder="أعد إدخال كلمة المرور الجديدة"
                value={confirmPassword}
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  if (confirmError) setConfirmError(null);
                  if (formError) setFormError(null);
                }}
                error={confirmError ?? undefined}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                textContentType="newPassword"
                editable={!isBusy}
              />

              <Button
                label="حفظ كلمة المرور الجديدة"
                variant="primary"
                size="lg"
                fullWidth
                loading={isSubmitting}
                disabled={isBusy}
                onPress={() => void handleUpdatePassword()}
              />

              <Divider spacingY="xs" />

              <Button
                label="إلغاء والعودة لتسجيل الدخول"
                variant="outline"
                size="md"
                fullWidth
                loading={isCancelling}
                disabled={isBusy}
                onPress={() => void handleCancelAndNavigate(ROUTES.login)}
              />
            </>
          )}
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
});
