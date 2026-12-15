import { withApi, preflight } from '../../../lib/auth';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { generateCsv } from '@crh/connectors';
import { buildNicheRadar, isAddOnListing, rankOpportunityCandidates } from '@crh/analysis';
import { RANK_SIGNAL_META } from '@crh/shared';
import { buildAnalysisWorkbook } from '../../../lib/analysis-workbook';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'products';
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const includeDemo = false;

    if (type === 'analysis_xlsx') {
      const workspace = workspaceId ? await dbRepository.getWorkspaceById(workspaceId) : null;
      const [allProducts, stores] = await Promise.all([dbRepository.getProducts(workspaceId, { includeDemo }), dbRepository.getStores(workspaceId)]);
      const includeArchived = searchParams.get('includeArchived') === '1';
      const archivedIds = new Set(stores.filter((s) => s.isArchived).map((s) => s.id));
      // Optional ?storeIds=a,b limits the file to chosen stores; otherwise match Dashboard by excluding add-ons and archived stores.
      const selected = new Set((searchParams.get('storeIds') || '').split(',').map((id) => id.trim()).filter(Boolean));
      const products = allProducts.filter((p) => {
        if (isAddOnListing(p.title, p.category)) return false;
        if (selected.size) return Boolean(p.storeId && selected.has(p.storeId));
        if (!includeArchived && p.storeId && archivedIds.has(p.storeId)) return false;
        return true;
      });
      const body = await buildAnalysisWorkbook({ workspaceName: workspace?.name || 'Workspace', products, stores });
      const day = new Date().toISOString().slice(0, 10);
      const safeName = (workspace?.name || 'workspace').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
      return new NextResponse(new Uint8Array(body), {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="phan-tich-${safeName}-${day}.xlsx"`,
        },
      });
    }

    if (type === 'products') {
      const products = await dbRepository.getProducts(workspaceId, { includeDemo });
      const csv = generateCsv(products, [
        { key: 'title', label: 'Tên sản phẩm' },
        { key: 'brand', label: 'Thương hiệu' },
        { key: 'niche', label: 'Ngách (Niche)' },
        { key: 'category', label: 'Danh mục' },
        { key: 'market', label: 'Thị trường (ISO)' },
        { key: 'currency', label: 'Tiền tệ' },
        { key: 'salePrice', label: 'Giá bán quan sát' },
        { key: 'originalPrice', label: 'Giá gốc niêm yết' },
        { key: 'salesRank', label: 'Rank bán (R)' },
        { key: 'trendingRank', label: 'Trending Rank (TR)' },
        { key: 'reviewCount', label: 'Số lượng review' },
        { key: 'reviewRating', label: 'Điểm đánh giá' },
        { key: 'workflowState', label: 'Trạng thái nghiên cứu' },
        { key: 'dataMode', label: 'Chế độ dữ liệu (Data Mode)' },
        { key: 'url', label: 'Đường dẫn nguồn' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_products_${Date.now()}.csv"`,
        },
      });
    }

    if (type === 'ads') {
      const ads = await dbRepository.getAds(workspaceId, undefined, { includeDemo });
      const csv = generateCsv(ads, [
        { key: 'advertiserName', label: 'Nhà quảng cáo' },
        { key: 'platform', label: 'Nền tảng' },
        { key: 'country', label: 'Quốc gia (ISO)' },
        { key: 'format', label: 'Định dạng' },
        { key: 'headline', label: 'Tiêu đề' },
        { key: 'adCopy', label: 'Nội dung Copy' },
        { key: 'hookText', label: 'Hook phân tích' },
        { key: 'problemStated', label: 'Vấn đề nêu ra' },
        { key: 'benefitClaimed', label: 'Lợi ích tuyên bố' },
        { key: 'proofMechanism', label: 'Cơ chế bằng chứng tuyên bố' },
        { key: 'researcherNotes', label: 'Nhận định của Researcher' },
        { key: 'evidenceStatus', label: 'Trạng thái kiểm chứng' },
        { key: 'status', label: 'Trạng thái quan sát' },
        { key: 'dataMode', label: 'Chế độ dữ liệu (Data Mode)' },
        { key: 'landingUrl', label: 'Landing Page' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_ads_${Date.now()}.csv"`,
        },
      });
    }

    if (type === 'opportunities') {
      const products = await dbRepository.getProducts(workspaceId, { includeDemo });
      const scorecards = await dbRepository.getScorecards(workspaceId);
      const ranked = rankOpportunityCandidates(products, scorecards);

      const csv = generateCsv(ranked.allCandidates as unknown as Record<string, unknown>[], [
        { key: 'rank', label: 'Thứ hạng' },
        { key: 'productTitle', label: 'Sản phẩm' },
        { key: 'brand', label: 'Thương hiệu' },
        { key: 'market', label: 'Thị trường' },
        { key: 'currency', label: 'Tiền tệ' },
        { key: 'salePrice', label: 'Giá bán' },
        { key: 'opportunityScore', label: 'Điểm cơ hội (/5.0)' },
        { key: 'statusLabel', label: 'Trạng thái đánh giá' },
        { key: 'completenessPercent', label: 'Tiêu chí chấm điểm (%)' },
        { key: 'assessedBy', label: 'Người chấm' },
        { key: 'assessedAt', label: 'Thời điểm chấm' },
        { key: 'dataMode', label: 'Chế độ dữ liệu' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_opportunity_ranking_${Date.now()}.csv"`,
        },
      });
    }

    if (type === 'niche_trends') {
      const nicheFilter = searchParams.get('niche') || undefined;
      const topR = Number(searchParams.get('topR') || 50);
      const topTR = Number(searchParams.get('topTR') || 50);
      const [products, stores, ads, experiments, customNiches] = await Promise.all([
        dbRepository.getProducts(workspaceId, { includeDemo }),
        dbRepository.getStores(workspaceId),
        dbRepository.getAds(workspaceId, undefined, { includeDemo }),
        dbRepository.getExperiments(workspaceId, { includeDemo }),
        dbRepository.getNiches(workspaceId),
      ]);
      const radar = buildNicheRadar(products, stores, ads, experiments, {
        customNiches,
        thresholds: {
          topRankThreshold: Number.isFinite(topR) && topR >= 1 ? topR : 50,
          topTrendingThreshold: Number.isFinite(topTR) && topTR >= 1 ? topTR : 50,
        },
      });
      const rows = (nicheFilter ? radar.entries.filter((e) => e.niche === nicheFilter) : radar.entries).map((e) => ({
        niche: e.niche,
        storeName: e.storeName,
        title: e.product.title,
        signal: RANK_SIGNAL_META[e.metrics.signal]?.label || e.metrics.signal,
        rCurrent: e.metrics.rCurrent ?? '',
        r1: e.metrics.r1 ?? '',
        r3: e.metrics.r3 ?? '',
        r7: e.metrics.r7 ?? '',
        r14: e.metrics.r14 ?? '',
        rDelta7d: e.metrics.rDelta7d ?? '',
        trCurrent: e.metrics.trCurrent ?? '',
        tr1: e.metrics.tr1 ?? '',
        tr3: e.metrics.tr3 ?? '',
        tr7: e.metrics.tr7 ?? '',
        tr14: e.metrics.tr14 ?? '',
        trDelta7d: e.metrics.trDelta7d ?? '',
        salePrice: e.product.salePrice ?? '',
        currency: e.product.currency,
        linkedAdsCount: e.linkedAdsCount,
        linkedExperimentsCount: e.linkedExperimentsCount,
        rankScope: e.metrics.rankScope,
        rankSource: e.metrics.rankSource || '',
        url: e.product.url,
      }));
      const csv = generateCsv(rows, [
        { key: 'niche', label: 'Ngách (Niche)' },
        { key: 'storeName', label: 'Store' },
        { key: 'title', label: 'Sản phẩm' },
        { key: 'signal', label: 'Phân loại tín hiệu (R & TR)' },
        { key: 'rCurrent', label: 'Rank hiện tại (R)' },
        { key: 'r1', label: 'R1 (Hôm qua)' },
        { key: 'r3', label: 'R3 (3 ngày trước)' },
        { key: 'r7', label: 'R7 (7 ngày trước)' },
        { key: 'r14', label: 'R14 (14 ngày trước)' },
        { key: 'rDelta7d', label: 'Tăng bậc R (7 ngày)' },
        { key: 'trCurrent', label: 'Trending Rank hiện tại (TR)' },
        { key: 'tr1', label: 'TR1 (Hôm qua)' },
        { key: 'tr3', label: 'TR3 (3 ngày trước)' },
        { key: 'tr7', label: 'TR7 (7 ngày trước)' },
        { key: 'tr14', label: 'TR14 (14 ngày trước)' },
        { key: 'trDelta7d', label: 'Tăng bậc TR (7 ngày)' },
        { key: 'salePrice', label: 'Giá bán' },
        { key: 'currency', label: 'Tiền tệ' },
        { key: 'linkedAdsCount', label: 'Số mẫu Ads' },
        { key: 'linkedExperimentsCount', label: 'Số Campaign Test' },
        { key: 'rankScope', label: 'Phạm vi Rank' },
        { key: 'rankSource', label: 'Nguồn Rank' },
        { key: 'url', label: 'URL sản phẩm' },
      ]);

      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="crh_niche_trends_${Date.now()}.csv"`,
        },
      });
    }

    return NextResponse.json({ success: false, error: 'Loại xuất không hỗ trợ' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export const GET = withApi(GETHandler, { workspace: true });

export const OPTIONS = preflight;
