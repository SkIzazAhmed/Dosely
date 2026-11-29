import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { ErrorNote, Loading, Segmented, Toast, useToast } from '../components/ui';
import { resetCache } from '../lib/cache';
import { useAction, useDebounced, useLoad } from '../lib/hooks';

const GENDER = { MALE: 'Male', FEMALE: 'Female', OTHER: 'Other', UNDISCLOSED: 'Prefer not to say' };
const LABEL = { MOBILE: 'Mobile', HOME: 'Home', WORK: 'Work' };

/** +919810000101 → +91 98100 00101 (Indian numbers); others unchanged. */
export function prettyPhone(e164) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164 || '');
  return m ? `+91 ${m[1]} ${m[2]}` : e164 || '';
}

/** What a patient's phones mean for referrals: can Dosely text them? */
export function smsState(phones) {
  if (!phones || phones.length === 0) return ['s-grey', 'No phone'];
  if (phones.some((p) => p.smsCapable)) return ['s-green', 'Gets SMS'];
  if (phones.some((p) => p.kind === 'MOBILE' && !p.isVerified)) return ['s-amber', 'Mobile not confirmed'];
  return ['s-grey', 'No mobile'];
}

const phonesOf = (id) => api(`/patients/${id}/phones`).then((r) => r.items);

