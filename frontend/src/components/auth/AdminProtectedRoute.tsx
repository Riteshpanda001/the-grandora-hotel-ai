import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { isSessionExpired, sanitizeRedirectTarget } from '../../lib/redirect.ts';
import { Loader2, Lock } from 'lucide-react';

interface AdminProtectedRouteProps {
  children: ReactNode;
  unauthRedirectTo?: string;
  guestRedirectTo?: string;
}

/**
 * Route guard strictly enforcing authoritative Supabase Administrator role.
 * - Restores and verifies Supabase session.
 * - Unauthenticated visitors: Redirected to `/admin/login` with destination preservation.
 * - Authenticated guests: Redirected away from admin pages to `/dashboard?error=admin_access_required`.
 * - Authorized administrators: Granted access to dashboard.
 * - Inaccessible even via direct URL manipulation; all backend APIs cryptographically enforce RBAC.
 */
export function AdminProtectedRoute({
  children,
  unauthRedirectTo = '/admin/login',
  guestRedirectTo = '/dashboard?error=admin_access_required',
}: AdminProtectedRouteProps) {
  const { session, user, isAdmin, loading, sessionExpired } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-[#111827] flex flex-col items-center justify-center p-6 text-center select-none"
      >
        <div className="w-16 h-16 rounded-full bg-[#1F3A5F] flex items-center justify-center shadow-2xl border-2 border-[#B08D57] mb-4 animate-pulse">
          <Lock className="w-8 h-8 text-[#E5C996]" />
        </div>
        <div className="flex items-center gap-2.5 text-white font-serif text-lg font-semibold">
          <Loader2 className="w-5 h-5 text-[#B08D57] animate-spin" />
          <span>Verifying Hotel Administrative Credentials...</span>
        </div>
        <p className="mt-2 text-xs text-gray-400 max-w-sm leading-relaxed">
          Cryptographically validating administrator privileges with Supabase security services.
        </p>
      </div>
    );
  }

  // 1. Unauthenticated or Expired Visitor: Redirect to Admin Login page preserving safe destination
  const expired = isSessionExpired(session) || Boolean(sessionExpired);
  if (!session || !user || expired) {
    const rawDestination = location.pathname + location.search + location.hash;
    const safeDestination = sanitizeRedirectTarget(rawDestination, '/admin', false);
    const reasonParam = expired ? '&reason=session_expired' : '';
    return (
      <Navigate
        to={`${unauthRedirectTo}?redirect=${encodeURIComponent(safeDestination)}${reasonParam}`}
        state={{ from: location }}
        replace
      />
    );
  }

  // 2. Authenticated Guest: Redirect away from admin pages
  if (!isAdmin) {
    return (
      <Navigate
        to={guestRedirectTo}
        state={{ from: location, deniedRole: 'guest' }}
        replace
      />
    );
  }

  // 3. Authorized Administrator: Render protected dashboard
  return <>{children}</>;
}
