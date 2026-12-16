import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';
import {
  sanitizeRedirectTarget,
  isSafeSectionHash,
  isSessionExpired,
} from '../lib/redirect.ts';

type AuthStateCallback = (event: string, session: Session | null) => void;

const { mockAuthCallbacks, mockSupabaseAuth } = vi.hoisted(() => {
  const callbacks = new Set<AuthStateCallback>();
  return {
    mockAuthCallbacks: callbacks,
    mockSupabaseAuth: {
      getSession: vi.fn(),
      refreshSession: vi.fn(),
      onAuthStateChange: vi.fn((cb: AuthStateCallback) => {
        callbacks.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                callbacks.delete(cb);
              },
            },
          },
        };
      }),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
    },
  };
});

vi.mock('../lib/supabase.ts', () => ({
  isSupabaseConfigured: true,
  supabaseConfigError: null,
  supabaseConfig: {
    isConfigured: true,
    error: null,
    supabaseUrl: 'https://test-project.supabase.co',
  },
  supabase: {
    auth: mockSupabaseAuth,
  },
}));

import { AuthProvider } from '../context/AuthContext.tsx';
import App from '../App.tsx';
import { GuestAuthModal } from '../components/auth/GuestAuthModal.tsx';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-guest-123',
    app_metadata: { role: 'guest' },
    user_metadata: { full_name: 'Aarav Patel', phone: '9876543210' },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'aarav@example.com',
    ...overrides,
  } as User;
}

function makeSession(expiresOffsetSeconds = 3600, userOverrides: Partial<User> = {}): Session {
  const user = makeUser(userOverrides);
  return {
    access_token: 'mock-access-token',
    refresh_token: 'mock-refresh-token',
    token_type: 'bearer',
    expires_in: expiresOffsetSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresOffsetSeconds,
    user,
  } as Session;
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid="current-location">
      {`${location.pathname}${location.search}${location.hash}`}
    </div>
  );
}

