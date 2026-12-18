import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';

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
      resend: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
      verifyOtp: vi.fn(),
      exchangeCodeForSession: vi.fn(),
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
import { ContactSection } from '../components/hotel/ContactSection.tsx';
import type { HotelOverview, RoomCategory } from '../types/hotel.ts';
import {
  clearPendingInquiryDraft,
  loadPendingInquiryDraft,
  savePendingInquiryDraft,
} from '../lib/pendingInquiryDraft.ts';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'uid-mandatory-guest-1',
    app_metadata: { role: 'guest', email_verified: true },
    user_metadata: { full_name: 'Ananya Sen', phone: '+91 98765 43210' },
    aud: 'authenticated',
    created_at: '2026-12-01T10:00:00Z',
    email: 'ananya@example.com',
    email_confirmed_at: '2026-12-01T10:05:00Z',
    ...overrides,
  } as User;
}

function makeSession(userOverrides: Partial<User> = {}, accessToken = 'verified-guest-jwt'): Session {
  const user = makeUser(userOverrides);
  const nowSec = Math.floor(Date.now() / 1000);
  return {
    access_token: accessToken,
    refresh_token: 'refresh-token-value',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: nowSec + 3600,
    user,
  } as Session;
}

const SAMPLE_HOTEL_INFO = {
  overview: {
    name: 'The Grandora Hotel',
    tagline: 'Luxury • Comfort • Hospitality',
    address: 'Institute Park, Brahmapur, Odisha',
    district: 'Brahmapur (Berhampur), Odisha',
    landmark: 'Near NIST',
    phone: '9692229676',
    email: 'thegrandorahotel@gmail.com',
    website: 'thegrandorahotel.com',
    generalManager: 'Ritesh Kumar Panda',
    frontDeskHours: 'Open 24 hours daily',
    documentStatus: 'OFFICIAL',
    summary: 'Full-service luxury hotel.',
    hospitalityNote: '24-hour Front Desk.',
    highlights: ['24-hour Front Desk'],
    taxNotice: 'Rates exclude GST.',
  } satisfies HotelOverview,
  rooms: [
    {
      id: 'deluxe-room',
      name: 'Deluxe Room',
      subtitle: 'Comfortable accommodation',
      area: '28 sq. m.',
      bedConfiguration: '1 King bed',
      maxOccupancy: 'Up to 3 Guests (Max 2 Adults, 1 Child)',
      maxAdults: 2,
      maxChildren: 1,
      maxGuests: 3,
      rateStatus: 'published',
      rateStatusLabel: 'Published Rate',
      publishedRateInr: 3000,
      rateNote: 'Excludes GST',
      shortDescription: '28 sq. m. room',
      fullDescription: '28 sq. m. room with breakfast.',
      facilities: ['Air conditioning'],
      imageUrl: '/assets/images/room_deluxe.webp',
      imageAlt: 'Deluxe Room',
    } satisfies RoomCategory,
  ],
  facilities: [],
  dining: [],
  gallery: [],
  policies: [],
  nearbyPlaces: [],
};

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-location">{`${location.pathname}${location.search}${location.hash}`}</div>;
}

