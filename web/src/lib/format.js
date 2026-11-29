// Words people see for each backend status, and the colour of its dot.
export const REQUEST_STATUS = {
  SENT: ['Waiting for shop', 's-amber'],
  ACKNOWLEDGED: ['Acknowledged', 's-blue'],
  PARTIALLY_FULFILLED: ['Partly dispensed', 's-amber'],
  REFERRED: ['Referred', 's-blue'],
  FULFILLED: ['Fulfilled', 's-green'],
  CLOSED: ['Closed', 's-grey'],
  CANCELLED: ['Cancelled', 's-grey'],
  EXPIRED: ['Expired', 's-grey'],
};
export const REFERRAL_STATUS = {
  PENDING: ['Waiting for answer', 's-amber'],
  ACCEPTED: ['Held for pickup', 's-green'],
  REJECTED: ['Rejected', 's-red'],
  CANCELLED: ['Cancelled', 's-grey'],
  FULFILLED: ['Collected', 's-green'],
  NO_SHOW: ['Not collected', 's-grey'],
};
export const OPEN_REQUEST = ['SENT', 'ACKNOWLEDGED', 'PARTIALLY_FULFILLED', 'REFERRED'];
export const ROLE_NAME = { ADMIN: 'Admin', DOCTOR: 'Doctor', SHOPKEEPER: 'Shop staff' };

const UNIT = { TABLET: ['tablet', 'tablets'], CAPSULE: ['capsule', 'capsules'], ML: ['ml', 'ml'], G: ['g', 'g'], VIAL: ['vial', 'vials'],
  AMPOULE: ['ampoule', 'ampoules'], SACHET: ['sachet', 'sachets'], TUBE: ['tube', 'tubes'], BOTTLE: ['bottle', 'bottles'], UNIT: ['unit', 'units'] };
export function units(n, baseUnit = 'UNIT') {
  const [one, many] = UNIT[baseUnit] || UNIT.UNIT;
  return `${n} ${n === 1 ? one : many}`;
}
export const unitWord = (baseUnit = 'UNIT') => (UNIT[baseUnit] || UNIT.UNIT)[1];

export const titleCase = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/_/g, ' ') : '');

const dayFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false });
const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' });

export function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const mins = Math.round((now - d) / 60000);
  if (mins >= 0 && mins < 1) return 'Just now';
  if (mins >= 0 && mins < 60) return `${mins} min ago`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return `Today ${timeFmt.format(d)}`;
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday ${timeFmt.format(d)}`;
  return dayFmt.format(d);
}
export const clock = (iso) => (iso ? timeFmt.format(new Date(iso)) : '');
export const dayTime = (iso) => (iso ? `${dayFmt.format(new Date(iso))}, ${timeFmt.format(new Date(iso))}` : '');
export const month = (isoDate) => (isoDate ? monthFmt.format(new Date(isoDate)) : '');
export function untilText(iso) {
  if (!iso) return '';
  const h = Math.round((new Date(iso) - Date.now()) / 3600000);
  if (h <= 0) return 'now';
  if (h < 48) return `in ${h} h`;
  return `in ${Math.round(h / 24)} days`;
}
