import type { AssignedSurvey, Employee, EmployeeStatus } from './types';
import { uid } from '../backend/types';

export const STATUSES: EmployeeStatus[] = ['Not started', 'In progress', 'Completed'];
/** In the order of the table's two by two blocks: key, short label on the button, full name. */
export const SURVEYS: [AssignedSurvey, string, string][] = [
  ['project', 'Project', 'Project Survey'], ['stakeholder', 'Stakeholder', 'Stakeholder Survey'],
  ['change_impact', 'Change impact', 'Change Impact Survey'], ['readiness', 'Business readiness', 'Business Readiness Survey'],
];

export type EmployeeField = Exclude<keyof Employee, 'id' | 'surveys'>;
export const FIELDS: [EmployeeField, string][] = [
  ['first_name', 'First name'], ['last_name', 'Last name'], ['email', 'Email'], ['team', 'Team'], ['department', 'Department'],
  ['region', 'Region'], ['sub_region', 'Sub region'],
];

export const blankEmployee = (): Employee => ({ id: uid(), first_name: '', last_name: '', email: '', team: '', department: '', region: '', sub_region: '', surveys: {} });

export const cleanEmployee = (e: Employee): Employee => {
  const out = { ...e };
  for (const [k] of FIELDS) out[k] = String(e[k] ?? '').trim().replace(/\s+/g, ' ');
  out.email = out.email.toLowerCase();
  return out;
};

/** The first problem with a cleaned record, or null. */
export function employeeProblem(e: Employee): string | null {
  if (!e.first_name) return 'First name is missing';
  if (!e.last_name) return 'Last name is missing';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.email)) return e.email ? `"${e.email}" is not a valid email` : 'Email is missing';
  return null;
}

/** CSV with quoted fields, doubled quotes and line breaks inside quotes. Excel in some regions separates with semicolons. */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/, 1)[0];
  const sep = head.split(';').length > head.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const endRow = () => { row.push(cell); cell = ''; if (row.some(c => c.trim())) rows.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  endRow();
  return rows;
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '');
/** A column is a text field, one survey (its cells hold a status), or the earlier pair "Survey assigned" + "Completion status". */
type Column = EmployeeField | AssignedSurvey | 'one_survey' | 'one_status';
const ALIASES: Record<string, Column> = { emailaddress: 'email', survey: 'one_survey', surveyassigned: 'one_survey', status: 'one_status', completionstatus: 'one_status' };
const surveyFor = (h: string) => SURVEYS.find(([k, short, full]) => [k, short, full].some(n => key(n) === key(h)))?.[0];
const statusFor = (s: string) => STATUSES.find(x => key(x) === key(s));
const fieldFor = (h: string): Column | undefined => FIELDS.find(([k, l]) => key(k) === key(h) || key(l) === key(h))?.[0] ?? surveyFor(h) ?? ALIASES[key(h)];

/** The surveys of one row, starting from what the person already has. Throws the problem with the row, if any. */
function readSurveys(got: Partial<Record<Column, string>>, old: Employee['surveys'] = {}): Employee['surveys'] {
  const out = { ...old };
  const read = (s: string) => { const st = statusFor(s); if (!st) throw new Error(`"${s}" is not a status (use ${STATUSES.join(', ')})`); return st; };
  for (const [k] of SURVEYS) {
    const v = got[k]?.trim();
    if (v === undefined) continue;
    if (!v || key(v) === 'notassigned') delete out[k]; else out[k] = read(v);
  }
  const name = got.one_survey?.trim(), status = got.one_status?.trim();
  if (name) {
    const k = surveyFor(name);
    if (!k) throw new Error(`"${name}" is not a survey (use ${SURVEYS.map(s => s[2]).join(', ')})`);
    out[k] = status ? read(status) : old[k] ?? 'Not started';
  } else if (status && read(status) !== 'Not started') throw new Error(`the status "${status}" has no survey next to it`);
  return out;
}

export interface ImportResult { save: Employee[]; added: number; updated: number; problems: string[] }

/** Matches rows to existing people by email. Columns that are not in the file keep their current value; an empty cell under a survey means not assigned. */
export function readImport(text: string, existing: Employee[]): ImportResult {
  const [head, ...rows] = parseCsv(text);
  const cols = (head || []).map(fieldFor);
  const missing = (['first_name', 'last_name', 'email'] as const).filter(k => !cols.includes(k));
  if (missing.length) throw new Error(`The first row must name the columns. Missing: ${missing.map(k => FIELDS.find(f => f[0] === k)![1]).join(', ')}.`);
  const byEmail = new Map(existing.map(e => [e.email.toLowerCase(), e]));
  const save = new Map<string, Employee>(), problems: string[] = [];
  let added = 0, updated = 0;
  rows.forEach((r, i) => {
    const got: Partial<Record<Column, string>> = {};
    cols.forEach((k, c) => { if (k) got[k] = r[c] ?? ''; });
    const line = `Row ${i + 2}`, old = byEmail.get((got.email || '').trim().toLowerCase());
    const next = { ...(old || blankEmployee()) };
    for (const [k] of FIELDS) next[k] = got[k] ?? next[k];
    let bad: string | null = null;
    try { next.surveys = readSurveys(got, old?.surveys); } catch (x: any) { bad = x.message; }
    const e = cleanEmployee(next);
    const p = employeeProblem(e) || bad || (save.has(e.email) ? `${e.email} appears more than once` : null);
    if (p) { problems.push(`${line}: ${p}`); return; }
    save.set(e.email, e);
    if (old) updated++; else added++;
  });
  return { save: [...save.values()], added, updated, problems };
}

export const CSV_TEMPLATE = [...FIELDS.map(f => f[1]), ...SURVEYS.map(s => s[2])].join(',') + '\nAlex,Example,alex.example@example.com,Development,Engineering,North America,East,Not started,In progress,,Completed\n';
