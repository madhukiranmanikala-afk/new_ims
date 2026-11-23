const router = require('express').Router();
const { query, tx } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, num, id } = require('../utils');

const write = allow('product_manager');

const SELECT = `
  select p.*, c.name as category_name
    from products p left join categories c on c.id = p.category_id`;

function fields(body) {
  return {
    sku: (str(body, 'sku', { required: true, max: 40 }) || '').toUpperCase(),
    name: str(body, 'name', { required: true, max: 150 }),
    category_id: body.category_id ? id(body.category_id, 'category') : null,
    price: num(body, 'price', { required: true, min: 0 }),
    cost: num(body, 'cost', { min: 0, def: 0 }),
    reorder_level: num(body, 'reorder_level', { min: 0, int: true, def: 10 }),
    description: str(body, 'description', { max: 1000 }),
    active: body.active === undefined ? true : !!body.active,
  };
}

// Any signed-in role can read the catalogue.
router.get('/', wrap(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.search) {
    params.push(`%${String(req.query.search).trim()}%`);
    where.push(`(p.name ilike $${params.length} or p.sku ilike $${params.length})`);
  }
  if (req.query.category_id) {
    params.push(id(req.query.category_id, 'category'));
    where.push(`p.category_id = $${params.length}`);
  }
  if (req.query.low === '1') where.push('p.stock <= p.reorder_level');
  if (req.query.active === '1') where.push('p.active = true');
  const { rows } = await query(
    `${SELECT} ${where.length ? 'where ' + where.join(' and ') : ''} order by p.name limit 1000`, params);
  res.json(rows);
}));

router.get('/:id', wrap(async (req, res) => {
  const { rows } = await query(`${SELECT} where p.id = $1`, [id(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, 'Product not found');
  res.json(rows[0]);
}));

router.post('/', write, wrap(async (req, res) => {
  const f = fields(req.body);
  const opening = num(req.body, 'stock', { min: 0, int: true, def: 0 });
  const product = await tx(async (db) => {
    const { rows } = await db.query(
      `insert into products (sku, name, category_id, price, cost, stock, reorder_level, description, active)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [f.sku, f.name, f.category_id, f.price, f.cost, opening, f.reorder_level, f.description, f.active]);
    if (opening > 0) {
      await db.query(
        `insert into stock_movements (product_id, type, quantity, balance, note, user_id)
         values ($1,'in',$2,$2,'Opening stock',$3)`, [rows[0].id, opening, req.user.id]);
    }
    return rows[0];
  });
  const { rows } = await query(`${SELECT} where p.id = $1`, [product.id]);
  res.status(201).json(rows[0]);
}));

// Stock levels are changed only through /api/stock, orders and purchase orders.
router.put('/:id', write, wrap(async (req, res) => {
  const f = fields(req.body);
  const { rowCount } = await query(
    `update products set sku=$1, name=$2, category_id=$3, price=$4, cost=$5, reorder_level=$6,
            description=$7, active=$8, updated_at=now() where id=$9`,
    [f.sku, f.name, f.category_id, f.price, f.cost, f.reorder_level, f.description, f.active, id(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Product not found');
  const { rows } = await query(`${SELECT} where p.id = $1`, [id(req.params.id)]);
  res.json(rows[0]);
}));

router.delete('/:id', write, wrap(async (req, res) => {
  const { rowCount } = await query('delete from products where id = $1', [id(req.params.id)]);
  if (!rowCount) throw new HttpError(404, 'Product not found');
  res.json({ ok: true });
}));

module.exports = router;
