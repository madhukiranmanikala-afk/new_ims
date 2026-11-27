import { api } from './api.js';
import { esc, tableHTML, badge } from './ui.js';
import { fmtTime, fmtDay, fmtDuration, workedMinutes } from './time.js';

/** "My Attendance" card shown at the bottom of every role's dashboard. */

const BADGES = {
  present: ['Present', 'good'],
  late: ['Late', 'warn'],
  half_day: ['Half day', 'info'],
  absent: ['Absent', 'bad'],
};

const COLUMNS = [
  { key: 'attendance_date', label: 'Date', render: (r) => `<span class="cell-nowrap">${esc(fmtDay(r.attendance_date))}</span>` },
  { key: 'check_in_time', label: 'Check In', render: (r) => `<span class="cell-nowrap">${esc(fmtTime(r.check_in_time))}</span>` },
  { key: 'check_out_time', label: 'Check Out', render: (r) => `<span class="cell-nowrap">${esc(fmtTime(r.check_out_time))}</span>` },
  { key: 'total_minutes', label: 'Hours Worked', render: (r) => `<span class="mono">${esc(fmtDuration(workedMinutes(r)))}</span>` },
  {
    key: 'status',
    label: 'Status',
    render: (r) => {
      const [text, tone] = BADGES[r.status] || [r.status, ''];
      return badge(text, tone);
    },
  },
];

export async function myAttendanceCard() {
  let data;
  try {
    data = await api.get('/attendance/my?days=30');
  } catch (e) {
    return `<section class="card table-card my-attendance">
      <div class="card-head" style="padding-bottom:12px"><h3>My Attendance</h3><span class="cell-sub">Last 30 days</span></div>
      <div class="error-state"><strong>Couldn't load your attendance</strong><p>${esc(e.message)}</p></div>
    </section>`;
  }

  const rows = data.rows || [];
  const present = rows.filter((r) => r.status === 'present').length;
  const late = rows.filter((r) => r.status === 'late').length;
  const total = rows.reduce((sum, r) => sum + (Number(r.total_minutes) || 0), 0);
  const summary = rows.length
    ? `${present} present · ${late} late · ${fmtDuration(total)} total`
    : 'Last 30 days';

  return `<section class="card table-card my-attendance">
    <div class="card-head" style="padding-bottom:12px">
      <h3>My Attendance</h3>
      <span class="cell-sub">${esc(summary)}</span>
    </div>
    ${tableHTML(COLUMNS, rows, { empty: 'No attendance records in the last 30 days' })}
  </section>`;
}
