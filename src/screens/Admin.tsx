import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { SurveySwitch } from '../components/survey';
import { Sheet, fmtDate } from '../components/ui';
import { AREAS, PHASES, progress, selectGroups } from '../lib/bank';
import { useApp } from '../lib/store';
import type { AppConfig, Profile, Question, Questionnaire } from '../lib/types';
import { SURVEY_LABEL, type SurveyKind, type QuestionRules, type SurveyQuestion } from '../lib/stakeholder';
import { OVERALL_ID } from '../lib/readiness';

/** Opens the panel for admins; in demo mode asks for the demo passcode. Non-admins on a live backend see nothing. */
export function AdminGate() {
  const { adminGate, setAdminGate, profile, setAdminOpen, refreshProfile, toast } = useApp();
  const [code, setCode] = useState('');
  useEffect(() => {
    if (!adminGate) return;
    if (profile?.is_admin) { setAdminGate(false); setAdminOpen(true); }
    else if (!backend.unlockAdmin) setAdminGate(false);
  }, [adminGate]);
  if (!adminGate || profile?.is_admin || !backend.unlockAdmin) return null;
  return (
    <Sheet open onClose={() => setAdminGate(false)} title="Restricted">
      <form onSubmit={async e => {
        e.preventDefault();
        if (await backend.unlockAdmin!(code)) { await refreshProfile(); setAdminGate(false); setAdminOpen(true); toast('Admin access unlocked.', 'ok'); }
        else toast('Incorrect passcode.', 'err');
        setCode('');
      }}>
        <label className="field"><span>Passcode</span><input type="password" value={code} onChange={e => setCode(e.target.value)} autoFocus /></label>
        <p className="mut small">Demo mode. The passcode is set by VITE_DEMO_ADMIN_CODE (default: mpt-admin).</p>
        <button className="btn p wide">Unlock</button>
      </form>
    </Sheet>
  );
}

type Tab = 'live' | 'questions' | 'survey' | 'users' | 'activity';

