import { useState } from 'react';
import { api } from '../api';
import { ErrorNote, Loading, Toast, useToast } from '../components/ui';
import { titleCase } from '../lib/format';
import { useAction, useDebounced, useLoad } from '../lib/hooks';

const FORMS = ['TABLET', 'CAPSULE', 'SYRUP', 'SUSPENSION', 'INJECTION', 'OINTMENT', 'CREAM', 'GEL', 'DROPS', 'INHALER', 'POWDER', 'SACHET', 'LOTION', 'SPRAY', 'OTHER'];
const UNITS = ['TABLET', 'CAPSULE', 'ML', 'G', 'VIAL', 'AMPOULE', 'SACHET', 'TUBE', 'BOTTLE', 'UNIT'];
const EMPTY = { brandName: '', genericName: '', manufacturer: '', strength: '', dosageForm: 'TABLET', baseUnit: 'TABLET', prescriptionRequired: true };

export default function AdminMedicines() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [form, setForm] = useState('');
  const [f, setF] = useState(EMPTY);
  const term = useDebounced(q.trim());
  const save = useAction();
  const list = useLoad(() => api('/medicines', { query: { q: term || undefined, dosageForm: form || undefined, limit: 100 } }), [term, form]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    save.go(async () => {
      const m = await api('/medicines', { method: 'POST', body: { ...f, brandName: f.brandName.trim(), genericName: f.genericName.trim() || undefined, manufacturer: f.manufacturer.trim(), strength: f.strength.trim() } });
      toast.show(`Added ${m.brandName} to the catalog`); setF(EMPTY); list.reload();
    });
  };

  return (
    <>
      <div><h1>Medicines</h1><p className="sub">The shared list every shop stocks from. Brands are grouped by generic so doctors can find a substitute.</p></div>
      <div className="split">
        <section className="panel" style={{ flex: '2 1 600px', minWidth: 0 }}>
          <div className="toolbar">
            <input className="input" type="search" placeholder="Search brand, generic or maker" aria-label="Search medicines" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 260px' }} />
            <select className="input" aria-label="Form" value={form} onChange={(e) => setForm(e.target.value)} style={{ flex: '0 1 170px' }}>
              <option value="">All forms</option>{FORMS.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}
            </select>
          </div>
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error} />
          {list.data && list.data.items.length === 0 && <p className="empty">Nothing matches. Add it with the form.</p>}
          {list.data && list.data.items.length > 0 && (
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 700 }}>
                <thead><tr><th>Brand</th><th>Generic</th><th>Form</th><th>Maker</th><th>Prescription</th><th>Status</th></tr></thead>
                <tbody>
                  {list.data.items.map((m) => (
                    <tr key={m.id}>
                      <td><b>{m.brandName}</b><div className="meta">{m.strength}</div></td>
                      <td>{m.generic ? m.generic.name : '—'}</td>
                      <td>{titleCase(m.dosageForm)}</td>
                      <td style={{ color: 'var(--muted)' }}>{m.manufacturer}</td>
                      <td>{m.prescriptionRequired ? 'Needed' : 'Not needed'}</td>
                      <td><span className={`st ${m.isActive ? 's-green' : 's-grey'}`}>{m.isActive ? 'Listed' : 'Hidden'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <form className="panel" onSubmit={submit} style={{ flex: '1 1 340px', padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2>Add a medicine</h2>
          <div className="field"><label htmlFor="bn">Brand name</label><input id="bn" className="input" value={f.brandName} onChange={set('brandName')} required maxLength="200" /></div>
          <div className="field"><label htmlFor="gn">Generic</label><input id="gn" className="input" value={f.genericName} onChange={set('genericName')} maxLength="200" placeholder="For example Montelukast + Levocetirizine" />
            <span className="hint">Matches an existing generic by name, or adds a new one.</span></div>
          <div className="row-gap">
            <div className="field" style={{ flex: 1 }}><label htmlFor="st">Strength</label><input id="st" className="input" value={f.strength} onChange={set('strength')} required maxLength="50" placeholder="10 mg" /></div>
            <div className="field" style={{ flex: 1 }}><label htmlFor="fm">Form</label><select id="fm" className="input" value={f.dosageForm} onChange={set('dosageForm')}>{FORMS.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</select></div>
          </div>
          <div className="row-gap">
            <div className="field" style={{ flex: 1 }}><label htmlFor="mk">Maker</label><input id="mk" className="input" value={f.manufacturer} onChange={set('manufacturer')} required maxLength="200" /></div>
            <div className="field" style={{ flex: 1 }}><label htmlFor="un">Counted in</label><select id="un" className="input" value={f.baseUnit} onChange={set('baseUnit')}>{UNITS.map((x) => <option key={x} value={x}>{titleCase(x)}s</option>)}</select></div>
          </div>
          <label style={{ display: 'flex', gap: 10, alignItems: 'center', fontWeight: 700 }}>
            <input type="checkbox" checked={f.prescriptionRequired} onChange={(e) => setF({ ...f, prescriptionRequired: e.target.checked })} style={{ width: 20, height: 20, accentColor: 'var(--blue)' }} />
            Needs a prescription
          </label>
          <ErrorNote error={save.error} />
          <button type="submit" className="btn lg" disabled={save.busy}>{save.busy ? 'Adding…' : 'Add medicine'}</button>
        </form>
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
