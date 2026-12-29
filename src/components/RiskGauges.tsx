import { scoreLevel } from '../lib/riskSummary';
import { Gauge } from './AreaGauges';

/** Icon and color per risk theme; the themes are fixed in supabase/functions/risk-profile. */
const THEME: Record<string, [string, JSX.Element]> = {
  Engagement: ['#DB2777', <path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" />],
  'Understanding of the project': ['#E0A100', <path d="M9 18h6M10 21h4M8.5 14.5a6 6 0 1 1 7 0c-.6.5-1 1.2-1 2h-5c0-.8-.4-1.5-1-2z" />],
  'Concerns and barriers': ['#EA580C', <path d="M12 4L2.5 20h19zM12 10v4.5M12 17.3v.2" />],
  'Capacity and competing work': ['#3B82F6', <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>],
  Communication: ['#8B5CF6', <path d="M4 5h16v11H10l-5 4v-4H4zM8 9.5h8M8 12.5h5" />],
  'Readiness for change': ['#65A30D', <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />],
  'People and roles': ['#DB2777', <><circle cx="9" cy="8" r="3.2" /><circle cx="16.5" cy="9" r="2.6" /><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5M14.5 14.3c.6-.2 1.3-.3 2-.3 2 0 3.6 1.4 4.2 3.8" /></>],
  'Skills and behavior': ['#E0A100', <path d="M2.5 9.5L12 5l9.5 4.5L12 14zM6.5 11.5V16c1.5 1.5 3.4 2.2 5.5 2.2s4-.7 5.5-2.2v-4.5" />],
  Process: ['#EA580C', <><rect x="3" y="4" width="7" height="6" rx="1.5" /><rect x="14" y="14" width="7" height="6" rx="1.5" /><path d="M10 7h7.5v7M15 11.5l2.5 2.5 2.5-2.5" /></>],
  Technology: ['#3B82F6', <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>],
  // Business Readiness Survey: its section titles
  'Purpose and benefits': ['#E0A100', <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>],
  'Leadership and communication': ['#8B5CF6', <path d="M4 5h16v11H10l-5 4v-4H4zM8 9.5h8M8 12.5h5" />],
  'Change impact and roles': ['#DB2777', <><circle cx="9" cy="8" r="3.2" /><circle cx="16.5" cy="9" r="2.6" /><path d="M3.5 19c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5M14.5 14.3c.6-.2 1.3-.3 2-.3 2 0 3.6 1.4 4.2 3.8" /></>],
  'Processes and procedures': ['#EA580C', <><rect x="3" y="4" width="7" height="6" rx="1.5" /><rect x="14" y="14" width="7" height="6" rx="1.5" /><path d="M10 7h7.5v7M15 11.5l2.5 2.5 2.5-2.5" /></>],
  'Training and skills': ['#E0A100', <path d="M2.5 9.5L12 5l9.5 4.5L12 14zM6.5 11.5V16c1.5 1.5 3.4 2.2 5.5 2.2s4-.7 5.5-2.2v-4.5" />],
  'Systems, access, data and reports': ['#3B82F6', <><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>],
  'Testing by the business': ['#65A30D', <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4V2.8h6V4M8.8 13l2.3 2.3 4.2-4.6" /></>],
  'Go-live and business continuity': ['#DB2777', <><path d="M6 21V4" /><path d="M6 4h11l-2.2 4L17 12H6" /></>],
  'Support after go-live': ['#0F766E', <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.6" /><path d="M5.7 5.7l3.7 3.7M14.6 14.6l3.7 3.7M18.3 5.7l-3.7 3.7M9.4 14.6l-3.7 3.7" /></>],
  'Policy and compliance': ['#8B5CF6', <path d="M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.5-1.5-7.5-5-7.5-9.5V6zM8.8 12l2.3 2.3 4.2-4.3" />],
};
export const RAG = { High: 'R', Medium: 'A', Low: 'G' } as const;

export function ThemeIcon({ theme }: { theme: string }) {
  const info = THEME[theme];
  return info ? <svg className="ag-icon" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke={info[0]} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{info[1]}</svg> : null;
}

/** One gauge per risk theme, in the questionnaire's style. `numbers` shows the average; a single group has only a level. */
export function RiskGauges({ items, numbers }: { items: { theme: string; score: number; note: string }[]; numbers?: boolean }) {
  return (
    <div className="ag rp-gauges">
      {items.map(({ theme, score, note }) => {
        const level = scoreLevel(score);
        return (
          <article key={theme} className="ag-card">
            <div className="ag-dial"><Gauge value={score} />{numbers && <b className="ag-score">{score.toFixed(1)}</b>}</div>
            <span className="ag-rag"><i className={'dot ' + RAG[level]} />{level} risk</span>
            <ThemeIcon theme={theme} />
            <h4>{theme}</h4>
            <small className="ag-n">{note}</small>
          </article>
        );
      })}
    </div>
  );
}
