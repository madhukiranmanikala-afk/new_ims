import { documentView } from '../docs.js';
import { isRole } from '../nav.js';

const CANCEL = { label: 'Cancel', status: 'cancelled', danger: true, confirm: 'Cancel {id}? The items go back into stock.' };

export const render = documentView({
  noun: 'order',
  plural: 'orders',
  prefix: 'ORD-',
  endpoint: '/orders',
  statuses: ['new', 'processing', 'shipped', 'delivered', 'cancelled'],
  party: { key: 'customer_id', label: 'Customer', endpoint: '/customers', nameKey: 'customer_name' },
  priceKey: 'unit_price',
  priceEditable: false,
  defaultPrice: (p) => p.price,
  stockLimited: true,
  canCreate: (u) => isRole(u, 'sales_manager'),
  actionsFor: (row, user) => {
    const out = [];
    const fulfil = user.role === 'order_manager' || user.role === 'owner';
    if (fulfil) {
      if (row.status === 'new') out.push({ label: 'Start processing', status: 'processing' });
      if (row.status === 'processing') out.push({ label: 'Mark shipped', status: 'shipped' });
      if (row.status === 'shipped') out.push({ label: 'Mark delivered', status: 'delivered' });
    }
    if (row.status === 'new' || row.status === 'processing') out.push(CANCEL);
    return out;
  },
});
