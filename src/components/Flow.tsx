import { useMemo, useState } from 'react';
import type { Fit } from '../data/flows/fit';

export type FlowShape = { x: number; y: number; w: number; h: number; prst: string; text: string[]; sz?: number; nowrap?: boolean; kind: 'head' | 'lane' | 'box' };
export type FlowLine = { x: number; y: number; w: number; h: number; rot?: number; fh?: boolean; fv?: boolean; prst: string; adj?: Record<string, number>; kind: 'sep' | 'flow' | 'dash'; tail?: boolean };
export type FlowData = { shapes: FlowShape[]; lines: FlowLine[] };

/** Connector path in slide units, following the PowerPoint preset geometry, flips and rotation. */
function linePoints(l: FlowLine): [number, number][] {
  const { w, h } = l;
  const a1 = (l.adj?.adj1 ?? 50000) / 100000, a2 = (l.adj?.adj2 ?? 50000) / 100000;
  let pts: [number, number][] =
    l.prst === 'bentConnector2' ? [[0, 0], [w, 0], [w, h]]
    : l.prst === 'bentConnector3' ? [[0, 0], [w * a1, 0], [w * a1, h], [w, h]]
    : l.prst === 'bentConnector4' ? [[0, 0], [w * a1, 0], [w * a1, h * a2], [w, h * a2], [w, h]]
    : [[0, 0], [w, h]];
  pts = pts.map(([x, y]) => [l.fh ? w - x : x, l.fv ? h - y : y]);
  const cx = w / 2, cy = h / 2, r = ((l.rot || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return pts.map(([x, y]) => [l.x + cx + (x - cx) * c - (y - cy) * s, l.y + cy + (x - cx) * s + (y - cy) * c]);
}

/** Shrink the font (down to 65%) until the text is estimated to fit the box, for names longer than the slide's. */
function fitFont(s: FlowShape, base: number) {
  if (s.kind !== 'box' || s.nowrap) return base;
  for (let f = base; f >= base * 0.65; f -= base * 0.05) {
    const per = Math.max(1, (s.w - 5) / (f * 0.5));
    const need = s.text.reduce((n, t) => n + Math.ceil(t.length / per), 0);
    if (need * f * 1.12 <= s.h + f * 0.3) return f;
  }
  return base * 0.65;
}
const PT = 1.27 * 0.95; // one point in slide units (EMU / 10000), a touch smaller because Comic Neue runs wider than the slide font

const FIT_TEXT = { G: 'Named as in the question bank', A: 'Related to a bank deliverable, named differently', R: 'Not in the question bank' };

const norm = (t: string) => t.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

type Props = {
  data: FlowData; title: string; check?: Record<string, Fit>; missing?: string[];
  /** Handover: outputs the next phase takes in (null: no next flowchart yet), inputs that come from the previous phase (null: first phase). */
  carried?: string[] | null; sourced?: string[] | null; prevName?: string; nextName?: string;
};

export function Flow({ data, title, check, missing, carried, sourced, prevName, nextName }: Props) {
  const [mode, setMode] = useState<'bank' | 'handover' | null>(check ? 'bank' : null);
  const showCheck = mode === 'bank';
  const hand = mode === 'handover';
  const outX = useMemo(() => Math.max(...data.shapes.filter(s => s.kind === 'head').map(s => s.x)) - 5, [data]);
  const carriedSet = useMemo(() => carried && new Set(carried.map(norm)), [carried]);
  const sourcedSet = useMemo(() => sourced && new Set(sourced.map(norm)), [sourced]);
  const outLines = useMemo(() => [...new Set(data.shapes.filter(s => s.kind === 'box' && s.x >= outX).flatMap(s => s.text.map(t => t.replace(/^• /, ''))))], [data, outX]);
  const inLines = useMemo(() => [...new Set(data.shapes.filter(s => s.kind === 'box' && s.x < outX).flatMap(s => s.text.map(t => t.replace(/^• /, ''))))], [data, outX]);
  /** Handover mark for one line of a box: 'ok' carried/sourced, 'no' not, undefined when there is nothing to compare with. */
  const handMark = (s: FlowShape, t: string) => {
    if (!hand || s.kind !== 'box') return undefined;
    const set = s.x >= outX ? carriedSet : sourcedSet;
    return set ? (set.has(norm(t.replace(/^• /, ''))) ? 'ok' : 'no') : undefined;
  };
  const [zoom, setZoom] = useState<number | 'fit'>(1.5); // pixels per slide unit, or fit to width
  const box = useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of data.shapes) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x + s.w); y1 = Math.max(y1, s.y + s.h); }
    for (const l of data.lines) for (const [x, y] of linePoints(l)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const p = 6;
    return { x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p };
  }, [data]);

  return (
    <div className="flow">
      <div className="flow-bar">
        <span className="mut small">Scroll or drag to move around. Use the buttons to zoom.</span>
        <div className="row">
          {check && <button className={'tag' + (showCheck ? ' on' : '')} aria-pressed={showCheck} onClick={() => setMode(m => (m === 'bank' ? null : 'bank'))}>Bank check</button>}
          {(carried !== undefined || sourced !== undefined) && <button className={'tag' + (hand ? ' on' : '')} aria-pressed={hand} onClick={() => setMode(m => (m === 'handover' ? null : 'handover'))}>Handover check</button>}
          <button className="tag" aria-label="Zoom out" onClick={() => setZoom(z => Math.max(0.75, (z === 'fit' ? 1.25 : z) - 0.25))}>−</button>
          <button className={'tag' + (zoom === 'fit' ? ' on' : '')} onClick={() => setZoom('fit')}>Fit</button>
          <button className="tag" aria-label="Zoom in" onClick={() => setZoom(z => Math.min(3, (z === 'fit' ? 1 : z) + 0.25))}>+</button>
        </div>
      </div>
      <div className="flow-scroll">
        <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} style={zoom === 'fit' ? { width: '100%' } : { width: zoom * box.w, maxWidth: 'none' }} role="img" aria-label={title}>
          <defs>
            <marker id="fa" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" className="fa" /></marker>
            <marker id="fd" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" className="fd" /></marker>
          </defs>
          {data.lines.filter(l => l.kind === 'sep').map((l, i) => <line key={'s' + i} className="f-sep" x1={l.x} y1={l.y} x2={l.x + l.w} y2={l.y + l.h} />)}
          {data.shapes.map((s, i) => {
            const fs = fitFont(s, (s.sz || 5.44) * PT);
            const fit = showCheck && s.kind === 'box' ? check?.[s.text[0]] : undefined;
            const marks = s.text.map(t => handMark(s, t));
            const boxMark = s.x >= outX && marks.length && marks.every(m => m) ? (marks.every(m => m === 'ok') ? 'G' : marks.every(m => m === 'no') ? 'R' : 'A') : undefined;
            const cls = 'f-' + s.kind + (fit ? ' fit-' + fit.s : boxMark ? ' fit-' + boxMark : '');
            const shape = s.prst === 'homePlate'
              ? <path className={cls} d={`M${s.x} ${s.y}H${s.x + s.w - s.h / 2}L${s.x + s.w} ${s.y + s.h / 2}L${s.x + s.w - s.h / 2} ${s.y + s.h}H${s.x}z`} />
              : <rect className={cls} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.kind === 'box' ? 1.5 : 1} />;
            return (
              <g key={i}>
                {fit && <title>{FIT_TEXT[fit.s] + (fit.bank && fit.s === 'A' ? `: "${fit.bank}"` : '')}</title>}
                {shape}
                <foreignObject x={s.x} y={s.y} width={s.w} height={s.h}>
                  <div className={'f-t f-t-' + s.kind} style={{ fontSize: fs, paddingInline: s.kind === 'head' ? 0 : 2.5, whiteSpace: s.nowrap ? 'nowrap' : undefined }}>
                    {s.text.map((t, j) => <p key={j} className={(t.startsWith('• ') ? 'bu' : '') + (marks[j] ? ' h-' + marks[j] : '')}>{t.replace(/^• /, '')}</p>)}
                  </div>
                </foreignObject>
              </g>
            );
          })}
          {data.lines.filter(l => l.kind !== 'sep').map((l, i) => (
            <polyline key={'l' + i} className={l.kind === 'dash' ? 'f-dash' : 'f-flow'} points={linePoints(l).map(p => p.join(',')).join(' ')}
              markerEnd={l.tail ? `url(#${l.kind === 'dash' ? 'fd' : 'fa'})` : undefined} />
          ))}
        </svg>
      </div>
      {hand && (
        <div className="flow-check">
          <div className="flow-legend">
            <span><i className="sw fit-G" />Output picked up by {nextName || 'the next phase'}</span>
            <span><i className="sw fit-R" />Output not picked up</span>
            <span><b className="h-key ok">✓</b>Input that {prevName || 'the previous phase'} produces</span>
            <span><b className="h-key no">✗</b>Input with no matching output</span>
          </div>
          {carried === null && <p className="mut small" style={{ marginTop: 8 }}>{nextName || 'The next phase'} has no flowchart yet, so outputs are not checked.</p>}
          {sourced === null && <p className="mut small" style={{ marginTop: 8 }}>This is the first phase, so inputs are not checked.</p>}
          {carriedSet && <details open>
            <summary>Outputs not picked up by {nextName} ({outLines.filter(t => !carriedSet.has(norm(t))).length})</summary>
            <ul>{outLines.filter(t => !carriedSet.has(norm(t))).map(t => <li key={t}>{t}</li>)}</ul>
          </details>}
          {sourcedSet && <details open>
            <summary>Inputs with no matching output in {prevName} ({inLines.filter(t => !sourcedSet.has(norm(t))).length})</summary>
            <ul>{inLines.filter(t => !sourcedSet.has(norm(t))).map(t => <li key={t}>{t}</li>)}</ul>
          </details>}
        </div>
      )}
      {check && showCheck && (
        <div className="flow-check">
          <div className="flow-legend">
            {(['G', 'A', 'R'] as const).map(k => <span key={k}><i className={'sw fit-' + k} />{FIT_TEXT[k]} ({Object.values(check).filter(f => f.s === k).length})</span>)}
          </div>
          <details>
            <summary>Related outputs</summary>
            <ul>{Object.entries(check).filter(([, f]) => f.s === 'A').map(([t, f]) => <li key={t}>{t} <span className="mut">→ bank: {f.bank}</span></li>)}</ul>
          </details>
          {!!missing?.length && <details>
            <summary>Bank deliverables for this phase not named in its flowcharts ({missing.length})</summary>
            <ul>{missing.map(m => <li key={m}>{m}</li>)}</ul>
          </details>}
        </div>
      )}
    </div>
  );
}
