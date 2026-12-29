import { FIELDS, SURVEYS } from './employees';
import { saveFile } from './platform';
import type { Employee, EmployeeStatus } from './types';

const COLOR: Record<EmployeeStatus, [string, string]> = { 'Not started': ['FFD93025', 'FFFFFFFF'], 'In progress': ['FFF5A300', 'FF1F1F1F'], Completed: ['FF2E9E4F', 'FFFFFFFF'] };
const WIDTH: Partial<Record<string, number>> = { email: 34, team: 24, department: 20, region: 24, sub_region: 26 };

/** One row per employee and one column per survey, in traffic light colors. The second sheet says which filters were set. */
export async function exportEmployees(list: Employee[], filters: [string, string][], total: number) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook(), fill = (c: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: c } });
  const ws = wb.addWorksheet('Employee status', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [...FIELDS.map(([k, header]) => ({ header, width: WIDTH[k] || 16 })), ...SURVEYS.map(([, , header]) => ({ header, width: 27 }))];
  list.forEach(e => {
    const r = ws.addRow([...FIELDS.map(([k]) => e[k]), ...SURVEYS.map(([k]) => e.surveys[k] || 'Not assigned')]);
    SURVEYS.forEach(([k], i) => {
      const c = r.getCell(FIELDS.length + 1 + i), s = e.surveys[k];
      c.alignment = { horizontal: 'center' };
      if (s) { c.fill = fill(COLOR[s][0]); c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: COLOR[s][1] } }; } else c.font = { name: 'Calibri', size: 11, color: { argb: 'FF8A8A8A' } };
    });
  });
  ws.getRow(1).eachCell(c => { c.font = { name: 'Calibri', size: 11, bold: true }; c.fill = fill('FFA8DAD3'); });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: FIELDS.length + SURVEYS.length } };
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const info = wb.addWorksheet('Filters used');
  info.columns = [{ width: 22 }, { width: 44 }];
  info.addRows([['Exported on', day], ['Employees', `${list.length} of ${total}`], ...filters]);
  info.getColumn(1).font = { name: 'Calibri', size: 11, bold: true };
  await saveFile(`Employee status ${day}.xlsx`, await wb.xlsx.writeBuffer() as ArrayBuffer, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
