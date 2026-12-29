import type { Deliverable, Question, Questionnaire, Rag, Score } from './types';

export const PHASES = ['Scoping', 'High Level Design', 'Detailed Design', 'Build', 'Test', 'Implement', 'Support'];
export const AREAS = ['Project Management', 'Implementation', 'Business Solutions', 'Technology'];
export const ROW_ORDER = ['Business Solutions', 'Technology', 'Implementation', 'Project Management'];
export const AREA_LABEL: Record<string, string> = {};
export const areaLabel = (a: string) => AREA_LABEL[a] || a;
export const PHASE_COL: Record<string, string> = {
  Scoping: 'A. Planning & Scoping', 'High Level Design': 'B. High Level Design', 'Detailed Design': 'C. Detailed Design',
  Build: 'D. Build', Test: 'E. Test', Implement: 'F. Implement', Support: 'G. Support',
};
export const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi'];
export const RAG_NAME: Record<Rag, string> = { R: 'Red', A: 'Amber', G: 'Green' };
export const SCORE_RAG: Record<Score, Rag> = { 1: 'R', 3: 'A', 5: 'G' };

export const DOMAINS: { id: number; n: string; f: (g: Deliverable) => boolean }[] = [
  { id: 1, n: 'Steering Committee', f: g => g.ar === 'Project Management' && /governance|charter|benefit/i.test(g.d) },
  { id: 2, n: 'Project Management or Project Management Office (PMO)', f: g => g.sub === 'Project Management' },
  { id: 3, n: 'Organizational and People Change', f: g => g.sub === 'People and Organizational Change' && !/train/i.test(g.d) },
  { id: 5, n: 'Business Process', f: g => g.sub === 'Process and Design' || g.sub === 'Solution Architecture' },
  { id: 6, n: 'Information Management and Reporting', f: g => g.sub === 'Reporting and Information Management' },
  { id: 7, n: 'Data Management', f: g => g.sub === 'Data Management' },
  { id: 8, n: 'IT Infrastructure', f: g => g.sub === 'Infrastructure' },
  { id: 9, n: 'IT application and system development', f: g => g.sub === 'Configuration and Development' },
  { id: 10, n: 'Testing', f: g => g.sub === 'Test' },
  { id: 11, n: 'Security and Access Controls', f: g => g.sub === 'Security and Controls' },
  { id: 12, n: 'Training', f: g => g.sub === 'People and Organizational Change' && /train/i.test(g.d) },
  { id: 13, n: 'Support Organization', f: g => g.sub === 'Service Introduction' },
];

export interface Bank { questions: Question[]; byId: Map<number, Question>; groups: Deliverable[]; subs: (area: string) => string[] }

export function buildBank(questions: Question[]): Bank {
  const qs = questions.filter(q => q.active !== false);
  const groups: Deliverable[] = [], gm = new Map<string, Deliverable>();
  for (const q of qs) {
    const k = [q.ph, q.ar, q.sub, q.d].join('|');
    let g = gm.get(k);
    if (!g) { g = { i: groups.length, k, ph: q.ph, ar: q.ar, sub: q.sub, d: q.d, qs: [] }; gm.set(k, g); groups.push(g); }
    g.qs.push(q.id);
  }
  const subCache = new Map<string, string[]>();
  return {
    questions: qs,
    byId: new Map(qs.map(q => [q.id, q])),
    groups,
    subs: a => {
      if (!subCache.has(a)) subCache.set(a, [...new Set(groups.filter(g => g.ar === a).map(g => g.sub))]);
      return subCache.get(a)!;
    },
  };
}

export function selectGroups(bank: Bank, q: Pick<Questionnaire, 'survey_type' | 'phases' | 'domains'>): Deliverable[] {
  if (q.survey_type === 'e2e') return bank.groups;
  const ph = new Set(q.phases), dm = DOMAINS.filter(d => q.domains.includes(d.id));
  return bank.groups.filter(g => ph.has(g.ph) && dm.some(d => d.f(g)));
}

/** What the results cover: the questionnaire's scope, plus any deliverable already answered before the scope was narrowed in Setup.
 *  The gauges, grid, wheel, observations and exports all use this, so they always agree. */
export function resultGroups(bank: Bank, q: Pick<Questionnaire, 'survey_type' | 'phases' | 'domains' | 'answers'>): Deliverable[] {
  const scope = new Set(selectGroups(bank, q).map(g => g.k));
  return bank.groups.filter(g => scope.has(g.k) || g.qs.some(i => q.answers[i]));
}

export interface Scoring { greenMin: number; redMax: number }

export function status(g: Deliverable, answers: Record<string, Score>, s: Scoring): Rag | null {
  const v = g.qs.map(i => answers[i]).filter(Boolean) as number[];
  if (!v.length) return null;
  const a = v.reduce((x, y) => x + y, 0) / v.length;
  return a >= s.greenMin ? 'G' : a <= s.redMax ? 'R' : 'A';
}

export function statusText(g: Deliverable, answers: Record<string, Score>, s: Scoring): string {
  const v = g.qs.map(i => answers[i]).filter(Boolean) as number[], st = status(g, answers, s);
  if (!st) return 'Not scored';
  return `${RAG_NAME[st]} · ${v.reduce((x, y) => x + y, 0)}/${g.qs.length * 5}${v.length < g.qs.length ? ' (partial)' : ''}`;
}

export function progress(groups: Deliverable[], answers: Record<string, Score>) {
  const total = groups.reduce((n, g) => n + g.qs.length, 0);
  const done = groups.reduce((n, g) => n + g.qs.filter(i => answers[i]).length, 0);
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}

export function ragCounts(groups: Deliverable[], answers: Record<string, Score>, s: Scoring) {
  const c = { R: 0, A: 0, G: 0, N: 0 };
  for (const g of groups) { const st = status(g, answers, s); c[st || 'N']++; }
  return c;
}
