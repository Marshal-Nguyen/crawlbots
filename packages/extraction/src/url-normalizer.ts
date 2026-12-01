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

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /^localhost\.localdomain$/i,
  /^ip6-localhost$/i,
  /^ip6-loopback$/i,
  /^metadata\.google\.internal$/i,
  /^metadata\.goog$/i,
  /^instance-data$/i,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/,
  /^169\.254\.\d{1,3}\.\d{1,3}$/, // Link-local & AWS/Cloud metadata
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/, // CGNAT RFC 6598
  /^::1?$/,
  /^0:0:0:0:0:0:0:1$/,
  /^0:0:0:0:0:0:0:0$/,
  /^::ffff:(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/i,
  /^::ffff:7f/i, // Hex IPv4 loopback in IPv6
  /^::ffff:a9fe:/i, // Hex 169.254 in IPv6
  /^::ffff:0a/i, // Hex 10.x in IPv6
  /^::ffff:c0a8:/i, // Hex 192.168 in IPv6
  /^f[cd][0-9a-f]{2}:/i, // IPv6 Unique Local fc00::/7
  /^fe[89ab][0-9a-f]:/i, // IPv6 Link-Local fe80::/10
];

export function isPrivateOrInternalIp(ipOrHost: string): boolean {
  const clean = ipOrHost.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean) return true;

  if (clean.includes(':')) {
    const mapped = clean.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
    if (mapped) {
      const high = parseInt(mapped[1], 16), low = parseInt(mapped[2], 16);
      return isPrivateOrInternalIp(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    if (clean.startsWith('::ffff:') && clean.includes('.')) return isPrivateOrInternalIp(clean.slice(7));
    // Routable unicast only; exclude unspecified, multicast, transition and reserved ranges.
    if (!/^[23][0-9a-f]{3}:/i.test(clean) || /^(2001:(?:db8|0):|2002:)/i.test(clean)) return true;
  }
  const octets = clean.split('.').map(Number);
  if (octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    if (octets[0] >= 224 || (octets[0] === 198 && [18, 19, 51].includes(octets[1])) || (octets[0] === 192 && octets[1] === 0) || (octets[0] === 203 && octets[1] === 0 && octets[2] === 113)) return true;
  }

  for (const pattern of PRIVATE_HOSTNAME_PATTERNS) {
    if (pattern.test(clean)) {
      return true;
    }
  }

  // Reject decimal/octal/hex encoded IPv4 (e.g., 2130706433 or 0x7f000001)
  if (/^\d+$/.test(clean) || /^0x[0-9a-f]+$/i.test(clean)) {
    return true;
  }

  if (
    clean.endsWith('.local') ||
    clean.endsWith('.internal') ||
    clean.endsWith('.localhost') ||
    clean.endsWith('.lan') ||
    clean.endsWith('.intranet')
  ) {
    return true;
  }

  return false;
}

export function isSafeExternalUrl(urlString: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(urlString);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        safe: false,
        reason: `Chỉ hỗ trợ giao thức HTTP hoặc HTTPS, nhận được: ${parsed.protocol}`,
      };
    }

    if (parsed.username || parsed.password) {
      return {
        safe: false,
        reason: 'URL chứa userinfo/credentials, không được phép vì lý do bảo mật',
      };
    }

    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();

    if (isPrivateOrInternalIp(hostname)) {
      return {
        safe: false,
        reason: `Địa chỉ hostname/IP nội bộ bị chặn vì lý do bảo mật (SSRF): ${parsed.hostname}`,
      };
    }

    return { safe: true };
  } catch (err) {
    return { safe: false, reason: `URL không hợp lệ: ${(err as Error).message}` };
  }
}

/**
 * Validates a redirect chain (e.g. initial URL -> redirect URLs) to prevent open-redirect SSRF.
 */
export function validateRedirectChain(
  urls: string[],
  maxRedirects: number = 3
): { safe: boolean; reason?: string } {
  if (urls.length === 0) {
    return { safe: false, reason: 'Danh sách URL trống' };
  }
  if (urls.length - 1 > maxRedirects) {
    return {
      safe: false,
      reason: `Vượt quá giới hạn chuyển hướng tối đa (${maxRedirects} redirects)`,
    };
  }
  for (const u of urls) {
    const check = isSafeExternalUrl(u);
    if (!check.safe) {
      return {
        safe: false,
        reason: `Chuỗi redirect chuyển hướng vào đích không an toàn (${u}): ${check.reason}`,
      };
    }
  }
  return { safe: true };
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
