# BIDAL (بِدَال) — تقرير التدقيق التقني الشامل وتقييم الجودة والأمان
**نوع المهمة:** تدقيق قراءة فقط (READ-ONLY AUDIT — NO MODIFICATIONS ALLOWED)  
**تاريخ التدقيق:** 2026-12-25  
**بيئة الفحص:** Windows NT 10.0.26300 | Node.js `v24.20.0` | npm `11.19.0` | Expo SDK `~58.1.5` | React Native `0.88.2` | React `19.3.0` | TypeScript `~6.0.3` | Supabase PostgreSQL `17.12`  
**الفرع المحلي:** `master` (آخر Commit مُسجّل: `65c2948` + تعديلات محلية غير مُثبتة لـ Stitch Redesign وF-01..F-04)  
**تأكيد القراءة فقط:** لم يتم تعديل أي ملف مصدر، أو تطبيق أي Migration، أو تعديل سياسات RLS/Storage/Auth/Edge Functions، أو إنشاء/حذف بيانات في قاعدة البيانات، أو تنفيذ `git commit`/`git push`.

---

## A. Executive Summary (الملخص التنفيذي)

يمتلك تطبيق **BIDAL (بِدَال)** قاعدة معمارية وأمنية قوية على مستوى قاعدة البيانات (14 جدولًا في `public` كلها محمية بـ RLS، 15 Migration متسلسلة، قيود تحقق وترايغرز صارمة تمنع انتحال الهوية وتزوير التقييمات والعمليات، ونجاح 100% للفحوصات الثابتة واختبارات الانحدار الأمنية `10/10`).

في المقابل، كشف التدقيق الموضوعي المستقل عن **16 ملاحظة ومشكلة حقيقية** (`0 CRITICAL`، `0 HIGH`، `10 MEDIUM`، `5 LOW`، `1 INFO`)، إضافةً إلى **غياب الاختبار التنفيذي على أجهزة Android/iOS فعلية** في بيئة الفحص الحالية. أبرز المعوقات قبل الإطلاق العام تشمل:
1. بقاء صلاحية `SELECT` لدور `anon` على جداول `public.profiles` و`public.listing_images` و`public.seller_ratings` (بما قد يتيح استعراض أسماء الطلاب ومدارسهم ومحافظاتهم دون تسجيل دخول).
2. سماح سياسات `SELECT` العامة على `storage.objects` باستعراض قائمة الملفات والمجلدات (`Public Bucket Allows Listing`) رغم أن الباكيتات عامة أصلًا.
3. جلب جميع الرسائل التاريخية لكل المحادثات دفعة واحدة داخل `fetchUserConversations()` في شاشة قائمة المحادثات (`N+1`/تضخم الذاكرة والشبكة).
4. عدم وجود حقل إدخال أو عرض لـ `exchange_preferences` («ما يبحث عنه صاحب الإعلان») في واجهة إنشاء وتعديل وتفاصيل الإعلان رغم وجود العمود في قاعدة البيانات وفي تصميم Stitch المرجعي.
5. جاهزية البنية الخارجية: عدم تفعيل `Leaked Password Protection`، محدودية بريد Supabase المدمج (رسالتان/ساعة)، وعدم اختبار وصول Push Notifications الفعلي عبر FCM/APNs على أجهزة حقيقية.

**الحكم النهائي:** **`READY FOR INTERNAL QA`** (غير جاهز للإطلاق العام `READY FOR PUBLIC RELEASE` قبل معالجة بنود الأولوية العالية والمتوسطة وإتمام اختبار الأجهزة الفعلية).

---

## B. Project Architecture (البنية التقنية الفعلية)

### 1. الحزم الأساسية وإدارة الحالة
- **الإطار والتوجيه:** Expo SDK `~58.1.5`، React Native `0.88.2`، Expo Router `~58.1.2` (توجيه مبني على الملفات في `app/`).
- **إدارة الحالة:** React Context (`AuthProvider`, `FavoritesProvider`, `NotificationsProvider`, `ThemeProvider`) + Custom Hooks (`useCategories`, `useHomeListings`, `useListingSearch`, `useConversationChat`, `useProfileData`). لا يُستخدم `TanStack Query` أو `Zustand` في المشروع.
- **التحقق من المدخلات:** وحدات تحقق مخصصة في TypeScript (`src/utils/validation.ts` و`src/features/*/utils/*`) مدعومة بقيود PostgreSQL (`CHECK`, `UNIQUE`, `Triggers`, `RLS`). لا تُستخدم مكتبة `Zod` في المشروع.
- **الخطوط والهوية:** `@expo-google-fonts/ibm-plex-sans-arabic` + شعار `assets/bidal-logo.jpeg` + نظام تصميم في `src/theme/{colors,typography,spacing,ThemeProvider}.ts(x)`.

### 2. خريطة الشاشات والمسارات (24 ملفًا في `app/`)
| المجموعة | المسار (Route) | الملف | حالة الربط مع Backend |
| --- | --- | --- | --- |
| الجذر | `/` | `app/index.tsx`, `app/_layout.tsx` | توجيه تلقائي حسب `AuthProvider` |
| المصادقة | `/(auth)/login`, `register`, `forgot-password`, `reset-password`, `verify-email`, `index` | `app/(auth)/*.tsx` | `src/features/auth/services/authService.ts` + Supabase Auth |
| Deep Links | `/auth/callback`, `/auth/reset-password` | `app/auth/*.tsx` | `processAuthCallbackUrl()` (PKCE) |
| التبويبات | `/(tabs)/index`, `search`, `favorites` (`href: null`), `chat`, `profile` | `app/(tabs)/*.tsx` | `listingFeedService`, `searchService`, `favoritesService`, `chatService`, `profileService` |
| الإعلانات | `/listings/create`, `/listings/[id]`, `/listings/edit/[id]` | `app/listings/*.tsx` | `listingService`, `listingFeedService`, `listingManagementService` |
| المحادثات | `/chat/[id]` | `app/chat/[id].tsx` | `chatService` + Realtime + `ConversationTransactionBar` + `safetyService` |
| الملف الشخصي | `/profile/edit`, `/profile/blocked-users`, `/profile/notifications` | `app/profile/*.tsx` | `profileService`, `safetyService`, `notificationsService` |

