-- Mina King POS — public online site read path (run after sync.sql)
-- The customer's phone has none of the owner's local data, so the public site
-- must read the menu and the site settings from the cloud. This adds a narrow,
-- anonymous read of exactly those rows, and nothing else.

-- 1) which businesses published a site (cloud_key = account number)
create table if not exists public_sites (
  cloud_key text primary key,
  published boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public_sites enable row level security;

drop policy if exists public_sites_read on public_sites;
create policy public_sites_read on public_sites for select using (published);

-- the business owner flips the switch from the app (authenticated, member of the account)
drop policy if exists public_sites_write on public_sites;
create policy public_sites_write on public_sites for all
  using (exists (select 1 from sync_members m where m.cloud_key = public_sites.cloud_key and m.user_id = auth.uid()))
  with check (exists (select 1 from sync_members m where m.cloud_key = public_sites.cloud_key and m.user_id = auth.uid()));

-- 2) anonymous read of the menu rows of a published site only
drop policy if exists sync_rows_public_read on sync_rows;
create policy sync_rows_public_read on sync_rows for select
  using (
    entity in ('products','categories','businesses')
    and exists (select 1 from public_sites s where s.cloud_key = sync_rows.cloud_key and s.published)
  );

-- 3) online orders arrive from the public site: a write-only landing table.
--    The app (or an edge function) validates and copies them into sync_rows as a held sale.
create table if not exists online_orders (
  id uuid primary key default gen_random_uuid(),
  cloud_key text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  taken boolean not null default false
);
alter table online_orders enable row level security;

drop policy if exists online_orders_insert_anon on online_orders;
create policy online_orders_insert_anon on online_orders for insert with check (true);

drop policy if exists online_orders_read_member on online_orders;
create policy online_orders_read_member on online_orders for select
  using (exists (select 1 from sync_members m where m.cloud_key = online_orders.cloud_key and m.user_id = auth.uid()));
