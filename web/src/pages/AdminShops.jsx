import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, listAll } from '../api';
import { ErrorNote, Loading, Segmented, Toast, useToast } from '../components/ui';
import { useAction, useDebounced, useLoad } from '../lib/hooks';
import { resetCache } from '../lib/cache';

const ROLE = { OWNER: 'Owner', STAFF: 'Staff' };
const EMPTY = { name: '', code: '', drugLicenceNo: '', address: '', area: '', city: 'Bengaluru', pincode: '', latitude: '', longitude: '', ownerUserId: '' };

/** Suggest a shop code from the name and area, e.g. "HSR Wellness Pharmacy" in "HSR Layout" → DSL-HSR-05. */
function suggestCode(f, count) {
  const word = (f.area || f.name).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  return word.length === 3 ? `DSL-${word}-${String(count + 1).padStart(2, '0')}` : '';
}

function NewShop({ shopkeepers, count, onDone, onCancel }) {
  const [f, setF] = useState(EMPTY);
  const [codeTouched, setCodeTouched] = useState(false);
  const save = useAction();
  const set = (k) => (e) => {
    const next = { ...f, [k]: e.target.value };
    if (!codeTouched && (k === 'name' || k === 'area')) next.code = suggestCode(next, count);
    setF(next);
  };
  const submit = (e) => {
    e.preventDefault();
    save.go(async () => {
      const hasLocation = f.latitude !== '' && f.longitude !== '';
      const body = {
        name: f.name.trim(), code: f.code.trim(), drugLicenceNo: f.drugLicenceNo.trim(), address: f.address.trim(),
        area: f.area.trim(), city: f.city.trim() || null, pincode: f.pincode.trim(), ownerUserId: Number(f.ownerUserId),
        ...(hasLocation ? { latitude: Number(f.latitude), longitude: Number(f.longitude) } : {}),
      };
      const shop = await api('/shops', { method: 'POST', body });
      onDone(shop);
    });
  };
  return (
    <form className="panel" onSubmit={submit} style={{ flex: '1 1 380px', padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2>Add a shop</h2>
      <div className="field"><label htmlFor="sn">Shop name</label><input id="sn" className="input" value={f.name} onChange={set('name')} required minLength="2" maxLength="120" placeholder="HSR Wellness Pharmacy" /></div>
      <div className="row-gap">
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="sa">Area</label><input id="sa" className="input" value={f.area} onChange={set('area')} required minLength="2" maxLength="100" placeholder="HSR Layout" /></div>
        <div className="field" style={{ flex: '0 1 130px' }}><label htmlFor="sp">Pincode</label><input id="sp" className="input" value={f.pincode} onChange={set('pincode')} required pattern="\d{6}" inputMode="numeric" maxLength="6" placeholder="560102" /></div>
      </div>
      <div className="field"><label htmlFor="sad">Street address</label><input id="sad" className="input" value={f.address} onChange={set('address')} required minLength="5" maxLength="300" /></div>
      <div className="row-gap">
        <div className="field" style={{ flex: '1 1 140px' }}><label htmlFor="sc">City</label><input id="sc" className="input" value={f.city} onChange={set('city')} maxLength="100" /></div>
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="sco">Shop code</label><input id="sco" className="input" value={f.code} onChange={(e) => { setCodeTouched(true); setF({ ...f, code: e.target.value.toUpperCase() }); }} required pattern="[A-Za-z0-9\-]{3,20}" maxLength="20" /></div>
      </div>
      <div className="field"><label htmlFor="sl">Drug licence number</label><input id="sl" className="input" value={f.drugLicenceNo} onChange={set('drugLicenceNo')} required minLength="5" maxLength="60" placeholder="KA-BNG-20B-100505" /></div>
      <div className="field"><label htmlFor="so">Owner</label>
        <select id="so" className="input" value={f.ownerUserId} onChange={set('ownerUserId')} required>
          <option value="">Choose a shopkeeper</option>
          {shopkeepers.map((u) => <option key={u.id} value={u.id}>{u.fullName}{u.email ? ` (${u.email})` : ''}</option>)}
        </select>
        <span className="hint">Not in the list? <Link to="/admin/users">Add them in Users</Link> as Shop staff first.</span>
      </div>
      <details>
        <summary style={{ cursor: 'pointer', fontWeight: 700, fontSize: 14 }}>Location on the map (optional)</summary>
        <p className="hint" style={{ margin: '8px 0' }}>With a location, Dosely can suggest this shop as the nearest one when others refer patients. Copy it from Google Maps (right-click the shop).</p>
        <div className="row-gap">
          <div className="field" style={{ flex: 1 }}><label htmlFor="lat">Latitude</label><input id="lat" className="input" type="number" step="any" min="-90" max="90" value={f.latitude} onChange={set('latitude')} placeholder="12.9116" /></div>
          <div className="field" style={{ flex: 1 }}><label htmlFor="lng">Longitude</label><input id="lng" className="input" type="number" step="any" min="-180" max="180" value={f.longitude} onChange={set('longitude')} placeholder="77.6474" /></div>
        </div>
      </details>
      <ErrorNote error={save.error} />
      <div className="row-gap"><button className="btn lg" type="submit" disabled={save.busy}>{save.busy ? 'Adding…' : 'Add shop'}</button><button className="btn ghost lg" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function ShopDetail({ shop, shopkeepers, onChanged, toast }) {
  const staff = useLoad(() => api(`/shops/${shop.id}/staff`).then((r) => r.items), [shop.id]);
  const act = useAction();
  const [who, setWho] = useState('');
  const [role, setRole] = useState('STAFF');
  const onStaff = new Set((staff.data || []).map((s) => s.userId));
  const choices = shopkeepers.filter((u) => u.isActive && !onStaff.has(u.id));
  const refresh = () => { staff.reload(); onChanged(); };

  const add = (e) => { e.preventDefault(); act.go(async () => {
    await api(`/shops/${shop.id}/staff`, { method: 'POST', body: { userId: Number(who), staffRole: role } });
    toast.show('Added to the shop. They’ll see it next time they log in.'); setWho(''); refresh();
  }); };
  const changeRole = (s, staffRole) => act.go(async () => { await api(`/shops/${shop.id}/staff/${s.userId}`, { method: 'PATCH', body: { staffRole } }); refresh(); });
  const remove = (s) => act.go(async () => { await api(`/shops/${shop.id}/staff/${s.userId}`, { method: 'DELETE' }); toast.show(`${s.fullName} removed from ${shop.name}`); refresh(); });
  const toggle = () => act.go(async () => {
    if (shop.isActive) await api(`/shops/${shop.id}`, { method: 'DELETE' });
    else await api(`/shops/${shop.id}/activate`, { method: 'POST', body: {} });
    resetCache(); toast.show(shop.isActive ? `${shop.name} turned off` : `${shop.name} is back on`); onChanged();
  });

  return (
    <section className="panel" style={{ flex: '1 1 380px', padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h2>{shop.name}</h2>
        <p className="meta" style={{ marginTop: 4, fontSize: 14 }}>{[shop.address, shop.area, shop.city, shop.pincode].filter(Boolean).join(', ')}</p>
        <p className="meta" style={{ marginTop: 2 }}>Code {shop.code}. Licence {shop.drugLicenceNo}.</p>
      </div>
      <div>
        <h3 style={{ marginBottom: 8 }}>People who work here</h3>
        {staff.loading && !staff.data && <Loading />}
        <ErrorNote error={staff.error} />
        <ul className="list" style={{ margin: 0 }}>
          {(staff.data || []).map((s) => (
            <li key={s.userId} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: '12px 0' }}>
              <span style={{ flex: '1 1 180px' }}><b>{s.fullName}</b><br /><span className="meta">{s.email}</span></span>
              <select className="input" style={{ width: 120, height: 36, fontSize: 14 }} aria-label={`Role for ${s.fullName}`} value={s.staffRole} disabled={act.busy} onChange={(e) => changeRole(s, e.target.value)}>
                {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => remove(s)}>Remove</button>
            </li>
          ))}
          {staff.data && staff.data.length === 0 && <li className="empty" style={{ padding: '8px 0' }}>Nobody yet. Add the owner below.</li>}
        </ul>
        <p className="hint" style={{ marginTop: 6 }}>Owners can also set reorder levels. Every shop keeps at least one owner.</p>
      </div>
      <form onSubmit={add} className="stack" style={{ gap: 10 }}>
        <h3>Add someone</h3>
        {choices.length === 0
          ? <p className="hint">Every shopkeeper is already here. <Link to="/admin/users">Add a new one in Users</Link> (role Shop staff).</p>
          : (<>
            <select className="input" aria-label="Shopkeeper" value={who} onChange={(e) => setWho(e.target.value)} required>
              <option value="">Choose a shopkeeper</option>
              {choices.map((u) => <option key={u.id} value={u.id}>{u.fullName}{u.email ? ` (${u.email})` : ''}</option>)}
            </select>
            <div className="row-gap" style={{ alignItems: 'center' }}>
              <div style={{ flex: '1 1 200px' }}><Segmented options={[['STAFF', 'Staff'], ['OWNER', 'Owner']]} value={role} onChange={setRole} /></div>
              <button className="btn" type="submit" disabled={act.busy || !who}>Add to shop</button>
            </div>
          </>)}
      </form>
      <ErrorNote error={act.error} />
      <div style={{ borderTop: '1px solid var(--hair)', paddingTop: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <button type="button" className={shop.isActive ? 'btn danger' : 'btn'} disabled={act.busy} onClick={toggle}>{shop.isActive ? 'Turn shop off' : 'Turn shop back on'}</button>
        <span className="hint">{shop.isActive ? 'A turned-off shop stops getting requests and referrals. Its history stays.' : 'Turned off: doctors and other shops can’t send it anything.'}</span>
      </div>
    </section>
  );
}

export default function AdminShops() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null);
  const [adding, setAdding] = useState(false);
  const term = useDebounced(q.trim());

  const data = useLoad(async () => {
    const [shops, keepers] = await Promise.all([listAll('/shops'), listAll('/users', { role: 'SHOPKEEPER' })]);
    const staff = await Promise.all(shops.map((s) => api(`/shops/${s.id}/staff`).then((r) => r.items).catch(() => [])));
    return { shops: shops.map((s, i) => ({ ...s, staff: staff[i] })), shopkeepers: keepers };
  }, []);

  const shops = useMemo(() => {
    const all = (data.data && data.data.shops) || [];
    const t = term.toLowerCase();
    return t ? all.filter((s) => [s.name, s.code, s.area, s.pincode, ...s.staff.map((x) => x.fullName)].join(' ').toLowerCase().includes(t)) : all;
  }, [data.data, term]);
  const sel = shops.find((s) => s.id === picked) || null;
  const keepers = (data.data && data.data.shopkeepers) || [];

  return (
    <>
      <div className="head">
        <div><h1>Shops</h1><p className="sub">Every pharmacy on Dosely and who works there. Add a shopkeeper in Users first, then add their shop here.</p></div>
        {!adding && <button type="button" className="btn" onClick={() => { setAdding(true); setPicked(null); }}>Add a shop</button>}
      </div>
      <div className="split">
        <section className="panel" style={{ flex: '2 1 560px', minWidth: 0 }}>
          <div className="toolbar"><input className="input" type="search" placeholder="Search name, area, pincode or person" aria-label="Search shops" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          {data.loading && !data.data && <Loading />}
          <ErrorNote error={data.error} />
          {data.data && shops.length === 0 && <p className="empty">{term ? 'No shop matches.' : 'No shops yet. Use Add a shop.'}</p>}
          {shops.length > 0 && (
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 620 }}>
                <thead><tr><th>Shop</th><th>Area</th><th>Owner</th><th className="num">Staff</th><th>Status</th></tr></thead>
                <tbody>
                  {shops.map((s) => {
                    const owners = s.staff.filter((x) => x.staffRole === 'OWNER').map((x) => x.fullName);
                    return (
                      <tr key={s.id} onClick={() => { setPicked(s.id); setAdding(false); }} style={{ cursor: 'pointer', background: sel && sel.id === s.id ? 'rgba(35,64,181,.08)' : undefined }}>
                        <td><button type="button" className="btn link" style={{ fontWeight: 700, color: 'var(--ink)', textAlign: 'left' }} onClick={() => { setPicked(s.id); setAdding(false); }}>{s.name}</button><div className="meta">{s.code}</div></td>
                        <td>{s.area}<div className="meta">{s.pincode}</div></td>
                        <td>{owners.join(', ') || <span className="st s-amber">No owner</span>}</td>
                        <td className="num">{s.staff.length}</td>
                        <td><span className={`st ${s.isActive ? 's-green' : 's-grey'}`}>{s.isActive ? 'Open' : 'Turned off'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {adding && <NewShop shopkeepers={keepers.filter((u) => u.isActive)} count={(data.data && data.data.shops.length) || 0}
          onCancel={() => setAdding(false)} onDone={(shop) => { setAdding(false); resetCache(); toast.show(`${shop.name} added`); data.reload().then(() => setPicked(shop.id)); }} />}
        {!adding && sel && <ShopDetail key={sel.id} shop={sel} shopkeepers={keepers} toast={toast} onChanged={data.reload} />}
        {!adding && !sel && data.data && (
          <div className="panel" style={{ flex: '1 1 380px', padding: 28 }}>
            <h2>Onboarding a pharmacy</h2>
            <ol className="steps" style={{ marginTop: 18 }}>
              <li><b>Add the shopkeeper</b><p className="hint">In <Link to="/admin/users">Users</Link>, role Shop staff, with their email and a first password.</p></li>
              <li><b>Add the shop</b><p className="hint">Click Add a shop and choose them as the owner.</p></li>
              <li><b>They stock in</b><p className="hint">They log in, open Inventory and add their batches. Then doctors can find them.</p></li>
            </ol>
          </div>
        )}
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
