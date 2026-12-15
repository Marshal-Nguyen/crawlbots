import ExcelJS from 'exceljs';
import type { Product, Store } from '@crh/shared';
import { classifyProductGroup, PRODUCT_GROUP_RULES, OTHER_PRODUCT_GROUP } from '@crh/analysis';

/*
 * Analysis workbook for competitor research. Raw data sits in flat tables (one record per row) so it can
 * be filtered, pivoted or queried; every summary number is a formula over those tables, so a reader can
 * click a cell and see how it was derived. Opens in Excel and in Google Sheets (File > Import / upload).
 */

const FONT = 'Arial';
const HEADER_FILL = 'FF1F2937';
const BAND_FILL = 'FFF3F4F6';
const PRICE = '#,##0.00';
const PERCENT = '0%';
const DATE = 'yyyy-mm-dd hh:mm';

const SHEETS = {
  summary: 'Tổng quan store',
  groups: 'Theo nhóm sản phẩm',
  products: 'Sản phẩm',
  variants: 'Biến thể',
  history: 'Lịch sử giá',
  sources: 'Nguồn dữ liệu',
};
// Whole-column references so the formulas keep working if someone appends rows by hand.
const ref = (sheet: string, col: string) => `'${sheet}'!$${col}:$${col}`;
const P = (col: string) => ref(SHEETS.products, col);
const V = (col: string) => ref(SHEETS.variants, col);
const H = (col: string) => ref(SHEETS.history, col);

type Column = { header: string; key: string; width: number; numFmt?: string };

function styleTable(ws: ExcelJS.Worksheet, columns: Column[], rowCount: number, frozenColumns = 0) {
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: { font: { name: FONT, size: 10 }, numFmt: c.numFmt } }));
  const header = ws.getRow(1);
  header.height = 30;
  header.eachCell((cell) => {
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
    cell.alignment = { vertical: 'middle', wrapText: true };
  });
  ws.views = [{ state: 'frozen', xSplit: frozenColumns, ySplit: 1 }];
  const lastCol = ws.getColumn(columns.length).letter;
  ws.autoFilter = { from: 'A1', to: `${lastCol}1` };
  // Banding by formula extends to rows added later, unlike filling every other row by hand.
  ws.addConditionalFormatting({
    ref: `A2:${lastCol}${Math.max(rowCount + 1, 2) + 1000}`,
    rules: [{ type: 'expression', priority: 1, formulae: ['MOD(ROW(),2)=0'], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: BAND_FILL } } } }],
  });
}

const storeLabel = (p: Product, stores: Map<string, Store>) => {
  const store = p.storeId ? stores.get(p.storeId) : undefined;
  if (store) return store.name;
  try { return new URL(p.url).hostname.replace(/^www\./, ''); } catch { return p.storeName || 'Không rõ'; }
};
const toDate = (value?: string | null) => (value ? new Date(value) : null);

