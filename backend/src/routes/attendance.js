const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { query } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, id } = require('../utils');

/**
 * Attendance.
 *
 * - Owner: GET /api/attendance (all users, filterable)
 * - Every role: GET /today, GET /my, POST /check-in, POST /check-out
 *
 * All dates/times are decided by the server. Timestamps are stored in UTC and
 * interpreted in Asia/Kolkata; the client never sends its own clock.
 */

const TZ = 'Asia/Kolkata';
const MAX_LIMIT = 200;
const OPEN_RECORD_NOTE = 'Auto closed';

const TODAY = `(now() at time zone '${TZ}')::date`;
const LATE_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATUSES = ['present', 'late', 'half_day', 'absent'];

/** LATE_AFTER comes from .env (e.g. 09:30) and is validated on every call. */
const lateAfter = () => (LATE_RE.test(process.env.LATE_AFTER || '') ? process.env.LATE_AFTER : '09:30');

/** Accept only real calendar dates (rejects e.g. 2026-13-01). */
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

const punchLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `user:${req.user.id}`,
  message: { error: 'Too many check-in/check-out attempts. Please wait a minute and try again.' },
});

async function loadSelf(userId) {
  const { rows } = await query(
    `select u.id, u.name, u.employee_id, u.role, u.branch_id, u.active, b.name as branch_name
       from users u
       left join branches b on b.id = u.branch_id
      where u.id = $1`,
    [userId]
  );
  const u = rows[0];
  if (!u) throw new HttpError(401, 'Account not available');
  if (!u.active) throw new HttpError(403, 'This account has been disabled');
  return u;
}

async function selfWithBranch(userId) {
  const u = await loadSelf(userId);
  if (!u.branch_id) {
    const def = (await query('select id, name from branches where is_active order by id limit 1')).rows[0];
    if (def) {
      u.branch_id = def.id;
      u.branch_name = def.name;
      await query('update users set branch_id = $1 where id = $2 and branch_id is null', [def.id, u.id]);
    }
  }
  return u;
}

async function localTime(ts) {
  const { rows } = await query(`select to_char($1 at time zone '${TZ}', 'HH12:MI AM') as t`, [ts]);
  return rows[0].t;
}

/** A new day may start while yesterday's record is still open (the user forgot
 *  to check out). Close it at 23:59 Asia/Kolkata and flag it with a note.
 */
async function autoClosePreviousDays(userId) {
  await query(
    `update attendance
        set check_out_time = ((attendance_date + time '23:59') at time zone '${TZ}'),
            total_minutes = greatest(0, floor(extract(epoch from (
              ((attendance_date + time '23:59') at time zone '${TZ}') - check_in_time
            )) / 60))::int,
            note = case
                     when note is null or note = '' then '${OPEN_RECORD_NOTE}'
                     when position('${OPEN_RECORD_NOTE}' in note) > 0 then note
                     else note || ' | ${OPEN_RECORD_NOTE}'
                   end
      where user_id = $1
    and check_out_time is null
    and attendance_date < ${TODAY}`,
    [userId]
  );
}

/** GET /api/attendance/today - state for the top-bar widget. */
router.get('/today', wrap(async (req, res) => {
  const { rows } = await query(
    `select u.id as user_id,
            u.employee_id,
            u.role,
            u.branch_id,
            b.name as branch_name,
            a.id as attendance_id,
            to_char(a.attendance_date, 'YYYY-MM-DD') as attendance_date,
            to_char(${TODAY}, 'YYYY-MM-DD') as today_date,
            a.check_in_time,
            a.check_out_time,
            a.total_minutes,
            a.status as attendance_status
       from users u
       left join branches b on b.id = u.branch_id
       left join attendance a
              on a.user_id = u.id
             and a.attendance_date = ${TODAY}
      where u.id = $1`,
    [req.user.id]
  );

  const r = rows[0];
  if (!r) throw new HttpError(404, 'User not found');

  let branchId = r.branch_id;
  let branchName = r.branch_name;
  if (!branchId) {
    const def = (await query('select id, name from branches where is_active order by id limit 1')).rows[0];
    if (def) {
      branchId = def.id;
      branchName = r.role === 'owner' ? 'Head Office' : def.name;
    }
  }

  const status = !r.attendance_id ? 'not_checked_in' : (r.check_out_time ? 'checked_out' : 'checked_in');

  res.json({
    date: r.attendance_date || r.today_date,
    status,
    employee_id: r.employee_id,
    role: r.role,
    branch_id: branchId,
    branch_name: branchName,
    check_in_time: r.check_in_time,
    check_out_time: r.check_out_time,
    total_minutes: r.total_minutes,
    attendance_status: r.attendance_status || null,
    late_after: lateAfter(),
    can_check_in: !r.attendance_id,
    server_time: new Date().toISOString(),
  });
}));

/** GET /api/attendance/my - the signed-in user's own history. */
router.get('/my', wrap(async (req, res) => {
  const days = Math.min(90, Math.max(1, Number.parseInt(req.query.days, 10) || 30));
  const { rows } = await query(
    `select a.id,
            a.employee_id,
            a.branch_id,
            b.name as branch_name,
            to_char(a.attendance_date, 'YYYY-MM-DD') as attendance_date,
            a.check_in_time,
            a.check_out_time,
            a.total_minutes,
            case when a.total_minutes is null then null
                 else round(a.total_minutes::numeric / 60, 2) end as hours,
            a.status,
            a.note
       from attendance a
       left join branches b on b.id = a.branch_id
      where a.user_id = $1
        and a.attendance_date >= ${TODAY} - ($2::int - 1)
      order by a.attendance_date desc, a.id desc`,
    [req.user.id, days]
  );
  res.json({ days, rows });
}));

