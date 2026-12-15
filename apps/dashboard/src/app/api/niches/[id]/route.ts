import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { NicheTrendIntelSchema, type NicheTrendIntel } from '@crh/shared';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

export const PATCH = withApi(async (req: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const body = await req.json();
  if (!(await dbRepository.getNicheById(id, body.workspaceId))) {
    return apiError('NICHE_NOT_FOUND', 'Không tìm thấy ngách trong workspace.', 404);
  }
  const updates: {
    name?: string;
    description?: string;
    keywords?: string[];
    targetMarkets?: string[];
    trendIntel?: NicheTrendIntel;
  } = {};
  if (typeof body.name === 'string' && body.name.trim()) updates.name = body.name.trim().slice(0, 120);
  if (typeof body.description === 'string') updates.description = body.description.trim().slice(0, 400);
  if (Array.isArray(body.keywords)) {
    updates.keywords = Array.from(new Set(body.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)));
  } else if (typeof body.keywords === 'string') {
    updates.keywords = Array.from(new Set(body.keywords.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean)));
  }
  if (Array.isArray(body.targetMarkets) && body.targetMarkets.length) {
    updates.targetMarkets = body.targetMarkets.map((m: unknown) => String(m).trim().toUpperCase()).filter(Boolean);
  }
  if (body.trendIntel !== undefined) {
    if (!body.trendIntel || typeof body.trendIntel !== 'object') {
      return apiError('VALIDATION_ERROR', 'Dữ liệu Trend Intel không hợp lệ.', 400);
    }
    const parsedIntel = NicheTrendIntelSchema.safeParse(body.trendIntel);
    if (!parsedIntel.success) {
      return apiError('VALIDATION_ERROR', 'Dữ liệu Trend Intel không hợp lệ.', 400);
    }
    updates.trendIntel = parsedIntel.data;
  }
  const updated = await dbRepository.updateNiche(id, updates);
  return NextResponse.json({ success: true, data: updated });
}, { workspace: true });

export const DELETE = withApi(async (req: Request, context: { params: Promise<{ id: string }> }) => {
  const { id } = await context.params;
  const body = await req.json();
  const removed = await dbRepository.deleteNiche(id, body.workspaceId);
  if (!removed) return apiError('NICHE_NOT_FOUND', 'Không tìm thấy ngách trong workspace.', 404);
  return NextResponse.json({ success: true, data: { id } });
}, { workspace: true });

export const OPTIONS = preflight;
