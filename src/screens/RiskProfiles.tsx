import { useEffect, useState } from 'react';
import { backend } from '../backend';
import { Gauge } from '../components/AreaGauges';
import { RiskGauges } from '../components/RiskGauges';
import { Sheet, fmtDate } from '../components/ui';
import { LEVELS, gaugeScore, riskSummary, type RiskSummary } from '../lib/riskSummary';
import { SURVEY_LABEL, type SurveyKind } from '../lib/stakeholder';
import { useApp } from '../lib/store';
import type { Employee, RiskGroup, RiskProfile } from '../lib/types';

const BANDS = ['High', 'Medium', 'Low'] as const;
type Filter = typeof BANDS[number] | 'waiting';
const place = (g: RiskGroup) => [g.region, g.sub_region].filter(Boolean).join(', ');
const title = (g: RiskGroup) => [g.team, g.department].filter(Boolean).join(', ') || place(g);
const SPREAD = { Most: 'Most of the group', 'About half': 'About half of the group', 'A few': 'A few in the group' };

const groupKey = (g: RiskGroup) => JSON.stringify([g.team, g.department, g.region, g.sub_region]);

/** Anonymous AI risk profiles of one survey kind, one per Team + Department + Region + Sub region. Render for admins only.
 *  With `emails` (the people in one open survey) it starts with their groups and can switch to every group. */
