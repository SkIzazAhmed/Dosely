import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, listAll } from '../api';
import { useCurrentShop } from '../auth';
import { ErrorNote, Loading, Status, Tabs } from '../components/ui';
import { patientMap } from '../lib/cache';
import { units, untilText, when } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';
import RequestSlip from '../components/RequestSlip';

const TAB = {
  needs: ['SENT'],
  progress: ['ACKNOWLEDGED', 'PARTIALLY_FULFILLED', 'REFERRED'],
  done: ['FULFILLED', 'CLOSED', 'CANCELLED', 'EXPIRED'],
};

export default function ShopRequests() {
  const { shop } = useCurrentShop();
  const nav = useNavigate();
  const [tab, setTab] = useState('needs');
  const [picked, setPicked] = useState(null);
  const ack = useAction();

  const list = useLoad(async () => {
    const [groups, patients, low] = await Promise.all([
      listAll('/requests', { shopId: shop.id }), patientMap(), api(`/shops/${shop.id}/thresholds`, { query: { low: true } }),
    ]);
    const items = groups.flatMap((g) => g.requests).sort((a, b) => (b.urgency === 'URGENT') - (a.urgency === 'URGENT') || new Date(b.createdAt) - new Date(a.createdAt));
    return { items, patients, low: low.items };
  }, [shop.id]);
  const items = (list.data && list.data.items) || [];
  const shown = items.filter((r) => TAB[tab].includes(r.status));
  const sel = shown.find((r) => r.id === picked) || shown[0] || null;
  const patient = (pid) => (pid && list.data && list.data.patients.get(pid) ? list.data.patients.get(pid).fullName : null);

  const onShelf = useLoad(async () => {
    if (!sel) return null;
    const inv = await api(`/shops/${shop.id}/inventory`, { query: { medicineId: sel.medicine.id, limit: 100 } });
    return inv.items.filter((i) => !i.batch.isExpired).reduce((n, i) => n + i.available, 0);
  }, [sel && sel.id, shop.id]);

  const acknowledge = () => ack.go(async () => {
    await api(`/requests/${sel.id}/acknowledge`, { method: 'POST', body: {} });
    nav(`/shop/requests/${sel.id}`);
  });

  const count = (k) => items.filter((r) => TAB[k].includes(r.status)).length;
  return (
    <>
      <div><h1>Requests</h1><p className="sub">Doctors write here when your shelf is short. Acknowledge first so the doctor knows you've seen it.</p></div>
      {list.data && list.data.low.length > 0 && (
        <p className="note warn">
          {list.data.low.map((t) => t.medicine.brandName).join(', ')} {list.data.low.length === 1 ? 'is' : 'are'} below the reorder level. <Link to="/shop/inventory">See inventory</Link>
        </p>
      )}
      <div className="split">
        <section className="panel queue">
          <Tabs label="Filter requests" value={tab} onChange={(k) => { setTab(k); setPicked(null); }}
            tabs={[['needs', `Needs you (${count('needs')})`], ['progress', `In progress (${count('progress')})`], ['done', 'Done']]} />
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error} />
          {list.data && shown.length === 0 && <p className="empty">{tab === 'needs' ? 'All caught up. New requests from doctors land here.' : 'Nothing here.'}</p>}
          <div>
            {shown.map((r) => (
              <button key={r.id} type="button" onClick={() => setPicked(r.id)} className={'qrow' + (sel && r.id === sel.id ? ' active' : '')} aria-pressed={Boolean(sel && r.id === sel.id)}>
                <div style={{ minWidth: 0 }}>
                  <div className="med">{r.medicine.brandName}, {units(r.requestedQty, r.medicine.baseUnit)}</div>
                  <div className="meta">{r.doctor.fullName}{patient(r.patientId) ? ` for ${patient(r.patientId)}` : ''}</div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  {r.urgency === 'URGENT' && r.status === 'SENT' ? <span className="st s-red">Urgent</span> : <Status value={r.status} />}
                  <div className="meta">{when(r.createdAt)}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
        {sel && (
          <RequestSlip request={sel} shopName={() => shop.name} patient={patient(sel.patientId)}>
            <dl className="facts">
              <div><dt>Asked for</dt><dd>{units(sel.requestedQty, sel.medicine.baseUnit)}</dd></div>
              <div><dt>On your shelf</dt><dd>{onShelf.data === null || onShelf.data === undefined ? '…' : units(onShelf.data, sel.medicine.baseUnit)}</dd></div>
              {sel.status === 'SENT' && <div><dt>Expires</dt><dd>{untilText(sel.expiresAt)}</dd></div>}
            </dl>
            <ErrorNote error={ack.error} />
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {sel.status === 'SENT'
                ? <button type="button" className="btn lg" onClick={acknowledge} disabled={ack.busy}>{ack.busy ? 'Acknowledging…' : 'Acknowledge'}</button>
                : <Link className="btn lg" to={`/shop/requests/${sel.id}`}>Open request</Link>}
            </div>
          </RequestSlip>
        )}
      </div>
    </>
  );
}
