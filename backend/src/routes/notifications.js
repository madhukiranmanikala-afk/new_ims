const router = require('express').Router();
const { query } = require('../db');
const { wrap } = require('../utils');

/**
 * GET /api/notifications
 * Returns active system alerts:
 * - Out of stock products (severity: critical)
 * - Low stock products (severity: warn)
 * - Pending purchase orders (severity: info)
 * - New sales orders (severity: info)
 */
router.get('/', wrap(async (_req, res) => {
  const [outOfStockRes, lowStockRes, pendingPoRes, newOrdersRes] = await Promise.all([
    query(`
      select p.id, p.sku, p.name, p.stock, p.reorder_level, c.name as category_name
        from products p
        left join categories c on c.id = p.category_id
       where p.active and p.stock = 0
       order by p.name limit 20
    `),
    query(`
      select p.id, p.sku, p.name, p.stock, p.reorder_level, c.name as category_name
        from products p
        left join categories c on c.id = p.category_id
       where p.active and p.stock > 0 and p.stock <= p.reorder_level
       order by (p.stock::float / greatest(p.reorder_level, 1)), p.name limit 30
    `),
    query(`
      select po.id, po.status, po.total, po.created_at, s.name as supplier_name
        from purchase_orders po
        join suppliers s on s.id = po.supplier_id
       where po.status = 'pending'
       order by po.created_at desc limit 20
    `),
    query(`
      select o.id, o.status, o.total, o.created_at, c.name as customer_name
        from orders o
        join customers c on c.id = o.customer_id
       where o.status = 'new'
       order by o.created_at desc limit 20
    `),
  ]);

  const alerts = [];

  // 1. Out of stock products (Critical alert)
  for (const p of outOfStockRes.rows) {
    alerts.push({
      id: `out-of-stock-${p.id}`,
      type: 'stock',
      category: 'out_of_stock',
      severity: 'critical',
      badge: 'Out of Stock',
      title: `${p.name} is out of stock`,
      message: `Stock level has reached 0 units (SKU: ${p.sku}). Reorder threshold is ${p.reorder_level}.`,
      link: '#/stock',
      actionText: 'Update Stock',
      time: 'Action required',
      created_at: new Date().toISOString(),
      metadata: { productId: p.id, sku: p.sku, stock: 0, reorderLevel: p.reorder_level },
    });
  }

  // 2. Low stock products (Warning alert)
  for (const p of lowStockRes.rows) {
    alerts.push({
      id: `low-stock-${p.id}`,
      type: 'stock',
      category: 'low_stock',
      severity: 'warn',
      badge: 'Low Stock',
      title: `Low stock: ${p.name}`,
      message: `Only ${p.stock} units remaining (SKU: ${p.sku}). Reorder at ${p.reorder_level}.`,
      link: '#/stock',
      actionText: 'Restock',
      time: 'Replenishment needed',
      created_at: new Date().toISOString(),
      metadata: { productId: p.id, sku: p.sku, stock: p.stock, reorderLevel: p.reorder_level },
    });
  }

  // 3. Pending Purchase Orders (Info alert)
  for (const po of pendingPoRes.rows) {
    alerts.push({
      id: `po-${po.id}`,
      type: 'purchase',
      category: 'pending_po',
      severity: 'info',
      badge: 'PO Pending',
      title: `Purchase Order #${po.id} pending`,
      message: `PO for supplier "${po.supplier_name}" is pending approval.`,
      link: '#/purchases',
      actionText: 'Review PO',
      time: new Date(po.created_at).toLocaleDateString(),
      created_at: po.created_at,
      metadata: { purchaseOrderId: po.id, total: po.total },
    });
  }

  // 4. New Sales Orders (Info alert)
  for (const o of newOrdersRes.rows) {
    alerts.push({
      id: `order-${o.id}`,
      type: 'order',
      category: 'new_order',
      severity: 'info',
      badge: 'New Order',
      title: `New sales order #${o.id}`,
      message: `Order received from ${o.customer_name}. Ready for processing.`,
      link: '#/orders',
      actionText: 'View Order',
      time: new Date(o.created_at).toLocaleDateString(),
      created_at: o.created_at,
      metadata: { orderId: o.id, total: o.total },
    });
  }

  const outOfStockCount = outOfStockRes.rows.length;
  const lowStockCount = lowStockRes.rows.length;
  const pendingOrdersCount = newOrdersRes.rows.length;
  const pendingPurchasesCount = pendingPoRes.rows.length;

  res.json({
    count: alerts.length,
    unread: alerts.length,
    summary: {
      total: alerts.length,
      critical: outOfStockCount,
      warning: lowStockCount,
      info: pendingOrdersCount + pendingPurchasesCount,
      outOfStock: outOfStockCount,
      lowStock: lowStockCount,
      pendingOrders: pendingOrdersCount,
      pendingPurchases: pendingPurchasesCount,
    },
    alerts,
  });
}));

module.exports = router;
