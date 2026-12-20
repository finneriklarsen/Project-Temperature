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
