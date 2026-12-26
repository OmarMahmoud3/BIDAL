# BIDAL — تقرير تنفيذ QA-01 (Restrict Anonymous Data Access)

**حالة التنفيذ:** مكتمل ومُختبر بالكامل ✅  
**النطاق المعتمد:** `public.profiles`، `public.listing_images`، `public.seller_ratings`، `public.seller_rating_summaries`  
**تاريخ التطبيق:** 2026-12-25 (توقيت الخادم UTC: `2026-12-25 11:43:44`)

---

## 1. اسم Migration وتاريخ تطبيقها
- **ملف Migration المحلي:** [20261225134200_restrict_public_read_tables_to_authenticated.sql](file:///c:/Users/om776/Desktop/BIDAL/supabase/migrations/20261225134200_restrict_public_read_tables_to_authenticated.sql)
- **سجل التطبيق في Supabase (`list_migrations`):**
  - `version`: `20261225114344`
  - `name`: `restrict_public_read_tables_to_authenticated`

---

## 2. الفحص المسبق لـ `listing_images` و`private.is_blocked_between`
قبل تطبيق الـ Migration تم التحقق مباشرة من قاعدة البيانات:
- `private.is_blocked_between(user_a uuid, user_b uuid)`: دالة `STABLE SECURITY DEFINER` مع `SET search_path TO 'pg_catalog', 'public'`، غير ممنوحة لـ `anon` (`anon_exec = false`) وممنوحة لـ `authenticated` (`auth_exec = true`).
- شرط سياسة `listing_images_select_visible` لم يُوسَّع إطلاقًا: أُبقي على نفس الشرط الحرفي (`owner_id = (SELECT auth.uid()) OR EXISTS (SELECT 1 FROM public.listings l WHERE l.id = listing_images.listing_id AND l.status = 'active')`) الذي يخضع تلقائيًا لسياسة `listings_select_active_or_own` المتضمنة منطق الحظر المتبادل (`NOT private.is_blocked_between(...)`)، مع تضييق الدور إلى `TO authenticated` فقط.

---

## 3. كود SQL الفعلي الذي تم تطبيقه

```sql
REVOKE SELECT ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.listing_images FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_ratings FROM PUBLIC, anon;
REVOKE SELECT ON TABLE public.seller_rating_summaries FROM PUBLIC, anon;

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

## 4. الصلاحيات والسياسات قبل وبعد التنفيذ (`pg_policies` + `role_table_grants` + `reloptions`)

| الكيان | قبل التنفيذ (`SELECT`) | بعد التنفيذ (`SELECT`) | سياسات `INSERT`/`UPDATE`/`DELETE` |
| --- | --- | --- | --- |
| `public.profiles` | `anon` + `authenticated` (`GRANT SELECT` + سياسة `TO anon, authenticated`) | **`authenticated` فقط** (تم سحب `SELECT` من `PUBLIC, anon`) | لم تتغير (`authenticated` فقط) |
| `public.listing_images` | `anon` + `authenticated` (`GRANT SELECT` + سياسة `TO anon, authenticated`) | **`authenticated` فقط** (تم سحب `SELECT` من `PUBLIC, anon`) | لم تتغير (`authenticated` فقط) |
| `public.seller_ratings` | `anon` + `authenticated` (`GRANT SELECT` + سياسة `TO anon, authenticated`) | **`authenticated` فقط** (تم سحب `SELECT` من `PUBLIC, anon`) | لم تتغير (`authenticated` فقط) |
| `public.seller_rating_summaries` (View) | `anon` + `authenticated` (`security_invoker=true`) | **`authenticated` فقط** (`reloptions = ["security_invoker=true"]` دون تغيير تعريف الـ View) | غير منطبق (View قراءة فقط) |

---

## 5. نتائج الاختبارات الفعلية

### 5.1 اختبارات `anon` (بالمفتاح العام دون JWT عبر PostgREST الحي + PostgreSQL)
| الكيان | HTTP Status (PostgREST) | رمز ورسالة الخطأ الفعلية | النتيجة |
| --- | --- | --- | --- |
| `public.profiles` | **`401`** | `42501: permission denied for table profiles` | ✅ PASSED (رفض صلاحية فعلي) |
| `public.listing_images` | **`401`** | `42501: permission denied for table listing_images` | ✅ PASSED (رفض صلاحية فعلي) |
| `public.seller_ratings` | **`401`** | `42501: permission denied for table seller_ratings` | ✅ PASSED (رفض صلاحية فعلي) |
| `public.seller_rating_summaries` | **`401`** | `42501: permission denied for view seller_rating_summaries` | ✅ PASSED (رفض صلاحية فعلي) |

### 5.2 اختبارات `authenticated` والحظر المتبادل (حسابان معزولان مؤقتان `A` و`B` مع تنظيف كامل)
| الاختبار | النتيجة | التفاصيل |
| --- | --- | --- |
| قراءة الملف الشخصي للذات وللمستخدم الآخر (حساب `authenticated`) | ✅ PASSED | نجحت القراءة (`2 rows` للحسابين `A` و`B`). |
| محاولة `B` تعديل ملف `A` الشخصي | ✅ PASSED | مرفوضة عبر RLS (`0 rows` متأثرة). |
| البحث عن الإعلانات النشطة مع ربط `listing_images` | ✅ PASSED | نجح الاستعلام وأعاد الإعلان النشط مع صورته (`1 row`). |
| رؤية صور الإعلان النشط للمستخدم المسموح له | ✅ PASSED | الحساب `B` قرأ صورة إعلان `A` النشط (`1 row`). |
| إخفاء صور الإعلان المتوقف (`paused`) عن غير المالك | ✅ PASSED | الحساب `A` قرأ صورتَي إعلانَيه (`active` و`paused` = `2 rows`)، بينما رأى `B` `0 rows` من صورة الإعلان المتوقف. |
| **الحظر المتبادل (`user_blocks`) على `listing_images`** | ✅ PASSED | بعد حظر `A` لـ `B`، رأى كل من `A` و`B` `0 rows` من صور إعلانات الطرف الآخر النشطة. |
| قراءة `seller_ratings` و`seller_rating_summaries` بعد عملية مكتملة | ✅ PASSED | أعاد العرض `average_rating = 5.0` و`ratings_count = 1`. |
| **تنظيف بيانات الاختبار** | ✅ PASSED | تم حذف جميع السجلات والحسابات المؤقتة `A` و`B` دون المساس بأي حساب حقيقي. |

### 5.3 اختبار روابط صور Storage العامة
- إرسال طلب `HEAD` إلى رابط صورة منشورة في Bucket `listing-images` (`/storage/v1/object/public/listing-images/...`) أعاد **`HTTP 200` (`content-type: image/jpeg`)** ✅، مما يؤكد استمرار عمل عرض الصور في التطبيق دون أي تأثير.

---

## 6. نتائج الفحوصات الثابتة وSecurity Advisor
| الفحص | النتيجة |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | ✅ PASSED (`EXIT_CODE = 0`) |
| `npm run lint` (`expo lint`) | ✅ PASSED (`EXIT_CODE = 0`) |
| `npx expo-doctor` | ✅ PASSED (`20/20 checks passed`) |
| `pg_policies` + `role_table_grants` + `security_invoker` | ✅ VERIFIED (جميعها مطابقة للمطلوب) |
| Supabase Security Advisor (`get_advisors`) | ✅ CLEAN (صفر تحذيرات جديدة) |

---

## 7. التحذيرات المتبقية والقيود (خارج نطاق QA-01)
1. **التحذيرات المؤجلة مسبقًا في Security Advisor (لم تُمسّ):**
   - `public.rls_auto_enable()` (`0028` و`0029`).
   - `auth_leaked_password_protection` (معطّل في لوحة Supabase Auth).
2. **ملاحظات Audit الأخرى (لم تُنفَّذ التزامًا بالنطاق):** لم يُبدأ في `QA-02` (سياسات Storage listing) أو أي تحسينات إضافية، كما لم يُجرَ اختبار تفاعلي على جهاز Android/iOS فعلي في هذه الخطوة.

---

## 8. تأكيد حدود النطاق
- تم تطبيق Migration جديدة واحدة فقط (`20261225134200_restrict_public_read_tables_to_authenticated.sql`) دون تعديل أي Migration قديمة.
- لم تُعدَّل أي سياسات `INSERT`/`UPDATE`/`DELETE`، أو دوال أو Triggers، أو `public.rls_auto_enable()`، أو `ensure_rls`، أو Storage، أو كود التطبيق.
- لم يُنفَّذ `git commit` أو `git push`.
