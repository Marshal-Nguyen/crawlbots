import { withApi, preflight, currentUser } from '../../../lib/auth';
import { apiError } from '../../../lib/api-error';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { ProductSchema } from '@crh/shared';

async function GETHandler(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get('workspaceId') || undefined;
    const market = searchParams.get('market') || undefined;
    const category = searchParams.get('category') || undefined;
    const search = searchParams.get('search') || undefined;

    const products = await dbRepository.getProducts(workspaceId, { market, category, search });
    return NextResponse.json({ success: true, data: products });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    if (!await dbRepository.getWorkspaceById(body.workspaceId)) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    const parsed = ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({...body,observations:[],dataMode:currentUser().sessionKind==='extension'?'observed':'user_entered'});
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '), 400);
    }
    if (parsed.data.storeId && !await dbRepository.getStoreById(parsed.data.storeId, parsed.data.workspaceId)) return apiError('STORE_WORKSPACE_MISMATCH', 'Store không thuộc workspace.', 403);
    const product = await dbRepository.createProduct(parsed.data,currentUser().sessionKind==='extension'?'extension':'manual',currentUser().name);
    return NextResponse.json({ success: true, data: product }, { status: 201 });
  } catch (err: any) {
    if (err instanceof SyntaxError) return apiError('INVALID_JSON', 'JSON không hợp lệ.', 400);
    return apiError('INTERNAL_ERROR', 'Không thể xử lý yêu cầu. Vui lòng thử lại.', 500);
  }
}


export const GET = withApi(GETHandler, { workspace: true });

export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
