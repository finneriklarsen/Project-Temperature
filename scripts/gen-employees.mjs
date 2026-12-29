// Generates 100 made-up employees: src/data/employees-demo.json (demo mode) and supabase/employees-seed.sql (live).
// Everything is fictional; example.com is reserved for examples, so no address can reach a real person.
import { writeFileSync } from 'node:fs';
const N = 100;
let seed = 20261224;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = a => a[Math.floor(rnd() * a.length)];

const FIRST = 'Ava Liam Sofia Noah Priya Mateo Hana Oscar Leila Ethan Ingrid Kwame Chloe Diego Yuki Felix Amara Lucas Nadia Henrik Zoe Arjun Elena Marcus Freya Omar Isla Tomas Mei Caleb Astrid Rafael Naomi Viktor Layla Hugo Anika Joel Camila Soren Tara Emil Fatima Owen Clara Ravi Maya Stefan Jasmine Ibrahim'.split(' ');
const LAST = 'Bennett Okafor Lindqvist Romero Tanaka Fischer Kapoor Moreau Hughes Santos Novak Andersen Reyes Whitfield Haddad Kowalski Brennan Osei Marchetti Sato Delgado Holm Iyer Carver Petrov Lang Mbeki Sinclair Vega Nilsen Barros Choi Ashford Rahman Dubois Keller Mendoza Thorne Bakker Silva Ferris Aziz Lowell Castillo Hartman Eriksen Nair Prescott Volkov Quinn'.split(' ');
const DEPTS = {
  Engineering: ['Development', 'Quality Assurance', 'Infrastructure', 'Data Platform'],
  Finance: ['Accounts Payable', 'Financial Planning', 'Treasury'],
  'Human Resources': ['Talent', 'Learning and Development', 'Payroll'],
  Operations: ['Supply Chain', 'Procurement', 'Logistics'],
  Sales: ['Enterprise Sales', 'Partner Sales', 'Sales Operations'],
  Marketing: ['Brand', 'Digital Marketing'],
  'Customer Service': ['Service Desk', 'Customer Success'],
};
const REGIONS = {
  'North America': ['East', 'Central', 'West'],
  Europe: ['UK and Ireland', 'Nordics', 'Central Europe', 'Southern Europe'],
  'Asia Pacific': ['East Asia', 'South Asia', 'Australia and New Zealand'],
  'Latin America': ['Brazil', 'Mexico', 'Andean'],
  'Middle East and Africa': ['Gulf', 'North Africa', 'Southern Africa'],
};
const SURVEYS = ['Stakeholder Survey', 'Business Readiness Survey'];
const STATUSES = ['Not started', 'Not started', 'In progress', 'Completed', 'Completed'];

const seen = new Set(), list = [];
while (list.length < N) {
  const first_name = pick(FIRST), last_name = pick(LAST), email = `${first_name}.${last_name}@example.com`.toLowerCase();
  if (seen.has(email)) continue;
  seen.add(email);
  const department = pick(Object.keys(DEPTS)), region = pick(Object.keys(REGIONS));
  list.push({ first_name, last_name, email, team: pick(DEPTS[department]), department, region, sub_region: pick(REGIONS[region]), survey: pick(SURVEYS), status: pick(STATUSES) });
}

// Risk profiles are written per Team + Department + Region + Sub region once 5 people have answered,
// so everyone is placed in one of a dozen groups that are large enough.
const GROUPS = [];
while (GROUPS.length < 12) {
  const department = pick(Object.keys(DEPTS)), region = pick(Object.keys(REGIONS));
  const g = { team: pick(DEPTS[department]), department, region, sub_region: pick(REGIONS[region]) };
  if (!GROUPS.some(x => x.team === g.team || (x.region === g.region && x.sub_region === g.sub_region))) GROUPS.push(g);
}
list.forEach((e, i) => Object.assign(e, GROUPS[i % GROUPS.length]));

// Each person keeps the one survey picked above and gets some of the others, each with its own status.
const KEYS = { 'Stakeholder Survey': 'stakeholder', 'Business Readiness Survey': 'readiness' };
list.forEach(e => {
  const { survey, status } = e, surveys = {};
  delete e.survey; delete e.status;
  for (const k of ['project', 'stakeholder', 'change_impact', 'readiness']) {
    if (k === KEYS[survey]) surveys[k] = status; else if (rnd() < 0.45) surveys[k] = pick(STATUSES);
  }
  e.surveys = surveys;
});

const cols = Object.keys(list[0]), s = v => `'${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/'/g, "''")}'`;
writeFileSync(new URL('../src/data/employees-demo.json', import.meta.url), '[\n' + list.map(e => JSON.stringify(e)).join(',\n') + '\n]\n');
writeFileSync(new URL('../supabase/employees-seed.sql', import.meta.url),
  `-- ${N} made-up employees for the admin-only Employees tab (scripts/gen-employees.mjs).\n-- Safe to re-run: existing emails are kept. To remove them all: delete from public.employees where email like '%@example.com';\n` +
  `insert into public.employees (${cols.join(', ')}) values\n${list.map(e => `(${cols.map(c => s(e[c])).join(',')})`).join(',\n')}\non conflict (email) do nothing;\n`);
console.log(`Wrote ${N} employees`);
