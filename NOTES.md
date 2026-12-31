# Mina King POS — حالة البناء (محدث)

## خلص
- المرحلة صفر (تقرير PDF) + حساب GitHub (minamagdy428) + PR دومين: https://github.com/is-a-dev/register/pull/68226 (Open، بانتظار المراجعة).
- Next.js 15 + TS 5.9 + Tailwind 3، عربي RTL، خط Cairo محلي، أيقونات PNG مولدة.
- الصفحات (19 route، `next build` ناجح):
  / (لوجن) · /dashboard · /pos · /orders · /tables · /appointments · /memberships · /sessions · /products · /inventory · /customers · /marketing · /reports · /staff · /settings · /qr · /menu/[slug] (منيو عام) · /book/[slug] (حجز عام)
- المحرك: `src/lib/booking.ts` (مجموع مدد الخدمات + كراسي الفرع + مواعيد العمل + منع تعارض الكرسي/الموظف).
- المتجر: `src/state/store.tsx` (IDB + outbox + بيع/استرجاع/إلغاء/ورديات/مخزون/اشتراكات/جلسات/تنبيهات).
- PWA: manifest + sw.js (app shell + offline fallback) + PWARegister.
- Supabase: `supabase/schema.sql` (جداول + is_member/has_perm/can_manage + RLS كامل).
- E2E: `tests/e2e.mjs` — 6 خطوات PASS (لوجن، كاشير، إضافة صنف، دفع نقدي، إيصال، تنقل كل الصفحات).

## الجاي (دورات التست)
1. تست المسارات الجديدة: /qr, /menu/[slug], /book/[slug], /tables, /appointments, /memberships, /sessions, /marketing, /staff, /settings.
2. سيناريوهات: حجز متعدد الخدمات وتعارض، حصة الوجبة اليومية، جلسة وقت وتحصيل، استرجاع، وردية، أوفلاين (context.setOffline) ومزامنة.
3. إصلاحات بصرية/وظيفية من الملاحظات، وتكرار الدورة 20+ مرة.
4. Vercel deploy (بعد موافقة main) + ربط الدومين عند قبول PR.

## أوامر
- dev: `npx next dev -p 5200` · build: `npx next build`
- test: `(npx next dev -p 5200 > /tmp/dev.log 2>&1 &) ; sleep 20; node tests/e2e.mjs; pkill -f "next dev"`
- ملاحظة: عمليات الخلفية بتتقفل بعد كل أمر → شغّل السيرفر والتست في نفس الأمر.

## دورات التست — 2026-12-28
### الدورة 1 (2026-12-28 04:20) — تغطية المسارات
- سكربت `tests/cycle1.mjs`: لوجن + 15 مسار داخلي + 3 صفحات عامة.
- النتيجة: **18/18 PASS** بدون أي pageerror أو console error. ملاحظة: `/pos` كان بدون h1 → اتصلح (h1 «الكاشير» + اسم الفرع).
- ملاحظة تشغيل: static export مش بيتقدم بـ`python -m http.server` العادي (مسارات بدون .html) → استخدمنا سيرفر صغير بيجرب `path + .html` (`/tmp/serve.py`، بورت 5301). dev server بطيء في أول كومبايل (16–33 ثانية).

### الدورة 2 (2026-12-28 04:24) — سيناريوهات
- `tests/cycle2.mjs`: حجز موعد (قص شعر 45د) على 10:00 يوم بكرة → **اتعمل**، وبعد كده نفس الخدمة/الموظف: الموعد 10:00 **اختفى** من المتاح (50 → 47 سلوت) = منع تعارض الكرسي/الموظف شغال.
- عيب في بيانات السيد: مفيش أعضاء/أجهزة/أوردرات غير في بيزنس واحد → ضفنا بيزنس **«بلايستيشن كينج»** (نوع internet) بفرع + 4 أجهزة (PS5 60/س، PS4 40/س، بلياردو 50/س) + 3 أصناف (شاي/بيبسي/شيبسي/ساعة إضافية) عشان موديول الجلسات يبقى قابل للتجربة.
- الجلسة بالوقت: بدء → إنهاء وتحصيل → فاتورة #1001 بمبلغ محسوب من سعر الساعة (1.00 ج.م لدقيقة على جهاز 60/س = تحاسب بالدقيقة). PASS.
- استرجاع فاتورة من `/orders` → «تم استرجاع فاتورة #…» + الحالة «مرتجعة». PASS.
- بيع أوفلاين (context.setOffline) → فاتورة اتعملت واتسجلت في الطابور. PASS.

