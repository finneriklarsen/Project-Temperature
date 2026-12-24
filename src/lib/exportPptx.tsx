// PowerPoint report for a questionnaire: headline, RAG status, confidence wheels and a plan for Red and Amber items.
// Built on the device with pptxgenjs. When AI recommendations are passed in, they replace the rule-based actions.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { AREAS, DOMAINS, PHASES, PHASE_COL, RAG_NAME, ROW_ORDER, SCORE_RAG, areaLabel, progress, ragCounts, status, type Bank, type Scoring } from './bank';
import { toAction } from './actions';
import { saveFile } from './platform';
import { svgToPng, Wheel } from '../components/Wheel';
import type { AiRecs, Deliverable, Questionnaire, Rag, Score } from './types';

const C = {
  dark: '12302D', teal: '0F766E', soft: 'A8DAD3', sand: 'E8DCC6', bg: 'F7F3EC', card: 'FFFDF9', ink: '1F2A29', mut: '6E6A60',
  line: 'E6DED0', none: 'EFE8DC', phase: '4F46E5', R: 'D93025', A: 'F5A300', G: '2E9E4F',
};
const TINT: Record<Rag | 'N', string> = { R: 'FBE3E1', A: 'FEF0D2', G: 'E3F2E7', N: 'FFFDF9' };
const ON: Record<Rag, string> = { R: 'FFFFFF', A: '1F2A29', G: 'FFFFFF' };
const FONT = 'Comic Sans MS';
// Comic Sans runs wide, so every size is scaled down to keep text inside its box.
const fs = (n: number) => Math.round(n * 0.85 * 2) / 2;
const TYPE_LABEL: Record<string, [string, string]> = {
  e2e: ['End to end project', 'Every phase and every domain'],
  phase: ['Phase or stage', 'Selected phases and domains'],
  focus: ['Focus area', 'Selected domains'],
};
const PLAN: Record<'R' | 'A', { priority: string; target: string; review: string }> = {
  R: { priority: 'High', target: 'Within 2 weeks', review: 'Weekly' },
  A: { priority: 'Medium', target: 'Before next gate', review: 'Every 2 weeks' },
};

/** Seven temperature bars, the brand mark. */
const BARS: [string, boolean][] = [['398886', true], ['A3DCE9', false], ['50AA32', true], ['50AA32', false], ['50AA32', true], ['91B338', false], ['F66660', true]];
const SLATE = { bg: '3D5A6B', card: '47667A', line: '5A7A8E', text: 'F4F2EE', mut: 'C9D6DC' };

