export { AuthFeedback } from './components/AuthFeedback';
export type { AuthFeedbackProps, AuthFeedbackTone } from './components/AuthFeedback';
export { AuthLoadingScreen } from './components/AuthLoadingScreen';
export { GoogleSignInButton } from './components/GoogleSignInButton';
export type { GoogleSignInButtonProps } from './components/GoogleSignInButton';
export { AuthProvider, useAuth } from './context/AuthProvider';
export {
  ensureUserProfile,
  processAuthCallbackUrl,
  resendVerificationEmail,
  sendPasswordResetEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutLocal,
  signOutUser,
  signUpWithEmail,
  updateUserPassword,
} from './services/authService';
export type {
  AuthCallbackKind,
  AuthCallbackResult,
  AuthContextValue,
  AuthServiceResult,
  AuthStatus,
  PasswordRecoveryState,
  SignInInput,
  SignUpInput,
  UserProfile,
} from './types';
export {
  getAuthRedirectUri,
  getAuthRuntimeInfo,
  parseAuthCallbackUrl,
} from './utils/deepLink';
export type {
  AuthRedirectPath,
  AuthRuntimeInfo,
  ParsedAuthCallback,
} from './utils/deepLink';
export {
  logAuthDiagnostic,
  sanitizeUriForLogs,
} from './utils/diagnostics';
export {
  isEmailNotConfirmedError,
  mapAuthErrorToArabic,
  mapAuthLinkErrorToArabic,
} from './utils/errorMessages';
export {
  normalizeEmail,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateLoginPassword,
  validatePassword,
} from './utils/validation';
