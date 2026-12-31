-- 371: طلبات الترقية حاجة على مستوى المنصة، مش بيانات مستأجر.
-- أي حساب مسجل يقدر يضيف طلب، ومحدش يقدر يقرا طلبات غيره، ومالك المنصة بس يقرا الكل ويعلّم done.

create table if not exists public.upgrade_requests (
  id uuid primary key default gen_random_uuid(),
  business_key text not null,
  business_name text not null default '',
  plan_requested text not null default '',
  contact_phone text,
  note text,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by text
);

create index if not exists upgrade_requests_created_idx on public.upgrade_requests (created_at desc);
create index if not exists upgrade_requests_status_idx on public.upgrade_requests (status);

alter table public.upgrade_requests enable row level security;

-- الإضافة: أي مستخدم مسجل. القراءة ممنوعة عليه (مفيش policy للـselect لغير المنصة).
drop policy if exists upgrade_requests_insert on public.upgrade_requests;
create policy upgrade_requests_insert on public.upgrade_requests
  for insert to authenticated with check (true);

-- مالك المنصة بس: يقرا ويعدّل الحالة
drop policy if exists upgrade_requests_admin_read on public.upgrade_requests;
create policy upgrade_requests_admin_read on public.upgrade_requests
  for select to authenticated using (public.is_platform_admin());

drop policy if exists upgrade_requests_admin_update on public.upgrade_requests;
create policy upgrade_requests_admin_update on public.upgrade_requests
  for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
