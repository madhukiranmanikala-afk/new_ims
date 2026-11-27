const router = require('express').Router();
const { query } = require('../db');
const { ROLES, allow } = require('../middleware/auth');
const { HttpError, wrap, id } = require('../utils');

/**
 * Activity History + session tracking (Owner only).
 *
 * A session is "active" while logout_time is null and it started less than
 * STALE_HOURS ago. Older open sessions mean the browser was closed or the
 * token expired without a logout - they are reported as "expired"
 * (logout_type "timeout") without ever writing to the rows on a read.
 */

const TZ = 'Asia/Kolkata';
const STALE_HOURS = 12;
const MAX_LIMIT = 200;
const EXPORT_MAX = 20000;

// Owner-only module: allow() with no extra roles lets the owner in and 403s everyone else.
router.use(allow());

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function dateParam(value, name) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !DATE_RE.test(value)) {
    throw new HttpError(400, `${name} must be a date in YYYY-MM-DD format`);
  }
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `${name} is not a valid date`);
  }
  return value;
}

function pageParams(q) {
  const page = Math.max(1, Number.parseInt(q.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(q.limit, 10) || 25));
  return { page, limit, offset: (page - 1) * limit };
}

/** Build the shared WHERE clause for the list and CSV export. */
function activityFilters(q, params) {
  const where = [];
  const push = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (q.user_id !== undefined && q.user_id !== '') {
    where.push(`la.user_id = ${push(id(q.user_id, 'user_id'))}`);
  }
  if (q.employee_id !== undefined && q.employee_id !== '') {
    where.push(`position(lower(${push(String(q.employee_id).trim())}) in lower(coalesce(la.employee_id, ''))) > 0`);
  }
  if (q.role) {
    if (!ROLES.includes(q.role)) throw new HttpError(400, 'role must be a valid role');
    where.push(`la.role = ${push(q.role)}`);
  }
  if (q.branch_id !== undefined && q.branch_id !== '') {
    where.push(`la.branch_id = ${push(id(q.branch_id, 'branch_id'))}`);
  }

  const from = dateParam(q.date_from, 'date_from');
  if (from) where.push(`(la.login_time at time zone '${TZ}')::date >= ${push(from)}::date`);
  const to = dateParam(q.date_to, 'date_to');
  if (to) where.push(`(la.login_time at time zone '${TZ}')::date <= ${push(to)}::date`);

  if (q.status) {
    if (!['active', 'ended', 'expired'].includes(q.status)) {
      throw new HttpError(400, 'status must be active, ended or expired');
    }
    if (q.status === 'active') {
      where.push(`la.logout_time is null and la.login_time >= now() - interval '${STALE_HOURS} hours'`);
    } else if (q.status === 'expired') {
      where.push(`la.logout_time is null and la.login_time < now() - interval '${STALE_HOURS} hours'`);
    } else {
      where.push('la.logout_time is not null');
    }
  }

  const search = typeof q.search === 'string' ? q.search.trim().toLowerCase() : '';
  if (search) {
    const p = push(search);
    where.push(`(position(${p} in lower(u.name)) > 0
                 or position(${p} in lower(coalesce(la.employee_id, ''))) > 0
                 or position(${p} in lower(u.email)) > 0)`);
  }

  return where;
}

const SELECT_COLUMNS = `
  select la.id,
         la.user_id,
         coalesce(la.employee_id, u.employee_id) as employee_id,
         u.name,
         u.email,
         la.role,
         la.branch_id,
         b.name as branch_name,
         la.login_time,
         la.logout_time,
         la.ip_address,
         la.user_agent,
         case
           when la.logout_time is not null then 'ended'
           when la.login_time < now() - interval '${STALE_HOURS} hours' then 'expired'
           else 'active'
         end as status,
         case
           when la.logout_time is null and la.login_time < now() - interval '${STALE_HOURS} hours' then 'timeout'
           else la.logout_type
         end as logout_type,
         to_char(la.login_time at time zone '${TZ}', 'DD Mon YYYY, HH12:MI AM') as login_time_local,
         to_char(la.logout_time at time zone '${TZ}', 'DD Mon YYYY, HH12:MI AM') as logout_time_local,
         greatest(0, floor(extract(epoch from (
           coalesce(
             la.logout_time,
             case when la.login_time < now() - interval '${STALE_HOURS} hours'
                  then la.login_time + interval '${STALE_HOURS} hours'
                  else now() end
           ) - la.login_time
         )) / 60))::int as duration_minutes
    from login_activity la
    join users u on u.id = la.user_id
    left join branches b on b.id = la.branch_id`;

const FROM_JOINS = ` from login_activity la
  join users u on u.id = la.user_id
  left join branches b on b.id = la.branch_id`;

/** GET /api/activity - paginated login/logout history with filters. */
router.get('/', wrap(async (req, res) => {
  const { page, limit, offset } = pageParams(req.query);
  const params = [];
  const where = activityFilters(req.query, params);
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';

  const total = (await query(`select count(*)::int as n${FROM_JOINS}${whereSql}`, params)).rows[0].n;

  const rows = (await query(
    `${SELECT_COLUMNS}${whereSql} order by la.login_time desc, la.id desc limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, limit, offset]
  )).rows;

  res.json({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)), rows });
}));

/** GET /api/activity/summary - today's headline numbers (Asia/Kolkata day). */
router.get('/summary', wrap(async (_req, res) => {
  const { rows } = await query(`
    select
      (select count(distinct user_id)::int from login_activity
        where logout_time is null and login_time >= now() - interval '${STALE_HOURS} hours') as online_now,
      (select count(*)::int from login_activity
        where (login_time at time zone '${TZ}')::date = (now() at time zone '${TZ}')::date) as logins_today,
      (select count(*)::int from attendance
        where attendance_date = (now() at time zone '${TZ}')::date and check_in_time is not null) as checkins_today,
      (select count(*)::int from attendance
        where attendance_date = (now() at time zone '${TZ}')::date and status = 'late') as late_arrivals,
      (select count(distinct user_id)::int from login_activity
        where logout_time is null and login_time < now() - interval '${STALE_HOURS} hours') as expired_sessions`);

  res.json({ ...rows[0], server_time: new Date().toISOString() });
}));

/** GET /api/activity/branches - branch options for the filter bar. */
router.get('/branches', wrap(async (_req, res) => {
  const { rows } = await query('select id, name, code, is_active from branches order by name');
  res.json(rows);
}));

const csvCell = (value) => `"${(value === null || value === undefined ? '' : String(value)).replace(/"/g, '""')}"`;

/** GET /api/activity/export - CSV of the filtered history (no pagination). */
router.get('/export', wrap(async (req, res) => {
  const params = [];
  const where = activityFilters(req.query, params);
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';

  const { rows } = await query(
    `${SELECT_COLUMNS}${whereSql} order by la.login_time desc, la.id desc limit ${EXPORT_MAX}`,
    params
  );

  const header = ['Employee ID', 'Name', 'Role', 'Branch', 'Login Time (IST)', 'Logout Time (IST)', 'Duration (minutes)', 'Status'];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([r.employee_id, r.name, r.role, r.branch_name, r.login_time_local, r.logout_time_local, r.duration_minutes, r.status]
      .map(csvCell).join(','));
  }

  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="activity-history-${stamp}.csv"`);
  res.send(`\uFEFF${lines.join('\r\n')}`);
}));

module.exports = router;