### الدورة 3 (2026-12-28 04:28) — وردية + حصة + مزامنة
- **كان ناقص فعليًا:** `openShift/closeShift` موجودين في المتجر بس مفيش أي واجهة بتستخدمهم. اتضاف شريط وردية في `/pos`: فتح وردية بنقدية بداية، عرض مبيعات الوردية والمتوقع في الدرج، ومودال تقفيل بالنقدية المعدودة + رسالة فرق/مطابق.
- النتيجة: فتح 500 → بيع كاش → المتوقع 574.10 → تقفيل 574.10 → «الصندوق مطابق» ورجع «مفيش وردية مفتوحة». PASS
- حصة الاشتراك اليومية: العضو شريف عادل (باقة سنوية، حصة 1/يوم) → حضور أول 1/1، حضور تاني اترفض: «استهلك حصة اليوم (وجبة واحدة يوميًا)». PASS
- أوفلاين: بيعة أوفلاين → شارة «في الانتظار» ظهرت → رجع أونلاين → الطابور اتفضّى. PASS

### فاضل في الدورات الجاية
- صلاحيات كل دور (كاشير/مدير) + عزل البيانات بين بيزنسين (تست F لم تتنفذ بعد).
- حجز برة مواعيد الفرع (branch closed day)، تجميد/تجديد اشتراك من الواجهة، void فاتورة، QR منيو أوردر → طلب في الكاشير، /book عام → موعد، تقارير CSV.

### الدورة 4 (2026-12-28 04:33) — عزل + صلاحيات + void + حجز عام
- عزل البيانات: مطعم البركة 17 صنف، عصائر مانجو 6 أصناف، مفيش تسريب أصناف بين البيزنسين. PASS
- بيزنس البلايستيشن: 4 أجهزة ظاهرة في /sessions. PASS
- إلغاء فاتورة (void): «تم إلغاء فاتورة #1105» + الحالة ملغاة. PASS
- **عيب حقيقي اتصلح:** الصلاحيات كانت مخفية في القائمة بس مش مفروضة على المسارات — الكاشير كان يفتح /settings و/reports و/staff بالرابط المباشر. اتضاف حارس صلاحيات في `(app)/layout.tsx` (خريطة مسار → صلاحية + شاشة «مش مسموح بالدخول»). بعد الإصلاح: الكاشير بيشوف الرسالة على الثلاث صفحات. PASS
- الحجز العام (/book/salon-king): الفلو بيكمل ويطلع «تم الحجز»، لكن **التحقق من ظهوره في أجندة الصالون لسه مفتوح** — بعد الرجوع للتطبيق البيزنس بيفضل اللي كان مختار (المطعم) والأجندة بتاعة المطعم 0 كرسي، فالتست محتاج يبدّل للصالون الأول. (ملاحظة معمارية: الحجز العام محلي على نفس البراوزر — الحجز من جهاز تاني محتاج Supabase.)

### الدورة 5 (2026-12-28 04:37) — حجز عام + اشتراكات
- حجز من الصفحة العامة `/book/salon-king` (خدمة + موظف + 10:00) → «تم الحجز» → **ظهر في أجندة الصالون** بنفس اليوم. PASS (كان فشل تست سابق بسبب سيلكتور الحقول: حقل التاريخ كان بيتعبّى مكان الاسم.)
- تجميد عضوية → الحضور اترفض «العضوية موقوفة» والحالة بقت موقوف. PASS
- تجديد عضوية → تاريخ الانتهاء 2 يناير 2027 → 2 فبراير 2027. PASS

