import { useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from './api/client';
import {
  AnalyticsView,
  ExportCenterView,
  SettingsView,
} from './components/AnalyticsExportsSettingsView';
import { AssistantView } from './components/AssistantView';
import { AuthView } from './components/AuthView';
import { CampaignsView } from './components/CampaignsView';
import { CompaniesView } from './components/CompaniesView';
import { CompanyDetailView } from './components/CompanyDetailView';
import { IcpBuilderView } from './components/IcpBuilderView';
import { LeadScoringView } from './components/LeadScoringView';
import { OverviewView } from './components/OverviewView';
import { BuyerPersonasView, BuyingSignalsView } from './components/PersonasSignalsView';
import { PlaybooksView } from './components/PlaybooksView';
import { AppShell, type NavPageId, type ToastMessage } from './components/Shell';
import type { User } from './types/gtm';

interface ConfirmState {
  title: string;
  message: string;
  onConfirm: () => Promise<void>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [activePage, setActivePage] = useState<NavPageId>('overview');
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null);
  const [assistantCompanyId, setAssistantCompanyId] = useState<number | null>(null);
  const [playbookCompanyId, setPlaybookCompanyId] = useState<number | null>(null);
  const [addModalTrigger, setAddModalTrigger] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  function addToast(kind: ToastMessage['kind'], text: string) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      apiRequest<{ token: string; user: User }>('/api/auth/demo', { method: 'POST' })
        .then((res) => {
          setAuthToken(res.token);
          setUser(res.user);
        })
        .catch(() => {})
        .finally(() => setBooting(false));
    } else {
      setBooting(false);
    }
  }, []);

  function openCompanyDetail(companyId: number) {
    setSelectedCompanyId(companyId);
    setActivePage('company_detail');
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setActivePage('overview');
  }

  function handleQuickAddCompany() {
    setActivePage('companies');
    setAddModalTrigger((n) => n + 1);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-500">
        Initializing workspace...
      </div>
    );
  }

  if (!user) {
    return <AuthView onAuthenticated={(u) => setUser(u)} />;
  }

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={setActivePage}
        user={user}
        onSignOut={handleSignOut}
        onQuickAddCompany={handleQuickAddCompany}
        toasts={toasts}
        onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      >
        {activePage === 'overview' && (
          <OverviewView onOpenCompany={openCompanyDetail} onNavigate={setActivePage} />
        )}
        {activePage === 'icp' && (
          <IcpBuilderView
            onToast={addToast}
            onOpenCompany={openCompanyDetail}
            onRequestConfirm={(title, message, onConfirm) =>
              setConfirmState({ title, message, onConfirm })
            }
          />
        )}
        {activePage === 'companies' && (
          <CompaniesView
            onOpenCompany={openCompanyDetail}
            onToast={addToast}
            openAddModalTrigger={addModalTrigger}
          />
        )}
        {activePage === 'company_detail' && selectedCompanyId && (
          <CompanyDetailView
            companyId={selectedCompanyId}
            onBack={() => setActivePage('companies')}
            onToast={addToast}
            onOpenAssistant={(cid) => {
              setAssistantCompanyId(cid);
              setActivePage('assistant');
            }}
            onOpenPlaybookGenerator={(cid) => {
              setPlaybookCompanyId(cid);
              setActivePage('playbooks');
            }}
            onRequestConfirm={(title, message, onConfirm) =>
              setConfirmState({ title, message, onConfirm })
            }
          />
        )}
        {activePage === 'personas' && (
          <BuyerPersonasView onOpenCompany={openCompanyDetail} onToast={addToast} />
        )}
        {activePage === 'scoring' && (
          <LeadScoringView onOpenCompany={openCompanyDetail} onToast={addToast} />
        )}
        {activePage === 'signals' && (
          <BuyingSignalsView onOpenCompany={openCompanyDetail} onToast={addToast} />
        )}
        {activePage === 'assistant' && (
          <AssistantView initialCompanyId={assistantCompanyId} onToast={addToast} />
        )}
        {activePage === 'playbooks' && (
          <PlaybooksView initialCompanyId={playbookCompanyId} onToast={addToast} />
        )}
        {activePage === 'campaigns' && <CampaignsView onToast={addToast} />}
        {activePage === 'analytics' && <AnalyticsView onToast={addToast} />}
        {activePage === 'exports' && <ExportCenterView onToast={addToast} />}
        {activePage === 'settings' && (
          <SettingsView
            user={user}
            onToast={addToast}
            onRequestConfirm={(title, message, onConfirm) =>
              setConfirmState({ title, message, onConfirm })
            }
          />
        )}
      </AppShell>

      {confirmState && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h2 id="confirm-dialog-title" className="text-base font-semibold text-slate-900">
              {confirmState.title}
            </h2>
            <p className="text-sm text-slate-600">{confirmState.message}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={async () => {
                  setConfirmBusy(true);
                  try {
                    await confirmState.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmState(null);
                  }
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-md"
              >
                {confirmBusy ? 'Processing...' : 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
