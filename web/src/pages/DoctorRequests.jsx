import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, listAll } from '../api';
import RequestSlip, { tally } from '../components/RequestSlip';
import { ErrorNote, Loading, Status, Tabs, Toast, useToast } from '../components/ui';
import { patientMap, shopMap } from '../lib/cache';
import { OPEN_REQUEST, units, when } from '../lib/format';
import { useAction, useLoad } from '../lib/hooks';

function nextStepFor(r, refs) {
  if (r.status === 'SENT') return 'The shop acknowledges your request';
  if (r.status === 'ACKNOWLEDGED') return 'The shop dispenses what it has';
  const t = tally(r, refs);
  if (t.pending > 0) return 'A nearby shop accepts the referral';
  if (t.held > 0) return 'The patient collects the rest';
  if (r.status === 'PARTIALLY_FULFILLED') return 'The shop refers the rest or closes the request';
  return null;
}

export default function DoctorRequests() {
  const { id } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const toast = useToast();
  const [tab, setTab] = useState('open');
  const [confirming, setConfirming] = useState(false);
  const cancel = useAction();

  const list = useLoad(async () => {
    const [groups, shops, patients] = await Promise.all([listAll('/requests', { mine: true }), shopMap(), patientMap()]);
    return { items: groups.flatMap((g) => g.requests), shops, patients };
  }, []);
  const items = (list.data && list.data.items) || [];
  const shown = items.filter((r) => (tab === 'open' ? OPEN_REQUEST.includes(r.status) : tab === 'done' ? !OPEN_REQUEST.includes(r.status) : true));
  const selectedId = Number(id) || (shown[0] && shown[0].id) || null;

  const detail = useLoad(async () => {
    if (!selectedId) return null;
    const [request, refs] = await Promise.all([api(`/requests/${selectedId}`), api(`/requests/${selectedId}/referrals`)]);
    return { request, referrals: refs.items };
  }, [selectedId]);

  const shopName = (sid) => (list.data && list.data.shops.get(sid) ? list.data.shops.get(sid).name : `Shop ${sid}`);
  const patientName = (pid) => (pid && list.data && list.data.patients.get(pid) ? list.data.patients.get(pid).fullName : null);
  const openCount = items.filter((r) => OPEN_REQUEST.includes(r.status)).length;
  const message = useMemo(() => loc.state && loc.state.toast, [loc.state]);

  const doCancel = () => cancel.go(async () => {
    await api(`/requests/${selectedId}/cancel`, { method: 'POST', body: {} });
    setConfirming(false); toast.show('Request cancelled'); detail.reload(); list.reload();
  });

  const r = detail.data && detail.data.request;
  const refs = (detail.data && detail.data.referrals) || [];
  const held = refs.filter((x) => x.status === 'ACCEPTED').reduce((n, x) => n + x.quantity, 0);

  return (
    <>
      <div className="head">
        <div><h1>My requests</h1><p className="sub">Open requests stay at the top until the patient has every unit.</p></div>
        <Link className="btn" to="/doctor/find">New request</Link>
      </div>
      <div className="split">
        <section className="panel queue">
          <Tabs label="Filter requests" value={tab} onChange={setTab} tabs={[['open', `Open (${openCount})`], ['done', `Done (${items.length - openCount})`], ['all', 'All']]} />
          {list.loading && !list.data && <Loading />}
          <ErrorNote error={list.error} />
          {list.data && shown.length === 0 && (
            <p className="empty">{tab === 'open' ? 'No open requests. ' : 'Nothing here yet. '}<Link to="/doctor/find">Find a medicine</Link> to send one.</p>
          )}
          <div>
            {shown.map((x) => (
              <Link key={x.id} to={`/doctor/requests/${x.id}`} className={'qrow' + (x.id === selectedId ? ' active' : '')} aria-current={x.id === selectedId ? 'true' : undefined}>
                <div style={{ minWidth: 0 }}>
                  <div className="med">{x.medicine.brandName}, {units(x.requestedQty, x.medicine.baseUnit)}</div>
                  <div className="meta">{[patientName(x.patientId), `at ${shopName(x.shopId)}`].filter(Boolean).join(' ')}</div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}><Status value={x.status} /><div className="meta">{when(x.createdAt)}</div></div>
              </Link>
            ))}
          </div>
        </section>
        {detail.loading && !r && selectedId && <div className="slip"><Loading what="Opening request" /></div>}
        <ErrorNote error={detail.error} />
        {r && (
          <RequestSlip request={r} referrals={refs} shopName={shopName} patient={patientName(r.patientId)} nextStep={nextStepFor(r, refs)}>
            {OPEN_REQUEST.includes(r.status) && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 16px', alignItems: 'center', marginTop: 12 }}>
                {!confirming
                  ? <button type="button" className="btn danger" onClick={() => setConfirming(true)}>Cancel request</button>
                  : (<>
                    <button type="button" className="btn danger" onClick={doCancel} disabled={cancel.busy}>{cancel.busy ? 'Cancelling…' : 'Yes, cancel it'}</button>
                    <button type="button" className="btn ghost" onClick={() => setConfirming(false)}>Keep it</button>
                  </>)}
                <span className="hint">{held > 0 ? `Cancelling releases the ${held} held units and lets the patient know.` : 'The shop is told straight away.'}</span>
              </div>
            )}
            <ErrorNote error={cancel.error} />
          </RequestSlip>
        )}
        {!r && !detail.loading && list.data && items.length > 0 && !selectedId && <div className="slip"><p className="empty">Pick a request to see where it is.</p></div>}
      </div>
      <Toast message={toast.message || message} onDone={() => { toast.clear(); if (message) nav(loc.pathname, { replace: true, state: null }); }} />
    </>
  );
}
