-- ============================================================
-- Mina King POS — cloud sync layer (free tier)
-- شغّله في Supabase → SQL Editor بعد schema.sql
-- ============================================================

-- من يقدر يشوف بيانات أي نشاط (cloud_key = رقم الحساب زي MK-1001)
create table if not exists sync_members (
  cloud_key text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  email text,
  claim_code text,
  created_at timestamptz not null default now(),
  primary key (cloud_key, user_id)
);

-- صف واحد لكل سجل محلي (منتج، فاتورة، عميل، ...) مع tombstone للحذف
create table if not exists sync_rows (
  cloud_key text not null,
  entity text not null,
  row_id text not null,
  payload jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text,
  primary key (cloud_key, entity, row_id)
);

create index if not exists sync_rows_pull_idx on sync_rows (cloud_key, updated_at);

alter table sync_members enable row level security;
alter table sync_rows enable row level security;

-- العضو يشوف عضويته ويكتبها لنفسه (أول جهاز يسجّل)
drop policy if exists sync_members_read on sync_members;
create policy sync_members_read on sync_members for select using (user_id = auth.uid());

-- لا يوجد insert مباشر: الانضمام بيتم بكود الربط عبر الدالة join_cloud
drop policy if exists sync_members_insert on sync_members;

-- الصفوف: مسموحة لعضو النشاط بس
drop policy if exists sync_rows_read on sync_rows;
create policy sync_rows_read on sync_rows for select
  using (exists (select 1 from sync_members m where m.cloud_key = sync_rows.cloud_key and m.user_id = auth.uid()));

drop policy if exists sync_rows_write on sync_rows;
create policy sync_rows_write on sync_rows for insert
  with check (exists (select 1 from sync_members m where m.cloud_key = sync_rows.cloud_key and m.user_id = auth.uid()));

drop policy if exists sync_rows_update on sync_rows;
create policy sync_rows_update on sync_rows for update
  using (exists (select 1 from sync_members m where m.cloud_key = sync_rows.cloud_key and m.user_id = auth.uid()));

-- ملاحظة: مشاركة نشاط مع موظف = سطر واحد في sync_members (user_id بتاعه).
-- مثال:
-- insert into sync_members (cloud_key, user_id, email)
-- select 'MK-1001', id, email from auth.users where email = 'staff@example.com';


