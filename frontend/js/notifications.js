import { api } from './api.js';
import { esc, icon, toast } from './ui.js';

let alerts = [];
let summary = { outOfStock: 0, lowStock: 0, pendingOrders: 0, pendingPurchases: 0 };
let activeTab = 'all'; // 'all' | 'stock' | 'orders'
let isOpen = false;
let pollTimer = null;
let lastKnownCriticalCount = 0;

/* ---------- LocalStorage Helpers ---------- */
const DISMISSED_KEY = 'inv_dismissed_alerts';
const READ_KEY = 'inv_read_alerts';
const MUTE_KEY = 'inv_notifications_muted';

function getDismissed() {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) || '[]')); } catch { return new Set(); }
}
function setDismissed(set) {
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set])); } catch {}
}

function getRead() {
  try { return new Set(JSON.parse(localStorage.getItem(READ_KEY) || '[]')); } catch { return new Set(); }
}
function setRead(set) {
  try { localStorage.setItem(READ_KEY, JSON.stringify([...set])); } catch {}
}

export function isMuted() {
  return localStorage.getItem(MUTE_KEY) === 'true';
}
export function setMuted(val) {
  localStorage.setItem(MUTE_KEY, String(val));
}

/* ---------- Audio Chime (Web Audio API) ---------- */
function playAlertChime() {
  if (isMuted()) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12); // A5
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.start(now);
    osc.stop(now + 0.32);
  } catch (_) {
    /* AudioContext might be restricted until user gesture */
  }
}

/* ---------- Notification Center UI ---------- */
function getActiveAlerts() {
  const dismissed = getDismissed();
  return alerts.filter((a) => !dismissed.has(a.id));
}

function getFilteredAlerts() {
  const active = getActiveAlerts();
  if (activeTab === 'stock') return active.filter((a) => a.type === 'stock');
  if (activeTab === 'orders') return active.filter((a) => a.type === 'order' || a.type === 'purchase');
  return active;
}

export function updateBadge() {
  const badgeEl = document.getElementById('notification-badge');
  const btnEl = document.getElementById('notification-btn');
  if (!badgeEl || !btnEl) return;

  const active = getActiveAlerts();
  const read = getRead();
  const unreadCount = active.filter((a) => !read.has(a.id)).length;
  const hasCritical = active.some((a) => a.severity === 'critical');

  if (unreadCount > 0) {
    badgeEl.textContent = unreadCount > 99 ? '99+' : unreadCount;
    badgeEl.style.display = 'inline-flex';
    badgeEl.className = `notification-badge ${hasCritical ? 'is-critical' : ''}`;
    btnEl.classList.add('has-unread');
    if (hasCritical) btnEl.classList.add('has-critical');
    else btnEl.classList.remove('has-critical');
  } else {
    badgeEl.style.display = 'none';
    btnEl.classList.remove('has-unread', 'has-critical');
  }
}

