# King POS — Backlog ما بعد بريف 29 ديسمبر 2026

المصدر: بريف مينا (رسالة صوتية 9 دقايق) + أسئلة المتابعة. الترتيب = أولوية أثر تجاري.
المرجع الكامل للتقرير: Google Doc «Mina King POS — تقرير الإمكانيات والخطة».

## المرحلة 0 — القياس (قبل أي تنفيذ)
- [ ] مصفوفة منافسين كاملة: Foodics, Odoo POS, Marn, Solo POS, Square for Restaurants, Loyverse (كل فيتشر × كل نظام: موجود عندنا / ناقص / أحسن من عندهم).
- [ ] يوزر تست 20 جولة (مالك/عميل/سيرفس) على كل تاب مع تقرير ملاحظات مرتب + إصلاح + إعادة.

## المرحلة 1 — أساس البيع
- [ ] CRM: حتى 8 أرقام تليفون، رقم قومي، تاريخ ميلاد + السن، عنوان ومنطقة، إيميل، شركة وعنوان للموردين.
- [ ] إعداد لكل حقل: إلزامي/اختياري (من الإعدادات).
- [ ] تقرير توزيع العملاء جغرافيًا (عدد العملاء لكل منطقة).
- [ ] تصدير XLSX بقوالب منفصلة: عملاء، موردين، منيو، مخزون، فواتير، حركات.
- [ ] طاولات: قسم ← طاولة ← مقاعد (اسم/رقم لكل طاولة، عدد مقاعد، اسم اختياري لكل مقعد) وربط الطلب بالمقعد.

## المرحلة 2 — تشغيل موسّع
- [ ] شرائح زمنية 15/30 دقيقة للتذاكر والجلسات.
- [ ] إشعارات الكاشير: بدء الوقت، قبل 5 دقايق، قبل دقيقتين (تجديد أو مغادرة).
- [ ] نداء أوردر («أوردرك جاهز») + تتبع حالة التوصيل للعميل.
- [ ] كاشير متقدم: باركود بالكاميرا، تقسيم فاتورة، دفع مختلط تفصيلي، شاشة عميل ثانية، اختصارات كيبورد.

## المرحلة 3 — مخزون صناعي
- [ ] استيراد مواد المخزون من ملف.
- [ ] إنتاج فعلي: حركة إنتاج تخصم المكونات وتضيف الناتج.
- [ ] تحويل بين فروع حقيقي (مصدر → هدف بحركتين).
- [ ] جرد شامل بدفعة واحدة مع تقرير فروق.
- [ ] صلاحية/دفعات (batch/expiry).
- [ ] متوسط تكلفة مرجح.
- [ ] حد أدنى للمخزون لكل فرع.
- [ ] تاب إنتاج: نسبة هدر، قيمة هدر، قيمة إنتاج، وحدات (جرام/ملي/قطعة)، وحدات تخزين اختيارية، باتش وحساب تلقائي.
- [ ] أمر شراء: تعديل لحد التأكيد، وقفل بعد التأكيد + مرتجع مشتريات.

## المرحلة 4 — محاسبة وموارد بشرية
- [ ] King Accounting: دليل حسابات، قيود، ذمم، خزائن/بنوك، تسوية، إقفال فترة، استيراد وتصدير وتعديل.
- [ ] HR: إضافة/حذف موظف، مرتب، إيراد ودخل، مواعيد، حضور وانصراف، سلف، تأمينات (هل النشاط بيأمّن).

## المرحلة 5 — تلميع وتوسع
- [ ] تقارير أعمق + قوالب طباعة + مراجعة أداء + مراجعة لغات + تجهيز نسخة تسليم للعملاء.

## قرارات مفتوحة (محتاجة مينا)
1. المحاسبة: تقييد مزدوج كامل ولا محاسبة تشغيلية مبسطة؟
2. التأمينات: قواعد مصر ولا حقل تسجيل بس؟
3. الباتش: وحدات مخصصة ولا قائمة ثابتة؟
4. التصدير: XLSX حقيقي ولا CSV مؤقتًا؟
5. الأولوية: المرحلة 1 قبل 3 ولا العكس؟

## قرارات مينا (مسجلة)
- **2026-12-29:** المحاسبة = تقييد مزدوج كامل (قيود، دفتر يومية، أستاذ، ميزان مراجعة، ميزانية عمومية، قائمة دخل، ضريبة، مراكز تكلفة). «كامل وكامل زيادة عن اللزوم» — ممنوع تبسيط المحاسبة.
- **2026-12-29:** التأمينات = حقول لكل موظف (مبلغ الاستقطاع الشهري + قيمة التأمين) يدخلها صاحب النشاط حسب نظام الدولة، مفيش نسبة ثابتة من عندنا.
- **2026-12-29:** الباتش والصلاحية اختياريين. الصلاحيات قابلة للتفويض: المالك يقدر يدي مستخدم صلاحية تحديد صلاحيات مستخدمين تانيين.
- **2026-12-29:** التصدير = XLSX + CSV + PDF + TXT كلهم.
- **2026-12-29:** الأولوية: المرحلة 1 (CRM كامل + التصدير + الكاشير) الأول، بعدها المحاسبة والموارد البشرية والإنتاج.
- **2026-12-29 (نهائي):** التأمينات حقول مرنة لكل موظف (نسبة أو مبلغ ثابت يحددها المالك/HR). الباتش والصلاحية اختياريين. التصدير: XLSX+CSV+PDF+TXT. CRM والتصدير والكاشير بالتوازي. **B2B في المحاسبة (شركة/مورد) مقابل B2C في الكاشير (شخص)** — لازم يظهر في تصميم CRM والفاتورة والتقارير. المصفوفة: نكمّل الـ34 بند الناقص ونتجاوز المنافسين، ونوسّع المقارنة بأنظمة تانية.

