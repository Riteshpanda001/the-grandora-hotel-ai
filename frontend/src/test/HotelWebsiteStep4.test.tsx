import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { HotelOverview, RoomCategory } from '../types/hotel.ts';

const authMockState = {
  user: null as null | {
    id: string;
    email?: string;
    email_confirmed_at?: string | null;
    user_metadata?: { full_name?: string; phone?: string };
    app_metadata?: { role?: string; email_verified?: boolean };
  },
  session: null as null | { access_token: string; expires_at?: number },
  loading: false,
  isAdmin: false,
};

vi.mock('../context/AuthContext.tsx', () => ({
  useAuth: () => ({
    user: authMockState.user,
    session: authMockState.session,
    loading: authMockState.loading,
    isAdmin: authMockState.isAdmin,
    role: authMockState.isAdmin ? 'admin' : 'guest',
    isRecoveryMode: false,
    sessionExpired: false,
    isConfigured: true,
    configError: null,
    setIsRecoveryMode: vi.fn(),
    expireSession: vi.fn(),
    refreshSession: vi.fn(),
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    resetPassword: vi.fn(),
    updatePassword: vi.fn(),
    updateProfile: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { ContactSection } from '../components/hotel/ContactSection.tsx';
import { RoomsSection } from '../components/hotel/RoomsSection.tsx';
import { Navbar } from '../components/layout/Navbar.tsx';
import { HeroSection } from '../components/hotel/HeroSection.tsx';
import { GallerySection } from '../components/hotel/GallerySection.tsx';
import { PoliciesAndLocationSection } from '../components/hotel/PoliciesAndLocationSection.tsx';
import { Footer } from '../components/layout/Footer.tsx';
import { getHotelLocalDateIso } from '../lib/inquiryValidation.ts';
import {
  clearPendingInquiryDraft,
  loadPendingInquiryDraft,
} from '../lib/pendingInquiryDraft.ts';

const SAMPLE_OVERVIEW: HotelOverview = {
  name: 'The Grandora Hotel',
  tagline: 'Luxury • Comfort • Hospitality',
  address: 'Institute Park, Pallur Hills, Golanthara, NIST, Brahmapur (Berhampur), Odisha 761008, India',
  district: 'Brahmapur (Berhampur), Odisha',
  landmark: 'Near NIST',
  phone: '9692229676',
  email: 'thegrandorahotel@gmail.com',
  website: 'thegrandorahotel.com',
  generalManager: 'Ritesh Kumar Panda',
  frontDeskHours: 'Open 24 hours daily',
  documentStatus: 'DRAFT',
  summary: 'Full-service hotel.',
  hospitalityNote: '24-hour Front Desk.',
  highlights: ['24-hour Front Desk'],
  taxNotice: 'Rates exclude GST.',
};

const SAMPLE_ROOMS: RoomCategory[] = [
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
    imageUrl: '/src/assets/images/room_deluxe_original.jpg',
    imageAlt: 'Deluxe Room',
  },
  {
    id: 'luxury-suite',
    name: 'Luxury Suite',
    subtitle: 'Spacious suite',
    area: '70 sq. m.',
    bedConfiguration: '1 King bed',
    maxOccupancy: 'Up to 4 Guests (Max 2 Adults, 2 Children)',
    maxAdults: 2,
    maxChildren: 2,
    maxGuests: 4,
    rateStatus: 'pending',
    rateStatusLabel: 'Pending Confirmation',
    publishedRateInr: null,
    rateNote: 'Rate on inquiry',
    shortDescription: '70 sq. m. suite',
    fullDescription: '70 sq. m. suite with dining area.',
    facilities: ['Free Wi-Fi included'],
    imageUrl: '/src/assets/images/room_presidential_suite_1795429847526.jpg',
    imageAlt: 'Luxury Suite',
  },
];

describe('Step 4 Inquiry Validation, Auto-Fill & Reset', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearPendingInquiryDraft();
    authMockState.user = null;
    authMockState.session = null;
    authMockState.loading = false;
    authMockState.isAdmin = false;
  });

  const setVerifiedGuestAuth = () => {
    authMockState.user = {
      id: 'verified-guest-step4',
      email: 'guest.verified@example.org',
      email_confirmed_at: '2026-12-10T10:00:00Z',
      user_metadata: { full_name: 'Verified Guest', phone: '+91 98765 43210' },
      app_metadata: { role: 'guest', email_verified: true },
    };
    authMockState.session = { access_token: 'verified-guest-token' };
  };

  it('computes Asia/Kolkata local dates across UTC midnight boundaries', () => {
    // 2026-12-12 20:00 UTC == 2026-12-13 01:30 IST
    const instant = new Date('2026-12-12T20:00:00.000Z');
    expect(getHotelLocalDateIso(instant, 'Asia/Kolkata')).toBe('2026-12-13');
  });

  it('rejects numeric, symbol-only, invalid emails/phones, and preserves Unicode names', async () => {
    setVerifiedGuestAuth();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          referenceId: 'GRD-223344',
          statusLabel: 'Pending Confirmation',
          receivedAt: '2026-12-12T10:00:00Z',
          message: 'Logged under GRD-223344.',
        }),
        { status: 201 }
      )
    );

    render(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    // Numeric-only name
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: '123456' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'invalid..email@example.com' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: 'abc9876543' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Full name cannot contain numbers/i)).toBeInTheDocument();
    expect(screen.getByText(/Please enter a valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/Phone number may contain only digits/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Unicode + apostrophe/hyphen name & international phone succeeds
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "  José María O'Connor-Patel  " } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'jose@example.org' } });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), { target: { value: '+91 98765 43210' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Inquiry Successfully Logged/i)).toBeInTheDocument();
    const sentBody = JSON.parse(fetchSpy.mock.calls[0][1]?.body as string);
    expect(sentBody.fullName).toBe("José María O'Connor-Patel");
    expect(sentBody.phone).toBe('+91 98765 43210');
  });

  it('enforces check-out without check-in, same-day check-out, 90-night limit, and occupancy limits', async () => {
    setVerifiedGuestAuth();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Priya Sharma' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'priya@example.org' } });

    // Check-out only in past
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2020-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/Check-out date must be in the future/i)).toBeInTheDocument();

    // Same-day check-out
    fireEvent.change(screen.getByLabelText(/Check-In Date/i), { target: { value: '2028-02-01' } });
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2028-02-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/Check-out date must be after the check-in date/i)).toBeInTheDocument();

    // Over 90 nights
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2028-06-01' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/up to 90 nights/i)).toBeInTheDocument();

    // Fractional / excessive guests
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2028-02-05' } });
    fireEvent.change(screen.getByLabelText(/Number of Guests/i), { target: { value: '2.5' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/valid whole number/i)).toBeInTheDocument();

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('isolates guest auto-fill across account switches, preserves unsaved edits, and clears on logout', () => {
    authMockState.user = {
      id: 'user-a',
      email: 'alice@example.org',
      user_metadata: { full_name: 'Alice One', phone: '+91 90000 11111' },
    };
    authMockState.session = { access_token: 'tok-a' };

    const { rerender } = render(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Alice One');
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('alice@example.org');
    expect(screen.getByLabelText(/Phone Number/i)).toHaveValue('+91 90000 11111');

    // Simulate guest edit followed by routine token refresh on the SAME account -> keeps user edit
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Alice Edited' } });
    authMockState.session = { access_token: 'tok-a-refreshed' };
    rerender(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Alice Edited');

    // Switch to Account B -> discards Account A data cleanly
    authMockState.user = {
      id: 'user-b',
      email: 'bob@example.org',
      user_metadata: { full_name: 'Bob Two', phone: '+91 98888 22222' },
    };
    authMockState.session = { access_token: 'tok-b' };
    rerender(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('Bob Two');
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('bob@example.org');

    // Logout -> clears account-populated contact fields
    authMockState.user = null;
    authMockState.session = null;
    rerender(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );
    expect(screen.getByLabelText(/Full Name/i)).toHaveValue('');
    expect(screen.getByLabelText(/Email Address/i)).toHaveValue('');
    expect(screen.getByLabelText(/Phone Number/i)).toHaveValue('');
  });

  it('preserves entered inquiry draft, triggers registration pre-fill when unauthenticated, and restores after verification', async () => {
    const onOpenAuth = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          referenceId: 'GRD-555111',
          statusLabel: 'Pending Confirmation',
          receivedAt: new Date().toISOString(),
          message: 'Logged under GRD-555111.',
          claimToken: null,
        }),
        { status: 201 }
      )
    );

    const { rerender } = render(
      <MemoryRouter>
        <ContactSection
          overview={SAMPLE_OVERVIEW}
          rooms={SAMPLE_ROOMS}
          preselectedRoomId="deluxe-room"
          onOpenAuth={onOpenAuth}
        />
      </MemoryRouter>
    );

    expect(
      screen.getByText(/verified Grandora Hotel guest account is required to submit an inquiry/i)
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Das' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'rohan@example.org' } });
    fireEvent.change(screen.getByLabelText(/Check-In Date/i), { target: { value: '2028-04-10' } });
    fireEvent.change(screen.getByLabelText(/Check-Out Date/i), { target: { value: '2028-04-12' } });
    fireEvent.change(screen.getByLabelText(/Special Inquiries/i), { target: { value: 'Need early breakfast' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    // Valid unauthenticated submission saves draft and opens Guest Registration pre-filled without calling backend
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onOpenAuth).toHaveBeenCalledWith(
      'signup',
      '#contact',
      expect.objectContaining({
        prefillName: 'Rohan Das',
        prefillEmail: 'rohan@example.org',
      })
    );
    expect(loadPendingInquiryDraft()).toEqual(
      expect.objectContaining({
        fullName: 'Rohan Das',
        email: 'rohan@example.org',
        checkInDate: '2028-04-10',
        checkOutDate: '2028-04-12',
        message: 'Need early breakfast',
      })
    );

    // After verified guest authentication, details are restored for explicit review & confirmation
    authMockState.user = {
      id: 'uid-rohan-verified',
      email: 'rohan@example.org',
      email_confirmed_at: '2026-12-18T12:00:00Z',
      user_metadata: { full_name: 'Rohan Das' },
      app_metadata: { role: 'guest', email_verified: true },
    };
    authMockState.session = { access_token: 'rohan-verified-jwt' };
    rerender(
      <MemoryRouter>
        <ContactSection
          overview={SAMPLE_OVERVIEW}
          rooms={SAMPLE_ROOMS}
          preselectedRoomId="deluxe-room"
          onOpenAuth={onOpenAuth}
        />
      </MemoryRouter>
    );

    expect(await screen.findByText(/your saved inquiry details have been restored/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Check-In Date/i)).toHaveValue('2028-04-10');
    expect(screen.getByLabelText(/Special Inquiries/i)).toHaveValue('Need early breakfast');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Guest explicitly confirms submission
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Inquiry Successfully Logged/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][1]?.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer rohan-verified-jwt' })
    );
    expect(loadPendingInquiryDraft()).toBeNull();

    // Submit Another Inquiry resets inquiry-specific fields cleanly
    fireEvent.click(screen.getByRole('button', { name: /Submit Another Inquiry/i }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Check-In Date/i)).toHaveValue('');
      expect(screen.getByLabelText(/Special Inquiries/i)).toHaveValue('');
      expect(screen.getByLabelText(/Number of Guests/i)).toHaveValue(2);
    });
  });

  it('prevents duplicate inquiry submissions while request is in flight', async () => {
    setVerifiedGuestAuth();
    let resolveFetch!: (value: Response) => void;
    const pendingFetch = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockReturnValueOnce(pendingFetch);

    render(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Neha Verma' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'neha@example.org' } });

    const submitBtn = screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    resolveFetch(
      new Response(
        JSON.stringify({
          referenceId: 'GRD-999000',
          statusLabel: 'Pending Confirmation',
          receivedAt: '2026-12-12T10:20:00Z',
          message: 'Logged under GRD-999000.',
        }),
        { status: 201 }
      )
    );
    expect(await screen.findByText('GRD-999000')).toBeInTheDocument();
  });

  it('displays clear error alerts for HTTP 429 rate limit and 503 backend failures and allows Private Event up to 200 guests', async () => {
    setVerifiedGuestAuth();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 503 }));

    render(
      <MemoryRouter>
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Kiran Roy' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'kiran@example.org' } });
    fireEvent.change(screen.getByLabelText(/Inquiry Type/i), { target: { value: 'Private Event' } });
    fireEvent.change(screen.getByLabelText(/Number of Guests/i), { target: { value: '201' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Grand Banquet Hall accommodates up to 200 guests/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Number of Guests/i), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/Too many inquiry requests received/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));
    expect(await screen.findByText(/temporarily unreachable/i)).toBeInTheDocument();
  });
});

