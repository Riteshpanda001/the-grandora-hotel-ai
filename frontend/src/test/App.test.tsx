import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { HotelOverview, RoomCategory } from '../types/hotel.ts';

const appMockAuth = {
  user: null as null | {
    id: string;
    email?: string;
    email_confirmed_at?: string | null;
    user_metadata?: { full_name?: string; phone?: string };
    app_metadata?: { role?: string; email_verified?: boolean };
  },
  session: null as null | { access_token: string },
};

// Mock AuthContext safely in unit tests (never calling real Supabase endpoints)
vi.mock('../context/AuthContext.tsx', () => ({
  useAuth: () => ({
    user: appMockAuth.user,
    session: appMockAuth.session,
    loading: false,
    isAdmin: false,
    isRecoveryMode: false,
    clearRecoveryMode: vi.fn(),
    expireSession: vi.fn(),
    signUp: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    resetPassword: vi.fn(),
    updatePassword: vi.fn(),
    updateProfile: vi.fn(),
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { Navbar } from '../components/layout/Navbar.tsx';
import { ContactSection } from '../components/hotel/ContactSection.tsx';
import { AiAssistantDrawer } from '../components/assistant/AiAssistantDrawer.tsx';
import { NotFoundPage, PrivacyPolicyPage, InquiryPolicyPage } from '../components/hotel/LegalPages.tsx';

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
    maxOccupancy: 'Up to 3 Guests',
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
];

describe('Navbar navigation and responsive menu', () => {
  it('renders hotel brand, links, and toggles mobile drawer safely', () => {
    const onOpenAi = vi.fn();
    const onBookNow = vi.fn();
    const onOpenAuth = vi.fn();

    render(
      <MemoryRouter>
        <Navbar
          activeSection="home"
          onOpenAi={onOpenAi}
          onBookNow={onBookNow}
          onOpenAuth={onOpenAuth}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('The Grandora Hotel')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ask AI|Open AI Hotel Assistant/i })).not.toBeInTheDocument();
    const menuBtn = screen.getByLabelText('Open navigation menu');
    fireEvent.click(menuBtn);
    expect(screen.getByLabelText('Mobile navigation')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByLabelText('Mobile navigation')).not.toBeInTheDocument();
  });
});

describe('ContactSection inquiry form & validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    appMockAuth.user = null;
    appMockAuth.session = null;
  });

  it('validates past check-in dates and over-occupancy before API call', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    render(
      <MemoryRouter>
        <ContactSection
          overview={SAMPLE_OVERVIEW}
          rooms={SAMPLE_ROOMS}
          preselectedRoomId="deluxe-room"
        />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter your name'), { target: { value: 'Aarav Patel' } });
    fireEvent.change(screen.getByPlaceholderText('Enter your Gmail'), { target: { value: 'aarav@example.org' } });
    fireEvent.change(screen.getByLabelText('Check-In Date'), { target: { value: '2020-01-01' } });
    fireEvent.submit(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }).closest('form')!);

    expect(await screen.findByText(/Check-in date cannot be in the past/i)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();

    // Fix date to future, exceed maxGuests (Deluxe max is 3)
    fireEvent.change(screen.getByLabelText('Check-In Date'), { target: { value: '2028-01-10' } });
    fireEvent.change(screen.getByLabelText('Check-Out Date'), { target: { value: '2028-01-12' } });
    fireEvent.change(screen.getByLabelText('Number of Guests'), { target: { value: '5' } });
    fireEvent.submit(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }).closest('form')!);

    expect(await screen.findByText(/Maximum occupancy for Deluxe Room is 3 guests/i)).toBeInTheDocument();
  });

  it('submits valid inquiry for verified guests and displays reference ID confirmation', async () => {
    appMockAuth.user = {
      id: 'app-test-guest-1',
      email: 'aarav@example.org',
      email_confirmed_at: '2026-12-01T09:00:00Z',
      user_metadata: { full_name: 'Aarav Patel' },
      app_metadata: { role: 'guest', email_verified: true },
    };
    appMockAuth.session = { access_token: 'verified-app-test-jwt' };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          referenceId: 'GRD-987654',
          statusLabel: 'Pending Confirmation',
          receivedAt: '2026-12-07T09:00:00Z',
          message: 'Thank you, Aarav Patel. Your inquiry has been logged under GRD-987654.',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );

    render(
      <MemoryRouter>
        <ContactSection
          overview={SAMPLE_OVERVIEW}
          rooms={SAMPLE_ROOMS}
          preselectedRoomId="deluxe-room"
        />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByPlaceholderText('Enter your name'), { target: { value: 'Aarav Patel' } });
    fireEvent.change(screen.getByPlaceholderText('Enter your Gmail'), { target: { value: 'aarav@example.org' } });
    fireEvent.change(screen.getByLabelText('Check-In Date'), { target: { value: '2028-01-10' } });
    fireEvent.change(screen.getByLabelText('Check-Out Date'), { target: { value: '2028-01-12' } });
    fireEvent.click(screen.getByRole('button', { name: /Submit Inquiry to Front Desk/i }));

    expect(await screen.findByText(/Inquiry Successfully Logged/i)).toBeInTheDocument();
    expect(screen.getByText('GRD-987654')).toBeInTheDocument();
  });
});

