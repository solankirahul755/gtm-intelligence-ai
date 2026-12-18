import { useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import type { ActivityLog, Company, CompanySignal } from '../types/gtm';
import { HorizontalDistributionChart } from './Charts';
import type { NavPageId } from './Shell';

interface AnalyticsPayload {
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
  recentActivity: ActivityLog[];
}

export function OverviewView({
  onOpenCompany,
  onNavigate,
}: {
  onOpenCompany: (companyId: number) => void;
  onNavigate: (page: NavPageId) => void;
}) {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [topCompanies, setTopCompanies] = useState<Array<Company & { icpMatchPercentage: number }>>([]);
  const [signals, setSignals] = useState<CompanySignal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [a, c, s] = await Promise.all([
          apiRequest<AnalyticsPayload>('/api/analytics'),
          apiRequest<{ items: Array<Company & { icpMatchPercentage: number }> }>('/api/companies?page=1&pageSize=8'),
          apiRequest<{ items: CompanySignal[] }>('/api/signals?verificationStatus=verified'),
        ]);
        if (!mounted) return;
        setAnalytics(a);
        setTopCompanies(c.items);
        setSignals(s.items.slice(0, 6));
      } catch (err) {
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to load workspace overview');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="bg-white border border-rose-200 rounded-lg p-6 text-sm text-rose-800">
        {error || 'Unable to load overview metrics.'}
      </div>
    );
  }

  const { kpis } = analytics;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 text-balance">
            Outbound GTM Command Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {kpis.verifiedReferenceCompanies} public reference accounts · {kpis.demoCompanies} labeled demo fixtures · Live database metrics
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('icp')}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Configure ICP
          </button>
          <button
            type="button"
            onClick={() => onNavigate('playbooks')}
            className="px-3 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap"
          >
            Generate Playbook
          </button>
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Target Accounts</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.totalCompanies}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.qualifiedAccounts} ICP qualified ({kpis.averageIcpMatch}% avg match)
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">High-Priority Leads</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.highPriorityLeads}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Avg lead score {kpis.averageLeadScore}/100
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Verified Buying Signals</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.verifiedSignals}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.totalSignals} total signals · {kpis.personasIdentified} personas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">Outbound Execution</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.campaignsCreated}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.playbooksGenerated} playbooks · {kpis.outreachDraftsGenerated} drafts
          </p>
        </div>
      </div>

      {/* Top Accounts + Priority Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Top Scored Target Accounts</h2>
              <p className="text-xs text-slate-500">Ranked by 100-point lead score with confidence separation</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('companies')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              View all {kpis.totalCompanies} accounts
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-4">Company</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4 text-right">ICP Match</th>
                  <th className="py-2.5 px-4 text-right">Lead Score</th>
                  <th className="py-2.5 px-4 text-right">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {topCompanies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenCompany(c.id)}
                        className="font-medium text-slate-900 hover:text-blue-600 text-left"
                      >
                        {c.name}
                      </button>
                      <div className="text-xs text-slate-500">
                        {c.normalizedDomain} · {c.companyStage} · {c.isDemoData ? 'Demo fixture' : 'Public reference'}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{c.aiCategory}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {c.icpMatchPercentage}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {c.latestScore ?? 0}/100
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-600">
                      {c.latestConfidence ?? 0}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="lg:col-span-4 space-y-6">
          <HorizontalDistributionChart
            title="Lead Priority Distribution"
            subtitle="Accounts grouped by 100-point priority tier"
            data={analytics.priorityDistribution.map((d) => ({
              label: d.category,
              value: d.count,
              tone:
                d.category === 'High Priority'
                  ? 'emerald'
                  : d.category === 'Medium Priority'
                    ? 'blue'
                    : d.category === 'Low Priority'
                      ? 'amber'
                      : 'rose',
            }))}
          />

          <section className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-slate-900">Recent Verified Signals</h3>
              <button
                type="button"
                onClick={() => onNavigate('signals')}
                className="text-xs font-medium text-blue-600 hover:text-blue-700"
              >
                All signals
              </button>
            </div>
            <ul className="divide-y divide-slate-100">
              {signals.map((sig) => (
                <li key={sig.id} className="py-2.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onOpenCompany(sig.companyId)}
                    className="text-left w-full group"
                  >
                    <p className="text-xs font-semibold text-slate-900 group-hover:text-blue-600">
                      {sig.companyName} — {sig.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {sig.signalType} · {sig.publishedAt ?? 'Date unavailable'}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="text-sm font-semibold text-slate-900 mb-3">Recent Workspace Activity</h2>
        <div className="divide-y divide-slate-100">
          {analytics.recentActivity.slice(0, 6).map((act) => (
            <div key={act.id} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
              <span className="text-slate-700">{act.details}</span>
              <span className="text-slate-400 font-mono tabular-nums whitespace-nowrap">
                {act.userName} · {act.createdAt.slice(0, 16).replace('T', ' ')}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