### الدورة 6 (2026-12-28 04:38) — منيو QR + تصدير
- منيو QR: إضافة صنف → السلة → «إرسال للكاشير» → ظهر في POS كطلب معلّق (شارة المعلّقة = 1). PASS
- تصدير CSV من التقارير: نزّل `sales-2026-12-28.csv` (1171 بايت). PASS

### ملاحظات تراكمية (تست-هيرنس، مش أعطال تطبيق)
- حقول الصفحات العامة: `input.input` بيشمل حقل التاريخ؛ استخدم `input.input:not([type=date])`.
- زر الإضافة في منيو QR نصه «إضافة — السعر»، وفتح السلة من زر الهيدر `header button.relative`.
- بعد الرجوع من صفحة عامة للتطبيق، البيزنس بيفضل آخر واحد مختار — لازم switchBusiness قبل فحص بيانات بيزنس تاني.

### الدورة 7 (2026-12-28 04:41) — مخزون/تسويق/موبايل
- أمر شراء: إنشاء PO من المخزون (صنف + كمية) → «أمر شراء» اتسجل. PASS
- كوبون خصم جديد TEST25 من تبويب الكوبونات → ظهر في الجدول. PASS
- **عيب حقيقي اتصلح:** على الموبايل (390px) كان فيه سكرول أفقي 27px في كل الصفحات — سببه درج القائمة الجانبية `aside` المتروك خارج الشاشة بـtranslate. اتصلح بـ`overflow-x-hidden` على الحاوية الجذرية. بعد الإصلاح: 0px overflow على /dashboard و/pos و/memberships و/reports.

### الدورة 8 (2026-12-28 04:43) — منيو وحجز على الموبايل
- منيو QR على 390px: مفيش سكرول أفقي، إضافة صنف والسلة و«إرسال للكاشير» ظاهرين وشغالين. PASS
- صفحة الحجز على 390px: مفيش سكرول أفقي، 34 سلوت متاح للخدمة/الموظف المختارين. PASS

## تحسينات بعد ملاحظات مينا (2026-12-28 07:05)
- بيانات دخول قوية: owner minafoodics@gmail.com / manager@minakingpos.app / cashier@minakingpos.app (في الخزنة).
- بيانات ديمو كثيفة: 45 يوم مبيعات لكل الـ6 أنشطة (~540 فاتورة)، 37 صنف للمطعم + عصائر، 60+ عميل، ورديات 14 يوم.
- الطلبات: صفحات 20/صفحة + عدّاد «x–y من N». أيقونات أصناف في الكاشير/المنتجات/المنيو.
- الداشبورد: جراف مبيعات آخر ٧ أيام + أفضل الأصناف.
- ملاحظة بناء: next build بيمسح out/ فبيروح معاه .git → git init + push --force كل مرة.

