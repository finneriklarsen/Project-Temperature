import type { SurveyKind } from './stakeholder';

export type Score = 1 | 3 | 5;
export type Rag = 'R' | 'A' | 'G';
export type SurveyType = 'e2e' | 'phase' | 'focus';

export interface Question { id: number; ph: string; ar: string; sub: string; d: string; q: string; active?: boolean }

export interface Deliverable { i: number; k: string; ph: string; ar: string; sub: string; d: string; qs: number[] }

export interface Questionnaire {
  id: string;
  user_id: string;
  owner_email?: string;
  name: string;
  survey_type: SurveyType;
  phases: string[];
  domains: number[];
  answers: Record<string, Score>;
  remarks: Record<string, string>;
  /** Locked questionnaires are read-only; only an admin can unlock them. */
  locked?: boolean;
  locked_at?: string | null;
  /** The user asked for a PowerPoint presentation when the questionnaire is complete. */
  deck?: boolean;
  /** Saved AI-written recommendations (Supabase only); regenerated when the answers behind them change. */
  ai_recs?: AiRecs | null;
  created_at: string;
  updated_at: string;
}

export interface AiAction { action: string; owner: string; timing: string }
export interface AiRec { key: string; finding: string; actions: AiAction[] }
export interface AiRecs { sig: string; model: string; at: string; items: AiRec[] }

export interface Profile { id: string; email: string; full_name?: string; is_admin: boolean; created_at?: string }

export type EmployeeStatus = 'Not started' | 'In progress' | 'Completed';
/** The surveys an employee can be assigned: the project questionnaire and the three user surveys. */
export type AssignedSurvey = 'project' | 'stakeholder' | 'change_impact' | 'readiness';
/** An employee record. Only admins can read or change these. */
export interface Employee {
  id: string; first_name: string; last_name: string; email: string; team: string; department: string;
  region: string; sub_region: string;
  /** Status per assigned survey; a survey that is not assigned is left out. */
  surveys: Partial<Record<AssignedSurvey, EmployeeStatus>>;
}

/** The group a risk profile belongs to; together these four are its unique key. */
export interface RiskGroup { team: string; department: string; region: string; sub_region: string }
/** An anonymous AI-written project risk profile of a group. Admins only; holds no link to a person. */
export interface RiskProfile extends RiskGroup {
  id: string;
  /** The survey the answers came from; each has its own profiles. */
  survey: SurveyKind;
  /** People in the group who have completed an interview, and how many it takes before a profile is written. */
  responses: number; min_responses: number;
  /** Null until enough people have answered. */
  level: 'High' | 'Medium' | 'Low' | null; summary: string | null;
  risks: { theme: string; level: 'High' | 'Medium' | 'Low'; finding: string; spread: 'Most' | 'About half' | 'A few' }[];
  actions: AiAction[]; gaps: string; written_responses: number | null; written_on: string | null; model: string | null;
}

export interface AppConfig {
  appName: string;
  accent: string;
  announcement: { on: boolean; text: string; tone: 'info' | 'warn' };
  maintenance: { on: boolean; text: string };
  scoring: { greenMin: number; redMax: number };
  features: { interventionCatalogue: boolean; excelExport: boolean; pptExport: boolean; aiRecommendations: boolean; signups: boolean };
  landing: { title: string; subtitle: string; cta: string };
}

export const DEFAULT_CONFIG: AppConfig = {
  appName: 'Project Temperature',
  accent: '#0F766E',
  announcement: { on: false, text: '', tone: 'info' },
  maintenance: { on: false, text: 'We are making improvements. Back shortly.' },
  scoring: { greenMin: 4.33, redMax: 2.34 },
  features: { interventionCatalogue: false, excelExport: true, pptExport: true, aiRecommendations: true, signups: true },
  landing: {
    title: 'Project assurance, made clear.',
    subtitle: 'Score every phase and workstream in minutes. See confidence at a glance, share the findings and keep every review on record.',
    cta: 'Start free',
  },
};

export function mergeConfig(c: Partial<AppConfig> | null | undefined): AppConfig {
  const d = DEFAULT_CONFIG as any, o: any = c || {};
  const out: any = {};
  for (const k of Object.keys(d)) out[k] = typeof d[k] === 'object' ? { ...d[k], ...(o[k] || {}) } : (o[k] ?? d[k]);
  // Retired default accents (yellow, then blue); saved copies of them follow the current default.
  if (['#FFD100', '#1E5A8C'].includes(String(out.accent).toUpperCase())) out.accent = d.accent;
  return out;
}
