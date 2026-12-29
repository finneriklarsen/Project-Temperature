import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { Sheet } from '../components/ui';
import { CSV_TEMPLATE, FIELDS, STATUSES, SURVEYS, blankEmployee, cleanEmployee, employeeProblem, readImport, type EmployeeField, type ImportResult } from '../lib/employees';
import { exportEmployees } from '../lib/exportEmployees';
import { saveFile } from '../lib/platform';
import { useApp } from '../lib/store';
import type { AssignedSurvey, Employee, EmployeeStatus } from '../lib/types';

const PAGE = 25;
const LIT: Record<EmployeeStatus, string> = { 'Not started': 'R', 'In progress': 'A', Completed: 'G' };
type SortKey = EmployeeField | 'survey' | 'status';
const COLUMNS: [SortKey, string][] = [...FIELDS, ['survey', 'Survey assigned'], ['status', 'Completion status']];
/** Text a column sorts by. Statuses sort by the average progress of the assigned surveys; people without a survey come last. */
const sortText = (e: Employee, k: SortKey) => {
  if (k !== 'survey' && k !== 'status') return e[k];
  const has = SURVEYS.filter(([s]) => e.surveys[s]);
  if (!has.length) return '~';
  return k === 'survey' ? has.map(([, short]) => short).join() : (has.reduce((n, [s]) => n + STATUSES.indexOf(e.surveys[s]!), 0) / has.length).toFixed(3);
};
const nameOf = (e: Employee) => `${e.first_name} ${e.last_name}`;
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
/** Breaks before the @ when the column is narrow. */
const Email = ({ v }: { v: string }) => <>{v.split('@')[0]}<wbr />{v.slice(v.indexOf('@'))}</>;
const EDIT = 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5';

