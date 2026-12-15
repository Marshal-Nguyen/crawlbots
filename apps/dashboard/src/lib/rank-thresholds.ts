'use client';

import { useCallback, useEffect, useState } from 'react';
import type { RankSignalThresholds } from '@crh/analysis';

/**
 * The R/TR cut-offs that decide Win / Trend / Evergreen. One value per workspace, shared by every
 * screen (Overview, Radar, Products) so the same product never carries two different signals.
 * Kept in the browser: it is a reading preference, and the defaults are the analysis defaults.
 */
export const DEFAULT_RANK_THRESHOLDS: Required<RankSignalThresholds> = { topRankThreshold: 50, topTrendingThreshold: 50 };

const EVENT = 'crh:rank-thresholds';
const keyOf = (workspaceId: string) => `crh-rank-thresholds:${workspaceId}`;

function clamp(n: unknown, fallback: number): number {
  const v = Math.round(Number(n));
  return Number.isFinite(v) && v >= 1 && v <= 1000 ? v : fallback;
}

function read(workspaceId: string): Required<RankSignalThresholds> {
  if (typeof window === 'undefined' || !workspaceId) return DEFAULT_RANK_THRESHOLDS;
  try {
    const raw = JSON.parse(window.localStorage.getItem(keyOf(workspaceId)) || 'null');
    return {
      topRankThreshold: clamp(raw?.topRankThreshold, DEFAULT_RANK_THRESHOLDS.topRankThreshold),
      topTrendingThreshold: clamp(raw?.topTrendingThreshold, DEFAULT_RANK_THRESHOLDS.topTrendingThreshold),
    };
  } catch {
    return DEFAULT_RANK_THRESHOLDS;
  }
}

export function useRankThresholds(workspaceId: string) {
  const [thresholds, setState] = useState<Required<RankSignalThresholds>>(() => read(workspaceId));

  useEffect(() => {
    setState(read(workspaceId));
    const sync = (e: Event) => {
      const detail = (e as CustomEvent<{ workspaceId: string }>).detail;
      if (!detail || detail.workspaceId === workspaceId) setState(read(workspaceId));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === keyOf(workspaceId)) setState(read(workspaceId));
    };
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [workspaceId]);

  const setThresholds = useCallback(
    (patch: Partial<RankSignalThresholds>) => {
      const next = {
        topRankThreshold: clamp(patch.topRankThreshold ?? read(workspaceId).topRankThreshold, DEFAULT_RANK_THRESHOLDS.topRankThreshold),
        topTrendingThreshold: clamp(patch.topTrendingThreshold ?? read(workspaceId).topTrendingThreshold, DEFAULT_RANK_THRESHOLDS.topTrendingThreshold),
      };
      try {
        window.localStorage.setItem(keyOf(workspaceId), JSON.stringify(next));
      } catch {
        /* private mode: keep it for this page only */
      }
      setState(next);
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { workspaceId } }));
    },
    [workspaceId]
  );

  return { thresholds, setThresholds };
}
