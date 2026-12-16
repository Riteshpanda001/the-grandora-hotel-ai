import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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

function makeAdminSession(overrides: Partial<User> = {}): Session {
  const user: User = {
    id: 'admin-step6a-uuid',
    app_metadata: { role: 'admin', email_verified: true },
    user_metadata: { full_name: 'Hotel Duty Manager' },
    aud: 'authenticated',
    email: 'manager@grandora.test',
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-12-12T08:00:00Z',
    ...overrides,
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

function makeInquiry(idx: number, status = 'Pending Confirmation') {
  return {
    referenceId: `GRD-700${idx.toString().padStart(3, '0')}`,
    receivedAt: '2026-12-12T09:00:00Z',
    fullName: `Guest ${idx}`,
    email: `guest${idx}@example.org`,
    phone: `+91 98765 000${idx.toString().padStart(2, '0')}`,
    checkInDate: '2027-06-10',
    checkOutDate: '2027-06-12',
    guests: 2,
    roomId: 'deluxe-room',
    inquiryType: 'Reservation Inquiry',
    message: `Stay note ${idx}`,
    status,
    adminNotes: '',
    assignedStaff: '',
  };
}

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
}

describe('Step 6A AdminDashboard Server Pagination, Filtering, Archive/Restore & Security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses server-side pagination via X-Total-Count, renders 5 status cards, and resets page on filter change', async () => {
    const page1Items = Array.from({ length: 10 }, (_, i) => makeInquiry(i + 1));
    const page2Items = Array.from({ length: 5 }, (_, i) => makeInquiry(i + 11));

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({ total: 15, pending: 6, contacted: 3, confirmed: 4, archived: 2 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('limit=3')) {
        return new Response(JSON.stringify(page1Items.slice(0, 3)), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '15' },
        });
      }
      if (url.includes('offset=10')) {
        return new Response(JSON.stringify(page2Items), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '15' },
        });
      }
      if (url.includes('inquiryType=Private+Event') || url.includes('inquiryType=Private%20Event')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '0' },
        });
      }
      return new Response(JSON.stringify(page1Items), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Total-Count': '15' },
      });
    });

    const { container } = render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Inquiry Management Console/i)).toBeInTheDocument();
    expect(await screen.findByText(/Showing 1–10 of 15 matching inquiries/i)).toBeInTheDocument();

    // Verify real stats cards & zero misleading confirmed-booking label or permanent Delete button
    const statsSection = screen.getByRole('region', { name: /Inquiry management statistics/i });
    expect(statsSection.textContent).toContain('15');
    expect(statsSection.textContent).toContain('2');
    expect(screen.queryByText(/Acknowledged bookings/i)).not.toBeInTheDocument();
    expect(container.querySelector('[title="Delete inquiry"]')).toBeNull();

    // Advance to page 2 -> sends offset=10
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText(/Showing 11–15 of 15 matching inquiries/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('offset=10'),
      expect.anything()
    );

    // Changing Inquiry Type resets pagination to offset=0
    fireEvent.change(screen.getByLabelText(/Filter by inquiry type/i), {
      target: { value: 'Private Event' },
    });
    expect(await screen.findByText(/No inquiries found matching your filters/i)).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringMatching(/offset=0.*inquiryType=Private(\+|%20)Event/),
      expect.anything()
    );

    // Reset All Filters returns to unfiltered page 1
    fireEvent.click(screen.getByRole('button', { name: /Clear all filters/i }));
    expect(await screen.findByText(/Showing 1–10 of 15 matching inquiries/i)).toBeInTheDocument();
  }, 15000);

  it('requires confirmation dialog for Archive & Restore and dispatches single PATCH updates', async () => {
    let record = makeInquiry(1, 'Pending Confirmation');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({
            total: 1,
            pending: record.status === 'Pending Confirmation' ? 1 : 0,
            contacted: 0,
            confirmed: 0,
            archived: record.status === 'Archived' ? 1 : 0,
          }),
          { status: 200 }
        );
      }
      if (url === '/api/inquiries/GRD-700001' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        record = { ...record, status: body.status };
        return new Response(JSON.stringify(record), { status: 200 });
      }
      if (url === '/api/inquiries/GRD-700001') {
        return new Response(JSON.stringify(record), { status: 200 });
      }
      return new Response(JSON.stringify([record]), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Total-Count': '1' },
      });
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Showing 1–1 of 1 matching inquiries/i)).toBeInTheDocument();

    // Archive opens confirmation alertdialog cleanly before sending PATCH
    fireEvent.click(screen.getByRole('button', { name: /Archive inquiry GRD-700001/i }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/inquiries/GRD-700001', expect.objectContaining({ method: 'PATCH' }));

    fireEvent.click(screen.getByRole('button', { name: /Confirm Update/i }));
    expect(await screen.findByText(/updated to "Archived"/i)).toBeInTheDocument();

    // Archived inquiry now exposes Restore action
    const restoreBtn = await screen.findByRole('button', { name: /Restore/i });
    fireEvent.click(restoreBtn);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Confirm Update/i }));

    expect(await screen.findByText(/updated to "Pending Confirmation"/i)).toBeInTheDocument();
  });

  it('redirects on HTTP 401 session expiration and renders HTTP 403 error state cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Token expired' }), { status: 401 })
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <App />
          <LocationDisplay />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).toBe('/admin/login?redirect=%2Fadmin&reason=session_expired');
    });
    unmount();

    // Now test HTTP 403 guest privilege rejection alert
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Forbidden' }), { status: 403 })
    );
    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );
    expect(await screen.findByText(/Access Denied \(HTTP 403\)/i)).toBeInTheDocument();
  });

  it('displays gateway HTTP 502 error details and dashes instead of zero KPI counts when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'FastAPI inquiry service unavailable.' }), { status: 502 })
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/FastAPI inquiry service unavailable\./i)).toBeInTheDocument();
    const statsRegion = screen.getByRole('region', { name: /Inquiry management statistics/i });
    expect(statsRegion.textContent).not.toContain('0');
    expect(statsRegion.textContent).toContain('—');
  });
});
