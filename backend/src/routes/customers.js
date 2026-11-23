const router = require('express').Router();
const { query } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, id, isEmail } = require('../utils');

const read = allow('sales_manager', 'order_manager');
const write = allow('sales_manager');

function fields(b) {
  const email = str(b, 'email', { max: 150 });
  if (email && !isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  return [str(b, 'name', { required: true, max: 150 }), email, str(b, 'phone', { max: 40 }), str(b, 'address', { max: 300 })];
}

router.get('/', read, wrap(async (_req, res) => {
  const { rows } = await query(
    `select c.*, count(o.id)::int as order_count,
            coalesce(sum(o.total) filter (where o.status <> 'cancelled'), 0) as total_spent
       from customers c left join orders o on o.customer_id = c.id
      group by c.id order by c.name`);
  res.json(rows);
}));

router.post('/', write, wrap(async (req, res) => {
  const { rows } = await query(
    'insert into customers (name, email, phone, address) values ($1,$2,$3,$4) returning *', fields(req.body));
  res.status(201).json(rows[0]);
}));

router.put('/:id', write, wrap(async (req, res) => {
  const { rows } = await query(
    'update customers set name=$1, email=$2, phone=$3, address=$4 where id=$5 returning *',
    [...fields(req.body), id(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, 'Customer not found');
  res.json(rows[0]);
}));

router.delete('/:id', write, wrap(async (req, res) => {
  const { rowCount } = await query('delete from customers where id = $1', [id(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Customer not found');
  res.json({ ok: true });
}));

module.exports = router;
