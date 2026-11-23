import { api } from '../api.js';
import { esc, icon, tableHTML, stateHTML, modal, fieldHTML, readForm, toast, busy, badge, num, datetime, debounce } from '../ui.js';

const level = (p) => (p.stock === 0 ? 'out of stock' : p.stock <= p.reorder_level ? 'low' : 'ok');

export async function render(container) {
  let tab = 'levels';
  let products = [];
  let moves = [];
  let query = '';
  let filter = 'all';

  container.innerHTML = `
    <div class="tabs" role="tablist">
      <button class="tab" role="tab" data-tab="levels" aria-selected="true">Stock levels</button>
      <button class="tab" role="tab" data-tab="moves" aria-selected="false">Movement history</button>
    </div>
    <div data-panel></div>`;
  const panel = container.querySelector('[data-panel]');

  function levelsHTML() {
    let data = products;
    if (filter === 'low') data = data.filter((p) => p.stock > 0 && p.stock <= p.reorder_level);
    if (filter === 'out') data = data.filter((p) => p.stock === 0);
    if (query) data = data.filter((p) => `${p.name} ${p.sku}`.toLowerCase().includes(query));
    return tableHTML([
      { key: 'sku', label: 'SKU', kind: 'mono' },
      { key: 'name', label: 'Product', render: (r) => `<div class="cell-title">${esc(r.name)}</div><div class="cell-sub">${esc(r.category_name || '')}</div>` },
      { key: 'stock', label: 'In stock', kind: 'number' },
      { key: 'reorder_level', label: 'Reorder at', kind: 'number' },
      { key: 'level', label: 'Status', render: (r) => badge(level(r)) },
    ], data, { actions: (r) => `<button class="btn btn-sm" data-adjust="${r.id}">Adjust</button>`, empty: 'No products match' })
      + (data.length ? `<div class="table-foot">${data.length} of ${products.length} products</div>` : '');
  }

  function movesHTML() {
    return tableHTML([
      { key: 'created_at', label: 'When', kind: 'datetime' },
      { key: 'product_name', label: 'Product', render: (r) => `<div class="cell-title">${esc(r.product_name)}</div><div class="cell-sub mono">${esc(r.sku)}</div>` },
      { key: 'type', label: 'Type', kind: 'badge' },
      { key: 'quantity', label: 'Qty', kind: 'number' },
      { key: 'balance', label: 'Balance', kind: 'number' },
      { key: 'note', label: 'Note', render: (r) => `<span class="muted">${esc(r.note || '—')}</span>` },
      { key: 'user_name', label: 'By', render: (r) => esc(r.user_name || '—') },
    ], moves, { empty: 'No stock movement yet' });
  }

  async function load() {
    panel.innerHTML = stateHTML.loading();
    try {
      if (tab === 'levels') {
        products = await api.get('/products');
        panel.innerHTML = `
          <div class="page-head"><div class="toolbar">
            <div class="search">${icon('search')}<input class="input" type="search" placeholder="Search by name or SKU" data-search aria-label="Search products"></div>
            <select class="select compact" data-filter aria-label="Filter"><option value="all">All items</option><option value="low">Low stock</option><option value="out">Out of stock</option></select>
          </div></div>
          <div class="card table-card" data-table></div>`;
        panel.querySelector('[data-table]').innerHTML = levelsHTML();
        panel.querySelector('[data-search]').addEventListener('input', debounce((e) => { query = e.target.value.trim().toLowerCase(); panel.querySelector('[data-table]').innerHTML = levelsHTML(); }, 120));
        panel.querySelector('[data-filter]').addEventListener('change', (e) => { filter = e.target.value; panel.querySelector('[data-table]').innerHTML = levelsHTML(); });
        const f = panel.querySelector('[data-filter]'); f.value = filter;
      } else {
        moves = await api.get('/stock/movements');
        panel.innerHTML = `<div class="card table-card">${movesHTML()}</div>`;
      }
    } catch (e) { panel.innerHTML = stateHTML.error(e.message); }
  }

  function openAdjust(product) {
    const fields = [
      { name: 'type', label: 'What happened?', type: 'select', full: true, _options: [
        { value: 'in', label: 'Add stock (received / returned)' },
        { value: 'out', label: 'Remove stock (damaged / lost / used)' },
        { value: 'set', label: 'Set exact count (stock take)' }] },
      { name: 'quantity', label: 'Quantity', type: 'number', required: true, min: 0, step: '1', full: true },
      { name: 'note', label: 'Note', type: 'text', full: true, placeholder: 'Optional, e.g. cycle count correction' },
    ];
    const m = modal({
      title: 'Adjust stock',
      body: `<form id="adj" novalidate><div data-err></div>
        <p style="margin-bottom:14px"><span class="cell-title">${esc(product.name)}</span> <span class="muted">— currently <strong>${num(product.stock)}</strong> in stock</span></p>
        <div class="form-grid">${fields.map((f) => fieldHTML(f)).join('')}</div>
        <p class="muted" style="margin-top:12px" data-preview></p></form>`,
      footer: '<button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="adj">Save adjustment</button>',
    });
    const form = m.el.querySelector('form');
    const preview = m.el.querySelector('[data-preview]');
    const update = () => {
      const q = Number(form.elements.quantity.value);
      if (!Number.isFinite(q) || form.elements.quantity.value === '') { preview.textContent = ''; return; }
      const t = form.elements.type.value;
      const after = t === 'in' ? product.stock + q : t === 'out' ? product.stock - q : q;
      preview.innerHTML = after < 0 ? `<span style="color:var(--bad)">That would go below zero.</span>` : `New balance will be <strong>${num(after)}</strong>.`;
    };
    form.addEventListener('input', update);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const btn = m.el.querySelector('[type=submit]');
      busy(btn, true, 'Saving');
      try {
        await api.post('/stock/adjust', { product_id: product.id, ...readForm(form, fields) });
        m.close(); toast('Stock updated'); load();
      } catch (ex) {
        m.el.querySelector('[data-err]').innerHTML = `<div class="form-error" role="alert">${esc(ex.message)}</div>`;
        busy(btn, false);
      }
    });
  }

  container.onclick = (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.tab) {
      tab = t.dataset.tab;
      container.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b === t)));
      load();
    } else if (t.dataset.adjust) openAdjust(products.find((p) => String(p.id) === t.dataset.adjust));
    else if (t.dataset.retry !== undefined) load();
  };

  await load();
  return () => { container.onclick = null; };
}
