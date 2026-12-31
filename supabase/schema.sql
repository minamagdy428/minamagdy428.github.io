-- ============================================================
-- Mina King POS — Supabase schema (multi-tenant + RLS)
-- شغّله من SQL Editor في مشروع Supabase المجاني بعد إنشاء الحساب.
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- core ----------
create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  account_number text unique not null,
  name text not null,
  type text not null default 'retail',
  slug text unique not null,
  phone text,
  address text,
  currency text not null default 'EGP',
  tax_rate numeric not null default 14,
  tax_inclusive boolean not null default false,
  receipt_footer text default 'شكراً لزيارتكم',
  whatsapp text,
  menu_enabled boolean default false,
  online_ordering boolean default false,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

-- من ينتمي لأي بيزنس وبأي دور/صلاحيات
create table if not exists memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'cashier' check (role in ('owner','manager','cashier','staff')),
  permissions text[] not null default '{}',
  created_at timestamptz default now(),
  unique (business_id, user_id)
);

create table if not exists branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  address text,
  phone text,
  chairs int not null default 0,
  hours jsonb not null default '{}'::jsonb,
  active boolean default true
);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  sort int default 0,
  color text
);

create table if not exists modifier_groups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  required boolean default false,
  multiple boolean default false,
  max_select int,
  options jsonb not null default '[]'::jsonb
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  kind text not null default 'product' check (kind in ('product','service')),
  name text not null,
  description text,
  category_id uuid references categories(id) on delete set null,
  price numeric not null default 0,
  cost numeric not null default 0,
  stock numeric not null default 0,
  track_stock boolean default false,
  low_stock numeric default 5,
  sku text,
  barcode text,
  active boolean default true,
  color text,
  modifier_group_ids uuid[] default '{}',
  duration_min int,
  quota_unit text default 'none'
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  email text,
  birthday date,
  national_id text,
  notes text,
  points int default 0,
  balance numeric default 0,
  visits int default 0,
  total_spent numeric default 0,
  last_visit timestamptz,
  invite_code text,
  invited_by uuid,
  tags text[] default '{}',
  created_at timestamptz default now()
);

create table if not exists sales (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id) on delete set null,
  number int not null,
  at timestamptz default now(),
  lines jsonb not null default '[]'::jsonb,
  subtotal numeric not null default 0,
  discount numeric not null default 0,
  discount_type text default 'none',
  discount_value numeric default 0,
  coupon_code text,
  tax numeric default 0,
  tip numeric default 0,
  total numeric not null default 0,
  order_type text default 'takeaway',
  payments jsonb default '[]'::jsonb,
  staff_id uuid references auth.users(id),
  customer_id uuid references customers(id) on delete set null,
  table_id uuid,
  status text default 'paid' check (status in ('paid','held','refunded','partial','void')),
  refunded_amount numeric default 0,
  source text default 'pos',
  shift_id uuid,
  note text,
  created_at timestamptz default now()
);

create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id) on delete set null,
  staff_id uuid references auth.users(id),
  staff_name text,
  opened_at timestamptz default now(),
  closed_at timestamptz,
  opening_cash numeric default 0,
  closing_cash numeric,
  expected_cash numeric,
  difference numeric,
  status text default 'open' check (status in ('open','closed')),
  note text
);

create table if not exists stock_moves (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  product_id uuid references products(id) on delete cascade,
  type text not null,
  qty numeric not null,
  reason text,
  at timestamptz default now(),
  staff_name text,
  ref_id text
);

create table if not exists suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  notes text
);

create table if not exists purchase_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  number int not null,
  supplier_id uuid references suppliers(id) on delete set null,
  at timestamptz default now(),
  status text default 'draft' check (status in ('draft','ordered','received')),
  lines jsonb default '[]'::jsonb,
  total numeric default 0,
  note text
);

create table if not exists dining_tables (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id) on delete cascade,
  name text not null,
  zone text,
  seats int default 2,
  status text default 'free' check (status in ('free','occupied','reserved')),
  seated_at timestamptz
);

create table if not exists reservations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid references branches(id) on delete cascade,
  table_id uuid references dining_tables(id) on delete set null,
  customer_name text not null,
  phone text,
  date date not null,
  time text not null,
  party_size int default 2,
  status text default 'booked',
  note text
);

