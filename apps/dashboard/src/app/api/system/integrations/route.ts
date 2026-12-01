import { NextResponse } from 'next/server';
import { TOOL_IMPORT_PRESETS } from '@crh/connectors';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import {
  deleteWorkspaceIntegrationKey,
  getWorkspaceIntegrationStatus,
  isAllowedIntegrationKey,
  resolveWorkspaceIntegrationKey,
  saveWorkspaceIntegrationKey,
  testIntegrationKey,
} from '../../../../lib/integration-keys';

export const GET = withApi(async (req: Request) => {
  const { searchParams } = new URL(req.url);
  const workspaceId = searchParams.get('workspaceId') || '';
  const providers = await getWorkspaceIntegrationStatus(workspaceId);
  return NextResponse.json({
    success: true,
    data: {
      providers,
      csvPresets: TOOL_IMPORT_PRESETS,
    },
  });
}, { workspace: true });

export const PUT = withApi(async (req: Request) => {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const keyName = String(body.keyName || '').trim();
    const value = String(body.value || '').trim();

    if (!isAllowedIntegrationKey(keyName)) {
      return apiError('VALIDATION_ERROR', 'Loại API key này không nằm trong danh sách hỗ trợ.', 400);
    }
    if (value.length < 4 || value.length > 512) {
      return apiError('VALIDATION_ERROR', 'API key phải dài từ 4 đến 512 ký tự.', 400);
    }

    const { maskedHint } = await saveWorkspaceIntegrationKey(workspaceId, keyName, value);
    const providers = await getWorkspaceIntegrationStatus(workspaceId);
    return NextResponse.json({
      success: true,
      data: { keyName, maskedHint, providers },
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'ENCRYPTION_KEY_REQUIRED') {
      return apiError('ENCRYPTION_KEY_REQUIRED', 'Máy chủ chưa cấu hình khóa mã hóa ENCRYPTION_KEY.', 503);
    }
    if (err instanceof Error && err.message === 'DATABASE_REQUIRED') {
      return apiError('DATABASE_REQUIRED', 'Chức năng lưu key trên giao diện yêu cầu kết nối PostgreSQL.', 503);
    }
    return apiError('INTEGRATION_SAVE_ERROR', 'Không thể lưu API key. Vui lòng thử lại.', 500);
  }
}, { workspace: true, admin: true });

export const POST = withApi(async (req: Request) => {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const keyName = String(body.keyName || '').trim();
    const candidateValue = typeof body.value === 'string' && body.value.trim() ? body.value.trim() : null;

    if (!isAllowedIntegrationKey(keyName)) {
      return apiError('VALIDATION_ERROR', 'Loại API key này không nằm trong danh sách hỗ trợ.', 400);
    }

    const effectiveValue = candidateValue || (await resolveWorkspaceIntegrationKey(workspaceId, keyName));
    if (!effectiveValue) {
      return NextResponse.json({
        success: true,
        data: { ok: false, message: 'Chưa có key nào được nhập hoặc lưu để kiểm tra.' },
      });
    }

    const result = await testIntegrationKey(keyName, effectiveValue);
    return NextResponse.json({ success: true, data: result });
  } catch {
    return apiError('INTEGRATION_TEST_ERROR', 'Không thể kiểm tra kết nối API key.', 500);
  }
}, { workspace: true, admin: true });

export const DELETE = withApi(async (req: Request) => {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const keyName = String(body.keyName || '').trim();

    if (!isAllowedIntegrationKey(keyName)) {
      return apiError('VALIDATION_ERROR', 'Loại API key này không nằm trong danh sách hỗ trợ.', 400);
    }

    await deleteWorkspaceIntegrationKey(workspaceId, keyName);
    const providers = await getWorkspaceIntegrationStatus(workspaceId);
    return NextResponse.json({ success: true, data: { keyName, providers } });
  } catch {
    return apiError('INTEGRATION_DELETE_ERROR', 'Không thể xóa API key.', 500);
  }
}, { workspace: true, admin: true });

export const OPTIONS = preflight;