export async function buildAnalysisWorkbook(input: { workspaceName: string; products: Product[]; stores: Store[]; exportedAt?: Date }) {
  const exportedAt = input.exportedAt ?? new Date();
  const stores = new Map(input.stores.map((s) => [s.id, s]));
  const products = [...input.products].sort((a, b) => storeLabel(a, stores).localeCompare(storeLabel(b, stores)) || a.title.localeCompare(b.title));
  const isOwn = (p: Product) => !!(p.storeId && stores.get(p.storeId)?.isOwnStore);
  // Deduplicate store names case-insensitively so Excel COUNTIFS/SUMIFS (case-insensitive) always match JS cached values.
  const canonicalStoreName = new Map<string, string>();
  const resolvedStoreLabel = (p: Product) => {
    const raw = storeLabel(p, stores);
    const key = raw.toLowerCase();
    const existing = canonicalStoreName.get(key);
    if (existing) return existing;
    canonicalStoreName.set(key, raw);
    return raw;
  };
  for (const p of products) resolvedStoreLabel(p);

  const ownNames = new Set(products.filter(isOwn).map((p) => resolvedStoreLabel(p)));
  // Company stores first, so every comparison reads left to right from the baseline.
  const storeNames = Array.from(new Set(products.map((p) => resolvedStoreLabel(p)))).sort(
    (a, b) => Number(ownNames.has(b)) - Number(ownNames.has(a))
  );
  const hasOwn = ownNames.size > 0;

  /*
   * Cached results. Every formula cell also stores the value it evaluates to, because Excel's Protected View
   * (the default for downloaded files), Google Drive / Quick Look previews and phone viewers show the stored
   * value and never recalculate. Formulas join on product.id (UUID, column W/H/J) instead of URL so query
   * strings (?, *, ~) never trigger Excel wildcards and >255-char URLs never fail with #VALUE!.
   */
  const variantPrice = (v: Product['variants'][number]) => v.salePrice ?? (v as { price?: number | null }).price ?? null;
  const variantsById = new Map<string, { rows: number; prices: number[] }>();
  const recordsById = new Map<string, number>();
  for (const p of products) {
    const entry = { rows: 0, prices: [] as number[] };
    for (const v of p.variants || []) {
      entry.rows++;
      const price = variantPrice(v);
      if (price != null) entry.prices.push(price);
    }
    variantsById.set(p.id, entry);
    recordsById.set(p.id, p.observations?.length ?? 0);
  }
  const stat = new Map(products.map((p) => {
    const variants = variantsById.get(p.id)!;
    // Discount only when BOTH salePrice and originalPrice are present and originalPrice > salePrice (never coerce null salePrice to 0).
    const discount: number | '' =
      p.salePrice != null && p.originalPrice != null && p.originalPrice > p.salePrice
        ? 1 - p.salePrice / p.originalPrice
        : '';
    return [p, {
      discount,
      variantCount: variants.rows,
      variantMin: variants.prices.length ? Math.min(...variants.prices) : ('' as const),
      variantMax: variants.prices.length ? Math.max(...variants.prices) : ('' as const),
      priceRecords: recordsById.get(p.id) ?? 0,
    }];
  }));
  const aggregate = (rows: Product[]) => {
    const prices = rows.map((p) => p.salePrice).filter((v): v is number => v != null);
    const sum = prices.reduce((a, b) => a + b, 0);
    const discounts = rows.map((p) => stat.get(p)!.discount).filter((d): d is number => typeof d === 'number' && d > 0);
    return {
      count: rows.length,
      // Products without a price are left out (never counted as 0 in avg, min, or max).
      avg: prices.length ? sum / prices.length : ('' as const),
      min: prices.length ? Math.min(...prices) : ('' as const),
      max: prices.length ? Math.max(...prices) : ('' as const),
      onSale: discounts.length,
      onSaleShare: rows.length ? discounts.length / rows.length : ('' as const),
      avgDiscount: discounts.length ? discounts.reduce((a, b) => a + b, 0) / discounts.length : ('' as const),
      multiVariant: rows.filter((p) => stat.get(p)!.variantCount > 1).length,
    };
  };
  const ownProducts = products.filter(isOwn);
  const ownCurrencies = Array.from(new Set(ownProducts.map((p) => (p.currency || 'USD').toUpperCase())));
  const singleOwnCurrency = ownCurrencies.length === 1;
  const ownCurrencyLabel = ownCurrencies.join(', ');
  const ownAgg = singleOwnCurrency ? aggregate(ownProducts) : { ...aggregate(ownProducts), avg: '' as const };
  const F = (formula: string, result: number | string) => ({ formula, result }) as ExcelJS.CellFormulaValue;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Commerce Research Hub';
  wb.created = exportedAt;
  wb.calcProperties.fullCalcOnLoad = true;

  // Sheet order: summaries first (what people open), raw tables after.
  const summary = wb.addWorksheet(SHEETS.summary, { properties: { tabColor: { argb: 'FF0F766E' } } });
  const groups = wb.addWorksheet(SHEETS.groups, { properties: { tabColor: { argb: 'FF0F766E' } } });
  const productSheet = wb.addWorksheet(SHEETS.products);
  const variantSheet = wb.addWorksheet(SHEETS.variants);
  const historySheet = wb.addWorksheet(SHEETS.history);
  const sourceSheet = wb.addWorksheet(SHEETS.sources);

  // ---- Sản phẩm (A..W) ----
  const productColumns: Column[] = [
    { header: 'Store', key: 'store', width: 18 },
    { header: 'Tên miền', key: 'domain', width: 20 },
    { header: 'Nhóm sản phẩm', key: 'group', width: 18 },
    { header: 'Tên sản phẩm', key: 'title', width: 48 },
    { header: 'Thương hiệu (vendor)', key: 'brand', width: 16 },
    { header: 'Loại (theo store)', key: 'category', width: 16 },
    { header: 'Giá bán', key: 'salePrice', width: 11, numFmt: PRICE },
    { header: 'Giá gốc', key: 'originalPrice', width: 11, numFmt: PRICE },
    { header: '% giảm', key: 'discount', width: 9, numFmt: PERCENT },
    { header: 'Giá biến thể thấp nhất', key: 'variantMin', width: 12, numFmt: PRICE },
    { header: 'Giá biến thể cao nhất', key: 'variantMax', width: 12, numFmt: PRICE },
    { header: 'Số biến thể', key: 'variantCount', width: 9 },
    { header: 'Tình trạng', key: 'availability', width: 12 },
    { header: 'Tiền tệ', key: 'currency', width: 8 },
    { header: 'Thị trường', key: 'market', width: 9 },
    { header: 'Số lần ghi nhận giá', key: 'priceRecords', width: 11 },
    { header: 'Ghi nhận lần đầu', key: 'firstSeen', width: 16, numFmt: DATE },
    { header: 'Cập nhật gần nhất', key: 'lastSeen', width: 16, numFmt: DATE },
    { header: 'Nguồn dữ liệu', key: 'dataMode', width: 14 },
    { header: 'URL', key: 'url', width: 40 },
    { header: 'Ảnh', key: 'image', width: 30 },
    { header: 'Store của công ty', key: 'own', width: 10 },
    { header: 'Mã SP', key: 'productId', width: 14 },
  ];
  styleTable(productSheet, productColumns, products.length, 4);
  products.forEach((p, i) => {
    const r = i + 2;
    const obs = [...(p.observations || [])].sort(
      (a, b) => (Date.parse(b.observedAt || '') || 0) - (Date.parse(a.observedAt || '') || 0)
    );
    const latest = obs[0];
    const earliest = obs[obs.length - 1];
    const st = stat.get(p)!;
    const row = productSheet.addRow({
      store: resolvedStoreLabel(p),
      domain: (() => { try { return new URL(p.url).hostname; } catch { return ''; } })(),
      group: classifyProductGroup(p.title, p.category),
      title: p.title,
      brand: p.brand || '',
      category: p.category || '',
      salePrice: p.salePrice ?? null,
      originalPrice: p.originalPrice ?? null,
      // Discount only when BOTH salePrice and originalPrice are numbers and originalPrice > salePrice.
      discount: F(`IF(AND(ISNUMBER(G${r}),ISNUMBER(H${r}),H${r}>G${r}),1-G${r}/H${r},"")`, st.discount),
      variantMin: F(`IF(COUNTIFS(${V('H')},W${r},${V('E')},"<>")=0,"",MINIFS(${V('E')},${V('H')},W${r}))`, st.variantMin),
      variantMax: F(`IF(COUNTIFS(${V('H')},W${r},${V('E')},"<>")=0,"",MAXIFS(${V('E')},${V('H')},W${r}))`, st.variantMax),
      variantCount: F(`COUNTIFS(${V('H')},W${r})`, st.variantCount),
      availability: latest?.availability === 'out_of_stock' ? 'Hết hàng' : latest?.availability === 'in_stock' ? 'Còn hàng' : 'Không rõ',
      currency: p.currency,
      market: p.market,
      priceRecords: F(`COUNTIFS(${H('J')},W${r})`, st.priceRecords),
      firstSeen: toDate(earliest?.observedAt || p.createdAt),
      lastSeen: toDate(latest?.observedAt || p.updatedAt),
      dataMode: p.dataMode === 'observed' ? 'Crawl' : p.dataMode === 'user_entered' ? 'Nhập tay' : p.dataMode,
      url: p.url ? { text: p.url, hyperlink: p.url } : '',
      image: p.imageUrl ? { text: 'Xem ảnh', hyperlink: p.imageUrl } : '',
      own: isOwn(p) ? 'Có' : 'Không',
      productId: p.id,
    });
    for (const key of ['url', 'image']) row.getCell(key).font = { name: FONT, size: 10, color: { argb: 'FF0F766E' }, underline: true };
  });

  // ---- Biến thể (A..H) ----
  const variantRows = products.flatMap((p) => (p.variants || []).map((v) => ({ p, v })));
  styleTable(variantSheet, [
    { header: 'Store', key: 'store', width: 18 },
    { header: 'Tên sản phẩm', key: 'title', width: 44 },
    { header: 'Biến thể', key: 'variant', width: 28 },
    { header: 'SKU', key: 'sku', width: 16 },
    { header: 'Giá', key: 'price', width: 11, numFmt: PRICE },
    { header: 'Còn hàng', key: 'available', width: 10 },
    { header: 'URL sản phẩm', key: 'url', width: 40 },
    { header: 'Mã SP', key: 'productId', width: 14 },
  ], variantRows.length, 2);
  for (const { p, v } of variantRows) {
    variantSheet.addRow({ store: resolvedStoreLabel(p), title: p.title, variant: v.title, sku: v.sku ? `${v.sku}` : '', price: variantPrice(v), available: v.isAvailable ? 'Có' : 'Không', url: p.url, productId: p.id });
  }
  variantSheet.getColumn('sku').numFmt = '@';

  // ---- Lịch sử giá (A..J) ----
  const historyRows = products.flatMap((p) => (p.observations || []).map((o) => ({ p, o })));
  styleTable(historySheet, [
    { header: 'Store', key: 'store', width: 18 },
    { header: 'Tên sản phẩm', key: 'title', width: 44 },
    { header: 'Thời điểm', key: 'at', width: 16, numFmt: DATE },
    { header: 'Giá bán', key: 'salePrice', width: 11, numFmt: PRICE },
    { header: 'Giá gốc', key: 'originalPrice', width: 11, numFmt: PRICE },
    { header: 'Tình trạng', key: 'availability', width: 12 },
    { header: 'Ghi nhận bởi', key: 'by', width: 18 },
    { header: 'Ghi chú', key: 'notes', width: 36 },
    { header: 'URL sản phẩm', key: 'url', width: 40 },
    { header: 'Mã SP', key: 'productId', width: 14 },
  ], historyRows.length, 2);
  for (const { p, o } of historyRows.sort((a, b) => Date.parse(a.o.observedAt) - Date.parse(b.o.observedAt))) {
    historySheet.addRow({ store: resolvedStoreLabel(p), title: p.title, at: toDate(o.observedAt), salePrice: o.salePrice ?? null, originalPrice: o.originalPrice ?? null, availability: o.availability === 'out_of_stock' ? 'Hết hàng' : o.availability === 'in_stock' ? 'Còn hàng' : 'Không rõ', by: o.recordedBy || '', notes: o.notes || '', url: p.url, productId: p.id });
  }

  // ---- Tổng quan store: one row per store, every number a formula over 'Sản phẩm' ----
  styleTable(summary, [
    { header: 'Store', key: 'store', width: 22 },
    { header: 'Tiền tệ', key: 'currency', width: 8 },
    { header: 'Số sản phẩm', key: 'count', width: 11 },
    { header: 'Giá bán TB', key: 'avg', width: 11, numFmt: PRICE },
    { header: 'Giá thấp nhất', key: 'min', width: 11, numFmt: PRICE },
    { header: 'Giá cao nhất', key: 'max', width: 11, numFmt: PRICE },
    { header: 'Số SP đang giảm giá', key: 'onSale', width: 12 },
    { header: 'Tỉ lệ SP đang giảm', key: 'onSaleShare', width: 11, numFmt: PERCENT },
    { header: 'Mức giảm TB (SP đang giảm)', key: 'avgDiscount', width: 13, numFmt: PERCENT },
    { header: 'Số SP có nhiều biến thể', key: 'multiVariant', width: 12 },
    { header: 'Crawl gần nhất', key: 'lastCrawl', width: 16, numFmt: DATE },
    { header: 'Giá TB so với công ty', key: 'vsOwn', width: 12, numFmt: '+0%;-0%;0%' },
  ], storeNames.length, 1);
  // Baseline: average price across all company stores, in its own labeled cell below the table.
  const baseRow = storeNames.length + 3;
  const baseCell = `$D$${baseRow}`;
  const baseCurCell = `$B$${baseRow}`;
  storeNames.forEach((name, i) => {
    const r = i + 2;
    const store = input.stores.find((s) => s.name.toLowerCase() === name.toLowerCase());
    const storeRows = products.filter((p) => resolvedStoreLabel(p) === name);
    const currencies = Array.from(new Set(storeRows.map((p) => (p.currency || 'USD').toUpperCase())));
    const curLabel = currencies.join(', ');
    const agg = aggregate(storeRows);
    const sameCurrency = singleOwnCurrency && curLabel === ownCurrencyLabel;
    const vsOwn =
      !sameCurrency || ownAgg.avg === '' || ownAgg.avg <= 0 || agg.avg === ''
        ? ''
        : agg.avg / ownAgg.avg - 1;
    summary.addRow({
      store: name,
      currency: curLabel,
      count: F(`COUNTIFS(${P('A')},$A${r})`, agg.count),
      avg: F(`IF(COUNTIFS(${P('A')},$A${r},${P('G')},"<>")=0,"",SUMIFS(${P('G')},${P('A')},$A${r})/COUNTIFS(${P('A')},$A${r},${P('G')},"<>"))`, agg.avg),
      min: F(`IF(COUNTIFS(${P('A')},$A${r},${P('G')},"<>")=0,"",MINIFS(${P('G')},${P('A')},$A${r}))`, agg.min),
      max: F(`IF(COUNTIFS(${P('A')},$A${r},${P('G')},"<>")=0,"",MAXIFS(${P('G')},${P('A')},$A${r}))`, agg.max),
      onSale: F(`COUNTIFS(${P('A')},$A${r},${P('I')},">0")`, agg.onSale),
      onSaleShare: F(`IF(C${r}=0,"",G${r}/C${r})`, agg.onSaleShare),
      avgDiscount: F(`IF(G${r}=0,"",SUMIFS(${P('I')},${P('A')},$A${r},${P('I')},">0")/G${r})`, agg.avgDiscount),
      multiVariant: F(`COUNTIFS(${P('A')},$A${r},${P('L')},">1")`, agg.multiVariant),
      lastCrawl: toDate(store?.lastCollectedAt ?? null),
      vsOwn: ownNames.has(name)
        ? 'Store công ty'
        : hasOwn
          ? F(`IF(OR(NOT(ISNUMBER(${baseCell})),${baseCell}<=0,NOT(ISNUMBER(D${r})),B${r}<>${baseCurCell}),"",D${r}/${baseCell}-1)`, vsOwn)
          : '',
    });
  });
  summary.getCell(`A${baseRow}`).value = 'Giá TB các store của công ty';
  summary.getCell(`A${baseRow}`).font = { name: FONT, size: 10, bold: true };
  if (hasOwn) {
    summary.getCell(`B${baseRow}`).value = ownCurrencyLabel;
    summary.getCell(`B${baseRow}`).font = { name: FONT, size: 10, bold: true };
  }
  summary.getCell(`D${baseRow}`).value = hasOwn
    ? singleOwnCurrency
      ? F(`IF(COUNTIFS(${P('V')},"Có",${P('G')},"<>")=0,"",SUMIFS(${P('G')},${P('V')},"Có")/COUNTIFS(${P('V')},"Có",${P('G')},"<>"))`, ownAgg.avg)
      : 'Nhiều tiền tệ'
    : 'Chưa đánh dấu store của công ty';
  summary.getCell(`D${baseRow}`).numFmt = PRICE;
  summary.getCell(`D${baseRow}`).font = { name: FONT, size: 10, bold: true };
  const note = summary.getCell(`A${baseRow + 1}`);
  note.value = 'Giá TB, thấp nhất, cao nhất tính theo giá bán hiện tại ở trang Sản phẩm. "So với công ty" dương: đối thủ bán đắt hơn công ty; âm: rẻ hơn. Chỉ so sánh các store cùng tiền tệ.';
  note.font = { name: FONT, size: 9, italic: true, color: { argb: 'FF6B7280' } };

  // ---- Theo nhóm sản phẩm: groups × stores; store names sit in row 1 and every formula reads them ----
  // Layout per row: [Công ty: Số SP, Giá TB] then per store [Số SP, Giá TB] and, for competitors, [So với công ty].
  const groupNames = [...PRODUCT_GROUP_RULES.map((g) => g.group), OTHER_PRODUCT_GROUP];
  type Block = { label: string; kind: 'base' | 'own' | 'rival'; col: number };
  const blocks: Block[] = [];
  let nextCol = 2;
  if (hasOwn) { blocks.push({ label: 'Công ty (tất cả store công ty)', kind: 'base', col: nextCol }); nextCol += 2; }
  for (const name of storeNames) {
    const kind = ownNames.has(name) ? 'own' : 'rival';
    blocks.push({ label: name, kind, col: nextCol });
    nextCol += kind === 'rival' && hasOwn ? 3 : 2;
  }
  const lastCol = nextCol - 1;
  groups.getColumn(1).width = 22;
  groups.getCell('A1').value = 'Store →';
  groups.getCell('A2').value = 'Nhóm sản phẩm';
  const compareCols: string[] = [];
  for (const block of blocks) {
    const width = block.kind === 'rival' && hasOwn ? 3 : 2;
    for (let c = 0; c < width; c++) groups.getCell(1, block.col + c).value = block.label;
    groups.mergeCells(1, block.col, 1, block.col + width - 1);
    groups.getCell(2, block.col).value = 'Số SP';
    groups.getCell(2, block.col + 1).value = 'Giá TB';
    groups.getColumn(block.col).width = 9;
    groups.getColumn(block.col + 1).width = 11;
    if (width === 3) {
      groups.getCell(2, block.col + 2).value = 'So với công ty';
      groups.getColumn(block.col + 2).width = 11;
      compareCols.push(groups.getColumn(block.col + 2).letter);
    }
  }
  const base = blocks.find((b) => b.kind === 'base');
  const summaryBaseCurRef = `'${SHEETS.summary}'!${baseCurCell}`;
  const groupOf = new Map(products.map((p) => [p, classifyProductGroup(p.title, p.category)]));
  groupNames.forEach((group, gi) => {
    const r = gi + 3;
    groups.getCell(r, 1).value = group;
    const inGroup = products.filter((p) => groupOf.get(p) === group);
    const ownInGroup = inGroup.filter(isOwn);
    const ownGroupCurrencies = Array.from(new Set(ownInGroup.map((p) => (p.currency || 'USD').toUpperCase())));
    const baseSingleCurrency = singleOwnCurrency && (ownGroupCurrencies.length === 0 || (ownGroupCurrencies.length === 1 && ownGroupCurrencies[0] === ownCurrencyLabel));
    const rawBaseAgg = aggregate(ownInGroup);
    const baseAgg = baseSingleCurrency ? rawBaseAgg : { ...rawBaseAgg, avg: '' as const };
    for (const block of blocks) {
      const countCell = groups.getCell(r, block.col);
      const avgCell = groups.getCell(r, block.col + 1);
      const blockRows = block.kind === 'base' ? ownInGroup : inGroup.filter((p) => resolvedStoreLabel(p) === block.label);
      const agg = block.kind === 'base' ? baseAgg : aggregate(blockRows);
      if (block.kind === 'base') {
        countCell.value = F(`COUNTIFS(${P('V')},"Có",${P('C')},$A${r})`, agg.count);
        avgCell.value = singleOwnCurrency
          ? F(`IF(COUNTIFS(${P('V')},"Có",${P('C')},$A${r},${P('G')},"<>")=0,"",SUMIFS(${P('G')},${P('V')},"Có",${P('C')},$A${r})/COUNTIFS(${P('V')},"Có",${P('C')},$A${r},${P('G')},"<>"))`, agg.avg)
          : '';
      } else {
        const storeRef = `${countCell.address.replace(/\d+$/, '')}$1`;
        countCell.value = F(`COUNTIFS(${P('A')},${storeRef},${P('C')},$A${r})`, agg.count);
        avgCell.value = F(`IF(COUNTIFS(${P('A')},${storeRef},${P('C')},$A${r},${P('G')},"<>")=0,"",SUMIFS(${P('G')},${P('A')},${storeRef},${P('C')},$A${r})/COUNTIFS(${P('A')},${storeRef},${P('C')},$A${r},${P('G')},"<>"))`, agg.avg);
      }
      avgCell.numFmt = PRICE;
      if (block.kind === 'rival' && base) {
        const storeRef = `${countCell.address.replace(/\d+$/, '')}$1`;
        const baseAvg = `$${groups.getColumn(base.col + 1).letter}${r}`;
        const cmp = groups.getCell(r, block.col + 2);
        const rivalCurrencies = Array.from(new Set(blockRows.map((p) => (p.currency || 'USD').toUpperCase())));
        const sameGroupCurrency =
          baseSingleCurrency && rivalCurrencies.length === 1 && rivalCurrencies[0] === ownCurrencyLabel;
        const cmpVal =
          !sameGroupCurrency || agg.avg === '' || baseAgg.avg === '' || baseAgg.avg <= 0
            ? ''
            : agg.avg / baseAgg.avg - 1;
        cmp.value = singleOwnCurrency
          ? F(
              `IF(OR(NOT(ISNUMBER(${avgCell.address})),NOT(ISNUMBER(${baseAvg})),${baseAvg}<=0,COUNTIFS(${P('A')},${storeRef},${P('C')},$A${r},${P('N')},"<>"&${summaryBaseCurRef})>0),"",${avgCell.address}/${baseAvg}-1)`,
              cmpVal
            )
          : '';
        cmp.numFmt = '+0%;-0%;0%';
      }
    }
  });
  for (const rowNo of [1, 2]) {
    groups.getRow(rowNo).eachCell((cell) => {
      cell.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } };
      cell.alignment = { horizontal: rowNo === 1 ? 'center' : 'left', vertical: 'middle', wrapText: true };
    });
  }
  if (base) {
    for (let c = base.col; c <= base.col + 1; c++) groups.getCell(1, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  }
  groups.views = [{ state: 'frozen', xSplit: 1, ySplit: 2 }];
  const lastRow = groupNames.length + 2;
  const lastGroupCol = groups.getColumn(Math.max(lastCol, 2)).letter;
  groups.addConditionalFormatting({
    ref: `B3:${lastGroupCol}${lastRow}`,
    rules: [{ type: 'expression', priority: 3, formulae: ['AND(ISNUMBER(B3),B3=0)'], style: { font: { color: { argb: 'FFD1D5DB' } } } }],
  });
  for (const col of compareCols) {
    // Red: the competitor sells this group cheaper than the company; green: more expensive.
    groups.addConditionalFormatting({
      ref: `${col}3:${col}${lastRow}`,
      rules: [
        { type: 'expression', priority: 1, formulae: [`AND(ISNUMBER(${col}3),${col}3<0)`], style: { font: { color: { argb: 'FFB91C1C' }, bold: true } } },
        { type: 'expression', priority: 2, formulae: [`AND(ISNUMBER(${col}3),${col}3>0)`], style: { font: { color: { argb: 'FF15803D' }, bold: true } } },
      ],
    });
  }
  const groupNote = groups.getCell(`A${lastRow + 2}`);
  groupNote.value = hasOwn
    ? 'Nhóm sản phẩm được gán theo từ khóa, giống nhau cho mọi store. "So với công ty": giá TB của đối thủ so với giá TB các store công ty trong cùng nhóm; đỏ = đối thủ rẻ hơn, xanh = đắt hơn.'
    : 'Nhóm sản phẩm được gán theo từ khóa, giống nhau cho mọi store. Đánh dấu store của công ty trong app để có cột so sánh giá.';
  groupNote.font = { name: FONT, size: 9, italic: true, color: { argb: 'FF6B7280' } };

  // ---- Nguồn dữ liệu ----
  sourceSheet.columns = [{ width: 28 }, { width: 90 }];
  const rows: Array<[string, string | Date | number]> = [
    ['Xuất lúc', exportedAt],
    ['Workspace', input.workspaceName],
    ['Số store', storeNames.length],
    ['Số sản phẩm', products.length],
    ['Nguồn', 'Commerce Research Hub: dữ liệu crawl từ trang công khai của store (giá, giá gốc, biến thể) và dữ liệu nhập tay.'],
    ['% giảm', 'Tính từ giá gốc (compare-at) mà store công bố; để trống khi store không công bố giá gốc.'],
    ['Nhóm sản phẩm', 'Gán tự động theo từ khóa; cột "Loại (theo store)" giữ nguyên cách store tự phân loại.'],
    ['Giá biến thể', 'Có khi store công bố danh sách biến thể; số biến thể = 0 nghĩa là chưa thu thập được, không phải sản phẩm không có biến thể.'],
  ];
  rows.forEach(([label, value], i) => {
    const r = sourceSheet.getRow(i + 1);
    r.getCell(1).value = label; r.getCell(1).font = { name: FONT, size: 10, bold: true };
    r.getCell(2).value = value; r.getCell(2).font = { name: FONT, size: 10 };
    r.getCell(2).alignment = { wrapText: true };
    if (value instanceof Date) r.getCell(2).numFmt = DATE;
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}
