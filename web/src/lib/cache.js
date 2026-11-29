import { api, listAll } from '../api';

// Shop and patient names change rarely; requests only carry their ids, so keep a lookup per session.
let shops = null;
let patients = null;

export async function shopMap() {
  if (!shops) shops = listAll('/shops').then((items) => new Map(items.map((s) => [s.id, s]))).catch((e) => { shops = null; throw e; });
  return shops;
}
export async function patientMap() {
  if (!patients) patients = listAll('/patients').then((items) => new Map(items.map((p) => [p.id, p]))).catch((e) => { patients = null; throw e; });
  return patients;
}
export async function patientName(id) {
  if (!id) return null;
  const m = await patientMap();
  if (m.has(id)) return m.get(id).fullName;
  try { const p = await api(`/patients/${id}`); m.set(id, p); return p.fullName; } catch { return null; }
}
export function resetCache() { shops = null; patients = null; }
