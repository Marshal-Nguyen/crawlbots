import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { AdPlatform, type Ad, type Product } from '@crh/shared';
import { calculateThreeScenarios, classifyProductGroup } from '@crh/analysis';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { resolveWorkspaceIntegrationKey } from '../../../../lib/integration-keys';

export interface AdTeardownOutput {
  hookText: string;
  problemStated: string;
  benefitClaimed: string;
  proofMechanism: string;
  offerPresented: string;
  assumedAudience: string;
  aiAnalysis: {
    angle: string;
    hookScore: number;
    emotionalTrigger: string;
    targetPersona: string;
    strengths: string[];
    weaknesses: string[];
    counterAngles: string[];
    analyzedAt: string;
    provider: string;
  };
}

export interface CampaignBriefOutput {
  campaignName: string;
  recommendedPlatform: 'meta' | 'tiktok' | 'google';
  hypothesis: string;
  audienceTargeting: string;
  creativeAngles: string[];
  dailyBudget: number;
  maxBudget: number;
  targetCPA: number;
  stopLossCPA: number;
  targetROAS: number;
  currency: string;
  testingStructure: string;
  killRules: string[];
  scaleRules: string[];
  metricsSource: 'unit_economics' | 'price_estimate';
  metricsWarning?: string;
  provider: string;
}

function zeroDecimalCurrency(cur: string) {
  return ['VND', 'JPY', 'KRW', 'IDR'].includes(cur.toUpperCase());
}

function roundForCurrency(amount: number, cur: string) {
  return zeroDecimalCurrency(cur) ? Math.round(amount / 1000) * 1000 : Math.round(amount * 100) / 100;
}

