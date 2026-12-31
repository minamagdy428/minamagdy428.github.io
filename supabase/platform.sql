-- ============================================================
-- Mina King POS — صلاحيات مالك المنصة على حسابات العملاء
-- شغّله مرة في Supabase → SQL Editor بعد sync.sql و public_read.sql
-- ============================================================

-- مين مالك المنصة (بيتسجل من لوحة المنصة نفسها أو يتضاف هنا بالإيميل)
create table if not exists platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  created_at timestamptz not null default now()
);

alter table platform_admins enable row level security;

drop policy if exists platform_admins_read on platform_admins;
create policy platform_admins_read on platform_admins for select using (user_id = auth.uid());

-- مالك المنصة الحالي (minafoodics@gmail.com) — يتضاف تلقائيًا لو الإيميل موجود
insert into platform_admins (user_id, email)
select id, email from auth.users where lower(email) = 'minafoodics@gmail.com'
on conflict (user_id) do nothing;

create or replace function is_platform_admin()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

grant execute on function is_platform_admin() to authenticated;

-- تفعيل/إيقاف حساب عميل من جهاز مالك المنصة
create or replace function platform_set_active(p_key text, p_active boolean, p_name text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if auth.uid() is null or not is_platform_admin() then return 'denied'; end if;
  if coalesce(trim(p_key), '') = '' then return 'denied'; end if;
  update sync_rows
     set payload = payload || jsonb_build_object('active', p_active,
                                                 'approval', case when p_active then 'approved' else 'rejected' end),
         updated_at = now(),
         updated_by = 'platform'
   where cloud_key = p_key and entity = 'businesses' and deleted = false;
  get diagnostics n = row_count;
  if n = 0 then
    -- an account that signed up but never uploaded anything has no business row
    -- to flip: write one here, or the platform can never activate it
    insert into sync_rows (cloud_key, entity, row_id, payload, updated_at, updated_by, deleted)
    values (p_key, 'businesses', 'acct_' || p_key,
            jsonb_build_object('id', 'acct_' || p_key, 'name', coalesce(nullif(trim(p_name), ''), p_key), 'accountNumber', p_key,
                               'currency', 'EGP', 'createdAt', now(),
                               'active', p_active,
                               'approval', case when p_active then 'approved' else 'rejected' end),
            now(), 'platform', false)
    on conflict (cloud_key, entity, row_id) do update
       set payload = sync_rows.payload || excluded.payload, updated_at = now(), deleted = false;
    return 'created';
  end if;
  return 'ok';
end $$;

-- نشر/إيقاف موقع حساب عميل
create or replace function platform_publish(p_key text, p_published boolean)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not is_platform_admin() then return 'denied'; end if;
  if coalesce(trim(p_key), '') = '' then return 'denied'; end if;
  insert into public_sites (cloud_key, published, updated_at)
  values (p_key, p_published, now())
  on conflict (cloud_key) do update set published = excluded.published, updated_at = now();
  return 'ok';
end $$;

-- تفعيل + نشر في خطوة واحدة (بينشر بس لو الحساب عنده منيو)
create or replace function platform_activate_and_publish(p_key text, p_name text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if auth.uid() is null or not is_platform_admin() then return 'denied'; end if;
  perform platform_set_active(p_key, true, p_name);
  select count(*) into n from sync_rows
   where cloud_key = p_key and entity = 'products' and deleted = false;
  if n > 0 then
    perform platform_publish(p_key, true);
    return 'activated-published';
  end if;
  return 'activated';
end $$;

revoke all on function platform_set_active(text, boolean, text) from public;
revoke all on function platform_publish(text, boolean) from public;
revoke all on function platform_activate_and_publish(text, text) from public;
grant execute on function platform_set_active(text, boolean, text) to authenticated;
grant execute on function platform_publish(text, boolean) to authenticated;
grant execute on function platform_activate_and_publish(text, text) to authenticated;


-- حذف حساب بالكامل من المنصة (مالك المنصة فقط) — بشروط: مفيش وردية مفتوحة،
-- والفواتير المدفوعة بتمنع الحذف إلا لو المالك أكد «احذف كل البيانات»
create or replace function platform_delete_account(p_key text, p_force boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n_open int;
declare n_paid int;
begin
  if auth.uid() is null or not is_platform_admin() then return 'denied'; end if;
  if coalesce(trim(p_key), '') = '' then return 'denied'; end if;
  select count(*) into n_open
    from sync_rows
   where cloud_key = p_key and entity = 'shifts' and deleted = false
     and coalesce(payload ->> 'closedAt', '') = '';
  if n_open > 0 then return 'open-shift'; end if;
  select count(*) into n_paid
    from sync_rows
   where cloud_key = p_key and entity = 'sales' and deleted = false
     and payload ->> 'status' = 'paid';
  if n_paid > 0 and not coalesce(p_force, false) then return 'has-paid-invoices'; end if;
  delete from sync_rows where cloud_key = p_key;
  delete from sync_members where cloud_key = p_key;
  delete from public_sites where cloud_key = p_key;
  return 'deleted';
end $$;

revoke all on function platform_delete_account(text, boolean) from public;
grant execute on function platform_delete_account(text, boolean) to authenticated;

-- كل حسابات المنصة في السحابة (مش بس اللي على جهاز مالك المنصة)
-- عشان مالك المنصة على جهاز جديد يشوف ويدير كل الحسابات اللي اتعملت.
create or replace function platform_list_accounts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare out jsonb;
begin
  if auth.uid() is null or not is_platform_admin() then return '[]'::jsonb; end if;
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'cloud_key', a.cloud_key,
               'name', a.name,
               'active', a.active,
               'approval', a.approval,
               'products', a.products,
               'invoices', a.invoices,
               'paid_invoices', a.paid_invoices,
               'open_shift', a.open_shift,
               'users', coalesce(jsonb_array_length(coalesce(m.emails, '[]'::jsonb)), 0),
               'published', coalesce(p.published, false),
               'members', coalesce(m.emails, '[]'::jsonb),
               'updated_at', a.updated_at
             ) order by a.cloud_key
           ),
           '[]'::jsonb
         )
    into out
    from (
      -- every account on the platform: one that already has rows, and one that
      -- has only just signed up and has not uploaded anything yet
      select k.cloud_key,
             coalesce(
               max(case when r.entity = 'businesses' and coalesce(r.payload ->> 'name', '') <> '' and r.payload ->> 'name' <> k.cloud_key then r.payload ->> 'name' end),
               max(case when r.entity = 'businesses' then nullif(r.payload ->> 'name', '') end),
               k.cloud_key
             ) as name,
             coalesce(bool_or(case when r.entity = 'businesses' then nullif(r.payload ->> 'active', '')::boolean end), true) as active,
             coalesce(max(case when r.entity = 'businesses' then r.payload ->> 'approval' end),
                      case when count(r.row_id) = 0 then 'pending' else '' end) as approval,
             count(distinct case when r.entity = 'products' then r.row_id end) as products,
             count(distinct case when r.entity = 'sales' then r.row_id end) as invoices,
             count(distinct case when r.entity = 'sales' and r.payload ->> 'status' = 'paid' then r.row_id end) as paid_invoices,
             bool_or(case when r.entity = 'shifts' and coalesce(r.payload ->> 'closedAt', '') = '' then true else false end) as open_shift,
             coalesce(max(r.updated_at), now()) as updated_at
        from (
          select distinct cloud_key from sync_rows where deleted = false
          union
          select distinct cloud_key from sync_members where cloud_key is not null
        ) k
        left join sync_rows r on r.cloud_key = k.cloud_key and r.deleted = false
       group by k.cloud_key
    ) a
    left join public_sites p on p.cloud_key = a.cloud_key
    left join lateral (
      select jsonb_agg(distinct sm.email) as emails
        from sync_members sm
       where sm.cloud_key = a.cloud_key and sm.email is not null
    ) m on true;
  return out;
end $$;

revoke all on function platform_list_accounts() from public;
grant execute on function platform_list_accounts() to authenticated;
