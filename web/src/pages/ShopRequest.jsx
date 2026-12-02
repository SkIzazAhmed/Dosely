import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useCurrentShop } from '../auth';
import RequestSlip, { tally } from '../components/RequestSlip';
import { ErrorNote, Loading, Status, Toast, useToast } from '../components/ui';
import { patientName } from '../lib/cache';
import { month, units } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import { printSlips } from '../lib/printSlip';

const CLOSE_REASONS = ['Dispensed what we could; the rest isn’t available nearby', 'Patient didn’t come to collect', 'Doctor asked us to stop', 'Other'];

export default function ShopRequest() {
  const { id } = useParams();
  const { shop } = useCurrentShop();
  const toast = useToast();
  const act = useAction();
  const [dispenseQty, setDispenseQty] = useState('');
  const [toShop, setToShop] = useState(null);
  const [referQty, setReferQty] = useState('');
  const [reason, setReason] = useState(CLOSE_REASONS[0]);
  const [other, setOther] = useState('');

  const data = useLoad(async () => {
    const [request, refs] = await Promise.all([api(`/requests/${id}`), api(`/requests/${id}/referrals`)]);
    const [inv, patient] = await Promise.all([
      api(`/shops/${shop.id}/inventory`, { query: { medicineId: request.medicine.id, limit: 100 } }),
      patientName(request.patientId),
    ]);
    const batches = inv.items.filter((i) => !i.batch.isExpired && i.available > 0);
    return { request, referrals: refs.items, batches, onShelf: batches.reduce((n, b) => n + b.available, 0), patient };
  }, [id, shop.id]);

  const d = data.data;
  // While another shop hasn't answered a referral, check every 15 s so the slip button appears when they accept.
  const waiting = Boolean(d && d.referrals.some((x) => x.status === 'PENDING'));
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => data.reload(), 15000);
    return () => clearInterval(t);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  const t = d ? tally(d.request, d.referrals) : null;
  const toFill = d ? Math.max(0, d.request.requestedQty - d.request.fulfilledQty) : 0;
  const open = d && ['SENT', 'ACKNOWLEDGED', 'PARTIALLY_FULFILLED', 'REFERRED'].includes(d.request.status);

  const nearby = useLoad(async () => {
    if (!d || !open || t.toRefer === 0) return [];
    const out = await api('/inventory/availability', { query: { medicine_id: d.request.medicine.id, min_qty: 1, near_shop_id: shop.id, limit: 10 } });
    return out.items.filter((r) => r.shop.id !== shop.id);
  }, [d && d.request.id, d && d.request.updatedAt, t && t.toRefer]);

  const canGive = d ? Math.max(0, Math.min(toFill - t.held - t.pending, d.onShelf)) : 0;
  useEffect(() => { setDispenseQty(canGive ? String(canGive) : ''); }, [canGive]);
  useEffect(() => {
    const first = (nearby.data || [])[0];
    setToShop(first ? first.shop.id : null);
  }, [nearby.data]);
  // Default to everything still unreferred, capped by what the chosen shop holds; recompute after each dispense or referral.
  const toRefer = t ? t.toRefer : 0;
  useEffect(() => {
    const row = (nearby.data || []).find((r) => r.shop.id === toShop);
    setReferQty(row ? String(Math.min(toRefer, row.available)) : '');
  }, [toShop, toRefer, nearby.data]);

  const done = (msg) => { toast.show(msg); data.reload(); };
  const acknowledge = () => act.go(async () => { await api(`/requests/${id}/acknowledge`, { method: 'POST', body: {} }); done('Acknowledged. The doctor has been told.'); });
  const dispense = (e) => { e.preventDefault(); act.go(async () => {
    await api(`/requests/${id}/dispense`, { method: 'POST', body: { quantity: Number(dispenseQty) } });
    done(`Dispensed ${units(Number(dispenseQty), d.request.medicine.baseUnit)}`);
  }); };
  const refer = (e) => { e.preventDefault(); act.go(async () => {
    const r = await api(`/requests/${id}/referrals`, { method: 'POST', body: { toShopId: toShop, quantity: Number(referQty) } });
    done(`Referral sent to ${r.toShop.name}`);
  }); };
  const close = (e) => { e.preventDefault(); act.go(async () => {
    const text = reason === 'Other' ? other.trim() : reason;
    await api(`/requests/${id}/close`, { method: 'POST', body: { reason: text } });
    done('Request closed. The doctor has been told why.');
  }); };
  const printable = d ? d.referrals.filter((x) => ['ACCEPTED', 'FULFILLED'].includes(x.status)) : [];
  const print = (refs) => act.go(async () => {
    const slips = await Promise.all(refs.map((x) => api(`/referrals/${x.id}/slip`)));
    const ok = printSlips(slips.map((slip, i) => ({ slip, patient: d.patient, fromShop: refs[i].fromShop.name })));
    if (!ok) toast.show('Allow pop-ups for this site to print the slip');
  });
  const cancelReferral = (rid) => act.go(async () => { await api(`/referrals/${rid}/cancel`, { method: 'POST', body: {} }); done('Referral cancelled'); });

  if (data.loading && !d) return <Loading what="Opening request" />;
  if (data.error) return <><p><Link to="/shop/requests">Back to requests</Link></p><ErrorNote error={data.error} /></>;
  const r = d.request;
  const unit = r.medicine.baseUnit;
  const canDispense = open && r.status !== 'SENT' && canGive > 0;

  return (
    <>
      <p style={{ margin: 0 }}><Link to="/shop/requests">Back to requests</Link></p>
      <div className="split">
        <RequestSlip request={r} referrals={d.referrals} shopName={(sid) => (sid === shop.id ? shop.name : `shop ${sid}`)} patient={d.patient}>
          {d.referrals.length > 0 && (
            <ul className="list" style={{ margin: '8px 0 0' }}>
              {d.referrals.map((x) => (
                <li key={x.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: '12px 0' }}>
                  <span style={{ flex: 1 }}><b>{units(x.quantity, unit)}</b> referred to {x.toShop.name}</span>
                  <Status kind="referral" value={x.status} />
                  {['ACCEPTED', 'FULFILLED'].includes(x.status) && <button type="button" className="btn sm" onClick={() => print([x])} disabled={act.busy}>Print slip</button>}
                  {['PENDING', 'ACCEPTED'].includes(x.status) && <button type="button" className="btn ghost sm" onClick={() => cancelReferral(x.id)} disabled={act.busy}>Cancel referral</button>}
                </li>
              ))}
            </ul>
          )}
          {waiting && <p className="hint" style={{ marginTop: 8 }}>The slip is ready to print once the other shop accepts. This page checks every 15 seconds.</p>}
          {printable.length > 1 && (
            <button type="button" className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => print(printable)} disabled={act.busy}>Print all {printable.length} slips</button>
          )}
        </RequestSlip>

        <section className="panel" style={{ flex: '1 1 420px', padding: 28 }}>
          <ErrorNote error={act.error} />
          {!open && <p className="note">This request is {r.status.toLowerCase().replace('_', ' ')}. Nothing more to do here.</p>}
          {open && (
            <ol className="steps" style={{ marginTop: act.error ? 16 : 0 }}>
              <li className={r.acknowledgedAt ? 'done' : ''}>
                <h2>Acknowledge</h2>
                {r.acknowledgedAt ? <p className="hint" style={{ marginTop: 4 }}>Done. The doctor knows you're on it.</p> : (
                  <><p className="hint" style={{ margin: '4px 0 14px' }}>Lets the doctor know you've seen it. You can dispense and refer after this.</p>
                    <button type="button" className="btn" onClick={acknowledge} disabled={act.busy}>Acknowledge</button></>
                )}
              </li>
              <li className={r.fulfilledQty > 0 && !canDispense ? 'done' : ''}>
                <h2>Dispense what you have</h2>
                <p className="hint" style={{ margin: '4px 0 14px' }}>
                  {d.onShelf > 0
                    ? `You have ${units(d.onShelf, unit)}. The earliest-expiring batch goes first: ${d.batches.slice(0, 2).map((b) => `${b.batch.batchNo} (expires ${month(b.batch.expiryDate)})`).join(', ')}.`
                    : 'None on your shelf. Refer the patient to a shop that has it.'}
                </p>
                {canDispense && (
                  <form className="row-gap" onSubmit={dispense}>
                    <div className="field" style={{ width: 120 }}><label htmlFor="dq">Quantity</label>
                      <input id="dq" className="input" type="number" min="1" max={canGive} value={dispenseQty} onChange={(e) => setDispenseQty(e.target.value)} required /></div>
                    <button className="btn" type="submit" disabled={act.busy || !Number(dispenseQty)}>Dispense {Number(dispenseQty) || ''}</button>
                  </form>
                )}
              </li>
              <li className={t.toRefer === 0 && toFill > 0 ? 'done' : ''}>
                <h2>{t.toRefer > 0 ? `Refer the other ${t.toRefer}` : 'Refer the rest'}</h2>
                {t.toRefer === 0 ? <p className="hint" style={{ marginTop: 4 }}>{toFill === 0 ? 'Nothing left to refer.' : 'Everything left is already referred.'}</p> : r.status === 'SENT' ? <p className="hint" style={{ marginTop: 4 }}>Acknowledge first.</p> : (
                  <form onSubmit={refer} className="stack" style={{ marginTop: 10 }}>
                    {nearby.loading && <Loading what="Looking for nearby stock" />}
                    {nearby.data && nearby.data.length === 0 && <p className="hint">No other shop has any right now. You can close the request below.</p>}
                    {(nearby.data || []).map((row) => (
                      <label key={row.shop.id} className="choice">
                        <input type="radio" name="to" checked={toShop === row.shop.id} onChange={() => setToShop(row.shop.id)} />
                        <span style={{ flex: 1 }}><b>{row.shop.name}</b><br /><span className="meta">{[row.shop.area, row.distanceKm != null ? `${row.distanceKm} km away` : null].filter(Boolean).join(', ')}</span></span>
                        <span className={`st ${row.available >= t.toRefer ? 's-green' : 's-amber'}`}>{row.available} available</span>
                      </label>
                    ))}
                    {toShop && (
                      <div className="row-gap">
                        <div className="field" style={{ width: 120 }}><label htmlFor="rq">Quantity</label>
                          <input id="rq" className="input" type="number" min="1" max={Math.min(t.toRefer, ((nearby.data || []).find((x) => x.shop.id === toShop) || {}).available || t.toRefer)} value={referQty} onChange={(e) => setReferQty(e.target.value)} required /></div>
                        <button className="btn" type="submit" disabled={act.busy}>Send referral</button>
                      </div>
                    )}
                    <p className="hint">The other shop has to accept before the units are held for the patient.</p>
                  </form>
                )}
              </li>
            </ol>
          )}
          {open && r.status !== 'SENT' && (
            <form onSubmit={close} className="stack" style={{ borderTop: '1px solid var(--hair)', paddingTop: 20 }}>
              <h3>Can't do any more?</h3>
              <div className="field"><label htmlFor="cr">Reason the doctor will see</label>
                <select id="cr" className="input" value={reason} onChange={(e) => setReason(e.target.value)}>{CLOSE_REASONS.map((x) => <option key={x}>{x}</option>)}</select></div>
              {reason === 'Other' && <input className="input" aria-label="Reason" value={other} onChange={(e) => setOther(e.target.value)} maxLength="500" required placeholder="Tell the doctor why" />}
              <div><button className="btn ghost" type="submit" disabled={act.busy}>Close request</button></div>
            </form>
          )}
        </section>
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
