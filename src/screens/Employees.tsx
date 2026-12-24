import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { Sheet } from '../components/ui';
import { CSV_TEMPLATE, FIELDS, STATUSES, SURVEYS, blankEmployee, cleanEmployee, employeeProblem, readImport, type EmployeeField, type ImportResult } from '../lib/employees';
import { saveFile } from '../lib/platform';
import { useApp } from '../lib/store';
import type { Employee, EmployeeStatus } from '../lib/types';

const PAGE = 25;
const TONE: Record<EmployeeStatus, string> = { 'Not started': '', 'In progress': 'A', Completed: 'G' };
const nameOf = (e: Employee) => `${e.first_name} ${e.last_name}`;
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
const EDIT = 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', BIN = 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5';

/** Employee records. Admins only: the tab is hidden for everyone else, and the database refuses them too. */
export function Employees() {
  const { toast } = useApp();
  const [list, setList] = useState<Employee[] | null>(null);
  const [failed, setFailed] = useState('');
  const [search, setSearch] = useState('');
  const [dept, setDept] = useState('');
  const [region, setRegion] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState<{ k: EmployeeField; dir: 1 | -1 }>({ k: 'first_name', dir: 1 });
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Employee | null>(null);
  const [remove, setRemove] = useState<Employee | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => backend.listEmployees().then(l => { setList(l); setFailed(''); }).catch(e => setFailed(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => setPage(0), [search, dept, region, status, sort]);

  const all = list || [];
  const options = (k: EmployeeField) => [...new Set(all.map(e => e[k]).filter(Boolean))].sort();
  const shown = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return all
      .filter(e => (!dept || e.department === dept) && (!region || e.region === region) && (!status || e.status === status))
      .filter(e => { const hay = FIELDS.map(([k]) => e[k]).join(' ').toLowerCase(); return words.every(w => hay.includes(w)); })
      .sort((a, b) => sort.dir * (a[sort.k].localeCompare(b[sort.k]) || nameOf(a).localeCompare(nameOf(b))));
  }, [list, search, dept, region, status, sort]);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), at = Math.min(page, pages - 1);
  const rows = shown.slice(at * PAGE, (at + 1) * PAGE);

  const act = async (f: () => Promise<unknown>, msg: string, done: () => void) => {
    setBusy(true);
    try { await f(); toast(msg, 'ok'); done(); await load(); } catch (e: any) { toast(e.message, 'err'); } finally { setBusy(false); }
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
      </div>
      <div className="search emp-search">
        <input type="search" placeholder="Search name, email, team…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search employees" />
        <select value={dept} onChange={e => setDept(e.target.value)} aria-label="Department"><option value="">All departments</option>{options('department').map(o => <option key={o}>{o}</option>)}</select>
        <select value={region} onChange={e => setRegion(e.target.value)} aria-label="Region"><option value="">All regions</option>{options('region').map(o => <option key={o}>{o}</option>)}</select>
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Completion status"><option value="">All statuses</option>{STATUSES.map(o => <option key={o}>{o}</option>)}</select>
      </div>

      {failed && <p className="empty">Could not load employees: {failed}<br /><button className="link" onClick={load}>Try again</button></p>}
      {!list && !failed && <div>{[0, 1, 2].map(i => <div key={i} className="card skel" />)}</div>}
      {list && !shown.length && <p className="empty">{list.length ? 'No employees match these filters.' : 'No employees yet. Add one, or import a CSV file.'}</p>}

      {rows.length > 0 && <>
        <div className="card emp-table">
          <table>
            <thead><tr>
              {FIELDS.map(([k, l]) => <th key={k} aria-sort={sort.k === k ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                <button onClick={() => setSort(s => ({ k, dir: s.k === k && s.dir === 1 ? -1 : 1 }))}>{l}<i>{sort.k === k ? (sort.dir === 1 ? '↑' : '↓') : ''}</i></button>
              </th>)}
              <th aria-label="Actions" />
            </tr></thead>
            <tbody>{rows.map(e => <tr key={e.id}>
              {FIELDS.map(([k]) => <td key={k} className={k}>{k === 'status' ? <span className={'pill ' + TONE[e.status]}>{e.status}</span> : e[k] || '–'}</td>)}
              <td><div className="emp-act">{actions(e)}</div></td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="emp-cards">
          {rows.map(e => <div key={e.id} className="card">
            <div className="row-b"><div><b>{nameOf(e)}</b><small>{e.email}</small></div><span className={'pill ' + TONE[e.status]}>{e.status}</span></div>
            <div className="row-b emp-more"><small>{[e.team, e.department].filter(Boolean).join(' · ')}<br />{[e.region, e.sub_region].filter(Boolean).join(' · ')}<br />{e.survey || 'No survey assigned'}</small><div className="emp-act">{actions(e)}</div></div>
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

function EmployeeForm({ initial, all, busy, options, onSave, onCancel }: { initial: Employee; all: Employee[]; busy: boolean; options: (k: EmployeeField) => string[]; onSave: (e: Employee) => void; onCancel: () => void }) {
  const [e, setE] = useState(initial);
  const [err, setErr] = useState('');
  const surveys = [...new Set([...SURVEYS, ...options('survey')])];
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
            {k === 'status' ? <select value={e.status} onChange={x => setE({ ...e, status: x.target.value as EmployeeStatus })}>{STATUSES.map(s => <option key={s}>{s}</option>)}</select>
              : k === 'survey' ? <select value={e.survey} onChange={x => setE({ ...e, survey: x.target.value })}><option value="">None</option>{surveys.map(s => <option key={s}>{s}</option>)}</select>
              : <input type={k === 'email' ? 'email' : 'text'} value={e[k]} autoComplete="off" list={['team', 'department', 'region', 'sub_region'].includes(k) ? 'emp-' + k : undefined} onChange={x => setE({ ...e, [k]: x.target.value })} />}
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
    <p className="mut small">Use a CSV file with a header row. First name, last name and email are required. People already listed are matched by email and updated.</p>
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
