import { api } from '../api.js';
import { CONFIG } from '../config.js';
import { can } from '../nav.js';
import { esc, icon, money, num, compact, formatCell, tableHTML, stateHTML } from '../ui.js';
import { myAttendanceCard } from '../my-attendance.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const palette = () => [1, 2, 3, 4, 5, 6].map((i) => css(`--chart-${i}`));

const kpiValue = (k) => (k.kind === 'money' ? money(k.value) : k.kind === 'percent' ? `${num(k.value)}%` : k.kind === 'text' ? esc(k.value) : num(k.value));

function kpiHTML(k, user) {
  const hint = k.hintMoney !== undefined ? `${money(k.hintMoney)} ${esc(k.hintSuffix || '')}` : esc(k.hint || '');
  const inner = `<div class="kpi-label">${esc(k.label)}</div><div class="kpi-value">${kpiValue(k)}</div>${hint ? `<div class="kpi-hint">${hint}</div>` : ''}`;
  const cls = `card kpi ${k.tone ? 'tone-' + k.tone : ''}`;
  const page = k.link ? k.link.replace('#/', '') : '';
  return k.link && can(user, page) ? `<a class="${cls}" href="${esc(k.link)}">${inner}</a>` : `<div class="${cls}">${inner}</div>`;
}

function chartConfig(spec) {
  const colors = palette();
  const grid = css('--chart-grid');
  const muted = css('--text-muted');
  const fmt = (v) => (spec.money ? money(v) : num(v));
  const isPie = spec.type === 'doughnut';
  const horizontal = spec.type === 'hbar';
  const multi = spec.datasets.length > 1;

  const datasets = spec.datasets.map((d, i) => {
    if (isPie) return { ...d, backgroundColor: colors, borderColor: css('--surface'), borderWidth: 3, hoverOffset: 6 };
    if (spec.type === 'line') {
      return { ...d, borderColor: colors[0], backgroundColor: `${colors[0]}22`, fill: true, tension: 0.35, pointRadius: 3, pointHoverRadius: 6, pointBackgroundColor: colors[0], borderWidth: 2.5 };
    }
    return { ...d, backgroundColor: multi ? colors[i === 0 ? 1 : 3] : colors[0], borderRadius: 6, maxBarThickness: 34 };
  });

  const scales = isPie ? {} : {
    [horizontal ? 'y' : 'x']: { grid: { display: false }, ticks: { color: muted, maxRotation: 0, autoSkip: true, callback(v) { const l = this.getLabelForValue(v); return l.length > 18 ? `${l.slice(0, 17)}…` : l; } } },
    [horizontal ? 'x' : 'y']: { beginAtZero: true, grid: { color: grid }, border: { display: false }, ticks: { color: muted, precision: 0, callback: (v) => compact(v) } },
  };

  return {
    type: isPie ? 'doughnut' : spec.type === 'line' ? 'line' : 'bar',
    data: { labels: spec.labels, datasets },
    options: {
      indexAxis: horizontal ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      cutout: isPie ? '62%' : undefined,
      interaction: { mode: isPie ? 'nearest' : 'index', intersect: false },
      plugins: {
        legend: { display: isPie || multi, position: isPie ? 'bottom' : 'top', labels: { color: muted, boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 14 } },
        tooltip: { callbacks: { label: (c) => ` ${isPie ? c.label + ': ' : multi ? c.dataset.label + ': ' : ''}${fmt(isPie ? c.parsed : (horizontal ? c.parsed.x : c.parsed.y))}` } },
      },
      scales,
    },
  };
}

export async function render(container, ctx) {
  let charts = [];
  let data = null;
  let attendanceHtml = '';
  let timer = null;
  const destroyCharts = () => { charts.forEach((c) => c.destroy()); charts = []; };

  function drawCharts() {
    destroyCharts();
    if (!data) return;
    container.querySelectorAll('canvas[data-chart]').forEach((canvas) => {
      const spec = data.charts[Number(canvas.dataset.chart)];
      const box = canvas.parentElement;
      const empty = !spec.datasets.some((d) => d.data.some((v) => Number(v) > 0));
      if (!window.Chart) { box.innerHTML = '<div class="empty-chart">Charts could not be loaded (check your internet connection).</div>'; return; }
      if (empty) { box.innerHTML = '<div class="empty-chart">No data yet</div>'; return; }
      window.Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
      charts.push(new window.Chart(canvas, chartConfig(spec)));
    });
  }

  function draw() {
    const updated = new Date().toLocaleTimeString(CONFIG.LOCALE, { hour: '2-digit', minute: '2-digit' });
    container.innerHTML = `
      <div class="page-head">
        <span></span>
        <div class="toolbar"><span class="live-dot">Updated ${updated}</span><button class="btn btn-sm" data-refresh>${icon('refresh')} Refresh</button></div>
      </div>
      <div class="grid kpi-row">${data.kpis.map((k) => kpiHTML(k, ctx.user)).join('')}</div>
      <div class="grid chart-grid">
        ${data.charts.map((c, i) => `<section class="card ${c.wide ? 'wide' : ''}"><div class="card-head"><h3>${esc(c.title)}</h3></div><div class="card-body"><div class="chart-box"><canvas data-chart="${i}" role="img" aria-label="${esc(c.title)}"></canvas></div></div></section>`).join('')}
      </div>
      <div class="grid table-grid">
        ${data.tables.map((t) => `<section class="card table-card"><div class="card-head" style="padding-bottom:12px"><h3>${esc(t.title)}</h3>${t.link && can(ctx.user, t.link.replace('#/', '')) ? `<a href="${esc(t.link)}" class="btn btn-sm btn-ghost">View all</a>` : ''}</div>
          ${tableHTML(t.columns.map((c) => ({ ...c, render: undefined })), t.rows, { empty: 'Nothing to show yet' })}</section>`).join('')}
      </div>
      ${attendanceHtml}`;
    drawCharts();
  }

  async function load(initial) {
    if (initial) container.innerHTML = `<div class="grid kpi-row">${Array(4).fill(stateHTML.loading()).join('')}</div>`;
    try {
      data = await api.get('/dashboard');
      attendanceHtml = await myAttendanceCard();
      ctx.setHeader(data.title, data.subtitle);
      draw();
    } catch (e) {
      if (initial || !data) container.innerHTML = stateHTML.error(e.message);
    }
  }

  const onTheme = () => drawCharts();
  const onAttendance = () => { if (!document.hidden) load(false); };
  window.addEventListener('themechange', onTheme);
  window.addEventListener('attendance:changed', onAttendance);
  container.onclick = (e) => { if (e.target.closest('[data-refresh]')) load(false); else if (e.target.closest('[data-retry]')) load(true); };

  await load(true);
  if (CONFIG.DASHBOARD_REFRESH_MS > 0) timer = setInterval(() => { if (!document.hidden) load(false); }, CONFIG.DASHBOARD_REFRESH_MS);

  return () => { clearInterval(timer); destroyCharts(); window.removeEventListener('themechange', onTheme); window.removeEventListener('attendance:changed', onAttendance); container.onclick = null; };
}
