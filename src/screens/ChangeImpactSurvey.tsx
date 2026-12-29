import { backend } from '../backend';
import { ThemeIcon } from '../components/RiskGauges';
import { Calculated, Choice, PeopleGrid, PersonCard, Pill, SurveyPage, type PersonProps } from '../components/survey';
import {
  IMPACT_LEVELS, IMPACT_TYPES, READINESS, approach, impactBand, impactMissing, impactScored, overallImpact, typeImpact,
  type ChangeImpactSurvey as Survey, type Readiness, type Respondent,
} from '../lib/changeImpact';
import { LEVELS, type Band } from '../lib/stakeholder';

const BANDS: Band[] = ['High', 'Medium', 'Low'];
const cls = (r?: Readiness) => 'e-' + (r ? r.replace(/\s+/g, '-') : 'none');
const round = (n: number) => Math.round(n * 10) / 10;

export function ChangeImpactSurvey({ initial, onClose }: { initial: Survey; onClose: () => void }) {
  return <SurveyPage<Survey, Respondent> initial={initial} listKey="respondents" kind="change_impact" label="Change Impact Survey" noun="person" tabLabel="People interviewed"
    save={backend.saveChangeImpactSurvey} Card={RespondentCard} Summary={Summary} onClose={onClose}
    intro={list => `Add each person you interview. Rate how much the change affects their area for People, Process, Technology and Policy on a 9 / 5 / 1 scale; the overall impact is the average. ${list.length ? `${list.filter(impactScored).length} of ${list.length} fully scored.` : ''}`} />;
}

function RespondentCard(props: PersonProps<Respondent>) {
  const { p, set } = props, all = overallImpact(p);
  return <PersonCard {...props} kind="change_impact" noun="person" missing={impactMissing(p)}
    pills={<><Pill band={all?.band || null} label="Impact" />{p.readiness && <span className={'sh-eng ' + cls(p.readiness)}>{p.readiness}</span>}</>}
    scoring={<>
      {IMPACT_TYPES.map(t => <Choice key={t.k} label={`${t.label} impact`} how={t.how} value={p[t.k]} set={v => set({ [t.k]: v })} options={LEVELS.map(l => ({ v: l, text: IMPACT_LEVELS[l] }))} />)}
      <Calculated label="Overall impact" how="Calculated: the average of the four. 7 or more = High; 3 or more = Medium; below 3 = Low." score={all?.score} band={all?.band} hint="Rate all four impact types" />
      <Choice label="Readiness" how="How prepared the person's area is for the change today." className="ready" value={p.readiness} set={v => set({ readiness: v })} options={READINESS.map(r => ({ v: r, text: r, cls: cls(r) }))} />
    </>} />;
}

/** Impact per type, the impact × readiness grid, the readiness spread and a table of everyone interviewed. */
function Summary({ list }: { list: Respondent[] }) {
  if (!list.length) return <p className="empty">Add the people you interview to see the summary.</p>;
  const rated = list.map(p => ({ p, all: overallImpact(p) }));
  const placed = rated.flatMap(({ p, all }) => (all && p.readiness ? [{ id: p.id, name: p.name, role: p.role, y: all.band, x: p.readiness, cls: cls(p.readiness) }] : []));
  const rows = [...rated].sort((a, b) => (b.all?.score ?? 0) - (a.all?.score ?? 0) || READINESS.indexOf(a.p.readiness!) - READINESS.indexOf(b.p.readiness!) || a.p.name.localeCompare(b.p.name));
  const done = rated.flatMap(r => (r.all ? [r.all.score] : []));
  const avg = done.length ? done.reduce((a, b) => a + b, 0) / done.length : null;
  return (
    <div className="sh-sum">
      <section className="card">
        <div className="row-b ci-head">
          <div className="rp-title">
            <h3>Impact by type</h3>
            <p className="mut small">The average rating of everyone interviewed, from 1 (minor or none) to 9 (significant).</p>
          </div>
          {avg !== null && <span className={'sh-pill big ' + impactBand(avg)}>Overall: {impactBand(avg)} ({round(avg)})</span>}
        </div>
        <ul className="avg-list">
          {IMPACT_TYPES.map(t => {
            const x = typeImpact(list, t.k);
            return (
              <li key={t.k}>
                <ThemeIcon theme={t.theme} />
                <div className="avg-main">
                  <b>{t.label}</b>
                  {x && <>
                    <div className="rp-bar" aria-hidden>{BANDS.map((b, i) => x.counts[i] > 0 && <i key={b} className={b} style={{ flexGrow: x.counts[i] }} />)}</div>
                    <small>{LEVELS.map((l, i) => `${x.counts[i]} ${IMPACT_LEVELS[l].toLowerCase()}`).join(' · ')}</small>
                  </>}
                </div>
                <b className="avg-n">{x ? round(x.score) : '–'}</b>
                <span className={'sh-pill ' + (x?.band || 'none')}>{x?.band || 'Not rated'}</span>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card">
        <h3>Impact and readiness</h3>
        <p className="mut small">{placed.length} of {list.length} people placed. Anyone not fully scored is left off the grid.</p>
        <PeopleGrid label="Overall impact by readiness" y="Impact" x="Readiness" rows={BANDS} cols={READINESS} people={placed} cell={approach} />
      </section>

      <section className="card">
        <h3>Readiness today</h3>
        <div className="sh-engbar ready">
          {READINESS.map(r => <div key={r} className={cls(r)}><b>{list.filter(p => p.readiness === r).length}</b><span>{r}</span></div>)}
        </div>
      </section>

      <section className="card sh-table-wrap">
        <h3>Everyone interviewed</h3>
        <div className="scroll">
          <table className="sh-table">
            <thead><tr><th>Person</th>{IMPACT_TYPES.map(t => <th key={t.k}>{t.label}</th>)}<th>Overall impact</th><th>Readiness</th><th>Approach</th></tr></thead>
            <tbody>{rows.map(({ p, all }) => (
              <tr key={p.id}>
                <td><b>{p.name || 'Unnamed'}</b><small>{p.role}</small></td>
                {IMPACT_TYPES.map(t => <td key={t.k}>{p[t.k] ?? '–'}</td>)}
                <td>{all ? `${all.band} (${round(all.score)})` : '–'}</td>
                <td>{p.readiness ? <span className={'sh-eng ' + cls(p.readiness)}>{p.readiness}</span> : '–'}</td>
                <td>{all && p.readiness ? approach(all.band, p.readiness) : '–'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
