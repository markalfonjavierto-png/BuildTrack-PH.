import React, { useState } from 'react';
import { setAuthToken, apiRequest } from './lib/api.ts';
import type { Company, NavSection, SubscriptionStatus, UserProfile } from './types.ts';
import { AuthScreen } from './components/AuthScreen.tsx';
import { AppShell } from './components/AppShell.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ClientsView } from './components/ClientsView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { QuotationsView } from './components/QuotationsView.tsx';
import { InvoicesView } from './components/InvoicesView.tsx';
import { ExpensesView, PaymentsView } from './components/ExpensesPaymentsView.tsx';
import { ProgressView, DocumentsView } from './components/ProgressDocumentsView.tsx';
import { ReportsView, SubscriptionView } from './components/ReportsSubscriptionView.tsx';
import { SettingsView, SuperAdminView } from './components/SettingsAdminView.tsx';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');

  function handleAuthenticated(data: any) {
    setAuthToken(data.token);
    setUser(data.user);
    setCompany(data.company);
    setSubscription(data.subscription);
    if (data.user?.isSuperAdmin && !data.company) {
      setActiveSection('admin');
    } else {
      setActiveSection('dashboard');
    }
  }

  async function refreshSession() {
    const data = await apiRequest('/api/auth/me');
    setAuthToken(data.token);
    setUser(data.user);
    setCompany(data.company);
    setSubscription(data.subscription);
  }

  async function handleVerifyEmail() {
    await apiRequest('/api/auth/verify-email', { method: 'POST', body: {} });
    await refreshSession();
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setCompany(null);
    setSubscription(null);
    setActiveSection('dashboard');
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const hasPerm = (perm: string) => user.roleSlug === 'owner_admin' || user.permissions.includes(perm);

  return (
    <AppShell
      user={user}
      company={company}
      subscription={subscription}
      activeSection={activeSection}
      onSelectSection={setActiveSection}
      onLogout={handleLogout}
      onVerifyEmail={handleVerifyEmail}
    >
      {activeSection === 'admin' && user.isSuperAdmin && <SuperAdminView />}
      {activeSection === 'dashboard' && company && <DashboardView onNavigate={setActiveSection} />}
      {activeSection === 'clients' && company && <ClientsView canManage={hasPerm('clients.manage')} />}
      {activeSection === 'projects' && company && <ProjectsView canManage={hasPerm('projects.manage')} />}
      {activeSection === 'quotations' && company && <QuotationsView canManage={hasPerm('quotations.manage')} />}
      {activeSection === 'invoices' && company && <InvoicesView canManage={hasPerm('invoices.manage')} />}
      {activeSection === 'expenses' && company && <ExpensesView canManage={hasPerm('expenses.manage')} />}
      {activeSection === 'payments' && company && <PaymentsView canManage={hasPerm('payments.manage')} />}
      {activeSection === 'progress' && company && <ProgressView canManage={hasPerm('progress.manage')} />}
      {activeSection === 'documents' && company && <DocumentsView canManage={hasPerm('documents.manage')} />}
      {activeSection === 'reports' && company && <ReportsView />}
      {activeSection === 'subscription' && company && <SubscriptionView onSubscriptionUpdated={refreshSession} />}
      {activeSection === 'settings' && company && (
        <SettingsView user={user} company={company} onRefreshSession={refreshSession} />
      )}
    </AppShell>
  );
}