describe('Mandatory Verified Guest Auth Before Inquiry Submission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPendingInquiryDraft();
    mockAuthCallbacks.clear();
    window.history.replaceState(null, '', '/');
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    clearPendingInquiryDraft();
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('opens pre-filled Guest Registration modal on unauthenticated submit, switches to Sign In with preserved email, and restores draft for review & confirm', async () => {
    let submittedPostBody: Record<string, unknown> | null = null;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === '/api/hotel-info') {
        return new Response(JSON.stringify(SAMPLE_HOTEL_INFO), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url === '/api/inquiries' && init?.method === 'POST') {
        submittedPostBody = JSON.parse(String(init.body || '{}'));
        return new Response(
          JSON.stringify({
            referenceId: 'GRD-771234',
            statusLabel: 'Pending Confirmation',
            receivedAt: '2026-12-18T12:00:00Z',
            message: 'Inquiry logged under GRD-771234.',
            claimToken: null,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    const verifiedSession = makeSession();
    mockSupabaseAuth.signInWithPassword.mockImplementation(async () => {
      mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: verifiedSession }, error: null });
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_IN', verifiedSession);
      }
      return { data: { session: verifiedSession, user: verifiedSession.user }, error: null };
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Submit a Guest Inquiry/i)).toBeInTheDocument();

    // Fill inquiry form while unauthenticated
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Ananya Sen' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'ananya@example.com' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: '+91 98765 43210' } });
    fireEvent.change(screen.getByLabelText(/Check-In Date/i), { target: { value: '2028-05-10' } });
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2028-05-12' } });
    fireEvent.change(screen.getByLabelText(/Special Inquiries/i), { target: { value: 'Window view please' } });

    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    // Opens Guest Registration modal pre-filled with inquiry Name & Email
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Guest Registration/i)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Full Name/i)).toHaveValue('Ananya Sen');
    expect(within(dialog).getByLabelText(/Email Address/i)).toHaveValue('ananya@example.com');

    // No inquiry POST sent yet
    expect(submittedPostBody).toBeNull();

    // Existing user clicks Sign In link inside registration modal; email stays pre-filled
    fireEvent.click(within(dialog).getByRole('button', { name: /^Sign In$/i }));
    expect(within(dialog).getByLabelText(/Email Address/i)).toHaveValue('ananya@example.com');

    fireEvent.change(within(dialog).getByLabelText(/^Password \*/i), { target: { value: 'StrongPass123!' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Sign In to Guest Account/i }));

    // Modal closes cleanly back to #contact and restores inquiry without auto-submitting
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText(/your saved inquiry details have been restored/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Check-In Date/i)).toHaveValue('2028-05-10');
    expect(screen.getByLabelText(/Special Inquiries/i)).toHaveValue('Window view please');
    expect(submittedPostBody).toBeNull();

    // Guest explicitly confirms submission
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Inquiry Successfully Logged/i)).toBeInTheDocument();
    expect(screen.getByText('GRD-771234')).toBeInTheDocument();
    expect(submittedPostBody).toEqual(
      expect.objectContaining({
        fullName: 'Ananya Sen',
        email: 'ananya@example.com',
        checkInDate: '2028-05-10',
        checkOutDate: '2028-05-12',
        message: 'Window view please',
      })
    );
    expect(loadPendingInquiryDraft()).toBeNull();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/inquiries',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer verified-guest-jwt' }),
      })
    );
  });

  it('redirects /auth/callback back to /#contact when a guest confirms email with a pending inquiry draft', async () => {
    window.history.replaceState(null, '', '/auth/callback?code=email-verify-code');
    savePendingInquiryDraft({
      fullName: 'Ananya Sen',
      email: 'ananya@example.com',
      phone: '9876543210',
      checkInDate: '2028-06-01',
      checkOutDate: '2028-06-03',
      guests: 2,
      roomId: 'deluxe-room',
      inquiryType: 'Reservation Inquiry',
      message: 'Early check-in request',
    });

    const verifiedSession = makeSession();
    mockSupabaseAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: verifiedSession, user: verifiedSession.user },
      error: null,
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_HOTEL_INFO), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <MemoryRouter initialEntries={['/auth/callback?code=email-verify-code']}>
        <AuthProvider>
          <App />
          <LocationDisplay />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe('/#contact');
    });
    expect(await screen.findByText(/your saved inquiry details have been restored/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Special Inquiries/i)).toHaveValue('Early check-in request');
  });

  it('blocks inquiry submission for authenticated yet unverified accounts and preserves entered details', async () => {
    const unverifiedSession = makeSession({ email_confirmed_at: null, app_metadata: { role: 'guest', email_verified: false } });
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: unverifiedSession }, error: null });
    const onOpenAuth = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <MemoryRouter>
        <AuthProvider>
          <ContactSection
            overview={SAMPLE_HOTEL_INFO.overview}
            rooms={SAMPLE_HOTEL_INFO.rooms}
            preselectedRoomId="deluxe-room"
            onOpenAuth={onOpenAuth}
          />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/A verified guest account is required before submission\. Please verify/i)
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Ananya Sen');
      expect(screen.getByLabelText(/Email Address/i)).toHaveValue('ananya@example.com');
    });

    fireEvent.change(screen.getByLabelText(/Special Inquiries/i), { target: { value: 'Unverified user note' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    await waitFor(() => {
      expect(onOpenAuth).toHaveBeenCalledWith(
        'verification-pending',
        '#contact',
        expect.objectContaining({
          prefillEmail: 'ananya@example.com',
        })
      );
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(loadPendingInquiryDraft()?.message).toBe('Unverified user note');
  });
});
