import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { uid } from '../backend/types';
import { Sheet } from '../components/ui';
import { tap } from '../lib/platform';
import { useApp } from '../lib/store';
import type { Employee } from '../lib/types';
import {
  ENGAGEMENT, FACTORS, LEVELS, answeredCount, sectionsFrom, influenceBand, interest, missingToComplete, scored, strategy,
  type Band, type Stakeholder, type StakeholderSurvey as Survey,
} from '../lib/stakeholder';

type View = 'people' | 'summary';
const BANDS: Band[] = ['High', 'Medium', 'Low'];

export function StakeholderSurvey({ initial, onClose }: { initial: Survey; onClose: () => void }) {
  const { toast, profile } = useApp();
  const [employees, setEmployees] = useState<Employee[]>([]);
  // Only admins may read employee records; for them the email field suggests people.
  useEffect(() => { if (profile?.is_admin) backend.listEmployees().then(setEmployees).catch(() => {}); }, [profile?.is_admin]);
  const [first] = useState<Stakeholder | null>(() => (initial.stakeholders.length ? null : { id: uid(), name: '', role: '', answers: {} }));
  const [s, setS] = useState<Survey>(first ? { ...initial, stakeholders: [first] } : initial);
  const [view, setView] = useState<View>('people');
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const [openId, setOpenId] = useState<string | null>(first?.id || null);
  const [del, setDel] = useState<Stakeholder | null>(null);
  const timer = useRef<number>();
  const pending = useRef<Survey | null>(null);

  // Debounced autosave; anything still pending is saved when the screen closes.
  const save = (next: Survey) => backend.saveStakeholderSurvey(next).then(() => { pending.current = null; setSaved('saved'); }).catch(e => { setSaved('error'); toast(e.message, 'err'); });
  const update = (f: (cur: Survey) => Survey) => setS(cur => {
    const next = f(cur);
    pending.current = next; setSaved('saving'); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(next), 600);
    return next;
  });
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) save(pending.current); }, []);

  const patch = (id: string, p: Partial<Stakeholder>) => update(cur => ({ ...cur, stakeholders: cur.stakeholders.map(x => (x.id === id ? { ...x, ...p } : x)) }));
  const setCompleted = async (id: string, on: boolean) => {
    const next = { ...s, stakeholders: s.stakeholders.map(x => (x.id === id ? { ...x, completed_at: on ? new Date().toISOString() : null } : x)) };
    clearTimeout(timer.current); pending.current = next; setS(next); setSaved('saving'); tap();
    // The risk profile is written from the saved answers, so the save has to finish first.
    try { await backend.saveStakeholderSurvey(next); } catch (e: any) { setSaved('error'); toast(e.message, 'err'); return; }
    if (pending.current === next) { pending.current = null; setSaved('saved'); }
    if (!on) return;
    setOpenId(null);
    toast('Interview completed.', 'ok');
    // If this fails, an admin can start it again from the Risk profiles page.
    backend.submitInterview?.(s.id, id).catch(e => { if (profile?.is_admin) toast(e.message, 'err'); });
  };
  const add = () => {
    const n: Stakeholder = { id: uid(), name: '', role: '', answers: {} };
    update(cur => ({ ...cur, stakeholders: [...cur.stakeholders, n] }));
    setOpenId(n.id); setView('people'); tap();
    setTimeout(() => document.getElementById('sh-' + n.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };
  const remove = (id: string) => { update(cur => ({ ...cur, stakeholders: cur.stakeholders.filter(x => x.id !== id) })); setDel(null); };

  const list = s.stakeholders, done = list.filter(scored).length;
  const views: [View, string][] = [['people', 'Stakeholders'], ['summary', 'Summary']];
  return (
    <div className="assess">
      <header className="a-head">
        <button className="icon-btn" onClick={onClose} aria-label="Back">‹</button>
        <div className="a-title">
          <b>{s.name}</b>
          <small className={'save ' + saved}>{saved === 'saving' ? 'Saving…' : saved === 'error' ? 'Not saved – check the message and try again' : 'Stakeholder Survey · saved to Previous questionnaires'}</small>
        </div>
      </header>
      <nav className="seg sh-seg">
        {views.map(([v, l]) => <button key={v} className={view === v ? 'on' : ''} onClick={() => { setView(v); tap(); }}>{l}</button>)}
        <i className="seg-ind" style={{ width: 'calc((100% - 8px)/2)', transform: `translateX(${views.findIndex(x => x[0] === view) * 100}%)` }} />
      </nav>
      <div className="a-body pad">
        {view === 'people' ? <>
          <p className="mut small sh-intro">Add each stakeholder you interview. Rate Impact, Accountability and Influence on a 9 / 5 / 1 scale; Interest is worked out from Impact × Accountability. {list.length ? `${done} of ${list.length} fully scored.` : ''}</p>
          {list.map(p => (
            <StakeholderCard key={p.id} p={p} open={openId === p.id} toggle={() => setOpenId(openId === p.id ? null : p.id)}
              employees={employees} complete={on => setCompleted(p.id, on)}
              set={x => patch(p.id, x)} onDelete={() => setDel(p)} />
          ))}
          <button className="btn wide" onClick={add}>+ Add stakeholder</button>
        </> : <Summary list={list} />}
      </div>
      <Sheet open={!!del} onClose={() => setDel(null)} title={`Remove ${del?.name || 'this stakeholder'}?`}>
        <p className="mut">Their scores and interview notes are removed from this survey.</p>
        <button className="btn wide danger" onClick={() => del && remove(del.id)}>Remove stakeholder</button>
        <button className="btn wide" onClick={() => setDel(null)}>Cancel</button>
      </Sheet>
    </div>
  );
}

function Pill({ band, label }: { band: Band | null; label: string }) {
  return <span className={'sh-pill ' + (band || 'none')}>{label}{band ? `: ${band}` : ': –'}</span>;
}

function StakeholderCard({ p, open, toggle, set, onDelete, employees, complete }: { employees: Employee[]; complete: (on: boolean) => void; p: Stakeholder; open: boolean; toggle: () => void; set: (x: Partial<Stakeholder>) => void; onDelete: () => void }) {
  const it = interest(p), inf = influenceBand(p.influence), missing = missingToComplete(p);
  const { surveyQuestions } = useApp();
  const sections = useMemo(() => sectionsFrom(surveyQuestions), [surveyQuestions]);
  const ids = useMemo(() => sections.flatMap(x => x.qs.map(q => q[0])), [sections]);
  const setEmail = (email: string) => {
    const e = employees.find(x => x.email === email.trim().toLowerCase());
    set({ email, ...(e && !p.name.trim() ? { name: `${e.first_name} ${e.last_name}` } : {}), ...(e && !p.role.trim() ? { role: e.team || e.department } : {}) });
  };
  return (
    <section id={'sh-' + p.id} className={'card sh-card' + (open ? ' open' : '')}>
      <button className="sh-head" onClick={toggle} aria-expanded={open}>
        <span className="sh-who"><b>{p.name || 'New stakeholder'}</b><small>{p.role || 'Role or area not set'}</small></span>
        <span className="sh-pills">
          {p.completed_at && <span className="sh-pill sh-done">Completed</span>}
          <Pill band={it?.band || null} label="Interest" /><Pill band={inf} label="Influence" />
          {p.engagement && <span className={'sh-eng e-' + p.engagement}>{p.engagement}</span>}
        </span>
        <span className="sh-chev" aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="sh-body">
          <fieldset className="sh-fields" disabled={!!p.completed_at}>
          <div className="sh-row2">
            <label className="field"><span>Name</span><input value={p.name} placeholder="e.g. Jane Smith" onChange={e => set({ name: e.target.value })} /></label>
            <label className="field"><span>Role or area</span><input value={p.role} placeholder="e.g. Finance Director" onChange={e => set({ role: e.target.value })} /></label>
          </div>
          <label className="field"><span>Work email (used to find the team, department and region)</span>
            <input type="email" value={p.email || ''} placeholder="e.g. jane.smith@company.com" autoComplete="off" list={employees.length ? 'sh-emp-' + p.id : undefined} onChange={e => setEmail(e.target.value)} /></label>
          {employees.length > 0 && !!p.email?.trim() && !employees.some(e => e.email === p.email!.trim().toLowerCase()) && <p className="field-err">No employee record has this email, so the interview won't count toward a group's risk profile.</p>}
          {employees.length > 0 && <datalist id={'sh-emp-' + p.id}>{employees.map(e => <option key={e.id} value={e.email}>{e.first_name} {e.last_name}</option>)}</datalist>}

          <h4>Scoring</h4>
          <div className="sh-factors">
            {FACTORS.map(f => (
              <div key={f.k} className="sh-factor">
                <div className="sh-f-h"><b>{f.label}</b><small>{f.how}</small></div>
                <div className="sh-levels" role="radiogroup" aria-label={f.label}>
                  {LEVELS.map(l => (
                    <button key={l} role="radio" aria-checked={p[f.k] === l} className={'sh-lv' + (p[f.k] === l ? ' on' : '')}
                      onClick={() => { set({ [f.k]: p[f.k] === l ? undefined : l }); tap(); }}><b>{l}</b><span>{f.levels[l]}</span></button>
                  ))}
                </div>
              </div>
            ))}
            <div className="sh-factor calc">
              <div className="sh-f-h"><b>Interest</b><small>Calculated: Impact × Accountability. 81 or 45 = High; 25 or 9 = Medium; 5 or 1 = Low.</small></div>
              <div className="sh-interest">{it ? <><b>{it.score}</b><span className={'sh-pill ' + it.band}>{it.band}</span></> : <span className="mut small">Rate Impact and Accountability</span>}</div>
            </div>
            <div className="sh-factor">
              <div className="sh-f-h"><b>Engagement</b><small>Where the stakeholder stands today.</small></div>
              <div className="sh-levels eng" role="radiogroup" aria-label="Engagement">
                {ENGAGEMENT.map(e => (
                  <button key={e} role="radio" aria-checked={p.engagement === e} className={'sh-lv e-' + e + (p.engagement === e ? ' on' : '')}
                    onClick={() => { set({ engagement: p.engagement === e ? undefined : e }); tap(); }}><span>{e}</span></button>
                ))}
              </div>
            </div>
          </div>

          <h4>Interview <span className="mut">· {answeredCount(p, ids)} of {ids.length} answered</span></h4>
          {sections.map(sec => (
            <details key={sec.t} className="sh-sec" open={sec.t.startsWith('A')}>
              <summary>{sec.t}</summary>
              {sec.qs.map(([id, q]) => (
                <label key={id} className="sh-q">
                  {!(sec.qs.length === 1 && q.trim() === sec.t.replace(/^[A-Z]\.\s*/, '').trim()) && <span><em>{ids.indexOf(id) + 1}.</em> {q}</span>}
                  <textarea rows={2} value={p.answers[id] || ''} placeholder="Notes from the interview" onChange={e => set({ answers: { ...p.answers, [id]: e.target.value } })} />
                </label>
              ))}
            </details>
          ))}
          </fieldset>
          <div className="sh-complete">
            {p.completed_at ? <button className="btn wide" onClick={() => complete(false)}>Reopen to edit</button>
              : <button className="btn p wide" disabled={!!missing} onClick={() => complete(true)}>Complete interview</button>}
            <p className="mut small">{p.completed_at ? 'Completed. Reopen it to change the answers, then complete it again.' : missing ? `${missing} to complete the interview.` : 'When you complete it, the answers are combined with others from the same team, department and region into an anonymous risk profile for the project. It is written only once enough people have answered, and it shows no names.'}</p>
          </div>
          <div className="row-b sh-foot">
            <button className="link danger" onClick={onDelete}>Remove stakeholder</button>
            <button className="btn sm" onClick={toggle}>Done</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** Interest × Influence grid, the engagement spread and a table of every stakeholder. */
function Summary({ list }: { list: Stakeholder[] }) {
  const rated = list.map(p => ({ p, i: interest(p)?.band || null, f: influenceBand(p.influence) }));
  const placed = rated.filter(r => r.i && r.f);
  if (!list.length) return <p className="empty">Add stakeholders to see the summary.</p>;
  const order: Record<Band, number> = { High: 0, Medium: 1, Low: 2 };
  const rows = [...rated].sort((a, b) => (order[a.f || 'Low'] - order[b.f || 'Low']) || (order[a.i || 'Low'] - order[b.i || 'Low']) || a.p.name.localeCompare(b.p.name));
  return (
    <div className="sh-sum">
      <section className="card">
        <h3>Interest and influence</h3>
        <p className="mut small">{placed.length} of {list.length} stakeholders placed. Unscored stakeholders are left off the grid.</p>
        <div className="sh-grid" role="table" aria-label="Interest by influence">
          <span className="sh-axis y">Influence</span>
          {BANDS.map(f => (
            <div key={f} className="sh-grow" role="row">
              <span className="sh-gl" role="rowheader">{f}</span>
              {[...BANDS].reverse().map(i => {
                const who = placed.filter(r => r.f === f && r.i === i);
                return (
                  <div key={i} role="cell" className={'sh-cell s-' + strategy(i, f).replace(/\s+/g, '-')}>
                    <small>{strategy(i, f)}</small>
                    {who.map(r => <span key={r.p.id} className={'sh-name e-' + (r.p.engagement || 'none')} title={r.p.role}>{r.p.name || 'Unnamed'}</span>)}
                  </div>
                );
              })}
            </div>
          ))}
          <div className="sh-grow foot"><span />{[...BANDS].reverse().map(i => <span key={i} className="sh-gl x">{i}</span>)}</div>
          <span className="sh-axis x">Interest</span>
        </div>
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
