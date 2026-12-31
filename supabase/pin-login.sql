-- PIN دخول سريع للكاشير على جهاز المتجر + حد للمحاولات على السيرفر (382).
-- بيرجّع: إيميل الموظف لو الـPIN صح · '' لو غلط · 'locked:N' لو مقفول N دقيقة.

create table if not exists public.pin_attempts (
  cloud_key text not null,
  device text not null,
  fails int not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  primary key (cloud_key, device)
);
alter table public.pin_attempts enable row level security;
-- مفيش أي policy: الجدول بيتقرأ ويتكتب من الدالة (security definer) بس.

create or replace function staff_pin_login(p_cloud_key text, p_pin text, p_device text default '')
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := '';
  v_fails int := 0;
  v_locked timestamptz;
  v_dev text := coalesce(nullif(trim(p_device), ''), 'unknown');
  v_mins int;
begin
  if coalesce(trim(p_cloud_key), '') = '' or coalesce(p_pin, '') = '' then
    return '';
  end if;

  select fails, locked_until into v_fails, v_locked
    from pin_attempts where cloud_key = p_cloud_key and device = v_dev;

  if v_locked is not null and v_locked > now() then
    v_mins := greatest(1, ceil(extract(epoch from (v_locked - now())) / 60)::int);
    return 'locked:' || v_mins;
  end if;

  select coalesce(max(m.email), '') into v_email
    from staff_roles r
    join sync_members m on m.cloud_key = r.cloud_key and m.user_id = r.user_id
   where r.cloud_key = p_cloud_key
     and r.active
     and r.pin_hash is not null
     and r.pin_hash = extensions.crypt(p_pin, r.pin_hash);

  if v_email <> '' then
    delete from pin_attempts where cloud_key = p_cloud_key and device = v_dev;
    return v_email;
  end if;

  insert into pin_attempts (cloud_key, device, fails, updated_at)
  values (p_cloud_key, v_dev, 1, now())
  on conflict (cloud_key, device)
    do update set fails = pin_attempts.fails + 1, updated_at = now();

  select fails into v_fails from pin_attempts where cloud_key = p_cloud_key and device = v_dev;
  if v_fails >= 5 then
    update pin_attempts
       set locked_until = now() + interval '15 minutes'
     where cloud_key = p_cloud_key and device = v_dev;
    return 'locked:15';
  end if;

  return '';
end $$;

grant execute on function staff_pin_login(text, text, text) to authenticated;
