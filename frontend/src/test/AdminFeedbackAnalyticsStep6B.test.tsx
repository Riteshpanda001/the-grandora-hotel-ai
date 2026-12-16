import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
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
import App from '../App.tsx';
import { AdminDashboard } from '../components/admin/AdminDashboard.tsx';

function makeAdminSession(): Session {
  const user: User = {
    id: 'admin-step6b-uuid',
    app_metadata: { role: 'admin', email_verified: true },
    user_metadata: { full_name: 'Grandora Director' },
    aud: 'authenticated',
    email: 'director@grandora.test',
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-12-12T10:00:00Z',
  } as User;

  return {
    access_token: 'mock-admin-jwt',
    refresh_token: 'mock-admin-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  } as Session;
}

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

const DEFAULT_STATS = { total: 12, pending: 4, confirmed: 3, contacted: 3, archived: 2 };

const SAMPLE_FEEDBACK_SUMMARY = {
  total: 12,
  averageRating: 4.17,
  positive: 9,
  neutral: 1,
  negative: 2,
  satisfactionPercentage: 75.0,
  ratingDistribution: [
    { rating: 5, count: 7, percentage: 58.3 },
    { rating: 4, count: 2, percentage: 16.7 },
    { rating: 3, count: 1, percentage: 8.3 },
    { rating: 2, count: 1, percentage: 8.3 },
    { rating: 1, count: 1, percentage: 8.3 },
  ],
  dailyTrends: [
    { date: '2026-12-10', total: 5, positive: 4, neutral: 0, negative: 1 },
    { date: '2026-12-11', total: 7, positive: 5, neutral: 1, negative: 1 },
  ],
};

const SAMPLE_FEEDBACK_ROWS = [
  {
    id: 'fb-101',
    rating: 5,
    sentiment: 'positive',
    comments: 'Very helpful response on check-in timings and dining options.',
    guestType: 'Authenticated Guest',
    hasAuthenticatedAccount: true,
    sessionReference: 'sess...1001',
    messageId: 'msg-...0001',
    submitted_at: '2026-12-11T09:15:00Z',
  },
  {
    id: 'fb-102',
    rating: 1,
    sentiment: 'negative',
    comments: 'Needed more detail on banquet hall deposit terms.',
    guestType: 'Anonymous Visitor',
    hasAuthenticatedAccount: false,
    sessionReference: 'sess...1002',
    messageId: null,
    submitted_at: '2026-12-10T18:20:00Z',
  },
];

const SAMPLE_INQUIRY_ANALYTICS = {
  totalInquiries: 12,
  dateRange: { dateFrom: null, dateTo: null },
  statusDistribution: [
    { key: 'pending', label: 'Pending', count: 4, percentage: 33.3 },
    { key: 'contacted', label: 'Contacted', count: 3, percentage: 25.0 },
    { key: 'confirmed', label: 'Confirmed Inquiry', count: 3, percentage: 25.0 },
    { key: 'archived', label: 'Archived', count: 2, percentage: 16.7 },
  ],
  roomDistribution: [
    { roomId: 'deluxe-room', label: 'Deluxe Room', count: 7, percentage: 58.3 },
    { roomId: 'grand-suite', label: 'Grand Suite', count: 5, percentage: 41.7 },
  ],
  inquiryTypeDistribution: [
    { inquiryType: 'Reservation Inquiry', count: 8, percentage: 66.7 },
    { inquiryType: 'Private Event', count: 4, percentage: 33.3 },
  ],
  dailyTrends: [
    { date: '2026-12-10', total: 5, pending: 2, contacted: 1, confirmed: 1, archived: 1 },
    { date: '2026-12-11', total: 7, pending: 2, contacted: 2, confirmed: 2, archived: 1 },
  ],
};

describe('Step 6B Admin AI Feedback Management & Analytics UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders AI Feedback KPIs, satisfaction calculation, rating/date filters, pagination, and sanitized detail modal', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify(DEFAULT_STATS), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'X-Total-Count': '0' },
        });
      }
      if (url.startsWith('/api/feedback/summary')) {
        return new Response(JSON.stringify(SAMPLE_FEEDBACK_SUMMARY), { status: 200 });
      }
      if (url.startsWith('/api/feedback?')) {
        if (url.includes('rating=negative')) {
          return new Response(JSON.stringify([SAMPLE_FEEDBACK_ROWS[1]]), {
            status: 200,
            headers: { 'X-Total-Count': '1' },
          });
        }
        return new Response(JSON.stringify(SAMPLE_FEEDBACK_ROWS), {
          status: 200,
          headers: { 'X-Total-Count': '12' },
        });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    const feedbackTab = await screen.findByRole('tab', { name: /AI Feedback/i });
    fireEvent.click(feedbackTab);

    expect(await screen.findByTestId('admin-feedback-section')).toBeInTheDocument();
    expect(await screen.findByTestId('feedback-kpi-total')).toHaveTextContent('12');
    expect(screen.getByTestId('feedback-kpi-positive')).toHaveTextContent('9');
    expect(screen.getByTestId('feedback-kpi-negative')).toHaveTextContent('2');
    expect(screen.getByTestId('feedback-kpi-satisfaction')).toHaveTextContent('75.0%');
    expect(screen.getByTestId('feedback-satisfaction-formula')).toHaveTextContent('9 / 12');

    // Open detail inspection modal and confirm sanitized privacy notice
    fireEvent.click(screen.getByRole('button', { name: /Inspect feedback fb-101/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/sess\.\.\.1001/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/private conversation transcripts are never displayed/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Close feedback details/i }));

    // Apply rating & date range filters
    fireEvent.change(screen.getByLabelText(/Rating \/ Sentiment/i), {
      target: { value: 'negative' },
    });
    fireEvent.change(screen.getByLabelText(/Submitted From/i), {
      target: { value: '2026-12-01' },
    });

    await waitFor(() => {
      const filteredCalls = fetchMock.mock.calls.filter((c) =>
        String(c[0]).includes('/api/feedback?') &&
        String(c[0]).includes('rating=negative') &&
        String(c[0]).includes('dateFrom=2026-12-01')
      );
      expect(filteredCalls.length).toBeGreaterThan(0);
    });

    // Negative filter hides positive row
    await waitFor(() => {
      expect(screen.queryByText(/Very helpful response on check-in timings/i)).not.toBeInTheDocument();
      expect(screen.getByText(/Needed more detail on banquet hall deposit terms/i)).toBeInTheDocument();
    });
  });

  it('renders global Analytics distributions, handles empty dataset safely, and validates date ranges', async () => {
    let emptyMode = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify(DEFAULT_STATS), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'X-Total-Count': '0' },
        });
      }
      if (url.startsWith('/api/inquiries/analytics')) {
        if (emptyMode) {
          return new Response(
            JSON.stringify({
              totalInquiries: 0,
              dateRange: { dateFrom: '2027-01-01', dateTo: '2027-01-02' },
              statusDistribution: [],
              roomDistribution: [],
              inquiryTypeDistribution: [],
              dailyTrends: [],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify(SAMPLE_INQUIRY_ANALYTICS), { status: 200 });
      }
      if (url.startsWith('/api/feedback/summary')) {
        if (emptyMode) {
          return new Response(
            JSON.stringify({
              total: 0,
              averageRating: 0,
              positive: 0,
              neutral: 0,
              negative: 0,
              satisfactionPercentage: 0.0,
              ratingDistribution: [],
              dailyTrends: [],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify(SAMPLE_FEEDBACK_SUMMARY), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    const analyticsTab = await screen.findByRole('tab', { name: /Analytics/i });
    fireEvent.click(analyticsTab);

    expect(await screen.findByTestId('admin-analytics-section')).toBeInTheDocument();
    expect(await screen.findByText(/Inquiry Trends Over Time/i)).toBeInTheDocument();
    expect(screen.getByText(/Inquiry Status Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/Room Category Inquiry Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/Inquiry Type Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Feedback Rating Distribution/i)).toBeInTheDocument();
    expect(screen.getByText(/AI Feedback Trends Over Time/i)).toBeInTheDocument();

    // Switch to empty dataset window and confirm graceful zero denominator messages
    emptyMode = true;
    fireEvent.change(screen.getByLabelText(/From Date/i), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText(/To Date/i), { target: { value: '2027-01-02' } });

    expect(
      await screen.findByText(/Satisfaction defaults safely to 0\.0%/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/No inquiry records exist in this date range/i)).toBeInTheDocument();

    // Inverted date range shows clear validation alert without throwing
    fireEvent.change(screen.getByLabelText(/From Date/i), { target: { value: '2027-05-10' } });
    expect(
      await screen.findByText(/Start date \("From"\) cannot be after end date/i)
    ).toBeInTheDocument();
  });

  it('handles 429 retry error states and 401 session expiration cleanly in AI Feedback tab', async () => {
    let returnExpired = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify(DEFAULT_STATS), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '0' } });
      }
      if (url.startsWith('/api/feedback')) {
        if (returnExpired) {
          return new Response(JSON.stringify({ detail: 'Token expired' }), { status: 401 });
        }
        return new Response(JSON.stringify({ detail: 'Rate limit exceeded' }), { status: 429 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <App />
          <LocationDisplay />
        </AuthProvider>
      </MemoryRouter>
    );

    const feedbackTab = await screen.findByRole('tab', { name: /AI Feedback/i }, { timeout: 6000 });
    fireEvent.click(feedbackTab);

    expect(await screen.findByText(/Feedback API rate limit exceeded/i)).toBeInTheDocument();

    returnExpired = true;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByTestId('loc')).toHaveTextContent('/admin/login?redirect=%2Fadmin&reason=session_expired');
    });
  }, 10000);
});
