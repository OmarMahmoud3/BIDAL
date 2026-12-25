import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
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
import { APP_CONFIG, ROUTES } from '@/constants';
import {
  AuthFeedback,
  GoogleSignInButton,
  signInWithGoogle,
  signUpWithEmail,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
} from '@/features/auth';
import { useTheme } from '@/theme';

export default function RegisterScreen() {
  const router = useRouter();
  const { spacing } = useTheme();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const isBusy = isEmailSubmitting || isGoogleSubmitting;

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    setFormError(null);

    const nextNameError = validateFullName(fullName);
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validatePassword(password);
    const nextConfirmError = validateConfirmPassword(password, confirmPassword);

    setNameError(nextNameError);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);

    if (
      nextNameError ||
      nextEmailError ||
      nextPasswordError ||
      nextConfirmError
    ) {
      return;
    }

    submittingRef.current = true;
    setIsEmailSubmitting(true);

    try {
      const result = await signUpWithEmail({
        fullName,
        email,
        password,
      });

      if (!result.ok) {
        setFormError(
          result.errorMessage ?? 'تعذر إنشاء الحساب. يرجى المحاولة مرة أخرى.'
        );
        return;
      }

      setPassword('');
      setConfirmPassword('');

      if (result.requiresEmailVerification) {
        router.replace({
          pathname: ROUTES.verifyEmail,
          params: { email: result.data?.email ?? email.trim().toLowerCase() },
        });
      }
    } finally {
      submittingRef.current = false;
      setIsEmailSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (submittingRef.current) return;

    setFormError(null);
    submittingRef.current = true;
    setIsGoogleSubmitting(true);

    try {
      const result = await signInWithGoogle();
      if (!result.ok && !result.cancelled) {
        setFormError(
          result.errorMessage ??
            'تعذر التسجيل عبر Google. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      submittingRef.current = false;
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      <ScreenHeader
        title="إنشاء حساب جديد"
        subtitle={`انضم إلى مجتمع طلاب ${APP_CONFIG.arabicName}`}
        trailing={<Badge label={APP_CONFIG.arabicName} tone="primary" />}
      />

      <Card>
        <View style={[styles.formStack, { gap: spacing.md }]}>
          {formError ? <AuthFeedback tone="error" message={formError} /> : null}

          <Input
            label="الاسم الكامل"
            placeholder="مثال: عمر محمود"
            value={fullName}
            onChangeText={(text) => {
              setFullName(text);
              if (nameError) setNameError(null);
              if (formError) setFormError(null);
            }}
            error={nameError ?? undefined}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            editable={!isBusy}
          />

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
            editable={!isBusy}
          />

          <Input
            label="كلمة المرور"
            placeholder="8 أحرف على الأقل (حروف وأرقام)"
            helperText="استخدم 8 أحرف على الأقل تشمل حروفًا وأرقامًا."
            value={password}
            onChangeText={(text) => {
              setPassword(text);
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
            label="تأكيد كلمة المرور"
            placeholder="أعد إدخال كلمة المرور"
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
            label="إنشاء الحساب"
            variant="primary"
            size="lg"
            fullWidth
            loading={isEmailSubmitting}
            disabled={isBusy}
            onPress={() => void handleSubmit()}
          />

          <View style={[styles.orRow, { gap: spacing.sm }]}>
            <Divider spacingY="xs" style={styles.orLine} />
            <AppText variant="caption" color="textMuted" align="center">
              أو
            </AppText>
            <Divider spacingY="xs" style={styles.orLine} />
          </View>

          <GoogleSignInButton
            loading={isGoogleSubmitting}
            disabled={isBusy}
            onPress={() => void handleGoogleSignIn()}
          />

          <Divider spacingY="xs" />

          <View style={[styles.footerRow, { gap: spacing.xs }]}>
            <AppText variant="bodySmall" color="textSecondary" align="center">
              لديك حساب بالفعل؟
            </AppText>
            <Button
              label="تسجيل الدخول"
              variant="outline"
              size="md"
              fullWidth
              disabled={isBusy}
              onPress={() => router.replace(ROUTES.login)}
            />
          </View>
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
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  orLine: {
    flex: 1,
  },
  footerRow: {
    width: '100%',
    alignItems: 'center',
  },
});
