const router = require('express').Router();
const { query, tx } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, num, id, items } = require('../utils');

const access = allow('purchase_manager');

const NEXT = { pending: ['approved', 'cancelled'], approved: ['received', 'cancelled'], received: [], cancelled: [] };

router.get('/', access, wrap(async (req, res) => {
  const params = [];
  let where = '';
  if (req.query.status) {
    params.push(String(req.query.status));
    where = 'where po.status = $1';
  }
  const { rows } = await query(
    `select po.*, s.name as supplier_name, u.name as created_by_name,
            (select count(*)::int from purchase_order_items i where i.purchase_order_id = po.id) as item_count
       from purchase_orders po
       join suppliers s on s.id = po.supplier_id
       left join users u on u.id = po.created_by
       ${where}
      order by po.created_at desc, po.id desc limit 300`, params);
  res.json(rows);
}));

router.get('/:id', access, wrap(async (req, res) => {
  const poId = id(req.params.id);
  const { rows } = await query(
    `select po.*, s.name as supplier_name from purchase_orders po
       join suppliers s on s.id = po.supplier_id where po.id = $1`, [poId]);
  if (!rows[0]) throw new HttpError(404, 'Purchase order not found');
  const lines = await query(
    `select i.*, p.name as product_name, p.sku from purchase_order_items i
       join products p on p.id = i.product_id where i.purchase_order_id = $1 order by i.id`, [poId]);
  res.json({ ...rows[0], items: lines.rows });
}));

router.post('/', access, wrap(async (req, res) => {
  const supplierId = id(req.body.supplier_id, 'supplier');
  const lines = items(req.body.items, 'unit_cost');
  const notes = str(req.body, 'notes', { max: 500 });

  const created = await tx(async (db) => {
    const sup = await db.query('select id from suppliers where id = $1', [supplierId]);
    if (!sup.rows[0]) throw new HttpError(404, 'Supplier not found');

    const priced = [];
    for (const l of lines) {
      const { rows } = await db.query('select id, cost from products where id = $1', [l.product_id]);
      if (!rows[0]) throw new HttpError(404, `Product #${l.product_id} not found`);
      priced.push({ ...l, unit_cost: l.unit_cost ?? rows[0].cost });
    }
    const total = priced.reduce((s, l) => s + l.quantity * l.unit_cost, 0);
    const { rows } = await db.query(
      `insert into purchase_orders (supplier_id, total, notes, created_by)
       values ($1,$2,$3,$4) returning id`, [supplierId, total, notes, req.user.id]);
    for (const l of priced) {
      await db.query(
        `insert into purchase_order_items (purchase_order_id, product_id, quantity, unit_cost)
         values ($1,$2,$3,$4)`, [rows[0].id, l.product_id, l.quantity, l.unit_cost]);
    }
    return rows[0];
  });
  res.status(201).json(created);
}));

/** pending -> approved -> received (adds the stock) ; pending/approved -> cancelled */
router.patch('/:id/status', access, wrap(async (req, res) => {
  const poId = id(req.params.id);
  const status = req.body.status;

  const result = await tx(async (db) => {
    const { rows } = await db.query('select id, status from purchase_orders where id = $1 for update', [poId]);
    const po = rows[0];
    if (!po) throw new HttpError(404, 'Purchase order not found');
    if (!NEXT[po.status].includes(status)) {
      throw new HttpError(409, `A ${po.status} order cannot be changed to ${status}`);
    }
    if (status === 'received') {
      const lines = await db.query(
        'select product_id, quantity from purchase_order_items where purchase_order_id = $1', [poId]);
      for (const l of lines.rows) {
        const upd = await db.query(
          'update products set stock = stock + $1, updated_at = now() where id = $2 returning stock',
          [l.quantity, l.product_id]);
        await db.query(
          `insert into stock_movements (product_id, type, quantity, balance, note, user_id)
           values ($1,'in',$2,$3,$4,$5)`,
          [l.product_id, l.quantity, upd.rows[0].stock, `Purchase order #${poId} received`, req.user.id]);
      }
    }
    await db.query(
      `update purchase_orders set status = $1, received_at = case when $1 = 'received' then now() else received_at end
        where id = $2`, [status, poId]);
    return { id: poId, status };
  });
  res.json(result);
}));

module.exports = router;
