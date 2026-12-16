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

function makeAdminSession(id = 'admin-6d-uuid', email = 'admin6d@grandora.test'): Session {
  const user: User = {
    id,
    app_metadata: { role: 'admin', email_verified: true },
    user_metadata: { full_name: 'Audit & Security Lead' },
    aud: 'authenticated',
    email,
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-12-12T12:00:00Z',
  } as User;

  return {
    access_token: 'mock-admin-6d-jwt',
    refresh_token: 'mock-admin-6d-refresh',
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

const SAMPLE_AUDIT_ITEMS = [
  {
    id: 42,
    eventType: 'KB_REINDEXED',
    outcome: 'success',
    actorId: 'admin-6d-uuid',
    actorRole: 'admin',
    targetType: 'vector_store',
    targetId: 'grandora_index',
    details: { documents: 1, chunks: 45, secret_token: '[REDACTED]' },
    createdAt: '2026-12-12T11:30:00Z',
  },
  {
    id: 41,
    eventType: 'INQUIRY_UPDATED',
    outcome: 'success',
    actorId: 'admin-6d-uuid',
    actorRole: 'admin',
    targetType: 'inquiry',
    targetId: 'GRD-700010',
    details: { status: 'Confirmed' },
    createdAt: '2026-12-11T09:15:00Z',
  },
];

const SAMPLE_KNOWLEDGE = {
  documents_directory: 'knowledge_base/documents',
  documents_found: 1,
  file_names: ['Grandora_Guide.pdf'],
  indexed_chunks_count: 45,
  chunk_size: 500,
  chunk_overlap: 100,
  vector_store_active: true,
  knowledge_readiness: 'ready',
  indexed_documents_count: 1,
  supported_formats: ['.md', '.pdf', '.txt'],
  documents: [],
  vector_store: { active: true, status: 'ready', total_chunks: 45, dimension: 384, metadata_consistent: true },
  embedding: {
    configured_provider: 'local',
    active_model_class: 'FastLocalEmbedding',
    active_model: 'TF-IDF Subword Vectorizer (dim=384)',
    dimension: 384,
    fallback_active: true,
  },
  llm: {
    configured_provider: 'gemini',
    configured_model: 'gemini-flash-latest',
    active_provider: 'gemini',
    active_model: 'Google Gemini (gemini-flash-latest)',
    key_configured: true,
    connectivity_checked: false,
    status_note: 'Configuration verified; external LLM connectivity is not probed during diagnostics.',
  },
  retrieval: {
    top_k: 4,
    similarity_threshold: 0.25,
    chunk_size: 500,
    chunk_overlap: 100,
    ranking_strategy: 'hybrid_cosine_and_keyword_overlap',
  },
  indexing: {
    in_progress: false,
    status: 'ready',
    last_indexed_at: '2026-12-12T10:00:00Z',
    last_error: null,
  },
};

describe('Step 6D Admin Audit Logs, CSV Export & System Health Monitoring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-csv');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Audit Logs, filters, read-only detail modal, and executes authenticated sanitized CSV export', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify({ total: 1, pending: 1, confirmed: 0, contacted: 0, archived: 0 }), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '0' } });
      }
      if (url.startsWith('/api/audit/logs/export')) {
        return new Response('id,eventType\n42,KB_REINDEXED\n', {
          status: 200,
          headers: { 'Content-Type': 'text/csv' },
        });
      }
      if (url.startsWith('/api/audit/logs?')) {
        const items = url.includes('actionType=KB_REINDEXED') ? [SAMPLE_AUDIT_ITEMS[0]] : SAMPLE_AUDIT_ITEMS;
        return new Response(
          JSON.stringify({
            items,
            total: items.length,
            limit: 20,
            offset: 0,
            actionTypes: ['INQUIRY_UPDATED', 'KB_REINDEXED'],
          }),
          { status: 200 }
        );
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

    fireEvent.click(await screen.findByRole('tab', { name: /Audit Logs/i }));
    expect(await screen.findByTestId('admin-audit-section')).toBeInTheDocument();
    expect(await screen.findByText('#42')).toBeInTheDocument();
    expect(screen.getByText('GRD-700010')).toBeInTheDocument();

    // Open read-only detail modal (no edit or delete buttons allowed)
    fireEvent.click(screen.getByRole('button', { name: /Inspect audit event 42/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/\[REDACTED\]/i)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Delete/i })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Edit/i })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Close audit detail/i }));

    // Filter by actionType & trigger sanitized CSV export
    fireEvent.change(screen.getByLabelText(/Action Type/i), { target: { value: 'KB_REINDEXED' } });
    await waitFor(() => {
      expect(screen.queryByText('GRD-700010')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Export Filtered CSV/i }));
    expect(await screen.findByText(/formula-injection protected CSV/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/audit/logs/export?actionType=KB_REINDEXED'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer mock-admin-6d-jwt' }),
      })
    );
  });

  it('renders System Health diagnostics and handles degraded 503 readiness & 401 session expiry cleanly', async () => {
    let degradedMode = false;
    let forceExpired = false;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify({ total: 1, pending: 1, confirmed: 0, contacted: 0, archived: 0 }), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '0' } });
      }
      if (url === '/api/health') {
        if (degradedMode) {
          return new Response(JSON.stringify({ ok: false, fastapi_backend: { status: 'offline' } }), { status: 503 });
        }
        return new Response(JSON.stringify({ ok: true, fastapi_backend: { status: 'online', version: '1.0.0' } }), {
          status: 200,
        });
      }
      if (url === '/api/ready') {
        if (degradedMode) {
          return new Response(
            JSON.stringify({ detail: { ready: false, database_connected: false, vector_store_loaded: false } }),
            { status: 503 }
          );
        }
        return new Response(
          JSON.stringify({ ready: true, database_connected: true, schema_version: 6, vector_store_loaded: true, indexed_chunks: 45 }),
          { status: 200 }
        );
      }
      if (url === '/api/health/knowledge') {
        if (forceExpired) {
          return new Response(JSON.stringify({ detail: 'Token expired' }), { status: 401 });
        }
        return new Response(JSON.stringify(SAMPLE_KNOWLEDGE), { status: 200 });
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

    fireEvent.click(await screen.findByRole('tab', { name: /System Health/i }, { timeout: 6000 }));
    expect(await screen.findByTestId('admin-health-section')).toBeInTheDocument();
    expect(await screen.findByTestId('health-backend-status')).toHaveTextContent('Available');
    expect(screen.getByTestId('health-db-status')).toHaveTextContent('Connected');
    expect(screen.getByText(/v1\.0\.0/i)).toBeInTheDocument();
    expect(screen.getByText(/SQLite schema: v6/i)).toBeInTheDocument();
    expect(screen.getByText(/external provider API connectivity and synthetic uptime metrics are not probed/i)).toBeInTheDocument();

    // Refresh under degraded backend/db state -> cleanly displays Unavailable without crashing
    degradedMode = true;
    fireEvent.click(screen.getByRole('button', { name: /Refresh Health/i }));
    await waitFor(() => {
      expect(screen.getByTestId('health-backend-status')).toHaveTextContent('Unavailable');
      expect(screen.getByTestId('health-db-status')).toHaveTextContent('Unavailable');
    });

    // 401 expiration redirects safely to /admin/login
    forceExpired = true;
    fireEvent.click(screen.getByRole('button', { name: /Refresh Health/i }));
    await waitFor(() => {
      expect(screen.getByTestId('loc')).toHaveTextContent('/admin/login?redirect=%2Fadmin&reason=session_expired');
    });
  }, 10000);
});
