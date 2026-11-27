import { CONFIG } from './config.js';

const TOKEN_KEY = 'inv_token';
const USER_KEY = 'inv_user';
const SESSION_KEY = 'inv_session_id';

export const session = {
  get token() { try { return localStorage.getItem(TOKEN_KEY); } catch (_) { return null; } },
  get user() { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (_) { return null; } },
  get sessionId() { try { return localStorage.getItem(SESSION_KEY); } catch (_) { return null; } },
  save(token, user, sessionId) {
    try {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
      if (sessionId) localStorage.setItem(SESSION_KEY, sessionId);
    } catch (_) { /* ignore */ }
  },
  clear() {
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(USER_KEY); localStorage.removeItem(SESSION_KEY); } catch (_) { /* ignore */ }
  },
  /** Tell the API this session ended, then clear local state. Fire-and-forget. */
  end() {
    const token = this.token;
    const sessionId = this.sessionId;
    try {
      if (token && sessionId) {
        fetch(`${CONFIG.API_URL}/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ session_id: sessionId }),
          keepalive: true,
        }).catch(() => { /* ignore - the session will expire after 12h */ });
      }
    } catch (_) { /* ignore */ }
    this.clear();
  },
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(method, path, body, { auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && session.token) headers.Authorization = `Bearer ${session.token}`;

  let res;
  try {
    res = await fetch(CONFIG.API_URL + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (_) {
    throw new ApiError('Cannot reach the server. Check that the backend is running and API_URL in js/config.js is correct.', 0);
  }

  let data = null;
  try { data = await res.json(); } catch (_) { /* empty body */ }

  if (!res.ok) {
    if (res.status === 401 && auth) {
      session.clear();
      if (!location.pathname.endsWith('/index.html') && location.pathname !== '/') location.replace('/index.html?expired=1');
    }
    throw new ApiError((data && data.error) || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b ?? {}),
  put: (p, b) => request('PUT', p, b ?? {}),
  patch: (p, b) => request('PATCH', p, b ?? {}),
  del: (p) => request('DELETE', p),
  login: (email, password) => request('POST', '/auth/login', { email, password }, { auth: false }),
  health: () => request('GET', '/health', undefined, { auth: false }),
};
