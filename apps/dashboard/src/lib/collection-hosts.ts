import { apiErrorMessage } from '@crh/shared';

/**
 * Makes sure the crawler may visit `host` (and its www. twin) before a job is queued for it.
 * The allowlist is company-wide, so only a global admin can extend it; anyone else gets a clear
 * reason instead of a job that would end up BLOCKED.
 */
export async function ensureCrawlHostAllowed(
  workspaceId: string,
  rawHost: string,
  canEditAllowlist: boolean
): Promise<{ ok: true; added: string[] } | { ok: false; reason: string }> {
  const bare = rawHost.trim().toLowerCase().replace(/^www\./, '');
  const wanted = [bare, `www.${bare}`];
  const cfg = await fetch(`/api/system/collection?workspaceId=${encodeURIComponent(workspaceId)}`)
    .then((r) => r.json())
    .catch(() => null);
  if (!cfg?.success || !cfg.data) return { ok: false, reason: 'Không đọc được danh sách tên miền được phép crawl.' };
  const allowed = new Set<string>([...(cfg.data.envHosts || []), ...(cfg.data.managedHosts || [])]);
  const missing = wanted.filter((h) => !allowed.has(h));
  if (missing.length === 0) return { ok: true, added: [] };
  if (!canEditAllowlist) {
    return { ok: false, reason: `${bare} chưa được phép crawl. Nhờ quản trị hệ thống thêm tên miền này ở Tiến trình Crawl.` };
  }
  const res = await fetch('/api/system/collection', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId, hosts: [...(cfg.data.managedHosts || []), ...missing] }),
  })
    .then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => null) }))
    .catch(() => ({ ok: false, body: null }));
  if (!res.ok || !res.body?.success) {
    return { ok: false, reason: `Không thêm được ${bare} vào danh sách crawl: ${apiErrorMessage(res.body?.error)}` };
  }
  return { ok: true, added: missing };
}
