export type GoogleAdFormatType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'UNKNOWN';

export interface GoogleCreativeItem {
  advertiserId: string;
  advertiserName: string;
  creativeId: string;
  format: GoogleAdFormatType;
  firstShownAt: string | null;
  lastShownAt: string | null;
  runningDays: number | null;
  isEvergreen: boolean;
  previewImageUrl?: string;
  domain?: string;
  creativeUrl: string;
}

export interface DiscoveredAdvertiserRef {
  id: string;
  name: string;
  domain?: string;
  sampleCount: number;
}

export interface RegionalAdVolume {
  regionCode: string;
  regionLabel: string;
  allTimeCount: number;
  allTimeDisplay: string;
  last7DaysCount: number;
  last7DaysDisplay: string;
  shareOfGlobalPercent: number | null;
}

export interface FormatBreakdownItem {
  format: 'IMAGE' | 'VIDEO' | 'TEXT';
  label: string;
  count: number;
  displayCount: string;
  sharePercent: number;
}

export interface DetectedSisterBrand {
  name: string;
  domain?: string;
  focus: string;
}

export interface CoreProductLineInsight {
  name: string;
  brand: string;
  signal: 'hot_seasonal' | 'evergreen_winner' | 'high_aov' | 'testing_niche';
  priceOrOffer: string;
  formatFocus: string;
  evidence: string;
}

export interface AdvertiserAiInsights {
  provider: string;
  summary: string;
  detectedBrands: DetectedSisterBrand[];
  coreProductLines: CoreProductLineInsight[];
  channelStrategy: string;
  actionableTakeaways: string[];
}

export interface GoogleAdvertiserDossier {
  query: string;
  primaryCountry: string;
  collectedAt: string;
  transparencyUrl: string;
  advertiser: {
    id: string;
    name: string;
    legalName: string;
    basedInCountry: string;
    verified: boolean;
    otherAdvertisersOnDomain: DiscoveredAdvertiserRef[];
  };
  totals: {
    globalAllTimeCount: number;
    globalAllTimeDisplay: string;
    primaryRegionAllTimeCount: number;
    primaryRegionAllTimeDisplay: string;
    primaryRegionLast7DaysCount: number;
    primaryRegionLast7DaysDisplay: string;
    activeRatioPercent: number | null;
  };
  formatBreakdownLast7Days: FormatBreakdownItem[];
  regionalFootprint: RegionalAdVolume[];
  hotCreativesLast7Days: GoogleCreativeItem[];
  evergreenHighlights: GoogleCreativeItem[];
  insights: AdvertiserAiInsights;
  notes: string[];
}

const REGION_LABELS: Record<string, string> = {
  anywhere: 'Toàn cầu',
  US: 'Hoa Kỳ (US)',
  GB: 'Anh (UK)',
  AU: 'Úc (AU)',
  CA: 'Canada (CA)',
  DE: 'Đức (DE)',
  FR: 'Pháp (FR)',
  VN: 'Việt Nam (VN)',
};

const FORMAT_CODE_MAP: Record<number, GoogleAdFormatType> = {
  1: 'TEXT',
  2: 'IMAGE',
  3: 'VIDEO',
};

export function normalizeAdvertiserQuery(raw: string): { kind: 'advertiser_id' | 'domain'; value: string } {
  const trimmed = (raw || '').trim();
  // Direct Google Transparency URL with advertiser ID
  const advUrlMatch = trimmed.match(/\/advertiser\/(AR\d{10,30})/i);
  if (advUrlMatch) {
    return { kind: 'advertiser_id', value: advUrlMatch[1].toUpperCase() };
  }
  if (/^AR\d{10,30}$/i.test(trimmed)) {
    return { kind: 'advertiser_id', value: trimmed.toUpperCase() };
  }
  // URL with ?domain=...
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      const parsed = new URL(trimmed);
      const qDomain = parsed.searchParams.get('domain');
      if (qDomain) {
        return { kind: 'domain', value: qDomain.trim().toLowerCase().replace(/^www\./, '') };
      }
      return { kind: 'domain', value: parsed.hostname.toLowerCase().replace(/^www\./, '') };
    }
  } catch {
    // Fall through to plain domain cleanup
  }
  const cleanDomain = trimmed
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, '')
    .trim();
  return { kind: 'domain', value: cleanDomain };
}

function parseUnixSecToIso(raw: unknown): string | null {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  if (!Number.isFinite(num) || num <= 0) return null;
  const ms = num > 1e12 ? num : num * 1000;
  const d = new Date(ms);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function extractSimgadImageUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const match = raw.match(/https:\/\/tpc\.googlesyndication\.com\/archive\/simgad\/[A-Za-z0-9_-]+/);
  return match ? match[0] : undefined;
}

export function formatApproxCount(maxCount: number, exactCount?: number): string {
  const n = Math.max(0, Math.round(maxCount || exactCount || 0));
  if (n === 0) return '0';
  if (n >= 1000) {
    const k = n / 1000;
    return `~${Number.isInteger(k) ? k : k.toFixed(1)}K`;
  }
  if (exactCount != null && exactCount === n && n < 100) return String(n);
  return `~${n}`;
}

