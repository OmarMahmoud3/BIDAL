const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HAS_LETTER_REGEX = /[A-Za-z\u0600-\u06FF]/;
const HAS_DIGIT_REGEX = /\d/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateFullName(fullName: string): string | null {
  const trimmed = fullName.trim();
  if (!trimmed) {
    return 'يرجى إدخال الاسم الكامل.';
  }
  if (trimmed.length < 2) {
    return 'الاسم يجب أن يكون حرفين على الأقل.';
  }
  if (trimmed.length > 100) {
    return 'الاسم يجب ألا يتجاوز 100 حرف.';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const normalized = normalizeEmail(email);
  if (!normalized) {
    return 'يرجى إدخال البريد الإلكتروني.';
  }
  if (!EMAIL_REGEX.test(normalized)) {
    return 'صيغة البريد الإلكتروني غير صحيحة.';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) {
    return 'يرجى إدخال كلمة المرور.';
  }
  if (password.length < 8) {
    return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  }
  if (!HAS_LETTER_REGEX.test(password) || !HAS_DIGIT_REGEX.test(password)) {
    return 'كلمة المرور يجب أن تحتوي على حروف وأرقام.';
  }
  return null;
}

export function validateLoginPassword(password: string): string | null {
  if (!password) {
    return 'يرجى إدخال كلمة المرور.';
  }
  return null;
}

export function validateConfirmPassword(
  password: string,
  confirmPassword: string
): string | null {
  if (!confirmPassword) {
    return 'يرجى تأكيد كلمة المرور.';
  }
  if (password !== confirmPassword) {
    return 'كلمتا المرور غير متطابقتين.';
  }
  return null;
}
