// Stakeholder Survey: an interview guide per stakeholder plus a 9/5/1 scoring of Impact, Accountability and Influence.
// Interest is derived (Impact × Accountability). Engagement records where the stakeholder stands today.

export type Level = 9 | 5 | 1;
export const ENGAGEMENT = ['Unaware', 'Resistant', 'Neutral', 'Supportive', 'Leading'] as const;
export type Engagement = typeof ENGAGEMENT[number];

/** Someone interviewed in any of the user surveys. */
export interface SurveyPerson {
  id: string;
  name: string;
  role: string;
  /** Work email; links the interview to the employee record. */
  email?: string;
  /** Interview answers by question id ("1" … "14", "other"). */
  answers: Record<string, string>;
  /** Set when the interview is completed; the answers are then read-only until it is reopened. */
  completed_at?: string | null;
}

export interface Stakeholder extends SurveyPerson {
  impact?: Level;
  accountability?: Level;
  influence?: Level;
  engagement?: Engagement;
}

export interface StakeholderSurvey {
  id: string;
  user_id: string;
  owner_email?: string;
  name: string;
  stakeholders: Stakeholder[];
  created_at: string;
  updated_at: string;
}

/** The assessed factors, with what each level means. */
export const FACTORS: { k: 'impact' | 'accountability' | 'influence'; label: string; how: string; levels: Record<Level, string> }[] = [
  { k: 'impact', label: 'Impact', how: 'How much the project affects the stakeholder.', levels: { 9: 'Significant', 5: 'Measurable', 1: 'Minor' } },
  { k: 'accountability', label: 'Accountability', how: "How much responsibility the stakeholder's role carries in the project.", levels: { 9: 'Significant', 5: 'Measurable', 1: 'Minimal' } },
  { k: 'influence', label: 'Influence', how: "The stakeholder's potential or power to affect the project, positively or negatively.", levels: { 9: 'Strong', 5: 'Medium', 1: 'Weak' } },
];
export const LEVELS: Level[] = [9, 5, 1];

export type Band = 'High' | 'Medium' | 'Low';
/** Interest = Impact × Accountability: 81 or 45 = High; 25 or 9 = Medium; 5 or 1 = Low. */
export function interest(s: Pick<Stakeholder, 'impact' | 'accountability'>): { score: number; band: Band } | null {
  if (!s.impact || !s.accountability) return null;
  const score = s.impact * s.accountability;
  return { score, band: score >= 45 ? 'High' : score >= 9 ? 'Medium' : 'Low' };
}
export const influenceBand = (v?: Level): Band | null => (v === 9 ? 'High' : v === 5 ? 'Medium' : v === 1 ? 'Low' : null);

/** Interview guide, grouped by section. */
export const SECTIONS: { t: string; qs: [string, string][] }[] = [
  { t: 'A. Background and context to the change initiative', qs: [
    ['1', 'What is your understanding of the project?'],
    ['2', 'What benefits do you expect from the implementation of the project?'],
    ['3', 'What do you consider to be the biggest challenges facing your area because of the project?'],
    ['4', 'What are the leadership qualities or traits that will make the project vision successful?'],
  ] },
  { t: 'B. Other initiatives and projects', qs: [
    ['5', 'What other projects or initiatives are you (or your area of the business) involved in? What is the status of these projects?'],
    ['6', 'Are there any synergies between these other initiatives and the project?'],
    ['7', 'Do you feel you and your area of the business have received adequate information about the project? If not, what would you like to know and from whom?'],
    ['8', 'What do you see as your role in making the changes associated with the project happen?'],
    ['9', "What are your (or your area of the business') major concerns for the project?"],
    ['10', 'What are the barriers or "show stoppers" the project is likely to encounter?'],
  ] },
  { t: 'C. Managing change', qs: [
    ['11', 'If you could change three things about the way the company normally approaches change, what would they be?'],
    ['12', 'What three things would you consider the company does well in terms of managing change? Which should be maintained at all costs?'],
    ['13', 'What are the key messages about the project that need to be given to the company employees?'],
    ['14', 'What are the most effective methods for getting the project key messages across to the company employees?'],
  ] },
  { t: 'D. Any other questions or comments?', qs: [['other', 'Any other questions or comments?']] },
];
export const QUESTION_COUNT = SECTIONS.reduce((n, s) => n + s.qs.length, 0);

/** The user surveys. Each has its own question bank. */
export type SurveyKind = 'stakeholder' | 'change_impact' | 'readiness';
export const SURVEY_LABEL: Record<SurveyKind, string> = { stakeholder: 'Stakeholder Survey', change_impact: 'Change Impact Survey', readiness: 'Business Readiness Survey' };

/** One editable interview question (table public.survey_questions). Answers are stored by id, so rewording a question keeps its answers. */
export interface SurveyQuestion { id: string; survey: SurveyKind; section: string; ord: number; q: string; active: boolean; rules?: QuestionRules | null }
/** How a Business Readiness question is asked and counted; the other surveys have no rules. See readinessQuestions.ts. */
export interface QuestionRules { managers?: boolean; must?: boolean; open?: boolean; from?: string; step?: string }
/** The built-in guide, used until the bank is loaded and as the seed. */
export const DEFAULT_QUESTIONS: SurveyQuestion[] = SECTIONS.flatMap((sec, si) => sec.qs.map(([id, q], qi) => ({ id, survey: 'stakeholder' as const, section: sec.t, ord: (si + 1) * 100 + qi + 1, q, active: true })));
export type Section = { t: string; qs: [string, string][] };
/** One survey's active questions grouped by section, in order. */
export function sectionsFrom(list: SurveyQuestion[], survey: SurveyKind): Section[] {
  const out: Section[] = [];
  for (const q of [...list].filter(x => x.survey === survey && x.active).sort((a, b) => a.ord - b.ord)) {
    let sec = out.find(x => x.t === q.section);
    if (!sec) { sec = { t: q.section, qs: [] }; out.push(sec); }
    sec.qs.push([q.id, q.q]);
  }
  return out;
}

/** Where a stakeholder sits on the Interest × Influence grid, and what that calls for. */
export function strategy(i: Band, f: Band): string {
  if (f === 'High' && i === 'High') return 'Manage closely';
  if (f === 'High') return 'Keep satisfied';
  if (i === 'High') return 'Keep informed';
  if (f === 'Medium' && i === 'Medium') return 'Consult and involve';
  return 'Monitor';
}

export const scored = (s: Stakeholder) => !!(s.impact && s.accountability && s.influence && s.engagement);
/** What is wrong with the person's name or email, or null. */
export function contactProblem(p: SurveyPerson): string | null {
  if (!p.name.trim()) return 'Add a name';
  if (p.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) return 'Check the email';
  return null;
}
/** What is still needed before an interview can be completed, or null. */
export function missingToComplete(s: Stakeholder): string | null {
  const contact = contactProblem(s);
  if (contact) return contact;
  if (!scored(s)) return 'Score impact, accountability, influence and engagement';
  if (!answeredCount(s)) return 'Fill in at least one interview answer';
  return null;
}
export const answeredCount = (s: SurveyPerson, ids?: string[]) => Object.entries(s.answers || {}).filter(([k, v]) => v.trim() && (!ids || ids.includes(k))).length;
