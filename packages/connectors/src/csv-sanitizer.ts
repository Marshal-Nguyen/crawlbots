export function sanitizeForCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // CSV Formula Injection Prevention:
  // If the cell starts with =, +, -, @, tab, or carriage return, prepend a single quote
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(str)) {
    str = `'${str}`;
  }

  // RFC 4180 Escaping:
  // If the value contains comma, double-quote, or newline, wrap in double quotes and escape internal quotes
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    str = `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

export function generateCsv<T extends Record<string, any>>(
  rows: T[],
  headers: Array<{ key: keyof T; label: string }>
): string {
  const headerLine = headers.map((h) => sanitizeForCsv(h.label)).join(',');
  const rowLines = rows.map((row) =>
    headers.map((h) => sanitizeForCsv(row[h.key])).join(',')
  );

  // Return UTF-8 string with BOM for Excel compatibility with Vietnamese diacritics
  return '\uFEFF' + [headerLine, ...rowLines].join('\r\n');
}

export function parseSimpleCsv(csvText: string): Array<Record<string, string>> {
  if (new TextEncoder().encode(csvText).length > 1024 * 1024) throw new Error('CSV vượt giới hạn 1 MiB');
  const text = csvText.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let row: string[] = [], value = '', quoted = false, closed = false;
  const cell = () => { row.push(value); value = ''; closed = false; };
  const line = () => { cell(); if (row.some((v) => v !== '')) records.push(row); row = []; };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else value += ch;
    } else if (ch === ',' ) cell();
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; line(); }
    else if (ch === '"' && value === '' && !closed) quoted = true;
    else { if (closed || ch === '"') throw new Error(`CSV không hợp lệ gần dòng ${records.length + 1}`); value += ch; }
  }
  if (quoted) throw new Error('CSV thiếu dấu đóng ngoặc kép');
  if (value || row.length || closed) line();
  const headers = records.shift()?.map((h) => h.trim()) || [];
  if (new Set(headers).size !== headers.length || headers.some((h) => !h)) throw new Error('Header CSV trống hoặc trùng');
  if (records.length > 1000) throw new Error('CSV vượt giới hạn 1000 dòng');
  return records.map((values, i) => {
    if (values.length !== headers.length) throw new Error(`Dòng ${i + 2}: Số cột không khớp header`);
    return Object.fromEntries(headers.map((header, j) => [header, values[j]]));
  });
}
