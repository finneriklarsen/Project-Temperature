// Demo backend: everything lives in this browser (localStorage, or memory if storage is blocked).
// Email confirmation is simulated: the code that would be emailed is shown on screen.
import type { AppConfig, Employee, Profile, Question, Questionnaire, RiskProfile } from '../lib/types';
import { usQuestion, usRemarks } from '../lib/spelling';
import type { ChangeImpactSurvey } from '../lib/changeImpact';
import type { ReadinessSurvey } from '../lib/readiness';
import { withDefaultBanks } from '../lib/surveyBanks';
import type { StakeholderSurvey, SurveyQuestion } from '../lib/stakeholder';
import { type Backend, DUPLICATE_MSG, DUPLICATE_SURVEY_MSG, LOCKED_MSG, normName, uid } from './types';

const mem: Record<string, string> = {};
const get = <T,>(k: string, d: T): T => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return mem[k] ? JSON.parse(mem[k]) : d; }
};
const set = (k: string, v: unknown) => {
  const s = JSON.stringify(v);
  try { localStorage.setItem(k, s); } catch { mem[k] = s; }
};

interface LUser extends Profile { pass: string; confirmed: boolean }
const K = { users: 'mpt.users', codes: 'mpt.codes', session: 'mpt.session', qs: 'mpt.questionnaires', config: 'mpt.config', bank: 'mpt.bank', ss: 'mpt.stakeholders', ci: 'mpt.changeImpact', br: 'mpt.readiness', employees: 'mpt.employees', risk: 'mpt.risk', sq: 'mpt.surveyQuestions' };

async function hash(s: string) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mpt:' + s));
    return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  } catch { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return 'h' + h; }
}
const code = () => String(Math.floor(100000 + Math.random() * 900000));
const strip = ({ pass, confirmed, ...p }: LUser): Profile => p;
const wait = (ms = 250) => new Promise(r => setTimeout(r, ms));

