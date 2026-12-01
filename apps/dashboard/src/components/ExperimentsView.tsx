'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Ad,
  Experiment,
  Product,
  AdPlatform,
  DATA_MODE_LABELS,
  apiErrorMessage,
} from '@crh/shared';
import { evaluateExperimentMetrics, calculateThreeScenarios } from '@crh/analysis';
import { ModalDialog } from './ui/Drawer';
import { ProductCombobox } from './ui/ProductCombobox';
import {
  FlaskConical,
  Plus,
  Info,
  Sparkles,
  RefreshCw,
  Upload,
  PlugZap,
  Pause,
  Play,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Target,
  TrendingUp,
} from 'lucide-react';

const EXPERIMENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Chưa chạy',
  testing: '● Đang test',
  continue: '● Scale / Thắng',
  paused: 'Tạm dừng',
  rejected: 'Dừng / Loại',
};

interface AdAccountConn {
  source: 'meta_ads' | 'tiktok_ads';
  account: string;
  status: 'connected' | 'degraded' | 'not_connected';
  lastSuccessAt: string | null;
  errorCode: string | null;
}

export interface ExperimentPrefill {
  productId?: string;
  ad?: Ad;
  nonce?: number;
}

interface ExperimentsViewProps {
  workspaceId: string;
  isAdmin?: boolean;
  experiments: Experiment[];
  products: Product[];
  ads?: Ad[];
  costScenarios?: Array<{ productId: string } & Record<string, any>>;
  defaultMarket?: string;
  defaultCurrency?: string;
  prefill?: ExperimentPrefill | null;
  onPrefillConsumed?: () => void;
  onAddExperiment: (exp: any) => Promise<Experiment | void>;
  onUpdateExperiment: (id: string, updates: any) => Promise<void>;
  onDeleteExperiment?: (id: string) => Promise<void>;
  onExperimentsSynced?: (experiments: Experiment[]) => void;
}

function fmtMoney(amount: number, currency?: string) {
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((currency || '').toUpperCase());
  return zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2);
}

