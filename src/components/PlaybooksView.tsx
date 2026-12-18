import { useEffect, useState } from 'react';
import { apiRequest, downloadAuthenticatedFile } from '../api/client';
import type { Company, GTMPlaybook } from '../types/gtm';

export function PlaybooksView({
  initialCompanyId,
  onToast,
}: {
  initialCompanyId?: number | null;
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [playbooks, setPlaybooks] = useState<GTMPlaybook[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(initialCompanyId ?? null);
  const [selectedPlaybook, setSelectedPlaybook] = useState<GTMPlaybook | null>(null);
  const [productContext, setProductContext] = useState(
    'developer observability, deterministic agent evaluation, and low-latency runtime infrastructure',
  );
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  async function load(preferPlaybookId?: number) {
    try {
      const [pRes, cRes] = await Promise.all([
        apiRequest<{ items: GTMPlaybook[] }>('/api/playbooks'),
        apiRequest<{ items: Company[] }>('/api/companies?page=1&pageSize=100'),
      ]);
      setPlaybooks(pRes.items);
      setCompanies(cRes.items);
      if (!selectedCompanyId && cRes.items.length > 0) {
        setSelectedCompanyId(cRes.items[0].id);
      }
      const next =
        pRes.items.find((p) => p.id === preferPlaybookId) ??
        (initialCompanyId ? pRes.items.find((p) => p.companyId === initialCompanyId) : undefined) ??
        pRes.items[0] ??
        null;
      setSelectedPlaybook(next);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load playbooks');
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (initialCompanyId) setSelectedCompanyId(initialCompanyId);
  }, [initialCompanyId]);

  async function handleGenerate() {
    if (!selectedCompanyId) return;
    setGenerating(true);
    try {
      const res = await apiRequest<{ item: GTMPlaybook }>(
        `/api/companies/${selectedCompanyId}/playbook/generate`,
        {
          method: 'POST',
          body: JSON.stringify({ productContext }),
        },
      );
      onToast('success', `Generated personalized outbound playbook for ${res.item.companyName}.`);
      await load(res.item.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to generate playbook');
    } finally {
      setGenerating(false);
    }
  }

  async function handleSave(approve = false) {
    if (!selectedPlaybook) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ item: GTMPlaybook }>(`/api/playbooks/${selectedPlaybook.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...selectedPlaybook,
          approvalStatus: approve ? 'approved' : selectedPlaybook.approvalStatus,
        }),
      });
      onToast('success', approve ? 'Playbook approved for manual outreach.' : 'Playbook draft saved.');
      await load(res.item.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save playbook');
    } finally {
      setSaving(false);
    }
  }

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast('info', `Copied ${label} to clipboard`);
    } catch {
      onToast('error', 'Clipboard copy failed in this browser context');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Personalized Outbound GTM Playbooks</h1>
          <p className="text-sm text-slate-600 mt-1">
            Source-grounded multi-touch outbound sequences. Manual review &amp; approval required — MVP does not auto-send emails.
          </p>
        </div>
        {selectedPlaybook && (
          <button
            type="button"
            onClick={() =>
              downloadAuthenticatedFile(
                `/api/exports/playbook-report?companyId=${selectedPlaybook.companyId}`,
                `playbook_${selectedPlaybook.companyId}.json`,
              )
            }
            className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md whitespace-nowrap self-start"
          >
            Export Playbook Report
          </button>
        )}
      </div>

      {/* Generator Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-4">
          <label htmlFor="pb-company" className="block text-xs font-medium text-slate-700 mb-1">
            Target Account
          </label>
          <select
            id="pb-company"
            value={selectedCompanyId ?? ''}
            onChange={(e) => setSelectedCompanyId(Number(e.target.value))}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.latestScore ?? 0}/100)
              </option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-5">
          <label htmlFor="pb-context" className="block text-xs font-medium text-slate-700 mb-1">
            Our Product Positioning Focus
          </label>
          <input
            id="pb-context"
            value={productContext}
            onChange={(e) => setProductContext(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <div className="lg:col-span-3">
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-md whitespace-nowrap"
          >
            {generating ? 'Generating...' : 'Generate New Playbook'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Saved Playbooks List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Saved Playbooks ({playbooks.length})</h2>
          </div>
          {playbooks.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No playbooks generated yet.</p>
          ) : (
            playbooks.map((pb) => (
              <button
                key={pb.id}
                type="button"
                onClick={() => setSelectedPlaybook(pb)}
                className={`w-full text-left p-4 transition-colors ${
                  selectedPlaybook?.id === pb.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                  <span className="truncate">{pb.companyName}</span>
                  <span className="text-xs font-normal opacity-80">{pb.approvalStatus}</span>
                </div>
                <p className={`text-xs mt-1 truncate ${selectedPlaybook?.id === pb.id ? 'text-slate-300' : 'text-slate-500'}`}>
                  {pb.personaTitle} · {pb.generationProvider}
                </p>
              </button>
            ))
          )}
        </aside>

        {/* Active Playbook Editor */}
        {selectedPlaybook ? (
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedPlaybook.companyName} — {selectedPlaybook.personaTitle}
                </h2>
                <p className="text-xs text-slate-500">
                  Status: <strong className="text-slate-800">{selectedPlaybook.approvalStatus}</strong> · Provider:{' '}
                  {selectedPlaybook.generationProvider}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Save Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave(true)}
                  className="px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                >
                  Approve Playbook
                </button>
              </div>
            </div>

            {/* Verified Facts vs Labeled Hypotheses */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-md p-4 text-xs">
              <div>
                <p className="font-semibold text-emerald-700 mb-1">Verified Facts Referenced</p>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {selectedPlaybook.verifiedFactsUsed.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-semibold text-amber-700 mb-1">Labeled Hypotheses</p>
                <ul className="list-disc pl-4 space-y-1 text-slate-700">
                  {selectedPlaybook.labeledHypotheses.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              </div>
            </div>

            {/* Strategy Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Outreach Angle</label>
                <textarea
                  rows={3}
                  value={selectedPlaybook.outreachAngle}
                  onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, outreachAngle: e.target.value })}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Value Proposition</label>
                <textarea
                  rows={3}
                  value={selectedPlaybook.valueProposition}
                  onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, valueProposition: e.target.value })}
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Business Problem Hypothesis</label>
                <textarea
                  rows={3}
                  value={selectedPlaybook.businessProblemHypothesis}
                  onChange={(e) =>
                    setSelectedPlaybook({ ...selectedPlaybook, businessProblemHypothesis: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Technical Pain Hypothesis</label>
                <textarea
                  rows={3}
                  value={selectedPlaybook.technicalPainHypothesis}
                  onChange={(e) =>
                    setSelectedPlaybook({ ...selectedPlaybook, technicalPainHypothesis: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-md"
                />
              </div>
            </div>

            {/* Cold Email */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <label htmlFor="pb-email-subj" className="text-xs font-semibold text-slate-900">
                  1. Personalized Cold Email
                </label>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'Cold Email',
                      `Subject: ${selectedPlaybook.coldEmailSubject}\n\n${selectedPlaybook.coldEmailBody}`,
                    )
                  }
                  className="text-xs font-medium text-blue-600 hover:underline"
                >
                  Copy Email
                </button>
              </div>
              <input
                id="pb-email-subj"
                value={selectedPlaybook.coldEmailSubject}
                onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, coldEmailSubject: e.target.value })}
                className="w-full px-3 py-1.5 text-sm font-medium border border-slate-300 rounded-md"
              />
              <textarea
                aria-label="Cold email body"
                rows={6}
                value={selectedPlaybook.coldEmailBody}
                onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, coldEmailBody: e.target.value })}
                className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-md"
              />
            </div>

            {/* LinkedIn & Follow-ups */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">2. LinkedIn Connection Request</label>
                  <button
                    type="button"
                    onClick={() => copyText('LinkedIn Connection', selectedPlaybook.linkedinConnectionDraft)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={selectedPlaybook.linkedinConnectionDraft}
                  onChange={(e) =>
                    setSelectedPlaybook({ ...selectedPlaybook, linkedinConnectionDraft: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">3. LinkedIn Follow-up</label>
                  <button
                    type="button"
                    onClick={() => copyText('LinkedIn Follow-up', selectedPlaybook.linkedinFollowupDraft)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={selectedPlaybook.linkedinFollowupDraft}
                  onChange={(e) =>
                    setSelectedPlaybook({ ...selectedPlaybook, linkedinFollowupDraft: e.target.value })
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">4. Second Follow-up Email</label>
                  <button
                    type="button"
                    onClick={() => copyText('Second Follow-up', selectedPlaybook.secondFollowupEmail)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={selectedPlaybook.secondFollowupEmail}
                  onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, secondFollowupEmail: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-900">5. Final Follow-up &amp; CTA</label>
                  <button
                    type="button"
                    onClick={() => copyText('Final Follow-up', selectedPlaybook.finalFollowupMessage)}
                    className="text-xs text-blue-600 hover:underline"
                  >
                    Copy
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={selectedPlaybook.finalFollowupMessage}
                  onChange={(e) => setSelectedPlaybook({ ...selectedPlaybook, finalFollowupMessage: e.target.value })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md"
                />
              </div>
            </div>
          </section>
        ) : (
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
            Select a playbook or generate one for any target account above.
          </div>
        )}
      </div>
    </div>
  );
}
