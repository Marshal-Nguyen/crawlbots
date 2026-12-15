'use client';

import React, { useEffect, useRef, useState } from 'react';
import type { SeasonalityProfile } from '@crh/analysis';
import { CalendarRange, RefreshCw } from 'lucide-react';

/*
 * Google Trends seasonality for a keyword, inside the product drawer.
 * Opening the drawer only reads the shared cache (free). Fetching from Google Trends spends one
 * SerpApi search, so it happens only on the button, and a fresh cache is reused for 30 days.
 */

const MONTHS = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
const NOISE_WORDS = /\b(personali[sz]ed|custom(i[sz]ed)?|engraved|monogram(med)?|gift|gifts|for|with|the|and|a|an|of|your|name)\b/gi;

/** A starting keyword from a product title: personalisation words removed, last three words kept (the product noun). */
export function defaultTrendKeyword(title: string): string {
  const words = title.replace(/[^\p{L}\p{N}' ]+/gu, ' ').replace(NOISE_WORDS, ' ').split(/\s+/).filter(Boolean);
  return words.slice(-3).join(' ').toLowerCase();
}

interface SeriesResponse {
  keyword: string;
  geo: string;
  fetchedAt: string;
  stale: boolean;
  profile: SeasonalityProfile;
}

export function TrendSeasonalityPanel({ workspaceId, title, market }: { workspaceId?: string; title: string; market: string }) {
  const geo = (market || 'US').toUpperCase() === 'UK' ? 'GB' : (market || 'US').toUpperCase();
  const [keyword, setKeyword] = useState(() => defaultTrendKeyword(title));
  const [data, setData] = useState<SeriesResponse | null>(null);
  const [loading, setLoading] = useState<'cache' | 'fetch' | null>(null);
  const [error, setError] = useState('');
  const fetchCtrlRef = useRef<AbortController | null>(null);

  useEffect(() => setKeyword(defaultTrendKeyword(title)), [title]);

  useEffect(() => {
    return () => {
      fetchCtrlRef.current?.abort();
    };
  }, []);

  // Free cache lookup whenever the keyword settles.
  useEffect(() => {
    fetchCtrlRef.current?.abort();
    if (!workspaceId || keyword.trim().length < 2) {
      setData(null);
      setError('');
      setLoading(null);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading('cache');
      setError('');
      try {
        const q = new URLSearchParams({ workspaceId, keyword: keyword.trim(), geo });
        const resp = await fetch(`/api/trends/series?${q}`, { signal: ctrl.signal });
        const res = await resp.json().catch(() => null);
        if (ctrl.signal.aborted) return;
        if (!resp.ok) {
          setData(null);
          setError(res?.error?.message || `Lỗi tải cache Google Trends (HTTP ${resp.status}).`);
          return;
        }
        setData(res?.success ? res.data : null);
      } catch {
        if (!ctrl.signal.aborted) {
          setError('Không kết nối được máy chủ khi kiểm tra cache Google Trends.');
        }
      } finally {
        if (!ctrl.signal.aborted) setLoading(null);
      }
    }, 400);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [workspaceId, keyword, geo]);

  const fetchFromTrends = async () => {
    if (!workspaceId) return;
    fetchCtrlRef.current?.abort();
    const ctrl = new AbortController();
    fetchCtrlRef.current = ctrl;
    setLoading('fetch');
    setError('');
    try {
      const resp = await fetch('/api/trends/series', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, keyword: keyword.trim(), geo, force: data?.stale === true }),
        signal: ctrl.signal,
      });
      const res = await resp.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (resp.ok && res?.success) setData(res.data);
      else setError(res?.error?.message || `Không lấy được dữ liệu Google Trends (HTTP ${resp.status}).`);
    } catch {
      if (!ctrl.signal.aborted) setError('Không kết nối được máy chủ.');
    } finally {
      if (!ctrl.signal.aborted) setLoading(null);
    }
  };

  const profile = data?.profile;
  const peakLabel = profile?.peakMonths.length ? profile.peakMonths.map((m) => MONTHS[m]).join(', ') : '—';

  return (
    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="font-bold text-slate-900 flex items-center gap-1.5">
          <CalendarRange className="w-4 h-4 text-coral-500" aria-hidden />
          Mùa vụ tìm kiếm · Google Trends {geo} · 5 năm
        </div>
        {data && (
          <span className="text-[10.5px] text-slate-400" title="Dữ liệu dùng chung cho mọi workspace, làm mới sau 30 ngày">
            cập nhật {data.fetchedAt.slice(8, 10)}/{data.fetchedAt.slice(5, 7)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          aria-label="Từ khoá Google Trends"
          placeholder="vd: christmas ornament"
          className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-coral-500"
        />
        {(!data || data.stale) && (
          <button
            type="button"
            onClick={fetchFromTrends}
            disabled={loading !== null || keyword.trim().length < 2}
            title="Gọi Google Trends qua SerpApi (tốn 1 lượt tìm kiếm)"
            className="crh-btn-secondary px-2.5 py-1.5 text-xs inline-flex items-center gap-1 shrink-0"
          >
            <RefreshCw className={`w-3 h-3 ${loading === 'fetch' ? 'animate-spin' : ''}`} aria-hidden />
            {data?.stale ? 'Làm mới' : 'Lấy dữ liệu'}
          </button>
        )}
      </div>

      {error && <div className="text-rose-600">{error}</div>}

      {profile ? (
        <>
          <div className="grid grid-cols-12 gap-1 items-end h-20" role="img" aria-label={`Mức quan tâm theo tháng, cao điểm ${peakLabel}`}>
            {profile.monthly.map((v, i) => (
              <div key={i} className="flex flex-col items-center justify-end h-full gap-1" title={`${MONTHS[i]}: ${v ?? '—'}`}>
                <div
                  className={`w-full rounded-t-[4px] ${profile.peakMonths.includes(i) ? 'bg-coral-500' : 'bg-slate-300'}`}
                  style={{ height: `${Math.max(v ?? 0, 2)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-12 gap-1 text-center font-mono text-[9.5px] text-slate-400">
            {MONTHS.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] tabular-nums text-slate-700">
            <span>
              Cao điểm <strong className="text-slate-900">{peakLabel}</strong>
            </span>
            <span title="52 tuần gần nhất so với 52 tuần trước đó">
              So năm trước{' '}
              <strong className="text-slate-900">
                {profile.yoyChange == null ? '—' : `${profile.yoyChange > 0 ? '+' : ''}${Math.round(profile.yoyChange * 100)}%`}
              </strong>
            </span>
            {profile.years < 2 && <span className="text-amber-700">Dưới 2 năm dữ liệu</span>}
          </div>
        </>
      ) : (
        <div className="text-slate-500">
          {loading === 'cache' ? 'Đang tìm trong bộ nhớ…' : 'Chưa có dữ liệu cho từ khoá này. Bấm “Lấy dữ liệu” (1 lượt SerpApi).'}
        </div>
      )}
    </div>
  );
}
