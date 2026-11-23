import { api } from './api.js';
import { esc, icon, tableHTML, stateHTML, modal, confirmDialog, fieldHTML, resolveOptions, readForm, toast, busy, debounce } from './ui.js';

/**
 * Builds a list + add/edit/delete page for one resource.
 *
 * cfg: {
 *   noun, plural, endpoint, columns, fields,
 *   canWrite(user), canDeleteRow?(row, user), searchPlaceholder?, toolbar?: html,
 *   filters?: [{ label, test(row) }]   // optional quick filter dropdown
 * }
 */
export function crudView(cfg) {
  return async function render(container, ctx) {
    const canWrite = cfg.canWrite(ctx.user);
    let rows = [];
    let query = '';
    let filterIdx = 0;

    container.innerHTML = `
      <div class="page-head">
        <div class="toolbar">
          <div class="search"><span class="sr-only">Search</span>${icon('search')}<input class="input" type="search" placeholder="${esc(cfg.searchPlaceholder || `Search ${cfg.plural}`)}" data-search aria-label="Search ${esc(cfg.plural)}"></div>
          ${cfg.filters ? `<select class="select compact" data-filter aria-label="Filter">${cfg.filters.map((f, i) => `<option value="${i}">${esc(f.label)}</option>`).join('')}</select>` : ''}
        </div>
        ${canWrite ? `<button class="btn btn-primary" data-add>${icon('plus')} Add ${esc(cfg.noun)}</button>` : ''}
      </div>
      <div class="card table-card" data-list>${stateHTML.loading()}</div>`;

    const list = container.querySelector('[data-list]');

    function draw() {
      let data = rows;
      if (cfg.filters && filterIdx) data = data.filter(cfg.filters[filterIdx].test);
      if (query) data = data.filter((r) => Object.values(r).some((v) => v !== null && typeof v !== 'object' && String(v).toLowerCase().includes(query)));
      const actions = canWrite
        ? (r) => `<button class="btn btn-sm" data-edit="${r.id}">Edit</button>${(cfg.canDeleteRow ? cfg.canDeleteRow(r, ctx.user) : true) ? `<button class="btn btn-sm btn-danger" data-del="${r.id}">Delete</button>` : ''}`
        : null;
      list.innerHTML = tableHTML(cfg.columns, data, { actions, empty: query || filterIdx ? `No ${cfg.plural} match your search` : `No ${cfg.plural} yet` })
        + (data.length ? `<div class="table-foot">${data.length} of ${rows.length} ${esc(rows.length === 1 ? cfg.noun : cfg.plural)}</div>` : '');
    }

    async function load() {
      try { rows = await api.get(cfg.endpoint); draw(); }
      catch (e) { list.innerHTML = stateHTML.error(e.message); }
    }

    async function openForm(row) {
      const editing = !!row;
      const fields = cfg.fields.filter((f) => !(f.onlyCreate && editing)).map((f) => ({ ...f, required: typeof f.required === 'function' ? f.required(editing) : f.required, help: typeof f.help === 'function' ? f.help(editing) : f.help }));
      try { await resolveOptions(fields); } catch (e) { toast(e.message, 'error'); return; }
      const m = modal({
        title: `${editing ? 'Edit' : 'Add'} ${cfg.noun}`,
        body: `<form id="crud-form" novalidate><div data-err></div><div class="form-grid">${fields.map((f) => fieldHTML(f, row ? row[f.name] : undefined)).join('')}</div></form>`,
        footer: `<button class="btn" type="button" data-close>Cancel</button><button class="btn btn-primary" type="submit" form="crud-form">${editing ? 'Save changes' : `Add ${esc(cfg.noun)}`}</button>`,
      });
      const form = m.el.querySelector('form');
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = m.el.querySelector('[data-err]');
        err.innerHTML = '';
        if (!form.reportValidity()) return;
        const btn = m.el.querySelector('[type=submit]');
        busy(btn, true, 'Saving');
        try {
          const payload = readForm(form, fields);
          if (editing) await api.put(`${cfg.endpoint}/${row.id}`, payload); else await api.post(cfg.endpoint, payload);
          m.close();
          toast(`${cfg.noun[0].toUpperCase() + cfg.noun.slice(1)} ${editing ? 'updated' : 'added'}`);
          load();
        } catch (ex) {
          err.innerHTML = `<div class="form-error" role="alert">${esc(ex.message)}</div>`;
          busy(btn, false);
        }
      });
    }

    container.onclick = async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.retry !== undefined) { list.innerHTML = stateHTML.loading(); load(); }
      else if (t.hasAttribute('data-add')) openForm();
      else if (t.dataset.edit) openForm(rows.find((r) => String(r.id) === t.dataset.edit));
      else if (t.dataset.del) {
        const row = rows.find((r) => String(r.id) === t.dataset.del);
        const ok = await confirmDialog({ title: `Delete ${cfg.noun}?`, message: `${row.name || row.sku || '#' + row.id} will be removed permanently.`, confirmText: 'Delete', danger: true });
        if (!ok) return;
        try { await api.del(`${cfg.endpoint}/${row.id}`); toast(`${cfg.noun[0].toUpperCase() + cfg.noun.slice(1)} deleted`); load(); }
        catch (ex) { toast(ex.message, 'error'); }
      }
    };
    container.querySelector('[data-search]').addEventListener('input', debounce((e) => { query = e.target.value.trim().toLowerCase(); draw(); }, 120));
    const filter = container.querySelector('[data-filter]');
    if (filter) filter.addEventListener('change', (e) => { filterIdx = Number(e.target.value); draw(); });

    await load();
    return () => { container.onclick = null; };
  };
}
