import { useState } from 'react';
import { api } from '../api';
import { useCurrentShop } from '../auth';
import { ErrorNote, Loading, Toast, useToast } from '../components/ui';
import { month, unitWord } from '../lib/format';
import { useAction, useDebounced, useLoad } from '../lib/hooks';

const FILTERS = [['all', 'All'], ['low', 'Low stock'], ['expiring', 'Expiring in 60 days']];

function StockIn({ shopId, onDone, onCancel }) {
  const [q, setQ] = useState('');
  const [med, setMed] = useState(null);
  const [f, setF] = useState({ batchNo: '', expiryDate: '', mrp: '', quantity: '' });
  const term = useDebounced(q.trim());
  const meds = useLoad(async () => (term.length < 2 || med ? [] : (await api('/medicines', { query: { q: term, limit: 6 } })).items), [term, med]);
  const save = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    save.go(async () => {
      await api(`/shops/${shopId}/stock-in`, { method: 'POST', body: {
        medicineId: med.id, batchNo: f.batchNo.trim(), expiryDate: f.expiryDate, mrp: Number(f.mrp), quantity: Number(f.quantity),
      } });
      onDone(`Added ${f.quantity} ${unitWord(med.baseUnit)} of ${med.brandName}`);
    });
  };
  return (
    <form className="panel" onSubmit={submit} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2>Stock in</h2>
      <div className="field" style={{ position: 'relative' }}><label htmlFor="sm">Medicine</label>
        <input id="sm" className="input" value={med ? med.brandName : q} onChange={(e) => { setMed(null); setQ(e.target.value); }} placeholder="Search the catalog" autoComplete="off" required autoFocus />
        {(meds.data || []).length > 0 && (
          <ul className="list panel" style={{ position: 'absolute', top: 76, left: 0, right: 0, zIndex: 5, background: 'rgba(255,255,255,.96)' }}>
            {meds.data.map((m) => <li key={m.id} tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setMed(m)} onKeyDown={(e) => e.key === 'Enter' && setMed(m)}><b>{m.brandName}</b> <span className="meta">{m.strength}, {m.manufacturer}</span></li>)}
          </ul>
        )}
      </div>
      <div className="row-gap">
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="bn">Batch number</label><input id="bn" className="input" value={f.batchNo} onChange={set('batchNo')} required maxLength="50" /></div>
        <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor="ex">Expiry date</label><input id="ex" className="input" type="date" value={f.expiryDate} onChange={set('expiryDate')} required /></div>
      </div>
      <div className="row-gap">
        <div className="field" style={{ flex: '1 1 120px' }}><label htmlFor="mr">MRP per {med ? unitWord(med.baseUnit).replace(/s$/, '') : 'unit'} (₹)</label><input id="mr" className="input" type="number" step="0.01" min="0" value={f.mrp} onChange={set('mrp')} required /></div>
        <div className="field" style={{ flex: '1 1 120px' }}><label htmlFor="qt">Quantity</label><input id="qt" className="input" type="number" min="1" value={f.quantity} onChange={set('quantity')} required /></div>
      </div>
      <ErrorNote error={save.error} />
      <div className="row-gap"><button className="btn" type="submit" disabled={save.busy || !med}>Add to stock</button><button className="btn ghost" type="button" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export default function ShopInventory() {
  const { shop } = useCurrentShop();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const term = useDebounced(q.trim());

  const inv = useLoad(async () => {
    const query = { limit: 100, q: term || undefined };
    if (filter === 'expiring') query.expiring = 60;
    const [rows, low] = await Promise.all([api(`/shops/${shop.id}/inventory`, { query }), api(`/shops/${shop.id}/thresholds`, { query: { low: true } })]);
    const lowIds = new Map(low.items.map((t) => [t.medicine.id, t.minQuantity]));
    let items = rows.items.map((r) => ({ ...r, reorderAt: lowIds.get(r.medicine.id) }));
    if (filter === 'low') items = items.filter((r) => r.reorderAt);
    return { items, total: rows.total, lowCount: low.items.length };
  }, [shop.id, filter, term]);

  const flag = (r) => {
    if (r.batch.isExpired) return ['s-red', 'Expired, write it off'];
    if (r.batch.daysToExpiry <= 60) return ['s-red', `Expires in ${r.batch.daysToExpiry} days`];
    if (r.reorderAt) return ['s-amber', `Below ${r.reorderAt}, reorder`];
    return ['s-grey', 'Nothing'];
  };

  return (
    <>
      <div className="head">
        <div><h1>Inventory</h1><p className="sub">Every batch on your shelf. Available means on hand minus units held for referrals.</p></div>
        {!adding && <button type="button" className="btn" onClick={() => setAdding(true)}>Stock in</button>}
      </div>
      {adding && <StockIn shopId={shop.id} onCancel={() => setAdding(false)} onDone={(m) => { setAdding(false); toast.show(m); inv.reload(); }} />}
      <section className="panel">
        <div className="toolbar">
          <input className="input" type="search" placeholder="Search medicine or batch" aria-label="Search inventory" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 260px' }} />
          <div role="tablist" aria-label="Filter" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {FILTERS.map(([k, t]) => <button key={k} type="button" role="tab" className="qtab" aria-selected={filter === k} onClick={() => setFilter(k)}>{t}{k === 'low' && inv.data ? ` (${inv.data.lowCount})` : ''}</button>)}
          </div>
        </div>
        {inv.loading && !inv.data && <Loading />}
        <ErrorNote error={inv.error} />
        {inv.data && inv.data.items.length === 0 && <p className="empty">{filter === 'all' && !term ? 'Nothing in stock yet. Use Stock in to add your first batch.' : 'No batches match.'}</p>}
        {inv.data && inv.data.items.length > 0 && (
          <div className="tbl-wrap">
            <table className="tbl" style={{ minWidth: 860 }}>
              <thead><tr><th>Medicine</th><th>Batch</th><th>Expires</th><th className="num">On hand</th><th className="num">Held</th><th className="num">Available</th><th>Needs attention</th></tr></thead>
              <tbody>
                {inv.data.items.map((r) => {
                  const [tone, text] = flag(r);
                  return (
                    <tr key={r.inventoryId}>
                      <td><div className="med" style={{ fontSize: 16 }}>{r.medicine.brandName}</div><div className="meta">{r.medicine.genericName} {r.medicine.strength}</div></td>
                      <td>{r.batch.batchNo}</td>
                      <td style={{ color: r.batch.daysToExpiry <= 60 ? 'var(--red)' : undefined }}>{month(r.batch.expiryDate)}</td>
                      <td className="num">{r.quantity}</td>
                      <td className="num" style={{ color: 'var(--muted)' }}>{r.reserved}</td>
                      <td className="num" style={{ fontWeight: 700 }}>{r.available}</td>
                      <td><span className={`st ${tone}`}>{text}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <Toast message={toast.message} onDone={toast.clear} />
    </>
  );
}