### 3. خريطة قاعدة البيانات والخدمات الخلفية
- **الجداول (14 جدولًا في `public`):** `profiles`, `categories`, `listings`, `listing_images`, `favorites`, `conversations`, `messages`, `reports`, `user_blocks`, `transactions`, `seller_ratings`, `push_tokens`, `notification_preferences`, `notifications`.
- **العروض (Views):** `public.seller_rating_summaries` (`security_invoker = true`).
- **الدوال المخصصة (17 دالة + 1 دالة نظامية):** 5 دوال في مخطط `private` (`is_blocked_between`, `sync_listing_status_from_transaction`, `notify_on_new_message`, `notify_on_transaction_event`, `notify_on_listing_status_change`) + 12 دالة `SECURITY INVOKER` في `public` + الدالة النظامية المؤجلة `public.rls_auto_enable()`.
- **Edge Functions:** `send-push-notification` (`ACTIVE`, `verify_jwt: true`).
- **Storage Buckets:** `avatars` (`public: true`, `2MB`, `jpeg/png/webp`), `listing-images` (`public: true`, `5MB`, `jpeg/png/webp`).

---

## C. UI Audit (تقييم واجهة المستخدم)

> **ملاحظة منهجية:** تم تنفيذ فحص UI عبر مراجعة الكود التفصيلية ومقارنة خصائص الأنماط (`StyleSheet`) والرموز والتوكنز مع مرجع Google Stitch (`stitch_bidal_ui_ux_redesign_system/bidal_2.md` والشاشات `_1`..`_10` و`5`). لم تتوفر لقطات شاشة تشغيلية من هاتف فعلي في هذه الجلسة.

| الشاشة | الالتزام بـ Stitch | RTL والعربية | تقييم الحالات (Loading/Empty/Error) | الملاحظات الفعلية |
| --- | --- | --- | --- | --- |
| `login.tsx` / `register.tsx` | مرتفع (`_8`) | ✅ كامل | ✅ Loading + Error + Feedback | متناسق مع شعار `bidal-logo.jpeg` وخط `IBM Plex Sans Arabic`. |
| `forgot-password.tsx` / `reset-password.tsx` / `verify-email.tsx` | جزئي | ✅ كامل | ✅ Loading + Error + Cooldown | ما زالت تعتمد الهيدر القديم (`ScreenHeader`) بدل البطاقة المركزية الموحّدة في `_8`. |
| `index.tsx` (الرئيسية) | مرتفع (`_5`) | ✅ كامل | ✅ Loading + Empty + Error + Refresh | متوافق مع `_5`؛ ينقصه فقط شارة عدد المحادثات غير المقروءة على تبويب «المحادثات» في الشريط السفلي (`QA-14`). |
| `search.tsx` | مرتفع (`_3`) | ✅ كامل | ✅ Loading + Empty + Error + Pagination | شبكة عمودين + زر الفلاتر بعدّاد؛ يستخدم `ScrollView.map()` بدل `FlatList` (`QA-11`). |
| `listings/[id].tsx` | مرتفع (`_4`) | ✅ كامل | ✅ Loading + NotFound + Error | يطابق `_4` بصريًا، لكنه **لا يعرض** صندوق «ما يبحث عنه صاحب الإعلان» (`exchange_preferences`) (`QA-06`). |
| `listings/create.tsx` و`edit/[id].tsx` | جزئي (`5`) | ✅ كامل | ✅ Validation + Loading + Success | ما زالت نموذجًا طويلًا في شاشة واحدة بدل Wizard من خطوات (`5`)، وتستخدم `FontAwesome` داخل `ListingImagePicker` (`QA-09`)، وتفتقر لحقل `exchange_preferences` (`QA-06`). |
| `favorites.tsx` | مرتفع (`_9`) | ✅ كامل | ✅ Loading + Empty + Error + Unavailable | يعالج الإعلانات المحذوفة/غير المتاحة بأمان مع شبكة عمودين وفلترة حسب النوع. |
| `chat.tsx` و`chat/[id].tsx` | مرتفع (`_2`, `_1`) | ✅ كامل | ✅ Loading + Empty + Error + Reconnecting + Retry | `chat/[id].tsx` تستخدم `FlatList` وإعادة إرسال الرسالة الفاشلة؛ `ConversationTransactionBar` داخلها ما زال يستخدم `FontAwesome` للنجوم (`QA-09`). |
| `profile.tsx` | مرتفع (`_10`) | ✅ كامل | ✅ Loading + Empty + Error + Confirmations | إحصاءات حقيقية (بدون عداد مشاهدات وهمي) + تبويبات الحالة؛ `SellerRatingsSection` يستخدم `FontAwesome` (`QA-09`). |
| `profile/edit.tsx` | جزئي | ✅ كامل | ✅ Validation + Loading + Success | يستخدم `ScreenHeader` القديم بدل شريط الرجوع الدائري الموحّد (`QA-09`). |
| `profile/notifications.tsx` | مرتفع (`_6`) | ✅ كامل | ✅ Loading + Empty + Error | تجميع «اليوم / سابقًا» + «تحديد كمقروء» + إعدادات الدفع مع الحفاظ على خصوصية نص الرسائل. |
| `profile/blocked-users.tsx` | مرتفع (`_7`) | ✅ كامل | ✅ Loading + Empty + Error | ضمان المنطقة العامة + قائمة المحظورين + إرشادات الأمان + تسجيل الخروج (بدون حالة اتصال وهمية). |

### تناسق الأيقونات (دليل مباشر من الكود)
- **9 ملفات مكونات** ما زالت تستورد `@expo/vector-icons/FontAwesome` (`CategoryCard`, `CategoryListSection`, `categoryTree`, `FavoriteButton`, `ListingImagePicker`, `ConversationTransactionBar`, `SellerRatingsSection`, `SellerRatingSummaryBadge`, `StarRatingInput`).
- **10 ملفات شاشات ومكونات** تستورد `@expo/vector-icons/MaterialIcons`.
- الأثر: تباين أسلوبي بين الأيقونات وتحميل ملفَّي خطوط أيقونات معًا في الحزمة (`FontAwesome.ttf` 166KB + `MaterialIcons.ttf` 357KB).

---

## D. UX Audit (تقييم تجربة المستخدم)

- **نقاط القوة:** تدفق واضح للطالب المصري، استخدام مصطلحات واضحة (`تبادل` / `بيع` / `إهداء مجاني` دون عرض `0 ج.م`)، تأكيدات `Alert.alert` قبل الحذف والإيقاف والبيع وتأكيد العملية، رسائل أخطاء عربية مفهومة، وعدم وجود أزرار شكلية.
- **نقاط الاحتكاك (Friction Points):**
  1. **غياب حقل «مقابل ماذا تريد التبادل؟» (`QA-06`):** يختار الطالب نوع الإعلان «تبادل» لكنه لا يجد حقلًا مخصصًا لكتابة الكتاب أو الأداة المطلوبة بالمقابل في `create.tsx`، فيضطر لكتابتها داخل الوصف العام.
  2. **طول نموذج إنشاء الإعلان (`QA-09`):** شاشة `app/listings/create.tsx` (653 سطرًا) تجمع كل الحقول والصور والمحافظات في صفحة واحدة طويلة، ما يرفع الحمل الإدراكي (Cognitive Load) مقارنة بتصميم Stitch المقسم إلى خطوات.
  3. **عدم وجود مؤشر Offline عام (`QA-10`):** عند انقطاع الإنترنت بالكامل لا يظهر شريط موحّد يخبر الطالب بأنه غير متصل، بل يكتشف ذلك فقط عند فشل الطلب التالي.
  4. **غياب شارة غير المقروءة في الشريط السفلي (`QA-14`):** يحتاج الطالب لفتح تبويب «المحادثات» لمعرفة وجود رسائل غير مقروءة.