/** Employee records. Admins only: the tab is hidden for everyone else, and the database refuses them too. */
export function Employees() {
  const { toast } = useApp();
  const [list, setList] = useState<Employee[] | null>(null);
  const [failed, setFailed] = useState('');
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [region, setRegion] = useState('');
  const [survey, setSurvey] = useState<AssignedSurvey | 'none' | ''>('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<{ k: SortKey; dir: 1 | -1 }>({ k: 'first_name', dir: 1 });
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Employee | null>(null);
  const [remove, setRemove] = useState<Employee | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => backend.listEmployees().then(l => { setList(l); setFailed(''); }).catch(e => setFailed(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => setPage(0), [search, dept, region, survey, status, sort]);

  const all = list || [];
  const options = (k: EmployeeField) => [...new Set(all.map(e => e[k]).filter(Boolean))].sort();
  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    // With a survey and a status chosen, the status must be that survey's own.
    const matches = (e: Employee) => {
      if (survey === 'none') return !Object.keys(e.surveys).length;
      const has = survey ? [e.surveys[survey]] : Object.values(e.surveys);
      return status ? has.includes(status as EmployeeStatus) : !survey || !!has[0];
    };
    return all
      .filter(e => (!dept || e.department === dept) && (!region || e.region === region) && matches(e))
      .filter(e => { const hay = [...FIELDS.map(([k]) => e[k]), ...SURVEYS.flatMap(([k, , full]) => e.surveys[k] ? [full, e.surveys[k]] : [])].join(' ').toLowerCase(); return words.every(w => hay.includes(w)); })
      .sort((a, b) => sort.dir * (sortText(a, sort.k).localeCompare(sortText(b, sort.k)) || nameOf(a).localeCompare(nameOf(b))));
  }, [list, search, dept, region, survey, status, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1);
  const rows = shown.slice(at * PAGE, (at + 1) * PAGE);

  const act = async (f: () => Promise<unknown>, msg: string, done: () => void) => {
    setBusy(true);
    try { await f(); toast(msg, 'ok'); done(); await load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
  };

  const exportStatus = async () => {
    setBusy(true);
    try {
      const surveyName = survey === 'none' ? 'No survey assigned' : SURVEYS.find(([k]) => k === survey)?.[2];
      await exportEmployees(shown, [['Search', search.trim() || 'None'], ['Department', dept || 'All departments'], ['Region', region || 'All regions'], ['Survey', surveyName || 'All surveys'], ['Status', status || 'All statuses']], all.length);
      toast(`Exported ${shown.length} ${shown.length === 1 ? 'employee' : 'employees'}.`, 'ok');
    } catch (e: any) { toast('Could not export: ' + e.message, 'err'); } finally { setBusy(false); }
  };

  const actions = (e: Employee) => <>
    <button className="icon-btn" aria-label={`Edit ${nameOf(e)}`} onClick={() => setEdit(e)}><Icon d={EDIT} /></button>
    <button className="icon-btn t-r" aria-label={`Delete ${nameOf(e)}`} onClick={() => setRemove(e)}><Icon d={BIN} /></button>
  </>;

  return (
    <div className="pad page emp">
      <h1 className="page-h">Employees</h1>
      <div className="row">
        <button className="btn p" disabled={!list} onClick={() => setEdit(blankEmployee())}><Icon d="M12 5v14M5 12h14" />Add employee</button>
        <button className="btn" disabled={!list} onClick={() => setImporting(true)}><Icon d="M12 16V5M7 10l5-5 5 5M4 19h16" />Import employees (CSV)</button>
        <button className="btn" disabled={busy || !shown.length} onClick={exportStatus}><Icon d="M12 5v11M7 11l5 5 5-5M4 19h16" />Export status to Excel</button>
      </div>
      <div className="search emp-search">
        <input type="search" placeholder="Search name, email, team…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search employees" />
        <select value={dept} onChange={e => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{options('department').map(o => <option key={o}>{o}</option>)}</select>
        <select value={region} onChange={e => setRegion(e.target.value)} aria-label="Region"><option value="">All regions</option>{options('region').map(o => <option key={o}>{o}</option>)}</select>
        <select value={survey} onChange={e => { setSurvey(e.target.value as typeof survey); if (e.target.value === 'none') setStatus(''); }} aria-label="Survey assigned"><option value="">All surveys</option>{SURVEYS.map(([k, , full]) => <option key={k} value={k}>{full}</option>)}<option value="none">No survey assigned</option></select>
        <select value={status} disabled={survey === 'none'} onChange={e => setStatus(e.target.value)} aria-label="Completion status"><option value="">All statuses</option>{STATUSES.map(o => <option key={o}>{o}</option>)}</select>
      </div>

      {failed && <p className="empty">Could not load employees: {failed}<br /><button className="link" onClick={load}>Try again</button></p>}
      {!list && !failed && <div>{[0, 1, 2].map(i => <div key={i} className="card skel" />)}</div>}
      {list && !shown.length && <p className="empty">{list.length ? 'No employees match these filters.' : 'No employees yet. Add one, or import a CSV file.'}</p>}

      {rows.length > 0 && <>
        <div className="emp-legend">{STATUSES.map(s => <span key={s}><Light status={s} />{s}</span>)}<span><i className="emp-none">–</i>Not assigned</span></div>
        <div className="card emp-table">
          <table>
            <thead><tr>
              {COLUMNS.map(([k, l]) => <th key={k} className={k === 'survey' || k === 'status' ? 'mid' : undefined} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                <button onClick={() => setSort(s => ({ k, dir: s.k === k && s.dir === 1 ? -1 : 1 }))}>{l}<i>{sort.k === k ? (sort.dir === 1 ? '↑' : '↓') : ''}</i></button>
              </th>)}
              <th aria-label="Actions" />
            </tr></thead>
            <tbody>{rows.map(e => <tr key={e.id}>
              {FIELDS.map(([k]) => <td key={k} className={k}>{k === 'email' ? <Email v={e.email} /> : e[k] || '–'}</td>)}
              <td><div className="emp-four">{SURVEYS.map(([k, short, full]) => <SurveyButton key={k} on={!!e.surveys[k]} label={short} full={full} who={nameOf(e)} onClick={() => setEdit(e)} />)}</div></td>
              <td><div className="emp-four lights">{SURVEYS.map(([k, , full]) => <Light key={k} status={e.surveys[k]} survey={full} />)}</div></td>
              <td><div className="emp-act">{actions(e)}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="emp-cards">
          {rows.map(e => <div key={e.id} className="card">
            <div className="row-b"><div><b>{nameOf(e)}</b><small>{e.email}</small></div><div className="emp-act">{actions(e)}</div></div>
            <small className="emp-more">{[e.team, e.department].filter(Boolean).join(' · ')}<br />{[e.region, e.sub_region].filter(Boolean).join(' · ')}</small>
            <div className="emp-four">{SURVEYS.map(([k, short, full]) => <div key={k}><SurveyButton on={!!e.surveys[k]} label={short} full={full} who={nameOf(e)} onClick={() => setEdit(e)} /><Light status={e.surveys[k]} survey={full} /></div>)}</div>
          </div>)}
        </div>
        <div className="emp-pager">
          <span className="mut small">{at * PAGE + 1}–{at * PAGE + rows.length} of {shown.length}{shown.length !== all.length ? ` (${all.length} in total)` : ''}</span>
          {pages > 1 && <div className="row"><button className="btn sm" disabled={!at} onClick={() => setPage(at - 1)}>Previous</button><button className="btn sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</button></div>}
        </div>
      </>}

      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit && all.some(x => x.id === edit.id) ? 'Edit employee' : 'Add employee'}>
        {edit && <EmployeeForm key={edit.id} initial={edit} all={all} busy={busy} options={options} onCancel={() => setEdit(null)}
          onSave={e => act(() => backend.saveEmployees([e]), 'Saved.', () => setEdit(null))} />}
      </Sheet>
      <Sheet open={!!remove} onClose={() => setRemove(null)} title={remove ? `Delete ${nameOf(remove)}?` : ''}>
        {remove && <>
          <p className="mut">This removes the employee record. It can't be undone.</p>
          <button className="btn wide danger" disabled={busy} onClick={() => act(() => backend.deleteEmployee(remove.id), 'Deleted.', () => setRemove(null))}>Delete for good</button>
          <button className="btn wide" onClick={() => setRemove(null)}>Cancel</button>
        </>}
      </Sheet>
      <Sheet open={importing} onClose={() => setImporting(false)} title="Import employees">
        {importing && <ImportForm all={all} busy={busy} onSave={r => act(() => backend.saveEmployees(r.save), `Imported: ${r.added} added, ${r.updated} updated.`, () => setImporting(false))} />}
      </Sheet>
    </div>
  );
}

/** A small button per survey: filled when assigned, faint when not. Opens the record, where surveys are assigned. */
function SurveyButton({ on, label, full, who, onClick }: { on: boolean; label: string; full: string; who: string; onClick: () => void }) {
  return <button className={'emp-survey' + (on ? ' on' : '')} title={`${full}: ${on ? 'assigned' : 'not assigned'}`} aria-label={`${full}: ${on ? 'assigned' : 'not assigned'}. Edit ${who}`} onClick={onClick}>{label}</button>;
}

/** Red, amber or green, always in the same place, so the status can also be read without color. */
function Light({ status, survey }: { status?: EmployeeStatus; survey?: string }) {
  if (!status) return <i className="emp-none" title={`${survey}: not assigned`} aria-hidden>–</i>;
  const label = survey ? `${survey}: ${status}` : undefined;
  return <span className="emp-light" role={label && 'img'} aria-label={label} aria-hidden={label ? undefined : true} title={label}>{(['R', 'A', 'G'] as const).map(c => <i key={c} className={LIT[status] === c ? c : ''} />)}</span>;
}

function EmployeeForm({ initial, all, busy, options, onSave, onCancel }: { initial: Employee; all: Employee[]; busy: boolean; options: (k: EmployeeField) => string[]; onSave: (e: Employee) => void; onCancel: () => void }) {
  const [e, setE] = useState(initial);
  const [err, setErr] = useState('');
  return (
    <form noValidate onChange={() => setErr('')} onSubmit={ev => {
      ev.preventDefault();
      const c = cleanEmployee(e);
      const p = employeeProblem(c) || (all.some(x => x.id !== c.id && x.email === c.email) ? 'Another employee already has this email' : null);
      if (p) setErr(p + '.'); else { setErr(''); onSave(c); }
    }}>
      <div className="emp-form">
        {FIELDS.map(([k, l]) => (
          <label key={k} className={'field ' + k}><span>{l}</span>
            <input type={k === 'email' ? 'email' : 'text'} value={e[k]} autoComplete="off" list={['team', 'department', 'region', 'sub_region'].includes(k) ? 'emp-' + k : undefined} onChange={x => setE({ ...e, [k]: x.target.value })} />
          </label>
        ))}
        {SURVEYS.map(([k, , full]) => (
          <label key={k} className="field"><span>{full}</span>
            <select value={e.surveys[k] || ''} onChange={x => { const { [k]: _, ...rest } = e.surveys; setE({ ...e, surveys: x.target.value ? { ...rest, [k]: x.target.value as EmployeeStatus } : rest }); }}><option value="">Not assigned</option>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
          </label>
        ))}
      </div>
      {(['team', 'department', 'region', 'sub_region'] as const).map(k => <datalist key={k} id={'emp-' + k}>{options(k).map(o => <option key={o} value={o} />)}</datalist>)}
      {err && <p className="field-err" role="alert">{err}</p>}
      <button className="btn p wide" disabled={busy}>Save</button>
      <button type="button" className="btn wide" onClick={onCancel}>Cancel</button>
    </form>
  );
}

function ImportForm({ all, busy, onSave }: { all: Employee[]; busy: boolean; onSave: (r: ImportResult) => void }) {
  const [res, setRes] = useState<ImportResult | null>(null);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const read = async (f?: File) => {
    setRes(null); setErr('');
    if (!f) return;
    try { setRes(readImport(await f.text(), all)); } catch (e: any) { setErr(e.message); }
  };
  return <>
    <p className="mut small">Use a CSV file with a header row. First name, last name and email are required. People already listed are matched by email and updated. Each survey has its own column: write Not started, In progress or Completed, or leave it empty if the survey is not assigned.</p>
    <button className="link" onClick={() => saveFile('employees-template.csv', new TextEncoder().encode(CSV_TEMPLATE).buffer as ArrayBuffer, 'text/csv')}>Download a template</button>
    <input ref={file} type="file" accept=".csv,text/csv" hidden aria-label="CSV file" onChange={e => { read(e.target.files?.[0]); e.target.value = ''; }} />
    <button className="btn wide" onClick={() => file.current?.click()}>Choose CSV file</button>
    {err && <p className="field-err" role="alert">{err}</p>}
    {res && <>
      <p style={{ marginTop: 14 }}><b>{res.added} new, {res.updated} to update{res.problems.length ? `, ${res.problems.length} skipped` : ''}</b></p>
      {res.problems.length > 0 && <ul className="emp-problems">{res.problems.slice(0, 8).map(p => <li key={p}>{p}</li>)}{res.problems.length > 8 && <li>and {res.problems.length - 8} more</li>}</ul>}
      <button className="btn p wide" disabled={busy || !res.save.length} onClick={() => onSave(res)}>Import {res.save.length} {res.save.length === 1 ? 'employee' : 'employees'}</button>
    </>}
  </>;
}
