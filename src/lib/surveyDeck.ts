// PowerPoint report for a user survey, with the same structure as the questionnaire's: title with gauges, headline, overview,
// detail per group, plan, recommendations and next steps. It is built from the anonymous risk profiles, whose findings and
// actions were written by AI, plus counts from the survey. It never names anyone, so it can be shared.
import type { Rag, RiskProfile } from './types';
import { READINESS, approach, overallImpact, type Readiness, type Respondent } from './changeImpact';
import type { Scoring } from './bank';
import { average, bankOf, isScored, ownView, readinessResult, readyApproach, readyLevel, rulesOf, scoredSections, type Participant } from './readiness';
import { LEVELS, gaugeScore, groupPlace, groupTitle, riskSummary, scoreLevel, type RiskLevel } from './riskSummary';
import { ENGAGEMENT, SURVEY_LABEL, influenceBand, interest, strategy, type Band, type Stakeholder, type SurveyKind, type SurveyPerson, type SurveyQuestion } from './stakeholder';
import { AMBER_TEXT, C, FONT, ON, ON_SLATE, SLATE, TINT, W, clip, createDeck, fs, gaugePng, plural, textHeight } from './pptxKit';

type Done = RiskProfile & { level: RiskLevel };
const RAG: Record<RiskLevel, Rag> = { High: 'R', Medium: 'A', Low: 'G' };
const TEXT: Record<RiskLevel, string> = { High: C.R, Medium: AMBER_TEXT, Low: C.G };
const REVIEW: Record<RiskLevel, string> = { High: 'Weekly', Medium: 'Every 2 weeks', Low: 'Monthly' };
const SPREAD = { Most: 'Most of the group', 'About half': 'About half of the group', 'A few': 'A few in the group' };
/** With fewer people than this, counts could point to someone, so they are left out. */
const MIN_PEOPLE = 5;

/** Groups with a written profile, the most at risk first. */
export const doneGroups = (list: RiskProfile[]) => list.filter((r): r is Done => !!r.level)
  .sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || (b.written_responses || 0) - (a.written_responses || 0));
/** Groups that need action: at High or Medium risk overall, or with a High or Medium risk inside. */
export const flaggedGroups = (list: RiskProfile[]) => doneGroups(list).filter(r => r.level !== 'Low' || r.risks.some(x => x.level !== 'Low'));
/** The plan: every suggested action of the groups that need action. */
export const planRows = (list: RiskProfile[]) => flaggedGroups(list).flatMap(group => group.actions.map(a => ({ ...a, group })));

interface Grid { title: string; y: string; x: string; rows: readonly string[]; cols: readonly string[]; cell: (y: string, x: string) => string; at: [string, string][]; spreadTitle: string; spread: [string, number][] }
const BANDS: Band[] = ['High', 'Medium', 'Low'];
/** What the Business Readiness Survey's results are worked out with. */
interface Context { questions: SurveyQuestion[]; scoring: Scoring }
function surveyGrid(kind: SurveyKind, people: SurveyPerson[], { questions, scoring }: Context): Grid {
  if (kind === 'stakeholder') {
    const l = people as Stakeholder[];
    return {
      title: 'Interest and influence', y: 'Influence', x: 'Interest', rows: BANDS, cols: [...BANDS].reverse(), cell: (y, x) => strategy(x as Band, y as Band),
      at: l.flatMap(p => { const i = interest(p)?.band, f = influenceBand(p.influence); return i && f ? [[f, i] as [string, string]] : []; }),
      spreadTitle: 'Engagement today', spread: ENGAGEMENT.map(e => [e, l.filter(p => p.engagement === e).length]),
    };
  }
  if (kind === 'readiness') {
    const qs = bankOf(questions).filter(isScored);
    const l = (people as Participant[]).map(p => { const { score } = average([p], qs); return { level: score === null ? null : readyLevel(score, scoring), own: ownView(p) }; });
    return {
      title: 'Calculated readiness and own view', y: 'Calculated readiness', x: "People's own view", rows: [...READINESS].reverse(), cols: READINESS, cell: (y, x) => readyApproach(y as Readiness, x as Readiness),
      at: l.flatMap(p => (p.level && p.own ? [[p.level, p.own] as [string, string]] : [])),
      spreadTitle: 'Readiness today', spread: READINESS.map(r => [r, l.filter(p => p.level === r).length]),
    };
  }
  const l = people as Respondent[];
  return {
    title: 'Impact and readiness', y: 'Impact', x: 'Readiness', rows: BANDS, cols: READINESS, cell: (y, x) => approach(y as Band, x as typeof READINESS[number]),
    at: l.flatMap(p => { const o = overallImpact(p); return o && p.readiness ? [[o.band, p.readiness] as [string, string]] : []; }),
    spreadTitle: 'Readiness today', spread: READINESS.map(r => [r, l.filter(p => p.readiness === r).length]),
  };
}

