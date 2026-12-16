import { useState, useEffect, useCallback, useRef } from 'react';
import {
  BarChart3,
  RefreshCw,
  Loader2,
  AlertCircle,
  RotateCcw,
  Calendar,
  TrendingUp,
  Info,
} from 'lucide-react';
import {
  FeedbackSummaryResponse,
  computeSatisfactionPercentage,
} from './AdminFeedbackSection.tsx';

export interface DistributionBucket {
  key?: string;
  label?: string;
  roomId?: string;
  inquiryType?: string;
  count: number;
  percentage: number;
}

export interface InquiryDailyTrend {
  date: string;
  total: number;
  pending: number;
  contacted: number;
  confirmed: number;
  archived: number;
}

export interface InquiryAnalyticsResponse {
  totalInquiries: number;
  dateRange: {
    dateFrom: string | null;
    dateTo: string | null;
  };
  statusDistribution: DistributionBucket[];
  roomDistribution: DistributionBucket[];
  inquiryTypeDistribution: DistributionBucket[];
  dailyTrends: InquiryDailyTrend[];
}

interface AdminAnalyticsSectionProps {
  accessToken?: string;
  onSessionExpired: () => Promise<void>;
  onForbidden: () => void;
}

const STATUS_BAR_COLORS: Record<string, string> = {
  pending: 'bg-amber-500',
  contacted: 'bg-[#1F3A5F]',
  confirmed: 'bg-emerald-600',
  archived: 'bg-slate-400',
  other: 'bg-indigo-500',
};

