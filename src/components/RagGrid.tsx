import { useLayoutEffect, useRef, useState } from 'react';
import layout from '../data/ragLayout.json';
import { PHASES, status, statusText, type Bank, type Scoring } from '../lib/bank';
import type { Deliverable, Score } from '../lib/types';

export interface RagCell { label: string; g: Deliverable | null }
export interface RagArea { ar: string; label: string[]; rows: number; cols: RagCell[][] }

/** The workbook's "RAG Status" tab layout, linked to the live question bank.
 *  Deliverables an admin adds later are appended under their phase. */
export function ragAreas(bank: Bank): RagArea[] {
  return layout.areas.map(a => {
    const cols = PHASES.map(ph => {
      const cells: RagCell[] = ((a.cols as Record<string, { label: string; d: string }[]>)[ph] || [])
        .map(c => ({ label: c.label, g: bank.groups.find(g => g.ph === ph && g.ar === a.ar && g.d === c.d) || null }));
      const used = new Set(cells.map(c => c.g?.k));
      bank.groups.filter(g => g.ph === ph && g.ar === a.ar && !used.has(g.k)).forEach(g => cells.push({ label: g.d, g }));
      return cells;
    });
    return { ar: a.ar, label: a.label, rows: Math.max(a.rows, ...cols.map(c => c.length)), cols };
  });
}
export const RAG_HEADERS: string[] = layout.headers;

/** Always shows every area, phase and deliverable, laid out like the workbook's RAG Status tab. */
export function RagGrid({ bank, answers, scoring, inScope }: { bank: Bank; answers: Record<string, Score>; scoring: Scoring; inScope: Set<string> }) {
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(() => innerWidth >= 700);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => { const cs = getComputedStyle(o), w = o.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); setScale(fit ? Math.min(1, w / i.offsetWidth) : 1); };
    measure();
    const ro = new ResizeObserver(measure); ro.observe(o);
    return () => ro.disconnect();
  }, [fit]);
  const areas = ragAreas(bank);
  return (
    <>
      <div className="rag-tools">
        <span className="mut small">{fit ? 'Fitted to the screen.' : 'Scroll sideways to see every phase.'}</span>
        <button className="link" onClick={() => setFit(!fit)}>{fit ? 'Actual size' : 'Fit to screen'}</button>
      </div>
      <div ref={outer} className={'ragx-outer' + (fit ? '' : ' scroll')} style={fit && inner.current ? { height: inner.current.offsetHeight * scale } : undefined}>
        <div ref={inner} className="ragx" style={fit ? { transform: `scale(${scale})` } : undefined}>
          <div className="ragx-head">
            <span />
            {RAG_HEADERS.map(h => <b key={h}>{h}</b>)}
          </div>
          {areas.map(a => (
            <div key={a.ar} className="ragx-area" style={{ gridTemplateRows: `repeat(${a.rows}, 52px)` }}>
              <div className="ragx-label" style={{ gridRow: `1 / span ${a.rows}` }}><span>{a.label.map((l, i) => <span key={i}>{l}</span>)}</span></div>
              {a.cols.map((cells, ci) => cells.map((c, ri) => {
                const st = c.g ? status(c.g, answers, scoring) : null, out = !c.g || !inScope.has(c.g.k);
                return (
                  <div key={`${ci}-${ri}`} className={'ragx-box' + (st ? ' ' + st : '') + (out && !st ? ' out' : '') + (ri ? '' : ' first')}
                    style={{ gridColumn: ci + 2, gridRow: ri + 1 }} title={c.g ? statusText(c.g, answers, scoring) : 'Not in the question bank'}>
                    {c.label}
                  </div>
                );
              }))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function Legend({ xl }: { xl?: boolean }) {
  return (
    <div className={'legend' + (xl ? ' xl' : '')}>
      <span><i className="dot R" />Red (1)</span><span><i className="dot A" />Amber (3)</span>
      <span><i className="dot G" />Green (5)</span><span><i className="dot none" />Not scored</span>
    </div>
  );
}
