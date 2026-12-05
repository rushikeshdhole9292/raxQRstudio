import { useEffect, useState, type FormEvent } from 'react';
import { Building2, QrCode, ShieldCheck } from 'lucide-react';
import { signInAdminWithGoogle, signInOwnerWithGoogle } from '../lib/firestoreStore';
import type { AdminUser, CardOwner } from '../types';

type PortalRole = 'admin' | 'owner';

interface AuthViewsProps {
  initialError?: string | null;
  onAuthenticated: (admin: AdminUser) => void;
  onOwnerAuthenticated: (owner: CardOwner, focusedSerialId?: string | null) => void;
}

function formatSignInError(err: unknown, fallback: string): string {
  const msg = err instanceof Error ? err.message : String(err || fallback);
  if (msg.toLowerCase().includes('offline') || msg.toLowerCase().includes('unavailable')) {
    return 'Could not reach Cloud Firestore right now. Please verify your internet connection and try signing in again.';
  }
  if (msg.startsWith('{') && msg.includes('"error"')) {
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // Fall through to raw message
    }
  }
  return msg || fallback;
}

function GoogleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function AuthViews({ initialError = null, onAuthenticated, onOwnerAuthenticated }: AuthViewsProps) {
  const [portalRole, setPortalRole] = useState<PortalRole>('admin');
  const [ownerSerialId, setOwnerSerialId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  async function handleAdminGoogleSignIn() {
    setError(null);
    setLoading(true);
    try {
      const admin = await signInAdminWithGoogle();
      onAuthenticated(admin);
    } catch (err) {
      setError(formatSignInError(err, 'Google sign-in failed.'));
    } finally {
      setLoading(false);
    }
  }

  async function handleOwnerGoogleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signInOwnerWithGoogle(ownerSerialId.trim() || undefined);
      onOwnerAuthenticated(res.owner, res.focusedSerialId || null);
    } catch (err) {
      setError(formatSignInError(err, 'Business Owner Google sign-in failed.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-950 text-amber-400 shadow-sm">
            <QrCode className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight text-zinc-950 font-display">RaxQR Studio</span>
          </div>
        </div>

        {/* Role Switcher Tabs: Admin Console vs Business / Card Owner Portal */}
        <div
          role="tablist"
          aria-label="Select portal login type"
          className="mb-4 grid grid-cols-2 rounded-xl border border-zinc-200 bg-zinc-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={portalRole === 'admin'}
            onClick={() => {
              setPortalRole('admin');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              portalRole === 'admin'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-amber-700" />
            <span>Admin Console</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={portalRole === 'owner'}
            onClick={() => {
              setPortalRole('owner');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${
              portalRole === 'owner'
                ? 'bg-white text-zinc-950 shadow-xs'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <Building2 className="h-3.5 w-3.5 text-amber-700" />
            <span>Business Owner Login</span>
          </button>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
          {portalRole === 'owner' ? (
            <>
              <div className="mb-6">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 mb-1">
                  <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Card Owner Portal</span>
                </div>
                <h1 className="text-xl font-semibold text-zinc-950">Business Owner Sign In</h1>
                <p className="mt-1.5 text-sm text-zinc-600">
                  Continue with the Google email assigned to your NFC or QR card to edit your links, logo, cover image, and view live analytics.
                </p>
              </div>

              {error && (
                <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleOwnerGoogleSignIn} className="space-y-4">
                <div>
                  <label htmlFor="owner-serial" className="block text-sm font-medium text-zinc-800 mb-1.5">
                    Card Serial ID <span className="text-xs font-normal text-zinc-400">(Optional)</span>
                  </label>
                  <div className="relative">
                    <QrCode className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-zinc-400" />
                    <input
                      id="owner-serial"
                      type="text"
                      value={ownerSerialId}
                      onChange={(e) => setOwnerSerialId(e.target.value)}
                      placeholder="e.g. RAX-000001 (leave blank for all cards)"
                      className="w-full rounded-lg border border-zinc-300 bg-white pl-9 pr-3 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-amber-600 focus:outline-none focus:ring-2 focus:ring-amber-600/20"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors disabled:opacity-50"
                >
                  <GoogleGlyph />
                  <span>{loading ? 'Connecting Google Account...' : 'Continue with Google'}</span>
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-6">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 mb-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cloud-Synced Admin Console</span>
                </div>
                <h1 className="text-xl font-semibold text-zinc-950">Sign in to Admin Console</h1>
                <p className="mt-1.5 text-sm text-zinc-600">
                  All QR cards, NFC configurations, hospitality menus, and scan analytics sync permanently across desktop, mobile, and live deployments.
                </p>
              </div>

              {error && (
                <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleAdminGoogleSignIn}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-lg bg-zinc-950 px-4 py-3 text-sm font-semibold text-white hover:bg-zinc-800 transition-colors disabled:opacity-50"
              >
                <GoogleGlyph />
                <span>{loading ? 'Signing in with Google...' : 'Continue with Google'}</span>
              </button>

              <p className="mt-4 text-center text-xs text-zinc-500">
                Sign in with an authorized administrator Google account to access your inventory.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
