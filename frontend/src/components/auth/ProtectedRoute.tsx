import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { isSessionExpired, sanitizeRedirectTarget } from '../../lib/redirect.ts';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: ReactNode;
  redirectTo?: string;
}

/**
 * Route guard that requires an active Supabase guest session.
 * - Shows a branded Grandora Hotel loading state during session restoration.
 * - Automatically redirects unauthenticated visitors to login while preserving intended destination.
 * - Enforces security when URLs are manually entered into the browser.
 */
export function ProtectedRoute({
  children,
  redirectTo = '/login',
}: ProtectedRouteProps) {
  const { session, user, loading, sessionExpired } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-[#F4F5F0] flex flex-col items-center justify-center p-6 text-center select-none"
      >
        <div className="w-14 h-14 rounded-full bg-[#1F3A5F] flex items-center justify-center shadow-lg border border-[#B08D57] mb-4">
          <img
            src="/assets/grandora-crest-clean.png"
            alt="The Grandora Hotel Crest"
            className="w-8 h-8 object-contain"
          />
        </div>
        <div className="flex items-center gap-2.5 text-[#1F3A5F] font-serif text-lg font-semibold">
          <Loader2 className="w-5 h-5 text-[#B08D57] animate-spin" />
          <span>Restoring Guest Session...</span>
        </div>
        <p className="mt-2 text-xs text-[#4A5260] max-w-sm leading-relaxed">
          Connecting to The Grandora Hotel secure guest authentication service.
        </p>
      </div>
    );
  }

  const expired = isSessionExpired(session) || Boolean(sessionExpired);
  if (!session || !user || expired) {
    const rawDestination = location.pathname + location.search + location.hash;
    const safeDestination = sanitizeRedirectTarget(rawDestination, '/dashboard', false);
    const reasonParam = expired ? '&reason=session_expired' : '';
    return (
      <Navigate
        to={`${redirectTo}?redirect=${encodeURIComponent(safeDestination)}${reasonParam}`}
        state={{ from: location }}
        replace
      />
    );
  }

  return <>{children}</>;
}
