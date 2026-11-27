import { crudView } from '../crud.js';
import { isRole } from '../nav.js';
import { esc } from '../ui.js';
import { vName, vMobile, vEmail, vAddress, sanitizeName } from '../validators.js';

export const render = crudView({
  noun: 'customer',
  plural: 'customers',
  endpoint: '/customers',
  canWrite: (u) => isRole(u, 'sales_manager'),
  columns: [
    { key: 'name', label: 'Customer', render: (r) => `<span class="cell-title">${esc(r.name)}</span>` },
    { key: 'email', label: 'Email', render: (r) => (r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : '—') },
    { key: 'phone', label: 'Mobile / Phone' },
    { key: 'address', label: 'Location' },
    { key: 'order_count', label: 'Orders', kind: 'number' },
    { key: 'total_spent', label: 'Total spent', kind: 'money' },
  ],
  fields: [
    { name: 'name', label: 'Name', required: true, full: true, validate: vName, sanitize: sanitizeName, placeholder: 'Letters and spaces only' },
    {
      name: 'phone',
      label: 'Mobile number',
      type: 'tel',
      required: true,
      maxDigits: 10,
      validate: vMobile,
      placeholder: 'e.g. 9876543210',
      title: 'Enter a 10-digit mobile number (first digit 6-9)',
      help: '10-digit mobile number, first digit 6-9',
    },
    { name: 'email', label: 'Email', type: 'email', validate: vEmail, help: 'Optional. Leave blank if none.' },
    { name: 'address', label: 'Address / city', required: true, full: true, validate: vAddress },
  ],
});
