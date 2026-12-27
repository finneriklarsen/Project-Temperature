import { RAG_NAME, SCORE_RAG, areaLabel, status, statusText, type Bank, type Scoring } from './bank';
import { RAG_HEADERS, ragAreas } from '../components/RagGrid';
import type { Deliverable, Questionnaire, Rag } from './types';
import { saveFile } from './platform';

export async function exportXlsx(q: Questionnaire, groups: Deliverable[], bank: Bank, sc: Scoring) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(), F: Record<Rag, string> = { R: 'FFD93025', A: 'FFF5A300', G: 'FF2E9E4F' };
  const fill = (c: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: c } });
  const hd = (ws: any) => { ws.getRow(1).eachCell((c: any) => { c.font = { bold: true }; c.fill = fill('FFA8DAD3'); }); ws.views = [{ state: 'frozen', ySplit: 1 }]; };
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

  // RAG Status: same grid as the workbook's tab (widths, heights, gray ground, rotated area labels, boxed deliverables).
  ws = wb.addWorksheet('RAG Status', { views: [{ showGridLines: false }] });
  const gray = fill('FFF2F2F2'), thin = { style: 'thin' as const, color: { argb: 'FF000000' } };
  const box = { top: thin, left: thin, bottom: thin, right: thin };
  const COLS = ['D', 'F', 'H', 'J', 'L', 'N', 'P'];
  ['A', 'B', 'C', ...COLS.flatMap(c => [c, String.fromCharCode(c.charCodeAt(0) + 1)])].forEach(c => {
    ws.getColumn(c).width = c === 'B' ? 13.7 : COLS.includes(c) ? 26.7 : 1.7;
  });
  const areas = ragAreas(bank);
  const last = 3 + areas.reduce((n, a) => n + a.rows + 2, 0) + 1;
  for (let r = 1; r <= last; r++) for (let c = 1; c <= 17; c++) ws.getCell(r, c).fill = gray;
  [1, 3].forEach(r => (ws.getRow(r).height = 10)); ws.getRow(2).height = 20;
  RAG_HEADERS.forEach((h, i) => {
    const c = ws.getCell(`${COLS[i]}2`); c.value = h; c.border = box; c.fill = fill('FFFFFFFF');
    c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF646464' } }; c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  for (let c = 1; c <= 17; c++) ws.getCell(3, c).border = { bottom: thin };
  let row = 4;
  areas.forEach(a => {
    // long names need a fourth line
    for (let k = 0; k < a.rows; k++) ws.getRow(row + k).height = a.cols.some(c => (c[k]?.label.length || 0) > 66) ? 50 : 38;
    ws.mergeCells(`B${row}:B${row + a.rows - 1}`);
    const lc = ws.getCell(`B${row}`); lc.value = a.label.join('\n'); lc.fill = fill('FFFFFFFF'); lc.border = box;
    lc.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF646464' } };
    lc.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, textRotation: 90 };
    a.cols.forEach((cells, ci) => cells.forEach((cell, k) => {
      const c = ws.getCell(`${COLS[ci]}${row + k}`), s = cell.g ? status(cell.g, A, sc) : null;
      c.value = cell.label; c.border = box; c.fill = fill('FFFFFFFF');
      c.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF000000' } }; c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      if (s) c.fill = fill({ R: 'FFFF0000', A: 'FFFFC000', G: 'FF00B050' }[s]); // same colors as the workbook tab, black text
    }));
    row += a.rows;
    ws.getRow(row).height = 10; ws.getRow(row + 1).height = 10;
    for (let c = 1; c <= 17; c++) ws.getCell(row + 1, c).border = { top: thin };
    row += 2;
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 };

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
  await saveFile(`${safe} - Project Temperature.xlsx`, await wb.xlsx.writeBuffer() as ArrayBuffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
