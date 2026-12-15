'use client';

import React, { useState } from 'react';
import { SlideOverDrawer } from './ui/Drawer';
import {
  RND_DECISION_CHEATSHEET,
  SCREEN_GUIDES,
  type GuideTabId,
} from '../lib/rnd-tour-guides';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  Play,
  Sparkles,
} from 'lucide-react';

export interface RndProgressStats {
  hasStoresOrProducts: boolean;
  hasTrackedRanks: boolean;
  hasShortlist: boolean;
  hasEvaluated: boolean;
  hasExperiments: boolean;
}

interface RndGuideCenterProps {
  open: boolean;
  onClose: () => void;
  activeTab: string;
  progress: RndProgressStats;
  onStartTourForTab: (tabId: GuideTabId) => void;
  onNavigateTab: (tabId: string) => void;
}

const WORKFLOW_STEPS: Array<{
  step: number;
  tabId: GuideTabId;
  title: string;
  desc: string;
  doneKey: keyof RndProgressStats;
}> = [
  {
    step: 1,
    tabId: 'overview',
    title: 'Đọc Tổng quan, Dịp sắp tới & Săn dữ liệu nguồn',
    desc: 'Bắt nhịp 6 KPI, kiểm tra Dịp sắp tới (10/6/4 tuần) rồi bấm Săn ngách / Săn dịp hoặc dán URL đối thủ.',
    doneKey: 'hasStoresOrProducts',
  },
  {
    step: 2,
    tabId: 'niche-radar',
    title: 'Soi Radar Ngách — tách SP Win khỏi Trend Creative',
    desc: 'Đọc hạng R (bán thật) vs TR (xu hướng) qua 14→7→3→1 ngày để chọn đúng mẫu đang ra đơn.',
    doneKey: 'hasTrackedRanks',
  },
  {
    step: 3,
    tabId: 'products',
    title: 'Lọc sâu Kho Sản phẩm & chọn ★ Shortlist',
    desc: 'Lọc theo dịp, người nhận, giá, biến thể; bấm sao ★ lưu Shortlist và so sánh đối đầu.',
    doneKey: 'hasShortlist',
  },
  {
    step: 4,
    tabId: 'profit-calc',
    title: 'Kiểm tra Tính lợi nhuận & Chấm điểm 6 tiêu chí',
    desc: 'Nhập COGS để xem CPA hòa vốn, ROAS Checkout/Net, kiểm tra Kịch bản Thận trọng và cờ rủi ro.',
    doneKey: 'hasEvaluated',
  },
  {
    step: 5,
    tabId: 'experiments',
    title: 'Chạy Thử nghiệm Ads & Xuất báo cáo Excel',
    desc: 'Tuân thủ luật Kill (2× CPA) / Theo dõi (3–9 đơn) / Scale (≥10 đơn) và xuất Excel / Bản tin tuần.',
    doneKey: 'hasExperiments',
  },
];

const EXTRA_SCREENS: GuideTabId[] = ['stores', 'ads', 'opportunity', 'reports'];

const BADGE_CLASS: Record<string, string> = {
  coral: 'bg-coral-50 text-coral-700 border-coral-200/80',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  amber: 'bg-amber-50 text-amber-800 border-amber-200/80',
  cerulean: 'bg-cerulean-50 text-cerulean-700 border-cerulean-200/80',
  rose: 'bg-rose-50 text-rose-700 border-rose-200/80',
};

