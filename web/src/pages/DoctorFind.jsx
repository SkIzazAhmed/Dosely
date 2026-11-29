import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorNote, Loading, Segmented } from '../components/ui';
import { patientMap, shopMap } from '../lib/cache';
import { useAction, useDebounced, useLoad } from '../lib/hooks';
import { titleCase, unitWord, units } from '../lib/format';
import { smsState } from './Patients';

function ShopRow({ shop, have, need, picked, onPick, canRequest }) {
  const enough = have >= need;
  const tone = enough ? 's-green' : have > 0 ? 's-amber' : 's-grey';
  const label = enough ? 'Enough' : have > 0 ? `Short by ${need - have}` : 'None in stock';
  const pct = Math.min(100, Math.round((have / need) * 100));
  return (
    <li className={picked ? 'picked' : ''} style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center' }}>
      <div style={{ flex: '1 1 190px', minWidth: 0 }}>
        <div className="med" style={{ fontSize: 16 }}>{shop.name}</div>
        <div className="meta">{[shop.area, shop.pincode].filter(Boolean).join(', ')}</div>
      </div>
      <div style={{ flex: '1 1 150px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 14 }}><span className={`st ${tone}`}>{label}</span><span style={{ whiteSpace: 'nowrap' }}>{have} available</span></div>
        <div className="bar"><div style={{ width: `${pct}%`, background: enough ? 'var(--green)' : 'var(--amber)' }} /></div>
      </div>
      {enough ? <span className="meta" style={{ width: 130 }}>No request needed. Send the patient here.</span>
        : picked ? <span className="btn sm" style={{ background: 'rgba(35,64,181,.1)', color: 'var(--blue)', width: 130 }}>Selected</span>
          : <button type="button" className="btn ghost sm" style={{ width: 130 }} disabled={!canRequest} onClick={onPick}>Write request</button>}
    </li>
  );
}

export default function DoctorFind() {
  const { me } = useAuth();
  const nav = useNavigate();
  const canRequest = Boolean(me.doctor && me.doctor.canSendRequests);
  const [q, setQ] = useState('');
  const [need, setNeed] = useState(10);
  const [medicine, setMedicine] = useState(null);
  const [shopId, setShopId] = useState(null);
  const [params] = useSearchParams();
  const [patientId, setPatientId] = useState(params.get('patient') || '');
  const [qty, setQty] = useState(10);
  const [urgency, setUrgency] = useState('ROUTINE');
  const [note, setNote] = useState('');
  const term = useDebounced(q.trim());
  const send = useAction();

  const matches = useLoad(async () => (term.length < 2 || (medicine && term === medicine.brandName) ? [] :
    (await api('/medicines', { query: { q: term, limit: 8 } })).items), [term]);
  const patients = useLoad(async () => [...(await patientMap()).values()].filter((p) => p.isActive), []);
  const patientPhones = useLoad(async () => (patientId ? (await api(`/patients/${patientId}/phones`)).items : null), [patientId]);
  const [smsTone, smsText] = patientPhones.data ? smsState(patientPhones.data) : [null, null];
  const stock = useLoad(async () => {
    if (!medicine) return null;
    const [avail, shops] = await Promise.all([
      api('/inventory/availability', { query: { medicine_id: medicine.id, min_qty: 1, limit: 50 } }),
      shopMap(),
    ]);
    const have = new Map(avail.items.map((r) => [r.shop.id, r.available]));
    return [...shops.values()].filter((s) => s.isActive).map((s) => ({ shop: s, have: have.get(s.id) || 0 }));
  }, [medicine && medicine.id]);

  const groups = useMemo(() => {
    const rows = (stock.data || []).slice().sort((a, b) => b.have - a.have);
    return {
      enough: rows.filter((r) => r.have >= need),
      part: rows.filter((r) => r.have > 0 && r.have < need),
      none: rows.filter((r) => r.have === 0),
    };
  }, [stock.data, need]);
  const target = (stock.data || []).find((r) => r.shop.id === shopId) || null;
  useEffect(() => { setShopId(null); }, [medicine]);
  useEffect(() => { setQty(need); }, [need]);

  const pick = (m) => { setMedicine(m); setQ(m.brandName); };
  const unit = medicine ? unitWord(medicine.baseUnit) : 'units';

  const submit = (e) => {
    e.preventDefault();
    send.go(async () => {
      const r = await api('/requests', { method: 'POST', body: {
        shopId, medicineId: medicine.id, quantity: Number(qty), urgency,
        doctorNote: note.trim() || null, patientId: patientId ? Number(patientId) : null,
      } });
      nav(`/doctor/requests/${r.id}`, { state: { toast: `Request sent to ${target.shop.name}` } });
    });
  };

  return (
    <>
      <div><h1>Find medicine</h1><p className="sub">Check who has it right now, then write a request to the pharmacy your patient uses.</p></div>
      {!canRequest && <p className="note warn">You can check stock, but sending requests needs your medical registration number on file. Ask your admin to add it.</p>}
      <form className="panel" style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', position: 'relative' }} onSubmit={(e) => e.preventDefault()}>
        <div className="field" style={{ flex: '1 1 380px', position: 'relative' }}>
          <label htmlFor="q">Medicine name, generic or maker</label>
          <input id="q" className="input" type="search" value={q} autoComplete="off" placeholder="Start typing, for example Dolo"
            style={{ fontSize: 18, height: 52 }} onChange={(e) => { setQ(e.target.value); if (medicine) setMedicine(null); }} />
          {(matches.data || []).length > 0 && !medicine && (
            <ul className="list panel" role="listbox" aria-label="Matching medicines" style={{ position: 'absolute', top: 84, left: 0, right: 0, zIndex: 10, background: 'rgba(255,255,255,.95)' }}>
              {matches.data.map((m) => (
                <li key={m.id} role="option" aria-selected="false" style={{ cursor: 'pointer' }} onClick={() => pick(m)}
                  onKeyDown={(e) => { if (e.key === 'Enter') pick(m); }} tabIndex={0}>
                  <b>{m.brandName}</b> <span className="meta">{m.generic ? m.generic.name : ''} {m.strength}, {m.manufacturer}</span>
                </li>
              ))}
            </ul>
          )}
          {term.length >= 2 && !medicine && !matches.loading && (matches.data || []).length === 0 && <p className="hint">Nothing in the catalog matches “{term}”. Try the generic name.</p>}
        </div>
        <div className="field" style={{ flex: '0 1 170px' }}>
          <label htmlFor="n">{titleCase(unit)} needed</label>
          <input id="n" className="input" type="number" min="1" max="10000" value={need} style={{ height: 52 }} onChange={(e) => setNeed(Math.max(1, Number(e.target.value) || 1))} />
        </div>
      </form>

      {!medicine && <p className="hint">Pick a medicine to see which pharmacies have it.</p>}
      {medicine && (
        <div className="split">
          <section className="panel" style={{ flex: '1 1 440px', minWidth: 0 }}>
            <div style={{ padding: 20 }}>
              <div className="med" style={{ fontSize: 22 }}>{medicine.brandName}</div>
              <div className="meta" style={{ fontSize: 14 }}>
                {medicine.generic ? medicine.generic.name + ' ' : ''}{medicine.strength} {titleCase(medicine.dosageForm).toLowerCase()} by {medicine.manufacturer}.
                {medicine.prescriptionRequired ? ' Needs a prescription.' : ''}
              </div>
            </div>
            {stock.loading && <Loading what="Checking stock" />}
            <ErrorNote error={stock.error} />
            {stock.data && (
              <ul className="list">
                {groups.enough.length > 0 && <li className="group">Can cover all {need}</li>}
                {groups.enough.map((r) => <ShopRow key={r.shop.id} {...r} need={need} canRequest={canRequest} />)}
                {groups.part.length > 0 && <li className="group">Can cover part of it</li>}
                {groups.part.map((r) => <ShopRow key={r.shop.id} {...r} need={need} canRequest={canRequest} picked={r.shop.id === shopId} onPick={() => setShopId(r.shop.id)} />)}
                {groups.none.length > 0 && <li className="group">None in stock</li>}
                {groups.none.map((r) => <ShopRow key={r.shop.id} {...r} need={need} canRequest={canRequest} picked={r.shop.id === shopId} onPick={() => setShopId(r.shop.id)} />)}
              </ul>
            )}
            <p className="hint" style={{ padding: '14px 20px', borderTop: '1px solid var(--hair)' }}>Counts leave out expired stock and units held for other patients.</p>
          </section>

          {target ? (
            <form className="slip" aria-label="New request" onSubmit={submit}>
              <div className="slip-head"><span className="rx">Rx</span><span className="meta">New request to {target.shop.name}</span></div>
              <p className="drug">{medicine.brandName}</p>
              <p className="generic">{medicine.generic ? medicine.generic.name + ' ' : ''}{medicine.strength}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 24 }}>
                <div className="field" style={{ flex: '1 1 220px' }}><label htmlFor="p">Patient</label>
                  <select id="p" className="input" value={patientId} onChange={(e) => setPatientId(e.target.value)}>
                    <option value="">No patient on file</option>
                    {(patients.data || []).map((p) => <option key={p.id} value={p.id}>{p.fullName}{p.age ? `, ${p.age}` : ''}</option>)}
                  </select>
                  {smsText
                    ? <span className="hint"><span className={`st ${smsTone}`}>{smsText}</span>{smsTone === 's-green' ? '' : '. They’ll need the printed slip at pickup.'}</span>
                    : <span className="hint">Not listed? <Link to="/patients">Add a patient</Link>.</span>}
                </div>
                <div className="field" style={{ flex: '0 1 120px' }}><label htmlFor="qq">{titleCase(unit)}</label>
                  <input id="qq" className="input" type="number" min="1" max="10000" value={qty} onChange={(e) => setQty(e.target.value)} required /></div>
                <fieldset className="field" style={{ flex: '1 1 200px' }}><legend>Urgency</legend>
                  <Segmented danger options={[['ROUTINE', 'Routine'], ['URGENT', 'Urgent']]} value={urgency} onChange={setUrgency} /></fieldset>
              </div>
              <div className="field" style={{ marginTop: 16 }}><label htmlFor="nt">Note for the pharmacist</label>
                <textarea id="nt" className="input" rows="3" maxLength="500" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Dosage, or anything the shop should know" /></div>
              <p className="note" style={{ marginTop: 16 }}>
                {target.have > 0
                  ? `${target.shop.name} has ${units(target.have, medicine.baseUnit)} of the ${qty}. They can dispense those now and refer the patient to a nearby shop for the rest.`
                  : `${target.shop.name} has none right now. They can refer the patient to a shop that does.`}
                {' '}You'll get a notification at each step.
              </p>
              <ErrorNote error={send.error} />
              <div className="slip-foot">
                <div className="sign"><b>{me.user.fullName}</b><div className="meta">{me.doctor && me.doctor.registrationNo}</div></div>
                <button className="btn lg" type="submit" disabled={send.busy}>{send.busy ? 'Sending…' : 'Send request'}</button>
              </div>
            </form>
          ) : (
            <div className="slip" style={{ color: 'var(--muted)' }}>
              <div className="slip-head"><span className="rx">Rx</span><span className="meta">New request</span></div>
              <p style={{ marginTop: 20, fontSize: 16 }}>Choose a pharmacy that's short, and the request is written here. If a shop already has enough, send the patient straight there instead.</p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
