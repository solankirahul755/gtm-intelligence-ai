import { useEffect, useState } from 'react';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import type { User } from '../types/gtm';
import { HorizontalDistributionChart } from './Charts';

interface AnalyticsData {
  kpis: {
    totalCompanies: number;
    demoCompanies: number;
    verifiedReferenceCompanies: number;
    qualifiedAccounts: number;
    highPriorityLeads: number;
    averageIcpMatch: number;
    averageLeadScore: number;
    verifiedSignals: number;
    totalSignals: number;
    personasIdentified: number;
    campaignsCreated: number;
    outreachDraftsGenerated: number;
    playbooksGenerated: number;
  };
  priorityDistribution: Array<{ category: string; count: number }>;
  pipelineDistribution: Array<{ status: string; count: number }>;
  industryBreakdown: Array<{ industry: string; count: number }>;
}

export function AnalyticsView({
  onToast,
}: {
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);
      const res = await apiRequest<AnalyticsData>(`/api/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [dateFrom, dateTo]);

  if (loading || !data) {
    return <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  const { kpis } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">GTM Analytics Dashboard</h1>
          <p className="text-sm text-slate-600 mt-1">
            All counts computed directly from live database tables ({kpis.verifiedReferenceCompanies} reference + {kpis.demoCompanies} demo fixtures).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div>
            <label htmlFor="analytics-from" className="block text-xs text-slate-500">
              From
            </label>
            <input
              id="analytics-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>
          <div>
            <label htmlFor="analytics-to" className="block text-xs text-slate-500">
              To
            </label>
            <input
              id="analytics-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Total Companies</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{kpis.totalCompanies}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Qualified (ICP ≥60%)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900">{kpis.qualifiedAccounts}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">High Priority (≥80)</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-700">{kpis.highPriorityLeads}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Avg ICP / Avg Score</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {kpis.averageIcpMatch}% / {kpis.averageLeadScore}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Drafts / Playbooks</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900">
            {kpis.outreachDraftsGenerated} / {kpis.playbooksGenerated}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <HorizontalDistributionChart
          title="Priority Tier Breakdown"
          subtitle="Lead scoring distribution across accounts"
          data={data.priorityDistribution.map((d) => ({
            label: d.category,
            value: d.count,
            tone: d.category === 'High Priority' ? 'emerald' : d.category === 'Medium Priority' ? 'blue' : 'amber',
          }))}
        />

        <HorizontalDistributionChart
          title="Campaign Pipeline Distribution"
          subtitle="Active & draft campaigns by stage"
          data={data.pipelineDistribution.map((p) => ({
            label: p.status,
            value: p.count,
            tone: 'slate',
          }))}
        />

        <HorizontalDistributionChart
          title="Accounts by Industry"
          subtitle="Target market concentration"
          data={data.industryBreakdown.slice(0, 7).map((ind) => ({
            label: ind.industry,
            value: ind.count,
            tone: 'blue',
          }))}
        />
      </div>
    </div>
  );
}

export function ExportCenterView({
  onToast,
}: {
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [downloading, setDownloading] = useState<string | null>(null);

  const exportsList = [
    {
      id: 'companies',
      title: 'Company List CSV',
      desc: 'All target accounts with domain, industry, AI category, ICP match %, lead score, and demo/verified origin flag.',
      filename: 'gtm_companies.csv',
    },
    {
      id: 'scores',
      title: 'Lead Scoring CSV',
      desc: 'Latest 100-point lead scores, independent confidence %, priority tiers, and unverified/missing criterion counts.',
      filename: 'gtm_lead_scores.csv',
    },
    {
      id: 'personas',
      title: 'Buyer Personas CSV',
      desc: 'Mapped buyer personas, decision-maker classifications, pain points, and verification status.',
      filename: 'gtm_buyer_personas.csv',
    },
    {
      id: 'signals',
      title: 'Buying Signals CSV',
      desc: 'Tracked buying signals, publication dates, verification status, relevance scores, and source URLs.',
      filename: 'gtm_buying_signals.csv',
    },
    {
      id: 'campaigns',
      title: 'Outbound Campaigns & Drafts CSV',
      desc: 'Campaign metadata paired with every generated cold email and LinkedIn draft.',
      filename: 'gtm_outbound_campaigns.csv',
    },
    {
      id: 'playbook-report',
      title: 'Comprehensive GTM Playbook Report (JSON)',
      desc: 'Structured report combining company intelligence, ICP qualification, scores, personas, signals, sources, and playbooks.',
      filename: 'gtm_playbook_report.json',
    },
  ];

  async function handleDownload(id: string, filename: string) {
    setDownloading(id);
    try {
      await downloadAuthenticatedFile(`/api/exports/${id}`, filename);
      onToast('success', `Downloaded ${filename}`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed');
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Export &amp; Report Center</h1>
        <p className="text-sm text-slate-600 mt-1">
          Download UTF-8 CSV exports (protected against spreadsheet formula injection) and structured GTM playbook reports.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {exportsList.map((exp) => (
          <div key={exp.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold text-slate-900">{exp.title}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{exp.desc}</p>
            </div>
            <button
              type="button"
              disabled={downloading === exp.id}
              onClick={() => handleDownload(exp.id, exp.filename)}
              className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md"
            >
              {downloading === exp.id ? 'Preparing Export...' : `Download ${exp.filename}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettingsView({
  user,
  onToast,
  onRequestConfirm,
}: {
  user: User;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
  onRequestConfirm: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}) {
  const [providers, setProviders] = useState<{
    searchProviderConfigured: boolean;
    geminiConfigured: boolean;
    availableDiscoveryModes: Array<{ id: string; label: string; configured: boolean; note: string }>;
  } | null>(null);

  useEffect(() => {
    apiRequest<{
      searchProviderConfigured: boolean;
      geminiConfigured: boolean;
      availableDiscoveryModes: Array<{ id: string; label: string; configured: boolean; note: string }>;
    }>('/api/providers')
      .then(setProviders)
      .catch(() => {});
  }, []);

  function handleResetDemo() {
    onRequestConfirm(
      'Reset Workspace Demo Dataset',
      'This restores the 42 curated target accounts, 3 ICP profiles, and sample campaigns to their clean initial state. Custom edits will be replaced.',
      async () => {
        try {
          const res = await apiRequest<{ companyCount: number }>('/api/settings/reseed', {
            method: 'POST',
            body: JSON.stringify({ force: true }),
          });
          onToast('success', `Workspace reset with ${res.companyCount} accounts.`);
        } catch (err) {
          onToast('error', err instanceof Error ? err.message : 'Failed to reset demo data');
        }
      },
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Workspace Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect active AI/discovery provider adapters, session security details, and demo workspace controls.
        </p>
      </div>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Signed-In Profile</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <p className="text-slate-500">Name</p>
            <p className="font-medium text-slate-900 mt-0.5">{user.name}</p>
          </div>
          <div>
            <p className="text-slate-500">Email</p>
            <p className="font-mono text-slate-900 mt-0.5">{user.email}</p>
          </div>
          <div>
            <p className="text-slate-500">Role</p>
            <p className="font-medium text-slate-900 mt-0.5">{user.role}</p>
          </div>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Provider Adapters &amp; Credentials Status</h2>
        {providers ? (
          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <div>
                <p className="font-medium text-slate-900">LLM Provider (Server-Side Gemini API)</p>
                <p className="text-slate-500">
                  Configured via server environment; automatically switches to deterministic source-grounded fallback if unavailable.
                </p>
              </div>
              <span className={providers.geminiConfigured ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                {providers.geminiConfigured ? 'Live Gemini Active' : 'Deterministic Fallback Active'}
              </span>
            </div>
            {providers.availableDiscoveryModes.map((mode) => (
              <div key={mode.id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-slate-900">{mode.label}</p>
                  <p className="text-slate-500">{mode.note}</p>
                </div>
                <span className={mode.configured ? 'text-emerald-700 font-medium' : 'text-slate-500 font-medium'}>
                  {mode.configured ? 'Enabled' : 'Not Configured'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Loading provider status...</p>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Reset Sample &amp; Demo Dataset</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Restore the initial 42 accounts, 3 ICPs, personas, signals, and sample campaigns.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetDemo}
          className="px-4 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-md whitespace-nowrap"
        >
          Reset Demo Data
        </button>
      </section>
    </div>
  );
}
