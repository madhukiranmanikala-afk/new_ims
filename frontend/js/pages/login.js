import { api, session } from '../api.js';
import { CONFIG } from '../config.js';
import { ROLE_LABELS } from '../nav.js';
import { esc, icon, busy } from '../ui.js';

const DEMOS = [
  ['owner@demo.com', 'owner'],
  ['product@demo.com', 'product_manager'],
  ['sales@demo.com', 'sales_manager'],
  ['stock@demo.com', 'stock_manager'],
  ['purchase@demo.com', 'purchase_manager'],
  ['orders@demo.com', 'order_manager'],
];

const root = document.getElementById('login-root');
const go = () => location.replace('/app.html#/dashboard');

if (session.token) go();

const expired = new URLSearchParams(location.search).get('expired');

root.innerHTML = `
  <button class="icon-btn login-theme" type="button" data-theme-toggle aria-label="Toggle dark mode">${icon(document.documentElement.getAttribute('data-theme') === 'dark' ? 'sun' : 'moon')}</button>
  <div class="login-card">
    <h2>Welcome back</h2>
    <p class="sub">Sign in to manage your inventory.</p>
    <form id="login-form" novalidate>
      <div id="login-msg">${expired ? '<div class="form-error" role="alert">Your session expired. Please sign in again.</div>' : ''}</div>
      <div class="field"><label for="email">Email</label><input class="input" id="email" name="email" type="email" autocomplete="username" required placeholder="you@company.com"></div>
      <div class="field"><label for="password">Password</label>
        <div class="pw-wrap"><input class="input" id="password" name="password" type="password" autocomplete="current-password" required><button class="pw-toggle" type="button" data-pw aria-label="Show password">Show</button></div></div>
      <button class="btn btn-primary btn-block" type="submit">Sign in</button>
    </form>
    ${CONFIG.SHOW_DEMO_LOGINS ? `
      <div class="demo"><div class="demo-title">Demo accounts — tap to fill</div>
        <div class="demo-grid">${DEMOS.map(([email, role]) => `<button type="button" class="demo-chip" data-email="${esc(email)}"><strong>${esc(ROLE_LABELS[role])}</strong><span>${esc(email)}</span></button>`).join('')}</div></div>` : ''}
  </div>
  <p class="login-foot"><span class="live-dot" id="server-state">Checking server…</span></p>`;

const form = root.querySelector('#login-form');
const msg = root.querySelector('#login-msg');

root.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-email]');
  if (chip) { form.email.value = chip.dataset.email; form.password.value = CONFIG.DEMO_PASSWORD; form.password.focus(); }
  if (e.target.closest('[data-pw]')) {
    const b = e.target.closest('[data-pw]');
    const show = form.password.type === 'password';
    form.password.type = show ? 'text' : 'password';
    b.textContent = show ? 'Hide' : 'Show';
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  }
  if (e.target.closest('[data-theme-toggle]')) {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (_) { /* ignore */ }
    e.target.closest('[data-theme-toggle]').innerHTML = icon(next === 'dark' ? 'sun' : 'moon');
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.innerHTML = '';
  if (!form.reportValidity()) return;
  const btn = form.querySelector('[type=submit]');
  busy(btn, true, 'Signing in');
  try {
    const { token, user, session_id } = await api.login(form.email.value.trim(), form.password.value);
    session.save(token, user, session_id);
    go();
  } catch (ex) {
    msg.innerHTML = `<div class="form-error" role="alert">${esc(ex.message)}</div>`;
    busy(btn, false);
    form.password.select();
  }
});

// Small connection check so setup problems are obvious.
api.health().then(
  () => { const s = document.getElementById('server-state'); s.textContent = 'Server connected'; },
  () => { const s = document.getElementById('server-state'); s.textContent = 'Server not reachable'; s.style.setProperty('--good', 'var(--bad)'); },
);
