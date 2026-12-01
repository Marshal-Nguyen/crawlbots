import { withApi, preflight } from '../../../lib/auth';
import { apiError } from '../../../lib/api-error';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { CollectionJobSchema, JobState } from '@crh/shared';
import { isSafeExternalUrl } from '@crh/extraction';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const jobs = await dbRepository.getJobs(workspaceId);
    return NextResponse.json({ success: true, data: jobs, worker: await dbRepository.getWorkerHealth() });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    if (err?.message === 'QUEUE_FULL') return apiError('QUEUE_FULL', 'Hàng đợi đầy, hãy thử lại sau.', 429);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    if (!await dbRepository.getWorkspaceById(body.workspaceId)) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    if (body.action === 'retry_incomplete') {
      if (process.env.CRH_COLLECTION_ENABLED !== 'true') return apiError('COLLECTION_DISABLED', 'Thu thập tự động đang tắt trên máy chủ. Liên hệ quản trị hệ thống (CRH_COLLECTION_ENABLED).', 409);
      const result = await dbRepository.requeueIncompleteJobs(body.workspaceId);
      return NextResponse.json({ success: true, data: result });
    }
    const parsed = CollectionJobSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({ workspaceId:body.workspaceId,targetUrl:body.targetUrl,kind:body.kind,market:body.market,priority:1, domain: '', state: JobState.QUEUED, attemptCount: 0, maxAttempts: 3, isDemo: false, productId: body.productId || undefined, storeId: body.storeId || undefined });
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '), 400);
    }

    // SSRF Check upfront
    const urlCheck = isSafeExternalUrl(parsed.data.targetUrl);
    if (!urlCheck.safe) {
      return NextResponse.json(
        { success: false, error: { code: 'UNSAFE_URL', message: 'URL không phải địa chỉ HTTP(S) công khai an toàn.', requestId: crypto.randomUUID() } },
        { status: 400 }
      );
    }

    if (parsed.data.kind === 'ad_check') return apiError('UNSUPPORTED_JOB_KIND', 'Chưa hỗ trợ thu thập quảng cáo tự động.', 400);
    // Tell the researcher now, instead of leaving a job that can never run sitting in the queue.
    if (process.env.CRH_COLLECTION_ENABLED !== 'true') return apiError('COLLECTION_DISABLED', 'Thu thập tự động đang tắt trên máy chủ. Liên hệ quản trị hệ thống (CRH_COLLECTION_ENABLED).', 409);
    const host = new URL(parsed.data.targetUrl).hostname.toLowerCase();
    const envHosts = (process.env.CRH_ALLOWED_COLLECTION_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
    if (![...envHosts, ...await dbRepository.getCollectionHosts()].includes(host)) return apiError('DOMAIN_NOT_ALLOWED', `Tên miền ${host} chưa được phép thu thập. Quản trị viên thêm tên miền ở mục Đối thủ → Lịch sử crawl.`, 403);
    const job = await dbRepository.createJob({ ...parsed.data, domain: host });
    return NextResponse.json({ success: true, data: job }, { status: 201 });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    if (err?.message === 'QUEUE_FULL') return apiError('QUEUE_FULL', 'Hàng đợi đầy, hãy thử lại sau.', 429);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}


export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
