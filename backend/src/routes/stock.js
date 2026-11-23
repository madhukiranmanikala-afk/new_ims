const router = require('express').Router();
const { query, tx } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, num, id } = require('../utils');

const access = allow('stock_manager');

router.get('/movements', access, wrap(async (req, res) => {
  const params = [];
  let where = '';
  if (req.query.product_id) {
    params.push(id(req.query.product_id, 'product'));
    where = 'where m.product_id = $1';
  }
  const { rows } = await query(
    `select m.*, p.name as product_name, p.sku, u.name as user_name
       from stock_movements m
       join products p on p.id = m.product_id
       left join users u on u.id = m.user_id
       ${where}
      order by m.created_at desc, m.id desc limit 200`, params);
  res.json(rows);
}));

/**
 * Adjust stock.  type: 'in' (add), 'out' (remove) or 'set' (count correction to an exact number).
 */
router.post('/adjust', access, wrap(async (req, res) => {
  const productId = id(req.body.product_id, 'product');
  const type = req.body.type;
  if (!['in', 'out', 'set'].includes(type)) throw new HttpError(400, 'type must be in, out or set');
  const quantity = num(req.body, 'quantity', { required: true, min: type === 'set' ? 0 : 1, int: true });
  const note = str(req.body, 'note', { max: 300 });

  const product = await tx(async (db) => {
    const { rows } = await db.query('select id, stock from products where id = $1 for update', [productId]);
    if (!rows[0]) throw new HttpError(404, 'Product not found');
    const current = rows[0].stock;
    const balance = type === 'in' ? current + quantity : type === 'out' ? current - quantity : quantity;
    if (balance < 0) throw new HttpError(409, `Only ${current} in stock. You cannot remove ${quantity}.`);
    await db.query('update products set stock = $1, updated_at = now() where id = $2', [balance, productId]);
    await db.query(
      `insert into stock_movements (product_id, type, quantity, balance, note, user_id)
       values ($1,$2,$3,$4,$5,$6)`, [productId, type, quantity, balance, note, req.user.id]);
    return { id: productId, stock: balance };
  });
  res.json(product);
}));

module.exports = router;
