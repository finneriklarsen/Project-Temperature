import type { Scoring } from '../lib/bank';
import type { Rag } from '../lib/types';

/** One card per area: average answered score (1 to 5) on a red-to-green gauge. */
export interface AreaScore { ar: string; name: string; score: number | null; answered: number; total: number }

const INFO: Record<string, { color: string; text: string; icon: JSX.Element }> = {
  'Business Solutions': {
    color: '#E0A100', text: 'How clearly the processes, requirements, solution architecture, reporting and controls are defined and owned.',
    icon: <><rect x="3" y="7" width="18" height="13" rx="2.5" /><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 12.5h18" /></>,
  },
  Technology: {
    color: '#3B82F6', text: 'How ready the technology is: configuration and development, data, infrastructure and testing.',
    icon: <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>,
  },
  Implementation: {
    color: '#DB2777', text: 'How prepared the people and the organization are: change, training, business readiness and service introduction.',
    icon: <><circle cx="9" cy="8" r="3.2" /><circle cx="16.5" cy="9" r="2.6" /><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5M14.5 14.3c.6-.2 1.3-.3 2-.3 2 0 3.6 1.4 4.2 3.8" /></>,
  },
  'Project Management': {
    color: '#65A30D', text: 'How well the project is planned, governed and controlled, from plan and budget to risks and benefits.',
    icon: <><path d="M6 21V4" /><path d="M6 4h11l-2.2 4L17 12H6" /></>,
  },
};

const rag = (v: number, s: Scoring): Rag => (v >= s.greenMin ? 'G' : v <= s.redMax ? 'R' : 'A');
const RAG_WORD: Record<Rag, string> = { G: 'Green', A: 'Amber', R: 'Red' };

export function Gauge({ value }: { value: number | null }) {
  // Semicircle from 1 (left, red) to 5 (right, green). Needle points at the score.
  const t = value == null ? null : (Math.min(5, Math.max(1, value)) - 1) / 4;
  const ang = t == null ? 0 : Math.PI * (1 - t);
  // A short pointer inside the arc, like the reference, so it never covers the score below it.
  const cx = 60, cy = 58, r = 44, p0 = 22, p1 = 35;
  const at = (rad: number, off = 0) => [cx + rad * Math.cos(ang + off), cy - rad * Math.sin(ang + off)];
  const tip = at(p1), a = at(p0, 0.17), b = at(p0, -0.17);
  return (
    <svg viewBox="0 0 120 66" className="ag-gauge" aria-hidden>
      <defs>
        <linearGradient id="ag-grad" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#D93025" /><stop offset=".3" stopColor="#F28C28" /><stop offset=".5" stopColor="#F5D547" />
          <stop offset=".72" stopColor="#B5D33D" /><stop offset="1" stopColor="#2E9E4F" />
        </linearGradient>
      </defs>
      <path d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}`} fill="none" stroke={value == null ? 'var(--soft)' : 'url(#ag-grad)'} strokeWidth="14" />
      {t != null && <path className="ag-needle" d={`M${tip[0]} ${tip[1]}L${a[0]} ${a[1]}L${b[0]} ${b[1]}Z`} />}
    </svg>
  );
}

export function AreaGauges({ areas, scoring, focus = '', onView, compact }: { areas: AreaScore[]; scoring: Scoring; focus?: string; onView?: (ar: string) => void; compact?: boolean }) {
  return (
    <div className={'ag' + (compact ? ' compact' : '')}>
      {areas.map(a => {
        const info = INFO[a.ar], st = a.score == null ? null : rag(a.score, scoring);
        return (
          <article key={a.ar} className={'ag-card' + (focus === a.ar ? ' on' : '') + (focus && focus !== a.ar ? ' dim' : '')}>
            <div className="ag-dial">
              <Gauge value={a.score} />
              <b className="ag-score">{a.score == null ? '–' : a.score.toFixed(1)}</b>
            </div>
            {st && <span className={'ag-rag ' + st}><i className={'dot ' + st} />{RAG_WORD[st]}</span>}
            {info && <svg className="ag-icon" viewBox="0 0 24 24" width="30" height="30" fill="none" stroke={info.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{info.icon}</svg>}
            <h4>{a.name}</h4>
            {info && <p>{info.text}</p>}
            {!compact && <small className="ag-n">{a.answered ? `${a.answered} of ${a.total} questions answered` : 'No questions answered yet'}</small>}
            {onView && <button className="ag-view" onClick={() => onView(a.ar)} aria-pressed={focus === a.ar}>
              {focus === a.ar ? 'Show all areas' : 'View'}
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="9" /><path d="M10 8l4 4-4 4" /></svg>
            </button>}
          </article>
        );
      })}
    </div>
  );
}
