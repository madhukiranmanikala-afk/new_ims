import { api } from './api.js';
import { esc, icon, money, num, badge, tableHTML, stateHTML, modal, confirmDialog, toast, busy, date, datetime } from './ui.js';

/**
 * Shared page for documents that have a header + line items:
 * purchase orders (supplier, unit cost) and sales orders (customer, unit price).
 *
 * cfg: {
 *   noun, plural, prefix, endpoint, statuses[],
 *   party: { key, label, endpoint, nameKey },
 *   priceKey, priceEditable, defaultPrice(product), stockLimited,
 *   canCreate(user), actionsFor(row, user) -> [{ label, status, danger?, confirm? }]
 * }
 */
export function documentView(cfg) {
  return async function render(container, ctx) {
    let rows = [];
    let status = '';
    const canCreate = cfg.canCreate(ctx.user);

    container.innerHTML = `
      <div class="page-head">
        <div class="toolbar">
          <select class="select compact" data-status aria-label="Filter by status">
            <option value="">All statuses</option>${cfg.statuses.map((s) => `<option value="${s}">${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
          </select>
          <button class="btn btn-ghost" data-reload>${icon('refresh')} Refresh</button>
        </div>
        ${canCreate ? `<button class="btn btn-primary" data-new>${icon('plus')} New ${esc(cfg.noun)}</button>` : ''}
      </div>
      <div class="card table-card" data-list>${stateHTML.loading()}</div>`;
    const list = container.querySelector('[data-list]');

    const columns = [
      { key: 'id', label: cfg.noun.replace(/^./, (c) => c.toUpperCase()), render: (r) => `<span class="mono cell-title">${cfg.prefix}${r.id}</span>` },
      { key: cfg.party.nameKey, label: cfg.party.label, render: (r) => `<span class="cell-title">${esc(r[cfg.party.nameKey])}</span>` },
      { key: 'items', label: 'Items', render: (r) => num(r.unit_count ?? r.item_count) },
      { key: 'total', label: 'Total', kind: 'money' },
      { key: 'status', label: 'Status', kind: 'badge' },
      { key: 'created_at', label: 'Created', kind: 'datetime' },
    ];

    const actions = (r) => {
      const extra = cfg.actionsFor(r, ctx.user).map((a, i) => `<button class="btn btn-sm ${a.danger ? 'btn-danger' : 'btn-primary'}" data-act="${r.id}" data-i="${i}">${esc(a.label)}</button>`).join('');
      return `<button class="btn btn-sm" data-view="${r.id}">View</button>${extra}`;
    };

    async function load() {
      try {
        rows = await api.get(`${cfg.endpoint}${status ? `?status=${status}` : ''}`);
        list.innerHTML = tableHTML(columns, rows, { actions, empty: status ? `No ${status} ${cfg.plural}` : `No ${cfg.plural} yet` })
          + (rows.length ? `<div class="table-foot">${rows.length} ${esc(rows.length === 1 ? cfg.noun : cfg.plural)}</div>` : '');
      } catch (e) { list.innerHTML = stateHTML.error(e.message); }
    }

    async function showDetail(id) {
      try {
        const d = await api.get(`${cfg.endpoint}/${id}`);
        const lines = tableHTML([
          { key: 'product_name', label: 'Product', render: (r) => `<div class="cell-title">${esc(r.product_name)}</div><div class="cell-sub mono">${esc(r.sku)}</div>` },
          { key: 'quantity', label: 'Qty', kind: 'number' },
          { key: cfg.priceKey, label: cfg.priceKey === 'unit_cost' ? 'Unit cost' : 'Unit price', kind: 'money' },
          { key: 'line', label: 'Line total', render: (r) => money(r.quantity * r[cfg.priceKey]), className: 'num' },
        ], d.items);
        modal({
          title: `${cfg.noun.replace(/^./, (c) => c.toUpperCase())} ${cfg.prefix}${d.id}`, size: 'wide',
          body: `<dl class="detail-list"><dt>${cfg.party.label}</dt><dd>${esc(d[cfg.party.nameKey])}</dd><dt>Status</dt><dd>${badge(d.status)}</dd><dt>Created</dt><dd>${datetime(d.created_at)}</dd>${d.notes ? `<dt>Notes</dt><dd>${esc(d.notes)}</dd>` : ''}</dl>
            <div class="card table-card">${lines}</div><div class="lines-total"><span>Total</span><span>${money(d.total)}</span></div>`,
          footer: '<button class="btn" data-close>Close</button>',
        });
      } catch (e) { toast(e.message, 'error'); }
    }

    async function openNew() {
      let parties, products;
      try {
        [parties, products] = await Promise.all([api.get(cfg.party.endpoint), api.get('/products?active=1')]);
      } catch (e) { toast(e.message, 'error'); return; }
      if (cfg.stockLimited) products = products.filter((p) => p.stock > 0);
      if (!parties.length) { toast(`Add a ${cfg.party.label.toLowerCase()} first`, 'error'); return; }
      if (!products.length) { toast('There are no products available', 'error'); return; }

      const productOpts = (selected) => products.map((p) => `<option value="${p.id}" ${p.id === selected ? 'selected' : ''}>${esc(p.name)}${cfg.stockLimited ? ` (${p.stock} in stock)` : ''}</option>`).join('');
      const m = modal({
        title: `New ${cfg.noun}`, size: 'wide',
        body: `<form id="doc-form" novalidate><div data-err></div>
          <div class="field" style="margin-bottom:16px"><label for="party">${cfg.party.label} <span class="faint">*</span></label>
            <select class="select" id="party" name="party" required>${parties.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
          <div class="lines-head"><span>Product</span><span>Qty</span><span>${cfg.priceEditable ? 'Unit cost' : 'Unit price'}</span><span></span></div>
          <div class="lines" data-lines></div>
          <button type="button" class="btn btn-sm" style="margin-top:10px" data-add-line>${icon('plus')} Add item</button>
          <div class="lines-total"><span>Total</span><span data-total>${money(0)}</span></div>
          <div class="field" style="margin-top:14px"><label for="notes">Notes</label><input class="input" id="notes" name="notes" maxlength="500" placeholder="Optional"></div>
        </form>`,
        footer: `<button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="doc-form">Create ${esc(cfg.noun)}</button>`,
      });
      const form = m.el.querySelector('form');
      const linesEl = m.el.querySelector('[data-lines]');
      const byId = (id) => products.find((p) => String(p.id) === String(id));

      function addLine() {
        const first = products[0];
        const row = document.createElement('div');
        row.className = 'line';
        row.innerHTML = `
          <select class="select" aria-label="Product" data-product>${productOpts(first.id)}</select>
          <input class="input" type="number" min="1" step="1" value="1" aria-label="Quantity" data-qty required>
          <input class="input" type="number" min="0" step="0.01" aria-label="Unit price" data-price ${cfg.priceEditable ? '' : 'readonly tabindex="-1"'} required>
          <button type="button" class="icon-btn" aria-label="Remove item" data-remove>${icon('x')}</button>`;
        linesEl.appendChild(row);
        syncPrice(row);
      }
      function syncPrice(row) {
        const p = byId(row.querySelector('[data-product]').value);
        row.querySelector('[data-price]').value = cfg.defaultPrice(p);
        if (cfg.stockLimited) row.querySelector('[data-qty]').max = p.stock;
        recalc();
      }
      function recalc() {
        let total = 0;
        linesEl.querySelectorAll('.line').forEach((l) => { total += (Number(l.querySelector('[data-qty]').value) || 0) * (Number(l.querySelector('[data-price]').value) || 0); });
        m.el.querySelector('[data-total]').textContent = money(total);
      }

      addLine();
      m.el.addEventListener('click', (e) => {
        if (e.target.closest('[data-add-line]')) addLine();
        const rm = e.target.closest('[data-remove]');
        if (rm) { if (linesEl.children.length > 1) { rm.closest('.line').remove(); recalc(); } else toast('At least one item is needed', 'error'); }
      });
      linesEl.addEventListener('change', (e) => { if (e.target.matches('[data-product]')) syncPrice(e.target.closest('.line')); });
      linesEl.addEventListener('input', recalc);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const items = [...linesEl.querySelectorAll('.line')].map((l) => {
          const it = { product_id: Number(l.querySelector('[data-product]').value), quantity: Number(l.querySelector('[data-qty]').value) };
          if (cfg.priceEditable) it.unit_cost = Number(l.querySelector('[data-price]').value);
          return it;
        });
        const btn = m.el.querySelector('[type=submit]');
        busy(btn, true, 'Creating');
        try {
          await api.post(cfg.endpoint, { [cfg.party.key]: Number(form.elements.party.value), items, notes: form.elements.notes.value.trim() });
          m.close(); toast(`${cfg.noun.replace(/^./, (c) => c.toUpperCase())} created`); load();
        } catch (ex) {
          m.el.querySelector('[data-err]').innerHTML = `<div class="form-error" role="alert">${esc(ex.message)}</div>`;
          busy(btn, false);
        }
      });
    }

    container.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-new')) openNew();
      else if (t.hasAttribute('data-reload') || t.dataset.retry !== undefined) { list.innerHTML = stateHTML.loading(); load(); }
      else if (t.dataset.view) showDetail(t.dataset.view);
      else if (t.dataset.act) {
        const row = rows.find((r) => String(r.id) === t.dataset.act);
        const action = cfg.actionsFor(row, ctx.user)[Number(t.dataset.i)];
        if (action.confirm) {
          const ok = await confirmDialog({ title: action.label + '?', message: action.confirm.replace('{id}', `${cfg.prefix}${row.id}`), confirmText: action.label, danger: !!action.danger });
          if (!ok) return;
        }
        busy(t, true);
        try { await api.patch(`${cfg.endpoint}/${row.id}/status`, { status: action.status }); toast(`${cfg.prefix}${row.id} is now ${action.status}`); await load(); }
        catch (ex) { toast(ex.message, 'error'); busy(t, false); }
      }
    };
    container.querySelector('[data-status]').addEventListener('change', (e) => { status = e.target.value; list.innerHTML = stateHTML.loading(); load(); });

    await load();
    return () => { container.onclick = null; };
  };
}
