const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query } = require('../db');
const { ROLES, allow } = require('../middleware/auth');
const { HttpError, wrap, str, id, isEmail } = require('../utils');

// Owner only (the owner passes every allow() check; no other role is listed).
router.use(allow());

const COLUMNS = 'id, name, email, role, active, created_at';

function fields(b, { passwordRequired }) {
  const email = (str(b, 'email', { required: true, max: 150 }) || '').toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const role = b.role;
  if (!ROLES.includes(role)) throw new HttpError(400, 'Choose a valid role');
  const password = typeof b.password === 'string' ? b.password : '';
  if ((passwordRequired || password) && password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters');
  }
  return { name: str(b, 'name', { required: true, max: 100 }), email, role, password, active: b.active === undefined ? true : !!b.active };
}

router.get('/', wrap(async (_req, res) => {
  const { rows } = await query(`select ${COLUMNS} from users order by created_at, id`);
  res.json(rows);
}));

router.post('/', wrap(async (req, res) => {
  const f = fields(req.body, { passwordRequired: true });
  const hash = await bcrypt.hash(f.password, 10);
  const branchId = req.body.branch_id || (f.role === 'purchase_manager' ? 3 : (['product_manager', 'stock_manager'].includes(f.role) ? 2 : 1));
  const { rows } = await query(
    `insert into users (name, email, password_hash, role, active, branch_id) values ($1,$2,$3,$4,$5,$6) returning ${COLUMNS}`,
    [f.name, f.email, hash, f.role, f.active, branchId]);
  res.status(201).json(rows[0]);
}));

router.put('/:id', wrap(async (req, res) => {
  const userId = id(req.params.id);
  const f = fields(req.body, { passwordRequired: false });
  if (userId === req.user.id && (f.role !== 'owner' || !f.active)) {
    throw new HttpError(400, 'You cannot remove your own owner access or disable your own account');
  }
  const hash = f.password ? await bcrypt.hash(f.password, 10) : null;
  const { rows } = await query(
    `update users set name=$1, email=$2, role=$3, active=$4, password_hash = coalesce($5, password_hash)
      where id=$6 returning ${COLUMNS}`,
    [f.name, f.email, f.role, f.active, hash, userId]);
  if (!rows[0]) throw new HttpError(404, 'User not found');
  res.json(rows[0]);
}));

router.delete('/:id', wrap(async (req, res) => {
  const userId = id(req.params.id);
  if (userId === req.user.id) throw new HttpError(400, 'You cannot delete your own account');
  const { rowCount } = await query('delete from users where id = $1', [userId]);
  if (!rowCount) throw new HttpError(404, 'User not found');
  res.json({ ok: true });
}));

module.exports = router;
