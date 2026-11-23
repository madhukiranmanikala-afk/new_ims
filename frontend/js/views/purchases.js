import { documentView } from '../docs.js';

export const render = documentView({
  noun: 'purchase order',
  plural: 'purchase orders',
  prefix: 'PO-',
  endpoint: '/purchase-orders',
  statuses: ['pending', 'approved', 'received', 'cancelled'],
  party: { key: 'supplier_id', label: 'Supplier', endpoint: '/suppliers', nameKey: 'supplier_name' },
  priceKey: 'unit_cost',
  priceEditable: true,
  defaultPrice: (p) => p.cost,
  canCreate: () => true,
  actionsFor: (row) => {
    if (row.status === 'pending') return [
      { label: 'Approve', status: 'approved' },
      { label: 'Cancel', status: 'cancelled', danger: true, confirm: 'Cancel {id}? This cannot be undone.' },
    ];
    if (row.status === 'approved') return [
      { label: 'Mark received', status: 'received', confirm: 'Receiving {id} adds every item to your stock. Continue?' },
      { label: 'Cancel', status: 'cancelled', danger: true, confirm: 'Cancel {id}? This cannot be undone.' },
    ];
    return [];
  },
});