export function parseAdvertiserInfoPayload(
  json: any
): { id: string; name: string; legalName: string; country: string; verified: boolean } | null {
  const info = json?.['1'];
  if (!info || typeof info !== 'object') return null;
  const id = typeof info['1'] === 'string' ? info['1'] : '';
  const name = typeof info['2'] === 'string' ? info['2'] : '';
  const legalName =
    (typeof info['9']?.['1'] === 'string' && info['9']['1']) ||
    (typeof info['9']?.['2'] === 'string' && info['9']['2']) ||
    name;
  const country =
    (typeof info['3'] === 'string' && info['3']) ||
    (typeof info['11'] === 'string' && info['11']) ||
    'UNKNOWN';
  const verified = info['9']?.['4'] === 1 || Boolean(legalName);
  if (!id && !name) return null;
  return {
    id,
    name: name || legalName,
    legalName: legalName || name,
    country: country.toUpperCase(),
    verified,
  };
}

export function parseSearchCreativesPayload(
  json: any,
  options: { region?: string; nowMs?: number } = {}
): {
  creatives: GoogleCreativeItem[];
  minCount: number;
  maxCount: number;
  displayCount: string;
  discoveredAdvertisers: DiscoveredAdvertiserRef[];
} {
  const rows: any[] = Array.isArray(json?.['1']) ? json['1'] : [];
  const rawMin = Number(json?.['4']);
  const rawMax = Number(json?.['5']);
  const hasRange = Number.isFinite(rawMax) && rawMax > 0;
  const minCount = Number.isFinite(rawMin) && rawMin >= 0 ? rawMin : rows.length;
  const maxCount = hasRange ? rawMax : rows.length;
  const regionParam = options.region ? `?region=${encodeURIComponent(options.region)}` : '';

  const advMap = new Map<string, DiscoveredAdvertiserRef>();
  const creatives: GoogleCreativeItem[] = [];

  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const advertiserId = typeof r['1'] === 'string' ? r['1'] : '';
    const creativeId = typeof r['2'] === 'string' ? r['2'] : '';
    if (!advertiserId || !creativeId) continue;

    const advertiserName = typeof r['12'] === 'string' && r['12'].trim() ? r['12'].trim() : advertiserId;
    const domain = typeof r['14'] === 'string' && r['14'].trim() ? r['14'].trim().toLowerCase() : undefined;
    const format: GoogleAdFormatType = FORMAT_CODE_MAP[Number(r['4'])] || 'UNKNOWN';
    const firstShownAt = parseUnixSecToIso(r['6']?.['1']);
    const lastShownAt = parseUnixSecToIso(r['7']?.['1']);
    let runningDays: number | null = null;
    if (firstShownAt && lastShownAt) {
      const diff = Date.parse(lastShownAt) - Date.parse(firstShownAt);
      if (Number.isFinite(diff) && diff >= 0) {
        runningDays = Math.max(1, Math.round(diff / 86400000));
      }
    }
    const previewImageUrl = extractSimgadImageUrl(r['3']?.['3']?.['2']);

    const existingAdv = advMap.get(advertiserId);
    if (existingAdv) {
      existingAdv.sampleCount += 1;
      if (!existingAdv.domain && domain) existingAdv.domain = domain;
    } else {
      advMap.set(advertiserId, { id: advertiserId, name: advertiserName, domain, sampleCount: 1 });
    }

    creatives.push({
      advertiserId,
      advertiserName,
      creativeId,
      format,
      firstShownAt,
      lastShownAt,
      runningDays,
      isEvergreen: (runningDays ?? 0) >= 60,
      previewImageUrl,
      domain,
      creativeUrl: `https://adstransparency.google.com/advertiser/${encodeURIComponent(advertiserId)}/creative/${encodeURIComponent(creativeId)}${regionParam}`,
    });
  }

  const discoveredAdvertisers = Array.from(advMap.values()).sort((a, b) => b.sampleCount - a.sampleCount);
  const displayCount = hasRange ? formatApproxCount(maxCount) : String(rows.length);

  return {
    creatives,
    minCount,
    maxCount,
    displayCount,
    discoveredAdvertisers,
  };
}