export function RndGuideCenter({
  open,
  onClose,
  activeTab,
  progress,
  onStartTourForTab,
  onNavigateTab,
}: RndGuideCenterProps) {
  const [section, setSection] = useState<'workflow' | 'rules'>('workflow');
  const currentGuideKey = (activeTab in SCREEN_GUIDES ? activeTab : 'overview') as GuideTabId;
  const currentGuide = SCREEN_GUIDES[currentGuideKey];
  const completedCount = WORKFLOW_STEPS.filter((s) => progress[s.doneKey]).length;

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title="Hướng dẫn sử dụng & Sổ tay RnD"
      subtitle="Hiểu rõ từng khu vực, công thức và nguyên tắc ra quyết định trong hệ thống."
      widthClass="max-w-xl"
    >
      <div className="space-y-5 text-xs">
        {/* Instant contextual tour launcher for the screen the operator is currently looking at */}
        <div className="p-4 rounded-2xl bg-coral-50/75 border border-coral-200/80 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-coral-700 uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" aria-hidden />
                Chỉ dẫn trực tiếp trên màn hiện tại
              </div>
              <h3 className="text-sm font-extrabold text-slate-900">
                Màn hình: {currentGuide.label} ({currentGuide.steps.length} khu vực)
              </h3>
              <p className="text-[11.5px] text-slate-700 leading-relaxed">
                {currentGuide.shortGoal}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartTourForTab(currentGuideKey);
            }}
            className="crh-btn-primary w-full py-2.5 px-4 text-xs justify-center"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden />
            Bắt đầu chỉ dẫn trực quan cho &ldquo;{currentGuide.label}&rdquo;
          </button>
        </div>

        {/* Mode Switcher: 5-Step Workflow vs Decision Cheat Sheet */}
        <div role="tablist" aria-label="Chế độ hướng dẫn RnD" className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'workflow'}
            onClick={() => setSection('workflow')}
            className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              section === 'workflow'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-coral-600" aria-hidden />
            Quy trình 5 bước ({completedCount}/5)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'rules'}
            onClick={() => setSection('rules')}
            className={`py-2 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              section === 'rules'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-coral-600" aria-hidden />
            Sổ tay Công thức &amp; Quyết định
          </button>
        </div>

        {section === 'workflow' ? (
          <div className="space-y-4">
            <ol className="space-y-2.5">
              {WORKFLOW_STEPS.map((item) => {
                const done = progress[item.doneKey];
                const isHere = activeTab === item.tabId;
                return (
                  <li
                    key={item.step}
                    className={`p-3.5 rounded-2xl border transition-colors ${
                      isHere
                        ? 'border-coral-300 bg-coral-50/35'
                        : 'border-slate-200/90 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="mt-0.5 shrink-0" aria-hidden>
                        {done ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Circle className="w-4 h-4 text-slate-300" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            Bước {item.step}. {item.title}
                          </span>
                          {done && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-bold">
                              Đã có dữ liệu
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-slate-600 leading-relaxed">{item.desc}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onStartTourForTab(item.tabId);
                            }}
                            className="crh-btn-secondary px-2.5 py-1 text-[11px]"
                          >
                            <Play className="w-3 h-3 text-coral-600" aria-hidden />
                            Chỉ chỗ thao tác
                          </button>
                          {!isHere && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onNavigateTab(item.tabId);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                            >
                              Mở màn này <ArrowRight className="w-3 h-3" aria-hidden />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Quick Tours for Supporting Screens */}
            <div className="pt-2 border-t border-slate-200/80 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Chỉ dẫn nhanh cho các màn bổ trợ khác
              </div>
              <div className="grid grid-cols-2 gap-2">
                {EXTRA_SCREENS.map((tabId) => {
                  const cfg = SCREEN_GUIDES[tabId];
                  return (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => {
                        onClose();
                        onStartTourForTab(tabId);
                      }}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-coral-50/60 hover:border-coral-200 text-left transition-colors space-y-0.5"
                    >
                      <div className="font-bold text-slate-900 flex items-center justify-between gap-1">
                        <span className="truncate">{cfg.label}</span>
                        <Play className="w-3 h-3 text-coral-600 shrink-0" aria-hidden />
                      </div>
                      <p className="text-[10.5px] text-slate-600 line-clamp-2 leading-snug">
                        {cfg.shortGoal}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {RND_DECISION_CHEATSHEET.map((card) => (
              <article
                key={card.id}
                className="p-3.5 rounded-2xl border border-slate-200/90 bg-white space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-900 text-[12.5px]">{card.title}</h4>
                  <span
                    className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${
                      BADGE_CLASS[card.badgeTone] || BADGE_CLASS.coral
                    }`}
                  >
                    {card.badge}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] text-slate-700 leading-relaxed">
                  <strong className="text-slate-900">Logic / Công thức:</strong> {card.formula}
                </div>
                <div className="p-2.5 rounded-xl bg-emerald-50/60 border border-emerald-200/70 text-[11px] text-emerald-950 leading-relaxed">
                  <strong className="text-emerald-800">Quy tắc quyết định:</strong> {card.rule}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}
