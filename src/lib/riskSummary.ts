// One overall picture of project risk across all groups, worked out from the anonymous group profiles only.
// Groups that are still hidden (too few answers) take no part in it, so it can't give anything away about them.
import type { SurveyKind } from './stakeholder';
import type { AiAction, Employee, RiskGroup, RiskProfile } from './types';

export const groupPlace = (g: RiskGroup) => [g.region, g.sub_region].filter(Boolean).join(', ');
export const groupTitle = (g: RiskGroup) => [g.team, g.department].filter(Boolean).join(', ') || groupPlace(g);
const groupKey = (g: RiskGroup) => JSON.stringify([g.team, g.department, g.region, g.sub_region]);
/** The profiles of the groups that the people with these emails belong to. */
export function profilesFor(all: RiskProfile[], survey: SurveyKind, employees: Employee[], emails: string[]) {
  const here = new Set(emails.map(e => e.trim().toLowerCase()));
  const mine = new Set(employees.filter(e => here.has(e.email.toLowerCase())).map(groupKey));
  return all.filter(r => r.survey === survey && mine.has(groupKey(r)));
}

export type RiskLevel = 'High' | 'Medium' | 'Low';
export const LEVELS: RiskLevel[] = ['High', 'Medium', 'Low'];
const POINTS: Record<RiskLevel, number> = { High: 3, Medium: 2, Low: 1 };

/** Risk on the questionnaire's 1 to 5 gauge scale, where 1 is red and 5 is green: High = 1, Medium = 3, Low = 5. */
export const gaugeScore = (level: RiskLevel) => 7 - 2 * POINTS[level];
/** The level an average gauge score stands for. */
export const scoreLevel = (score: number): RiskLevel => (score <= 2 ? 'High' : score <= 4 ? 'Medium' : 'Low');

export interface RiskSummary {
  level: RiskLevel;
  /** The average behind `level`, on the gauge scale. */
  score: number;
  people: number;
  groups: number;
  /** People and groups at each level. */
  spread: Record<RiskLevel, { people: number; groups: number }>;
  highGroups: RiskProfile[];
  /** Every risk theme found, the most serious and widespread first. `level` is its highest level in any group; `score` is the average
   *  over the groups where it was found, weighted by people, on the gauge scale. */
  themes: { theme: string; level: RiskLevel; score: number; groups: number; people: number }[];
  /** The first suggested action of the groups most at risk. */
  actions: { action: AiAction; group: RiskProfile }[];
  waitingGroups: number;
}

/** Null when no group has a profile yet. */
export function riskSummary(list: RiskProfile[]): RiskSummary | null {
  const done = list.filter((r): r is RiskProfile & { level: RiskLevel } => !!r.level)
    .sort((a, b) => POINTS[b.level] - POINTS[a.level] || (b.written_responses || 0) - (a.written_responses || 0));
  if (!done.length) return null;
  const size = (r: RiskProfile) => r.written_responses || 0;
  const people = done.reduce((n, r) => n + size(r), 0);
  // The average over everyone who answered, so a large group counts for more than a small one.
  const score = done.reduce((n, r) => n + gaugeScore(r.level) * size(r), 0) / people;
  const spread = Object.fromEntries(LEVELS.map(l => { const g = done.filter(r => r.level === l); return [l, { groups: g.length, people: g.reduce((n, r) => n + size(r), 0) }]; })) as RiskSummary['spread'];

  const themes = new Map<string, RiskSummary['themes'][number]>();
  for (const r of done) {
    for (const theme of new Set(r.risks.map(x => x.theme))) {
      const level = LEVELS.find(l => r.risks.some(x => x.theme === theme && x.level === l))!;
      const t = themes.get(theme);
      if (!t) themes.set(theme, { theme, level, score: gaugeScore(level), groups: 1, people: size(r) });
      else { t.score = (t.score * t.people + gaugeScore(level) * size(r)) / (t.people + size(r)); t.groups++; t.people += size(r); if (POINTS[level] > POINTS[t.level]) t.level = level; }
    }
  }
  return {
    level: scoreLevel(score), score,
    people, groups: done.length, spread,
    highGroups: done.filter(r => r.level === 'High'),
    themes: [...themes.values()].sort((a, b) => POINTS[b.level] - POINTS[a.level] || b.people - a.people || a.theme.localeCompare(b.theme)),
    actions: done.filter(r => r.level !== 'Low' && r.actions.length).slice(0, 3).map(group => ({ action: group.actions[0], group })),
    waitingGroups: list.length - done.length,
  };
}
