import { api, session } from '../api.js';
import { CONFIG } from '../config.js';
import { ROLE_LABELS } from '../nav.js';
import { esc, icon, num, badge, tableHTML, toast, busy, debounce } from '../ui.js';

/**
 * Owner-only Activity History.
 *
 *  - Login / Logout History  (GET /api/activity)
 *  - Attendance              (GET /api/attendance)
 *
 * Times always come from the server; anything shown here is rendered in
 * Asia/Kolkata, e.g. "24 Nov 2026, 10:15 AM".
 */

const REFRESH_MS = 30000;
const IST = 'Asia/Kolkata';
const PAGE_SIZE = 20;

const upper = (s) => s.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());

const dtFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST,
});
const timeFmt = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST,
});
const dayFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: IST,
});
const clockFmt = new Intl.DateTimeFormat('en-IN', {
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: IST,
});

const fmtDT = (v) => (v ? upper(dtFmt.format(new Date(v))).replace(/\s+/g, ' ').trim() : '—');
const fmtTime = (v) => (v ? upper(timeFmt.format(new Date(v))).replace(/\s+/g, ' ').trim() : '—');
const fmtDay = (v) => (v ? dayFmt.format(new Date(`${v}T00:00:00Z`)).replace(/\s+/g, ' ').trim() : '—');
const fmtClock = (v) => upper(clockFmt.format(v ? new Date(v) : new Date())).replace(/\s+/g, ' ').trim();

