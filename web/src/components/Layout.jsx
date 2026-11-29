import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth, useCurrentShop } from '../auth';
import { Mark } from './ui';
import { when } from '../lib/format';

const NAV = {
  DOCTOR: [['/doctor/find', 'Find medicine'], ['/doctor/requests', 'My requests'], ['/patients', 'Patients']],
  SHOPKEEPER: [['/shop/requests', 'Requests'], ['/shop/referrals', 'Referrals'], ['/shop/inventory', 'Inventory'], ['/patients', 'Patients']],
  ADMIN: [['/admin/users', 'Users'], ['/admin/shops', 'Shops'], ['/admin/medicines', 'Medicines'], ['/patients', 'Patients']],
};

function Bell() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const box = useRef(null);
  const load = () => api('/notifications', { query: { limit: 20 } }).then(setData).catch(() => {});
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const readAll = async () => { await api('/notifications/read-all', { method: 'POST' }).catch(() => {}); load(); };
  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button type="button" className="icon-btn" aria-expanded={open} aria-label={`Notifications, ${data.unreadCount} unread`} onClick={() => setOpen(!open)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9" /><path d="M10 20a2.2 2.2 0 0 0 4 0" /></svg>
        {data.unreadCount > 0 && <span className="count">{data.unreadCount > 99 ? '99+' : data.unreadCount}</span>}
      </button>
      {open && (
        <div className="popover panel" role="dialog" aria-label="Notifications">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px' }}>
            <h3>Notifications</h3>
            {data.unreadCount > 0 && <button type="button" className="btn link" onClick={readAll}>Mark all read</button>}
          </div>
          {data.items.length === 0 && <p className="empty" style={{ paddingTop: 0 }}>Nothing yet. You'll see updates on your requests here.</p>}
          {data.items.map((n) => (
            <div key={n.id} className={'item' + (n.readAt ? '' : ' unread')}>
              <b style={{ display: 'block' }}>{n.title || n.subject || 'Update'}</b>
              <span style={{ fontSize: 14 }}>{n.body || n.message}</span>
              <div className="meta">{when(n.createdAt)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ShopSwitch() {
  const { shop, shops, choose } = useCurrentShop();
  if (shops.length < 2) return shop ? <span className="meta">{shop.name}</span> : null;
  return (
    <select className="input" style={{ height: 36, fontSize: 14, width: 'auto' }} aria-label="Shop" value={shop.id} onChange={(e) => choose(Number(e.target.value))}>
      {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
    </select>
  );
}

export default function Layout() {
  const { me, logout } = useAuth();
  const nav = useNavigate();
  const role = me.user.role;
  const sub = role === 'DOCTOR' ? (me.doctor && me.doctor.clinicName) || 'Doctor' : role === 'ADMIN' ? 'Admin' : null;
  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="top">
        <NavLink className="brand" to="/"><Mark />Dosely</NavLink>
        <nav className="tabs" aria-label="Main">
          {NAV[role].map(([to, text]) => <NavLink key={to} to={to}>{text}</NavLink>)}
        </nav>
        <div className="who">
          <Bell />
          <div><b>{me.user.fullName}</b>{sub ? <span className="meta">{sub}</span> : <ShopSwitch />}</div>
          <button type="button" className="btn ghost sm" onClick={() => { logout(); nav('/login'); }}>Log out</button>
        </div>
      </header>
      <main id="main" className="wrap"><Outlet /></main>
    </>
  );
}