## طبقة المنصة + الثيمات + مجموعات الصلاحيات (2026-12-28 07:35)
- **لوحة المنصة `/admin`** (لمالك المنصة فقط، ومش ظاهرة ولا متاحة لأي دور تاني): نظرة عامة (إحصائيات المنصة + أنشط الحسابات + آخر النشاط)، الحسابات (إنشاء حساب برقم يدوي MK-xxxx + مالك البيزنس + إيقاف/فتح/دخول)، المستخدمين (كل المستخدمين + تعديل + تغيير دور/صلاحيات/حسابات/فروع + باسورد جديد + تعطيل/تفعيل)، الفيتشرز والباقات (تفعيل/تعطيل أي موديول لكل بيزنس + تطبيق باقة)، إعدادات المنصة (عملة/ضريبة/باقات/قوالب)، سجل النشاط.
- **حذف إنشاء الأنشطة من الإعدادات** — بقى حصري من لوحة المنصة، ومفيش توليد تلقائي لرقم الحساب (تحقق من التكرار + صيغة MK-).
- **مالك المنصة مش بيظهر** في قائمة مستخدمي أي بيزنس (كان بيظهر قبل كده).
- **الثيمات**: فاتح/غامق/تلقائي + 6 ألوان أساسية، متطبقة عبر CSS variables على كل الواجهة (أزرار/هيدر/جرافات)، ومحفوظة لكل مستخدم.
- **مجموعات الصلاحيات**: 8 مجموعات جاهزة (مالك/مدير/مشرف/محاسب/كاشير/ويتر/أمين مخزن/مسؤول تسويق) + إنشاء/تعديل/حذف مجموعات مخصصة، واختيار مجموعة للمستخدم مع استثناءات فردية.
- **العملاء**: بطاقات إحصائية (إجمالي/VIP/مشتريات/أعياد ميلاد) + تبويبات (VIP، عليهم رصيد، بعيد ميلاد، زيارات قليلة) + ترتيب.
- ملاحظة: عند تعديل صفحة كبيرة بـpython لازم أتأكد إن كل الاستبدالات نجحت، لأن استبدال واحد فاشل بيسيب متغيرات ناقصة (حصل مع customers).

## Cycle 9 — 2026-12-28 (activity types, colors, profile, i18n, licence limits)
- Activity types: 59 types in 7 groups (BUSINESS_TYPE_GROUPS in src/lib/types.ts), searchable + group-filtered picker in admin create modal; business-side type is read-only ("مقفول").
- Theme: 17 accent presets (dark ramp bright / light ramp deep) + custom HEX with auto ramp (src/lib/color.ts accentRamp); `.btn-gold` and `.on-accent` follow `--accent-ink`. Per-user persistence verified after reload.
- Admin nav link pinned at top of sidebar with gold highlight + "أدمن" badge (owner only).
- Subscriptions verified live (column, modal, filter, login gate).
- Profile page /profile: avatar upload (900KB cap), name/email/phone, role/business/branch/permissions, password change with validation, logout; header avatar links to it. Admin users tab: explicit "تعديل البيانات" + "إعادة تعيين الباسورد" (modal with generate).
- i18n: src/i18n (16 locales, ar/en/de/fr complete for shell+login+profile, 12 skeletons). useT() hook, dir/lang applied in store effect, per-user locale, per-business enabledLocales (max 4), platform availableLocales. Login page has language select; user locale seeded from localStorage on first login.
- BUG FIX (production crash reported by Mina): profile page threw `TypeError: Cannot read properties of undefined (reading 'find')` for browsers holding data from an older build (missing rolePresets). Fix: mergeStored() merges stored data over a fresh seed + defensive guards + global error boundary (src/app/error.tsx) with reset action. Verified live on mobile.
- Also fixed: login demo buttons filled password 123456 instead of real seed passwords.
- Licence limits: Business.maxBranches/maxUsers, admin create-modal fields, accounts table shows "used/allowed" with inline edit, settings blocks adding a branch past the licence with the exact message. Verified live.
- Deploy ritual unchanged; stable snapshot of last good build at /workspace/stable-out-20261228.

