import { useEffect, useState } from 'react';
import { IS_PREVIEW, backend } from '../backend';
import { groupPlace, groupTitle, profilesFor } from '../lib/riskSummary';
import { SURVEY_LABEL, type SurveyKind, type SurveyPerson } from '../lib/stakeholder';
import { useApp } from '../lib/store';
import { doneGroups, exportSurveyPptx, planRows } from '../lib/surveyDeck';
import type { RiskProfile } from '../lib/types';

/** The plan for one survey's groups, and its PowerPoint presentation. Built from the risk profiles, so render for admins only. */
export function SurveyPlan({ kind, name, people }: { kind: SurveyKind; name: string; people: SurveyPerson[] }) {
  const { toast, surveyQuestions, config } = useApp();
  const [list, setList] = useState<RiskProfile[] | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => Promise.all([backend.listRiskProfiles(), backend.listEmployees()])
    .then(([all, employees]) => { setList(profilesFor(all, kind, employees, people.flatMap(p => p.email || []))); setFailed(''); }).catch(e => setFailed(e.message));
  useEffect(() => { load(); }, []);

  const create = async () => {
    if (IS_PREVIEW) return toast('PowerPoint export works in the installed app and website. Downloads are blocked in this preview.');
    setBusy(true);
    try { await exportSurveyPptx(kind, name, people, list!, { questions: surveyQuestions, scoring: config.scoring }); toast('PowerPoint presentation ready.', 'ok'); }
    catch (e: any) { toast('Could not create the presentation: ' + (e.message || 'error'), 'err'); } finally { setBusy(false); }
  };

  if (failed) return <p className="empty">Could not load the plan: {failed}<br /><button className="link" onClick={load}>Try again</button></p>;
  if (!list) return <div className="card skel" />;
  if (!doneGroups(list).length) return <p className="empty">Nothing to present yet. The plan is made from the risk profiles on the Temperature tab, and none has been written for the groups in this {SURVEY_LABEL[kind]}.</p>;
  const plan = planRows(list);
  return (
    <>
      <section className="card">
        <h3>PowerPoint presentation</h3>
        <p className="mut small">Same structure as the questionnaire's: temperature gauges, headline, overview, each group, plan, recommendations and next steps. It covers the groups in this survey and names no one.</p>
        <button className="btn p wide" onClick={create} disabled={busy}>{busy ? <span className="spin" /> : 'Create PowerPoint presentation'}</button>
      </section>
      <section className="card">
        <h3>Plan</h3>
        {plan.length ? <ol className="sp-plan">{plan.map((a, i) => (
          <li key={i}><div className="row-b"><b>{a.action}</b><span className={'sh-pill ' + a.group.level}>{a.group.level}</span></div>
            <small>{[a.owner, a.timing].filter(Boolean).join(' · ')}</small><small>{[groupTitle(a.group), groupPlace(a.group)].filter(Boolean).join(' · ')}</small></li>
        ))}</ol> : <p className="mut">No group needs action right now.</p>}
      </section>
    </>
  );
}
