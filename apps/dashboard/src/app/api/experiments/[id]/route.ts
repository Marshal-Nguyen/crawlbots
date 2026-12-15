import { dbRepository } from '@crh/db';
import { ExperimentSchema } from '@crh/shared';
import { withApi, currentUser } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

export const PATCH = withApi(
  async (req, context) => {
    const { id } = await context.params;
    const body = await req.json();
    const previous = (await dbRepository.getExperiments(body.workspaceId)).find((record) => record.id === id);
    if (!previous) return apiError('NOT_FOUND', 'Không tìm thấy thử nghiệm trong workspace.', 404);
    const input = ExperimentSchema.omit({ id: true, workspaceId: true, createdAt: true, updatedAt: true })
      .partial()
      .safeParse(body);
    if (!input.success) return apiError('INVALID_EXPERIMENT', 'Dữ liệu thử nghiệm không hợp lệ.', 400);
    const targetProductId = input.data.productId ?? previous.productId;
    const updated = await dbRepository.updateExperiment(
      id,
      { ...input.data, owner: currentUser().name },
      targetProductId
    );
    const syncedProduct = targetProductId
      ? await dbRepository.getProductById(targetProductId, body.workspaceId)
      : null;
    return Response.json({ success: true, data: updated, syncedProduct });
  },
  { workspace: true }
);

export const DELETE = withApi(
  async (req, context) => {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const workspaceId = body.workspaceId || new URL(req.url).searchParams.get('workspaceId') || '';
    const ok = await dbRepository.deleteExperiment(id, workspaceId, currentUser().name);
    if (!ok) return apiError('NOT_FOUND', 'Không tìm thấy thử nghiệm trong workspace.', 404);
    return Response.json({ success: true });
  },
  { workspace: true }
);
