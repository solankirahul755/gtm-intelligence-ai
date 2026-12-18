import { useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api/client';
import type { CampaignStatus, Company, ICPProfile, OutboundCampaign, OutboundMessage } from '../types/gtm';

const CAMPAIGN_STATUSES: CampaignStatus[] = [
  'Draft',
  'Researching',
  'Ready for Review',
  'Approved',
  'Contacted',
  'Replied',
  'Meeting Scheduled',
  'Qualified',
  'Disqualified',
];

export function CampaignsView({
  onToast,
}: {
  onToast: (kind: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [campaigns, setCampaigns] = useState<OutboundCampaign[]>([]);
  const [selectedCampaign, setSelectedCampaign] = useState<OutboundCampaign | null>(null);
  const [messages, setMessages] = useState<OutboundMessage[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [icps, setIcps] = useState<ICPProfile[]>([]);
  const [showCreate, setShowCreate] = useState(false);

  // Create form
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [icpId, setIcpId] = useState('');
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<number[]>([]);
  const [reminderDate, setReminderDate] = useState('2026-12-30');
  const [submitting, setSubmitting] = useState(false);

  async function loadCampaignDetail(campaignId: number) {
    try {
      const res = await apiRequest<{ campaign: OutboundCampaign; messages: OutboundMessage[] }>(
        `/api/campaigns/${campaignId}`,
      );
      setSelectedCampaign(res.campaign);
      setMessages(res.messages);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load campaign details');
    }
  }

  async function loadAll(preferId?: number) {
    try {
      const [cRes, compRes, icpRes] = await Promise.all([
        apiRequest<{ items: OutboundCampaign[] }>('/api/campaigns'),
        apiRequest<{ items: Company[] }>('/api/companies?page=1&pageSize=100'),
        apiRequest<{ items: ICPProfile[] }>('/api/icps'),
      ]);
      setCampaigns(cRes.items);
      setCompanies(compRes.items);
      setIcps(icpRes.items);
      if (!icpId && icpRes.items.length > 0) setIcpId(String(icpRes.items[0].id));
      if (selectedCompanyIds.length === 0 && compRes.items.length > 0) {
        setSelectedCompanyIds(compRes.items.slice(0, 3).map((c) => c.id));
      }
      const next = cRes.items.find((c) => c.id === preferId) ?? cRes.items[0];
      if (next) await loadCampaignDetail(next.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load campaigns');
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateCampaign(e: FormEvent) {
    e.preventDefault();
    if (selectedCompanyIds.length === 0) {
      onToast('error', 'Select at least one target account');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ item: OutboundCampaign }>('/api/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name,
          objective,
          icpProfileId: icpId ? Number(icpId) : null,
          targetCompanyIds: selectedCompanyIds,
          followUpReminderDate: reminderDate || null,
          status: 'Ready for Review',
        }),
      });
      onToast('success', `Created campaign "${res.item.name}" with tailored outbound drafts.`);
      setShowCreate(false);
      setName('');
      setObjective('');
      await loadAll(res.item.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to create campaign');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusChange(campaignId: number, status: CampaignStatus) {
    try {
      await apiRequest(`/api/campaigns/${campaignId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      onToast('success', `Campaign status updated to "${status}"`);
      await loadAll(campaignId);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Status update failed');
    }
  }

  async function handleMessageUpdate(msg: OutboundMessage, nextStatus: OutboundMessage['status']) {
    try {
      await apiRequest(`/api/messages/${msg.id}`, {
        method: 'PUT',
        body: JSON.stringify({ subject: msg.subject, body: msg.body, status: nextStatus }),
      });
      if (nextStatus === 'copied_for_manual_send') {
        try {
          await navigator.clipboard.writeText(`${msg.subject ? `Subject: ${msg.subject}\n\n` : ''}${msg.body}`);
        } catch {
          // clipboard optional in headless contexts
        }
      }
      onToast('success', `Message marked "${nextStatus.replace(/_/g, ' ')}"`);
      if (selectedCampaign) await loadCampaignDetail(selectedCampaign.id);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to update message');
    }
  }

  function toggleCompany(id: number) {
    setSelectedCompanyIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Outbound Campaign Manager</h1>
          <p className="text-sm text-slate-600 mt-1">
            Organize target accounts, review and approve drafts, and log manual outreach progress (no automated mass sending).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap self-start"
        >
          {showCreate ? 'Close Builder' : 'New Campaign'}
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateCampaign} className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">Create Outbound Campaign</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="camp-name" className="block text-xs font-medium text-slate-700 mb-1">
                Campaign Name
              </label>
              <input
                id="camp-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Q1 DevTools CTO Sequence"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label htmlFor="camp-icp" className="block text-xs font-medium text-slate-700 mb-1">
                ICP Profile
              </label>
              <select
                id="camp-icp"
                value={icpId}
                onChange={(e) => setIcpId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {icps.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="camp-reminder" className="block text-xs font-medium text-slate-700 mb-1">
                Follow-up Reminder Date
              </label>
              <input
                id="camp-reminder"
                type="date"
                value={reminderDate}
                onChange={(e) => setReminderDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div>
            <label htmlFor="camp-obj" className="block text-xs font-medium text-slate-700 mb-1">
              Campaign Objective
            </label>
            <input
              id="camp-obj"
              required
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="Book 15-minute technical discovery sessions with high-priority AI agent infrastructure teams."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">
              Select Target Accounts ({selectedCompanyIds.length} selected)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto border border-slate-200 rounded-md p-3">
              {companies.slice(0, 24).map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={selectedCompanyIds.includes(c.id)}
                    onChange={() => toggleCompany(c.id)}
                  />
                  <span className="truncate">
                    {c.name} ({c.latestScore ?? 0})
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
            >
              {submitting ? 'Creating & Generating Drafts...' : 'Create Campaign'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          <div className="px-4 py-3 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Campaigns ({campaigns.length})</h2>
          </div>
          {campaigns.map((camp) => (
            <button
              key={camp.id}
              type="button"
              onClick={() => loadCampaignDetail(camp.id)}
              className={`w-full text-left p-4 transition-colors ${
                selectedCampaign?.id === camp.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="truncate">{camp.name}</span>
                <span className="text-xs font-normal opacity-80 whitespace-nowrap">{camp.status}</span>
              </div>
              <p className={`text-xs mt-1 ${selectedCampaign?.id === camp.id ? 'text-slate-300' : 'text-slate-500'}`}>
                {camp.targetCompanyIds.length} accounts · {camp.messageCount ?? 0} drafts · Reminder: {camp.followUpReminderDate ?? 'None'}
              </p>
            </button>
          ))}
        </aside>

        {selectedCampaign ? (
          <section className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">{selectedCampaign.name}</h2>
                <p className="text-xs text-slate-600 mt-0.5">{selectedCampaign.objective}</p>
                <p className="text-xs text-slate-400 mt-1">
                  ICP: {selectedCampaign.icpProfileName ?? 'Custom'} · Follow-up reminder:{' '}
                  {selectedCampaign.followUpReminderDate ?? 'Unscheduled'}
                </p>
              </div>
              <div className="shrink-0">
                <label htmlFor="camp-stage-select" className="block text-xs text-slate-500 mb-1">
                  Pipeline Stage
                </label>
                <select
                  id="camp-stage-select"
                  value={selectedCampaign.status}
                  onChange={(e) => handleStatusChange(selectedCampaign.id, e.target.value as CampaignStatus)}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white"
                >
                  {CAMPAIGN_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Outreach Drafts &amp; Manual Tracking ({messages.length})
              </h3>
              {messages.map((msg, idx) => (
                <div key={msg.id} className="border border-slate-200 rounded-md p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      {msg.companyName} · {msg.channel.replace(/_/g, ' ')}
                      {msg.personaTitle ? ` (${msg.personaTitle})` : ''}
                    </span>
                    <span className="font-mono text-slate-600">Status: {msg.status.replace(/_/g, ' ')}</span>
                  </div>
                  {msg.subject && (
                    <input
                      aria-label={`Subject for ${msg.companyName}`}
                      value={msg.subject}
                      onChange={(e) => {
                        const next = [...messages];
                        next[idx] = { ...msg, subject: e.target.value };
                        setMessages(next);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-md"
                    />
                  )}
                  <textarea
                    aria-label={`Draft body for ${msg.companyName}`}
                    rows={4}
                    value={msg.body}
                    onChange={(e) => {
                      const next = [...messages];
                      next[idx] = { ...msg, body: e.target.value };
                      setMessages(next);
                    }}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => handleMessageUpdate(msg, 'approved')}
                      className="px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                    >
                      Approve Draft
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMessageUpdate(msg, 'copied_for_manual_send')}
                      className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md"
                    >
                      Copy for Manual Send
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMessageUpdate(msg, 'sent_manually')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                    >
                      Mark Sent Manually
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
            Create or select an outbound campaign to manage drafts and pipeline tracking.
          </div>
        )}
      </div>
    </div>
  );
}
