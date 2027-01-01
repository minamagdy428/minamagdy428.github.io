# SEC6 — فصل بيانات اعتماد الموظفين عن مستند المزامنة

## المشكلة
`users.passwordHash` (bcrypt) بيتزامن مع `sync_rows`، فبيظهر في:
- مستند السحابة (`mkp-sync-remote`) جوه كائن المستخدم،
- أي سطر تعارض في `auditLog` (قبل `safeValue`),
- وأي حد يشوف `sync_rows` (بصلاحية /audit أو من الداتابيز).

وكمان: الجهاز بيشيل الهاش محليًا (`passwordHash: undefined`) والسحابة شايلاه → `firstDiff` بيلاقي اختلاف في صف `users` **كل دورة** → تعارض + ختم `updatedAt` → حلقة.

## الحل
1. **جدول مستقل** `staff_credentials(cloud_key text, user_id text, hash text, updated_at timestamptz, primary key (cloud_key, user_id))`
   - RLS: **مفيش** أي policy لـanon/authenticated (لا قراءة ولا كتابة).
   - الوصول من الدوال بس (security definer).
2. **دوال:**
   - `set_staff_password(p_cloud_key, p_user_id, p_hash)` — المالك/المدير بس (تتحقق من `auth.uid()` وعضويته على `cloud_key`)، upsert.
   - `verify_staff_password(p_cloud_key, p_email, p_password)` — ترجّع `{ok, user_id, error}`؛ بتقرا الهاش من `staff_credentials` وتقارن bcrypt.
   - `clear_staff_password(p_cloud_key, p_user_id)` — لما الحساب يتمسح/يتوقف.
3. **العميل:**
   - `syncableRow` يشيل `passwordHash` و`pinHash` من الـpayload (بيتحولوا لـundefined).
   - أي إعادة تعيين باسورد: `hashPassword` محليًا للاستخدام الأوفلاين + `set_staff_password` على السحابة + **تأكيد الرد** قبل ما تقول «بلّغه للموظف».
   - `restoreStaffFromServer` يبقى بينادي `verify_staff_password` بدل `staff_restore` (أو `staff_restore` نفسها تتحول تستخدم الجدول الجديد من غير ما ترجّع الهاش).
4. **Migration:**
   - انقل الهاشات الموجودة من `sync_rows` (entity `users`, `payload->>'passwordHash'`) إلى `staff_credentials`،
   - بعدها اشيل الحقل من كل payloads المستخدمين (`payload - 'passwordHash' - 'pinHash'`),
   - ونضّف `auditLog` من أي `$2b$`/`$2a$` (العميل بيعمل ده كمان عند أول فتح).
5. **الإثبات:** `select count(*) from sync_rows where payload::text ~ '\$2b\$'` = **0** · دخول موظف من جهاز نضيف شغال · 5 دورات دخول = صفر تعارضات و`updatedAt` متطابق.

## ملاحظة bcrypt وpgcrypto
`pgcrypto.crypt()` بيقبل `$2a$`. لو الهاشات `$2b$` والمقارنة السحابية مش مضمونة، البديل: التحقق يتم في **edge function** (Deno) بـ`bcrypt` — نفس التصميم، الهاش عمره ما ينزل للعميل.
