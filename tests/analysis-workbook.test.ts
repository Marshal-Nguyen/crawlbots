import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { HyperFormula } from 'hyperformula';
import { ProductSchema, StoreSchema } from '@crh/shared';
import { classifyProductGroup } from '@crh/analysis';
import { buildAnalysisWorkbook } from '../apps/dashboard/src/lib/analysis-workbook';

/*
 * The workbook is what researchers analyse and forward. Its summary numbers are formulas, so the test
 * evaluates them with an Excel-compatible engine and checks them against values computed here by hand.
 */

const ws = 'w1111111-1111-1111-1111-111111111111';
const store = (id: string, name: string, domain: string) => StoreSchema.parse({ id, workspaceId: ws, name, domain, url: `https://${domain}`, lastCollectedAt: '2026-11-13T09:00:00.000Z' });
const product = (storeId: string, domain: string, handle: string, title: string, sale: number, original: number | null, variants: number[] = []) => ProductSchema.parse({
  id: crypto.randomUUID(), workspaceId: ws, storeId, title, url: `https://${domain}/products/${handle}`, salePrice: sale, originalPrice: original, currency: 'USD', market: 'US', dataMode: 'observed',
  variants: variants.map((v, i) => ({ title: `V${i}`, salePrice: v, currency: 'USD', isAvailable: true })),
  observations: [
    { id: 'o2', productId: 'p', observedAt: '2026-11-13T09:00:00.000Z', salePrice: sale, originalPrice: original, currency: 'USD', availability: 'in_stock', recordedBy: 'Collection Worker' },
    { id: 'o1', productId: 'p', observedAt: '2026-11-12T09:00:00.000Z', salePrice: sale + 5, originalPrice: original, currency: 'USD', availability: 'in_stock', recordedBy: 'Collection Worker' },
  ],
});

async function evaluate(buffer: Buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const sheets: Record<string, (string | number | boolean | null)[][]> = {};
  wb.eachSheet((sheet) => {
    const rows: (string | number | boolean | null)[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row, r) => {
      const cells: (string | number | boolean | null)[] = [];
      for (let c = 1; c <= sheet.columnCount; c++) {
        const v = row.getCell(c).value as any;
        cells.push(v == null ? null : typeof v === 'object' && 'formula' in v ? `=${v.formula}` : typeof v === 'object' && 'text' in v ? v.text : v instanceof Date ? v.getTime() : v);
      }
      rows[r - 1] = cells;
    });
    sheets[sheet.name] = Array.from(rows, (row) => row ?? []);
  });
  const hf = HyperFormula.buildFromSheets(sheets, { licenseKey: 'gpl-v3' });
  const value = (sheet: string, a1: string) => hf.getCellValue(hf.simpleCellAddressFromString(a1, hf.getSheetId(sheet)!)!);
  return { wb, value, sheets };
}