function renderPanel() {
  const panelEl = document.getElementById('notification-dropdown');
  if (!panelEl) return;

  const active = getActiveAlerts();
  const read = getRead();
  const filtered = getFilteredAlerts();
  const unreadCount = active.filter((a) => !read.has(a.id)).length;
  const muted = isMuted();

  const stockCount = active.filter((a) => a.type === 'stock').length;
  const orderCount = active.filter((a) => a.type === 'order' || a.type === 'purchase').length;

  panelEl.innerHTML = `
    <div class="notification-head">
      <div class="notification-head-title">
        <strong>Alerts & Notifications</strong>
        ${unreadCount > 0 ? `<span class="badge ${active.some((a) => a.severity === 'critical') ? 'bad' : 'warn'}">${unreadCount} new</span>` : ''}
      </div>
      <div class="notification-head-actions">
        <button class="icon-btn icon-btn-sm" data-notif-action="toggle-sound" title="${muted ? 'Unmute alerts sound' : 'Mute alerts sound'}" aria-label="Toggle sound">
          ${icon(muted ? 'volumeX' : 'volume')}
        </button>
        ${unreadCount > 0 ? `<button class="btn btn-sm btn-ghost notif-action-btn" data-notif-action="mark-read">Mark all as read</button>` : ''}
        <button class="icon-btn icon-btn-sm" data-notif-action="close" aria-label="Close notifications">${icon('x')}</button>
      </div>
    </div>

    <div class="notification-tabs">
      <button class="notif-tab ${activeTab === 'all' ? 'active' : ''}" data-tab="all">
        All (${active.length})
      </button>
      <button class="notif-tab ${activeTab === 'stock' ? 'active' : ''}" data-tab="stock">
        Stock Alerts (${stockCount})
      </button>
      <button class="notif-tab ${activeTab === 'orders' ? 'active' : ''}" data-tab="orders">
        Orders (${orderCount})
      </button>
    </div>

    <div class="notification-body">
      ${
        filtered.length === 0
          ? `
          <div class="notification-empty">
            <div class="empty-icon">${icon('check')}</div>
            <strong>All caught up!</strong>
            <p>No active alerts or warnings in this category.</p>
          </div>
        `
          : `
          <div class="notification-list">
            ${filtered
              .map((item) => {
                const isRead = read.has(item.id);
                const sevCls = item.severity === 'critical' ? 'critical' : item.severity === 'warn' ? 'warn' : 'info';
                const badgeCls = item.severity === 'critical' ? 'bad' : item.severity === 'warn' ? 'warn' : item.severity === 'violet' ? 'violet' : 'info';
                return `
                  <div class="notification-item ${sevCls} ${isRead ? 'read' : 'unread'}" data-item-id="${esc(item.id)}">
                    <div class="notif-icon-col">
                      <span class="notif-severity-dot"></span>
                    </div>
                    <div class="notif-content">
                      <div class="notif-top">
                        <span class="badge ${badgeCls}">${esc(item.badge || 'Alert')}</span>
                        <span class="notif-time">${esc(item.time || '')}</span>
                      </div>
                      <h4 class="notif-title">${esc(item.title)}</h4>
                      <p class="notif-desc">${esc(item.message)}</p>
                      <div class="notif-actions">
                        ${
                          item.link
                            ? `<a href="${esc(item.link)}" class="btn btn-sm btn-primary notif-link-btn" data-notif-action="follow-link">${esc(item.actionText || 'View details')}</a>`
                            : ''
                        }
                        <button class="btn btn-sm btn-ghost" data-notif-dismiss="${esc(item.id)}" title="Dismiss this alert">Dismiss</button>
                      </div>
                    </div>
                    <button class="notif-item-close" data-notif-dismiss="${esc(item.id)}" aria-label="Dismiss alert">${icon('x')}</button>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
      }
    </div>

    ${
      active.length > 0
        ? `
      <div class="notification-foot">
        <button class="btn btn-sm btn-ghost" data-notif-action="clear-all">Dismiss all alerts</button>
        <button class="btn btn-sm btn-ghost" data-notif-action="refresh">${icon('refresh')} Refresh</button>
      </div>
    `
        : ''
    }
  `;
}

export function openNotifications() {
  const panelEl = document.getElementById('notification-dropdown');
  const btnEl = document.getElementById('notification-btn');
  if (!panelEl || !btnEl) return;

  isOpen = true;
  btnEl.setAttribute('aria-expanded', 'true');
  panelEl.style.display = 'flex';
  renderPanel();

  // Mark currently open alerts as read after a brief pause
  setTimeout(() => {
    const active = getActiveAlerts();
    const read = getRead();
    active.forEach((a) => read.add(a.id));
    setRead(read);
    updateBadge();
  }, 1000);
}

export function closeNotifications() {
  const panelEl = document.getElementById('notification-dropdown');
  const btnEl = document.getElementById('notification-btn');
  if (!panelEl || !btnEl) return;

  isOpen = false;
  btnEl.setAttribute('aria-expanded', 'false');
  panelEl.style.display = 'none';
}

export function toggleNotifications() {
  if (isOpen) closeNotifications();
  else openNotifications();
}

/* ---------- Data Fetcher ---------- */
export async function fetchNotifications(silent = false) {
  try {
    const res = await api.get('/notifications');
    alerts = res.alerts || [];
    summary = res.summary || {};

    const active = getActiveAlerts();
    const criticalCount = active.filter((a) => a.severity === 'critical').length;

    // Trigger audio & toast notification if critical alerts increased
    if (!silent && criticalCount > lastKnownCriticalCount && lastKnownCriticalCount !== 0) {
      playAlertChime();
      const firstCrit = active.find((a) => a.severity === 'critical');
      if (firstCrit) {
        toast(`⚠️ ${firstCrit.title}: ${firstCrit.message}`, 'error');
      }
    }
    lastKnownCriticalCount = criticalCount;

    updateBadge();
    if (isOpen) renderPanel();
  } catch (err) {
    // Graceful fallback if endpoint encounters an issue
    console.warn('Could not load notifications:', err.message);
  }
}

/* ---------- Setup & Event Bindings ---------- */
export function setupNotifications() {
  const wrap = document.getElementById('notification-wrap');
  if (!wrap) return;

  // Toggle on bell button click
  const btn = document.getElementById('notification-btn');
  if (btn) {
    btn.onclick = (e) => {
      e.stopPropagation();
      toggleNotifications();
    };
  }

  // Handle panel interactions
  wrap.addEventListener('click', (e) => {
    const target = e.target;

    // Dismiss single alert
    const dismissBtn = target.closest('[data-notif-dismiss]');
    if (dismissBtn) {
      const id = dismissBtn.getAttribute('data-notif-dismiss');
      const dismissed = getDismissed();
      dismissed.add(id);
      setDismissed(dismissed);
      updateBadge();
      renderPanel();
      return;
    }

    // Follow link button
    const linkBtn = target.closest('[data-notif-action="follow-link"]');
    if (linkBtn) {
      closeNotifications();
      return;
    }

    // Filter tab switch
    const tabBtn = target.closest('[data-tab]');
    if (tabBtn) {
      activeTab = tabBtn.getAttribute('data-tab');
      renderPanel();
      return;
    }

    // Header / Footer actions
    const actionBtn = target.closest('[data-notif-action]');
    if (actionBtn) {
      const action = actionBtn.getAttribute('data-notif-action');
      if (action === 'close') {
        closeNotifications();
      } else if (action === 'toggle-sound') {
        const next = !isMuted();
        setMuted(next);
        if (!next) playAlertChime();
        renderPanel();
      } else if (action === 'mark-read') {
        const active = getActiveAlerts();
        const read = getRead();
        active.forEach((a) => read.add(a.id));
        setRead(read);
        updateBadge();
        renderPanel();
      } else if (action === 'clear-all') {
        const dismissed = getDismissed();
        alerts.forEach((a) => dismissed.add(a.id));
        setDismissed(dismissed);
        updateBadge();
        renderPanel();
        toast('All alerts dismissed');
      } else if (action === 'refresh') {
        fetchNotifications(false);
      }
    }
  });

  // Close on click outside
  document.addEventListener('click', (e) => {
    if (isOpen && !wrap.contains(e.target)) {
      closeNotifications();
    }
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      closeNotifications();
    }
  });

  // Initial load
  fetchNotifications(true);

  // Background polling every 30 seconds
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      fetchNotifications(false);
    }
  }, 30000);
}
