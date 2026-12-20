import { PHASES, PHASE_COL, RAG_NAME, ROMAN, ROW_ORDER, SCORE_RAG, areaLabel, status, statusText, type Bank, type Scoring } from './bank';
import type { Deliverable, Questionnaire, Rag } from './types';
import { saveFile } from './platform';

export async function exportXlsx(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(), F: Record<Rag, string> = { R: 'FFD93025', A: 'FFF5A300', G: 'FF2E9E4F' };
  const fill = (c: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: c } });
  const hd = (ws: any) => { ws.getRow(1).eachCell((c: any) => { c.font = { bold: true }; c.fill = fill('FFFFD100'); }); ws.views = [{ state: 'frozen', ySplit: 1 }]; };
  const paint = (c: any, s: Rag | null | undefined) => { if (s) { c.fill = fill(F[s]); c.font = { bold: true, color: { argb: s === 'A' ? 'FF1F1F1F' : 'FFFFFFFF' } }; } };
  const wrap = (c: any) => (c.alignment = { wrapText: true, vertical: 'top' });
  const A = q.answers, R = q.remarks;

  let ws = wb.addWorksheet('Questionnaire');
  ws.columns = ([['Phase', 16], ['Area', 22], ['Workstream', 30], ['Deliverable', 36], ['No.', 6], ['Question', 80], ['Score (1/3/5)', 13], ['RAG', 9], ['Deliverable status', 24], ['Remarks', 50]] as const)
    .map(([header, width]) => ({ header, width }));
  groups.forEach(g => g.qs.forEach((id, j) => {
    const v = A[id], r = ws.addRow([g.ph, areaLabel(g.ar), g.sub, g.d, j + 1, bank.byId.get(id)?.q || '', v || null, v ? RAG_NAME[SCORE_RAG[v]] : '', j ? '' : statusText(g, A, sc), j ? '' : R[g.k] || '']);
    [6, 10].forEach(n => wrap(r.getCell(n))); paint(r.getCell(8), v ? SCORE_RAG[v] : null); if (!j) paint(r.getCell(9), status(g, A, sc));
  }));
  hd(ws);

  ws = wb.addWorksheet('RAG Status');
  ws.columns = [{ header: '', width: 36 }, ...PHASES.map(p => ({ header: PHASE_COL[p], width: 34 }))];
  ROW_ORDER.forEach((a, i) => {
    const L = PHASES.map(p => bank.groups.filter(g => g.ph === p && g.ar === a)), sb = bank.subs(a).map((x, j) => `${ROMAN[j]}. ${x}`);
    const n = Math.max(sb.length + 1, ...L.map(x => x.length));
    for (let k = 0; k < n; k++) {
      const r = ws.addRow([k ? sb[k - 1] || '' : `${i + 1}. ${areaLabel(a)}`, ...L.map(x => (x[k] ? x[k].d : ''))]);
      r.getCell(1).font = { bold: !k, italic: !!k };
      L.forEach((x, m) => { if (x[k]) { const c = r.getCell(m + 2), s = status(x[k], A, sc); wrap(c); if (s) paint(c, s); else c.fill = fill('FFD9D9D4'); } });
    }
    ws.addRow([]);
  });
  hd(ws);

  ws = wb.addWorksheet('Observations');
  ws.columns = ([['Phase', 16], ['Area', 22], ['Deliverable', 36], ['Status', 10], ['Score', 12], ['Remarks', 70]] as const).map(([header, width]) => ({ header, width }));
  const o: Record<string, number> = { R: 0, A: 1, G: 2 };
  [...groups].sort((a, b) => (o[status(a, A, sc) || ''] ?? 3) - (o[status(b, A, sc) || ''] ?? 3)).forEach(g => {
    const s = status(g, A, sc), v = g.qs.map(i => A[i]).filter(Boolean) as number[];
    const r = ws.addRow([g.ph, areaLabel(g.ar), g.d, s ? RAG_NAME[s] : 'Not scored', v.length ? `${v.reduce((x, y) => x + y, 0)}/${g.qs.length * 5}` : '', R[g.k] || '']);
    paint(r.getCell(4), s); wrap(r.getCell(6));
  });
  hd(ws);

  const safe = q.name.replace(/[^\w\- ]+/g, '').trim() || 'MPT';
  await saveFile(`${safe} - MPT Assurance.xlsx`, await wb.xlsx.writeBuffer() as ArrayBuffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
