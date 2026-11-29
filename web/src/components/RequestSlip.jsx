import { Blister, Legend, Stamp } from './ui';
import { clock, dayTime, unitWord, units } from '../lib/format';

const STAMP = {
  SENT: ['Sent', 's-blue'], ACKNOWLEDGED: ['Acknowledged', 's-blue'], PARTIALLY_FULFILLED: ['Part filled', 's-amber'],
  REFERRED: ['Referred', 's-blue'], FULFILLED: ['Fulfilled', 's-green'], CLOSED: ['Closed', 's-grey'],
  CANCELLED: ['Cancelled', 's-red'], EXPIRED: ['Expired', 's-grey'],
};

/** Totals for the blister: where each unit of the request is right now. */
export function tally(request, referrals = []) {
  const collected = referrals.filter((r) => r.status === 'FULFILLED').reduce((n, r) => n + r.quantity, 0);
  const held = referrals.filter((r) => r.status === 'ACCEPTED').reduce((n, r) => n + r.quantity, 0);
  const pending = referrals.filter((r) => r.status === 'PENDING').reduce((n, r) => n + r.quantity, 0);
  const atOrigin = Math.max(0, request.fulfilledQty - collected);
  const toRefer = Math.max(0, request.requestedQty - request.fulfilledQty - held - pending);
  return { collected, held, pending, atOrigin, toRefer };
}

/** What has happened to a request, oldest first, built from its timestamps and its referrals. */
export function history(request, referrals, shopName) {
  const at = (t) => ({ at: t });
  const ev = [{ title: `Sent to ${shopName(request.shopId)}`, ...at(request.createdAt) }];
  if (request.acknowledgedAt) ev.push({ title: 'Acknowledged by the shop', ...at(request.acknowledgedAt) });
  const t = tally(request, referrals);
  if (t.atOrigin > 0) ev.push({ title: `${units(t.atOrigin, request.medicine.baseUnit)} dispensed at ${shopName(request.shopId)}`, at: null });
  for (const r of referrals) {
    const u = units(r.quantity, request.medicine.baseUnit);
    ev.push({ title: `Referred ${u} to ${r.toShop.name}`, ...at(r.createdAt) });
    if (r.acceptedAt) ev.push({ title: `${r.toShop.name} accepted and is holding ${u}`, ...at(r.acceptedAt), detail: r.holdUntil ? `Held until ${dayTime(r.holdUntil)}` : null });
    if (r.rejectedAt) ev.push({ title: `${r.toShop.name} said no`, ...at(r.rejectedAt), detail: r.rejectReason, bad: true });
    if (r.cancelledAt) ev.push({ title: `Referral to ${r.toShop.name} cancelled`, ...at(r.cancelledAt), detail: r.cancelReason, bad: true });
    if (r.fulfilledAt) ev.push({ title: `Patient collected ${u} at ${r.toShop.name}`, ...at(r.fulfilledAt) });
    if (r.noShowAt) ev.push({ title: `Patient didn't collect at ${r.toShop.name}`, ...at(r.noShowAt), bad: true });
  }
  if (request.fulfilledAt) ev.push({ title: 'Every unit handed over', ...at(request.fulfilledAt) });
  if (request.closedAt) ev.push({ title: 'Closed by the shop', ...at(request.closedAt), detail: request.closeReason });
  if (request.cancelledAt) ev.push({ title: 'Cancelled by the doctor', ...at(request.cancelledAt), detail: request.cancelReason, bad: true });
  if (request.expiredAt) ev.push({ title: 'Expired before the shop answered', ...at(request.expiredAt), bad: true });
  const stamped = ev.filter((e) => e.at).sort((a, b) => new Date(a.at) - new Date(b.at));
  const loose = ev.filter((e) => !e.at);
  // Untimed dispensing sits right after the acknowledgement.
  const ackIndex = stamped.findIndex((e) => e.title.startsWith('Acknowledged'));
  stamped.splice(ackIndex >= 0 ? ackIndex + 1 : 1, 0, ...loose);
  return stamped;
}

export default function RequestSlip({ request, referrals = [], shopName, patient, children, nextStep, carbon }) {
  const [stampText, tone] = STAMP[request.status] || [request.status, 's-grey'];
  const unit = unitWord(request.medicine.baseUnit);
  const t = tally(request, referrals);
  const shownHeld = t.held + t.pending;
  const events = history(request, referrals, shopName);
  return (
    <article className={'slip' + (carbon ? ' carbon' : '')} aria-label={`Request ${request.requestNo}`}>
      <div className="slip-head">
        <span className="rx">Rx</span>
        <span className="meta">{request.requestNo}, sent {dayTime(request.createdAt)}</span>
        {request.urgency === 'URGENT' && <span className="urgent">Urgent</span>}
      </div>
      <Stamp key={request.status} tone={tone}>{stampText}</Stamp>
      <p className="drug">{request.medicine.brandName}</p>
      <p className="generic">{units(request.requestedQty, request.medicine.baseUnit)}{patient ? ` for ${patient}` : ''}, {request.medicine.strength}</p>
      <div style={{ marginTop: 24 }}>
        <Blister total={request.requestedQty} dispensed={request.fulfilledQty} held={shownHeld} unit={unit} />
        <Legend items={[
          t.atOrigin > 0 && ['out', `${t.atOrigin} dispensed at ${shopName(request.shopId)}`],
          t.collected > 0 && ['out', `${t.collected} collected on referral`],
          t.held > 0 && ['held', `${t.held} held at ${referrals.filter((r) => r.status === 'ACCEPTED').map((r) => r.toShop.name).join(' and ')}`],
          t.pending > 0 && ['held', `${t.pending} waiting for a shop to accept`],
          ['', request.requestedQty - request.fulfilledQty - shownHeld > 0 ? `${request.requestedQty - request.fulfilledQty - shownHeld} still needed` : 'Nothing more needed'],
        ]} />
      </div>
      {request.doctorNote && <p style={{ margin: '20px 0 0', fontSize: 16, maxWidth: '60ch' }}>“{request.doctorNote}”</p>}
      <h3 style={{ margin: '28px 0 14px' }}>What's happened</h3>
      <ol className="trail">
        {events.map((e, i) => (
          <li key={i} className={e.bad ? 'bad' : ''}><b>{e.title}</b><span className="meta">{[e.at && clock(e.at) && dayTime(e.at), e.detail].filter(Boolean).join('. ')}</span></li>
        ))}
        {nextStep && <li className="next"><b>{nextStep}</b><span className="meta">Waiting</span></li>}
      </ol>
      {children}
      <div className="sign"><b>{request.doctor.fullName}</b><div className="meta">Prescribing doctor</div></div>
    </article>
  );
}
