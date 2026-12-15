import { getSql } from '@crh/db';
import { PLUGGABLE_PROVIDERS, type PluggableProviderMeta } from '@crh/connectors';
import { encryptAdToken, decryptAdToken } from './ad-platforms';

const SOURCE_PREFIX = 'api_key:';

export const ALLOWED_INTEGRATION_KEYS = new Set<string>(
  PLUGGABLE_PROVIDERS.flatMap((p) => p.envKeys)
);

export function isAllowedIntegrationKey(keyName: string): boolean {
  return ALLOWED_INTEGRATION_KEYS.has(keyName);
}

export function maskSecretValue(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= 8) return '••••••••';
  const tail = clean.slice(-4);
  return `••••••••${tail}`;
}

export interface KeySlotStatus {
  keyName: string;
  configured: boolean;
  source: 'ui' | 'env' | null;
  maskedHint: string | null;
  updatedAt: string | null;
}

export interface ProviderIntegrationStatus extends PluggableProviderMeta {
  configured: boolean;
  activeEnvKey: string | null;
  source: 'ui' | 'env' | null;
  maskedHint: string | null;
  keyStatuses: Record<string, KeySlotStatus>;
}

/**
 * Resolves an integration API key for a workspace:
 * 1. Encrypted UI-saved key in `crh_connections` (workspace-scoped, zero restart)
 * 2. Fallback to server environment variable (`process.env[keyName]`)
 */
export async function resolveWorkspaceIntegrationKey(
  workspaceId: string | null | undefined,
  keyName: string
): Promise<string | null> {
  if (!isAllowedIntegrationKey(keyName)) return null;

  if (workspaceId && process.env.DATABASE_URL) {
    try {
      const source = `${SOURCE_PREFIX}${keyName}`;
      const [row] = await getSql()`
        SELECT encrypted_token
        FROM crh_connections
        WHERE workspace_id = ${workspaceId} AND source = ${source}
      `;
      if (row?.encrypted_token) {
        const decrypted = decryptAdToken(row.encrypted_token).trim();
        if (decrypted) return decrypted;
      }
    } catch {
      // Fall back gracefully to server env if DB read/decrypt is unavailable
    }
  }

  return process.env[keyName]?.trim() || null;
}

export async function saveWorkspaceIntegrationKey(
  workspaceId: string,
  keyName: string,
  rawValue: string
): Promise<{ maskedHint: string }> {
  if (!isAllowedIntegrationKey(keyName)) {
    throw new Error('UNSUPPORTED_KEY');
  }
  const clean = rawValue.trim();
  if (clean.length < 4 || clean.length > 512) {
    throw new Error('INVALID_KEY_LENGTH');
  }
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_REQUIRED');
  }

  const source = `${SOURCE_PREFIX}${keyName}`;
  const maskedHint = maskSecretValue(clean);
  const encrypted = encryptAdToken(clean);

  await getSql()`
    INSERT INTO crh_connections(workspace_id, source, account, encrypted_token, scopes, last_success_at, error_code)
    VALUES (${workspaceId}, ${source}, ${maskedHint}, ${encrypted}, 'integration_key', now(), null)
    ON CONFLICT (workspace_id, source)
    DO UPDATE SET
      account = excluded.account,
      encrypted_token = excluded.encrypted_token,
      last_success_at = now(),
      error_code = null
  `;

  return { maskedHint };
}

export async function deleteWorkspaceIntegrationKey(
  workspaceId: string,
  keyName: string
): Promise<void> {
  if (!isAllowedIntegrationKey(keyName)) {
    throw new Error('UNSUPPORTED_KEY');
  }
  if (!process.env.DATABASE_URL) return;
  const source = `${SOURCE_PREFIX}${keyName}`;
  await getSql()`
    DELETE FROM crh_connections
    WHERE workspace_id = ${workspaceId} AND source = ${source}
  `;
}

/**
 * Copies already-configured integration API keys from workspaces that the creator
 * already administers into a newly created workspace (tenant-safe inheritance).
 */
