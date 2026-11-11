import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  ExternalLink,
  Save,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Layers,
  Search,
} from 'lucide-react';

export default function App() {
  const [analyzing, setAnalyzing] = useState(false);
  const [extractedData, setExtractedData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleAnalyzeCurrentTab = async () => {
    setAnalyzing(true);
    setErrorMsg('');
    setSavedSuccess(false);

    try {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        // Mock fallback for browser dev mode
        const mockRes = await fetch('http://localhost:3333/api/extension/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: 'https://carawayhome.com/products/cookware-set',
            html: '<title>Caraway Cookware Set</title><script type="application/ld+json">{"@type":"Product","name":"Ceramic Cookware Set","offers":{"price":"395.00","priceCurrency":"USD"}}</script>',
          }),
        }).then((r) => r.json());

        if (mockRes.success) {
          setExtractedData(mockRes.data);
        } else {
          setErrorMsg(mockRes.error || 'Lỗi trích xuất');
        }
        return;
      }

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        setErrorMsg('Không tìm thấy tab đang hoạt động.');
        return;
      }

      // Execute content script in active tab
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => ({
          url: window.location.href,
          title: document.title,
          html: document.documentElement.outerHTML.slice(0, 150000),
        }),
      });

      const payload = results[0]?.result;
      if (!payload) {
        setErrorMsg('Không thể đọc nội dung tab. Kiểm tra quyền activeTab.');
        return;
      }

      const res = await fetch('http://localhost:3333/api/extension/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).then((r) => r.json());

      if (res.blocked) {
        setErrorMsg(`Trang bị chặn: ${res.reason}. Vui lòng nhập thông tin thủ công.`);
        setExtractedData({
          title: payload.title,
          url: payload.url,
          currency: 'USD',
          salePrice: null,
          blocked: true,
        });
      } else if (res.success) {
        setExtractedData(res.data);
      } else {
        setErrorMsg(res.error || 'Lỗi máy chủ trích xuất');
      }
    } catch (err: any) {
      setErrorMsg(`Không thể kết nối máy chủ CRH (localhost:3333): ${err.message}`);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveProduct = async () => {
    if (!extractedData) return;
    setSaving(true);
    try {
      const res = await fetch('http://localhost:3333/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: extractedData.title,
          brand: extractedData.brand || 'Observed Brand',
          url: extractedData.canonicalUrl || extractedData.url,
          salePrice: extractedData.salePrice ? parseFloat(extractedData.salePrice) : null,
          originalPrice: extractedData.originalPrice ? parseFloat(extractedData.originalPrice) : null,
          currency: extractedData.currency || 'USD',
          market: 'US',
          category: extractedData.category || 'General',
          description: extractedData.description,
          imageUrl: extractedData.imageUrl,
          reviewCount: extractedData.reviewCount || 0,
          reviewRating: extractedData.reviewRating || 0,
          completenessScore: extractedData.completenessScore || 70,
          workflowState: 'discovered',
        }),
      }).then((r) => r.json());

      if (res.success) {
        setSavedSuccess(true);
      } else {
        setErrorMsg(res.error || 'Lỗi khi lưu vào Hub');
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 bg-slate-50 text-slate-900 min-h-[460px] flex flex-col justify-between">
      <div>
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-teal-600 text-white font-bold text-xs flex items-center justify-center">
              CRH
            </div>
            <div>
              <span className="font-bold text-xs text-slate-900 block leading-tight">COMMERCE RESEARCH</span>
              <span className="text-[10px] text-teal-700 font-medium">Extension Manifest V3</span>
            </div>
          </div>
          <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
            Online (Local)
          </span>
        </div>

        {/* Action Button */}
        <div className="mt-4">
          <button
            onClick={handleAnalyzeCurrentTab}
            disabled={analyzing}
            className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition"
          >
            <Search className="w-4 h-4" />
            {analyzing ? 'Đang trích xuất DOM & JSON-LD...' : 'Phân tích Tab Hiện tại'}
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] leading-tight flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Extracted Preview & Edit Form */}
        {extractedData && (
          <div className="mt-4 space-y-2.5 text-xs">
            {/* Duplicate Candidate Alert */}
            {extractedData.duplicateCandidate && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                ⚠️ <strong>Phát hiện sản phẩm tương tự:</strong> "{extractedData.duplicateCandidate.title}" đã có trong Hub.
              </div>
            )}

            {/* Shopify Info Badge */}
            {extractedData.shopifyInfo && (
              <div className="flex items-center justify-between p-2 rounded-lg bg-slate-100 border border-slate-200 text-[11px]">
                <span className="font-medium text-slate-700">Chữ ký Shopify:</span>
                <span className="font-bold text-teal-800 uppercase">
                  {extractedData.shopifyInfo.status} ({Math.round(extractedData.shopifyInfo.confidence * 100)}%)
                </span>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tiêu đề sản phẩm</label>
              <input
                type="text"
                value={extractedData.title || ''}
                onChange={(e) => setExtractedData({ ...extractedData, title: e.target.value })}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Giá bán quan sát</label>
                <input
                  type="number"
                  step="0.01"
                  value={extractedData.salePrice ?? ''}
                  onChange={(e) => setExtractedData({ ...extractedData, salePrice: e.target.value })}
                  placeholder="0.00"
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Tiền tệ</label>
                <input
                  type="text"
                  value={extractedData.currency || 'USD'}
                  onChange={(e) => setExtractedData({ ...extractedData, currency: e.target.value })}
                  className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono uppercase focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Thương hiệu / Brand</label>
              <input
                type="text"
                value={extractedData.brand || ''}
                onChange={(e) => setExtractedData({ ...extractedData, brand: e.target.value })}
                className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>

            {savedSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Đã lưu thành công vào Hub!
              </div>
            )}
          </div>
        )}
      </div>

      {/* Save Button */}
      {extractedData && (
        <div className="pt-3 border-t border-slate-200 mt-4">
          <button
            onClick={handleSaveProduct}
            disabled={saving || savedSuccess}
            className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu...' : savedSuccess ? 'Đã lưu xong' : 'Lưu vào Commerce Research Hub'}
          </button>
        </div>
      )}
    </div>
  );
}

