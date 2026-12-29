import { forwardRef } from 'react';
import { AREAS, areaLabel, status, statusText, type Scoring } from '../lib/bank';
import type { Deliverable, Score } from '../lib/types';
import cn400 from '@fontsource/comic-neue/files/comic-neue-latin-400-normal.woff2?url';
import cn700 from '@fontsource/comic-neue/files/comic-neue-latin-700-normal.woff2?url';

const pt = (r: number, a: number) => [300 + r * Math.cos((a * Math.PI) / 180), 300 + r * Math.sin((a * Math.PI) / 180)];
const P = (p: number[]) => p.map(n => n.toFixed(2)).join(' ');
const sec = (a0: number, a1: number, r0: number, r1: number) =>
  `M${P(pt(r1, a0))}A${r1} ${r1} 0 0 1 ${P(pt(r1, a1))}L${P(pt(r0, a1))}A${r0} ${r0} 0 0 0 ${P(pt(r0, a0))}Z`;
const arc = (r: number, a0: number, a1: number, cw: boolean) => `M${P(pt(r, a0))}A${r} ${r} 0 0 ${cw ? 1 : 0} ${P(pt(r, a1))}`;
const COL: Record<string, string> = { R: 'var(--r)', A: 'var(--a)', G: 'var(--g)' };
const ZONES: [string, number, number, boolean][] = [
  ['Project Management', 180, 270, true], ['Business Solutions', 270, 360, true],
  ['Technology', 0, 90, false], ['Implementation', 90, 180, false],
];

interface Props { phase: string; groups: Deliverable[]; answers: Record<string, Score>; scoring: Scoring; accent: string; onPick?: (g: Deliverable) => void; numbered?: boolean }

export const Wheel = forwardRef<SVGSVGElement, Props>(function Wheel({ phase, groups, answers, scoring, onPick, numbered }, ref) {
  const pg = groups.filter(g => g.ph === phase);
  if (!pg.length) return <p className="mut">No deliverables in this phase.</p>;
  const n = Math.max(...AREAS.map(a => pg.filter(g => g.ar === a).length)), R1 = 258, R0 = 62, bw = (R1 - R0) / n;
  const id = phase.replace(/\W/g, '');
  // One font size for every label on the wheel: the largest size at which the labels fit their arcs,
  // never below 6.5. A label that still does not fit is shortened with an ellipsis (full name on hover).
  const CH = 0.55, room = (k: number) => Math.PI * (R1 - (k + 0.5) * bw) / 2 - 34;
  const fits = ZONES.flatMap(([a]) => pg.filter(g => g.ar === a).map((g, k) => room(k) / (g.d.length * CH)));
  const fs = Math.max(6.5, Math.min(9, bw * 0.42, ...fits));
  const fit = (t: string, k: number) => { const n = Math.floor(room(k) / (fs * CH)); return t.length <= n ? t : t.slice(0, Math.max(4, n - 1)).trimEnd() + '…'; };
  return (
    <svg ref={ref} className="wheel" viewBox="0 0 600 600" role="img" aria-label={`Confidence wheel for ${phase}`} key={phase}>
      <circle cx="300" cy="300" r="290" fill="#A8DAD3" />
      {ZONES.map(([a, a0, a1, cw], zi) => {
        const ag = pg.filter(g => g.ar === a), zid = `${id}z${zi}`;
        return (
          <g key={a}>
            <path d={arc(numbered ? R1 + 16 : R1 + 17, cw ? a0 : a1, cw ? a1 : a0, cw)} id={zid + 't'} fill="none" />
            <text fontSize={numbered ? 19 : 13} fontWeight="700" fill="#12302d" textAnchor="middle" letterSpacing=".5" dominantBaseline={numbered ? 'central' : undefined}>
              <textPath href={`#${zid}t`} startOffset="50%">{areaLabel(a).toUpperCase()}</textPath>
            </text>
            {Array.from({ length: n }, (_, k) => {
              const r1 = R1 - k * bw, r0 = r1 - bw, g = ag[k];
              return <path key={k} className="wseg" style={{ animationDelay: `${k * 40 + zi * 30}ms` }} d={sec(a0, a1, r0, r1)} fill={g ? '#d3c9b6' : '#efe8dc'} stroke="#fff" strokeWidth="2.5" />;
            })}
          </g>
        );
      })}
      {ZONES.map(([a, a0, a1, cw], zi) => pg.filter(g => g.ar === a).map((g, k) => {
        const r1 = R1 - k * bw, r0 = r1 - bw, rm = (r0 + r1) / 2;
        const pid = `${id}z${zi}p${k}`, da = (cw ? a0 : a1) + (cw ? 1 : -1) * (12 / rm) * 180 / Math.PI, [x, y] = pt(rm, da);
        const st = status(g, answers, scoring);
        if (numbered) {
          // Phone view: a large numbered dot in the middle of each ring; names are listed in the key below.
          const [nx, ny] = pt(rm, (a0 + a1) / 2), r = Math.max(7, Math.min(15, bw / 2 - 1.5));
          return (
            <g key={g.k} className={'wnum' + (onPick ? ' pick' : '')} onClick={() => onPick?.(g)} style={{ animationDelay: `${300 + k * 50}ms` }}>
              <circle cx={nx} cy={ny} r={r} style={{ fill: st ? COL[st] : '#8f887a' }} stroke="#fff" strokeWidth="1.5" />
              <text x={nx} y={ny} textAnchor="middle" dominantBaseline="central" fontSize={r * 1.15} fontWeight="700" fill={st === 'A' ? '#12302d' : '#fff'}>{k + 1}</text>
              <title>{`${k + 1}. ${g.d}: ${statusText(g, answers, scoring)}`}</title>
            </g>
          );
        }
        return (
          <g key={g.k}>
            <path id={pid} d={arc(rm + (cw ? -fs * 0.35 : fs * 0.35), cw ? a0 : a1, cw ? a1 : a0, cw)} fill="none" />
            <text fontSize={fs} fill="#222"><textPath href={`#${pid}`} startOffset="24">{fit(g.d, k)}</textPath><title>{g.d}</title></text>
            <circle onClick={() => onPick?.(g)} className={'wdot' + (onPick ? ' pick' : '')} style={{ animationDelay: `${300 + k * 50}ms`, fill: st ? COL[st] : '#9a9384' }} cx={x} cy={y} r={Math.min(8, bw / 2 - 2)} stroke="#fff" strokeWidth="1.2">
              <title>{`${g.d}: ${statusText(g, answers, scoring)}`}</title>
            </circle>
          </g>
        );
      }))}
      <circle cx="300" cy="300" r={R0 - 4} fill="#1a3b37" />
      <text x="300" y="300" textAnchor="middle" dominantBaseline="central" fill="#fff" fontSize={numbered ? Math.min(17, 1000 / Math.max(8, phase.length * 6)) : 13} fontWeight="700">{phase}</text>
    </svg>
  );
});