---

## E. Functional Testing & Navigation (الوظائف والتنقل)

- **فحص المسارات (Routes):** جميع المسارات في `src/constants/routes.ts` متطابقة مع شجرة `app/` ولا توجد مسارات مكسورة أو حلقات توجيه (`Redirect Loops` محمية عبر `AuthNavigator` في `app/_layout.tsx`).
- **الحماية من الضغط المتكرر (Double Submission):** مطبّقة بـ `useRef` Locks + `disabled` + `loading` في `login`, `register`, `create`, `edit`, `profile`, `listings/[id]`, `blocked-users`, `notifications`.
- **الوظائف غير المستخدمة (Dead Code — `QA-13`):**
  - `CategoryListSection` و`CategoryCard` في `src/features/categories/` (استُبدلتا بـ Filter Pills في `app/(tabs)/index.tsx`).
  - `FavoriteButton` في `src/features/favorites/components/FavoriteButton.tsx`.
  - `submitListingReport` و`toggleListingFavorite` في `src/features/listings/services/listingFeedService.ts` (استُبدلتا بـ `safetyService` و`FavoritesProvider`).
- **فجوة Error Boundary (`QA-10`):** لا يوجد `export { ErrorBoundary } from 'expo-router'` أو ErrorBoundary عربي مخصص في `app/_layout.tsx` لالتقاط أخطاء الرندر غير المتوقعة ومنع إغلاق التطبيق بشاشة بيضاء.

---

## F. Authentication & Account Security Audit

- **Email Auth:** التسجيل، التحقق من البريد، الدخول، الخروج، استعادة كلمة المرور، وإعادة التعيين كلها مرتبطة بـ Supabase Auth؛ كلمات المرور تُصفَّر من الحالة المحلية بعد النجاح، ولا توجد كلمات مرور أو توكنات مسجَّلة في Logs (`diagnostics.ts` يسجّل فقط `{ event, hasSession }` داخل `__DEV__`).
- **Google OAuth:** يستخدم `flowType: 'pkce'`، و`bidal://auth/callback`، وتنظيف `WebBrowser.coolDownAsync()` في `finally`، ومنع استهلاك `code` مرتين داخل `processAuthCallbackUrl()`.
- **إدارة الجلسات:** `AuthProvider.tsx` يتجنب أي استدعاء شبكي متزامن داخل `onAuthStateChange` لمنع الـ Deadlock، ويحفظ الجلسة عبر `AsyncStorage`، ويدعم إشعار انتهاء الجلسة (`sessionExpiredNotice`).
- **القيود/المخاطر المتبقية:**
  - `auth_leaked_password_protection` معطّل في لوحة Supabase Auth (`QA-03`).
  - SMTP المدمج محدود برسالتين/ساعة (`over_email_send_rate_limit`) (`QA-03`).
  - اختبار Google OAuth الفعلي بعد آخر تعديلات Stitch لم يُنفّذ في هذه الجلسة لعدم توفر هاتف Android متصل.

---

## G. Security Audit Summary (نتائج مراجعة الأمان)

1. **أمان الواجهة الأمامية:** `.env` مستبعد في `.gitignore`، لا يوجد `service_role` أو مفاتيح سرية في كود الموبايل (`src/services/env.ts` يرفض `sb_secret_` برمجيًا)، وجميع المعاملات الحساسة تستمد `auth.uid()` في قاعدة البيانات بدل الثقة بالعميل.
2. **SQL Injection & PostgREST:** لا يوجد أي Raw SQL أو `EXECUTE` ديناميكي في الكود المخصص للتطبيق أو في 17/17 من دوال BIDAL في PostgreSQL. دوال التقوية (`sanitizeSearchText`, `buildListingsSearchOrFilter`, `clampPagination`, `clampLimit`, `isValidUuid`) مُفعّلة واجتازت `10/10` اختبارات انحدار أمنية.
3. **التدقيق على F-04 (`20261225131800_restrict_listings_select_to_authenticated.sql`):**
   - تم التحقق من `pg_policies` و`role_table_grants`: سياسة `listings_select_active_or_own` محصورة الآن على `TO authenticated` فقط، و`SELECT` مسحوب من `anon` و`PUBLIC`، ولا توجد سياسات متعارضة أو اعتماد مخفي لـ `anon`.
4. **ثغرات متبقية في صلاحيات القراءة لـ `anon` (`QA-01`):**
   - ما زال دور `anon` يملك `SELECT` على: `categories` (مقبول — بيانات مرجعية)، و**`profiles`، `listing_images`، `seller_ratings`، `seller_rating_summaries`** (غير مبرّر لأن التطبيق يتطلب تسجيل الدخول، وكشف `profiles` لـ `anon` يسمح بسحب أسماء الطلاب ومدارسهم ومناطقهم بدون حساب).
5. **ثغرة Privacy في `profiles`:** جدول `profiles` لا يخزّن البريد الإلكتروني أو رقم الهاتف أو العنوان الدقيق، لكن حقل `school_name` اختياري ويُعرض ضمن `SELECT` العام عند إدخاله؛ مع تقييد `profiles` لـ `authenticated` فقط يتقلّص سطح التعرض بشكل كبير.

---

## H. RLS & Permissions Matrix (المصفوفة الكاملة لـ 14 جدولًا + 1 View)

