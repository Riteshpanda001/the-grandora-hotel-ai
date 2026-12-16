import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ClipboardList,
  RefreshCw,
  Filter,
  Search,
  Download,
  Eye,
  Loader2,
  AlertCircle,
  Calendar,
  X,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';

export interface AuditLogRecord {
  id: number;
  eventType: string;
  outcome: string;
  actorId: string | null;
  actorRole: string | null;
  targetType: string | null;
  targetId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

interface AuditLogsApiResponse {
  items: AuditLogRecord[];
  total: number;
  limit: number;
  offset: number;
  actionTypes: string[];
}

interface AdminAuditLogsSectionProps {
  accessToken?: string;
  onSessionExpired: () => Promise<void>;
  onForbidden: () => void;
}

const AUDIT_PAGE_SIZE = 20;

const KNOWN_ACTION_TYPES = [
  'INQUIRY_CREATED',
  'INQUIRY_UPDATED',
  'INQUIRY_OWNERSHIP_LINKED',
  'INQUIRY_DELETED',
  'FEEDBACK_SUBMITTED',
  'KB_REINDEXED',
  'KB_REINDEX_FAILED',
];

export function AdminAuditLogsSection({
  accessToken,
  onSessionExpired,
  onForbidden,
}: AdminAuditLogsSectionProps) {
  const [items, setItems] = useState<AuditLogRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [availableActions, setAvailableActions] = useState<string[]>(KNOWN_ACTION_TYPES);

  const [actionType, setActionType] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<AuditLogRecord | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const exportInFlightRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedEntry) {
        setSelectedEntry(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEntry]);

  const buildFilterParams = useCallback(
    (includePagination: boolean): URLSearchParams => {
      const params = new URLSearchParams();
      if (includePagination) {
        params.set('limit', String(AUDIT_PAGE_SIZE));
        params.set('offset', String((page - 1) * AUDIT_PAGE_SIZE));
      }
      if (actionType !== 'all') params.set('actionType', actionType);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (search.trim()) params.set('search', search.trim());
      return params;
    },
    [actionType, dateFrom, dateTo, page, search]
  );

