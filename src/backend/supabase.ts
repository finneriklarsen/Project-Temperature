// Production backend: Supabase Auth (email confirmation), Postgres with row level security, and Realtime.
import { createClient } from '@supabase/supabase-js';
import type { AppConfig, Employee, Profile, Question, Questionnaire, RiskProfile } from '../lib/types';
import { usQuestion, usRemarks } from '../lib/spelling';
import { DUPLICATE_MSG, DUPLICATE_SURVEY_MSG, LOCKED_MSG, type Backend } from './types';
import type { ChangeImpactSurvey } from '../lib/changeImpact';
import type { ReadinessSurvey } from '../lib/readiness';
import type { StakeholderSurvey, SurveyQuestion } from '../lib/stakeholder';

export function createSupabaseBackend(url: string, key: string, siteUrl: string): Backend {
  const sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

  const profile = async (): Promise<Profile | null> => {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const { data } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    return data || { id: session.user.id, email: session.user.email || '', is_admin: false };
  };
  const ok = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message); return r.data; };

  // Edge Functions answer errors as { error: "…" }; show that text rather than the generic HTTP message.
  const invoke = async (name: string, body: object) => {
    const { data, error } = await sb.functions.invoke(name, { body });
    if (error) {
      let msg = error.message;
      try { const b = await (error as any).context?.json?.(); if (b?.error) msg = b.error; } catch { /* keep generic */ }
      throw new Error(msg);
    }
    return data;
  };

  /** The user surveys work the same way; each kind has its own table. */
  type Doc = { id: string; user_id: string; owner_email?: string; name: string; updated_at: string };
  const surveys = {
    async list<T extends Doc>(table: string) {
      const p = await profile(); if (!p) return [];
      return ok(await sb.from(table).select('*').eq('user_id', p.id).order('updated_at', { ascending: false })) as T[];
    },
    async save<T extends Doc>(table: string, s: T, kind: string): Promise<T> {
      const p = await profile(); if (!p) throw new Error('Not signed in');
      const rec = { ...s, name: s.name.trim().replace(/\s+/g, ' '), user_id: s.user_id || p.id, owner_email: s.owner_email || p.email, updated_at: new Date().toISOString() };
      const r = await sb.from(table).upsert(rec).select().single();
      if (r.error?.code === '23505') throw new Error(DUPLICATE_SURVEY_MSG(rec.name, kind));
      return ok(r) as T;
    },
    async remove(table: string, id: string) { ok(await sb.from(table).delete().eq('id', id)); },
  };

  return {
    mode: 'supabase',
    getProfile: profile,
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange(() => { setTimeout(async () => cb(await profile()), 0); });
      return () => data.subscription.unsubscribe();
    },
    async signUp(email, password, full_name) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: siteUrl } });
      if (error) throw new Error(error.message);
      // Supabase returns a user with no identities when the email is already registered.
      if (data.user && data.user.identities?.length === 0) throw new Error('An account with this email already exists. Log in instead.');
      return { needsConfirmation: !data.session };
    },
    async verifyEmail(email, token) {
      const { error } = await sb.auth.verifyOtp({ email, token: token.trim(), type: 'signup' });
      if (error) throw new Error(error.message);
    },
    async resendConfirmation(email) {
      const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: siteUrl } });
      if (error) throw new Error(error.message);
      return {};
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) { const e: any = new Error(error.message); e.code = (error as any).code; throw e; }
    },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: siteUrl });
      if (error) throw new Error(error.message);
    },
    async signOut() { await sb.auth.signOut(); },
    async listQuestionnaires(all) {
      const p = await profile(); if (!p) return [];
      let q = sb.from('questionnaires').select('*').order('updated_at', { ascending: false });
      if (!all) q = q.eq('user_id', p.id);
      return (ok(await q) as Questionnaire[]).map(usRemarks);
    },
    async saveQuestionnaire(q) {
      const p = await profile(); if (!p) throw new Error('Not signed in');
      const rec = { ...q, name: q.name.trim().replace(/\s+/g, ' '), user_id: q.user_id || p.id, owner_email: q.owner_email || p.email, updated_at: new Date().toISOString() };
      const r = await sb.from('questionnaires').upsert(rec).select().single();
      if (r.error?.code === '23505') throw new Error(DUPLICATE_MSG(rec.name));
      if (r.error && /locked/i.test(r.error.message)) throw new Error(LOCKED_MSG);
      return ok(r) as Questionnaire;
    },
    async deleteQuestionnaire(id) {
      const r = await sb.from('questionnaires').delete().eq('id', id);
      if (r.error && /locked/i.test(r.error.message)) throw new Error(LOCKED_MSG);
      ok(r);
    },
    listStakeholderSurveys: () => surveys.list<StakeholderSurvey>('stakeholder_surveys'),
    saveStakeholderSurvey: s => surveys.save('stakeholder_surveys', s, 'stakeholder'),
    deleteStakeholderSurvey: id => surveys.remove('stakeholder_surveys', id),
    listChangeImpactSurveys: () => surveys.list<ChangeImpactSurvey>('change_impact_surveys'),
    saveChangeImpactSurvey: s => surveys.save('change_impact_surveys', s, 'change impact'),
    deleteChangeImpactSurvey: id => surveys.remove('change_impact_surveys', id),
    listReadinessSurveys: () => surveys.list<ReadinessSurvey>('business_readiness_surveys'),
    saveReadinessSurvey: s => surveys.save('business_readiness_surveys', s, 'business readiness'),
    deleteReadinessSurvey: id => surveys.remove('business_readiness_surveys', id),
    async getConfig() {
      const { data } = await sb.from('app_config').select('value').eq('key', 'main').maybeSingle();
      return (data?.value as Partial<AppConfig>) || null;
    },
    async setConfig(c) { ok(await sb.from('app_config').upsert({ key: 'main', value: c, updated_at: new Date().toISOString() })); },
    async getQuestions() {
      const { data, error } = await sb.from('questions').select('*').order('id');
      if (error || !data?.length) return null;
      return (data as Question[]).map(usQuestion);
    },
    async saveQuestion(q) { ok(await sb.from('questions').upsert(q)); },
    async getSurveyQuestions() {
      const { data, error } = await sb.from('survey_questions').select('*').order('ord');
      return error || !data?.length ? null : (data as SurveyQuestion[]);
    },
    async saveSurveyQuestion(q) { ok(await sb.from('survey_questions').upsert(q)); },
    subscribe(cb) {
      const ch = sb.channel('live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_config' }, () => cb('config'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'questions' }, () => cb('questions'))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'survey_questions' }, () => cb('survey'))
        .subscribe();
      return () => { sb.removeChannel(ch); };
    },
    async listUsers() { return ok(await sb.from('profiles').select('*').order('created_at', { ascending: false })) as Profile[]; },
    async setAdmin(id, on) { ok(await sb.from('profiles').update({ is_admin: on }).eq('id', id)); },
    async listEmployees() {
      // The API returns at most 1000 rows per request.
      const out: Employee[] = [];
      for (let from = 0; ; from += 1000) {
        const rows = ok(await sb.from('employees').select('id,first_name,last_name,email,team,department,region,sub_region,survey,status').order('id').range(from, from + 999)) as Employee[];
        out.push(...rows);
        if (rows.length < 1000) return out;
      }
    },
    async saveEmployees(list) {
      const r = await sb.from('employees').upsert(list);
      if (r.error?.code === '23505') throw new Error('Another employee already has this email. Reload and try again.');
      ok(r);
    },
    async deleteEmployee(id) { ok(await sb.from('employees').delete().eq('id', id)); },
    async listRiskProfiles() { return ok(await sb.from('risk_profiles').select('*').order('department').order('team')) as RiskProfile[]; },
    async deleteRiskProfile(id) { ok(await sb.from('risk_profiles').delete().eq('id', id)); },
    async submitInterview(survey, survey_id, stakeholder_id) { await invoke('risk-profile', { survey, survey_id, stakeholder_id }); },
    async rewriteRiskProfile(survey, { team, department, region, sub_region }) { await invoke('risk-profile', { survey, group: { team, department, region, sub_region } }); },
    async recommend(req) { return invoke('recommend', req); },
  };
}
