-- 441: حد استخدام الكوبون **على السيرفر** — ذرّي، مش عدّاد محلي.
-- تبويبين شافوا usedCount = 2 وسمحوا، فالاستخدام الرابع عدّى. الدالة دي بتقفل
-- صف الكوبون (for update) وتزوّد العدّاد جوّه نفس المعاملة.
create or replace function public.coupon_claim(p_cloud_key text, p_code text, p_customer text default null)
returns jsonb
language plpgsql security definer set search_path to 'public','extensions' as $function$
declare r record; max_uses int; used int; per_cust boolean;
begin
  if coalesce(trim(p_cloud_key),'') = '' or coalesce(trim(p_code),'') = '' then
    return jsonb_build_object('ok', false, 'reason', 'bad-input');
  end if;
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'not-signed-in'); end if;
  if not exists (select 1 from public.sync_members m where m.cloud_key = p_cloud_key and m.user_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'reason', 'not-member');
  end if;

  select s.row_id, s.payload into r
    from public.sync_rows s
   where s.cloud_key = p_cloud_key and s.entity = 'coupons' and s.deleted = false
     and lower(coalesce(s.payload->>'code','')) = lower(trim(p_code))
   order by s.updated_at desc
   limit 1
   for update;
  if r.row_id is null then return jsonb_build_object('ok', false, 'reason', 'not-found'); end if;

  max_uses := nullif(r.payload->>'maxUses','')::int;
  used := coalesce(nullif(r.payload->>'usedCount','')::int, 0);
  per_cust := coalesce((r.payload->>'perCustomer')::boolean, false);

  if max_uses is not null and used >= max_uses then
    return jsonb_build_object('ok', false, 'reason', 'exhausted', 'used', used, 'max', max_uses);
  end if;

  if per_cust then
    if coalesce(trim(p_customer),'') = '' then
      return jsonb_build_object('ok', false, 'reason', 'needs-customer');
    end if;
    if exists (
      select 1 from public.sync_rows s2
       where s2.cloud_key = p_cloud_key and s2.entity = 'sales' and s2.deleted = false
         and lower(coalesce(s2.payload->>'couponCode','')) = lower(trim(p_code))
         and coalesce(s2.payload->>'customerId','') = trim(p_customer)
         and coalesce(s2.payload->>'status','') <> 'void'
    ) then
      return jsonb_build_object('ok', false, 'reason', 'used-by-customer');
    end if;
  end if;

  used := used + 1;
  update public.sync_rows
     set payload = jsonb_set(payload, '{usedCount}', to_jsonb(used), true),
         updated_at = now()
   where cloud_key = p_cloud_key and entity = 'coupons' and row_id = r.row_id;

  return jsonb_build_object('ok', true, 'used', used, 'max', max_uses);
end $function$;

grant execute on function public.coupon_claim(text, text, text) to authenticated;