## Next up (queued from parent, 2026-12-28)
1. Staff form rebuild: employee code (auto EMP-1001, editable), phone, photo upload+preview, national ID, address, hire date, branch, shift/hours, basic salary, status. Grouped sections (بيانات شخصية / وظيفية / مالية). **Validation: required = name + email + password only**; everything else optional and may be blank.
2. Staff accounting module: weekly shifts, check-in/out with late & overtime, advances with remaining balance and payroll instalment deduction, payroll (basic + allowances + overtime - deductions - advances = net) with payslip per employee, attendance & payroll report per branch per month.
3. B2B module: per-business sale channel (B2C/B2B/both), wholesale customer profile (company, commercial register, tax number, credit limit, terms cash/30/60), price lists with quantity tiers, min order, wholesale quote→invoice→partial payment, customer statement with outstanding balance.
Data model groundwork already added to src/lib/types.ts: PriceList, PriceTier, WholesaleOrder, SaleChannel, PaymentTerms, WorkShift, Attendance, Advance, PayrollLine + Customer B2B fields + Tables collections (priceLists, wholesaleOrders, workShifts, attendance, advances, payroll) seeded empty. NOTE: `Shift` was already taken by POS drawer shifts; the staff shift type is `WorkShift`.
4. i18n: translate remaining screens (pos, orders, reports, products, ...) into src/i18n/locales/*.json.

## Cycle 10 — 2026-12-28 (menu import, flags, admin override, reports range, plans, digits)
- Menu import: src/lib/menu-import.ts (CSV parse + strict validation + templateCsv), products page tab "رفع منيو" (download template, Google Sheet link, upload/paste, validate-before-import, error report with row+column, import via store.persistMany).
- Google Sheet template (owner account minafoodics@gmail.com, anyone-with-link reader):
  https://docs.google.com/spreadsheets/d/1YJReC6qN_NSRE-c7ikunVFh68GPi44EvaTsxnzeHPRc/edit
  One tab "المنيو", 31 columns, 31 demo rows. PENDING: rework into 10 separate tabs (parent's final structure) + freeze row 1 + per-sheet validation messages.
- Online ordering / menu open flags are admin-only (accounts tab); business side shows status only; public menu becomes read-only when ordering is off (no cart/add/submit) and /book shows the closed message.
- Platform owner bypasses all licence limits; persistent banner "أنت داخل كمالك المنصة على حساب MK-…" with link back to /admin.
- Business data section in settings: name, activity (locked), tax number + commercial register (required unless tax-exempt), optional address/phone/email with hint, currency locked (admin), tax rate + inclusive, slug, receipt footer, manual save with confirm.
- Reports: custom from/to range with quick chips; applies to numbers, charts and CSV filename.
- Plans: select in accounts table + create modal; applying a plan sets modules + maxBranches + maxUsers; Arabic plan names (mergeStored maps legacy English names).
- Locales: all 16 enabled platform-wide by default (platform.localesVersion = 2 migration in mergeStored); Arabic names for languages + direction labels in profile.
- Fixed: profile crash "locale is not defined" (missing destructure) — error boundary caught it in prod; latin digits in timestamps (en-GB instead of ar-EG).
- QUEUE: full i18n of all screens, brands + limits, full inventory management, table/section management, plan CRUD, per-type add buttons, RTL date inputs, multi-tab menu template.

## Cycle 11 — 2026-12-28 (costing, plans CRUD, eye toggles, mobile headers)
- Costing: src/lib/costing.ts (stockItemCost with nested produced items, recipeCost, productCost → fixed vs recipe, option/modifier cost). StockItem + RecipeLine types; seed has 11 stock items (one produced: تتبيلة) + 12 recipe lines. Products table shows cost + source; product modal has fixed/computed toggle + live recipe editor (stock item, qty, delete, running total). Verified: كفتة مشوية computed from 3 components.
- Plans: full CRUD in admin platform tab — new plan modal (name, monthly, yearly, branches, users, brands, modules), edit + delete with "used by N accounts" confirm; plan select in accounts table and create modal applies limits + modules.
- Password eye toggle component (PasswordInput) used in login, profile (3 fields), admin reset + edit + create-owner; hidden by default.
- Sidebar: حسابي moved to the top of NAV.
- Mobile 390px audit of 17 pages: no page-level overflow; fixed reports header (tabs scroll inside, CSV stays visible) and customers header wrap.
- CRITICAL LESSON: `next build` sometimes reuses a stale module cache and ships an undefined reference (hit twice: PasswordInput, then uid). Always `rm -rf .next out && npx next build` before a deploy, and re-check the page in a browser.
- QUEUE: multi-tab menu template (10 tabs), full i18n of all screens, brands + limits, full inventory CRUD, tables/sections management, per-type add buttons.

## Cycle 12 — 2026-12-28 (tables/sections, 11-tab template)
- Tables: TableSection entity (4 seeded sections), tables get sectionId + code + active. New "إدارة الطاولات" tab: sections CRUD (colour, order, guard on delete), tables CRUD (name, section, seats, QR code, branch, active), delete blocked while occupied.
- Google Sheet: NEW 11-tab template (parent's structure) with row 1 frozen on every tab and anyone-with-link reader:
  https://docs.google.com/spreadsheets/d/1oR-hBuLH-U3AaB7Ra4cI__mzLmc9UihCASG-JrKNqlE/edit
  Tabs: وصف السلاسل، تصنيفات المنتجات، الإضافات، خيارات الإضافات، ربط الإضافات بالمنتجات، مواد المخزون، مكونات المنتجات، مكونات خيارات الإضافات، المجموعات، المجموعات الفرعية، مثال.
  The app links both templates; the importer still reads the single-flat-sheet CSV. NEXT: multi-file importer that classifies each CSV by header and imports per sheet.

## Cycle 13 — 2026-12-28 (brands)
- Brand entity (name, logo data URL, primary/secondary colour, receipt footer, active). Seeded 2 brands for baraka; each branch linked to a brand. Business.maxBrands licence; plans carry maxBrands.
- Settings → تبويب «البراندات»: brand cards with logo upload + colours + delete guard (linked branch), brand-limit counter with owner bypass, per-branch brand selector.
- Admin accounts table: "البراندات (مستخدم/مسموح)" column with inline edit; create modal brand-limit field; applying a plan sets maxBrands.
- REMAINING: receipt/POS print header should render the branch brand (logo+name+footer); public menu header should use the brand.

## Cycle 14 — 2026-12-28 (multi-sheet importer, brand receipt, date inputs)
- Receipt + public menu now render the branch brand (logo, name, primary colour, brand footer); POS passes the branch brand, menu uses the business's active brand.
- Date inputs got dir="ltr" everywhere (8 fields) so the dd/mm/yyyy placeholder no longer renders reversed in RTL.
- Multi-sheet importer: src/lib/menu-import-sheets.ts classifies each uploaded CSV by header (categories / groups / options / product-group links / stock / product recipes / collections / sub-collections / guide), validates with sheet-name + row + reason, then imports categories, groups, options, stock items, recipes and product-group links through persistMany. Verified with the 11-tab template CSVs (13 → 9 errors as the template data was corrected; remaining errors are the sample SKUs that don't exist in the demo business, which is the intended behaviour).
- Google Sheet fix: تصنيفات المنتجات tab now defines CAT-DRINK (it was referenced as a parent but missing).

## Cycle 15 — 2026-12-28 (i18n pattern, latin digits)
- Source-text i18n layer: src/i18n/phrases.ts maps Arabic UI text -> en/de/fr; useT() returns tx(text). Screens get translated by wrapping literals with tx(...).
- Dashboard + app shell (nav, admin badge, online/offline, platform banner, logout) translated ar/en/de/fr. Verified EN dashboard renders "Today's sales / Top items / Quick actions".
- Digits: all Arabic-Indic numerals in source replaced with Latin (54 across 9 files); fmtTime uses AM/PM; verified zero Arabic-Indic digits on the dashboard.
- NEXT: pos, orders, customers, products, inventory, tables, reports, staff, marketing, qr, appointments, memberships, sessions, admin, public menu/booking.

## Cycle 16 — full i18n wrap of the remaining screens
- Fixed the broken wrap in `src/app/(app)/sessions/page.tsx` (`const zone = (d) => d.zone || tx('الصالة')` had been mangled into a bogus `return (')}`); build green again.
- Rewrote `scripts/wrap-tx.py` into `scripts/i18n-wrap.py`: lookbehind `(?<![=\-])>` so arrow functions (`=>`) never get wrapped as JSX text, plus a guard that skips candidate text containing `(){}[]=;|&<>` or `return`/`const `. It also inserts the `useT` import and the `const { tx } = useT()` hook inside the named component.
- Wrapped + hooked: admin, products, inventory, settings, profile, app layout, public booking, public menu, login page, receipt (brand-aware).
- Added 338 new phrase rows (en/de/fr) to `src/i18n/phrases.ts`. Fixed a missing trailing comma on the last pre-existing row that broke the merge.
- Static check: no file calls `tx()` without a `useT()` destructure.
- Deploy: `rm -rf .next out` -> build -> push -> live check. Live (mobile 390px, owner login): /profile /dashboard /products /admin /reports /settings all ok, no overflow, no console errors.

## Cycle 17 — every screen translated, mixed text nodes, live verified
- Root-cause fix for the 4 crashes found in English mode: `Stat` in `src/components/ui.tsx` was missing its `const { tx } = useT()` hook (it renders on the dashboard and inside the app layout chunk). `ReferenceError: tx is not defined` is gone.
- Moved translation into the shared components themselves: `SectionTitle`, `Stat`, `Empty`, `Tabs`, `Field` now run `tx()` on the props they receive, so every tab strip and stat card in the app translates at once without touching each page.
- `scripts/i18n-tpl.py` converts Arabic template literals into `tx('...') + expr + ...`. Caught and fixed its one failure mode (a nested template literal in reports/page.tsx) plus two multi-line JSX text matches (error.tsx, products/page.tsx).
- Wrapped JSX text nodes that sit between `}`/`>` and `{`/`<` (the greeting, inline counters, badges).
- Phrases: +63 tab/filter/colour labels, +93 JSX fragments. 675 -> 831 keys, duplicates removed.
- Local checks (out/ served locally, owner login): all 16 app screens in English show zero Arabic except seeded data (business/staff/branch names), no overflow, no console errors.
- Deployed and verified live (minamagdy428.github.io) at mobile 390px: /profile /dashboard /products /admin /reports /settings ok, no console errors.
- Still open: `src/lib/types.ts` business-type and module labels (~90 strings) and `src/lib/color.ts` names are Arabic data constants rendered without `tx()`; German/French pass and public menu/booking pass not re-run since this deploy.

## Cycle 18 — business types, permissions, ternaries; locale gating
- `src/lib/types.ts` business-type / module / permission labels and `src/lib/color.ts` colour names are Arabic data constants, so they are now translated at the render site: admin (business type, features, permission and module lists, subscription filters), dashboard type label, profile business type, POS payment methods, settings accent swatches and business-type list.
- Wrapped 42 inline JSX ternaries (`{cond ? 'أ' : 'ب'}`) in `tx(...)` and the products tab title / cost-source ternary.
- +77 phrases for business types, modules and permissions, plus a handful of fragments ('ثابتة', 'بدون تكلفة', direction labels).
- Profile language picker now lists only the four complete locales (ar/en/de/fr); the other 12 stay in `LOCALES` with `complete: false` so they never show a half-Arabic UI.
- Checks (local out/, 390px + desktop): English/German/French on dashboard, POS, products, reports, settings, admin = LTR, no overflow, no console errors; only seeded business/product/staff names stay Arabic. Public menu (`/menu/elbaraka`) and booking (`/book/elbaraka`) render and translate. Mobile audit across 17 screens: BAD PAGES none.
- Deployed and verified live.

## Cycle 18 — closeout
- Final green run: tests/i18n-all.mjs (17 screens, English) no crashes and only seeded data left in Arabic; tests/mobile-audit.mjs BAD PAGES none; new tests/rtl-check.mjs confirms dir=rtl and Arabic content on /dashboard /pos /products; tests/live-now.mjs green against the live site at 390px.
- Final report sent to the parent with the live link, owner email, vault copy link, the login screen's one-tap demo panel, the feature summary, 18 cycles, the fix list and both Sheets templates.
- One recurring daily wake kept for the eu.org domain only (silent unless approved or the live site breaks).
