import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../lib/store';

/** Brand mark: seven temperature bars. `tile` puts it on the brand's slate background (used on light screens). */
const BARS: [string, boolean][] = [['#398886', true], ['#A3DCE9', false], ['#50AA32', true], ['#50AA32', false], ['#50AA32', true], ['#91B338', false], ['#F66660', true]];
export function Logo({ size = 28, tile = true, onClick }: { size?: number; tile?: boolean; onClick?: () => void }) {
  const bars = BARS.map(([c, tall], i) => <rect key={i} x={(tile ? 5 : 0) + i * 3.4} y={tall ? (tile ? 9 : 0) : (tile ? 16.5 : 7.5)} width="1.9" height={tall ? 14 : 6.5} rx=".5" fill={c} />);
  return tile ? (
    <svg width={size} height={size} viewBox="0 0 32 32" onClick={onClick} className="logo" aria-hidden>
      <rect width="32" height="32" rx="8" fill="#3D5A6B" />{bars}
    </svg>
  ) : (
    <svg height={size} width={size * 22.3 / 14} viewBox="0 0 22.3 14" onClick={onClick} className="logo" aria-hidden>{bars}</svg>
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
  // Rendered on the body: the page's entry animation would otherwise pin the sheet to the page instead of the screen.
  return createPortal(
    <div className={'sheet-bg' + (open ? ' in' : '')} onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
        <div className="grab" />
        <h3>{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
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

export const fmtDate = (s: string) => new Date(s).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
