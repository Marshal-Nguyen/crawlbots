/**
 * Pluggable CSV/JSON column presets & external data-provider catalog.
 * Allows teams to import exports from popular e-commerce intelligence tools
 * (ShopHunter, Kalodata, FastMoss, Minea, Helium10/Keepa, Google Sheets)
 * without manually renaming columns, and plug in API keys whenever ready.
 */

export type ToolImportPresetId =
  | 'auto'
  | 'crh_standard'
  | 'shophunter'
  | 'kalodata_fastmoss'
  | 'minea_pipiads'
  | 'helium10_keepa'
  | 'etsy_trend';

export interface ToolImportPreset {
  id: ToolImportPresetId;
  name: string;
  description: string;
  sampleColumns: string;
}

export const TOOL_IMPORT_PRESETS: ToolImportPreset[] = [
  {
    id: 'auto',
    name: 'Tự nhận diện cột (Đa nguồn / Google Sheets)',
    description: 'Tự động khớp tên cột từ CRH, ShopHunter, Kalodata, FastMoss, Helium 10 hoặc Google Sheets.',
    sampleColumns: 'title, url, salePrice, niche, salesRank, trendingRank, r1, r3, r7, r14, tr1, tr3, tr7, tr14',
  },
  {
    id: 'shophunter',
    name: 'ShopHunter / Koala Inspector (Shopify)',
    description: 'Ánh xạ Product Name, Product URL, Store, Price, Best Seller Rank, 30d Sales, 30d Revenue.',
    sampleColumns: 'Product Name, Product URL, Store, Price, Best Seller Rank, Trend Rank, 30d Sales, 30d Revenue',
  },
  {
    id: 'kalodata_fastmoss',
    name: 'Kalodata / FastMoss (TikTok Shop)',
    description: 'Ánh xạ Product Title, Product Link, Shop Name, Category, Sales Rank, Trending Rank, Units Sold, Revenue.',
    sampleColumns: 'Product Title, Product Link, Shop Name, Category, Price, Sales Rank, Trending Rank, Units Sold, Revenue',
  },
  {
    id: 'minea_pipiads',
    name: 'Minea / PipiAds (Ad Spy)',
    description: 'Ánh xạ Ad/Product Title, Shop URL / Landing Page, Store Name, Price, Trend Score / Rank.',
    sampleColumns: 'Product Name, Landing Page, Shop Name, Niche, Price, Trending Rank, Sales Rank',
  },
  {
    id: 'helium10_keepa',
    name: 'Helium 10 / Keepa (Amazon BSR)',
    description: 'Ánh xạ Title, URL, Brand, Price, BSR (R), BSR 7d (R7), BSR 14d (R14), Monthly Sales, Monthly Revenue.',
    sampleColumns: 'Title, URL, Brand, Category, Price, BSR, BSR 1d, BSR 7d, BSR 14d, Monthly Sales, Monthly Revenue',
  },
  {
    id: 'etsy_trend',
    name: 'Etsy Hunt / EverBee / eRank (Etsy Gift & POD)',
    description: 'Ánh xạ Listing Title, Listing URL, Shop Name, Price, Reviews, Rating, Monthly Sales, Trend Rank.',
    sampleColumns: 'Title, Listing URL, Shop Name, Price, Reviews, Rating, Monthly Sales, Revenue, Trend Rank',
  },
  {
    id: 'crh_standard',
    name: 'Chuẩn Commerce Research Hub (CRH)',
    description: 'Định dạng đầy đủ với toàn bộ chuỗi R14/R7/R3/R1 và TR14/TR7/TR3/TR1.',
    sampleColumns: 'title, brand, niche, salePrice, originalPrice, url, category, market, currency, salesRank, trendingRank, r1, r3, r7, r14, tr1, tr3, tr7, tr14',
  },
];

export interface PluggableProviderMeta {
  id: string;
  name: string;
  category: 'discovery' | 'ads' | 'rank_sales' | 'store_sync' | 'ai_llm';
  categoryLabel: string;
  envKeys: string[];
  /** 'alternative' = pick 1 of envKeys (e.g. Serper OR Tavily); 'pair' = fill all envKeys together */
  keyMode?: 'alternative' | 'pair';
  keyLabels?: Record<string, string>;
  setupHint?: string;
  testable?: boolean;
  description: string;
  capabilities: string[];
  docsUrl: string;
}