## إضافات بريف 2026-12-29 (فويس 7 دقايق) — لا تبدأ قبل إنهاء المرحلة الحالية
- [ ] موقع أونلاين كامل جوه King POS (صفحات، بانرات، لوجو، تعديل من الداشبورد، منيو QR جوه نفس القسم) — زي Foodics Online.
- [ ] تنقّل بنظام نقاط (Point of Sale / Accounting / Online & Website وجواه QR) زي قائمة Foodics.
- [ ] إعدادات في كل مكان: رفع لوجو وصور؛ صورة المنتج تظهر على الأونلاين فورًا بدون خطوة زيادة.
- [ ] مصادر الصور: رفع من الجهاز، لينك، رفع من الدرايف، أو لوجو + زر «إنشاء» يولّد صورة بالـAI (Gemini المجاني) — الـLLM ينشئ وإحنا نمانج.
- [ ] صلاحية الإنشاء: إنشاء الحسابات والمستخدمين من مالك المنصة فقط حاليًا.
- [ ] عميل حقيقي كبير هيستخدم أكونت مجاني تجربة (كاشير + محاسبي + مخزون) — النظام لازم يستحمل استخدام حقيقي.
- [ ] آخر حاجة خالص: Linktree «King POS Education» بفيديو يشرح كل نقطة في الداشبورد.
- [ ] إيقاع الشغل: شهر تطوير مكثف بنفس الدورة (ديمو منافس → نقاط → بناء → يوزر تست).

## C3 — server-verified auth, permissions, PIN, idle lock (plan, 2026-12-29)
Status: slice 1 shipped (password policy in UI). Server side prepared as SQL, not applied yet.
1. Run `supabase/roles.sql` in Supabase SQL Editor (needs owner approval? it is our own free project, no Mina email change).
2. App: `signInWithPassword` for staff accounts; keep the local demo account for `/demo` only.
3. On every cloud write, the JWT + RLS decides; remove any client-side permission gate that is the *only* gate.
4. Idle lock: 5 min default (settings), re-enter PIN → `verify_staff_pin` RPC.
5. Manager PIN for void/refund/discount override → same RPC with role check.
6. Screenshot for parent: staff form (done) + permissions matrix + PIN setup + locked screen.

## TODO (small, server): platform_identity on Supabase
Platform identity (name/logo/colour/default theme) currently lives in the app's local data, so the owner-only route is enforced in the UI/layout only.
Next session that touches Supabase: add `platform_identity` table (single row), RLS so only the platform owner user id can insert/update, keep read open to authenticated users so every device can load the branding.

## Public online site — what's shipped and what's next (2026-12-30)
Shipped (live): `/site?b=<slug>` public page (menu by category, cart, delivery/pickup, checkout form) and the
`/online` control panel (publish toggle, headline, hero image, about, delivery/pickup, delivery fee, minimum order,
today's hours, online orders list).
Gap: the page reads the business data from the device's own storage, so a real customer's phone shows
«الموقع مش متاح». It needs the cloud read path in `supabase/public_site.sql` (published flag + anonymous read of
products/categories/businesses for published accounts + a write-only `online_orders` table). Apply that SQL, then
switch the page to fetch from Supabase and post orders into `online_orders`.

## أعلى أولوية — البيانات على السيرفر كأصل (بلاغ المراجع)

**العَرَض**: متصفح نضيف + نفس الحساب = نشاط فاضي (0 أصناف، 0 فواتير)، ورسالة «اكتب كود الربط». وفي /admin عدّاد الحذف بيقول 0 أصناف/0 فواتير للسحابة مع إن المتصفح فيه بيانات.

**السبب المؤكد**: العضوية في `sync_members` بتتاخد من `join_cloud(p_key, p_code)`، والنسخة المنشورة على السيرفر لسه بتطلب كود ربط لأي جهاز جديد. النسخة الجديدة في `supabase/sync.sql` بتسمح لصاحب نفس الإيميل بالدخول من غير كود (بترجع `owner-joined`) — **محتاجة تتشغّل في Supabase SQL Editor** (مش ممكن من الـanon key).

**خطوات الإصلاح الكامل بعد تشغيل الـSQL:**
1. تجربة قبول: حساب `@example.com` → أصناف + فاتورة → خروج → متصفح نضيف → دخول → لازم تظهر البيانات من غير أي كود (ثم حذف الحساب).
2. شاشة «ربط الجهاز» تبقى **رقم الحساب** (MK-1002) مش كود: `join_cloud(key,'')` + `importCloudAccount(key)` — والكود يفضل بس لدعوة موظف على نشاط غيره.
3. دخول تلقائي: بعد تسجيل الدخول، لو مفيش بيانات محلية → `myCloudKeys()` → استيراد أول مفتاح تلقائيًا.
4. رفع تلقائي مضمون: أي حفظ يحاول الرفع، ولو فشل بانر ثابت «البيانات على الجهاز بس» + إعادة محاولة تلقائية كل دقيقة (بدون ما يمنع البيع).
5. اختبار قبول للسحابة: بعد الرفع، `fetchAllRows(key)` لازم ترجع نفس عدد الصفوف المحلي.