/** Red-to-green semicircle gauge with a short pointer, as a PNG (base64), matching the app's overall-status gauges. */
async function gaugePng(value: number | null) {
  const t = value == null ? null : (Math.min(5, Math.max(1, value)) - 1) / 4;
  const ang = t == null ? 0 : Math.PI * (1 - t), cx = 60, cy = 58, r = 44;
  const at = (rad: number, off = 0) => `${(cx + rad * Math.cos(ang + off)).toFixed(2)} ${(cy - rad * Math.sin(ang + off)).toFixed(2)}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 62" width="600" height="310"><defs><linearGradient id="g" x1="0" x2="1">`
    + `<stop offset="0" stop-color="#D93025"/><stop offset=".3" stop-color="#F28C28"/><stop offset=".5" stop-color="#F5D547"/><stop offset=".72" stop-color="#B5D33D"/><stop offset="1" stop-color="#2E9E4F"/></linearGradient></defs>`
    + `<path d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${t == null ? '#5A7A8E' : 'url(#g)'}" stroke-width="14"/>`
    + (t == null ? '' : `<path d="M${at(35)}L${at(22, 0.17)}L${at(22, -0.17)}Z" fill="#FFFFFF"/>`) + `</svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = 310;
  cv.getContext('2d')!.drawImage(img, 0, 0, 600, 310);
  return cv.toDataURL('image/png');
}

const b64 = (buf: ArrayBuffer) => {
  let s = ''; const b = new Uint8Array(buf);
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Draw the confidence wheel for one phase off-screen and return it as a PNG. */
async function wheelPng(phase: string, groups: Deliverable[], answers: Record<string, Score>, scoring: Scoring) {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:600px;height:600px';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<Wheel phase={phase} groups={groups} answers={answers} scoring={scoring} accent="" />));
    const svg = host.querySelector('svg');
    return svg ? b64(await svgToPng(svg, 1400)) : null;
  } finally { root.unmount(); host.remove(); }
}

export async function exportPptx(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring, ai?: AiRecs | null) {
  const aiBy = new Map((ai?.items || []).map(r => [r.key, r]));
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.33 × 7.5 in
  pptx.title = `${q.name} - Project Temperature`;
  pptx.company = 'Project Temperature';
  pptx.theme = { headFontFace: FONT, bodyFontFace: FONT };

  const W = 13.333, A = q.answers;
  const phases = PHASES.filter(p => groups.some(g => g.ph === p));
  const cnt = ragCounts(groups, A, sc), prog = progress(groups, A);
  const st = (g: Deliverable) => status(g, A, sc);
  const order = { R: 0, A: 1 } as Record<string, number>;
  const flagged = groups.filter(g => st(g) === 'R' || st(g) === 'A')
    .sort((a, b) => order[st(a)!] - order[st(b)!] || PHASES.indexOf(a.ph) - PHASES.indexOf(b.ph));
  const date = new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  let page = 0;

  const slide = (kicker: string, title: string) => {
    const s = pptx.addSlide(); page++;
    s.background = { color: C.bg };
    s.addText(kicker.toUpperCase(), { x: 0.6, y: 0.35, w: 9, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.teal, charSpacing: 2 });
    s.addText(title, { x: 0.6, y: 0.62, w: W - 1.2, h: 0.65, fontFace: FONT, fontSize: fs(26), bold: true, color: C.ink });
    s.addText(`Project Temperature · ${q.name}`, { x: 0.6, y: 7.05, w: 8, h: 0.3, fontFace: FONT, fontSize: fs(9), color: C.mut });
    s.addText(String(page), { x: W - 1.1, y: 7.05, w: 0.5, h: 0.3, fontFace: FONT, fontSize: fs(9), color: C.mut, align: 'right' });
    return s;
  };
  const badge = (s: any, phase: string, x: number, y: number, d = 0.4) => {
    s.addShape(pptx.ShapeType.ellipse, { x, y, w: d, h: d, fill: { color: C.phase }, line: { color: C.phase } });
    s.addText(PHASE_COL[phase]?.[0] || '', { x, y, w: d, h: d, fontFace: FONT, fontSize: d * 32, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
  };
  const chips = (s: any, x: number, y: number, dark = false) => {
    ([['G', cnt.G], ['A', cnt.A], ['R', cnt.R], ['N', cnt.N]] as [Rag | 'N', number][]).forEach(([k, n], i) => {
      const cx = x + i * 1.75;
      s.addShape(pptx.ShapeType.roundRect, { x: cx, y, w: 1.6, h: 0.9, rectRadius: 0.12, fill: { color: dark ? '1A3B37' : C.card }, line: { color: dark ? '24504A' : C.line } });
      s.addText(String(n), { x: cx + 0.15, y: y + 0.05, w: 1.3, h: 0.5, fontFace: FONT, fontSize: fs(24), bold: true, color: k === 'N' ? (dark ? 'FFFFFF' : C.ink) : C[k] });
      s.addText(k === 'N' ? 'Unscored' : RAG_NAME[k], { x: cx + 0.15, y: y + 0.52, w: 1.3, h: 0.3, fontFace: FONT, fontSize: fs(11), color: dark ? C.sand : C.mut });
    });
  };

  // 1. Title: brand slate background, logo, and the overall status per area as four gauges
  {
    const s = pptx.addSlide(); page++;
    s.background = { color: SLATE.bg };
    s.addShape(pptx.ShapeType.ellipse, { x: 9.4, y: -1.6, w: 5.6, h: 5.6, fill: { color: SLATE.card, transparency: 40 }, line: { color: SLATE.card, transparency: 100 } });
    BARS.forEach(([c, tall], i) => s.addShape(pptx.ShapeType.rect, { x: 0.8 + i * 0.16, y: tall ? 0.6 : 0.8, w: 0.09, h: tall ? 0.42 : 0.22, fill: { color: c }, line: { color: c } }));
    s.addText('Project Temperature', { x: 1.95, y: 0.58, w: 5, h: 0.46, fontFace: FONT, fontSize: fs(16), bold: true, color: SLATE.text, valign: 'middle', margin: 0 });
    s.addText('PROJECT ASSURANCE REVIEW', { x: 0.8, y: 1.45, w: 8, h: 0.4, fontFace: FONT, fontSize: fs(14), bold: true, color: 'A3DCE9', charSpacing: 3 });
    s.addText(q.name, { x: 0.8, y: 1.85, w: 9.5, h: 1.2, fontFace: FONT, fontSize: fs(40), bold: true, color: 'FFFFFF', valign: 'top', fit: 'shrink' });
    s.addText(`Results · ${date} · ${prog.done} of ${prog.total} questions answered`, { x: 0.8, y: 3.05, w: 10, h: 0.4, fontFace: FONT, fontSize: fs(15), color: SLATE.mut });
    s.addText('OVERALL STATUS PER AREA', { x: 0.8, y: 3.75, w: 8, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: SLATE.mut, charSpacing: 2 });
    const cw = 2.8, gap = (W - 1.6 - cw * 4) / 3;
    for (const [i, ar] of ROW_ORDER.entries()) {
      const v = groups.filter(g => g.ar === ar).flatMap(g => g.qs).map(id => A[id]).filter(Boolean) as number[];
      const score = v.length ? v.reduce((x, y) => x + y, 0) / v.length : null;
      const rag: Rag | null = score == null ? null : score >= sc.greenMin ? 'G' : score <= sc.redMax ? 'R' : 'A';
      const x = 0.8 + i * (cw + gap), y = 4.15;
      s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: 2.75, rectRadius: 0.15, fill: { color: SLATE.card }, line: { color: SLATE.line } });
      s.addImage({ data: await gaugePng(score), x: x + 0.4, y: y + 0.22, w: cw - 0.8, h: (cw - 0.8) * 310 / 600 });
      s.addText(score == null ? '–' : score.toFixed(1), { x, y: y + 1.12, w: cw, h: 0.5, fontFace: FONT, fontSize: fs(24), bold: true, color: 'FFFFFF', align: 'center', margin: 0 });
      s.addText(rag ? [{ text: '● ', options: { color: C[rag] } }, { text: RAG_NAME[rag], options: { color: SLATE.mut } }] : [{ text: 'Not scored', options: { color: SLATE.mut } }],
        { x, y: y + 1.62, w: cw, h: 0.32, fontFace: FONT, fontSize: fs(12), align: 'center', margin: 0 });
      s.addText(areaLabel(ar), { x: x + 0.1, y: y + 2.0, w: cw - 0.2, h: 0.4, fontFace: FONT, fontSize: fs(15), bold: true, color: 'FFFFFF', align: 'center', margin: 0, fit: 'shrink' });
      s.addText(v.length ? `${v.length} questions answered` : 'No questions answered', { x, y: y + 2.38, w: cw, h: 0.28, fontFace: FONT, fontSize: fs(10), color: SLATE.mut, align: 'center', margin: 0 });
    }
  }

  // 2. Headline: what was selected and what it shows
  {
    const scored = groups.length - cnt.N;
    const head = cnt.R || cnt.A
      ? `${[cnt.R && `${cnt.R} Red`, cnt.A && `${cnt.A} Amber`].filter(Boolean).join(' and ')} ${cnt.R + cnt.A === 1 ? 'deliverable needs' : 'deliverables need'} action`
      : scored ? `All ${plural(scored, 'scored deliverable')} are Green` : 'No deliverables scored yet';
    const s = slide('Headline', head);
    s.addText(`${scored} of ${groups.length} deliverables scored · ${prog.done} of ${prog.total} questions answered (${prog.pct}%)`,
      { x: 0.6, y: 1.3, w: 12, h: 0.35, fontFace: FONT, fontSize: fs(14), color: C.mut });
    const [tl, td] = TYPE_LABEL[q.survey_type] || [q.survey_type, ''];
    const domains = q.survey_type === 'e2e' ? ['All domains'] : DOMAINS.filter(d => q.domains.includes(d.id)).map(d => d.n);
    const cards: [string, string[]][] = [
      ['Review type', [tl, td]],
      ['Phases selected', phases.map(p => PHASE_COL[p] || p)],
      ['Domains selected', domains],
    ];
    cards.forEach(([t, lines], i) => {
      const x = 0.6 + i * 4.1;
      s.addShape(pptx.ShapeType.roundRect, { x, y: 1.9, w: 3.9, h: 3.0, rectRadius: 0.15, fill: { color: C.card }, line: { color: C.line } });
      s.addText(t, { x: x + 0.25, y: 2.05, w: 3.4, h: 0.35, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
      s.addText(lines.map((l, j) => ({ text: l, options: { breakLine: j < lines.length - 1, bold: i === 0 && j === 0, color: i === 0 && j ? C.mut : C.ink } })),
        { x: x + 0.25, y: 2.45, w: 3.4, h: 2.3, fontFace: FONT, fontSize: lines.length > 7 ? 10 : 13, valign: 'top', paraSpaceAfter: 3, fit: 'shrink' });
    });
    // Stacked bar of the result
    const total = groups.length || 1; let x = 0.6;
    s.addText('Result', { x: 0.6, y: 5.2, w: 3, h: 0.3, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
    (['G', 'A', 'R', 'N'] as const).forEach(k => {
      const w = (12.1 * cnt[k]) / total; if (!w) return;
      s.addShape(pptx.ShapeType.rect, { x, y: 5.55, w, h: 0.32, fill: { color: k === 'N' ? C.line : C[k] }, line: { color: k === 'N' ? C.line : C[k] } });
      x += w;
    });
    chips(s, 0.6, 6.0);
  }

  // 3. RAG overview: areas × phases
  {
    const s = slide('RAG status', 'Overview by area and phase');
    const rows = ROW_ORDER.filter(a => groups.some(g => g.ar === a));
    const head = [{ text: '', options: { fill: { color: C.bg } } },
      ...phases.map(p => ({ text: PHASE_COL[p] || p, options: { bold: true, color: 'FFFFFF', fill: { color: C.phase }, align: 'center' as const } }))];
    const body = rows.map(a => [
      { text: areaLabel(a), options: { bold: true, color: C.ink, fill: { color: C.card } } },
      ...phases.map(p => {
        const gs = groups.filter(g => g.ar === a && g.ph === p), c = ragCounts(gs, A, sc);
        if (!gs.length) return { text: '–', options: { color: C.mut, align: 'center' as const, fill: { color: C.card } } };
        const worst: Rag | 'N' = c.R ? 'R' : c.A ? 'A' : c.G ? 'G' : 'N';
        const parts = (['G', 'A', 'R'] as Rag[]).filter(k => c[k]).map(k => ({ text: `${c[k]} ${RAG_NAME[k]}  `, options: { color: C[k], bold: true } }));
        if (c.N) parts.push({ text: `${c.N} unscored`, options: { color: C.mut, bold: false } });
        return { text: parts as any, options: { align: 'center' as const, fill: { color: TINT[worst] } } };
      }),
    ]);
    const colW = [2.4, ...phases.map(() => (W - 1.2 - 2.4) / phases.length)];
    s.addTable([head, ...body] as any, { x: 0.6, y: 1.5, w: W - 1.2, colW, rowH: 0.75, fontFace: FONT, fontSize: phases.length > 4 ? 10 : 12,
      valign: 'middle', border: { type: 'solid', pt: 1, color: C.line } });
    s.addText('Each cell counts the deliverables in that area and phase. The cell color shows the weakest result.',
      { x: 0.6, y: 6.55, w: 12, h: 0.3, fontFace: FONT, fontSize: fs(10), color: C.mut });
  }

  // 4. RAG detail per phase, then its confidence wheel
  for (const p of phases) {
    const s = slide('RAG status', `${PHASE_COL[p]?.slice(3) || p}`);
    badge(s, p, 0.6, 1.4, 0.45);
    const pc = ragCounts(groups.filter(g => g.ph === p), A, sc);
    s.addText(`${pc.G} Green · ${pc.A} Amber · ${pc.R} Red · ${pc.N} unscored`, { x: 1.2, y: 1.4, w: 9, h: 0.45, fontFace: FONT, fontSize: fs(13), color: C.mut, valign: 'middle' });
    const areas = AREAS.filter(a => groups.some(g => g.ph === p && g.ar === a));
    const cw = (W - 1.2 - (areas.length - 1) * 0.25) / Math.max(areas.length, 1);
    areas.forEach((a, i) => {
      const x = 0.6 + i * (cw + 0.25), gs = groups.filter(g => g.ph === p && g.ar === a);
      s.addText(areaLabel(a), { x, y: 2.05, w: cw, h: 0.35, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
      const th = Math.min(0.62, (4.4 - (gs.length - 1) * 0.1) / gs.length);
      gs.forEach((g, j) => {
        const r = st(g), y = 2.5 + j * (th + 0.1);
        s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: th, rectRadius: 0.08, fill: { color: r ? C[r] : C.none }, line: { color: r ? C[r] : C.line } });
        s.addText(clip(g.d, 60), { x: x + 0.12, y, w: cw - 0.24, h: th, fontFace: FONT, fontSize: fs(10.5), bold: !!r, color: r ? ON[r] : C.mut, valign: 'middle', margin: 0 });
      });
    });

    const img = await wheelPng(p, groups, A, sc);
    if (img) {
      const w2 = slide('Confidence wheel', `${PHASE_COL[p]?.slice(3) || p}`);
      w2.addImage({ data: 'image/png;base64,' + img, x: 0.6, y: 1.35, w: 5.5, h: 5.5 });
      const lines: any[] = [];
      for (const a of AREAS) {
        const gs = groups.filter(g => g.ph === p && g.ar === a); if (!gs.length) continue;
        const c = ragCounts(gs, A, sc);
        lines.push({ text: areaLabel(a), options: { bold: true, color: C.ink, breakLine: true, paraSpaceBefore: lines.length ? 10 : 0 } });
        lines.push({ text: `${c.G} Green · ${c.A} Amber · ${c.R} Red${c.N ? ` · ${c.N} unscored` : ''}`, options: { color: C.mut, breakLine: true } });
        gs.filter(g => st(g) === 'R' || st(g) === 'A').forEach(g =>
          lines.push({ text: `${st(g) === 'R' ? 'Red' : 'Amber'}: ${g.d}`, options: { color: st(g) === 'R' ? C.R : 'B47A00', breakLine: true, bullet: { indent: 12 } } }));
      }
      w2.addText(lines, { x: 6.6, y: 1.45, w: 6.1, h: 5.3, fontFace: FONT, fontSize: fs(12), valign: 'top', fit: 'shrink' });
    }
  }

  // 5. Action plan summary table
  if (flagged.length) {
    const per = 10;
    for (let i = 0; i < flagged.length; i += per) {
      const s = slide('Plan', `Plan to address Red and Amber items${flagged.length > per ? ` (${i / per + 1} of ${Math.ceil(flagged.length / per)})` : ''}`);
      const head = ['#', 'Deliverable', 'Phase', 'Workstream', 'Status', 'Priority', 'Owner', 'Target'].map(t =>
        ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: C.dark } } }));
      const rows = flagged.slice(i, i + per).map((g, j) => {
        const r = st(g) as 'R' | 'A';
        return [String(i + j + 1), g.d, g.ph, g.sub,
          { text: RAG_NAME[r], options: { bold: true, color: ON[r], fill: { color: C[r] }, align: 'center' } },
          PLAN[r].priority, `${g.sub} lead`, PLAN[r].target].map(c => (typeof c === 'string' ? { text: c, options: { fill: { color: C.card } } } : c));
      });
      s.addTable([head, ...rows] as any, { x: 0.6, y: 1.45, w: W - 1.2, colW: [0.4, 3.0, 1.35, 2.25, 0.85, 0.85, 2.35, 1.38],
        fontFace: FONT, fontSize: fs(10), color: C.ink, valign: 'middle', rowH: 0.46, border: { type: 'solid', pt: 1, color: C.line } });
    }

    // 6. Recommendations: two deliverables per slide when both fit, otherwise one per slide with a taller box.
    const BODY = fs(9.5);
    // Comic Sans averages ~0.6 em per character; allow for the bullet indent and ragged word wrap.
    const chars = (wIn: number) => Math.floor(((wIn - 0.35) * 72) / (BODY * 0.6) * 0.85);
    const height = (paras: string[], wIn: number) => paras.reduce((h, t) => h + Math.max(1, Math.ceil(t.length / chars(wIn))) * BODY * 1.4 + 4, 0) + 6;
    const cards = flagged.map(g => {
      const r = st(g) as 'R' | 'A';
      // Weakest answers first; these are what the actions fix.
      const weak = g.qs.filter(id => A[id] && A[id] < 5).sort((a, b) => (A[a] as number) - (A[b] as number));
      const open = g.qs.filter(id => !A[id]);
      const rec = aiBy.get(g.k);
      const found: { text: string; options: any }[] = weak.map(id => ({ text: `${RAG_NAME[SCORE_RAG[A[id] as Score]]} (${A[id]}): ${clip(bank.byId.get(id)?.q || '', 400)}`,
        options: { breakLine: true, bullet: { indent: 10 }, color: A[id] === 1 ? C.R : 'B47A00' } }));
      if (rec?.finding) found.unshift({ text: rec.finding, options: { breakLine: true, color: C.ink, bold: true } });
      const remark = q.remarks[g.k]?.trim();
      if (remark) found.push({ text: `Reviewer note: ${clip(remark, 300)}`, options: { breakLine: true, bullet: { indent: 10 }, color: C.mut } });
      if (!found.length) found.push({ text: 'No individual answer below Green.', options: { color: C.mut } });
      const acts = rec?.actions.length ? rec.actions.map(a => `${a.action} (${a.owner}, ${a.timing.charAt(0).toLowerCase() + a.timing.slice(1)})`)
        : weak.map(id => toAction(bank.byId.get(id)?.q || ''));
      if (!rec && open.length) acts.push(`Complete the assessment: ${plural(open.length, 'question')} for this deliverable ${open.length === 1 ? 'is' : 'are'} still unanswered.`);
      if (!rec) acts.push(r === 'R'
        ? `Agree a recovery plan with the ${g.sub} lead this week and track it at every steering meeting until it is Green.`
        : `Track progress with the ${g.sub} lead and confirm it is Green before the next gate.`);
      const need = Math.max(height(found.map(f => f.text), 5.4), height(acts, 5.6)) / 72; // inches
      return { g, r, found, acts, need };
    });
    const HALF = 1.4, FULL = 4.15;                       // text area height in inches
    const pages: (typeof cards)[] = [];
    for (let i = 0; i < cards.length;) {
      const pair = cards.slice(i, i + 2);
      if (pair.length === 2 && pair.every(c => c.need <= HALF)) { pages.push(pair); i += 2; } else { pages.push([cards[i]]); i += 1; }
    }
    pages.forEach((page, pi) => {
      const s = slide(aiBy.size ? 'Recommendations · AI-written' : 'Recommendations', pages.length > 1 ? `Specific actions (${pi + 1} of ${pages.length})` : 'Specific actions');
      const textH = page.length === 1 ? Math.min(FULL, Math.max(HALF, page[0].need * 1.1)) : HALF, boxH = textH + 1.2;
      page.forEach(({ g, r, found, acts }, j) => {
        const y = 1.45 + j * 2.8;
        s.addShape(pptx.ShapeType.roundRect, { x: 0.6, y, w: W - 1.2, h: boxH, rectRadius: 0.12, fill: { color: C.card }, line: { color: C.line } });
        s.addShape(pptx.ShapeType.rect, { x: 0.6, y: y + 0.12, w: 0.09, h: boxH - 0.24, fill: { color: C[r] }, line: { color: C[r] } });
        s.addShape(pptx.ShapeType.roundRect, { x: 0.9, y: y + 0.18, w: 0.95, h: 0.34, rectRadius: 0.17, fill: { color: C[r] }, line: { color: C[r] } });
        s.addText(RAG_NAME[r], { x: 0.9, y: y + 0.18, w: 0.95, h: 0.34, fontFace: FONT, fontSize: fs(10), bold: true, color: ON[r], align: 'center', valign: 'middle', margin: 0 });
        s.addText(g.d, { x: 1.95, y: y + 0.12, w: 6.4, h: 0.45, fontFace: FONT, fontSize: fs(15), bold: true, color: C.ink, valign: 'middle', fit: 'shrink' });
        s.addText(`${g.ph} · ${areaLabel(g.ar)} · ${g.sub}`, { x: 1.95, y: y + 0.52, w: 6.4, h: 0.3, fontFace: FONT, fontSize: fs(10), color: C.mut });
        s.addText(`Owner: ${g.sub} lead\nTarget: ${PLAN[r].target} · Review: ${PLAN[r].review.toLowerCase()}`,
          { x: 8.4, y: y + 0.12, w: 4.2, h: 0.6, fontFace: FONT, fontSize: fs(9.5), color: C.teal, bold: true, align: 'right', valign: 'middle' });
        s.addText('What we found', { x: 0.9, y: y + 0.85, w: 5.6, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.ink });
        s.addText(found, { x: 0.9, y: y + 1.13, w: 5.6, h: textH, fontFace: FONT, fontSize: BODY, valign: 'top', paraSpaceAfter: 3, fit: 'shrink' });
        s.addText('Recommended actions', { x: 6.8, y: y + 0.85, w: 5.8, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.ink });
        s.addText(acts.map((t, k) => ({ text: t, options: { breakLine: k < acts.length - 1, bullet: { type: 'number' as const, indent: 14 } } })),
          { x: 6.8, y: y + 1.13, w: 5.8, h: textH, fontFace: FONT, fontSize: BODY, color: C.ink, valign: 'top', paraSpaceAfter: 3, fit: 'shrink' });
      });
    });
  }

  // 7. Next steps
  {
    const s = slide('Next steps', flagged.length ? 'Getting back to Green' : 'Keeping it Green');
    const steps = flagged.length ? [
      `Confirm owners and target dates for the ${plural(flagged.length, 'Red or Amber deliverable')} within one week.`,
      cnt.R ? `Review the ${plural(cnt.R, 'Red item')} weekly at the steering meeting until ${cnt.R === 1 ? 'it is' : 'they are'} resolved.` : '',
      cnt.A ? `Review the ${plural(cnt.A, 'Amber item')} every two weeks and close ${cnt.A === 1 ? 'it' : 'them'} before the next gate.` : '',
      cnt.N ? `Score the ${plural(cnt.N, 'remaining deliverable')} so the picture is complete.` : '',
      `Run Project Temperature again before the next gate to confirm progress.`,
    ] : [
      cnt.N ? `Score the ${plural(cnt.N, 'remaining deliverable')} so the picture is complete.` : '',
      'Keep evidence for each Green deliverable up to date.',
      'Run Project Temperature again before the next gate.',
    ];
    const list = steps.filter(Boolean);
    list.forEach((t, i) => {
      const y = 1.6 + i * 1.0;
      s.addShape(pptx.ShapeType.ellipse, { x: 0.6, y, w: 0.6, h: 0.6, fill: { color: C.teal }, line: { color: C.teal } });
      s.addText(String(i + 1), { x: 0.6, y, w: 0.6, h: 0.6, fontFace: FONT, fontSize: fs(16), bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      s.addText(t, { x: 1.45, y, w: 11, h: 0.6, fontFace: FONT, fontSize: fs(16), color: C.ink, valign: 'middle' });
    });
  }

  const data = (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer;
  const safe = q.name.replace(/[\\/:*?"<>|]+/g, '-');
  await saveFile(`${safe} - Project Temperature.pptx`, data, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
}