export function AdminPanel() {
  const { adminOpen, setAdminOpen, profile } = useApp();
  const [tab, setTab] = useState<Tab>('live');
  if (!adminOpen || !profile?.is_admin) return null;
  const tabs: [Tab, string][] = [['live', 'Live settings'], ['questions', 'Question bank'], ['survey', 'Survey questions'], ['users', 'Users'], ['activity', 'Activity']];
  return (
    <div className="admin">
      <header className="admin-h">
        <div><span className="live-dot" />Admin · changes go live instantly</div>
        <button className="icon-btn" onClick={() => setAdminOpen(false)} aria-label="Close admin">✕</button>
      </header>
      <nav className="tabs admin-tabs">{tabs.map(([t, l]) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}</nav>
      <div className="admin-body fade-up" key={tab}>
        {tab === 'live' && <LiveSettings />}
        {tab === 'questions' && <QuestionBank />}
        {tab === 'survey' && <SurveyBank />}
        {tab === 'users' && <Users />}
        {tab === 'activity' && <Activity />}
      </div>
    </div>
  );
}

function LiveSettings() {
  const { config, updateConfig, toast } = useApp();
  const [c, setC] = useState<AppConfig>(config);
  const t = useRef<number>();
  useEffect(() => setC(config), [config]);
  const change = (patch: (c: AppConfig) => AppConfig) => {
    const next = patch(structuredClone(c)); setC(next);
    clearTimeout(t.current);
    t.current = window.setTimeout(() => updateConfig(next).catch(e => toast(e.message, 'err')), 350);
  };
  const Toggle = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => (
    <label className="toggle"><span>{label}</span><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} /><i /></label>
  );
  return (
    <>
      <section className="card">
        <h4>Branding</h4>
        <label className="field"><span>App name</span><input value={c.appName} onChange={e => change(x => ({ ...x, appName: e.target.value }))} /></label>
        <label className="field"><span>Accent color</span>
          <div className="row"><input type="color" value={c.accent} onChange={e => change(x => ({ ...x, accent: e.target.value }))} />
            {['#0F766E', '#1E5A8C', '#4F46E5', '#B4235A', '#334155'].map(s => <button key={s} className="swatch" style={{ background: s }} aria-label={s} onClick={() => change(x => ({ ...x, accent: s }))} />)}</div>
        </label>
      </section>
      <section className="card">
        <h4>Announcement banner</h4>
        <Toggle label="Show banner to everyone" on={c.announcement.on} set={v => change(x => ({ ...x, announcement: { ...x.announcement, on: v } }))} />
        <label className="field"><span>Message</span><input value={c.announcement.text} placeholder="e.g. New Support phase questions added" onChange={e => change(x => ({ ...x, announcement: { ...x.announcement, text: e.target.value } }))} /></label>
        <div className="seg small">{(['info', 'warn'] as const).map(v => <button key={v} className={c.announcement.tone === v ? 'on' : ''} onClick={() => change(x => ({ ...x, announcement: { ...x.announcement, tone: v } }))}>{v === 'info' ? 'Info' : 'Warning'}</button>)}</div>
      </section>
      <section className="card">
        <h4>Scoring rule</h4>
        <p className="mut small">Deliverable status uses the average of its answered questions (1, 3 or 5).</p>
        <label className="field"><span>Green when average ≥ {c.scoring.greenMin.toFixed(2)}</span><input type="range" min="3" max="5" step="0.01" value={c.scoring.greenMin} onChange={e => change(x => ({ ...x, scoring: { ...x.scoring, greenMin: +e.target.value } }))} /></label>
        <label className="field"><span>Red when average ≤ {c.scoring.redMax.toFixed(2)}</span><input type="range" min="1" max="3" step="0.01" value={c.scoring.redMax} onChange={e => change(x => ({ ...x, scoring: { ...x.scoring, redMax: +e.target.value } }))} /></label>
      </section>
      <section className="card">
        <h4>Features</h4>
        <Toggle label="Excel export" on={c.features.excelExport} set={v => change(x => ({ ...x, features: { ...x.features, excelExport: v } }))} />
        <Toggle label="PowerPoint presentation" on={c.features.pptExport} set={v => change(x => ({ ...x, features: { ...x.features, pptExport: v } }))} />
        <Toggle label="AI-written recommendations" on={c.features.aiRecommendations} set={v => change(x => ({ ...x, features: { ...x.features, aiRecommendations: v } }))} />
        <Toggle label="Intervention catalog (placeholder)" on={c.features.interventionCatalogue} set={v => change(x => ({ ...x, features: { ...x.features, interventionCatalogue: v } }))} />
        <Toggle label="Allow new sign-ups" on={c.features.signups} set={v => change(x => ({ ...x, features: { ...x.features, signups: v } }))} />
      </section>
      <section className="card">
        <h4>Website hero</h4>
        <label className="field"><span>Headline</span><input value={c.landing.title} onChange={e => change(x => ({ ...x, landing: { ...x.landing, title: e.target.value } }))} /></label>
        <label className="field"><span>Subtitle</span><textarea value={c.landing.subtitle} onChange={e => change(x => ({ ...x, landing: { ...x.landing, subtitle: e.target.value } }))} /></label>
        <label className="field"><span>Button</span><input value={c.landing.cta} onChange={e => change(x => ({ ...x, landing: { ...x.landing, cta: e.target.value } }))} /></label>
      </section>
      <section className="card warnbox">
        <h4>Maintenance mode</h4>
        <Toggle label="Lock the app for non-admins" on={c.maintenance.on} set={v => change(x => ({ ...x, maintenance: { ...x.maintenance, on: v } }))} />
        <label className="field"><span>Message</span><input value={c.maintenance.text} onChange={e => change(x => ({ ...x, maintenance: { ...x.maintenance, text: e.target.value } }))} /></label>
      </section>
    </>
  );
}

