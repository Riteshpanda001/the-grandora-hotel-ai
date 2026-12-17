import { useState, useRef, type FormEvent } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { sanitizeRedirectTarget } from '../../lib/redirect.ts';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';

export function AdminLoginPage() {
  const { signIn, signOut, refreshSession, user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTarget = sanitizeRedirectTarget(searchParams.get('redirect'), '/admin', false);
  const justLoggedOut = searchParams.get('logged_out') === 'true';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Status checks
  const alreadyAdmin = !!user && isAdmin;
  const isGuestSignedIn = !!user && !isAdmin;

  const handleAdminSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both administrative email and password.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const { data, error } = await signIn({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMessage(error.message || 'Invalid administrator credentials. Please try again.');
        return;
      }

      const signedInUser = data?.user;
      const userRole = (signedInUser?.app_metadata as Record<string, unknown> | undefined)?.role;

      if (userRole !== 'admin') {
        // Enforce strict security: guest accounts must be signed out immediately
        await signOut();
        setPassword('');
        setShowPassword(false);
        setErrorMessage(
          'Access Denied (HTTP 403): Account does not possess administrator privileges. Public guest accounts cannot access the hotel management portal.'
        );
        return;
      }

      // Successful verified administrative login
      setPassword('');
      setShowPassword(false);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'An unexpected login error occurred.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B132B] flex flex-col justify-center items-center p-4 relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute inset-0 bg-radial from-[#1F3A5F]/40 to-transparent pointer-events-none" />

      <div className="relative z-10 max-w-md w-full bg-[#1C2541] border border-[#B08D57]/40 rounded-2xl p-8 shadow-2xl backdrop-blur-md">
        {/* Header / Crest */}
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-full bg-[#0B132B] border-2 border-[#B08D57] flex items-center justify-center mx-auto mb-4 shadow-inner">
            <Lock className="w-8 h-8 text-[#E5C996]" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold tracking-widest uppercase bg-[#B08D57]/20 text-[#E5C996] border border-[#B08D57]/50 mb-2">
            Staff & Management Only
          </span>
          <h1 className="font-serif text-2xl font-bold text-white tracking-wide">
            The Grandora Hotel
          </h1>
          <p className="text-xs text-gray-400 mt-1 uppercase tracking-widest">
            Executive Administrative Console
          </p>
        </div>

        {justLoggedOut && (
          <div className="mb-4 p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>You have been securely signed out of the management console.</span>
          </div>
        )}

        {isGuestSignedIn && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-950/60 border border-amber-500/50 text-amber-200 text-xs space-y-2">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                You are currently signed in with a Guest account (<strong>{user?.email}</strong>).
                Administrator credentials are required to access management controls.
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              {refreshSession && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setErrorMessage(null);
                    setSubmitting(true);
                    const { data, error } = await refreshSession();
                    setSubmitting(false);
                    if (error) {
                      setErrorMessage(error.message || 'Unable to refresh session. Please sign out and sign back in.');
                      return;
                    }
                    const refreshedRole = (data?.user?.app_metadata as Record<string, unknown> | undefined)?.role;
                    if (refreshedRole === 'admin') {
                      navigate(redirectTarget, { replace: true });
                    } else {
                      setErrorMessage('Your account still holds Guest status after refreshing. Confirm promotion in Supabase and try again.');
                    }
                  }}
                  className="flex-1 py-1.5 px-3 rounded-md bg-[#B08D57]/25 hover:bg-[#B08D57]/40 text-amber-100 text-[11px] font-semibold border border-[#B08D57]/50 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh Role Session</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex-1 py-1.5 px-3 rounded-md bg-amber-600/30 hover:bg-amber-600/50 text-amber-100 text-[11px] font-semibold border border-amber-500/40 transition-colors cursor-pointer"
              >
                Sign Out of Guest Account
              </button>
            </div>
          </div>
        )}

        {alreadyAdmin ? (
          <div className="text-center py-4 space-y-4">
            <div className="p-4 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-300 text-sm flex items-center gap-2.5 justify-center">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Signed in as Administrator: <strong>{user?.email}</strong></span>
            </div>
            <button
              type="button"
              onClick={() => navigate(redirectTarget, { replace: true })}
              className="w-full py-3 px-4 rounded-lg bg-[#B08D57] hover:bg-[#9C7A47] text-white font-semibold transition-colors shadow-lg cursor-pointer text-sm"
            >
              Enter Administrative Dashboard
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-xs text-gray-400 hover:text-white underline cursor-pointer"
            >
              Sign out and use another account
            </button>
          </div>
        ) : (
          <form onSubmit={handleAdminSignIn} className="space-y-4">
            {errorMessage && (
              <div className="p-4 rounded-xl bg-red-950/60 border border-red-500/50 text-red-300 text-xs flex items-start gap-2.5 leading-relaxed">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div>
              <label htmlFor="admin-email" className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Admin Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@thegrandora.com"
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#0B132B] border border-gray-700 text-white text-sm placeholder-gray-400 focus:outline-none focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold uppercase tracking-wider text-gray-300 mb-1.5">
                Admin Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  autoComplete="current-password"
                  className="w-full pl-10 pr-10 py-2.5 rounded-lg bg-[#0B132B] border border-gray-700 text-white text-sm placeholder-gray-400 focus:outline-none focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide admin password' : 'Show admin password'}
                  aria-pressed={showPassword}
                  className="p-1.5 rounded-md absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-black/30 border border-gray-800 text-[11px] text-gray-400 leading-relaxed">
              <span className="font-semibold text-gray-300">Security Requirement:</span> Access requires
              authoritative Supabase <code className="text-[#E5C996]">app_metadata.role = "admin"</code>.
              Guest accounts will be denied with HTTP 403.
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-lg bg-[#B08D57] hover:bg-[#9C7A47] disabled:opacity-60 text-white font-semibold transition-colors flex items-center justify-center gap-2 shadow-lg cursor-pointer text-sm mt-6"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>Verifying Credentials...</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span>Sign In to Admin Console</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Footer */}
        <div className="mt-8 pt-6 border-t border-gray-800 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-gray-400 hover:text-[#E5C996] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Public Grandora Hotel Website</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
