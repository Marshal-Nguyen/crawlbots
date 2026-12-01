import * as cheerio from 'cheerio';

export type BotChallengeCategory =
  | 'cloudflare_challenge'
  | 'datadome'
  | 'perimeterx'
  | 'recaptcha'
  | 'login_required'
  | 'rate_limited'
  | 'forbidden'
  | 'timeout'
  | 'source_down'
  | 'parser_unsupported'
  | 'invalid_data'
  | 'policy_restriction'
  | 'none';

export interface BotChallengeResult {
  isBlocked: boolean;
  shouldRetry: boolean;
  retryAfterSeconds?: number;
  category: BotChallengeCategory;
  reason?: string;
  suggestedAction: string;
}

export function parseRetryAfterHeader(retryAfter?: string | number | null): number | undefined {
  if (retryAfter === undefined || retryAfter === null || retryAfter === '') return undefined;
  if (typeof retryAfter === 'number') {
    return retryAfter > 0 ? Math.min(retryAfter, 3600) : undefined;
  }
  const asNum = Number(retryAfter);
  if (!Number.isNaN(asNum) && asNum > 0) {
    return Math.min(Math.round(asNum), 3600);
  }
  const asDate = Date.parse(String(retryAfter));
  if (!Number.isNaN(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    return diffSec > 0 ? Math.min(diffSec, 3600) : 5;
  }
  return undefined;
}

export function detectBotChallenge(
  statusCode: number,
  html: string = '',
  options?: { retryAfterHeader?: string | number | null; isTimeout?: boolean; policyBlocked?: boolean }
): BotChallengeResult {
  if (options?.policyBlocked) {
    return {
      isBlocked: true,
      shouldRetry: false,
      category: 'policy_restriction',
      reason: 'Nguồn dữ liệu bị giới hạn theo chính sách điều khoản / robots của tên miền.',
      suggestedAction: 'Không thu thập tự động. Mở trang nguồn trực tiếp hoặc nhập dữ liệu được phép.',
    };
  }

  if (options?.isTimeout || statusCode === 408 || statusCode === 504) {
    return {
      isBlocked: true,
      shouldRetry: true,
      retryAfterSeconds: 15,
      category: 'timeout',
      reason: 'Quá thời gian phản hồi (Timeout) từ máy chủ nguồn.',
      suggestedAction: 'Lên lịch thử lại có giới hạn (Exponential Backoff). Giữ nguyên snapshot cũ.',
    };
  }

  if (statusCode >= 500) {
    return {
      isBlocked: true,
      shouldRetry: true,
      retryAfterSeconds: 30,
      category: 'source_down',
      reason: `HTTP ${statusCode}: Máy chủ nguồn đang gặp sự cố (Source Down).`,
      suggestedAction: 'Không xóa dữ liệu cũ hay đánh dấu sản phẩm ngừng bán. Thử lại sau.',
    };
  }

  // HTTP 429 Rate Limit
  if (statusCode === 429) {
    const retrySec = parseRetryAfterHeader(options?.retryAfterHeader) ?? 60;
    return {
      isBlocked: true,
      shouldRetry: true,
      retryAfterSeconds: retrySec,
      category: 'rate_limited',
      reason: `HTTP 429: Máy chủ nguồn giới hạn tần suất (Rate limit). Tôn trọng Retry-After (${retrySec}s).`,
      suggestedAction: `Tạm dừng hàng đợi tên miền trong ${retrySec} giây hoặc lưu thủ công qua Extension.`,
    };
  }

  // HTTP 401/403
  if (statusCode === 401) {
    return {
      isBlocked: true,
      shouldRetry: false,
      category: 'login_required',
      reason: 'HTTP 401: Trang yêu cầu xác thực đăng nhập.',
      suggestedAction: 'Đưa vào trạng thái `blocked/login_required`. Không lấy cookie người dùng.',
    };
  }

  if (statusCode === 403) {
    return {
      isBlocked: true,
      shouldRetry: false,
      category: 'forbidden',
      reason: 'HTTP 403 Forbidden: Tường lửa hoặc WAF của máy chủ từ chối truy cập tự động.',
      suggestedAction: 'Đưa nguồn vào trạng thái `blocked/needs_review`. Không retry vô hạn; sử dụng Chrome Extension.',
    };
  }

  // Inspect HTML body even if HTTP status was 200
  if (html) {
    const $ = cheerio.load(html);
    const title = $('title').text().toLowerCase();
    const bodyText = $('body').text().toLowerCase();

    // Cloudflare Turnstile / Challenge
    if (
      title.includes('just a moment...') ||
      title.includes('attention required! | cloudflare') ||
      bodyText.includes('checking your browser before accessing') ||
      bodyText.includes('cf-chl-widget') ||
      html.includes('challenges.cloudflare.com/turnstile')
    ) {
      return {
        isBlocked: true,
        shouldRetry: false,
        category: 'cloudflare_challenge',
        reason: 'Phát hiện trang chắn Cloudflare Turnstile / Managed Challenge (HTTP 200 chứa challenge).',
        suggestedAction: 'Không coi là thành công, không ghi đè giá cũ. Đánh dấu `blocked` và dùng Chrome Extension.',
      };
    }

    // DataDome
    // Only DataDome's own hosts and globals count: a bare "dd.js" also matches Shopify's "/cart/add.js".
    if (html.includes('captcha-delivery.com') || html.includes('js.datadome.co') || /\bddjskey\b|\bddoptions\b/i.test(html)) {
      return {
        isBlocked: true,
        shouldRetry: false,
        category: 'datadome',
        reason: 'Phát hiện trang chặn chống bot DataDome.',
        suggestedAction: 'Dừng tác vụ tự động cho tên miền này. Không thực hiện bypass.',
      };
    }

    // PerimeterX / HUMAN
    if (
      bodyText.includes('access to this page has been denied') ||
      html.includes('px-captcha') ||
      html.includes('client.perimeterx.net')
    ) {
      return {
        isBlocked: true,
        shouldRetry: false,
        category: 'perimeterx',
        reason: 'Phát hiện cơ chế chặn PerimeterX / Human Security.',
        suggestedAction: 'Chuyển sang trạng thái `blocked`. Giữ nguyên dữ liệu đã quan sát trước đó.',
      };
    }

    // Google reCAPTCHA / hCaptcha challenge page
    if (
      (html.includes('g-recaptcha') || html.includes('h-captcha')) &&
      (bodyText.includes('complete the security check') || bodyText.includes('verify you are human'))
    ) {
      return {
        isBlocked: true,
        shouldRetry: false,
        category: 'recaptcha',
        reason: 'Phát hiện yêu cầu giải CAPTCHA xác minh người dùng thật.',
        suggestedAction: 'Tuân thủ nguyên tắc không tự động giải CAPTCHA. Báo cáo cần thao tác người dùng.',
      };
    }

    // Login Wall
    if (
      // The title must start with the login wording; "Custom Design Inspiration Mug" contains "sign in".
      /^\s*(sign in|sign-in|log in|login|account login|customer login)\b/.test(title) ||
      (bodyText.includes('please log in to view this product') && !bodyText.includes('add to cart'))
    ) {
      return {
        isBlocked: true,
        shouldRetry: false,
        category: 'login_required',
        reason: 'Trang yêu cầu phiên đăng nhập tài khoản riêng để xem thông tin sản phẩm.',
        suggestedAction: 'Nội dung nằm sau login wall. Không trích xuất cookie nội bộ của user.',
      };
    }
  }

  return {
    isBlocked: false,
    shouldRetry: false,
    category: 'none',
    suggestedAction: 'Tiến hành trích xuất dữ liệu bình thường.',
  };
}