function QuestionBank() {
  const { questions, toast } = useApp();
  const [ph, setPh] = useState(PHASES[0]);
  const [find, setFind] = useState('');
  const [edit, setEdit] = useState<Question | null>(null);
  const list = useMemo(() => questions.filter(q => q.ph === ph && (q.q + q.d).toLowerCase().includes(find.toLowerCase())), [questions, ph, find]);
  const save = async (q: Question) => { try { await backend.saveQuestion(q); toast('Saved. Live for everyone.', 'ok'); setEdit(null); } catch (e: any) { toast(e.message, 'err'); } };
  const add = () => {
    const last = questions.filter(q => q.ph === ph).slice(-1)[0];
    setEdit({ id: Math.max(...questions.map(q => q.id)) + 1, ph, ar: last?.ar || AREAS[0], sub: last?.sub || '', d: '', q: '', active: true });
  };
  return (
    <>
      <div className="chips scroll-x">{PHASES.map(p => <button key={p} className={'tag' + (ph === p ? ' on' : '')} onClick={() => setPh(p)}>{p}</button>)}</div>
      <div className="search"><input type="search" placeholder="Search questions" value={find} onChange={e => setFind(e.target.value)} /><button className="btn p" onClick={add}>Add</button></div>
      <p className="mut small">{list.length} questions. Tap one to edit or hide it.</p>
      {list.map(q => (
        <button key={q.id} className={'card qedit' + (q.active === false ? ' off' : '')} onClick={() => setEdit({ ...q })}>
          <small>{q.sub} · {q.d}</small><span>{q.q}</span>
        </button>
      ))}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit && questions.some(q => q.id === edit.id) ? 'Edit question' : 'New question'}>
        {edit && <>
          <label className="field"><span>Area</span><select value={edit.ar} onChange={e => setEdit({ ...edit, ar: e.target.value })}>{AREAS.map(a => <option key={a}>{a}</option>)}</select></label>
          <label className="field"><span>Workstream</span><input list="subs" value={edit.sub} onChange={e => setEdit({ ...edit, sub: e.target.value })} /></label>
          <datalist id="subs">{[...new Set(questions.map(q => q.sub))].map(s => <option key={s} value={s} />)}</datalist>
          <label className="field"><span>Deliverable</span><input value={edit.d} onChange={e => setEdit({ ...edit, d: e.target.value })} /></label>
          <label className="field"><span>Question</span><textarea rows={4} value={edit.q} onChange={e => setEdit({ ...edit, q: e.target.value })} /></label>
          <label className="toggle"><span>Active</span><input type="checkbox" checked={edit.active !== false} onChange={e => setEdit({ ...edit, active: e.target.checked })} /><i /></label>
          <button className="btn p wide" disabled={!edit.q.trim() || !edit.d.trim() || !edit.sub.trim()} onClick={() => save({ ...edit, q: edit.q.trim(), d: edit.d.trim(), sub: edit.sub.trim() })}>Save and publish</button>
        </>}
      </Sheet>
    </>
  );
}

/** The interview questions of each user survey, one bank per survey. Answers are kept by question, so rewording keeps earlier answers with it;
 *  for a different question, add a new one and hide the old one. */