| الكيان (`public.*`) | RLS | `anon` Grants | `authenticated` Grants | SELECT Policy | INSERT Policy | UPDATE Policy | DELETE Policy | تقييم المخاطر |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `profiles` | ✅ | **SELECT** | SELECT, INSERT, UPDATE | `profiles_select_public` (`anon,auth`: `true`) | `profiles_insert_own` (`auth`) | `profiles_update_own` (`auth`) | لا يوجد | **MEDIUM (`QA-01`)**: `anon` يمكنه قراءة ملفات الطلاب |
| `categories` | ✅ | SELECT | SELECT | `categories_select_active` (`anon,auth`: `is_active`) | لا يوجد | لا يوجد | لا يوجد | آمن (بيانات تصنيفات عامة للقراءة فقط) |
| `listings` | ✅ | **لا يوجد** | SELECT, INSERT, UPDATE, DELETE | `listings_select_active_or_own` (`auth` + حظر متبادل) | `listings_insert_own` (`auth` + فئة نشطة) | `listings_update_own` (`auth` + Trigger) | `listings_delete_own` (`auth`) | ✅ محكم بعد F-04 |
| `listing_images` | ✅ | **SELECT** | SELECT, INSERT, UPDATE, DELETE | `listing_images_select_visible` (`anon,auth`) | `listing_images_insert_own_listing` (`auth`) | `listing_images_update_own` (`auth`) | `listing_images_delete_own` (`auth`) | **LOW/MEDIUM (`QA-01`)**: توحيد مع `listings` إلى `authenticated` |
| `favorites` | ✅ | لا يوجد | SELECT, INSERT, DELETE | `favorites_select_own` (`auth`) | `favorites_insert_own` (`auth`) | لا يوجد | `favorites_delete_own` (`auth`) | ✅ آمن |
| `conversations` | ✅ | لا يوجد | SELECT, INSERT, UPDATE | `conversations_select_participants` (`auth`) | `conversations_insert_buyer` (`auth` + عدم حظر) | `conversations_update_participants` (`auth` + Trigger تجميد) | لا يوجد | ✅ آمن |
| `messages` | ✅ | لا يوجد | SELECT, INSERT, UPDATE | `messages_select_participants` (`auth`) | `messages_insert_participant_sender` (`auth` + Rate Limit + حظر) | `messages_update_recipient_read` (`auth` + Trigger) | لا يوجد | ✅ آمن |
| `reports` | ✅ | لا يوجد | SELECT, INSERT | `reports_select_own` (`auth`) | `reports_insert_own` (`auth` + Rate Limit) | لا يوجد | لا يوجد | ✅ آمن (المراجعة إدارية فقط) |
| `user_blocks` | ✅ | لا يوجد | SELECT, INSERT, DELETE | `user_blocks_select_own` (`auth`) | `user_blocks_insert_own` (`auth`) | لا يوجد | `user_blocks_delete_own` (`auth`) | ✅ آمن |
| `transactions` | ✅ | لا يوجد | SELECT, INSERT, UPDATE | `transactions_select_participants` (`auth`) | `transactions_insert_seller` (`auth` + Trigger) | `transactions_update_participants` (`auth` + Trigger) | لا يوجد | **MEDIUM perf (`QA-08`)**: `auth.uid()` دون `(SELECT ...)` |
| `seller_ratings` | ✅ | **SELECT** | SELECT, INSERT, UPDATE | `seller_ratings_select_public` (`anon,auth`) | `seller_ratings_insert_buyer` (`auth` + معاملة مكتملة) | `seller_ratings_update_own` (`auth` + Trigger تجميد) | لا يوجد | **LOW (`QA-01`/`QA-08`)**: `anon` + `initplan` |
| `push_tokens` | ✅ | لا يوجد | SELECT, INSERT, UPDATE, DELETE | `push_tokens_select_own` (`auth`) | `push_tokens_insert_own` (`auth`) | `push_tokens_update_own` (`auth`) | `push_tokens_delete_own` (`auth`) | **MEDIUM perf (`QA-08`)**: 4 سياسات تحتاج `(SELECT auth.uid())` |
| `notification_preferences` | ✅ | لا يوجد | SELECT, INSERT, UPDATE | `notification_preferences_select_own` (`auth`) | `notification_preferences_insert_own` (`auth`) | `notification_preferences_update_own` (`auth`) | لا يوجد | **MEDIUM perf (`QA-08`)**: `initplan` |
| `notifications` | ✅ | لا يوجد | SELECT, UPDATE | `notifications_select_recipient` (`auth`) | **ممنوع من العميل** (Triggers فقط) | `notifications_update_recipient_read` (`auth` + `is_read` فقط) | لا يوجد | **MEDIUM perf (`QA-08`)**: `initplan` |
| `seller_rating_summaries` (View) | `security_invoker` | **SELECT** | SELECT | يورّث RLS من `seller_ratings` | — | — | — | **LOW (`QA-01`)**: `anon` |

---

## I. Storage Security (أمان الصور والملفات)

| Bucket | Public | الحد الأقصى | الأنواع المسموحة (MIME) | سياسات الكتابة/الحذف | سياسة القراءة الحالية على `storage.objects` |
| --- | --- | --- | --- | --- | --- |
| `avatars` | `true` | `2 MB` (`2097152`) | `image/jpeg`, `image/png`, `image/webp` | محصورة بـ `authenticated` داخل مجلد `auth.uid()` فقط (`INSERT/UPDATE/DELETE`) | `avatars_bucket_public_read` (`FOR SELECT TO anon, authenticated USING (bucket_id = 'avatars')`) |
| `listing-images` | `true` | `5 MB` (`5242880`) | `image/jpeg`, `image/png`, `image/webp` | محصورة بـ `authenticated` داخل مجلد `auth.uid()` فقط (`INSERT/UPDATE/DELETE`) | `listing_images_bucket_public_read` (`FOR SELECT TO anon, authenticated USING (bucket_id = 'listing-images')`) |

- **نقاط القوة:** فحص Magic Bytes على العميل، التحقق من حجم ونوع الصورة في إعدادات الـ Bucket، وتقييد مسار الرفع والتعديل والحذف بمجلد `auth.uid()` يمنع استبدال أو حذف صور مستخدم آخر.
- **مشكلة `Public Bucket Allows Listing` (`QA-02`):**
  - في Supabase Storage، الباكيتات التي تحمل `public = true` تخدم الصور مباشرة عبر رابط CDN العام (`/storage/v1/object/public/<bucket>/<path>`) **دون الحاجة إلى سياسة `SELECT` واسعة على `storage.objects`**.
  - وجود سياستي `avatars_bucket_public_read` و`listing_images_bucket_public_read` على `storage.objects` يسمح لأي مستخدم (حتى `anon`) باستدعاء API قائمة الملفات (`storage.list()`) واستعراض مجلدات UUID لجميع المستخدمين وكل ملفاتهم المرفوعة.

---

## J. Backend & Database Audit

