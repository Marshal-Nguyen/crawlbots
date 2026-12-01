import { dbRepository } from '@crh/db';
import { withApi, currentUser } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

const envHosts = () => (process.env.CRH_ALLOWED_COLLECTION_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

async function state() {
  return {
    enabled: process.env.CRH_COLLECTION_ENABLED === 'true',
    envHosts: envHosts(),
    managedHosts: await dbRepository.getCollectionHosts(),
    autoRecrawlHours: Number(process.env.CRH_AUTO_RECRAWL_HOURS ?? 72),
    jsRenderFallbackEnabled: process.env.CRH_JS_RENDER_FALLBACK === 'true',
  };
}

export const GET = withApi(async () => Response.json({ success: true, data: await state() }));

/** Company-wide list of domains the crawler may visit. Only workspace admins may change it. */
export const PUT = withApi(async (req) => {
  // The list applies to every workspace, and any researcher can create a workspace they administer,
  // so workspace-admin is not enough: only a global admin may change it.
  if (currentUser().role !== 'admin') return apiError('ADMIN_REQUIRED', 'Chỉ quản trị hệ thống được thay đổi danh sách tên miền.', 403);
  const body = await req.json();
  if (!Array.isArray(body.hosts)) return apiError('INVALID_HOSTS', 'Danh sách tên miền không hợp lệ.', 400);
  const hosts = body.hosts.map((h: unknown) => String(h).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')).filter(Boolean);
  const invalid = hosts.filter((h: string) => !HOST.test(h));
  if (invalid.length) return apiError('INVALID_HOSTS', `Tên miền không hợp lệ: ${invalid.join(', ')}. Nhập tên miền chính xác, không dùng ký tự đại diện.`, 400);
  if (hosts.length > 200) return apiError('INVALID_HOSTS', 'Tối đa 200 tên miền.', 400);
  await dbRepository.setCollectionHosts(hosts);
  return Response.json({ success: true, data: await state() });
}, { workspace: true, admin: true });
