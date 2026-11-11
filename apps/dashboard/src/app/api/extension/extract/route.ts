import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { isSafeExternalUrl, detectBotChallenge, detectShopify, extractUnifiedProduct } from '@crh/extraction';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { html, url, workspaceId } = body;

    if (!url) {
      return NextResponse.json({ success: false, error: 'Thiếu trường url' }, { status: 400 });
    }

    // SSRF Check
    const urlCheck = isSafeExternalUrl(url);
    if (!urlCheck.safe) {
      return NextResponse.json(
        { success: false, error: urlCheck.reason, blocked: true },
        { status: 400 }
      );
    }

    // Bot challenge check
    const botCheck = detectBotChallenge(200, html || '');
    if (botCheck.isBlocked) {
      return NextResponse.json({
        success: true,
        blocked: true,
        reason: botCheck.reason,
        suggestedAction: botCheck.suggestedAction,
      });
    }

    // Shopify detection
    const shopifyInfo = detectShopify(html || '');

    // Unified Extraction
    const productData = extractUnifiedProduct(html || '', url);

    // Duplicate Check in Workspace
    const existingProducts = await dbRepository.getProducts(workspaceId);
    const normalizedTargetUrl = url.toLowerCase().split('?')[0];
    const duplicate = existingProducts.find(
      (p) =>
        p.url.toLowerCase().split('?')[0] === normalizedTargetUrl ||
        (productData.title && p.title.toLowerCase() === productData.title.toLowerCase())
    );

    return NextResponse.json({
      success: true,
      blocked: false,
      data: {
        ...productData,
        shopifyInfo,
        duplicateCandidate: duplicate
          ? {
              id: duplicate.id,
              title: duplicate.title,
              existingPrice: duplicate.salePrice,
              status: duplicate.workflowState,
            }
          : null,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