- **نقاط القوة:** 15 Migration متناسقة، مفاتيح أجنبية وقيود `CHECK`/`UNIQUE` شاملة، 5 فهارس جزئية لبحث الإعلانات، وترايغرز لتجميد الحقول الحساسة وRate Limiting للرسائل (15 رسالة/30ث) والبلاغات (منع التكرار/24س + 5/ساعة).
- **المشكلات المرصودة بالأدلة:**
  1. **استعلام متضخم في قائمة المحادثات (`QA-07`):** [chatService.ts:56](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/services/chatService.ts#L56) يجلب جميع صفوف `messages` المرتبطة بكل محادثة إلى هاتف المستخدم لحساب آخر رسالة وعدد غير المقروءة.
  2. **14 تحذير `auth_rls_initplan` (`QA-08`):** في سياسات `transactions`, `seller_ratings`, `push_tokens`, `notification_preferences`, `notifications` تُكتب `auth.uid()` مباشرة بدل `(SELECT auth.uid())`.
  3. **مفتاحان أجنبيان بدون فهرس (`QA-12`):** `seller_ratings.listing_id` (`seller_ratings_listing_id_fkey`) و`transactions.cancelled_by` (`transactions_cancelled_by_fkey`).
  4. **Edge Function `send-push-notification` (`QA-04`):** تتحقق من JWT (`verify_jwt: true`) وتتحقق من ملكية/مشاركة المتصل وتقرأ المحتوى من صف `public.notifications` فقط ولا تكشف أي أسرار — لكنها تفتقر لـ Rate Limiting وتستخدم `Access-Control-Allow-Origin: '*'`.

---

## K. Realtime, Chat & Notifications

- **Chat & Realtime:** القنوات مشتركة على `messages` (الجدول منشور في `supabase_realtime`) مع معالجة `reconnecting` وإعادة محاولة الرسائل الفاشلة وترتيب زمني وRead Receipts وحظر متبادل وRate Limit على مستوى PostgreSQL.
- **Notifications:** التسجيل يتم بعد المصادقة فقط، ويحترم `notification_preferences`، ويُعطَّل التوكن عند تسجيل الخروج، ولا يُوضع نص الرسائل الخاصة داخل نص الإشعار.
- **التمييز الصريح:** منطق قاعدة البيانات وEdge Function وكود التطبيق سليم ومُختبر جزئيًا (RLS + رفض `401` من Edge Function)، **أما الاستلام الفعلي لإشعار Push على جهاز Android/iOS فلم يُختبر بعد** (يتطلب ربط FCM v1 / APNs واختبار جهاز فعلي).

---

## L. Performance & Stability

- **حجم الحزمة:** Android HBC `3.9 MB` (`1429 modules`) — ضمن النطاق الطبيعي لتطبيق Expo SDK 58، لكن تحميل خطَّي أيقونات (`FontAwesome` + `MaterialIcons`) يضيف ~166KB غير ضرورية (`QA-09`).
- **القوائم الطويلة (`QA-11`):** الشاشات الرئيسية والبحث والمفضلة وقائمة المحادثات تستخدم `ScrollView` مع `.map()` بدل `FlatList` المُفترض (Virtualized).
- **الاستقرار والأخطاء (`QA-10`):** غياب `ErrorBoundary` في الجذر، وغياب كاشف انقطاع الإنترنت (`NetInfo`) لعرض حالة `Offline` صريحة.
- **الأداء الفعلي على الهاتف:** زمن الفتح الفعلي، FPS، واستهلاك الذاكرة **غير مقاسين فعليًا** لعدم توفر جهاز Android/iOS متصل.

---

## M. Accessibility (إمكانية الوصول)

- **التباين والخطوط:** ألوان `bidal_2.md` (`#181C1C` على `#FFFFFF` و`#F7FAF9`، و`#FFFFFF` على `#005454`) تحقق WCAG 2.2 AA (`>= 4.5:1`)، والحد الأدنى لأهداف اللمس `44px` مضبوط في `layout.minTouchTarget`.
- **عدم الاعتماد على اللون وحده:** الحالات (`للتبادل`, `للبيع`, `مجاني`, `متوقف مؤقتًا`, `تم البيع`) تُعرض بنص عربي واضح مع أيقونات وشارات.
- **الفجوات المرصودة (`QA-15`):** بعض شرائح الفلاتر والروابط النصية في `index.tsx`, `search.tsx`, `profile.tsx` لا تحدد `accessibilityState={{ selected }}`، ولم يُختبر تكبير الخطوط (Font Scaling 150%–200%) على هاتف فعلي.

---

## N. Technical Test Results (نتائج الاختبارات التقنية الفعلية في هذه الجلسة)

| الأمر / الفحص | الحالة | النتيجة الفعلية |
| --- | --- | --- |
| `node scripts/test-security-hardening.mjs` | ✅ PASSED | `10/10` اختبارات انحدار (`F-01`, `F-02`, `F-03`, نطاق الأسعار) على الكود المصرّف — Exit code `0` |
| `npm run typecheck` (`tsc --noEmit`) | ✅ PASSED | `0` أخطاء — Exit code `0` |
| `npm run lint` (`expo lint`) | ✅ PASSED | `0` أخطاء و`0` تحذيرات — Exit code `0` |
| `npx expo-doctor` | ✅ PASSED | `20/20 checks passed` — Exit code `0` |
| `npm audit --omit=dev` (من تدقيق المرحلة السابقة، دون تغيير حزم) | ⚠️ 3 Moderate | `0 critical`, `0 high`, `3 moderate` في سلسلة البناء العابرة `expo -> @expo/fingerprint -> minimatch` (`QA-16`) |
| `npx expo export --platform android` (أُجري في المرحلة السابقة على نفس الكود) | ✅ PASSED | `1429 modules` (`3.9 MB` HBC) |
| فحص `console.*` في `app/` و`src/` | ✅ CLEAN | موضعان فقط في `diagnostics.ts` محميان بـ `__DEV__` ودون طباعة أي أسرار |
| اختبار جهاز Android / iOS فعلي | ⏳ NOT EXECUTED | لا يوجد محاكي أو جهاز متصل في بيئة Windows الحالية |

---

## O. End-to-End Scenarios (جدول السيناريوهات الـ 20)

> تنفيذًا للقاعدة (9 و19 و20): **لم تُنفَّذ عمليات كتابة أو حذف على قاعدة البيانات الحقيقية في هذه الجلسة**. العمود «الحالة في هذه الجلسة» يفرّق بوضوح بين التحقق الثابت/القراءة فقط والاختبارات التي تتطلب جهازًا فعليًا أو بيئة اختبار معزولة.

| # | السيناريو | التحقق المنفّذ في هذه الجلسة | الحالة | القيود |
| --- | --- | --- | --- | --- |
| 1 | تسجيل مستخدم جديد والتحقق من البريد | مراجعة `register.tsx`, `verify-email.tsx`, `authService.ts` | ⏳ يحتاج بيئة معزولة/جهاز | SMTP مدمج محدود (2/ساعة) + عدم الكتابة في الإنتاج |
| 2 | تسجيل الدخول واستعادة الجلسة | مراجعة `login.tsx`, `AuthProvider.tsx`, `AsyncStorage` | ⏳ يحتاج جهاز فعلي | يتطلب تشغيل التطبيق وإعادة فتحه |
| 3 | تسجيل الدخول باستخدام Google | مراجعة PKCE + `deepLink.ts` + `app.json` (`bidal://`) | ⏳ يحتاج Android Dev Build | يتطلب متصفح وجهاز Android فعلي |
| 4 | استكمال وتعديل الملف الشخصي | مراجعة `profile/edit.tsx`, `profileService.ts`, RLS | ⏳ يحتاج بيئة معزولة/جهاز | منع الكتابة في الإنتاج + اختيار صورة من الجهاز |
| 5 | تصفح الإعلانات (الرئيسية) | مراجعة `index.tsx`, `useHomeListings`, `listingFeedService` + F-04 | ✅ تحقق ثابت + RLS | العرض المرئي على الهاتف غير مُختبر |
| 6 | البحث عن كتاب بالعربية | اختبار `sanitizeSearchText` + `buildListingsSearchOrFilter` (`10/10`) | ✅ تحقق وحدوي + كود | يحتاج اختبار UI فعلي على الهاتف |
| 7 | تصفية نتائج البحث | مراجعة `search.tsx`, `SearchFiltersPanel`, `validatePriceRange` | ✅ تحقق وحدوي + كود | يحتاج اختبار UI فعلي |
| 8 | فتح تفاصيل إعلان | مراجعة `listings/[id].tsx`, `fetchListingDetailsById`, UUID guard | ⚠️ فجوة UX (`QA-06`) | لا يعرض `exchange_preferences` |
| 9 | إضافة/إزالة مفضلة | مراجعة `FavoritesProvider`, `favorites.tsx`, RLS | ⏳ يحتاج بيئة معزولة | منع الكتابة في الإنتاج |
| 10 | إنشاء إعلان جديد | مراجعة `create.tsx`, `listingService.ts`, RLS | ⚠️ فجوة UX (`QA-06`) | يفتقر لحقل `exchange_preferences` + منع الكتابة |
| 11 | رفع صور الإعلان وترتيبها | مراجعة `imageValidation.ts` (Magic Bytes) + Storage Buckets | ⏳ يحتاج جهاز فعلي | يتطلب `ImagePicker` على هاتف حقيقي |
| 12 | تعديل/إيقاف/بيع/حذف الإعلان | مراجعة `edit/[id].tsx`, `listingManagementService`, Trigger | ⏳ يحتاج بيئة معزولة | منع الكتابة/الحذف في الإنتاج |
| 13 | بدء محادثة | مراجعة `startOrGetListingConversation` + RLS + UUID guard | ⏳ يحتاج بيئة معزولة | منع الكتابة في الإنتاج |
| 14 | إرسال واستقبال رسالة Realtime | مراجعة `chat/[id].tsx`, `useConversationChat`, Rate Limit | ⏳ يحتاج حسابين وجهاز | يتطلب اتصالين حيين + وجود `QA-07` في القائمة |
| 15 | حظر وإلغاء حظر مستخدم | مراجعة `safetyService.ts`, `blocked-users.tsx`, RLS | ⏳ يحتاج بيئة معزولة | تم التحقق من السياسات؛ لا كتابة في هذه الجلسة |
| 16 | الإبلاغ عن إعلان/مستخدم/محادثة | مراجعة `ReportSheetCard`, `reports` RLS + Rate Limit | ⏳ يحتاج بيئة معزولة | منع الكتابة في الإنتاج |
| 17 | تأكيد معاملة (ثنائي) | مراجعة `ConversationTransactionBar`, `transactions` Triggers | ⏳ يحتاج بيئة معزولة | منع الكتابة في الإنتاج |
| 18 | تقييم بائع وتعديله | مراجعة `ratingsService.ts`, `seller_ratings` Triggers + View | ⏳ يحتاج بيئة معزولة | منع الكتابة في الإنتاج |
| 19 | استقبال إشعار Push | مراجعة `NotificationsProvider`, `send-push-notification`, RLS | ⏳ يحتاج FCM/APNs وجهاز | ممنوع إرسال إشعارات حقيقية + يتطلب FCM/APNs |
| 20 | تسجيل الخروج وتنظيف الجلسة | مراجعة `signOut()`, `deactivateCurrentDevicePushToken()` | ⏳ يحتاج جهاز فعلي | يتطلب تحققًا تشغيليًا على الهاتف |

---

## P. Security Advisor Findings (تحليل تحذيرات Supabase Advisors)

1. **`public.rls_auto_enable()` — `0028` (`anon`) و`0029` (`authenticated`):**
   - **التحليل التقني:** الدالة نظامية مُعرَّفة بـ `RETURNS event_trigger` و`SECURITY DEFINER` و`SET search_path TO 'pg_catalog', 'pg_temp'` وتنفذ `EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity)` عند إنشاء الجداول فقط.
   - **الفرق بين التحذير النظري وقابلية الاستغلال الفعلية:** تحذير Advisor يكتشف بقاء `EXECUTE` ممنوحًا لـ `anon`/`authenticated` في `pg_proc.proacl`. عمليًا، محرك PostgreSQL يمنع استدعاء أي دالة من نوع `event_trigger` مباشرة عبر SQL أو PostgREST `/rest/v1/rpc/rls_auto_enable` (`ERROR 0A000: event trigger functions can only be called in event triggers`). بالتالي **قابلية الاستغلال المباشر غير متحققة عمليًا**، لكن سحب `EXECUTE` من `PUBLIC, anon, authenticated` يظل ممارسة Least-Privilege سليمة بعد موافقتك المستقلة.
2. **`auth_leaked_password_protection` (WARN):**
   - حماية كلمات المرور المسربة (HaveIBeenPwned) معطلة حاليًا في لوحة Supabase Auth؛ يوصى بتفعيلها قبل الإطلاق (`QA-03`).
3. **`Public Bucket Allows Listing` (`storage.avatars` و`storage.listing-images`):**
   - رغم عدم ظهوره في ناتج `get_advisors` الآلي في هذه النسخة، أثبت فحص `pg_policies` المباشر وجود سياستي `avatars_bucket_public_read` و`listing_images_bucket_public_read` على `storage.objects` (`FOR SELECT TO anon, authenticated USING (bucket_id = ...)`), مما يسمح فعليًا باستعراض محتويات الباكيت (`storage.list()`) خلافًا لمبدأ عدم التعداد (`QA-02`).

---

## Q. Findings Register (سجل المشكلات الموحد — 16 مشكلة)

### ملخص حسب الخطورة
- **CRITICAL:** `0` | **HIGH:** `0` | **MEDIUM:** `10` | **LOW:** `5` | **INFO:** `1`

| ID | الخطورة | العنوان | المكوّن المتأثر | الدليل التقني | الأثر المحتمل | الإصلاح المقترح | الثقة |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **QA-01** | **MEDIUM** | بقاء `SELECT` لـ `anon` على `profiles` و`listing_images` و`seller_ratings` | DB RLS (`public.profiles`, `listing_images`, `seller_ratings`, `seller_rating_summaries`) | `pg_policies` + `role_table_grants` (`profiles_select_public` لـ `anon,authenticated USING (true)`) | سحب أسماء الطلاب ومدارسهم ومحافظاتهم عبر المفتاح العام دون تسجيل دخول | قصر `SELECT` على `TO authenticated` وسحب `SELECT` من `anon, PUBLIC` (مثل F-04) | عالية |
| **QA-02** | **MEDIUM** | السماح باستعراض محتويات Storage Buckets (`Public Bucket Allows Listing`) | `storage.objects` (`avatars`, `listing-images`) | `pg_policies` يعرض `avatars_bucket_public_read` و`listing_images_bucket_public_read` بـ `USING (bucket_id = ...)` | تعداد جميع مجلدات `user_id` ومسارات الصور عبر `storage.list()` | حذف سياستي `SELECT` الواسعتين (أو حصرهما بمجلد `auth.uid()`) مع بقاء الروابط العامة `public: true` تعمل | عالية |
| **QA-03** | **MEDIUM** | إعدادات Auth الخارجية غير جاهزة للإطلاق (SMTP المدمج + Leaked Password) | Supabase Auth Dashboard | `get_advisors`: `auth_leaked_password_protection` + حد 2 بريد/ساعة سابقًا | فشل تسجيل/استعادة كلمات المرور للطلاب عند التوسع + قبول كلمات مرور مسربة | ربط Custom SMTP وتفعيل Leaked Password Protection من لوحة Supabase | عالية |
| **QA-04** | **MEDIUM** | غياب Rate Limiting وCORS المقيد على Edge Function | [send-push-notification/index.ts](file:///c:/Users/om776/Desktop/BIDAL/supabase/functions/send-push-notification/index.ts#L15-L20) | `Access-Control-Allow-Origin: '*'` ولا يوجد حد لاستدعاءات المتصل | استنزاف حصة Edge Function عند الاستدعاء المتكرر (رغم منع إرسال إشعارات مزيفة) | إضافة Rate Limit على مستوى الدالة/المستخدم وتضييق CORS إن لم تُستخدم من الويب | عالية |
| **QA-05** | **MEDIUM** | عدم وجود اختبارات تشغيلية على أجهزة Android وiOS فعلية بعد آخر التعديلات | التطبيق بالكامل (Android/iOS Runtime) | `expo status`: لا يوجد جهاز متصل أو Android SDK محلي | احتمالية ظهور مشكلات عرض/لوحة مفاتيح/إشعارات/OAuth على أجهزة حقيقية | تنفيذ خطة QA يدوية على Android Dev Build بمقاسات شاشات مختلفة + اختبار iOS | عالية |
| **QA-06** | **MEDIUM** | غياب حقل إدخال وعرض `exchange_preferences` («ما يبحث عنه صاحب الإعلان») | [create.tsx](file:///c:/Users/om776/Desktop/BIDAL/app/listings/create.tsx)، `edit/[id].tsx`، [listings/[id].tsx](file:///c:/Users/om776/Desktop/BIDAL/app/listings/%5Bid%5D.tsx) | العمود موجود في `listings` ومجلوب في `listingFeedService.ts:198` لكنه غير مُدخل ولا معروض بالواجهة | إضعاف القيمة الأساسية لـ BIDAL («التبادل») وتعارض مع تصميم Stitch `_4` | إضافة حقل اختياري عند اختيار «تبادل» في `create`/`edit` وعرضه في `listings/[id].tsx` | عالية |
| **QA-07** | **MEDIUM** | جلب جميع رسائل كل المحادثات دفعة واحدة في قائمة المحادثات | [chatService.ts:56](file:///c:/Users/om776/Desktop/BIDAL/src/features/chat/services/chatService.ts#L56) | `.select('..., messages(body, created_at, sender_id, read_at)')` بدون `limit` | بطء شديد واستهلاك عالٍ للبيانات والذاكرة مع زيادة عدد الرسائل | تخزين `last_message_preview` أو استخدام View/RPC مجمّع يعيد آخر رسالة وعدد غير المقروءة فقط | عالية |
| **QA-08** | **MEDIUM** | 14 سياسة RLS تعيد تقييم `auth.uid()` لكل صف (`auth_rls_initplan`) | `transactions`, `seller_ratings`, `push_tokens`, `notification_preferences`, `notifications` | Supabase Performance Advisor: `auth_rls_initplan (count=14)` | تراجع أداء الاستعلامات مع نمو الجداول | استبدال `auth.uid()` بـ `(SELECT auth.uid())` في السياسات الـ 14 عبر Migration | عالية |
| **QA-09** | **MEDIUM** | عدم اكتمال توحيد Stitch وازدواج مكتبتَي الأيقونات (`FontAwesome` + `MaterialIcons`) | `create.tsx`, `edit/[id].tsx`, `profile/edit.tsx`, 3 شاشات Auth + 9 مكونات `FontAwesome` | مسح الاستيرادات: 9 ملفات `FontAwesome` مقابل 10 `MaterialIcons` + `166KB` خط إضافي | تباين بصري بين الشاشات وزيادة حجم الحزمة | توحيد الأيقونات إلى `MaterialIcons` وتحديث الشاشات الثانوية لهوية Stitch | عالية |
| **QA-10** | **MEDIUM** | غياب `ErrorBoundary` عام وغياب شريط حالة `Offline` | [app/_layout.tsx](file:///c:/Users/om776/Desktop/BIDAL/app/_layout.tsx) | `Select-String`: `0` وجود لـ `ErrorBoundary` و`NetInfo` | تعطل كامل للشاشة عند أي خطأ رندر غير متوقع، وغموض حالة انقطاع الإنترنت | إضافة `ErrorBoundary` عربي في الجذر + مؤشر Offline خفيف | عالية |
| **QA-11** | **LOW** | استخدام `ScrollView` + `.map()` بدل `FlatList` في قوائم الإعلانات والمحادثات | `index.tsx`, `search.tsx`, `favorites.tsx`, `chat.tsx` | مراجعة الكود: `FlatList` مستخدم في `chat/[id].tsx` فقط | زيادة استهلاك الذاكرة عند تحميل صفحات كثيرة | التحويل التدريجي إلى `FlatList` مع `numColumns={2}` للبحث والمفضلة | عالية |
| **QA-12** | **LOW** | مفتاحان أجنبيان بدون فهرس تغطية | `seller_ratings.listing_id`, `transactions.cancelled_by` | Performance Advisor: `unindexed_foreign_keys (count=2)` | تباطؤ محتمل عند حذف/فحص مراجع الإعلانات أو الحسابات | إضافة فهرسين في Migration تحسين الأداء | عالية |
| **QA-13** | **LOW** | ملفات ودوال غير مستخدمة (Dead Code) | `CategoryCard`, `CategoryListSection`, `FavoriteButton`, `submitListingReport`, `toggleListingFavorite` | مسح المراجع في `app/` و`src/` (لا يوجد مستهلك فعلي) | زيادة تعقيد الصيانة دون فائدة | إزالتها أو إعادة استخدامها بعد التأكد من عدم الحاجة إليها | عالية |
| **QA-14** | **LOW** | غياب شارة عدد المحادثات غير المقروءة على تبويب «المحادثات» | [app/(tabs)/_layout.tsx](file:///c:/Users/om776/Desktop/BIDAL/app/%28tabs%29/_layout.tsx) | لا يوجد عرض لعدّاد غير المقروءة مقارنة بـ Stitch `_5`/`_2`/`_10` | حاجة الطالب لفتح التبويب لاكتشاف الرسائل الجديدة | ربط عدّاد غير مقروءة خفيف بشارة فوق أيقونة «المحادثات» | عالية |
| **QA-15** | **LOW** | نقص جزئي في `accessibilityState` وعدم اختبار تكبير الخطوط (Font Scaling) | `index.tsx`, `search.tsx`, `profile.tsx`, `create.tsx` | بعض أزرار الشرائح (Filter Chips) لا تمرر `accessibilityState={{ selected }}` | تجربة أقل سلاسة لقارئات الشاشة ومستخدمي تكبير الخط | إضافة `accessibilityState` واختبار تكبير الخط 150%–200% على جهاز فعلي | متوسطة |
| **QA-16** | **INFO** | 3 تحذيرات `npm audit` متوسطة في سلسلة أدوات البناء فقط | `expo@58.1.5 -> @expo/fingerprint -> minimatch` | `npm audit --omit=dev` (`GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`) | لا يدخل في حزمة الهاتف؛ الترقية القسرية تكسر SDK 58 (تعيده إلى 52) | المتابعة والانتظار لتحديث رسمي من Expo SDK 58 دون `--force` | عالية |

---

## R. Recommended Remediation Plan (خطة الإصلاح المرتبة بالأولوية)

1. **الأولوية 1 (أمان البيانات والخصوصية — قبل أي Beta):**
   - `QA-01`: Migration جديدة تقصر `SELECT` على `authenticated` في `profiles`, `listing_images`, `seller_ratings`, `seller_rating_summaries` (اختبار: `anon` مرفوض + `authenticated` يعمل).
   - `QA-02`: Migration جديدة تحذف سياستي `SELECT` الواسعتين على `storage.objects` مع التحقق من استمرار عرض الصور العامة عبر روابطها المباشرة ورفض `storage.list()` لـ `anon`.
   - `QA-03`: تفعيل `Leaked Password Protection` وربط Custom SMTP في لوحة تحكم Supabase Auth.
   - مراجعة مستقلة لـ `public.rls_auto_enable()` (`REVOKE EXECUTE` من `PUBLIC, anon, authenticated`) بعد موافقتك.
2. **الأولوية 2 (الأداء والوظائف الأساسية):**
   - `QA-07`: تحسين استعلام قائمة المحادثات (`fetchUserConversations`) لتجنب جلب جميع الرسائل التاريخية.
   - `QA-08` + `QA-12`: Migration تحسين أداء تضيف `(SELECT auth.uid())` للسياسات الـ 14 وفهرسَي المفاتيح الأجنبية.
   - `QA-06`: إضافة حقل وعرض `exchange_preferences` في `create.tsx`, `edit/[id].tsx`, `listings/[id].tsx`.
3. **الأولوية 3 (الاستقرار واتساق الواجهة):**
   - `QA-10`: إضافة `ErrorBoundary` في `app/_layout.tsx` ومؤشر انقطاع الإنترنت.
   - `QA-09` + `QA-14`: توحيد الأيقونات إلى `MaterialIcons` وإضافة شارة غير المقروءة للشريط السفلي.
   - `QA-11`, `QA-13`, `QA-15`: التحويل لـ `FlatList`، تنظيف Dead Code، وتحسين `accessibilityState`.
4. **الأولوية 4 (اختبار الأجهزة الفعلية وPush):**
   - `QA-05` + `QA-04`: ربط FCM v1 / APNs، تنفيذ سيناريوهات E2E الـ 20 على Android Dev Build بمقاسات مختلفة + iOS، وإضافة Rate Limit على Edge Function.

---

## S. Untested Areas (المناطق التي تعذر اختبارها فعليًا)

1. **تشغيل Android الفعلي:** لم يُختبر على جهاز/محاكي Android (لا يوجد جهاز ADB أو Android SDK محلي) — يشمل الأداء الفعلي، FPS، الذاكرة، لوحة المفاتيح العربية، لقطات مقارنة بصرية، واختلاف أحجام الشاشات وFont Scaling.
2. **تشغيل iOS الفعلي:** البيئة Windows ولا يوجد Mac أو جهاز iOS (فقط تم تصدير حزمة JS مسبقًا).
3. **Google OAuth وEmail Verification وPassword Recovery على جهاز فعلي:** لم تُختبر في هذه الجلسة (يتطلب Dev Build + Custom SMTP).
4. **وصول Remote Push Notifications (FCM / APNs):** لم يُرسل أي إشعار فعلي (حظر القاعدة 10 + يتطلب إعداد FCM/APNs وجهاز فعلي).
5. **اختبارات الكتابة والحذف E2E في قاعدة البيانات:** لم تُنفَّذ في هذه الجلسة تنفيذًا صارمًا لقواعد القراءة فقط (9 و19 و20)؛ يُوصى بتنفيذها في بيئة Staging/Test معزولة قبل Beta.

---

## T. Final Assessment (التقييم النهائي)

**التصنيف المعتمد:** **`READY FOR INTERNAL QA`**

**مبررات الحكم:**
- البنية البرمجية وTypeScript وESLint وExpo Doctor واختبارات الانحدار الأمنية (`10/10`) وسياسات RLS الجوهرية كلها سليمة ولا توجد أي ثغرة `CRITICAL` أو `HIGH`.
- لا يمكن ترقية التصنيف إلى `READY FOR LIMITED BETA` أو `READY FOR PUBLIC RELEASE` قبل: (1) إغلاق `QA-01` و`QA-02` و`QA-03` و`QA-06` و`QA-07`، و(2) إتمام اختبار شامل للسيناريوهات الـ 20 على هاتف Android فعلي (وiOS إن كان مستهدفًا في الإطلاق الأول).
