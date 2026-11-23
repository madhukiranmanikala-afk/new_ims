import { crudView } from '../crud.js';
import { isRole } from '../nav.js';
import { esc } from '../ui.js';

export const render = crudView({
  noun: 'category',
  plural: 'categories',
  endpoint: '/categories',
  canWrite: (u) => isRole(u, 'product_manager'),
  columns: [
    { key: 'name', label: 'Category', render: (r) => `<span class="cell-title">${esc(r.name)}</span>` },
    { key: 'description', label: 'Description', render: (r) => `<span class="muted">${esc(r.description || '—')}</span>` },
    { key: 'product_count', label: 'Products', kind: 'number' },
  ],
  fields: [
    { name: 'name', label: 'Name', required: true, full: true, maxlength: 80 },
    { name: 'description', label: 'Description', type: 'textarea', full: true },
  ],
});
