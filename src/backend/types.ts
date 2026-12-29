import type { AiRec, AppConfig, Employee, Profile, Question, Questionnaire, RiskGroup, RiskProfile } from '../lib/types';
import type { ChangeImpactSurvey } from '../lib/changeImpact';
import type { ReadinessSurvey } from '../lib/readiness';
import type { StakeholderSurvey, SurveyKind, SurveyQuestion } from '../lib/stakeholder';

export interface SignUpResult { needsConfirmation: boolean; demoCode?: string }

export interface Backend {
  mode: 'supabase' | 'demo';
  // auth
  getProfile(): Promise<Profile | null>;
  onAuthChange(cb: (p: Profile | null) => void): () => void;
  signUp(email: string, password: string, fullName: string): Promise<SignUpResult>;
  verifyEmail(email: string, code: string): Promise<void>;
  resendConfirmation(email: string): Promise<{ demoCode?: string }>;
  signIn(email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  // questionnaires
  listQuestionnaires(all?: boolean): Promise<Questionnaire[]>;
  saveQuestionnaire(q: Questionnaire): Promise<Questionnaire>;
  deleteQuestionnaire(id: string): Promise<void>;
  // stakeholder surveys
  listStakeholderSurveys(): Promise<StakeholderSurvey[]>;
  saveStakeholderSurvey(s: StakeholderSurvey): Promise<StakeholderSurvey>;
  deleteStakeholderSurvey(id: string): Promise<void>;
  // change impact surveys
  listChangeImpactSurveys(): Promise<ChangeImpactSurvey[]>;
  saveChangeImpactSurvey(s: ChangeImpactSurvey): Promise<ChangeImpactSurvey>;
  deleteChangeImpactSurvey(id: string): Promise<void>;
  // business readiness surveys
  listReadinessSurveys(): Promise<ReadinessSurvey[]>;
  saveReadinessSurvey(s: ReadinessSurvey): Promise<ReadinessSurvey>;
  deleteReadinessSurvey(id: string): Promise<void>;
  // live config + question bank
  getConfig(): Promise<Partial<AppConfig> | null>;
  setConfig(c: AppConfig): Promise<void>;
  getQuestions(): Promise<Question[] | null>;
  saveQuestion(q: Question): Promise<void>;
  subscribe(cb: (what: 'config' | 'questions' | 'survey') => void): () => void;
  // Interview questions of the user surveys (null: not set up, use the built-in ones)
  getSurveyQuestions(): Promise<SurveyQuestion[] | null>;
  saveSurveyQuestion(q: SurveyQuestion): Promise<void>;
  // admin
  listUsers(): Promise<Profile[]>;
  setAdmin(id: string, on: boolean): Promise<void>;
  listEmployees(): Promise<Employee[]>;
  /** Adds new records and replaces existing ones with the same id. */
  saveEmployees(list: Employee[]): Promise<void>;
  deleteEmployee(id: string): Promise<void>;
  listRiskProfiles(): Promise<RiskProfile[]>;
  deleteRiskProfile(id: string): Promise<void>;
  /** Counts a completed interview toward its group and has AI rewrite the group's profile once enough people have answered. Absent in demo mode. */
  submitInterview?(survey: SurveyKind, surveyId: string, personId: string): Promise<void>;
  /** Has AI rewrite one group's profile (admins). Absent in demo mode. */
  rewriteRiskProfile?(survey: SurveyKind, group: RiskGroup): Promise<void>;
  unlockAdmin?(code: string): Promise<boolean>;
  /** AI-written recommendations for Red and Amber items (Supabase Edge Function). Absent in demo mode. */
  recommend?(req: RecommendRequest): Promise<{ model: string; items: AiRec[]; partial?: boolean }>;
}

export interface RecommendItem {
  key: string; deliverable: string; phase: string; area: string; workstream: string; status: 'Red' | 'Amber';
  weak: { question: string; answer: 'Red' | 'Amber' }[]; unanswered: number; remark?: string;
}
export interface RecommendRequest { questionnaire: string; reviewType: string; phases: string[]; items: RecommendItem[] }

export const uid = () =>
  (globalThis.crypto && 'randomUUID' in crypto) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

/** Names are compared ignoring case and repeated spaces. */
export const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const DUPLICATE_MSG = (n: string) => `You already have a questionnaire called "${n.trim()}". Choose another name.`;
export const DUPLICATE_SURVEY_MSG = (n: string, kind = 'stakeholder') => `You already have a ${kind} survey called "${n.trim()}". Choose another name.`;
export const LOCKED_MSG = 'This questionnaire is locked and can no longer be changed.';

/** "Name (copy)", "Name (copy 2)", … — the first one not already used. */
export function uniqueName(base: string, taken: string[]) {
  const t = new Set(taken.map(normName));
  if (!t.has(normName(base))) return base.trim();
  for (let i = 1; ; i++) { const n = `${base.trim()} (copy${i > 1 ? ' ' + i : ''})`; if (!t.has(normName(n))) return n; }
}
