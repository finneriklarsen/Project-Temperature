// Generates supabase/seed.sql from src/data/questions.json (303 questions).
import { readFileSync, writeFileSync } from 'node:fs';
const qs = JSON.parse(readFileSync(new URL('../src/data/questions.json', import.meta.url)));
const s = v => `'${String(v).replace(/'/g, "''")}'`;
const rows = qs.map(q => `(${q.id},${s(q.ph)},${s(q.ar)},${s(q.sub)},${s(q.d)},${s(q.q)})`);
writeFileSync(new URL('../supabase/seed.sql', import.meta.url),
  `-- Question bank seed (${qs.length} questions). Safe to re-run: existing rows are kept.\n` +
  `insert into public.questions (id, ph, ar, sub, d, q) values\n${rows.join(',\n')}\non conflict (id) do nothing;\n`);
console.log(`Wrote supabase/seed.sql with ${qs.length} questions`);