function heuristicAdTeardown(input: {
  advertiserName?: string;
  headline?: string;
  adCopy?: string;
  hookText?: string;
  cta?: string;
  platform?: string;
  productTitle?: string;
}): AdTeardownOutput {
  const fullText = [input.hookText, input.headline, input.adCopy].filter(Boolean).join('\n').trim();
  const lines = fullText
    .split(/(?:\n+|(?<=[.!?])\s+)/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6);
  const hook = (input.hookText || lines[0] || input.headline || `Ưu đãi từ ${input.advertiserName || 'đối thủ'}`).slice(0, 160);
  const lower = fullText.toLowerCase();

  // Detect angle & triggers
  const hasDiscount = /giảm|sale|off|%|ưu đãi|miễn phí|freeship|combo|mua\s*\d|voucher|deal/i.test(lower);
  const hasUrgency = /hôm nay|chỉ còn|giới hạn|nhanh tay|số lượng có hạn|flash|today|limited/i.test(lower);
  const hasProof = /review|đánh giá|khách hàng|triệu|nghìn|đã bán|kiểm nghiệm|chứng nhận|bảo hành|đổi trả|cam kết|lab|fda|cotton|airycool|cafe/i.test(lower);
  const hasPain = /nóng|bí|nhăn|xù|đau|mỏi|khó chịu|mồ hôi|chật|lộ|già|kém|tốn|phiền|problem|pain|tired|stop/i.test(lower);
  const hasQuestion = /\?|bạn có|tại sao|đừng|bí quyết|sự thật|why|stop|don't/i.test(hook.toLowerCase());

  let angle = 'Lợi ích sản phẩm trực diện (Direct Benefit)';
  let emotionalTrigger = 'Thực dụng & Giá trị xứng tiền';
  if (hasDiscount && hasUrgency) {
    angle = 'Khuyến mãi khan hiếm (Promo + Urgency)';
    emotionalTrigger = 'FOMO — sợ bỏ lỡ giá tốt';
  } else if (hasPain) {
    angle = 'Đánh trúng nỗi đau sử dụng (Problem → Solution)';
    emotionalTrigger = 'Giải tỏa sự khó chịu hằng ngày';
  } else if (hasProof) {
    angle = 'Chứng thực chất liệu / Social Proof';
    emotionalTrigger = 'Niềm tin & An tâm khi mua online';
  }

  let score = 55;
  if (hook.length >= 18 && hook.length <= 110) score += 10;
  if (hasQuestion) score += 10;
  if (hasPain) score += 10;
  if (hasProof) score += 8;
  if (hasDiscount) score += 7;
  score = Math.min(96, Math.max(35, score));

  const problemMatch = lines.find((l) => /nóng|bí|nhăn|xù|đau|mỏi|mồ hôi|khó|đừng|stop|tired/i.test(l));
  const benefitMatch = lines.find((l) => /mát|thoáng|nhẹ|co giãn|chống|bền|tôn dáng|tiết kiệm|mềm|êm|nhanh|dễ/i.test(l));
  const offerMatch = lines.find((l) => /giảm|sale|%|combo|freeship|miễn phí|đổi trả|bảo hành|voucher|off/i.test(l));
  const proofMatch = lines.find((l) => /khách|đã bán|review|đánh giá|chất liệu|công nghệ|bảo hành|đổi trả|kiểm nghiệm/i.test(l));

  const targetPersona = /nam|men|anh em|quý ông/i.test(lower)
    ? 'Nam giới 24–42 tuổi, ưu tiên tính tiện dụng, thoải mái và mua nhanh.'
    : /nữ|chị em|váy|đầm|women|lady/i.test(lower)
      ? 'Nữ giới 22–38 tuổi, quan tâm phom dáng, chất liệu và ảnh/video mặc thực tế.'
      : /trẻ em|bé|kid/i.test(lower)
        ? 'Phụ huynh 26–40 tuổi tìm sản phẩm an toàn, thấm hút tốt cho bé.'
        : 'Khách hàng phổ thông 22–45 tuổi mua sắm online qua điện thoại, nhạy cảm về giá trị & trải nghiệm thật.';

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  if (hasPain) strengths.push('Chạm đúng nỗi đau thực tế ngay phần mở đầu giúp tăng tỷ lệ dừng lướt (thumbstop rate).');
  if (hasProof) strengths.push('Có yếu tố bằng chứng (chất liệu/review/bảo hành) làm giảm rào cản tin tưởng.');
  if (hasDiscount) strengths.push('Offer khuyến mãi rõ ràng, dễ kích thích click sang trang đích.');
  if (!strengths.length) strengths.push('Thông điệp ngắn gọn, dễ đọc nhanh trên màn hình di động.');

  if (!hasProof) weaknesses.push('Thiếu bằng chứng trực quan (test cận cảnh, feedback thật, cam kết đổi trả) → dễ bị xem là quảng cáo chung chung.');
  if (!hasPain) weaknesses.push('Chưa xoáy mạnh vào vấn đề khách đang gặp trước khi giới thiệu sản phẩm.');
  if (!hasDiscount) weaknesses.push('Chưa có lý do mạnh để khách mua ngay lập tức (combo / quà tặng / freeship).');
  if (hook.length > 120) weaknesses.push('Hook 3 giây đầu hơi dài, dễ bị cắt chữ trước nút "Xem thêm".');

  const brandOrProd = input.productTitle || input.advertiserName || 'sản phẩm cùng phân khúc';
  const counterAngles = [
    `Góc So sánh trực diện (Side-by-Side Test): quay cận cảnh 3 giây đầu kiểm chứng chất liệu / độ bền của ${brandOrProd} so với hàng phổ thông.`,
    `Góc UGC Review thực tế: người dùng thật chia sẻ lý do chuyển từ thương hiệu quen thuộc sang ${brandOrProd} sau 7 ngày trải nghiệm.`,
    `Góc Combo giá trị + Đổi trả 0 rủi ro: tạo gói mua 2–3 sản phẩm tối ưu AOV kết hợp cam kết kiểm hàng/đổi size tận nhà.`,
  ];

  return {
    hookText: hook,
    problemStated: problemMatch || 'Trải nghiệm sản phẩm thông thường chưa thoải mái / thiếu độ bền hoặc kém tôn dáng.',
    benefitClaimed: benefitMatch || 'Cải thiện rõ rệt cảm giác sử dụng, thẩm mỹ và tính ứng dụng hằng ngày.',
    proofMechanism: proofMatch || 'Chưa nêu cơ chế kiểm chứng cụ thể — nên kiểm tra landing page và đánh giá khách mua.',
    offerPresented: offerMatch || (input.cta ? `CTA trực tiếp: ${input.cta}` : 'Bán giá niêm yết / chưa nhấn mạnh ưu đãi đặc biệt.'),
    assumedAudience: targetPersona,
    aiAnalysis: {
      angle,
      hookScore: score,
      emotionalTrigger,
      targetPersona,
      strengths,
      weaknesses,
      counterAngles,
      analyzedAt: new Date().toISOString(),
      provider: 'heuristic',
    },
  };
}

