-- ============================================================
-- حجوزات الموقع: العميل يحجز من /book?b=MK-xxxx والحجز يوصل للتطبيق
-- شغّله مرة في Supabase → SQL Editor
-- ============================================================
create table if not exists online_bookings (
  id uuid primary key default gen_random_uuid(),
  cloud_key text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  taken boolean not null default false
);
alter table online_bookings enable row level security;

grant select, insert on public.online_bookings to anon;

drop policy if exists online_bookings_insert_anon on public.online_bookings;
create policy online_bookings_insert_anon on public.online_bookings for insert with check (true);

drop policy if exists online_bookings_read_member on public.online_bookings;
create policy online_bookings_read_member on public.online_bookings for select
  using (exists (select 1 from sync_members m where m.cloud_key = online_bookings.cloud_key and m.user_id = auth.uid()));

-- كمان مالك المنصة يقدر يقرا (لو بيشوف حجوزات العملاء)
drop policy if exists online_bookings_update_member on public.online_bookings;
create policy online_bookings_update_member on public.online_bookings for update
  using (exists (select 1 from sync_members m where m.cloud_key = online_bookings.cloud_key and m.user_id = auth.uid()));
grant update on public.online_bookings to authenticated;

-- الصلاحيات الأساسية للأدوار (RLS بتحدد الصفوف، الـgrant بيحدد العملية)
grant select, update on public.online_bookings to authenticated;
