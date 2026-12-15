import { NextResponse } from 'next/server';
import { dbRepository, trendSeriesId, type TrendSeriesRecord } from '@crh/db';
import { parseSerpApiTimeseries, seasonalityProfile } from '@crh/analysis';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { resolveWorkspaceIntegrationKey } from '../../../../lib/integration-keys';

/*
 * Google Trends seasonality for one keyword + market.
 * GET reads the shared cache only (free). POST calls SerpApi (one paid search) and refreshes the cache;
 * the UI only POSTs when a researcher asks, and the cache is reused by every workspace for 30 days.
 */

const RANGE = 'today 5-y';
const FRESH_MS = 30 * 24 * 3600 * 1000;

function readParams(source: { keyword?: unknown; geo?: unknown }) {
  const keyword = String(source.keyword ?? '').trim().slice(0, 100);
  const geo = String(source.geo ?? 'US').trim().toUpperCase().replace(/^UK$/, 'GB');
  return { keyword, geo: /^[A-Z]{2}$/.test(geo) ? geo : 'US' };
}

const respond = (record: TrendSeriesRecord | null) =>
  NextResponse.json({
    success: true,
    data: record
      ? {
          keyword: record.keyword,
          geo: record.geo,
          fetchedAt: record.fetchedAt,
          stale: Date.now() - Date.parse(record.fetchedAt) > FRESH_MS,
          points: record.points,
          profile: seasonalityProfile(record.points),
        }
      : null,
  });

async function GETHandler(req: Request) {
  const url = new URL(req.url);
  const { keyword, geo } = readParams({ keyword: url.searchParams.get('keyword'), geo: url.searchParams.get('geo') });
  if (keyword.length < 2) return apiError('VALIDATION_ERROR', 'Nhập từ khoá (≥ 2 ký tự).', 400);
  return respond(await dbRepository.getTrendSeries(trendSeriesId(keyword, geo, RANGE)));
}

async function POSTHandler(req: Request) {
  const body = await req.json();
  const { keyword, geo } = readParams(body);
  if (keyword.length < 2) return apiError('VALIDATION_ERROR', 'Nhập từ khoá (≥ 2 ký tự).', 400);
  const id = trendSeriesId(keyword, geo, RANGE);
  const cached = await dbRepository.getTrendSeries(id);
  // A fresh cache is returned without spending a search, even if the button is pressed again.
  if (cached && Date.now() - Date.parse(cached.fetchedAt) < FRESH_MS && body.force !== true) return respond(cached);

  const key = await resolveWorkspaceIntegrationKey(body.workspaceId, 'SERPAPI_API_KEY');
  if (!key) return apiError('INTEGRATION_MISSING', 'Chưa gắn SERPAPI_API_KEY cho workspace — vào Cài đặt để thêm.', 400);

  const u = new URL('https://serpapi.com/search.json');
  u.searchParams.set('engine', 'google_trends');
  u.searchParams.set('q', keyword);
  u.searchParams.set('geo', geo);
  u.searchParams.set('date', RANGE);
  u.searchParams.set('data_type', 'TIMESERIES');
  u.searchParams.set('api_key', key);
  let points;
  try {
    const res = await fetch(u.toString(), { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return apiError('UPSTREAM_ERROR', `Google Trends (SerpApi) trả lỗi ${res.status}.`, 502);
    const payload = await res.json();
    if (payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string' && (payload as { error: string }).error.trim()) {
      return apiError('UPSTREAM_ERROR', `Google Trends (SerpApi): ${(payload as { error: string }).error.trim()}`, 502);
    }
    points = parseSerpApiTimeseries(payload);
  } catch (err) {
    console.error('[api/trends/series POST] SerpApi fetch/parse failed:', err);
    return apiError('UPSTREAM_ERROR', 'Không kết nối được Google Trends (SerpApi).', 502);
  }
  if (points.length === 0) return apiError('NO_DATA', 'Google Trends không có dữ liệu cho từ khoá này ở thị trường đã chọn.', 404);

  const record = await dbRepository.saveTrendSeries({
    id,
    keyword,
    geo,
    range: RANGE,
    points,
    fetchedAt: new Date().toISOString(),
    source: 'serpapi_google_trends',
  });
  return respond(record);
}

export const GET = withApi(GETHandler, { workspace: true });
export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
