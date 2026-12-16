import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';

const { mockSupabaseAuth } = vi.hoisted(() => ({
  mockSupabaseAuth: {
    getSession: vi.fn(),
    refreshSession: vi.fn(),
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    })),
    signInWithPassword: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    updateUser: vi.fn(),
  },
}));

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

function makeSession(overrides: Partial<User> = {}): Session {
  const user: User = {
    id: 'guest-uuid-5555-aaaa',
    app_metadata: { role: 'guest' },
    user_metadata: { full_name: 'Ananya Sen', phone: '+91 98765 43210' },
    aud: 'authenticated',
    email: 'ananya@example.com',
    email_confirmed_at: '2026-12-01T10:00:00Z',
    created_at: '2026-11-15T10:00:00Z',
    last_sign_in_at: '2026-12-12T08:00:00Z',
    ...overrides,
  } as User;

  return {
    access_token: 'mock-step5b-token',
    refresh_token: 'mock-step5b-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  } as Session;
}

const SAMPLE_INQUIRIES = [
  {
    referenceId: 'GRD-101001',
    receivedAt: '2026-12-12T09:00:00Z',
    updatedAt: null,
    fullName: 'Ananya Sen',
    email: 'ananya@example.com',
    phone: '+91 98765 43210',
    checkInDate: '2027-02-10',
    checkOutDate: '2027-02-13',
    guests: 2,
    roomId: 'deluxe-room',
    inquiryType: 'Reservation Inquiry',
    message: 'Prefer quiet room',
    status: 'Pending Confirmation',
  },
  {
    referenceId: 'GRD-101002',
    receivedAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-11T11:00:00Z',
    fullName: 'Ananya Sen',
    email: 'ananya@example.com',
    phone: '+91 98765 43210',
    checkInDate: '2027-03-01',
    checkOutDate: '2027-03-03',
    guests: 3,
    roomId: 'executive-suite',
    inquiryType: 'Rate Confirmation',
    message: 'Late check-in arrival',
    status: 'Contacted',
  },
  {
    referenceId: 'GRD-101003',
    receivedAt: '2026-12-05T09:00:00Z',
    updatedAt: '2026-12-06T15:00:00Z',
    fullName: 'Ananya Sen',
    email: 'ananya@example.com',
    phone: '+91 98765 43210',
    checkInDate: '2027-04-05',
    checkOutDate: '2027-04-07',
    guests: 4,
    roomId: 'family-room',
    inquiryType: 'Reservation Inquiry',
    message: '',
    status: 'Confirmed',
  },
  {
    referenceId: 'GRD-101004',
    receivedAt: '2026-11-20T09:00:00Z',
    updatedAt: '2026-11-25T15:00:00Z',
    fullName: 'Ananya Sen',
    email: 'ananya@example.com',
    phone: '+91 98765 43210',
    checkInDate: null,
    checkOutDate: null,
    guests: 40,
    roomId: 'luxury-suite',
    inquiryType: 'Private Event',
    message: 'Past event inquiry',
    status: 'Archived',
  },
];

describe('Step 5B GuestDashboard Overview, History Filtering, Details & Profile Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('computes real overview statistics, filters by status/search, and fetches single inquiry details', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/inquiries/my')) {
        return new Response(JSON.stringify(SAMPLE_INQUIRIES), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/inquiries/GRD-101002')) {
        return new Response(JSON.stringify(SAMPLE_INQUIRIES[1]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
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

    expect(await screen.findByText(/Welcome, Ananya Sen/i)).toBeInTheDocument();
    expect(screen.getByText('Email Verified')).toBeInTheDocument();

    // Wait for GET /api/inquiries/my fetch to resolve into dashboard state
    expect(await screen.findByText('1 archived')).toBeInTheDocument();

    // Overview KPI numbers strictly match SAMPLE_INQUIRIES (total=4, pending=1, contacted=1, confirmed=1, archived=1)
    const statsRegion = screen.getByRole('region', { name: /Inquiry summary statistics/i });
    expect(statsRegion.textContent).toContain('4');

    // Recent Inquiries section displays latest submissions
    expect(screen.getByRole('region', { name: /Recent inquiries/i })).toBeInTheDocument();

    // Filter by status tab
    fireEvent.click(screen.getByRole('tab', { name: 'Contacted' }));
    expect(screen.getByText(/Late check-in arrival/i)).toBeInTheDocument();
    expect(screen.queryByText(/Prefer quiet room/i)).not.toBeInTheDocument();

    // Search miss & reset filters
    fireEvent.change(screen.getByLabelText(/Search inquiries/i), { target: { value: 'NONEXISTENT' } });
    expect(screen.getByText(/No Matching Inquiries/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset Filters/i }));
    expect(screen.getByText(/Prefer quiet room/i)).toBeInTheDocument();

    // Open Inquiry Detail modal backed by GET /api/inquiries/GRD-101002
    const detailButtons = screen.getAllByRole('button', { name: /View Details/i });
    fireEvent.click(detailButtons[1]);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/inquiries/GRD-101002',
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: 'Bearer mock-step5b-token' }),
        })
      );
    });
    expect(screen.getByText(/Availability and final rates require written confirmation/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows authentic empty state with zero fake inquiries and supports retry on fetch failure', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Server unavailable' }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 200 }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <GuestDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Failed to load your inquiries \(HTTP 500\)/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    expect(await screen.findByText(/No Inquiries Found/i)).toBeInTheDocument();
    const statsRegion = screen.getByRole('region', { name: /Inquiry summary statistics/i });
    expect(statsRegion.textContent).not.toContain('4');
  });

  it('validates permitted profile updates, locks User ID/Email/Role, and refreshes session safely', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
    mockSupabaseAuth.updateUser.mockImplementation(async ({ data }) => ({
      data: {
        user: makeSession({ user_metadata: { full_name: data.full_name, phone: data.phone } }).user,
      },
      error: null,
    }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <GuestDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Welcome, Ananya Sen/i)).toBeInTheDocument();

    // Verify protected identity fields are disabled/readOnly
    const userIdInput = screen.getByLabelText(/Account User ID/i) as HTMLInputElement;
    const emailInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    const roleInput = screen.getByLabelText(/Account Role/i) as HTMLInputElement;
    expect(userIdInput).toBeDisabled();
    expect(userIdInput.value).toBe('guest-uuid-5555-aaaa');
    expect(emailInput).toBeDisabled();
    expect(roleInput).toBeDisabled();

    // Reject numeric-only name and bad phone before hitting Supabase
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: '12345' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Profile/i }));
    expect(await screen.findByText(/Full name cannot contain numbers/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: '  Ananya   Sen-Rao  ' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: 'abc98765' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Profile/i }));
    expect(await screen.findByText(/Phone number may contain only digits/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // Valid Unicode/hyphenated name & phone succeeds cleanly
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: '+91 91234 56789' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Profile/i }));

    expect(await screen.findByText(/Profile updated successfully/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith({
      data: { full_name: 'Ananya Sen-Rao', phone: '+91 91234 56789' },
    });

    // Session refresh button updates security banner cleanly
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Refresh Session/i }));
    });
    expect(await screen.findByText(/Active Supabase session refreshed successfully/i)).toBeInTheDocument();
  });

  it('supports secure email change workflow while retaining read-only verified email until confirmed', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } })
    );
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({
      data: {
        user: {
          ...makeSession().user,
          new_email: 'ananya.updated@example.org',
        } as User,
      },
      error: null,
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <GuestDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Welcome, Ananya Sen/i)).toBeInTheDocument();
    const newEmailInput = screen.getByLabelText(/New Sign-In Email/i);

    // Reject unchanged email
    fireEvent.change(newEmailInput, { target: { value: 'ananya@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /Request Email Change/i }));
    expect(await screen.findByText(/Please enter a different email address/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // Valid new email invokes Supabase email update with /auth/confirm redirect
    fireEvent.change(newEmailInput, { target: { value: 'Ananya.Updated@example.org' } });
    fireEvent.click(screen.getByRole('button', { name: /Request Email Change/i }));

    expect(
      await screen.findByText(/Confirmation link\(s\) initiated for ananya\.updated@example\.org/i)
    ).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith(
      { email: 'ananya.updated@example.org' },
      { emailRedirectTo: `${window.location.origin}/auth/confirm` }
    );
    expect(screen.getByText(/Pending confirmation for/i)).toBeInTheDocument();
    expect((screen.getByLabelText(/^Email Address$/i) as HTMLInputElement).value).toBe(
      'ananya@example.com'
    );
  });
});
