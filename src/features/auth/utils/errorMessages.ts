import type { AuthError } from '@supabase/supabase-js';

export function isEmailNotConfirmedError(
  error: AuthError | Error | null | undefined
): boolean {
  if (!error) return false;
  const msg = error.message.toLowerCase();
  const code =
    'code' in error && typeof error.code === 'string'
      ? error.code.toLowerCase()
      : '';
  return code === 'email_not_confirmed' || msg.includes('email not confirmed');
}

export function mapAuthLinkErrorToArabic(
  error: string | null,
  errorCode: string | null,
  errorDescription: string | null
): string {
  const combined =
    `${error ?? ''} ${errorCode ?? ''} ${errorDescription ?? ''}`.toLowerCase();

  if (
    combined.includes('otp_expired') ||
    combined.includes('expired') ||
    combined.includes('flow_state_expired')
  ) {
    return 'انتهت صلاحية الرابط أو تم استخدامه بالفعل. يرجى طلب رابط جديد.';
  }

  if (combined.includes('access_denied') || combined.includes('cancel')) {
    return 'تم إلغاء عملية المصادقة. يمكنك المحاولة مرة أخرى.';
  }

  if (
    combined.includes('invalid') ||
    combined.includes('flow_state_not_found') ||
    combined.includes('bad_code_verifier')
  ) {
    return 'الرابط غير صالح أو تالف. يرجى طلب رابط جديد والمحاولة مجددًا.';
  }

  return 'تعذر إتمام التحقق من الرابط. يرجى المحاولة مرة أخرى.';
}

export function mapAuthErrorToArabic(
  error: AuthError | Error | null | undefined
): string {
  if (!error) {
    return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
  }

  const msg = error.message.toLowerCase();
  const code =
    'code' in error && typeof error.code === 'string'
      ? error.code.toLowerCase()
      : '';

  if (
    code === 'invalid_credentials' ||
    msg.includes('invalid login credentials')
  ) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }

  if (isEmailNotConfirmedError(error)) {
    return 'يرجى تفعيل بريدك الإلكتروني أولًا من خلال الرسالة المرسلة إليك.';
  }

  if (
    code === 'user_already_exists' ||
    msg.includes('user already registered') ||
    msg.includes('already been registered')
  ) {
    return 'هذا البريد الإلكتروني مسجل بالفعل. يمكنك تسجيل الدخول مباشرة.';
  }

  if (
    code === 'same_password' ||
    msg.includes('new password should be different')
  ) {
    return 'يجب اختيار كلمة مرور جديدة مختلفة عن كلمة المرور الحالية.';
  }

  if (
    code === 'otp_expired' ||
    code === 'flow_state_expired' ||
    code === 'flow_state_not_found' ||
    code === 'bad_code_verifier' ||
    msg.includes('expired') ||
    msg.includes('invalid flow state') ||
    msg.includes('pkce') ||
    msg.includes('both auth code and code verifier')
  ) {
    return 'انتهت صلاحية الرابط أو الرمز المستخدم. يرجى طلب رابط جديد والمحاولة مرة أخرى.';
  }

  if (
    (code === 'validation_failed' && msg.includes('provider is not enabled')) ||
    msg.includes('unsupported provider') ||
    msg.includes('provider is not enabled')
  ) {
    return 'تسجيل الدخول عبر Google غير مفعّل حاليًا في إعدادات الخادم. يمكنك استخدام البريد الإلكتروني وكلمة المرور.';
  }

  // Distinct message for Supabase email sending quota (over_email_send_rate_limit)
  if (
    code === 'over_email_send_rate_limit' ||
    msg.includes('email rate limit exceeded')
  ) {
    return 'تم الوصول إلى الحد المؤقت لإرسال رسائل البريد الإلكتروني. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.';
  }

  // Distinct message for general auth request throttling (over_request_rate_limit)
  if (
    code === 'over_request_rate_limit' ||
    msg.includes('rate limit') ||
    msg.includes('for security purposes')
  ) {
    return 'تم إرسال عدة محاولات متكررة مؤخرًا. يرجى الانتظار قليلًا ثم المحاولة مرة أخرى.';
  }

  if (
    code === 'weak_password' ||
    msg.includes('password should be at least')
  ) {
    return 'كلمة المرور ضعيفة. يرجى اختيار كلمة مرور أقوى من 8 أحرف على الأقل.';
  }

  if (
    code === 'email_address_invalid' ||
    msg.includes('invalid format') ||
    msg.includes('unable to validate email')
  ) {
    return 'البريد الإلكتروني المدخل غير صالح.';
  }

  if (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch')
  ) {
    return 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت وحاول مجددًا.';
  }

  return 'تعذر إتمام العملية حاليًا. يرجى المحاولة مرة أخرى.';
}