function heuristicCampaignBrief(params: {
  product: Product;
  relatedAds: Ad[];
  costScenario?: any;
  preferredPlatform?: 'meta' | 'tiktok' | 'google';
}): CampaignBriefOutput {
  const { product, relatedAds, costScenario } = params;
  const currency = (product.currency || 'VND').toUpperCase();
  const group = classifyProductGroup(product.title, product.category);
  const price = product.salePrice && product.salePrice > 0 ? product.salePrice : zeroDecimalCurrency(currency) ? 299000 : 39;

  // Derive realistic CPA/ROAS from Unit Economics if saved, else from product price
  let targetCPA = roundForCurrency(price * 0.25, currency);
  let targetROAS = 3.2;
  let usedUnitEconomics = false;
  if (costScenario?.productCostCOGS != null || costScenario?.cogsPerUnit != null) {
    try {
      const base = calculateThreeScenarios(costScenario).base;
      if (base.targetCPA > 0) {
        targetCPA = roundForCurrency(base.targetCPA, currency);
        usedUnitEconomics = true;
      }
      if (base.targetROAS && base.targetROAS > 0) targetROAS = Math.round(base.targetROAS * 100) / 100;
    } catch {
      // keep price-based baseline
    }
  }
  const stopLossCPA = roundForCurrency(targetCPA * 1.35, currency);
  // 3-day structured test budget ≈ 8x targetCPA (at least 3x targetCPA/day)
  const dailyBudget = Math.max(roundForCurrency(targetCPA * 2.5, currency), zeroDecimalCurrency(currency) ? 300000 : 30);
  const maxBudget = roundForCurrency(dailyBudget * 4, currency);

  const isVisualFashion = ['Áo polo', 'Áo thun & hoodie', 'Áo sơ mi', 'Áo khoác', 'Quần', 'Váy & đầm', 'Giày dép', 'Túi & balo'].includes(group);
  const recommendedPlatform =
    params.preferredPlatform || (isVisualFashion ? AdPlatform.TIKTOK : AdPlatform.META);

  const competitorRef = relatedAds[0];
  const discountPct =
    product.originalPrice && product.salePrice && product.originalPrice > product.salePrice
      ? Math.round((1 - product.salePrice / product.originalPrice) * 100)
      : 0;

  const variantHint =
    (product.variants?.length || 0) >= 4
      ? `có sẵn ${product.variants.length} lựa chọn màu/size dễ ghép combo tăng AOV`
      : 'dễ truyền thông 1 lợi ích chủ lực rõ ràng';

  const creativeAngles = [
    `Hook 1 (Nỗi đau → Giải pháp): "Đừng mua ${group.toLowerCase()} nếu chưa thử chất liệu của ${product.title.slice(0, 55)}..." — mở đầu 3s bằng test cận cảnh thực tế.`,
    `Hook 2 (UGC Mặc thật / Dùng thật): Video 15–25s quay ánh sáng tự nhiên chứng minh phom dáng + độ thoải mái, kết thúc bằng offer ${discountPct > 0 ? `giảm ${discountPct}%` : 'combo 2 sản phẩm freeship'}.`,
    competitorRef?.hookText
      ? `Hook 3 (Đánh đối trọng đối thủ ${competitorRef.advertiserName}): Phản biện trực diện góc "${competitorRef.hookText.slice(0, 70)}" bằng cam kết đổi trả & kiểm hàng thật.`
      : `Hook 3 (Social Proof + Combo): Tổng hợp 3 lý do khách mua lại lần 2 cho nhóm ${group}, đẩy mạnh gói mua kèm để nâng AOV.`,
  ];

  const audienceTargeting =
    product.market === 'VN'
      ? `Việt Nam · 22–42 tuổi · Broad + Lookalike người từng tương tác/thêm giỏ nhóm ${group} (ưu tiên tối ưu Conversion Purchase, loại trừ khách đã mua 30 ngày).`
      : `${product.market || 'US'} · 24–45 tuổi · Broad Targeting + Interest stack theo ngành ${group}, chạy Advantage+/Smart+ với 3 creative khác góc tiếp cận.`;

  const hypothesis = competitorRef
    ? `Khai thác góc đối trọng so với đối thủ ${competitorRef.advertiserName} bằng video UGC cận cảnh + combo cho "${product.title}" (${variantHint}) sẽ giữ CPA ≤ ${targetCPA.toLocaleString('en-US')} ${currency} và ROAS ≥ ${targetROAS}x trong 4 ngày test.`
    : `Thử nghiệm 3 creative (Pain-Point, UGC thực tế, Combo Offer) cho "${product.title}" (${variantHint}) nhằm xác minh CPA ≤ ${targetCPA.toLocaleString('en-US')} ${currency} và ROAS ≥ ${targetROAS}x trước khi scale.`;

  return {
    campaignName: `[TEST] ${group} · ${product.title.slice(0, 42)}`,
    recommendedPlatform,
    hypothesis,
    audienceTargeting,
    creativeAngles,
    dailyBudget,
    maxBudget,
    targetCPA,
    stopLossCPA,
    targetROAS,
    currency,
    testingStructure: `1 Campaign CBO/ABO · 1 Broad Adset · 3 Creative Angles (mỗi góc 1 video/ảnh chủ lực), ngân sách ${dailyBudget.toLocaleString('en-US')} ${currency}/ngày trong 4 ngày.`,
    killRules: [
      `Tắt ad sau khi tiêu ≥ ${stopLossCPA.toLocaleString('en-US')} ${currency} mà chưa có đơn hàng hoặc CPA vượt ${stopLossCPA.toLocaleString('en-US')} ${currency}.`,
      `Tắt creative nếu CTR (Link) < 1.0% sau 1.500 lượt hiển thị — thay Hook 3 giây đầu.`,
    ],
    scaleRules: [
      `Scale +20–30% ngân sách mỗi 48h khi CPA ≤ ${targetCPA.toLocaleString('en-US')} ${currency} và ROAS ≥ ${targetROAS}x ổn định ít nhất 3 đơn/ngày.`,
      `Nhân bản creative thắng sang nhóm Lookalike + Retargeting kèm ưu đãi combo để nâng AOV.`,
    ],
    metricsSource: usedUnitEconomics ? 'unit_economics' : 'price_estimate',
    metricsWarning: usedUnitEconomics
      ? undefined
      : 'Sản phẩm chưa có Bảng giá vốn (COGS) — CPA mục tiêu (tạm tính 25% giá bán), ngưỡng cắt lỗ và ROAS chỉ là ước lượng nháp. Hãy nhập COGS thật ở mục Tính lợi nhuận trước khi chạy tiền.',
    provider: 'heuristic',
  };
}

