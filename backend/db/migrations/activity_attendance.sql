-- =============================================================================
-- Activity History & Attendance migration
-- -----------------------------------------------------------------------------
-- Adds:
--   * branches                     (new master table)
--   * users.employee_id            (EMP0001, EMP0002, ... auto-generated)
--   * users.branch_id              (nullable - Owner can span all branches)
--   * login_activity               (one row per login session)
--   * attendance                   (one row per user per day)
--
-- Safe to run more than once (CREATE ... IF NOT EXISTS / ADD COLUMN IF NOT
-- EXISTS). Nothing existing is dropped, renamed or altered destructively.
--
-- Run from the backend folder (see PART 1 delivery notes).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Branches
-- -----------------------------------------------------------------------------
-- The project has no branches/warehouses table today (checked information_schema
-- for public.branches and public.warehouses), so this migration creates the
-- branches table itself.
create table if not exists branches (
  id         serial primary key,
  name       text not null unique,
  code       text not null unique,
  address    text,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. users: employee_id + branch_id (additive only)
-- -----------------------------------------------------------------------------
alter table users add column if not exists employee_id text;
alter table users add column if not exists branch_id   int references branches(id) on delete set null;

-- Sequential employee IDs shared by the back-fill below and every future insert.
create sequence if not exists users_employee_id_seq as bigint start with 1 increment by 1;

create or replace function assign_employee_id() returns trigger
language plpgsql
as $$
begin
  if new.employee_id is null or btrim(new.employee_id) = '' then
    new.employee_id := 'EMP' || lpad(nextval('users_employee_id_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_users_employee_id on users;
create trigger trg_users_employee_id
  before insert on users
  for each row execute function assign_employee_id();

-- Back-fill existing users in id order, continuing after any IDs already present.
do $$
declare
  v_max int;
  r     record;
begin
  select coalesce(max(substring(employee_id from 4)::int), 0)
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
end;
$$;

alter table users alter column employee_id set not null;
create unique index if not exists ux_users_employee_id on users (employee_id);

-- -----------------------------------------------------------------------------
-- 3. login_activity - one row per login session
-- -----------------------------------------------------------------------------
create table if not exists login_activity (
  id          serial primary key,
  user_id     int not null references users(id) on delete cascade,
  employee_id text,
  role        text,
  branch_id   int references branches(id) on delete set null,
  login_time  timestamptz not null default now(),
  logout_time timestamptz,
  ip_address  text,
  user_agent  text,
  session_id  text not null unique,
  logout_type text check (logout_type in ('manual', 'timeout', 'forced')),
  created_at  timestamptz not null default now()
);

create index if not exists idx_login_activity_user_id    on login_activity (user_id);
create index if not exists idx_login_activity_branch_id  on login_activity (branch_id);
create index if not exists idx_login_activity_login_time on login_activity (login_time desc);

-- -----------------------------------------------------------------------------
-- 4. attendance - one row per user per day
-- -----------------------------------------------------------------------------
create table if not exists attendance (
  id              serial primary key,
  user_id         int not null references users(id) on delete cascade,
  employee_id     text,
  branch_id       int references branches(id) on delete set null,
  attendance_date date not null,
  check_in_time   timestamptz,
  check_out_time  timestamptz,
  total_minutes   integer,
  status          text not null default 'present'
                  check (status in ('present', 'late', 'half_day', 'absent')),
  note            text,
  created_at      timestamptz not null default now(),
  constraint ux_attendance_user_date unique (user_id, attendance_date)
);

create index if not exists idx_attendance_user_id    on attendance (user_id);
create index if not exists idx_attendance_branch_id  on attendance (branch_id);
create index if not exists idx_attendance_date       on attendance (attendance_date desc);

-- -----------------------------------------------------------------------------
-- 5. Seed sample branches + assign existing users
-- -----------------------------------------------------------------------------
insert into branches (name, code, address)
values
  ('Mumbai HQ',       'BR001', 'Andheri East, Mumbai, Maharashtra'),
  ('Delhi Warehouse', 'BR002', 'Okhla Industrial Area, New Delhi'),
  ('Bengaluru Office', 'BR003', 'Whitefield, Bengaluru, Karnataka')
on conflict do nothing;

-- Owner deliberately keeps a NULL branch (they oversee every branch);
-- every other existing user is assigned once, only if they have no branch yet.
update users u
   set branch_id = b.id
  from branches b
 where u.branch_id is null
   and u.role <> 'owner'
   and b.code = case u.role
                  when 'product_manager'  then 'BR002'
                  when 'stock_manager'    then 'BR002'
                  when 'purchase_manager' then 'BR003'
                  else 'BR001'
                end;

-- -----------------------------------------------------------------------------
-- 6. Lock the new tables down for Supabase anon/public access (same pattern as
--    sql/schema.sql). The backend connects with the DB role, which bypasses RLS.
-- -----------------------------------------------------------------------------
alter table branches       enable row level security;
alter table login_activity enable row level security;
alter table attendance     enable row level security;

commit;
