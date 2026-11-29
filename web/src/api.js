// Small client for the Dosely API. Same token key as the status page at /status.
const KEY = 'dosely.token';

export const token = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (t) => { try { localStorage.setItem(KEY, t); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
};

export class ApiError extends Error {
  constructor(status, body) {
    const err = (body && body.error) || {};
    super(err.message || `Request failed (${status})`);
    this.status = status;
    this.code = err.code || 'HTTP_' + status;
    this.details = err.details || null;
  }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/** api('/requests', { method: 'POST', body }) — POSTs carry a fresh Idempotency-Key. */
export async function api(path, { method = 'GET', body, query, headers = {} } = {}) {
  let url = path;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    const s = qs.toString();
    if (s) url += (url.includes('?') ? '&' : '?') + s;
  }
  const h = { accept: 'application/json', ...headers };
  const t = token.get();
  if (t) h.authorization = `Bearer ${t}`;
  if (body !== undefined) h['content-type'] = 'application/json';
  if (method !== 'GET' && !h['Idempotency-Key']) h['Idempotency-Key'] = newKey();

  const res = await fetch(url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (res.status === 401 && t) onUnauthorized();
    throw new ApiError(res.status, data);
  }
  return data;
}

/** Fetch every page of a list endpoint that returns { items, total, limit, offset }. */
export async function listAll(path, query = {}, max = 500) {
  const out = [];
  for (let offset = 0; offset < max; offset += 100) {
    const page = await api(path, { query: { ...query, limit: 100, offset } });
    out.push(...page.items);
    if (out.length >= page.total || page.items.length === 0) break;
  }
  return out;
}
