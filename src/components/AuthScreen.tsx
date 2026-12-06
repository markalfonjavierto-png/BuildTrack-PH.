import React, { useState, useEffect } from 'react';
import { Building2, ShieldCheck, ArrowRight, Check } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { SubscriptionPlan } from '../types.ts';
import { formatPHP } from '../lib/format.ts';

interface AuthScreenProps {
  onAuthenticated: (authData: any) => void;
}

type AuthMode = 'login' | 'register' | 'forgot';

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [tin, setTin] = useState('');
  const [planSlug, setPlanSlug] = useState('professional');

  // Password recovery state
  const [recoveryCode, setRecoveryCode] = useState('');
  const [issuedPreviewCode, setIssuedPreviewCode] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    apiRequest<SubscriptionPlan[]>('/api/plans')
      .then(setPlans)
      .catch(() => {});
  }, []);

  async function handleLogin(e: React.FormEvent, overrideEmail?: string, overridePass?: string) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: {
          email: overrideEmail ?? email,
          password: overridePass ?? password,
        },
      });
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Sign in failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: {
          fullName,
          email,
          password,
          phone,
          companyName,
          tin,
          city,
          province,
          planSlug,
        },
      });
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestRecovery(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string; previewCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setNotice(res.message);
      if (res.previewCode) setIssuedPreviewCode(res.previewCode);
    } catch (err: any) {
      setError(err.message || 'Unable to issue recovery code');
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code: recoveryCode, newPassword },
      });
      setNotice(res.message);
      setMode('login');
      setIssuedPreviewCode('');
    } catch (err: any) {
      setError(err.message || 'Password reset failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-md bg-blue-900 text-white flex items-center justify-center">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-slate-900">BuildTrack PH</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          <button type="button" onClick={() => setMode('login')} className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Sign In
          </button>
          <button type="button" onClick={() => setMode('register')} className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Start 7-Day Free Trial
          </button>
          <button type="button" onClick={() => setMode('forgot')} className="hover:text-slate-900 whitespace-nowrap shrink-0">
            Password Recovery
          </button>
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={() => setMode(mode === 'register' ? 'login' : 'register')}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {mode === 'register' ? 'Back to Sign In' : 'Register Company'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* Left editorial value proposition + demo access */}
        <section className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wider text-blue-900 uppercase">
              Philippine Construction SaaS Platform
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight [text-wrap:balance]">
              Manage Projects. Track Expenses. Get Paid.
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Replace scattered Excel sheets and paper logbooks with centralized project control, itemized quotations, progress billing, BIR-ready tax settings, and real-time cash flow monitoring.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="font-display text-sm font-bold text-slate-900">
              Built for Philippine Contractors
            </h2>
            <ul className="space-y-2.5 text-sm text-slate-700">
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <span>Default PHP (₱) currency, DD/MM/YYYY dates, Asia/Manila timezone, and configurable VAT & retention.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <span>Printable PDF quotations (English & Filipino), progress billing statements, and official payment records.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-blue-900 mt-0.5 shrink-0" />
                <span>Isolated company workspaces with role-based access for Owners, Project Managers, Accountants, and Staff.</span>
              </li>
            </ul>
          </div>

          {/* Clear Demonstration Accounts separated from production */}
          <div className="bg-slate-900 text-white rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-blue-200">Sample Demonstration Accounts</span>
              <ShieldCheck className="w-4 h-4 text-blue-300" />
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Explore pre-loaded Philippine construction projects, progress billings, and reports in an isolated demo workspace, or inspect the SaaS Super Admin console.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={(e) => handleLogin(e, 'demo@buildtrack.ph', 'Demo@2026!')}
                className="text-left px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
              >
                <div className="text-xs font-semibold text-white">Contractor Demo</div>
                <div className="text-[11px] font-mono text-slate-300 mt-0.5">demo@buildtrack.ph</div>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={(e) => handleLogin(e, 'admin@buildtrack.ph', 'Admin@2026!')}
                className="text-left px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 transition-colors"
              >
                <div className="text-xs font-semibold text-white">SaaS Super Admin</div>
                <div className="text-[11px] font-mono text-slate-300 mt-0.5">admin@buildtrack.ph</div>
              </button>
            </div>
          </div>
        </section>

        {/* Right Form Panel */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit mb-6">
            <button
              type="button"
              onClick={() => { setMode('login'); setError(''); setNotice(''); }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setError(''); setNotice(''); }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Register Company (7-Day Trial)
            </button>
            <button
              type="button"
              onClick={() => { setMode('forgot'); setError(''); setNotice(''); }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'forgot' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recover Password
            </button>
          </div>

          {error && (
            <div className="mb-5 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="mb-5 px-4 py-3 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900">
              {notice}
              {issuedPreviewCode && (
                <div className="mt-1 font-mono text-xs font-semibold">
                  Recovery Code: {issuedPreviewCode}
                </div>
              )}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={(e) => handleLogin(e)} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Sign in to BuildTrack PH</h2>
                <p className="text-sm text-slate-500 mt-1">Enter your company email and password to access your workspace.</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engr.reyes@company.ph"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
              </div>
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  className="text-xs font-medium text-blue-900 hover:underline"
                >
                  Forgot password?
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors disabled:opacity-50"
                >
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Register Your Construction Company</h2>
                <p className="text-sm text-slate-500 mt-1">Includes a 7-day free trial with isolated company data.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Engr. Juan Dela Cruz"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Mobile / Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+63 917 000 0000"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Work Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@contractor.ph"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 8 chars) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Company / Firm Name *</label>
                  <input
                    type="text"
                    required
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Bayanihan Civil Works & Builders Inc."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City / Municipality</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Quezon City"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Province / Region</label>
                  <input
                    type="text"
                    value={province}
                    onChange={(e) => setProvince(e.target.value)}
                    placeholder="Metro Manila"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">BIR TIN (Optional)</label>
                  <input
                    type="text"
                    value={tin}
                    onChange={(e) => setTin(e.target.value)}
                    placeholder="000-000-000-000"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              </div>

              {plans.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <label className="block text-xs font-semibold text-slate-700 mb-2">Select Trial Plan (7 Days Free)</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {plans.map((p) => (
                      <button
                        key={p.slug}
                        type="button"
                        onClick={() => setPlanSlug(p.slug)}
                        className={`text-left p-3 rounded-lg border transition-colors ${
                          planSlug === p.slug
                            ? 'border-blue-900 bg-blue-50/70'
                            : 'border-slate-200 hover:border-slate-300 bg-white'
                        }`}
                      >
                        <div className="text-xs font-bold text-slate-900">{p.name}</div>
                        <div className="font-mono tabular-nums text-sm font-bold text-blue-900 mt-0.5">
                          {formatPHP(p.price_php)}<span className="text-[11px] font-sans font-normal text-slate-500">/mo</span>
                        </div>
                        <div className="text-[11px] text-slate-600 mt-1">
                          {p.max_active_projects ? `Up to ${p.max_active_projects} active projects` : 'Unlimited projects'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors disabled:opacity-50"
                >
                  <span>{loading ? 'Creating workspace...' : 'Create Company & Start Free Trial'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-xl font-bold text-slate-900">Password Recovery</h2>
                <p className="text-sm text-slate-500 mt-1">Request a 6-digit recovery code and set a new password.</p>
              </div>
              <form onSubmit={handleRequestRecovery} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-700">Account Email</label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.ph"
                    className="flex-1 px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
                  >
                    Send Code
                  </button>
                </div>
              </form>

              <form onSubmit={handleResetPassword} className="space-y-3 pt-4 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">6-Digit Code</label>
                    <input
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 characters"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
                >
                  Reset Password
                </button>
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
