export function sanitizeForCsv(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // CSV Formula Injection Prevention:
  // If the cell starts with =, +, -, @, tab, or carriage return, prepend a single quote
  if (/^[=+\-@\t\r]/.test(str)) {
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
  // Clean BOM if present
  const cleanText = csvText.replace(/^\uFEFF/, '').trim();
  const lines = cleanText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = lines[0].split(',').map((h) => h.replace(/^"|"$/g, '').trim());
  const results: Array<Record<string, string>> = [];

  for (let i = 1; i < lines.length; i++) {
    const rawCols = lines[i].split(',');
    const record: Record<string, string> = {};
    headers.forEach((header, idx) => {
      let val = rawCols[idx] || '';
      val = val.replace(/^"|"$/g, '').trim();
      // Remove defensive quote prefix if added during export
      if (val.startsWith("'") && /^[=+\-@]/.test(val.slice(1))) {
        val = val.slice(1);
      }
      record[header] = val;
    });
    results.push(record);
  }

  return results;
}