function NewPatient({ onDone, onCancel }) {
  const [f, setF] = useState({ fullName: '', dateOfBirth: '', gender: '', number: '', confirmed: false });
  const save = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    save.go(async () => {
      const patient = await api('/patients', { method: 'POST', body: {
        fullName: f.fullName.trim(), dateOfBirth: f.dateOfBirth || null, gender: f.gender || null,
      } });
      let note = null;
      if (f.number.trim()) {
        try {
          const phone = await api(`/patients/${patient.id}/phones`, { method: 'POST', body: { number: f.number.trim(), label: 'MOBILE' } });
          if (f.confirmed) await api(`/phones/${phone.id}/verify`, { method: 'POST', body: {} });
          if (phone.warnings && phone.warnings.length) note = 'This number is also saved for another patient (a shared family phone).';
        } catch (err) {
          note = `Patient saved, but the phone wasn't: ${err.message} Add it again below.`;
        }
      }
      onDone(patient, note);
    });
  };
  return (
    <form className="panel" onSubmit={submit} style={{ flex: '1 1 380px', padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2>Add a patient</h2>
      <div className="field"><label htmlFor="pn">Full name</label><input id="pn" className="input" value={f.fullName} onChange={set('fullName')} required maxLength="120" autoFocus /></div>
      <div className="row-gap">
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="pd">Date of birth (optional)</label>
          <input id="pd" className="input" type="date" min="1900-01-01" max={new Date().toISOString().slice(0, 10)} value={f.dateOfBirth} onChange={set('dateOfBirth')} /></div>
      </div>
      <fieldset className="field"><legend>Gender (optional)</legend>
        <Segmented options={[['MALE', 'Male'], ['FEMALE', 'Female'], ['OTHER', 'Other']]} value={f.gender} onChange={(v) => setF({ ...f, gender: f.gender === v ? '' : v })} /></fieldset>
      <div className="field"><label htmlFor="pm">Mobile number</label>
        <input id="pm" className="input" type="tel" inputMode="tel" value={f.number} onChange={set('number')} placeholder="98765 43210" maxLength="30" />
        <span className="hint">Used to text the patient where to collect medicine on referral. Indian numbers can skip the +91.</span></div>
      {f.number.trim() && (
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 15 }}>
          <input type="checkbox" checked={f.confirmed} onChange={(e) => setF({ ...f, confirmed: e.target.checked })} style={{ width: 20, height: 20, marginTop: 2, accentColor: 'var(--blue)' }} />
          <span><b>I've confirmed this number with the patient</b><br /><span className="hint">For example they read it back or you called it once. Only confirmed mobiles get SMS.</span></span>
        </label>
      )}
      <ErrorNote error={save.error} />
      <div className="row-gap"><button className="btn lg" type="submit" disabled={save.busy}>{save.busy ? 'Saving…' : 'Add patient'}</button><button className="btn ghost lg" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function PatientDetail({ patient, onChanged, toast }) {
  const { me } = useAuth();
  const nav = useNavigate();
  const phones = useLoad(() => phonesOf(patient.id), [patient.id]);
  const act = useAction();
  const [number, setNumber] = useState('');
  const [label, setLabel] = useState('MOBILE');
  const done = (msg) => { if (msg) toast.show(msg); phones.reload(); onChanged(); };

  const add = (e) => { e.preventDefault(); act.go(async () => {
    const p = await api(`/patients/${patient.id}/phones`, { method: 'POST', body: { number: number.trim(), label } });
    setNumber('');
    done(p.warnings && p.warnings.length ? 'Saved. This number is also saved for another patient.' : 'Number saved');
  }); };
  const confirm = (p) => act.go(async () => { await api(`/phones/${p.id}/verify`, { method: 'POST', body: {} }); done(`${prettyPhone(p.e164)} confirmed. ${patient.fullName} can now get SMS.`); });
  const primary = (p) => act.go(async () => { await api(`/patients/${patient.id}/phones/${p.id}`, { method: 'PATCH', body: { isPrimary: true } }); done(); });
  const remove = (p) => act.go(async () => { await api(`/patients/${patient.id}/phones/${p.id}`, { method: 'DELETE' }); done('Number removed'); });

  return (
    <section className="panel" style={{ flex: '1 1 380px', padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2>{patient.fullName}</h2>
        <p className="meta" style={{ marginTop: 4, fontSize: 14 }}>
          {[patient.age != null ? `${patient.age} years` : null, GENDER[patient.gender]].filter(Boolean).join(', ') || 'No age or gender on file'}
        </p>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>Phone numbers</h3>
        {phones.loading && !phones.data && <Loading />}
        <ErrorNote error={phones.error} />
        <ul className="list" style={{ margin: 0 }}>
          {(phones.data || []).map((p) => (
            <li key={p.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '12px 0' }}>
              <span style={{ flex: '1 1 200px' }}>
                <b style={{ fontVariantNumeric: 'tabular-nums' }}>{prettyPhone(p.e164)}</b>{p.isPrimary && <span className="meta"> · main</span>}
                <br /><span className={`st ${p.smsCapable ? 's-green' : p.kind === 'MOBILE' ? 's-amber' : 's-grey'}`}>
                  {p.smsCapable ? 'Confirmed, gets SMS' : p.kind === 'MOBILE' ? (p.status === 'UNREACHABLE' ? 'SMS keeps failing' : 'Not confirmed yet') : `${LABEL[p.label] || 'Landline'}, no SMS`}
                </span>
              </span>
              {p.kind === 'MOBILE' && !p.isVerified && <button type="button" className="btn sm" disabled={act.busy} onClick={() => confirm(p)}>Confirm number</button>}
              {!p.isPrimary && <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => primary(p)}>Make main</button>}
              <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => remove(p)}>Remove</button>
            </li>
          ))}
          {phones.data && phones.data.length === 0 && <li className="empty" style={{ padding: '8px 0' }}>No phone yet. Without one, the patient shows a printed slip at pickup.</li>}
        </ul>
        {(phones.data || []).some((p) => p.kind === 'MOBILE' && !p.isVerified) && (
          <p className="hint" style={{ marginTop: 6 }}>Confirm a number once you've checked it with the patient, for example by having them read it back.</p>
        )}
      </div>
      <form onSubmit={add} className="stack" style={{ gap: 10 }}>
        <h3>Add a number</h3>
        <div className="row-gap">
          <input className="input" style={{ flex: '1 1 200px' }} type="tel" aria-label="Phone number" placeholder="98765 43210" value={number} onChange={(e) => setNumber(e.target.value)} required maxLength="30" />
          <select className="input" style={{ flex: '0 1 130px' }} aria-label="Kind" value={label} onChange={(e) => setLabel(e.target.value)}>
            {Object.entries(LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <button className="btn" type="submit" disabled={act.busy}>Add</button>
        </div>
      </form>
      <ErrorNote error={act.error} />
      {me.user.role === 'DOCTOR' && (
        <div style={{ borderTop: '1px solid var(--hair)', paddingTop: 16 }}>
          <button type="button" className="btn" onClick={() => nav(`/doctor/find?patient=${patient.id}`)}>Write a request for {patient.fullName.split(' ')[0]}</button>
        </div>
      )}
    </section>
  );
}

export default function Patients() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [adding, setAdding] = useState(false);
  const term = useDebounced(q.trim());

  const list = useLoad(async () => {
    const digits = term.replace(/\D/g, '');
    const query = { limit: 50, isActive: true };
    if (digits.length >= 5 && digits.length === term.replace(/[\s+\-()]/g, '').length) query.phone = term;
    else if (term) query.search = term;
    const page = await api('/patients', { query }).catch((e) => (e.code === 'PHONE_INVALID_FORMAT' ? { items: [] } : Promise.reject(e)));
    const phones = await Promise.all(page.items.map((p) => phonesOf(p.id).catch(() => [])));
    return page.items.map((p, i) => ({ ...p, phones: phones[i] }));
  }, [term]);

  const items = list.data || [];
  const sel = useMemo(() => items.find((p) => p.id === picked) || null, [items, picked]);

  return (
    <>
      <div className="head">
        <div><h1>Patients</h1><p className="sub">Doctors pick patients from here when writing a request. A confirmed mobile lets Dosely text them where to collect their medicine.</p></div>
        {!adding && <button type="button" className="btn" onClick={() => { setAdding(true); setPicked(null); }}>Add a patient</button>}
      </div>
      <div className="split">
        <section className="panel" style={{ flex: '2 1 520px', minWidth: 0 }}>
          <div className="toolbar"><input className="input" type="search" placeholder="Search by name or phone number" aria-label="Search patients" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error} />
          {list.data && items.length === 0 && <p className="empty">{term ? 'Nobody matches. Add them as a new patient.' : 'No patients yet.'}</p>}
          <div>
            {items.map((p) => {
              const [tone, text] = smsState(p.phones);
              const main = p.phones.find((x) => x.isPrimary) || p.phones[0];
              return (
                <button key={p.id} type="button" className={'qrow' + (sel && sel.id === p.id ? ' active' : '')} aria-pressed={Boolean(sel && sel.id === p.id)} onClick={() => { setPicked(p.id); setAdding(false); }}>
                  <div style={{ minWidth: 0 }}>
                    <div className="med" style={{ fontSize: 16 }}>{p.fullName}</div>
                    <div className="meta">{[p.age != null ? `${p.age} yrs` : null, GENDER[p.gender], main ? prettyPhone(main.e164) : null].filter(Boolean).join(', ') || 'No details'}</div>
                  </div>
                  <span className={`st ${tone}`}>{text}</span>
                </button>
              );
            })}
          </div>
        </section>
        {adding && <NewPatient onCancel={() => setAdding(false)} onDone={(patient, note) => {
          setAdding(false); resetCache(); toast.show(note || `${patient.fullName} added`);
          list.reload().then(() => setPicked(patient.id));
        }} />}
        {!adding && sel && <PatientDetail key={sel.id} patient={sel} toast={toast} onChanged={() => { resetCache(); list.reload(); }} />}
        {!adding && !sel && list.data && (
          <div className="panel" style={{ flex: '1 1 380px', padding: 28 }}>
            <h2>How phones are used</h2>
            <ol className="steps" style={{ marginTop: 18 }}>
              <li><b>Add the patient and their mobile</b><p className="hint">Once, from here. Doctors then pick them when writing a request.</p></li>
              <li><b>Confirm the number</b><p className="hint">Check it with the patient, then click Confirm number. Only confirmed mobiles get texts.</p></li>
              <li><b>Dosely texts them on referral</b><p className="hint">When a shop accepts a referral, the patient gets the shop's address and their request number. At pickup they show that SMS and the last 5 digits of their phone.</p></li>
            </ol>
            <p className="hint" style={{ marginTop: 8 }}>In this demo, texts are written to the server log instead of being sent.</p>
          </div>
        )}
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
