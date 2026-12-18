import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { Company, ResearchAssistantAnswer } from '../types/gtm';

const PRESET_QUESTIONS = [
  'What does this company build?',
  'Why could this company need our product?',
  'What technologies does it publicly use?',
  'Is this company a good ICP match?',
  'Which buyer persona should we approach?',
  'What recent buying signals are available?',
  'What potential technical problems might it have?',
];

export function AssistantView({
  initialCompanyId,
  onToast,
}: {
  initialCompanyId?: number | null;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(initialCompanyId ?? null);
  const [question, setQuestion] = useState(PRESET_QUESTIONS[0]);
  const [answer, setAnswer] = useState<ResearchAssistantAnswer | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiRequest<{ items: Company[] }>('/api/companies?page=1&pageSize=100')
      .then((res) => {
        setCompanies(res.items);
        if (!selectedCompanyId && res.items.length > 0) {
          setSelectedCompanyId(res.items[0].id);
        }
      })
      .catch((err) => onToast('error', err instanceof Error ? err.message : 'Failed to load companies'));
  }, []);

  useEffect(() => {
    if (initialCompanyId) setSelectedCompanyId(initialCompanyId);
  }, [initialCompanyId]);

  async function ask(q: string) {
    if (!selectedCompanyId || !q.trim()) return;
    setLoading(true);
    try {
      const res = await apiRequest<{ answer: ResearchAssistantAnswer }>(
        `/api/companies/${selectedCompanyId}/assistant`,
        {
          method: 'POST',
          body: JSON.stringify({ question: q.trim() }),
        },
      );
      setAnswer(res.answer);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Research assistant request failed');
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    ask(question);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">AI Company Research Assistant</h1>
        <p className="text-sm text-slate-600 mt-1">
          Source-backed GTM analysis that separates verified facts, inferred hypotheses, unavailable gaps, and cited research URLs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <label htmlFor="ai-company-select" className="block text-xs font-medium text-slate-700 mb-1">
              Target Account
            </label>
            <select
              id="ai-company-select"
              value={selectedCompanyId ?? ''}
              onChange={(e) => {
                setSelectedCompanyId(Number(e.target.value));
                setAnswer(null);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.aiCategory})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-700">Quick Research Prompts</p>
            {PRESET_QUESTIONS.map((pq) => (
              <button
                key={pq}
                type="button"
                onClick={() => {
                  setQuestion(pq);
                  ask(pq);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors"
              >
                {pq}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-8 space-y-4">
          <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row gap-2">
            <label htmlFor="ai-question-input" className="sr-only">
              Ask a research question
            </label>
            <input
              id="ai-question-input"
              required
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about product, stack, ICP fit, personas, signals, or technical challenges..."
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md whitespace-nowrap"
            >
              {loading ? 'Analyzing...' : 'Ask Research Assistant'}
            </button>
          </form>

          {answer ? (
            <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-base font-semibold text-slate-900">{answer.companyName}</h2>
                <span className="text-xs font-mono text-slate-500">
                  Provider: {answer.provider === 'gemini' ? 'Gemini Interactions API' : 'Deterministic Source Fallback'}
                </span>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 mb-1">Direct Answer</h3>
                <p className="text-sm text-slate-900 leading-relaxed">{answer.directAnswer}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <h3 className="text-xs font-semibold text-emerald-700 mb-1.5">Verified Facts</h3>
                  {answer.verifiedFacts.length === 0 ? (
                    <p className="text-xs text-slate-500">No verified facts recorded yet.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {answer.verifiedFacts.map((fact, idx) => (
                        <li key={idx}>{fact}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-amber-700 mb-1.5">Inferred Hypotheses</h3>
                  {answer.inferredHypotheses.length === 0 ? (
                    <p className="text-xs text-slate-500">None inferred.</p>
                  ) : (
                    <ul className="space-y-1.5 text-xs text-slate-700 list-disc pl-4">
                      {answer.inferredHypotheses.map((hyp, idx) => (
                        <li key={idx}>{hyp}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {answer.unavailableInfo.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-rose-700 mb-1">Unavailable Information</h3>
                  <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                    {answer.unavailableInfo.map((gap, idx) => (
                      <li key={idx}>{gap}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100 text-xs">
                <p className="font-semibold text-slate-700 mb-1">Cited Sources</p>
                <div className="flex flex-wrap gap-3">
                  {answer.citedSourceUrls.map((url) => (
                    <a
                      key={url}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-blue-600 hover:underline"
                    >
                      {url}
                    </a>
                  ))}
                </div>
                <p className="text-slate-500 mt-2">{answer.confidenceNote}</p>
              </div>
            </section>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
              Select a target account and run any GTM intelligence question to inspect source-grounded findings.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
