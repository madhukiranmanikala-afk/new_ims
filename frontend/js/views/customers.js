import { crudView } from '../crud.js';
import { isRole } from '../nav.js';
import { esc } from '../ui.js';

export const render = crudView({
  noun: 'customer',
  plural: 'customers',
  endpoint: '/customers',
  canWrite: (u) => isRole(u, 'sales_manager'),
  columns: [
    { key: 'name', label: 'Customer', render: (r) => `<span class="cell-title">${esc(r.name)}</span>` },
    { key: 'email', label: 'Email', render: (r) => (r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '—') },
    { key: 'phone', label: 'Phone' },
    { key: 'address', label: 'Location' },
    { key: 'order_count', label: 'Orders', kind: 'number' },
    { key: 'total_spent', label: 'Total spent', kind: 'money' },
  ],
  fields: [
    { name: 'name', label: 'Name', required: true, full: true },
    { name: 'phone', label: 'Phone', type: 'tel' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'address', label: 'Address / city', full: true },
  ],
});
