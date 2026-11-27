import { api, session } from './api.js';
import { CONFIG } from './config.js';
import { NAV, PAGES, ROLE_LABELS, can } from './nav.js';
import { esc, icon, initials, toast } from './ui.js';
import { setupNotifications, fetchNotifications } from './notifications.js';
import { setupAttendanceWidget } from './attendance-widget.js';

const VIEWS = {
  dashboard: () => import('./views/dashboard.js'),
  products: () => import('./views/products.js'),
  categories: () => import('./views/categories.js'),
  stock: () => import('./views/stock.js'),
  suppliers: () => import('./views/suppliers.js'),
  purchases: () => import('./views/purchases.js'),
  customers: () => import('./views/customers.js'),
  orders: () => import('./views/orders.js'),
  users: () => import('./views/users.js'),
  activity: () => import('./views/activity.js'),
};

const $ = (s) => document.querySelector(s);
let user = null;
let cleanup = null;
let navToken = 0;

/* ---------- theme ---------- */
const currentTheme = () => document.documentElement.getAttribute('data-theme') || 'light';
function toggleTheme() {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('theme', next); } catch (_) { /* ignore */ }
  const b = $('[data-theme-toggle]');
  if (b) b.innerHTML = icon(next === 'dark' ? 'sun' : 'moon');
  window.dispatchEvent(new Event('themechange'));
}

/* ---------- shell ---------- */
function buildShell() {
  const pages = NAV[user.role] || ['dashboard'];
  $('#sidebar').innerHTML = `
    <div class="sidebar-brand">
      <div class="brand-mark"><img src="/logo.svg" width="26" height="26" alt=""></div>
      <div class="brand-text"><strong>${esc(CONFIG.APP_NAME)}</strong><span>${esc(ROLE_LABELS[user.role] || '')} workspace</span></div>
    </div>
    <div class="sidebar-user">
      <div class="avatar">${esc(initials(user.name))}</div>
      <div class="sidebar-user-name"><strong>${esc(user.name)}</strong><span>${esc(user.email)}</span></div>
    </div>
    <nav class="sidebar-nav" aria-label="Main">
      <div class="nav-label">Menu</div>
      ${pages.map((p) => `<a class="nav-link" href="#/${p}" data-page="${p}">${icon(PAGES[p].icon)}<span>${esc(PAGES[p].label)}</span></a>`).join('')}
    </nav>
    <div class="sidebar-foot"><button class="btn btn-ghost btn-block" data-logout style="justify-content:flex-start">${icon('logout')} Sign out</button></div>`;

  $('#topbar').innerHTML = `
    <button class="icon-btn menu-btn" data-menu aria-label="Open menu" aria-expanded="false" aria-controls="sidebar">${icon('menu')}</button>
    <div class="topbar-title"><h1 id="page-title"></h1><p id="page-sub"></p></div>
    <div class="topbar-actions">
      <div class="attendance-slot" id="attendance-widget"></div>
      <div class="notification-wrap" id="notification-wrap">
        <button class="icon-btn notification-btn" id="notification-btn" aria-label="Notifications & Alerts" aria-expanded="false" title="Notifications & Alerts">
          ${icon('bell')}
          <span class="notification-badge" id="notification-badge" style="display:none">0</span>
        </button>
        <div class="notification-dropdown" id="notification-dropdown" style="display:none" role="region" aria-label="Notifications & Alerts Panel"></div>
      </div>
      <button class="icon-btn" data-theme-toggle aria-label="Toggle dark mode">${icon(currentTheme() === 'dark' ? 'sun' : 'moon')}</button>
      <div class="avatar" title="${esc(user.name)}" aria-hidden="true">${esc(initials(user.name))}</div>
    </div>`;
}

const setHeader = (title, subtitle = '') => {
  $('#page-title').textContent = title;
  $('#page-sub').textContent = subtitle;
  document.title = `${title} · ${CONFIG.APP_NAME}`;
};

function setNav(open) {
  document.body.classList.toggle('nav-open', open);
  const b = $('[data-menu]');
  if (b) b.setAttribute('aria-expanded', String(open));
}

/* ---------- router ---------- */
async function route() {
  const page = (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) || 'dashboard';
  if (!VIEWS[page] || !can(user, page)) { location.hash = '#/dashboard'; return; }

  const token = ++navToken;
  if (cleanup) { try { cleanup(); } catch (_) { /* ignore */ } cleanup = null; }
  setNav(false);
  document.querySelectorAll('.nav-link').forEach((a) => {
    const on = a.dataset.page === page;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });

  const view = $('#view');
  const meta = PAGES[page];
  setHeader(page === 'dashboard' ? 'Dashboard' : meta.label, meta.subtitle);
  view.replaceChildren();
  view.scrollTop = 0;
  window.scrollTo(0, 0);

  try {
    fetchNotifications(true);
    const mod = await VIEWS[page]();
    if (token !== navToken) return;
    const fn = await mod.render(view, { user, setHeader });
    if (token !== navToken) { if (typeof fn === 'function') fn(); return; }
    cleanup = typeof fn === 'function' ? fn : null;
  } catch (e) {
    if (token !== navToken) return;
    view.innerHTML = `<div class="card error-state"><strong>Something went wrong</strong><p>${esc(e.message)}</p><a class="btn" href="#/dashboard">Back to dashboard</a></div>`;
  }
}

function logout() {
  session.end();
  location.replace('/index.html');
}

/* ---------- start ---------- */
async function start() {
  // Check for expired session parameter
  const urlParams = new URLSearchParams(location.search);
  const isExpired = urlParams.get('expired') === '1';

  if (!session.token) {
    // If coming from expired session, show message
    if (isExpired) {
      $('#view').innerHTML = `<div class="card error-state"><strong>Your session has expired</strong><p>Please sign in again to continue.</p><button class="btn" onclick="location.reload()">Sign in</button></div>`;
    } else {
      location.replace('/index.html');
    }
    return;
  }

  try {
    user = (await api.get('/auth/me')).user;
    session.save(session.token, user);
  } catch (e) {
    if (e.status === 401) {
      // Session expired - clear and redirect
      sessionClearAndRedirect();
      return;
    }
    $('#view').innerHTML = `<div class="card error-state"><strong>Can't reach the server</strong><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Try again</button></div>`;
    return;
  }

  // If coming from expired session, clear the flag after successful login
  if (isExpired) {
    // Remove the expired parameter from history
    history.replaceState(history.state, '', '/app.html#/dashboard');
  }

  buildShell();
  setupNotifications();
  setupAttendanceWidget();

  // Listen for session expiry from attendance widget
  window.addEventListener('attendance:session-expired', () => {
    sessionClearAndRedirect();
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-menu]')) setNav(!document.body.classList.contains('nav-open'));
    else if (e.target.closest('.sidebar-scrim')) setNav(false);
    else if (e.target.closest('[data-theme-toggle]')) toggleTheme();
    else if (e.target.closest('[data-logout]')) logout();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('nav-open')) setNav(false); });
  window.matchMedia('(min-width: 861px)').addEventListener('change', (m) => { if (m.matches) setNav(false); });
  window.addEventListener('hashchange', route);
  // If another tab signs out, follow it.
  window.addEventListener('storage', (e) => { if (e.key === 'inv_token' && !e.newValue) location.replace('/index.html'); });
  window.addEventListener('offline', () => toast('You are offline', 'error'));

  route();
}

/** Clear session storage and redirect to login page. */
function sessionClearAndRedirect() {
  api.session.clear();
  window.location.replace('/index.html?expired=1');
}

start();
