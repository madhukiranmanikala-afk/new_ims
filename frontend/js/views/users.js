import { crudView } from '../crud.js';
import { ROLE_LABELS } from '../nav.js';
import { esc, badge, date, initials } from '../ui.js';

export const render = crudView({
  noun: 'user',
  plural: 'users',
  endpoint: '/users',
  canWrite: (u) => u.role === 'owner',
  canDeleteRow: (row, me) => row.id !== me.id,
  columns: [
    {
      key: 'name', label: 'User',
      render: (r) => `<div style="display:flex;align-items:center;gap:10px;justify-content:inherit"><span class="avatar" style="width:32px;height:32px;font-size:12px">${esc(initials(r.name))}</span><span><div class="cell-title">${esc(r.name)}</div><div class="cell-sub">${esc(r.email)}</div></span></div>`,
    },
    { key: 'role', label: 'Role', render: (r) => badge(ROLE_LABELS[r.role] || r.role, r.role === 'owner' ? 'violet' : 'info') },
    { key: 'active', label: 'Status', render: (r) => badge(r.active ? 'active' : 'disabled', r.active ? 'good' : 'bad') },
    { key: 'created_at', label: 'Created', render: (r) => date(r.created_at) },
  ],
  fields: [
    { name: 'name', label: 'Full name', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'role', label: 'Role', type: 'select', required: true, options: Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label })), default: 'stock_manager' },
    { name: 'password', label: 'Password', type: 'password', required: (editing) => !editing, help: (editing) => (editing ? 'Leave blank to keep the current password' : 'At least 8 characters') },
    { name: 'active', label: 'Account', type: 'checkbox', checkLabel: 'Allowed to sign in', default: true, full: true },
  ],
});
