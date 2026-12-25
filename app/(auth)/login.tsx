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
  normalizeEmail,
  signInWithEmail,
  signInWithGoogle,
  useAuth,
  validateEmail,
  validateLoginPassword,
} from '@/features/auth';
import { useTheme } from '@/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const {
    sessionExpiredNotice,
    authLinkError,
    clearSessionExpiredNotice,
    clearAuthLinkError,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      <ScreenHeader
        title="تسجيل الدخول"
        subtitle={`مرحبًا بك مجددًا في ${APP_CONFIG.arabicName}`}
        trailing={<Badge label={APP_CONFIG.arabicName} tone="primary" />}
      />

      <Card>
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
            placeholder="أدخل كلمة المرور"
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
            autoComplete="password"
            textContentType="password"
            editable={!isBusy}
          />

          <View style={styles.forgotWrapper}>
            <Button
              label="نسيت كلمة المرور؟"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onPress={() => router.push(ROUTES.forgotPassword)}
            />
          </View>

          <Button
            label="دخول"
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
              ليس لديك حساب على {APP_CONFIG.arabicName}؟
            </AppText>
            <Button
              label="إنشاء حساب جديد"
              variant="outline"
              size="md"
              fullWidth
              disabled={isBusy}
              onPress={() => router.push(ROUTES.register)}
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
  forgotWrapper: {
    alignItems: 'flex-start',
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