export function AdminAnalyticsSection({
  accessToken,
  onSessionExpired,
  onForbidden,
}: AdminAnalyticsSectionProps) {
  const [inquiryAnalytics, setInquiryAnalytics] = useState<InquiryAnalyticsResponse>({
    totalInquiries: 0,
    dateRange: { dateFrom: null, dateTo: null },
    statusDistribution: [],
    roomDistribution: [],
    inquiryTypeDistribution: [],
    dailyTrends: [],
  });
  const [feedbackSummary, setFeedbackSummary] = useState<FeedbackSummaryResponse>({
    total: 0,
    averageRating: 0,
    positive: 0,
    neutral: 0,
    negative: 0,
    satisfactionPercentage: 0,
    ratingDistribution: [],
    dailyTrends: [],
  });

  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [analyticsLoaded, setAnalyticsLoaded] = useState<boolean>(false);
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

  const fetchAnalytics = useCallback(async () => {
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

      const params = new URLSearchParams();
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      const query = params.toString();

      const [inqRes, fbRes] = await Promise.all([
        fetch(`/api/inquiries/analytics${query ? `?${query}` : ''}`, {
          headers,
          signal: controller.signal,
        }),
        fetch(`/api/feedback/summary${query ? `?${query}` : ''}`, {
          headers,
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (inqRes.status === 401 || fbRes.status === 401) {
        await onSessionExpired();
        return;
      }

      if (inqRes.status === 403 || fbRes.status === 403) {
        onForbidden();
        throw new Error('Administrator authorization is required to view operational analytics.');
      }

      if (inqRes.status === 429 || fbRes.status === 429) {
        throw new Error('Analytics API rate limit reached. Please retry in a moment.');
      }

      if (!inqRes.ok) {
        const errBody = await inqRes.json().catch(() => ({}));
        setAnalyticsLoaded(false);
        throw new Error(
          errBody.detail || errBody.error || `Inquiry analytics failed: HTTP ${inqRes.status}`
        );
      }

      if (!fbRes.ok) {
        const errBody = await fbRes.json().catch(() => ({}));
        setAnalyticsLoaded(false);
        throw new Error(
          errBody.detail || errBody.error || `Feedback analytics failed: HTTP ${fbRes.status}`
        );
      }

      const inqData = (await inqRes.json()) as InquiryAnalyticsResponse;
      const fbData = (await fbRes.json()) as FeedbackSummaryResponse;

      if (controller.signal.aborted || !isMountedRef.current) return;

      setInquiryAnalytics(inqData);
      setFeedbackSummary({
        ...fbData,
        satisfactionPercentage:
          typeof fbData.satisfactionPercentage === 'number'
            ? fbData.satisfactionPercentage
            : computeSatisfactionPercentage(fbData.positive, fbData.total),
      });
      setAnalyticsLoaded(true);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setAnalyticsLoaded(false);
        setError(err instanceof Error ? err.message : 'Unable to load hotel analytics.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [accessToken, dateFrom, dateTo, onForbidden, onSessionExpired]);

  useEffect(() => {
    setLoading(true);
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const inquiryDaily = inquiryAnalytics.dailyTrends || [];
  const maxInquiryDay = inquiryDaily.reduce((max, d) => Math.max(max, d.total), 0);

  const feedbackDaily = feedbackSummary.dailyTrends || [];
  const maxFeedbackDay = feedbackDaily.reduce((max, d) => Math.max(max, d.total), 0);

  const ratingBuckets = feedbackSummary.ratingDistribution || [
    { rating: 5, count: 0, percentage: 0 },
    { rating: 4, count: 0, percentage: 0 },
    { rating: 3, count: 0, percentage: 0 },
    { rating: 2, count: 0, percentage: 0 },
    { rating: 1, count: 0, percentage: 0 },
  ];

  const satisfactionPct =
    typeof feedbackSummary.satisfactionPercentage === 'number'
      ? feedbackSummary.satisfactionPercentage
      : computeSatisfactionPercentage(feedbackSummary.positive, feedbackSummary.total);

  return (
    <div className="space-y-6" data-testid="admin-analytics-section">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
            Operations &amp; AI Concierge Analytics
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mt-1">
            Full SQLite database aggregations across all stored inquiries and guest feedback records. Confirmed inquiries reflect Front Desk confirmation only (not room occupancy or revenue).
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setRefreshing(true);
            void fetchAnalytics();
          }}
          disabled={refreshing || loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Analytics'}</span>
        </button>
      </div>

      {/* Shared Date Range Filters */}
      <section aria-label="Analytics date range filter" className="bg-white rounded-xl p-4 border border-gray-200 shadow-xs space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1F3A5F]">
            <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
            <span>Date Range Scope</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#F8FAFC] border border-gray-200 text-gray-600">
              <Info aria-hidden="true" className="w-3 h-3 text-[#B08D57]" />
              {analyticsLoaded
                ? `Complete SQLite dataset (${inquiryAnalytics.totalInquiries} inquiries · ${feedbackSummary.total} feedback)`
                : 'Complete SQLite dataset (metrics unavailable)'}
            </span>
          </div>
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1F3A5F] hover:text-[#B08D57] cursor-pointer"
            >
              <RotateCcw aria-hidden="true" className="w-3 h-3" />
              Reset Range
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          <div>
            <label htmlFor="analytics-date-from" className="block text-[11px] font-medium text-gray-600 mb-1">
              From Date
            </label>
            <input
              id="analytics-date-from"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            />
          </div>

          <div>
            <label htmlFor="analytics-date-to" className="block text-[11px] font-medium text-gray-600 mb-1">
              To Date
            </label>
            <input
              id="analytics-date-to"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#B08D57]"
            />
          </div>
        </div>
      </section>

      {/* Error State */}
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
            onClick={() => void fetchAnalytics()}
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
          <p className="text-xs text-gray-600">Aggregating database analytics...</p>
        </div>
      ) : !analyticsLoaded ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center text-xs text-gray-500">
          Analytics metrics are unavailable while the backend request is failing.
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Inquiry Trends Over Time + 2. Inquiry Status Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Inquiry Trends */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    Inquiry Trends Over Time
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Daily inquiry volume across {inquiryAnalytics.totalInquiries} stored record{inquiryAnalytics.totalInquiries === 1 ? '' : 's'}
                  </p>
                </div>
                <TrendingUp aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>

              {inquiryDaily.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No inquiry records exist in this date range.
                </div>
              ) : (
                <div className="space-y-3">
                  <div
                    role="img"
                    aria-label={`Inquiry trends over ${inquiryDaily.length} days, peaking at ${maxInquiryDay} inquiries in a day, totaling ${inquiryAnalytics.totalInquiries} inquiries.`}
                    className="h-44 flex items-end gap-2 px-3 pt-4 pb-2 bg-[#F8FAFC] rounded-lg border border-gray-200 overflow-x-auto"
                  >
                    {inquiryDaily.map((d) => {
                      const heightPct = maxInquiryDay > 0 ? Math.max(8, Math.round((d.total / maxInquiryDay) * 100)) : 8;
                      return (
                        <div key={d.date} className="flex-1 min-w-[44px] flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[10px] font-bold text-[#1F3A5F]">{d.total}</span>
                          <div
                            style={{ height: `${heightPct}%` }}
                            title={`${d.date}: ${d.total} inquiries (${d.pending} pending, ${d.contacted} contacted, ${d.confirmed} confirmed, ${d.archived} archived)`}
                            className="w-full max-w-[36px] rounded-t-md bg-[#1F3A5F] hover:bg-[#B08D57] transition-colors"
                          />
                          <span className="text-[10px] text-gray-500 font-mono truncate max-w-full">
                            {d.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full text-[11px] text-left border-t border-gray-100">
                      <thead className="text-gray-500 uppercase">
                        <tr>
                          <th scope="col" className="py-1.5 pr-3">Date</th>
                          <th scope="col" className="py-1.5 pr-3">Total</th>
                          <th scope="col" className="py-1.5 pr-3">Pending</th>
                          <th scope="col" className="py-1.5 pr-3">Contacted</th>
                          <th scope="col" className="py-1.5 pr-3">Confirmed</th>
                          <th scope="col" className="py-1.5">Archived</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-gray-700">
                        {inquiryDaily.map((d) => (
                          <tr key={d.date}>
                            <td className="py-1.5 pr-3 font-mono">{d.date}</td>
                            <td className="py-1.5 pr-3 font-semibold text-[#1F3A5F]">{d.total}</td>
                            <td className="py-1.5 pr-3">{d.pending}</td>
                            <td className="py-1.5 pr-3">{d.contacted}</td>
                            <td className="py-1.5 pr-3">{d.confirmed}</td>
                            <td className="py-1.5">{d.archived}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>

            {/* Inquiry Status Distribution */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    Inquiry Status Distribution
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Share of inquiries by Front Desk workflow status
                  </p>
                </div>
                <BarChart3 aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
              </div>

              {inquiryAnalytics.totalInquiries === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No inquiry status records available for this period.
                </div>
              ) : (
                <div
                  role="img"
                  aria-label={`Inquiry status distribution across ${inquiryAnalytics.totalInquiries} inquiries: ${inquiryAnalytics.statusDistribution
                    .map((s) => `${s.label} ${s.count} (${s.percentage}%)`)
                    .join(', ')}.`}
                  className="space-y-3"
                >
                  {inquiryAnalytics.statusDistribution.map((item) => {
                    const barColor = STATUS_BAR_COLORS[item.key || 'other'] || 'bg-[#1F3A5F]';
                    return (
                      <div key={item.key || item.label} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#1F3A5F]">{item.label}</span>
                          <span className="font-mono text-gray-600">
                            {item.count} ({item.percentage.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                          <div
                            style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }}
                            className={`h-full rounded-full ${barColor}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          </div>

          {/* 3. Room Category Distribution + 4. Inquiry Type Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Room Category Distribution */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                  Room Category Inquiry Distribution
                </h2>
                <p className="text-[11px] text-gray-500">
                  Requested accommodation &amp; venue categories across all stored inquiries
                </p>
              </div>

              {inquiryAnalytics.roomDistribution.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No room category inquiries recorded in this range.
                </div>
              ) : (
                <div
                  role="img"
                  aria-label={`Room category distribution: ${inquiryAnalytics.roomDistribution
                    .map((r) => `${r.label} ${r.count} (${r.percentage}%)`)
                    .join(', ')}.`}
                  className="space-y-3"
                >
                  {inquiryAnalytics.roomDistribution.map((item) => (
                    <div key={item.roomId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#1F3A5F]">{item.label}</span>
                        <span className="font-mono text-gray-600">
                          {item.count} ({item.percentage.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }}
                          className="h-full rounded-full bg-[#B08D57]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Inquiry Type Distribution */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                  Inquiry Type Distribution
                </h2>
                <p className="text-[11px] text-gray-500">
                  Breakdown by stay booking inquiry, event venue, dining, or concierge request
                </p>
              </div>

              {inquiryAnalytics.inquiryTypeDistribution.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No inquiry types recorded in this range.
                </div>
              ) : (
                <div
                  role="img"
                  aria-label={`Inquiry type distribution: ${inquiryAnalytics.inquiryTypeDistribution
                    .map((t) => `${t.inquiryType} ${t.count} (${t.percentage}%)`)
                    .join(', ')}.`}
                  className="space-y-3"
                >
                  {inquiryAnalytics.inquiryTypeDistribution.map((item) => (
                    <div key={item.inquiryType} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#1F3A5F]">{item.inquiryType}</span>
                        <span className="font-mono text-gray-600">
                          {item.count} ({item.percentage.toFixed(1)}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                        <div
                          style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%` }}
                          className="h-full rounded-full bg-[#1F3A5F]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>

          {/* 5. AI Feedback Rating Distribution + 6. AI Feedback Trends Over Time */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Rating Distribution */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                    AI Feedback Rating Distribution
                  </h2>
                  <p className="text-[11px] text-gray-500">
                    Satisfaction: {satisfactionPct.toFixed(1)}% ({feedbackSummary.positive} positive / {feedbackSummary.total} total)
                  </p>
                </div>
              </div>

              {feedbackSummary.total === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No AI concierge feedback ratings recorded in this range. Satisfaction defaults safely to 0.0%.
                </div>
              ) : (
                <div
                  role="img"
                  aria-label={`AI feedback rating distribution across ${feedbackSummary.total} ratings with ${satisfactionPct.toFixed(1)}% satisfaction: ${ratingBuckets
                    .map((b) => `${b.rating} stars: ${b.count} (${b.percentage}%)`)
                    .join(', ')}.`}
                  className="space-y-3"
                >
                  {ratingBuckets.map((bucket) => {
                    const color =
                      bucket.rating >= 4
                        ? 'bg-emerald-600'
                        : bucket.rating === 3
                          ? 'bg-amber-500'
                          : 'bg-red-500';
                    return (
                      <div key={bucket.rating} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-[#1F3A5F]">
                            {bucket.rating} Star{bucket.rating > 1 ? 's' : ''}
                          </span>
                          <span className="font-mono text-gray-600">
                            {bucket.count} ({bucket.percentage.toFixed(1)}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-gray-100 overflow-hidden">
                          <div
                            style={{ width: `${Math.min(100, Math.max(0, bucket.percentage))}%` }}
                            className={`h-full rounded-full ${color}`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>

            {/* Feedback Trends Over Time */}
            <article className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs space-y-4">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#1F3A5F]">
                  AI Feedback Trends Over Time
                </h2>
                <p className="text-[11px] text-gray-500">
                  Daily positive vs. negative feedback count across {feedbackSummary.total} rating{feedbackSummary.total === 1 ? '' : 's'}
                </p>
              </div>

              {feedbackDaily.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500 bg-[#F8FAFC] rounded-lg border border-dashed border-gray-200">
                  No AI feedback timeline data exists for this date range.
                </div>
              ) : (
                <div className="space-y-3">
                  <div
                    role="img"
                    aria-label={`AI feedback daily trend over ${feedbackDaily.length} days totaling ${feedbackSummary.total} submissions.`}
                    className="h-44 flex items-end gap-2 px-3 pt-4 pb-2 bg-[#F8FAFC] rounded-lg border border-gray-200 overflow-x-auto"
                  >
                    {feedbackDaily.map((d) => {
                      const heightPct = maxFeedbackDay > 0 ? Math.max(8, Math.round((d.total / maxFeedbackDay) * 100)) : 8;
                      const posRatio = d.total > 0 ? Math.round((d.positive / d.total) * 100) : 0;
                      const neuRatio = d.total > 0 ? Math.round((d.neutral / d.total) * 100) : 0;
                      const negRatio = Math.max(0, 100 - posRatio - neuRatio);
                      return (
                        <div key={d.date} className="flex-1 min-w-[44px] flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[10px] font-bold text-[#1F3A5F]">{d.total}</span>
                          <div
                            style={{ height: `${heightPct}%` }}
                            title={`${d.date}: ${d.positive} positive, ${d.neutral} neutral, ${d.negative} negative`}
                            className="w-full max-w-[36px] rounded-t-md overflow-hidden flex flex-col justify-end bg-gray-200"
                          >
                            {negRatio > 0 && <div style={{ height: `${negRatio}%` }} className="w-full bg-red-500" />}
                            {neuRatio > 0 && <div style={{ height: `${neuRatio}%` }} className="w-full bg-amber-500" />}
                            {posRatio > 0 && <div style={{ height: `${posRatio}%` }} className="w-full bg-emerald-600" />}
                          </div>
                          <span className="text-[10px] text-gray-500 font-mono truncate max-w-full">
                            {d.date.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full text-[11px] text-left border-t border-gray-100">
                      <thead className="text-gray-500 uppercase">
                        <tr>
                          <th scope="col" className="py-1.5 pr-3">Date</th>
                          <th scope="col" className="py-1.5 pr-3">Total</th>
                          <th scope="col" className="py-1.5 pr-3 text-emerald-700">Positive</th>
                          <th scope="col" className="py-1.5 pr-3 text-amber-700">Neutral</th>
                          <th scope="col" className="py-1.5 text-red-700">Negative</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-gray-700">
                        {feedbackDaily.map((d) => (
                          <tr key={d.date}>
                            <td className="py-1.5 pr-3 font-mono">{d.date}</td>
                            <td className="py-1.5 pr-3 font-semibold text-[#1F3A5F]">{d.total}</td>
                            <td className="py-1.5 pr-3 text-emerald-700">{d.positive}</td>
                            <td className="py-1.5 pr-3 text-amber-700">{d.neutral}</td>
                            <td className="py-1.5 text-red-700">{d.negative}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </article>
          </div>
        </div>
      )}
    </div>
  );
}
