// Downloads the analysis workbook from a running dashboard, evaluates every formula with an
// Excel-compatible engine and fails if any cell evaluates to an error.
// Usage: CRH_BASE_URL=http://localhost:3633 CRH_EMAIL=... CRH_PASSWORD=... node tests/scripts/verify-analysis-export.mjs "Workspace name" out.xlsx
import { writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { HyperFormula } from 'hyperformula';

const base = process.env.CRH_BASE_URL || 'http://localhost:3633';
const [workspaceName, outFile] = process.argv.slice(2);
let cookie = '';
const req = async (path, init = {}) => {
  const r = await fetch(base + path, { ...init, headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return r;
};
await req('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: process.env.CRH_EMAIL, password: process.env.CRH_PASSWORD }) });
const ws = (await (await req('/api/workspaces')).json()).data.find((w) => w.name === workspaceName).id;
const res = await req(`/api/exports?type=analysis_xlsx&workspaceId=${ws}`);
if (!res.ok) throw new Error(`Export failed: HTTP ${res.status}`);
const buffer = Buffer.from(await res.arrayBuffer());
writeFileSync(outFile, buffer);

const wb = new ExcelJS.Workbook();
await wb.xlsx.load(buffer);
const sheets = {};
wb.eachSheet((sheet) => {
  const rows = [];
  sheet.eachRow({ includeEmpty: true }, (row, r) => {
    const cells = [];
    for (let c = 1; c <= sheet.columnCount; c++) {
      const v = row.getCell(c).value;
      cells.push(v == null ? null : typeof v === 'object' && 'formula' in v ? `=${v.formula}` : typeof v === 'object' && 'text' in v ? v.text : v instanceof Date ? v.getTime() : v);
    }
    rows[r - 1] = cells;
  });
  sheets[sheet.name] = Array.from(rows, (row) => row ?? []);
});
const hf = HyperFormula.buildFromSheets(sheets, { licenseKey: 'gpl-v3' });
let formulas = 0, errors = 0;
for (const [name, rows] of Object.entries(sheets)) {
  const id = hf.getSheetId(name);
  rows.forEach((row, r) => row.forEach((cell, c) => {
    if (typeof cell !== 'string' || !cell.startsWith('=')) return;
    formulas++;
    const value = hf.getCellValue({ sheet: id, row: r, col: c });
    if (value && typeof value === 'object' && 'type' in value) { errors++; if (errors <= 5) console.error(`${name}!R${r + 1}C${c + 1}: ${value.value} ${value.message}`); }
  }));
}
console.log(JSON.stringify({ file: outFile, bytes: buffer.length, sheets: Object.fromEntries(Object.entries(sheets).map(([n, r]) => [n, r.length])), formulas, errors }));
const summary = sheets['Tổng quan store'];
const sid = hf.getSheetId('Tổng quan store');
for (let r = 1; r < summary.length && summary[r][0]; r++) {
  const v = (c) => hf.getCellValue({ sheet: sid, row: r, col: c });
  const fmt = (x, pct) => (typeof x === 'number' ? (pct ? `${Math.round(x * 100)}%` : x.toFixed(2)) : x);
  console.log(`${summary[r][0]}: ${v(2)} SP | giá TB ${fmt(v(3))} | ${fmt(v(4))}–${fmt(v(5))} | đang giảm ${v(6)} (${fmt(v(7), true)}, TB -${fmt(v(8), true)}) | nhiều biến thể ${v(9)}`);
}
if (errors) process.exit(1);
