import { api } from './api.js';
import { confirmDialog, toast } from './ui.js';
import { fmtClock, fmtTime, fmtDay, fmtDuration, workedMinutes } from './time.js';

/**
 * Top-bar Check In / Check Out widget (all roles).
 *
 * State comes from GET /api/attendance/today on page load and is re-synced
 * every minute (and when the tab becomes visible again), so a new day or a
 * second tab never leaves a stale button behind.
 *
 * Button rules:
 *  - not checked in:   Check In enabled,  Check Out disabled
 *  - checked in:       Check In disabled, Check Out enabled
 *  - checked out:      both disabled, labelled "Attendance Completed"
 */

const state = { today: null, busy: false, ready: false };
let els = null;
let clockTimer = null;
let syncTimer = null;

const STATUS_TEXT = {
  not_checked_in: 'Not checked in',
  checked_in: 'Checked in',
  checked_out: 'Checked out',
};

function setButton(btn, label, short, tone, disabled) {
  if (!btn) return;
  btn.classList.toggle('btn-in', tone === 'in');
  btn.classList.toggle('btn-out', tone === 'out');
  btn.disabled = disabled;
  btn.querySelector('.att-long').textContent = label;
  btn.querySelector('.att-short').textContent = short;
  btn.setAttribute('aria-label', label);
}

function setBusy(disabled) {
  setButton(els.btnIn, els.btnInLabel, 'In', els.btnInTone, disabled);
  setButton(els.btnOut, 'Check Out', 'Out', 'out', disabled);
}

function tick() {
  if (!els) return;
  els.now.textContent = fmtClock();
  if (state.today && state.today.status === 'checked_in') {
    els.sub.textContent = `In ${fmtTime(state.today.check_in_time)} · ${fmtDuration(workedMinutes(state.today))}`;
  }
}

function render() {
  const t = state.today;
  if (!t) return;

  els.emp.textContent = t.employee_id || '—';
  els.branch.textContent = t.branch_name || '—';
  els.widget.title = `${t.employee_id || 'No employee ID'} · ${t.branch_name || 'No branch'} · ${STATUS_TEXT[t.status] || t.status}`;
  els.btnInLabel = t.status === 'not_checked_in' ? 'Check In' : 'Attendance Completed';
  els.btnInTone = t.status === 'not_checked_in' ? 'in' : '';

  // Enable/disable buttons based on attendance status
  if (t.status === 'not_checked_in') {
    // Check In enabled only if not checked in
    const checkInEnabled = state.today.status === 'not_checked_in';
    setButton(els.btnIn, 'Check In', 'In', 'in', !checkInEnabled);
    setButton(els.btnOut, 'Check Out', 'Out', '', true);
    els.sub.textContent = `${fmtDay(t.date)} · Not checked in`;
    els.dot.classList.remove('is-on');
  } else if (t.status === 'checked_in') {
    // Check In disabled, Check Out enabled when checked in
    setButton(els.btnIn, 'Check In', 'In', '', true);
    setButton(els.btnOut, 'Check Out', 'Out', 'out', false);
    els.sub.textContent = `${fmtDay(t.date)} · In ${fmtTime(t.check_in_time)} · ${fmtDuration(workedMinutes(t))}`;
    els.dot.classList.add('is-on');
    tick();
  } else {
    // Checked out - both disabled
    setButton(els.btnIn, 'Attendance Completed', 'Done', '', true);
    setButton(els.btnOut, 'Attendance Completed', 'Done', '', true);
    els.sub.textContent = `${fmtDay(t.date)} · In ${fmtTime(t.check_in_time)} · Out ${fmtTime(t.check_out_time)} · ${fmtDuration(t.total_minutes)}`;
    els.dot.classList.remove('is-on');
  }
}

async function refresh() {
  try {
    const today = await api.get('/attendance/today');
    state.today = today;
    state.ready = true;
    els.widget.hidden = false;
    els.widget.classList.remove('no-branch');
    render();
  } catch (e) {
    if (e.status === 401 || e.status === 403) {
      // Session expired - redirect to login and stop refresh intervals
      sessionClearAndRedirect();
      return;
    }
    if (!state.today) {
      els.widget.hidden = false;
      els.sub.textContent = 'Attendance unavailable';
      setBusy(true);
    }
  }
}