const fmtDuration = (minutes) => {
  if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return '—';
  const total = Math.max(0, Math.round(Number(minutes)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
};

const workedMinutes = (row) => {
  if (row.total_minutes !== null && row.total_minutes !== undefined) return row.total_minutes;
  if (row.check_in_time && !row.check_out_time) {
    return Math.max(0, Math.floor((Date.now() - new Date(row.check_in_time).getTime()) / 60000));
  }
  return null;
};

const LOGIN_BADGE = {
  active: ['Active', 'good'],
  ended: ['Ended', ''],
  expired: ['Expired', 'warn'],
};
const ATTENDANCE_BADGE = {
  present: ['Present', 'good'],
  late: ['Late', 'warn'],
  half_day: ['Half day', 'info'],
  absent: ['Absent', 'bad'],
};
const statusBadge = (map, value) => {
  const [text, tone] = map[value] || [value || '—', ''];
  return badge(text, tone);
};

const LOGIN_COLUMNS = [
  { key: 'employee_id', label: 'Employee ID', kind: 'mono' },
  { key: 'name', label: 'Name' },
  { key: 'role', label: 'Role', render: (r) => esc(ROLE_LABELS[r.role] || r.role) },
  { key: 'branch_name', label: 'Branch', render: (r) => esc(r.branch_name || '—') },
  { key: 'login_time', label: 'Login Time', render: (r) => `<span class="cell-nowrap">${esc(fmtDT(r.login_time))}</span>` },
  { key: 'logout_time', label: 'Logout Time', render: (r) => `<span class="cell-nowrap">${esc(fmtDT(r.logout_time))}</span>` },
  { key: 'duration_minutes', label: 'Duration', render: (r) => `<span class="mono">${esc(fmtDuration(r.duration_minutes))}</span>` },
  { key: 'status', label: 'Status', render: (r) => statusBadge(LOGIN_BADGE, r.status) },
];

const ATTENDANCE_COLUMNS = [
  { key: 'employee_id', label: 'Employee ID', kind: 'mono' },
  { key: 'name', label: 'Name' },
  { key: 'branch_name', label: 'Branch', render: (r) => esc(r.branch_name || '—') },
  { key: 'attendance_date', label: 'Date', render: (r) => `<span class="cell-nowrap">${esc(fmtDay(r.attendance_date))}</span>` },
  { key: 'check_in_time', label: 'Check In', render: (r) => `<span class="cell-nowrap">${esc(fmtTime(r.check_in_time))}</span>` },
  { key: 'check_out_time', label: 'Check Out', render: (r) => `<span class="cell-nowrap">${esc(fmtTime(r.check_out_time))}</span>` },
  { key: 'total_minutes', label: 'Hours Worked', render: (r) => `<span class="mono">${esc(fmtDuration(workedMinutes(r)))}</span>` },
  { key: 'status', label: 'Status', render: (r) => statusBadge(ATTENDANCE_BADGE, r.status) },
];

const kpiHTML = (label, value, tone, hint) => `
  <div class="card kpi ${tone ? `tone-${tone}` : ''}">
    <div class="kpi-label">${esc(label)}</div>
    <div class="kpi-value">${num(value)}</div>
    ${hint ? `<div class="kpi-hint">${esc(hint)}</div>` : ''}
  </div>`;

const kpiSkeleton = () => `<div class="card kpi"><span class="skeleton skeleton-line" style="width:70%"></span><span class="skeleton skeleton-line" style="width:42%;height:24px;margin-top:12px;display:block"></span></div>`;

const tableSkeleton = () => `<div class="table-loading" aria-hidden="true">
  <span class="skeleton skeleton-line" style="width:88%"></span>
  <span class="skeleton skeleton-line" style="width:72%"></span>
  <span class="skeleton skeleton-line" style="width:81%"></span>
  <span class="skeleton skeleton-line" style="width:66%"></span>
  <span class="skeleton skeleton-line" style="width:76%"></span>
</div>`;

export async function render(container, ctx) {
  const state = {
    tab: 'logins',
    page: 1,
    limit: PAGE_SIZE,
    pages: 1,
    total: 0,
    rows: [],
    summary: null,
    branches: [],
    filters: { search: '', role: '', branch_id: '', date_from: '', date_to: '' },
  };
  let reqToken = 0;
  let timer = null;

  container.innerHTML = `
    <div class="page-head">
      <div class="tabs-scroll">
        <div class="tabs" role="tablist" aria-label="Activity history views">
          <button class="tab" type="button" role="tab" data-tab="logins" aria-selected="true">Login / Logout History</button>
          <button class="tab" type="button" role="tab" data-tab="attendance" aria-selected="false">Attendance</button>
        </div>
      </div>
      <div class="toolbar">
        <span class="live-dot" data-updated>Updated —</span>
        <button class="btn btn-sm" type="button" data-refresh>${icon('refresh')} Refresh</button>
      </div>
    </div>

    <div class="grid kpi-row" data-kpis>${kpiSkeleton().repeat(4)}</div>

    <div class="card filter-card">
      <div class="filter-bar">
        <div class="search">
          <span class="sr-only">Search</span>${icon('search')}
          <input class="input" type="search" data-search placeholder="Search name or employee ID" aria-label="Search by name or employee ID">
        </div>
        <label class="filter-field" data-role-field>
          <span>Role</span>
          <select class="select compact" data-filter="role" aria-label="Filter by role">
            <option value="">All roles</option>
            ${Object.entries(ROLE_LABELS).map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join('')}
          </select>
        </label>
        <label class="filter-field">
          <span>Branch</span>
          <select class="select compact" data-filter="branch_id" aria-label="Filter by branch">
            <option value="">All branches</option>
          </select>
        </label>
        <label class="filter-field">
          <span>From</span>
          <input class="input" type="date" data-filter="date_from" aria-label="From date">
        </label>
        <label class="filter-field">
          <span>To</span>
          <input class="input" type="date" data-filter="date_to" aria-label="To date">
        </label>
        <div class="filter-actions">
          <button class="btn btn-sm btn-ghost" type="button" data-reset>Reset</button>
          <button class="btn btn-sm" type="button" data-export>Export CSV</button>
        </div>
      </div>
    </div>

    <section class="card table-card">
      <div class="card-head" style="padding-bottom:12px">
        <h3 data-list-title>Login / Logout History</h3>
        <span class="cell-sub" data-count></span>
      </div>
      <div data-table>${tableSkeleton()}</div>
      <div data-pager></div>
    </section>`;

  const els = {
    kpis: container.querySelector('[data-kpis]'),
    table: container.querySelector('[data-table]'),
    pager: container.querySelector('[data-pager]'),
    count: container.querySelector('[data-count]'),
    title: container.querySelector('[data-list-title]'),
    updated: container.querySelector('[data-updated]'),
    search: container.querySelector('[data-search]'),
    roleField: container.querySelector('[data-role-field]'),
    role: container.querySelector('[data-filter="role"]'),
    branch: container.querySelector('[data-filter="branch_id"]'),
    dateFrom: container.querySelector('[data-filter="date_from"]'),
    dateTo: container.querySelector('[data-filter="date_to"]'),
    exportBtn: container.querySelector('[data-export]'),
  };

  const columnsFor = (tab) => (tab === 'logins' ? LOGIN_COLUMNS : ATTENDANCE_COLUMNS);

  const hasFilters = () => Object.values(state.filters).some(Boolean);

  function query() {
    const q = new URLSearchParams();
    q.set('page', String(state.page));
    q.set('limit', String(state.limit));
    if (state.filters.search) q.set('search', state.filters.search);
    if (state.filters.branch_id) q.set('branch_id', state.filters.branch_id);
    if (state.filters.date_from) q.set('date_from', state.filters.date_from);
    if (state.filters.date_to) q.set('date_to', state.filters.date_to);
    if (state.tab === 'logins' && state.filters.role) q.set('role', state.filters.role);
    return q;
  }

  function drawSummary() {
    const s = state.summary;
    if (!s) return;
    els.kpis.innerHTML = [
      kpiHTML('Online Now', s.online_now, 'good', 'Active sessions in the last 12 hours'),
      kpiHTML('Logins Today', s.logins_today, 'info'),
      kpiHTML('Check-ins Today', s.checkins_today, 'info'),
      kpiHTML('Late Arrivals', s.late_arrivals, s.late_arrivals ? 'warn' : 'good'),
    ].join('');
    els.updated.textContent = `Updated ${fmtClock(s.server_time)} IST`;
  }

  function pagerHTML() {
    if (!state.total) return '';
    return `<div class="table-foot pager">
      <span>${num(state.total)} ${state.total === 1 ? 'record' : 'records'} · page ${state.page} of ${state.pages}</span>
      <div class="pager-btns">
        <button class="btn btn-sm" type="button" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>Prev</button>
        <button class="btn btn-sm" type="button" data-page="${state.page + 1}" ${state.page >= state.pages ? 'disabled' : ''}>Next</button>
      </div>
    </div>`;
  }

  function drawList() {
    els.title.textContent = state.tab === 'logins' ? 'Login / Logout History' : 'Attendance';
    els.count.textContent = state.total ? `${num(state.total)} ${state.total === 1 ? 'record' : 'records'}` : '';
    els.table.innerHTML = tableHTML(columnsFor(state.tab), state.rows, {
      empty: hasFilters()
        ? 'No records match these filters'
        : (state.tab === 'logins' ? 'No login activity yet' : 'No attendance records yet'),
    });
    els.pager.innerHTML = pagerHTML();
  }

  async function loadSummary(silent = false) {
    try {
      state.summary = await api.get('/activity/summary');
      drawSummary();
    } catch (e) {
      if (!silent) {
        els.kpis.innerHTML = `<div class="card kpi tone-bad"><div class="kpi-label">Summary unavailable</div><div class="kpi-hint">${esc(e.message)}</div></div>`;
      }
    }
  }

  async function loadList({ silent = false } = {}) {
    const token = ++reqToken;
    if (!silent) {
      els.table.innerHTML = tableSkeleton();
      els.pager.innerHTML = '';
      els.table.setAttribute('aria-busy', 'true');
    }

    const endpoint = state.tab === 'logins' ? '/activity' : '/attendance';
    try {
      const data = await api.get(`${endpoint}?${query().toString()}`);
      if (token !== reqToken) return;
      state.rows = data.rows || [];
      state.total = data.total || 0;
      state.pages = data.pages || 1;
      drawList();
    } catch (e) {
      if (token !== reqToken) return;
      if (silent) return;
      els.table.innerHTML = `<div class="error-state">
        <strong>Couldn't load ${state.tab === 'logins' ? 'login history' : 'attendance'}</strong>
        <p>${esc(e.message)}</p>
        <button class="btn" type="button" data-retry>${icon('refresh')} Try again</button>
      </div>`;
      els.pager.innerHTML = '';
      els.count.textContent = '';
    } finally {
      if (token === reqToken) els.table.removeAttribute('aria-busy');
    }
  }

  async function refreshLive() {
    if (document.hidden) return;
    await Promise.allSettled([loadSummary(true), loadList({ silent: true })]);
  }

  function setTab(tab) {
    if (state.tab === tab) return;
    state.tab = tab;
    state.page = 1;
    state.rows = [];
    container.querySelectorAll('[data-tab]').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    });
    els.roleField.hidden = tab === 'attendance';
    els.exportBtn.disabled = tab === 'attendance';
    els.exportBtn.title = tab === 'attendance' ? 'CSV export is available on the Login / Logout History tab' : '';
    loadList();
  }

  function resetFilters() {
    state.filters = { search: '', role: '', branch_id: '', date_from: '', date_to: '' };
    state.page = 1;
    els.search.value = '';
    els.role.value = '';
    els.branch.value = '';
    els.dateFrom.value = '';
    els.dateTo.value = '';
    loadList();
  }

  async function downloadCsv(btn) {
    const q = query();
    q.delete('page');
    q.delete('limit');
    busy(btn, true, 'Exporting');
    try {
      const res = await fetch(`${CONFIG.API_URL}/activity/export?${q.toString()}`, {
        headers: session.token ? { Authorization: `Bearer ${session.token}` } : {},
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error((data && data.error) || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `activity-history-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Activity history exported');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      busy(btn, false);
    }
  }

  const onSearch = debounce(() => {
    state.filters.search = els.search.value.trim();
    state.page = 1;
    loadList();
  }, 260);

  container.onclick = (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) { setTab(tab.dataset.tab); return; }
    if (e.target.closest('[data-reset]')) { resetFilters(); return; }
    if (e.target.closest('[data-refresh]')) { loadSummary(); loadList(); return; }
    if (e.target.closest('[data-retry]')) { loadList(); return; }
    if (e.target.closest('[data-export]')) { downloadCsv(e.target.closest('[data-export]')); return; }
    const pageBtn = e.target.closest('[data-page]');
    if (pageBtn && !pageBtn.disabled) {
      const next = Number(pageBtn.dataset.page);
      if (Number.isInteger(next) && next >= 1 && next <= state.pages) {
        state.page = next;
        loadList();
      }
    }
  };

  container.oninput = (e) => {
    if (e.target.matches('[data-search]')) onSearch();
  };

  container.onchange = (e) => {
    const key = e.target.dataset.filter;
    if (!key) return;
    state.filters[key] = e.target.value;
    state.page = 1;
    loadList();
  };

  try {
    const branches = await api.get('/activity/branches');
    state.branches = Array.isArray(branches) ? branches : [];
    els.branch.innerHTML = `<option value="">All branches</option>${state.branches
      .map((b) => `<option value="${esc(b.id)}">${esc(b.name)}${b.code ? ` (${esc(b.code)})` : ''}</option>`)
      .join('')}`;
  } catch (_) {
    // The filter still works without the dropdown options.
  }

  await Promise.all([loadSummary(), loadList()]);

  if (ctx && ctx.setHeader) ctx.setHeader('Activity History', 'Team logins, sessions and attendance');

  timer = setInterval(refreshLive, REFRESH_MS);

  return () => {
    clearInterval(timer);
    reqToken++;
    container.onclick = null;
    container.oninput = null;
    container.onchange = null;
  };
}
