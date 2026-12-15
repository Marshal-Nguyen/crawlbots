import { withApi, preflight, currentUser } from '../../../lib/auth';
import { apiError } from '../../../lib/api-error';
import { NextResponse } from 'next/server';
import { dbRepository, type ProductsPageQuery } from '@crh/db';
import { ProductSchema, ResearchWorkflowState, resolveCurrentRank } from '@crh/shared';
import { classifyProductGroup, computeProductFacets, isAddOnListing, type OccasionId, type RecipientId } from '@crh/analysis';

const VALID_SORTS = new Set<NonNullable<ProductsPageQuery['sort']>>([
  'newest',
  'launch_newest',
  'tr_best',
  'r_best',
  'price_asc',
  'price_desc',
  'discount_desc',
  'variants_desc',
  'title_asc',
]);

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const market = searchParams.get('market') || undefined;
    const category = searchParams.get('category') || undefined;
    const search = searchParams.get('search') || undefined;

    const hasPagination = searchParams.has('page') || searchParams.has('limit');
    if (hasPagination && workspaceId) {
      const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1));
      const limit = Math.min(200, Math.max(1, Math.floor(Number(searchParams.get('limit')) || 48)));
      const storeIdRaw = searchParams.get('storeId') || undefined;
      const storeId = storeIdRaw && storeIdRaw !== 'ALL' ? storeIdRaw : undefined;
      const includeArchivedStores = searchParams.get('includeArchivedStores') === '1';
      const workflowStateRaw = searchParams.get('workflowState') || undefined;
      const workflowState = workflowStateRaw && workflowStateRaw !== 'ALL' ? workflowStateRaw : undefined;
      const marketParam = market && market !== 'ALL' ? market : undefined;
      const onlyDiscounted = searchParams.get('onlyDiscounted') === '1';
      const onlyWithVariants = searchParams.get('onlyWithVariants') === '1';
      const onlyRanked = searchParams.get('onlyRanked') === '1';
      const onlyShortlist = searchParams.get('onlyShortlist') === '1';
      const priceMinRaw = searchParams.get('priceMin');
      const priceMaxRaw = searchParams.get('priceMax');
      const priceMin = priceMinRaw !== null && priceMinRaw.trim() !== '' && Number.isFinite(Number(priceMinRaw)) ? Number(priceMinRaw) : null;
      const priceMax = priceMaxRaw !== null && priceMaxRaw.trim() !== '' && Number.isFinite(Number(priceMaxRaw)) ? Number(priceMaxRaw) : null;
      const sortRaw = searchParams.get('sort') || 'newest';
      const sort = VALID_SORTS.has(sortRaw as any) ? (sortRaw as NonNullable<ProductsPageQuery['sort']>) : 'newest';

      const groupRaw = searchParams.get('group') || undefined;
      const group = groupRaw && groupRaw !== 'ALL' ? groupRaw : undefined;
      const occasionRaw = searchParams.get('occasion') || undefined;
      const occasion = occasionRaw && occasionRaw !== 'ALL' ? (occasionRaw as OccasionId) : undefined;
      const recipientRaw = searchParams.get('recipient') || undefined;
      const recipient = recipientRaw && recipientRaw !== 'ALL' ? (recipientRaw as RecipientId) : undefined;
      const onlyPersonalised = searchParams.get('onlyPersonalised') === '1';
      const excludeAddOns = searchParams.get('excludeAddOns') !== '0';

      let excludeStoreIds: string[] | undefined;
      if (!includeArchivedStores && !storeId) {
        const wsStores = await dbRepository.getStores(workspaceId);
        const archived = wsStores.filter((s) => s.isArchived).map((s) => s.id);
        if (archived.length > 0) excludeStoreIds = archived;
      }

      const needsComputedFacets = Boolean(
        group || occasion || recipient || onlyPersonalised || onlyRanked || sort === 'r_best' || sort === 'tr_best'
      );
      if (!needsComputedFacets) {
        const pageResult = await dbRepository.getProductsPage(workspaceId, {
          page,
          limit,
          storeId,
          excludeStoreIds,
          market: marketParam,
          workflowState,
          search,
          onlyDiscounted,
          onlyWithVariants,
          onlyRanked,
          onlyShortlist,
          priceMin,
          priceMax,
          sort,
          includeDemo: false,
          excludeAddOns,
        });
        return NextResponse.json({
          success: true,
          data: pageResult.items,
          pagination: {
            page: pageResult.page,
            limit: pageResult.limit,
            total: pageResult.total,
            totalPages: pageResult.totalPages,
          },
        });
      }

      // Facet filters require JS classification rules; filter & paginate on server so only 1 page crosses the wire.
      const all = await dbRepository.getProducts(workspaceId, { includeDemo: false });
      const excludeSet = excludeStoreIds?.length ? new Set(excludeStoreIds) : null;
      const q = (search || '').trim().toLowerCase();
      let list = all.filter((p) => {
        if (excludeAddOns && isAddOnListing(p.title, p.category)) return false;
        if (storeId) {
          if (storeId === 'NONE' ? Boolean(p.storeId) : p.storeId !== storeId) return false;
        }
        if (excludeSet && p.storeId && excludeSet.has(p.storeId)) return false;
        if (marketParam && p.market.toLowerCase() !== marketParam.toLowerCase()) return false;
        if (workflowState && p.workflowState !== workflowState) return false;
        if (onlyDiscounted && !(p.originalPrice != null && p.salePrice != null && p.originalPrice > p.salePrice)) return false;
        if (onlyWithVariants && (p.variants?.length || 0) === 0) return false;
        if (onlyShortlist && (!p.workflowState || p.workflowState === ResearchWorkflowState.DISCOVERED || p.workflowState === ResearchWorkflowState.REJECT)) return false;
        if (onlyRanked) {
          const hasObs = (p.observations?.length ?? 0) > 0;
          const r = hasObs ? resolveCurrentRank(p.observations, 'salesRank').value : (p.salesRank ?? null);
          const tr = hasObs ? resolveCurrentRank(p.observations, 'trendingRank').value : (p.trendingRank ?? null);
          if (r === null && tr === null) return false;
        }
        if (priceMin !== null && !(p.salePrice != null && p.salePrice >= priceMin)) return false;
        if (priceMax !== null && !(p.salePrice != null && p.salePrice <= priceMax)) return false;
        if (group && classifyProductGroup(p.title, p.category) !== group) return false;
        if (occasion || recipient || onlyPersonalised) {
          const facets = computeProductFacets(p);
          if (occasion && !facets.occasions.includes(occasion)) return false;
          if (recipient && !facets.recipients.includes(recipient)) return false;
          if (onlyPersonalised && !facets.personalised) return false;
        }
        if (q) {
          const hit =
            p.title.toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q) ||
            (p.category || '').toLowerCase().includes(q) ||
            (p.storeName || '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      });

      const reliableRank = (p: (typeof list)[number], field: 'salesRank' | 'trendingRank') => {
        const hasObs = (p.observations?.length ?? 0) > 0;
        const val = hasObs ? resolveCurrentRank(p.observations, field).value : (p[field] ?? null);
        return typeof val === 'number' && Number.isFinite(val) && val >= 1 ? val : null;
      };
      const cmpAscNullLast = (a: number | null | undefined, b: number | null | undefined) => {
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        return a - b;
      };
      const cmpDescNullLast = (a: number | null | undefined, b: number | null | undefined) => {
        if (a == null && b == null) return 0;
        if (a == null) return 1;
        if (b == null) return -1;
        return b - a;
      };

      const updatedTs = (p: (typeof list)[number]) => Date.parse(p.observations?.[0]?.observedAt || p.updatedAt || '') || 0;
      const launchTs = (p: (typeof list)[number]) => {
        const parsed = Date.parse(p.sourcePublishedAt || '');
        return Number.isFinite(parsed) ? parsed : null;
      };
      const discountOf = (p: (typeof list)[number]) =>
        p.originalPrice && p.salePrice != null && p.originalPrice > p.salePrice ? 1 - p.salePrice / p.originalPrice : 0;

      list = [...list].sort((a, b) => {
        switch (sort) {
          case 'launch_newest':
            return cmpDescNullLast(launchTs(a), launchTs(b)) || updatedTs(b) - updatedTs(a);
          case 'tr_best':
            return cmpAscNullLast(reliableRank(a, 'trendingRank'), reliableRank(b, 'trendingRank')) || updatedTs(b) - updatedTs(a);
          case 'r_best':
            return cmpAscNullLast(reliableRank(a, 'salesRank'), reliableRank(b, 'salesRank')) || updatedTs(b) - updatedTs(a);
          case 'price_asc':
            return cmpAscNullLast(a.salePrice, b.salePrice);
          case 'price_desc':
            return cmpDescNullLast(a.salePrice, b.salePrice);
          case 'discount_desc':
            return discountOf(b) - discountOf(a);
          case 'variants_desc':
            return (b.variants?.length || 0) - (a.variants?.length || 0);
          case 'title_asc':
            return a.title.localeCompare(b.title, 'vi');
          case 'newest':
          default:
            return updatedTs(b) - updatedTs(a);
        }
      });

      const total = list.length;
      const totalPages = Math.max(1, Math.ceil(total / limit));
      const safePage = Math.min(page, totalPages);
      const items = list.slice((safePage - 1) * limit, safePage * limit);

      return NextResponse.json({
        success: true,
        data: items,
        pagination: { page: safePage, limit, total, totalPages },
      });
    }

    const products = await dbRepository.getProducts(workspaceId, { market, category, search, includeDemo: false });
    return NextResponse.json({ success: true, data: products });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    console.error('[api/products GET] failed:', err);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    if (!await dbRepository.getWorkspaceById(body.workspaceId)) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    const parsed = ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({...body,observations:[],dataMode:currentUser().sessionKind==='extension'?'observed':'user_entered'});
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '), 400);
    }
    if (parsed.data.storeId && !await dbRepository.getStoreById(parsed.data.storeId, parsed.data.workspaceId)) return apiError('STORE_WORKSPACE_MISMATCH', 'Store không thuộc workspace.', 403);
    const product = await dbRepository.createProduct(parsed.data,currentUser().sessionKind==='extension'?'extension':'manual',currentUser().name);
    return NextResponse.json({ success: true, data: product }, { status: 201 });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    console.error('[api/products POST] failed:', err);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}


export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