export const PLUGGABLE_PROVIDERS: PluggableProviderMeta[] = [
  {
    id: 'serper_search',
    name: 'Tìm Store tự động trên Google (Serper / Tavily)',
    category: 'discovery',
    categoryLabel: 'Tìm Store tự động theo Ngách',
    envKeys: ['SERPER_API_KEY', 'TAVILY_API_KEY'],
    keyMode: 'alternative',
    keyLabels: {
      SERPER_API_KEY: 'Serper API Key (khuyên dùng — miễn phí 2,500 lượt)',
      TAVILY_API_KEY: 'Tavily API Key (tùy chọn thay thế)',
    },
    setupHint: 'Đăng ký miễn phí tại serper.dev (1 phút), copy API Key và dán thẳng vào ô bên dưới — không cần đụng file .env.',
    testable: true,
    description: 'Tự động tìm 20–50 store D2C / Shopify đối thủ trên Google từ bất kỳ từ khóa ngách nào trong 3 giây.',
    capabilities: ['Tìm store mọi ngách không giới hạn', 'Lọc theo quốc gia US/GB/DE/VN', 'Tự đưa vào hàng đợi crawl'],
    docsUrl: 'https://serper.dev/',
  },
  {
    id: 'meta_ad_library',
    name: 'Meta Ad Library API (Facebook / Instagram Ads)',
    category: 'ads',
    categoryLabel: 'Quét Ads & Landing Page',
    envKeys: ['META_AD_LIBRARY_ACCESS_TOKEN'],
    keyMode: 'alternative',
    keyLabels: {
      META_AD_LIBRARY_ACCESS_TOKEN: 'Meta Graph Access Token',
    },
    setupHint: 'Tùy chọn nâng cao: nếu chưa dán token, hệ thống vẫn tự quét Meta Ad Library công khai bằng trình duyệt nội bộ.',
    testable: true,
    description: 'Quét quảng cáo Facebook/Instagram nhanh và ổn định hơn theo từ khóa ngách (chế độ công khai vẫn tự chạy nếu chưa có token).',
    capabilities: ['Bóc tách Landing URL đối thủ', 'Ngày bắt đầu chạy (Active Days)', 'Hook & Copy quảng cáo'],
    docsUrl: 'https://www.facebook.com/ads/library/api/',
  },
  {
    id: 'ai_assistant',
    name: 'AI Phân tích Ads & Lập kế hoạch Test (Gemini / OpenAI)',
    category: 'ai_llm',
    categoryLabel: 'Trợ lý AI Phân tích Creative',
    envKeys: ['GEMINI_API_KEY', 'OPENAI_API_KEY'],
    keyMode: 'alternative',
    keyLabels: {
      GEMINI_API_KEY: 'Google Gemini API Key (có gói miễn phí)',
      OPENAI_API_KEY: 'OpenAI API Key (GPT-4o mini)',
    },
    setupHint: 'Dán key Gemini (aistudio.google.com) hoặc OpenAI để AI mổ xẻ hook quảng cáo đối thủ và gợi ý 3 góc creative đánh lại.',
    testable: true,
    description: 'Nâng cấp phân tích góc quảng cáo (Ad Teardown) và viết kịch bản test Ads tự động bằng LLM. Không dán key vẫn chạy bộ quy tắc nội bộ.',
    capabilities: ['Mổ xẻ Hook & Emotional Trigger', 'Gợi ý 3 góc Creative đánh lại', 'Viết kế hoạch test Ads tự động'],
    docsUrl: 'https://aistudio.google.com/app/apikey',
  },
  {
    id: 'tiktok_commercial',
    name: 'TikTok Commercial Content API',
    category: 'ads',
    categoryLabel: 'Quét Ads & Xu hướng TikTok',
    envKeys: ['TIKTOK_APP_ID', 'TIKTOK_SECRET'],
    keyMode: 'pair',
    keyLabels: {
      TIKTOK_APP_ID: 'TikTok App ID',
      TIKTOK_SECRET: 'TikTok Client Secret',
    },
    setupHint: 'Dành cho team đã được TikTok duyệt quyền Commercial Content API. Nếu chưa có, dùng link mở nhanh TikTok Top Ads trong Radar.',
    testable: false,
    description: 'Cổng cắm sẵn cho API nội dung thương mại TikTok để kéo dữ liệu quảng cáo & creative theo thị trường được phê duyệt.',
    capabilities: ['Quảng cáo thương mại TikTok', 'Metadata nhà quảng cáo', 'Fallback TikTok Creative Center'],
    docsUrl: 'https://developers.tiktok.com/products/commercial-content-api',
  },
  {
    id: 'etsy_open_api',
    name: 'Etsy Open API v3 (Săn Trend Quà tặng & POD sớm)',
    category: 'discovery',
    categoryLabel: 'Săn Sản phẩm Trend Etsy & POD',
    envKeys: ['ETSY_API_KEY'],
    keyMode: 'alternative',
    keyLabels: {
      ETSY_API_KEY: 'Etsy API Keystring (hoặc keystring:shared_secret)',
    },
    setupHint: 'Tùy chọn: tạo app miễn phí tại etsy.com/developers. Khi chưa gắn key, hệ thống vẫn tự quét listing Etsy đang nổi qua Google/Serper Index.',
    testable: true,
    description: 'Lấy trực tiếp listing Etsy đang lên xu hướng kèm lượt yêu thích (favorers), lượt xem, giá bán và ngày lên kệ mới nhất.',
    capabilities: ['Săn mẫu POD / Gift nổ sớm trên Etsy', 'Đếm lượt thả tim (Favorers) & Views', 'Tự fallback qua Serper nếu chưa gắn key'],
    docsUrl: 'https://developers.etsy.com/documentation/',
  },
  {
    id: 'serpapi_trends',
    name: 'SerpApi — Google Trends Breakout & Amazon Movers',
    category: 'discovery',
    categoryLabel: 'Từ khóa Bứt tốc & Đa sàn',
    envKeys: ['SERPAPI_API_KEY'],
    keyMode: 'alternative',
    keyLabels: {
      SERPAPI_API_KEY: 'SerpApi Key (miễn phí 100 lượt/tháng)',
    },
    setupHint: 'Tùy chọn: đăng ký tại serpapi.com để kéo tỷ lệ tăng trưởng % thật của Google Trends (Breakout / +500%). Chưa gắn key vẫn tự chạy Google Autocomplete.',
    testable: true,
    description: 'Tự động lấy danh sách từ khóa ngách con đang bứt tốc (Rising / Breakout Queries) từ Google Trends và dữ liệu sản phẩm Amazon.',
    capabilities: ['Từ khóa Breakout (+% tăng trưởng thật)', 'Chuỗi điểm Google Trends 0–100', 'Tự fallback Google Suggest khi chưa có key'],
    docsUrl: 'https://serpapi.com/google-trends-api',
  },
  {
    id: 'apify_social_commerce',
    name: 'Apify — TikTok Shop, Creative Center & Meta Ads Batch',
    category: 'ads',
    categoryLabel: 'Quét Viral TikTok & Cụm Ads lớn',
    envKeys: ['APIFY_API_TOKEN'],
    keyMode: 'alternative',
    keyLabels: {
      APIFY_API_TOKEN: 'Apify API Token (gói free $5/tháng)',
    },
    setupHint: 'Tùy chọn nâng cao: gắn token từ console.apify.com để quét sâu TikTok Viral/Shop và lô lớn Meta Ads không lo giới hạn trình duyệt local.',
    testable: true,
    description: 'Mở rộng khả năng thu thập sản phẩm đang viral trên TikTok và gom cụm tốc độ nhân bản quảng cáo ở quy mô lớn.',
    capabilities: ['Săn video & sản phẩm viral TikTok', 'Quét lô lớn Meta Ad Library', 'Tự fallback Serper + Playwright khi chưa có key'],
    docsUrl: 'https://console.apify.com/settings/integrations',
  },
  {
    id: 'shophunter_kalodata',
    name: 'ShopHunter / Kalodata / FastMoss / Keepa',
    category: 'rank_sales',
    categoryLabel: 'Rank (R/TR) & Doanh số đa sàn',
    envKeys: ['CRH_SPY_API_KEY'],
    keyMode: 'alternative',
    keyLabels: {
      CRH_SPY_API_KEY: 'Spy Tool API Key (tùy chọn)',
    },
    setupHint: 'Không cần API key vẫn dùng ngay được: xuất file CSV từ các tool này rồi tải lên ở mục "5. Nhập / Xuất Excel".',
    testable: false,
    description: 'Hỗ trợ nhập trực tiếp file CSV/JSON từ các tool này (tự nhận diện cột R14/R7/R3/R1, TR, doanh số) và mở sẵn cổng API khi team mua gói API.',
    capabilities: ['Auto-map cột CSV 7 tool phổ biến', 'Nhập chuỗi lịch sử R14..R1 & TR14..TR1', 'Doanh số & đơn hàng ước tính'],
    docsUrl: 'https://www.shophunter.io/',
  },
];

