import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { AdPlatform, DataMode, ExperimentSchema } from '@crh/shared';
import { withApi, currentUser, preflight } from '../../../../../lib/auth';
import { apiError } from '../../../../../lib/api-error';
import {
  parseAdsManagerCsv,
  syncRemoteCampaigns,
  toggleRemoteCampaignStatus,
  type ManagedAdSource,
} from '../../../../../lib/ad-platforms';

function parseSource(raw: unknown): ManagedAdSource | null {
  if (raw === 'meta_ads' || raw === 'meta') return 'meta_ads';
  if (raw === 'tiktok_ads' || raw === 'tiktok') return 'tiktok_ads';
  return null;
}

export const POST = withApi(
  async (req) => {
    try {
      const body = await req.json();
      const workspaceId = String(body.workspaceId || '');
      const actor = currentUser()?.name || 'Ads Sync';

      // Action A: Import CSV report from Meta/TikTok/Google Ads Manager
      if (body.mode === 'csv') {
        const platform =
          body.platform === AdPlatform.TIKTOK
            ? AdPlatform.TIKTOK
            : body.platform === AdPlatform.GOOGLE
              ? AdPlatform.GOOGLE
              : AdPlatform.META;
        const rows = parseAdsManagerCsv(String(body.csvText || ''), platform);
        if (!rows.length) {
          return apiError('INVALID_CSV', 'Không đọc được dòng chiến dịch nào từ CSV. Đảm bảo có cột Campaign Name và Amount Spent/Spend.', 400);
        }
        const workspace = await dbRepository.getWorkspaceById(workspaceId);
        const existing = await dbRepository.getExperiments(workspaceId);
        const currency = String(body.currency || workspace?.reportingCurrency || 'VND').toUpperCase();
        const market = String(body.market || workspace?.targetMarket || 'VN').toUpperCase();
        const now = new Date().toISOString();
        let created = 0;
        let updated = 0;

        for (const r of rows) {
          const match = existing.find(
            (e) =>
              (e.externalCampaignId && e.externalCampaignId === r.externalCampaignId) ||
              (e.campaignName && e.campaignName.toLowerCase() === r.campaignName.toLowerCase())
          );
          if (match) {
            await dbRepository.updateExperiment(
              match.id,
              {
                currentSpend: r.spend,
                currentOrders: r.orders,
                currentRevenue: r.revenue,
                impressions: r.impressions,
                clicks: r.clicks,
                ctr: r.ctr,
                cpc: r.cpc,
                lastSyncedAt: now,
                dataSource: `${platform.toUpperCase()} CSV Report`,
              },
              match.productId
            );
            updated++;
          } else {
            const parsed = ExperimentSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({
              workspaceId,
              productTitle: r.campaignName,
              campaignName: r.campaignName,
              externalCampaignId: r.externalCampaignId,
              hypothesis: `Nhập báo cáo hiệu quả từ ${platform.toUpperCase()} Ads Manager CSV.`,
              market,
              adPlatform: platform,
              maxBudget: Math.max(r.spend * 1.3, 100),
              currency,
              targetCPA: r.orders > 0 ? Math.round((r.spend / r.orders) * 100) / 100 : 25,
              targetROAS: 2.5,
              currentSpend: r.spend,
              currentOrders: r.orders,
              currentRevenue: r.revenue,
              impressions: r.impressions,
              clicks: r.clicks,
              ctr: r.ctr,
              cpc: r.cpc,
              dataSource: `${platform.toUpperCase()} CSV Report`,
              lastSyncedAt: now,
              owner: actor,
              status: 'testing',
              dataMode: DataMode.USER_ENTERED,
              isDemo: false,
            });
            if (parsed.success) {
              await dbRepository.createExperiment(parsed.data);
              created++;
            }
          }
        }
        return NextResponse.json({
          success: true,
          data: { synced: rows.length, created, updated, experiments: await dbRepository.getExperiments(workspaceId) },
        });
      }

      // Action B: Live API Sync from connected Meta or TikTok Ad Account
      const source = parseSource(body.source || body.platform);
      if (!source) return apiError('VALIDATION_ERROR', 'Cần chọn nền tảng meta_ads hoặc tiktok_ads.', 400);
      const result = await syncRemoteCampaigns(workspaceId, source, actor);
      return NextResponse.json({
        success: true,
        data: { ...result, experiments: await dbRepository.getExperiments(workspaceId) },
      });
    } catch (err) {
      return apiError('AD_SYNC_ERROR', err instanceof Error ? err.message : 'Đồng bộ chiến dịch thất bại.', 400);
    }
  },
  { workspace: true }
);

export const PATCH = withApi(
  async (req) => {
    try {
      const body = await req.json();
      const workspaceId = String(body.workspaceId || '');
      const experimentId = String(body.experimentId || '');
      const nextStatus = body.status === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';
      const exp = (await dbRepository.getExperiments(workspaceId)).find((e) => e.id === experimentId);
      if (!exp || !exp.externalCampaignId) {
        return apiError('NOT_LINKED', 'Chiến dịch này chưa liên kết với Campaign ID trên Meta/TikTok.', 400);
      }
      const source = parseSource(exp.adPlatform);
      if (!source) return apiError('UNSUPPORTED_PLATFORM', 'Chỉ hỗ trợ bật/tắt trực tiếp chiến dịch Meta hoặc TikTok.', 400);

      await toggleRemoteCampaignStatus({
        workspaceId,
        source,
        externalCampaignId: exp.externalCampaignId,
        nextStatus,
      });

      const updated = await dbRepository.updateExperiment(
        exp.id,
        {
          externalStatus: nextStatus,
          status: nextStatus === 'ACTIVE' ? 'testing' : 'paused',
          lastSyncedAt: new Date().toISOString(),
        },
        exp.productId
      );
      return NextResponse.json({ success: true, data: updated });
    } catch (err) {
      return apiError('CAMPAIGN_CONTROL_ERROR', err instanceof Error ? err.message : 'Không thể thay đổi trạng thái chiến dịch.', 400);
    }
  },
  { workspace: true }
);

export const OPTIONS = preflight;