/** POST /api/attendance/check-in */
router.post('/check-in', punchLimiter, wrap(async (req, res) => {
  const u = await selfWithBranch(req.user.id);
  const late = lateAfter();

  await autoClosePreviousDays(u.id);

  const existing = (await query(
    `select check_in_time from attendance
      where user_id = $1 and attendance_date = ${TODAY}`,
    [u.id]
  )).rows[0];

  if (existing) {
    throw new HttpError(409, `Already checked in at ${await localTime(existing.check_in_time)}`);
  }

  try {
    const { rows } = await query(
      `insert into attendance (user_id, employee_id, branch_id, attendance_date, check_in_time, status)
       values ($1, $2, $3, ${TODAY}, now(),
              case when (now() at time zone '${TZ}')::time > $4::time then 'late' else 'present' end)
       returning id, user_id, employee_id, branch_id,
                 to_char(attendance_date, 'YYYY-MM-DD') as attendance_date,
                 check_in_time, check_out_time, total_minutes, status, note`,
      [u.id, u.employee_id, u.branch_id, late]
    );
    res.status(201).json({ ...rows[0], name: u.name, branch_name: u.branch_name, late_after: late });
  } catch (err) {
    // Double click / two tabs racing on the unique (user_id, attendance_date).
    if (err.code === '23505') throw new HttpError(409, 'Already checked in today');
    throw err;
  }
}));

/** POST /api/attendance/check-out */
router.post('/check-out', punchLimiter, wrap(async (req, res) => {
  const u = await loadSelf(req.user.id);

  const today = (await query(
    `select id, check_in_time, check_out_time from attendance
      where user_id = $1 and attendance_date = ${TODAY}`,
    [u.id]
  )).rows[0];

  if (!today) throw new HttpError(400, 'You have not checked in today. Please check in first.');
  if (today.check_out_time) {
    throw new HttpError(400, `Already checked out at ${await localTime(today.check_out_time)}`);
  }

  const { rows } = await query(
    `update attendance
        set check_out_time = now(),
            total_minutes = greatest(0, floor(extract(epoch from (now() - check_in_time)) / 60))::int
      where id = $1 and check_out_time is null
      returning id, user_id, employee_id, branch_id,
                to_char(attendance_date, 'YYYY-MM-DD') as attendance_date,
                check_in_time, check_out_time, total_minutes, status, note`,
    [today.id]
  );

  if (!rows[0]) throw new HttpError(409, 'Already checked out today');
  res.json({ ...rows[0], name: u.name, branch_name: u.branch_name });
}));

/** GET /api/attendance - Owner-only list of everyone's attendance. */
router.get('/', allow(), wrap(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
  const offset = (page - 1) * limit;

  const params = [];
  const push = (value) => {
    params.push(value);
    return `$${params.length}`;
  };
  const where = [];

  if (req.query.user_id !== undefined && req.query.user_id !== '') {
    where.push(`a.user_id = ${push(id(req.query.user_id, 'user_id'))}`);
  }
  if (req.query.employee_id !== undefined && req.query.employee_id !== '') {
    where.push(`position(lower(${push(String(req.query.employee_id).trim())}) in lower(coalesce(a.employee_id, u.employee_id, ''))) > 0`);
  }
  if (req.query.branch_id !== undefined && req.query.branch_id !== '') {
    where.push(`a.branch_id = ${push(id(req.query.branch_id, 'branch_id'))}`);
  }
  if (req.query.status) {
    if (!STATUSES.includes(req.query.status)) {
      throw new HttpError(400, 'status must be present, late, half_day or absent');
    }
    where.push(`a.status = ${push(req.query.status)}`);
  }

  const fromJoins = ` from attendance a
    join users u on u.id = a.user_id
    left join branches b on b.id = a.branch_id`;
  const whereSql = where.length ? ` where ${where.join(' and ')}` : '';

  const total = (await query(`select count(*)::int as n${fromJoins}${whereSql}`, params)).rows[0].n;

  const { rows } = await query(
    `select a.id,
            a.user_id,
            coalesce(a.employee_id, u.employee_id) as employee_id,
            u.name,
            u.role,
            a.branch_id,
            b.name as branch_name,
            to_char(a.attendance_date, 'YYYY-MM-DD') as attendance_date,
            a.check_in_time,
            a.check_out_time,
            a.total_minutes,
            case when a.total_minutes is null then null
                 else round(a.total_minutes::numeric / 60, 2) end as hours,
            a.status,
            a.note
       ${fromJoins}${whereSql}
      order by a.attendance_date desc, a.check_in_time desc nulls last, a.id desc
      limit $${params.length + 1} offset $${params.length + 2}`,
    [...params, limit, offset]
  );

  res.json({
    page,
    limit,
    total,
    pages: Math.max(1, Math.ceil(total / limit)),
    rows
  });
}));

module.exports = router;