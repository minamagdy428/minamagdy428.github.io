-- 419: اعتماد المدير/المالك بباسورده على السيرفر.
-- الجهاز مابقاش معاه هاش كل الباسوردات (401)، فبدون الدالة دي كان اعتماد
-- صاحب الحساب بيترفض «باسورد غلط» وهو صح. الدالة واحدة وبترجع اسم المعتمِد.
create or replace function public.approve_check(p_cloud_key text, p_secret text)
returns text language plpgsql security definer set search_path to 'public','extensions' as $function$
declare who text;
begin
  if coalesce(trim(p_cloud_key),'') = '' or coalesce(trim(p_secret),'') = '' then return null; end if;
  if auth.uid() is null then return null; end if;
  -- لازم يكون عضو في النشاط ده
  if not exists (select 1 from public.sync_members m where m.cloud_key = p_cloud_key and m.user_id = auth.uid()) then return null; end if;
  select coalesce(s.payload->>'name', s.payload->>'email') into who
    from public.sync_rows s
   where s.cloud_key = p_cloud_key and s.entity='users' and s.deleted=false
     and coalesce(s.payload->>'passwordHash','') <> ''
     and coalesce(s.payload->>'active','true') <> 'false'
     and (coalesce(s.payload->>'isPlatformOwner','false')='true' or s.payload->>'role' in ('owner','manager'))
     and public.verify_password(trim(p_secret), s.payload->>'passwordHash')
   order by s.updated_at desc limit 1;
  return who;
end $function$;
grant execute on function public.approve_check(text, text) to authenticated;
