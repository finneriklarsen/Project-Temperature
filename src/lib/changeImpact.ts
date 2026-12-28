// Change Impact Survey: what the change means for each person or area interviewed, in four impact types
// (People, Process, Technology, Policy), each rated 9/5/1. The overall impact is derived from the four ratings;
// readiness records how prepared the person's area is today.
import { DEFAULT_QUESTIONS, LEVELS, answeredCount, contactProblem, type Band, type Level, type SurveyPerson, type SurveyQuestion } from './stakeholder';

export const IMPACT_TYPES = [
  { k: 'people', label: 'People', theme: 'People and roles', how: 'Roles, jobs, skills, behavior and reporting lines.' },
  { k: 'process', label: 'Process', theme: 'Process', how: 'How the work is done, by whom, where and how often.' },
  { k: 'technology', label: 'Technology', theme: 'Technology', how: 'The tools, systems and information people use.' },
  { k: 'policy', label: 'Policy', theme: 'Policy and compliance', how: 'Policies, rules, procedures and compliance.' },
] as const;
export type ImpactType = typeof IMPACT_TYPES[number]['k'];
export const IMPACT_LEVELS: Record<Level, string> = { 9: 'Significant', 5: 'Measurable', 1: 'Minor or none' };

export const READINESS = ['Not ready', 'Partly ready', 'Ready'] as const;
export type Readiness = typeof READINESS[number];

export interface Respondent extends SurveyPerson, Partial<Record<ImpactType, Level>> { readiness?: Readiness }

export interface ChangeImpactSurvey {
  id: string;
  user_id: string;
  owner_email?: string;
  name: string;
  respondents: Respondent[];
  created_at: string;
  updated_at: string;
}

/** Bands meet halfway between two ratings: an average of 7 or more is High, 3 or more is Medium. */
export const impactBand = (avg: number): Band => (avg >= 7 ? 'High' : avg >= 3 ? 'Medium' : 'Low');
/** An average impact (9 significant to 1 minor) on the 1 (red) to 5 (green) gauge; the bands fall on the same colors as the risk gauges. */
export const impactGauge = (avg: number) => 5 - (avg - 1) / 2;
/** Overall impact = the average of the four ratings; null until all four are given. */
export function overallImpact(r: Respondent): { score: number; band: Band } | null {
  const v = IMPACT_TYPES.map(t => r[t.k]);
  if (v.some(x => !x)) return null;
  const score = (v as number[]).reduce((a, b) => a + b, 0) / v.length;
  return { score, band: impactBand(score) };
}
/** The average rating of one impact type over everyone who rated it, and how many people gave each rating. */
export function typeImpact(list: Respondent[], k: ImpactType) {
  const v = list.map(r => r[k]).filter((x): x is Level => !!x);
  if (!v.length) return null;
  const score = v.reduce((a, b) => a + b, 0) / v.length;
  return { score, band: impactBand(score), people: v.length, counts: LEVELS.map(l => v.filter(x => x === l).length) };
}

/** What an overall impact and a readiness call for together. */
export function approach(i: Band, r: Readiness): string {
  if (i === 'High') return r === 'Not ready' ? 'Act first' : r === 'Partly ready' ? 'Build readiness' : 'Keep supported';
  if (i === 'Medium') return r === 'Not ready' ? 'Build readiness' : r === 'Partly ready' ? 'Train and inform' : 'Keep informed';
  return r === 'Not ready' ? 'Keep informed' : 'Monitor';
}

export const impactScored = (r: Respondent) => !!(overallImpact(r) && r.readiness);
/** What is still needed before an interview can be completed, or null. */
export function impactMissing(r: Respondent): string | null {
  return contactProblem(r)
    || (!impactScored(r) ? 'Rate all four impact types and readiness' : null)
    || (!answeredCount(r) ? 'Fill in at least one interview answer' : null);
}

