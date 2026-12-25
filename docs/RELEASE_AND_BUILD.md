# BIDAL (بِدَال) — دليل التشغيل والبناء والإطلاق (Release & Build Guide)

هذا الدليل يوثّق خطوات تشغيل المشروع محليًا، وفحص الجودة والأمان، وبناء نسخ Android وiOS عبر EAS Build قبل الإطلاق.

---

## 1. متطلبات التشغيل المحلي

- **Node.js** LTS + **npm**
- **Expo SDK 58** (`expo-dev-client`, `expo-router`)
- **EAS CLI**: عبر `npx eas-cli@latest`
- ملف `.env` محلي (مُتجاهَل في Git) بناءً على `.env.example`:
  ```env
  EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<supabase-publishable-or-anon-key>
  ```
  > **تحذير أمني:** يُمنع منعًا باتًا وضع `service_role` أو أي مفاتيح سرية داخل `.env` أو كود التطبيق.

---

## 2. أوامر التشغيل والفحص اليومي

```powershell
# تثبيت الحزم المتوافقة مع Expo SDK فقط
npx @expo/agent-cli install <package-name>

# فحص الأنواع (TypeScript)
npm run typecheck

# فحص القواعد (ESLint)
npm run lint

# فحص صحة المشروع والتبعيات
npx expo-doctor

# تشغيل Metro لنسخة Development Build
npx expo start --dev-client
```

---

## 3. فحص تصدير الحزم قبل البناء

```powershell
# اختبار تصدير حزمة Android
npx expo export --platform android --output-dir dist-android

# اختبار تصدير حزمة iOS
npx expo export --platform ios --output-dir dist-ios
```

---

## 4. بناء Android وiOS عبر EAS Build

إعدادات البناء موجودة في `eas.json` و`app.json` (الحزمة `com.bidal.app`، السكيم `bidal://`).

### Android
```powershell
# 1. نسخة التطوير (تتضمن expo-dev-client وGoogle OAuth وexpo-notifications)
npx eas-cli@latest build --platform android --profile development

# 2. نسخة المعاينة الداخلية (APK)
npx eas-cli@latest build --platform android --profile preview

# 3. نسخة الإنتاج لمتجر Google Play (AAB)
npx eas-cli@latest build --platform android --profile production
```

### iOS (لا يتطلب جهاز Mac عند استخدام EAS Cloud Build)
```powershell
# 1. نسخة التطوير (تتطلب حساب Apple Developer)
npx eas-cli@latest build --platform ios --profile development

# 2. نسخة الإنتاج لمتجر App Store
npx eas-cli@latest build --platform ios --profile production
```

---

## 5. قائمة التحقق الإلزامية قبل الإطلاق الرسمي (Pre-Launch Checklist)

1. **Supabase Auth — Custom SMTP:** إعداد خادم بريد مخصص (مثل Resend أو Postmark أو SendGrid) لتجاوز حد البريد المدمج (رسالتان/ساعة) دون تعطيل تأكيد البريد الإلكتروني.
2. **Supabase Auth — Leaked Password Protection:** تفعيل حماية كلمات المرور المسربة (HaveIBeenPwned) من لوحة تحكم Supabase Auth.
3. **إشعارات الدفع (Push Notifications):**
   - **Android:** رفع مفتاح FCM v1 Service Account في لوحة Expo/EAS لمشروع `bidal`.
   - **iOS:** إعداد Apple Push Notifications (APNs Key) عبر EAS Credentials.
4. **Google OAuth للإنتاج:** إضافة بصمة SHA-1 لشهادة التوقيع الإنتاجية (Google Play App Signing) والتأكد من Redirect URIs (`bidal://auth/callback` و`bidal://auth/reset-password`).
5. **مراجعة تحذير `public.rls_auto_enable()`:** مراجعة أمنية منفصلة لتقييد صلاحية `EXECUTE` على الدالة إن لم تعد مطلوبة لأدوار العميل.
6. **اختبار الأجهزة الفعلية:** إجراء اختبار يدوي شامل على أجهزة Android بمقاسات مختلفة وجهاز iOS فعلي لقياس الأداء واستهلاك الذاكرة والإشعارات الفعلية.