export function RiskProfiles({ survey, emails }: { survey: SurveyKind; emails?: string[] }) {
  const { toast } = useApp();
  const [all, setAll] = useState<RiskProfile[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [everyone, setEveryone] = useState(!emails);
  const [failed, setFailed] = useState('');
  const [filter, setFilter] = useState<Filter | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState('');
  const [del, setDel] = useState<RiskProfile | null>(null);

  const load = () => Promise.all([backend.listRiskProfiles(), emails ? backend.listEmployees() : []]).then(([l, e]) => { setEmployees(e); setAll(l); setFailed(''); }).catch(e => setFailed(e.message));
  useEffect(() => { load(); }, []);
  const rewrite = async (r: RiskProfile) => {
    setBusy(r.id);
    try { await backend.rewriteRiskProfile!(survey, r); toast('Risk profile updated.', 'ok'); await load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(''); }
  };

  if (failed) return <p className="empty">Could not load risk profiles: {failed}<br /><button className="link" onClick={load}>Try again</button></p>;
  if (!all) return <div>{[0, 1].map(i => <div key={i} className="card skel" />)}</div>;
  const here = new Set((emails || []).map(e => e.trim().toLowerCase()));
  const mine = new Set(employees.filter(e => here.has(e.email.toLowerCase())).map(groupKey));
  const list = all.filter(r => r.survey === survey && (everyone || mine.has(groupKey(r))));
  const kind = (r: RiskProfile): Filter => r.level || 'waiting';
  const order = (r: RiskProfile) => (r.level ? BANDS.indexOf(r.level) : 3);
  const shown = list.filter(r => !filter || kind(r) === filter).sort((a, b) => order(a) - order(b) || b.responses - a.responses || title(a).localeCompare(title(b)));
  const summary = riskSummary(list);
  const chips: [Filter, string][] = [...BANDS.map(b => [b, b] as [Filter, string]), ['waiting', 'Waiting for answers']];

  return (
    <>
      {emails && <div className="seg small rp-scope">{([[false, 'Groups in this survey'], [true, 'All groups']] as const).map(([v, l]) =>
        <button key={l} className={everyone === v ? 'on' : ''} aria-pressed={everyone === v} onClick={() => { setEveryone(v); setFilter(null); setOpen(null); }}>{l}</button>)}</div>}
      <p className="mut small">Risk to the project, written by AI from completed {SURVEY_LABEL[survey]} interviews. Results are anonymous: they are grouped by team, department, region and sub region, and a group stays hidden until enough people have answered.</p>
      {!list.length && <p className="empty">{everyone ? 'No results yet.' : 'No results yet for the groups in this survey.'} They appear here when interviews in a {SURVEY_LABEL[survey]} are completed for people in the Employees list.</p>}
      {summary && <Overall s={summary} />}
      {list.length > 0 && <h4>Risk per group</h4>}
      {list.length > 0 && <div className="chips rp-chips">
        <button className={'tag' + (!filter ? ' on' : '')} onClick={() => setFilter(null)}>All <em>{list.length}</em></button>
        {chips.map(([k, l]) => <button key={k} className={'tag' + (filter === k ? ' on' : '')} onClick={() => setFilter(filter === k ? null : k)}>{l} <em>{list.filter(r => kind(r) === k).length}</em></button>)}
      </div>}
      {list.length > 0 && !shown.length && <p className="empty">No groups here.</p>}

      {shown.map(r => {
        const on = open === r.id && !!r.level, ready = !r.level && r.responses >= r.min_responses;
        return (
          <section key={r.id} className="card rp">
            <button className="rp-head" aria-expanded={on} disabled={!r.level} onClick={() => setOpen(on ? null : r.id)}>
              <span><b>{title(r)}</b><small>{place(r)}</small></span>
              {r.level ? <span className="rp-dial"><Gauge value={gaugeScore(r.level)} /><span className={'sh-pill ' + r.level}>{r.level} risk</span></span> : <span className="sh-pill">{r.responses} of {r.min_responses} answers</span>}
            </button>
            {r.level ? <p className="rp-sum">{r.summary}</p> : <p className="rp-sum mut">{ready ? 'Enough people have answered, but the profile has not been written yet.' : 'Hidden until enough people have answered, so nobody can be identified.'}</p>}
            {on && <div className="rp-body">
              {r.risks.length > 0 && <><RiskGauges items={LEVELS.flatMap(l => r.risks.filter(x => x.level === l)).filter((x, i, a) => a.findIndex(y => y.theme === x.theme) === i)
                .map(x => ({ theme: x.theme, score: gaugeScore(x.level), note: SPREAD[x.spread] }))} />
                <h4>Risks to the project</h4>
                {r.risks.map((x, i) => <div key={i} className="rp-risk"><div className="row-b"><b>{x.theme}</b><span className={'sh-pill ' + x.level}>{x.level}</span></div><p>{x.finding}</p><small>{SPREAD[x.spread]}</small></div>)}</>}
              {r.actions.length > 0 && <><h4>Suggested actions</h4><ul>{r.actions.map((a, i) => <li key={i}>{a.action}<small>{[a.owner, a.timing].filter(Boolean).join(' · ')}</small></li>)}</ul></>}
              {r.gaps && <><h4>Not covered by the interviews</h4><p>{r.gaps}</p></>}
            </div>}
            {(on || ready) && <div className="row-b rp-foot">
              {on ? <button className="link" onClick={() => setDel(r)}>Delete profile</button> : <span />}
              {backend.rewriteRiskProfile && <button className="btn sm" disabled={!!busy} onClick={() => rewrite(r)}>{busy === r.id ? <><i className="spin" />Writing…</> : r.level ? 'Write again' : 'Write profile'}</button>}
            </div>}
            {r.level && <small className="rp-meta">Based on {r.written_responses} people · written {fmtDate(r.written_on + 'T12:00:00')}{r.responses !== r.written_responses ? ` · ${r.responses} have answered now` : ''}</small>}
          </section>
        );
      })}
      <Sheet open={!!del} onClose={() => setDel(null)} title={del ? `Delete the risk profile of ${title(del)}?` : ''}>
        <p className="mut">The interviews are kept. The profile is written again the next time someone in this group completes an interview.</p>
        <button className="btn wide danger" onClick={async () => { try { await backend.deleteRiskProfile(del!.id); toast('Deleted.', 'ok'); setDel(null); load(); } catch (e: any) { toast(e.message, 'err'); } }}>Delete profile</button>
        <button className="btn wide" onClick={() => setDel(null)}>Cancel</button>
      </Sheet>
    </>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The overall risk across every group that has a profile. */
function Overall({ s }: { s: RiskSummary }) {
  return (
    <section className="card rp-all" aria-label="Overall risk">
      <div className="row-b">
        <div className="ag-dial"><Gauge value={s.score} /><b className="ag-score">{s.score.toFixed(1)}</b></div>
        <div className="rp-title"><h3>Overall risk to the project</h3><small>{count(s.people, 'person', 'people')} in {count(s.groups, 'group', 'groups')}</small></div>
        <span className={'sh-pill big ' + s.level}>{s.level} risk</span>
      </div>
      <div className="rp-bar" aria-hidden>{LEVELS.map(l => s.spread[l].people > 0 && <i key={l} className={l} style={{ flexGrow: s.spread[l].people }} />)}</div>
      <div className="legend">{LEVELS.map(l => <span key={l}><i className={'rp-key ' + l} />{l}: {count(s.spread[l].groups, 'group', 'groups')}, {count(s.spread[l].people, 'person', 'people')}</span>)}</div>
      {s.level !== 'High' && s.highGroups.length > 0 && <p className="rp-note"><b>Needs attention:</b> {s.highGroups.map(g => `${title(g)} (${place(g)})`).join('; ')} {s.highGroups.length === 1 ? 'is' : 'are'} at high risk.</p>}

      {s.themes.length > 0 && <><h4>Average per risk</h4>
        <RiskGauges numbers items={s.themes.map(t => ({ theme: t.theme, score: t.score, note: `Found in ${t.groups} of ${count(s.groups, 'group', 'groups')}` }))} /></>}
      {s.themes.length > 0 && <><h4>Main risks</h4>
        <ul className="rp-themes">{s.themes.map(t => <li key={t.theme}><span>{t.theme}<small>Found in {t.groups} of {count(s.groups, 'group', 'groups')}</small></span><span className={'sh-pill ' + t.level}>{t.level}</span></li>)}</ul></>}
      {s.actions.length > 0 && <><h4>Start with</h4>
        <ul className="rp-first">{s.actions.map(({ action, group }) => <li key={group.id}>{action.action}<small>{[title(group), action.owner, action.timing].filter(Boolean).join(' · ')}</small></li>)}</ul></>}
      <small className="rp-meta">The gauges run from 1 (high risk) to 5 (low risk), like the questionnaire. The overall level is the average of the group levels, weighted by how many people answered. The gauge of each risk is the average of the groups where it was found; the Main risks list shows its highest level in any group.{s.waitingGroups > 0 ? ` ${count(s.waitingGroups, 'group is', 'groups are')} not included until enough people have answered.` : ''}</small>
    </section>
  );
}
