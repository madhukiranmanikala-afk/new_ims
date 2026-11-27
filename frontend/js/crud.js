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

      // --- typed validation (fields with a custom `validate` fn) ---
      // Each invalid field gets a red border (via aria-invalid + a visible error
      // div under the field), and the submit button stays disabled until the
      // form passes `form.checkValidity()`.
      const live = {};
      m.el.querySelectorAll('.field').forEach((wrap) => {
        const el = wrap.querySelector('input, select, textarea');
        if (!el || !el.name) return;
        const f = fields.find((x) => x.name === el.name);
        if (!f) return;
        const errDiv = document.createElement('div');
        errDiv.className = 'form-error';
        errDiv.setAttribute('role', 'alert');
        errDiv.setAttribute('data-ferr', f.name);
        errDiv.hidden = true;
        wrap.after(errDiv);
        live[f.name] = { el, f, errDiv };
      });

      const showLiveErr = (entry, msg) => {
        entry.el.setAttribute('aria-invalid', msg ? 'true' : 'false');
        entry.errDiv.hidden = !msg;
        entry.errDiv.textContent = msg || '';
        entry.f.validate && entry.el.setCustomValidity(msg || '');
      };

      const updateSubmit = () => {
        const btn = m.el.querySelector('[type=submit]');
        if (btn) btn.disabled = !form.checkValidity();
      };

      Object.values(live).forEach(({ el, f }) => {
        if (!f.validate && !f.sanitize) return;
        const entry = live[f.name];
        const refresh = () => {
          if (f.sanitize && el.value !== f.sanitize(el.value)) el.value = f.sanitize(el.value); // block invalid chars while typing
          showLiveErr(entry, f.validate ? f.validate(el.value) : null);
        };
        el.addEventListener('input', refresh);
        refresh(); // validate/sanitize as soon as the modal opens
      });

      // maxDigits: on typing, keep only digits (for tel fields) - truncates to the cap
      Object.values(live).forEach(({ el, f }) => {
        if (!f.maxDigits) return;
        el.addEventListener('input', () => {
          el.value = el.value.replace(/\D/g, '').slice(0, f.maxDigits);
        });
      });

      // Live submit-state: disable submit until the form passes validation
      form.querySelectorAll('input, select, textarea').forEach((el) => el.addEventListener('input', updateSubmit));
      updateSubmit();

      // Real-time protection: disallow letters/characters in mobile/tel fields
      form.querySelectorAll('input[type="tel"]').forEach((telInput) => {
        telInput.addEventListener('input', () => {
          if (/[a-zA-Z]/.test(telInput.value)) {
            telInput.value = telInput.value.replace(/[a-zA-Z]/g, '');
            toast('Letters are not allowed in mobile number. Please enter numbers only.', 'error');
          }
        });
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const err = m.el.querySelector('[data-err]');
        err.innerHTML = '';
        if (!form.reportValidity()) return;
        // sanitize + run the custom validators once more before saving
        const hasCustomErr = fields.some((f) => {
          const el = form.elements[f.name];
          if (f.sanitize && el && el.value !== f.sanitize(el.value)) el.value = f.sanitize(el.value);
          if (!f.validate) return false;
          const msg = f.validate(el?.value);
          showLiveErr(live[f.name], msg);
          return !!msg;
        });
        if (hasCustomErr) { updateSubmit(); return; }

        // Validation for mobile/tel fields to ensure no alphabetic characters
        for (const f of fields) {
          if (f.type === 'tel') {
            const val = form.elements[f.name]?.value?.trim();
            if (val) {
              if (/[a-zA-Z]/.test(val)) {
                err.innerHTML = `<div class="form-error" role="alert">Please enter a valid mobile number. Letters and characters are not allowed.</div>`;
                return;
              }
              const digits = val.replace(/\D/g, '');
              if (!/^\+?[0-9\s\-().]{7,25}$/.test(val) || digits.length < 7 || digits.length > 15) {
                err.innerHTML = `<div class="form-error" role="alert">Please enter a valid mobile number (7 to 15 digits, digits only, no letters).</div>`;
                return;
              }
            }
          }
        }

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