describe('Step 4 Website Components: Pricing, Hero, Navbar, Policies & Footer', () => {
  it('displays Rate on Inquiry instead of ₹0 when publishedRateInr is null', () => {
    render(
      <RoomsSection
        rooms={SAMPLE_ROOMS}
        onInquireRoom={vi.fn()}
        onOpenAi={vi.fn()}
      />
    );

    expect(screen.queryByText(/₹0/)).not.toBeInTheDocument();
    expect(screen.getByText('Rate on Inquiry')).toBeInTheDocument();

    // Open room details modal for Luxury Suite (null publishedRateInr)
    const detailBtns = screen.getAllByRole('button', { name: /View Details/i });
    fireEvent.click(detailBtns[1]);
    expect(screen.queryByText(/₹0/)).not.toBeInTheDocument();
    expect(screen.getAllByText('Rate on Inquiry').length).toBeGreaterThanOrEqual(2);
  });

  it('renders HeroSection without conflicting min-height classes, accessible Navbar admin link, and Grandora AI promotion', () => {
    authMockState.user = { id: 'admin-1', email: 'admin@grandora.test', app_metadata: { role: 'admin' } };
    authMockState.isAdmin = true;
    const onOpenAi = vi.fn();

    const { container } = render(
      <MemoryRouter>
        <Navbar activeSection="home" onOpenAi={onOpenAi} onBookNow={vi.fn()} onOpenAuth={vi.fn()} />
        <HeroSection onExploreRooms={vi.fn()} onOpenAi={onOpenAi} />
        <PoliciesAndLocationSection onOpenAi={onOpenAi} />
        <Footer overview={SAMPLE_OVERVIEW} onOpenAi={onOpenAi} />
      </MemoryRouter>
    );

    const hero = container.querySelector('#home');
    expect(hero?.className).not.toContain('min-h-[86vh] min-h-[620px]');
    expect(screen.getByRole('link', { name: /Admin Console/i })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('heading', { name: /How Can We Assist You\?/i })).toBeInTheDocument();
    expect(screen.getByText(/Available in English, Hindi & Odia/i)).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.queryByText(/Key Transit & Nearby Landmarks/i)).not.toBeInTheDocument();
  });

  it('triggers Grandora AI drawer from CTA and topic chips, preserves legal links, and supports Gallery lightbox and Contact counter', () => {
    const onOpenAi = vi.fn();
    render(
      <MemoryRouter>
        <PoliciesAndLocationSection onOpenAi={onOpenAi} />
        <GallerySection
          items={[
            {
              id: 'g1',
              category: 'Architecture',
              title: 'Atrium Lobby',
              caption: 'Sunlit lobby interior',
              imageUrl: '/src/assets/images/about_grandora_lobby_1795429826317.jpg',
              imageAlt: 'Lobby',
            },
            {
              id: 'g2',
              category: 'Suites',
              title: 'Executive Suite',
              caption: 'Spacious suite layout',
              imageUrl: '/src/assets/images/room_executive_suite_1795429827958.jpg',
              imageAlt: 'Suite',
            },
          ]}
        />
        <ContactSection overview={SAMPLE_OVERVIEW} rooms={SAMPLE_ROOMS} preselectedRoomId="deluxe-room" />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Chat with Grandora AI/i }));
    expect(onOpenAi).toHaveBeenCalledWith();

    for (const label of [
      'Room Information',
      'Hotel Policies',
      'Transportation',
      'Dining & Facilities',
      'Guest Services',
    ]) {
      fireEvent.click(screen.getByRole('button', { name: label }));
    }
    expect(onOpenAi).toHaveBeenCalledTimes(6);
    expect(onOpenAi).toHaveBeenLastCalledWith(expect.stringMatching(/front desk|services/i));

    expect(screen.getByRole('link', { name: /Booking & Cancellation Policy/i })).toHaveAttribute(
      'href',
      '/inquiry-policy'
    );
    expect(screen.getByRole('link', { name: /Terms & Guest Rules/i })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: /Privacy Policy/i })).toHaveAttribute('href', '/privacy-policy');

    fireEvent.click(screen.getByRole('button', { name: /Atrium Lobby/i }));
    expect(screen.getByRole('dialog', { name: 'Atrium Lobby' })).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(screen.getByText('0/1000')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Special Inquiries or Requests/i), {
      target: { value: 'Early check-in' },
    });
    expect(screen.getByText('14/1000')).toBeInTheDocument();
  });
});
