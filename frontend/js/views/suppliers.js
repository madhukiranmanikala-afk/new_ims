import { crudView } from '../crud.js';
import { isRole } from '../nav.js';
import { esc } from '../ui.js';

export const render = crudView({
  noun: 'supplier',
  plural: 'suppliers',
  endpoint: '/suppliers',
  canWrite: (u) => isRole(u, 'purchase_manager'),
  columns: [
    { key: 'name', label: 'Supplier', render: (r) => `<div class="cell-title">${esc(r.name)}</div><div class="cell-sub">${esc(r.contact_person || '')}</div>` },
    { key: 'email', label: 'Email', render: (r) => (r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '—') },
    { key: 'phone', label: 'Mobile / Phone' },
    { key: 'address', label: 'Location' },
    { key: 'order_count', label: 'Orders', kind: 'number' },
  ],
  fields: [
    { name: 'name', label: 'Company name', required: true, full: true },
    { name: 'contact_person', label: 'Contact person' },
    {
      name: 'phone',
      label: 'Mobile number',
      type: 'tel',
      placeholder: 'e.g. 9876543210 or +91 9876543210',
      pattern: '^[+]?[0-9\\s\\-().]{7,25}$',
      title: 'Valid mobile number (7-15 digits, no letters)',
      help: 'Valid mobile number (digits only, no letters)',
    },
    { name: 'email', label: 'Email', type: 'email', full: true },
    { name: 'address', label: 'Address / city', full: true },
  ],
});
