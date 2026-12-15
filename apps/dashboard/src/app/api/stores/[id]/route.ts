import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

/** Researchers can rename a store, edit its notes, mark it as the company's own store, or archive it (stops scheduled crawls; reversible). */
export const PATCH = withApi(async (req: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const body = await req.json();
  if (!(await dbRepository.getStoreById(id, body.workspaceId))) return apiError('STORE_NOT_FOUND', 'Không tìm thấy store trong workspace.', 404);
  const updates: { isOwnStore?: boolean; isArchived?: boolean; name?: string; notes?: string; niche?: string } = {};
  if (typeof body.isOwnStore === 'boolean') updates.isOwnStore = body.isOwnStore;
  if (typeof body.isArchived === 'boolean') updates.isArchived = body.isArchived;
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 200);
  if (typeof body.notes === 'string') updates.notes = body.notes.slice(0, 2000);
  if (typeof body.niche === 'string') updates.niche = body.niche.trim().slice(0, 120) || undefined;
  if (!Object.keys(updates).length) return apiError('NOTHING_TO_UPDATE', 'Không có thay đổi hợp lệ.', 400);
  return NextResponse.json({ success: true, data: await dbRepository.updateStore(id, updates) });
}, { workspace: true });

export const OPTIONS = preflight;
