import * as cheerio from 'cheerio';

export interface BotChallengeResult {
  isBlocked: boolean;
  category?: 'cloudflare_challenge' | 'datadome' | 'perimeterx' | 'recaptcha' | 'login_required' | 'rate_limited' | 'forbidden' | 'none';
  reason?: string;
  suggestedAction: string;
}

export function detectBotChallenge(statusCode: number, html: string = ''): BotChallengeResult {
  // HTTP status checks
  if (statusCode === 429) {
    return {
      isBlocked: true,
      category: 'rate_limited',
      reason: 'HTTP 429: Máy chủ nguồn đã áp dụng giới hạn tần suất (Rate limit). Tôn trọng Retry-After.',
      suggestedAction: 'Dừng hàng đợi tên miền này, chờ giãn cách hoặc kích hoạt fallback nhập thủ công.',
    };
  }

  if (statusCode === 403) {
    return {
      isBlocked: true,
      category: 'forbidden',
      reason: 'HTTP 403 Forbidden: Tường lửa hoặc chính sách WAF của máy chủ từ chối truy cập tự động.',
      suggestedAction: 'Đưa nguồn vào trạng thái `blocked/needs_review`. Sử dụng Chrome extension để lưu thủ công.',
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
        category: 'cloudflare_challenge',
        reason: 'Phát hiện trang chắn Cloudflare Turnstile / Managed Challenge (HTTP 200 giả mạo thành công).',
        suggestedAction: 'Không coi là thành công. Đánh dấu `blocked/cloudflare`. Nhân viên mở trình duyệt lưu qua Extension.',
      };
    }

    // DataDome
    if (bodyText.includes('datadome') || html.includes('captcha-delivery.com') || html.includes('dd.js')) {
      return {
        isBlocked: true,
        category: 'datadome',
        reason: 'Phát hiện trang chặn chống bot DataDome.',
        suggestedAction: 'Tạm dừng tác vụ tự động. Không thực hiện bypass giả lập.',
      };
    }

    // PerimeterX / HUMAN
    if (bodyText.includes('access to this page has been denied') || html.includes('px-captcha') || html.includes('client.perimeterx.net')) {
      return {
        isBlocked: true,
        category: 'perimeterx',
        reason: 'Phát hiện cơ chế chặn PerimeterX / Human Security.',
        suggestedAction: 'Chuyển sang trạng thái `blocked`.',
      };
    }

    // Google reCAPTCHA / hCaptcha challenge page
    if (
      (html.includes('g-recaptcha') || html.includes('h-captcha')) &&
      (bodyText.includes('complete the security check') || bodyText.includes('verify you are human'))
    ) {
      return {
        isBlocked: true,
        category: 'recaptcha',
        reason: 'Phát hiện yêu cầu giải CAPTCHA xác minh người dùng thật.',
        suggestedAction: 'Tuân thủ nguyên tắc không tự động giải CAPTCHA. Báo cáo cần thao tác người dùng.',
      };
    }

    // Login Wall
    if (
      title.includes('sign in') ||
      title.includes('log in') ||
      (bodyText.includes('please log in to view this product') && !bodyText.includes('add to cart'))
    ) {
      return {
        isBlocked: true,
        category: 'login_required',
        reason: 'Trang yêu cầu phiên đăng nhập tài khoản riêng để xem thông tin sản phẩm.',
        suggestedAction: 'Nội dung nằm sau login wall. Không trích xuất cookie nội bộ của user.',
      };
    }
  }

  return {
    isBlocked: false,
    category: 'none',
    suggestedAction: 'Tiến hành trích xuất dữ liệu bình thường.',
  };
}

