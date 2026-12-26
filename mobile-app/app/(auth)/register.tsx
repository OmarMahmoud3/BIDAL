import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  Divider,
  Input,
  ScreenContainer,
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

const BIDAL_LOGO = require('../../assets/bidal-logo.jpeg');

export default function RegisterScreen() {
  const router = useRouter();
  const { colors, shadows, spacing } = useTheme();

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
      <View style={[styles.brandHero, { marginTop: spacing.md, marginBottom: spacing.lg }]}>
        <View
          style={[
            styles.logoContainer,
            shadows.sm,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Image source={BIDAL_LOGO} style={styles.logoImage} resizeMode="cover" />
        </View>
        <AppText variant="h1" color="textPrimary" align="center" style={{ marginTop: spacing.sm }}>
          إنشاء حساب جديد
        </AppText>
        <AppText variant="bodySmall" color="textSecondary" align="center" style={{ marginTop: spacing.xs }}>
          انضم إلى مجتمع طلاب {APP_CONFIG.arabicName} لتبادل كتبك وأدواتك بأمان
        </AppText>
      </View>

      <Card style={{ borderRadius: 20 }} padding="xl">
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
            placeholder="student@university.edu.eg"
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
        </View>
      </Card>

      <View style={[styles.bottomPrompt, { marginTop: spacing.lg, gap: spacing.xs }]}>
        <AppText variant="bodySmall" color="textSecondary">
          لديك حساب بالفعل؟
        </AppText>
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          onPress={() => router.replace(ROUTES.login)}
        >
          <AppText variant="label" color="primary">
            تسجيل الدخول
          </AppText>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  brandHero: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoContainer: {
    width: 60,
    height: 60,
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
    overflow: 'hidden',
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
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
  bottomPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    direction: 'rtl',
  },
});