function renderWithRouter(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
        <LocationDisplay />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Redirect & session validation helpers', () => {
  it('blocks open redirect vectors and accepts safe internal paths/hashes', () => {
    expect(sanitizeRedirectTarget('https://evil.com', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('http://evil.com/phish', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('//evil.com', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('///evil.com', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('javascript:alert(1)', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('/\\evil.com', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('/%2fevil.com', '/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('\n//evil.com', '/dashboard')).toBe('/dashboard');

    expect(sanitizeRedirectTarget('/dashboard', '/')).toBe('/dashboard');
    expect(sanitizeRedirectTarget('/guest/dashboard?tab=inquiries', '/')).toBe(
      '/guest/dashboard?tab=inquiries'
    );
    expect(sanitizeRedirectTarget('#contact', '/dashboard', true)).toBe('#contact');
    expect(sanitizeRedirectTarget('#contact', '/dashboard', false)).toBe('/dashboard');
  });

  it('validates section hashes without choking on auth URL fragments', () => {
    expect(isSafeSectionHash('#contact')).toBe(true);
    expect(isSafeSectionHash('#rooms')).toBe(true);
    expect(isSafeSectionHash('#access_token=abc.def&type=recovery')).toBe(false);
    expect(isSafeSectionHash('/dashboard')).toBe(false);
  });

  it('detects expired vs active session timestamps', () => {
    expect(isSessionExpired({ expires_at: Math.floor(Date.now() / 1000) - 10 })).toBe(true);
    expect(isSessionExpired({ expires_at: Math.floor(Date.now() / 1000) + 300 })).toBe(false);
    expect(isSessionExpired(null)).toBe(false);
  });
});

describe('Guest authentication routes, redirects, and session lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthCallbacks.clear();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/inquiries/my')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/hotel-info')) {
        return new Response(
          JSON.stringify({
            overview: {
              name: 'The Grandora Hotel',
              tagline: 'Luxury',
              address: 'Brahmapur',
              district: 'Ganjam',
              landmark: 'NIST',
              phone: '9692229676',
              email: 'thegrandorahotel@gmail.com',
              website: 'thegrandorahotel.com',
              generalManager: 'GM',
              frontDeskHours: '24h',
              documentStatus: 'DRAFT',
              summary: 'Summary',
              hospitalityNote: 'Note',
              highlights: [],
              taxNotice: 'GST extra',
            },
            rooms: [],
            facilities: [],
            dining: [],
            gallery: [],
            policies: [],
            nearbyPlaces: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200 });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated /dashboard and /guest/dashboard visitors to /login with preserved redirect param', async () => {
    const first = renderWithRouter(['/dashboard']);
    expect(await screen.findByText(/Guest Sign In/i)).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe('/login?redirect=%2Fdashboard');
    first.unmount();

    renderWithRouter(['/guest/dashboard']);
    expect(await screen.findByText(/Guest Sign In/i)).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe(
      '/login?redirect=%2Fguest%2Fdashboard'
    );
  });

  it('renders /register with guest registration form and verification-pending flow', async () => {
    mockSupabaseAuth.signUp.mockResolvedValueOnce({
      data: { user: makeUser(), session: null },
      error: null,
    });

    renderWithRouter(['/register']);
    expect(await screen.findByText(/Guest Registration/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Aarav Patel' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'aarav@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password \(min\. 8 characters\)/i), {
      target: { value: 'SecretPass123!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'SecretPass123!' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Create Guest Account/i }));

    expect(await screen.findByText(/Verify Your Email Address/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.signUp).toHaveBeenCalledTimes(1);
  });

  it('logs in via /login?redirect=/dashboard and navigates to /dashboard without invalid querySelector', async () => {
    const querySelectorSpy = vi.spyOn(document, 'querySelector');
    const activeSession = makeSession(3600);
    mockSupabaseAuth.signInWithPassword.mockImplementationOnce(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_IN', activeSession);
      }
      return { data: { user: activeSession.user, session: activeSession }, error: null };
    });

    renderWithRouter(['/login?redirect=%2Fdashboard']);
    expect(await screen.findByText(/Guest Sign In/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'aarav@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password/i), {
      target: { value: 'SecretPass123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Guest Account/i }));

    expect(await screen.findByText(/Welcome, Aarav Patel/i)).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe('/dashboard');
    expect(querySelectorSpy).not.toHaveBeenCalledWith('/dashboard');
  });

  it('sanitizes invalid open redirect destinations on /login and redirects authenticated guests to /dashboard', async () => {
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });

    renderWithRouter(['/login?redirect=https://evil.com/steal']);
    expect(await screen.findByText(/Welcome, Aarav Patel/i)).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe('/dashboard');
  });

  it('uses section scrolling for hash destinations in GuestAuthModal without calling querySelector on paths', () => {
    const querySelectorSpy = vi.spyOn(document, 'querySelector');
    const targetEl = document.createElement('section');
    targetEl.id = 'contact';
    targetEl.scrollIntoView = vi.fn();
    document.body.appendChild(targetEl);

    const onClose = vi.fn();
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={onClose} initialView="portal" />
        </AuthProvider>
      </MemoryRouter>
    );

    return waitFor(() => expect(screen.getByText(/Submit Room Inquiry/i)).toBeInTheDocument()).then(
      () => {
        fireEvent.click(screen.getByRole('button', { name: /Submit Room Inquiry/i }));
        expect(onClose).toHaveBeenCalled();
        expect(targetEl.scrollIntoView).toHaveBeenCalled();
        expect(querySelectorSpy).not.toHaveBeenCalledWith('/dashboard');
        targetEl.remove();
      }
    );
  });

  it('handles forgot password and password reset mode safely', async () => {
    mockSupabaseAuth.resetPasswordForEmail.mockResolvedValueOnce({ error: null });
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: makeUser() }, error: null });

    renderWithRouter(['/login']);
    expect(await screen.findByText(/Guest Sign In/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    expect(await screen.findByText(/Password Recovery/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'aarav@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Password Reset Link/i }));

    expect(
      await screen.findByText(/Password recovery instructions have been sent/i)
    ).toBeInTheDocument();

    // Simulate PASSWORD_RECOVERY auth event
    const recoverySession = makeSession(3600);
    await act(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('PASSWORD_RECOVERY', recoverySession);
      }
    });

    expect(await screen.findByRole('heading', { name: /Set New Password/i })).toBeInTheDocument();
  });

  it('automatically refreshes expired stored sessions on restore and redirects if refresh fails', async () => {
    const expiredSession = makeSession(-120);
    const refreshedSession = makeSession(3600);

    // Case 1: Refresh succeeds -> guest enters /dashboard
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: { session: expiredSession },
      error: null,
    });
    mockSupabaseAuth.refreshSession.mockResolvedValueOnce({
      data: { session: refreshedSession },
      error: null,
    });

    const first = renderWithRouter(['/dashboard']);
    expect(await screen.findByText(/Welcome, Aarav Patel/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.refreshSession).toHaveBeenCalledTimes(1);
    first.unmount();

    // Case 2: Refresh fails -> cleared & redirected to /login with reason=session_expired
    mockSupabaseAuth.getSession.mockResolvedValueOnce({
      data: { session: expiredSession },
      error: null,
    });
    mockSupabaseAuth.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error('Refresh token expired'),
    });

    renderWithRouter(['/dashboard']);
    expect(
      await screen.findByText(/Your previous session has expired or is no longer valid/i)
    ).toBeInTheDocument();
    expect(screen.getByTestId('current-location').textContent).toBe(
      '/login?redirect=%2Fdashboard&reason=session_expired'
    );
  });

  it('redirects to /login when backend returns HTTP 401 for an expired/invalid token on GuestDashboard', async () => {
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });
    mockSupabaseAuth.signOut.mockImplementationOnce(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_OUT', null);
      }
      return { error: null };
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('/api/inquiries/my')) {
        return new Response(JSON.stringify({ detail: 'Token expired' }), { status: 401 });
      }
      return new Response('{}', { status: 200 });
    });

    renderWithRouter(['/dashboard']);

    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe(
        '/login?redirect=%2Fdashboard&reason=session_expired'
      );
    });
    expect(mockSupabaseAuth.signOut).toHaveBeenCalled();
  });

  it('signs out cleanly from GuestDashboard and returns to /', async () => {
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });
    mockSupabaseAuth.signOut.mockImplementationOnce(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_OUT', null);
      }
      return { error: null };
    });

    renderWithRouter(['/dashboard']);
    expect(await screen.findByText(/Welcome, Aarav Patel/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sign Out/i }));
    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe('/');
    });
    expect(mockSupabaseAuth.signOut).toHaveBeenCalledTimes(1);
  });

  it('allows a newly promoted guest on /admin/login to refresh session and enter /admin', async () => {
    const guestSession = makeSession(3600, { app_metadata: { role: 'guest' } });
    const promotedAdminSession = makeSession(3600, { app_metadata: { role: 'admin' } });

    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: guestSession }, error: null });
    mockSupabaseAuth.refreshSession.mockImplementationOnce(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('TOKEN_REFRESHED', promotedAdminSession);
      }
      return {
        data: { user: promotedAdminSession.user, session: promotedAdminSession },
        error: null,
      };
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({ total: 0, pending: 0, confirmed: 0, contacted: 0, archived: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/inquiries')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('{}', { status: 200 });
    });

    renderWithRouter(['/admin/login']);
    expect(await screen.findByText(/currently signed in with a Guest account/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Refresh Role Session/i }));

    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe('/admin');
    });
    expect(mockSupabaseAuth.refreshSession).toHaveBeenCalledTimes(1);
  });
});
