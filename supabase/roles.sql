-- Mina King POS — server-side roles, permissions and staff PIN (C3)
-- Run in Supabase → SQL Editor after sync.sql. Safe to re-run.
-- pgcrypto lives in the `extensions` schema on Supabase
create extension if not exists pgcrypto with schema extensions;

create table if not exists staff_roles (
  cloud_key text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'cashier' check (role in ('owner','manager','cashier','staff','accountant')),
  permissions text[] not null default '{}',
  active boolean not null default true,
  pin_hash text,
  pin_updated_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (cloud_key, user_id)
);
alter table staff_roles enable row level security;
drop policy if exists staff_roles_read on staff_roles;
create policy staff_roles_read on staff_roles for select
  using (user_id = auth.uid() or exists (select 1 from staff_roles me where me.cloud_key = staff_roles.cloud_key and me.user_id = auth.uid() and me.active and me.role in ('owner','manager')));
drop policy if exists staff_roles_write on staff_roles;
create policy staff_roles_write on staff_roles for all
  using (exists (select 1 from staff_roles me where me.cloud_key = staff_roles.cloud_key and me.user_id = auth.uid() and me.active and me.role in ('owner','manager')))
  with check (exists (select 1 from staff_roles me where me.cloud_key = staff_roles.cloud_key and me.user_id = auth.uid() and me.active and me.role in ('owner','manager')));

create or replace function seed_staff_role()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare n int;
begin
  select count(*) into n from staff_roles r where r.cloud_key = new.cloud_key;
  if n = 0 then
    insert into staff_roles (cloud_key, user_id, role, permissions)
    values (new.cloud_key, new.user_id, 'owner', array['pos','users.manage','settings.manage','menu.manage','inventory.manage','expenses.manage','accounting.manage','hr.manage','memberships.manage'])
    on conflict (cloud_key, user_id) do nothing;
  else
    insert into staff_roles (cloud_key, user_id, role, permissions)
    values (new.cloud_key, new.user_id, 'cashier', array['pos'])
    on conflict (cloud_key, user_id) do nothing;
  end if;
  return new;
end $$;
drop trigger if exists sync_members_seed_role on sync_members;
create trigger sync_members_seed_role after insert on sync_members for each row execute function seed_staff_role();

insert into staff_roles (cloud_key, user_id, role, permissions)
select m.cloud_key, m.user_id,
  case when row_number() over (partition by m.cloud_key order by m.created_at) = 1 then 'owner' else 'cashier' end,
  case when row_number() over (partition by m.cloud_key order by m.created_at) = 1
       then array['pos','users.manage','settings.manage','menu.manage','inventory.manage','expenses.manage','accounting.manage','hr.manage','memberships.manage']
       else array['pos'] end
from sync_members m
on conflict (cloud_key, user_id) do nothing;

create or replace function has_perm(p_cloud_key text, p_perm text)
returns boolean language sql security definer stable set search_path = public, extensions as $$
  select exists (
    select 1 from staff_roles r
    where r.cloud_key = p_cloud_key and r.user_id = auth.uid() and r.active
      and (r.role = 'owner' or p_perm = any (r.permissions))
  )
  -- an account whose designated owner is no longer a member (a person who signed
  -- up twice ends up with two auth users on one email, and the seeded owner row
  -- can point at the abandoned one) promotes its earliest member to owner, so the
  -- real owner's uploads stop failing with a row-level-security error
  or exists (
    select 1 from sync_members me
     where me.cloud_key = p_cloud_key and me.user_id = auth.uid()
       and not exists (
         select 1 from staff_roles o
           join sync_members om on om.cloud_key = o.cloud_key and om.user_id = o.user_id
          where o.cloud_key = p_cloud_key and o.role = 'owner' and o.active
       )
       and me.created_at = (select min(m2.created_at) from sync_members m2 where m2.cloud_key = p_cloud_key)
  );
$$;