export async function copyAdminIntegrationKeysToWorkspace(
  adminWorkspaceIds: string[],
  targetWorkspaceId: string
): Promise<number> {
  if (!process.env.DATABASE_URL || !adminWorkspaceIds.length || !targetWorkspaceId) return 0;
  try {
    const rows = await getSql()`
      SELECT DISTINCT ON (source) source, account, encrypted_token, scopes
      FROM crh_connections
      WHERE workspace_id = ANY(${adminWorkspaceIds})
        AND source LIKE ${`${SOURCE_PREFIX}%`}
      ORDER BY source, last_success_at DESC NULLS LAST
    `;
    let copied = 0;
    for (const row of rows) {
      const keyName = String(row.source || '').slice(SOURCE_PREFIX.length);
      if (!isAllowedIntegrationKey(keyName) || !row.encrypted_token) continue;
      await getSql()`
        INSERT INTO crh_connections(workspace_id, source, account, encrypted_token, scopes, last_success_at, error_code)
        VALUES (${targetWorkspaceId}, ${row.source}, ${row.account}, ${row.encrypted_token}, ${row.scopes || 'integration_key'}, now(), null)
        ON CONFLICT (workspace_id, source) DO NOTHING
      `;
      copied++;
    }
    return copied;
  } catch {
    return 0;
  }
}

export async function getWorkspaceIntegrationStatus(
  workspaceId: string | null | undefined
): Promise<ProviderIntegrationStatus[]> {
  const uiSavedMap = new Map<string, { maskedHint: string; updatedAt: string | null }>();

  if (workspaceId && process.env.DATABASE_URL) {
    try {
      const rows = await getSql()`
        SELECT source, account, last_success_at
        FROM crh_connections
        WHERE workspace_id = ${workspaceId} AND source LIKE ${`${SOURCE_PREFIX}%`}
      `;
      for (const row of rows) {
        const keyName = String(row.source || '').slice(SOURCE_PREFIX.length);
        if (isAllowedIntegrationKey(keyName)) {
          uiSavedMap.set(keyName, {
            maskedHint: String(row.account || '••••••••'),
            updatedAt: row.last_success_at ? new Date(String(row.last_success_at)).toISOString() : null,
          });
        }
      }
    } catch {
      // Fallback safely to env inspection only
    }
  }

  return PLUGGABLE_PROVIDERS.map((provider) => {
    const keyStatuses: Record<string, KeySlotStatus> = {};
    for (const keyName of provider.envKeys) {
      const uiEntry = uiSavedMap.get(keyName);
      const envRaw = process.env[keyName]?.trim();
      if (uiEntry) {
        keyStatuses[keyName] = {
          keyName,
          configured: true,
          source: 'ui',
          maskedHint: uiEntry.maskedHint,
          updatedAt: uiEntry.updatedAt,
        };
      } else if (envRaw) {
        keyStatuses[keyName] = {
          keyName,
          configured: true,
          source: 'env',
          maskedHint: maskSecretValue(envRaw),
          updatedAt: null,
        };
      } else {
        keyStatuses[keyName] = {
          keyName,
          configured: false,
          source: null,
          maskedHint: null,
          updatedAt: null,
        };
      }
    }

    const activeSlot =
      provider.keyMode === 'pair'
        ? provider.envKeys.every((k) => keyStatuses[k]?.configured)
          ? keyStatuses[provider.envKeys[0]!]
          : null
        : provider.envKeys.map((k) => keyStatuses[k]).find((s) => s?.configured) || null;

    return {
      ...provider,
      configured: Boolean(activeSlot?.configured),
      activeEnvKey: activeSlot?.keyName || null,
      source: activeSlot?.source || null,
      maskedHint: activeSlot?.maskedHint || null,
      keyStatuses,
    };
  });
}

