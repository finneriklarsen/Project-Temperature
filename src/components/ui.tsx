import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../lib/store';

export function Logo({ size = 28, onClick }: { size?: number; onClick?: () => void }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" onClick={onClick} className="logo" aria-hidden>
      <circle cx="16" cy="16" r="15" fill="var(--y)" />
      <path d="M16 16 L16 4 A12 12 0 0 1 28 16 Z" fill="#1a1a1a" opacity=".92" />
      <circle cx="16" cy="16" r="5" fill="#1a1a1a" />
    </svg>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return <div className="toasts" aria-live="polite">{toasts.map(t => <div key={t.id} className={'toast ' + (t.tone || '')}>{t.text}</div>)}</div>;
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const [show, setShow] = useState(open);
  useEffect(() => { if (open) setShow(true); else { const t = setTimeout(() => setShow(false), 260); return () => clearTimeout(t); } }, [open]);
  if (!show) return null;
  return (
    <div className={'sheet-bg' + (open ? ' in' : '')} onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="grab" />
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

export function Ring({ pct, size = 44 }: { pct: number; size?: number }) {
  const r = size / 2 - 4, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="ring" aria-label={`${pct}% complete`}>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth="4" fill="none" />
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--y)" strokeWidth="4" fill="none" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="600" fill="currentColor">{pct}</text>
    </svg>
  );
}

export function RagBar({ c }: { c: { R: number; A: number; G: number; N: number } }) {
  const t = c.R + c.A + c.G + c.N || 1;
  return (
    <div className="ragbar" aria-label={`${c.R} red, ${c.A} amber, ${c.G} green, ${c.N} not scored`}>
      {(['R', 'A', 'G', 'N'] as const).map(k => <i key={k} className={k} style={{ width: `${(c[k] / t) * 100}%` }} />)}
    </div>
  );
}

export const fmtDate = (s: string) => new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
