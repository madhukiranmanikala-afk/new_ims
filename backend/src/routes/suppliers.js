const router = require('express').Router();
const { query } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, id, isEmail } = require('../utils');

const access = allow('purchase_manager');

function fields(b) {
  const email = str(b, 'email', { max: 150 });
  if (email && !isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  return [
    str(b, 'name', { required: true, max: 150 }),
    str(b, 'contact_person', { max: 100 }),
    email,
    str(b, 'phone', { max: 40 }),
    str(b, 'address', { max: 300 }),
  ];
}

router.get('/', access, wrap(async (_req, res) => {
  const { rows } = await query(
    `select s.*, count(po.id)::int as order_count
       from suppliers s left join purchase_orders po on po.supplier_id = s.id
      group by s.id order by s.name`);
  res.json(rows);
}));

router.post('/', access, wrap(async (req, res) => {
  const { rows } = await query(
    'insert into suppliers (name, contact_person, email, phone, address) values ($1,$2,$3,$4,$5) returning *',
    fields(req.body));
  res.status(201).json(rows[0]);
}));

router.put('/:id', access, wrap(async (req, res) => {
  const { rows } = await query(
    `update suppliers set name=$1, contact_person=$2, email=$3, phone=$4, address=$5 where id=$6 returning *`,
    [...fields(req.body), id(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, 'Supplier not found');
  res.json(rows[0]);
}));

router.delete('/:id', access, wrap(async (req, res) => {
  const { rowCount } = await query('delete from suppliers where id = $1', [id(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Supplier not found');
  res.json({ ok: true });
}));

module.exports = router;