create table if not exists entity_perms (entity text primary key, perm text not null);
insert into entity_perms (entity, perm) values
  ('users','users.manage'),('rolePresets','users.manage'),('businesses','settings.manage'),('branches','settings.manage'),
  ('taxSettings','settings.manage'),('products','menu.manage'),('categories','menu.manage'),('modifierGroups','menu.manage'),
  ('recipes','menu.manage'),('inventory','inventory.manage'),('purchases','inventory.manage'),('suppliers','inventory.manage'),
  ('sales','pos'),('payments','pos'),('shifts','pos'),('tables','pos'),('customers','pos'),('expenses','expenses.manage'),
  ('accounts','accounting.manage'),('journalEntries','accounting.manage'),('employees','hr.manage'),('attendance','hr.manage'),
  ('memberships','memberships.manage')
on conflict (entity) do update set perm = excluded.perm;

drop policy if exists sync_rows_write on sync_rows;
create policy sync_rows_write on sync_rows for insert
  with check (
    exists (select 1 from sync_members m where m.cloud_key = sync_rows.cloud_key and m.user_id = auth.uid())
    and has_perm(sync_rows.cloud_key, coalesce((select ep.perm from entity_perms ep where ep.entity = sync_rows.entity), 'pos'))
  );
drop policy if exists sync_rows_update on sync_rows;
create policy sync_rows_update on sync_rows for update
  using (
    exists (select 1 from sync_members m where m.cloud_key = sync_rows.cloud_key and m.user_id = auth.uid())
    and has_perm(sync_rows.cloud_key, coalesce((select ep.perm from entity_perms ep where ep.entity = sync_rows.entity), 'pos'))
  );

create or replace function set_staff_pin(p_cloud_key text, p_user_id uuid, p_pin text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_user_id <> auth.uid() and not exists (
    select 1 from staff_roles me where me.cloud_key = p_cloud_key and me.user_id = auth.uid() and me.active and me.role in ('owner','manager')
  ) then raise exception 'not allowed'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{4,8}$' then raise exception 'PIN must be 4-8 digits'; end if;
  update staff_roles set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), pin_updated_at = now(), updated_at = now()
   where cloud_key = p_cloud_key and user_id = p_user_id;
end $$;

-- 335: بترجع إيميل المعتمِد (أو uid) لو الـPIN بتاع مالك/مدير في النشاط،
-- وأي عضو في النشاط يقدر يستخدمها (الكاشير بيعتمد من مدير، والاعتماد بيتسجل).
drop function if exists verify_staff_pin(text, text);
create or replace function verify_staff_pin(p_cloud_key text, p_pin text)
returns text language sql security definer stable set search_path = public, extensions as $$
  select coalesce(nullif(m.email,''), r.user_id::text)
  from staff_roles r
  join sync_members m on m.cloud_key = r.cloud_key and m.user_id = r.user_id
  where r.cloud_key = p_cloud_key
    and r.active and r.pin_hash is not null
    and r.role in ('owner','manager')
    and r.pin_hash = extensions.crypt(p_pin, r.pin_hash)
    and exists (
      select 1 from sync_members c
      where c.cloud_key = p_cloud_key
        and (c.user_id = auth.uid() or lower(coalesce(c.email,'')) = lower(coalesce(auth.jwt()->>'email','')))
    )
  limit 1;
$$;

create or replace function password_ok(p_password text)
returns boolean language sql immutable as $$
  select length(p_password) >= 11 and p_password ~ '[A-Z]' and p_password ~ '[a-z]' and p_password ~ '[0-9]' and p_password ~ '[^A-Za-z0-9]';
$$;

grant select, insert, update, delete on table staff_roles to authenticated;
grant select on table entity_perms to authenticated;
grant execute on function has_perm(text, text) to authenticated;
grant execute on function set_staff_pin(text, uuid, text) to authenticated;
grant execute on function verify_staff_pin(text, text) to authenticated;
grant execute on function password_ok(text) to authenticated;
