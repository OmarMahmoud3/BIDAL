import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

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
import { ROUTES } from '@/constants';
import {
  AuthFeedback,
  resendVerificationEmail,
  useAuth,
  validateEmail,
} from '@/features/auth';
import { useTheme } from '@/theme';

const RESEND_COOLDOWN_SECONDS = 60;

export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const { spacing } = useTheme();
  const { authLinkError, clearAuthLinkError } = useAuth();

  const initialEmail = typeof params.email === 'string' ? params.email : '';
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (submittingRef.current || cooldown > 0) return;

    setErrorMessage(null);
    setSuccessMessage(null);

    const nextEmailError = validateEmail(email);
    setEmailError(nextEmailError);
    if (nextEmailError) {
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await resendVerificationEmail(email);

      if (!result.ok) {
        setErrorMessage(
          result.errorMessage ??
            'تعذر إعادة إرسال رسالة التفعيل حاليًا. حاول لاحقًا.'
        );
        return;
      }

      setSuccessMessage(
        'تم إعادة إرسال رسالة التفعيل بنجاح. يرجى فحص بريدك الإلكتروني.'
      );
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="تفعيل البريد الإلكتروني"
        subtitle="خطوة أخيرة لتأمين حسابك على بِدَال"
        trailing={<Badge label="التحقق" tone="primary" />}
      />

      <Card>
        <View style={[styles.stack, { gap: spacing.md }]}>
          <AuthFeedback
            tone="info"
            message="أرسلنا رسالة تحتوي على رابط تفعيل إلى بريدك الإلكتروني. افتح الرابط لتفعيل حسابك ثم عد لتسجيل الدخول."
          />

          {authLinkError ? (
            <AuthFeedback tone="error" message={authLinkError} />
          ) : null}

          {errorMessage ? (
            <AuthFeedback tone="error" message={errorMessage} />
          ) : null}

          {successMessage ? (
            <AuthFeedback tone="success" message={successMessage} />
          ) : null}

          <Input
            label="البريد الإلكتروني"
            placeholder="student@example.com"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              if (emailError) setEmailError(null);
              if (errorMessage) setErrorMessage(null);
            }}
            error={emailError ?? undefined}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!isSubmitting}
          />

          <AppText variant="caption" color="textMuted">
            لم تصلك الرسالة؟ تحقق من مجلد الرسائل غير المرغوب فيها (Spam) أو اطلب إعادة الإرسال.
          </AppText>

          <Button
            label={
              cooldown > 0
                ? `إعادة الإرسال بعد ${cooldown} ثانية`
                : 'إعادة إرسال رسالة التفعيل'
            }
            variant="secondary"
            size="md"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting || cooldown > 0}
            onPress={() => void handleResend()}
          />

          <Divider spacingY="xs" />

          <Button
            label="العودة لتسجيل الدخول"
            variant="primary"
            size="lg"
            fullWidth
            disabled={isSubmitting}
            onPress={() => {
              clearAuthLinkError();
              router.replace(ROUTES.login);
            }}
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
});