export async function testIntegrationKey(
  keyName: string,
  secretValue: string
): Promise<{ ok: boolean; message: string }> {
  const key = secretValue.trim();
  if (!key) return { ok: false, message: 'Chưa có key để kiểm tra.' };

  try {
    if (keyName === 'SERPER_API_KEY') {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: 'shopify store', num: 1 }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return { ok: true, message: 'Kết nối Serper thành công — sẵn sàng tìm store tự động trên Google!' };
      return {
        ok: false,
        message:
          res.status === 401 || res.status === 403
            ? 'Key Serper không hợp lệ hoặc đã hết lượt miễn phí (HTTP 401/403).'
            : `Serper trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'TAVILY_API_KEY') {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: key, query: 'shopify store', max_results: 1 }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return { ok: true, message: 'Kết nối Tavily thành công — sẵn sàng tìm store tự động!' };
      return {
        ok: false,
        message:
          res.status === 401 || res.status === 403
            ? 'Key Tavily không hợp lệ hoặc hết hạn mức (HTTP 401/403).'
            : `Tavily trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'META_AD_LIBRARY_ACCESS_TOKEN') {
      const url = new URL('https://graph.facebook.com/v21.0/ads_archive');
      url.searchParams.set('search_terms', 'pet');
      url.searchParams.set('ad_reached_countries', '["US"]');
      url.searchParams.set('ad_active_status', 'ACTIVE');
      url.searchParams.set('fields', 'id');
      url.searchParams.set('limit', '1');
      url.searchParams.set('access_token', key);
      const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
      if (res.ok) return { ok: true, message: 'Kết nối Meta Ad Library API thành công!' };
      const errBody = await res.json().catch(() => null);
      const fbMsg = errBody?.error?.message ? ` (${errBody.error.message.slice(0, 120)})` : '';
      return { ok: false, message: `Meta API từ chối token (HTTP ${res.status})${fbMsg}.` };
    }

    if (keyName === 'GEMINI_API_KEY') {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) return { ok: true, message: 'Kết nối Google Gemini API thành công!' };
      return {
        ok: false,
        message:
          res.status === 400 || res.status === 403
            ? 'Gemini API Key không hợp lệ hoặc chưa bật Generative Language API.'
            : `Gemini API trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'OPENAI_API_KEY') {
      const res = await fetch('https://api.openai.com/v1/models?limit=1', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return { ok: true, message: 'Kết nối OpenAI API thành công!' };
      return {
        ok: false,
        message:
          res.status === 401
            ? 'OpenAI API Key không hợp lệ (HTTP 401).'
            : `OpenAI API trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'ETSY_API_KEY') {
      const res = await fetch('https://openapi.etsy.com/v3/application/openapi-ping', {
        headers: { 'x-api-key': key },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return { ok: true, message: 'Kết nối Etsy Open API v3 thành công — sẵn sàng săn listing quà tặng & POD đang trend!' };
      return {
        ok: false,
        message:
          res.status === 401 || res.status === 403
            ? 'Etsy API Key không hợp lệ hoặc thiếu định dạng keystring:shared_secret (HTTP 401/403).'
            : `Etsy API trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'SERPAPI_API_KEY') {
      const res = await fetch(`https://serpapi.com/account.json?api_key=${encodeURIComponent(key)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const acct = await res.json().catch(() => null);
        const left = typeof acct?.total_searches_left === 'number' ? ` (còn ${acct.total_searches_left} lượt)` : '';
        return { ok: true, message: `Kết nối SerpApi thành công${left} — sẵn sàng kéo Google Trends Breakout!` };
      }
      return {
        ok: false,
        message:
          res.status === 401 || res.status === 403
            ? 'SerpApi Key không hợp lệ (HTTP 401/403).'
            : `SerpApi trả về HTTP ${res.status}.`,
      };
    }

    if (keyName === 'APIFY_API_TOKEN') {
      const res = await fetch('https://api.apify.com/v2/users/me', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const me = await res.json().catch(() => null);
        const username = me?.data?.username ? ` (@${me.data.username})` : '';
        return { ok: true, message: `Kết nối Apify thành công${username} — sẵn sàng quét TikTok & lô lớn Meta Ads!` };
      }
      return {
        ok: false,
        message:
          res.status === 401 || res.status === 403
            ? 'Apify API Token không hợp lệ (HTTP 401/403).'
            : `Apify API trả về HTTP ${res.status}.`,
      };
    }

    return { ok: true, message: 'Đã lưu key (nhà cung cấp này chưa hỗ trợ ping thử tự động).' };
  } catch (err) {
    return {
      ok: false,
      message: `Không kết nối được máy chủ nhà cung cấp (${err instanceof Error ? err.message : 'timeout'}).`,
    };
  }
}