export function buildAdvertiserFallbackInsights(params: {
  query: string;
  primaryCountry: string;
  advertiserName: string;
  legalName: string;
  basedInCountry: string;
  totals: GoogleAdvertiserDossier['totals'];
  formatBreakdownLast7Days: FormatBreakdownItem[];
  regionalFootprint: RegionalAdVolume[];
  hotCreativesLast7Days: GoogleCreativeItem[];
  evergreenHighlights: GoogleCreativeItem[];
}): AdvertiserAiInsights {
  const {
    query,
    primaryCountry,
    legalName,
    basedInCountry,
    totals,
    formatBreakdownLast7Days,
    regionalFootprint,
    evergreenHighlights,
  } = params;

  const sortedFormats = [...formatBreakdownLast7Days].sort((a, b) => b.count - a.count);
  const topFormat = sortedFormats[0];
  const topRegions = regionalFootprint
    .filter((r) => r.regionCode !== 'anywhere' && r.allTimeCount > 0)
    .sort((a, b) => b.allTimeCount - a.allTimeCount)
    .slice(0, 3);

  const regionSummary = topRegions.length
    ? topRegions.map((r) => `${r.regionLabel} (${r.last7DaysDisplay} mẫu/7 ngày)`).join(', ')
    : `${REGION_LABELS[primaryCountry] || primaryCountry}`;

  const domainsFound = Array.from(
    new Set(
      [
        normalizeAdvertiserQuery(query).kind === 'domain' ? normalizeAdvertiserQuery(query).value : null,
        ...params.hotCreativesLast7Days.map((c) => c.domain).filter(Boolean),
      ].filter((d): d is string => !!d)
    )
  );

  const detectedBrands: DetectedSisterBrand[] = domainsFound.map((d) => ({
    name: d.split('.')[0]?.replace(/^\w/, (c) => c.toUpperCase()) || d,
    domain: d,
    focus: 'Phát hiện trực tiếp qua dữ liệu Google Ads Transparency.',
  }));

  const coreProductLines: CoreProductLineInsight[] = [];
  if (evergreenHighlights.length > 0) {
    const longest = evergreenHighlights[0]!;
    coreProductLines.push({
      name: `Nhóm Evergreen chạy bền (${evergreenHighlights.length} mẫu ≥ 60 ngày)`,
      brand: legalName,
      signal: 'evergreen_winner',
      priceOrOffer: 'Xem trực tiếp ảnh creative',
      formatFocus: longest.format,
      evidence: `Mẫu lâu nhất ${longest.creativeId} đã chạy liên tục ${longest.runningDays} ngày và vẫn đang hiển thị trong 7 ngày qua.`,
    });
  }
  if (topFormat && topFormat.count > 0) {
    coreProductLines.push({
      name: `Cụm chiến dịch chủ lực định dạng ${topFormat.label}`,
      brand: legalName,
      signal: 'hot_seasonal',
      priceOrOffer: `${topFormat.displayCount} mẫu hoạt động 7 ngày qua`,
      formatFocus: topFormat.format,
      evidence: `Chiếm ${topFormat.sharePercent}% tổng lượng quảng cáo đang hoạt động tại ${primaryCountry}.`,
    });
  }

  return {
    provider: 'heuristic',
    summary: `Website/tài khoản thuộc pháp nhân ${legalName} (trụ sở ${basedInCountry}), tổng ${totals.globalAllTimeDisplay} mẫu toàn cầu và ${totals.primaryRegionLast7DaysDisplay} mẫu đang chạy nóng trong 7 ngày qua tại ${REGION_LABELS[primaryCountry] || primaryCountry}.`,
    detectedBrands,
    coreProductLines,
    channelStrategy: topFormat
      ? `Định dạng chủ lực 7 ngày qua là ${topFormat.label} (${topFormat.sharePercent}% — ${topFormat.displayCount} mẫu). Thị trường tập trung: ${regionSummary}.`
      : `Thị trường tập trung: ${regionSummary}.`,
    actionableTakeaways: [
      `Ưu tiên soi ${Math.min(5, evergreenHighlights.length || 3)} mẫu chạy liên tục lâu ngày nhất (Evergreen) để xác định sản phẩm đang đem lại lợi nhuận ổn định.`,
      `Kiểm tra trực tiếp các mẫu Video đang chạy trong 7 ngày qua (nếu có) để học cấu trúc Hook 3 giây đầu.`,
      `Đối chiếu sản phẩm đối thủ đang chạy nóng với bảng Unit Economics (COGS + ship thật) trước khi test ads.`,
    ],
  };
}

async function loadPlaywright(): Promise<any | null> {
  const nodeMod = (process as any).getBuiltinModule?.('node:module');
  if (!nodeMod?.createRequire) return null;
  const candidates = [
    process.cwd() + '/package.json',
    process.cwd() + '/../../package.json',
    process.cwd() + '/../../node_modules/@playwright/test/package.json',
    process.cwd() + '/../../node_modules/.pnpm/node_modules/playwright/package.json',
  ];
  for (const base of candidates) {
    try {
      const req = nodeMod.createRequire(base);
      for (const mod of ['playwright', 'playwright-core', '@playwright/test', '.']) {
        try {
          const loaded = req(mod);
          if (loaded?.chromium) return loaded;
        } catch {
          // Try next module name
        }
      }
    } catch {
      // Try next base path
    }
  }
  return null;
}

async function launchHeadlessBrowser(pw: any) {
  for (const opts of [
    { channel: 'chrome', headless: true },
    { headless: true },
    { channel: 'msedge', headless: true },
  ]) {
    try {
      return await pw.chromium.launch(opts);
    } catch {
      // Try next channel
    }
  }
  return null;
}

