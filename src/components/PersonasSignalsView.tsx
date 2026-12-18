import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { BuyerPersona, Company, CompanySignal } from '../types/gtm';

export function BuyerPersonasView({
  onOpenCompany,
  onToast,
}: {
  onOpenCompany: (companyId: number) => void;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [personas, setPersonas] = useState<BuyerPersona[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [authorityFilter, setAuthorityFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [companyId, setCompanyId] = useState('');
  const [jobTitle, setJobTitle] = useState('VP of Engineering');
  const [department, setDepartment] = useState('Engineering');
  const [decisionAuthority, setDecisionAuthority] = useState<BuyerPersona['decisionAuthority']>('Primary Decision Maker');
  const [painPoints, setPainPoints] = useState('Production reliability, eval drift, and developer onboarding speed');
  const [relevanceScore, setRelevanceScore] = useState(88);

  async function load() {
    setLoading(true);
    try {
      const [pRes, cRes] = await Promise.all([
        apiRequest<{ items: BuyerPersona[] }>('/api/personas'),
        apiRequest<{ items: Company[] }>('/api/companies?page=1&pageSize=100'),
      ]);
      setPersonas(pRes.items);
      setCompanies(cRes.items);
      if (!companyId && cRes.items.length > 0) {
        setCompanyId(String(cRes.items[0].id));
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load personas');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleAddPersona(e: FormEvent) {
    e.preventDefault();
    if (!companyId) return;
    try {
      await apiRequest('/api/personas', {
        method: 'POST',
        body: JSON.stringify({
          companyId: Number(companyId),
          jobTitle,
          department,
          decisionAuthority,
          painPoints,
          relevanceScore: Number(relevanceScore),
        }),
      });
      onToast('success', `Mapped "${jobTitle}" persona and recalculated company score.`);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to map persona');
    }
  }

  const filtered =
    authorityFilter === 'all' ? personas : personas.filter((p) => p.decisionAuthority === authorityFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">Buyer Persona Intelligence</h1>
        <p className="text-sm text-slate-600 mt-1">
          Role-based decision makers and technical champions mapped per account. Unverified individuals default to role-based placeholders with zero fabricated personal emails.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleAddPersona} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Map Buyer Persona</h2>
          <div>
            <label htmlFor="persona-company" className="block text-xs font-medium text-slate-700 mb-1">
              Target Company
            </label>
            <select
              id="persona-company"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="persona-title" className="block text-xs font-medium text-slate-700 mb-1">
              Job Title
            </label>
            <input
              id="persona-title"
              required
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="CTO / VP of Engineering / Head of AI"
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="persona-dept" className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <input
                id="persona-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="persona-score" className="block text-xs font-medium text-slate-700 mb-1">
                Relevance (0-100)
              </label>
              <input
                id="persona-score"
                type="number"
                min={0}
                max={100}
                value={relevanceScore}
                onChange={(e) => setRelevanceScore(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div>
            <label htmlFor="persona-auth" className="block text-xs font-medium text-slate-700 mb-1">
              Decision Authority
            </label>
            <select
              id="persona-auth"
              value={decisionAuthority}
              onChange={(e) => setDecisionAuthority(e.target.value as BuyerPersona['decisionAuthority'])}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="Primary Decision Maker">Primary Decision Maker</option>
              <option value="Technical Champion">Technical Champion</option>
              <option value="Economic Buyer">Economic Buyer</option>
              <option value="Influencer">Influencer</option>
            </select>
          </div>
          <div>
            <label htmlFor="persona-pain" className="block text-xs font-medium text-slate-700 mb-1">
              Key Pain Points
            </label>
            <textarea
              id="persona-pain"
              rows={2}
              value={painPoints}
              onChange={(e) => setPainPoints(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <button
            type="submit"
            className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
          >
            Save Persona Mapping
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Mapped Personas ({filtered.length})
            </h2>
            <select
              aria-label="Filter by decision authority"
              value={authorityFilter}
              onChange={(e) => setAuthorityFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Authorities</option>
              <option value="Primary Decision Maker">Primary Decision Maker</option>
              <option value="Technical Champion">Technical Champion</option>
              <option value="Economic Buyer">Economic Buyer</option>
              <option value="Influencer">Influencer</option>
            </select>
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading buyer personas...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">Company</th>
                    <th className="py-2.5 px-4">Role &amp; Authority</th>
                    <th className="py-2.5 px-4">Pain Focus</th>
                    <th className="py-2.5 px-4 text-right">Relevance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-medium">
                        <button
                          type="button"
                          onClick={() => onOpenCompany(p.companyId)}
                          className="text-slate-900 hover:text-blue-600 text-left"
                        >
                          {p.companyName}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{p.jobTitle}</div>
                        <div className="text-slate-500">
                          {p.decisionAuthority} · {p.verificationStatus}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs">{p.painPoints}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {p.relevanceScore}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function BuyingSignalsView({
  onOpenCompany,
  onToast,
}: {
  onOpenCompany: (companyId: number) => void;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [signals, setSignals] = useState<CompanySignal[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [companyId, setCompanyId] = useState('');
  const [signalType, setSignalType] = useState('New AI Agent or LLM Product Launch');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [publishedAt, setPublishedAt] = useState('2026-12-10');
  const [verificationStatus, setVerificationStatus] = useState<'verified' | 'ai_inferred' | 'unverified'>('verified');

  async function load() {
    setLoading(true);
    try {
      const qs = statusFilter === 'all' ? '' : `?verificationStatus=${statusFilter}`;
      const [sRes, cRes] = await Promise.all([
        apiRequest<{ items: CompanySignal[] }>(`/api/signals${qs}`),
        apiRequest<{ items: Company[] }>('/api/companies?page=1&pageSize=100'),
      ]);
      setSignals(sRes.items);
      setCompanies(cRes.items);
      if (!companyId && cRes.items.length > 0) {
        setCompanyId(String(cRes.items[0].id));
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load signals');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function handleLogSignal(e: FormEvent) {
    e.preventDefault();
    if (!companyId) return;
    try {
      await apiRequest('/api/signals', {
        method: 'POST',
        body: JSON.stringify({
          companyId: Number(companyId),
          signalType,
          title,
          description,
          sourceUrl,
          publishedAt,
          verificationStatus,
          relevanceScore: verificationStatus === 'verified' ? 90 : 70,
        }),
      });
      onToast('success', 'Buying signal logged and lead score updated');
      setTitle('');
      setDescription('');
      setSourceUrl('');
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to log signal');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Company Signal Intelligence</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track verified, AI-inferred, and unverified buying triggers with publication dates and historical staleness guards.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
          {(['all', 'verified', 'ai_inferred', 'unverified'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                statusFilter === status ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {status === 'all' ? 'All' : status === 'ai_inferred' ? 'AI Inferred' : status === 'verified' ? 'Verified' : 'Unverified'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleLogSignal} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Record Buying Signal</h2>
          <div>
            <label htmlFor="sig-company" className="block text-xs font-medium text-slate-700 mb-1">
              Target Company
            </label>
            <select
              id="sig-company"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sig-type" className="block text-xs font-medium text-slate-700 mb-1">
              Signal Type
            </label>
            <select
              id="sig-type"
              value={signalType}
              onChange={(e) => setSignalType(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option>New AI Agent or LLM Product Launch</option>
              <option>Engineering Team Expansion</option>
              <option>AI/ML Hiring</option>
              <option>Cloud Infrastructure Hiring</option>
              <option>New Funding Announcement</option>
              <option>New Developer Platform</option>
              <option>Public Infrastructure Migration</option>
              <option>Rapid Product Expansion</option>
              <option>Publicly Documented Engineering Challenges</option>
            </select>
          </div>
          <div>
            <label htmlFor="sig-title" className="block text-xs font-medium text-slate-700 mb-1">
              Headline
            </label>
            <input
              id="sig-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Launched autonomous evaluation CLI"
              className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="sig-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Evidence Description
            </label>
            <textarea
              id="sig-desc"
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="sig-date" className="block text-xs font-medium text-slate-700 mb-1">
                Published Date
              </label>
              <input
                id="sig-date"
                type="date"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="sig-status" className="block text-xs font-medium text-slate-700 mb-1">
                Verification
              </label>
              <select
                id="sig-status"
                value={verificationStatus}
                onChange={(e) => setVerificationStatus(e.target.value as 'verified' | 'ai_inferred' | 'unverified')}
                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="verified">Verified</option>
                <option value="ai_inferred">AI Inferred</option>
                <option value="unverified">Unverified</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="sig-url" className="block text-xs font-medium text-slate-700 mb-1">
              Source URL
            </label>
            <input
              id="sig-url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://company.com/blog/post"
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <button
            type="submit"
            className="w-full px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
          >
            Log Signal
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading signals...</div>
          ) : signals.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No signals match the selected filter.</div>
          ) : (
            signals.map((sig) => (
              <div key={sig.id} className="p-4 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onOpenCompany(sig.companyId)}
                    className="font-semibold text-slate-900 hover:text-blue-600 text-sm"
                  >
                    {sig.companyName} — {sig.title}
                  </button>
                  <span
                    className={`font-medium ${
                      sig.verificationStatus === 'verified'
                        ? 'text-emerald-700'
                        : sig.verificationStatus === 'ai_inferred'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                    }`}
                  >
                    {sig.verificationStatus.replace('_', ' ')} · {sig.isCurrent ? 'Current' : 'Historical'}
                  </span>
                </div>
                <p className="text-xs text-slate-700">{sig.description}</p>
                <p className="text-xs text-slate-500">
                  {sig.signalType} · Published: {sig.publishedAt ?? 'Unknown'} · Relevance {sig.relevanceScore}/100
                  {sig.sourceUrl ? ` · ${sig.sourceUrl}` : ''}
                </p>
              </div>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
