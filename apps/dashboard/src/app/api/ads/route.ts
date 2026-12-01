import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { AdSchema, ObservationStatus } from '@crh/shared';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const productId = searchParams.get('productId') || undefined;
    const includeDemo = searchParams.get('includeDemo') !== 'false';
    const ads = await dbRepository.getAds(workspaceId, productId, { includeDemo });
    return NextResponse.json({ success: true, data: ads });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();

    // Check URL format if landingUrl or sourceUrl is provided (D4)
    if (body.landingUrl && String(body.landingUrl).trim().length > 0) {
      try {
        new URL(String(body.landingUrl));
      } catch {
        return NextResponse.json(
          { success: false, error: 'Định dạng Landing Page URL không hợp lệ (cần bắt đầu bằng http:// hoặc https://)' },
          { status: 400 }
        );
      }
    }
    if (body.sourceUrl && String(body.sourceUrl).trim().length > 0) {
      try {
        new URL(String(body.sourceUrl));
      } catch {
        return NextResponse.json(
          { success: false, error: 'Định dạng Source Ad Library URL không hợp lệ (cần bắt đầu bằng http:// hoặc https://)' },
          { status: 400 }
        );
      }
    }

    // Duplicate detection by externalAdId or sourceUrl in workspace (D4)
    if (body.workspaceId && !body.allowDuplicate) {
      const duplicate = await dbRepository.findDuplicateAd(
        body.workspaceId,
        body.externalAdId,
        body.sourceUrl
      );
      if (duplicate) {
        return NextResponse.json(
          {
            success: false,
            isDuplicate: true,
            duplicateAd: duplicate,
            error: `Phát hiện Ad Creative trùng lặp trong Workspace: "${duplicate.headline}" (${duplicate.advertiserName}). Gửi allowDuplicate=true nếu bạn vẫn muốn tạo bản ghi mới.`,
          },
          { status: 409 }
        );
      }
    }

    const payload = {
      ...body,
      // Do NOT default new manual ads to observed_active unless explicitly chosen (B5)
      status: body.status || ObservationStatus.UNKNOWN,
    };

    const parsed = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.format() }, { status: 400 });
    }
    const ad = await dbRepository.createAd(parsed.data);
    return NextResponse.json({ success: true, data: ad }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