/** The built-in question bank, one section per impact type. Kept apart from the Stakeholder Survey's questions. */
export const IMPACT_SECTIONS: { t: string; qs: [string, string][] }[] = [
  { t: 'People', qs: [
    ['ci-1', 'Who are the impacted stakeholders of this change initiative? (i.e. business functions, roles, etc.)'],
    ['ci-2', 'Will the change impact any unionized job positions?'],
    ['ci-3', 'Will the change eliminate jobs?'],
    ['ci-4', 'Will the change create new jobs?'],
    ['ci-5', 'Will there be a migration of work from one area or role to another area or role?'],
    ['ci-6', 'Will job functions vary significantly across locations?'],
    ['ci-7', "How will roles and responsibilities change for an employee's job function?"],
    ['ci-8', 'Will this project affect executive leadership relationships (e.g. do they sit on boards, etc.)?'],
    ['ci-9', 'Is there a lack of leadership alignment?'],
    ['ci-10', 'How will management change, if any change?'],
    ['ci-11', 'How will the impacted stakeholders be expected to behave differently?'],
    ['ci-12', 'What behaviors need to change to enable success?'],
    ['ci-13', 'What new skills and knowledge are required for the future state?'],
    ['ci-14', 'What are the changes to skill and knowledge requirements?'],
    ['ci-15', 'Will a different behavior/mind-set be required to perform work after the change is implemented?'],
    ['ci-16', 'Are there cultural barriers to changing?'],
    ['ci-17', 'What are the changes to reporting structure and relationships, if any?'],
    ['ci-18', 'Will there be structural changes to the impacted business groups? (i.e. accountability, number of employees, etc.)'],
    ['ci-19', 'How will the change affect any customers, i.e. banks, etc.?'],
    ['ci-20', 'How will the change affect vendors, if any?'],
  ] },
  { t: 'Process', qs: [
    ['ci-21', 'How will current processes change, i.e. business, IT processes?'],
    ['ci-22', 'How will new processes be established and formalized?'],
    ['ci-23', 'Will the change be implemented in phases that will result in processes being done in different ways for a period of time?'],
    ['ci-24', 'Where does the process impact occur (e.g. changes to departments, changes to location, etc.)?'],
    ['ci-25', 'Which processes will be eliminated or added?'],
    ['ci-26', 'Will work that was once decentralized be centralized?'],
    ['ci-27', 'For process impacts, what are the changes to timing/frequency?'],
    ['ci-28', 'For process impacts, what are the changes to inputs/outputs?'],
    ['ci-29', 'For process impacts, what are the changes to metrics?'],
    ['ci-30', 'Will the change affect the accuracy or quality of work?'],
    ['ci-31', 'Is the process step/activity becoming automated (when the step was previously manual)?'],
    ['ci-32', 'Is the process step/activity becoming manual (when the step was previously automated)?'],
    ['ci-33', 'Are there any changes to who performs specific processes or process steps from where they are currently performed?'],
  ] },
  { t: 'Technology', qs: [
    ['ci-34', 'How are tools/systems impacted?'],
    ['ci-35', 'How will impacted people access information differently?'],
    ['ci-36', 'How will end-user tools be impacted?'],
    ['ci-37', 'Is there a need to acquire any new technology?'],
    ['ci-38', 'How will new tools/systems be handled?'],
    ['ci-39', 'Will the new technology trigger a need for changes and/or interactions to other systems?'],
    ['ci-40', 'How will the new technology impact IT support teams?'],
    ['ci-41', 'How will the new technology impact IT business users?'],
    ['ci-42', 'How will old tools/systems be retired?'],
    ['ci-43', 'Will existing tools/systems be used differently?'],
  ] },
  { t: 'Policy', qs: [
    ['ci-44', 'What updates are required to existing policies?'],
    ['ci-45', 'Will the change require a creation of new policy?'],
    ['ci-46', 'Will the change impact compliance with any government or regulatory requirements?'],
    ['ci-47', 'What rules will change in order to guide decisions and behaviors?'],
    ['ci-48', 'What procedures will change for completing tasks and processes?'],
    ['ci-49', 'How will non-compliance of policy be handled?'],
  ] },
];

export const IMPACT_QUESTIONS: SurveyQuestion[] = IMPACT_SECTIONS.flatMap((sec, si) => sec.qs.map(([id, q], qi) => ({ id, survey: 'change_impact' as const, section: sec.t, ord: (si + 1) * 100 + qi + 1, q, active: true })));

/** Fills in the built-in questions for any survey whose bank has none saved. */
export const withDefaultBanks = (saved: SurveyQuestion[] | null): SurveyQuestion[] =>
  [DEFAULT_QUESTIONS, IMPACT_QUESTIONS].flatMap(def => { const own = (saved || []).filter(q => q.survey === def[0].survey); return own.length ? own : def; });
