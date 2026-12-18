import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type {
  BuyerPersona,
  Company,
  CompanySignal,
  CompanyTechnology,
  CompanyWebsite,
  Contact,
  GTMPlaybook,
  ICPMatchResult,
  LeadScore,
  ResearchSource,
} from '../types/gtm';

interface CompanyDetailPayload {
  company: Company;
  websiteRecord: CompanyWebsite | null;
  technologies: CompanyTechnology[];
  signals: CompanySignal[];
  personas: BuyerPersona[];
  contacts: Contact[];
  sources: ResearchSource[];
  latestScore: LeadScore | null;
  scoreHistory: LeadScore[];
  playbooks: GTMPlaybook[];
  icpMatch: ICPMatchResult | null;
}

export function CompanyDetailView({
  companyId,
  onBack,
  onToast,
  onOpenAssistant,
  onOpenPlaybookGenerator,
  onRequestConfirm,
}: {
  companyId: number;
  onBack: () => void;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
  onOpenAssistant: (companyId: number) => void;
  onOpenPlaybookGenerator: (companyId: number) => void;
  onRequestConfirm: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}) {
  const [data, setData] = useState<CompanyDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingWeb, setCheckingWeb] = useState(false);
  const [rescoring, setRescoring] = useState(false);

  // Add forms
  const [techName, setTechName] = useState('');
  const [techStatus, setTechStatus] = useState<'verified' | 'ai_inferred'>('verified');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceTitle, setSourceTitle] = useState('');
  const [sourceClaim, setSourceClaim] = useState('');

  async function loadDetail() {
    setLoading(true);
    try {
      const res = await apiRequest<CompanyDetailPayload>(`/api/companies/${companyId}`);
      setData(res);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load company intelligence');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDetail();
  }, [companyId]);

  async function handleFetchWebsite() {
    setCheckingWeb(true);
    try {
      const res = await apiRequest<{ metadata: { message: string; fetchStatus: string } }>(
        `/api/companies/${companyId}/fetch-website`,
        { method: 'POST' },
      );
      onToast('info', res.metadata.message);
      await loadDetail();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Website check failed');
    } finally {
      setCheckingWeb(false);
    }
  }

  async function handleRescore() {
    setRescoring(true);
    try {
      const res = await apiRequest<{ score: LeadScore }>(`/api/companies/${companyId}/rescore`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onToast('success', `Re-scored: ${res.score.totalScore}/100 (${res.score.priorityCategory})`);
      await loadDetail();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Re-scoring failed');
    } finally {
      setRescoring(false);
    }
  }

  async function handleAddTech(e: FormEvent) {
    e.preventDefault();
    if (!techName.trim()) return;
    try {
      await apiRequest(`/api/companies/${companyId}/technologies`, {
        method: 'POST',
        body: JSON.stringify({
          technologyName: techName.trim(),
          category: 'Stack',
          verificationStatus: techStatus,
        }),
      });
      setTechName('');
      onToast('success', 'Technology added and score recalculated');
      await loadDetail();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add technology');
    }
  }

  async function handleAddSource(e: FormEvent) {
    e.preventDefault();
    if (!sourceUrl.trim()) return;
    try {
      await apiRequest(`/api/companies/${companyId}/sources`, {
        method: 'POST',
        body: JSON.stringify({
          url: sourceUrl.trim(),
          title: sourceTitle.trim() || 'Verified Research Source',
          claimSummary: sourceClaim.trim(),
          verificationStatus: 'verified',
        }),
      });
      setSourceUrl('');
      setSourceTitle('');
      setSourceClaim('');
      onToast('success', 'Research source verified and saved');
      await loadDetail();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Invalid or duplicate source URL');
    }
  }

  function handleDeleteCompany() {
    if (!data) return;
    onRequestConfirm(
      'Delete Target Account',
      `Delete "${data.company.name}" and all associated scores, personas, signals, and playbooks?`,
      async () => {
        try {
          await apiRequest(`/api/companies/${companyId}`, { method: 'DELETE' });
          onToast('success', `Deleted "${data.company.name}"`);
          onBack();
        } catch (err) {
          onToast('error', err instanceof Error ? err.message : 'Delete failed');
        }
      },
    );
  }

  if (loading || !data) {
    return <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  const { company, technologies, signals, personas, sources, latestScore, scoreHistory, icpMatch, websiteRecord } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            Back to Company Discovery
          </button>
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-display text-2xl font-bold text-slate-900">{company.name}</h1>
            <a
              href={company.website}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-mono text-blue-600 hover:underline"
            >
              {company.website}
            </a>
          </div>
          <p className="text-xs text-slate-500">
            {company.industry} · {company.aiCategory} · {company.companyStage} · {company.employeeRange} employees ·{' '}
            <span className={company.isDemoData ? 'text-amber-700 font-medium' : 'text-emerald-700 font-medium'}>
              {company.isDemoData ? 'Demo Fixture Data' : 'Public Reference Research'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleFetchWebsite}
            disabled={checkingWeb}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            {checkingWeb ? 'Checking...' : 'Check Public Website'}
          </button>
          <button
            type="button"
            onClick={() => onOpenAssistant(company.id)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Ask AI Assistant
          </button>
          <button
            type="button"
            onClick={() => onOpenPlaybookGenerator(company.id)}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap"
          >
            Generate Playbook
          </button>
          <button
            type="button"
            onClick={handleDeleteCompany}
            className="px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 hover:bg-rose-50 rounded-md whitespace-nowrap"
          >
            Delete
          </button>
        </div>
      </div>

      {/* Top Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Lead Score</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {latestScore?.totalScore ?? 0}/100
          </p>
          <p className="text-xs text-slate-600 mt-0.5">{latestScore?.priorityCategory ?? 'Unscored'}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Score Confidence</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {latestScore?.confidenceScore ?? 0}%
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            {latestScore?.unverifiedCriteriaCount ?? 0} unverified · {latestScore?.missingCriteriaCount ?? 0} missing
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">ICP Match</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {icpMatch?.matchPercentage ?? 0}%
          </p>
          <p className="text-xs text-slate-600 mt-0.5 truncate">{icpMatch?.icpProfileName ?? 'Default ICP'}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Last Verified</p>
          <p className="mt-1 font-mono text-sm font-semibold text-slate-900 tabular-nums">
            {company.lastVerifiedAt ? company.lastVerifiedAt.slice(0, 10) : 'Unverified'}
          </p>
          <p className="text-xs text-slate-600 mt-1">Status: {company.researchStatus.replace('_', ' ')}</p>
        </div>
      </div>

      {/* Main 2-column Intelligence Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Profile, Breakdown, Tech, Sources */}
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Company Intelligence Summary</h2>
            <p className="text-sm text-slate-700 leading-relaxed">{company.description}</p>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500">AI / LLM Involvement</dt>
                <dd className="text-slate-900 mt-0.5">{company.aiInvolvement || 'Unavailable'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Headquarters &amp; Geo</dt>
                <dd className="text-slate-900 mt-0.5">
                  {company.headquarters} ({company.geography})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Hiring Summary</dt>
                <dd className="text-slate-900 mt-0.5">{company.hiringSummary || 'No hiring data recorded'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Infrastructure &amp; Pain Indicators</dt>
                <dd className="text-slate-900 mt-0.5">
                  {company.technicalPainPoints || company.infrastructureNeeds || 'Unavailable'}
                </dd>
              </div>
            </dl>
            {websiteRecord && websiteRecord.pageTitle && (
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-600">
                <span className="font-medium text-slate-800">Website Snapshot ({websiteRecord.fetchStatus}):</span>{' '}
                {websiteRecord.pageTitle}
              </div>
            )}
          </section>

          {/* Transparent Lead Score Breakdown */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Transparent Lead Score Breakdown</h2>
                <p className="text-xs text-slate-500">
                  Every criterion separates verified evidence, AI-inferred signals, and missing data (0 points).
                </p>
              </div>
              <button
                type="button"
                onClick={handleRescore}
                disabled={rescoring}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
              >
                {rescoring ? 'Scoring...' : 'Re-score'}
              </button>
            </div>

            {latestScore ? (
              <div className="divide-y divide-slate-100">
                {latestScore.breakdown.map((item) => (
                  <div key={item.key} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{item.label}</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {item.earnedPoints} / {item.maxPoints} pts
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      <span
                        className={
                          item.evidenceType === 'verified'
                            ? 'text-emerald-700 font-medium'
                            : item.evidenceType === 'ai_inferred'
                              ? 'text-amber-700 font-medium'
                              : 'text-rose-700 font-medium'
                        }
                      >
                        [{item.evidenceType.replace('_', ' ')}]
                      </span>{' '}
                      {item.evidence}
                    </p>
                    <p className="text-xs text-slate-500">{item.explanation}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No lead score computed yet.</p>
            )}

            {scoreHistory.length > 1 && (
              <div className="pt-3 border-t border-slate-100">
                <p className="text-xs font-medium text-slate-700 mb-1">Recent Score History</p>
                <div className="flex flex-wrap gap-3 text-xs font-mono tabular-nums text-slate-500">
                  {scoreHistory.slice(0, 5).map((h) => (
                    <span key={h.id}>
                      {h.scoredAt.slice(0, 10)}: {h.totalScore}/100 ({h.confidenceScore}% conf)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Tech Stack */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Technology Stack ({technologies.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {technologies.length === 0 ? (
                <p className="text-slate-500 py-2">No technologies documented yet.</p>
              ) : (
                technologies.map((t) => (
                  <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">{t.technologyName}</span>
                    <span className="text-slate-500">
                      {t.category} ·{' '}
                      <span className={t.verificationStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'}>
                        {t.verificationStatus}
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleAddTech} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-slate-100">
              <label htmlFor="add-tech-input" className="sr-only">
                Technology name
              </label>
              <input
                id="add-tech-input"
                value={techName}
                onChange={(e) => setTechName(e.target.value)}
                placeholder="Add technology (e.g. Ray, OpenTelemetry)"
                className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <select
                aria-label="Technology verification status"
                value={techStatus}
                onChange={(e) => setTechStatus(e.target.value as 'verified' | 'ai_inferred')}
                className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="verified">Verified</option>
                <option value="ai_inferred">AI Inferred</option>
              </select>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                Add Tech
              </button>
            </form>
          </section>
        </div>

        {/* Right Column: Personas, Signals, Sources */}
        <div className="lg:col-span-5 space-y-6">
          {/* Buyer Personas */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Buyer Personas ({personas.length})</h2>
            {personas.length === 0 ? (
              <p className="text-xs text-slate-500">No buyer personas mapped yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {personas.map((p) => (
                  <div key={p.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{p.jobTitle}</span>
                      <span className="font-mono tabular-nums text-blue-700 font-medium">
                        {p.relevanceScore}/100
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {p.department} · {p.decisionAuthority} · {p.verificationStatus}
                    </p>
                    <p className="text-xs text-slate-500">Pain: {p.painPoints}</p>
                    {p.contacts && p.contacts.length > 0 && (
                      <p className="text-xs text-slate-500">
                        Contact slot: {p.contacts[0].fullName}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Buying Signals */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Buying Signals ({signals.length})</h2>
            {signals.length === 0 ? (
              <p className="text-xs text-slate-500">No buying signals recorded.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {signals.map((s) => (
                  <div key={s.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{s.title}</span>
                      <span
                        className={
                          s.verificationStatus === 'verified'
                            ? 'text-emerald-700 font-medium'
                            : s.verificationStatus === 'ai_inferred'
                              ? 'text-amber-700 font-medium'
                              : 'text-slate-500'
                        }
                      >
                        {s.verificationStatus}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">{s.description}</p>
                    <p className="text-xs text-slate-400">
                      {s.signalType} · Published {s.publishedAt ?? 'Unknown'} · Relevance {s.relevanceScore}/100
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Research Sources */}
          <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Research Sources ({sources.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {sources.map((src) => (
                <div key={src.id} className="py-2 space-y-0.5">
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-blue-600 hover:underline break-all"
                  >
                    {src.url}
                  </a>
                  <p className="text-slate-600">
                    {src.title} · {src.verificationStatus}
                  </p>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddSource} className="space-y-2 pt-2 border-t border-slate-100">
              <label htmlFor="add-src-url" className="block text-xs font-medium text-slate-700">
                Attach Verified Source URL
              </label>
              <input
                id="add-src-url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://company.com/blog/launch"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <input
                aria-label="Source title"
                value={sourceTitle}
                onChange={(e) => setSourceTitle(e.target.value)}
                placeholder="Source title (e.g. Engineering Blog)"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <input
                aria-label="Source claim summary"
                value={sourceClaim}
                onChange={(e) => setSourceClaim(e.target.value)}
                placeholder="Verified claim supported by this URL"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
              <button
                type="submit"
                className="w-full px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
              >
                Add Verified Source
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
