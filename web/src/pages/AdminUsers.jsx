import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { ErrorNote, Loading, Segmented, Toast, useToast } from '../components/ui';
import { ROLE_NAME, when } from '../lib/format';
import { useAction, useDebounced, useLoad } from '../lib/hooks';

const EMPTY = { fullName: '', email: '', password: '', role: 'DOCTOR', registrationNo: '', clinicName: '' };

export default function AdminUsers() {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [f, setF] = useState(EMPTY);
  const term = useDebounced(q.trim());
  const save = useAction();
  const list = useLoad(() => api('/users', { query: { search: term || undefined, role: role || undefined, limit: 100 } }), [term, role]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    save.go(async () => {
      const user = await api('/users', { method: 'POST', body: { role: f.role, fullName: f.fullName.trim(), email: f.email.trim() || null, password: f.password } });
      if (f.role === 'DOCTOR') {
        await api('/doctors', { method: 'POST', body: { userId: user.id, registrationNo: f.registrationNo.trim() || null, clinicName: f.clinicName.trim() || null } });
      }
      toast.show(f.role === 'SHOPKEEPER' ? `Added ${user.fullName}. Now give them a shop on the Shops page.` : `Added ${user.fullName}. Share the password with them.`);
      setF(EMPTY); list.reload();
    });
  };

  return (
    <>
      <div><h1>Users</h1><p className="sub">Only admins create accounts. People then log in with their password, or with Google if the email matches.</p></div>
      <div className="split">
        <section className="panel" style={{ flex: '2 1 600px', minWidth: 0 }}>
          <div className="toolbar">
            <input className="input" type="search" placeholder="Search name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 260px' }} />
            <select className="input" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} style={{ flex: '0 1 180px' }}>
              <option value="">All roles</option><option value="DOCTOR">Doctors</option><option value="SHOPKEEPER">Shop staff</option><option value="ADMIN">Admins</option>
            </select>
          </div>
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error} />
          {list.data && list.data.items.length === 0 && <p className="empty">No one matches.</p>}
          {list.data && list.data.items.length > 0 && (
            <div className="tbl-wrap">
              <table className="tbl" style={{ minWidth: 640 }}>
                <thead><tr><th>Name</th><th>Role</th><th>Last login</th><th>Status</th></tr></thead>
                <tbody>
                  {list.data.items.map((u) => (
                    <tr key={u.id}>
                      <td><div style={{ fontWeight: 700 }}>{u.fullName}</div><div className="meta">{u.email || 'No email'}</div></td>
                      <td>{ROLE_NAME[u.role] || u.role}</td>
                      <td>{u.lastLoginAt ? when(u.lastLoginAt) : 'Never'}</td>
                      <td><span className={`st ${u.isActive ? 's-green' : 's-grey'}`}>{u.isActive ? 'Active' : 'Turned off'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="hint" style={{ padding: '12px 16px' }}>{list.data.total} {list.data.total === 1 ? 'person' : 'people'}</p>
            </div>
          )}
        </section>
        <form className="panel" onSubmit={submit} style={{ flex: '1 1 340px', padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2>Add a user</h2>
          <div className="field"><label htmlFor="fn">Full name</label><input id="fn" className="input" value={f.fullName} onChange={set('fullName')} required maxLength="120" /></div>
          <div className="field"><label htmlFor="em">Email</label><input id="em" className="input" type="email" value={f.email} onChange={set('email')} /></div>
          <div className="field"><label htmlFor="pw">First password</label><input id="pw" className="input" type="text" value={f.password} onChange={set('password')} required minLength="8" autoComplete="new-password" />
            <span className="hint">At least 8 characters.</span></div>
          <fieldset className="field"><legend>Role</legend>
            <Segmented options={[['DOCTOR', 'Doctor'], ['SHOPKEEPER', 'Shop staff'], ['ADMIN', 'Admin']]} value={f.role} onChange={(v) => setF({ ...f, role: v })} /></fieldset>
          {f.role === 'DOCTOR' && (
            <>
              <div className="field"><label htmlFor="rg">Medical registration number</label><input id="rg" className="input" value={f.registrationNo} onChange={set('registrationNo')} maxLength="50" />
                <span className="hint">Without one, a doctor can check stock but can't send requests.</span></div>
              <div className="field"><label htmlFor="cl">Clinic</label><input id="cl" className="input" value={f.clinicName} onChange={set('clinicName')} maxLength="150" /></div>
            </>
          )}
          {f.role === 'SHOPKEEPER' && <p className="hint">Next, open <Link to="/admin/shops">Shops</Link> to give them a new shop or add them to an existing one.</p>}
          <ErrorNote error={save.error} />
          <button type="submit" className="btn lg" disabled={save.busy}>{save.busy ? 'Adding…' : 'Add user'}</button>
        </form>
      </div>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
