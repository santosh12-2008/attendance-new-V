// Adds the login token to every /api request and renews it when it expires.
//
// This must be installed before React renders anything (see main.jsx). React runs
// child effects before parent effects, so installing it from inside <App> meant that
// after a page reload the dashboards fetched without a token and came up blank.

const STAFF_ROLES = ['cr', 'main_lr', 'batch_cr', 'batch_lr', 'admin'];
const KEY = 'knowurattendance_user';

let listener = () => {};
export function onSessionChange(fn) {
  listener = fn;
  return () => { listener = () => {}; };
}

export function readStoredUser() {
  try {
    const raw = sessionStorage.getItem(KEY) || localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStoredUser(user) {
  const staff = STAFF_ROLES.includes(user.role);
  (staff ? sessionStorage : localStorage).setItem(KEY, JSON.stringify(user));
  (staff ? localStorage : sessionStorage).removeItem(KEY);
  localStorage.setItem('attendance_token', user.token || '');
}

export function clearStoredUser() {
  sessionStorage.removeItem(KEY);
  localStorage.removeItem(KEY);
  localStorage.removeItem('attendance_token');
}

const originalFetch = window.fetch.bind(window);
let refreshPromise = null;

// Resolves to { token } on success, or { expired: true } only when the server really
// rejects the session. A network blip or server error must not log the CR out.
export function renewAccessToken() {
  if (refreshPromise) return refreshPromise;
  const stored = readStoredUser();
  if (!stored?.refresh_token && !stored?.token) return Promise.resolve({ expired: true });

  refreshPromise = (async () => {
    try {
      const res = await originalFetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(stored.refresh_token ? { refresh_token: stored.refresh_token } : { access_token: stored.token }),
      });
      if (!res.ok) return { expired: res.status === 401 || res.status === 403 };
      const data = await res.json();
      if (!data?.token) return {};
      const next = { ...stored, token: data.token, refresh_token: data.refresh_token || stored.refresh_token };
      saveStoredUser(next);
      listener(next);
      return { token: data.token };
    } catch {
      return {};
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

const PUBLIC_AUTH = ['/api/auth/login', '/api/auth/refresh', '/api/auth/password-reset', '/api/auth/first-login'];

window.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : (input?.url || '');
  if (!url.startsWith('/api/') || PUBLIC_AUTH.some((p) => url.startsWith(p))) {
    return originalFetch(input, init);
  }

  const withToken = (token, overwrite) => {
    const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
    if (token && (overwrite || !headers.has('Authorization'))) headers.set('Authorization', `Bearer ${token}`);
    return { ...init, headers };
  };

  const response = await originalFetch(input, withToken(readStoredUser()?.token, false));
  if (response.status !== 401 || !readStoredUser()) return response;

  const result = await renewAccessToken();
  if (result.token) return originalFetch(input, withToken(result.token, true));
  if (result.expired) {
    clearStoredUser();
    listener(null);
  }
  return response;
};

// Renew quietly in long-running tabs.
window.setInterval(() => { if (readStoredUser()) renewAccessToken(); }, 12 * 60 * 60 * 1000);
