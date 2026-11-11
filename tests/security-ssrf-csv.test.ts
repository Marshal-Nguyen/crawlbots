import { describe, it, expect } from 'vitest';
import { isSafeExternalUrl } from '@crh/extraction';
import { sanitizeForCsv, generateCsv, parseSimpleCsv } from '@crh/connectors';

describe('Security: SSRF Prevention and CSV Sanitization', () => {
  it('blocks private IPs, localhost, and AWS metadata from automated collection (SSRF)', () => {
    expect(isSafeExternalUrl('http://localhost:3000/admin').safe).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1:8080/metrics').safe).toBe(false);
    expect(isSafeExternalUrl('http://10.0.0.5/api').safe).toBe(false);
    expect(isSafeExternalUrl('http://192.168.1.1').safe).toBe(false);
    expect(isSafeExternalUrl('http://169.254.169.254/latest/meta-data').safe).toBe(false);
    expect(isSafeExternalUrl('ftp://example.com/file').safe).toBe(false);
    expect(isSafeExternalUrl('http://admin:secret@example.com').safe).toBe(false);

    // Valid public URL
    expect(isSafeExternalUrl('https://ridge.com/products/the-ridge-wallet').safe).toBe(true);
  });

  it('sanitizes dangerous formulas in CSV exports to prevent formula injection attacks', () => {
    const maliciousPayload = '=cmd|\' /C calc\'!A0';
    const sanitized = sanitizeForCsv(maliciousPayload);
    // Must be prepended with a quote to neutralize formula execution in spreadsheet software
    expect(sanitized.startsWith("'=")).toBe(true);

    const plusPayload = '+12345';
    expect(sanitizeForCsv(plusPayload).startsWith("'+")).toBe(true);

    const atPayload = '@SUM(A1:A10)';
    expect(sanitizeForCsv(atPayload).startsWith("'@")).toBe(true);
  });

  it('generates well-formed CSV with UTF-8 BOM for Vietnamese diacritic support', () => {
    const rows = [
      { name: 'Nồi chảo gốm cao cấp', price: 395 },
      { name: '=1+1 dangerous', price: 100 },
    ];
    const csv = generateCsv(rows, [
      { key: 'name', label: 'Tên sản phẩm' },
      { key: 'price', label: 'Giá' },
    ]);

    expect(csv.startsWith('\uFEFF')).toBe(true); // UTF-8 BOM
    expect(csv).toContain("'=1+1 dangerous");
  });
});