/** Clear session storage and redirect to login page. */
function sessionClearAndRedirect() {
  // Clear the sync and clock intervals from main.js by dispatching event
  // The main.js will handle the actual redirect after receiving the event
  window.dispatchEvent(new CustomEvent('attendance:session-expired'));
  // Also clear locally as a fallback
  api.session.clear();
  // Redirect to login - will be handled by main.js event listener
  // If navigation doesn't happen, fall back to direct redirect
  setTimeout(() => {
    if (!window.location.href.includes('index.html') && !window.location.href.includes('/index.html')) {
      window.location.replace('/index.html?expired=1');
    }
  }, 100);
}

async function punch(path, actionLabel) {
  state.busy = true;
  els.btnIn.classList.add('is-loading');
  els.btnOut.classList.add('is-loading');
  setBusy(true);
  try {
    const rec = await api.post(path);
    if (actionLabel === 'check-in') toast(`Checked in at ${fmtTime(rec.check_in_time)}`);
    else toast(`Checked out at ${fmtTime(rec.check_out_time)}`);
    await refresh();
    window.dispatchEvent(new CustomEvent('attendance:changed'));
  } catch (e) {
    toast(e.message, 'error');
    // Another tab may have punched first - re-sync the buttons.
    if (e.status === 400 || e.status === 409) await refresh();
  } finally {
    state.busy = false;
    els.btnIn.classList.remove('is-loading');
    els.btnOut.classList.remove('is-loading');
    if (state.today) render();
    else setBusy(false);
  }
}

async function onIn() {
  if (!state.today || state.busy) return;
  if (state.today.status === 'not_checked_in') {
    await punch('/attendance/check-in', 'check-in');
    return;
  }
  // Completed (or somehow checked in): the Check Out path below handles it.
  if (state.today.status === 'checked_in') await onOut();
}

async function onOut() {
  if (!state.today || state.busy || state.today.status !== 'checked_in') return;
  const ok = await confirmDialog({
    title: 'Check out now?',
    message: `Your working time will stop at ${fmtClock()}. You cannot check in again until tomorrow.`,
    confirmText: 'Check out',
    danger: true,
  });
  if (!ok) return;
  await punch('/attendance/check-out', 'check-out');
}

export function setupAttendanceWidget() {
  const slot = document.getElementById('attendance-widget');
  if (!slot || els) return;

  slot.innerHTML = `
    <div class="att-widget" data-att-widget hidden>
      <span class="att-dot" data-att-dot aria-hidden="true"></span>
      <div class="att-meta">
        <strong data-att-emp>—</strong>
        <span data-att-branch>—</span>
      </div>
      <div class="att-clock">
        <strong data-att-now>—</strong>
        <span class="att-sub" data-att-sub>Loading…</span>
      </div>
      <button class="btn att-btn" type="button" data-att-btn-in disabled aria-label="Check In">
        <span class="att-long">Check In</span>
        <span class="att-short">In</span>
      </button>
      <button class="btn att-btn" type="button" data-att-btn-out disabled aria-label="Check Out">
        <span class="att-long">Check Out</span>
        <span class="att-short">Out</span>
      </button>
    </div>`;

  els = {
    widget: slot.querySelector('[data-att-widget]'),
    dot: slot.querySelector('[data-att-dot]'),
    emp: slot.querySelector('[data-att-emp]'),
    branch: slot.querySelector('[data-att-branch]'),
    now: slot.querySelector('[data-att-now]'),
    sub: slot.querySelector('[data-att-sub]'),
    btnIn: slot.querySelector('[data-att-btn-in]'),
    btnOut: slot.querySelector('[data-att-btn-out]'),
    btnInLabel: 'Check In',
    btnInTone: 'in',
  };

  els.btnIn.addEventListener('click', onIn);
  els.btnOut.addEventListener('click', onOut);
  clockTimer = setInterval(tick, 1000);
  syncTimer = setInterval(() => { if (!document.hidden && !state.busy) refresh(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !state.busy) refresh(); });
  tick();
  refresh();
}
