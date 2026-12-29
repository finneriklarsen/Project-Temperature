// Business Readiness Survey: how ready the business is to start using the solution. Each question is answered
// Yes, Partly, No, Don't know or Not applicable, and turned into the questionnaire's 1 to 5 scale. Managers get extra questions.
import type { Scoring } from './bank';
import { READINESS, type Readiness } from './changeImpact';
import { contactProblem, type QuestionRules, type SurveyPerson, type SurveyQuestion } from './stakeholder';

export const RATINGS = ['Yes', 'Partly', 'No', "Don't know", 'Not applicable'] as const;
export type Rating = typeof RATINGS[number];
/** Someone who does not know is not ready yet, so "Don't know" counts like "No". "Not applicable" is not counted. */
export const POINTS: Record<Rating, number | null> = { Yes: 5, Partly: 3, No: 1, "Don't know": 1, 'Not applicable': null };
export const PERSON_LEVELS = ['Employee', 'Manager'] as const;

export interface Participant extends SurveyPerson {
  level?: typeof PERSON_LEVELS[number];
  /** Rating by question id; `answers` holds the notes and the open answers. */
  ratings?: Record<string, Rating>;
}
export interface ReadinessSurvey {
  id: string;
  user_id: string;
  owner_email?: string;
  name: string;
  respondents: Participant[];
  created_at: string;
  updated_at: string;
}

/** The person's own overall view. It is compared with the calculated result, so it takes no part in it. */
export const OVERALL_ID = 'br-overall';
/** The survey's active questions, in order. */
export const bankOf = (all: SurveyQuestion[]) => all.filter(q => q.survey === 'readiness' && q.active).sort((a, b) => a.ord - b.ord);
export const rulesOf = (q: SurveyQuestion): QuestionRules => q.rules || {};
export const isScored = (q: SurveyQuestion) => !rulesOf(q).open && q.id !== OVERALL_ID;
/** Managers' questions are asked, and counted, only for managers. */
export const asked = (p: Participant, q: SurveyQuestion) => !rulesOf(q).managers || p.level === 'Manager';
export const isAnswered = (p: Participant, q: SurveyQuestion) => !!(rulesOf(q).open ? p.answers[q.id]?.trim() : p.ratings?.[q.id]);
export const mustOpen = (p: Participant, bank: SurveyQuestion[]) => bank.filter(q => rulesOf(q).must && asked(p, q) && !isAnswered(p, q));

/** The average over the counted answers of these people to these questions. */
export function average(people: Participant[], qs: SurveyQuestion[]): { score: number | null; people: number; counts: Record<Rating, number> } {
  const counts = Object.fromEntries(RATINGS.map(r => [r, 0])) as Record<Rating, number>;
  let sum = 0, n = 0, who = 0;
  for (const p of people) {
    let any = false;
    for (const q of qs) {
      const r = asked(p, q) ? p.ratings?.[q.id] : undefined;
      if (!r) continue;
      counts[r]++;
      const v = POINTS[r];
      if (v !== null) { sum += v; n++; any = true; }
    }
    if (any) who++;
  }
  return { score: n ? sum / n : null, people: who, counts };
}
export const readyLevel = (score: number, s: Scoring): Readiness => READINESS[score >= s.greenMin ? 2 : score <= s.redMax ? 0 : 1];
/** The person's own view as a readiness; null when not answered or not applicable. */
export function ownView(p: Participant): Readiness | null {
  const v = POINTS[p.ratings?.[OVERALL_ID] ?? 'Not applicable'];
  return v === null ? null : READINESS[(v - 1) / 2];
}

/** Scored questions per section; the section title without its letter names the theme, as in the risk profiles. */
export function scoredSections(bank: SurveyQuestion[]) {
  const out: { title: string; qs: SurveyQuestion[] }[] = [];
  for (const q of bank.filter(isScored)) {
    const title = q.section.replace(/^[A-Z]\.\s*/, '');
    const sec = out.find(x => x.title === title);
    if (sec) sec.qs.push(q); else out.push({ title, qs: [q] });
  }
  return out;
}

/** The whole survey: overall average, each rated question, and whether the business can go live. */
export function readinessResult(people: Participant[], bank: SurveyQuestion[], s: Scoring) {
  const all = average(people, bank.filter(isScored));
  const items = bank.filter(q => !rulesOf(q).open).map(q => ({ q, must: !!rulesOf(q).must, ...average(people, [q]) }));
  const green = (x: { score: number | null }) => x.score !== null && readyLevel(x.score, s) === 'Ready';
  const must = items.filter(x => x.must);
  return {
    ...all,
    must: { total: must.length, green: must.filter(green).length, unanswered: must.filter(x => x.score === null).length },
    /** Go-live needs a Green average and every must-have question Green. */
    goLive: all.score !== null && green(all) && must.every(green),
    /** What still needs work: must-have questions first, then the lowest average. Questions nobody answered are left out. */
    open: items.filter(x => x.score !== null && !green(x)).sort((a, b) => Number(b.must) - Number(a.must) || a.score! - b.score!),
  };
}

/** What the calculated readiness and the person's own view call for together. */
export function readyApproach(calculated: Readiness, own: Readiness): string {
  if (calculated === 'Ready') return own === 'Ready' ? 'Keep supported' : own === 'Partly ready' ? 'Reassure' : 'Ask what is missing';
  if (calculated === 'Partly ready') return own === 'Not ready' ? 'Support closely' : 'Close the gaps';
  return own === 'Ready' ? 'Explain the gaps' : 'Act first';
}

/** What is still needed before an interview can be completed, or null. */
export function readinessMissing(p: Participant, bank: SurveyQuestion[]): string | null {
  const n = mustOpen(p, bank).length;
  return contactProblem(p) || (!p.level ? 'Choose employee or manager' : null)
    || (n ? `Answer the ${n === 1 ? 'last must-have question' : `${n} open must-have questions`}` : null);
}
