import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import layout from '../data/ragLayout.json';
import { PHASES, areaLabel, status, statusText, type Bank, type Scoring } from '../lib/bank';
import type { Deliverable, Score } from '../lib/types';
import { AreaGauges, type AreaScore } from './AreaGauges';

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
/** Order of the overall-status gauges. */
const AREA_ORDER = ['Business Solutions', 'Technical Delivery', 'Implementation', 'Project Management'];

/** Always shows every area, phase and deliverable, in the same arrangement as the workbook's RAG Status tab. */
export function RagGrid({ bank, answers, scoring, inScope, onPick }: {
  bank: Bank; answers: Record<string, Score>; scoring: Scoring; inScope: Set<string>; onPick?: (g: Deliverable, label: string) => void;
}) {
  const [only, setOnly] = useState<'' | 'G' | 'A' | 'R' | 'N'>('');
  const outer = useRef<HTMLDivElement>(null), inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(true);
  const [scale, setScale] = useState(1);
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 699px)').matches);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const m = matchMedia('(max-width: 699px)'), f = () => setPhone(m.matches);
    m.addEventListener('change', f); return () => m.removeEventListener('change', f);
  }, []);
  const compact = phone && !full;
  useLayoutEffect(() => {
    const o = outer.current, i = inner.current;
    if (!o || !i) return;
    const measure = () => setScale(fit ? Math.min(1, o.clientWidth / i.offsetWidth) : 1);
    measure();
    const ro = new ResizeObserver(measure); ro.observe(o);
    return () => ro.disconnect();
  }, [fit, compact]);
  const areas = ragAreas(bank);
  const all = areas.flatMap(a => a.cols.flat()).filter(c => c.g);
  const count = { G: 0, A: 0, R: 0, N: 0 };
  all.forEach(c => { count[status(c.g!, answers, scoring) || 'N']++; });
  // Overall status per area: the average of every answered question in this questionnaire's scope.
  const [focus, setFocus] = useState('');
  const scores: AreaScore[] = [...areas].sort((a, b) => AREA_ORDER.indexOf(a.ar) - AREA_ORDER.indexOf(b.ar)).map(a => {
    const qs = a.cols.flat().filter(c => c.g && inScope.has(c.g.k)).flatMap(c => c.g!.qs);
    const v = qs.map(i => answers[i]).filter(Boolean) as number[];
    return { ar: a.ar, name: areaLabel(a.ar), score: v.length ? v.reduce((x, y) => x + y, 0) / v.length : null, answered: v.length, total: qs.length };
  });
  const shown = focus ? areas.filter(a => a.ar === focus) : areas;
  const view = (ar: string) => {
    setFocus(f => (f === ar ? '' : ar));
    requestAnimationFrame(() => outer.current?.closest('.rg-wrap')?.querySelector('.rag-tools')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  return (
    <div className="rg-wrap">
      <AreaGauges areas={scores} scoring={scoring} focus={focus} onView={view} />
      <div className="rg-chips" role="group" aria-label="Filter deliverables by status">
        {([['G', 'Green'], ['A', 'Amber'], ['R', 'Red'], ['N', 'Unscored']] as const).map(([k, l]) => (
          <button key={k} className={'tag sm rg-chip' + (only === k ? ' on' : '')} aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)}
            title={only === k ? 'Show all' : `Show only ${l.toLowerCase()}`}><i className={'dot ' + (k === 'N' ? 'none' : k)} />{count[k]} {l.toLowerCase()}</button>
        ))}
      </div>
      {compact ? <>
        <div className="rag-tools"><span className="mut small">Showing scored deliverables only.</span><button className="link" onClick={() => setFull(true)}>Show full grid</button></div>
        <RagList areas={shown} answers={answers} scoring={scoring} only={only} onPick={onPick} />
      </> : <>
      <div className="rag-tools">
        {phone ? <button className="link" onClick={() => setFull(false)}>Scored only</button>
          : <span className="mut small">{fit ? 'Fitted to the screen.' : 'Scroll sideways to see every phase.'}</span>}
        <button className="link" onClick={() => setFit(!fit)}>{fit ? 'Actual size' : 'Fit to screen'}</button>
      </div>
      <div ref={outer} className={'rg-outer' + (fit ? '' : ' scroll')} style={fit && inner.current ? { height: inner.current.offsetHeight * scale } : undefined}>
        <div ref={inner} className="rg" style={fit ? { transform: `scale(${scale})` } : undefined}>
          <div className="rg-row rg-head">
            <span />
            {RAG_HEADERS.map(h => { const [l, ...n] = h.split('. '); return <div key={h}><em>{l}</em>{n.join('. ')}</div>; })}
          </div>
          {areas.map((a, ai) => (focus && focus !== a.ar) ? null : (
            <div key={a.ar} className="rg-row rg-area">
              <div className="rg-label">
                <b><em>{ai + 1}</em>{a.label[0].replace(/^\d+\.\s*/, '')}</b>
                {a.label.slice(1).map(l => <small key={l}>{l.replace(/^([ivx]+)\.\s*/, '$1. ')}</small>)}
              </div>
              {a.cols.map((cells, ci) => (
                <div key={ci} className="rg-col">
                  {cells.map((c, ri) => {
                    const st = c.g ? status(c.g, answers, scoring) : null, out = !c.g || !inScope.has(c.g.k);
                    return (
                      <div key={ri} role={c.g ? 'button' : undefined} tabIndex={c.g ? 0 : undefined}
                        onClick={() => c.g && onPick?.(c.g, c.label)} onKeyDown={e => { if (c.g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick?.(c.g, c.label); } }}
                        className={'rg-tile ' + (st || (out ? 'out' : 'N')) + (only && (st || 'N') !== only ? ' faded' : '')} style={{ animationDelay: `${ci * 35 + ri * 20}ms` }}
                        title={`${c.label.replace(/\s+/g, ' ')}: ${c.g ? statusText(c.g, answers, scoring) : 'not in the question bank'}${out ? ' · outside this questionnaire' : ''}`}>
                        <i className={'dot ' + (st || 'none')} /><span>{c.label.replace(/\s+/g, ' ')}</span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      </>}
    </div>
  );
}

/** Phone view: only deliverables with a score, grouped by phase, then area. */
function RagList({ areas, answers, scoring, only, onPick }: { areas: RagArea[]; answers: Record<string, Score>; scoring: Scoring; only: string; onPick?: (g: Deliverable, label: string) => void }) {
  const order: Record<string, number> = { R: 0, A: 1, G: 2 };
  const phases = RAG_HEADERS.map((h, pi) => {
    const [l, ...n] = h.split('. ');
    const groups = areas.map((a, ai) => ({
      a, ai,
      tiles: a.cols[pi].map(c => ({ c, st: c.g ? status(c.g, answers, scoring) : null }))
        .filter(t => t.st && (!only || only === t.st)).sort((x, y) => order[x.st!] - order[y.st!]),
    })).filter(g => g.tiles.length);
    return { l, name: n.join('. '), groups };
  }).filter(p => p.groups.length);
  if (!phases.length) return <p className="empty">{only === 'N' ? 'Unscored deliverables are hidden on phones. Tap Show full grid to see them.' : only ? 'No deliverables with this status.' : 'Nothing scored yet. Answer some questions and the RAG status fills in here.'}</p>;
  return (
    <div className="rl">
      {phases.map(p => {
        const tiles = p.groups.flatMap(g => g.tiles), c = { R: 0, A: 0, G: 0 } as Record<string, number>;
        tiles.forEach(t => c[t.st!]++);
        return (
          <section key={p.l} className="rl-phase card">
            <header><em>{p.l}</em><b>{p.name}</b><span>{(['R', 'A', 'G'] as const).filter(k => c[k]).map(k => <i key={k} className={'rl-n ' + k}>{c[k]}</i>)}</span></header>
            {p.groups.map(g => (
              <div key={g.a.ar} className="rl-area">
                <h5>{areaLabel(g.a.ar)}</h5>
                {g.tiles.map(({ c: cell, st }, i) => (
                  <div key={i} role="button" tabIndex={0} className={'rg-tile ' + st} title={cell.g ? statusText(cell.g, answers, scoring) : ''}
                    onClick={() => cell.g && onPick?.(cell.g, cell.label)} onKeyDown={e => { if (cell.g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onPick?.(cell.g, cell.label); } }}>
                    <i className={'dot ' + st} /><span>{cell.label.replace(/\s+/g, ' ')}</span>
                  </div>
                ))}
              </div>
            ))}
          </section>
        );
      })}
    </div>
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
