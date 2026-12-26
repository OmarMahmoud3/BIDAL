import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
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
  sendPasswordResetEmail,
  validateEmail,
} from '@/features/auth';
import { useTheme } from '@/theme';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { spacing } = useTheme();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    setFormError(null);
    setSuccessMessage(null);

    const nextEmailError = validateEmail(email);
    setEmailError(nextEmailError);
    if (nextEmailError) {
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await sendPasswordResetEmail(email);

      if (!result.ok) {
        setFormError(
          result.errorMessage ??
            'تعذر إرسال رابط استعادة كلمة المرور. يرجى المحاولة لاحقًا.'
        );
        return;
      }

      setSuccessMessage(
        'إذا كان هذا البريد مسجلًا لدينا، فقد تم إرسال رابط استعادة كلمة المرور إليه. يرجى التحقق من بريدك الوارد أو مجلد الرسائل غير المرغوب فيها.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="استعادة كلمة المرور"
        subtitle="أدخل بريدك الإلكتروني لإرسال رابط إعادة تعيين كلمة المرور"
      />

      <Card>
        <View style={[styles.formStack, { gap: spacing.md }]}>
          {formError ? <AuthFeedback tone="error" message={formError} /> : null}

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
              if (formError) setFormError(null);
            }}
            error={emailError ?? undefined}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            editable={!isSubmitting}
          />

          <Button
            label="إرسال رابط الاستعادة"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isSubmitting}
            onPress={() => void handleSubmit()}
          />

          <Divider spacingY="xs" />

          <Button
            label="العودة لتسجيل الدخول"
            variant="outline"
            size="md"
            fullWidth
            disabled={isSubmitting}
            onPress={() => router.replace(ROUTES.login)}
          />
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  formStack: {
    width: '100%',
    direction: 'rtl',
  },
});
