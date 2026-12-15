'use client';

import React, { useState } from 'react';
import type { GroupRow } from '../../lib/competitor-insights';

/*
 * Horizontal grouped bars: for each product group, the company's average price next to each competitor's.
 * Bars are scaled within the group, because the question is "cheaper or dearer than us in this group",
 * not comparing a $5 keychain with a $45 blanket. Every bar carries its value as text, and a table view
 * shows the same numbers, so colour is never the only way to read it.
 */
export function GroupPriceChart({
  groups,
  colorOf,
  currency,
}: {
  groups: GroupRow[];
  colorOf: (storeId: string) => string;
  currency: string;
}) {
  const [asTable, setAsTable] = useState(false);
  if (!groups.length) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
        Chưa có đủ sản phẩm có giá để so sánh theo nhóm.
      </div>
    );
  }
  const series = groups[0].series;
  const zeroDecimal = ['VND', 'JPY', 'KRW', 'IDR'].includes(currency.toUpperCase());
  const money = (v: number) => (zeroDecimal ? Math.round(v).toLocaleString('en-US') : `${v.toFixed(2)}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-2 text-[11px] text-slate-700" aria-label="Chú giải">
          {series.map((s) => (
            <li
              key={s.storeId}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/80 font-medium"
            >
              <span
                aria-hidden
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ background: colorOf(s.storeId) }}
              />
              {s.name}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => setAsTable(!asTable)}
          aria-pressed={asTable}
          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-coral-600 transition-colors"
        >
          {asTable ? 'Xem dạng biểu đồ' : 'Xem dạng bảng'}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="w-full text-xs">
            <caption className="sr-only">Giá trung bình theo nhóm sản phẩm ({currency})</caption>
            <thead className="bg-slate-50/90 text-slate-500 border-b border-slate-200/80">
              <tr>
                <th scope="col" className="text-left py-2.5 px-3 font-bold uppercase tracking-wider text-[10px]">
                  Nhóm
                </th>
                {series.map((s) => (
                  <th
                    key={s.storeId}
                    scope="col"
                    className="text-right py-2.5 px-3 font-bold uppercase tracking-wider text-[10px]"
                  >
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {groups.map((g) => (
                <tr key={g.group} className="hover:bg-slate-50/70 transition-colors">
                  <th scope="row" className="text-left py-2.5 px-3 font-semibold text-slate-800">
                    {g.group}
                  </th>
                  {g.series.map((s) => (
                    <td
                      key={s.storeId}
                      className="text-right py-2.5 px-3 font-mono tabular-nums text-slate-700"
                    >
                      {s.avgPrice != null ? `${money(s.avgPrice)} (${s.count})` : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-4">
          {groups.map((g) => {
            const max = Math.max(...g.series.map((s) => s.avgPrice ?? 0));
            const base = g.series.find((s) => s.isOwn)?.avgPrice ?? null;
            return (
              <li
                key={g.group}
                className="p-3.5 rounded-xl bg-slate-50/60 border border-slate-200/60 hover:border-slate-300/80 transition-colors"
              >
                <div className="flex items-baseline justify-between text-xs mb-2">
                  <span className="font-bold text-slate-900">{g.group}</span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {g.total} sản phẩm
                  </span>
                </div>
                <div className="space-y-1.5">
                  {g.series.map((s) => {
                    const diff =
                      base != null && s.avgPrice != null && !s.isOwn && base > 0
                        ? s.avgPrice / base - 1
                        : null;
                    const label =
                      s.avgPrice != null
                        ? `${s.name}: giá TB ${money(s.avgPrice)} ${currency}, ${s.count} sản phẩm${
                            diff != null
                              ? `, ${diff > 0 ? 'đắt hơn' : 'rẻ hơn'} công ty ${Math.abs(
                                  Math.round(diff * 100)
                                )}%`
                              : ''
                          }`
                        : `${s.name}: không bán nhóm này`;
                    return (
                      <div
                        key={s.storeId}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"
                        title={label}
                      >
                        <div
                          className="h-3.5 bg-slate-200/70 rounded-full overflow-hidden"
                          role="img"
                          aria-label={label}
                        >
                          {s.avgPrice != null && (
                            <div
                              className="h-full rounded-full transition-[width] duration-300 ease-crh-enter"
                              style={{
                                width: `${Math.max(4, (s.avgPrice / (max || 1)) * 100)}%`,
                                background: colorOf(s.storeId),
                              }}
                            />
                          )}
                        </div>
                        <span className="w-32 text-[11px] font-mono font-semibold tabular-nums text-slate-700 text-right whitespace-nowrap">
                          {s.avgPrice != null ? money(s.avgPrice) : '—'}
                          {diff != null && (
                            <span
                              className={`ml-1.5 font-bold ${
                                diff < 0 ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            >
                              {diff > 0 ? '▲' : '▼'}
                              {Math.abs(Math.round(diff * 100))}%
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-[11px] text-slate-500">
        Giá trung bình hiện tại ({currency}), thanh so sánh trong từng nhóm. ▲ đối thủ đắt hơn công ty, ▼ rẻ hơn.
      </p>
    </div>
  );
}
