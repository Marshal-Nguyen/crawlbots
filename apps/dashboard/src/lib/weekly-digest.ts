import type { OccasionMoment, WeeklySignals } from '@crh/analysis';
import { OCCASION_PHASE_LABELS } from '@crh/analysis';
import type { PriceChange } from './competitor-insights';

/*
 * Weekly digest for the RnD team: the same numbers as the Overview, as a Markdown file that can be
 * pasted into chat or a doc. Pure, so the file and the screen cannot disagree.
 */

const d = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const money = (v: number | null | undefined, cur?: string) => (v == null ? '—' : `${v.toFixed(2)} ${cur || ''}`.trim());
const rankName = (f: 'salesRank' | 'trendingRank') => (f === 'salesRank' ? 'R' : 'TR');

export interface DigestOccasion extends OccasionMoment {
  total: number;
  ranked: number;
  shortlisted: number;
}

export function buildWeeklyDigest(input: {
  workspaceName: string;
  weekly: WeeklySignals;
  priceChanges: PriceChange[];
  occasions: DigestOccasion[];
  limit?: number;
}): string {
  const { weekly, priceChanges, occasions } = input;
  const limit = input.limit ?? 10;
  const lines: string[] = [];
  lines.push(`# Bản tin RnD tuần — ${input.workspaceName}`);
  lines.push(`Khoảng: ${d(weekly.windowStart)} – ${d(weekly.windowEnd)}`);
  lines.push('');

  lines.push('## Tổng quan tuần');
  lines.push(`- Đối thủ ra mắt: ${weekly.launches.current} sản phẩm (tuần trước: ${weekly.launches.previous})`);
  lines.push(`- Vào danh sách R/TR: ${weekly.rankEntries.length}`);
  lines.push(`- Tăng hạng R/TR: ${weekly.climbers.length}`);
  lines.push(`- Đổi giá: ${priceChanges.length}`);
  lines.push('');

  if (occasions.length) {
    lines.push('## Dịp sắp tới');
    for (const o of occasions) {
      const countdown = o.daysLeft < 0 ? 'vừa qua' : o.daysLeft === 0 ? 'hôm nay' : `${o.daysLeft} ngày`;
      lines.push(
        `- ${o.label} ${o.approximate ? '~' : ''}${d(o.date)} (${countdown}, ${OCCASION_PHASE_LABELS[o.phase]}): ${o.total} SP đối thủ, ${o.ranked} có R/TR, ${o.shortlisted} trong shortlist`
      );
    }
    lines.push('');
  }

  if (weekly.convergence.length) {
    lines.push('## Nhiều đối thủ cùng tung (30 ngày)');
    for (const c of weekly.convergence.slice(0, limit)) {
      lines.push(`- ${c.label}: ${c.stores.length} store (${c.stores.join(', ')}), ${c.launches} SP — mới nhất: ${c.products[0]?.title ?? ''}`);
    }
    lines.push('');
  }

  const section = <T,>(title: string, rows: T[], fmt: (r: T) => string) => {
    if (!rows.length) return;
    lines.push(`## ${title}`);
    for (const r of rows.slice(0, limit)) lines.push(`- ${fmt(r)}`);
    if (rows.length > limit) lines.push(`- … và ${rows.length - limit} mục khác`);
    lines.push('');
  };
  section('Sản phẩm đối thủ mới ra mắt', weekly.launches.products, (p) => `${p.title} — ${money(p.salePrice, p.currency)} — ${p.url}`);
  section('Vào danh sách R/TR', weekly.rankEntries, (m) => `${m.product.title} (${m.storeName}) — ${rankName(m.field)} #${m.to}`);
  section('Tăng hạng', weekly.climbers, (m) => `${m.product.title} (${m.storeName}) — ${rankName(m.field)} #${m.from} → #${m.to}`);
  section('Đổi giá', priceChanges, (c) => `${c.product.title} (${c.storeName}) — ${money(c.from)} → ${money(c.to, c.product.currency)} (${c.changePct > 0 ? '+' : ''}${Math.round(c.changePct * 100)}%)`);

  return lines.join('\n');
}
