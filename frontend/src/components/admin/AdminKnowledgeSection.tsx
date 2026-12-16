import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Database,
  RefreshCw,
  FileText,
  Cpu,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Sparkles,
  BookOpen,
} from 'lucide-react';

export interface KnowledgeDocumentMeta {
  filename: string;
  title: string;
  file_type: string;
  total_pages: number | null;
  indexed_chunks: number;
  indexed: boolean;
  size_bytes: number | null;
}

export interface KnowledgeDiagnosticsResponse {
  documents_directory: string;
  documents_found: number;
  file_names: string[];
  indexed_chunks_count: number;
  chunk_size: number;
  chunk_overlap: number;
  vector_store_active: boolean;
  knowledge_readiness: 'ready' | 'needs_indexing' | 'empty';
  indexed_documents_count: number;
  supported_formats: string[];
  documents: KnowledgeDocumentMeta[];
  vector_store: {
    active: boolean;
    status: string;
    total_chunks: number;
    dimension: number | null;
    metadata_consistent: boolean;
  };
  embedding: {
    configured_provider: string;
    active_model_class: string;
    active_model: string;
    dimension: number;
    fallback_active: boolean;
  };
  llm: {
    configured_provider: string;
    configured_model: string;
    active_provider: string;
    active_model: string;
    key_configured: boolean;
    connectivity_checked: boolean;
    status_note: string;
  };
  retrieval: {
    top_k: number;
    similarity_threshold: number;
    chunk_size: number;
    chunk_overlap: number;
    ranking_strategy: string;
  };
  indexing: {
    in_progress: boolean;
    status: string;
    last_indexed_at: string | null;
    last_error: {
      message: string;
      timestamp: string;
      error_type: string;
    } | null;
  };
}

export interface RetrievalTestChunk {
  chunk_id: string;
  document_name: string;
  page_number: number | null;
  score: number;
  excerpt: string;
}

export interface RetrievalTestResponse {
  query: string;
  top_k: number;
  similarity_threshold: number;
  vector_store_active: boolean;
  results_count: number;
  results: RetrievalTestChunk[];
}

interface AdminKnowledgeSectionProps {
  accessToken?: string;
  onSessionExpired: () => Promise<void>;
  onForbidden: () => void;
}

const SAMPLE_HOTEL_QUERY = 'What are check-in and check-out times and room amenities?';

