import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2, ShieldCheck, KeyRound, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { FeePayer } from '../types';

export function SettingsPage() {
  const { user, refreshUser, logoutAll } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [businessName, setBusinessName] = useState(user?.businessName || '');
  const [defaultCurrency, setDefaultCurrency] = useState(user?.defaultCurrency || 'USD');
  const [invoicePrefix, setInvoicePrefix] = useState(user?.invoicePrefix || 'INV');
  const [defaultFeePayer, setDefaultFeePayer] = useState<FeePayer>(user?.defaultFeePayer || 'client');
  const [brandColor, setBrandColor] = useState(user?.brandColor || '#0d9488');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  // Security: password rotation & global session revocation
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMsg, setPwMsg] = useState('');
  const [pwError, setPwError] = useState('');
  const [revoking, setRevoking] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          businessName,
          defaultCurrency,
          invoicePrefix,
          defaultFeePayer,
          brandColor,
        }),
      });
      await refreshUser();
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    setPwMsg('');
    setPwError('');
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated and all other active sessions have been revoked.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setPwSaving(false);
    }
  };

  const handleLogoutAll = async () => {
    if (!confirm('Sign out of every browser and device?')) return;
    setRevoking(true);
    try {
      await logoutAll();
      navigate('/login');
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Workspace Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Customize branding, invoice numbering, fee policy, and account security.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </div>
        )}
        {saved && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            <Check className="h-4 w-4" /> Settings saved successfully.
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Full Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Business Name</label>
            <input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Default Currency</label>
            <select
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value as 'USD' | 'EUR' | 'GBP' | 'CAD' | 'AUD')}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-600"
            >
              {['USD', 'EUR', 'GBP', 'CAD', 'AUD'].map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Invoice Prefix</label>
            <input
              required
              maxLength={8}
              value={invoicePrefix}
              onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase outline-none focus:border-brand-600"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Portal Accent</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                value={brandColor}
                onChange={(e) => setBrandColor(e.target.value)}
                className="h-9 w-12 cursor-pointer rounded border border-slate-300 bg-white p-0.5"
              />
              <span className="font-mono text-xs text-slate-500">{brandColor}</span>
            </div>
          </div>
        </div>

        <div>
          <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Default Platform Fee Policy ({user?.feePercent}% + ${((user?.feeFixedCents || 30) / 100).toFixed(2)})
          </label>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setDefaultFeePayer('client')}
              className={`rounded-xl border p-3.5 text-left transition ${
                defaultFeePayer === 'client'
                  ? 'border-brand-600 bg-brand-50'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900">Client covers processing fee</p>
              <p className="mt-0.5 text-xs text-slate-500">You keep 100% of every invoice face value.</p>
            </button>
            <button
              type="button"
              onClick={() => setDefaultFeePayer('merchant')}
              className={`rounded-xl border p-3.5 text-left transition ${
                defaultFeePayer === 'merchant'
                  ? 'border-brand-600 bg-brand-50'
                  : 'border-slate-200 hover:bg-slate-50'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900">Absorb fee in invoice total</p>
              <p className="mt-0.5 text-xs text-slate-500">Clients see a clean flat price with no extra fee line.</p>
            </button>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Preferences
          </button>
        </div>
      </form>

      {/* Account Security & Sessions */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-slate-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Security & Sessions</h2>
              <p className="text-xs text-slate-500">
                Sessions use HttpOnly SameSite cookies with instant server-side revocation.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={revoking}
            onClick={() => void handleLogoutAll()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out All Devices
          </button>
        </div>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          {pwError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {pwError}
            </div>
          )}
          {pwMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700">
              <Check className="h-4 w-4" /> {pwMsg}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">Current Password</label>
              <input
                required
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-600">New Password</label>
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars, letters + numbers"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand-600"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={pwSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {pwSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Update Password & Revoke Old Sessions
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-brand-700" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Production Security Checklist Active</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Protected by Helmet CSP/headers, strict CORS allowlist, CSRF Origin checks, HttpOnly SameSite cookies, pinned HS256 JWTs with live DB <code>token_version</code> revocation, bcrypt (12 rounds) + account lockout, rate limiting, HPP defense, atomic SQLite transactions, and CSV formula sanitization. Set <code>JWT_SECRET</code>, <code>COOKIE_SECURE=true</code>, and <code>STRIPE_SECRET_KEY</code> in production.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
