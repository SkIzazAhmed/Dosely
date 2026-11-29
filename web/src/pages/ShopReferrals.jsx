import { useRef, useState } from 'react';
import { api, listAll } from '../api';
import { useCurrentShop } from '../auth';
import { ErrorNote, Loading, Status, Tabs, Toast, useToast } from '../components/ui';
import { patientMap } from '../lib/cache';
import { dayTime, when } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';

const TAB = { waiting: ['PENDING'], held: ['ACCEPTED'], done: ['FULFILLED', 'REJECTED', 'CANCELLED', 'NO_SHOW'] };

function printSlip(text) {
  const w = window.open('', '_blank', 'width=480,height=640');
  if (!w) return false;
  w.document.title = 'Dosely referral slip';
  const pre = w.document.createElement('pre');
  pre.style.cssText = 'font: 15px/1.5 system-ui, sans-serif; white-space: pre-wrap; padding: 24px';
  pre.textContent = text;
  w.document.body.appendChild(pre);
  w.focus(); w.print();
  return true;
}

function ReferralCard({ r, patient, onAccept, onReject, onHandOver, onSlip, busy }) {
  const [rejecting, setRejecting] = useState(false);
  const [why, setWhy] = useState('');
  return (
    <article className="slip carbon" style={{ flex: '0 0 auto', padding: '24px 28px' }}>
      <div className="slip-head" style={{ paddingRight: 0 }}>
        <span className="rx" style={{ fontSize: 20 }}>Rx</span>
        <span className="meta">From {r.fromShop.name}, {when(r.createdAt)}</span>
        <span style={{ marginLeft: 'auto' }}><Status kind="referral" value={r.status} /></span>
      </div>
      <p className="drug sm">{r.medicine.brandName}</p>
      <p className="generic">{r.quantity} of {r.medicine.strength} for {patient || 'a patient'}. Request {r.requestNo}.</p>
      {r.status === 'ACCEPTED' && r.holdUntil && <p className="hint" style={{ marginTop: 8 }}>Held until {dayTime(r.holdUntil)}.</p>}
      {r.status === 'REJECTED' && r.rejectReason && <p className="hint" style={{ marginTop: 8 }}>You said: {r.rejectReason}</p>}
      {r.status === 'PENDING' && !rejecting && (
        <div className="row-gap" style={{ marginTop: 18, alignItems: 'center' }}>
          <button type="button" className="btn" onClick={onAccept} disabled={busy}>Accept and hold</button>
          <button type="button" className="btn ghost" onClick={() => setRejecting(true)} disabled={busy}>Reject</button>
        </div>
      )}
      {r.status === 'PENDING' && rejecting && (
        <form className="row-gap" style={{ marginTop: 18 }} onSubmit={(e) => { e.preventDefault(); onReject(why.trim()); }}>
          <div className="field" style={{ flex: '1 1 260px' }}><label htmlFor={`why${r.id}`}>Reason {r.fromShop.name} will see</label>
            <input id={`why${r.id}`} className="input" value={why} onChange={(e) => setWhy(e.target.value)} required maxLength="500" placeholder="For example, stock already promised" autoFocus /></div>
          <button className="btn danger" type="submit" disabled={busy || !why.trim()}>Reject referral</button>
          <button className="btn ghost" type="button" onClick={() => setRejecting(false)}>Back</button>
        </form>
      )}
      {r.status === 'ACCEPTED' && (
        <div className="row-gap" style={{ marginTop: 18, alignItems: 'center' }}>
          <button type="button" className="btn" onClick={onHandOver}>Patient is here</button>
          <button type="button" className="btn link" onClick={onSlip}>Print referral slip</button>
        </div>
      )}
    </article>
  );
}

