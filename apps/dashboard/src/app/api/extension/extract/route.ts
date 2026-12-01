import { withApi, preflight } from '../../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { isSafeExternalUrl, detectBotChallenge, detectShopify, extractUnifiedProduct } from '@crh/extraction';

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const { html, url, workspaceId } = body;

    if (!await dbRepository.getWorkspaceById(workspaceId)) return NextResponse.json({ success: false, error: 'Workspace không tồn tại' }, { status: 404 });
    if (typeof html !== 'string' || html.length > 100000) return NextResponse.json({ success: false, error: 'Payload HTML không hợp lệ hoặc quá lớn' }, { status: 400 });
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
    const normalizedTargetUrl = url;
    const duplicate = existingProducts.find(
      (p) =>
        p.url === normalizedTargetUrl
    );

    return NextResponse.json({
      success: true,
      blocked: false,
      data: {
        ...productData,
        url,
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

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
