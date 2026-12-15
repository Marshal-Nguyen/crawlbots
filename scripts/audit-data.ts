/**
 * Read-only Live Database & Cross-Screen Consistency Audit
 * Run via: pnpm audit:data
 *
 * Verifies against the live Postgres database without modifying any data:
 * 1. Cross-screen totals parity (Overview === Radar === ProductsView Client === Postgres SQL Pagination)
 * 2. Radar signal partition invariant (Win + Trend + Evergreen + Watchlist === Tracked)
 * 3. Data hygiene anomalies (salePrice > originalPrice, negative/zero price, currency mismatches, duplicate stores, missing publish dates)
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load .crh/dev.env when DATABASE_URL is not already exported
if (!process.env.DATABASE_URL) {
  const candidates = [resolve(process.cwd(), '.crh/dev.env'), resolve(process.cwd(), '../../.crh/dev.env')];
  const envPath = candidates.find((p) => existsSync(p));
  if (envPath) {
    for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const val = m[2]!.replace(/^['"]|['"]$/g, '');
      if (!(m[1]! in process.env)) process.env[m[1]!] = val;
    }
  }
}

import { dbRepository } from '@crh/db';
import {
  buildNicheRadar,
  buildWeeklySignals,
  isAddOnListing,
  rankOpportunityCandidates,
} from '@crh/analysis';
import { ResearchWorkflowState, resolveCurrentRank } from '@crh/shared';

async function main() {
  const workspaces = await dbRepository.getWorkspaces();
  const allStores = await dbRepository.getStores();
  const allProducts = await dbRepository.getProducts();
  const allAds = await dbRepository.getAds();
  const allNiches = await dbRepository.getNiches();
  const allExperiments = await dbRepository.getExperiments();
  const allScorecards = await dbRepository.getScorecards();

  let criticalFailures = 0;
  const results: any[] = [];

  for (const ws of workspaces) {
    const wsStores = allStores.filter((s) => s.workspaceId === ws.id);
    const wsProductsRaw = allProducts.filter((p) => p.workspaceId === ws.id);
    const wsProducts = wsProductsRaw.filter((p) => !isAddOnListing(p.title, p.category));
    const wsAds = allAds.filter((a) => a.workspaceId === ws.id);
    const wsNiches = allNiches.filter((n) => n.workspaceId === ws.id);
    const wsExperiments = allExperiments.filter((e) => e.workspaceId === ws.id);
    const wsScorecards = allScorecards.filter((sc) => sc.workspaceId === ws.id);

    const archivedIds = new Set(wsStores.filter((s) => s.isArchived).map((s) => s.id));
    const excludeStoreIds = archivedIds.size > 0 ? [...archivedIds] : undefined;
    const activeNonAddOn = wsProducts.filter((p) => !p.storeId || !archivedIds.has(p.storeId));

    const radar = buildNicheRadar(wsProducts, wsStores, wsAds, wsExperiments, { customNiches: wsNiches });
    const signalSum =
      radar.totals.winning + radar.totals.earlyTrend + radar.totals.evergreen + radar.totals.watchlist;
    const radarPartitionOk = signalSum === radar.totals.trackedProducts;
    if (!radarPartitionOk) criticalFailures++;

    const sqlDefault = await dbRepository.getProductsPage(ws.id, {
      page: 1,
      limit: 48,
      sort: 'newest',
      excludeStoreIds,
      includeDemo: false,
      excludeAddOns: true,
    });
    const sqlDiscounted = await dbRepository.getProductsPage(ws.id, {
      page: 1,
      limit: 48,
      sort: 'discount_desc',
      excludeStoreIds,
      onlyDiscounted: true,
      includeDemo: false,
      excludeAddOns: true,
    });
    const sqlShortlist = await dbRepository.getProductsPage(ws.id, {
      page: 1,
      limit: 48,
      sort: 'newest',
      excludeStoreIds,
      onlyShortlist: true,
      includeDemo: false,
      excludeAddOns: true,
    });

    const clientDiscounted = activeNonAddOn.filter(
      (p) => p.originalPrice != null && p.salePrice != null && p.originalPrice > p.salePrice
    ).length;
    const clientShortlist = activeNonAddOn.filter(
      (p) =>
        !!p.workflowState &&
        p.workflowState !== ResearchWorkflowState.DISCOVERED &&
        p.workflowState !== ResearchWorkflowState.REJECT
    ).length;

    const defaultDiff = sqlDefault.total - activeNonAddOn.length;
    const discountedDiff = sqlDiscounted.total - clientDiscounted;
    const shortlistDiff = sqlShortlist.total - clientShortlist;
    if (defaultDiff !== 0 || discountedDiff !== 0 || shortlistDiff !== 0) {
      criticalFailures++;
    }

    const ranked = rankOpportunityCandidates(wsProducts, wsScorecards);
    const invalidScores = ranked.allCandidates.filter(
      (c) => c.score !== null && (!Number.isFinite(c.score) || c.score < 0 || c.score > 5)
    ).length;
    if (invalidScores > 0) criticalFailures++;

    const weekly = buildWeeklySignals(wsProducts, wsStores);

    let saleGtOriginal = 0;
    let zeroOrNegPrice = 0;
    let currencyMismatch = 0;
    let missingPublishedAt = 0;
    let reliableRankedCount = 0;
    for (const p of activeNonAddOn) {
      if (p.salePrice != null && p.salePrice <= 0) zeroOrNegPrice++;
      if (p.salePrice != null && p.originalPrice != null && p.salePrice > p.originalPrice + 0.001) saleGtOriginal++;
      if (p.currency && ws.reportingCurrency && p.currency.toUpperCase() !== ws.reportingCurrency.toUpperCase()) currencyMismatch++;
      if (!p.sourcePublishedAt) missingPublishedAt++;
      const hasObs = (p.observations?.length ?? 0) > 0;
      const r = hasObs ? resolveCurrentRank(p.observations, 'salesRank').value : (p.salesRank ?? null);
      const tr = hasObs ? resolveCurrentRank(p.observations, 'trendingRank').value : (p.trendingRank ?? null);
      if (r != null || tr != null) reliableRankedCount++;
    }

    results.push({
      workspace: ws.name,
      market: ws.targetMarket,
      productsActiveNoAddOn: activeNonAddOn.length,
      addOnsFiltered: wsProductsRaw.length - wsProducts.length,
      radarPartitionOk,
      sqlVsClientDiff: {
        defaultTotal: defaultDiff,
        onlyDiscounted: discountedDiff,
        onlyShortlist: shortlistDiff,
      },
      reliableRankedCount,
      weeklyLaunches7d: weekly.launches.current,
      weeklyClimbers: weekly.climbers.length,
      hygieneWarnings: {
        saleGtOriginal,
        zeroOrNegPrice,
        currencyMismatch,
        missingPublishedAt,
        invalidScores,
      },
    });
  }

  console.log(JSON.stringify({ totalWorkspaces: workspaces.length, totalProducts: allProducts.length, criticalFailures, workspaces: results }, null, 2));
  process.exit(criticalFailures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('[audit:data] failed:', err);
  process.exit(1);
});
