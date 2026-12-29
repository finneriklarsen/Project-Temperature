// The parts the user surveys (Stakeholder, Change Impact, Business Readiness) share: autosave, the page frame, and the pieces of an interview card.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { backend } from '../backend';
import { uid } from '../backend/types';
import { tap } from '../lib/platform';
import { useApp } from '../lib/store';
import { SURVEY_LABEL, answeredCount, sectionsFrom, type Band, type SurveyKind, type SurveyPerson, type SurveyQuestion } from '../lib/stakeholder';
import type { Employee } from '../lib/types';
import { RiskProfiles } from '../screens/RiskProfiles';
import { SurveyPlan } from '../screens/SurveyPlan';
import { Sheet } from './ui';

type SaveState = 'saved' | 'saving' | 'error';
export interface PersonProps<P extends SurveyPerson> {
  p: P; open: boolean; toggle: () => void; set: (x: Partial<P>) => void; onDelete: () => void; employees: Employee[]; complete: (on: boolean) => void;
}

/** One open survey: its people, autosave, completing an interview, and the frame around it. */
export function SurveyPage<S extends { id: string; name: string }, P extends SurveyPerson>({ initial, listKey, kind, label, noun, tabLabel, save: store, intro, Card, Summary, onClose }: {
  initial: S; listKey: keyof S; kind: SurveyKind; label: string;
  /** What a person in the list is called, e.g. "stakeholder"; `tabLabel` names the list. */
  noun: string; tabLabel: string;
  save: (s: S) => Promise<unknown>; intro: (list: P[]) => string;
  Card: (props: PersonProps<P>) => JSX.Element; Summary: (props: { list: P[] }) => JSX.Element; onClose: () => void;
}) {
  const { toast, profile, config } = useApp();
  const people = (x: S) => x[listKey] as unknown as P[];
  const withPeople = (x: S, l: P[]): S => ({ ...x, [listKey]: l });
  const blank = () => ({ id: uid(), name: '', role: '', answers: {} }) as unknown as P;
  const [employees, setEmployees] = useState<Employee[]>([]);
  // Only admins may read employee records; for them the email field suggests people.
  useEffect(() => { if (profile?.is_admin) backend.listEmployees().then(setEmployees).catch(() => {}); }, [profile?.is_admin]);
  const [first] = useState<P | null>(() => (people(initial).length ? null : blank()));
  const [s, setS] = useState<S>(first ? withPeople(initial, [first]) : initial);
  const [view, setView] = useState<'people' | 'summary' | 'temperature' | 'plan'>('people');
  const [saved, setSaved] = useState<SaveState>('saved');
  const [openId, setOpenId] = useState<string | null>(first?.id || null);
  const [del, setDel] = useState<P | null>(null);
  const timer = useRef<number>();
  const pending = useRef<S | null>(null);

  // Debounced autosave; anything still pending is saved when the screen closes.
  const save = (next: S) => store(next).then(() => { pending.current = null; setSaved('saved'); }).catch(e => { setSaved('error'); toast(e.message, 'err'); });
  const update = (f: (cur: P[]) => P[]) => setS(cur => {
    const next = withPeople(cur, f(people(cur)));
    pending.current = next; setSaved('saving'); clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(next), 600);
    return next;
  });
  useEffect(() => () => { clearTimeout(timer.current); if (pending.current) save(pending.current); }, []);

  const patch = (id: string, p: Partial<P>) => update(cur => cur.map(x => (x.id === id ? { ...x, ...p } : x)));
  const setCompleted = async (id: string, on: boolean) => {
    const next = withPeople(s, people(s).map(x => (x.id === id ? { ...x, completed_at: on ? new Date().toISOString() : null } : x)));
    clearTimeout(timer.current); pending.current = next; setS(next); setSaved('saving'); tap();
    // The risk profile is written from the saved answers, so the save has to finish first.
    try { await store(next); } catch (e: any) { setSaved('error'); toast(e.message, 'err'); return; }
    if (pending.current === next) { pending.current = null; setSaved('saved'); }
    if (!on) return;
    setOpenId(null);
    toast('Interview completed.', 'ok');
    // If this fails, an admin can start it again from the Temperature tab.
    backend.submitInterview?.(kind, s.id, id).catch(e => { if (profile?.is_admin) toast(e.message, 'err'); });
  };
  const add = () => {
    const n = blank();
    update(cur => [...cur, n]);
    setOpenId(n.id); setView('people'); tap();
    setTimeout(() => document.getElementById('sh-' + n.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  };

  const list = people(s);
  // The Temperature tab holds the anonymous risk profiles, starting with the groups of the people in this survey;
  // the plan and its presentation are made from them. Both are for admins only.
  const admin = !!profile?.is_admin;
  const deck = admin && config.features.pptExport;
  const views: [typeof view, ReactNode][] = [['people', tabLabel], ['summary', 'Summary']];
  if (admin) views.push(['temperature', 'Temperature']);
  if (deck) views.push(['plan', <><span className="lg-only">PowerPoint plan and recommendation</span><span className="sm-only">PowerPoint</span></>]);
  return (
    <div className="assess">
      <header className="a-head">
        <button className="icon-btn" onClick={onClose} aria-label="Back">‹</button>
        <div className="a-title">
          <b>{s.name}</b>
          <small className={'save ' + saved}>{saved === 'saving' ? 'Saving…' : saved === 'error' ? 'Not saved – check the message and try again' : `${label} · saved to Previous questionnaires`}</small>
        </div>
      </header>
      <nav className="seg sh-seg">
        {views.map(([v, l]) => <button key={v} className={view === v ? 'on' : ''} onClick={() => { setView(v); tap(); }}>{l}</button>)}
        <i className="seg-ind" style={{ width: `calc((100% - 8px)/${views.length})`, transform: `translateX(${views.findIndex(x => x[0] === view) * 100}%)` }} />
      </nav>
      <div className="a-body pad">
        {view === 'people' ? <>
          <p className="mut small sh-intro">{intro(list)}</p>
          {list.map(p => (
            <Card key={p.id} p={p} open={openId === p.id} toggle={() => setOpenId(openId === p.id ? null : p.id)}
              employees={employees} complete={on => setCompleted(p.id, on)}
              set={x => patch(p.id, x)} onDelete={() => setDel(p)} />
          ))}
          <button className="btn wide" onClick={add}>+ Add {noun}</button>
        </> : view === 'temperature' && admin ? <section className="rp-embed" aria-label="Risk profiles"><RiskProfiles survey={kind} emails={list.flatMap(p => p.email || [])} /></section>
          : view === 'plan' && deck ? <SurveyPlan kind={kind} name={s.name} people={list} /> : <Summary list={list} />}
      </div>
      <Sheet open={!!del} onClose={() => setDel(null)} title={`Remove ${del?.name || `this ${noun}`}?`}>
        <p className="mut">Their scores and interview notes are removed from this survey.</p>
        <button className="btn wide danger" onClick={() => { if (del) { update(cur => cur.filter(x => x.id !== del.id)); setDel(null); } }}>Remove {noun}</button>
        <button className="btn wide" onClick={() => setDel(null)}>Cancel</button>
      </Sheet>
    </div>
  );
}

export function Pill({ band, label }: { band: Band | null; label: string }) {
  return <span className={'sh-pill ' + (band || 'none')}>{label}{band ? `: ${band}` : ': –'}</span>;
}

/** For a survey whose questions are answered with buttons as well as notes: which questions this person gets, and how each is asked. */
export interface Guide { show: (q: SurveyQuestion) => boolean; isDone: (q: SurveyQuestion) => boolean; done: number; tags: (q: SurveyQuestion) => ReactNode; ask: (q: SurveyQuestion) => ReactNode }

/** A person's card: name and pills on top; contact fields, scoring, interview questions and completing it inside. */
export function PersonCard<P extends SurveyPerson>({ p, open, toggle, set, onDelete, employees, complete, kind, noun, pills, scoring, missing, guide }: PersonProps<P> & {
  kind: SurveyKind; noun: string; pills: ReactNode; scoring: ReactNode; missing: string | null; guide?: Guide;
}) {
  const patch = (x: Partial<SurveyPerson>) => set(x as Partial<P>);
  const { surveyQuestions } = useApp();
  const sections = useMemo(() => sectionsFrom(surveyQuestions, kind), [surveyQuestions, kind]);
  const ids = useMemo(() => sections.flatMap(x => x.qs.map(q => q[0])), [sections]);
  const byId = useMemo(() => new Map(surveyQuestions.filter(q => q.survey === kind).map(q => [q.id, q])), [surveyQuestions, kind]);
  // Questions keep their number when some are left out for this person.
  const shown = guide ? sections.map(x => ({ ...x, qs: x.qs.filter(([id]) => guide.show(byId.get(id)!)) })).filter(x => x.qs.length) : sections;
  const setEmail = (email: string) => {
    const e = employees.find(x => x.email === email.trim().toLowerCase());
    patch({ email, ...(e && !p.name.trim() ? { name: `${e.first_name} ${e.last_name}` } : {}), ...(e && !p.role.trim() ? { role: e.team || e.department } : {}) });
  };
  return (
    <section id={'sh-' + p.id} className={'card sh-card' + (open ? ' open' : '')}>
      <button className="sh-head" onClick={toggle} aria-expanded={open}>
        <span className="sh-who"><b>{p.name || `New ${noun}`}</b><small>{p.role || 'Role or area not set'}</small></span>
        <span className="sh-pills">{p.completed_at && <span className="sh-pill sh-done">Completed</span>}{pills}</span>
        <span className="sh-chev" aria-hidden>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="sh-body">
          <fieldset className="sh-fields" disabled={!!p.completed_at}>
          <div className="sh-row2">
            <label className="field"><span>Name</span><input value={p.name} placeholder="e.g. Jane Smith" onChange={e => patch({ name: e.target.value })} /></label>
            <label className="field"><span>Role or area</span><input value={p.role} placeholder="e.g. Finance Director" onChange={e => patch({ role: e.target.value })} /></label>
          </div>
          <label className="field"><span>Work email (used to find the team, department and region)</span>
            <input type="email" value={p.email || ''} placeholder="e.g. jane.smith@company.com" autoComplete="off" list={employees.length ? 'sh-emp-' + p.id : undefined} onChange={e => setEmail(e.target.value)} /></label>
          {employees.length > 0 && !!p.email?.trim() && !employees.some(e => e.email === p.email!.trim().toLowerCase()) && <p className="field-err">No employee record has this email, so the interview won't count toward a group's risk profile.</p>}
          {employees.length > 0 && <datalist id={'sh-emp-' + p.id}>{employees.map(e => <option key={e.id} value={e.email}>{e.first_name} {e.last_name}</option>)}</datalist>}

          <h4>Scoring</h4>
          <div className="sh-factors">{scoring}</div>

          <h4>Interview <span className="mut">· {guide ? guide.done : answeredCount(p, ids)} of {shown.reduce((n, x) => n + x.qs.length, 0)} answered</span></h4>
          {shown.map((sec, i) => (
            <details key={sec.t} className="sh-sec" open={i === 0}>
              <summary>{sec.t}{guide && <small className="br-n">{sec.qs.filter(([id]) => guide.isDone(byId.get(id)!)).length} of {sec.qs.length}</small>}</summary>
              {sec.qs.map(([id, q]) => guide ? (
                <div key={id} className="sh-q">
                  <span><em>{ids.indexOf(id) + 1}.</em> {q}</span>
                  <span className="br-tags">{guide.tags(byId.get(id)!)}</span>
                  {guide.ask(byId.get(id)!)}
                  <textarea rows={byId.get(id)!.rules?.open ? 2 : 1} aria-label={`Notes: ${q}`} value={p.answers[id] || ''} placeholder={byId.get(id)!.rules?.open ? 'Answer' : 'Notes (optional)'} onChange={e => patch({ answers: { ...p.answers, [id]: e.target.value } })} />
                </div>
              ) : (
                <label key={id} className="sh-q">
                  {!(sec.qs.length === 1 && q.trim() === sec.t.replace(/^[A-Z]\.\s*/, '').trim()) && <span><em>{ids.indexOf(id) + 1}.</em> {q}</span>}
                  <textarea rows={2} value={p.answers[id] || ''} placeholder="Notes from the interview" onChange={e => patch({ answers: { ...p.answers, [id]: e.target.value } })} />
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
            <button className="link danger" onClick={onDelete}>Remove {noun}</button>
            <button className="btn sm" onClick={toggle}>Done</button>
          </div>
        </div>
      )}
    </section>
  );
}

/** One scored factor: what it is, and a button per choice. Choosing the current one again clears it. */
export function Choice<T extends string | number>({ label, how, value, options, set, className = '' }: {
  label: string; how: string; value?: T; options: { v: T; text: string; sub?: string; cls?: string }[]; set: (v: T | undefined) => void; className?: string;
}) {
  return (
    <div className="sh-factor">
      <div className="sh-f-h"><b>{label}</b><small>{how}</small></div>
      <div className={'sh-levels ' + className} role="radiogroup" aria-label={label}>
        {options.map(o => (
          <button key={o.v} role="radio" aria-checked={value === o.v} className={'sh-lv' + (o.cls ? ' ' + o.cls : '') + (value === o.v ? ' on' : '')}
            onClick={() => { set(value === o.v ? undefined : o.v); tap(); }}>{typeof o.v === 'number' && <b>{o.v}</b>}<span>{o.text}</span>{o.sub && <small>{o.sub}</small>}</button>
        ))}
      </div>
    </div>
  );
}

/** A score worked out from the others. */
export function Calculated({ label, how, score, band, hint }: { label: string; how: string; score?: number; band?: Band; hint: string }) {
  return (
    <div className="sh-factor calc">
      <div className="sh-f-h"><b>{label}</b><small>{how}</small></div>
      <div className="sh-interest">{band ? <><b>{score}</b><span className={'sh-pill ' + band}>{band}</span></> : <span className="mut small">{hint}</span>}</div>
    </div>
  );
}

/** A 3 × 3 grid that places each person by two bands, with what each cell calls for. */
export function PeopleGrid<Y extends string, X extends string>({ label, y, x, rows, cols, people, cell }: {
  label: string; y: string; x: string; rows: readonly Y[]; cols: readonly X[];
  people: { id: string; name: string; role: string; y: Y; x: X; cls: string }[]; cell: (y: Y, x: X) => string;
}) {
  return (
    <div className="sh-grid" role="table" aria-label={label}>
      <span className="sh-axis y">{y}</span>
      {rows.map(r => (
        <div key={r} className="sh-grow" role="row">
          <span className="sh-gl" role="rowheader">{r}</span>
          {cols.map(c => (
            <div key={c} role="cell" className={'sh-cell s-' + cell(r, c).replace(/\s+/g, '-')}>
              <small>{cell(r, c)}</small>
              {people.filter(p => p.y === r && p.x === c).map(p => <span key={p.id} className={'sh-name ' + p.cls} title={p.role}>{p.name || 'Unnamed'}</span>)}
            </div>
          ))}
        </div>
      ))}
      <div className="sh-grow foot"><span />{cols.map(c => <span key={c} className="sh-gl x">{c}</span>)}</div>
      <span className="sh-axis x">{x}</span>
    </div>
  );
}

/** Switches an admin page between the user surveys. */
export function SurveySwitch({ kind, set }: { kind: SurveyKind; set: (k: SurveyKind) => void }) {
  return <div className="seg small sq-kind">{(Object.keys(SURVEY_LABEL) as SurveyKind[]).map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => set(k)}>{SURVEY_LABEL[k]}</button>)}</div>;
}