describe('analysis workbook', () => {
  const stores = [store('s1111111-1111-1111-1111-111111111111', 'Faithora', 'faithora.co'), store('s2222222-2222-2222-2222-222222222222', 'Pawfect House', 'pawfecthouse.com')];
  const products = [
    product(stores[0].id, 'faithora.co', 'mug-a', 'Faith Mug', 20, 25, [20, 24]),
    product(stores[0].id, 'faithora.co', 'plaque-a', 'Grace Acrylic Plaque', 30, null),
    product(stores[1].id, 'pawfecthouse.com', 'mug-b', 'Dog Mom Mug', 18, null, [18, 22, 26]),
    product(stores[1].id, 'pawfecthouse.com', 'orn-b', 'Paw Christmas Ornament', 15, 20),
    product(stores[1].id, 'pawfecthouse.com', 'car-b', 'Dog Car Ornament', 12, 16),
  ];

  it('builds the sheets researchers expect, summaries first', async () => {
    const { wb } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products, stores }));
    expect(wb.worksheets.map((s) => s.name)).toEqual(['Tổng quan store', 'Theo nhóm sản phẩm', 'Sản phẩm', 'Biến thể', 'Lịch sử giá', 'Nguồn dữ liệu']);
    expect(wb.getWorksheet('Sản phẩm')!.rowCount).toBe(6);
    expect(wb.getWorksheet('Biến thể')!.rowCount).toBe(6);
    expect(wb.getWorksheet('Lịch sử giá')!.rowCount).toBe(11);
    expect(wb.getWorksheet('Sản phẩm')!.autoFilter).toBeTruthy();
  });

  it('computes per-store summary figures that match the raw data', async () => {
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products, stores }));
    const row = (name: string) => sheets['Tổng quan store'].findIndex((r) => r[0] === name) + 1;
    const p = row('Pawfect House');
    expect(value('Tổng quan store', `C${p}`)).toBe(3);
    expect(value('Tổng quan store', `D${p}`)).toBeCloseTo((18 + 15 + 12) / 3, 5);
    expect(value('Tổng quan store', `E${p}`)).toBe(12);
    expect(value('Tổng quan store', `G${p}`)).toBe(2);
    expect(value('Tổng quan store', `H${p}`)).toBeCloseTo(2 / 3, 5);
    expect(value('Tổng quan store', `I${p}`)).toBeCloseTo(((1 - 15 / 20) + (1 - 12 / 16)) / 2, 5);
    expect(value('Tổng quan store', `J${p}`)).toBe(1);
    const f = row('Faithora');
    expect(value('Tổng quan store', `C${f}`)).toBe(2);
    expect(value('Tổng quan store', `G${f}`)).toBe(1);
  });

  it('fills product rows with discount, variant range and price-record counts from the other sheets', async () => {
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products, stores }));
    const r = sheets['Sản phẩm'].findIndex((row) => row[3] === 'Dog Mom Mug') + 1;
    expect(value('Sản phẩm', `I${r}`)).toBe('');
    expect(value('Sản phẩm', `J${r}`)).toBe(18);
    expect(value('Sản phẩm', `K${r}`)).toBe(26);
    expect(value('Sản phẩm', `L${r}`)).toBe(3);
    expect(value('Sản phẩm', `P${r}`)).toBe(2);
    const o = sheets['Sản phẩm'].findIndex((row) => row[3] === 'Paw Christmas Ornament') + 1;
    expect(value('Sản phẩm', `I${o}`)).toBeCloseTo(0.25, 5);
  });

  it('cross-tabulates product groups by store with the same taxonomy for every store', async () => {
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products, stores }));
    const g = sheets['Theo nhóm sản phẩm'];
    const col = (store: string) => g[0].indexOf(store);
    const rowOf = (group: string) => g.findIndex((r) => r[0] === group) + 1;
    const letter = (i: number) => String.fromCharCode(65 + i);
    const mugRow = rowOf('Mug & tumbler');
    expect(value('Theo nhóm sản phẩm', `${letter(col('Faithora'))}${mugRow}`)).toBe(1);
    expect(value('Theo nhóm sản phẩm', `${letter(col('Pawfect House'))}${mugRow}`)).toBe(1);
    expect(value('Theo nhóm sản phẩm', `${letter(col('Pawfect House') + 1)}${mugRow}`)).toBe(18);
    expect(value('Theo nhóm sản phẩm', `${letter(col('Pawfect House'))}${rowOf('Ornament treo xe')}`)).toBe(1);
    expect(value('Theo nhóm sản phẩm', `${letter(col('Pawfect House'))}${rowOf('Ornament')}`)).toBe(1);
  });
});

describe('product groups', () => {
  it('puts specific groups before general ones and falls back to the store category', () => {
    expect(classifyProductGroup('Safe In His Arms - 3D Effect Car Ornament')).toBe('Ornament treo xe');
    expect(classifyProductGroup('Forever Loved - Christmas Ornament')).toBe('Ornament');
    expect(classifyProductGroup('Some Girls Go Camping - T-shirt, Hoodie')).toBe('Áo thun & hoodie');
    expect(classifyProductGroup('Welcome To Our Home', 'Doormat')).toBe('Thảm chùi chân');
    expect(classifyProductGroup('An Angel He Made - 3D Effect Car Visor Clip')).toBe('Phụ kiện ô tô');
    expect(classifyProductGroup('Always With You - Personalized Bible Verses Jar')).toBe('Hũ & lọ');
    expect(classifyProductGroup('Always In My Heart - Personalized Custom Suncatcher')).toBe('Suncatcher');
    expect(classifyProductGroup('Mystery box')).toBe('Khác');
  });
});

