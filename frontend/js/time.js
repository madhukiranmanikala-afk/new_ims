/**
 * Small shared formatters. Every value is rendered in Asia/Kolkata regardless
 * of the viewer's machine timezone (the server is the source of truth).
 */
export const IST = 'Asia/Kolkata';

const upper = (s) => s.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
const tidy = (s) => upper(s).replace(/\s+/g, ' ').trim();

const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST });
const clockFmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: IST });
const dayFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: IST });
const dtFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: true, timeZone: IST,
});

/** "10:15 AM" from a timestamptz. */
export const fmtTime = (v) => (v ? tidy(timeFmt.format(new Date(v))) : '—');

/** "24 Nov 2026, 10:15 AM" from a timestamptz. */
export const fmtDateTime = (v) => (v ? tidy(dtFmt.format(new Date(v))) : '—');

/** "24 Nov 2026" from a YYYY-MM-DD date string (no timezone drift). */
export const fmtDay = (v) => (v ? tidy(dayFmt.format(new Date(`${v}T00:00:00Z`))) : '—');

/** Live clock, e.g. "10:15:42 AM". */
export const fmtClock = (v = new Date()) => tidy(clockFmt.format(v));

/** 95 -> "1h 35m", 7 -> "7m". */
export const fmtDuration = (minutes) => {
  if (minutes === null || minutes === undefined || Number.isNaN(Number(minutes))) return '—';
  const total = Math.max(0, Math.round(Number(minutes)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
};

/** Minutes worked so far for an open record, or the stored total. */
export const workedMinutes = (row) => {
  if (!row) return null;
  if (row.total_minutes !== null && row.total_minutes !== undefined) return row.total_minutes;
  if (row.check_in_time && !row.check_out_time) {
    return Math.max(0, Math.floor((Date.now() - new Date(row.check_in_time).getTime()) / 60000));
  }
  return null;
};
