'use client';

import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Product } from '@crh/shared';
import { Search, X, ChevronDown, Package } from 'lucide-react';

interface ProductComboboxProps {
  products: Product[];
  value: string;
  onChange: (productId: string) => void;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  id?: string;
}

function formatPrice(amount: number, cur?: string) {
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((cur || '').toUpperCase());
  return zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2);
}

/**
 * High-performance searchable product picker engineered for 3,000+ SKU catalogs.
 * Filters in-memory and renders at most 25 matching rows at a time.
 */
export function ProductCombobox({
  products,
  value,
  onChange,
  placeholder = 'Tìm tên sản phẩm, thương hiệu, nhóm hàng...',
  allowEmpty = false,
  emptyLabel = '(Không liên kết sản phẩm cụ thể)',
  id,
}: ProductComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => products.find((p) => p.id === value) || null, [products, value]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products.slice(0, 25);
    const out: Product[] = [];
    for (const p of products) {
      if (
        p.title.toLowerCase().includes(q) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.storeName && p.storeName.toLowerCase().includes(q))
      ) {
        out.push(p);
        if (out.length >= 25) break;
      }
    }
    return out;
  }, [products, query]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:border-coral-400 text-left text-xs transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {selected?.imageUrl ? (
            <img
              src={selected.imageUrl}
              alt=""
              className="w-6 h-6 rounded-md object-cover border border-slate-200 shrink-0"
            />
          ) : (
            <Package className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            {selected ? (
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-semibold text-slate-900 truncate">{selected.title}</span>
                {selected.salePrice != null && (
                  <span className="font-mono text-[10px] font-bold text-coral-600 shrink-0 tabular-nums">
                    {formatPrice(selected.salePrice, selected.currency)} {selected.currency}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-slate-400 truncate">{allowEmpty ? emptyLabel : 'Chọn sản phẩm...'}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {allowEmpty && selected && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Bỏ chọn sản phẩm"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" aria-hidden />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`${placeholder} (${products.length.toLocaleString('en-US')} SP)`}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-coral-500"
              />
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-50">
            {allowEmpty && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full px-3 py-2 text-left text-xs hover:bg-slate-50 ${
                  !value ? 'bg-coral-50 font-semibold text-coral-700' : 'text-slate-500'
                }`}
              >
                {emptyLabel}
              </button>
            )}
            {matches.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-slate-400">
                Không tìm thấy sản phẩm khớp &ldquo;{query}&rdquo;
              </div>
            ) : (
              matches.map((p) => {
                const isSelected = p.id === value;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onChange(p.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 flex items-center gap-2.5 text-left text-xs hover:bg-slate-50 transition-colors ${
                      isSelected ? 'bg-coral-50' : ''
                    }`}
                  >
                    {p.imageUrl ? (
                      <img
                        src={p.imageUrl}
                        alt=""
                        className="w-8 h-8 rounded-lg object-cover border border-slate-200/80 shrink-0 bg-slate-50"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className={`truncate ${isSelected ? 'font-bold text-coral-700' : 'font-semibold text-slate-900'}`}>
                        {p.title}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-slate-500 mt-0.5">
                        {p.storeName && <span className="font-semibold text-slate-600">{p.storeName}</span>}
                        <span>{p.category || 'General'}</span>
                        {p.variants?.length ? <span>· {p.variants.length} biến thể</span> : null}
                      </div>
                    </div>
                    {p.salePrice != null && (
                      <span className="font-mono text-[11px] font-bold text-slate-800 shrink-0 tabular-nums">
                        {formatPrice(p.salePrice, p.currency)} {p.currency}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
          {products.length > 25 && (
            <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-100 text-[10px] text-slate-400 font-mono">
              Hiển thị tối đa 25 kết quả khớp đầu tiên · Gõ từ khóa để lọc nhanh trong {products.length.toLocaleString('en-US')} sản phẩm
            </div>
          )}
        </div>
      )}
    </div>
  );
}
