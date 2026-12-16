import { useState, useEffect, useCallback, useRef } from 'react';
import {
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  Sparkles,
  RefreshCw,
  Filter,
  Loader2,
  AlertCircle,
  Calendar,
  Eye,
  X,
  RotateCcw,
} from 'lucide-react';

export interface FeedbackRecord {
  id: string;
  rating: number;
  sentiment: 'positive' | 'neutral' | 'negative';
  comments: string;
  hasComments?: boolean;
  guestType: string;
  hasAuthenticatedAccount: boolean;
  sessionReference: string | null;
  messageId: string | null;
  submitted_at: string;
  submittedAt?: string;
}

export interface FeedbackRatingBucket {
  rating: number;
  count: number;
  percentage: number;
}

export interface FeedbackDailyTrend {
  date: string;
  total: number;
  positive: number;
  neutral: number;
  negative: number;
}

export interface FeedbackSummaryResponse {
  total: number;
  averageRating: number;
  positive: number;
  neutral?: number;
  negative: number;
  satisfactionPercentage?: number;
  satisfactionDefinition?: string;
  ratingDistribution?: FeedbackRatingBucket[];
  dailyTrends?: FeedbackDailyTrend[];
  dateRange?: {
    dateFrom: string | null;
    dateTo: string | null;
  };
}

interface AdminFeedbackSectionProps {
  accessToken?: string;
  onSessionExpired: () => Promise<void>;
  onForbidden: () => void;
}

const FEEDBACK_PAGE_SIZE = 10;

export function computeSatisfactionPercentage(positive: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.round((positive / total) * 1000) / 10;
}