  const fetchAuditLogs = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError('Start date ("From") cannot be after end date ("To").');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);

    try {
      const params = buildFilterParams(true);
      const res = await fetch(`/api/audit/logs?${params.toString()}`, {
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
        throw new Error('Administrator authorization is required to inspect audit logs.');
      }

      if (res.status === 429) {
        throw new Error('Audit API rate limit reached. Please retry briefly.');
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson.detail || errJson.error || `Failed to load audit logs: HTTP ${res.status}`
        );
      }

      const data = (await res.json()) as AuditLogsApiResponse;
      if (controller.signal.aborted || !isMountedRef.current) return;

      const list = Array.isArray(data.items) ? data.items : [];
      setItems(list);
      setTotal(typeof data.total === 'number' ? data.total : list.length);
      if (Array.isArray(data.actionTypes) && data.actionTypes.length > 0) {
        const merged = Array.from(new Set([...KNOWN_ACTION_TYPES, ...data.actionTypes])).sort();
        setAvailableActions(merged);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load audit logs.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [accessToken, buildFilterParams, dateFrom, dateTo, onForbidden, onSessionExpired]);

  useEffect(() => {
    setLoading(true);
    void fetchAuditLogs();
  }, [fetchAuditLogs]);

  const handleExportCsv = async () => {
    if (!accessToken || exportInFlightRef.current) return;
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError('Start date ("From") cannot be after end date ("To").');
      return;
    }

    exportInFlightRef.current = true;
    setExporting(true);
    setExportNotice(null);
    setError(null);

    try {
      const params = buildFilterParams(false);
      const query = params.toString();
      const res = await fetch(`/api/audit/logs/export${query ? `?${query}` : ''}`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: 'text/csv',
        },
      });

      if (!isMountedRef.current) return;

      if (res.status === 401) {
        await onSessionExpired();
        return;
      }

      if (res.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required to export audit logs.');
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `CSV export failed: HTTP ${res.status}`);
      }

      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = 'grandora-audit-logs.csv';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(blobUrl);

      setExportNotice('Exported filtered, sanitized audit logs (formula-injection protected CSV).');
    } catch (err) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to export audit CSV.');
      }
    } finally {
      exportInFlightRef.current = false;
      if (isMountedRef.current) {
        setExporting(false);
      }
    }
  };

  const handleResetFilters = () => {
    setActionType('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
    setExportNotice(null);
  };

  const totalPages = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const hasFilters = actionType !== 'all' || Boolean(dateFrom) || Boolean(dateTo) || Boolean(search.trim());

  const renderOutcomeBadge = (outcome: string) => {
    if (outcome === 'failed') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
          Failed
        </span>
      );
    }
    if (outcome === 'skipped') {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          Skipped
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        Success
      </span>
    );
  };

  return (
    <div className="space-y-6" data-testid="admin-audit-section">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
            Security &amp; Operations Audit Logs
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Immutable, read-only trail of inquiry actions, feedback submissions, knowledge rebuilds, and ownership linking. Credentials and tokens are redacted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setRefreshing(true);
              void fetchAuditLogs();
            }}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Logs'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportCsv()}
            disabled={exporting || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 aria-hidden="true" className="w-3.5 h-3.5 animate-spin text-[#E5C996]" />
            ) : (
              <Download aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996]" />
            )}
            <span>{exporting ? 'Exporting CSV...' : 'Export Filtered CSV'}</span>
          </button>
        </div>
      </div>

      {/* Read-Only Notice + Export Confirmation */}
      <div className="rounded-xl bg-[#F8FAFC] border border-gray-200 px-4 py-3 text-xs text-gray-600 flex items-center gap-2">
        <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#B08D57] shrink-0" />
        <span>
          Audit entries are strictly read-only for compliance. CSV exports sanitize formula-injection characters cleanly.
        </span>
      </div>

      {exportNotice && (
        <div role="status" className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 flex items-center justify-between gap-2">
          <span>{exportNotice}</span>
          <button type="button" onClick={() => setExportNotice(null)} className="underline font-semibold cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <section aria-label="Audit log filters" className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F3A5F]">
            <Filter aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
            <span>Filter Audit Trail</span>
          </div>
          {hasFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1F3A5F] hover:text-[#B08D57] cursor-pointer"
            >
              <RotateCcw aria-hidden="true" className="w-3 h-3" />
              Reset Filters
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="audit-action-filter" className="block text-[11px] font-medium text-gray-600 mb-1">
              Action Type
            </label>
            <select
              id="audit-action-filter"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            >
              <option value="all">All Actions</option>
              {availableActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="audit-date-from" className="block text-[11px] font-medium text-gray-600 mb-1">
              From Date
            </label>
            <input
              id="audit-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            />
          </div>

          <div>
            <label htmlFor="audit-date-to" className="block text-[11px] font-medium text-gray-600 mb-1">
              To Date
            </label>
            <input
              id="audit-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            />
          </div>

          <div>
            <label htmlFor="audit-search-input" className="block text-[11px] font-medium text-gray-600 mb-1">
              Search Target / Actor
            </label>
            <div className="relative">
              <Search aria-hidden="true" className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="audit-search-input"
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                maxLength={120}
                placeholder="e.g., GRD- or admin"
                className="w-full rounded-lg border border-gray-300 bg-white pl-8 pr-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Error Alert */}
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
            onClick={() => void fetchAuditLogs()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Audit Table */}
      <section aria-label="Audit events table" className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-[#F8FAFC]">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#1F3A5F]">
            Recorded Events
          </h2>
          <span className="text-[11px] text-gray-600">
            Showing {items.length} of {total} matching event{total === 1 ? '' : 's'}
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center space-y-2" role="status" aria-live="polite">
            <Loader2 className="w-6 h-6 animate-spin text-[#B08D57] mx-auto" />
            <p className="text-xs text-gray-600">Loading audit events...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ClipboardList aria-hidden="true" className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="text-sm font-medium text-[#1F3A5F]">No audit events match the active filters.</p>
            {hasFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 text-xs font-semibold text-[#1F3A5F] hover:bg-gray-50 cursor-pointer"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 text-left text-xs">
                <thead className="bg-gray-50 text-[11px] uppercase tracking-wider text-gray-500">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Event ID</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Action &amp; Outcome</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Actor</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Target</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Timestamp</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                      <td className="px-4 py-3 font-mono font-semibold text-[#1F3A5F] whitespace-nowrap">
                        #{item.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-semibold text-[#1F3A5F]">{item.eventType}</span>
                          {renderOutcomeBadge(item.outcome)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-gray-800 truncate max-w-[180px]" title={item.actorId || 'system'}>
                          {item.actorId || 'system'}
                        </p>
                        <p className="text-[11px] text-gray-500 uppercase font-semibold">
                          Role: {item.actorRole || 'system'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-gray-700">
                        <span className="capitalize">{item.targetType || 'system'}</span>
                        {item.targetId && (
                          <span className="block font-mono text-[11px] text-gray-500 truncate max-w-[160px]">
                            {item.targetId}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                        <span className="inline-flex items-center gap-1">
                          <Calendar aria-hidden="true" className="w-3 h-3 text-gray-400" />
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedEntry(item)}
                          aria-label={`Inspect audit event ${item.id}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs font-medium text-[#1F3A5F] hover:border-[#B08D57] hover:bg-[#B08D57]/10 transition-colors cursor-pointer"
                        >
                          <Eye aria-hidden="true" className="w-3.5 h-3.5" />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between text-xs">
              <span className="text-gray-600">
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 font-medium hover:bg-gray-100 disabled:opacity-50 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages || loading}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 font-medium hover:bg-gray-100 disabled:opacity-50 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Read-only Audit Detail Modal */}
      {selectedEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
          onClick={() => setSelectedEntry(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-3 border-b border-gray-200">
              <div>
                <span className="text-[11px] font-mono font-bold text-[#B08D57]">
                  Audit Event #{selectedEntry.id}
                </span>
                <h3 id="audit-detail-title" className="font-serif text-xl font-bold text-[#1F3A5F]">
                  {selectedEntry.eventType}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close audit detail"
                onClick={() => setSelectedEntry(null)}
                className="text-gray-400 hover:text-gray-700 p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-gray-700">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">Actor ID</span>
                  <span className="font-mono text-[#1F3A5F] break-all mt-0.5 block">
                    {selectedEntry.actorId || 'system'}
                  </span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">Actor Role</span>
                  <span className="font-semibold text-gray-900 uppercase mt-0.5 block">
                    {selectedEntry.actorRole || 'system'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">Target</span>
                  <span className="font-mono text-gray-800 break-all mt-0.5 block">
                    {selectedEntry.targetType || 'system'}
                    {selectedEntry.targetId ? ` / ${selectedEntry.targetId}` : ''}
                  </span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">Outcome &amp; Timestamp</span>
                  <div className="mt-1 space-y-1">
                    {renderOutcomeBadge(selectedEntry.outcome)}
                    <p className="text-[11px] text-gray-600">{new Date(selectedEntry.createdAt).toLocaleString()}</p>
                  </div>
                </div>
              </div>

              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <span className="text-[10px] uppercase font-semibold text-gray-500 block mb-1">
                  Sanitized Event Details
                </span>
                <pre className="text-[11px] font-mono text-gray-800 whitespace-pre-wrap break-all bg-white p-2.5 rounded border border-gray-200 max-h-48 overflow-y-auto">
                  {JSON.stringify(selectedEntry.details || {}, null, 2)}
                </pre>
              </div>

              <p className="text-[11px] text-gray-500 italic">
                Read-only compliance record. Passwords, API keys, JWTs, claim tokens, and sensitive filesystem paths are redacted. Audit entries cannot be edited or deleted.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
