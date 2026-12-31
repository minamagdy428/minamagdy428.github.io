-- 371: تفعيل/تجديد اشتراك حساب من لوحة المنصة — على السيرفر مش على جهاز المنصة.
-- بترفض أي مستدعي مش مالك منصة، وبتعلّم طلب الترقية done.

create or replace function platform_set_subscription(p_cloud_key text, p_plan text, p_ends_at timestamptz)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n int;
begin
  if auth.uid() is null or not is_platform_admin() then return 'denied'; end if;
  if coalesce(trim(p_cloud_key), '') = '' then return 'denied'; end if;

  update sync_rows
     set payload = payload || jsonb_build_object(
           'plan', p_plan,
           'subscriptionEnd', to_char(p_ends_at, 'YYYY-MM-DD'),
           'approval', 'approved',
           'active', true
         ),
         updated_at = now(),
         updated_by = 'platform'
   where cloud_key = p_cloud_key and entity = 'businesses' and deleted = false;
  get diagnostics n = row_count;
  if n = 0 then return 'not-found'; end if;

  update upgrade_requests
     set status = 'done',
         handled_at = now(),
         handled_by = coalesce(auth.jwt() ->> 'email', 'platform')
   where business_key = p_cloud_key and status <> 'done';

  return 'ok';
end $$;

grant execute on function platform_set_subscription(text, text, timestamptz) to authenticated;