export function AdminFeedbackSection({
  accessToken,
  onSessionExpired,
  onForbidden,
}: AdminFeedbackSectionProps) {
  const [summary, setSummary] = useState<FeedbackSummaryResponse>({
    total: 0,
    averageRating: 0,
    positive: 0,
    neutral: 0,
    negative: 0,
    satisfactionPercentage: 0,
  });
  const [records, setRecords] = useState<FeedbackRecord[]>([]);
  const [totalMatching, setTotalMatching] = useState<number>(0);

  const [ratingFilter, setRatingFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(true);
  const [summaryLoaded, setSummaryLoaded] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackRecord | null>(null);

  const abortRef = useRef<AbortController | null>(null);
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
      if (e.key === 'Escape' && selectedFeedback) {
        setSelectedFeedback(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedFeedback]);

  const fetchFeedbackData = useCallback(async () => {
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
      const headers = {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      };

      const summaryParams = new URLSearchParams();
      if (dateFrom) summaryParams.set('dateFrom', dateFrom);
      if (dateTo) summaryParams.set('dateTo', dateTo);
      const summaryQuery = summaryParams.toString();

      const listParams = new URLSearchParams({
        limit: String(FEEDBACK_PAGE_SIZE),
        offset: String((page - 1) * FEEDBACK_PAGE_SIZE),
      });
      if (ratingFilter !== 'all') listParams.set('rating', ratingFilter);
      if (dateFrom) listParams.set('dateFrom', dateFrom);
      if (dateTo) listParams.set('dateTo', dateTo);

      const [summaryRes, listRes] = await Promise.all([
        fetch(`/api/feedback/summary${summaryQuery ? `?${summaryQuery}` : ''}`, {
          headers,
          signal: controller.signal,
        }),
        fetch(`/api/feedback?${listParams.toString()}`, {
          headers,
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (summaryRes.status === 401 || listRes.status === 401) {
        await onSessionExpired();
        return;
      }

      if (summaryRes.status === 403 || listRes.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required to inspect AI feedback.');
      }

      if (summaryRes.status === 429 || listRes.status === 429) {
        throw new Error('Feedback API rate limit exceeded. Please wait briefly before retrying.');
      }

      if (!summaryRes.ok) {
        const errBody = await summaryRes.json().catch(() => ({}));
        setSummaryLoaded(false);
        throw new Error(
          errBody.detail || errBody.error || `Summary request failed: HTTP ${summaryRes.status}`
        );
      }

      if (!listRes.ok) {
        const errBody = await listRes.json().catch(() => ({}));
        throw new Error(
          errBody.detail || errBody.error || `Feedback list failed: HTTP ${listRes.status}`
        );
      }

      const summaryData = (await summaryRes.json()) as FeedbackSummaryResponse;
      const listData = (await listRes.json()) as FeedbackRecord[];
      const headerTotal = listRes.headers.get('X-Total-Count');
      const parsedTotal = headerTotal !== null ? Number.parseInt(headerTotal, 10) : NaN;

      if (controller.signal.aborted || !isMountedRef.current) return;

      const resolvedSatisfaction =
        typeof summaryData.satisfactionPercentage === 'number'
          ? summaryData.satisfactionPercentage
          : computeSatisfactionPercentage(summaryData.positive, summaryData.total);

      setSummary({
        ...summaryData,
        satisfactionPercentage: resolvedSatisfaction,
      });
      setSummaryLoaded(true);
      setRecords(Array.isArray(listData) ? listData : []);
      setTotalMatching(
        Number.isFinite(parsedTotal) && parsedTotal >= 0
          ? parsedTotal
          : Array.isArray(listData)
            ? listData.length
            : 0
      );
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setSummaryLoaded(false);
        setError(err instanceof Error ? err.message : 'Unable to load AI feedback metrics.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [accessToken, dateFrom, dateTo, onForbidden, onSessionExpired, page, ratingFilter]);

  useEffect(() => {
    setLoading(true);
    void fetchFeedbackData();
  }, [fetchFeedbackData]);

  const handleResetFilters = () => {
    setRatingFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const satisfactionPct =
    typeof summary.satisfactionPercentage === 'number'
      ? summary.satisfactionPercentage
      : computeSatisfactionPercentage(summary.positive, summary.total);

  const totalPages = Math.max(1, Math.ceil(totalMatching / FEEDBACK_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

  const renderSentimentBadge = (rating: number) => {
    if (rating >= 4) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <ThumbsUp aria-hidden="true" className="w-3 h-3" />
          Positive ({rating}/5)
        </span>
      );
    }
    if (rating <= 2) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
          <ThumbsDown aria-hidden="true" className="w-3 h-3" />
          Negative ({rating}/5)
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
        Neutral ({rating}/5)
      </span>
    );
  };

  const hasActiveFilters = ratingFilter !== 'all' || Boolean(dateFrom) || Boolean(dateTo);

  return (
    <div className="space-y-6" data-testid="admin-feedback-section">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
            AI Concierge Feedback Management
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Monitor guest helpfulness ratings submitted in the Grandora AI Concierge. Personal session tokens and private transcripts are redacted.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            void fetchFeedbackData();
          }}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Feedback'}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <section aria-label="AI feedback summary statistics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Total Feedback
            </span>
            <MessageSquare aria-hidden="true" className="w-4 h-4 text-[#1F3A5F]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-bold text-[#1F3A5F]" data-testid="feedback-kpi-total">
            {loading || !summaryLoaded ? '—' : summary.total}
          </p>
          <p className="text-[11px] text-gray-500 mt-1">
            {loading || !summaryLoaded ? 'Metrics unavailable until connected' : `Avg rating: ${summary.averageRating.toFixed(2)} / 5`}
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Positive Feedback
            </span>
            <ThumbsUp aria-hidden="true" className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2 font-serif text-3xl font-bold text-emerald-700" data-testid="feedback-kpi-positive">
            {loading || !summaryLoaded ? '—' : summary.positive}
          </p>
          <p className="text-[11px] text-gray-500 mt-1">Ratings 4 or 5 stars</p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Negative Feedback
            </span>
            <ThumbsDown aria-hidden="true" className="w-4 h-4 text-red-600" />
          </div>
          <p className="mt-2 font-serif text-3xl font-bold text-red-700" data-testid="feedback-kpi-negative">
            {loading || !summaryLoaded ? '—' : summary.negative}
          </p>
          <p className="text-[11px] text-gray-500 mt-1">
            Ratings 1 or 2 stars{summaryLoaded && summary.neutral ? ` · ${summary.neutral} neutral (3/5)` : ''}
          </p>
        </div>

        <div className="bg-white rounded-xl p-5 border border-[#B08D57]/40 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
              Satisfaction Rate
            </span>
            <Sparkles aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
          </div>
          <p className="mt-2 font-serif text-3xl font-bold text-[#1F3A5F]" data-testid="feedback-kpi-satisfaction">
            {loading || !summaryLoaded ? '—' : `${satisfactionPct.toFixed(1)}%`}
          </p>
          <p className="text-[11px] text-gray-500 mt-1" data-testid="feedback-satisfaction-formula">
            {!summaryLoaded
              ? 'Satisfaction rate unavailable'
              : summary.total > 0
                ? `Positive (>= 4/5) / Total (${summary.positive} / ${summary.total})`
                : 'No feedback ratings recorded yet (0 / 0)'}
          </p>
        </div>
      </section>

      {/* Filter Bar */}
      <section aria-label="AI feedback filters" className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F3A5F]">
            <Filter aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
            <span>Filter Feedback Records</span>
          </div>
          {hasActiveFilters && (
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="feedback-rating-filter" className="block text-[11px] font-medium text-gray-600 mb-1">
              Rating / Sentiment
            </label>
            <select
              id="feedback-rating-filter"
              value={ratingFilter}
              onChange={(e) => {
                setRatingFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            >
              <option value="all">All Ratings</option>
              <option value="positive">Positive (4-5 Stars)</option>
              <option value="negative">Negative (1-2 Stars)</option>
              <option value="neutral">Neutral (3 Stars)</option>
              <option value="5">5 Stars Only</option>
              <option value="4">4 Stars Only</option>
              <option value="3">3 Stars Only</option>
              <option value="2">2 Stars Only</option>
              <option value="1">1 Star Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="feedback-date-from" className="block text-[11px] font-medium text-gray-600 mb-1">
              Submitted From
            </label>
            <input
              id="feedback-date-from"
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
            <label htmlFor="feedback-date-to" className="block text-[11px] font-medium text-gray-600 mb-1">
              Submitted To
            </label>
            <input
              id="feedback-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            />
          </div>
        </div>
      </section>

      {/* Error Banner */}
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
            onClick={() => void fetchFeedbackData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Records List */}
      <section aria-label="AI feedback records" className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-200 flex items-center justify-between bg-[#F8FAFC]">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#1F3A5F]">
            Recent Feedback Submissions
          </h2>
          <span className="text-[11px] text-gray-600">
            Showing {records.length} of {totalMatching} matching record{totalMatching === 1 ? '' : 's'}
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center space-y-2" role="status" aria-live="polite">
            <Loader2 className="w-6 h-6 animate-spin text-[#B08D57] mx-auto" />
            <p className="text-xs text-gray-600">Loading AI feedback records...</p>
          </div>
        ) : records.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <MessageSquare aria-hidden="true" className="w-8 h-8 text-gray-300 mx-auto" />
            <p className="text-sm font-medium text-[#1F3A5F]">No AI feedback records match the current filters.</p>
            <p className="text-xs text-gray-500">
              Feedback submitted from the Grandora AI Concierge appears here once recorded.
            </p>
            {hasActiveFilters && (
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
                    <th scope="col" className="px-4 py-3 font-semibold">Rating</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Guest Context</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Comment</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Submitted</th>
                    <th scope="col" className="px-4 py-3 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {records.map((item) => (
                    <tr key={item.id} className="hover:bg-[#F8FAFC]/80 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderSentimentBadge(item.rating)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1F3A5F]">{item.guestType}</p>
                        {item.sessionReference && (
                          <p className="text-[11px] text-gray-500 font-mono">
                            Session: {item.sessionReference}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        {item.comments.trim() ? (
                          <p className="text-gray-800 line-clamp-2">{item.comments}</p>
                        ) : (
                          <span className="text-gray-400 italic">Rating only (no comment provided)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                        <span className="inline-flex items-center gap-1">
                          <Calendar aria-hidden="true" className="w-3 h-3 text-gray-400" />
                          {new Date(item.submittedAt || item.submitted_at).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedFeedback(item)}
                          aria-label={`Inspect feedback ${item.id}`}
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

      {/* Feedback Detail Modal */}
      {selectedFeedback && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
          onClick={() => setSelectedFeedback(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200 space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-3 border-b border-gray-200">
              <div>
                <span className="text-[11px] font-mono font-bold text-[#B08D57]">
                  Feedback ID: {selectedFeedback.id}
                </span>
                <h3 id="feedback-detail-title" className="font-serif text-xl font-bold text-[#1F3A5F]">
                  AI Concierge Feedback Detail
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close feedback details"
                onClick={() => setSelectedFeedback(null)}
                className="text-gray-400 hover:text-gray-700 p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-gray-700">
              <div className="flex items-center justify-between bg-[#F8FAFC] p-3 rounded-lg border border-gray-200">
                <span className="font-semibold text-gray-600">Guest Rating</span>
                {renderSentimentBadge(selectedFeedback.rating)}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">
                    Account Status
                  </span>
                  <span className="font-medium text-[#1F3A5F] mt-0.5 block">
                    {selectedFeedback.guestType}
                  </span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">
                    Submitted At
                  </span>
                  <span className="font-medium text-gray-900 mt-0.5 block">
                    {new Date(selectedFeedback.submittedAt || selectedFeedback.submitted_at).toLocaleString()}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">
                    Masked Session Ref
                  </span>
                  <span className="font-mono text-gray-800 mt-0.5 block">
                    {selectedFeedback.sessionReference || 'Unavailable'}
                  </span>
                </div>
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-[10px] uppercase font-semibold text-gray-500 block">
                    Masked Message Ref
                  </span>
                  <span className="font-mono text-gray-800 mt-0.5 block">
                    {selectedFeedback.messageId || 'Not linked'}
                  </span>
                </div>
              </div>

              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <span className="text-[10px] uppercase font-semibold text-gray-500 block mb-1">
                  Submitted Comment
                </span>
                <p className="text-gray-800 whitespace-pre-wrap leading-relaxed">
                  {selectedFeedback.comments.trim() || 'No written comment submitted.'}
                </p>
              </div>

              <p className="text-[11px] text-gray-500 italic">
                Privacy notice: Authentication tokens, anonymous chat secrets, raw guest UUIDs, and private conversation transcripts are never displayed.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