export function createLocalBackend(adminCode: string): Backend {
  const authL = new Set<(p: Profile | null) => void>();
  const dataL = new Set<(w: 'config' | 'questions' | 'survey') => void>();
  let bc: BroadcastChannel | null = null;
  try { bc = new BroadcastChannel('mpt-live'); bc.onmessage = e => { dataL.forEach(f => f(e.data)); }; } catch { /* no BroadcastChannel */ }
  const emit = (w: 'config' | 'questions' | 'survey') => { dataL.forEach(f => f(w)); bc?.postMessage(w); };
  const users = () => get<LUser[]>(K.users, []);
  const me = () => users().find(u => u.id === get<string | null>(K.session, null)) || null;
  const notify = () => { const u = me(); authL.forEach(f => f(u ? strip(u) : null)); };
  const putUser = (u: LUser) => set(K.users, users().map(x => (x.id === u.id ? u : x)));
  /** Demo employees start as 100 made-up people; admins only, as in the live database. */
  const employees = async () => {
    if (!me()?.is_admin) throw new Error('Only admins can see employee records.');
    const saved = get<Employee[] | null>(K.employees, null); if (saved?.every(e => e.surveys)) return saved;
    const { default: demo } = await import('../data/employees-demo.json');
    const list = (demo as Omit<Employee, 'id'>[]).map(e => ({ id: uid(), ...e }));
    set(K.employees, list); return list;
  };
  /** The user surveys work the same way; each kind has its own storage key. */
  type Doc = { id: string; user_id: string; owner_email?: string; name: string; updated_at: string };
  const surveys = {
    async list<T extends Doc>(key: string) {
      const u = me(); if (!u) return [];
      return get<T[]>(key, []).filter(s => s.user_id === u.id).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    async save<T extends Doc>(key: string, s: T, kind: string): Promise<T> {
      const u = me(); if (!u) throw new Error('Not signed in');
      const list = get<T[]>(key, []);
      const rec = { ...s, name: s.name.trim().replace(/\s+/g, ' '), user_id: s.user_id || u.id, owner_email: s.owner_email || u.email, updated_at: new Date().toISOString() };
      if (list.some(x => x.user_id === rec.user_id && x.id !== rec.id && normName(x.name) === normName(rec.name))) throw new Error(DUPLICATE_SURVEY_MSG(rec.name, kind));
      set(key, list.some(x => x.id === s.id) ? list.map(x => (x.id === s.id ? rec : x)) : [...list, rec]);
      return rec;
    },
    async remove(key: string, id: string) { set(key, get<Doc[]>(key, []).filter(s => s.id !== id)); },
  };
  const issue = (email: string) => { const c = code(); set(K.codes, { ...get<Record<string, string>>(K.codes, {}), [email]: c }); return c; };

  return {
    mode: 'demo',
    async getProfile() { const u = me(); return u ? strip(u) : null; },
    onAuthChange(cb) { authL.add(cb); return () => authL.delete(cb); },
    async signUp(email, password, full_name) {
      await wait();
      email = email.trim().toLowerCase();
      const ex = users().find(u => u.email === email);
      if (ex?.confirmed) throw new Error('An account with this email already exists. Log in instead.');
      const u: LUser = ex || { id: uid(), email, full_name, is_admin: false, created_at: new Date().toISOString(), pass: '', confirmed: false };
      u.pass = await hash(password); u.full_name = full_name;
      set(K.users, ex ? users().map(x => (x.id === u.id ? u : x)) : [...users(), u]);
      return { needsConfirmation: true, demoCode: issue(email) };
    },
    async verifyEmail(email, c) {
      await wait();
      email = email.trim().toLowerCase();
      if (get<Record<string, string>>(K.codes, {})[email] !== c.trim()) throw new Error('That code is not right. Check the email and try again.');
      const u = users().find(x => x.email === email);
      if (!u) throw new Error('No account found for this email.');
      u.confirmed = true; putUser(u); set(K.session, u.id); notify();
    },
    async resendConfirmation(email) { await wait(); return { demoCode: issue(email.trim().toLowerCase()) }; },
    async signIn(email, password) {
      await wait();
      const u = users().find(x => x.email === email.trim().toLowerCase());
      if (!u || u.pass !== (await hash(password))) throw new Error('Email or password is incorrect.');
      if (!u.confirmed) { const e: any = new Error('Please confirm your email first.'); e.code = 'email_not_confirmed'; throw e; }
      set(K.session, u.id); notify();
    },
    async resetPassword() { await wait(); },
    async signOut() { set(K.session, null); notify(); },
    async listQuestionnaires(all) {
      const u = me(); if (!u) return [];
      const list = get<Questionnaire[]>(K.qs, []);
      return (all && u.is_admin ? list : list.filter(q => q.user_id === u.id)).map(usRemarks).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    async saveQuestionnaire(q) {
      const u = me(); if (!u) throw new Error('Not signed in');
      const list = get<Questionnaire[]>(K.qs, []);
      const rec = { ...q, name: q.name.trim().replace(/\s+/g, ' '), user_id: q.user_id || u.id, owner_email: q.owner_email || u.email, updated_at: new Date().toISOString() };
      const old = list.find(x => x.id === q.id);
      if (old?.locked && !u.is_admin) throw new Error(LOCKED_MSG);
      if (old?.locked && !rec.locked) rec.locked_at = null;
      if (list.some(x => x.user_id === rec.user_id && x.id !== rec.id && normName(x.name) === normName(rec.name))) throw new Error(DUPLICATE_MSG(rec.name));
      set(K.qs, list.some(x => x.id === q.id) ? list.map(x => (x.id === q.id ? rec : x)) : [...list, rec]);
      return rec;
    },
    async deleteQuestionnaire(id) {
      const list = get<Questionnaire[]>(K.qs, []);
      if (list.find(q => q.id === id)?.locked && !me()?.is_admin) throw new Error(LOCKED_MSG);
      set(K.qs, list.filter(q => q.id !== id));
    },
    listStakeholderSurveys: () => surveys.list<StakeholderSurvey>(K.ss),
    saveStakeholderSurvey: s => surveys.save(K.ss, s, 'stakeholder'),
    deleteStakeholderSurvey: id => surveys.remove(K.ss, id),
    listChangeImpactSurveys: () => surveys.list<ChangeImpactSurvey>(K.ci),
    saveChangeImpactSurvey: s => surveys.save(K.ci, s, 'change impact'),
    deleteChangeImpactSurvey: id => surveys.remove(K.ci, id),
    listReadinessSurveys: () => surveys.list<ReadinessSurvey>(K.br),
    saveReadinessSurvey: s => surveys.save(K.br, s, 'business readiness'),
    deleteReadinessSurvey: id => surveys.remove(K.br, id),
    async getConfig() { return get<Partial<AppConfig> | null>(K.config, null); },
    async setConfig(c) { set(K.config, c); emit('config'); },
    async getSurveyQuestions() { return get<SurveyQuestion[] | null>(K.sq, null); },
    async saveSurveyQuestion(q) {
      const list = withDefaultBanks(get<SurveyQuestion[] | null>(K.sq, null));
      set(K.sq, list.some(x => x.id === q.id) ? list.map(x => (x.id === q.id ? q : x)) : [...list, q]);
      emit('survey');
    },
    async getQuestions() { return get<Question[] | null>(K.bank, null)?.map(usQuestion) ?? null; },
    async saveQuestion(q) {
      const { default: base } = await import('../data/questions.json');
      const bank = get<Question[] | null>(K.bank, null) || (base as Question[]);
      set(K.bank, bank.some(x => x.id === q.id) ? bank.map(x => (x.id === q.id ? q : x)) : [...bank, q]);
      emit('questions');
    },
    subscribe(cb) {
      dataL.add(cb);
      const onStorage = (e: StorageEvent) => { if (e.key === K.config) cb('config'); if (e.key === K.bank) cb('questions'); if (e.key === K.sq) cb('survey'); };
      addEventListener('storage', onStorage);
      return () => { dataL.delete(cb); removeEventListener('storage', onStorage); };
    },
    async listUsers() { return users().map(strip); },
    async setAdmin(id, on) { const u = users().find(x => x.id === id); if (u) { u.is_admin = on; putUser(u); notify(); } },
    listEmployees: employees,
    async saveEmployees(list) {
      const m = new Map((await employees()).map(e => [e.id, e]));
      list.forEach(e => m.set(e.id, e)); set(K.employees, [...m.values()]);
    },
    async deleteEmployee(id) { set(K.employees, (await employees()).filter(e => e.id !== id)); },
    async listRiskProfiles() { return me()?.is_admin ? get<RiskProfile[]>(K.risk, []) : []; },
    async deleteRiskProfile(id) { if (me()?.is_admin) set(K.risk, get<RiskProfile[]>(K.risk, []).filter(r => r.id !== id)); },
    async unlockAdmin(c) {
      const u = me(); if (!u || c !== adminCode) return false;
      u.is_admin = true; putUser(u); notify(); return true;
    },
  };
}