function parseJsonLoose<T>(raw: string): T | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function resolveAgyBinary(): string | null {
  const candidates = [
    process.env.CRH_GEMINI_CLI_BIN,
    join(homedir(), '.local/bin/agy'),
    '/usr/local/bin/agy',
    '/opt/homebrew/bin/agy',
  ].filter((p): p is string => !!p);
  for (const bin of candidates) {
    if (existsSync(bin)) return bin;
  }
  return null;
}

async function tryLocalGeminiSubscriptionJson<T>(
  systemPrompt: string,
  userPrompt: string
): Promise<{ data: T; provider: string } | null> {
  if (process.env.CRH_DISABLE_GEMINI_SUBSCRIPTION === 'true') return null;
  const agyBin = resolveAgyBinary();
  if (!agyBin) return null;
  const model = process.env.CRH_GEMINI_MODEL || 'gemini-3.8-flash-low';
  const combinedPrompt = `${systemPrompt}\n\nQUAN TRỌNG: Chỉ trả về ĐÚNG 1 JSON object hợp lệ, không dùng markdown fence (\`\`\`), không thêm giải thích bên ngoài JSON.\n\nDữ liệu đầu vào:\n${userPrompt}`;

  return new Promise((resolve) => {
    const child = execFile(
      agyBin,
      [
        '--disable-slash-commands',
        '--output-format',
        'json',
        '--model',
        model,
        `--print=${combinedPrompt}`,
      ],
      {
        timeout: 25000,
        maxBuffer: 4 * 1024 * 1024,
        env: {
          ...process.env,
          PATH: `${join(homedir(), '.local/bin')}:/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`,
        },
      },
      (err, stdout) => {
        if (err || !stdout) {
          resolve(null);
          return;
        }
        try {
          const envelope = JSON.parse(stdout.trim());
          const responseText = typeof envelope?.response === 'string' ? envelope.response : stdout;
          const parsed = parseJsonLoose<T>(responseText);
          if (parsed) {
            resolve({ data: parsed, provider: `gemini-subscription (${model})` });
            return;
          }
        } catch {
          const parsed = parseJsonLoose<T>(stdout);
          if (parsed) {
            resolve({ data: parsed, provider: `gemini-subscription (${model})` });
            return;
          }
        }
        resolve(null);
      }
    );
    child.on('error', () => resolve(null));
  });
}

