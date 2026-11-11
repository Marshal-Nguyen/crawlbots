'use client';

import React from 'react';
import { Workspace } from '@crh/shared';
import { DEMO_WATERMARK } from '@crh/shared';
import { Layers, ShieldCheck, UserCheck, AlertTriangle } from 'lucide-react';

interface HeaderProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
}

export function Header({ workspaces, activeWorkspaceId, onSelectWorkspace }: HeaderProps) {
  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];

  return (
    <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-white shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo & Product Title */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-teal-500/20 border border-teal-500/40 flex items-center justify-center text-teal-400 font-bold text-xl tracking-tight">
              CRH
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-base text-slate-100 tracking-tight">
                  COMMERCE RESEARCH HUB
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  <AlertTriangle className="w-3 h-3" />
                  {DEMO_WATERMARK}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-Market Intelligence & Unit Economics · US / UK / AU / EU
              </p>
            </div>
          </div>

          {/* Workspace Switcher & User Profile */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 bg-slate-800/80 px-3 py-1.5 rounded-lg border border-slate-700">
              <Layers className="w-4 h-4 text-teal-400" />
              <span className="text-xs text-slate-400 font-medium">Workspace:</span>
              <select
                aria-label="Chọn không gian nghiên cứu"
                value={activeWorkspaceId}
                onChange={(e) => onSelectWorkspace(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-200 focus:outline-none cursor-pointer"
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id} className="bg-slate-900 text-slate-200">
                    {w.targetMarket === 'US' ? '🇺🇸' : w.targetMarket === 'GB' ? '🇬🇧' : '🇦🇺'} {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-slate-800">
              <div className="w-8 h-8 rounded-full bg-teal-600/30 border border-teal-500/50 flex items-center justify-center text-teal-300 text-xs font-semibold">
                NĐ
              </div>
              <div className="text-left">
                <div className="text-xs font-medium text-slate-200">Nguyễn Hải Đăng</div>
                <div className="text-[10px] text-teal-400 font-mono">ADMIN / WORKSPACE LEAD</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

