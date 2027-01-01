# ترقيم الفواتير — قرار المالك والتصميم (1 يناير 2027)

## قرار المالك (8:32)

1. **بلوكات أرقام لكل جهاز** — مفيش رقم مؤقت ومفيش تصادم.
2. **أونلاين:** الرقم من مصدر واحد على السحابة: جدول `sale_counters(business_id, value)` + دالة `claim_sale_block()` atomic.
3. **أوفلاين:** الجهاز يحجز **50 رقم** مقدماً من نفس العدّاد وهو أونلاين، ويستهلك منهم وهو أوفلاين. خلص البلوك → يحجز بلوك جديد أول ما النت يرجع.
4. **الفراغات مسموحة** (رقم ناقص في السلسلة مقبول لو السبب معروف). **التكرار أو التغيير مرفوض**. فراغ أفضل من تكرار.
5. عند رجوع الجهاز أونلاين: البلوك المتبقي **يُترك فراغ** ولا يُرجع للعدّاد، ولا يُعاد استخدامه.
6. **ممنوع أي إعادة ترقيم تلقائي** — لا عند المزامنة ولا عند الدخول. أي تصادم يتسجل في تقرير وينتظر قرار المالك.
7. `payTableSession` و`endSession` ياخدوا الرقم من **نفس دالة التخصيص** — الرقم فقط، بدون أي لمسة في الفلوس/الجلسة/الضريبة.
8. تقرير الحركة يقول **العدد الكامل** للصفوف اللي اترقّمت.

## التصميم

### السحابة
```sql
create table if not exists public.sale_counters (
  cloud_key text primary key,
  value     bigint not null default 0,
  updated_at timestamptz not null default now()
);

create or replace function public.claim_sale_block(p_cloud_key text, p_size int, p_floor bigint)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare v bigint;
begin
  if auth.uid() is null then raise exception 'auth required' using errcode = '42501'; end if;
  if p_size is null or p_size < 1 or p_size > 500 then raise exception 'bad block size'; end if;
  if not exists (select 1 from public.sync_rows r
                 where r.cloud_key = p_cloud_key and r.entity = 'businesses' and r.deleted = false) then
    raise exception 'unknown business' using errcode = '42501';
  end if;
  insert into public.sale_counters(cloud_key, value, updated_at) values (p_cloud_key, 0, now())
  on conflict (cloud_key) do nothing;
  update public.sale_counters
     set value = greatest(sale_counters.value, coalesce(p_floor, 0)) + p_size,
         updated_at = now()
   where cloud_key = p_cloud_key
  returning value into v;
  return v - p_size + 1;   -- أول رقم في البلوك
end $$;
revoke all on function public.claim_sale_block(text, int, bigint) from public;
grant execute on function public.claim_sale_block(text, int, bigint) to authenticated;
```
`p_floor` = أعلى رقم موجود على الجهاز وقت الحجز، فالأول ترحيل بيتحسب صح والعدّاد مايرجعش لتحت أبدًا.
الجدول بدون أي سياسة قراءة/كتابة لـanon أو authenticated — الوصول من الدالة بس (security definer).

### العميل — `src/lib/saleNumbers.ts`
- بلوك محفوظ في IndexedDB KV: `mkp.numblock.<cloudKey>` = `{ start, end, next }`.
- `claimNumber(cloudKey, floor)`:
  1. بلوك موجود و`next <= end` → `next++` وارجع الرقم (بدون نت).
  2. مفيش بلوك → `claim_sale_block(cloudKey, 50, floor)` (أونلاين) واحفظ البلوك.
  3. فشل الحجز (أوفلاين ومفيش بلوك) → ارجع `null`؛ الشاشة تعرض «محتاج نت لأول مرة» وتسمح بالبيع برقم محلي **مسجل في تقرير التعارضات** (أقصى حد أخير، مايتكررش على نفس الجهاز).
- حجز مسبق: أول ما التطبيق يفتح أونلاين وفيه بلوك أقل من 10 أرقام → احجز بلوك جديد (القديم يتباع فراغ).
- `claimSaleNumber` و`payTableSession` و`endSession` كلهم بينادوا `claimNumber` — مفيش `nextSaleNumber` في مسار كتابة فاتورة بعد كده.
- تقرير «تعارضات الترقيم» في `/audit`: أي رقم محلي مش من بلوك، وعدد الفراغات لكل جهاز.

## الإثبات المطلوب قبل «خلصت»
- جهازين نفس النشاط: الأول أوفلاين يبيع 3، التاني أونلاين يبيع 3 → صفر تكرار في الداتا والسحابة (أرقام حرفية).
- جهاز أوفلاين يرجع أونلاين → بلوكه المتبقي مش مستخدم (أرقام حرفية).
- جلسة طاولة وجلسة جهاز → نفس العدّاد (أرقام حرفية).
- `updatedAt` على أي فاتورة قديمة = صفر تغيير.
