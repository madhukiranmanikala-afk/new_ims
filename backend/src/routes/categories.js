const router = require('express').Router();
const { query } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, id } = require('../utils');

const write = allow('product_manager');

router.get('/', wrap(async (_req, res) => {
  const { rows } = await query(
    `select c.*, count(p.id)::int as product_count
       from categories c left join products p on p.category_id = c.id
      group by c.id order by c.name`);
  res.json(rows);
}));

router.post('/', write, wrap(async (req, res) => {
  const { rows } = await query(
    'insert into categories (name, description) values ($1, $2) returning *',
    [str(req.body, 'name', { required: true, max: 80 }), str(req.body, 'description', { max: 300 })]);
  res.status(201).json(rows[0]);
}));

router.put('/:id', write, wrap(async (req, res) => {
  const { rows } = await query(
    'update categories set name = $1, description = $2 where id = $3 returning *',
    [str(req.body, 'name', { required: true, max: 80 }), str(req.body, 'description', { max: 300 }), id(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, 'Category not found');
  res.json(rows[0]);
}));

router.delete('/:id', write, wrap(async (req, res) => {
  const { rowCount } = await query('delete from categories where id = $1', [id(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Category not found');
  res.json({ ok: true });
}));

module.exports = router;
