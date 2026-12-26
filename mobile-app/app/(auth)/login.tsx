import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';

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
  normalizeEmail,
  signInWithEmail,
  signInWithGoogle,
  useAuth,
  validateEmail,
  validateLoginPassword,
} from '@/features/auth';
import { useTheme } from '@/theme';

const BIDAL_LOGO = require('../../assets/bidal-logo.jpeg');

export default function LoginScreen() {
  const router = useRouter();
  const { colors, layout, radii, shadows, spacing, typography } = useTheme();
  const {
    sessionExpiredNotice,
    authLinkError,
    clearSessionExpiredNotice,
    clearAuthLinkError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [isEmailSubmitting, setIsEmailSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const submittingRef = useRef(false);
  const isBusy = isEmailSubmitting || isGoogleSubmitting;

  const handleSubmit = async () => {
    if (submittingRef.current) return;

    clearSessionExpiredNotice();
    clearAuthLinkError();
    setFormError(null);
    setNeedsVerification(false);

    const nextEmailError = validateEmail(email);
    const nextPasswordError = validateLoginPassword(password);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    if (nextEmailError || nextPasswordError) {
      return;
    }

    submittingRef.current = true;
    setIsEmailSubmitting(true);

    try {
      const result = await signInWithEmail({ email, password });

      if (!result.ok) {
        setFormError(
          result.errorMessage ?? 'تعذر تسجيل الدخول. يرجى المحاولة مرة أخرى.'
        );
        setNeedsVerification(Boolean(result.requiresEmailVerification));
        return;
      }

      setPassword('');
    } finally {
      submittingRef.current = false;
      setIsEmailSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (submittingRef.current) return;

    clearSessionExpiredNotice();
    clearAuthLinkError();
    setFormError(null);
    setNeedsVerification(false);

    submittingRef.current = true;
    setIsGoogleSubmitting(true);

    try {
      const result = await signInWithGoogle();
      if (!result.ok && !result.cancelled) {
        setFormError(
          result.errorMessage ??
            'تعذر تسجيل الدخول عبر Google. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      submittingRef.current = false;
      setIsGoogleSubmitting(false);
    }
  };

  return (
    <ScreenContainer scrollable keyboardAware>
      {/* Stitch _8 Centered Brand Hero */}
      <View style={[styles.brandHero, { marginTop: spacing.xl, marginBottom: spacing.xl }]}>
        <View
          style={[
            styles.logoContainer,
            shadows.sm,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Image source={BIDAL_LOGO} style={styles.logoImage} resizeMode="cover" />
        </View>

        <AppText variant="display" color="textPrimary" align="center" style={{ marginTop: spacing.md }}>
          مرحبًا بك في {APP_CONFIG.arabicName}
        </AppText>

        <AppText
          variant="bodySmall"
          color="textSecondary"
          align="center"
          style={[styles.heroSubtitle, { marginTop: spacing.xs }]}
        >
          منصة الطلاب لتبادل وبيع وإهداء الكتب والأدوات الدراسية بسهولة وأمان.
        </AppText>
      </View>

      {/* Stitch _8 Crisp Auth Card */}
      <Card style={[styles.authCard, { borderRadius: 20 }]} padding="xl">
        <View style={[styles.formStack, { gap: spacing.md }]}>
          {sessionExpiredNotice ? (
            <AuthFeedback
              tone="warning"
              message="انتهت صلاحية جلستك. يرجى تسجيل الدخول مرة أخرى للمتابعة."
            />
          ) : null}

          {authLinkError ? (
            <AuthFeedback tone="error" message={authLinkError} />
          ) : null}

          {formError ? <AuthFeedback tone="error" message={formError} /> : null}

          {needsVerification ? (
            <Button
              label="تفعيل البريد الإلكتروني"
              variant="secondary"
              size="sm"
              fullWidth
              disabled={isBusy}
              onPress={() =>
                router.push({
                  pathname: ROUTES.verifyEmail,
                  params: { email: normalizeEmail(email) },
                })
              }
            />
          ) : null}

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

          {/* Password Field with Inline Forgot Link & Visibility Toggle (Stitch _8) */}
          <View style={styles.fieldGroup}>
            <View style={[styles.passwordLabelRow, { marginBottom: spacing.xs }]}>
              <AppText variant="label" color="textPrimary">
                كلمة المرور
              </AppText>
              <Pressable
                accessibilityRole="button"
                disabled={isBusy}
                onPress={() => router.push(ROUTES.forgotPassword)}
              >
                <AppText variant="bodySmall" color="primary" style={styles.linkText}>
                  نسيت كلمة المرور؟
                </AppText>
              </Pressable>
            </View>

            <View
              style={[
                styles.passwordInputBox,
                {
                  minHeight: layout.minTouchTarget + 4,
                  backgroundColor: colors.surface,
                  borderColor: passwordError ? colors.error : colors.borderStrong,
                  borderRadius: radii.md,
                  paddingHorizontal: spacing.md,
                },
              ]}
            >
              <TextInput
                value={password}
                onChangeText={(text) => {
                  setPassword(text);
                  if (passwordError) setPasswordError(null);
                  if (formError) setFormError(null);
                }}
                placeholder="أدخل كلمة المرور"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password"
                textContentType="password"
                editable={!isBusy}
                textAlign="right"
                style={[
                  typography.body,
                  styles.passwordInput,
                  { color: colors.textPrimary },
                ]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                onPress={() => setShowPassword((prev) => !prev)}
                style={styles.eyeButton}
              >
                <MaterialIcons
                  name={showPassword ? 'visibility-off' : 'visibility'}
                  size={20}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>

            {passwordError ? (
              <AppText
                variant="caption"
                color="error"
                style={{ marginTop: spacing.xs }}
                accessibilityRole="alert"
              >
                {passwordError}
              </AppText>
            ) : null}
          </View>

          <Button
            label="تسجيل الدخول"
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

      {/* Stitch _8 Bottom Inline Register Prompt */}
      <View style={[styles.bottomPrompt, { marginTop: spacing.xl, gap: spacing.xs }]}>
        <AppText variant="bodySmall" color="textSecondary">
          ليس لديك حساب على {APP_CONFIG.arabicName}؟
        </AppText>
        <Pressable
          accessibilityRole="button"
          disabled={isBusy}
          onPress={() => router.push(ROUTES.register)}
        >
          <AppText variant="label" color="primary">
            إنشاء حساب جديد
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
    width: 68,
    height: 68,
    borderRadius: 18,
    borderWidth: 1,
    padding: 4,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
  },
  heroSubtitle: {
    maxWidth: 300,
  },
  authCard: {
    width: '100%',
  },
  formStack: {
    width: '100%',
    direction: 'rtl',
  },
  fieldGroup: {
    width: '100%',
    direction: 'rtl',
  },
  passwordLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    direction: 'rtl',
  },
  linkText: {
    fontWeight: '600',
  },
  passwordInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    direction: 'rtl',
  },
  passwordInput: {
    flex: 1,
    writingDirection: 'rtl',
    paddingVertical: 10,
  },
  eyeButton: {
    padding: 6,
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
