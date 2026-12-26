# BIDAL — المراجعة الأمنية التفصيلية للملاحظة QA-01 (Anonymous Data Access)

**نوع المهمة:** تحليل قراءة فقط (READ-ONLY ANALYSIS — NO MODIFICATIONS)  
**تاريخ المراجعة:** 2026-12-25  
**النطاق:** صلاحيات `SELECT` الممنوحة لدور `anon` على الكيانات الأربعة:
1. `public.profiles`
2. `public.listing_images`
3. `public.seller_ratings`
4. `public.seller_rating_summaries` (View)

> **تأكيد الالتزام:** لم يتم تعديل أي ملف كود، ولم يُنشأ أو يُطبَّق أي SQL Migration، ولم تُعدَّل أي سياسات RLS أو `GRANT`/`REVOKE` في Supabase، ولم تُقرأ أو تُطبع أي بيانات شخصية لمستخدمين حقيقيين، ولم يُنفَّذ `git commit` أو `git push`.

---

## 1. الحالة الحالية والأدلة الفعلية (Current State & Live Evidence)

### 1.1 اختبار الوصول الحي بدور `anon` (باستخدام `HTTP HEAD` — دون عرض أي بيانات شخصية)
تم إرسال طلبات `HEAD` غير تدميرية عبر PostgREST بالمفتاح العام فقط (`EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` بدون JWT):

| الكيان | HTTP Status | `Content-Range` | التفسير التقني الفعلي |
| --- | --- | --- | --- |
| `public.profiles` | **`206 Partial Content`** | `*/2` | **مكشوف لـ `anon`:** يستطيع أي زائر غير مسجل قراءة جميع صفوف `profiles` (11 عمودًا). |
| `public.listing_images` | **`401 Unauthorized`** | `null` | يفشل حاليًا بشكل غير متسق لأن السياسة ما زالت `TO anon, authenticated` لكنها تحتوي على `EXISTS (SELECT 1 FROM listings ...)`، وقد تم سحب `SELECT` من `anon` على `listings` في F-04. |
| `public.seller_ratings` | **`200 OK`** | `*/0` | **مكشوف لـ `anon`:** يستطيع `anon` قراءة جميع التقييمات والتعليقات ومعرّفات البائعين والمقيّمين والإعلانات والعمليات. |
| `public.seller_rating_summaries` | **`200 OK`** | `*/0` | **مكشوف لـ `anon`:** عرض `security_invoker = true` يقرأ من `seller_ratings` وممنوح `SELECT` لـ `anon`. |

### 1.2 جدول الصلاحيات والسياسات الفعلية من قاعدة البيانات الحية (`pg_policies` + `role_table_grants` + `pg_class`)

| الكيان | RLS | صلاحيات `anon` | صلاحيات `authenticated` | سياسة `SELECT` الحالية (`pg_policies`) |
| --- | --- | --- | --- | --- |
| `public.profiles` | ✅ `true` | `SELECT` (+ افتراضية `TRUNCATE, REFERENCES, TRIGGER`) | `SELECT, INSERT, UPDATE` | `profiles_select_public` — `TO anon, authenticated` — `USING (true)` |
| `public.listing_images` | ✅ `true` | `SELECT` (+ افتراضية `TRUNCATE, REFERENCES, TRIGGER`) | `SELECT, INSERT, UPDATE, DELETE` | `listing_images_select_visible` — `TO anon, authenticated` — `USING ((owner_id = (SELECT auth.uid())) OR (EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_images.listing_id AND l.status = 'active')))` |
| `public.seller_ratings` | ✅ `true` | `SELECT` | `SELECT, INSERT, UPDATE` | `seller_ratings_select_public` — `TO anon, authenticated` — `USING (true)` |
| `public.seller_rating_summaries` | View (`security_invoker=true`, owner=`postgres`) | `SELECT` (+ افتراضية `TRUNCATE, REFERENCES, TRIGGER`) | `SELECT` | يرث RLS الخاص بـ `public.seller_ratings` وفق هوية المستدعي (`security_invoker=true`) |

### 1.3 الاعتمادات داخل قاعدة البيانات (`pg_proc` + `pg_constraint`)
- **الدوال المخصصة في `public` و`private`:** أظهر فحص `pg_proc` (`prokind = 'f'`) أن **0 دالة** تعتمد على قراءة `anon` لأي من الكيانات الأربعة (`functions_referencing_targets = null`).
- **المفاتيح الأجنبية على `public.listing_images`:**
  - `listing_images_listing_id_fkey`: `FOREIGN KEY (listing_id) REFERENCES listings(id) ON DELETE CASCADE`
  - `listing_images_owner_id_fkey`: `FOREIGN KEY (owner_id) REFERENCES profiles(id) ON DELETE CASCADE`