describe('comparison against the company store', () => {
  const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: ws, name: 'Faithora', domain: 'faithora.co', url: 'https://faithora.co', isOwnStore: true });
  const rival = StoreSchema.parse({ id: 's2222222-2222-2222-2222-222222222222', workspaceId: ws, name: 'Pawfect House', domain: 'pawfecthouse.com', url: 'https://pawfecthouse.com' });
  const items = [
    product(own.id, 'faithora.co', 'mug-a', 'Faith Mug', 20, null),
    product(own.id, 'faithora.co', 'mug-b', 'Grace Mug', 30, null),
    product(rival.id, 'pawfecthouse.com', 'mug-c', 'Dog Mom Mug', 18, null),
    product(rival.id, 'pawfecthouse.com', 'orn-c', 'Paw Christmas Ornament', 15, null),
  ];

  it('puts the company first and expresses each competitor price as a % of the company price', async () => {
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products: items, stores: [rival, own] }));
    const summary = sheets['Tổng quan store'];
    expect(summary[1][0]).toBe('Faithora');
    expect(summary[1][11]).toBe('Store công ty');
    const r = summary.findIndex((row) => row[0] === 'Pawfect House') + 1;
    // Company average (20+30)/2 = 25; Pawfect average (18+15)/2 = 16.5 → 16.5/25 - 1 = -34%.
    expect(value('Tổng quan store', `L${r}`)).toBeCloseTo(16.5 / 25 - 1, 5);
  });

  it('compares the same product group: competitor mugs vs company mugs, blank where the company has none', async () => {
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products: items, stores: [rival, own] }));
    const g = sheets['Theo nhóm sản phẩm'];
    const letter = (i: number) => String.fromCharCode(65 + i);
    const cmpCol = g[1].indexOf('So với công ty');
    const rowOf = (group: string) => g.findIndex((row) => row[0] === group) + 1;
    expect(value('Theo nhóm sản phẩm', `${letter(cmpCol)}${rowOf('Mug & tumbler')}`)).toBeCloseTo(18 / 25 - 1, 5);
    expect(value('Theo nhóm sản phẩm', `${letter(cmpCol)}${rowOf('Ornament')}`)).toBe('');
  });

  it('works without a company store: no comparison columns and a hint to mark one', async () => {
    const { sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products: items, stores: [rival, { ...own, isOwnStore: false }] }));
    expect(sheets['Theo nhóm sản phẩm'][1]).not.toContain('So với công ty');
  });
});

describe('cached values for viewers that do not recalculate', () => {
  // Regression: Excel Protected View, Drive/Quick Look previews and phone apps show only the stored <v> value.
  // Before the fix every derived price cell opened empty because formulas were written without one.
  it('stores, for every formula cell, the value the formula evaluates to', async () => {
    const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: ws, name: 'Faithora', domain: 'faithora.co', url: 'https://faithora.co', isOwnStore: true });
    const rival = StoreSchema.parse({ id: 's2222222-2222-2222-2222-222222222222', workspaceId: ws, name: 'Pawfect House', domain: 'pawfecthouse.com', url: 'https://pawfecthouse.com' });
    const items = [
      product(own.id, 'faithora.co', 'mug-a', 'Faith Mug', 20, 25, [20, 24]),
      product(own.id, 'faithora.co', 'jar-a', 'Bible Verses Jar', 24.99, null),
      product(rival.id, 'pawfecthouse.com', 'mug-c', 'Dog Mom Mug', 18, null, [18, 22, 26]),
      product(rival.id, 'pawfecthouse.com', 'orn-c', 'Paw Christmas Ornament', 15, 20),
    ];
    const buffer = await buildAnalysisWorkbook({ workspaceName: 'Test', products: items, stores: [own, rival] });
    const { wb, value } = await evaluate(buffer);
    // Read the raw XML: that is what a non-recalculating viewer displays.
    const zip = await JSZip.loadAsync(buffer);
    let checked = 0;
    for (const [index, sheet] of wb.worksheets.entries()) {
      const xml = await zip.file(`xl/worksheets/sheet${index + 1}.xml`)!.async('string');
      for (const cell of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*)><f>[\s\S]*?<\/f>(?:<v>([\s\S]*?)<\/v>|<v\/>)?<\/c>/g)) {
        const [, address, attrs, stored] = cell;
        checked++;
        expect(stored, `${sheet.name}!${address} has no stored value`).not.toBeUndefined();
        const evaluated = value(sheet.name, address);
        if (typeof evaluated === 'number') expect(Number(stored), `${sheet.name}!${address}`).toBeCloseTo(evaluated, 9);
        else expect(attrs.includes('t="str"') ? stored : stored, `${sheet.name}!${address}`).toBe(String(evaluated));
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('average price ignores products without a price (same rule as the dashboard)', () => {
  it('does not count a price-less product as 0', async () => {
    const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: ws, name: 'Faithora', domain: 'faithora.co', url: 'https://faithora.co', isOwnStore: true });
    const noPrice = { ...product(own.id, 'faithora.co', 'm2', 'Mug no price', 0, null), salePrice: null };
    const items = [product(own.id, 'faithora.co', 'm1', 'Faith Mug', 20, null), noPrice];
    const { value, sheets } = await evaluate(await buildAnalysisWorkbook({ workspaceName: 'Test', products: items, stores: [own] }));
    const r = sheets['Tổng quan store'].findIndex((row) => row[0] === 'Faithora') + 1;
    expect(value('Tổng quan store', `D${r}`)).toBe(20);
  });
});
