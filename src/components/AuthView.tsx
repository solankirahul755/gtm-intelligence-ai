import { useState, type FormEvent } from 'react';
import { apiRequest, setAuthToken } from '../api/client';
import type { User } from '../types/gtm';

export function AuthView({
  onAuthenticated,
}: {
  onAuthenticated: (user: User) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleDemoAccess() {
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User }>('/api/auth/demo', { method: 'POST' });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session');
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { email, name, password };
      const res = await apiRequest<{ token: string; user: User }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="md:col-span-6 p-8 bg-slate-900 text-white flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold tracking-tight text-balance">
              GTM Intelligence AI
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              AI-powered ICP discovery, source-backed company intelligence, transparent 100-point lead scoring, and personalized outbound playbooks for developer tools, AI agents, and cloud infrastructure teams.
            </p>
          </div>

          <div className="space-y-3 text-xs text-slate-300 border-t border-slate-800 pt-5">
            <p className="font-medium text-white">Pre-loaded Workspace Dataset</p>
            <p>42 accounts (10 public reference profiles + 32 clearly labeled demo fixtures), 3 ICP profiles, buyer personas, buying signals, and outbound playbooks ready to inspect.</p>
            <p className="text-slate-400">
              Demo credentials: <span className="font-mono text-slate-200">demo@gtmintelligence.local</span> /{' '}
              <span className="font-mono text-slate-200">DemoGTM!2026</span>
            </p>
          </div>
        </div>

        <div className="md:col-span-6 p-8 flex flex-col justify-between gap-6">
          <div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-sm transition-colors ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            {error && (
              <div role="alert" className="mb-4 px-3 py-2 text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-md">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'register' && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-700 mb-1">
                  Work Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="demo@gtmintelligence.local"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 mb-1">
                  Password
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md transition-colors"
              >
                {loading ? 'Signing in...' : mode === 'login' ? 'Sign In' : 'Create Workspace Account'}
              </button>
            </form>
          </div>

          <div className="pt-4 border-t border-slate-200">
            <button
              type="button"
              disabled={loading}
              onClick={handleDemoAccess}
              className="w-full px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
            >
              Enter Demo Workspace
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