async function fetchPublicSimgadAsBase64(url: string): Promise<{ mimeType: string; data: string } | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'tpc.googlesyndication.com') return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length === 0 || buf.length > 450 * 1024) return null;
    return { mimeType: contentType, data: buf.toString('base64') };
  } catch {
    return null;
  }
}

const ADVERTISER_INTEL_GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    detectedBrands: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          domain: { type: 'STRING' },
          focus: { type: 'STRING' },
        },
        required: ['name', 'focus'],
      },
    },
    coreProductLines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          brand: { type: 'STRING' },
          signal: { type: 'STRING' },
          priceOrOffer: { type: 'STRING' },
          formatFocus: { type: 'STRING' },
          evidence: { type: 'STRING' },
        },
        required: ['name', 'brand', 'signal', 'priceOrOffer', 'formatFocus', 'evidence'],
      },
    },
    channelStrategy: { type: 'STRING' },
    actionableTakeaways: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['summary', 'detectedBrands', 'coreProductLines', 'channelStrategy', 'actionableTakeaways'],
};

async function synthesizeWithGemini(params: {
  geminiApiKey: string;
  query: string;
  primaryCountry: string;
  advertiser: GoogleAdvertiserDossier['advertiser'];
  totals: GoogleAdvertiserDossier['totals'];
  formatBreakdownLast7Days: FormatBreakdownItem[];
  regionalFootprint: RegionalAdVolume[];
  hotCreativesLast7Days: GoogleCreativeItem[];
  evergreenHighlights: GoogleCreativeItem[];
  fallback: AdvertiserAiInsights;
}): Promise<AdvertiserAiInsights> {
  const { geminiApiKey, hotCreativesLast7Days, fallback } = params;

  // Pick up to 8 diverse preview images (prioritize evergreen + top recent IMAGE/TEXT cards)
  const imageCandidates = [
    ...params.evergreenHighlights.filter((c) => c.previewImageUrl).slice(0, 3),
    ...hotCreativesLast7Days.filter((c) => c.previewImageUrl),
  ];
  const uniqueImageCreatives: GoogleCreativeItem[] = [];
  const seenUrls = new Set<string>();
  for (const c of imageCandidates) {
    if (!c.previewImageUrl || seenUrls.has(c.previewImageUrl)) continue;
    seenUrls.add(c.previewImageUrl);
    uniqueImageCreatives.push(c);
    if (uniqueImageCreatives.length >= 8) break;
  }

  const fetchedImages = (
    await Promise.all(
      uniqueImageCreatives.map(async (c) => {
        const img = await fetchPublicSimgadAsBase64(c.previewImageUrl!);
        return img ? { creative: c, img } : null;
      })
    )
  ).filter((x): x is { creative: GoogleCreativeItem; img: { mimeType: string; data: string } } => !!x);

  const structuredContext = {
    query: params.query,
    primaryCountry: params.primaryCountry,
    advertiser: params.advertiser,
    totals: params.totals,
    formatBreakdownLast7Days: params.formatBreakdownLast7Days,
    regionalFootprint: params.regionalFootprint,
    attachedImagesOrder: fetchedImages.map((f, i) => ({
      imageIndex: i + 1,
      creativeId: f.creative.creativeId,
      format: f.creative.format,
      runningDays: f.creative.runningDays,
      firstShownAt: f.creative.firstShownAt?.slice(0, 10),
      lastShownAt: f.creative.lastShownAt?.slice(0, 10),
    })),
    evergreenCount: params.evergreenHighlights.length,
  };

  const promptText = [
    'Bạn là chuyên gia Competitive Intelligence E-commerce D2C. Hãy đọc dữ liệu Google Ads Transparency Center và các ảnh chụp thẻ quảng cáo đính kèm để lập báo cáo ngắn gọn, sắc bén.',
    'QUY TẮC BẮT BUỘC:',
    '- BẮT BUỘC viết tiếng Việt CÓ DẤU ĐẦY ĐỦ chuẩn UTF-8 (tuyệt đối KHÔNG viết tiếng Việt không dấu).',
    '- BẮT BUỘC trích dẫn ĐÚNG CHÍNH XÁC từng con số và tỷ lệ % trong `formatBreakdownLast7Days` và `regionalFootprint` — không tự làm tròn lại hay viết sai số % so với dữ liệu.',
    '',
    'Cấu trúc JSON trả về:',
    '1. summary: 2-3 câu tóm tắt nhà quảng cáo này là ai (pháp nhân, trụ sở), quy mô chạy ads, có vận hành nhiều thương hiệu/store cùng 1 tài khoản không.',
    '2. detectedBrands: Liệt kê TẤT CẢ các thương hiệu / tên miền nhìn thấy trên logo hoặc chữ trong ảnh quảng cáo (ví dụ Pawsionate, Wrappiness...). Nếu thấy tên miền rõ thì điền vào domain (dạng "wrappiness.co"), nếu không thấy rõ domain thì để chuỗi rỗng "".',
    '3. coreProductLines: 3-5 dòng sản phẩm đang chạy chủ lực nhất nhìn thấy trực tiếp từ các ảnh quảng cáo + số ngày chạy. signal chỉ chọn 1 trong: "hot_seasonal", "evergreen_winner", "high_aov", "testing_niche". Nêu rõ % giảm giá hoặc offer nhìn thấy trên ảnh (nếu có).',
    '4. channelStrategy: 2-3 câu phân tích phân bổ định dạng (Hình ảnh/Shopping vs Video vs Văn bản) và thị trường trọng tâm, khớp chính xác % từ dữ liệu.',
    '5. actionableTakeaways: 3-4 gợi ý hành động thực chiến cụ thể cho team (chỉ dựa trên dữ liệu quan sát được, không bịa đặt số liệu doanh thu/spend).',
    '',
    'Dữ liệu thống kê thực tế:',
    JSON.stringify(structuredContext),
  ].join('\n');

  const parts: any[] = [{ text: promptText }];
  for (const item of fetchedImages) {
    parts.push({ inline_data: { mime_type: item.img.mimeType, data: item.img.data } });
  }

  const candidateModels = Array.from(
    new Set(
      [
        process.env.CRH_GEMINI_API_MODEL?.trim(),
        'gemini-3.5-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.5-flash',
      ].filter((m): m is string => !!m)
    )
  );

  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.3,
              responseSchema: ADVERTISER_INTEL_GEMINI_SCHEMA,
            },
          }),
        }
      );
      if (!res.ok) continue;
      const json = await res.json();
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof rawText !== 'string' || !rawText.trim()) continue;
      const parsed = JSON.parse(rawText);
      const allowedSignals = new Set(['hot_seasonal', 'evergreen_winner', 'high_aov', 'testing_niche']);
      return {
        provider: `${model}${fetchedImages.length ? ` (+${fetchedImages.length} ảnh ads)` : ''}`,
        summary: typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : fallback.summary,
        detectedBrands:
          Array.isArray(parsed.detectedBrands) && parsed.detectedBrands.length
            ? parsed.detectedBrands
                .filter((b: any) => b && typeof b.name === 'string' && b.name.trim())
                .slice(0, 6)
                .map((b: any) => ({
                  name: String(b.name).trim(),
                  domain:
                    typeof b.domain === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(b.domain.trim())
                      ? b.domain.trim().toLowerCase().replace(/^www\./, '')
                      : undefined,
                  focus: typeof b.focus === 'string' ? b.focus.trim() : '',
                }))
            : fallback.detectedBrands,
        coreProductLines:
          Array.isArray(parsed.coreProductLines) && parsed.coreProductLines.length
            ? parsed.coreProductLines
                .filter((p: any) => p && typeof p.name === 'string' && p.name.trim())
                .slice(0, 6)
                .map((p: any) => ({
                  name: String(p.name).trim(),
                  brand: typeof p.brand === 'string' && p.brand.trim() ? p.brand.trim() : params.advertiser.legalName,
                  signal: allowedSignals.has(p.signal) ? p.signal : 'hot_seasonal',
                  priceOrOffer: typeof p.priceOrOffer === 'string' ? p.priceOrOffer.trim() : '—',
                  formatFocus: typeof p.formatFocus === 'string' ? p.formatFocus.trim() : 'IMAGE',
                  evidence: typeof p.evidence === 'string' ? p.evidence.trim() : '',
                }))
            : fallback.coreProductLines,
        channelStrategy:
          typeof parsed.channelStrategy === 'string' && parsed.channelStrategy.trim()
            ? parsed.channelStrategy.trim()
            : fallback.channelStrategy,
        actionableTakeaways:
          Array.isArray(parsed.actionableTakeaways) && parsed.actionableTakeaways.length
            ? parsed.actionableTakeaways.map((s: unknown) => String(s || '').trim()).filter(Boolean).slice(0, 5)
            : fallback.actionableTakeaways,
      };
    } catch {
      // Try next Gemini model
    } finally {
      clearTimeout(timer);
    }
  }

  return fallback;
}

