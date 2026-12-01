import { isSafeExternalUrl } from '@crh/extraction';
import { COLLECTOR_USER_AGENT } from './safe-fetch';

/**
 * Self-contained in-process JS rendering fallback using Playwright (already bundled in this repo).
 * Replaces any need for an external WaterCrawl server while enforcing CRH's SSRF protection.
 *
 * Strictly opt-in (`CRH_JS_RENDER_FALLBACK=true`) and invoked ONLY after CRH's fast native HTTP
 * fetch already passed allowlist + RFC 9309 robots.txt + HTTP 200 but lacked hydrated price/title.
 */

export interface JsRenderConfig {
  enabled: boolean;
  waitTimeMs: number;
  timeoutMs: number;
}

export interface JsRenderResult {
  url: string;
  html: string;
}

const BLOCKED_RESOURCE_TYPES = new Set(['image', 'media', 'font']);

export function getJsRenderConfig(): JsRenderConfig {
  return {
    enabled: process.env.CRH_JS_RENDER_FALLBACK === 'true',
    waitTimeMs: Math.max(0, Math.min(8000, Number(process.env.CRH_JS_RENDER_WAIT_MS ?? 1500))),
    timeoutMs: Math.max(5000, Math.min(60000, Number(process.env.CRH_JS_RENDER_TIMEOUT_MS ?? 25000))),
  };
}

export function isJsRenderFallbackEnabled(): boolean {
  return getJsRenderConfig().enabled;
}

/**
 * Decide whether a browser subrequest should proceed during JS hydration.
 * Blocks private/internal IPs (SSRF) and non-essential heavy assets (images, media, fonts).
 */
export function shouldAllowRendererRequest(url: string, resourceType: string): boolean {
  if (BLOCKED_RESOURCE_TYPES.has(resourceType.toLowerCase())) return false;
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return true;
  return isSafeExternalUrl(url).safe;
}

type ChromiumLike = {
  launch: (opts: {
    headless: boolean;
    args?: string[];
    channel?: string;
    executablePath?: string;
  }) => Promise<any>;
};

async function launchChromiumBrowser(chromium: ChromiumLike): Promise<any> {
  const args = ['--no-sandbox', '--disable-dev-shm-usage'];
  const customExecutable = process.env.CRH_CHROMIUM_EXECUTABLE_PATH?.trim();
  if (customExecutable) {
    return chromium.launch({ headless: true, executablePath: customExecutable, args });
  }
  try {
    return await chromium.launch({ headless: true, args });
  } catch (primaryError) {
    // Local workstations often have system Chrome/Edge installed without Playwright's bundled headless shell
    for (const channel of ['chrome', 'msedge']) {
      try {
        return await chromium.launch({ headless: true, channel, args });
      } catch {
        // Try next available browser channel
      }
    }
    throw primaryError;
  }
}

async function loadChromium(): Promise<ChromiumLike | null> {
  // Use dynamic specifier so TypeScript & bundlers do not require playwright as a hard worker dependency.
  const candidates = ['@playwright/test', 'playwright', 'playwright-core'];
  for (const modName of candidates) {
    try {
      const mod: any = await import(/* @vite-ignore */ modName);
      if (mod?.chromium?.launch) return mod.chromium as ChromiumLike;
      if (mod?.default?.chromium?.launch) return mod.default.chromium as ChromiumLike;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

/**
 * Render a single already-approved public product URL in headless Chromium to let client-side
 * JS frameworks hydrate prices, variants, or JSON-LD tags.
 */
export async function renderPageWithPlaywright(
  targetUrl: string,
  config: JsRenderConfig = getJsRenderConfig(),
  chromiumLoader: () => Promise<ChromiumLike | null> = loadChromium
): Promise<JsRenderResult | null> {
  if (!config.enabled) return null;
  if (!isSafeExternalUrl(targetUrl).safe) return null;

  const chromium = await chromiumLoader();
  if (!chromium) return null;

  let browser: any = null;
  let context: any = null;
  try {
    browser = await launchChromiumBrowser(chromium);
    context = await browser.newContext({
      userAgent: COLLECTOR_USER_AGENT,
      javaScriptEnabled: true,
      bypassCSP: false,
    });
    const page = await context.newPage();
    await page.route('**/*', (route: any) => {
      const req = route.request();
      if (!shouldAllowRendererRequest(req.url(), req.resourceType())) {
        return route.abort();
      }
      return route.continue();
    });

    const response = await page.goto(targetUrl, {
      waitUntil: 'domcontentloaded',
      timeout: config.timeoutMs,
    });

    if (response && response.status() >= 400) return null;

    // Wait briefly for SPA hydration / price widgets without hanging on background analytics sockets
    await page.waitForLoadState('networkidle', { timeout: Math.min(5000, config.timeoutMs) }).catch(() => undefined);
    if (config.waitTimeMs > 0) {
      await page.waitForTimeout(config.waitTimeMs);
    }

    const finalUrl = String(page.url() || targetUrl);
    if (!isSafeExternalUrl(finalUrl).safe) return null;

    const html = String((await page.content()) || '');
    if (!html) return null;
    return { url: finalUrl, html };
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
  }
}
