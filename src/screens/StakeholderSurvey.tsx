import { backend } from '../backend';
import { Calculated, Choice, PeopleGrid, PersonCard, Pill, SurveyPage, type PersonProps } from '../components/survey';
import {
  ENGAGEMENT, FACTORS, LEVELS, influenceBand, interest, missingToComplete, scored, strategy,
  type Band, type Stakeholder, type StakeholderSurvey as Survey,
} from '../lib/stakeholder';
import { useApp } from '../lib/store';
import { RiskProfiles } from './RiskProfiles';

const BANDS: Band[] = ['High', 'Medium', 'Low'];

export function StakeholderSurvey({ initial, onClose }: { initial: Survey; onClose: () => void }) {
  return <SurveyPage<Survey, Stakeholder> initial={initial} listKey="stakeholders" kind="stakeholder" label="Stakeholder Survey" noun="stakeholder" tabLabel="Stakeholders"
    save={backend.saveStakeholderSurvey} Card={StakeholderCard} Summary={Summary} onClose={onClose}
    intro={list => `Add each stakeholder you interview. Rate Impact, Accountability and Influence on a 9 / 5 / 1 scale; Interest is worked out from Impact × Accountability. ${list.length ? `${list.filter(scored).length} of ${list.length} fully scored.` : ''}`} />;
}

function StakeholderCard(props: PersonProps<Stakeholder>) {
  const { p, set } = props, it = interest(p);
  return <PersonCard {...props} kind="stakeholder" noun="stakeholder" missing={missingToComplete(p)}
    pills={<>
      <Pill band={it?.band || null} label="Interest" /><Pill band={influenceBand(p.influence)} label="Influence" />
      {p.engagement && <span className={'sh-eng e-' + p.engagement}>{p.engagement}</span>}
    </>}
    scoring={<>
      {FACTORS.map(f => <Choice key={f.k} label={f.label} how={f.how} value={p[f.k]} set={v => set({ [f.k]: v })} options={LEVELS.map(l => ({ v: l, text: f.levels[l] }))} />)}
      <Calculated label="Interest" how="Calculated: Impact × Accountability. 81 or 45 = High; 25 or 9 = Medium; 5 or 1 = Low." score={it?.score} band={it?.band} hint="Rate Impact and Accountability" />
      <Choice label="Engagement" how="Where the stakeholder stands today." className="eng" value={p.engagement} set={v => set({ engagement: v })} options={ENGAGEMENT.map(e => ({ v: e, text: e, cls: 'e-' + e }))} />
    </>} />;
}

/** Risk profiles (admins only), Interest × Influence grid, the engagement spread and a table of every stakeholder. */
function Summary({ list }: { list: Stakeholder[] }) {
  const { profile } = useApp();
  const rated = list.map(p => ({ p, i: interest(p)?.band || null, f: influenceBand(p.influence) }));
  const placed = rated.flatMap(({ p, i, f }) => (i && f ? [{ id: p.id, name: p.name, role: p.role, y: f, x: i, cls: 'e-' + (p.engagement || 'none') }] : []));
  if (!list.length) return <p className="empty">Add stakeholders to see the summary.</p>;
  const order: Record<Band, number> = { High: 0, Medium: 1, Low: 2 };
  const rows = [...rated].sort((a, b) => (order[a.f || 'Low'] - order[b.f || 'Low']) || (order[a.i || 'Low'] - order[b.i || 'Low']) || a.p.name.localeCompare(b.p.name));
  return (
    <div className="sh-sum">
      {profile?.is_admin && <section className="rp-embed" aria-label="Risk profiles">
        <h3>Risk profiles</h3>
        <RiskProfiles survey="stakeholder" emails={list.flatMap(p => p.email || [])} />
      </section>}

      <section className="card">
        <h3>Interest and influence</h3>
        <p className="mut small">{placed.length} of {list.length} stakeholders placed. Unscored stakeholders are left off the grid.</p>
        <PeopleGrid label="Interest by influence" y="Influence" x="Interest" rows={BANDS} cols={[...BANDS].reverse()} people={placed} cell={(f, i) => strategy(i, f)} />
      </section>

      <section className="card">
        <h3>Engagement today</h3>
        <div className="sh-engbar">
          {ENGAGEMENT.map(e => { const n = list.filter(p => p.engagement === e).length; return <div key={e} className={'e-' + e}><b>{n}</b><span>{e}</span></div>; })}
        </div>
      </section>

      <section className="card sh-table-wrap">
        <h3>All stakeholders</h3>
        <div className="scroll">
          <table className="sh-table">
            <thead><tr><th>Stakeholder</th><th>Impact</th><th>Accountability</th><th>Interest</th><th>Influence</th><th>Engagement</th><th>Approach</th></tr></thead>
            <tbody>{rows.map(({ p, i, f }) => {
              const it = interest(p);
              return (
                <tr key={p.id}>
                  <td><b>{p.name || 'Unnamed'}</b><small>{p.role}</small></td>
                  <td>{p.impact ?? '–'}</td><td>{p.accountability ?? '–'}</td>
                  <td>{it ? `${it.band} (${it.score})` : '–'}</td>
                  <td>{f ? `${f} (${p.influence})` : '–'}</td>
                  <td>{p.engagement ? <span className={'sh-eng e-' + p.engagement}>{p.engagement}</span> : '–'}</td>
                  <td>{i && f ? strategy(i, f) : '–'}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