-- الانضمام لنشاط: أول جهاز بيعمل cloud_key بيحدد كود الربط، وأي جهاز تاني
-- لازم يدخل نفس الكود. الدالة security definer عشان تقدر تقرا العضويات.
create or replace function join_cloud(p_key text, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if auth.uid() is null then return 'denied'; end if;
  if coalesce(length(trim(p_key)), 0) = 0 then return 'denied'; end if;

  select count(*) into n from sync_members where cloud_key = p_key;
  if n = 0 then
    insert into sync_members (cloud_key, user_id, email, claim_code)
    values (p_key, auth.uid(), (select email from auth.users where id = auth.uid()), p_code)
    on conflict do nothing;
    return 'created';
  end if;

  if exists (select 1 from sync_members where cloud_key = p_key and user_id = auth.uid()) then
    return 'joined';
  end if;

  -- نفس صاحب النشاط على جهاز تاني: نفس الإيميل = نفس الشخص، مفيش كود مطلوب
  if exists (
    select 1 from sync_members m
    where m.cloud_key = p_key
      and lower(coalesce(m.email, '')) = lower(coalesce((select email from auth.users where id = auth.uid()), '~'))
  ) then
    insert into sync_members (cloud_key, user_id, email, claim_code)
    values (p_key, auth.uid(), (select email from auth.users where id = auth.uid()), p_code)
    on conflict do nothing;
    return 'owner-joined';
  end if;

  -- صاحب النشاط: الإيميل المسجّل في بيانات النشاط نفسه = صاحبه، يدخل من أي جهاز
  -- (الحسابات اللي اتعملت من لوحة الإدارة مالهاش صف عضوية بإيميل صاحبها، فبندخل من هنا)
  if exists (
    select 1 from sync_rows r
    where r.cloud_key = p_key
      and r.entity = 'businesses'
      and r.deleted = false
      and lower(coalesce(r.payload->>'email', '')) = lower(coalesce((select email from auth.users where id = auth.uid()), '~'))
  ) then
    insert into sync_members (cloud_key, user_id, email, claim_code)
    values (p_key, auth.uid(), (select email from auth.users where id = auth.uid()), coalesce(nullif(trim(p_code), ''), 'auto'))
    on conflict do nothing;
    return 'owner-joined';
  end if;

  if exists (select 1 from sync_members where cloud_key = p_key and claim_code = p_code) then
    insert into sync_members (cloud_key, user_id, email, claim_code)
    values (p_key, auth.uid(), (select email from auth.users where id = auth.uid()), p_code)
    on conflict do nothing;
    return 'joined';
  end if;

  return 'denied';
end $$;

revoke all on function join_cloud(text, text) from public;
grant execute on function join_cloud(text, text) to authenticated;

-- أي حساب ليا: كل المفاتيح اللي أنا عضو فيها، أو إيميلي مسجّل في بيانات نشاطها.
-- الجهاز الجديد بيستخدمها عشان يلاقي نشاطه من غير ما حد يكتب رقم حساب ولا كود.
create or replace function find_my_accounts()
returns text[]
language sql
security definer
set search_path = public
as $$
  select coalesce(array_agg(distinct k), '{}')
  from (
    select cloud_key as k from sync_members where user_id = auth.uid()
    union
    select cloud_key from sync_members
      where lower(coalesce(email, '')) = lower(coalesce((select email from auth.users where id = auth.uid()), '~'))
    union
    select r.cloud_key from sync_rows r
      where r.entity = 'businesses'
        and r.deleted = false
        and lower(coalesce(r.payload->>'email', '')) = lower(coalesce((select email from auth.users where id = auth.uid()), '~'))
  ) s;
$$;

revoke all on function find_my_accounts() from public;
grant execute on function find_my_accounts() to authenticated;

-- 395: الصف المرفوع بياخد وقت السيرفر في payload.updatedAt كمان (مش وقت الجهاز).
-- أي كتابة مقبولة على sync_rows بتختم الوقت من السيرفر، فالترتيب بين الأجهزة
-- مايتأثرش بساعة أي جهاز.
-- 396: رقم إصدار متزايد من السيرفر (rev) هو الحكم في الترتيب، والوقت كسر تعادل بس.
-- clock_timestamp() مش now() عشان مايتكررش في نفس المعاملة.
alter table public.sync_rows add column if not exists rev bigint;
create sequence if not exists public.sync_rows_rev_seq;
create or replace function public.sync_rows_stamp() returns trigger language plpgsql as $function$
begin
  NEW.rev := nextval('public.sync_rows_rev_seq');
  NEW.updated_at := clock_timestamp();
  NEW.payload := coalesce(NEW.payload, '{}'::jsonb);
  -- 401: **السيرفر مالك الهاش**. رفع من جهاز مالوش الهاش محليًا (العميل مابيستقبلوش
  -- ومابيخزنهوش) مايقدرش يمسحه من صف السيرفر — merge-preserve على مستوى القاعدة.
  if NEW.entity = 'users' and TG_OP = 'UPDATE' and not (NEW.payload ? 'passwordHash')
     and (OLD.payload ? 'passwordHash') then
    NEW.payload := NEW.payload || jsonb_build_object('passwordHash', OLD.payload->'passwordHash');
  end if;
  -- 394: **الحقل الغايب من الـpayload مايتمسحش**. أي جهاز يرفع صف ناقص (جهاز
  -- جديد لسه ماسحبش) كان بيمسح حقول السيرفر (اللوجو واللون…). الحذف المسموح:
  -- الحقل موجود بقيمة فاضية. وطوابع `__mt` بتتدمج مش بتتستبدل.
  if TG_OP = 'UPDATE' then
    NEW.payload := (OLD.payload - 'updatedAt' - '__rev') || NEW.payload;
    NEW.payload := jsonb_set(
      NEW.payload,
      '{__mt}',
      coalesce(OLD.payload->'__mt', '{}'::jsonb) || coalesce(NEW.payload->'__mt', '{}'::jsonb)
    );
  end if;
  NEW.payload := NEW.payload
    || jsonb_build_object('updatedAt', to_char(NEW.updated_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), '__rev', NEW.rev);
  return NEW;
end
$function$;

-- 401: pgcrypto `crypt()` بيفهم `$2a$` مش `$2b$` (bcryptjs بيطلع `$2b$`)، فكان
-- أي دخول من جهاز نضيف (بيتحقق على السيرفر) بيرجع «الباسورد مش صح».
create or replace function public.staff_restore(p_email text, p_password text) returns jsonb
language plpgsql security definer set search_path to 'public','extensions' as $function$
declare k text; h text; h2 text; rows jsonb;
begin
  if coalesce(trim(p_email),'') = '' or coalesce(p_password,'') = '' then return jsonb_build_object('error','no-user'); end if;
  select s.cloud_key, s.payload->>'passwordHash' into k, h
    from public.sync_rows s
   where s.entity='users' and s.deleted=false
     and lower(coalesce(s.payload->>'email','')) = lower(trim(p_email))
     and coalesce(s.payload->>'passwordHash','') <> ''
   order by s.updated_at desc limit 1;
  if k is null then return jsonb_build_object('error','no-user'); end if;
  if h not like '$2%' then return jsonb_build_object('error','legacy-hash'); end if;
  h2 := replace(replace(h, '$2b$', '$2a$'), '$2y$', '$2a$');
  if extensions.crypt(p_password, h2) <> h2 then return jsonb_build_object('error','bad-password'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('entity', s.entity, 'row_id', s.row_id, 'payload', s.payload)), '[]'::jsonb) into rows
    from public.sync_rows s where s.cloud_key = k and s.deleted = false;
  return jsonb_build_object('ok', true, 'cloud_key', k, 'rows', rows);
end $function$;