function pickValue(lowerMap: Map<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    const val = lowerMap.get(alias.toLowerCase());
    if (val !== undefined && val !== null && String(val).trim() !== '') return val;
  }
  return undefined;
}

function cleanNumber(val: unknown): number | undefined {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'number') return Number.isFinite(val) ? val : undefined;
  let cleaned = String(val)
    .replace(/[$€£₫¥#%]/g, '')
    .replace(/\b(USD|EUR|GBP|VND|AUD|CAD|JPY|SGD|đ)\b/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!cleaned) return undefined;
  // Distinguish European decimal comma ("24,99") vs thousands separator ("1,250" / "1,250.50")
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * Normalizes a CSV/JSON row from any supported external research tool into CRH's canonical product import row.
 */
export function normalizeExternalProductRow(
  rawRow: Record<string, unknown>,
  options: { preset?: ToolImportPresetId; defaultNiche?: string; defaultMarket?: string; defaultCurrency?: string } = {}
): Record<string, unknown> {
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rawRow)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }

  const title = pickValue(lowerMap, [
    'title', 'product title', 'product name', 'listing title', 'product', 'name', 'tên sản phẩm', 'item title', 'ad title',
  ]);
  const url = pickValue(lowerMap, [
    'url', 'product url', 'product link', 'listing url', 'etsy url', 'landing page', 'landing url', 'link', 'shop url', 'đường dẫn nguồn', 'source url',
  ]);
  const salePrice = cleanNumber(
    pickValue(lowerMap, ['saleprice', 'sale_price', 'price', 'selling price', 'giá bán', 'giá bán quan sát', 'current price'])
  );
  const originalPrice = cleanNumber(
    pickValue(lowerMap, ['originalprice', 'original_price', 'compare at price', 'compare_at_price', 'list price', 'giá gốc', 'giá gốc niêm yết'])
  );
  const brand = pickValue(lowerMap, ['brand', 'vendor', 'thương hiệu', 'manufacturer']);
  const storeName = pickValue(lowerMap, ['storename', 'store_name', 'store', 'shop name', 'shop', 'advertiser', 'seller']);
  const category = pickValue(lowerMap, ['category', 'product type', 'product_type', 'danh mục', 'subcategory']);
  const niche = pickValue(lowerMap, ['niche', 'ngách', 'ngách (niche)', 'topic', 'segment']) ?? options.defaultNiche;
  const market = pickValue(lowerMap, ['market', 'country', 'thị trường', 'quốc gia']) ?? options.defaultMarket;
  const currency = pickValue(lowerMap, ['currency', 'tiền tệ']) ?? options.defaultCurrency;

  const salesRank = cleanNumber(
    pickValue(lowerMap, ['salesrank', 'sales_rank', 'sales rank', 'best seller rank', 'bestseller rank', 'bsr', 'rank', 'r0', 'r', 'rank bán (r)'])
  );
  const trendingRank = cleanNumber(
    pickValue(lowerMap, ['trendingrank', 'trending_rank', 'trending rank', 'trend rank', 'trend score rank', 'tr0', 'tr', 'trending rank (tr)'])
  );
  const r1 = cleanNumber(pickValue(lowerMap, ['r1', 'bsr 1d', 'rank 1d', 'rank yesterday']));
  const r3 = cleanNumber(pickValue(lowerMap, ['r3', 'bsr 3d', 'rank 3d']));
  const r7 = cleanNumber(pickValue(lowerMap, ['r7', 'bsr 7d', 'rank 7d']));
  const r14 = cleanNumber(pickValue(lowerMap, ['r14', 'bsr 14d', 'rank 14d']));

  const tr1 = cleanNumber(pickValue(lowerMap, ['tr1', 'trend 1d', 'trending 1d']));
  const tr3 = cleanNumber(pickValue(lowerMap, ['tr3', 'trend 3d', 'trending 3d']));
  const tr7 = cleanNumber(pickValue(lowerMap, ['tr7', 'trend 7d', 'trending 7d']));
  const tr14 = cleanNumber(pickValue(lowerMap, ['tr14', 'trend 14d', 'trending 14d']));

  const estimatedMonthlySales = cleanNumber(
    pickValue(lowerMap, ['estimatedmonthlysales', 'monthly sales', '30d sales', 'units sold', 'sales 30d', 'số lượng bán'])
  );
  const estimatedMonthlyRevenue = cleanNumber(
    pickValue(lowerMap, ['estimatedmonthlyrevenue', 'monthly revenue', '30d revenue', 'revenue', 'revenue 30d', 'doanh số'])
  );
  const imageUrl = pickValue(lowerMap, ['imageurl', 'image_url', 'image', 'thumbnail', 'ảnh']);
  const reviewCount = cleanNumber(pickValue(lowerMap, ['reviewcount', 'reviews', 'review count', 'số lượng review']));
  const reviewRating = cleanNumber(pickValue(lowerMap, ['reviewrating', 'rating', 'stars', 'điểm đánh giá']));

  // Build a clean normalized object without leaking unparseable raw numeric strings
  const cleanedBase: Record<string, unknown> = { ...rawRow };
  for (const numericKey of [
    'salePrice', 'originalPrice', 'salesRank', 'trendingRank',
    'r1', 'r3', 'r7', 'r14', 'tr1', 'tr3', 'tr7', 'tr14',
    'estimatedMonthlySales', 'estimatedMonthlyRevenue', 'reviewCount', 'reviewRating',
  ]) {
    delete cleanedBase[numericKey];
  }

  return {
    ...cleanedBase,
    ...(title !== undefined ? { title: String(title).trim() } : {}),
    ...(url !== undefined ? { url: String(url).trim() } : {}),
    ...(salePrice !== undefined ? { salePrice } : {}),
    ...(originalPrice !== undefined ? { originalPrice } : {}),
    ...(brand !== undefined ? { brand: String(brand).trim() } : {}),
    ...(storeName !== undefined ? { storeName: String(storeName).trim() } : {}),
    ...(category !== undefined ? { category: String(category).trim() } : {}),
    ...(niche !== undefined && String(niche).trim() ? { niche: String(niche).trim() } : {}),
    ...(market !== undefined ? { market: String(market).trim().toUpperCase() } : {}),
    ...(currency !== undefined ? { currency: String(currency).trim().toUpperCase() } : {}),
    ...(salesRank !== undefined ? { salesRank } : {}),
    ...(trendingRank !== undefined ? { trendingRank } : {}),
    ...(r1 !== undefined ? { r1 } : {}),
    ...(r3 !== undefined ? { r3 } : {}),
    ...(r7 !== undefined ? { r7 } : {}),
    ...(r14 !== undefined ? { r14 } : {}),
    ...(tr1 !== undefined ? { tr1 } : {}),
    ...(tr3 !== undefined ? { tr3 } : {}),
    ...(tr7 !== undefined ? { tr7 } : {}),
    ...(tr14 !== undefined ? { tr14 } : {}),
    ...(estimatedMonthlySales !== undefined ? { estimatedMonthlySales } : {}),
    ...(estimatedMonthlyRevenue !== undefined ? { estimatedMonthlyRevenue } : {}),
    ...(imageUrl !== undefined ? { imageUrl: String(imageUrl).trim() } : {}),
    ...(reviewCount !== undefined ? { reviewCount } : {}),
    ...(reviewRating !== undefined ? { reviewRating } : {}),
  };
}
