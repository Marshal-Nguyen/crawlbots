import * as cheerio from 'cheerio';
import { ShopifyDetectionStatus } from '@crh/shared';

export interface ShopifyDetectionResult {
  status: ShopifyDetectionStatus;
  confidence: number;
  evidence: string[];
}

export function detectShopify(html: string): ShopifyDetectionResult {
  const evidence: string[] = [];
  let score = 0;

  if (!html) {
    return {
      status: ShopifyDetectionStatus.UNKNOWN,
      confidence: 0,
      evidence: ['Không có dữ liệu HTML để phân tích'],
    };
  }

  const $ = cheerio.load(html);

  // 1. Script checks
  const scripts = $('script')
    .map((_, el) => $(el).attr('src') || $(el).html() || '')
    .get()
    .join(' ');

  if (scripts.includes('window.Shopify =') || scripts.includes('Shopify.shop =') || scripts.includes('Shopify.theme =')) {
    score += 40;
    evidence.push('Phát hiện đối tượng JavaScript toàn cục `window.Shopify` hoặc `Shopify.theme`');
  }

  if (scripts.includes('cdn.shopify.com')) {
    score += 25;
    evidence.push('Phát hiện CDN chính thức `cdn.shopify.com` trong script hoặc tài nguyên tĩnh');
  }

  if (scripts.includes('/cart.js') || scripts.includes('/cart/add.js')) {
    score += 20;
    evidence.push('Phát hiện endpoint chuẩn Shopify Cart API (`/cart.js`)');
  }

  // 2. Meta and link tag checks
  const metaShopify = $('meta[name*="shopify"], meta[id*="shopify"], link[href*="cdn.shopify.com"]');
  if (metaShopify.length > 0) {
    score += 20;
    evidence.push(`Phát hiện ${metaShopify.length} thẻ meta/link chứa chữ ký cấu hình Shopify`);
  }

  // 3. Form checks (standard Shopify form action /cart/add)
  const shopifyForm = $('form[action*="/cart/add"], form[action*="/cart"]');
  if (shopifyForm.length > 0) {
    score += 15;
    evidence.push('Phát hiện biểu mẫu thêm vào giỏ hàng hành động chuẩn Shopify `/cart/add`');
  }

  // 4. Competitor platform check to mark not_shopify
  const isWoo = html.includes('wp-content') || html.includes('woocommerce');
  const isMagento = html.includes('Mage.Cookies') || html.includes('static/frontend/Magento');
  const isBigCommerce = html.includes('cdn11.bigcommerce.com');

  if ((isWoo || isMagento || isBigCommerce) && score < 30) {
    const platform = isWoo ? 'WooCommerce / WordPress' : isMagento ? 'Magento' : 'BigCommerce';
    return {
      status: ShopifyDetectionStatus.NOT_SHOPIFY,
      confidence: 0.85,
      evidence: [`Phát hiện cấu trúc của nền tảng thương mại điện tử khác: ${platform}`],
    };
  }

  // Determine status & confidence
  const confidence = Math.min(Math.round((score / 100) * 100) / 100, 1.0);

  if (score >= 60) {
    return {
      status: ShopifyDetectionStatus.CONFIRMED,
      confidence,
      evidence,
    };
  } else if (score >= 25) {
    return {
      status: ShopifyDetectionStatus.PROBABLE,
      confidence,
      evidence,
    };
  } else if (score > 0) {
    return {
      status: ShopifyDetectionStatus.UNKNOWN,
      confidence,
      evidence,
    };
  } else {
    return {
      status: ShopifyDetectionStatus.NOT_SHOPIFY,
      confidence: 0.5,
      evidence: ['Không tìm thấy dấu hiệu hay chữ ký kỹ thuật nào của Shopify'],
    };
  }
}

