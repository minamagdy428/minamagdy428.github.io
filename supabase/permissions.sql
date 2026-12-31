-- ============================================================================
-- صلاحيات الموظفين على السيرفر — مرحلة أولى غير مدمّرة
--
-- الفكرة: كل عضو في النشاط (صف في sync_members) ممكن يبقى ليه `role` و`perms`.
-- طول ما `perms` فاضي (NULL) السلوك زي اليوم بالحرف — مفيش أي كسر للمزامنة.
-- أول ما الواجهة تكتب `perms` للعضو، الكتابة بتتقفل على الصلاحية المطلوبة.
--
-- الرجوع في دقيقة: شغّل القسم (ROLLBACK) في آخر الملف.
-- ============================================================================

alter table sync_members add column if not exists role text;
alter table sync_members add column if not exists perms text[];

-- صلاحية كل كيان (entity) في المزامنة
create or replace function public.entity_perm(p_entity text) returns text
language sql immutable as $$
  select case p_entity
    when 'sales' then 'pos'
    when 'shifts' then 'pos'
    when 'products' then 'products'
    when 'categories' then 'products'
    when 'modifiers' then 'products'
    when 'stockItems' then 'inventory'
    when 'stockMoves' then 'inventory'
    when 'purchaseOrders' then 'inventory'
    when 'recipes' then 'inventory'
    when 'customers' then 'customers'
    when 'members' then 'memberships'
    when 'plans' then 'memberships'
    when 'checkIns' then 'memberships'
    when 'sessions' then 'sessions'
    when 'devices' then 'sessions'
    when 'users' then 'staff'
    when 'rolePresets' then 'staff'
    when 'attendance' then 'staff'
    when 'expenses' then 'reports'
    when 'manualEntries' then 'reports'
    when 'purchaseInvoices' then 'reports'
    when 'payroll' then 'reports'
    when 'businesses' then 'settings'
    when 'branches' then 'settings'
    when 'appointments' then 'appointments'
    when 'reservations' then 'tables'
    when 'tables' then 'tables'
    else null
  end
$$;

-- هل العضو ده يقدر يكتب الكيان ده؟ (بتتحقق من auth.uid() صراحةً)
create or replace function public.can_write(p_cloud_key text, p_entity text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    -- مش عضو مسجّل على النشاط: السياسة القديمة هي اللي تحكم (زي اليوم)
    when not exists (select 1 from sync_members m where m.cloud_key = p_cloud_key and m.user_id = auth.uid()) then true
    else (
      select case
        when m.perms is null then true                     -- لسه ماتظبطتش: سلوك اليوم
        when coalesce(m.role, '') = 'owner' then true
        when public.entity_perm(p_entity) is null then true -- كيان مش متصنّف: مفيش تقييد
        when public.entity_perm(p_entity) = any(m.perms) then true
        else false
      end
      from sync_members m
      where m.cloud_key = p_cloud_key and m.user_id = auth.uid()
      limit 1
    )
  end
$$;

revoke all on function public.can_write(text, text) from anon;
grant execute on function public.can_write(text, text) to authenticated;

-- سياسات تقييدية (restrictive) بتتضاف فوق القديمة — القديمة تفضل زي ما هي
drop policy if exists sync_rows_write_perm on sync_rows;
create policy sync_rows_write_perm on sync_rows as restrictive for insert
  with check (public.can_write(cloud_key, entity));

drop policy if exists sync_rows_update_perm on sync_rows;
create policy sync_rows_update_perm on sync_rows as restrictive for update
  using (public.can_write(cloud_key, entity));

-- المالك بيحدّد صلاحيات عضو (مالك بس: نفس صف sync_members بدور owner)
create or replace function public.set_member_perms(p_cloud_key text, p_email text, p_role text, p_perms text[])
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_is_owner boolean;
begin
  if auth.uid() is null then return false; end if;
  select exists (
    select 1 from sync_members m
    where m.cloud_key = p_cloud_key and m.user_id = auth.uid()
      and (coalesce(m.role, '') = 'owner' or m.perms is null)
  ) into v_is_owner;
  if not v_is_owner then return false; end if;
  update sync_members set role = p_role, perms = p_perms
   where cloud_key = p_cloud_key and lower(email) = lower(p_email);
  return found;
end
$$;

revoke all on function public.set_member_perms(text, text, text, text[]) from anon;
grant execute on function public.set_member_perms(text, text, text, text[]) to authenticated;

-- ============================================================================
-- (ROLLBACK) — شغّله لترجيع كل حاجة زي ما كانت
-- ============================================================================
-- drop policy if exists sync_rows_write_perm on sync_rows;
-- drop policy if exists sync_rows_update_perm on sync_rows;
-- drop function if exists public.set_member_perms(text, text, text, text[]);
-- drop function if exists public.can_write(text, text);
-- drop function if exists public.entity_perm(text);
-- alter table sync_members drop column if exists perms;
-- alter table sync_members drop column if exists role;
