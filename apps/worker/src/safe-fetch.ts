import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { isPrivateOrInternalIp, isSafeExternalUrl } from '@crh/extraction';

export class CollectionError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function resolvePublicAddress(host: string) {
  const hostname = host.replace(/^\[|\]$/g, '');
  const addresses = isIP(hostname) ? [{ address: hostname, family: isIP(hostname) }] : await lookup(hostname, { all: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateOrInternalIp(address) || !isIP(address))) {
    throw new CollectionError('UNSAFE_ADDRESS', 'DNS dẫn đến địa chỉ mạng không công khai.');
  }
  return addresses[0];
}

/** Identifies the crawler honestly; robots.txt groups can target the "CommerceResearchHub" token. */
export const COLLECTOR_USER_AGENT = 'Mozilla/5.0 (compatible; CommerceResearchHub/1.0)';
// Shopify product pages are often 1–2 MB of HTML; the cap applies after decompression.
export const DEFAULT_MAX_BYTES = 6 * 1024 * 1024;

/** followRedirects: false returns the 3xx with its Location so the caller can apply robots and pacing per hop. */
export interface FetchOptions { accept?: string; maxBytes?: number; followRedirects?: boolean }

/** The validated IP is pinned into lookup for the actual socket; each redirect repeats validation. */
export async function safeFetch(url: string, allowedHosts: string[], deadline = Date.now() + 20000, redirects = 0, options: FetchOptions = {}): Promise<{ status: number; html: string; url: string; retryAfter?: string; location?: string }> {
  const envCap = Number(process.env.CRH_MAX_RESPONSE_BYTES);
  const configuredDefault =
    Number.isFinite(envCap) && envCap >= 512 * 1024 ? Math.min(envCap, 32 * 1024 * 1024) : DEFAULT_MAX_BYTES;
  const maxBytes = options.maxBytes ?? configuredDefault;
  if (!isSafeExternalUrl(url).safe) throw new CollectionError('UNSAFE_URL', 'URL bị chặn bởi chính sách mạng.');
  const target = new URL(url);
  if (!allowedHosts.includes(target.hostname.toLowerCase())) throw new CollectionError('POLICY_RESTRICTION', 'Tên miền chưa được cho phép thu thập. Dùng nhập tay/CSV.');
  if (redirects > 3) throw new CollectionError('REDIRECT_LIMIT', 'Vượt giới hạn chuyển hướng.');
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  const address = await Promise.race([
    resolvePublicAddress(target.hostname),
    new Promise<never>((_resolve, reject) => { dnsTimer = setTimeout(() => reject(new CollectionError('TIMEOUT', 'DNS vượt thời gian chờ.')), Math.max(1, deadline - Date.now())); }),
  ]).finally(() => { if (dnsTimer) clearTimeout(dnsTimer); });
  const remaining = deadline - Date.now();
  if (remaining <= 0) throw new CollectionError('TIMEOUT', 'Nguồn vượt thời gian chờ.');
  const result = await new Promise<{ status: number; html: string; location?: string; retryAfter?: string }>((resolve, reject) => {
    const request = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = request(target, {
      headers: { Accept: options.accept || 'text/html,application/xhtml+xml', 'Accept-Encoding': 'gzip, deflate, br', 'User-Agent': COLLECTOR_USER_AGENT },
      lookup: ((_host: string, options: any, callback: any) => options.all ? callback(null, [address]) : callback(null, address.address, address.family)) as any,
    }, (res) => {
      const status = res.statusCode || 0;
      if (status >= 300 && status < 400) {
        res.resume(); resolve({ status, html: '', location: res.headers.location }); return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      const encoding = String(res.headers['content-encoding'] || '').toLowerCase();
      const contentType = String(res.headers['content-type'] || '').toLowerCase();
      // Support raw gzipped files such as `.xml.gz` sitemaps served without `Content-Encoding: gzip`
      const isRawGzipFile =
        !encoding &&
        (target.pathname.toLowerCase().endsWith('.gz') ||
          contentType.includes('application/gzip') ||
          contentType.includes('application/x-gzip'));
      const decoder = encoding.includes('br')
        ? createBrotliDecompress()
        : encoding.includes('gzip') || isRawGzipFile
          ? createGunzip()
          : encoding.includes('deflate')
            ? createInflate()
            : null;
      const body = decoder ? res.pipe(decoder) : res;
      body.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > maxBytes) { req.destroy(new CollectionError('RESPONSE_TOO_LARGE', `Nguồn vượt giới hạn ${Math.round(maxBytes / 1048576)} MiB.`)); return; }
        chunks.push(chunk);
      });
      body.on('error', () => reject(new CollectionError('FETCH_ERROR', 'Không giải nén được phản hồi của nguồn.')));
      res.on('error', reject);
      body.on('end', () => resolve({ status, html: Buffer.concat(chunks).toString('utf8'), retryAfter: res.headers['retry-after'] }));
    });
    const timer = setTimeout(() => req.destroy(new CollectionError('TIMEOUT', 'Nguồn vượt thời gian chờ.')), remaining);
    req.on('close', () => clearTimeout(timer));
    req.on('error', reject);
    req.end();
  });
  if (result.location && options.followRedirects === false) return { status: result.status, html: '', url: target.href, location: new URL(result.location, target).href };
  if (result.location) return safeFetch(new URL(result.location, target).href, allowedHosts, deadline, redirects + 1, options);
  return { ...result, url: target.href };
}
