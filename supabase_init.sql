-- =============================================================================
-- Supabase Database Initialization for Attendance Widget
-- =============================================================================
-- Run this script in the Supabase SQL editor to fix the attendance widget.
-- If the branches/employees tables are already populated, only run the
-- "Verify/fix user branch assignments" section.
-- =============================================================================

-- 1. Create branches table (if not exists)
create table if not exists branches (
  id         serial primary key,
  name       text not null unique,
  code       text not null unique,
  address    text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- 1b. Insert sample branches (only if table is empty)
insert into branches (name, code, address)
values
  ('Mumbai HQ',       'BR001', 'Andheri East, Mumbai, Maharashtra'),
  ('Delhi Warehouse', 'BR002', 'Okhla Industrial Area, New Delhi'),
  ('Bengaluru Office', 'BR003', 'Whitefield, Bengaluru, Karnataka')
on conflict do nothing;

-- 2. Add employee_id column to users (if not exists)
alter table users add column if not exists employee_id text;

-- 3. Add branch_id column to users (if not exists)
alter table users add column if not exists branch_id int references branches(id) on delete set null;

-- 4. Create sequence for employee IDs (if not exists)
create sequence if not exists users_employee_id_seq as bigint start with 1 increment by 1;

-- 5. Create trigger function for auto-generating employee_id
create or replace function assign_employee_id() returns trigger
language plpgsql
as $$
begin
  if new.employee_id is null or btrim(new.employee_id) = '' then
    new.employee_id := 'EMP' || lpad(nextval('users_employee_id_seq')::text, 4, '0');
  end if;
  return new;
end
$$;

-- 6. Create trigger on users table
drop trigger if exists trg_users_employee_id on users;
create trigger trg_users_employee_id
  before insert on users
  for each row execute function assign_employee_id();

-- 7. Back-fill employee_id for existing users without one
do $$
declare
  v_max int;
  r record;
begin
  select coalesce(max(cast(substring(employee_id from 4) as int)), 0)
    into v_max
    from users
   where employee_id ~ '^EMP[0-9]+$';

  if v_max > 0 then
    perform setval('users_employee_id_seq', v_max, true);
  end if;

  for r in select id from users where employee_id is null order by id loop
    update users
       set employee_id = 'EMP' || lpad(nextval('users_employee_id_seq')::text, 4, '0')
     where id = r.id;
  end loop;
end
$$;

-- 8. Make employee_id not null (skip if some are still null)
do $$
begin
  alter table users alter column employee_id set not null;
exception when others then null;
end
$$;

-- 9. Create unique index on employee_id (if not exists)
create unique index if not exists ux_users_employee_id on users (employee_id);

-- 10. Verify/fix user branch assignments
--    Assign default branches based on role (same logic as the migration)
do $$
declare
  r record;
begin
  for r in select id, role from users where role <> 'owner' and branch_id is null loop
    update users
       set branch_id = case r.role
                         when 'product_manager'  then 2     -- BR002 - Delhi Warehouse
                         when 'stock_manager'    then 2     -- BR002 - Delhi Warehouse
                         when 'purchase_manager' then 3     -- BR003 - Bengaluru Office
                         when 'sales_manager'    then 1     -- BR001 - Mumbai HQ
                         when 'order_manager'    then 1     -- BR001 - Mumbai HQ
                         else 1  -- BR001 - Mumbai HQ (default)
                       end
     where id = r.id;
  end loop;
end
$$;

-- 11. Final verification
select '=== BRANCHES ===' as section;
select * from branches order by name;

select '=== USERS (with branch assignments) ===' as section;
select u.id, u.name, u.role, u.branch_id,
  case when u.branch_id is null then 'No branch'
       when u.branch_id = 1 then 'Mumbai HQ'
       when u.branch_id = 2 then 'Delhi Warehouse'
       when u.branch_id = 3 then 'Bengaluru Office'
       else 'Unknown (' || u.branch_id || ')' end as branch_name
from users u order by u.id;

select '=== SAMPLE ATTENDANCE QUERY ===' as section;
-- Show today's attendance status for each user
select u.id, u.name, u.role, u.branch_id,
  case when a.attendance_id is null then 'not_checked_in'
       when a.check_out_time is not null then 'checked_out'
       else 'checked_in' end as status,
  to_char(a.check_in_time, 'HH24:MI') as check_in_time,
  to_char(a.check_out_time, 'HH24:MI') as check_out_time
from users u
left join attendance a on a.user_id = u.id
  and a.attendance_date = (now() at time zone 'Asia/Kolkata')::date
order by u.id;