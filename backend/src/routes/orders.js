const router = require('express').Router();
const { query, tx } = require('../db');
const { allow } = require('../middleware/auth');
const { HttpError, wrap, str, id, items } = require('../utils');

const read = allow('sales_manager', 'order_manager');
const create = allow('sales_manager');
const update = allow('sales_manager', 'order_manager');

const NEXT = {
  new: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

router.get('/', read, wrap(async (req, res) => {
  const params = [];
  let where = '';
  if (req.query.status) {
    params.push(String(req.query.status));
    where = 'where o.status = $1';
  }
  const { rows } = await query(
    `select o.*, c.name as customer_name, u.name as created_by_name,
            (select coalesce(sum(quantity),0)::int from order_items i where i.order_id = o.id) as unit_count
       from orders o
       join customers c on c.id = o.customer_id
       left join users u on u.id = o.created_by
       ${where}
      order by o.created_at desc, o.id desc limit 300`, params);
  res.json(rows);
}));

router.get('/:id', read, wrap(async (req, res) => {
  const orderId = id(req.params.id);
  const { rows } = await query(
    `select o.*, c.name as customer_name from orders o
       join customers c on c.id = o.customer_id where o.id = $1`, [orderId]);
  if (!rows[0]) throw new HttpError(404, 'Order not found');
  const lines = await query(
    `select i.*, p.name as product_name, p.sku from order_items i
       join products p on p.id = i.product_id where i.order_id = $1 order by i.id`, [orderId]);
  res.json({ ...rows[0], items: lines.rows });
}));

/** Creates the order, takes the stock out and logs the movement - all in one transaction. */
router.post('/', create, wrap(async (req, res) => {
  const customerId = id(req.body.customer_id, 'customer');
  const lines = items(req.body.items);
  const notes = str(req.body, 'notes', { max: 500 });

  const created = await tx(async (db) => {
    const cust = await db.query('select id from customers where id = $1', [customerId]);
    if (!cust.rows[0]) throw new HttpError(404, 'Customer not found');

    const priced = [];
    // Lock rows in a stable order to avoid deadlocks between concurrent orders.
    for (const l of [...lines].sort((a, b) => a.product_id - b.product_id)) {
      const { rows } = await db.query(
        'select id, name, price, stock, active from products where id = $1 for update', [l.product_id]);
      const p = rows[0];
      if (!p) throw new HttpError(404, `Product #${l.product_id} not found`);
      if (!p.active) throw new HttpError(409, `${p.name} is not available for sale`);
      if (p.stock < l.quantity) throw new HttpError(409, `Not enough stock for ${p.name} (${p.stock} left)`);
      priced.push({ ...l, unit_price: p.price, balance: p.stock - l.quantity });
    }
    const total = priced.reduce((s, l) => s + l.quantity * l.unit_price, 0);
    const { rows } = await db.query(
      'insert into orders (customer_id, total, notes, created_by) values ($1,$2,$3,$4) returning id',
      [customerId, total, notes, req.user.id]);
    const orderId = rows[0].id;
    for (const l of priced) {
      await db.query(
        'insert into order_items (order_id, product_id, quantity, unit_price) values ($1,$2,$3,$4)',
        [orderId, l.product_id, l.quantity, l.unit_price]);
      await db.query('update products set stock = $1, updated_at = now() where id = $2', [l.balance, l.product_id]);
      await db.query(
        `insert into stock_movements (product_id, type, quantity, balance, note, user_id)
         values ($1,'out',$2,$3,$4,$5)`, [l.product_id, l.quantity, l.balance, `Order #${orderId}`, req.user.id]);
    }
    return { id: orderId, total };
  });
  res.status(201).json(created);
}));

/** new -> processing -> shipped -> delivered. Cancelling puts the stock back. */
router.patch('/:id/status', update, wrap(async (req, res) => {
  const orderId = id(req.params.id);
  const status = req.body.status;
  if (req.user.role === 'sales_manager' && status !== 'cancelled') {
    throw new HttpError(403, 'Sales managers can only cancel orders');
  }

  const result = await tx(async (db) => {
    const { rows } = await db.query('select id, status from orders where id = $1 for update', [orderId]);
    const order = rows[0];
    if (!order) throw new HttpError(404, 'Order not found');
    if (!NEXT[order.status].includes(status)) {
      throw new HttpError(409, `A ${order.status} order cannot be changed to ${status}`);
    }
    if (status === 'cancelled') {
      const lines = await db.query('select product_id, quantity from order_items where order_id = $1', [orderId]);
      for (const l of lines.rows) {
        const upd = await db.query(
          'update products set stock = stock + $1, updated_at = now() where id = $2 returning stock',
          [l.quantity, l.product_id]);
        await db.query(
          `insert into stock_movements (product_id, type, quantity, balance, note, user_id)
           values ($1,'in',$2,$3,$4,$5)`,
          [l.product_id, l.quantity, upd.rows[0].stock, `Order #${orderId} cancelled`, req.user.id]);
      }
    }
    await db.query('update orders set status = $1 where id = $2', [status, orderId]);
    return { id: orderId, status };
  });
  res.json(result);
}));

module.exports = router;