function coerceText(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const clean = value.trim();
    return clean || fallback;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((item) => coerceText(item, ''))
      .filter(Boolean);
    return parts.length ? parts.join(' · ') : fallback;
  }
  if (value && typeof value === 'object') {
    const parts = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => {
        const text = coerceText(v, '');
        return text ? `${k}: ${text}` : '';
      })
      .filter(Boolean);
    return parts.length ? parts.join(' | ') : fallback;
  }
  return fallback;
}

function coerceStringList(value: unknown, fallback: string[], limit?: number): string[] {
  const rawList = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value as Record<string, unknown>)
      : null;
  if (!rawList) return fallback;
  const items = rawList
    .map((item) => coerceText(item, ''))
    .filter(Boolean);
  if (!items.length) return fallback;
  return typeof limit === 'number' ? items.slice(0, limit) : items;
}

function coerceScore(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

const AD_TEARDOWN_GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    hookText: { type: 'STRING' },
    problemStated: { type: 'STRING' },
    benefitClaimed: { type: 'STRING' },
    proofMechanism: { type: 'STRING' },
    offerPresented: { type: 'STRING' },
    assumedAudience: { type: 'STRING' },
    aiAnalysis: {
      type: 'OBJECT',
      properties: {
        angle: { type: 'STRING' },
        hookScore: { type: 'INTEGER' },
        emotionalTrigger: { type: 'STRING' },
        targetPersona: { type: 'STRING' },
        strengths: { type: 'ARRAY', items: { type: 'STRING' } },
        weaknesses: { type: 'ARRAY', items: { type: 'STRING' } },
        counterAngles: { type: 'ARRAY', items: { type: 'STRING' } },
      },
      required: ['angle', 'hookScore', 'emotionalTrigger', 'targetPersona', 'strengths', 'weaknesses', 'counterAngles'],
    },
  },
  required: ['hookText', 'problemStated', 'benefitClaimed', 'proofMechanism', 'offerPresented', 'assumedAudience', 'aiAnalysis'],
};

