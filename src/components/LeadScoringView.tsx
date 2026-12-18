import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { Company, ScoringWeights } from '../types/gtm';

export function LeadScoringView({
  onOpenCompany,
  onToast,
}: {
  onOpenCompany: (companyId: number) => void;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [companies, setCompanies] = useState<Array<Company & { icpMatchPercentage: number }>>([]);
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [weights, setWeights] = useState<ScoringWeights>({
    companyStage: 15,
    techStackCompatibility: 20,
    hiringSignals: 15,
    aiProductRelevance: 20,
    infrastructurePain: 20,
    buyerPersonaAccess: 10,
  });
  const [loading, setLoading] = useState(true);
  const [savingWeights, setSavingWeights] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [cRes, wRes] = await Promise.all([
        apiRequest<{ items: Array<Company & { icpMatchPercentage: number }> }>('/api/companies?page=1&pageSize=100'),
        apiRequest<{ weights: ScoringWeights }>('/api/scoring/weights'),
      ]);
      setCompanies(cRes.items);
      setWeights(wRes.weights);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load scoring leaderboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const weightTotal =
    weights.companyStage +
    weights.techStackCompatibility +
    weights.hiringSignals +
    weights.aiProductRelevance +
    weights.infrastructurePain +
    weights.buyerPersonaAccess;

  async function handleSaveWeights(e: FormEvent) {
    e.preventDefault();
    if (weightTotal !== 100) {
      onToast('error', `Weights must sum to 100 (currently ${weightTotal})`);
      return;
    }
    setSavingWeights(true);
    try {
      const res = await apiRequest<{ rescoredCount: number }>('/api/scoring/weights', {
        method: 'PUT',
        body: JSON.stringify({ weights }),
      });
      onToast('success', `Saved weights and re-scored ${res.rescoredCount} accounts.`);
      await load();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update weights');
    } finally {
      setSavingWeights(false);
    }
  }

  const filtered =
    priorityFilter === 'all' ? companies : companies.filter((c) => c.priorityCategory === priorityFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Transparent Lead Scoring Engine</h1>
          <p className="text-sm text-slate-600 mt-1">
            100-point rubric with configurable weights, zero credit for missing data, and independent Score Confidence (%).
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit shrink-0">
          {(['all', 'High Priority', 'Medium Priority', 'Low Priority', 'Poor Fit'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setPriorityFilter(tier)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 ${
                priorityFilter === tier ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tier === 'all' ? 'All Tiers' : tier}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSaveWeights} className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Scoring Weight Rubric</h2>
            <span
              className={`font-mono text-xs font-semibold tabular-nums ${
                weightTotal === 100 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              Total: {weightTotal}/100
            </span>
          </div>

          {(
            [
              ['companyStage', '1. Company Stage'],
              ['techStackCompatibility', '2. Tech Stack Compatibility'],
              ['hiringSignals', '3. Hiring Signals'],
              ['aiProductRelevance', '4. AI/LLM Product Relevance'],
              ['infrastructurePain', '5. Infra & Engineering Pain'],
              ['buyerPersonaAccess', '6. Buyer Persona Access'],
            ] as Array<[keyof ScoringWeights, string]>
          ).map(([key, label]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <label htmlFor={`weight-${key}`} className="text-xs text-slate-700">
                {label}
              </label>
              <input
                id={`weight-${key}`}
                type="number"
                min={0}
                max={100}
                value={weights[key]}
                onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                className="w-20 px-2 py-1 text-xs font-mono tabular-nums text-right border border-slate-300 rounded-md"
              />
            </div>
          ))}

          <button
            type="submit"
            disabled={savingWeights || weightTotal !== 100}
            className="w-full px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md"
          >
            {savingWeights ? 'Re-scoring All...' : 'Apply Weights & Re-score All'}
          </button>
        </form>

        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading scored accounts...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50">
                    <th className="py-2.5 px-4">Company</th>
                    <th className="py-2.5 px-4">Tier</th>
                    <th className="py-2.5 px-4 text-right">Lead Score</th>
                    <th className="py-2.5 px-4 text-right">Confidence</th>
                    <th className="py-2.5 px-4 text-right">ICP Match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onOpenCompany(c.id)}
                          className="font-semibold text-slate-900 hover:text-blue-600 text-left text-sm"
                        >
                          {c.name}
                        </button>
                        <div className="text-slate-500">
                          {c.industry} · {c.isDemoData ? 'Demo fixture' : 'Public reference'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-medium">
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
                          {c.priorityCategory}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-sm font-bold text-slate-900">
                        {c.latestScore ?? 0}/100
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {c.latestConfidence ?? 0}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                        {c.icpMatchPercentage}%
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
