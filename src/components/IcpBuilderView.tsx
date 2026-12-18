import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { ICPMatchResult, ICPProfile } from '../types/gtm';

interface MatchRow {
  companyId: number;
  companyName: string;
  website: string;
  industry: string;
  companyStage: string;
  isDemoData: boolean;
  match: ICPMatchResult;
}

function splitCommaList(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function IcpBuilderView({
  onToast,
  onOpenCompany,
  onRequestConfirm,
}: {
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
  onOpenCompany: (companyId: number) => void;
  onRequestConfirm: (title: string, message: string, onConfirm: () => Promise<void>) => void;
}) {
  const [profiles, setProfiles] = useState<ICPProfile[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [matches, setMatches] = useState<MatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Editable form state
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetIndustries, setTargetIndustries] = useState('');
  const [targetStages, setTargetStages] = useState('');
  const [employeeRanges, setEmployeeRanges] = useState('');
  const [geographies, setGeographies] = useState('');
  const [requiredTechStack, setRequiredTechStack] = useState('');
  const [aiCategories, setAiCategories] = useState('');
  const [hiringSignalsRequired, setHiringSignalsRequired] = useState('');
  const [engineeringTeamSizes, setEngineeringTeamSizes] = useState('');
  const [infrastructureRequirements, setInfrastructureRequirements] = useState('');
  const [painPoints, setPainPoints] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  function hydrateForm(p: ICPProfile) {
    setName(p.name);
    setDescription(p.description);
    setTargetIndustries(p.targetIndustries.join(', '));
    setTargetStages(p.targetStages.join(', '));
    setEmployeeRanges(p.employeeRanges.join(', '));
    setGeographies(p.geographies.join(', '));
    setRequiredTechStack(p.requiredTechStack.join(', '));
    setAiCategories(p.aiCategories.join(', '));
    setHiringSignalsRequired(p.hiringSignalsRequired.join(', '));
    setEngineeringTeamSizes(p.engineeringTeamSizes.join(', '));
    setInfrastructureRequirements(p.infrastructureRequirements.join(', '));
    setPainPoints(p.painPoints.join(', '));
    setIsDefault(p.isDefault);
  }

  async function loadProfiles(preferId?: number) {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: ICPProfile[] }>('/api/icps');
      setProfiles(res.items);
      const target =
        res.items.find((p) => p.id === preferId) ??
        res.items.find((p) => p.isDefault) ??
        res.items[0];
      if (target) {
        setSelectedId(target.id);
        setIsCreating(false);
        hydrateForm(target);
        const matchRes = await apiRequest<{ matches: MatchRow[] }>(`/api/icps/${target.id}/matches`);
        setMatches(matchRes.matches);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load ICP profiles');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProfiles();
  }, []);

  async function selectProfile(p: ICPProfile) {
    setIsCreating(false);
    setSelectedId(p.id);
    hydrateForm(p);
    try {
      const matchRes = await apiRequest<{ matches: MatchRow[] }>(`/api/icps/${p.id}/matches`);
      setMatches(matchRes.matches);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to evaluate ICP matches');
    }
  }

  function startNewProfile() {
    setIsCreating(true);
    setSelectedId(null);
    setName('');
    setDescription('');
    setTargetIndustries('AI Developer Tools, AI Infrastructure, Autonomous Workflows');
    setTargetStages('Seed, Series A, Series B');
    setEmployeeRanges('11-25, 25-50, 51-150');
    setGeographies('North America, Europe');
    setRequiredTechStack('TypeScript, Python, Kubernetes');
    setAiCategories('AI Agents, LLM Applications, Developer Productivity');
    setHiringSignalsRequired('Platform, AI, Infrastructure, MLOps');
    setEngineeringTeamSizes('10-25, 15-35, 25-60');
    setInfrastructureRequirements('observability, container, GPU, latency');
    setPainPoints('latency, eval, reliability, scaling');
    setIsDefault(false);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      name,
      description,
      targetIndustries: splitCommaList(targetIndustries),
      targetStages: splitCommaList(targetStages),
      employeeRanges: splitCommaList(employeeRanges),
      geographies: splitCommaList(geographies),
      requiredTechStack: splitCommaList(requiredTechStack),
      aiCategories: splitCommaList(aiCategories),
      hiringSignalsRequired: splitCommaList(hiringSignalsRequired),
      engineeringTeamSizes: splitCommaList(engineeringTeamSizes),
      infrastructureRequirements: splitCommaList(infrastructureRequirements),
      painPoints: splitCommaList(painPoints),
      isDefault,
    };

    try {
      if (isCreating || !selectedId) {
        const res = await apiRequest<{ item: ICPProfile }>('/api/icps', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast('success', `Saved ICP profile "${res.item.name}"`);
        await loadProfiles(res.item.id);
      } else {
        const res = await apiRequest<{ item: ICPProfile }>(`/api/icps/${selectedId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast('success', `Updated ICP profile "${res.item.name}"`);
        await loadProfiles(res.item.id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save ICP profile');
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    if (!selectedId) return;
    onRequestConfirm(
      'Delete ICP Profile',
      `Are you sure you want to delete "${name}"?`,
      async () => {
        try {
          await apiRequest(`/api/icps/${selectedId}`, { method: 'DELETE' });
          onToast('success', 'ICP profile deleted');
          await loadProfiles();
        } catch (err) {
          onToast('error', err instanceof Error ? err.message : 'Unable to delete ICP profile');
        }
      },
    );
  }

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Ideal Customer Profile Builder</h1>
          <p className="text-sm text-slate-600 mt-1">
            Define 10-dimension ICP criteria and evaluate qualification across your discovered target accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={startNewProfile}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap self-start sm:self-auto"
        >
          New ICP Profile
        </button>
      </div>

      {/* Saved Profiles Selector */}
      <div className="flex flex-wrap gap-2">
        {profiles.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => selectProfile(p)}
            className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
              !isCreating && selectedId === p.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {p.name}
            {p.isDefault ? ' (Default)' : ''}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form onSubmit={handleSave} className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              {isCreating ? 'Create New ICP Profile' : 'Edit ICP Configuration'}
            </h2>
            {!isCreating && profiles.length > 1 && (
              <button
                type="button"
                onClick={handleDelete}
                className="text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                Delete
              </button>
            )}
          </div>

          <div>
            <label htmlFor="icp-name" className="block text-xs font-medium text-slate-700 mb-1">
              Profile Name
            </label>
            <input
              id="icp-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="AI Agent & DevTools Series A"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <label htmlFor="icp-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              id="icp-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="icp-ind" className="block text-xs font-medium text-slate-700 mb-1">
                1. Target Industries
              </label>
              <input
                id="icp-ind"
                value={targetIndustries}
                onChange={(e) => setTargetIndustries(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-stage" className="block text-xs font-medium text-slate-700 mb-1">
                2. Company Stages
              </label>
              <input
                id="icp-stage"
                value={targetStages}
                onChange={(e) => setTargetStages(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-emp" className="block text-xs font-medium text-slate-700 mb-1">
                3. Employee Count Ranges
              </label>
              <input
                id="icp-emp"
                value={employeeRanges}
                onChange={(e) => setEmployeeRanges(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-geo" className="block text-xs font-medium text-slate-700 mb-1">
                4. Geographic Markets
              </label>
              <input
                id="icp-geo"
                value={geographies}
                onChange={(e) => setGeographies(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-tech" className="block text-xs font-medium text-slate-700 mb-1">
                5. Technology Stack
              </label>
              <input
                id="icp-tech"
                value={requiredTechStack}
                onChange={(e) => setRequiredTechStack(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-ai" className="block text-xs font-medium text-slate-700 mb-1">
                6. AI Product Categories
              </label>
              <input
                id="icp-ai"
                value={aiCategories}
                onChange={(e) => setAiCategories(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-hiring" className="block text-xs font-medium text-slate-700 mb-1">
                7. Hiring Activity Keywords
              </label>
              <input
                id="icp-hiring"
                value={hiringSignalsRequired}
                onChange={(e) => setHiringSignalsRequired(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-eng" className="block text-xs font-medium text-slate-700 mb-1">
                8. Engineering Team Sizes
              </label>
              <input
                id="icp-eng"
                value={engineeringTeamSizes}
                onChange={(e) => setEngineeringTeamSizes(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-infra" className="block text-xs font-medium text-slate-700 mb-1">
                9. Infrastructure Requirements
              </label>
              <input
                id="icp-infra"
                value={infrastructureRequirements}
                onChange={(e) => setInfrastructureRequirements(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="icp-pain" className="block text-xs font-medium text-slate-700 mb-1">
                10. Technical Pain Points
              </label>
              <input
                id="icp-pain"
                value={painPoints}
                onChange={(e) => setPainPoints(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Set as default workspace ICP profile</span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md"
          >
            {saving ? 'Saving & Evaluating...' : isCreating ? 'Create ICP Profile' : 'Save & Re-evaluate Matches'}
          </button>
        </form>

        {/* Match Results Matrix */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              ICP Qualification Results ({matches.length} Accounts)
            </h2>
            <p className="text-xs text-slate-500">
              Shows match percentage, matched criteria, missing evidence, and qualification/disqualification rationale.
            </p>
          </div>
          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {[...matches]
              .sort((a, b) => b.match.matchPercentage - a.match.matchPercentage)
              .map((row) => (
              <div key={row.companyId} className="p-4 hover:bg-slate-50 transition-colors space-y-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <button
                      type="button"
                      onClick={() => onOpenCompany(row.companyId)}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-600 text-left"
                    >
                      {row.companyName}
                    </button>
                    <p className="text-xs text-slate-500">
                      {row.industry} · {row.companyStage} · {row.isDemoData ? 'Demo fixture' : 'Public reference'}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        row.match.matchPercentage >= 75
                          ? 'text-emerald-700'
                          : row.match.matchPercentage >= 50
                            ? 'text-blue-700'
                            : 'text-rose-700'
                      }`}
                    >
                      {row.match.matchPercentage}% Match
                    </span>
                  </div>
                </div>

                {row.match.matchingCriteria.length > 0 && (
                  <p className="text-xs text-slate-700">
                    <span className="font-medium text-emerald-700">Matched:</span>{' '}
                    {row.match.matchingCriteria.map((c) => c.criterion).join(' · ')}
                  </p>
                )}

                {row.match.missingCriteria.length > 0 && (
                  <p className="text-xs text-slate-500">
                    <span className="font-medium text-amber-700">Missing / Unaligned:</span>{' '}
                    {row.match.missingCriteria.map((c) => c.criterion).join(' · ')}
                  </p>
                )}

                {row.match.qualificationReasons.length > 0 && (
                  <p className="text-xs text-slate-600">
                    <span className="font-medium">Qualification:</span> {row.match.qualificationReasons[0]}
                  </p>
                )}
                {row.match.disqualificationReasons.length > 0 && (
                  <p className="text-xs text-rose-700">
                    <span className="font-medium">Disqualification risk:</span> {row.match.disqualificationReasons[0]}
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
