const router = require('express').Router();
const { query } = require('../db');
const { wrap } = require('../utils');

/**
 * Every role gets its own dashboard. The API returns a neutral description
 * (kpis / charts / tables) and the frontend draws it.
 *
 *  kpi    { label, value, kind: 'money'|'number'|'text', hint?, tone?: 'good'|'warn'|'bad'|'info', link? }
 *  chart  { title, type: 'line'|'bar'|'doughnut'|'hbar', labels[], datasets: [{label, data[]}], money? }
 *  table  { title, link?, columns: [{key,label,kind?}], rows[] }
 */

const one = async (sql, params) => (await query(sql, params)).rows[0];
const many = async (sql, params) => (await query(sql, params)).rows;

const salesByDay = (days = 14) => many(
  `select to_char(d, 'DD Mon') as label,
          coalesce(sum(o.total), 0) as revenue,
          count(o.id)::int as orders
     from generate_series(current_date - ($1::int - 1), current_date, interval '1 day') d
     left join orders o on o.created_at::date = d::date and o.status <> 'cancelled'
    group by d order by d`, [days]);

const topProducts = () => many(
  `select p.name, sum(oi.quantity)::int as units, sum(oi.quantity * oi.unit_price) as revenue
     from order_items oi
     join orders o on o.id = oi.order_id and o.status <> 'cancelled'
     join products p on p.id = oi.product_id
    group by p.name order by revenue desc limit 6`);

const ordersByStatus = () => many(
  `select status, count(*)::int as count from orders group by status order by count desc`);

const lowStock = (limit = 6) => many(
  `select p.id, p.sku, p.name, p.stock, p.reorder_level, c.name as category
     from products p left join categories c on c.id = p.category_id
    where p.active and p.stock <= p.reorder_level
    order by (p.stock::float / greatest(p.reorder_level, 1)), p.name limit $1`, [limit]);

const stockByCategory = () => many(
  `select coalesce(c.name, 'Uncategorised') as name, coalesce(sum(p.stock), 0)::int as units,
          coalesce(sum(p.stock * p.cost), 0) as value
     from products p left join categories c on c.id = p.category_id
    group by c.name order by units desc`);

const recentOrders = (limit = 6) => many(
  `select o.id, c.name as customer, o.total, o.status, o.created_at
     from orders o join customers c on c.id = o.customer_id
    order by o.created_at desc, o.id desc limit $1`, [limit]);

const lowStockTable = (rows) => ({
  title: 'Low stock alerts',
  link: '#/stock',
  columns: [
    { key: 'sku', label: 'SKU' },
    { key: 'name', label: 'Product' },
    { key: 'stock', label: 'In stock', kind: 'number' },
    { key: 'reorder_level', label: 'Reorder at', kind: 'number' },
  ],
  rows,
});

const recentOrdersTable = (rows, link = '#/orders') => ({
  title: 'Recent orders',
  link,
  columns: [
    { key: 'id', label: 'Order', kind: 'ref' },
    { key: 'customer', label: 'Customer' },
    { key: 'total', label: 'Total', kind: 'money' },
    { key: 'status', label: 'Status', kind: 'badge' },
    { key: 'created_at', label: 'Placed', kind: 'datetime' },
  ],
  rows,
});

