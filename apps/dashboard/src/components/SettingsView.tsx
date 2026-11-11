'use client';

import React from 'react';
import { CAPABILITY_MATRIX } from '@crh/connectors';
import { ConnectorStatus } from '@crh/shared';
import {
  Settings,
  ShieldCheck,
  ExternalLink,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Clock,
} from 'lucide-react';

export function SettingsView() {
  const getStatusBadge = (status: ConnectorStatus) => {
    switch (status) {
      case ConnectorStatus.CONFIGURED:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
            <CheckCircle2 className="w-3 h-3" /> ĐÃ KÍCH HOẠT
          </span>
        );
      case ConnectorStatus.REQUIRES_CONFIGURATION:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
            <AlertCircle className="w-3 h-3" /> CẦN CẤU HÌNH TOKEN
          </span>
        );
      case ConnectorStatus.PENDING_APPROVAL:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
            <Clock className="w-3 h-3" /> CHỜ XÉT DUYỆT
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
            CHƯA HỖ TRỢ
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          Ma trận Năng lực Nguồn & Cấu hình Hệ thống (Capability Matrix & Settings)
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Quy chuẩn minh bạch: Khai báo rõ ràng ranh giới truy cập, quyền hạn, tỷ lệ giới hạn và kênh fallback tương ứng
        </p>
      </div>

      {/* Capability Matrix Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Bảng Ma trận Năng lực Connector (Mục 4 Spec)
          </h3>
          <span className="text-xs text-slate-500 font-mono">8 connectors</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/40">
                <th className="p-3.5">Nguồn & Tên Connector</th>
                <th className="p-3.5">Mục đích dữ liệu</th>
                <th className="p-3.5">Phương thức & Quyền</th>
                <th className="p-3.5">Thị trường</th>
                <th className="p-3.5">Trạng thái</th>
                <th className="p-3.5">Phương án Fallback</th>
                <th className="p-3.5">Tài liệu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CAPABILITY_MATRIX.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/60 transition">
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900">{c.name}</div>
                    <div className="text-[11px] text-slate-500">{c.source}</div>
                  </td>
                  <td className="p-3.5 text-slate-600 max-w-xs">{c.purpose}</td>
                  <td className="p-3.5">
                    <div className="font-medium text-slate-800">{c.accessMethod}</div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5">{c.rateLimit}</div>
                  </td>
                  <td className="p-3.5 font-mono text-[11px] text-slate-700">
                    {c.countries.join(', ')}
                  </td>
                  <td className="p-3.5">{getStatusBadge(c.status)}</td>
                  <td className="p-3.5 text-slate-600 text-[11px] max-w-xs">{c.fallbackMethod}</td>
                  <td className="p-3.5">
                    <a
                      href={c.documentationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-teal-600 hover:text-teal-700 font-semibold flex items-center gap-1"
                    >
                      Docs <ExternalLink className="w-3 h-3" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* AI Integration & Privacy Guard */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide pb-2 border-b border-slate-100 flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-teal-600" />
          Tích hợp AI & Cơ chế Bảo vệ Quyền riêng tư (Mục 2.8)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-800 block">Trạng thái Cấu hình AI</span>
            <p className="text-slate-600 leading-relaxed">
              Mọi luồng cốt lõi (Core Research, Opportunity Score, Unit Economics, Extension, CSV Export) đều hoạt động độc lập và hoàn toàn không phụ thuộc vào AI key bên ngoài.
            </p>
            <div className="inline-flex items-center gap-1 text-teal-700 font-semibold text-[11px] pt-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Engine quy tắc cục bộ (Heuristic Rules Engine) đang bật
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-800 block">Khử định danh & Chống rò rỉ PII</span>
            <p className="text-slate-600 leading-relaxed">
              Khi người dùng chủ động yêu cầu phân tích LLM, máy chủ tự động lọc sạch email, số điện thoại và địa chỉ cá nhân trước khi gửi payload lên model provider.
            </p>
            <div className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px] pt-1">
              <Lock className="w-3.5 h-3.5" /> PII Stripping Filter: Active
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