function SurveyBank() {
  const { surveyQuestions, toast } = useApp();
  const [kind, setKind] = useState<SurveyKind>('stakeholder');
  const [edit, setEdit] = useState<SurveyQuestion | null>(null);
  const [find, setFind] = useState('');
  const list = surveyQuestions.filter(q => q.survey === kind).sort((a, b) => a.ord - b.ord);
  const sections = [...new Set(list.map(q => q.section))];
  const shown = list.filter(q => (q.q + q.section).toLowerCase().includes(find.toLowerCase()));
  const isNew = !!edit && !surveyQuestions.some(q => q.id === edit.id);
  const setRule = (r: QuestionRules) => setEdit(e => e && { ...e, rules: { ...e.rules, ...r } });
  const save = async (q: SurveyQuestion) => { try { await backend.saveSurveyQuestion(q); toast('Saved. Live for everyone.', 'ok'); setEdit(null); } catch (e: any) { toast(e.message, 'err'); } };
  const add = () => {
    const sec = (kind === 'stakeholder' && sections[sections.length - 2]) || sections[0] || 'A. Questions';
    const inSec = list.filter(q => q.section === sec);
    setEdit({ id: 'q' + Date.now().toString(36), survey: kind, section: sec, ord: (inSec[inSec.length - 1]?.ord ?? 0) + 1, q: '', active: true });
  };
  // Moving a question within its section swaps its place with its neighbor.
  const move = async (q: SurveyQuestion, d: -1 | 1) => {
    const sib = list.filter(x => x.section === q.section), i = sib.indexOf(q), o = sib[i + d];
    if (!o) return;
    try { await backend.saveSurveyQuestion({ ...q, ord: o.ord }); await backend.saveSurveyQuestion({ ...o, ord: q.ord }); } catch (e: any) { toast(e.message, 'err'); }
  };
  let n = 0;
  return (
    <>
      <SurveySwitch kind={kind} set={k => { setKind(k); setFind(''); }} />
      <p className="mut small">The {SURVEY_LABEL[kind]} interview questions. Changes are live for everyone straight away. Rewording a question keeps the answers already given to it; for a different question, add a new one and hide the old one, so earlier answers stay with the question they answered. Risk profiles use the active questions.</p>
      <div className="search"><input type="search" placeholder="Search survey questions" value={find} onChange={e => setFind(e.target.value)} /><button className="btn p" onClick={add}>Add</button></div>
      {sections.map(sec => {
        const qs = shown.filter(q => q.section === sec);
        if (!qs.length) return null;
        return (
          <section key={sec}>
            <h4>{sec}</h4>
            {qs.map((q, k) => (
              <div key={q.id} className={'card qedit sq-row' + (q.active ? '' : ' off')}>
                <button className="sq-main" onClick={() => setEdit({ ...q })}><small>{q.active ? `Question ${++n}` : 'Hidden'}</small><span>{q.q}</span>{q.rules && <small>{[q.rules.must && 'Must-have', q.rules.managers && 'Managers', q.rules.open && 'Answered in words', q.rules.from && `From ${q.rules.from}`].filter(Boolean).join(' · ')}</small>}</button>
                <span className="sq-move">
                  <button className="icon-btn" aria-label="Move up" disabled={k === 0 || !!find} onClick={() => move(q, -1)}>↑</button>
                  <button className="icon-btn" aria-label="Move down" disabled={k === qs.length - 1 || !!find} onClick={() => move(q, 1)}>↓</button>
                </span>
              </div>
            ))}
          </section>
        );
      })}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={isNew ? 'New survey question' : 'Edit survey question'}>
        {edit && <>
          <label className="field"><span>Section</span><input list="sq-sections" value={edit.section} onChange={e => setEdit({ ...edit, section: e.target.value })} /></label>
          <datalist id="sq-sections">{sections.map(x => <option key={x} value={x} />)}</datalist>
          <label className="field"><span>Question</span><textarea rows={4} value={edit.q} onChange={e => setEdit({ ...edit, q: e.target.value })} /></label>
          <label className="toggle"><span>Active</span><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /><i /></label>
          {kind === 'readiness' && edit.id !== OVERALL_ID && <>
            <label className="toggle"><span>For managers only</span><input type="checkbox" checked={!!edit.rules?.managers} onChange={e => setRule({ managers: e.target.checked })} /><i /></label>
            <label className="toggle"><span>Answered in words, not scored</span><input type="checkbox" checked={!!edit.rules?.open} onChange={e => setRule({ open: e.target.checked })} /><i /></label>
          </>}
          {kind === 'readiness' && <>
            <label className="toggle"><span>Must-have before go-live</span><input type="checkbox" checked={!!edit.rules?.must} onChange={e => setRule({ must: e.target.checked })} /><i /></label>
            <label className="field"><span>Ask from phase</span><select value={edit.rules?.from || ''} onChange={e => setRule({ from: e.target.value })}><option value="">Any phase</option>{PHASES.map(p => <option key={p}>{p}</option>)}</select></label>
            {!edit.rules?.open && <label className="field"><span>First step if the answer is not Yes</span><textarea rows={2} value={edit.rules?.step || ''} onChange={e => setRule({ step: e.target.value })} /></label>}
          </>}
          {!isNew && <p className="mut small">Answers already given to this question stay with it.</p>}
          <button className="btn p wide" disabled={!edit.q.trim() || !edit.section.trim()} onClick={() => {
            const sec = edit.section.trim();
            // A question moved to another section goes to the end of it.
            const orig = surveyQuestions.find(q => q.id === edit.id);
            const ord = orig && orig.section === sec ? edit.ord : Math.max(0, ...list.filter(q => q.section === sec).map(q => q.ord), sections.includes(sec) ? 0 : (Math.max(0, ...list.map(q => q.ord)) + 100)) + 1;
            save({ ...edit, section: sec, q: edit.q.trim(), ord });
          }}>Save and publish</button>
        </>}
      </Sheet>
    </>
  );
}

