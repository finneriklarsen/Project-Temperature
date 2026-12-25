import type { Employee, EmployeeStatus } from './types';
import { uid } from '../backend/types';

export const STATUSES: EmployeeStatus[] = ['Not started', 'In progress', 'Completed'];
export const SURVEYS = ['Stakeholder Survey', 'Change Impact Survey', 'Business Readiness Survey'];

export type EmployeeField = Exclude<keyof Employee, 'id'>;
export const FIELDS: [EmployeeField, string][] = [
  ['first_name', 'First name'], ['last_name', 'Last name'], ['email', 'Email'], ['team', 'Team'], ['department', 'Department'],
  ['region', 'Region'], ['sub_region', 'Sub region'], ['survey', 'Survey assigned'], ['status', 'Completion status'],
];

export const blankEmployee = (): Employee => ({ id: uid(), first_name: '', last_name: '', email: '', team: '', department: '', region: '', sub_region: '', survey: '', status: 'Not started' });

export const cleanEmployee = (e: Employee): Employee => {
  const out = { ...e };
  for (const [k] of FIELDS) if (k !== 'status') out[k] = String(e[k] ?? '').trim().replace(/\s+/g, ' ');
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
const ALIASES: Record<string, EmployeeField> = { survey: 'survey', status: 'status', emailaddress: 'email', subregion: 'sub_region' };
const fieldFor = (h: string): EmployeeField | undefined => FIELDS.find(([k, l]) => key(k) === key(h) || key(l) === key(h))?.[0] ?? ALIASES[key(h)];

export interface ImportResult { save: Employee[]; added: number; updated: number; problems: string[] }

/** Matches rows to existing people by email. Columns that are not in the file keep their current value. */
export function readImport(text: string, existing: Employee[]): ImportResult {
  const [head, ...rows] = parseCsv(text);
  const cols = (head || []).map(fieldFor);
  const missing = (['first_name', 'last_name', 'email'] as const).filter(k => !cols.includes(k));
  if (missing.length) throw new Error(`The first row must name the columns. Missing: ${missing.map(k => FIELDS.find(f => f[0] === k)![1]).join(', ')}.`);
  const byEmail = new Map(existing.map(e => [e.email.toLowerCase(), e]));
  const save = new Map<string, Employee>(), problems: string[] = [];
  let added = 0, updated = 0;
  rows.forEach((r, i) => {
    const got: Partial<Record<EmployeeField, string>> = {};
    cols.forEach((k, c) => { if (k) got[k] = r[c] ?? ''; });
    const line = `Row ${i + 2}`, old = byEmail.get((got.email || '').trim().toLowerCase());
    const { status, ...rest } = got;
    const st = status?.trim() ? STATUSES.find(s => key(s) === key(status)) : old?.status ?? 'Not started';
    const e = cleanEmployee({ ...(old || blankEmployee()), ...rest, status: st || 'Not started' });
    const p = employeeProblem(e) || (st ? null : `"${status!.trim()}" is not a status (use ${STATUSES.join(', ')})`) || (save.has(e.email) ? `${e.email} appears more than once` : null);
    if (p) { problems.push(`${line}: ${p}`); return; }
    save.set(e.email, e);
    if (old) updated++; else added++;
  });
  return { save: [...save.values()], added, updated, problems };
}

export const CSV_TEMPLATE = FIELDS.map(f => f[1]).join(',') + '\nAlex,Example,alex.example@example.com,Development,Engineering,North America,East,Stakeholder Survey,Not started\n';