const builders = {
  async owner() {
    const [rev, prod, po, low, days, top, byStatus, cats, orders] = await Promise.all([
      one(`select coalesce(sum(total) filter (where status <> 'cancelled'), 0) as revenue,
                  count(*)::int as orders,
                  coalesce(sum(total) filter (where status <> 'cancelled' and created_at >= now() - interval '30 days'), 0) as revenue_30
             from orders`),
      one(`select count(*) filter (where active)::int as products,
                  coalesce(sum(stock * cost), 0) as stock_value from products`),
      one(`select count(*) filter (where status in ('pending','approved'))::int as open from purchase_orders`),
      one(`select count(*)::int as n from products where active and stock <= reorder_level`),
      salesByDay(14), topProducts(), ordersByStatus(), stockByCategory(), recentOrders(),
    ]);
    return {
      title: 'Business overview',
      subtitle: 'Sales, stock and purchasing across the whole business',
      kpis: [
        { label: 'Total revenue', value: rev.revenue, kind: 'money', hintMoney: rev.revenue_30, hintSuffix: 'in the last 30 days', tone: 'info' },
        { label: 'Orders', value: rev.orders, kind: 'number', link: '#/orders' },
        { label: 'Stock value (at cost)', value: prod.stock_value, kind: 'money', link: '#/stock' },
        { label: 'Low stock items', value: low.n, kind: 'number', tone: low.n ? 'warn' : 'good', link: '#/stock' },
        { label: 'Active products', value: prod.products, kind: 'number', link: '#/products' },
        { label: 'Open purchase orders', value: po.open, kind: 'number', link: '#/purchases' },
      ],
      charts: [
        { title: 'Revenue, last 14 days', type: 'line', money: true, labels: days.map((d) => d.label), datasets: [{ label: 'Revenue', data: days.map((d) => d.revenue) }], wide: true },
        { title: 'Orders by status', type: 'doughnut', labels: byStatus.map((s) => s.status), datasets: [{ label: 'Orders', data: byStatus.map((s) => s.count) }] },
        { title: 'Top products by revenue', type: 'hbar', money: true, labels: top.map((t) => t.name), datasets: [{ label: 'Revenue', data: top.map((t) => t.revenue) }] },
        { title: 'Units in stock by category', type: 'bar', labels: cats.map((c) => c.name), datasets: [{ label: 'Units', data: cats.map((c) => c.units) }] },
      ],
      tables: [recentOrdersTable(orders), lowStockTable(await lowStock())],
    };
  },

  async product_manager() {
    const [totals, cats, newest, low] = await Promise.all([
      one(`select count(*)::int as products,
                  count(*) filter (where active)::int as active,
                  count(*) filter (where not active)::int as inactive,
                  count(*) filter (where category_id is null)::int as uncategorised,
                  coalesce(avg(price), 0) as avg_price,
                  coalesce(avg(case when price > 0 then (price - cost) / price * 100 end), 0) as margin
             from products`),
      many(`select coalesce(c.name,'Uncategorised') as name, count(p.id)::int as n
              from products p left join categories c on c.id = p.category_id group by c.name order by n desc`),
      many(`select p.sku, p.name, c.name as category, p.price, p.created_at
              from products p left join categories c on c.id = p.category_id
             order by p.created_at desc, p.id desc limit 6`),
      lowStock(),
    ]);
    const ncat = (await one('select count(*)::int as n from categories')).n;
    return {
      title: 'Catalogue dashboard',
      subtitle: 'Products, categories and pricing health',
      kpis: [
        { label: 'Products', value: totals.products, kind: 'number', link: '#/products', tone: 'info' },
        { label: 'Categories', value: ncat, kind: 'number', link: '#/categories' },
        { label: 'Inactive products', value: totals.inactive, kind: 'number', tone: totals.inactive ? 'warn' : 'good' },
        { label: 'Without a category', value: totals.uncategorised, kind: 'number', tone: totals.uncategorised ? 'warn' : 'good' },
        { label: 'Average price', value: totals.avg_price, kind: 'money' },
        { label: 'Average margin', value: Math.round(totals.margin * 10) / 10, kind: 'percent' },
      ],
      charts: [
        { title: 'Products per category', type: 'doughnut', labels: cats.map((c) => c.name), datasets: [{ label: 'Products', data: cats.map((c) => c.n) }] },
        { title: 'Where the catalogue is thin', type: 'hbar', labels: cats.map((c) => c.name), datasets: [{ label: 'Products', data: cats.map((c) => c.n) }] },
      ],
      tables: [
        { title: 'Newest products', link: '#/products', columns: [
          { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'category', label: 'Category' },
          { key: 'price', label: 'Price', kind: 'money' }, { key: 'created_at', label: 'Added', kind: 'date' }], rows: newest },
        lowStockTable(low),
      ],
    };
  },

  async sales_manager() {
    const [rev, cust, days, top, orders] = await Promise.all([
      one(`select coalesce(sum(total) filter (where status <> 'cancelled'), 0) as revenue,
                  count(*) filter (where status <> 'cancelled')::int as orders,
                  coalesce(avg(total) filter (where status <> 'cancelled'), 0) as aov,
                  coalesce(sum(total) filter (where status <> 'cancelled' and created_at::date = current_date), 0) as today,
                  count(*) filter (where status = 'cancelled')::int as cancelled
             from orders`),
      one('select count(*)::int as n from customers'),
      salesByDay(14), topProducts(), recentOrders(),
    ]);
    return {
      title: 'Sales dashboard',
      subtitle: 'Revenue, customers and best sellers',
      kpis: [
        { label: 'Revenue', value: rev.revenue, kind: 'money', tone: 'info' },
        { label: "Today's sales", value: rev.today, kind: 'money', tone: rev.today ? 'good' : undefined },
        { label: 'Orders', value: rev.orders, kind: 'number', link: '#/orders' },
        { label: 'Average order value', value: rev.aov, kind: 'money' },
        { label: 'Customers', value: cust.n, kind: 'number', link: '#/customers' },
        { label: 'Cancelled orders', value: rev.cancelled, kind: 'number', tone: rev.cancelled ? 'warn' : 'good' },
      ],
      charts: [
        { title: 'Revenue, last 14 days', type: 'line', money: true, labels: days.map((d) => d.label), datasets: [{ label: 'Revenue', data: days.map((d) => d.revenue) }], wide: true },
        { title: 'Orders per day', type: 'bar', labels: days.map((d) => d.label), datasets: [{ label: 'Orders', data: days.map((d) => d.orders) }] },
        { title: 'Best sellers by revenue', type: 'hbar', money: true, labels: top.map((t) => t.name), datasets: [{ label: 'Revenue', data: top.map((t) => t.revenue) }] },
      ],
      tables: [recentOrdersTable(orders)],
    };
  },

  async stock_manager() {
    const [tot, cats, flow, moves, low] = await Promise.all([
      one(`select coalesce(sum(stock),0)::int as units, coalesce(sum(stock * cost),0) as value,
                  count(*) filter (where active and stock = 0)::int as out_of_stock,
                  count(*) filter (where active and stock > 0 and stock <= reorder_level)::int as low
             from products`),
      stockByCategory(),
      many(`select to_char(d, 'DD Mon') as label,
                   coalesce(sum(m.quantity) filter (where m.type = 'in'), 0)::int as stock_in,
                   coalesce(sum(m.quantity) filter (where m.type = 'out'), 0)::int as stock_out
              from generate_series(current_date - 13, current_date, interval '1 day') d
              left join stock_movements m on m.created_at::date = d::date
             group by d order by d`),
      many(`select m.id, p.name as product, m.type, m.quantity, m.balance, m.created_at
              from stock_movements m join products p on p.id = m.product_id
             order by m.created_at desc, m.id desc limit 7`),
      lowStock(8),
    ]);
    return {
      title: 'Warehouse dashboard',
      subtitle: 'Stock levels and movement',
      kpis: [
        { label: 'Units on hand', value: tot.units, kind: 'number', tone: 'info', link: '#/stock' },
        { label: 'Stock value (at cost)', value: tot.value, kind: 'money' },
        { label: 'Low stock', value: tot.low, kind: 'number', tone: tot.low ? 'warn' : 'good' },
        { label: 'Out of stock', value: tot.out_of_stock, kind: 'number', tone: tot.out_of_stock ? 'bad' : 'good' },
      ],
      charts: [
        { title: 'Stock in vs out, last 14 days', type: 'bar', labels: flow.map((f) => f.label), datasets: [{ label: 'In', data: flow.map((f) => f.stock_in) }, { label: 'Out', data: flow.map((f) => f.stock_out) }], wide: true },
        { title: 'Units by category', type: 'doughnut', labels: cats.map((c) => c.name), datasets: [{ label: 'Units', data: cats.map((c) => c.units) }] },
        { title: 'Stock value by category', type: 'hbar', money: true, labels: cats.map((c) => c.name), datasets: [{ label: 'Value', data: cats.map((c) => c.value) }] },
      ],
      tables: [
        lowStockTable(low),
        { title: 'Latest movements', link: '#/stock', columns: [
          { key: 'product', label: 'Product' }, { key: 'type', label: 'Type', kind: 'badge' },
          { key: 'quantity', label: 'Qty', kind: 'number' }, { key: 'balance', label: 'Balance', kind: 'number' },
          { key: 'created_at', label: 'When', kind: 'datetime' }], rows: moves },
      ],
    };
  },

  async purchase_manager() {
    const [tot, bySup, byStatus, recent, low] = await Promise.all([
      one(`select count(*) filter (where status = 'pending')::int as pending,
                  count(*) filter (where status = 'approved')::int as approved,
                  coalesce(sum(total) filter (where status = 'received'), 0) as spent,
                  coalesce(sum(total) filter (where status in ('pending','approved')), 0) as committed,
                  (select count(*)::int from suppliers) as suppliers
             from purchase_orders`),
      many(`select s.name, coalesce(sum(po.total),0) as spend
              from suppliers s join purchase_orders po on po.supplier_id = s.id and po.status = 'received'
             group by s.name order by spend desc limit 6`),
      many(`select status, count(*)::int as count from purchase_orders group by status order by count desc`),
      many(`select po.id, s.name as supplier, po.total, po.status, po.created_at
              from purchase_orders po join suppliers s on s.id = po.supplier_id
             order by po.created_at desc, po.id desc limit 6`),
      lowStock(8),
    ]);
    return {
      title: 'Purchasing dashboard',
      subtitle: 'Supplier orders and what needs restocking',
      kpis: [
        { label: 'Awaiting approval', value: tot.pending, kind: 'number', tone: tot.pending ? 'warn' : 'good', link: '#/purchases' },
        { label: 'Approved, not received', value: tot.approved, kind: 'number', tone: 'info' },
        { label: 'Committed spend', value: tot.committed, kind: 'money' },
        { label: 'Received spend', value: tot.spent, kind: 'money' },
        { label: 'Suppliers', value: tot.suppliers, kind: 'number', link: '#/suppliers' },
        { label: 'Items to reorder', value: low.length, kind: 'number', tone: low.length ? 'warn' : 'good' },
      ],
      charts: [
        { title: 'Purchase orders by status', type: 'doughnut', labels: byStatus.map((s) => s.status), datasets: [{ label: 'Orders', data: byStatus.map((s) => s.count) }] },
        { title: 'Spend by supplier (received)', type: 'hbar', money: true, labels: bySup.map((s) => s.name), datasets: [{ label: 'Spend', data: bySup.map((s) => s.spend) }] },
      ],
      tables: [
        { title: 'Recent purchase orders', link: '#/purchases', columns: [
          { key: 'id', label: 'PO', kind: 'ref' }, { key: 'supplier', label: 'Supplier' },
          { key: 'total', label: 'Total', kind: 'money' }, { key: 'status', label: 'Status', kind: 'badge' },
          { key: 'created_at', label: 'Created', kind: 'date' }], rows: recent },
        { ...lowStockTable(low), title: 'Needs reordering', link: '#/purchases' },
      ],
    };
  },

  async order_manager() {
    const [byStatus, tot, days, queue] = await Promise.all([
      ordersByStatus(),
      one(`select count(*) filter (where status = 'new')::int as new,
                  count(*) filter (where status = 'processing')::int as processing,
                  count(*) filter (where status = 'shipped')::int as shipped,
                  count(*) filter (where status = 'delivered')::int as delivered,
                  count(*) filter (where status = 'cancelled')::int as cancelled
             from orders`),
      salesByDay(14),
      many(`select o.id, c.name as customer, o.total, o.status, o.created_at
              from orders o join customers c on c.id = o.customer_id
             where o.status in ('new','processing')
             order by o.created_at asc limit 8`),
    ]);
    return {
      title: 'Fulfilment dashboard',
      subtitle: 'Orders waiting to be packed and shipped',
      kpis: [
        { label: 'New orders', value: tot.new, kind: 'number', tone: tot.new ? 'warn' : 'good', link: '#/orders' },
        { label: 'Being processed', value: tot.processing, kind: 'number', tone: 'info' },
        { label: 'Shipped', value: tot.shipped, kind: 'number' },
        { label: 'Delivered', value: tot.delivered, kind: 'number', tone: 'good' },
        { label: 'Cancelled', value: tot.cancelled, kind: 'number' },
      ],
      charts: [
        { title: 'Orders by status', type: 'doughnut', labels: byStatus.map((s) => s.status), datasets: [{ label: 'Orders', data: byStatus.map((s) => s.count) }] },
        { title: 'Orders per day', type: 'bar', labels: days.map((d) => d.label), datasets: [{ label: 'Orders', data: days.map((d) => d.orders) }] },
      ],
      tables: [{ ...recentOrdersTable(queue), title: 'Fulfilment queue (oldest first)' }],
    };
  },
};

router.get('/', wrap(async (req, res) => {
  const build = builders[req.user.role];
  res.json({ role: req.user.role, generated_at: new Date().toISOString(), ...(await build()) });
}));

module.exports = router;
