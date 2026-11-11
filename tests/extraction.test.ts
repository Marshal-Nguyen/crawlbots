import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  parseJsonLd,
  detectShopify,
  detectBotChallenge,
  extractUnifiedProduct,
  normalizeUrl,
} from '@crh/extraction';
import { ShopifyDetectionStatus } from '@crh/shared';

describe('Extraction and Detection Engines', () => {
  const shopifyHtml = readFileSync(
    resolve(__dirname, '../fixtures/shopify-product.html'),
    'utf-8'
  );
  const cloudflareHtml = readFileSync(
    resolve(__dirname, '../fixtures/cloudflare-challenge.html'),
    'utf-8'
  );

  it('detects Shopify store with high confidence from technical signatures', () => {
    const result = detectShopify(shopifyHtml);
    expect(result.status).toBe(ShopifyDetectionStatus.CONFIRMED);
    expect(result.confidence).toBeGreaterThanOrEqual(0.8);
    expect(result.evidence.length).toBeGreaterThan(0);
  });

  it('extracts structured JSON-LD product data faithfully', () => {
    const data = parseJsonLd(shopifyHtml);
    expect(data).not.toBeNull();
    expect(data?.title).toBe('Ceramic Non-Stick Cookware Set (12-Piece)');
    expect(data?.brand).toBe('Caraway');
    expect(data?.salePrice).toBe(395.0);
    expect(data?.currency).toBe('USD');
    expect(data?.reviewRating).toBe(4.8);
    expect(data?.reviewCount).toBe(42180);
  });

  it('detects Cloudflare Turnstile challenge and avoids false positive success', () => {
    const result = detectBotChallenge(200, cloudflareHtml);
    expect(result.isBlocked).toBe(true);
    expect(result.category).toBe('cloudflare_challenge');
    expect(result.reason).toContain('Cloudflare Turnstile');
  });

  it('detects HTTP 429 rate limit', () => {
    const result = detectBotChallenge(429);
    expect(result.isBlocked).toBe(true);
    expect(result.category).toBe('rate_limited');
  });

  it('normalizes URL and strips tracking parameters', () => {
    const raw = 'https://CarawayHome.com/products/cookware-set/?utm_source=meta&utm_medium=cpc&fbclid=12345#';
    const normalized = normalizeUrl(raw);
    expect(normalized).toBe('https://carawayhome.com/products/cookware-set');
  });
});

