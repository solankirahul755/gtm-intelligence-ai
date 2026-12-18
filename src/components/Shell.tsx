import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  Download,
  FileText,
  Layers,
  LogOut,
  Menu,
  Send,
  Settings,
  SlidersHorizontal,
  Target,
  Users,
  X,
} from 'lucide-react';
import type { User } from '../types/gtm';

export type NavPageId =
  | 'overview'
  | 'icp'
  | 'companies'
  | 'company_detail'
  | 'personas'
  | 'scoring'
  | 'signals'
  | 'assistant'
  | 'playbooks'
  | 'campaigns'
  | 'analytics'
  | 'exports'
  | 'settings';

export interface ToastMessage {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

interface NavItem {
  id: NavPageId;
  label: string;
  icon: typeof Activity;
}

const NAV_GROUPS: Array<{ heading: string; items: NavItem[] }> = [
  {
    heading: 'Intelligence',
    items: [
      { id: 'overview', label: 'Overview', icon: Layers },
      { id: 'icp', label: 'ICP Builder', icon: Target },
      { id: 'companies', label: 'Company Discovery', icon: Building2 },
      { id: 'personas', label: 'Buyer Personas', icon: Users },
      { id: 'scoring', label: 'Lead Scoring', icon: SlidersHorizontal },
      { id: 'signals', label: 'Buying Signals', icon: Activity },
    ],
  },
  {
    heading: 'Execution',
    items: [
      { id: 'assistant', label: 'AI Research', icon: Bot },
      { id: 'playbooks', label: 'Outbound Playbooks', icon: FileText },
      { id: 'campaigns', label: 'Campaign Manager', icon: Send },
    ],
  },
  {
    heading: 'Reporting',
    items: [
      { id: 'analytics', label: 'Analytics', icon: BarChart3 },
      { id: 'exports', label: 'Export Center', icon: Download },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const PAGE_LABELS: Record<NavPageId, string> = {
  overview: 'Overview Dashboard',
  icp: 'ICP Builder',
  companies: 'Company Discovery',
  company_detail: 'Company Intelligence Dossier',
  personas: 'Buyer Personas',
  scoring: 'Lead Scoring Engine',
  signals: 'Buying Signals',
  assistant: 'AI Company Research Assistant',
  playbooks: 'Outbound GTM Playbooks',
  campaigns: 'Outbound Campaign Manager',
  analytics: 'GTM Analytics',
  exports: 'Export Center',
  settings: 'Workspace Settings',
};

export function AppShell({
  activePage,
  onNavigate,
  user,
  onSignOut,
  onQuickAddCompany,
  toasts,
  onDismissToast,
  breadcrumbSuffix,
  children,
}: {
  activePage: NavPageId;
  onNavigate: (page: NavPageId) => void;
  user: User;
  onSignOut: () => void;
  onQuickAddCompany: () => void;
  toasts: ToastMessage[];
  onDismissToast: (id: number) => void;
  breadcrumbSuffix?: string;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-slate-200">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          GTM Intelligence AI
        </span>
      </div>

      <nav aria-label="Primary Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-1.5 text-xs font-medium text-slate-400">{group.heading}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activePage === item.id || (activePage === 'company_detail' && item.id === 'companies');
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(item.id);
                        setMobileOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-2">
        <div className="text-xs">
          <p className="font-medium text-slate-900 truncate">{user.name}</p>
          <p className="text-slate-500 truncate">
            {user.email} · {user.role}
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-3 right-3 p-2 text-slate-500 hover:text-slate-900 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
            {navContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate">
                {PAGE_LABELS[activePage]}
                {breadcrumbSuffix ? ` — ${breadcrumbSuffix}` : ''}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onQuickAddCompany}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            Add Target Account
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto">{children}</main>
      </div>

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 px-4 py-3 rounded-md border text-sm bg-white shadow-sm ${
                toast.kind === 'error'
                  ? 'border-rose-300 text-rose-800'
                  : toast.kind === 'success'
                    ? 'border-emerald-300 text-emerald-800'
                    : 'border-slate-200 text-slate-800'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => onDismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
