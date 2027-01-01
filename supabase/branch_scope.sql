-- ============================================================================
-- Mina King POS — نطاق الفرع على السيرفر (مسودة جاهزة — **متتنفذش**)
--
-- الهدف: الكتابة والقراءة في `sync_rows` تتقيد بفروع العضو، مش بالواجهة بس.
-- مبني على نفس أسلوب `permissions.sql` (سياسات restrictive فوق القديمة،
-- وطول ما `branches` فاضي السلوك زي اليوم بالحرف — مفيش كسر للمزامنة).
--
-- ⚠ التنفيذ مش من هنا: يتجرب على مشروع staging الأول، وبعد ما الباني يأكد إن
--   المزامنة مستقرة، وبموافقة مالك الحساب. خطة الرجوع في آخر الملف.
-- ============================================================================

-- 1) فروع العضو على صف العضوية
alter table sync_members add column if not exists branches text[];

-- 2) فرع الصف جوه الـpayload (الجدول مش فيه عمود فرع)
create or replace function public.row_branch(p_payload jsonb) returns text
language sql immutable as $$
  select nullif(coalesce(p_payload->>'branchId', p_payload->>'branch_id', ''), '')
$$;

-- 3) هل العضو ده يقدر يلمس صف الفرع ده؟
--    - مش عضو: السياسة القديمة تحكم (زي اليوم)
--    - branches فاضي/NULL: كل الفروع (زي اليوم)
--    - 'all' في القائمة: كل الفروع
--    - الصف من غير فرع (سجل مشترك/قديم): مسموح
create or replace function public.can_touch_branch(p_cloud_key text, p_branch text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then false
    when not exists (select 1 from sync_members m where m.cloud_key = p_cloud_key and m.user_id = auth.uid()) then true
    else (
      select case
        when m.branches is null or cardinality(m.branches) = 0 then true
        when coalesce(m.role, '') = 'owner' then true
        when 'all' = any (m.branches) then true
        when p_branch is null then true
        when p_branch = any (m.branches) then true
        else false
      end
      from sync_members m
      where m.cloud_key = p_cloud_key and m.user_id = auth.uid()
      limit 1
    )
  end
$$;
revoke all on function public.can_touch_branch(text, text) from anon;
grant execute on function public.can_touch_branch(text, text) to authenticated;

-- 4) سياسات تقييدية للكتابة (فوق سياسات can_write الموجودة)
drop policy if exists sync_rows_write_branch on sync_rows;
create policy sync_rows_write_branch on sync_rows as restrictive for insert
  with check (public.can_touch_branch(cloud_key, public.row_branch(payload)));

drop policy if exists sync_rows_update_branch on sync_rows;
create policy sync_rows_update_branch on sync_rows as restrictive for update
  using (public.can_touch_branch(cloud_key, public.row_branch(payload)))
  with check (public.can_touch_branch(cloud_key, public.row_branch(payload)));

-- 5) السحب: العضو مابيشوفش غير صفوف فروعه (سجل من غير فرع بيفضل ظاهر)
drop policy if exists sync_rows_read_branch on sync_rows;
create policy sync_rows_read_branch on sync_rows as restrictive for select
  using (public.can_touch_branch(cloud_key, public.row_branch(payload)));

-- 6) كتابة فروع العضو من الواجهة (نفس حارس set_member_perms: مالك/مدير)
create or replace function public.set_member_branches(
  p_cloud_key text,
  p_email text,
  p_branches text[]
) returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (
    select 1 from sync_members me
    where me.cloud_key = upper(trim(p_cloud_key)) and me.user_id = auth.uid()
      and coalesce(me.role,'') in ('owner','manager')
  ) then
    return false;
  end if;
  update sync_members m
     set branches = p_branches
   where m.cloud_key = upper(trim(p_cloud_key))
     and lower(m.email) = lower(trim(p_email));
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function public.set_member_branches(text, text, text[]) from anon;
grant execute on function public.set_member_branches(text, text, text[]) to authenticated;

-- ============================================================================
-- ROLLBACK (دقيقة واحدة، بيرجع السلوك زي اليوم):
--   drop policy if exists sync_rows_write_branch on sync_rows;
--   drop policy if exists sync_rows_update_branch on sync_rows;
--   drop policy if exists sync_rows_read_branch on sync_rows;
--   -- والعمود ممكن يفضل زي ما هو: طول ما فاضي مفيش أي تقييد
-- ============================================================================
