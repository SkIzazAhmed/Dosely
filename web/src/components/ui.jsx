import { useEffect, useState } from 'react';
import { REQUEST_STATUS, REFERRAL_STATUS } from '../lib/format';

export function Mark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <rect x="1" y="5" width="28" height="20" rx="6" fill="#2340B5" />
      <circle cx="10" cy="15" r="4.5" fill="#fff" />
      <circle cx="20" cy="15" r="4.5" fill="none" stroke="#fff" strokeWidth="1.5" />
    </svg>
  );
}

export function Status({ value, kind = 'request', label }) {
  const map = kind === 'referral' ? REFERRAL_STATUS : REQUEST_STATUS;
  const [text, tone] = map[value] || [value, 's-grey'];
  return <span className={`st ${tone}`}>{label || text}</span>;
}

export function Stamp({ children, tone = 's-blue' }) {
  return <div className={`stamp fresh ${tone}`} aria-hidden="true">{children}</div>;
}

/**
 * The blister strip: one pill per unit. Dispensed units are popped out, units held at another shop are green,
 * units still needed are white. Large quantities are scaled so the strip never passes 60 pills.
 */
export function Blister({ total, dispensed = 0, held = 0, unit = 'tablets' }) {
  const per = total > 60 ? Math.ceil(total / 60) : 1;
  const scale = (n) => Math.round(n / per);
  const n = Math.max(1, scale(total));
  const out = Math.min(n, scale(dispensed));
  const hold = Math.min(n - out, scale(held));
  const rest = n - out - hold;
  const cols = Math.min(15, n);
  const pills = [];
  for (let i = 0; i < out; i++) pills.push(<span key={'o' + i} className="pill out" />);
  for (let i = 0; i < hold; i++) pills.push(<span key={'h' + i} className="pill held" />);
  for (let i = 0; i < rest; i++) pills.push(<span key={'r' + i} className="pill" />);
  const still = Math.max(0, total - dispensed - held);
  return (
    <div>
      <div className="blister" style={{ '--cols': cols }} role="img"
        aria-label={`${dispensed} dispensed, ${held} held, ${still} still needed out of ${total} ${unit}`}>
        {pills}
      </div>
      {per > 1 && <p className="hint" style={{ marginTop: 6 }}>Each pill stands for {per} {unit}.</p>}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.filter(Boolean).map(([kind, text]) => (
        <span key={text}><i className={kind} />{text}</span>
      ))}
    </div>
  );
}

export function ErrorNote({ error, children }) {
  if (!error && !children) return null;
  return <p className="note bad" role="alert">{children || error.message}</p>;
}

export function Loading({ what = 'Loading' }) {
  return <p className="empty" role="status">{what}…</p>;
}

export function Toast({ message, onDone }) {
  useEffect(() => { if (!message) return undefined; const t = setTimeout(onDone, 3200); return () => clearTimeout(t); }, [message, onDone]);
  if (!message) return null;
  return <div className="toast" role="status">{message}</div>;
}

export function useToast() {
  const [message, setMessage] = useState(null);
  return { message, show: setMessage, clear: () => setMessage(null) };
}

export function Tabs({ tabs, value, onChange, label }) {
  return (
    <div className="qhead" role="tablist" aria-label={label}>
      {tabs.map(([key, text]) => (
        <button key={key} type="button" role="tab" className="qtab" aria-selected={value === key} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  );
}

export function Segmented({ options, value, onChange, danger }) {
  return (
    <div className={'seg' + (danger ? ' danger' : '')}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>
      ))}
    </div>
  );
}