- **ملاحظة عرضية خارج نطاق QA-01 (للعلم فقط دون تعديل):** سياسة الإدراج الحالية `seller_ratings_insert_buyer` تحل `t.seller_id = t.seller_id` و`t.listing_id = t.listing_id` بسبب عدم التأهيل، إلا أن الـ Trigger `enforce_seller_rating_insert_rules()` يحمي الإدراج فعليًا برفض أي عدم تطابق (`42501`).

### 1.4 هل توجد شاشة أو خدمة في تطبيق BIDAL تحتاج إلى `anon`؟
بفحص [app/_layout.tsx](file:///c:/Users/om776/Desktop/BIDAL/app/_layout.tsx) وجميع الاستدعاءات الـ 18 في `app/` و`src/` و`supabase/functions/`:
- **لا توجد أي شاشة أو خدمة تحتاج إلى قراءة أي من هذه الكيانات الأربعة بدور `anon`.**
- الحارس `AuthNavigator` في `app/_layout.tsx` يعيد توجيه أي مستخدم `unauthenticated` فورًا إلى `/(auth)/login`؛ ولا يتم استدعاء `authService.ts` (`profiles`), `profileService.ts`, `listingFeedService.ts`, `searchService.ts`, `favoritesService.ts`, `chatService.ts`, `safetyService.ts`, `ratingsService.ts` إلا بعد وجود جلسة مصادق عليها (`authenticated`).
- الـ Edge Function الوحيدة (`send-push-notification`) تعمل بـ `verify_jwt: true` ولا تعتمد على `anon`.

---

## 2. تحليل الخصوصية والمخاطر لكل كيان

### 2.1 `public.profiles` — الخطورة: **MEDIUM**
- **الأعمدة الـ 11 المكشوفة حاليًا لدور `anon`:**
  `id`, `full_name`, `governorate`, `city`, `avatar_url`, `bio`, `education_stage`, `grade_level`, **`school_name`**, `created_at`, `updated_at`.
- **تقييم الخصوصية (تطبيق يستهدف طلاب المدارس والقُصّر):**
  - لا يحتوي الجدول على `email` أو `phone` أو عنوان شارع تفصيلي (جيد).
  - **لكن** قدرة أي شخص غير مسجل (`anon`) على سحب قائمة كاملة بأسماء الطلاب الكاملة (`full_name`) مع **اسم المدرسة (`school_name`)** والصف الدراسي (`grade_level`) والمحافظة والمنطقة (`governorate`, `city`) والنبذة (`bio`) عبر المفتاح العام تشكل خطر كشف وسحب بيانات طلابية (Student Directory Scraping).
- **البيانات التي يجب ألا تكون عامة للزوار غير المسجلين:** جميع أعمدة `profiles` يجب ألا تكون متاحة لـ `anon`.
- **ملاحظة خصوصية إضافية (مستقبلية للمستخدمين المسجلين):** حتى بين المستخدمين المسجلين (`authenticated`)، لا تعرض الواجهة العامة (`listings/[id].tsx`, `chat.tsx`) عمود `school_name` للآخرين، لكن `SELECT *` لـ `authenticated` ما زال يتيح قراءته عبر API إن أدخله الطالب. تقوية ذلك مستقبلًا (بإخفاء `school_name` عن غير المالك عبر Column-Level Security أو View عام منفصل) خيار ممتاز في مرحلة لاحقة دون كسر التغيير الحالي.

### 2.2 `public.listing_images` — الخطورة: **LOW–MEDIUM (اتساق أمني مع F-04)**
- **الأعمدة:** `id`, `listing_id`, `owner_id`, `storage_path`, `position`, `created_at`.
- **الارتباط بالإعلانات النشطة وسلوك الإيقاف والحذف:**
  - **الإعلانات النشطة (`active`):** سياسة `listing_images_select_visible` تشترط `EXISTS (SELECT 1 FROM listings l WHERE l.id = listing_images.listing_id AND l.status = 'active')`. لأن الاستعلام الفرعي يعمل تحت RLS الخاص بجدول `listings`، فهو يورّث تلقائيًا أيضًا منع المستخدم المحظور (`NOT private.is_blocked_between`).
  - **عند إيقاف الإعلان (`paused`) أو بيعه (`sold`/`completed`) أو رفضه (`rejected`):** يصبح `l.status = 'active'` خاطئًا، فلا يرى صفوف `listing_images` إلا مالك الإعلان (`owner_id = (SELECT auth.uid())`)، ولا تُكشف مسارات صور الإعلانات غير المتاحة لباقي المستخدمين عبر قاعدة البيانات.
  - **عند حذف الإعلان:** يحذف `ON DELETE CASCADE` جميع صفوف `listing_images` تلقائيًا (وتقوم `deleteOwnListing` بحذف الملفات الفعلية من Storage).
  - **المشكلة الحالية مع `anon`:** بقاء `GRANT SELECT` وسياسة `TO anon` على `listing_images` بعد F-04 يترك بوابة غير متسقة تنتج `401` من الجدول الفرعي `listings` بدل الرفض المباشر والنظيف على `listing_images`.

### 2.3 `public.seller_ratings` و`public.seller_rating_summaries` — الخطورة: **MEDIUM**
- **الأعمدة المكشوفة حاليًا لـ `anon`:**
  - `seller_ratings`: `id`, `transaction_id`, `listing_id`, `seller_id`, `rater_id`, `rating`, `comment`, `created_at`, `updated_at`.
  - `seller_rating_summaries`: `seller_id`, `ratings_count`, `average_rating`.
- **تحليل تجربة BIDAL والخصوصية:**
  - عرض متوسط التقييم وعدد التقييمات وقائمة التقييمات **جزء مقصود وأساسي من تجربة BIDAL** داخل صفحة تفاصيل الإعلان (`app/listings/[id].tsx`) والملف الشخصي (`app/(tabs)/profile.tsx`) — لكن **للمستخدمين المسجلين (`authenticated`) فقط**، لأن التطبيق لا يدعم التصفح كضيف.
  - إتاحة `seller_ratings` لـ `anon` تسمح بربط `seller_id` و`rater_id` و`transaction_id` و`listing_id` وتعليقات الطلاب دون تسجيل دخول، وهو أمر غير مطلوب وظيفيًا.
  - لأن `seller_rating_summaries` معرّف بـ `security_invoker = true`، فإن سحب `SELECT` من `anon` على كل من `seller_ratings` و`seller_rating_summaries` وتقييد `seller_ratings_select_public` إلى `TO authenticated` يضمن إغلاق الوصول لـ `anon` مع استمرار عمل التقييمات والملخصات بالكامل لكل مستخدم مسجل دون أي أثر سلبي.

---

## 3. تحليل تأثير التغيير عند قصر `SELECT` على `authenticated`

| الجانب | الأثر المتوقع | التفصيل |
| --- | --- | --- |
| **الشاشات (`app/`)** | **صفر تأثير سلبي** | جميع الشاشات التي تقرأ `profiles` أو `listing_images` أو `seller_ratings` (`index`, `search`, `favorites`, `listings/[id]`, `listings/edit/[id]`, `chat`, `chat/[id]`, `profile`, `profile/edit`, `profile/blocked-users`) تعمل خلف `AuthNavigator` بحساب `authenticated`. |
| **الخدمات (`src/features/*/services/`)** | **صفر تأثير سلبي** | جميع استعلامات `authService`, `profileService`, `listingFeedService`, `searchService`, `favoritesService`, `chatService`, `safetyService`, `ratingsService` تعمل بجلسة `authenticated` سارية. |
| **عرض صور الإعلانات والأفاتار** | **صفر تأثير سلبي** | الصور نفسها تُعرض عبر `Image source={{ uri }}` من روابط Supabase Storage العامة (`public: true`) بعد جلب `storage_path` / `avatar_url` بواسطة المستخدم المصادق عليه. قصر جدول البيانات الوصفية `listing_images` على `authenticated` لا يؤثر على تحميل الصور داخل التطبيق. |
| **التقييمات والملخصات** | **صفر تأثير سلبي** | `fetchSellerRatingSummary` و`fetchSellerRatingsList` يعملان في `listings/[id].tsx` و`profile.tsx` بحساب `authenticated`. |
| **Views وFunctions** | **صفر كسر** | `seller_rating_summaries` يعمل بـ `security_invoker = true` لصالح `authenticated`، ولا توجد أي دالة في `public` أو `private` تعتمد على `anon`. |
| **عمليات `INSERT`/`UPDATE`/`DELETE`** | **لم تُمسّ** | جميعها محصورة أصلًا على `authenticated` ولن تتغير. |

---

## 4. خطة الإصلاح — SQL Migration المقترحة (كنص فقط — لم تُطبّق)

- **اسم الملف المقترح عند الموافقة:** `supabase/migrations/<timestamp>_restrict_public_read_tables_to_authenticated.sql`
- **ملاحظة:** لا تعدّل أي Migration قديمة، لا تغيّر أي سياسة `INSERT`/`UPDATE`/`DELETE`، ولا تسحب صلاحيات أكثر من المطلوب (`SELECT` فقط من `PUBLIC, anon`).

```sql
-- BIDAL QA-01: Restrict SELECT access on profiles, listing_images, seller_ratings,
-- and seller_rating_summaries to authenticated users only (matching F-04 on listings).
-- Does NOT modify INSERT/UPDATE/DELETE policies or any existing migrations.

-- 1. Revoke SELECT from PUBLIC and anon
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.listing_images FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_ratings FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_rating_summaries FROM PUBLIC, anon;

-- 2. Restrict SELECT RLS policies to authenticated only
DROP POLICY IF EXISTS profiles_select_public ON public.profiles;
CREATE POLICY profiles_select_public
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS listing_images_select_visible ON public.listing_images;
CREATE POLICY listing_images_select_visible
  ON public.listing_images
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.status = 'active'
    )
  );

DROP POLICY IF EXISTS seller_ratings_select_public ON public.seller_ratings;
CREATE POLICY seller_ratings_select_public
  ON public.seller_ratings
  FOR SELECT
  TO authenticated
  USING (true);
```

---

## 5. خطة الاختبار الإلزامية بعد الموافقة والتطبيق

1. **اختبارات رفض `anon` (سلبية — PostgreSQL + Live PostgREST):**
   - `anon` يستدعي `SELECT` على `public.profiles` ← يجب الرفض (`42501: permission denied for table profiles` / `HTTP 401`).
   - `anon` يستدعي `SELECT` على `public.listing_images` ← يجب الرفض (`42501: permission denied for table listing_images` / `HTTP 401`).
   - `anon` يستدعي `SELECT` على `public.seller_ratings` ← يجب الرفض (`42501` / `HTTP 401`).
   - `anon` يستدعي `SELECT` على `public.seller_rating_summaries` ← يجب الرفض (`42501` / `HTTP 401`).
2. **اختبارات `authenticated` (إيجابية وسلبية في بيئة اختبار معزولة بحسابين مؤقتين `A` و`B` مع التنظيف):**
   - `authenticated` يقرأ ملفه الشخصي والبيانات العامة للبائع في تفاصيل الإعلان والمحادثة ← ينجح.
   - `authenticated` لا يستطيع تعديل ملف شخصي لمستخدم آخر (`0 rows`).
   - البحث عن الإعلانات (`listings` مع `listing_images` و`categories`) يعمل ويعيد الصور للإعلانات النشطة فقط.
   - عند إيقاف إعلان `A` (`paused`) أو حظر `A` لـ `B`: يرى `B` `0 rows` من `listing_images` الخاصة بإعلان `A`، بينما يستمر المالك `A` في رؤية صوره.
   - روابط الصور العامة (`getPublicUrl`) في Storage ما زالت تعيد `HTTP 200` للصور المنشورة.
   - `authenticated` يقرأ `seller_ratings` و`seller_rating_summaries` بنجاح بعد إتمام عملية موثقة.
3. **التحقق الثابت والأمني:**
   - التحقق من `pg_policies` و`role_table_grants` و`get_advisors(security)` و`npm run typecheck` و`npm run lint` و`npx expo-doctor`.

---

## 6. المخاطر الجانبية والاعتبارات (Side Effects)

1. **التصفح كضيف مستقبلًا (Guest Browsing):** إذا قررت لاحقًا إتاحة تصفح الإعلانات والملفات دون تسجيل دخول، ستحتاج حينها إلى إنشاء View عام محدود الأعمدة (دون `school_name`) وإعادة تخطيط صلاحيات `anon` بعناية. في البنية الحالية (التي تفرض تسجيل الدخول) لا يوجد أي أثر جانبي.
2. **صلاحيات Supabase الافتراضية غير المستغلة (`TRUNCATE`, `REFERENCES`, `TRIGGER` لـ `anon`):** لن تُسحب في هذه الـ Migration التزامًا بعدم سحب صلاحيات أكثر من المطلوب؛ ويمكن تنظيفها لاحقًا في مراجعة Least-Privilege شاملة إن رغبت.
3. **حقل `school_name` بين المستخدمين المسجلين:** تقييد `anon` يحمي الطلاب من الزوار الخارجيين والـ Scraping، لكنه يبقي `school_name` قابلًا للقراءة عبر API من حسابات `authenticated` أخرى؛ يمكن عزل `school_name` للمالك فقط في تحسين خصوصية منفصل لاحقًا.
