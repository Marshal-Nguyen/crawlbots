import { withApi, preflight } from '../../../lib/auth';
import { normalizeExternalProductRow, parseSimpleCsv, type ToolImportPresetId } from '@crh/connectors';
import { apiError } from '../../../lib/api-error';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';

async function POSTHandler(req: Request) {
  try {
    const text = await req.text();
    if (new TextEncoder().encode(text).length > 2 * 1024 * 1024) return apiError('IMPORT_TOO_LARGE', 'Nội dung vượt giới hạn 2 MiB.', 413);
    const body = JSON.parse(text);
    const workspaceId = body.workspaceId;
    const entityType = body.entityType === 'ads' ? 'ads' : 'products';
    const actor = body.actor || 'Researcher (CSV Import)';

    if (!workspaceId) {
      return apiError('WORKSPACE_REQUIRED', 'Thiếu workspaceId để nhập dữ liệu.', 400);
    }
    if (!await dbRepository.getWorkspaceById(workspaceId)) return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);

    let rows: Array<Record<string, unknown>> = [];
    const rawCsv = typeof body.csvText === 'string' ? body.csvText : typeof body.csvContent === 'string' ? body.csvContent : null;
    if (Array.isArray(body.rows)) {
      rows = body.rows;
    } else if (rawCsv) {
      rows = parseSimpleCsv(rawCsv);
    } else if (typeof body.jsonText === 'string') {
      const parsedJson = JSON.parse(body.jsonText);
      rows = Array.isArray(parsedJson) ? parsedJson : [parsedJson];
    }
    rows = rows.filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r));

    if (rows.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Không tìm thấy dòng dữ liệu hợp lệ nào trong nội dung tải lên' },
        { status: 400 }
      );
    }

    if (rows.length > 1000) return apiError('IMPORT_TOO_LARGE', 'Chỉ hỗ trợ tối đa 1000 dòng.', 413);
    if (entityType === 'products') {
      const preset = (typeof body.preset === 'string' ? body.preset : 'auto') as ToolImportPresetId;
      const defaultNiche = typeof body.defaultNiche === 'string' && body.defaultNiche.trim() ? body.defaultNiche.trim() : undefined;
      rows = rows.map((row) => normalizeExternalProductRow(row, { preset, defaultNiche }));
    }
    if (body.preview === true) return NextResponse.json({ success: true, data: { preview: rows, rowCount: rows.length, partialImport: true } });
    const result = await dbRepository.importRecords(workspaceId, entityType, rows, actor);
    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    return apiError('IMPORT_ERROR', err instanceof SyntaxError ? 'JSON không hợp lệ.' : 'Không thể nhập dữ liệu. Kiểm tra cấu trúc CSV/JSON và giới hạn 1000 dòng, 1 MiB CSV.', 400);
  }
}


export const POST = withApi(POSTHandler, { workspace: true });

export const OPTIONS = preflight;
