-- Public read access for the online menu + the owner's online-orders inbox.
--
-- Why: the public site and the /online panel talk to Supabase with the anon key.
-- The tables have RLS policies but anon has no table GRANTs, so every read comes
-- back "permission denied for table sync_rows" and the site silently falls back
-- to whatever the visitor's browser has stored. That is why an order can look
-- confirmed to the customer and never reach the restaurant.
--
-- Run this once in the Supabase SQL editor.
--
-- Tradeoff, read before running: it lets anyone holding the public anon key read
-- the business/product/category rows of accounts whose site is published. That is
-- the same menu data the public site already shows, but it is a decision for the
-- account owner. Unpublished accounts stay hidden by the published condition.

grant usage on schema public to anon;
grant select on public.public_sites to anon;
grant select, insert on public.online_orders to anon;
grant select on public.sync_rows to anon;

-- businesses: only the ones marked published
drop policy if exists anon_read_published_business on public.sync_rows;
create policy anon_read_published_business on public.sync_rows
  for select to anon
  using (
    entity = 'businesses'
    and deleted = false
    and coalesce((payload -> 'site' ->> 'published')::boolean, true)
  );

-- menu content (products, categories) only for those published accounts.
-- The check has to live in a security definer function: a policy on sync_rows
-- that selects from sync_rows recurses (42P17) and every read fails.
grant select on public.sync_members to anon;  -- the member policy references it
create or replace function public.site_is_published(k text) returns boolean
  language sql security definer stable as $$
  select exists (
    select 1 from public.sync_rows b
    where b.cloud_key = k
      and b.entity = 'businesses'
      and b.deleted = false
      and coalesce((b.payload -> 'site' ->> 'published')::boolean, true)
  );
$$;
grant execute on function public.site_is_published(text) to anon;

drop policy if exists anon_read_published_menu on public.sync_rows;
create policy anon_read_published_menu on public.sync_rows
  for select to anon
  using (entity in ('products', 'categories') and deleted = false and public.site_is_published(cloud_key));

-- orders: the restaurant reads its own inbox once signed in (existing policy),
-- the public site may only insert.
drop policy if exists online_orders_insert_anon on public.online_orders;
create policy online_orders_insert_anon on public.online_orders for insert with check (true);
