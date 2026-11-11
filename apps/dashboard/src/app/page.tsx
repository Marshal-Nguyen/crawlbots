'use client';

import React, { useState, useEffect } from 'react';
import { Header } from '@/components/Header';
import { OverviewView } from '@/components/OverviewView';
import { StoresView } from '@/components/StoresView';
import { ProductsView } from '@/components/ProductsView';
import { AdsView } from '@/components/AdsView';
import { CompareView } from '@/components/CompareView';
import { OpportunityView } from '@/components/OpportunityView';
import { ProfitCalcView } from '@/components/ProfitCalcView';
import { ExperimentsView } from '@/components/ExperimentsView';
import { JobsView } from '@/components/JobsView';
import { ReportsView } from '@/components/ReportsView';
import { SettingsView } from '@/components/SettingsView';
import {
  Workspace,
  Store,
  Product,
  Ad,
  Experiment,
  CollectionJob,
  ResearchWorkflowState,
} from '@crh/shared';
import {
  BarChart3,
  Store as StoreIcon,
  ShoppingBag,
  Megaphone,
  GitCompare,
  Award,
  Calculator,
  FlaskConical,
  Activity,
  FileSpreadsheet,
  Settings,
} from 'lucide-react';

export default function DashboardPage() {
  const [activeTab, setActiveTab] = useState('overview');
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [jobs, setJobs] = useState<CollectionJob[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);

  // Load initial data from APIs
  useEffect(() => {
    async function loadData() {
      try {
        const [wsRes, storesRes, prodsRes, adsRes, expRes, jobsRes] = await Promise.all([
          fetch('/api/workspaces').then((r) => r.json()),
          fetch('/api/stores').then((r) => r.json()),
          fetch('/api/products').then((r) => r.json()),
          fetch('/api/ads').then((r) => r.json()),
          fetch('/api/experiments').then((r) => r.json()),
          fetch('/api/jobs').then((r) => r.json()),
        ]);

        if (wsRes.success) {
          setWorkspaces(wsRes.data);
          setActiveWorkspaceId(wsRes.data[0]?.id || '');
        }
        if (storesRes.success) setStores(storesRes.data);
        if (prodsRes.success) {
          setProducts(prodsRes.data);
          setSelectedProduct(prodsRes.data[0] || null);
        }
        if (adsRes.success) setAds(adsRes.data);
        if (expRes.success) setExperiments(expRes.data);
        if (jobsRes.success) setJobs(jobsRes.data);
      } catch (err) {
        console.error('Lỗi tải dữ liệu dashboard:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Filter data by active workspace
  const currentStores = stores.filter((s) => !activeWorkspaceId || s.workspaceId === activeWorkspaceId);
  const currentProducts = products.filter((p) => !activeWorkspaceId || p.workspaceId === activeWorkspaceId);
  const currentAds = ads.filter((a) => !activeWorkspaceId || a.workspaceId === activeWorkspaceId);
  const currentExperiments = experiments.filter((e) => !activeWorkspaceId || e.workspaceId === activeWorkspaceId);
  const currentJobs = jobs.filter((j) => !activeWorkspaceId || j.workspaceId === activeWorkspaceId);

  // Actions
  const handleAddStore = async (storeData: any) => {
    const res = await fetch('/api/stores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...storeData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (res.success) {
      setStores((prev) => [res.data, ...prev]);
    }
  };

  const handleUpdateWorkflowState = async (productId: string, newState: ResearchWorkflowState) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workflowState: newState }),
    }).then((r) => r.json());
    if (res.success) {
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? { ...p, workflowState: newState } : p))
      );
    }
  };

  const handleAddAd = async (adData: any) => {
    const res = await fetch('/api/ads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...adData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (res.success) {
      setAds((prev) => [res.data, ...prev]);
    }
  };

  const handleSaveScorecard = async (productId: string, input: any) => {
    await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        productId,
        demandScore: input.demand,
        marginScore: input.margin,
        sourcingScore: input.sourcing,
        differentiationScore: input.differentiation,
        creativeScore: input.creative,
        riskScore: input.risk,
      }),
    });
  };

  const handleAddExperiment = async (expData: any) => {
    const res = await fetch('/api/experiments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...expData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (res.success) {
      setExperiments((prev) => [res.data, ...prev]);
    }
  };

  const handleEnqueueJob = async (jobData: any) => {
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...jobData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (res.success) {
      setJobs((prev) => [res.data, ...prev]);
    } else {
      throw new Error(res.error);
    }
  };

  const tabs = [
    { id: 'overview', label: 'Tổng quan', icon: BarChart3 },
    { id: 'stores', label: 'Đối thủ & Store', icon: StoreIcon },
    { id: 'products', label: 'Sản phẩm', icon: ShoppingBag },
    { id: 'ads', label: 'Ad Intelligence', icon: Megaphone },
    { id: 'compare', label: 'So sánh & Trends', icon: GitCompare },
    { id: 'opportunity', label: 'Điểm cơ hội', icon: Award },
    { id: 'profit-calc', label: 'Unit Economics', icon: Calculator },
    { id: 'experiments', label: 'Thử nghiệm & Kết quả', icon: FlaskConical },
    { id: 'jobs', label: 'Hàng đợi & Nguồn', icon: Activity },
    { id: 'reports', label: 'Báo cáo & Export', icon: FileSpreadsheet },
    { id: 'settings', label: 'Năng lực nguồn', icon: Settings },
  ];

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white space-y-3">
        <div className="w-10 h-10 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
        <p className="text-sm font-semibold text-slate-300">Đang khởi tạo Commerce Research Hub...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Header
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onSelectWorkspace={setActiveWorkspaceId}
      />

      {/* Secondary Navigation Bar / Tabs */}
      <nav aria-label="Điều hướng chính" className="bg-white border-b border-slate-200/90 sticky top-16 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex space-x-1 overflow-x-auto py-2 no-scrollbar">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
                    isActive
                      ? 'bg-teal-50 text-teal-800 shadow-sm border border-teal-200/80 font-bold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-teal-600' : 'text-slate-400'}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'overview' && (
          <OverviewView
            stores={currentStores}
            products={currentProducts}
            ads={currentAds}
            experiments={currentExperiments}
            onNavigateTab={setActiveTab}
          />
        )}

        {activeTab === 'stores' && (
          <StoresView stores={currentStores} onAddStore={handleAddStore} />
        )}

        {activeTab === 'products' && (
          <ProductsView
            products={currentProducts}
            onUpdateWorkflowState={handleUpdateWorkflowState}
            onSelectForProfitCalc={(p) => {
              setSelectedProduct(p);
              setActiveTab('profit-calc');
            }}
            onSelectForScoring={(p) => {
              setSelectedProduct(p);
              setActiveTab('opportunity');
            }}
          />
        )}

        {activeTab === 'ads' && <AdsView ads={currentAds} onAddAd={handleAddAd} />}

        {activeTab === 'compare' && <CompareView products={currentProducts} ads={currentAds} />}

        {activeTab === 'opportunity' && (
          <OpportunityView
            products={currentProducts}
            selectedProduct={selectedProduct}
            onSelectProduct={setSelectedProduct}
            onSaveScorecard={handleSaveScorecard}
          />
        )}

        {activeTab === 'profit-calc' && (
          <ProfitCalcView
            products={currentProducts}
            selectedProduct={selectedProduct}
            onSelectProduct={setSelectedProduct}
          />
        )}

        {activeTab === 'experiments' && (
          <ExperimentsView
            experiments={currentExperiments}
            products={currentProducts}
            onAddExperiment={handleAddExperiment}
            onUpdateExperiment={async () => {}}
          />
        )}

        {activeTab === 'jobs' && (
          <JobsView jobs={currentJobs} onEnqueueJob={handleEnqueueJob} />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            products={currentProducts}
            ads={currentAds}
            stores={currentStores}
          />
        )}

        {activeTab === 'settings' && <SettingsView />}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>Commerce Research Hub v1.0 · Bản quyền nội bộ doanh nghiệp</span>
          <span className="font-mono text-[11px] text-slate-400">
            Node.js v26 · Next.js 15 · Apple Silicon M-series optimized
          </span>
        </div>
      </footer>
    </div>
  );
}

