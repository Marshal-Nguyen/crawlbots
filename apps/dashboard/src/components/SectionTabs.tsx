'use client';

import React, { useRef } from 'react';

/**
 * Folder-style quiet segmented tabs following the WAI-ARIA tabs pattern (arrow keys, Home/End).
 * Matches the recessed cool-gray strip with pure white elevated active pill.
 */
export function SectionTabs({
  label,
  tabs,
  active,
  onSelect,
}: {
  label: string;
  tabs: Array<{ id: string; label: string }>;
  active: string;
  onSelect: (id: string) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (index: number) => {
    const next = (index + tabs.length) % tabs.length;
    onSelect(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-[var(--crh-surface-subtle)] p-1 mb-5 border border-[var(--crh-border)]"
    >
      {tabs.map((tab, i) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(tab.id)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                move(i + 1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                move(i - 1);
              } else if (e.key === 'Home') {
                e.preventDefault();
                move(0);
              } else if (e.key === 'End') {
                e.preventDefault();
                move(tabs.length - 1);
              }
            }}
            className={`shrink-0 px-4 py-1.5 rounded-xl text-xs sm:text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150 ${
              selected
                ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] font-semibold shadow-crh-pill'
                : 'text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)]'
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