export default function ShopReferrals() {
  const { shop } = useCurrentShop();
  const toast = useToast();
  const act = useAction();
  const pickup = useAction();
  const [tab, setTab] = useState('waiting');
  const [requestNo, setRequestNo] = useState('');
  const [digits, setDigits] = useState(['', '', '', '', '']);
  const [matched, setMatched] = useState(null);
  const boxes = useRef([]);

  const list = useLoad(async () => {
    const [items, patients] = await Promise.all([listAll('/referrals', { shopId: shop.id }), patientMap()]);
    return { items: items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)), patients };
  }, [shop.id]);
  const items = (list.data && list.data.items) || [];
  const patient = (pid) => (pid && list.data && list.data.patients.get(pid) ? list.data.patients.get(pid).fullName : null);
  const shown = items.filter((r) => TAB[tab].includes(r.status));
  const held = items.filter((r) => r.status === 'ACCEPTED');
  const count = (k) => items.filter((r) => TAB[k].includes(r.status)).length;

  const accept = (r) => act.go(async () => { await api(`/referrals/${r.id}/accept`, { method: 'POST', body: {} }); toast.show(`Holding ${r.quantity} for ${patient(r.patientId) || 'the patient'}. They've been texted your address.`); list.reload(); });
  const reject = (r, reason) => act.go(async () => { await api(`/referrals/${r.id}/reject`, { method: 'POST', body: { reason } }); toast.show(`Rejected. ${r.fromShop.name} has been told.`); list.reload(); });
  const slip = (r) => act.go(async () => {
    const out = await api(`/referrals/${r.id}/slip`);
    if (!printSlip(out.text || JSON.stringify(out, null, 2))) toast.show('Allow pop-ups to print the slip');
  });
  const handOver = (r) => { setRequestNo(r.requestNo); setMatched(null); setDigits(['', '', '', '', '']); boxes.current[0] && boxes.current[0].focus(); };

  const setDigit = (i, v) => {
    const clean = v.replace(/\D/g, '');
    if (clean.length > 1) { const all = clean.slice(0, 5).split(''); setDigits([0, 1, 2, 3, 4].map((k) => all[k] || '')); boxes.current[Math.min(4, all.length)]?.focus(); return; }
    const next = digits.slice(); next[i] = clean; setDigits(next);
    if (clean && i < 4) boxes.current[i + 1]?.focus();
  };

  const verify = (e) => {
    e.preventDefault();
    pickup.go(async () => {
      const ref = held.find((r) => r.requestNo.toUpperCase() === requestNo.trim().toUpperCase());
      if (!ref) throw new Error('No referral held here matches that request number. Check the SMS again.');
      const last5 = digits.join('');
      await api(`/referrals/${ref.id}/fulfil`, { method: 'POST', body: { requestNo: ref.requestNo, phoneLast5: last5.length === 5 ? last5 : null } });
      setMatched(ref);
      toast.show(`Dispensed ${ref.quantity} ${ref.medicine.brandName} to ${patient(ref.patientId) || 'the patient'}`);
      setRequestNo(''); setDigits(['', '', '', '', '']); list.reload();
    });
  };

  return (
    <>
      <div><h1>Referrals</h1><p className="sub">Other shops send patients here for what they couldn't cover. Accepting holds the units for 24 hours and texts the patient your address.</p></div>
      <div className="split">
        <div style={{ flex: '1.3 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="panel" style={{ overflow: 'hidden' }}>
            <Tabs label="Filter referrals" value={tab} onChange={setTab} tabs={[['waiting', `Waiting for you (${count('waiting')})`], ['held', `Held for pickup (${count('held')})`], ['done', 'Done']]} />
          </div>
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error || act.error} />
          {list.data && shown.length === 0 && <p className="empty panel">{tab === 'waiting' ? 'No referrals waiting. When another shop sends a patient your way, it shows up here.' : 'Nothing here.'}</p>}
          {shown.map((r) => (
            <ReferralCard key={r.id} r={r} patient={patient(r.patientId)} busy={act.busy}
              onAccept={() => accept(r)} onReject={(why) => reject(r, why)} onHandOver={() => handOver(r)} onSlip={() => slip(r)} />
          ))}
        </div>
        <form className="panel" onSubmit={verify} style={{ flex: '1 1 360px', padding: 28, display: 'flex', flexDirection: 'column', gap: 18, position: 'sticky', top: 88 }}>
          <div><h2>Patient pickup</h2><p className="hint" style={{ marginTop: 4 }}>Ask for the request number from their SMS and the last five digits of their phone.</p></div>
          <div className="field"><label htmlFor="rn">Request number</label>
            <input id="rn" className="input" value={requestNo} onChange={(e) => setRequestNo(e.target.value)} placeholder="REQ-2026-000123" required autoComplete="off" /></div>
          <fieldset className="field"><legend>Last five digits of phone</legend>
            <div style={{ display: 'flex', gap: 8 }}>
              {digits.map((d, i) => (
                <input key={i} ref={(el) => { boxes.current[i] = el; }} className="input" aria-label={`Digit ${i + 1}`} value={d} inputMode="numeric" autoComplete="off"
                  onChange={(e) => setDigit(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Backspace' && !d && i > 0) boxes.current[i - 1].focus(); }}
                  style={{ width: 52, height: 56, textAlign: 'center', fontSize: 24, fontWeight: 700 }} />
              ))}
            </div>
            <p className="hint">Leave blank only if the patient has no phone and brought a printed slip.</p>
          </fieldset>
          <ErrorNote error={pickup.error} />
          {matched && <p className="note good"><b>Handed over to {patient(matched.patientId) || 'the patient'}.</b> {matched.quantity} {matched.medicine.brandName}, referred by {matched.fromShop.name}.</p>}
          <button className="btn lg" type="submit" disabled={pickup.busy}>{pickup.busy ? 'Checking…' : 'Check and dispense'}</button>
        </form>
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