const CAMPAIGN_BRIEF_GEMINI_SCHEMA = {
  type: 'OBJECT',
  properties: {
    campaignName: { type: 'STRING' },
    hypothesis: { type: 'STRING' },
    audienceTargeting: { type: 'STRING' },
    creativeAngles: { type: 'ARRAY', items: { type: 'STRING' } },
    testingStructure: { type: 'STRING' },
    killRules: { type: 'ARRAY', items: { type: 'STRING' } },
    scaleRules: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['campaignName', 'hypothesis', 'audienceTargeting', 'creativeAngles', 'testingStructure', 'killRules', 'scaleRules'],
};

async function tryExternalLlmJson<T>(
  systemPrompt: string,
  userPrompt: string,
  workspaceId?: string,
  responseSchema?: Record<string, unknown>
): Promise<{ data: T; provider: string } | null> {
  // 1. Prefer explicitly configured workspace/server Gemini API Key (fast REST API, works in prod & local)
  const geminiKey = await resolveWorkspaceIntegrationKey(workspaceId, 'GEMINI_API_KEY');
  if (geminiKey) {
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
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            signal: controller.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.4,
                ...(responseSchema ? { responseSchema } : {}),
              },
            }),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof text === 'string' && text.trim()) {
            const parsed = parseJsonLoose<T>(text);
            if (parsed) return { data: parsed, provider: model };
          }
        }
      } catch {
        // Try next candidate model
      } finally {
        clearTimeout(timer);
      }
    }
  }

  // 2. OpenAI API Key (if configured)
  const openaiKey = await resolveWorkspaceIntegrationKey(workspaceId, 'OPENAI_API_KEY');
  if (openaiKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          temperature: 0.4,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (res.ok) {
        const json = await res.json();
        const text = json?.choices?.[0]?.message?.content;
        if (typeof text === 'string' && text.trim()) {
          const parsed = parseJsonLoose<T>(text);
          if (parsed) return { data: parsed, provider: 'openai-gpt-4o-mini' };
        }
      }
    } catch {
      // Fallback cleanly
    } finally {
      clearTimeout(timer);
    }
  }

  // 3. Fallback to local Gemini subscription via Antigravity CLI (`agy`) when no API key succeeded
  const sub = await tryLocalGeminiSubscriptionJson<T>(systemPrompt, userPrompt);
  if (sub) return sub;

  return null;
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const mode = body.mode === 'campaign_brief' ? 'campaign_brief' : 'ad_teardown';
    const workspaceId = String(body.workspaceId || '').trim();

    if (mode === 'ad_teardown') {
      const existingAd = body.adId && workspaceId ? await dbRepository.getAdById(String(body.adId), workspaceId) : null;
      const product =
        (existingAd?.productId || body.productId) && workspaceId
          ? await dbRepository.getProductById(String(existingAd?.productId || body.productId), workspaceId)
          : null;

      const sourceInput = {
        advertiserName: body.advertiserName || existingAd?.advertiserName || '',
        headline: body.headline || existingAd?.headline || '',
        adCopy: body.adCopy || existingAd?.adCopy || '',
        hookText: body.hookText || existingAd?.hookText || '',
        cta: body.cta || existingAd?.cta || '',
        platform: body.platform || existingAd?.platform || 'meta',
        productTitle: product?.title || body.productTitle || '',
      };

      const baseline = heuristicAdTeardown(sourceInput);
      const llm = await tryExternalLlmJson<Record<string, unknown>>(
        'Bạn là chuyên gia Performance Marketing & Creative Strategist D2C. Trả về đúng 1 JSON object tiếng Việt với các trường chuỗi phẳng (KHÔNG lồng object vào chuỗi): hookText (string), problemStated (string), benefitClaimed (string), proofMechanism (string), offerPresented (string), assumedAudience (string), aiAnalysis: { angle (string), hookScore (number 0-100), emotionalTrigger (string), targetPersona (string), strengths (string[]), weaknesses (string[]), counterAngles (3 string[]) }.',
        JSON.stringify(sourceInput),
        workspaceId,
        AD_TEARDOWN_GEMINI_SCHEMA
      );

      const llmAi = (llm?.data?.aiAnalysis && typeof llm.data.aiAnalysis === 'object'
        ? llm.data.aiAnalysis
        : {}) as Record<string, unknown>;

      const finalOutput: AdTeardownOutput = llm?.data
        ? {
            hookText: coerceText(llm.data.hookText, baseline.hookText),
            problemStated: coerceText(llm.data.problemStated, baseline.problemStated),
            benefitClaimed: coerceText(llm.data.benefitClaimed, baseline.benefitClaimed),
            proofMechanism: coerceText(llm.data.proofMechanism, baseline.proofMechanism),
            offerPresented: coerceText(llm.data.offerPresented, baseline.offerPresented),
            assumedAudience: coerceText(llm.data.assumedAudience, baseline.assumedAudience),
            aiAnalysis: {
              angle: coerceText(llmAi.angle, baseline.aiAnalysis.angle),
              hookScore: coerceScore(llmAi.hookScore, baseline.aiAnalysis.hookScore),
              emotionalTrigger: coerceText(llmAi.emotionalTrigger, baseline.aiAnalysis.emotionalTrigger),
              targetPersona: coerceText(llmAi.targetPersona, baseline.aiAnalysis.targetPersona),
              strengths: coerceStringList(llmAi.strengths, baseline.aiAnalysis.strengths, 5),
              weaknesses: coerceStringList(llmAi.weaknesses, baseline.aiAnalysis.weaknesses, 5),
              counterAngles: coerceStringList(llmAi.counterAngles, baseline.aiAnalysis.counterAngles, 5),
              analyzedAt: new Date().toISOString(),
              provider: llm.provider,
            },
          }
        : baseline;

      let updatedAd: Ad | null = null;
      if (existingAd && body.save !== false) {
        updatedAd = await dbRepository.updateAd(
          existingAd.id,
          {
            hookText: existingAd.hookText || finalOutput.hookText,
            problemStated: existingAd.problemStated || finalOutput.problemStated,
            benefitClaimed: existingAd.benefitClaimed || finalOutput.benefitClaimed,
            proofMechanism: existingAd.proofMechanism || finalOutput.proofMechanism,
            offerPresented: existingAd.offerPresented || finalOutput.offerPresented,
            assumedAudience: existingAd.assumedAudience || finalOutput.assumedAudience,
            aiAnalysis: finalOutput.aiAnalysis,
          },
          currentUser()?.name || 'AI Strategist'
        );
      }

      return NextResponse.json({
        success: true,
        data: {
          ...finalOutput,
          ad: updatedAd,
        },
      });
    }

    // Mode 2: Campaign Brief Generator
    const productId = String(body.productId || '').trim();
    if (!workspaceId || !productId) {
      return apiError('VALIDATION_ERROR', 'Cần workspaceId và productId để lập kế hoạch chiến dịch.', 400);
    }
    const product = await dbRepository.getProductById(productId, workspaceId);
    if (!product) return apiError('PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm trong workspace.', 404);

    const [allAds, costScenario] = await Promise.all([
      dbRepository.getAds(workspaceId),
      dbRepository.getCostScenarioForProduct(productId, workspaceId),
    ]);
    const requestedAdIds = new Set<string>(Array.isArray(body.adIds) ? body.adIds.map(String) : []);
    const relatedAds = allAds.filter(
      (a) =>
        requestedAdIds.has(a.id) ||
        a.productId === productId ||
        (product.storeId && a.storeId === product.storeId)
    );

    const baseline = heuristicCampaignBrief({
      product,
      relatedAds,
      costScenario,
      preferredPlatform: body.platform,
    });

    const llm = await tryExternalLlmJson<Record<string, unknown>>(
      'Bạn là Performance Media Buyer senior. Trả về đúng 1 JSON object tiếng Việt với tất cả giá trị là chuỗi phẳng (KHÔNG trả object lồng nhau): campaignName (string), hypothesis (string), audienceTargeting (1 chuỗi mô tả tệp khách hàng), creativeAngles (mảng ĐÚNG 3 string, mỗi string là 1 kịch bản Hook 3 giây đầu viết riêng sát với tên và công dụng sản phẩm này — tuyệt đối không viết chung chung), testingStructure (1 chuỗi mô tả cấu trúc campaign/adset/ngân sách), killRules (mảng 2 string luật cắt lỗ), scaleRules (mảng 2 string luật scale). Giữ nguyên số liệu ngân sách/CPA/ROAS đầu vào.',
      JSON.stringify({
        product: {
          title: product.title,
          category: product.category,
          brand: product.brand,
          salePrice: product.salePrice,
          originalPrice: product.originalPrice,
          currency: product.currency,
          market: product.market,
          variantsCount: product.variants?.length || 0,
        },
        targets: {
          dailyBudget: baseline.dailyBudget,
          maxBudget: baseline.maxBudget,
          targetCPA: baseline.targetCPA,
          stopLossCPA: baseline.stopLossCPA,
          targetROAS: baseline.targetROAS,
        },
        competitorAds: relatedAds.slice(0, 3).map((a) => ({
          advertiser: a.advertiserName,
          platform: a.platform,
          hook: a.hookText,
          copy: a.adCopy?.slice(0, 240),
        })),
      }),
      workspaceId,
      CAMPAIGN_BRIEF_GEMINI_SCHEMA
    );

    const finalBrief: CampaignBriefOutput = llm?.data
      ? {
          ...baseline,
          campaignName: coerceText(llm.data.campaignName, baseline.campaignName),
          hypothesis: coerceText(llm.data.hypothesis, baseline.hypothesis),
          audienceTargeting: coerceText(llm.data.audienceTargeting, baseline.audienceTargeting),
          creativeAngles: coerceStringList(llm.data.creativeAngles, baseline.creativeAngles, 5),
          testingStructure: coerceText(llm.data.testingStructure, baseline.testingStructure),
          killRules: coerceStringList(llm.data.killRules, baseline.killRules, 5),
          scaleRules: coerceStringList(llm.data.scaleRules, baseline.scaleRules, 5),
          provider: llm.provider,
        }
      : baseline;

    return NextResponse.json({ success: true, data: finalBrief });
  } catch (err) {
    return apiError('AI_ANALYSIS_ERROR', err instanceof Error ? err.message : 'Lỗi phân tích AI.', 500);
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
