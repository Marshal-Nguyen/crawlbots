import { describe, it, expect } from 'vitest';
import { dbRepository } from '@crh/db';
import {
  AdPlatform,
  CreativeFormat,
  DataMode,
  EvidenceStatus,
  JobState,
  ObservationStatus,
  ProductSchema,
  ShopifyDetectionStatus,
  WorkspaceSchema,
  WorkspaceUpdateSchema,
} from '@crh/shared';

describe('Workspace Edit & Delete Management', () => {
  describe('WorkspaceUpdateSchema validation', () => {
    it('accepts valid partial updates, trims fields, normalizes market/currency, and deduplicates tags', () => {
      const parsed = WorkspaceUpdateSchema.safeParse({
        name: '  US Home Decor Q4  ',
        objective: '  Nghiên cứu ngách đèn ngủ  ',
        industry: '  Home & Living  ',
        targetMarket: 'gb',
        reportingCurrency: 'gbp',
        leadOwner: '  Minh Anh  ',
        tags: [' Q4 ', 'POD', 'Q4', 'Home'],
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data).toEqual({
          name: 'US Home Decor Q4',
          objective: 'Nghiên cứu ngách đèn ngủ',
          industry: 'Home & Living',
          targetMarket: 'GB',
          reportingCurrency: 'GBP',
          leadOwner: 'Minh Anh',
          tags: ['Q4', 'POD', 'Home'],
        });
      }
    });

    it('rejects empty name, >150-char name, >20 tags, unsupported market ("EU"), and unsupported currency', () => {
      expect(WorkspaceUpdateSchema.safeParse({ name: '   ' }).success).toBe(false);
      expect(WorkspaceUpdateSchema.safeParse({ name: 'A'.repeat(151) }).success).toBe(false);
      expect(
        WorkspaceUpdateSchema.safeParse({ tags: Array.from({ length: 21 }, (_, i) => `tag-${i}`) }).success
      ).toBe(false);
      expect(WorkspaceUpdateSchema.safeParse({ targetMarket: 'EU' }).success).toBe(false);
      expect(WorkspaceUpdateSchema.safeParse({ targetMarket: 'ZZ' }).success).toBe(false);
      expect(WorkspaceUpdateSchema.safeParse({ reportingCurrency: 'BTC' }).success).toBe(false);
    });
  });

  describe('Repository updateWorkspace', () => {
    it('updates workspace metadata, bumps updatedAt, logs audit, and preserves id/createdAt', async () => {
      const created = await dbRepository.createWorkspace(
        WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
          name: 'Original Project',
          targetMarket: 'US',
          reportingCurrency: 'USD',
        })
      );

      const updated = await dbRepository.updateWorkspace(
        created.id,
        {
          name: 'Renamed Project 2026',
          objective: 'Theo dõi đối thủ POD thú cưng',
          industry: 'POD Pets',
          targetMarket: 'AU',
          reportingCurrency: 'AUD',
          leadOwner: 'Lan Phương',
          tags: ['pod', 'pets'],
        },
        'Admin QA'
      );

      expect(updated).not.toBeNull();
      expect(updated!.id).toBe(created.id);
      expect(updated!.createdAt).toBe(created.createdAt);
      expect(updated!.name).toBe('Renamed Project 2026');
      expect(updated!.objective).toBe('Theo dõi đối thủ POD thú cưng');
      expect(updated!.industry).toBe('POD Pets');
      expect(updated!.targetMarket).toBe('AU');
      expect(updated!.reportingCurrency).toBe('AUD');
      expect(updated!.leadOwner).toBe('Lan Phương');
      expect(updated!.tags).toEqual(['pod', 'pets']);

      // Undefined keys in partial updates must not wipe existing fields
      const partial = await dbRepository.updateWorkspace(
        created.id,
        { name: 'Final Name', objective: undefined, industry: undefined },
        'Admin QA'
      );
      expect(partial?.name).toBe('Final Name');
      expect(partial?.objective).toBe('Theo dõi đối thủ POD thú cưng');
      expect(partial?.industry).toBe('POD Pets');

      const fetched = await dbRepository.getWorkspaceById(created.id);
      expect(fetched?.name).toBe('Final Name');

      const audits = await dbRepository.getAuditEvents(created.id);
      expect(audits.some((a) => a.action === 'UPDATE_WORKSPACE' && a.entityId === created.id)).toBe(true);

      // Clean up test workspace
      await dbRepository.deleteWorkspace(created.id);
    });

    it('returns null when updating a non-existent workspace', async () => {
      const updated = await dbRepository.updateWorkspace('00000000-0000-0000-0000-000000000000', {
        name: 'Ghost',
      });
      expect(updated).toBeNull();
    });
  });

  describe('Repository deleteWorkspace cascade & isolation', () => {
    it('deletes workspace and all scoped data without touching other workspaces', async () => {
      const wsKeep = await dbRepository.createWorkspace(
        WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
          name: 'Keep Workspace',
          targetMarket: 'US',
          reportingCurrency: 'USD',
        })
      );
      const wsDrop = await dbRepository.createWorkspace(
        WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
          name: 'Completed Heavy Project',
          targetMarket: 'GB',
          reportingCurrency: 'GBP',
        })
      );

      // Populate wsKeep
      const keepStore = await dbRepository.createStore({
        workspaceId: wsKeep.id,
        name: 'Keep Store',
        domain: 'keep-store.example',
        url: 'https://keep-store.example',
        shopifyStatus: ShopifyDetectionStatus.CONFIRMED,
        shopifyConfidence: 1,
        shopifyEvidence: [],
        targetMarkets: ['US'],
        currency: 'USD',
        socialChannels: {},
        tags: [],
        isArchived: false,
        isOwnStore: false,
        isDemo: false,
        dataMode: DataMode.USER_ENTERED,
      });
      const keepAd = await dbRepository.createAd({
        workspaceId: wsKeep.id,
        storeId: keepStore.id,
        platform: AdPlatform.META,
        advertiserName: 'Keep Brand',
        format: CreativeFormat.VIDEO,
        sourceUrl: 'https://keep-store.example/ad/1',
        country: 'US',
        status: ObservationStatus.OBSERVED_ACTIVE,
        evidenceStatus: EvidenceStatus.UNVERIFIED,
        isDemo: false,
        dataMode: DataMode.USER_ENTERED,
      });
      await dbRepository.updateAd(keepAd.id, { evidenceStatus: EvidenceStatus.VERIFIED }, 'QA');

      // Populate wsDrop across every single collection
      const dropNiche = await dbRepository.createNiche({
        workspaceId: wsDrop.id,
        name: 'Ceramic Mugs',
        keywords: ['ceramic mug'],
        targetMarkets: ['GB'],
      });
      const dropStore = await dbRepository.createStore({
        workspaceId: wsDrop.id,
        name: 'Drop Store',
        domain: 'drop-store.example',
        url: 'https://drop-store.example',
        shopifyStatus: ShopifyDetectionStatus.CONFIRMED,
        shopifyConfidence: 1,
        shopifyEvidence: [],
        targetMarkets: ['GB'],
        currency: 'GBP',
        socialChannels: {},
        tags: [],
        isArchived: false,
        isOwnStore: false,
        isDemo: false,
        dataMode: DataMode.USER_ENTERED,
      });
      const dropProduct = await dbRepository.createProduct(
        ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
          workspaceId: wsDrop.id,
          storeId: dropStore.id,
          title: 'Heavy Crawled Mug',
          url: 'https://drop-store.example/products/mug-1',
          market: 'GB',
          currency: 'GBP',
          salePrice: 24.99,
          category: 'Home',
          dataMode: DataMode.OBSERVED,
        })
      );
      const dropAd = await dbRepository.createAd({
        workspaceId: wsDrop.id,
        storeId: dropStore.id,
        productId: dropProduct.id,
        platform: AdPlatform.META,
        advertiserName: 'Drop Brand',
        format: CreativeFormat.IMAGE,
        sourceUrl: 'https://drop-store.example/ad/1',
        country: 'GB',
        status: ObservationStatus.OBSERVED_ACTIVE,
        evidenceStatus: EvidenceStatus.UNVERIFIED,
        isDemo: false,
        dataMode: DataMode.OBSERVED,
      });
      await dbRepository.updateAd(dropAd.id, { evidenceStatus: EvidenceStatus.VERIFIED }, 'QA');
      await dbRepository.saveScorecard(wsDrop.id, dropProduct.id, {
        demand: 4,
        margin: 4,
        sourcing: 4,
        differentiation: 3.5,
        creative: 4,
        risk: 4,
      });
      await dbRepository.saveCostScenario(wsDrop.id, dropProduct.id, {
        market: 'GB',
        currency: 'GBP',
        orderQuantity: 1,
        scenarioName: 'base',
        grossProductRevenue: 24.99,
        cogsPerUnit: 6,
        shippingChargedToCustomer: 0,
        discounts: 0,
        expectedRefundRatePercent: 3,
        taxRatePercent: 0,
        taxIncludedInGross: false,
        inboundShippingPerUnit: 1,
        fulfillmentFeePerOrder: 2,
        outboundShippingPerOrder: 3,
        packagingCostPerOrder: 0.5,
        paymentFeePercent: 2.9,
        paymentFeeFixed: 0.3,
        platformFeePercent: 0,
        otherVariableCost: 0,
        targetContributionMarginPercent: 20,
        isDemoOrTemplate: false,
        dataMode: DataMode.USER_ENTERED,
      });
      await dbRepository.createExperiment({
        workspaceId: wsDrop.id,
        productId: dropProduct.id,
        hypothesis: 'Test angle 1',
        market: 'GB',
        adPlatform: AdPlatform.META,
        maxBudget: 300,
        currency: 'GBP',
        targetCPA: 10,
        targetROAS: 2.5,
        currentSpend: 0,
        currentOrders: 0,
        currentRevenue: 0,
        attributionWindow: '7-day click',
        status: 'testing',
        isDemo: false,
        dataMode: DataMode.USER_ENTERED,
      });
      const dropJob = await dbRepository.createJob({
        workspaceId: wsDrop.id,
        targetUrl: 'https://drop-store.example/products/mug-1',
        domain: 'drop-store.example',
        kind: 'product_scrape',
        market: 'GB',
        state: JobState.QUEUED,
        priority: 1,
        attemptCount: 0,
        maxAttempts: 3,
        isDemo: false,
      });
      const claimedJob = await dbRepository.claimJob(dropJob.id);
      expect(claimedJob?.state).toBe(JobState.RUNNING);

      // Delete wsDrop
      const result = await dbRepository.deleteWorkspace(wsDrop.id);
      expect(result.deleted).toBe(true);
      expect(result.name).toBe('Completed Heavy Project');
      expect(result.deletedCounts.niches).toBe(1);
      expect(result.deletedCounts.stores).toBe(1);
      expect(result.deletedCounts.products).toBe(1);
      expect(result.deletedCounts.ads).toBe(1);
      expect(result.deletedCounts.experiments).toBe(1);
      expect(result.deletedCounts.jobs).toBe(1);
      expect(result.deletedCounts.scorecards).toBe(1);
      expect(result.deletedCounts.costScenarios).toBe(1);
      expect(result.deletedCounts.auditEvents).toBeGreaterThanOrEqual(1);

      // Verify wsDrop is completely gone
      expect(await dbRepository.getWorkspaceById(wsDrop.id)).toBeNull();
      expect(await dbRepository.getNicheById(dropNiche.id)).toBeNull();
      expect(await dbRepository.getStores(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getProducts(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getAds(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getAdVerificationHistory(dropAd.id)).toHaveLength(0);
      expect(await dbRepository.getExperiments(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getJobs(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getScorecards(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getCostScenarios(wsDrop.id)).toHaveLength(0);

      // Simulate an in-flight worker trying to commit crawl results for the deleted workspace
      await dbRepository.recordCollectionResult(claimedJob!, {
        url: 'https://drop-store.example/products/mug-1',
        title: 'Should Not Resurrect',
        salePrice: 19.99,
        currency: 'GBP',
      });
      await dbRepository.recordStoreCrawl(claimedJob!, 'GBP', [
        { url: 'https://drop-store.example/products/mug-2', title: 'Should Not Resurrect 2', salePrice: 29.99 },
      ]);
      expect(await dbRepository.getProducts(wsDrop.id)).toHaveLength(0);
      expect(await dbRepository.getJobs(wsDrop.id)).toHaveLength(0);

      // Simulate in-flight syncs attempting to insert into the deleted workspace
      await expect(
        dbRepository.createExperiment({
          workspaceId: wsDrop.id,
          hypothesis: 'Late Meta sync campaign',
          market: 'GB',
          adPlatform: AdPlatform.META,
          maxBudget: 100,
          currency: 'GBP',
          targetCPA: 10,
          targetROAS: 2,
          currentSpend: 0,
          currentOrders: 0,
          currentRevenue: 0,
          attributionWindow: '7-day click',
          status: 'testing',
          isDemo: false,
          dataMode: DataMode.USER_ENTERED,
        })
      ).rejects.toThrow('Workspace không tồn tại');
      await expect(
        dbRepository.createStore({
          workspaceId: wsDrop.id,
          name: 'Orphan Store',
          domain: 'orphan.example',
          url: 'https://orphan.example',
          shopifyStatus: ShopifyDetectionStatus.UNKNOWN,
          shopifyConfidence: 0,
          shopifyEvidence: [],
          targetMarkets: ['GB'],
          currency: 'GBP',
          socialChannels: {},
          tags: [],
          isArchived: false,
          isOwnStore: false,
          isDemo: false,
          dataMode: DataMode.USER_ENTERED,
        })
      ).rejects.toThrow('Workspace không tồn tại');
      await expect(
        dbRepository.saveScorecard(wsDrop.id, dropProduct.id, {
          demand: 4,
          margin: 4,
          sourcing: 4,
          differentiation: 4,
          creative: 4,
          risk: 4,
        })
      ).rejects.toThrow('Workspace không tồn tại');

      // Verify wsKeep was completely untouched
      expect(await dbRepository.getWorkspaceById(wsKeep.id)).not.toBeNull();
      expect(await dbRepository.getStores(wsKeep.id)).toHaveLength(1);
      expect(await dbRepository.getAds(wsKeep.id)).toHaveLength(1);
      expect(await dbRepository.getAdVerificationHistory(keepAd.id)).toHaveLength(1);

      // Deleting again returns deleted: false
      const secondDelete = await dbRepository.deleteWorkspace(wsDrop.id);
      expect(secondDelete.deleted).toBe(false);

      // Clean up wsKeep
      await dbRepository.deleteWorkspace(wsKeep.id);
    });
  });
});