export function AdminKnowledgeSection({
  accessToken,
  onSessionExpired,
  onForbidden,
}: AdminKnowledgeSectionProps) {
  const [diagnostics, setDiagnostics] = useState<KnowledgeDiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);
  const [rebuilding, setRebuilding] = useState<boolean>(false);
  const [rebuildNotice, setRebuildNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [sampleQuery, setSampleQuery] = useState<string>(SAMPLE_HOTEL_QUERY);
  const [topK, setTopK] = useState<number>(4);
  const [testingRetrieval, setTestingRetrieval] = useState<boolean>(false);
  const [retrievalResult, setRetrievalResult] = useState<RetrievalTestResponse | null>(null);
  const [retrievalError, setRetrievalError] = useState<string | null>(null);

  const diagAbortRef = useRef<AbortController | null>(null);
  const retrievalAbortRef = useRef<AbortController | null>(null);
  const rebuildInFlightRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      diagAbortRef.current?.abort();
      retrievalAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && confirmOpen && !rebuilding) {
        setConfirmOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOpen, rebuilding]);

  const fetchDiagnostics = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }

    diagAbortRef.current?.abort();
    const controller = new AbortController();
    diagAbortRef.current = controller;
    setError(null);

    try {
      const res = await fetch('/api/health/knowledge', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (res.status === 401) {
        await onSessionExpired();
        return;
      }

      if (res.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required for Knowledge Base diagnostics.');
      }

      if (res.status === 429) {
        throw new Error('Diagnostics rate limit reached. Please retry shortly.');
      }

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.detail || errBody.error || `Knowledge diagnostics failed: HTTP ${res.status}`
        );
      }

      const data = (await res.json()) as KnowledgeDiagnosticsResponse;
      if (!controller.signal.aborted && isMountedRef.current) {
        setDiagnostics(data);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load knowledge base diagnostics.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [accessToken, onForbidden, onSessionExpired]);

  useEffect(() => {
    setLoading(true);
    void fetchDiagnostics();
  }, [fetchDiagnostics]);

  const handleConfirmRebuild = async () => {
    if (!accessToken || rebuildInFlightRef.current) return;

    rebuildInFlightRef.current = true;
    setRebuilding(true);
    setRebuildNotice(null);

    try {
      const res = await fetch('/api/health/knowledge/reindex', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
      });

      if (!isMountedRef.current) return;

      if (res.status === 401) {
        setConfirmOpen(false);
        await onSessionExpired();
        return;
      }

      if (res.status === 403) {
        setConfirmOpen(false);
        onForbidden();
        throw new Error('Administrator authorization is required to rebuild the Knowledge Base.');
      }

      if (res.status === 409) {
        const conflictJson = await res.json().catch(() => ({}));
        throw new Error(
          conflictJson.detail || 'A knowledge base rebuild is already in progress.'
        );
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson.detail || `Rebuild failed (HTTP ${res.status}); previous index preserved.`
        );
      }

      const payload = (await res.json()) as {
        ingest: {
          status: string;
          documents_processed: number;
          total_chunks_created: number;
          elapsed_seconds: number;
        };
        diagnostics?: KnowledgeDiagnosticsResponse;
      };

      setConfirmOpen(false);

      if (payload.diagnostics) {
        setDiagnostics(payload.diagnostics);
      } else {
        await fetchDiagnostics();
      }

      if (payload.ingest.status === 'no_documents_found') {
        setRebuildNotice({
          type: 'error',
          text: 'No supported documents were found in the knowledge documents directory. Previous usable index (if any) was preserved.',
        });
      } else {
        setRebuildNotice({
          type: 'success',
          text: `Knowledge base rebuilt cleanly: ${payload.ingest.documents_processed} document page(s) indexed into ${payload.ingest.total_chunks_created} chunks in ${payload.ingest.elapsed_seconds}s.`,
        });
      }
    } catch (err) {
      if (isMountedRef.current) {
        setConfirmOpen(false);
        setRebuildNotice({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Knowledge base rebuild failed safely; existing index was preserved.',
        });
        void fetchDiagnostics();
      }
    } finally {
      rebuildInFlightRef.current = false;
      if (isMountedRef.current) {
        setRebuilding(false);
      }
    }
  };

  const handleRunRetrievalTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sampleQuery.trim();
    if (!accessToken || clean.length < 2 || testingRetrieval) return;

    retrievalAbortRef.current?.abort();
    const controller = new AbortController();
    retrievalAbortRef.current = controller;

    setTestingRetrieval(true);
    setRetrievalError(null);

    try {
      const res = await fetch('/api/health/knowledge/test-retrieval', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({ query: clean, top_k: topK }),
        signal: controller.signal,
      });

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (res.status === 401) {
        await onSessionExpired();
        return;
      }

      if (res.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required for retrieval diagnostics.');
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Retrieval test failed: HTTP ${res.status}`);
      }

      const data = (await res.json()) as RetrievalTestResponse;
      if (!controller.signal.aborted && isMountedRef.current) {
        setRetrievalResult(data);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setRetrievalError(
          err instanceof Error ? err.message : 'Unable to run retrieval diagnostic query.'
        );
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setTestingRetrieval(false);
      }
    }
  };

  const renderReadinessBadge = (readiness?: string) => {
    if (readiness === 'ready') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
          Ready
        </span>
      );
    }
    if (readiness === 'needs_indexing') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          Needs Indexing
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
        Empty
      </span>
    );
  };

  return (
    <div className="space-y-6" data-testid="admin-knowledge-section">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
            Knowledge Base &amp; RAG Diagnostics
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Inspect verified hotel documentation, vector index readiness, embedding/LLM configuration, and safely rebuild the retrieval index.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              void fetchDiagnostics();
            }}
            disabled={refreshing || loading || rebuilding}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Status'}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={loading || rebuilding || diagnostics?.indexing?.in_progress}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {rebuilding || diagnostics?.indexing?.in_progress ? (
              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin text-[#E5C996]" />
            ) : (
              <Database aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996]" />
            )}
            <span>
              {rebuilding || diagnostics?.indexing?.in_progress
                ? 'Rebuilding Index...'
                : 'Rebuild Knowledge Base'}
            </span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {rebuildNotice && (
        <div
          role={rebuildNotice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl p-4 border text-xs flex items-start justify-between gap-3 ${
            rebuildNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {rebuildNotice.type === 'success' ? (
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle aria-hidden="true" className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{rebuildNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setRebuildNotice(null)}
            className="text-xs font-semibold underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-red-800 text-xs">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchDiagnostics()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center space-y-2" role="status" aria-live="polite">
          <Loader2 className="w-6 h-6 animate-spin text-[#B08D57] mx-auto" />
          <p className="text-xs text-gray-600">Loading knowledge base diagnostics...</p>
        </div>
      ) : diagnostics ? (
        <div className="space-y-6">
          {/* Last Sanitized Indexing Error Warning (if any) */}
          {diagnostics.indexing?.last_error && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900 space-y-1"
            >
              <p className="font-semibold flex items-center gap-1.5">
                <AlertCircle aria-hidden="true" className="w-4 h-4 text-amber-700" />
                Last Indexing Error ({new Date(diagnostics.indexing.last_error.timestamp).toLocaleString()})
              </p>
              <p className="font-mono text-[11px]">{diagnostics.indexing.last_error.message}</p>
            </div>
          )}

          {/* KPI Overview Cards */}
          <section aria-label="Knowledge base readiness metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  KB Readiness
                </span>
                <BookOpen aria-hidden="true" className="w-4 h-4 text-[#1F3A5F]" />
              </div>
              <div data-testid="kb-readiness-badge">
                {renderReadinessBadge(diagnostics.knowledge_readiness)}
              </div>
              <p className="text-[11px] text-gray-500">
                Formats: {diagnostics.supported_formats.join(', ')}
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Documents
                </span>
                <FileText aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#1F3A5F]" data-testid="kb-doc-counts">
                {diagnostics.indexed_documents_count} / {diagnostics.documents_found}
              </p>
              <p className="text-[11px] text-gray-500">
                Indexed / total supported documents
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Indexed Chunks
                </span>
                <Database aria-hidden="true" className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="font-serif text-3xl font-bold text-[#1F3A5F]" data-testid="kb-chunk-count">
                {diagnostics.indexed_chunks_count}
              </p>
              <p className="text-[11px] text-gray-500">
                Vector store: {diagnostics.vector_store?.status || (diagnostics.vector_store_active ? 'ready' : 'unloaded')}
                {diagnostics.vector_store?.dimension ? ` (${diagnostics.vector_store.dimension}D)` : ''}
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-[#B08D57]/40 shadow-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Indexing Status
                </span>
                <Sparkles aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>
              <p className="font-serif text-xl font-bold text-[#1F3A5F] capitalize" data-testid="kb-indexing-status">
                {rebuilding || diagnostics.indexing?.in_progress ? 'Indexing' : diagnostics.indexing?.status || 'Ready'}
              </p>
              <p className="text-[11px] text-gray-500" data-testid="kb-last-indexed">
                Last indexed:{' '}
                {diagnostics.indexing?.last_indexed_at
                  ? new Date(diagnostics.indexing.last_indexed_at).toLocaleString()
                  : 'Not recorded'}
              </p>
            </div>
          </section>

          {/* Sanitized Document Inventory */}
          <section aria-label="Sanitized hotel knowledge documents" className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC]">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1F3A5F]">
                Approved Knowledge Documents
              </h2>
              <span className="text-[11px] text-gray-600 font-mono">
                Source Scope: {diagnostics.documents_directory}
              </span>
            </div>

            {diagnostics.documents.length === 0 ? (
              <div className="p-8 text-center text-xs text-gray-500">
                No supported documents ({diagnostics.supported_formats.join(', ')}) found in knowledge directory.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200 text-left text-xs">
                  <thead className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500">
                    <tr>
                      <th scope="col" className="px-4 py-3 font-semibold">Document</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Format</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Pages</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Indexed Chunks</th>
                      <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {diagnostics.documents.map((doc) => (
                      <tr key={doc.filename} className="hover:bg-[#F8FAFC]/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1F3A5F]">{doc.filename}</p>
                          {doc.title && doc.title !== doc.filename && (
                            <p className="text-[11px] text-gray-500">{doc.title}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 uppercase font-mono text-gray-700">{doc.file_type}</td>
                        <td className="px-4 py-3 text-gray-700">{doc.total_pages ?? '—'}</td>
                        <td className="px-4 py-3 font-semibold text-[#1F3A5F]">{doc.indexed_chunks}</td>
                        <td className="px-4 py-3">
                          {doc.indexed ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Indexed
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              Pending Rebuild
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* RAG Diagnostics Configuration + Interactive Retrieval Test */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Configuration Diagnostics */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    RAG Pipeline Configuration Diagnostics
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Active embedding, LLM configuration, and retrieval settings (API secrets omitted)
                  </p>
                </div>
                <Cpu aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-gray-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Embedding Service
                  </span>
                  <p className="font-semibold text-[#1F3A5F]">
                    Provider: <span className="uppercase">{diagnostics.embedding.configured_provider}</span> · Model:{' '}
                    {diagnostics.embedding.active_model}
                  </p>
                  <p className="text-[11px] text-gray-600">
                    Class: <code className="font-mono">{diagnostics.embedding.active_model_class}</code> · Dimension:{' '}
                    {diagnostics.embedding.dimension}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-gray-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                      LLM Provider Configuration
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                        diagnostics.llm.key_configured
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      <ShieldCheck aria-hidden="true" className="w-3 h-3" />
                      {diagnostics.llm.key_configured ? 'Credentials Configured' : 'Fallback Mode'}
                    </span>
                  </div>
                  <p className="font-semibold text-[#1F3A5F]">
                    Configured: <span className="uppercase">{diagnostics.llm.configured_provider}</span> ({diagnostics.llm.configured_model})
                  </p>
                  <p className="text-[11px] text-gray-600">{diagnostics.llm.status_note}</p>
                </div>

                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-gray-200 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Retrieval &amp; Chunking Configuration
                  </span>
                  <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-gray-700">
                    <p>Top-K: <strong>{diagnostics.retrieval.top_k}</strong></p>
                    <p>Min Score: <strong>{diagnostics.retrieval.similarity_threshold}</strong></p>
                    <p>Chunk Size: <strong>{diagnostics.retrieval.chunk_size}</strong></p>
                    <p>Chunk Overlap: <strong>{diagnostics.retrieval.chunk_overlap}</strong></p>
                  </div>
                  <p className="text-[11px] text-gray-500 pt-1">
                    Strategy: <code className="font-mono">{diagnostics.retrieval.ranking_strategy}</code>
                  </p>
                </div>
              </div>
            </article>

            {/* Retrieval Diagnostic Query Tool */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    Sample Retrieval Diagnostic
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Test vector + keyword retrieval relevance against indexed hotel documents
                  </p>
                </div>
                <Search aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>

              <form onSubmit={handleRunRetrievalTest} className="space-y-3">
                <div>
                  <label htmlFor="rag-diagnostic-query" className="block text-[11px] font-medium text-gray-600 mb-1">
                    Hotel Diagnostic Query
                  </label>
                  <input
                    id="rag-diagnostic-query"
                    type="text"
                    value={sampleQuery}
                    onChange={(e) => setSampleQuery(e.target.value)}
                    minLength={2}
                    maxLength={300}
                    placeholder="e.g., Check-in timing and deluxe room amenities"
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <label htmlFor="rag-diagnostic-topk" className="text-[11px] text-gray-600">
                      Top K:
                    </label>
                    <select
                      id="rag-diagnostic-topk"
                      value={topK}
                      onChange={(e) => setTopK(Number(e.target.value))}
                      className="rounded-md border border-gray-300 bg-white px-2 py-1 text-xs text-gray-800"
                    >
                      <option value={2}>2</option>
                      <option value={4}>4</option>
                      <option value={6}>6</option>
                      <option value={8}>8</option>
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={testingRetrieval || sampleQuery.trim().length < 2 || rebuilding}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#B08D57] hover:bg-[#9C7A47] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {testingRetrieval && <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />}
                    <span>{testingRetrieval ? 'Testing...' : 'Run Retrieval Test'}</span>
                  </button>
                </div>
              </form>

              {retrievalError && (
                <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {retrievalError}
                </div>
              )}

              {retrievalResult && (
                <div className="space-y-2 border-t border-gray-100 pt-3" data-testid="rag-retrieval-results">
                  <p className="text-[11px] font-semibold text-[#1F3A5F]">
                    Retrieved {retrievalResult.results_count} chunk{retrievalResult.results_count === 1 ? '' : 's'} (threshold {retrievalResult.similarity_threshold})
                  </p>
                  {retrievalResult.results.length === 0 ? (
                    <p className="text-xs text-gray-500 italic">
                      No indexed chunks met the relevance threshold for this query.
                    </p>
                  ) : (
                    <ul className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {retrievalResult.results.map((chunk) => (
                        <li
                          key={chunk.chunk_id}
                          className="p-2.5 rounded-lg bg-[#F8FAFC] border border-gray-200 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#1F3A5F] truncate">
                              {chunk.document_name}
                              {chunk.page_number ? ` · Page ${chunk.page_number}` : ''}
                            </span>
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-[#1F3A5F]/10 text-[#1F3A5F] shrink-0">
                              Score: {chunk.score.toFixed(4)}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-700 leading-relaxed">{chunk.excerpt}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </article>
          </div>
        </div>
      ) : null}

      {/* Rebuild Confirmation Dialog */}
      {confirmOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="kb-rebuild-confirm-title"
          aria-describedby="kb-rebuild-confirm-desc"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={() => {
            if (!rebuilding) setConfirmOpen(false);
          }}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="kb-rebuild-confirm-title" className="font-serif text-lg font-bold text-[#1F3A5F]">
              Confirm Knowledge Base Rebuild
            </h3>
            <p id="kb-rebuild-confirm-desc" className="text-xs text-[#4A5260] leading-relaxed">
              This will re-read all approved hotel documents from the protected documents folder, re-chunk content, and rebuild vector embeddings in memory before replacing the active index. If rebuilding fails, the existing working index will be retained.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={rebuilding}
                onClick={() => setConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={rebuilding}
                onClick={() => void handleConfirmRebuild()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#B08D57] hover:bg-[#9C7A47] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {rebuilding && <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin" />}
                <span>{rebuilding ? 'Rebuilding...' : 'Confirm Rebuild'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