export function ExperimentsView({
  workspaceId,
  isAdmin = false,
  experiments,
  products,
  ads = [],
  costScenarios = [],
  defaultMarket = 'VN',
  defaultCurrency = 'VND',
  prefill,
  onPrefillConsumed,
  onAddExperiment,
  onUpdateExperiment,
  onDeleteExperiment,
  onExperimentsSynced,
}: ExperimentsViewProps) {
  // Ad Account Connections (Meta & TikTok API)
  const [connections, setConnections] = useState<Record<'meta_ads' | 'tiktok_ads', AdAccountConn> | null>(null);
  const [connectModal, setConnectModal] = useState<'meta_ads' | 'tiktok_ads' | null>(null);
  const [connForm, setConnForm] = useState({ accountId: '', accessToken: '' });
  const [connBusy, setConnBusy] = useState(false);
  const [syncBusy, setSyncBusy] = useState<'meta_ads' | 'tiktok_ads' | null>(null);
  const [controlBusyId, setControlBusyId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // CSV Report Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvPlatform, setCsvPlatform] = useState<'meta' | 'tiktok' | 'google'>(AdPlatform.META);
  const [csvText, setCsvText] = useState('');
  const [csvBusy, setCsvBusy] = useState(false);

  // Create Experiment Modal + AI Blueprint
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBriefMeta, setAiBriefMeta] = useState<{
    provider?: string;
    testingStructure?: string;
    killRules?: string[];
    scaleRules?: string[];
    metricsSource?: 'unit_economics' | 'price_estimate';
    metricsWarning?: string;
  } | null>(null);

  const [formData, setFormData] = useState({
    productId: '',
    productTitle: '',
    campaignName: '',
    externalCampaignId: '',
    hypothesis: '',
    audienceTargeting: '',
    creativeAnglesText: '',
    linkedAdIds: [] as string[],
    market: defaultMarket,
    adPlatform: AdPlatform.META as 'meta' | 'tiktok' | 'google',
    dailyBudget: '' as number | string,
    maxBudget: '' as number | string,
    currency: defaultCurrency,
    targetCPA: '' as number | string,
    stopLossCPA: '' as number | string,
    targetROAS: '' as number | string,
    owner: '',
    dataSource: 'Meta Ads Manager',
    attributionWindow: '7-day click / 1-day view',
  });
  const [submitting, setSubmitting] = useState(false);

  // Inline Result Editor
  const [editingId, setEditingId] = useState<string | null>(null);
  const [resultForm, setResultForm] = useState({
    currentSpend: '',
    currentOrders: '',
    currentRevenue: '',
    impressions: '',
    clicks: '',
    status: 'testing',
    decisionNotes: '',
    lessonsLearned: '',
  });
  const [savingResult, setSavingResult] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  const refreshConnections = async () => {
    if (!workspaceId) return;
    try {
      const res = await fetch(`/api/connections/ads?workspaceId=${encodeURIComponent(workspaceId)}`).then((r) => r.json());
      if (res.success) setConnections(res.data);
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    void refreshConnections();
  }, [workspaceId]);

  // Targets derived from Unit Economics
  const targetsFor = (productId: string) => {
    const scenario = costScenarios.find((c) => c.productId === productId);
    if (!scenario || scenario.productCostCOGS == null) return null;
    const base = calculateThreeScenarios(scenario as any).base;
    return base.targetCPA > 0 && base.targetROAS ? { targetCPA: base.targetCPA, targetROAS: base.targetROAS } : null;
  };

  const selectProduct = (productId: string) => {
    const product = products.find((p) => p.id === productId);
    const targets = targetsFor(productId);
    const cur = product?.currency || defaultCurrency;
    setFormData((prev) => ({
      ...prev,
      productId,
      productTitle: product?.title || '',
      market: product?.market || prev.market,
      currency: cur,
      campaignName: prev.campaignName || (product ? `[TEST] ${product.title.slice(0, 48)}` : ''),
      ...(targets
        ? {
            targetCPA: targets.targetCPA,
            stopLossCPA: Math.round(targets.targetCPA * 1.35),
            targetROAS: targets.targetROAS,
          }
        : {}),
    }));
  };

  // Handle handoff from ProductsView or AdsView
  useEffect(() => {
    if (!prefill) return;
    const prod = prefill.productId ? products.find((p) => p.id === prefill.productId) : prefill.ad?.productId ? products.find((p) => p.id === prefill.ad!.productId) : undefined;
    const ad = prefill.ad;
    const targets = prod ? targetsFor(prod.id) : null;
    const counterHooks = ad?.aiAnalysis?.counterAngles?.length
      ? ad.aiAnalysis.counterAngles
      : ad?.hookText
        ? [`Đánh đối trọng hook "${ad.hookText.slice(0, 80)}" bằng video UGC test thực tế.`]
        : [];
    const platform =
      ad?.platform === AdPlatform.TIKTOK
        ? AdPlatform.TIKTOK
        : ad?.platform === AdPlatform.GOOGLE
          ? AdPlatform.GOOGLE
          : AdPlatform.META;

    setFormData((prev) => ({
      ...prev,
      productId: prod?.id || '',
      productTitle: prod?.title || ad?.headline || '',
      campaignName: prod
        ? `[TEST] ${prod.title.slice(0, 44)}`
        : ad
          ? `[COUNTER] ${ad.advertiserName} · ${(ad.headline || '').slice(0, 32)}`
          : '',
      adPlatform: platform,
      market: prod?.market || ad?.country || defaultMarket,
      currency: prod?.currency || defaultCurrency,
      hypothesis: ad
        ? `Thử nghiệm góc đánh đối trọng với mẫu ad của ${ad.advertiserName} ("${(ad.hookText || ad.headline || '').slice(0, 80)}") nhằm tối ưu CPA và ROAS.`
        : prev.hypothesis,
      creativeAnglesText: counterHooks.join('\n'),
      linkedAdIds: ad ? [ad.id] : [],
      ...(targets
        ? {
            targetCPA: targets.targetCPA,
            stopLossCPA: Math.round(targets.targetCPA * 1.35),
            targetROAS: targets.targetROAS,
          }
        : {}),
    }));
    setAiBriefMeta(null);
    setIsModalOpen(true);
    onPrefillConsumed?.();
  }, [prefill?.nonce]);

  const handleGenerateAiBrief = async () => {
    if (!formData.productId) return;
    setAiBriefLoading(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'campaign_brief',
          workspaceId,
          productId: formData.productId,
          adIds: formData.linkedAdIds,
          platform: formData.adPlatform,
        }),
      }).then((r) => r.json());

      if (res.success && res.data) {
        const b = res.data;
        const asText = (v: unknown): string => {
          if (typeof v === 'string') return v;
          if (typeof v === 'number' || typeof v === 'boolean') return String(v);
          if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(' · ');
          if (v && typeof v === 'object') {
            return Object.entries(v as Record<string, unknown>)
              .map(([k, val]) => `${k}: ${asText(val)}`)
              .filter(Boolean)
              .join(' | ');
          }
          return '';
        };
        const asLines = (v: unknown): string[] =>
          Array.isArray(v) ? v.map(asText).filter(Boolean) : [];

        setFormData((prev) => ({
          ...prev,
          campaignName: asText(b.campaignName) || prev.campaignName,
          adPlatform: b.recommendedPlatform || prev.adPlatform,
          hypothesis: asText(b.hypothesis) || prev.hypothesis,
          audienceTargeting: asText(b.audienceTargeting) || prev.audienceTargeting,
          creativeAnglesText: asLines(b.creativeAngles).length ? asLines(b.creativeAngles).join('\n') : prev.creativeAnglesText,
          dailyBudget: b.dailyBudget ?? prev.dailyBudget,
          maxBudget: b.maxBudget ?? prev.maxBudget,
          targetCPA: b.targetCPA ?? prev.targetCPA,
          stopLossCPA: b.stopLossCPA ?? prev.stopLossCPA,
          targetROAS: b.targetROAS ?? prev.targetROAS,
          currency: b.currency || prev.currency,
        }));
        setAiBriefMeta({
          provider: asText(b.provider),
          testingStructure: asText(b.testingStructure),
          killRules: asLines(b.killRules),
          scaleRules: asLines(b.scaleRules),
          metricsSource: b.metricsSource === 'unit_economics' ? 'unit_economics' : 'price_estimate',
          metricsWarning: asText(b.metricsWarning) || undefined,
        });
      }
    } finally {
      setAiBriefLoading(false);
    }
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectModal) return;
    setConnBusy(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/connections/ads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          source: connectModal,
          accountId: connForm.accountId,
          accessToken: connForm.accessToken,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setStatusNotice({ tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      setStatusNotice({
        tone: 'ok',
        text: `Đã kết nối & xác minh tài khoản ${res.data?.accountName || res.data?.account}.`,
      });
      setConnectModal(null);
      setConnForm({ accountId: '', accessToken: '' });
      await refreshConnections();
    } finally {
      setConnBusy(false);
    }
  };

  const handleDisconnect = async (source: 'meta_ads' | 'tiktok_ads') => {
    setConnBusy(true);
    try {
      await fetch('/api/connections/ads', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, source }),
      });
      await refreshConnections();
      setStatusNotice({ tone: 'ok', text: `Đã ngắt kết nối ${source === 'meta_ads' ? 'Meta Ads' : 'TikTok Ads'}.` });
    } finally {
      setConnBusy(false);
    }
  };

  const handleSyncPlatform = async (source: 'meta_ads' | 'tiktok_ads') => {
    setSyncBusy(source);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/connections/ads/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, source }),
      }).then((r) => r.json());
      if (!res.success) {
        setStatusNotice({ tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      if (res.data?.experiments && onExperimentsSynced) {
        onExperimentsSynced(res.data.experiments);
      }
      setStatusNotice({
        tone: 'ok',
        text: `Đã đồng bộ ${res.data.synced} chiến dịch từ ${source === 'meta_ads' ? 'Meta Ads' : 'TikTok Ads'} (Mới: ${res.data.created}, Cập nhật: ${res.data.updated}).`,
      });
      await refreshConnections();
    } finally {
      setSyncBusy(null);
    }
  };

  const handleImportCsv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvText.trim()) return;
    setCsvBusy(true);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/connections/ads/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          mode: 'csv',
          platform: csvPlatform,
          csvText,
          currency: defaultCurrency,
          market: defaultMarket,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setStatusNotice({ tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      if (res.data?.experiments && onExperimentsSynced) {
        onExperimentsSynced(res.data.experiments);
      }
      setCsvModalOpen(false);
      setCsvText('');
      setStatusNotice({
        tone: 'ok',
        text: `Đã nhập ${res.data.synced} chiến dịch từ báo cáo CSV (Mới: ${res.data.created}, Cập nhật: ${res.data.updated}).`,
      });
    } finally {
      setCsvBusy(false);
    }
  };

  const handleToggleRemoteCampaign = async (exp: Experiment, nextStatus: 'ACTIVE' | 'PAUSED') => {
    setControlBusyId(exp.id);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/connections/ads/sync', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, experimentId: exp.id, status: nextStatus }),
      }).then((r) => r.json());
      if (!res.success) {
        setStatusNotice({ tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      await onUpdateExperiment(exp.id, {
        externalStatus: nextStatus,
        status: nextStatus === 'ACTIVE' ? 'testing' : 'paused',
      });
      setStatusNotice({
        tone: 'ok',
        text: `Đã ${nextStatus === 'ACTIVE' ? 'bật chạy lại' : 'tạm dừng'} chiến dịch "${exp.campaignName || exp.productTitle}" trên ${exp.adPlatform.toUpperCase()}.`,
      });
    } finally {
      setControlBusyId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.hypothesis) return;
    setSubmitting(true);
    try {
      const creativeAngles = formData.creativeAnglesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await onAddExperiment({
        productId: formData.productId || undefined,
        productTitle: formData.productTitle || formData.campaignName || 'Chiến dịch thử nghiệm',
        campaignName: formData.campaignName || formData.productTitle || 'Chiến dịch thử nghiệm',
        externalCampaignId: formData.externalCampaignId.trim() || undefined,
        linkedAdIds: formData.linkedAdIds.length ? formData.linkedAdIds : undefined,
        creativeAngles: creativeAngles.length ? creativeAngles : undefined,
        audienceTargeting: formData.audienceTargeting.trim() || undefined,
        hypothesis: formData.hypothesis,
        market: formData.market,
        adPlatform: formData.adPlatform,
        dailyBudget: formData.dailyBudget ? Number(formData.dailyBudget) : undefined,
        maxBudget: Number(formData.maxBudget) || 0,
        currency: formData.currency,
        targetCPA: Number(formData.targetCPA) || 0,
        stopLossCPA: formData.stopLossCPA ? Number(formData.stopLossCPA) : undefined,
        targetROAS: Number(formData.targetROAS) || 2,
        currentSpend: 0,
        currentOrders: 0,
        currentRevenue: 0,
        status: 'draft',
        dataSource: `${formData.adPlatform.toUpperCase()} Ads Manager`,
        attributionWindow: formData.attributionWindow,
        dataMode: 'user_entered',
        isDemo: false,
      });
      setIsModalOpen(false);
      setAiBriefMeta(null);
      setFormData((prev) => ({
        ...prev,
        campaignName: '',
        externalCampaignId: '',
        hypothesis: '',
        audienceTargeting: '',
        creativeAnglesText: '',
        linkedAdIds: [],
        dailyBudget: '',
        maxBudget: '',
        stopLossCPA: '',
      }));
    } finally {
      setSubmitting(false);
    }
  };

  const openResultEditor = (exp: Experiment) => {
    setEditingId(exp.id);
    setResultForm({
      currentSpend: String(exp.currentSpend || ''),
      currentOrders: String(exp.currentOrders || ''),
      currentRevenue: String(exp.currentRevenue || ''),
      impressions: exp.impressions != null ? String(exp.impressions) : '',
      clicks: exp.clicks != null ? String(exp.clicks) : '',
      status: exp.status,
      decisionNotes: exp.decisionNotes || '',
      lessonsLearned: exp.lessonsLearned || '',
    });
  };

  const saveResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId) return;
    setSavingResult(true);
    try {
      const spend = Number(resultForm.currentSpend) || 0;
      const impressions = resultForm.impressions ? Number(resultForm.impressions) : undefined;
      const clicks = resultForm.clicks ? Number(resultForm.clicks) : undefined;
      const ctr = impressions && clicks != null && impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : undefined;
      const cpc = clicks && clicks > 0 ? Math.round((spend / clicks) * 100) / 100 : undefined;

      await onUpdateExperiment(editingId, {
        currentSpend: spend,
        currentOrders: Number(resultForm.currentOrders) || 0,
        currentRevenue: Number(resultForm.currentRevenue) || 0,
        impressions,
        clicks,
        ctr,
        cpc,
        status: resultForm.status,
        decisionNotes: resultForm.decisionNotes || undefined,
        lessonsLearned: resultForm.lessonsLearned || undefined,
      });
      setEditingId(null);
    } finally {
      setSavingResult(false);
    }
  };

  // Portfolio Aggregates
  const portfolio = useMemo(() => {
    let spend = 0;
    let revenue = 0;
    let orders = 0;
    let scaling = 0;
    let active = 0;
    const dominantCur = experiments[0]?.currency || defaultCurrency;
    for (const e of experiments) {
      spend += e.currentSpend || 0;
      revenue += e.currentRevenue || 0;
      orders += e.currentOrders || 0;
      if (e.status === 'continue') scaling++;
      if (e.status === 'testing' || e.status === 'continue') active++;
    }
    const blendedRoas = spend > 0 ? revenue / spend : null;
    return { spend, revenue, orders, scaling, active, blendedRoas, currency: dominantCur };
  }, [experiments, defaultCurrency]);

  const filteredExperiments = useMemo(
    () => (statusFilter === 'ALL' ? experiments : experiments.filter((e) => e.status === statusFilter)),
    [experiments, statusFilter]
  );

  const metaConnected = connections?.meta_ads?.status === 'connected';
  const tiktokConnected = connections?.tiktok_ads?.status === 'connected';

  return (
    <div className="space-y-6">
      {/* Campaign Operations Command Banner */}
      <section className="crh-obsidian-banner p-6 space-y-4">
        <img
          src="/images/cockpit-banner-bg.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-80 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14] via-[#070b14]/90 to-[#070b14]/45"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/30 text-[10px] font-mono font-bold text-teal-300 uppercase tracking-wider">
              <Target className="w-3 h-3" aria-hidden />
              Campaign Operations &amp; Ads Sync
            </div>
            <h2 className="mt-2 text-lg sm:text-xl font-extrabold tracking-tight text-white">
              Lập kế hoạch, Đồng bộ &amp; Đo lường Chiến dịch Ads
            </h2>
            <p className="text-xs text-slate-300/90 mt-1 max-w-2xl leading-relaxed">
              Sinh kế hoạch test 3 Hook từ Unit Economics &amp; Ad đối thủ, đồng bộ số liệu trực tiếp qua Meta / TikTok Marketing API (hoặc CSV Ads Manager) và đánh giá ngưỡng cắt lỗ CPA / Scale ROAS tự động.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCsvModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition"
            >
              <Upload className="w-3.5 h-3.5" /> Nhập CSV Ads
            </button>
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="crh-btn-primary px-4 py-2.5 text-xs"
            >
              <Plus className="w-4 h-4" /> Tạo Campaign Test
            </button>
          </div>
        </div>

        {/* Live Ad Platform Connection Strip */}
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/10">
          {(
            [
              { key: 'meta_ads' as const, name: 'Meta Marketing API (Facebook / IG)', connected: metaConnected, conn: connections?.meta_ads },
              { key: 'tiktok_ads' as const, name: 'TikTok Business API (TikTok Ads)', connected: tiktokConnected, conn: connections?.tiktok_ads },
            ] as const
          ).map((item) => (
            <div
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/10 text-xs"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${item.connected ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                  <span className="font-bold text-white truncate">{item.name}</span>
                </div>
                <div className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
                  {item.connected
                    ? `Tài khoản: ${item.conn?.account}${item.conn?.lastSuccessAt ? ` · Sync ${new Date(item.conn.lastSuccessAt).toLocaleString('vi-VN')}` : ''}`
                    : 'Chưa kết nối — bấm Kết nối để kéo Spend/ROAS & bật/tắt campaign trực tiếp'}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {item.connected ? (
                  <>
                    <button
                      type="button"
                      disabled={syncBusy === item.key}
                      onClick={() => handleSyncPlatform(item.key)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-500/20 hover:bg-teal-500/30 border border-teal-400/30 text-[11px] font-semibold text-teal-200 disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncBusy === item.key ? 'animate-spin' : ''}`} />
                      Đồng bộ
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        disabled={connBusy}
                        onClick={() => handleDisconnect(item.key)}
                        className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-rose-500/30 text-[11px] font-semibold text-slate-300 hover:text-rose-200"
                      >
                        Ngắt
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!isAdmin}
                    title={!isAdmin ? 'Chỉ Admin workspace được cấu hình kết nối API' : undefined}
                    onClick={() => {
                      setConnectModal(item.key);
                      setConnForm({ accountId: '', accessToken: '' });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white disabled:opacity-40"
                  >
                    <PlugZap className="w-3 h-3 text-teal-300" /> Kết nối API
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {statusNotice && (
          <div
            role="status"
            className={`relative z-10 p-3 rounded-xl border text-xs flex items-center gap-2 ${
              statusNotice.tone === 'ok'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-100'
                : 'bg-rose-500/20 border-rose-400/35 text-rose-100'
            }`}
          >
            {statusNotice.tone === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}
      </section>

      {/* Portfolio KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="crh-card p-4">
          <div className="text-[11px] font-semibold text-slate-500">Tổng đã chi</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {fmtMoney(portfolio.spend, portfolio.currency)} <span className="text-xs font-semibold text-slate-400">{portfolio.currency}</span>
          </div>
        </div>
        <div className="crh-card p-4">
          <div className="text-[11px] font-semibold text-slate-500">Tổng doanh thu Ads</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-emerald-700">
            {fmtMoney(portfolio.revenue, portfolio.currency)} <span className="text-xs font-semibold text-emerald-500">{portfolio.currency}</span>
          </div>
        </div>
        <div className="crh-card p-4">
          <div className="text-[11px] font-semibold text-slate-500">ROAS gộp (Blended)</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-teal-700">
            {portfolio.blendedRoas != null ? `${portfolio.blendedRoas.toFixed(2)}x` : '—'}
          </div>
        </div>
        <div className="crh-card p-4">
          <div className="text-[11px] font-semibold text-slate-500">Tổng đơn hàng</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {portfolio.orders.toLocaleString('en-US')}
          </div>
        </div>
        <div className="crh-card p-4">
          <div className="text-[11px] font-semibold text-slate-500">Đang test / Scale</div>
          <div className="mt-1 text-xl font-extrabold font-mono tabular-nums text-slate-900">
            {portfolio.active} <span className="text-xs font-semibold text-emerald-600">({portfolio.scaling} scale)</span>
          </div>
        </div>
      </div>

      {/* Status Filter Pills */}
      {experiments.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {([['ALL', `Tất cả (${experiments.length})`], ...Object.entries(EXPERIMENT_STATUS_LABELS)] as Array<[string, string]>).map(
            ([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  statusFilter === key
                    ? 'bg-obsidian-900 text-teal-300'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            )
          )}
        </div>
      )}

      {/* Empty State */}
      {experiments.length === 0 ? (
        <div className="crh-card p-12 text-center space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center mx-auto">
            <FlaskConical className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Chưa có chiến dịch thử nghiệm nào trong Workspace
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Chọn một sản phẩm trong kho, bấm <strong>AI Lập kế hoạch &amp; 3 Hook Test</strong> để tự tính ngân sách test, CPA mục tiêu và ngưỡng cắt lỗ, hoặc đồng bộ trực tiếp từ Meta/TikTok Ads.
          </p>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="crh-btn-primary px-4 py-2.5 text-xs"
          >
            <Plus className="w-4 h-4" /> Khởi tạo Chiến dịch Đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredExperiments.map((exp) => {
            const metrics = evaluateExperimentMetrics(exp);
            const cur = exp.currency || defaultCurrency;
            const stopLossExceeded =
              exp.stopLossCPA != null &&
              exp.stopLossCPA > 0 &&
              ((metrics.actualCPA != null && metrics.actualCPA > exp.stopLossCPA) ||
                (exp.currentOrders === 0 && exp.currentSpend >= exp.stopLossCPA));
            const canRemoteControl =
              !!exp.externalCampaignId &&
              ((exp.adPlatform === AdPlatform.META && metaConnected) ||
                (exp.adPlatform === AdPlatform.TIKTOK && tiktokConnected));

            return (
              <div key={exp.id} className="crh-card-interactive p-5 space-y-4 flex flex-col justify-between">
                <div className="space-y-3.5">
                  {/* Top Meta */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-obsidian-900 text-teal-300 uppercase">
                          {exp.adPlatform} ADS
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                          {DATA_MODE_LABELS[exp.dataMode] || 'Nhập tay'}
                        </span>
                        {exp.externalCampaignId && (
                          <span className="font-mono text-[10px] text-slate-400">
                            ID: {exp.externalCampaignId}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-extrabold text-slate-900 mt-1.5 line-clamp-2">
                        {exp.campaignName || exp.productTitle}
                      </h3>
                      {exp.campaignName && exp.productTitle && exp.campaignName !== exp.productTitle && (
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">SP: {exp.productTitle}</p>
                      )}
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        exp.status === 'continue'
                          ? 'bg-emerald-100 text-emerald-800'
                          : exp.status === 'testing'
                            ? 'bg-sky-100 text-sky-800'
                            : exp.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {EXPERIMENT_STATUS_LABELS[exp.status] || exp.status}
                    </span>
                  </div>

                  {/* Hypothesis */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80 text-xs">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Giả thuyết kiểm chứng
                    </span>
                    <p className="text-slate-800 font-medium mt-0.5 leading-relaxed">&ldquo;{exp.hypothesis}&rdquo;</p>
                    {exp.audienceTargeting && (
                      <p className="text-[11px] text-slate-500 mt-1.5 pt-1.5 border-t border-slate-200/70">
                        <strong className="text-slate-700">Targeting:</strong> {exp.audienceTargeting}
                      </p>
                    )}
                  </div>

                  {/* Creative Angles / Hooks */}
                  {exp.creativeAngles && exp.creativeAngles.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-teal-800 uppercase tracking-wider">
                        Góc Creative / Hook thử nghiệm ({exp.creativeAngles.length})
                      </span>
                      <ul className="space-y-1">
                        {exp.creativeAngles.slice(0, 3).map((angle, i) => (
                          <li key={i} className="text-[11px] text-slate-700 bg-teal-50/50 border border-teal-100 rounded-lg px-2.5 py-1.5 leading-snug">
                            {angle}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Budget Utilization Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 font-semibold">
                        Tiến độ ngân sách {exp.dailyBudget ? `(${fmtMoney(exp.dailyBudget, cur)}/ngày)` : ''}
                      </span>
                      <span className="font-mono font-bold text-slate-800 tabular-nums">
                        {fmtMoney(exp.currentSpend, cur)} / {fmtMoney(exp.maxBudget, cur)} {cur} ({Math.min(999, Math.round(metrics.budgetUtilizationPercent))}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          metrics.budgetUtilizationPercent >= 90
                            ? 'bg-rose-500'
                            : metrics.budgetUtilizationPercent >= 70
                              ? 'bg-amber-500'
                              : 'bg-teal-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(2, metrics.budgetUtilizationPercent))}%` }}
                      />
                    </div>
                  </div>

                  {/* Primary KPI Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Đơn hàng</div>
                      <div className="text-xs font-extrabold font-mono text-slate-900 mt-0.5 tabular-nums">
                        {exp.currentOrders}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500">Doanh thu</div>
                      <div className="text-xs font-extrabold font-mono text-emerald-700 mt-0.5 tabular-nums">
                        {fmtMoney(exp.currentRevenue, cur)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500">CPA / Mục tiêu</div>
                      <div
                        className={`text-xs font-extrabold font-mono mt-0.5 tabular-nums ${
                          metrics.cpaTargetMet === null
                            ? 'text-slate-800'
                            : metrics.cpaTargetMet
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {metrics.actualCPA !== null ? fmtMoney(metrics.actualCPA, cur) : '—'}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">({fmtMoney(exp.targetCPA, cur)})</span>
                      </div>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500">ROAS / Target</div>
                      <div
                        className={`text-xs font-extrabold font-mono mt-0.5 tabular-nums ${
                          metrics.roasTargetMet === null
                            ? 'text-slate-800'
                            : metrics.roasTargetMet
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {metrics.actualROAS !== null ? `${metrics.actualROAS.toFixed(2)}x` : '—'}{' '}
                        <span className="text-[10px] text-slate-400 font-normal">({exp.targetROAS.toFixed(2)}x)</span>
                      </div>
                    </div>
                  </div>

                  {/* Top-of-funnel metrics (when synced/entered) */}
                  {(exp.impressions || exp.clicks || exp.ctr || exp.cpc) ? (
                    <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-100 text-[11px] font-mono text-slate-600 tabular-nums">
                      {exp.impressions != null && <span>Imp: <strong className="text-slate-900">{exp.impressions.toLocaleString('en-US')}</strong></span>}
                      {exp.clicks != null && <span>Clicks: <strong className="text-slate-900">{exp.clicks.toLocaleString('en-US')}</strong></span>}
                      {exp.ctr != null && <span>CTR: <strong className={exp.ctr >= 1.5 ? 'text-emerald-700' : 'text-amber-700'}>{exp.ctr.toFixed(2)}%</strong></span>}
                      {exp.cpc != null && <span>CPC: <strong className="text-slate-900">{fmtMoney(exp.cpc, cur)}</strong></span>}
                      {metrics.aov != null && <span>AOV: <strong className="text-slate-900">{fmtMoney(metrics.aov, cur)}</strong></span>}
                    </div>
                  ) : null}

                  {/* Automated Decision Verdict Banner */}
                  <div
                    className={`p-3 rounded-xl border text-[11px] leading-snug ${
                      stopLossExceeded || metrics.overallAssessment === 'both_missed'
                        ? 'bg-rose-50 border-rose-200 text-rose-800'
                        : metrics.overallAssessment === 'both_met'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : metrics.overallAssessment === 'mixed_metrics'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      {stopLossExceeded ? (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          CẢNH BÁO CẮT LỖ (Vượt ngưỡng CPA {fmtMoney(exp.stopLossCPA!, cur)} {cur})
                        </>
                      ) : metrics.overallAssessment === 'both_met' ? (
                        <>
                          <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ĐẠT CHUẨN SCALE — Đủ điều kiện tăng ngân sách +20–30%
                        </>
                      ) : (
                        <span>Nhận định hệ thống</span>
                      )}
                    </div>
                    <p className="mt-0.5">{metrics.systemSummary}</p>
                  </div>

                  {exp.decisionNotes && (
                    <div className="text-xs text-slate-700 bg-teal-50/60 p-2.5 rounded-xl border border-teal-100">
                      <span className="font-bold text-teal-900">Ghi chú quyết định: </span>
                      {exp.decisionNotes}
                    </div>
                  )}
                </div>

                {/* Inline Editor or Actions */}
                <div className="pt-3 border-t border-slate-100 space-y-2.5">
                  {editingId === exp.id ? (
                    <form onSubmit={saveResult} className="p-3 rounded-xl border border-teal-200 bg-teal-50/40 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                      <label className="block">
                        Đã chi ({cur})
                        <input type="number" min="0" step="any" value={resultForm.currentSpend} onChange={(e) => setResultForm({ ...resultForm, currentSpend: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 font-mono bg-white" />
                      </label>
                      <label className="block">
                        Đơn hàng
                        <input type="number" min="0" step="1" value={resultForm.currentOrders} onChange={(e) => setResultForm({ ...resultForm, currentOrders: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 font-mono bg-white" />
                      </label>
                      <label className="block">
                        Doanh thu ({cur})
                        <input type="number" min="0" step="any" value={resultForm.currentRevenue} onChange={(e) => setResultForm({ ...resultForm, currentRevenue: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 font-mono bg-white" />
                      </label>
                      <label className="block">
                        Hiển thị (Imp)
                        <input type="number" min="0" step="1" value={resultForm.impressions} onChange={(e) => setResultForm({ ...resultForm, impressions: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 font-mono bg-white" />
                      </label>
                      <label className="block">
                        Clicks
                        <input type="number" min="0" step="1" value={resultForm.clicks} onChange={(e) => setResultForm({ ...resultForm, clicks: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 font-mono bg-white" />
                      </label>
                      <label className="block">
                        Trạng thái
                        <select value={resultForm.status} onChange={(e) => setResultForm({ ...resultForm, status: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 bg-white">
                          {Object.entries(EXPERIMENT_STATUS_LABELS).map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block col-span-2 sm:col-span-3">
                        Đánh giá &amp; quyết định
                        <input value={resultForm.decisionNotes} onChange={(e) => setResultForm({ ...resultForm, decisionNotes: e.target.value })} className="mt-1 crh-input w-full px-2 py-1 bg-white" />
                      </label>
                      <div className="col-span-2 sm:col-span-3 flex justify-end gap-2">
                        <button type="button" onClick={() => setEditingId(null)} className="crh-btn-secondary px-3 py-1 text-xs">Hủy</button>
                        <button type="submit" disabled={savingResult} className="crh-btn-primary px-3 py-1 text-xs">
                          {savingResult ? 'Đang lưu...' : 'Lưu kết quả'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openResultEditor(exp)}
                          className="px-3 py-1.5 rounded-lg border border-teal-300 bg-teal-50/70 hover:bg-teal-100 text-teal-800 text-xs font-semibold transition"
                        >
                          Cập nhật số liệu
                        </button>
                        {canRemoteControl && (
                          <button
                            type="button"
                            disabled={controlBusyId === exp.id}
                            onClick={() =>
                              handleToggleRemoteCampaign(exp, exp.externalStatus === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                              exp.externalStatus === 'ACTIVE'
                                ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                                : 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {exp.externalStatus === 'ACTIVE' ? (
                              <>
                                <Pause className="w-3 h-3" /> Tạm dừng trên {exp.adPlatform.toUpperCase()}
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3" /> Bật chạy lại
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      {onDeleteExperiment && (
                        <button
                          type="button"
                          title="Xóa chiến dịch"
                          onClick={() => void onDeleteExperiment(exp.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400 font-mono">
                    <span>{exp.dataSource || 'Báo cáo nền tảng'} · {exp.attributionWindow}</span>
                    <span>
                      {exp.lastSyncedAt ? `Sync ${new Date(exp.lastSyncedAt).toLocaleString('vi-VN')}` : `${exp.market} · ${cur}`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Attribution Discipline Guide */}
      <div className="crh-card p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wide">
          <Info className="w-4 h-4 text-teal-600" />
          Quy tắc Đối soát Attribution (Chống tính trùng đơn hàng giữa các kênh)
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-600">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <strong className="text-slate-900 block mb-1">1. Doanh thu thực (Store/Shopify)</strong>
            Chỉ tính đơn đã thanh toán trừ hoàn tiền. Dùng để chốt lãi/lỗ thực tế của toàn công ty.
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <strong className="text-slate-900 block mb-1">2. Meta Ads (7d click / 1d view)</strong>
            Dùng để so sánh hiệu quả giữa các Creative/Hook bên trong tài khoản Meta.
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
            <strong className="text-slate-900 block mb-1">3. TikTok Ads (7d click)</strong>
            Không cộng dồn purchases giữa Meta và TikTok vì 1 khách có thể xem cả 2 kênh trước khi mua.
          </div>
        </div>
      </div>

      {/* Modal: Create Campaign Test + AI Campaign Blueprint */}
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Tạo Chiến dịch Thử nghiệm Ads Mới"
        description="Chọn sản phẩm và bấm AI Lập kế hoạch để tự tính ngân sách, CPA mục tiêu, ngưỡng cắt lỗ và 3 Hook 3 giây đầu"
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <label className="font-semibold text-slate-700">
                Sản phẩm thử nghiệm ({products.length.toLocaleString('en-US')} SP)
              </label>
              <button
                type="button"
                disabled={!formData.productId || aiBriefLoading}
                onClick={handleGenerateAiBrief}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-[11px] font-bold transition shadow-xs"
              >
                {aiBriefLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {aiBriefLoading ? 'Đang sinh kế hoạch...' : '✨ AI Lập kế hoạch & 3 Hook Test'}
              </button>
            </div>
            <ProductCombobox
              products={products}
              value={formData.productId}
              onChange={selectProduct}
              allowEmpty
              emptyLabel="(Chọn sản phẩm để AI tự tính CPA & viết 3 Hook...)"
            />
          </div>

          {aiBriefMeta && (
            <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1.5 text-[11px] text-teal-950">
              <div className="font-bold flex items-center justify-between gap-2 flex-wrap">
                <span>✨ Bản kế hoạch đề xuất ({aiBriefMeta.provider})</span>
                {aiBriefMeta.metricsSource === 'unit_economics' ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                    CPA/ROAS từ Unit Economics (COGS thật)
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                    CPA/ROAS ước lượng tạm (chưa có COGS)
                  </span>
                )}
              </div>
              {aiBriefMeta.metricsWarning && (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200/90 text-amber-900 flex items-start gap-1.5 leading-relaxed">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>{aiBriefMeta.metricsWarning}</span>
                </div>
              )}
              {aiBriefMeta.testingStructure && <p>{aiBriefMeta.testingStructure}</p>}
              {aiBriefMeta.killRules?.length ? (
                <p><strong className="text-rose-700">Luật cắt lỗ:</strong> {aiBriefMeta.killRules[0]}</p>
              ) : null}
              {aiBriefMeta.scaleRules?.length ? (
                <p><strong className="text-emerald-700">Luật Scale:</strong> {aiBriefMeta.scaleRules[0]}</p>
              ) : null}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="exp-name-input" className="block font-semibold text-slate-700">
                Tên chiến dịch
              </label>
              <input
                id="exp-name-input"
                type="text"
                placeholder="VD: [TEST] Áo Polo Airycool · 3 Hook UGC"
                value={formData.campaignName}
                onChange={(e) => setFormData({ ...formData, campaignName: e.target.value })}
                className="mt-1 crh-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="exp-platform-select" className="block font-semibold text-slate-700">
                Nền tảng chạy ads
              </label>
              <select
                id="exp-platform-select"
                value={formData.adPlatform}
                onChange={(e) => setFormData({ ...formData, adPlatform: e.target.value as any })}
                className="mt-1 crh-input w-full px-3 py-2 bg-white"
              >
                <option value={AdPlatform.META}>Meta Ads</option>
                <option value={AdPlatform.TIKTOK}>TikTok Ads</option>
                <option value={AdPlatform.GOOGLE}>Google Ads</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="exp-hypothesis-input" className="block font-semibold text-slate-700">
              Giả thuyết kiểm chứng (Hypothesis) *
            </label>
            <textarea
              id="exp-hypothesis-input"
              required
              rows={2}
              placeholder="VD: Video UGC quay test cận cảnh chất liệu kết hợp combo 2 áo sẽ giữ CPA <= 75,000 VND và ROAS >= 3.2x..."
              value={formData.hypothesis}
              onChange={(e) => setFormData({ ...formData, hypothesis: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="exp-angles-input" className="block font-semibold text-slate-700">
              Các góc Creative / Hook 3 giây đầu (mỗi dòng 1 góc)
            </label>
            <textarea
              id="exp-angles-input"
              rows={3}
              placeholder="Hook 1: Đừng mua áo polo nóng bí...&#10;Hook 2: Review mặc thực tế 8 tiếng văn phòng...&#10;Hook 3: Combo 2 chiếc giảm ngay..."
              value={formData.creativeAnglesText}
              onChange={(e) => setFormData({ ...formData, creativeAnglesText: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="exp-audience-input" className="block font-semibold text-slate-700">
                Đối tượng mục tiêu (Audience Targeting)
              </label>
              <input
                id="exp-audience-input"
                type="text"
                placeholder="VD: VN · 22–42 tuổi · Broad + Lookalike 1%"
                value={formData.audienceTargeting}
                onChange={(e) => setFormData({ ...formData, audienceTargeting: e.target.value })}
                className="mt-1 crh-input w-full px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="exp-ext-id-input" className="block font-semibold text-slate-700">
                Campaign ID trên Meta/TikTok (tùy chọn để auto-sync)
              </label>
              <input
                id="exp-ext-id-input"
                type="text"
                placeholder="VD: 12021048592014..."
                value={formData.externalCampaignId}
                onChange={(e) => setFormData({ ...formData, externalCampaignId: e.target.value })}
                className="mt-1 crh-input w-full px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="exp-budget-input" className="block font-semibold text-slate-700">
                Ngân sách test ({formData.currency}) *
              </label>
              <input
                id="exp-budget-input"
                type="number"
                min="0"
                step="any"
                required
                value={formData.maxBudget}
                onChange={(e) => setFormData({ ...formData, maxBudget: e.target.value })}
                className="mt-1 crh-input w-full px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label htmlFor="exp-target-cpa" className="block font-semibold text-slate-700">
                CPA mục tiêu *
              </label>
              <input
                id="exp-target-cpa"
                type="number"
                min="0"
                step="any"
                required
                value={formData.targetCPA}
                onChange={(e) => setFormData({ ...formData, targetCPA: e.target.value })}
                className="mt-1 crh-input w-full px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label htmlFor="exp-stoploss-cpa" className="block font-semibold text-rose-700">
                Ngưỡng cắt lỗ CPA
              </label>
              <input
                id="exp-stoploss-cpa"
                type="number"
                min="0"
                step="any"
                value={formData.stopLossCPA}
                onChange={(e) => setFormData({ ...formData, stopLossCPA: e.target.value })}
                className="mt-1 crh-input w-full px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label htmlFor="exp-target-roas" className="block font-semibold text-slate-700">
                ROAS mục tiêu (x) *
              </label>
              <input
                id="exp-target-roas"
                type="number"
                min="0"
                step="0.01"
                required
                value={formData.targetROAS}
                onChange={(e) => setFormData({ ...formData, targetROAS: e.target.value })}
                className="mt-1 crh-input w-full px-2.5 py-2 font-mono"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setIsModalOpen(false)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="crh-btn-primary px-4 py-2 text-xs">
              {submitting ? 'Đang lưu...' : 'Lưu Chiến dịch Test'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Connect Meta / TikTok Marketing API */}
      <ModalDialog
        open={!!connectModal}
        onClose={() => setConnectModal(null)}
        title={connectModal === 'meta_ads' ? 'Kết nối Meta Marketing API' : 'Kết nối TikTok Business API'}
        description="Token được mã hóa AES-256-GCM trước khi lưu vào PostgreSQL. Hệ thống kiểm tra xác thực trực tiếp trước khi kích hoạt."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveConnection} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">
              {connectModal === 'meta_ads' ? 'Meta Ad Account ID *' : 'TikTok Advertiser ID *'}
            </label>
            <input
              type="text"
              required
              placeholder={connectModal === 'meta_ads' ? 'act_123456789012345' : '7123456789012345678'}
              value={connForm.accountId}
              onChange={(e) => setConnForm({ ...connForm, accountId: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">
              {connectModal === 'meta_ads' ? 'System User Access Token (ads_read, ads_management) *' : 'TikTok Access Token *'}
            </label>
            <textarea
              rows={3}
              required
              placeholder="Dán access token..."
              value={connForm.accessToken}
              onChange={(e) => setConnForm({ ...connForm, accessToken: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 font-mono text-[11px]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setConnectModal(null)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={connBusy} className="crh-btn-primary px-4 py-2 text-xs">
              {connBusy ? 'Đang xác minh...' : 'Xác minh & Kết nối'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal: Import Ads Manager CSV */}
      <ModalDialog
        open={csvModalOpen}
        onClose={() => setCsvModalOpen(false)}
        title="Nhập Báo cáo CSV từ Ads Manager"
        description="Dán nội dung CSV xuất từ Meta Ads Manager hoặc TikTok Ads Manager (hỗ trợ các cột Campaign Name, Amount Spent, Impressions, Clicks, Purchases, Conversion Value)"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleImportCsv} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">Nguồn báo cáo</label>
            <select
              value={csvPlatform}
              onChange={(e) => setCsvPlatform(e.target.value as any)}
              className="mt-1 crh-input w-full px-3 py-2 bg-white"
            >
              <option value={AdPlatform.META}>Meta Ads Manager CSV</option>
              <option value={AdPlatform.TIKTOK}>TikTok Ads Manager CSV</option>
              <option value={AdPlatform.GOOGLE}>Google Ads CSV</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Nội dung CSV *</label>
            <textarea
              rows={6}
              required
              placeholder="Campaign Name,Amount Spent,Impressions,Clicks,Purchases,Purchase Conversion Value&#10;[TEST] Polo Airycool,1500000,45000,980,22,5200000"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="mt-1 crh-input w-full px-3 py-2 font-mono text-[11px]"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setCsvModalOpen(false)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={csvBusy} className="crh-btn-primary px-4 py-2 text-xs">
              {csvBusy ? 'Đang nhập...' : 'Nhập & Đồng bộ số liệu'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
