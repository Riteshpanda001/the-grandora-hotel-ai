import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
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
import { AdminDashboard } from '../components/admin/AdminDashboard.tsx';

function makeAdminSession(): Session {
  const user: User = {
    id: 'admin-step4b-uuid',
    app_metadata: { role: 'admin', email_verified: true },
    user_metadata: { full_name: 'Ritesh Panda (GM)' },
    aud: 'authenticated',
    email: 'admin@grandora.test',
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-12-17T08:00:00Z',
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

function makeInquiry(referenceId: string, guestName: string, status = 'Pending Confirmation') {
  return {
    referenceId,
    receivedAt: '2026-12-17T09:00:00Z',
    fullName: guestName,
    email: `${referenceId.toLowerCase()}@example.org`,
    phone: '+91 98765 00001',
    checkInDate: '2027-06-10',
    checkOutDate: '2027-06-12',
    guests: 2,
    roomId: 'deluxe-room',
    inquiryType: 'Reservation Inquiry',
    message: 'Mock test note',
    status,
    adminNotes: '',
    assignedStaff: '',
  };
}

describe('Step 4B AdminDashboard Sidebar & Safe Inquiry Status Confirmations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({
      data: { session: makeAdminSession() },
      error: null,
    });
    mockSupabaseAuth.refreshSession.mockResolvedValue({
      data: { session: makeAdminSession() },
      error: null,
    });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders collapsible responsive sidebar, mobile drawer toggle, profile, and sign-out', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({ total: 2, pending: 2, contacted: 0, confirmed: 0, archived: 0 }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([
          makeInquiry('GRD-800001', 'Guest Alpha'),
          makeInquiry('GRD-800002', 'Guest Beta'),
        ]),
        { status: 200, headers: { 'X-Total-Count': '2' } }
      );
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    const sidebar = await screen.findByLabelText('Administrator console sidebar');
    expect(sidebar).toBeInTheDocument();
    expect(within(sidebar).getByText('Ritesh Panda (GM)')).toBeInTheDocument();
    expect(within(sidebar).getByRole('button', { name: /Sign Out/i })).toBeInTheDocument();

    for (const label of [
      'Inquiries',
      'AI Feedback',
      'Analytics',
      'Knowledge Base',
      'Audit Logs',
      'System Health',
    ]) {
      expect(within(sidebar).getByRole('tab', { name: new RegExp(label, 'i') })).toBeInTheDocument();
    }

    // Desktop collapse/expand toggle
    const collapseBtn = within(sidebar).getByRole('button', { name: /Collapse sidebar/i });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(collapseBtn);
    const expandBtn = within(sidebar).getByRole('button', { name: /Expand sidebar/i });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    // Mobile drawer toggle & Escape restoration
    const mobileMenuBtn = screen.getByRole('button', { name: /Open admin navigation/i });
    fireEvent.click(mobileMenuBtn);
    expect(mobileMenuBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(mobileMenuBtn).toHaveAttribute('aria-expanded', 'false');
    });
  });

  it('requires confirmation dialog for status changes, prevents target switch/duplicates, shows warning, and restores focus', async () => {
    let records = [
      makeInquiry('GRD-800001', 'Guest Alpha', 'Pending Confirmation'),
      makeInquiry('GRD-800002', 'Guest Beta', 'Pending Confirmation'),
    ];
    let patchResolve: ((res: Response) => void) | null = null;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({ total: 2, pending: 2, contacted: 0, confirmed: 0, archived: 0 }),
          { status: 200 }
        );
      }
      if (url === '/api/inquiries/GRD-800001' && init?.method === 'PATCH') {
        const body = JSON.parse(String(init.body));
        records = records.map((r) =>
          r.referenceId === 'GRD-800001' ? { ...r, status: body.status } : r
        );
        return new Promise<Response>((resolve) => {
          patchResolve = resolve;
        });
      }
      return new Response(JSON.stringify(records), {
        status: 200,
        headers: { 'X-Total-Count': String(records.length) },
      });
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </MemoryRouter>
    );

    const table = await screen.findByRole('table');
    expect(await within(table).findByText('GRD-800001')).toBeInTheDocument();
    const row1 = within(table).getByText('GRD-800001').closest('tr')!;
    const row2 = within(table).getByText('GRD-800002').closest('tr')!;

    // 1. Trigger Contacted on Guest Alpha -> opens confirmation dialog with full warning & metadata
    const row1ContactedBtn = within(row1).getByRole('button', { name: 'Contacted' });
    fireEvent.click(row1ContactedBtn);

    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText('GRD-800001')).toBeInTheDocument();
    expect(within(dialog).getByText('Guest Alpha')).toBeInTheDocument();
    expect(within(dialog).getByText('Pending Confirmation')).toBeInTheDocument();
    expect(within(dialog).getByText('Contacted')).toBeInTheDocument();
    expect(within(dialog).getByText(/Email Notification Warning/i)).toBeInTheDocument();

    // 2. While confirmation is open, status buttons on other rows are disabled and cannot switch target
    const row2ConfirmBtn = within(row2).getByRole('button', { name: 'Confirm' });
    expect(row2ConfirmBtn).toBeDisabled();

    // 3. Cancel must NOT dispatch PATCH and must restore focus to triggering button
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalledWith(
      '/api/inquiries/GRD-800001',
      expect.objectContaining({ method: 'PATCH' })
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(row1ContactedBtn);
    });

    // 4. Confirming sends exactly ONE PATCH even on duplicate clicks and disables buttons while processing
    fireEvent.click(row1ContactedBtn);
    const confirmBtn = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: /Confirm Update/i,
    });
    const cancelBtn = within(screen.getByRole('alertdialog')).getByRole('button', {
      name: 'Cancel',
    });

    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(confirmBtn).toBeDisabled();
    expect(cancelBtn).toBeDisabled();

    const patchCalls = fetchSpy.mock.calls.filter(
      ([u, opts]) => String(u) === '/api/inquiries/GRD-800001' && (opts as RequestInit)?.method === 'PATCH'
    );
    expect(patchCalls).toHaveLength(1);

    // Resolve delayed PATCH and verify success message identifies GRD-800001 and hides redundant Contacted button
    patchResolve!(new Response(JSON.stringify(records[0]), { status: 200 }));
    expect(await screen.findByText(/Inquiry GRD-800001 updated to "Contacted"\./i)).toBeInTheDocument();
    expect(within(row1).queryByRole('button', { name: 'Contacted' })).not.toBeInTheDocument();
    expect(within(row2).getByRole('button', { name: 'Contacted' })).toBeInTheDocument();
  });
});
