import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Activity,
  Server,
  Database,
  Cpu,
  BookOpen,
  RefreshCw,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import type { KnowledgeDiagnosticsResponse } from './AdminKnowledgeSection.tsx';

interface HealthPayload {
  ok?: boolean;
  service?: string;
  fastapi_backend?: {
    status?: string;
    version?: string;
    vector_store_loaded?: boolean;
    total_documents?: number;
    total_chunks?: number;
    note?: string;
  };
}

interface ReadyPayload {
  ready?: boolean;
  database_connected?: boolean;
  schema_version?: number;
  vector_store_loaded?: boolean;
  indexed_chunks?: number;
  detail?: {
    ready?: boolean;
    database_connected?: boolean;
    vector_store_loaded?: boolean;
  };
}

interface AdminSystemHealthSectionProps {
  accessToken?: string;
  onSessionExpired: () => Promise<void>;
  onForbidden: () => void;
}

export function AdminSystemHealthSection({
  accessToken,
  onSessionExpired,
  onForbidden,
}: AdminSystemHealthSectionProps) {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [ready, setReady] = useState<ReadyPayload | null>(null);
  const [knowledge, setKnowledge] = useState<KnowledgeDiagnosticsResponse | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const fetchSystemHealth = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);

    try {
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      };

      const [healthRes, readyRes, knowledgeRes] = await Promise.all([
        fetch('/api/health', { headers: { Accept: 'application/json' }, signal: controller.signal }),
        fetch('/api/ready', { headers: { Accept: 'application/json' }, signal: controller.signal }),
        fetch('/api/health/knowledge', { headers, signal: controller.signal }),
      ]);

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (knowledgeRes.status === 401) {
        await onSessionExpired();
        return;
      }

      if (knowledgeRes.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required to inspect system health diagnostics.');
      }

      if (knowledgeRes.status === 429) {
        throw new Error('Health diagnostic rate limit reached. Please retry in a moment.');
      }

      const healthJson = (await healthRes.json().catch(() => ({}))) as HealthPayload;
      const readyJson = (await readyRes.json().catch(() => ({}))) as ReadyPayload;

      if (!knowledgeRes.ok) {
        const errBody = await knowledgeRes.json().catch(() => ({}));
        throw new Error(
          errBody.detail || errBody.error || `Knowledge health failed: HTTP ${knowledgeRes.status}`
        );
      }

      const knowledgeJson = (await knowledgeRes.json()) as KnowledgeDiagnosticsResponse;
      if (controller.signal.aborted || !isMountedRef.current) return;

      setHealth(healthJson);
      setReady(readyJson);
      setKnowledge(knowledgeJson);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to query system health probes.');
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
    void fetchSystemHealth();
  }, [fetchSystemHealth]);

  const backendStatus = health?.fastapi_backend?.status || (health?.ok ? 'online' : 'unknown');
  const backendAvailable = backendStatus === 'online';
  const dbConnected =
    ready?.database_connected ?? ready?.detail?.database_connected ?? false;
  const schemaVersion = ready?.schema_version;
  const appVersion = health?.fastapi_backend?.version;

  const renderStatusPill = (ok: boolean, okText: string, failText: string) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
        ok
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-red-50 text-red-700 border-red-200'
      }`}
    >
      {ok ? (
        <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
      ) : (
        <AlertCircle aria-hidden="true" className="w-3.5 h-3.5" />
      )}
      {ok ? okText : failText}
    </span>
  );

  return (
    <div className="space-y-6" data-testid="admin-health-section">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
            System Health &amp; Service Readiness
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Live probes for FastAPI backend, SQLite database readiness, vector store status, and configured AI services. External LLM APIs are not probed live.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            void fetchSystemHealth();
          }}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Health'}</span>
        </button>
      </div>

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
            onClick={() => void fetchSystemHealth()}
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
          <p className="text-xs text-gray-600">Checking system health and service readiness...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Core Service Probes */}
          <section aria-label="Core service readiness" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Backend Service
                </span>
                <Server aria-hidden="true" className="w-4 h-4 text-[#1F3A5F]" />
              </div>
              <div data-testid="health-backend-status">
                {renderStatusPill(backendAvailable, 'Available', backendStatus === 'degraded' ? 'Degraded' : 'Unavailable')}
              </div>
              <p className="text-[11px] text-gray-500">
                App version: {appVersion ? `v${appVersion}` : 'Unavailable'}
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Database Readiness
                </span>
                <Database aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>
              <div data-testid="health-db-status">
                {renderStatusPill(dbConnected, 'Connected', 'Unavailable')}
              </div>
              <p className="text-[11px] text-gray-500">
                SQLite schema: {typeof schemaVersion === 'number' ? `v${schemaVersion}` : 'Unavailable'}
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Knowledge &amp; Vector Store
                </span>
                <BookOpen aria-hidden="true" className="w-4 h-4 text-[#1F3A5F]" />
              </div>
              <div data-testid="health-vector-status">
                {renderStatusPill(
                  Boolean(knowledge?.vector_store?.active),
                  `Ready (${knowledge?.knowledge_readiness || 'ready'})`,
                  'Unloaded'
                )}
              </div>
              <p className="text-[11px] text-gray-500">
                Docs: {knowledge?.indexed_documents_count ?? 0} / {knowledge?.documents_found ?? 0} · Chunks:{' '}
                {knowledge?.indexed_chunks_count ?? 0}
              </p>
            </div>

            <div className="bg-white rounded-xl p-5 border border-[#B08D57]/40 shadow-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Last Indexing Time
                </span>
                <Activity aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>
              <p className="text-xs font-semibold text-[#1F3A5F]" data-testid="health-last-indexed">
                {knowledge?.indexing?.last_indexed_at
                  ? new Date(knowledge.indexing.last_indexed_at).toLocaleString()
                  : 'Not recorded'}
              </p>
              <p className="text-[11px] text-gray-500 capitalize">
                Index status: {knowledge?.indexing?.status || 'unknown'}
              </p>
            </div>
          </section>

          {/* AI Provider Configuration (Explicitly separated from live external connectivity) */}
          {knowledge && (
            <section aria-label="Configured AI providers" className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    Configured AI Services
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Configuration verified; external provider API connectivity and synthetic uptime metrics are not probed or fabricated.
                  </p>
                </div>
                <Cpu aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-lg bg-[#F8FAFC] border border-gray-200 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Configured LLM Provider
                  </span>
                  <p className="font-semibold text-[#1F3A5F]">
                    <span className="uppercase">{knowledge.llm.configured_provider}</span> ({knowledge.llm.configured_model})
                  </p>
                  <p className="text-[11px] text-gray-600 flex items-center gap-1.5">
                    <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
                    <span>
                      {knowledge.llm.key_configured
                        ? 'Server credential configured (external connectivity not probed live)'
                        : 'Fallback mode (external LLM API key not configured)'}
                    </span>
                  </p>
                </div>

                <div className="p-4 rounded-lg bg-[#F8FAFC] border border-gray-200 space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                    Embedding Provider
                  </span>
                  <p className="font-semibold text-[#1F3A5F]">
                    <span className="uppercase">{knowledge.embedding.configured_provider}</span> · {knowledge.embedding.active_model}
                  </p>
                  <p className="text-[11px] text-gray-600">
                    Model class: <code className="font-mono">{knowledge.embedding.active_model_class}</code> · Dimension:{' '}
                    {knowledge.embedding.dimension}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
