import { useMemo, useState } from 'react';
import type { Fit } from '../data/flows/scoping-check';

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

const PT = 1.27 * 0.95; // one point in slide units (EMU / 10000), a touch smaller because Comic Neue runs wider than the slide font

const FIT_TEXT = { G: 'Same name as in the question bank', A: 'In the bank under another name', R: 'Not in the question bank' };

export function Flow({ data, title, check, missing }: { data: FlowData; title: string; check?: Record<string, Fit>; missing?: string[] }) {
  const [showCheck, setShowCheck] = useState(true);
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
          {check && <button className={'tag' + (showCheck ? ' on' : '')} aria-pressed={showCheck} onClick={() => setShowCheck(v => !v)}>Bank check</button>}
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
            const fs = (s.sz || 5.44) * PT;
            const fit = showCheck && s.kind === 'box' ? check?.[s.text[0]] : undefined;
            const cls = 'f-' + s.kind + (fit ? ' fit-' + fit.s : '');
            const shape = s.prst === 'homePlate'
              ? <path className={cls} d={`M${s.x} ${s.y}H${s.x + s.w - s.h / 2}L${s.x + s.w} ${s.y + s.h / 2}L${s.x + s.w - s.h / 2} ${s.y + s.h}H${s.x}z`} />
              : <rect className={cls} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.kind === 'box' ? 1.5 : 1} />;
            return (
              <g key={i}>
                {fit && <title>{FIT_TEXT[fit.s] + (fit.bank && fit.s === 'A' ? `: "${fit.bank}"` : '')}</title>}
                {shape}
                <foreignObject x={s.x} y={s.y} width={s.w} height={s.h}>
                  <div className={'f-t f-t-' + s.kind} style={{ fontSize: fs, paddingInline: s.kind === 'head' ? 0 : 2.5, whiteSpace: s.nowrap ? 'nowrap' : undefined }}>
                    {s.text.map((t, j) => <p key={j} className={t.startsWith('• ') ? 'bu' : ''}>{t.replace(/^• /, '')}</p>)}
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
      {check && showCheck && (
        <div className="flow-check">
          <div className="flow-legend">
            {(['G', 'A', 'R'] as const).map(k => <span key={k}><i className={'sw fit-' + k} />{FIT_TEXT[k]} ({Object.values(check).filter(f => f.s === k).length})</span>)}
          </div>
          <details>
            <summary>Outputs named differently in the bank</summary>
            <ul>{Object.entries(check).filter(([, f]) => f.s === 'A').map(([t, f]) => <li key={t}>{t} <span className="mut">→ bank: {f.bank}</span></li>)}</ul>
          </details>
          {!!missing?.length && <details>
            <summary>Bank deliverables not in the flowchart ({missing.length})</summary>
            <ul>{missing.map(m => <li key={m}>{m}</li>)}</ul>
          </details>}
        </div>
      )}
    </div>
  );
}
