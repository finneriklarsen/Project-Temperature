import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Fit } from '../data/flows/fit';
import { followEnds, growBoxes, tidyLines, type Pt } from './flowLayout';

export type FlowShape = { x: number; y: number; w: number; h: number; prst: string; text: string[]; sz?: number; nowrap?: boolean; kind: 'head' | 'lane' | 'box' };
export type FlowLine = { x: number; y: number; w: number; h: number; rot?: number; fh?: boolean; fv?: boolean; prst: string; adj?: Record<string, number>; kind: 'sep' | 'flow' | 'dash'; tail?: boolean };
export type FlowData = { shapes: FlowShape[]; lines: FlowLine[] };

/** Swimlane separators are drawn level, at the middle of the slide line (a few are slightly slanted there). */
const sepY = (l: FlowLine) => l.y + l.h / 2;

/** Team boxes in the slide do not always sit inside their swimlane. Fit each one between the dashed lines around it;
 *  lanes that share one band are stacked in it. */
function placeLanes(data: FlowData): FlowShape[] {
  const seps = data.lines.filter(l => l.kind === 'sep').map(sepY).sort((a, b) => a - b);
  const heads = data.shapes.filter(s => s.kind === 'head');
  const top = heads.length ? Math.max(...heads.map(s => s.y + s.h)) + 2 : 0;
  const bottom = Math.max(...data.shapes.map(s => s.y + s.h), ...seps) + 2;
  const edges = [top, ...seps.filter(y => y > top + 1 && y < bottom - 1), bottom];
  const lanes = data.shapes.map((s, i) => ({ s, i })).filter(o => o.s.kind === 'lane');
  const out = data.shapes.slice();
  for (let b = 0; b < edges.length - 1; b++) {
    const y0 = edges[b], y1 = edges[b + 1];
    const inBand = lanes.filter(({ s }) => { const c = s.y + s.h / 2; return c >= y0 && c < y1; }).sort((a, b2) => a.s.y - b2.s.y);
    if (!inBand.length) continue;
    const pad = 1.5, gap = 1.2, h = (y1 - y0 - 2 * pad - gap * (inBand.length - 1)) / inBand.length;
    inBand.forEach(({ s, i }, k) => { out[i] = { ...s, y: y0 + pad + k * (h + gap), h }; });
  }
  return out;
}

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
  const base = useMemo(() => placeLanes(data), [data]);
  // Boxes whose text had to shrink a lot on the first pass grow into free space; lines that then (or already) run
  // through a box are rerouted around the boxes.
  const [needFor, setNeedFor] = useState<{ d: FlowData; n: Record<number, number> } | null>(null);
  const need = needFor?.d === data ? needFor.n : null;
  const shapes = useMemo(() => need ? growBoxes(base, need, data.lines.filter(l => l.kind === 'sep').map(sepY).sort((a, b) => a - b)) : base, [base, need, data]);
  const flows = useMemo(() => {
    const ls = data.lines.filter(l => l.kind !== 'sep');
    const pts: Pt[][] = ls.map(l => linePoints(l) as Pt[]);
    const moved = followEnds(pts, base, shapes);
    return tidyLines(pts, moved, shapes).map((r, i) => ({ ...r, l: ls[i] }));
  }, [data, base, shapes]);
  // Shrink each box's text until it fits inside the box, measured in the browser.
  const svgRef = useRef<SVGSVGElement>(null);
  const [fonts, setFonts] = useState<Record<number, number>>({});
  useLayoutEffect(() => {
    const root = svgRef.current; if (!root) return;
    const next: Record<number, number> = {};
    root.querySelectorAll<HTMLDivElement>('.f-t').forEach(el => {
      const i = Number(el.dataset.i), inner = el.firstElementChild as HTMLDivElement | null;
      if (!inner) return;
      const base = (shapes[i].sz || 5.44) * PT;
      let f = base;
      el.style.fontSize = f + 'px';
      const spills = () => inner.scrollHeight > el.clientHeight + 0.3 || inner.scrollWidth > inner.clientWidth + 0.3;
      while (spills() && f > base * 0.45) { f *= 0.94; el.style.fontSize = f + 'px'; }
      if (f !== base) next[i] = f;
    });
    setFonts(next);
    if (!need) {
      const want: Record<number, number> = {};
      for (const [i, f] of Object.entries(next)) { const s = shapes[+i], b = (s.sz || 5.44) * PT; if (s.kind === 'box' && f < b * 0.92) want[+i] = (b / f) ** 2 * 1.08; }
      setNeedFor({ d: data, n: want });
    }
  }, [shapes]);
  const box = useMemo(() => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of shapes) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x + s.w); y1 = Math.max(y1, s.y + s.h); }
    for (const l of data.lines.filter(l => l.kind === 'sep')) for (const [x, y] of linePoints(l)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (const f of flows) for (const [x, y] of f.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const p = 6;
    return { x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p };
  }, [data, shapes, flows]);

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
        <svg ref={svgRef} viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} style={zoom === 'fit' ? { width: '100%' } : { width: zoom * box.w, maxWidth: 'none' }} role="img" aria-label={title}>
          <defs>
            <marker id="fa" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" className="fa" /></marker>
            <marker id="fd" viewBox="0 0 6 6" refX="5.5" refY="3" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" className="fd" /></marker>
          </defs>
          {data.lines.filter(l => l.kind === 'sep').map((l, i) => <line key={'s' + i} className="f-sep" x1={l.x} y1={sepY(l)} x2={l.x + l.w} y2={sepY(l)} />)}
          {shapes.map((s, i) => {
            const fs = fonts[i] ?? (s.sz || 5.44) * PT;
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
                  <div data-i={i} className={'f-t f-t-' + s.kind} style={{ fontSize: fs, paddingInline: s.kind === 'head' ? 0 : 2.5, whiteSpace: s.nowrap ? 'nowrap' : undefined }}>
                    <div className="f-in">{s.text.map((t, j) => <p key={j} className={(t.startsWith('• ') ? 'bu' : '') + (marks[j] ? ' h-' + marks[j] : '')}>{t.replace(/^• /, '')}</p>)}</div>
                  </div>
                </foreignObject>
              </g>
            );
          })}
          {flows.map(({ l, pts }, i) => (
            <polyline key={'l' + i} className={l.kind === 'dash' ? 'f-dash' : 'f-flow'} points={pts.map(p => p.join(',')).join(' ')}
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