async function fetchTransparencyPageRpc(
  context: any,
  url: string,
  options: { timeoutMs?: number; captureAdvertiserInfo?: boolean; expectDateFilter?: boolean } = {}
): Promise<{ searchJson: any | null; advInfoJson: any | null }> {
  const page = await context.newPage();
  let searchJson: any | null = null;
  let advInfoJson: any | null = null;
  const timeoutMs = options.timeoutMs ?? 15000;

  try {
    // Block heavy non-essential media/fonts so RPC discovery completes in ~1.5-2.5s
    await page.route('**/*', (route: any) => {
      const type = route.request().resourceType();
      const reqUrl = route.request().url();
      if (['image', 'media', 'font'].includes(type) && !reqUrl.includes('adstransparency.google.com/anji/')) {
        return route.abort();
      }
      return route.continue();
    });

    const gotSearch = new Promise<void>((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      };
      const fallbackTimer = setTimeout(done, timeoutMs);
      page.on('response', async (res: any) => {
        const resUrl = res.url();
        if (!resUrl.includes('adstransparency.google.com/anji/_/rpc/')) return;
        const rpc = resUrl.split('?')[0].split('/').pop();
        try {
          if (rpc === 'GetAdvertiserById') {
            advInfoJson = await res.json();
            if (searchJson) {
              clearTimeout(fallbackTimer);
              done();
            }
          } else if (rpc === 'SearchCreatives') {
            const postData = decodeURIComponent(res.request().postData() || '');
            // When requesting a 7-day window, ignore any initial unfiltered SPA bootstrap RPC
            if (options.expectDateFilter && !/"6":\d{8}/.test(postData)) {
              return;
            }
            searchJson = await res.json();
            if (!options.captureAdvertiserInfo || advInfoJson) {
              clearTimeout(fallbackTimer);
              setTimeout(done, 250);
            }
          }
        } catch {
          // Ignore non-JSON or aborted responses
        }
      });
    });

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => {});
    await gotSearch;
    return { searchJson, advInfoJson };
  } finally {
    await page.close().catch(() => {});
  }
}

