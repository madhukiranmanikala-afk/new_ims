import { api } from '../api.js';
import { crudView } from '../crud.js';
import { isRole } from '../nav.js';
import { esc, money, num, badge } from '../ui.js';

const stockCell = (r) => {
  if (r.stock === 0) return `${badge('out of stock')}`;
  if (r.stock <= r.reorder_level) return `<span class="nowrap">${num(r.stock)} ${badge('low')}</span>`;
  return num(r.stock);
};

export const render = crudView({
  noun: 'product',
  plural: 'products',
  endpoint: '/products',
  searchPlaceholder: 'Search by name or SKU',
  canWrite: (u) => isRole(u, 'product_manager'),
  filters: [
    { label: 'All products', test: () => true },
    { label: 'Low stock', test: (r) => r.stock <= r.reorder_level },
    { label: 'Inactive', test: (r) => !r.active },
  ],
  columns: [
    { key: 'sku', label: 'SKU', kind: 'mono' },
    { key: 'name', label: 'Product', render: (r) => `<span class="cell-title">${esc(r.name)}</span>` },
    { key: 'category_name', label: 'Category', render: (r) => esc(r.category_name || '—') },
    { key: 'price', label: 'Price', kind: 'money' },
    { key: 'cost', label: 'Cost', kind: 'money' },
    { key: 'stock', label: 'Stock', render: stockCell, className: 'nowrap' },
    { key: 'active', label: 'Status', render: (r) => badge(r.active ? 'active' : 'inactive') },
  ],
  fields: [
    { name: 'sku', label: 'SKU', required: true, placeholder: 'e.g. EL-1001', maxlength: 40 },
    { name: 'name', label: 'Product name', required: true },
    {
      name: 'category_id', label: 'Category', type: 'select',
      options: async () => [{ value: '', label: 'No category' }, ...(await api.get('/categories')).map((c) => ({ value: c.id, label: c.name }))],
    },
    { name: 'price', label: 'Selling price', type: 'number', required: true, min: 0, step: '0.01' },
    { name: 'cost', label: 'Cost price', type: 'number', min: 0, step: '0.01' },
    { name: 'stock', label: 'Opening stock', type: 'number', min: 0, step: '1', onlyCreate: true, default: 0, help: 'Later changes are made on the Stock page' },
    { name: 'reorder_level', label: 'Reorder level', type: 'number', min: 0, step: '1', default: 10, help: 'Flag as low stock at or below this' },
    { name: 'description', label: 'Description', type: 'textarea', full: true },
    { name: 'active', label: 'Status', type: 'checkbox', checkLabel: 'Active (can be sold)', default: true, full: true },
  ],
});