/** Largest font size that fits the text in the box; the sizes are real points. */
const fit = (paras: string[], w: number, h: number, max: number, min = 7) => {
  let size = max;
  while (size > min && textHeight(paras, w, size) > h * 72) size -= 0.5;
  return size;
};
/** Splits items into pages by their estimated height in points. */
function paginate<T>(items: T[], height: (x: T) => number, max: number): T[][] {
  const pages: T[][] = [[]]; let used = 0;
  for (const x of items) {
    const h = height(x);
    if (used + h > max && pages[pages.length - 1].length) { pages.push([]); used = 0; }
    pages[pages.length - 1].push(x); used += h;
  }
  return pages;
}
const of = (title: string, i: number, n: number) => (n > 1 ? `${title} (${i + 1} of ${n})` : title);

/** Builds and saves the presentation. `list` holds the risk profiles of the survey's groups; at least one must be written. */
export async function exportSurveyPptx(kind: SurveyKind, name: string, people: SurveyPerson[], list: RiskProfile[], ctx: Context) {
  const sum = riskSummary(list);
  if (!sum) throw new Error('No risk profile has been written yet.');
  const { pptx, slide, titleSlide, save } = await createDeck(name);
  const groups = doneGroups(list), flagged = flaggedGroups(list), plan = planRows(list);
  const risks = groups.flatMap(g => g.risks), n = (l: RiskLevel) => risks.filter(r => r.level === l).length;
  const cnt = { High: n('High'), Medium: n('Medium'), Low: n('Low') };
  const pill = (s: any, level: RiskLevel, x: number, y: number, w = 0.95) => {
    s.addShape(pptx.ShapeType.roundRect, { x, y, w, h: 0.34, rectRadius: 0.17, fill: { color: C[RAG[level]] }, line: { color: C[RAG[level]] } });
    s.addText(level, { x, y, w, h: 0.34, fontFace: FONT, fontSize: fs(10), bold: true, color: ON[RAG[level]], align: 'center', valign: 'middle', margin: 0 });
  };

  // 1. Title: the overall temperature and one gauge per risk
  {
    const s = titleSlide(SURVEY_LABEL[kind].toUpperCase() + ' REVIEW', `${plural(sum.people, 'person', 'people')} in ${plural(sum.groups, 'group')}`, 'TEMPERATURE OVERALL AND PER RISK');
    const cards = [{ label: 'Overall', score: sum.score, note: plural(sum.groups, 'group') }, ...sum.themes.slice(0, 6).map(t => ({ label: t.theme, score: t.score, note: `In ${t.groups} of ${plural(sum.groups, 'group')}` }))];
    const gap = 0.2, cw = Math.min(2.8, (W - 1.6 - gap * (cards.length - 1)) / cards.length), y = 4.15;
    for (const [i, c] of cards.entries()) {
      const x = 0.8 + i * (cw + gap), level = scoreLevel(c.score), gw = Math.min(2, cw - 0.3), gh = gw * 310 / 600, top = y + 0.22 + (1.03 - gh);
      s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: 2.75, rectRadius: 0.12, fill: { color: SLATE.card }, line: { color: i ? SLATE.line : 'FFFFFF' } });
      s.addImage({ data: await gaugePng(c.score), x: x + (cw - gw) / 2, y: top, w: gw, h: gh });
      s.addText(c.score.toFixed(1), { x, y: y + 1.2, w: cw, h: 0.42, fontFace: FONT, fontSize: fs(22), bold: true, color: 'FFFFFF', align: 'center', margin: 0 });
      s.addText([{ text: '● ', options: { color: ON_SLATE[RAG[level]] } }, { text: `${level} risk`, options: { color: SLATE.mut } }], { x, y: y + 1.6, w: cw, h: 0.3, fontFace: FONT, fontSize: fs(11), align: 'center', margin: 0 });
      s.addText(c.label, { x: x + 0.06, y: y + 1.9, w: cw - 0.12, h: 0.5, fontFace: FONT, fontSize: fs(cw < 2 ? 11.5 : 15), bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      s.addText(c.note, { x, y: y + 2.42, w: cw, h: 0.26, fontFace: FONT, fontSize: fs(9.5), color: SLATE.mut, align: 'center', margin: 0 });
    }
  }

  // 2. Headline: who was asked and what it shows
  {
    const parts = [cnt.High && `${cnt.High} High`, cnt.Medium && `${cnt.Medium} Medium`].filter(Boolean).join(' and ');
    const s = slide('Headline', parts ? `${parts} ${cnt.High + cnt.Medium === 1 ? 'risk needs' : 'risks need'} action` : 'No High or Medium risks found');
    s.addText(`The overall risk to the project is ${sum.level.toLowerCase()}, at ${sum.score.toFixed(1)} on a scale from 1 (high risk) to 5 (low risk)`,
      { x: 0.6, y: 1.3, w: 12, h: 0.35, fontFace: FONT, fontSize: fs(14), color: C.mut });
    const cards: [string, string[]][] = [
      ['Survey', [SURVEY_LABEL[kind], `${plural(sum.people, 'person', 'people')} answered`, ...(sum.waitingGroups ? [`${plural(sum.waitingGroups, 'more group')} waiting for a profile`] : [])]],
      ['Groups covered', [...groups.slice(0, 7).map(groupTitle), ...(groups.length > 7 ? [`and ${groups.length - 7} more`] : [])]],
      ['Main risks', sum.themes.slice(0, 6).map(t => `${t.theme}: ${t.level}`)],
    ];
    cards.forEach(([t, lines], i) => {
      const x = 0.6 + i * 4.1;
      s.addShape(pptx.ShapeType.roundRect, { x, y: 1.9, w: 3.9, h: 3.0, rectRadius: 0.15, fill: { color: C.card }, line: { color: C.line } });
      s.addText(t, { x: x + 0.25, y: 2.05, w: 3.4, h: 0.35, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
      if (lines.length) s.addText(lines.map((l, j) => ({ text: l, options: { breakLine: j < lines.length - 1, bold: !i && !j, color: !i && j ? C.mut : C.ink } })),
        { x: x + 0.25, y: 2.45, w: 3.4, h: 2.3, fontFace: FONT, fontSize: fit(lines, 3.4, 2.3, 13), valign: 'top', paraSpaceAfter: 3 });
    });
    s.addText('Risks found, by level', { x: 0.6, y: 5.2, w: 4, h: 0.3, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
    let x = 0.6;
    LEVELS.forEach((l, i) => {
      const w = (12.1 * cnt[l]) / (risks.length || 1), cx = 0.6 + i * 1.75;
      if (w) s.addShape(pptx.ShapeType.rect, { x, y: 5.55, w, h: 0.32, fill: { color: C[RAG[l]] }, line: { color: C[RAG[l]] } });
      x += w;
      s.addShape(pptx.ShapeType.roundRect, { x: cx, y: 6.0, w: 1.6, h: 0.9, rectRadius: 0.12, fill: { color: C.card }, line: { color: C.line } });
      s.addText(String(cnt[l]), { x: cx + 0.15, y: 6.05, w: 1.3, h: 0.5, fontFace: FONT, fontSize: fs(24), bold: true, color: TEXT[l] });
      s.addText(l, { x: cx + 0.15, y: 6.52, w: 1.3, h: 0.3, fontFace: FONT, fontSize: fs(11), color: C.mut });
    });
  }

  // 3. Overview: groups × risks
  if (sum.themes.length) {
    const themes = sum.themes.map(t => t.theme), first = 3.2, per = 8;
    for (let i = 0; i < groups.length; i += per) {
      const s = slide('Temperature', of('Overview by group and risk', i / per, Math.ceil(groups.length / per)));
      const head = ['Group', 'Overall', ...themes].map((t, k) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: k === 1 ? C.dark : C.phase }, align: k ? 'center' as const : 'left' as const } }));
      const cell = (l?: RiskLevel, bold = true) => (l ? { text: l, options: { bold, color: TEXT[l], align: 'center' as const, fill: { color: TINT[RAG[l]] } } } : { text: '–', options: { color: C.mut, align: 'center' as const, fill: { color: C.card } } });
      const body = groups.slice(i, i + per).map(g => [
        { text: [{ text: groupTitle(g), options: { bold: true, color: C.ink, breakLine: true } }, { text: groupPlace(g), options: { color: C.mut } }], options: { fill: { color: C.card } } },
        cell(g.level), ...themes.map(t => cell(LEVELS.find(l => g.risks.some(r => r.theme === t && r.level === l)))),
      ]);
      s.addTable([head, ...body] as any, { x: 0.6, y: 1.45, w: W - 1.2, colW: [first, ...Array(themes.length + 1).fill((W - 1.2 - first) / (themes.length + 1))], rowH: 0.55,
        fontFace: FONT, fontSize: fs(themes.length > 4 ? (kind === 'readiness' ? 9 : 10.5) : 12), valign: 'middle', border: { type: 'solid', pt: 1, color: C.line } });
      s.addText('Each cell shows the level of that risk in the group. A dash means the interviews did not point to it.', { x: 0.6, y: 6.7, w: 12, h: 0.3, fontFace: FONT, fontSize: fs(10), color: C.mut });
    }
  }

  // 4. Where the people interviewed stand, as counts only
  const grid = surveyGrid(kind, people, ctx);
  if (grid.at.length >= MIN_PEOPLE) {
    const s = slide(SURVEY_LABEL[kind], grid.title), cw = 2.35, ch = 1.35, x0 = 1.9, y0 = 1.6;
    grid.rows.forEach((r, i) => {
      s.addText(r, { x: 0.6, y: y0 + i * (ch + 0.1), w: 1.2, h: ch, fontFace: FONT, fontSize: fs(12), color: C.mut, align: 'right', valign: 'middle' });
      grid.cols.forEach((c, j) => {
        const k = grid.at.filter(a => a[0] === r && a[1] === c).length, x = x0 + j * (cw + 0.1), y = y0 + i * (ch + 0.1);
        s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h: ch, rectRadius: 0.1, fill: { color: k ? 'DCEBE8' : C.card }, line: { color: C.line } });
        s.addText(grid.cell(r, c), { x, y: y + 0.12, w: cw, h: 0.3, fontFace: FONT, fontSize: fs(10.5), color: C.mut, align: 'center', margin: 0 });
        s.addText(k ? String(k) : '–', { x, y: y + 0.45, w: cw, h: 0.7, fontFace: FONT, fontSize: fs(26), bold: true, color: k ? C.teal : C.mut, align: 'center', valign: 'middle', margin: 0 });
      });
    });
    grid.cols.forEach((c, j) => s.addText(c, { x: x0 + j * (cw + 0.1), y: 5.95, w: cw, h: 0.3, fontFace: FONT, fontSize: fs(12), color: C.mut, align: 'center' }));
    s.addText(`${grid.y} (rows) by ${grid.x.toLowerCase()} (columns), in number of people`, { x: x0, y: 6.3, w: 7.3, h: 0.3, fontFace: FONT, fontSize: fs(11), color: C.mut, align: 'center' });
    s.addText(grid.spreadTitle, { x: 9.6, y: 1.55, w: 3.1, h: 0.35, fontFace: FONT, fontSize: fs(13), bold: true, color: C.teal });
    grid.spread.forEach(([l, k], i) => {
      const y = 2.0 + i * 0.75;
      s.addShape(pptx.ShapeType.roundRect, { x: 9.6, y, w: 3.1, h: 0.62, rectRadius: 0.1, fill: { color: C.card }, line: { color: C.line } });
      s.addText(l, { x: 9.8, y, w: 2, h: 0.62, fontFace: FONT, fontSize: fs(13), color: C.ink, valign: 'middle', margin: 0 });
      s.addText(String(k), { x: 11.7, y, w: 0.8, h: 0.62, fontFace: FONT, fontSize: fs(18), bold: true, color: C.teal, align: 'right', valign: 'middle', margin: 0 });
    });
  }

  // Business readiness only: the result per section and the go-live check. A section answered by too few people gets no score.
  if (kind === 'readiness') {
    const bank = bankOf(ctx.questions), l = people as Participant[], res = readinessResult(l, bank, ctx.scoring);
    if (res.score !== null && res.people >= MIN_PEOPLE) {
      const s = slide(SURVEY_LABEL[kind], `Ready to go live? ${res.goLive ? 'Yes' : 'Not yet'}`);
      const KEY: Record<Readiness, Rag> = { Ready: 'G', 'Partly ready': 'A', 'Not ready': 'R' };
      s.addText(`Overall readiness is ${res.score.toFixed(1)} of 5 and ${res.must.green} of ${res.must.total} must-have questions are Green. Both need to be Green.`, { x: 0.6, y: 1.28, w: 12, h: 0.35, fontFace: FONT, fontSize: fs(13), color: C.mut, valign: 'middle' });
      const head = ['Section', 'Average', 'Status', 'Must-have questions Green'].map((t, i) => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: C.dark }, align: i ? 'center' as const : 'left' as const } }));
      const body = scoredSections(bank).map(({ title, qs }) => {
        const x = average(l, qs), must = qs.filter(q => rulesOf(q).must), few = x.score === null || x.people < MIN_PEOPLE;
        const card = (text: string, align: 'left' | 'center' = 'center') => ({ text, options: { align, fill: { color: C.card } } });
        if (few) return [card(title, 'left'), card('–'), card('Too few answers'), card('–')];
        const level = readyLevel(x.score!, ctx.scoring), k = KEY[level], ok = must.filter(q => { const a = average(l, [q]).score; return a !== null && readyLevel(a, ctx.scoring) === 'Ready'; }).length;
        return [card(title, 'left'), card(x.score!.toFixed(1)), { text: level, options: { bold: true, align: 'center' as const, color: ON[k], fill: { color: C[k] } } }, card(must.length ? `${ok} of ${must.length}` : '–')];
      });
      s.addTable([head, ...body] as any, { x: 0.6, y: 1.8, w: W - 1.2, colW: [5.6, 1.6, 2.2, W - 1.2 - 9.4], rowH: 0.46, fontFace: FONT, fontSize: fs(12), color: C.ink, valign: 'middle', border: { type: 'solid', pt: 1, color: C.line } });
    }
  }

  // 5. Detail per group
  for (const g of groups) {
    const s = slide('Temperature per group', clip(groupTitle(g), 60));
    s.addText(`${groupPlace(g)} · based on ${plural(g.written_responses || 0, 'person', 'people')}`, { x: 0.6, y: 1.28, w: 10, h: 0.35, fontFace: FONT, fontSize: fs(13), color: C.mut, valign: 'middle' });
    s.addShape(pptx.ShapeType.roundRect, { x: 0.6, y: 1.8, w: 5.7, h: 5.0, rectRadius: 0.15, fill: { color: C.card }, line: { color: C.line } });
    s.addImage({ data: await gaugePng(gaugeScore(g.level), '#1F2A29'), x: 0.9, y: 2.0, w: 1.8, h: 0.93 });
    s.addText('Overall', { x: 3.0, y: 2.0, w: 3, h: 0.35, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal, margin: 0 });
    pill(s, g.level, 3.0, 2.42, 1.1);
    const text = [g.summary || '', ...(g.gaps ? ['Not covered by the interviews', g.gaps] : [])];
    s.addText(text.map((t, i) => ({ text: t, options: { breakLine: i < text.length - 1, bold: i === 1, color: i === 1 ? C.teal : i ? C.mut : C.ink } })),
      { x: 0.8, y: 3.1, w: 5.3, h: 3.6, fontFace: FONT, fontSize: fit(text, 5.3, 3.5, 12), valign: 'top', paraSpaceAfter: 4 });
    s.addText('Risks to the project', { x: 6.7, y: 1.75, w: 6, h: 0.35, fontFace: FONT, fontSize: fs(12), bold: true, color: C.teal });
    if (!g.risks.length) s.addText('The interviews did not point to a specific risk.', { x: 6.7, y: 2.2, w: 6, h: 0.4, fontFace: FONT, fontSize: fs(12), color: C.mut });
    LEVELS.flatMap(l => g.risks.filter(r => r.level === l)).forEach((r, i) => {
      const k = RAG[r.level], y = 2.2 + i * 0.77;
      s.addShape(pptx.ShapeType.roundRect, { x: 6.7, y, w: 6.0, h: 0.67, rectRadius: 0.08, fill: { color: C[k] }, line: { color: C[k] } });
      s.addText([{ text: r.theme, options: { bold: true, breakLine: true, fontSize: fs(12.5) } }, { text: `${r.level} risk · ${SPREAD[r.spread]}`, options: { fontSize: fs(10) } }],
        { x: 6.9, y, w: 5.6, h: 0.67, fontFace: FONT, color: ON[k], valign: 'middle', margin: 0 });
    });
  }

  // 6. Plan: every suggested action
  if (plan.length) {
    const colW = [0.4, 5.5, 2.75, 0.95, 1.4, 1.13], size = fs(10);
    // Cells have about 0.2 in of margins, which textHeight's own allowance covers.
    const rowPt = (r: typeof plan[number]) => Math.max(33, ...[[r.action, colW[1]], [groupTitle(r.group), colW[2]], [r.owner, colW[4]], [r.timing, colW[5]]].map(([t, w]) => textHeight([t as string], w as number, size)));
    const pages = paginate(plan.map((r, i) => ({ ...r, i })), rowPt, 4.95 * 72);
    pages.forEach((rows, pi) => {
      const s = slide('Plan', of(cnt.High || cnt.Medium ? 'Plan to address High and Medium risks' : 'Plan to lower the risk', pi, pages.length));
      const head = ['#', 'Action', 'Group', 'Group risk', 'Owner', 'Target'].map(t => ({ text: t, options: { bold: true, color: 'FFFFFF', fill: { color: C.dark } } }));
      const body = rows.map(r => { const l = r.group.level, card = (text: string) => ({ text, options: { fill: { color: C.card } } });
        return [card(String(r.i + 1)), card(r.action), card(groupTitle(r.group)), { text: l, options: { bold: true, color: ON[RAG[l]], fill: { color: C[RAG[l]] }, align: 'center' } }, card(r.owner), card(r.timing)]; });
      s.addTable([head, ...body] as any, { x: 0.6, y: 1.45, w: colW.reduce((a, b) => a + b, 0), colW, fontFace: FONT, fontSize: size, color: C.ink, valign: 'middle', rowH: 0.4, border: { type: 'solid', pt: 1, color: C.line } });
    });
  }

  // 7. Recommendations: what was found in each group and what to do about it; a long group continues on the next slide
  {
    const textH = 4.1;
    const pages = flagged.flatMap(g => {
      const found = LEVELS.flatMap(l => g.risks.filter(r => r.level === l)).map(r => ({ text: `${r.theme} (${r.level}): ${r.finding}`, color: TEXT[r.level] }));
      const acts = g.actions.map((a, i) => ({ i, text: `${a.action}${[a.owner, a.timing].some(Boolean) ? ` (${[a.owner, a.timing && a.timing.charAt(0).toLowerCase() + a.timing.slice(1)].filter(Boolean).join(', ')})` : ''}` }));
      // As large as fits on one slide; a long group keeps the smallest size and continues on the next one.
      const size = Math.min(fit(found.map(x => x.text), 5.6, textH, 12, fs(10)), fit(acts.map(x => x.text), 5.8, textH, 12, fs(10)));
      const h = (w: number) => (x: { text: string }) => textHeight([x.text], w, size) - 6;
      const f = paginate(found, h(5.6), textH * 72), a = paginate(acts, h(5.8), textH * 72);
      return Array.from({ length: Math.max(f.length, a.length) }, (_, i) => ({ g, size, more: i > 0, found: f[i] || [], acts: a[i] || [] }));
    });
    pages.forEach(({ g, size, more, found, acts }, pi) => {
      const s = slide('Recommendations · AI-written', of('Specific actions', pi, pages.length)), y = 1.45, h = 5.4, k = RAG[g.level];
      s.addShape(pptx.ShapeType.roundRect, { x: 0.6, y, w: W - 1.2, h, rectRadius: 0.12, fill: { color: C.card }, line: { color: C.line } });
      s.addShape(pptx.ShapeType.rect, { x: 0.6, y: y + 0.12, w: 0.09, h: h - 0.24, fill: { color: C[k] }, line: { color: C[k] } });
      pill(s, g.level, 0.9, y + 0.18);
      s.addText(clip(groupTitle(g), 60) + (more ? ' (continued)' : ''), { x: 1.95, y: y + 0.12, w: 6.6, h: 0.45, fontFace: FONT, fontSize: fs(15), bold: true, color: C.ink, valign: 'middle' });
      s.addText(groupPlace(g), { x: 1.95, y: y + 0.52, w: 6.4, h: 0.3, fontFace: FONT, fontSize: fs(10), color: C.mut });
      s.addText(`Review: ${REVIEW[g.level].toLowerCase()}`, { x: 8.6, y: y + 0.12, w: 4.0, h: 0.45, fontFace: FONT, fontSize: fs(10), color: C.teal, bold: true, align: 'right', valign: 'middle' });
      s.addText('What we found', { x: 0.9, y: y + 0.85, w: 5.6, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.ink });
      if (found.length) s.addText(found.map((x, i) => ({ text: x.text, options: { breakLine: i < found.length - 1, bullet: { indent: 10 }, color: x.color } })), { x: 0.9, y: y + 1.13, w: 5.6, h: textH, fontFace: FONT, fontSize: size, valign: 'top', paraSpaceAfter: 3 });
      s.addText('Recommended actions', { x: 6.8, y: y + 0.85, w: 5.8, h: 0.3, fontFace: FONT, fontSize: fs(11), bold: true, color: C.ink });
      if (acts.length) s.addText(acts.map((x, i) => ({ text: x.text, options: { breakLine: i < acts.length - 1, bullet: { type: 'number' as const, numberStartAt: acts[0].i + 1, indent: 14 } } })),
        { x: 6.8, y: y + 1.13, w: 5.8, h: textH, fontFace: FONT, fontSize: size, color: C.ink, valign: 'top', paraSpaceAfter: 3 });
    });
  }

  // 8. Next steps
  {
    const high = groups.filter(g => g.level === 'High').length, med = groups.filter(g => g.level === 'Medium').length;
    const s = slide('Next steps', flagged.length ? 'Lowering the temperature' : 'Keeping the risk low');
    const steps = [
      plan.length ? `Confirm owners and target dates for the ${plural(plan.length, 'action')} within one week.` : '',
      high ? `Review the ${plural(high, 'group')} at high risk weekly at the steering meeting.` : '',
      med ? `Review the ${plural(med, 'group')} at medium risk every two weeks.` : '',
      sum.waitingGroups ? `Complete the interviews and profiles for the ${plural(sum.waitingGroups, 'group')} still waiting.` : '',
      `Repeat the ${SURVEY_LABEL[kind]} before the next gate to see if the temperature has changed.`,
    ].filter(Boolean);
    steps.forEach((t, i) => {
      const y = 1.6 + i * 1.0;
      s.addShape(pptx.ShapeType.ellipse, { x: 0.6, y, w: 0.6, h: 0.6, fill: { color: C.teal }, line: { color: C.teal } });
      s.addText(String(i + 1), { x: 0.6, y, w: 0.6, h: 0.6, fontFace: FONT, fontSize: fs(16), bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      s.addText(t, { x: 1.45, y, w: 11, h: 0.6, fontFace: FONT, fontSize: fs(16), color: C.ink, valign: 'middle' });
    });
  }
  await save();
}
