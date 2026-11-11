const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'msclkid',
  'ttclid',
  '_ga',
  '_gl',
  'mc_eid',
  'rb_clickid',
]);

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^0\.0\.0\.0$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/,
  /^169\.254\.\d{1,3}\.\d{1,3}$/, // AWS metadata / link-local
  /^::1$/,
  /^\[::1\]$/,
  /^fc00:/i,
  /^fe80:/i,
];

export function isSafeExternalUrl(urlString: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(urlString);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { safe: false, reason: `Chỉ hỗ trợ giao thức HTTP hoặc HTTPS, nhận được: ${parsed.protocol}` };
    }

    if (parsed.username || parsed.password) {
      return { safe: false, reason: 'URL chứa userinfo/credentials, không được phép' };
    }

    const hostname = parsed.hostname.toLowerCase();

    for (const pattern of PRIVATE_IP_PATTERNS) {
      if (pattern.test(hostname)) {
        return { safe: false, reason: `Địa chỉ hostname nội bộ bị chặn vì lý do bảo mật (SSRF): ${hostname}` };
      }
    }

    if (hostname.endsWith('.local') || hostname.endsWith('.internal')) {
      return { safe: false, reason: `Tên miền nội bộ bị chặn: ${hostname}` };
    }

    return { safe: true };
  } catch (err) {
    return { safe: false, reason: `URL không hợp lệ: ${(err as Error).message}` };
  }
}

export function normalizeUrl(urlString: string): string {
  try {
    const url = new URL(urlString);
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();

    // Remove tracking query parameters
    const newSearchParams = new URLSearchParams();
    for (const [key, value] of url.searchParams.entries()) {
      if (!TRACKING_PARAMS.has(key.toLowerCase())) {
        newSearchParams.append(key, value);
      }
    }
    url.search = newSearchParams.toString() ? `?${newSearchParams.toString()}` : '';

    if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
      url.pathname = url.pathname.slice(0, -1);
    }

    let result = url.toString();
    if (result.endsWith('#')) {
      result = result.slice(0, -1);
    }

    return result;
  } catch {
    return urlString.trim();
  }
}
