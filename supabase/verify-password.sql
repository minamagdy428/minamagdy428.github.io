-- 401: دالة تحقق واحدة لكل باسورد/بين على السيرفر.
-- pgcrypto `crypt()` بيفهم `$2a$`؛ bcryptjs (العميل) بيطلع `$2b$` وبعض
-- المكتبات التانية `$2y$` — التطبيع هنا في مكان واحد بدل ما يتكرر في كل RPC.
create or replace function public.verify_password(p_password text, p_hash text) returns boolean
language plpgsql immutable set search_path to 'public','extensions' as $function$
declare h text;
begin
  if coalesce(p_password,'') = '' or coalesce(p_hash,'') = '' then return false; end if;
  if p_hash not like '$2%' then return false; end if;
  h := replace(replace(p_hash, '$2b$', '$2a$'), '$2y$', '$2a$');
  return extensions.crypt(p_password, h) = h;
end $function$;

-- staff_restore بيستخدم الدالة الواحدة
create or replace function public.staff_restore(p_email text, p_password text) returns jsonb
language plpgsql security definer set search_path to 'public','extensions' as $function$
declare k text; h text; rows jsonb;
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
  if not public.verify_password(p_password, h) then return jsonb_build_object('error','bad-password'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('entity', s.entity, 'row_id', s.row_id, 'payload', s.payload)), '[]'::jsonb) into rows
    from public.sync_rows s where s.cloud_key = k and s.deleted = false;
  return jsonb_build_object('ok', true, 'cloud_key', k, 'rows', rows);
end $function$;

grant execute on function public.verify_password(text, text) to authenticated, anon;
