# RLS / الأمان — الحالة والخطوة الجاية (1 يناير 2027)

## اللي اتعمل واتأكد

1. **المفتاح العام اتجدد.** المفتاح القديم `sb_publishable_piKvLLl…` بقى مرفوض من Supabase (401 Invalid API key على كل المسارات: `/rest/v1/*` و`/auth/v1/health` و`/auth/v1/token`). اتعمل مفتاح جديد `app_2027` = `sb_publishable_F9SR8ccgR2Nh0UKBw2JlYQ_30yjii67` واتحط في `src/lib/sync.ts` (DEFAULT_CLOUD.key) واتنشر في البيلد `6f50928a`.
   - دليل بعد النشر: `POST /auth/v1/token` بحساب حقيقي → 200 + access_token؛ `GET /auth/v1/health` → 200.
2. **`anon_read_published_business` اتشالت** من `public.sync_rows`. كانت بتسمح للـanon بقراءة صفوف `businesses` لأي نشاط لأن الشرط `coalesce(payload->site->>'published', true)`.
3. **`site_is_published(text)` اتصلحت**: بقت تشترط `published = true` صريح في الـpayload **أو** صف `public_sites.published = true` (قبل كده كان الافتراضي «منشور»).
   - قبل: أي حساب من الـ23 بيتقرأ بدون توكن. بعد: 161 صف / 14 حساب، كلهم منشورين فعلاً؛ MK-9018 → `200 []`.
4. **العزل بين الحسابات متأكد:** بتوكن MK-9015، `sync_rows?cloud_key=eq.MK-1001&entity=eq.sales` → `[]`، و`cloud_key=eq.MK-9015&entity=eq.sales` → صفوفه.
5. **`public_sites`** سياسة القراءة `using (published)` — منشور بس ✓. **`online_orders` / `online_bookings`**: INSERT للـanon، ومفيش SELECT للـanon ✓.
6. **view جديد `public.public_business_card`** موجود (cloud_key · name · slug · logo · phone · published) — لسه **مش مستخدم في الكود**.

## اللي لسه ناقص (الخطوة الجاية)

الحسابات المنشورة لسه `payload` الكامل بتاعها (فيه email/تليفون) بيتقرأ من غير تسجيل دخول، لأن الجدول بيرجّع الصف كله.

**الخطة:**
1. وسّع الـview (أو اعمل واحد جديد) يرجّع نفس شكل `sync_rows` للـbusinesses بس من غير الحقول الحساسة:
   ```sql
   create or replace view public.public_business_card as
   select cloud_key, entity, row_id, deleted,
          (payload - 'email' - 'ownerEmail' - 'contactEmail') as payload
   from public.sync_rows
   where entity = 'businesses' and deleted = false;
   grant select on public.public_business_card to anon, authenticated;
   ```
2. في `src/lib/public-site.ts`: افصل طلب الـbusiness عن `entity=in.(products,categories,branches)` — الـbusiness ييجي من الـview، والباقي من `sync_rows`. المواضع: سطر ~18 (`fetchUsedAccountNumbers`)، ~53 و~63 (`fetchPublicSite`)، ~58 (بحث بالـslug)، ~182 (`sitePublished`).
3. **بعد** ما البيلد ينشر: اشيل `'businesses'` من `sync_rows_public_read`.
4. **التحقق:** `GET /rest/v1/sync_rows?select=cloud_key` بدون توكن → لازم صفر صفوف businesses؛ صفحة `/site/<slug>` لازم تفتح عادي (المنيو والأصناف والفروع شغالة).

## مشاكل معروفة تانية في نفس الملف

- **الخروج مش بيلغي الجلسة**: `mkp-cloud-session` بيفضل فيه access_token + refresh_token بعد الخروج. المطلوب: `POST /auth/v1/logout` (revoke) + مسح `mkp.session` و`mkp-cloud-session`.
- **مفيش rate limit على السيرفر**: القفل الحالي في الواجهة بس (25 محاولة فاشلة ما رجّعتش 429). Supabase Auth فيه إعدادات rate limit في الداشبورد — لازم تتظبط.
- **مفيش security headers**: GitHub Pages مش بيدعم هيدرز. البديل: Cloudflare (Worker/Pages) قدام الموقع، أو meta tag للـCSP كحل جزئي.
- **فلاش الثيم**: لازم سكريبت inline في `<head>` يحط الـclass على `<html>` قبل تحميل الـCSS.
