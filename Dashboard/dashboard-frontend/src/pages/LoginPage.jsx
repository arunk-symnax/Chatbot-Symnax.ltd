import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, Building2, MapPin, Phone, Globe, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { signIn, resetPassword, authError, isConfigured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetMessage, setResetMessage] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setResetMessage('');
    setSubmitting(true);
    try {
      if (resetMode) {
        await resetPassword(email);
        setResetMessage('Password reset email sent! Check your inbox.');
      } else {
        await signIn(email, password);
      }
    } catch (err) {
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 dark:bg-slate-950">
      <section className="relative isolate flex flex-col justify-between overflow-hidden bg-slate-950 px-6 py-7 text-white sm:px-10 sm:py-9 lg:min-h-screen lg:w-[52%] lg:px-14 lg:py-12">
        <div className="pointer-events-none absolute -right-28 -top-32 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl" />

        <div className="relative z-10">
          <div className="inline-flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5 shadow-lg shadow-black/20">
            <img src="/symnax-logo.png" alt="Symnax Analytics" className="h-9 w-auto object-contain" />
            <span className="font-bold tracking-tight text-slate-900">Analytics</span>
          </div>

          <div className="mt-8 max-w-xl sm:mt-12 lg:mt-20">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5 text-xs font-medium text-cyan-100">
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
              IT OPERATIONS PORTAL
            </div>
            <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl xl:text-5xl">
              Support that keeps your team <span className="text-cyan-300">moving forward.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
              A secure workspace for Symnax IT staff to manage employee devices, resolve support tickets,
              and keep service running smoothly.
            </p>
          </div>
        </div>

        <div className="relative z-10 mt-9 hidden grid-cols-2 gap-x-8 gap-y-5 border-t border-white/10 pt-7 text-xs text-slate-300 sm:grid lg:mt-12">
          <div className="flex items-start gap-2.5">
            <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <div>
              <div className="font-semibold text-white">Corporate &amp; Legal</div>
              <div className="mt-1 leading-5">Building No. 1, Tansen Marg, New Delhi, India</div>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <div>
              <div className="font-semibold text-white">Business Headquarters</div>
              <div className="mt-1 leading-5">
                Tower 4, Assotech Business Cresterra, Noida Sector-135, UP - 201304
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Phone className="h-4 w-4 shrink-0 text-cyan-300" />
            <span>+91 9971902001</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="inline-flex items-center gap-2">
              <Globe className="h-4 w-4 shrink-0 text-cyan-300" />
              www.symnax.com
            </span>
            <span className="inline-flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-cyan-300" />
              c.us@symnax.com
            </span>
          </div>
        </div>
      </section>

      <section className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 sm:py-12 lg:px-12">
        <div className="w-full max-w-[440px] rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_24px_70px_-24px_rgba(15,23,42,0.22)] sm:p-9 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/30">
          <div className="mb-7">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              <Lock className="h-3.5 w-3.5" />
              SECURE STAFF SIGN IN
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[1.7rem] dark:text-white">
              {resetMode ? 'Reset IT Password' : 'Sign in to Support Desk'}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
              {resetMode
                ? 'Enter your Symnax IT email to receive a Supabase password reset link.'
                : 'Use your authorized Symnax IT account to access the support workspace.'}
            </p>
          </div>

          {!isConfigured && (
            <div role="alert" className="mb-5 flex gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <strong>Supabase keys missing:</strong> Add <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> to <code>dashboard-frontend/.env</code> (see{' '}
                <code>SUPABASE_AND_LIVE_SETUP.md</code>).
              </div>
            </div>
          )}

          {(error || authError) && (
            <div role="alert" aria-live="polite" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm leading-5 text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
              {error || authError}
            </div>
          )}

          {resetMessage && (
            <div role="status" aria-live="polite" className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
              {resetMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-email" className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                IT Email Address
              </label>
              <div className="group relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-blue-500" />
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="c.us@symnax.com"
                  className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-4 text-sm text-slate-900 transition placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-slate-600"
                />
              </div>
            </div>

            {!resetMode && (
              <div>
                <label htmlFor="login-password" className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Password
                </label>
                <div className="group relative">
                  <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-blue-500" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-12 text-sm text-slate-900 transition placeholder:text-slate-400 hover:border-slate-300 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:border-slate-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-pressed={showPassword}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setResetMode((v) => !v);
                  setError('');
                  setResetMessage('');
                }}
                className="rounded font-semibold text-blue-600 hover:text-blue-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                {resetMode ? 'Back to sign in' : 'Forgot password?'}
              </button>
              <span className="text-slate-400">Protected by Supabase Auth</span>
            </div>

            <button
              type="submit"
              disabled={submitting || !isConfigured}
              className="min-h-12 w-full rounded-xl bg-gradient-to-r from-blue-600 to-blue-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition hover:from-blue-700 hover:to-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              {submitting ? 'Please wait...' : resetMode ? 'Send Reset Link' : 'Sign In'}
            </button>
          </form>

          <div className="mt-7 border-t border-slate-100 pt-5 text-center text-xs leading-5 text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Access is limited to authorized Symnax IT personnel.
          </div>
        </div>
      </section>
    </div>
  );
}
