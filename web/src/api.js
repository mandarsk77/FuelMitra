// Empty on the website (same origin). In the Android/iOS apps the page is served from the
// phone, so builds for them set VITE_API_URL to the server's address, e.g. https://api.fuelmitra.in
const BUILT_API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
// Public website address used in share links (the app's own address is meaningless to others).
export const PUBLIC_URL = import.meta.env.VITE_PUBLIC_URL || (BUILT_API ? '' : location.origin);

// App builds can override the built-in server address at runtime (handy for testing a
// debug APK against a computer on the same Wi-Fi). The website never needs this.
// Only test builds pointed at a plain-http dev server show the "Server address" box;
// release builds (https) don't confuse users with it.
export const canChangeServer = BUILT_API.startsWith('http://') || import.meta.env.VITE_ALLOW_SERVER_CHANGE === '1';
export function getApiBase() {
  if (!canChangeServer) return BUILT_API;
  try { return localStorage.getItem('fm.api') || BUILT_API; } catch { return BUILT_API; }
}
export function setApiBase(url) {
  const clean = url.trim().replace(/\/+$/, '');
  try { if (clean) localStorage.setItem('fm.api', clean); else localStorage.removeItem('fm.api'); } catch { /* ignore */ }
}

async function request(path, opts = {}) {
  const res = await fetch(`${getApiBase()}/api${path}`, {
    ...opts,
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
  return data;
}

export const api = {
  meta: () => request('/meta'),
  nearby: ({ lat, lng, radius, fuel, sort, brand }) => {
    const p = new URLSearchParams({ lat, lng, radius, fuel, sort });
    if (brand) p.set('brand', brand);
    return request(`/stations?${p}`);
  },
  search: (q) => request(`/stations/search?q=${encodeURIComponent(q)}`),
  station: (id) => request(`/stations/${id}`),
  reportPrice: (id, body) => request(`/stations/${id}/prices`, { method: 'POST', body }),
  report: (id, body) => request(`/stations/${id}/reports`, { method: 'POST', body }),
  cities: () => request('/cities'),
  leaderboard: () => request('/leaderboard'),
};

export const rupee = (n) => (n == null ? '—' : `₹${Number(n).toFixed(2)}`);

export function timeAgo(sqlTime) {
  if (!sqlTime) return '';
  const t = new Date(`${sqlTime.replace(' ', 'T')}Z`).getTime();
  const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} hr ago`;
  return `${Math.round(h / 24)} d ago`;
}

export const QUEUE_LABEL = { none: 'No queue', short: 'Short queue (<10 min)', long: 'Long queue (10–30 min)', very_long: 'Very long (30+ min)' };
export const STATUS_LABEL = { open: 'Open', closed: 'Closed', no_stock: 'Out of stock' };
export const QUALITY_LABEL = { short_fill: 'Short-filling', adulteration: 'Suspected adulteration', meter_issue: 'Meter not reset to zero', good: 'Fuel quality OK' };
