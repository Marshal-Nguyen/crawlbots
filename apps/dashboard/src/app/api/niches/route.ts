import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { NicheSchema } from '@crh/shared';
import { withApi, preflight } from '../../../lib/auth';
import { apiError } from '../../../lib/api-error';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const niches = await dbRepository.getNiches(workspaceId);
    return NextResponse.json({ success: true, data: niches });
  } catch (err: any) {
    return apiError('INTERNAL_ERROR', err.message || 'Không thể tải danh sách ngách.', 500);
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const rawKeywords = Array.isArray(body.keywords)
      ? body.keywords
      : typeof body.keywords === 'string'
        ? body.keywords.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean)
        : [];
    const parsed = NicheSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({
      ...body,
      keywords: rawKeywords,
    });
    if (!parsed.success) {
      return apiError(
        'VALIDATION_ERROR',
        parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        400
      );
    }
    const created = await dbRepository.createNiche(parsed.data);
    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err: any) {
    return apiError('INTERNAL_ERROR', err.message || 'Không thể tạo ngách mới.', 500);
  }
}

export const GET = withApi(GETHandler, { workspace: true });
export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
