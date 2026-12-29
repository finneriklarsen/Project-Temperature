import { useEffect, useState } from 'react';
import { backend } from '../backend';
import { DOMAINS, PHASES } from '../lib/bank';
import { tap } from '../lib/platform';
import { useApp } from '../lib/store';
import { normName, uid } from '../backend/types';
import type { Questionnaire, SurveyType } from '../lib/types';
import { Setup, type Draft } from './Setup';
import { SURVEY_LABEL, type SurveyKind } from '../lib/stakeholder';
import type { OpenSurvey } from '../App';
import { Sheet, fmtDate } from '../components/ui';

export function Home({ open, openSurvey }: { open: (q: Questionnaire, step?: 'questions' | 'results', views?: string[]) => void; openSurvey: (s: OpenSurvey) => void }) {
  const { profile, toast, config } = useApp();
  const [draft, setDraft] = useState<Draft>({ name: '', survey_type: 'e2e', phases: PHASES, domains: DOMAINS.map(d => d.id) });
  const [type, setType] = useState<SurveyType | 'results'>('e2e');
  const [saved, setSaved] = useState<Questionnaire[]>([]);
  const [pick, setPick] = useState('');
  const [views, setViews] = useState(['wheel', 'obs']);
  const [busy, setBusy] = useState(false);

  const [names, setNames] = useState<string[]>([]);
  useEffect(() => { backend.listQuestionnaires().then(l => setNames(l.map(x => x.name))).catch(() => {}); }, []);
  const dup = !!draft.name.trim() && names.some(n => normName(n) === normName(draft.name));
  useEffect(() => { if (type === 'results') backend.listQuestionnaires().then(l => { setSaved(l); setPick(p => p || l[0]?.id || ''); }); }, [type]);

  const [askDeck, setAskDeck] = useState(false);
  const start = async () => {
    if (dup) { toast('You already have a questionnaire with this name. Choose another.', 'err'); document.getElementById('qname')?.focus(); return; }
    if (!draft.name.trim()) { toast('Give the questionnaire a name so you can find it later.', 'err'); document.getElementById('qname')?.focus(); return; }
    if (config.features.pptExport && !askDeck) { setAskDeck(true); return; }
    create(false);
  };
  const create = async (deck: boolean) => {
    setAskDeck(false); setBusy(true); tap('medium');
    const now = new Date().toISOString();
    const q: Questionnaire = { id: uid(), user_id: profile!.id, owner_email: profile!.email, name: draft.name.trim().replace(/\s+/g, ' '), survey_type: type as SurveyType,
      phases: draft.phases, domains: draft.domains, answers: {}, remarks: {}, deck, created_at: now, updated_at: now };
    try { const r = await backend.saveQuestionnaire(q); setNames(n => [...n, r.name]); open(r); setDraft({ ...draft, name: '' }); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  // User surveys use the same name field as questionnaires.
  const startSurvey = async (k: SurveyKind) => {
    if (!draft.name.trim()) { toast(`Give the ${SURVEY_LABEL[k]} a name first, for example the project name.`, 'err'); document.getElementById('qname')?.focus(); return; }
    setBusy(true); tap('medium');
    const now = new Date().toISOString();
    try {
      const base = { id: uid(), user_id: profile!.id, owner_email: profile!.email, name: draft.name.trim().replace(/\s+/g, ' '), created_at: now, updated_at: now };
      const r: OpenSurvey = k === 'stakeholder' ? { kind: k, s: await backend.saveStakeholderSurvey({ ...base, stakeholders: [] }) } 
        : k === 'change_impact' ? { kind: k, s: await backend.saveChangeImpactSurvey({ ...base, respondents: [] }) }
        : { kind: k, s: await backend.saveReadinessSurvey({ ...base, respondents: [] }) };
      setDraft({ ...draft, name: '' }); openSurvey(r);
    } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const first = (profile?.full_name || '').split(' ')[0];
  return (
    <div className="pad page">
      <h1 className="hello fade-up">{first ? `Hi ${first},` : 'New review'}<br /><span className="mut">what are we assessing today?</span></h1>
      <Setup draft={draft} setDraft={setDraft} type={type} setType={setType} onUserSurvey={startSurvey}>
      {dup && type !== 'results' && <p className="field-err">You already have a questionnaire called "{draft.name.trim()}". Choose another name.</p>}
      {type === 'results' ? (
        <section className="fade-up">
          <h4>Saved questionnaire</h4>
          {saved.length ? (
            <div className="list">{saved.map(s => (
              <button key={s.id} className={'type' + (pick === s.id ? ' on' : '')} onClick={() => setPick(s.id)}><b>{s.name}</b><small>Updated {fmtDate(s.updated_at)}</small></button>
            ))}</div>
          ) : <p className="empty">No saved questionnaires yet.</p>}
          <h4>Reports</h4>
          <div className="chips">
            {[['wheel', 'Confidence wheel'], ['obs', 'Observations']].map(([v, l]) => (
              <button key={v} className={'tag' + (views.includes(v) ? ' on' : '')} onClick={() => setViews(views.includes(v) ? views.filter(x => x !== v) : [...views, v])}>{l}</button>
            ))}
            <button className="tag" disabled title="No data supplied yet">Intervention catalog</button>
          </div>
          <button className="btn p wide" disabled={!pick} onClick={() => { const s = saved.find(x => x.id === pick); if (s) open(s, 'results', views); }}>Show results</button>
        </section>
      ) : (
        <button className="btn p wide" onClick={start} disabled={busy}>{busy ? <span className="spin" /> : 'Create questionnaire'}</button>
      )}
      </Setup>
      <Sheet open={askDeck} onClose={() => setAskDeck(false)} title="Create a PowerPoint presentation?">
        <p className="mut">When you finish this questionnaire, we can build a presentation for you with:</p>
        <ul className="deck-list">
          <li>a headline of what you selected for this review</li>
          <li>the RAG status and a confidence wheel for each phase</li>
          <li>a plan for every Red and Amber item, with specific recommended actions</li>
        </ul>
        <button className="btn p wide" onClick={() => create(true)}>Yes, create it when I finish</button>
        <button className="btn wide" onClick={() => create(false)}>No thanks</button>
        <p className="mut small">You can also create it any time from the results.</p>
      </Sheet>
    </div>
  );
}
