import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { WorkspaceUpdateSchema } from '@crh/shared';
import { withApi, preflight, currentUser } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

function checkWorkspaceAccess(workspaceId: string, requireAdmin: boolean) {
  const principal = currentUser();
  const membership = principal.memberships.find((m) => m.workspaceId === workspaceId);
  if (!membership) {
    return { error: apiError('FORBIDDEN', 'Bạn không có quyền truy cập workspace này.', 403), principal };
  }
  if (requireAdmin) {
    if (principal.role === 'viewer' || membership.role === 'viewer') {
      return { error: apiError('READ_ONLY', 'Tài khoản chỉ có quyền xem.', 403), principal };
    }
    if (membership.role !== 'admin') {
      return {
        error: apiError('ADMIN_REQUIRED', 'Chỉ quản trị viên workspace mới có quyền chỉnh sửa hoặc xóa workspace.', 403),
        principal,
      };
    }
  }
  return { error: null, principal };
}

export const GET = withApi(
  async (_req: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const workspace = await dbRepository.getWorkspaceById(id);
    if (!workspace) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    const { error } = checkWorkspaceAccess(id, false);
    if (error) return error;
    return NextResponse.json({ success: true, data: workspace });
  },
  { workspace: false }
);

export const PATCH = withApi(
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const existing = await dbRepository.getWorkspaceById(id);
    if (!existing) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);

    const { error, principal } = checkWorkspaceAccess(id, true);
    if (error) return error;

    const body = await req.json();
    const parsed = WorkspaceUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        'INVALID_WORKSPACE',
        parsed.error.issues[0]?.message || 'Thông tin cập nhật workspace không hợp lệ.',
        400
      );
    }

    const updates = Object.fromEntries(
      Object.entries(parsed.data).filter(([, value]) => value !== undefined)
    );
    if (Object.keys(updates).length === 0) {
      return apiError('NOTHING_TO_UPDATE', 'Không có thay đổi hợp lệ để cập nhật.', 400);
    }

    const updated = await dbRepository.updateWorkspace(id, updates, principal.name);
    if (!updated) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    return NextResponse.json({ success: true, data: updated });
  },
  { workspace: false }
);

export const DELETE = withApi(
  async (req: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const existing = await dbRepository.getWorkspaceById(id);
    if (!existing) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);

    const { error, principal } = checkWorkspaceAccess(id, true);
    if (error) return error;

    if (principal.sessionKind === 'extension') {
      return apiError('BROWSER_SESSION_REQUIRED', 'Chỉ hỗ trợ xóa workspace trực tiếp trên trình duyệt.', 403);
    }

    const body = await req.json();
    if (typeof body?.confirmName !== 'string' || body.confirmName.trim() !== existing.name.trim()) {
      return apiError('CONFIRM_NAME_MISMATCH', 'Tên xác nhận không khớp với tên workspace.', 400);
    }

    const result = await dbRepository.deleteWorkspace(id);
    if (!result.deleted) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);

    return NextResponse.json({
      success: true,
      data: {
        id,
        name: result.name ?? existing.name,
        deletedCounts: result.deletedCounts,
      },
    });
  },
  { workspace: false }
);

export const OPTIONS = preflight;
