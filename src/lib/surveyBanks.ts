import { IMPACT_QUESTIONS } from './changeImpact';
import { READINESS_QUESTIONS } from './readinessQuestions';
import { DEFAULT_QUESTIONS, type SurveyQuestion } from './stakeholder';

/** Fills in the built-in questions for any survey whose bank has none saved. */
export const withDefaultBanks = (saved: SurveyQuestion[] | null): SurveyQuestion[] =>
  [DEFAULT_QUESTIONS, IMPACT_QUESTIONS, READINESS_QUESTIONS].flatMap(def => { const own = (saved || []).filter(q => q.survey === def[0].survey); return own.length ? own : def; });
