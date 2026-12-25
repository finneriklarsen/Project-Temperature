import type { ReactNode } from 'react';
import { DOMAINS, PHASES, progress, selectGroups } from '../lib/bank';
import { useApp } from '../lib/store';
import type { Questionnaire, SurveyType } from '../lib/types';

export type Draft = Pick<Questionnaire, 'name' | 'survey_type' | 'phases' | 'domains'>;
const TYPES: [SurveyType | 'results', string, string][] = [
  ['e2e', 'End to end project', 'Every phase and every domain'],
  ['phase', 'Phase or stage', 'Choose the phases and domains'],
  ['focus', 'Focus area', 'Target specific domains'],
  ['results', 'Results', 'Open reports for a saved questionnaire'],
];

/** The user surveys; the last flag is false for one that is still a placeholder. */
export type UserSurvey = 'stakeholder' | 'change_impact' | 'readiness';
const USER_SURVEYS: [UserSurvey, string, string, boolean][] = [
  ['stakeholder', 'Stakeholder Survey', 'Interview stakeholders and rate their interest, influence and engagement', true],
  ['change_impact', 'Change Impact Survey', 'Interview the people affected and rate the impact on people, process, technology and policy', true],
  ['readiness', 'Business Readiness Survey', 'Check the business is ready for go-live', false],
];

export function Setup({ draft, setDraft, type, setType, lockName, onUserSurvey, children }: {
  draft: Draft; setDraft: (d: Draft) => void; type: SurveyType | 'results'; setType: (t: SurveyType | 'results') => void; lockName?: boolean; onUserSurvey?: (k: UserSurvey) => void;
  /** What follows the project survey choices, inside the same box (the Create button). */
  children?: ReactNode;
}) {
  const { bank } = useApp();
  const tog = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const groups = type === 'results' ? [] : selectGroups(bank, { ...draft, survey_type: type });
  const { total } = progress(groups, {});
  const project = (
    <>
      <div className={'types' + (lockName ? '' : ' two')}>
        {TYPES.filter(t => !lockName || t[0] !== 'results').map(([v, l, s]) => (
          <button key={v} className={'type' + (type === v ? ' on' : '')} onClick={() => { setType(v); if (v !== 'results') setDraft({ ...draft, survey_type: v }); }}>
            <b>{l}</b><small>{s}</small>
          </button>
        ))}
      </div>
      {(type === 'phase' || type === 'focus') && (
        <>
          <section className="fade-up">
            <div className="sec-h"><h4>Phases</h4><span><button className="link" onClick={() => setDraft({ ...draft, phases: PHASES })}>All</button> · <button className="link" onClick={() => setDraft({ ...draft, phases: [] })}>None</button></span></div>
            <div className="chips">{PHASES.map(p => <button key={p} className={'tag' + (draft.phases.includes(p) ? ' on' : '')} onClick={() => setDraft({ ...draft, phases: tog(draft.phases, p) })}>{p}</button>)}</div>
          </section>
          <section className="fade-up">
            <div className="sec-h"><h4>Work domains / teams</h4><span><button className="link" onClick={() => setDraft({ ...draft, domains: DOMAINS.map(d => d.id) })}>All</button> · <button className="link" onClick={() => setDraft({ ...draft, domains: [] })}>None</button></span></div>
            <div className="chips">{DOMAINS.map(d => <button key={d.id} className={'tag' + (draft.domains.includes(d.id) ? ' on' : '')} onClick={() => setDraft({ ...draft, domains: tog(draft.domains, d.id) })}><em>{d.id}</em>{d.n}</button>)}</div>
          </section>
        </>
      )}
      {type !== 'results' && <p className="mut count"><b>{groups.length}</b> deliverables · <b>{total}</b> questions match</p>}
      {children}
    </>
  );
  if (lockName) return <div className="setup"><section><h4>Survey type</h4>{project}</section></div>;
  // The name sits above both boxes because project surveys and user surveys share it.
  return (
    <div className="setup">
      <label className="field big"><span>Name this survey</span>
        <input id="qname" placeholder="e.g. Finance ERP – Gate 2 review" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
      </label>
      <section className="survey-box" aria-labelledby="box-project">
        <h2 id="box-project">Project Survey</h2>
        {project}
      </section>
      <hr className="survey-div" />
      <section className="survey-box" aria-labelledby="box-user">
        <h2 id="box-user">User Survey</h2>
        <div className="types">
          {USER_SURVEYS.map(([k, l, d, live]) => live && onUserSurvey
            ? <button key={k} className="type" onClick={() => onUserSurvey(k)}><b>{l}</b><small>{d}</small><em className="soon-tag go">Start →</em></button>
            : <button key={k} className="type soon" disabled aria-disabled title="Coming soon"><b>{l}</b><small>{d}</small><em className="soon-tag">Coming soon</em></button>)}
        </div>
      </section>
    </div>
  );
}