export async function analyzeGoogleAdvertiserIntel(params: {
  query: string;
  country?: string;
  geminiApiKey?: string | null;
}): Promise<GoogleAdvertiserDossier> {
  const normalized = normalizeAdvertiserQuery(params.query);
  if (!normalized.value) {
    throw new Error('Hãy nhập tên miền website (vd: pawsionate.com) hoặc mã nhà quảng cáo Google (AR...).');
  }

  const primaryCountry = (params.country || 'US').toUpperCase();
  const pw = await loadPlaywright();
  if (!pw) {
    throw new Error('Máy chủ chưa sẵn sàng trình duyệt Playwright để truy vấn Google Ads Transparency Center.');
  }

  const browser = await launchHeadlessBrowser(pw);
  if (!browser) {
    throw new Error('Không khởi chạy được trình duyệt headless trên máy chủ.');
  }

  const notes: string[] = [];

  try {
    const context = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 1280, height: 800 },
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    });

    let advertiserId = normalized.kind === 'advertiser_id' ? normalized.value : '';
    let discoveredAdvertisers: DiscoveredAdvertiserRef[] = [];

    // Step 1: If domain provided, resolve domain -> primary advertiserId(s)
    if (normalized.kind === 'domain') {
      const domainUrl = `https://adstransparency.google.com/?region=${encodeURIComponent(primaryCountry)}&domain=${encodeURIComponent(normalized.value)}&hl=en`;
      let domainProbe = await fetchTransparencyPageRpc(context, domainUrl, { timeoutMs: 16000 });
      let parsedDomain = parseSearchCreativesPayload(domainProbe.searchJson, { region: primaryCountry });

      // If target region has 0 ads for that domain, try global ("anywhere") to still find the legal entity
      if (parsedDomain.discoveredAdvertisers.length === 0) {
        const globalDomainUrl = `https://adstransparency.google.com/?region=anywhere&domain=${encodeURIComponent(normalized.value)}&hl=en`;
        domainProbe = await fetchTransparencyPageRpc(context, globalDomainUrl, { timeoutMs: 16000 });
        parsedDomain = parseSearchCreativesPayload(domainProbe.searchJson);
        if (parsedDomain.discoveredAdvertisers.length > 0) {
          notes.push(`Không thấy mẫu quảng cáo tại ${primaryCountry}, đã tự động tìm thấy nhà quảng cáo ở phạm vi Toàn cầu.`);
        }
      }

      if (parsedDomain.discoveredAdvertisers.length === 0) {
        throw new Error(
          `Không tìm thấy nhà quảng cáo nào trên Google Ads Transparency Center cho "${normalized.value}". Store này có thể không chạy Google Ads hoặc chưa được Google lập chỉ mục.`
        );
      }

      discoveredAdvertisers = parsedDomain.discoveredAdvertisers;
      advertiserId = discoveredAdvertisers[0]!.id;
    }

    const baseAdvUrl = `https://adstransparency.google.com/advertiser/${encodeURIComponent(advertiserId)}`;
    const endDateStr = new Date().toISOString().slice(0, 10);
    const start7dStr = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const dateRangeParams = `start-date=${start7dStr}&end-date=${endDateStr}`;
    const transparencyUrl = `${baseAdvUrl}?region=${encodeURIComponent(primaryCountry)}&preset-date=Last+7+days`;

    // Step 2: Fetch primary region Last 7 days (All + IMAGE + VIDEO + TEXT) & All-time + Global in bounded batches
    const primary7dUrl = `${baseAdvUrl}?region=${encodeURIComponent(primaryCountry)}&${dateRangeParams}&hl=en`;
    const primaryAllUrl = `${baseAdvUrl}?region=${encodeURIComponent(primaryCountry)}&hl=en`;
    const globalAllUrl = `${baseAdvUrl}?region=anywhere&hl=en`;

    const [primary7dRes, primaryAllRes, globalAllRes] = await Promise.all([
      fetchTransparencyPageRpc(context, primary7dUrl, {
        timeoutMs: 16000,
        captureAdvertiserInfo: true,
        expectDateFilter: true,
      }),
      fetchTransparencyPageRpc(context, primaryAllUrl, { timeoutMs: 15000 }),
      fetchTransparencyPageRpc(context, globalAllUrl, { timeoutMs: 15000 }),
    ]);

    const advMeta = parseAdvertiserInfoPayload(primary7dRes.advInfoJson);
    const parsedPrimary7d = parseSearchCreativesPayload(primary7dRes.searchJson, { region: primaryCountry });
    const parsedPrimaryAll = parseSearchCreativesPayload(primaryAllRes.searchJson, { region: primaryCountry });
    const parsedGlobalAll = parseSearchCreativesPayload(globalAllRes.searchJson);

    // Step 3: Format split for Last 7 days in primary country (IMAGE, VIDEO, TEXT in parallel — explicit dates avoid unfiltered bootstrap RPC)
    const [img7dRes, vid7dRes, txt7dRes] = await Promise.all([
      fetchTransparencyPageRpc(context, `${primary7dUrl}&format=IMAGE`, { timeoutMs: 14000, expectDateFilter: true }),
      fetchTransparencyPageRpc(context, `${primary7dUrl}&format=VIDEO`, { timeoutMs: 14000, expectDateFilter: true }),
      fetchTransparencyPageRpc(context, `${primary7dUrl}&format=TEXT`, { timeoutMs: 14000, expectDateFilter: true }),
    ]);

    const parsedImg7d = parseSearchCreativesPayload(img7dRes.searchJson, { region: primaryCountry });
    const parsedVid7d = parseSearchCreativesPayload(vid7dRes.searchJson, { region: primaryCountry });
    const parsedTxt7d = parseSearchCreativesPayload(txt7dRes.searchJson, { region: primaryCountry });

    const fmtTotal = parsedImg7d.maxCount + parsedVid7d.maxCount + parsedTxt7d.maxCount;
    const formatBreakdownLast7Days: FormatBreakdownItem[] = [
      {
        format: 'IMAGE',
        label: 'Hình ảnh / Shopping & PMax',
        count: parsedImg7d.maxCount,
        displayCount: parsedImg7d.displayCount,
        sharePercent: fmtTotal > 0 ? Math.round((parsedImg7d.maxCount / fmtTotal) * 100) : 0,
      },
      {
        format: 'VIDEO',
        label: 'Video (YouTube / Demand Gen)',
        count: parsedVid7d.maxCount,
        displayCount: parsedVid7d.displayCount,
        sharePercent: fmtTotal > 0 ? Math.round((parsedVid7d.maxCount / fmtTotal) * 100) : 0,
      },
      {
        format: 'TEXT',
        label: 'Văn bản (Google Search)',
        count: parsedTxt7d.maxCount,
        displayCount: parsedTxt7d.displayCount,
        sharePercent: fmtTotal > 0 ? Math.round((parsedTxt7d.maxCount / fmtTotal) * 100) : 0,
      },
    ];

    // Step 4: Regional footprint across major e-commerce markets:
    // Fetch All-time for all 5 regions first (skip redundant 7d fetch when All-time is 0 to cut latency ~35%)
    const otherRegions = ['US', 'GB', 'AU', 'CA', 'DE', 'FR'].filter((r) => r !== primaryCountry).slice(0, 5);
    const allTimeByRegion = new Map<string, ReturnType<typeof parseSearchCreativesPayload>>();
    for (let i = 0; i < otherRegions.length; i += 3) {
      const chunk = otherRegions.slice(i, i + 3);
      await Promise.all(
        chunk.map(async (rc) => {
          const allRes = await fetchTransparencyPageRpc(context, `${baseAdvUrl}?region=${rc}&hl=en`, { timeoutMs: 11000 });
          allTimeByRegion.set(rc, parseSearchCreativesPayload(allRes.searchJson, { region: rc }));
        })
      );
    }

    const activeOtherRegions = otherRegions.filter((rc) => (allTimeByRegion.get(rc)?.maxCount ?? 0) > 0);
    const weekByRegion = new Map<string, ReturnType<typeof parseSearchCreativesPayload>>();
    for (let i = 0; i < activeOtherRegions.length; i += 3) {
      const chunk = activeOtherRegions.slice(i, i + 3);
      await Promise.all(
        chunk.map(async (rc) => {
          const weekRes = await fetchTransparencyPageRpc(context, `${baseAdvUrl}?region=${rc}&${dateRangeParams}&hl=en`, {
            timeoutMs: 11000,
            expectDateFilter: true,
          });
          weekByRegion.set(rc, parseSearchCreativesPayload(weekRes.searchJson, { region: rc }));
        })
      );
    }

    const otherRegionResults: RegionalAdVolume[] = otherRegions.map((rc) => {
      const pAll = allTimeByRegion.get(rc) || { maxCount: 0, displayCount: '0' };
      const p7 = weekByRegion.get(rc) || { maxCount: 0, displayCount: '0' };
      return {
        regionCode: rc,
        regionLabel: REGION_LABELS[rc] || rc,
        allTimeCount: pAll.maxCount,
        allTimeDisplay: pAll.displayCount,
        last7DaysCount: p7.maxCount,
        last7DaysDisplay: p7.displayCount,
        shareOfGlobalPercent:
          parsedGlobalAll.maxCount > 0 ? Math.min(100, Math.round((pAll.maxCount / parsedGlobalAll.maxCount) * 100)) : null,
      };
    });

    const regionalFootprint: RegionalAdVolume[] = [
      {
        regionCode: primaryCountry,
        regionLabel: REGION_LABELS[primaryCountry] || primaryCountry,
        allTimeCount: parsedPrimaryAll.maxCount,
        allTimeDisplay: parsedPrimaryAll.displayCount,
        last7DaysCount: parsedPrimary7d.maxCount,
        last7DaysDisplay: parsedPrimary7d.displayCount,
        shareOfGlobalPercent:
          parsedGlobalAll.maxCount > 0
            ? Math.min(100, Math.round((parsedPrimaryAll.maxCount / parsedGlobalAll.maxCount) * 100))
            : null,
      },
      ...otherRegionResults,
    ].sort((a, b) => b.last7DaysCount - a.last7DaysCount || b.allTimeCount - a.allTimeCount);

    // Combine top 7-day creatives (deduplicated, prioritizing IMAGE/TEXT with previews + VIDEO)
    const creativeMap = new Map<string, GoogleCreativeItem>();
    for (const c of [...parsedPrimary7d.creatives, ...parsedImg7d.creatives.slice(0, 12), ...parsedTxt7d.creatives.slice(0, 8)]) {
      if (!creativeMap.has(c.creativeId)) creativeMap.set(c.creativeId, c);
    }
    const hotCreativesLast7Days = Array.from(creativeMap.values()).slice(0, 24);
    const evergreenHighlights = [...hotCreativesLast7Days]
      .filter((c) => (c.runningDays ?? 0) >= 60)
      .sort((a, b) => (b.runningDays ?? 0) - (a.runningDays ?? 0))
      .slice(0, 8);

    const advertiserName =
      advMeta?.name ||
      parsedPrimary7d.creatives[0]?.advertiserName ||
      discoveredAdvertisers[0]?.name ||
      advertiserId;
    const legalName = advMeta?.legalName || advertiserName;
    const basedInCountry = advMeta?.country || 'UNKNOWN';

    const advertiser: GoogleAdvertiserDossier['advertiser'] = {
      id: advertiserId,
      name: advertiserName,
      legalName,
      basedInCountry,
      verified: advMeta?.verified ?? true,
      otherAdvertisersOnDomain: discoveredAdvertisers.filter((a) => a.id !== advertiserId).slice(0, 5),
    };

    const totals: GoogleAdvertiserDossier['totals'] = {
      globalAllTimeCount: parsedGlobalAll.maxCount,
      globalAllTimeDisplay: parsedGlobalAll.displayCount,
      primaryRegionAllTimeCount: parsedPrimaryAll.maxCount,
      primaryRegionAllTimeDisplay: parsedPrimaryAll.displayCount,
      primaryRegionLast7DaysCount: parsedPrimary7d.maxCount,
      primaryRegionLast7DaysDisplay: parsedPrimary7d.displayCount,
      activeRatioPercent:
        parsedPrimaryAll.maxCount > 0
          ? Math.min(100, Math.round((parsedPrimary7d.maxCount / parsedPrimaryAll.maxCount) * 100))
          : null,
    };

    const fallbackInsights = buildAdvertiserFallbackInsights({
      query: params.query,
      primaryCountry,
      advertiserName,
      legalName,
      basedInCountry,
      totals,
      formatBreakdownLast7Days,
      regionalFootprint,
      hotCreativesLast7Days,
      evergreenHighlights,
    });

    const insights = params.geminiApiKey?.trim()
      ? await synthesizeWithGemini({
          geminiApiKey: params.geminiApiKey.trim(),
          query: params.query,
          primaryCountry,
          advertiser,
          totals,
          formatBreakdownLast7Days,
          regionalFootprint,
          hotCreativesLast7Days,
          evergreenHighlights,
          fallback: fallbackInsights,
        })
      : fallbackInsights;

    notes.push(
      'Google Ads Transparency Center làm tròn số lượng mẫu theo bậc (~100, ~200, ~600, ~6K) và không công bố ngân sách chi tiêu hay số đơn hàng.'
    );

    return {
      query: params.query.trim(),
      primaryCountry,
      collectedAt: new Date().toISOString(),
      transparencyUrl,
      advertiser,
      totals,
      formatBreakdownLast7Days,
      regionalFootprint,
      hotCreativesLast7Days,
      evergreenHighlights,
      insights,
      notes,
    };
  } finally {
    await browser.close().catch(() => {});
  }
}