describe('AiAssistantDrawer streaming, feedback, and error recovery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    appMockAuth.user = null;
    appMockAuth.session = null;
  });

  it('streams SSE tokens progressively and submits thumbs-up feedback', async () => {
    const encoder = new TextEncoder();
    const sseChunks = [
      'data: {"type":"meta","session_id":"grandora_test_1"}\n\n',
      'data: {"type":"sources","sources":[{"chunk_id":"c1","document_name":"KB.pdf","page_number":6}]}\n\n',
      'data: {"type":"token","text":"Standard check-in is **2:00 PM** "}\n\n',
      'data: {"type":"token","text":"and check-out is **11:00 AM**."}\n\n',
      'data: [DONE]\n\n',
    ];

    const stream = new ReadableStream({
      start(controller) {
        for (const chunk of sseChunks) {
          controller.enqueue(encoder.encode(chunk));
        }
        controller.close();
      },
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'fb_1', status: 'recorded' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    render(
      <MemoryRouter>
        <AiAssistantDrawer
          isOpen={true}
          onClose={vi.fn()}
          queuedPrompt={null}
          onConsumeQueuedPrompt={vi.fn()}
        />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Ask about rooms, rates, dining, or policies/i);
    fireEvent.change(input, { target: { value: 'What time is check-in?' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    expect(await screen.findByText(/2:00 PM/i)).toBeInTheDocument();
    expect(screen.getByText(/KB\.pdf \(p\.6\)/i)).toBeInTheDocument();

    // Submit thumbs-up feedback
    const thumbUp = screen.getByLabelText('Helpful response');
    fireEvent.click(thumbUp);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/feedback',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('displays helpful error notice with retry button when backend fails', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Stream offline' }), { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Concierge backend unavailable' }), { status: 503 }));

    render(
      <MemoryRouter>
        <AiAssistantDrawer
          isOpen={true}
          onClose={vi.fn()}
          queuedPrompt={null}
          onConsumeQueuedPrompt={vi.fn()}
        />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Ask about rooms, rates, dining, or policies/i);
    fireEvent.change(input, { target: { value: 'Pool hours?' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    expect(await screen.findByText(/Concierge backend unavailable/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Request/i })).toBeInTheDocument();
  });
});

describe('Legal pages and 404 NotFoundPage', () => {
  it('renders Draft notices and 404 navigation links cleanly', () => {
    render(
      <MemoryRouter>
        <PrivacyPolicyPage />
        <InquiryPolicyPage />
        <NotFoundPage />
      </MemoryRouter>
    );

    expect(screen.getAllByText(/DRAFT – Requires Hotel Management Approval/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Inquiries Are Not Confirmed Bookings/i)).toBeInTheDocument();
    expect(screen.getByText(/Page Not Found/i)).toBeInTheDocument();
  });
});
