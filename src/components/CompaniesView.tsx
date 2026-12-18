import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { Company } from '../types/gtm';

interface ProviderStatus {
  searchProviderConfigured: boolean;
  searchProviderName: string;
  geminiConfigured: boolean;
  availableDiscoveryModes: Array<{ id: string; label: string; configured: boolean; note: string }>;
}

export function CompaniesView({
  onOpenCompany,
  onToast,
  openAddModalTrigger,
}: {
  onOpenCompany: (companyId: number) => void;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
  openAddModalTrigger: number;
}) {
  const [companies, setCompanies] = useState<Array<Company & { icpMatchPercentage: number }>>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [providers, setProviders] = useState<ProviderStatus | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('all');
  const [priority, setPriority] = useState('all');
  const [origin, setOrigin] = useState('all');
  const [page, setPage] = useState(1);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);

  // Add form state
  const [newName, setNewName] = useState('');
  const [newWebsite, setNewWebsite] = useState('');
  const [newIndustry, setNewIndustry] = useState('AI Developer Tools');
  const [newCategory, setNewCategory] = useState('AI Agents');
  const [newStage, setNewStage] = useState('Series A');
  const [newEmployees, setNewEmployees] = useState('25-50');
  const [newGeography, setNewGeography] = useState('North America');
  const [newDesc, setNewDesc] = useState('');
  const [newTechs, setNewTechs] = useState('TypeScript, Python, Kubernetes');
  const [newPain, setNewPain] = useState('');
  const [newHiring, setNewHiring] = useState('');
  const [newIsDemo, setNewIsDemo] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // CSV Import state
  const [csvText, setCsvText] = useState(
    'name,website,industry,aiCategory,companyStage,employeeRange,description,technologies\nExample AgentOps,https://agentops-demo.example,AI Developer Tools,AI Agents,Seed,11-25,Observability and replay debugging for tool-using agents,TypeScript;Python;Docker',
  );
  const [csvDemo, setCsvDemo] = useState(true);

  useEffect(() => {
    if (openAddModalTrigger > 0) {
      setShowAddModal(true);
    }
  }, [openAddModalTrigger]);

  async function loadCompanies() {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '25',
      });
      if (search.trim()) params.set('search', search.trim());
      if (industry !== 'all') params.set('industry', industry);
      if (priority !== 'all') params.set('priority', priority);
      if (origin !== 'all') params.set('origin', origin);

      const [res, prov] = await Promise.all([
        apiRequest<{ items: Array<Company & { icpMatchPercentage: number }>; total: number }>(
          `/api/companies?${params.toString()}`,
        ),
        apiRequest<ProviderStatus>('/api/providers'),
      ]);
      setCompanies(res.items);
      setTotal(res.total);
      setProviders(prov);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load companies');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCompanies();
  }, [page, industry, priority, origin]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    await loadCompanies();
  }

  async function handleCreateCompany(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ company: Company }>('/api/companies', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          website: newWebsite,
          industry: newIndustry,
          aiCategory: newCategory,
          companyStage: newStage,
          employeeRange: newEmployees,
          geography: newGeography,
          description: newDesc,
          technologies: newTechs.split(',').map((s) => s.trim()).filter(Boolean),
          technicalPainPoints: newPain,
          hiringSummary: newHiring,
          isDemoData: newIsDemo,
          dataOrigin: newIsDemo ? 'demo_fixture' : 'manual_entry',
        }),
      });
      onToast('success', `Added "${res.company.name}" and calculated initial lead score.`);
      setShowAddModal(false);
      setNewName('');
      setNewWebsite('');
      setNewDesc('');
      await loadCompanies();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to add company');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCsvImport(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiRequest<{ importedCount: number; duplicateCount: number; errors: string[] }>(
        '/api/companies/import-csv',
        {
          method: 'POST',
          body: JSON.stringify({ csv: csvText, isDemoData: csvDemo }),
        },
      );
      onToast(
        'success',
        `Imported ${res.importedCount} account(s), skipped ${res.duplicateCount} duplicate(s).`,
      );
      setShowCsvModal(false);
      await loadCompanies();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CSV import failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Target Account Discovery</h1>
          <p className="text-sm text-slate-600 mt-1">
            Discover, verify, deduplicate, and manage developer tool, AI agent, LLM, and cloud infrastructure accounts.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap"
          >
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            Add Account
          </button>
        </div>
      </div>

      {providers && !providers.searchProviderConfigured && (
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span>
            <strong className="text-slate-900">Discovery Adapter Status:</strong> External web search API is not configured (no simulated web searches are performed). Active adapters: Public Website Metadata Fetch, CSV Import, Manual Entry, and Curated Dataset.
          </span>
          <span className="font-mono text-slate-500 whitespace-nowrap">{total} accounts in database</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-2">
          <label htmlFor="company-search" className="sr-only">
            Search target accounts
          </label>
          <input
            id="company-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by company name, domain, AI category, or product description..."
            className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap"
          >
            Search
          </button>
        </form>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="filter-industry" className="block text-xs font-medium text-slate-600 mb-1">
              Industry
            </label>
            <select
              id="filter-industry"
              value={industry}
              onChange={(e) => {
                setIndustry(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Industries</option>
              <option value="AI Developer Tools">AI Developer Tools</option>
              <option value="AI Infrastructure">AI Infrastructure</option>
              <option value="Cloud Infrastructure">Cloud Infrastructure</option>
              <option value="MLOps">MLOps</option>
              <option value="Developer Productivity">Developer Productivity</option>
              <option value="LLM Applications">LLM Applications</option>
              <option value="API Platforms">API Platforms</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-priority" className="block text-xs font-medium text-slate-600 mb-1">
              Lead Priority
            </label>
            <select
              id="filter-priority"
              value={priority}
              onChange={(e) => {
                setPriority(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Priorities</option>
              <option value="High Priority">High Priority (80-100)</option>
              <option value="Medium Priority">Medium Priority (60-79)</option>
              <option value="Low Priority">Low Priority (40-59)</option>
              <option value="Poor Fit">Poor Fit (0-39)</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-origin" className="block text-xs font-medium text-slate-600 mb-1">
              Data Origin
            </label>
            <select
              id="filter-origin"
              value={origin}
              onChange={(e) => {
                setOrigin(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="all">All Sources</option>
              <option value="verified_research">Verified Reference Research</option>
              <option value="demo_fixture">Labeled Demo Fixtures</option>
              <option value="manual_entry">Manual Entry</option>
              <option value="csv_import">CSV Import</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-sm text-slate-500">Loading target accounts...</div>
        ) : companies.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">No matching target accounts found</p>
            <p className="text-xs text-slate-500">Adjust your filters or add a new company record.</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setIndustry('all');
                setPriority('all');
                setOrigin('all');
                setPage(1);
              }}
              className="px-3 py-1.5 text-xs font-medium text-blue-600 hover:underline"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                  <th className="py-2.5 px-4">Company &amp; Origin</th>
                  <th className="py-2.5 px-4">Industry / Category</th>
                  <th className="py-2.5 px-4">Stage &amp; Size</th>
                  <th className="py-2.5 px-4 text-right">ICP Match</th>
                  <th className="py-2.5 px-4 text-right">Score</th>
                  <th className="py-2.5 px-4">Priority</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {companies.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenCompany(c.id)}
                        className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                      >
                        {c.name}
                      </button>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {c.normalizedDomain} ·{' '}
                        <span className={c.isDemoData ? 'text-amber-700' : 'text-emerald-700'}>
                          {c.isDemoData ? 'Demo fixture' : c.dataOrigin.replace('_', ' ')}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      <div className="font-medium text-slate-900">{c.industry}</div>
                      <div className="text-slate-500">{c.aiCategory}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {c.companyStage} · {c.employeeRange}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-medium text-slate-800">
                      {c.icpMatchPercentage}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-semibold text-slate-900">
                      {c.latestScore ?? 0}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span
                        className={
                          c.priorityCategory === 'High Priority'
                            ? 'text-emerald-700'
                            : c.priorityCategory === 'Medium Priority'
                              ? 'text-blue-700'
                              : c.priorityCategory === 'Low Priority'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                        }
                      >
                        {c.priorityCategory ?? 'Unscored'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenCompany(c.id)}
                        className="text-xs font-medium text-blue-600 hover:text-blue-800 whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {total > 25 && (
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Page {page} of {Math.ceil(total / 25)} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page * 25 >= total}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 rounded-md disabled:opacity-40 hover:bg-slate-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Add Company Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-company-title"
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="add-company-title" className="text-base font-semibold text-slate-900">
                Add Target Account
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>

            <form onSubmit={handleCreateCompany} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-comp-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    id="new-comp-name"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Acme Agent Tools"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-web" className="block text-xs font-medium text-slate-700 mb-1">
                    Website URL
                  </label>
                  <input
                    id="new-comp-web"
                    required
                    value={newWebsite}
                    onChange={(e) => setNewWebsite(e.target.value)}
                    placeholder="https://acme-agents.dev"
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-ind" className="block text-xs font-medium text-slate-700 mb-1">
                    Industry
                  </label>
                  <input
                    id="new-comp-ind"
                    required
                    value={newIndustry}
                    onChange={(e) => setNewIndustry(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    AI / Product Category
                  </label>
                  <input
                    id="new-comp-cat"
                    required
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-stage" className="block text-xs font-medium text-slate-700 mb-1">
                    Stage (if evidenced)
                  </label>
                  <input
                    id="new-comp-stage"
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-emp" className="block text-xs font-medium text-slate-700 mb-1">
                    Employee Range
                  </label>
                  <input
                    id="new-comp-emp"
                    value={newEmployees}
                    onChange={(e) => setNewEmployees(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="new-comp-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Product Description
                </label>
                <textarea
                  id="new-comp-desc"
                  required
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Describe what the company builds based on public documentation."
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-comp-tech" className="block text-xs font-medium text-slate-700 mb-1">
                    Known Technologies (comma-separated)
                  </label>
                  <input
                    id="new-comp-tech"
                    value={newTechs}
                    onChange={(e) => setNewTechs(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor="new-comp-geo" className="block text-xs font-medium text-slate-700 mb-1">
                    Geographic Market
                  </label>
                  <input
                    id="new-comp-geo"
                    value={newGeography}
                    onChange={(e) => setNewGeography(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="new-comp-hiring" className="block text-xs font-medium text-slate-700 mb-1">
                  Hiring Signals (optional)
                </label>
                <input
                  id="new-comp-hiring"
                  value={newHiring}
                  onChange={(e) => setNewHiring(e.target.value)}
                  placeholder="e.g., Hiring Senior Platform Engineer"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label htmlFor="new-comp-pain" className="block text-xs font-medium text-slate-700 mb-1">
                  Technical Pain Indicators (optional)
                </label>
                <input
                  id="new-comp-pain"
                  value={newPain}
                  onChange={(e) => setNewPain(e.target.value)}
                  placeholder="e.g., Agent evaluation drift and latency observability"
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={newIsDemo}
                  onChange={(e) => setNewIsDemo(e.target.checked)}
                />
                <span>Label this entry as synthetic demo data</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                >
                  {submitting ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="csv-import-title"
            className="bg-white border border-slate-200 rounded-lg max-w-xl w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="csv-import-title" className="text-base font-semibold text-slate-900">
                Import Companies via CSV
              </h2>
              <button
                type="button"
                onClick={() => setShowCsvModal(false)}
                className="text-xs text-slate-500 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <form onSubmit={handleCsvImport} className="space-y-3">
              <div>
                <label htmlFor="csv-textarea" className="block text-xs font-medium text-slate-700 mb-1">
                  Paste CSV rows (required columns: name, website)
                </label>
                <textarea
                  id="csv-textarea"
                  rows={6}
                  required
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-md"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={csvDemo}
                  onChange={(e) => setCsvDemo(e.target.checked)}
                />
                <span>Mark imported records as Demo Fixtures</span>
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCsvModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                >
                  {submitting ? 'Importing...' : 'Run CSV Import'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