function Users() {
  const { profile, toast } = useApp();
  const [users, setUsers] = useState<Profile[]>([]);
  const load = () => backend.listUsers().then(setUsers).catch(e => toast(e.message, 'err'));
  useEffect(() => { load(); }, []);
  return (
    <>
      <p className="mut small">{users.length} accounts. Admins can open this panel from the app and the website.</p>
      {users.map(u => (
        <div key={u.id} className="card urow">
          <div className="avatar sm">{(u.full_name || u.email).slice(0, 1).toUpperCase()}</div>
          <div><b>{u.full_name || u.email}</b><small>{u.email}{u.created_at ? ` · joined ${fmtDate(u.created_at)}` : ''}</small></div>
          <label className="toggle compact"><span>Admin</span><input type="checkbox" checked={u.is_admin} disabled={u.id === profile?.id}
            onChange={async e => { await backend.setAdmin(u.id, e.target.checked); load(); }} /><i /></label>
        </div>
      ))}
    </>
  );
}

function Activity() {
  const { bank } = useApp();
  const { toast } = useApp();
  const [all, setAll] = useState<Questionnaire[]>([]);
  const load = () => backend.listQuestionnaires(true).then(setAll);
  useEffect(() => { load(); }, []);
  const unlock = async (q: Questionnaire) => {
    try { await backend.saveQuestionnaire({ ...q, locked: false, locked_at: null }); toast(`Unlocked "${q.name}".`, 'ok'); load(); } catch (e: any) { toast(e.message, 'err'); }
  };
  const answered = all.reduce((n, q) => n + Object.keys(q.answers).length, 0);
  return (
    <>
      <div className="stats">
        <div className="card"><b>{all.length}</b><small>questionnaires</small></div>
        <div className="card"><b>{new Set(all.map(q => q.user_id)).size}</b><small>active users</small></div>
        <div className="card"><b>{answered}</b><small>answers given</small></div>
      </div>
      <h4>Latest</h4>
      {all.slice(0, 30).map(q => {
        const p = progress(selectGroups(bank, q), q.answers);
        return <div key={q.id} className="card urow"><div><b>{q.name}</b><small>{q.owner_email} · {p.pct}% · {fmtDate(q.updated_at)}{q.locked ? ' · locked' : ''}</small></div>{q.locked && <button className="btn sm" onClick={() => unlock(q)}>Unlock</button>}</div>;
      })}
    </>
  );
}