/** Phone key for the numbered wheel: each quadrant's deliverables by ring number, with full names. */
export function WheelKey({ phase, groups, answers, scoring, onPick }: Omit<Props, 'accent' | 'numbered'>) {
  const pg = groups.filter(g => g.ph === phase);
  return (
    <div className="wkey">
      {ZONES.map(([a]) => {
        const ag = pg.filter(g => g.ar === a);
        if (!ag.length) return null;
        return (
          <section key={a}>
            <h5>{areaLabel(a)}</h5>
            {ag.map((g, k) => {
              const st = status(g, answers, scoring);
              return (
                <button key={g.k} className="wkey-row" onClick={() => onPick?.(g)}>
                  <i className={'wkey-n ' + (st || 'N')}>{k + 1}</i><span>{g.d}</span><small>{statusText(g, answers, scoring).replace(/ · .*/, '')}</small>
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}

/** Render an SVG element to a PNG ArrayBuffer (for sharing a wheel). */
let faces: Promise<string> | null = null;
const dataUrl = (u: string) => fetch(u).then(r => r.blob()).then(b => new Promise<string>(ok => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(b); }));
function fontFaces() {
  faces ??= Promise.all([[cn400, 400], [cn700, 700]].map(async ([u, w]) =>
    `@font-face{font-family:'Comic Neue';font-weight:${w};src:url(${await dataUrl(String(u))}) format('woff2')}`)).then(a => a.join('')).catch(() => '');
  return faces;
}

export async function svgToPng(svg: SVGSVGElement, size = 1800, colors: Record<string, string> = {}): Promise<ArrayBuffer> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const cs = getComputedStyle(document.documentElement);
  clone.querySelectorAll('circle').forEach(c => {
    const f = (c as SVGElement).style.fill; const m = f.match(/var\((--\w+)\)/);
    if (m) (c as SVGElement).style.fill = colors[m[1]] || cs.getPropertyValue(m[1]).trim();
    (c as SVGElement).style.animation = 'none'; (c as SVGElement).style.opacity = '1';
  });
  clone.querySelectorAll('.wseg').forEach(s => { (s as SVGElement).style.animation = 'none'; });
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  // An SVG drawn as an image cannot fetch web fonts, so Comic Neue is embedded in it.
  clone.setAttribute('font-family', "'Comic Neue', sans-serif");
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = await fontFaces();
  clone.insertBefore(style, clone.firstChild);
  clone.setAttribute('width', String(size)); clone.setAttribute('height', String(size));
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d')!; x.fillStyle = '#fff'; x.fillRect(0, 0, size, size); x.drawImage(img, 0, 0, size, size);
  const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), 'image/png'));
  return blob.arrayBuffer();
}
