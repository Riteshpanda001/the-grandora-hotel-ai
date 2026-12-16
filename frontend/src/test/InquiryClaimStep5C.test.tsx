import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';

type AuthCallback = (event: string, session: Session | null) => void;

const { mockAuthCallbacks, mockSupabaseAuth } = vi.hoisted(() => {
  const callbacks = new Set<AuthCallback>();
  return {
    mockAuthCallbacks: callbacks,
    mockSupabaseAuth: {
      getSession: vi.fn(),
      refreshSession: vi.fn(),
      onAuthStateChange: vi.fn((cb: AuthCallback) => {
        callbacks.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => callbacks.delete(cb),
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
import { GuestDashboard } from '../components/guest/GuestDashboard.tsx';
import {
  clearPendingInquiryClaims,
  getPendingInquiryClaims,
  getPendingInquirySummaries,
  savePendingInquiryClaim,
} from '../lib/pendingClaim.ts';

function makeSession(overrides: Partial<User> = {}): Session {
  const user: User = {
    id: 'guest-5c-user-1',
    app_metadata: { role: 'guest' },
    user_metadata: { full_name: 'Kavya Menon', phone: '+91 98765 43210' },
    aud: 'authenticated',
    email: 'kavya@example.org',
    email_confirmed_at: '2026-12-01T10:00:00Z',
    created_at: '2026-12-01T10:00:00Z',
    last_sign_in_at: '2026-12-12T08:00:00Z',
    ...overrides,
  } as User;

  return {
    access_token: 'mock-step5c-access-jwt',
    refresh_token: 'mock-step5c-refresh-jwt',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  } as Session;
}

describe('Step 5C Secure Inquiry Claim System (pendingClaim & GuestDashboard)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthCallbacks.clear();
    clearPendingInquiryClaims();
    window.localStorage.clear();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    clearPendingInquiryClaims();
    vi.restoreAllMocks();
  });

  it('prunes expired sessionStorage claims (>24h), never saves to localStorage, and hides secret tokens from summaries', () => {
    const staleDate = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    const freshDate = new Date().toISOString();

    window.sessionStorage.setItem(
      'grandora_pending_inquiry_claims_v1',
      JSON.stringify([
        { referenceId: 'GRD-OLD999', claimToken: 'expired-secret-token-123456', createdAt: staleDate },
        { referenceId: 'GRD-NEW111', claimToken: 'fresh-secret-token-abcdef', createdAt: freshDate },
      ])
    );

    const summaries = getPendingInquirySummaries();
    expect(summaries).toEqual([{ referenceId: 'GRD-NEW111', createdAt: freshDate }]);
    expect('claimToken' in summaries[0]).toBe(false);
    expect(window.localStorage.getItem('grandora_pending_inquiry_claims_v1')).toBeNull();
  });

  it('requires explicit confirmation before claiming, prevents double submits, refreshes dashboard KPIs, and consumes token', async () => {
    savePendingInquiryClaim({
      referenceId: 'GRD-778899',
      claimToken: 'super-confidential-claim-secret-xyz',
      createdAt: new Date().toISOString(),
    });

    let claimed = false;
    const claimedRecord = {
      referenceId: 'GRD-778899',
      receivedAt: '2026-12-12T09:30:00Z',
      updatedAt: '2026-12-12T10:00:00Z',
      fullName: 'Kavya Menon',
      email: 'kavya@example.org',
      phone: '+91 98765 43210',
      checkInDate: '2027-05-10',
      checkOutDate: '2027-05-12',
      guests: 2,
      roomId: 'deluxe-room',
      inquiryType: 'Reservation Inquiry',
      message: 'Near garden if available',
      status: 'Pending Confirmation',
    };

    let resolveClaimFetch!: (res: Response) => void;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/inquiries/my')) {
        return new Response(JSON.stringify(claimed ? [claimedRecord] : []), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/inquiries/claim') && init?.method === 'POST') {
        expect(JSON.parse(String(init.body))).toEqual({
          referenceId: 'GRD-778899',
          claimToken: 'super-confidential-claim-secret-xyz',
        });
        return new Promise<Response>((resolve) => {
          resolveClaimFetch = resolve;
        });
      }
      return new Response('{}', { status: 404 });
    });

    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <GuestDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    // Explicitly renders Claim Previous Inquiry WITHOUT calling /api/inquiries/claim automatically
    expect(await screen.findByText(/Claim Previous Inquiry/i)).toBeInTheDocument();
    expect(screen.getByText('GRD-778899')).toBeInTheDocument();
    expect(container.textContent).not.toContain('super-confidential-claim-secret-xyz');
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/inquiries/claim', expect.anything());

    // Step 1: Click Claim Inquiry -> reveals confirmation prompt without submitting yet
    fireEvent.click(screen.getByRole('button', { name: /Claim Inquiry/i }));
    expect(screen.getByText(/Confirm linking inquiry/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/inquiries/claim', expect.anything());

    // Step 2: Double-clicking Confirm Claim fires strictly ONE POST request
    const confirmBtn = screen.getByRole('button', { name: /Confirm Claim/i });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    const claimCalls = fetchSpy.mock.calls.filter((c) => String(c[0]).endsWith('/api/inquiries/claim'));
    expect(claimCalls).toHaveLength(1);

    claimed = true;
    resolveClaimFetch(
      new Response(JSON.stringify({ ok: true, linkedCount: 1, linkedReferences: ['GRD-778899'] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    // Token consumed from sessionStorage, success banner displayed, and dashboard refreshed
    expect(await screen.findByText(/has been securely linked to your guest account/i)).toBeInTheDocument();
    expect(getPendingInquiryClaims()).toHaveLength(0);
    expect(await screen.findByText(/Near garden if available/i)).toBeInTheDocument();
    const statsRegion = screen.getByRole('region', { name: /Inquiry summary statistics/i });
    expect(statsRegion.textContent).toContain('1');
  });

  it('handles HTTP 403 rejected claim gracefully and prevents silent claim transfer during account switching', async () => {
    savePendingInquiryClaim({
      referenceId: 'GRD-403000',
      claimToken: 'invalid-or-unverified-token-999999',
      createdAt: new Date().toISOString(),
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/inquiries/my')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith('/api/inquiries/claim') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            detail: 'Unable to claim inquiry. Ensure your email is verified and your reference ID and claim token are valid.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <GuestDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('GRD-403000')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Claim Inquiry/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Claim/i }));

    expect(
      await screen.findByText(/Unable to claim inquiry\. Ensure your email is verified/i)
    ).toBeInTheDocument();

    // Switching directly from Account A to Account B wipes pending session claims cleanly
    const accountBSession = makeSession({
      id: 'guest-5c-user-2',
      email: 'otherguest@example.org',
      user_metadata: { full_name: 'Vikram Dev' },
    });
    await act(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_IN', accountBSession);
      }
    });

    await waitFor(() => {
      expect(screen.queryByText('GRD-403000')).not.toBeInTheDocument();
      expect(getPendingInquiryClaims()).toHaveLength(0);
    });
  });
});
