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

function makeAdminSession(): Session {
  const user: User = {
    id: 'admin-step6c-uuid',
    app_metadata: { role: 'admin', email_verified: true },
    user_metadata: { full_name: 'Knowledge Director' },
    aud: 'authenticated',
    email: 'kb-admin@grandora.test',
    created_at: '2026-01-01T00:00:00Z',
    last_sign_in_at: '2026-12-12T11:00:00Z',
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

const BASE_DIAGNOSTICS = {
  documents_directory: 'knowledge_base/documents',
  documents_found: 1,
  file_names: ['Grandora_Official_Guide.pdf'],
  indexed_chunks_count: 45,
  chunk_size: 500,
  chunk_overlap: 100,
  vector_store_active: true,
  knowledge_readiness: 'ready',
  indexed_documents_count: 1,
  supported_formats: ['.md', '.pdf', '.txt'],
  documents: [
    {
      filename: 'Grandora_Official_Guide.pdf',
      title: 'The Grandora Hotel Official Guide',
      file_type: 'pdf',
      total_pages: 12,
      indexed_chunks: 45,
      indexed: true,
      size_bytes: 184320,
    },
  ],
  vector_store: {
    active: true,
    status: 'ready',
    total_chunks: 45,
    dimension: 384,
    metadata_consistent: true,
  },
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
    last_indexed_at: '2026-12-12T10:30:00Z',
    last_error: null,
  },
};

describe('Step 6C Admin Knowledge Base & RAG Diagnostics UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: makeAdminSession() }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders Knowledge Base readiness, sanitized docs, RAG config, rebuild confirmation & retrieval test', async () => {
    let reindexCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify({ total: 1, pending: 1, confirmed: 0, contacted: 0, archived: 0 }), {
          status: 200,
        });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '0' } });
      }
      if (url === '/api/health/knowledge' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify(BASE_DIAGNOSTICS), { status: 200 });
      }
      if (url === '/api/health/knowledge/reindex' && init?.method === 'POST') {
        reindexCalls += 1;
        return new Response(
          JSON.stringify({
            ingest: {
              status: 'success',
              documents_processed: 12,
              total_chunks_created: 48,
              elapsed_seconds: 0.42,
              details: [],
            },
            diagnostics: {
              ...BASE_DIAGNOSTICS,
              indexed_chunks_count: 48,
            },
          }),
          { status: 200 }
        );
      }
      if (url === '/api/health/knowledge/test-retrieval' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            query: 'Check-in timing and deluxe room amenities',
            top_k: 4,
            similarity_threshold: 0.25,
            vector_store_active: true,
            results_count: 1,
            results: [
              {
                chunk_id: 'chunk_deluxe_01',
                document_name: 'Grandora_Official_Guide.pdf',
                page_number: 4,
                score: 0.8721,
                excerpt: 'Check-in starts at 2:00 PM and check-out is 11:00 AM.',
              },
            ],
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

    fireEvent.click(await screen.findByRole('tab', { name: /Knowledge Base/i }));

    expect(await screen.findByTestId('admin-knowledge-section')).toBeInTheDocument();
    expect(await screen.findByTestId('kb-readiness-badge')).toHaveTextContent('Ready');
    expect(screen.getByTestId('kb-doc-counts')).toHaveTextContent('1 / 1');
    expect(screen.getByTestId('kb-chunk-count')).toHaveTextContent('45');
    expect(screen.getByText('Grandora_Official_Guide.pdf')).toBeInTheDocument();
    expect(screen.getByText(/external LLM connectivity is not probed during diagnostics/i)).toBeInTheDocument();

    // Open rebuild confirmation modal & prevent network call before confirmation
    fireEvent.click(screen.getByRole('button', { name: /Rebuild Knowledge Base/i }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(reindexCalls).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /Confirm Rebuild/i }));
    expect(await screen.findByText(/Knowledge base rebuilt cleanly: 12 document page\(s\) indexed into 48 chunks/i)).toBeInTheDocument();
    expect(reindexCalls).toBe(1);
    expect(screen.getByTestId('kb-chunk-count')).toHaveTextContent('48');

    // Run retrieval diagnostic test query
    fireEvent.change(screen.getByLabelText(/Hotel Diagnostic Query/i), {
      target: { value: 'Check-in timing and deluxe room amenities' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Run Retrieval Test/i }));

    const retrievalBox = await screen.findByTestId('rag-retrieval-results');
    expect(retrievalBox).toHaveTextContent('Grandora_Official_Guide.pdf');
    expect(retrievalBox).toHaveTextContent('Score: 0.8721');
    expect(retrievalBox).toHaveTextContent('Check-in starts at 2:00 PM');
  });

  it('handles HTTP 409 rebuild conflict, retryable errors, and 401 session expiration cleanly', async () => {
    let diagStatus = 500;
    let reindexStatus = 409;

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('/api/inquiries/stats')) {
        return new Response(JSON.stringify({ total: 0, pending: 0, confirmed: 0, contacted: 0, archived: 0 }), { status: 200 });
      }
      if (url.startsWith('/api/inquiries?')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'X-Total-Count': '0' } });
      }
      if (url === '/api/health/knowledge' && (!init?.method || init.method === 'GET')) {
        if (diagStatus !== 200) {
          return new Response(JSON.stringify({ detail: 'Diagnostics unavailable' }), { status: diagStatus });
        }
        return new Response(JSON.stringify(BASE_DIAGNOSTICS), { status: 200 });
      }
      if (url === '/api/health/knowledge/reindex') {
        if (reindexStatus === 401) {
          return new Response(JSON.stringify({ detail: 'Expired token' }), { status: 401 });
        }
        return new Response(JSON.stringify({ detail: 'Knowledge base reindexing is already in progress.' }), {
          status: reindexStatus,
        });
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

    fireEvent.click(await screen.findByRole('tab', { name: /Knowledge Base/i }, { timeout: 6000 }));
    expect(await screen.findByText(/Diagnostics unavailable/i)).toBeInTheDocument();

    // Retry recovers diagnostics
    diagStatus = 200;
    fireEvent.click(screen.getByRole('button', { name: /Retry/i }));
    expect(await screen.findByTestId('kb-readiness-badge')).toHaveTextContent('Ready');

    // Concurrent rebuild conflict (409) renders clear alert
    fireEvent.click(screen.getByRole('button', { name: /Rebuild Knowledge Base/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rebuild/i }));
    expect(await screen.findByText(/already in progress/i)).toBeInTheDocument();

    // Expired token (401) redirects to /admin/login
    reindexStatus = 401;
    fireEvent.click(screen.getByRole('button', { name: /Rebuild Knowledge Base/i }));
    fireEvent.click(screen.getByRole('button', { name: /Confirm Rebuild/i }));
    await waitFor(() => {
      expect(screen.getByTestId('loc')).toHaveTextContent('/admin/login?redirect=%2Fadmin&reason=session_expired');
    });
  }, 10000);
});
