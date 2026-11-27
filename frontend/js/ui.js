import { CONFIG } from './config.js';

/* ---------- formatting ---------- */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const moneyFmt = new Intl.NumberFormat(CONFIG.LOCALE, { style: 'currency', currency: CONFIG.CURRENCY, minimumFractionDigits: 0, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat(CONFIG.LOCALE);
export const money = (n) => moneyFmt.format(Number(n) || 0);
export const num = (n) => numFmt.format(Number(n) || 0);
export const compact = (n) => new Intl.NumberFormat(CONFIG.LOCALE, { notation: 'compact', maximumFractionDigits: 1 }).format(Number(n) || 0);
export const date = (v) => (v ? new Date(v).toLocaleDateString(CONFIG.LOCALE, { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const datetime = (v) => (v ? new Date(v).toLocaleString(CONFIG.LOCALE, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- icons (Feather-style, 24x24) ---------- */
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 12 10 5 10-5M2 17l10 5 10-5"/>',
  truck: '<path d="M1 4h13v12H1zM14 8h4l4 4v4h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14.3c2.2.6 3.5 2.4 3.5 5.7"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h8a2 2 0 0 0 2-1.5L21.5 8H6"/>',
  activity: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 2 4 5v6c0 5 3.4 8.7 8 10 4.6-1.3 8-5 8-10V5z"/><path d="m9 12 2 2 4-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5"/>',
  alert: '<path d="m10.3 3.9-8.5 14.7A2 2 0 0 0 3.5 21.5h17a2 2 0 0 0 1.7-2.9L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  bellOff: '<path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M1 1l22 22"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  volume: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>',
  volumeX: '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>',
};
export const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* ---------- badges & cells ---------- */
const TONES = {
  new: 'info', processing: 'warn', shipped: 'violet', delivered: 'good', cancelled: 'bad',
  pending: 'warn', approved: 'info', received: 'good',
  in: 'good', out: 'warn', set: 'info',
  active: 'good', inactive: '', ok: 'good', low: 'warn', 'out of stock': 'bad',
};
const BADGE_TEXT = { in: 'stock in', out: 'stock out', set: 'count set' };
export const badge = (status, tone) => `<span class="badge ${tone ?? TONES[String(status).toLowerCase()] ?? ''}">${esc(BADGE_TEXT[status] || status)}</span>`;

export function formatCell(kind, value, row) {
  switch (kind) {
    case 'money': return money(value);
    case 'number': return num(value);
    case 'percent': return `${num(value)}%`;
    case 'badge': return badge(value);
    case 'date': return date(value);
    case 'datetime': return datetime(value);
    case 'ref': return `<span class="mono">#${esc(value)}</span>`;
    case 'mono': return `<span class="mono">${esc(value)}</span>`;
    default: return esc(value ?? '—');
  }
}

/**
 * columns: [{ key, label, kind?, render?(row) -> trusted html, className? }]
 * actions: (row) -> trusted html for the last column (optional)
 */
export function tableHTML(columns, rows, { actions, empty = 'Nothing here yet' } = {}) {
  if (!rows.length) return `<div class="empty"><strong>${esc(empty)}</strong></div>`;
  const numeric = (k) => k === 'money' || k === 'number' || k === 'percent';
  const head = columns.map((c) => `<th class="${numeric(c.kind) ? 'num' : ''}">${esc(c.label)}</th>`).join('') + (actions ? '<th></th>' : '');
  const body = rows.map((r) => {
    const tds = columns.map((c, i) => {
      const content = c.render ? c.render(r) : formatCell(c.kind, r[c.key], r);
      return `<td class="${numeric(c.kind) ? 'num' : ''} ${i === 0 ? 'primary' : ''} ${c.className || ''}" data-label="${esc(c.label)}">${content}</td>`;
    }).join('');
    return `<tr>${tds}${actions ? `<td class="actions">${actions(r)}</td>` : ''}</tr>`;
  }).join('');
  return `<div class="table-wrap"><table class="table stack"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export const stateHTML = {
  loading: () => `<div class="card card-pad"><span class="skeleton skeleton-line w-40"></span><span class="skeleton skeleton-line w-80" style="margin-top:18px"></span><span class="skeleton skeleton-line w-60" style="margin-top:12px"></span><span class="skeleton skeleton-line w-80" style="margin-top:12px"></span></div>`,
  error: (msg) => `<div class="card error-state"><strong>Couldn't load this page</strong><p>${esc(msg)}</p><button class="btn" data-retry>${icon('refresh')} Try again</button></div>`,
};

/* ---------- toast ---------- */
export function toast(message, type = 'success') {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, type === 'error' ? 5200 : 3200);
}

/* ---------- busy buttons ---------- */
export function busy(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.html = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner"></span>${label ? ' ' + esc(label) : ''}`; }
  else { btn.disabled = false; if (btn.dataset.html) btn.innerHTML = btn.dataset.html; }
}

/* ---------- modal ---------- */
export function modal({ title, body = '', footer = '', size = '' }) {
  const previous = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(backdrop);
  document.body.style.overflow = 'hidden';

  const api = {
    el: backdrop,
    body: backdrop.querySelector('.modal-body'),
    foot: backdrop.querySelector('.modal-foot'),
    close() {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.style.overflow = '';
      if (previous && previous.focus) previous.focus();
      api.onClose && api.onClose();
    },
  };
  function onKey(e) { if (e.key === 'Escape' && backdrop === [...document.querySelectorAll('.modal-backdrop')].pop()) api.close(); }
  document.addEventListener('keydown', onKey);
  let downOnBackdrop = false;
  backdrop.addEventListener('mousedown', (e) => { downOnBackdrop = e.target === backdrop; });
  backdrop.addEventListener('click', (e) => { if ((e.target === backdrop && downOnBackdrop) || e.target.closest('[data-close]')) api.close(); });
  const first = backdrop.querySelector('input:not([type=hidden]), select, textarea') || backdrop.querySelector('button');
  setTimeout(() => first && first.focus(), 30);
  return api;
}

export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const m = modal({
      title, size: 'narrow',
      body: `<p class="muted">${esc(message)}</p>`,
      footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(confirmText)}</button>`,
    });
    m.onClose = () => { if (!answered) resolve(false); };
    m.el.querySelector('[data-ok]').addEventListener('click', () => { answered = true; resolve(true); m.close(); });
  });
}

/* ---------- forms ---------- */
/** field: { name, label, type, required, options, help, full, min, step, placeholder, onlyCreate } */
export function fieldHTML(f, value) {
  const id = `f_${f.name}`;
  const v = value ?? f.default ?? '';
  const req = f.required ? 'required' : '';
  let control;
  if (f.type === 'select') {
    const opts = (f._options || []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(v) ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
    control = `<select class="select" id="${id}" name="${f.name}" ${req}>${opts}</select>`;
  } else if (f.type === 'textarea') {
    control = `<textarea class="textarea" id="${id}" name="${f.name}" ${req} maxlength="1000">${esc(v)}</textarea>`;
  } else if (f.type === 'checkbox') {
    return `<div class="field ${f.full ? 'full' : ''}"><span class="label">${esc(f.label)}</span><label class="check"><input type="checkbox" name="${f.name}" ${value === undefined ? (f.default ? 'checked' : '') : (value ? 'checked' : '')}> ${esc(f.checkLabel || 'Yes')}</label>${f.help ? `<span class="help">${esc(f.help)}</span>` : ''}</div>`;
  } else {
    const isTel = f.type === 'tel';
    const pattern = f.pattern || (isTel ? '^[+]?[0-9\\s\\-().]{7,25}$' : '');
    const title = f.title || (isTel ? 'Please enter a valid mobile number (digits only, no letters)' : '');
    const inputmode = f.inputmode || (isTel ? 'tel' : '');
    const placeholder = f.placeholder || (isTel ? 'e.g. 9876543210' : '');
    control = `<input class="input" id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${req}
      ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}
      ${pattern ? `pattern="${esc(pattern)}"` : ''} ${title ? `title="${esc(title)}"` : ''} ${inputmode ? `inputmode="${esc(inputmode)}"` : ''}
      ${f.type === 'password' ? 'autocomplete="new-password"' : ''} maxlength="${f.maxlength || (isTel ? 25 : 200)}">`;
  }
  return `<div class="field ${f.full ? 'full' : ''}"><label for="${id}">${esc(f.label)}${f.required ? ' <span class="faint">*</span>' : ''}</label>${control}${f.help ? `<span class="help">${esc(f.help)}</span>` : ''}</div>`;
}

export async function resolveOptions(fields) {
  await Promise.all(fields.map(async (f) => {
    if (f.type === 'select' && f.options) {
      const opts = typeof f.options === 'function' ? await f.options() : f.options;
      f._options = opts;
    }
  }));
}

export function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    if (!el) continue;
    if (f.type === 'checkbox') out[f.name] = el.checked;
    else if (f.type === 'number') out[f.name] = el.value === '' ? '' : Number(el.value);
    else out[f.name] = typeof el.value === 'string' ? el.value.trim() : el.value;
  }
  return out;
}
