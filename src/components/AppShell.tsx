import React, { useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Users,
  FileText,
  Receipt,
  Wallet,
  CreditCard,
  TrendingUp,
  FolderOpen,
  BarChart3,
  Crown,
  Settings,
  Shield,
  Menu,
  X,
  LogOut,
  Building2,
} from 'lucide-react';
import type { Company, NavSection, SubscriptionStatus, UserProfile } from '../types.ts';

interface AppShellProps {
  user: UserProfile;
  company: Company | null;
  subscription: SubscriptionStatus | null;
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  onLogout: () => void;
  onVerifyEmail: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }>; perm?: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, perm: 'projects.view' },
  { id: 'clients', label: 'Clients', icon: Users, perm: 'clients.view' },
  { id: 'quotations', label: 'Quotations', icon: FileText, perm: 'quotations.view' },
  { id: 'invoices', label: 'Billing and Invoices', icon: Receipt, perm: 'invoices.view' },
  { id: 'expenses', label: 'Expenses', icon: Wallet, perm: 'expenses.view' },
  { id: 'payments', label: 'Payments', icon: CreditCard, perm: 'payments.view' },
  { id: 'progress', label: 'Progress Monitoring', icon: TrendingUp, perm: 'progress.view' },
  { id: 'documents', label: 'Documents', icon: FolderOpen, perm: 'documents.view' },
  { id: 'reports', label: 'Reports', icon: BarChart3, perm: 'reports.view' },
  { id: 'subscription', label: 'Subscription', icon: Crown },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  user,
  company,
  subscription,
  activeSection,
  onSelectSection,
  onLogout,
  onVerifyEmail,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleNav = company
    ? NAV_ITEMS.filter((item) => !item.perm || user.roleSlug === 'owner_admin' || user.permissions.includes(item.perm))
    : [];

  const activeLabel = activeSection === 'admin'
    ? 'Super Admin Console'
    : NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 dark:bg-slate-950 text-slate-200">
      <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
          <Building2 className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-sm font-bold text-white truncate">BuildTrack PH</div>
          <div className="text-[11px] text-slate-400 truncate">
            {company ? company.name : 'Platform Administration'}
          </div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleNav.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                active
                  ? 'bg-blue-800 dark:bg-blue-700 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}

        {user.isSuperAdmin && (
          <div className="pt-4 mt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                onSelectSection('admin');
                setMobileOpen(false);
              }}
              className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                activeSection === 'admin'
                  ? 'bg-blue-800 dark:bg-blue-700 text-white'
                  : 'text-blue-200 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Shield className="w-4 h-4 shrink-0" />
              <span className="truncate">Super Admin Panel</span>
            </button>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="text-xs">
          <div className="font-semibold text-white truncate">{user.fullName}</div>
          <div className="text-slate-400 truncate">{user.roleName} · {user.email}</div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 no-print">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-slate-900/50 dark:bg-black/70" onClick={() => setMobileOpen(false)} />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute top-4 right-3 text-slate-300 hover:text-white p-1"
            >
              <X className="w-5 h-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb — Context — Primary Action */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 h-14 flex items-center justify-between gap-6 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline whitespace-nowrap">BuildTrack PH</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
              <span className="font-display font-bold text-slate-900 dark:text-slate-100 truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap shrink-0">
            {company?.is_demo ? (
              <span className="font-semibold text-blue-900 dark:text-blue-400">Demonstration Workspace</span>
            ) : (
              <span>{company?.name || 'Platform Console'}</span>
            )}
            {subscription && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {subscription.plan_name} ({subscription.effectiveStatus === 'trialing' ? `Trial · ${subscription.daysRemaining}d left` : subscription.effectiveStatus})
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {company && (
              <button
                type="button"
                onClick={() => onSelectSection('projects')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 dark:bg-blue-700 hover:bg-blue-950 dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Projects
              </button>
            )}
          </div>
        </header>

        {/* System Notices (Verification / Trial Expiration) */}
        <div className="px-4 sm:px-6 pt-4 space-y-2 no-print">
          {!user.emailVerified && (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <span>Please verify your account email ({user.email}) to activate full billing notifications.</span>
              <button
                type="button"
                onClick={onVerifyEmail}
                className="px-3 py-1 font-semibold bg-amber-700 text-white rounded-md hover:bg-amber-800 whitespace-nowrap"
              >
                Verify Email Now
              </button>
            </div>
          )}
          {subscription && (subscription.effectiveStatus === 'expired' || (subscription.effectiveStatus === 'trialing' && subscription.daysRemaining <= 3)) && (
            <div className="bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200">
              <span>
                {subscription.effectiveStatus === 'expired'
                  ? 'Your subscription or 7-day trial has expired. Upgrade or renew to continue adding new projects.'
                  : `Your 7-day free trial ends in ${subscription.daysRemaining} day(s). Select a paid plan to avoid interruption.`}
              </span>
              <button
                type="button"
                onClick={() => onSelectSection('subscription')}
                className="px-3 py-1 font-semibold bg-red-700 text-white rounded-md hover:bg-red-800 whitespace-nowrap"
              >
                Manage Subscription
              </button>
            </div>
          )}
        </div>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}

export const Modal: React.FC<ModalProps> = ({ open, title, onClose, children, maxWidth = 'max-w-2xl' }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/70 no-print">
      <div className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full ${maxWidth} max-h-[90vh] flex flex-col`}>
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