create table if not exists appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  branch_id uuid not null references branches(id) on delete cascade,
  service_ids uuid[] not null,
  staff_id uuid references auth.users(id),
  chair_no int not null default 1,
  customer_id uuid references customers(id) on delete set null,
  customer_name text not null,
  phone text,
  date date not null,
  start text not null,
  "end" text not null,
  duration_min int not null,
  price numeric default 0,
  status text default 'booked' check (status in ('booked','done','cancelled','noshow')),
  source text default 'pos',
  note text,
  created_at timestamptz default now()
);

create table if not exists plans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  price numeric not null,
  months int not null default 1,
  quota_per_day int,
  quota_label text,
  active boolean default true
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  phone text,
  customer_id uuid references customers(id) on delete set null,
  plan_id uuid references plans(id),
  start_date date not null,
  end_date date not null,
  status text default 'active' check (status in ('active','frozen','expired')),
  frozen_at date,
  note text,
  created_at timestamptz default now()
);

create table if not exists check_ins (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  member_id uuid references members(id) on delete cascade,
  at timestamptz default now(),
  note text
);

create table if not exists devices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  zone text,
  hourly_rate numeric default 0,
  status text default 'free'
);

create table if not exists time_sessions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  device_id uuid references devices(id) on delete cascade,
  customer_name text,
  started_at timestamptz default now(),
  ended_at timestamptz,
  hourly_rate numeric default 0,
  total numeric,
  sale_id uuid references sales(id) on delete set null,
  status text default 'running'
);

create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  code text not null,
  type text default 'percent' check (type in ('percent','fixed')),
  value numeric not null default 0,
  min_total numeric default 0,
  active boolean default true,
  used_count int default 0,
  customer_id uuid references customers(id) on delete cascade,
  expires_at date,
  unique (business_id, code)
);

-- ---------- helpers ----------
create or replace function is_member(bid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.business_id = bid and m.user_id = auth.uid())
$$;

create or replace function has_perm(bid uuid, perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.business_id = bid and m.user_id = auth.uid()
      and (m.role = 'owner' or perm = any(m.permissions))
  )
$$;

create or replace function can_manage(bid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.business_id = bid and m.user_id = auth.uid() and m.role in ('owner','manager')
  )
$$;

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['businesses','memberships','branches','categories','modifier_groups','products',
    'customers','sales','shifts','stock_moves','suppliers','purchase_orders','dining_tables','reservations',
    'appointments','plans','members','check_ins','devices','time_sessions','coupons']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- businesses: تقرأ لو أنت عضو، وتعدّل لو owner/manager
create policy biz_read on businesses for select using (is_member(id));
create policy biz_insert on businesses for insert with check (auth.uid() = owner_id);
create policy biz_update on businesses for update using (can_manage(id));

-- memberships: تشوف عضوياتك، والأونر يدير عضويات بيزنسه
create policy mem_read on memberships for select using (user_id = auth.uid() or can_manage(business_id));
create policy mem_write on memberships for insert with check (can_manage(business_id) or user_id = auth.uid());
create policy mem_update on memberships for update using (can_manage(business_id));
create policy mem_delete on memberships for delete using (can_manage(business_id));

-- بقية الجداول: عزل كامل بالـbusiness_id
do $$
declare t text;
begin
  foreach t in array array['branches','categories','modifier_groups','products','customers','sales','shifts',
    'stock_moves','suppliers','purchase_orders','dining_tables','reservations','appointments','plans','members',
    'check_ins','devices','time_sessions','coupons']
  loop
    execute format('create policy %I_read on %I for select using (is_member(business_id))', t, t);
    execute format('create policy %I_write on %I for insert with check (is_member(business_id))', t, t);
    execute format('create policy %I_update on %I for update using (is_member(business_id))', t, t);
    execute format('create policy %I_delete on %I for delete using (can_manage(business_id))', t, t);
  end loop;
end $$;

-- ---------- seed example ----------
-- بعد إنشاء المستخدم الأول، اربطه ببيزنس:
-- insert into businesses (account_number, name, type, slug, owner_id)
-- values ('MK-1001', 'مطعم البركة', 'restaurant', 'elbaraka', auth.uid());
-- insert into memberships (business_id, user_id, role)
-- select id, auth.uid(), 'owner' from businesses where account_number = 'MK-1001';
