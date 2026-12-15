import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { dbRepository, getSql } from '@crh/db';
import { AdPlatform, DataMode, ExperimentSchema } from '@crh/shared';

export type ManagedAdSource = 'meta_ads' | 'tiktok_ads';

function deriveEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY || '';
  if (/^[0-9a-f]{64}$/i.test(raw)) return Buffer.from(raw, 'hex');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('ENCRYPTION_KEY_REQUIRED');
  }
  const devSeed = process.env.CRH_SESSION_SECRET || process.env.DATABASE_URL || 'crh-local-dev-key';
  return createHash('sha256').update(`crh-ads:${devSeed}`).digest();
}

export function encryptAdToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), encrypted.toString('base64')].join('.');
}

export function decryptAdToken(encoded: string): string {
  const [iv, tag, data] = encoded.split('.').map((v) => Buffer.from(v, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', deriveEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

export interface AdConnectionSummary {
  source: ManagedAdSource;
  account: string;
  scopes: string;
  lastSuccessAt: string | null;
  errorCode: string | null;
  status: 'connected' | 'degraded' | 'not_connected';
}

export async function getAdConnections(workspaceId: string): Promise<Record<ManagedAdSource, AdConnectionSummary>> {
  const rows = await getSql()`
    SELECT source, account, scopes, last_success_at, error_code
    FROM crh_connections
    WHERE workspace_id = ${workspaceId} AND source IN ('meta_ads', 'tiktok_ads')
  `;

  const build = (source: ManagedAdSource): AdConnectionSummary => {
    const row = rows.find((r: any) => r.source === source);
    if (!row) {
      return {
        source,
        account: '',
        scopes: '',
        lastSuccessAt: null,
        errorCode: null,
        status: 'not_connected',
      };
    }
    return {
      source,
      account: String(row.account || ''),
      scopes: String(row.scopes || ''),
      lastSuccessAt: row.last_success_at ? new Date(row.last_success_at).toISOString() : null,
      errorCode: row.error_code ? String(row.error_code) : null,
      status: row.error_code ? 'degraded' : 'connected',
    };
  };

  return {
    meta_ads: build('meta_ads'),
    tiktok_ads: build('tiktok_ads'),
  };
}

export async function verifyAndSaveAdConnection(params: {
  workspaceId: string;
  source: ManagedAdSource;
  accountId: string;
  accessToken: string;
}): Promise<{ account: string; currency?: string; accountName?: string }> {
  const { workspaceId, source, accessToken } = params;
  const cleanToken = accessToken.trim();
  if (!cleanToken) throw new Error('Thiếu Access Token.');

  let normalizedAccount = params.accountId.trim();
  let accountName = normalizedAccount;
  let currency: string | undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    if (source === 'meta_ads') {
      if (!normalizedAccount) throw new Error('Thiếu Meta Ad Account ID (vd: act_123456789).');
      if (!normalizedAccount.startsWith('act_')) normalizedAccount = `act_${normalizedAccount.replace(/\D/g, '')}`;
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(normalizedAccount)}?fields=name,currency,account_status&access_token=${encodeURIComponent(cleanToken)}`,
        { signal: controller.signal }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        throw new Error(json.error?.message || `Meta API từ chối kết nối (HTTP ${res.status}). Kiểm tra lại Ad Account ID và Access Token.`);
      }
      accountName = json.name ? `${json.name} (${normalizedAccount})` : normalizedAccount;
      currency = json.currency;
    } else {
      if (!normalizedAccount) throw new Error('Thiếu TikTok Advertiser ID.');
      normalizedAccount = normalizedAccount.replace(/\D/g, '');
      const res = await fetch(
        `https://business-api.tiktok.com/open_api/v1.3/advertiser/info/?advertiser_ids=${encodeURIComponent(JSON.stringify([normalizedAccount]))}`,
        {
          signal: controller.signal,
          headers: { 'Access-Token': cleanToken },
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.code !== 0) {
        throw new Error(json.message || `TikTok Business API từ chối kết nối (HTTP ${res.status}).`);
      }
      const info = json.data?.list?.[0];
      accountName = info?.name ? `${info.name} (${normalizedAccount})` : normalizedAccount;
      currency = info?.currency;
    }
  } finally {
    clearTimeout(timer);
  }

  const scopes = source === 'meta_ads' ? 'ads_read,ads_management' : 'ad.read,ad.manage';
  await getSql()`
    INSERT INTO crh_connections(workspace_id, source, account, encrypted_token, scopes, last_success_at, error_code)
    VALUES (${workspaceId}, ${source}, ${normalizedAccount}, ${encryptAdToken(cleanToken)}, ${scopes}, now(), null)
    ON CONFLICT(workspace_id, source)
    DO UPDATE SET account=excluded.account, encrypted_token=excluded.encrypted_token, scopes=excluded.scopes, last_success_at=now(), error_code=null
  `;

  return { account: normalizedAccount, currency, accountName };
}

export async function disconnectAdPlatform(workspaceId: string, source: ManagedAdSource) {
  await getSql()`DELETE FROM crh_connections WHERE workspace_id = ${workspaceId} AND source = ${source}`;
}

export interface SyncedCampaignMetric {
  externalCampaignId: string;
  campaignName: string;
  platform: 'meta' | 'tiktok';
  externalStatus: 'ACTIVE' | 'PAUSED' | 'ARCHIVED' | 'UNKNOWN';
  spend: number;
  impressions: number;
  clicks: number;
  ctr: number;
  cpc: number;
  orders: number;
  revenue: number;
  dailyBudget?: number;
  currency?: string;
}

export async function syncRemoteCampaigns(
  workspaceId: string,
  source: ManagedAdSource,
  actor = 'Ads API Sync'
): Promise<{ synced: number; created: number; updated: number; campaigns: SyncedCampaignMetric[] }> {
  const [conn] = await getSql()`SELECT * FROM crh_connections WHERE workspace_id = ${workspaceId} AND source = ${source}`;
  if (!conn) throw new Error(source === 'meta_ads' ? 'Chưa kết nối tài khoản Meta Ads.' : 'Chưa kết nối tài khoản TikTok Ads.');

  const token = decryptAdToken(conn.encrypted_token);
  const accountId = String(conn.account);
  const workspace = await dbRepository.getWorkspaceById(workspaceId);
  const defaultCurrency = workspace?.reportingCurrency || 'USD';
  const defaultMarket = workspace?.targetMarket || 'US';
  const metrics: SyncedCampaignMetric[] = [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    if (source === 'meta_ads') {
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(accountId)}/campaigns`);
      url.searchParams.set('access_token', token);
      url.searchParams.set('limit', '50');
      url.searchParams.set(
        'fields',
        'id,name,status,effective_status,daily_budget,insights.date_preset(last_30d){spend,impressions,clicks,ctr,cpc,actions,action_values}'
      );
      const res = await fetch(url.toString(), { signal: controller.signal });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) {
        await getSql()`UPDATE crh_connections SET error_code=${json.error?.code ? `META_${json.error.code}` : 'META_SYNC_FAILED'} WHERE workspace_id=${workspaceId} AND source=${source}`;
        throw new Error(json.error?.message || `Không đồng bộ được Meta Ads (HTTP ${res.status}).`);
      }

      for (const camp of Array.isArray(json.data) ? json.data : []) {
        const ins = camp.insights?.data?.[0] || {};
        const actions: any[] = Array.isArray(ins.actions) ? ins.actions : [];
        const actionValues: any[] = Array.isArray(ins.action_values) ? ins.action_values : [];
        const purchaseAction = actions.find((a) => ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'].includes(a.action_type));
        const purchaseValue = actionValues.find((a) => ['purchase', 'omni_purchase', 'offsite_conversion.fb_pixel_purchase'].includes(a.action_type));
        const rawStatus = String(camp.effective_status || camp.status || 'UNKNOWN').toUpperCase();
        const externalStatus =
          rawStatus === 'ACTIVE' ? 'ACTIVE' : rawStatus === 'PAUSED' ? 'PAUSED' : rawStatus === 'ARCHIVED' ? 'ARCHIVED' : 'UNKNOWN';

        metrics.push({
          externalCampaignId: String(camp.id),
          campaignName: String(camp.name || `Meta Campaign ${camp.id}`),
          platform: AdPlatform.META,
          externalStatus,
          spend: Number(ins.spend) || 0,
          impressions: Number(ins.impressions) || 0,
          clicks: Number(ins.clicks) || 0,
          ctr: Number(ins.ctr) || 0,
          cpc: Number(ins.cpc) || 0,
          orders: Number(purchaseAction?.value) || 0,
          revenue: Number(purchaseValue?.value) || 0,
          dailyBudget: camp.daily_budget ? Number(camp.daily_budget) / 100 : undefined,
          currency: defaultCurrency,
        });
      }
    } else {
      const endDate = new Date().toISOString().slice(0, 10);
      const startDate = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
      const url = new URL('https://business-api.tiktok.com/open_api/v1.3/report/integrated/get/');
      url.searchParams.set('advertiser_id', accountId);
      url.searchParams.set('report_type', 'BASIC');
      url.searchParams.set('data_level', 'AUCTION_CAMPAIGN');
      url.searchParams.set('dimensions', JSON.stringify(['campaign_id']));
      url.searchParams.set('metrics', JSON.stringify(['campaign_name', 'spend', 'impressions', 'clicks', 'ctr', 'cpc', 'complete_payment', 'total_complete_payment_rate']));
      url.searchParams.set('start_date', startDate);
      url.searchParams.set('end_date', endDate);
      url.searchParams.set('page_size', '50');

      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { 'Access-Token': token },
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.code !== 0) {
        await getSql()`UPDATE crh_connections SET error_code='TIKTOK_SYNC_FAILED' WHERE workspace_id=${workspaceId} AND source=${source}`;
        throw new Error(json.message || `Không đồng bộ được TikTok Ads (HTTP ${res.status}).`);
      }

      for (const row of Array.isArray(json.data?.list) ? json.data.list : []) {
        const m = row.metrics || {};
        const cid = String(row.dimensions?.campaign_id || '');
        if (!cid) continue;
        metrics.push({
          externalCampaignId: cid,
          campaignName: String(m.campaign_name || `TikTok Campaign ${cid}`),
          platform: AdPlatform.TIKTOK,
          externalStatus: 'ACTIVE',
          spend: Number(m.spend) || 0,
          impressions: Number(m.impressions) || 0,
          clicks: Number(m.clicks) || 0,
          ctr: Number(m.ctr) || 0,
          cpc: Number(m.cpc) || 0,
          orders: Number(m.complete_payment) || 0,
          // TikTok Marketing API v1.3: `total_complete_payment_rate` is monetary Total Complete Payment Value (revenue), not a % rate.
          revenue: Number(m.total_complete_payment_rate) || 0,
          currency: defaultCurrency,
        });
      }
    }
  } finally {
    clearTimeout(timer);
  }

  await getSql()`UPDATE crh_connections SET last_success_at=now(), error_code=null WHERE workspace_id=${workspaceId} AND source=${source}`;

  const existing = await dbRepository.getExperiments(workspaceId);
  let created = 0;
  let updated = 0;
  const now = new Date().toISOString();

  for (const camp of metrics) {
    const match = existing.find(
      (e) =>
        (e.externalCampaignId && e.externalCampaignId === camp.externalCampaignId) ||
        (e.campaignName && e.campaignName.toLowerCase() === camp.campaignName.toLowerCase() && e.adPlatform === camp.platform)
    );
    if (match) {
      await dbRepository.updateExperiment(
        match.id,
        {
          campaignName: camp.campaignName,
          externalCampaignId: camp.externalCampaignId,
          externalStatus: camp.externalStatus,
          currentSpend: camp.spend,
          currentOrders: camp.orders,
          currentRevenue: camp.revenue,
          impressions: camp.impressions,
          clicks: camp.clicks,
          ctr: camp.ctr,
          cpc: camp.cpc,
          dailyBudget: camp.dailyBudget ?? match.dailyBudget,
          lastSyncedAt: now,
          dataSource: source === 'meta_ads' ? 'Meta Marketing API (30d)' : 'TikTok Business API (30d)',
          dataMode: DataMode.COMPANY_ACCOUNT,
          status: camp.externalStatus === 'PAUSED' ? 'paused' : match.status === 'draft' ? 'testing' : match.status,
        },
        match.productId
      );
      updated++;
    } else {
      const parsed = ExperimentSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({
        workspaceId,
        productTitle: camp.campaignName,
        campaignName: camp.campaignName,
        externalCampaignId: camp.externalCampaignId,
        externalStatus: camp.externalStatus,
        hypothesis: `Đồng bộ trực tiếp từ ${source === 'meta_ads' ? 'Meta Ads Manager' : 'TikTok Ads Manager'} (30 ngày gần nhất).`,
        market: defaultMarket,
        adPlatform: camp.platform,
        maxBudget: Math.max(camp.spend * 1.5, (camp.dailyBudget || 50) * 7),
        dailyBudget: camp.dailyBudget,
        currency: camp.currency || defaultCurrency,
        targetCPA: camp.orders > 0 ? Math.round((camp.spend / camp.orders) * 100) / 100 : 25,
        targetROAS: 2.5,
        currentSpend: camp.spend,
        currentOrders: camp.orders,
        currentRevenue: camp.revenue,
        impressions: camp.impressions,
        clicks: camp.clicks,
        ctr: camp.ctr,
        cpc: camp.cpc,
        dataSource: source === 'meta_ads' ? 'Meta Marketing API (30d)' : 'TikTok Business API (30d)',
        lastSyncedAt: now,
        owner: actor,
        status: camp.externalStatus === 'PAUSED' ? 'paused' : 'testing',
        dataMode: DataMode.COMPANY_ACCOUNT,
        isDemo: false,
      });
      if (parsed.success) {
        await dbRepository.createExperiment(parsed.data);
        created++;
      }
    }
  }

  return { synced: metrics.length, created, updated, campaigns: metrics };
}

export async function toggleRemoteCampaignStatus(params: {
  workspaceId: string;
  source: ManagedAdSource;
  externalCampaignId: string;
  nextStatus: 'ACTIVE' | 'PAUSED';
}): Promise<void> {
  const { workspaceId, source, externalCampaignId, nextStatus } = params;
  const [conn] = await getSql()`SELECT * FROM crh_connections WHERE workspace_id = ${workspaceId} AND source = ${source}`;
  if (!conn) throw new Error('Chưa kết nối tài khoản Ads API cho nền tảng này.');
  const token = decryptAdToken(conn.encrypted_token);

  if (source === 'meta_ads') {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(externalCampaignId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ status: nextStatus, access_token: token }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      throw new Error(json.error?.message || `Không thể cập nhật trạng thái campaign Meta (HTTP ${res.status}).`);
    }
  } else {
    const res = await fetch('https://business-api.tiktok.com/open_api/v1.3/campaign/status/update/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Access-Token': token },
      body: JSON.stringify({
        advertiser_id: String(conn.account),
        campaign_ids: [externalCampaignId],
        operation_status: nextStatus === 'ACTIVE' ? 'ENABLE' : 'DISABLE',
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.code !== 0) {
      throw new Error(json.message || `Không thể cập nhật trạng thái campaign TikTok (HTTP ${res.status}).`);
    }
  }
}

/**
 * Pure CSV parser for Meta Ads Manager / TikTok Ads Manager exported campaign reports.
 */
export function parseAdsManagerCsv(
  csvText: string,
  platform: 'meta' | 'tiktok' | 'google'
): SyncedCampaignMetric[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitCsvLine = (line: string) => {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (...aliases: string[]) => headers.findIndex((h) => aliases.some((a) => h.includes(a)));

  const nameIdx = col('campaign name', 'tên chiến dịch', 'campaign');
  const idIdx = col('campaign id', 'id chiến dịch');
  const spendIdx = col('amount spent', 'số tiền đã chi', 'cost', 'spend', 'chi phí');
  const impIdx = col('impressions', 'lượt hiển thị');
  const clicksIdx = col('link clicks', 'clicks', 'lượt nhấp');
  const ordersIdx = col('purchases', 'results', 'conversions', 'complete payment', 'đơn hàng', 'kết quả');
  const revIdx = col('purchase conversion value', 'conversion value', 'revenue', 'doanh thu', 'total complete payment');

  const toNum = (v?: string) => {
    if (!v) return 0;
    const cleaned = v.replace(/[^0-9.,-]/g, '').replace(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const results: SyncedCampaignMetric[] = [];
  for (let i = 1; i < lines.length; i++) {
    const row = splitCsvLine(lines[i]);
    const campaignName = (nameIdx >= 0 ? row[nameIdx] : row[0])?.trim();
    if (!campaignName || /^total$/i.test(campaignName)) continue;

    const spend = spendIdx >= 0 ? toNum(row[spendIdx]) : 0;
    const impressions = impIdx >= 0 ? Math.round(toNum(row[impIdx])) : 0;
    const clicks = clicksIdx >= 0 ? Math.round(toNum(row[clicksIdx])) : 0;
    const orders = ordersIdx >= 0 ? Math.round(toNum(row[ordersIdx])) : 0;
    const revenue = revIdx >= 0 ? toNum(row[revIdx]) : 0;
    const ctr = impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
    const cpc = clicks > 0 ? Math.round((spend / clicks) * 100) / 100 : 0;

    results.push({
      externalCampaignId: (idIdx >= 0 && row[idIdx]) || `csv-${platform}-${i}`,
      campaignName,
      platform: platform === AdPlatform.TIKTOK ? AdPlatform.TIKTOK : AdPlatform.META,
      externalStatus: 'ACTIVE',
      spend,
      impressions,
      clicks,
      ctr,
      cpc,
      orders,
      revenue,
    });
  }
  return results;
}
