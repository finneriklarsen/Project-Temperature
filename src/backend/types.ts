import type { AppConfig, Profile, Question, Questionnaire } from '../lib/types';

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
  // live config + question bank
  getConfig(): Promise<Partial<AppConfig> | null>;
  setConfig(c: AppConfig): Promise<void>;
  getQuestions(): Promise<Question[] | null>;
  saveQuestion(q: Question): Promise<void>;
  subscribe(cb: (what: 'config' | 'questions') => void): () => void;
  // admin
  listUsers(): Promise<Profile[]>;
  setAdmin(id: string, on: boolean): Promise<void>;
  unlockAdmin?(code: string): Promise<boolean>;
}

export const uid = () =>
  (globalThis.crypto && 'randomUUID' in crypto) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

/** Names are compared ignoring case and repeated spaces. */
export const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
export const DUPLICATE_MSG = (n: string) => `You already have a questionnaire called "${n.trim()}". Choose another name.`;
export const LOCKED_MSG = 'This questionnaire is locked and can no longer be changed.';

/** "Name (copy)", "Name (copy 2)", … — the first one not already used. */
export function uniqueName(base: string, taken: string[]) {
  const t = new Set(taken.map(normName));
  if (!t.has(normName(base))) return base.trim();
  for (let i = 1; ; i++) { const n = `${base.trim()} (copy${i > 1 ? ' ' + i : ''})`; if (!t.has(normName(n))) return n; }
}
