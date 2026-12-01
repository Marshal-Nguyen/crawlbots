import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { gzipSync } from 'node:zlib';
const network = vi.hoisted(() => ({ dns: vi.fn(), request: vi.fn() }));
vi.mock('node:dns/promises', () => ({ lookup: network.dns }));
vi.mock('node:https', () => ({ request: network.request }));
vi.mock('node:http', () => ({ request: network.request }));
import { safeFetch, resolvePublicAddress } from '../apps/worker/src/safe-fetch';

beforeEach(() => { network.dns.mockReset().mockResolvedValue([{ address: '93.184.216.34', family: 4 }]); network.request.mockReset(); });
function response(status: number, body: string, headers = {}) {
  network.request.mockImplementation((_url, options, receive) => {
    const request: any = new EventEmitter();
    request.destroy = (error: Error) => { request.emit('error', error); request.emit('close'); };
    request.end = () => {
      options.lookup('rebind.example', {}, (_error: unknown, address: string) => expect(address).toBe('93.184.216.34'));
      const res: any = new EventEmitter();
      res.statusCode = status; res.headers = headers; res.resume = () => {};
      receive(res); res.emit('data', Buffer.from(body)); res.emit('end'); request.emit('close');
    };
    return request;
  });
}
describe('socket-level SSRF, redirects, limits', () => {
  it('rejects mixed public/private DNS before any connection', async () => {
    network.dns.mockResolvedValue([{ address: '93.184.216.34', family: 4 }, { address: '127.0.0.1', family: 4 }]);
    await expect(safeFetch('https://fixture.example/', ['fixture.example'])).rejects.toMatchObject({ code: 'UNSAFE_ADDRESS' });
    expect(network.request).not.toHaveBeenCalled();
  });
  it('pins the DNS-approved address on the actual socket, preventing a second DNS lookup', async () => {
    response(200, '<title>Fixture</title>');
    expect((await safeFetch('https://fixture.example/', ['fixture.example'])).status).toBe(200);
    expect(network.dns).toHaveBeenCalledTimes(1);
  });
  it('rejects redirects into localhost before opening a second socket', async () => {
    response(302, '', { location: 'http://127.0.0.1/private' });
    await expect(safeFetch('https://fixture.example/', ['fixture.example'])).rejects.toMatchObject({ code: 'UNSAFE_URL' });
    expect(network.request).toHaveBeenCalledTimes(1);
  });
  it('rechecks DNS at a public redirect destination', async () => {
    network.dns.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]).mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }]);
    response(302, '', { location: 'https://redirect.example/private' });
    await expect(safeFetch('https://fixture.example/', ['fixture.example','redirect.example'])).rejects.toMatchObject({ code: 'UNSAFE_ADDRESS' });
    expect(network.request).toHaveBeenCalledTimes(1);
  });
  it('caps response size and enforces the deadline', async () => {
    // Cap is 6 MiB because real Shopify product pages exceed 1 MiB; it must still stop unbounded bodies.
    response(200, 'x'.repeat(6 * 1024 * 1024 + 1));
    await expect(safeFetch('https://fixture.example/', ['fixture.example'])).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
    await expect(safeFetch('https://fixture.example/', ['fixture.example'], Date.now() - 1)).rejects.toMatchObject({ code: 'TIMEOUT' });
  });
  it('decompresses gzip and applies the size cap to the decompressed body (zip bombs cannot slip through)', async () => {
    const serveGzip = (text: string) => network.request.mockImplementation((_url, _options, receive) => {
      const request: any = new EventEmitter();
      request.destroy = (error: Error) => { request.emit('error', error); request.emit('close'); };
      request.end = () => {
        const res: any = new PassThrough();
        res.statusCode = 200; res.headers = { 'content-encoding': 'gzip' };
        receive(res); res.end(gzipSync(text)); res.on('end', () => request.emit('close'));
      };
      return request;
    });
    serveGzip('<title>Shopify page</title>');
    expect((await safeFetch('https://fixture.example/', ['fixture.example'])).html).toBe('<title>Shopify page</title>');
    serveGzip('x'.repeat(7 * 1024 * 1024));
    await expect(safeFetch('https://fixture.example/', ['fixture.example'])).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });
  it('decompresses raw .xml.gz sitemaps served without Content-Encoding and still caps decompressed size', async () => {
    const serveRawGz = (text: string) => network.request.mockImplementation((_url, _options, receive) => {
      const request: any = new EventEmitter();
      request.destroy = (error: Error) => { request.emit('error', error); request.emit('close'); };
      request.end = () => {
        const res: any = new PassThrough();
        res.statusCode = 200; res.headers = { 'content-type': 'application/gzip' };
        receive(res); res.end(gzipSync(text)); res.on('end', () => request.emit('close'));
      };
      return request;
    });
    serveRawGz('<urlset><url><loc>https://fixture.example/products/a</loc></url></urlset>');
    expect((await safeFetch('https://fixture.example/sitemap_products.xml.gz', ['fixture.example'])).html).toContain('/products/a');
    serveRawGz('x'.repeat(7 * 1024 * 1024));
    await expect(safeFetch('https://fixture.example/sitemap_products.xml.gz', ['fixture.example'])).rejects.toMatchObject({ code: 'RESPONSE_TOO_LARGE' });
  });
  it('does not resolve or connect to unapproved hosts', async () => {
    await expect(safeFetch('https://fixture.example/', [])).rejects.toMatchObject({ code: 'POLICY_RESTRICTION' });
    expect(network.dns).not.toHaveBeenCalled();
  });
});
