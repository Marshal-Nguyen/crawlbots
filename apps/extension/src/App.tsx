import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Save,
  AlertTriangle,
  CheckCircle2,
  Search,
  Layers,
  ShoppingBag,
  Megaphone,
} from 'lucide-react';

export default function App() {
  const [apiBase,setApiBase]=useState('');
  const [authToken,setAuthToken]=useState('');
  const [configBase,setConfigBase]=useState('https://');
  const [configToken,setConfigToken]=useState('');
  const [connecting,setConnecting]=useState(false);
  const apiFetch=(path:string,options:RequestInit={})=>fetch(`${apiBase}${path}`,{...options,headers:{...options.headers,Authorization:`Bearer ${authToken}`}});
  async function connect(){
    setConnecting(true);setErrorMsg('');
    try{
      const url=new URL(configBase);
      if(url.username||url.password||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname))))throw new Error('Dùng HTTPS hoặc localhost cho môi trường local.');
      if(configToken.length<32)throw new Error('Nhập token extension được tạo từ trang Cấu hình.');
      const granted=await chrome.permissions.request({origins:[`${url.origin}/*`]});
      if(!granted)throw new Error('Chưa được cấp quyền kết nối máy chủ.');
      const response=await fetch(`${url.origin}/api/auth/session`,{headers:{Authorization:`Bearer ${configToken}`}});
      if(!response.ok)throw new Error('Token hết hạn hoặc máy chủ chưa cho phép Extension ID này.');
      await chrome.storage.local.set({apiBase:url.origin});await chrome.storage.session.set({authToken:configToken});
      setApiBase(url.origin);setAuthToken(configToken);setConfigToken('');
    }catch(e){setErrorMsg(e instanceof Error?e.message:'Không thể kết nối.');}finally{setConnecting(false);}
  }
  async function disconnect(){await chrome.storage.session.remove('authToken');setAuthToken('');setWorkspaces([]);setExtractedData(null);}
  useEffect(()=>{if(typeof chrome==='undefined'||!chrome.storage)return;void Promise.all([chrome.storage.local.get('apiBase'),chrome.storage.session.get('authToken')]).then(([config,session])=>{setApiBase(config.apiBase||'');setConfigBase(config.apiBase||'https://');setAuthToken(session.authToken||'');});},[]);

  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>('');
  const [selectedMarket, setSelectedMarket] = useState('US');
  const [captureType, setCaptureType] = useState<'product' | 'ad'>('product');

  const [analyzing, setAnalyzing] = useState(false);
  const [extractedData, setExtractedData] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);

  // Fetch workspaces on mount
  useEffect(() => {
    async function fetchWorkspaces() {
      try {
        const response=await apiFetch('/api/workspaces');
        if(response.status===401){await disconnect();throw new Error('Phiên extension hết hạn. Tạo token mới trong ứng dụng.');}
        const res=await response.json();
        if (res.success && res.data.length > 0) {
          setWorkspaces(res.data);
          setSelectedWorkspaceId(res.data[0].id);
          setSelectedMarket(res.data[0].targetMarket || 'US');
          setServerOnline(true);
        } else {
          setServerOnline(false);
        }
      } catch {
        setServerOnline(false);
      }
    }
    if(apiBase&&authToken)void fetchWorkspaces();
  }, [apiBase,authToken]);

  const handleAnalyzeCurrentTab = async () => {
    setAnalyzing(true);
    setErrorMsg('');
    setSavedSuccess(false);

    try {
      if (typeof chrome === 'undefined' || !chrome.tabs) {
        setErrorMsg('Mở bản build trong Chrome Extension để phân tích tab. Chế độ xem trước không thu thập dữ liệu.');
        return;
      }

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        setErrorMsg('Không tìm thấy tab đang mở.');
        return;
      }

      // Read bounded DOM payload (at most 100KB HTML, no cookies or session storage - C3)
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const allowed=['@context','@type','name','description','image','brand','category','sku','offers','price','lowPrice','highPrice','priceCurrency','availability','aggregateRating','ratingValue','reviewCount','offerCount'];
          const project=(value:any):any=>Array.isArray(value)?value.slice(0,50).map(project):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>allowed.includes(key)).map(([key,item])=>[key,project(item)])):typeof value==='string'?value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[redacted]'):value;
          const metadata=Array.from(document.querySelectorAll('meta[property^="og:"], meta[property^="product:"], meta[name="description"], link[rel="canonical"], title')).map(node=>node.outerHTML);
          for(const node of document.querySelectorAll('script[type="application/ld+json"]')){
            if((node.textContent||'').length>100000)continue;
            try{const parsed=JSON.parse(node.textContent||'null');const values=Array.isArray(parsed)?parsed:parsed?.['@graph']||[parsed];for(const value of values){if(value&&[value['@type']].flat().includes('Product'))metadata.push('<script type="application/ld+json">'+JSON.stringify(project(value)).replace(/</g,'\\u003c')+'</script>');}}catch{}
          }
          return {url:window.location.href,title:document.title,html:metadata.join('\n').slice(0,100000)};
        },
      });

      const payload = results[0]?.result;
      if (!payload) {
        setErrorMsg('Không thể đọc nội dung tab. Hãy kiểm tra quyền activeTab.');
        return;
      }

      const res = await apiFetch('/api/extension/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, workspaceId: selectedWorkspaceId }),
      }).then((r) => r.json());

      if (res.blocked) {
        setErrorMsg(`Trang có cơ chế chặn: ${res.reason}. Bạn có thể chỉnh sửa thông tin thủ công trước khi lưu.`);
        setExtractedData({
          title: payload.title,
          url: payload.url,
          currency: '',
          salePrice: null,
          blocked: true,
        });
      } else if (res.success) {
        setExtractedData(res.data);
        setServerOnline(true);
      } else {
        setErrorMsg((typeof res.error === 'object' ? res.error.message : res.error) || 'Lỗi máy chủ trích xuất');
      }
    } catch (err: any) {
      setServerOnline(false);
      setErrorMsg(`Không thể kết nối máy chủ CRH: ${err.message}`);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveToHub = async () => {
    if (!extractedData) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const targetWsId = selectedWorkspaceId;
      if(!targetWsId)throw new Error('Chọn workspace trước khi lưu.');

      if (captureType === 'product') {
        const res = await apiFetch('/api/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: targetWsId,
            title: extractedData.title,
            brand: extractedData.brand || 'Observed Brand',
            url: extractedData.url || extractedData.canonicalUrl,
            salePrice: extractedData.salePrice ? parseFloat(extractedData.salePrice) : null,
            originalPrice: extractedData.originalPrice ? parseFloat(extractedData.originalPrice) : null,
            currency: extractedData.currency,
            market: selectedMarket,
            category: extractedData.category || 'General',
            description: extractedData.description || undefined,
            imageUrl: extractedData.imageUrl || undefined,
            reviewCount: extractedData.reviewCount || 0,
            reviewRating: extractedData.reviewRating || 0,
            completenessScore: extractedData.completenessScore || 70,
            workflowState: 'discovered',
            dataMode: 'observed',
          }),
        }).then((r) => r.json());

        if (res.success) {
          setSavedSuccess(true);
        } else {
          setErrorMsg((typeof res.error === 'object' ? res.error.message : res.error) || 'Lỗi khi lưu sản phẩm vào Hub');
        }
      } else {
        // Save as Ad Creative
        const res = await apiFetch('/api/ads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: targetWsId,
            advertiserName: extractedData.brand || 'Observed Advertiser',
            platform: 'meta',
            format: 'video',
            headline: extractedData.title,
            hookText: extractedData.title,
            sourceUrl: extractedData.url,
            country: selectedMarket,
            status: 'unknown',
            evidenceStatus: 'unverified',
            dataMode: 'observed',
            recordedBy: 'Chrome Extension',
          }),
        }).then((r) => r.json());

        if (res.success) {
          setSavedSuccess(true);
        } else {
          setErrorMsg((typeof res.error === 'object' ? res.error.message : res.error) || 'Lỗi khi lưu ad creative vào Hub');
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Lỗi kết nối máy chủ CRH');
    } finally {
      setSaving(false);
    }
  };

  if(!authToken)return <main className="w-96 bg-slate-50 p-5 text-slate-900"><p className="text-xs font-mono text-teal-700">COMMERCE RESEARCH HUB</p><h1 className="mt-4 text-xl font-semibold">Kết nối ứng dụng</h1><p className="mt-2 text-xs text-slate-500">Tạo token trong mục Truy cập & Chrome Extension của ứng dụng.</p><label className="mt-5 block text-sm">Địa chỉ ứng dụng<input aria-label="Địa chỉ ứng dụng" value={configBase} onChange={e=>setConfigBase(e.target.value)} className="mt-1 w-full rounded border p-2"/></label><label className="mt-3 block text-sm">Token extension<input aria-label="Token extension" type="password" value={configToken} onChange={e=>setConfigToken(e.target.value)} className="mt-1 w-full rounded border p-2"/></label>{errorMsg&&<p role="alert" className="mt-3 text-xs text-rose-700">{errorMsg}</p>}<button disabled={connecting} onClick={connect} className="mt-5 w-full rounded bg-teal-700 p-2 font-semibold text-white">{connecting?'Đang kết nối…':'Kết nối'}</button></main>;

  return (
    <div className="p-4 bg-slate-50 text-slate-900 min-h-[480px] w-96 flex flex-col justify-between font-sans">
      <div>
<div className="mb-2 flex justify-between text-xs"><span>{apiBase}</span><button onClick={disconnect}>Ngắt kết nối</button></div>
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-teal-600 text-white font-bold text-xs flex items-center justify-center">
              CRH
            </div>
            <div>
              <span className="font-bold text-xs text-slate-900 block leading-tight">COMMERCE RESEARCH</span>
              <span className="text-[10px] text-teal-700 font-medium">Manifest V3 · Truy cập có xác thực</span>
            </div>
          </div>
          <span
            className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded ${
              serverOnline
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-800'
            }`}
          >
            {serverOnline ? '● Đã kết nối' : '○ Server Offline'}
          </span>
        </div>

        {/* Workspace & Market Picker (C3) */}
        <div className="mt-3 p-2.5 rounded-xl bg-white border border-slate-200 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <label className="font-semibold text-slate-700">Lưu vào Workspace:</label>
            <select
              aria-label="Lưu vào Workspace"
              value={selectedWorkspaceId}
              onChange={(e) => setSelectedWorkspaceId(e.target.value)}
              className="px-2 py-1 border border-slate-300 rounded text-xs bg-slate-50 max-w-[190px] truncate"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.targetMarket} · {w.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700">Loại bản ghi:</span>
            <div className="flex gap-2">
              <label className="flex items-center gap-1 cursor-pointer text-[11px]">
                <input
                  type="radio"
                  name="captureType"
                  value="product"
                  checked={captureType === 'product'}
                  onChange={() => setCaptureType('product')}
                  className="accent-teal-600"
                />
                <span>Sản phẩm</span>
              </label>
              <label className="flex items-center gap-1 cursor-pointer text-[11px]">
                <input
                  type="radio"
                  name="captureType"
                  value="ad"
                  checked={captureType === 'ad'}
                  onChange={() => setCaptureType('ad')}
                  className="accent-teal-600"
                />
                <span>Ad Creative</span>
              </label>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div className="mt-3">
          <button
            onClick={handleAnalyzeCurrentTab}
            disabled={analyzing}
            className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition"
          >
            <Search className="w-4 h-4" />
            {analyzing ? 'Đang đọc DOM & JSON-LD...' : 'Trích xuất Trang Tab Hiện tại'}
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
          <div className="mt-3 space-y-2.5 text-xs bg-white p-3 rounded-xl border border-slate-200">
            {extractedData.duplicateCandidate && (
              <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                ⚠️ Phát hiện sản phẩm tương tự đã có trong Hub: "{extractedData.duplicateCandidate.title}".
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tiêu đề</label>
              <input
                type="text"
                aria-label="Tiêu đề"
                value={extractedData.title || ''}
                onChange={(e) => setExtractedData({ ...extractedData, title: e.target.value })}
                className="mt-1 w-full px-2 py-1 border border-slate-300 rounded text-xs font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Giá quan sát</label>
                <input
                  type="number"
                  step="0.01"
                  aria-label="Giá quan sát"
                value={extractedData.salePrice ?? ''}
                  onChange={(e) => setExtractedData({ ...extractedData, salePrice: e.target.value })}
                  placeholder="0.00"
                  className="mt-1 w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Tiền tệ</label>
                <input
                  type="text"
                  aria-label="Tiền tệ"
                value={extractedData.currency || ''}
                  onChange={(e) => setExtractedData({ ...extractedData, currency: e.target.value })}
                  className="mt-1 w-full px-2 py-1 border border-slate-300 rounded text-xs font-mono uppercase"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Thương hiệu (Brand)</label>
              <input
                type="text"
                aria-label="Thương hiệu"
                value={extractedData.brand || ''}
                onChange={(e) => setExtractedData({ ...extractedData, brand: e.target.value })}
                className="mt-1 w-full px-2 py-1 border border-slate-300 rounded text-xs"
              />
            </div>

            {savedSuccess && (
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Đã lưu thành công vào Workspace!
              </div>
            )}
          </div>
        )}
      </div>

      {/* Save Button */}
      {extractedData && (
        <div className="pt-3 border-t border-slate-200 mt-3">
          <button
            onClick={handleSaveToHub}
            disabled={saving || savedSuccess || (captureType === 'product' && (!extractedData.currency || !extractedData.title))}
            className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Đang lưu vào Hub...' : savedSuccess ? 'Đã lưu xong' : 'Lưu vào Hub'}
          </button>
        </div>
      )}
    </div>
  );
}
