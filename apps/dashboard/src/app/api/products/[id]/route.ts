import { withApi, preflight } from '../../../../lib/auth';
import { NextResponse } from 'next/server';
import { ProductSchema } from '@crh/shared';
import { dbRepository } from '@crh/db';

async function GETHandler(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;

    const product = await dbRepository.getProductById(id, workspaceId);
    if (!product) {
      return NextResponse.json(
        {
          success: false,
          error: workspaceId
            ? 'Không tìm thấy sản phẩm trong Workspace hiện tại'
            : 'Không tìm thấy sản phẩm',
        },
        { status: 404 }
      );
    }
    const scorecard = await dbRepository.getScorecardForProduct(id, product.workspaceId);
    const costScenario = await dbRepository.getCostScenarioForProduct(id, product.workspaceId);
    const ads = await dbRepository.getAds(product.workspaceId, id);

    return NextResponse.json({
      success: true,
      data: {
        product,
        scorecard,
        costScenario,
        ads,
      },
    });
  } catch (err: any) {
    console.error('[api/products/[id] GET] failed:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

async function PATCHHandler(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const existingProduct = body.workspaceId ? await dbRepository.getProductById(id, body.workspaceId) : null;
    if (!existingProduct) return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm trong workspace.' }, { status: 404 });

    if (body.action === 'add_observation') {
      if (typeof body.salePrice !== 'number' || !Number.isFinite(body.salePrice) || body.salePrice < 0) return NextResponse.json({ success: false, error: 'Giá quan sát không hợp lệ.' }, { status: 400 });
      const toRank = (v: unknown) => {
        if (v === null || v === undefined || v === '') return null;
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= 1 ? n : null;
      };
      const updatedWithObs = await dbRepository.addProductObservation(
        id,
        {
          salePrice: Number(body.salePrice),
          originalPrice: body.originalPrice == null || body.originalPrice === '' ? null : Number(body.originalPrice),
          currency: body.currency || existingProduct.currency || 'USD',
          availability: body.availability || 'unknown',
          offerText: body.offerText || null,
          salesRank: toRank(body.salesRank),
          trendingRank: toRank(body.trendingRank),
          rankScope: body.rankScope || undefined,
          rankSource: body.rankSource || undefined,
          observedAt: typeof body.observedAt === 'string' && Number.isFinite(Date.parse(body.observedAt)) ? body.observedAt : undefined,
          sourceMethod: body.sourceMethod || 'manual',
          dataMode: body.dataMode || 'observed',
          recordedBy: body.recordedBy || 'Researcher',
          notes: body.notes || null,
        },
        body.workspaceId
      );
      if (!updatedWithObs) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: updatedWithObs });
    }

    if (body.action === 'record_rank_snapshots') {
      const rawList = Array.isArray(body.snapshots) ? body.snapshots : [body];
      const toRank = (v: unknown): number | undefined => {
        if (v === null || v === undefined || v === '') return undefined;
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= 1 ? n : undefined;
      };
      const normalized = rawList
        .map((item: any) => {
          const salesRank = toRank(item.salesRank);
          const trendingRank = toRank(item.trendingRank);
          if (salesRank === undefined && trendingRank === undefined) return null;
          let observedAt: string;
          if (typeof item.observedAt === 'string' && Number.isFinite(Date.parse(item.observedAt))) {
            observedAt = new Date(item.observedAt).toISOString();
          } else if (typeof item.daysAgo === 'number' && Number.isFinite(item.daysAgo) && item.daysAgo >= 0 && item.daysAgo <= 365) {
            observedAt = new Date(Date.now() - item.daysAgo * 24 * 60 * 60 * 1000).toISOString();
          } else {
            observedAt = new Date().toISOString();
          }
          return {
            observedAt,
            salesRank,
            trendingRank,
            rankScope: item.rankScope || 'shop',
            rankSource: typeof item.rankSource === 'string' ? item.rankSource.slice(0, 80) : 'manual',
            notes: typeof item.notes === 'string' ? item.notes.slice(0, 400) : undefined,
            dataMode: item.dataMode || 'user_entered',
          };
        })
        .filter((x: unknown): x is NonNullable<typeof x> => x !== null);
      if (!normalized.length) {
        return NextResponse.json({ success: false, error: 'Cần nhập ít nhất một giá trị Rank (R) hoặc Trending Rank (TR) ≥ 1.' }, { status: 400 });
      }
      const updated = await dbRepository.recordRankSnapshots(
        id,
        normalized,
        body.workspaceId,
        typeof body.recordedBy === 'string' ? body.recordedBy : 'Researcher'
      );
      if (!updated) {
        return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: updated });
    }

    const parsed = ProductSchema.omit({ id: true, workspaceId: true, storeId: true, sourceId:true, sourceUpdatedAt:true, observations: true, decisionLog: true, createdAt: true, updatedAt: true }).partial().safeParse(body);
    if (!parsed.success) return NextResponse.json({ success: false, error: 'Dữ liệu cập nhật không hợp lệ.' }, { status: 400 });
    const updated = await dbRepository.updateProduct(id, parsed.data, body.actor || 'Researcher', typeof body.decisionReason === 'string' ? body.decisionReason : undefined);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Không tìm thấy sản phẩm' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('[api/products/[id] PATCH] failed:', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const PATCH = withApi(PATCHHandler, { workspace: true });

export const DELETE = withApi(async (req: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const body = await req.json();
  const removed = await dbRepository.deleteProduct(id, body.workspaceId, body.actor || 'Researcher');
  if (!removed) return NextResponse.json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Không tìm thấy sản phẩm trong workspace.' } }, { status: 404 });
  return NextResponse.json({ success: true, data: { id } });
}, { workspace: true });

export const OPTIONS = preflight;
