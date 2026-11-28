import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import {
  ShieldCheck,
  LogOut,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Archive,
  PhoneCall,
  Trash2,
  ChevronDown,
  ExternalLink,
  Loader2,
  AlertCircle,
  Calendar,
  User,
  Mail,
  Phone,
  Bed,
  Users,
  FileText,
} from 'lucide-react';

interface InquiryRecord {
  referenceId: string;
  receivedAt: string;
  fullName: string;
  email: string;
  phone?: string;
  checkInDate?: string;
  checkOutDate?: string;
  guests: number;
  roomId: string;
  inquiryType: string;
  message?: string;
  status: string;
  adminNotes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

interface InquiryStats {
  total: number;
  pending: number;
  confirmed: number;
  contacted: number;
  archived: number;
}

export function AdminDashboard() {
  const { user, session, signOut } = useAuth();
  const navigate = useNavigate();

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [stats, setStats] = useState<InquiryStats>({
    total: 0,
    pending: 0,
    confirmed: 0,
    contacted: 0,
    archived: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selected Inquiry for details / update modal
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRecord | null>(null);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  // Fetch Inquiries and Stats from backend using Bearer token
  const fetchData = useCallback(async () => {
    if (!session?.access_token) return;

    setError(null);
    try {
      const authHeader = {
        'Authorization': `Bearer ${session.access_token}`,
        'Accept': 'application/json',
      };

      // 1. Fetch Inquiries
      const inquiriesRes = await fetch('/api/inquiries?limit=200', {
        headers: authHeader,
      });

      if (!inquiriesRes.ok) {
        if (inquiriesRes.status === 401) {
          throw new Error('Your session has expired. Please sign in again.');
        }
        if (inquiriesRes.status === 403) {
          throw new Error('Access Denied (403): Administrator privileges required.');
        }
        throw new Error(`Failed to load inquiries: HTTP ${inquiriesRes.status}`);
      }

      const inquiriesData: InquiryRecord[] = await inquiriesRes.json();
      setInquiries(inquiriesData);

      // 2. Fetch Stats
      const statsRes = await fetch('/api/inquiries/stats', {
        headers: authHeader,
      });
      if (statsRes.ok) {
        const statsData: InquiryStats = await statsRes.json();
        setStats(statsData);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch admin data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Update Status
  const handleUpdateStatus = async (referenceId: string, newStatus: string) => {
    if (!session?.access_token) return;
    setActionInProgress(referenceId);
    setActionSuccess(null);
    setError(null);

    try {
      const res = await fetch(`/api/inquiries/${referenceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Update failed: HTTP ${res.status}`);
      }

      const updatedRecord: InquiryRecord = await res.json();
      setInquiries((prev) =>
        prev.map((item) => (item.referenceId === referenceId ? updatedRecord : item))
      );
      if (selectedInquiry?.referenceId === referenceId) {
        setSelectedInquiry(updatedRecord);
      }
      setActionSuccess(`Inquiry ${referenceId} marked as "${newStatus}".`);
      void fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error updating inquiry status.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Delete Inquiry
  const handleDeleteInquiry = async (referenceId: string) => {
    if (!session?.access_token) return;
    if (!window.confirm(`Are you sure you want to permanently delete inquiry ${referenceId}?`)) {
      return;
    }

    setActionInProgress(referenceId);
    setActionSuccess(null);
    setError(null);

    try {
      const res = await fetch(`/api/inquiries/${referenceId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
        },
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Delete failed: HTTP ${res.status}`);
      }

      setInquiries((prev) => prev.filter((item) => item.referenceId !== referenceId));
      if (selectedInquiry?.referenceId === referenceId) {
        setSelectedInquiry(null);
      }
      setActionSuccess(`Inquiry ${referenceId} was permanently deleted.`);
      void fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error deleting inquiry.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Filtered Inquiries
  const filteredInquiries = inquiries.filter((item) => {
    const matchesStatus =
      statusFilter === 'all' ||
      item.status.toLowerCase() === statusFilter.toLowerCase();

    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      item.referenceId.toLowerCase().includes(q) ||
      item.fullName.toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      (item.phone && item.phone.toLowerCase().includes(q)) ||
      item.inquiryType.toLowerCase().includes(q);

    return matchesStatus && matchesSearch;
  });

  const getStatusBadgeClass = (status: string) => {
    const s = status.toLowerCase();
    if (s.includes('pending')) {
      return 'bg-amber-100 text-amber-800 border-amber-300';
    }
    if (s.includes('confirm')) {
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    }
    if (s.includes('contact')) {
      return 'bg-blue-100 text-blue-800 border-blue-300';
    }
    return 'bg-gray-100 text-gray-700 border-gray-300';
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1B1F27] flex flex-col">
      {/* Top Admin Navbar */}
      <header className="bg-[#1F3A5F] border-b border-[#B08D57]/40 text-white sticky top-0 z-30 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-[#B08D57] flex items-center justify-center shadow-inner font-serif font-bold text-white text-base">
              G
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif font-bold tracking-wide text-white text-base">
                  The Grandora Hotel
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#B08D57]/30 text-[#E5C996] border border-[#B08D57]/60">
                  <ShieldCheck className="w-3 h-3 text-[#E5C996]" />
                  Administrator
                </span>
              </div>
              <p className="text-[11px] text-gray-300">Management & Reservation Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="hidden md:inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium text-gray-200 hover:text-white hover:bg-white/10 transition-colors"
            >
              <span>View Hotel Site</span>
              <ExternalLink className="w-3 h-3" />
            </Link>

            <div className="h-6 w-px bg-white/20 hidden md:block" />

            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-white truncate max-w-[180px]">
                {user?.user_metadata?.full_name || 'Administrator'}
              </p>
              <p className="text-[10px] text-gray-300 truncate max-w-[180px]">
                {user?.email}
              </p>
            </div>

            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/admin/login?logged_out=true', { replace: true });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600/80 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full space-y-6">
        {/* Admin Account Information Card */}
        <div className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-[#1F3A5F] border-2 border-[#B08D57] flex items-center justify-center text-white text-lg font-serif font-bold shrink-0">
              {user?.user_metadata?.full_name?.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || 'A'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm text-[#1F3A5F]">
                  {user?.user_metadata?.full_name || 'Grandora Administrator'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Verified Admin Role
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                {user?.email} · UUID: <code className="font-mono text-gray-700 text-[11px]">{user?.id}</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-gray-500 border-t md:border-t-0 pt-3 md:pt-0 border-gray-100">
            <div>
              <span className="text-[10px] text-gray-400 uppercase font-semibold block">Session Started</span>
              <span className="font-medium text-gray-700">
                {user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Active'}
              </span>
            </div>
            <div className="h-7 w-px bg-gray-200" />
            <div>
              <span className="text-[10px] text-gray-400 uppercase font-semibold block">RBAC Scope</span>
              <span className="font-medium text-emerald-700 font-mono text-[11px]">app_metadata.role: admin</span>
            </div>
          </div>
        </div>

        {/* Page Title & Refresh */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
              Inquiry Management Console
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-1">
              Review, confirm, and update guest reservation and service inquiries.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                void fetchData();
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh Records'}</span>
            </button>
          </div>
        </div>

        {/* Notifications */}
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Security / Data Error</p>
              <p className="text-xs mt-0.5">{error}</p>
            </div>
          </div>
        )}

        {actionSuccess && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
            <div className="flex items-center justify-between text-gray-500 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Total Inquiries</span>
              <FileText className="w-4 h-4 text-[#B08D57]" />
            </div>
            <div className="font-serif text-3xl font-bold text-[#1F3A5F]">
              {loading ? '—' : stats.total}
            </div>
            <p className="text-[11px] text-gray-400 mt-1">All logged records</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-amber-200 shadow-xs bg-amber-50/30">
            <div className="flex items-center justify-between text-amber-700 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Pending Confirmation</span>
              <Clock className="w-4 h-4 text-amber-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-amber-700">
              {loading ? '—' : stats.pending}
            </div>
            <p className="text-[11px] text-amber-600/80 mt-1">Requires front desk follow-up</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-xs bg-emerald-50/30">
            <div className="flex items-center justify-between text-emerald-700 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Confirmed</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-emerald-700">
              {loading ? '—' : stats.confirmed}
            </div>
            <p className="text-[11px] text-emerald-600/80 mt-1">Acknowledged bookings</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-blue-200 shadow-xs bg-blue-50/30">
            <div className="flex items-center justify-between text-blue-700 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Contacted / Reviewed</span>
              <PhoneCall className="w-4 h-4 text-blue-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-blue-700">
              {loading ? '—' : stats.contacted}
            </div>
            <p className="text-[11px] text-blue-600/80 mt-1">Guest reached by phone/email</p>
          </div>
        </div>

        {/* Filter and Search Bar */}
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All' },
              { id: 'pending confirmation', label: 'Pending' },
              { id: 'confirmed', label: 'Confirmed' },
              { id: 'contacted', label: 'Contacted' },
              { id: 'archived', label: 'Archived' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#1F3A5F] text-white shadow-xs'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative min-w-[260px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reference, guest name, email..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 focus:outline-none focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]"
            />
          </div>
        </div>

        {/* Inquiries Table */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {loading ? (
            <div className="py-20 text-center">
              <Loader2 className="w-8 h-8 text-[#B08D57] animate-spin mx-auto mb-3" />
              <p className="text-sm text-gray-600 font-medium">Loading inquiries from backend...</p>
            </div>
          ) : filteredInquiries.length === 0 ? (
            <div className="py-20 text-center text-gray-500">
              <Filter className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-medium">No inquiries found matching your filters.</p>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setSearchQuery('');
                }}
                className="mt-3 text-xs text-[#B08D57] hover:underline font-semibold cursor-pointer"
              >
                Clear all filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F9FA] border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Ref ID</th>
                    <th className="py-3 px-4">Guest Info</th>
                    <th className="py-3 px-4">Room & Dates</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Received</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredInquiries.map((inquiry) => {
                    const isBusy = actionInProgress === inquiry.referenceId;
                    return (
                      <tr
                        key={inquiry.referenceId}
                        className="hover:bg-gray-50/70 transition-colors"
                      >
                        {/* Ref ID */}
                        <td className="py-3.5 px-4 font-mono font-bold text-[#1F3A5F]">
                          {inquiry.referenceId}
                        </td>

                        {/* Guest */}
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-gray-900">{inquiry.fullName}</p>
                          <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 text-gray-400" />
                            <span>{inquiry.email}</span>
                          </p>
                          {inquiry.phone && (
                            <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                              <Phone className="w-3 h-3 text-gray-400" />
                              <span>{inquiry.phone}</span>
                            </p>
                          )}
                        </td>

                        {/* Room & Dates */}
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[#1F3A5F] capitalize">
                            {inquiry.roomId?.replace(/-/g, ' ')}
                          </p>
                          {inquiry.checkInDate && inquiry.checkOutDate ? (
                            <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                              <Calendar className="w-3 h-3 text-gray-400" />
                              <span>
                                {inquiry.checkInDate} &rarr; {inquiry.checkOutDate}
                              </span>
                            </p>
                          ) : (
                            <p className="text-gray-400 italic">Dates not specified</p>
                          )}
                          <p className="text-gray-400 mt-0.5">
                            {inquiry.guests} Guest{inquiry.guests > 1 ? 's' : ''} · {inquiry.inquiryType}
                          </p>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold border ${getStatusBadgeClass(
                              inquiry.status
                            )}`}
                          >
                            {inquiry.status}
                          </span>
                        </td>

                        {/* Received */}
                        <td className="py-3.5 px-4 text-gray-500">
                          {new Date(inquiry.receivedAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedInquiry(inquiry)}
                              className="px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-100 transition-colors font-medium cursor-pointer"
                            >
                              Details
                            </button>

                            {inquiry.status.toLowerCase() !== 'confirmed' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleUpdateStatus(inquiry.referenceId, 'Confirmed')
                                }
                                className="px-2.5 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors font-medium cursor-pointer disabled:opacity-50"
                              >
                                Confirm
                              </button>
                            )}

                            {inquiry.status.toLowerCase() !== 'contacted' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleUpdateStatus(inquiry.referenceId, 'Contacted')
                                }
                                className="px-2.5 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors font-medium cursor-pointer disabled:opacity-50"
                              >
                                Contacted
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteInquiry(inquiry.referenceId)}
                              className="p-1.5 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                              title="Delete inquiry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Inquiry Detail Modal */}
      {selectedInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-gray-200">
            <div className="flex items-start justify-between pb-4 border-b border-gray-200">
              <div>
                <span className="text-[11px] font-mono font-bold text-[#B08D57]">
                  {selectedInquiry.referenceId}
                </span>
                <h3 className="font-serif text-xl font-bold text-[#1F3A5F]">
                  Inquiry Details
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInquiry(null)}
                className="text-gray-400 hover:text-gray-700 p-1"
              >
                &times;
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-gray-700">
              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <p className="font-semibold text-gray-900 text-sm">{selectedInquiry.fullName}</p>
                <p className="text-gray-600 mt-0.5">Email: {selectedInquiry.email}</p>
                {selectedInquiry.phone && <p className="text-gray-600">Phone: {selectedInquiry.phone}</p>}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-400 uppercase text-[10px] font-semibold">Room Requested</span>
                  <p className="font-medium text-gray-900 capitalize mt-0.5">
                    {selectedInquiry.roomId?.replace(/-/g, ' ')}
                  </p>
                </div>
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-400 uppercase text-[10px] font-semibold">Guests & Type</span>
                  <p className="font-medium text-gray-900 mt-0.5">
                    {selectedInquiry.guests} Guest{selectedInquiry.guests > 1 ? 's' : ''} ({selectedInquiry.inquiryType})
                  </p>
                </div>
              </div>

              {selectedInquiry.checkInDate && (
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-400 uppercase text-[10px] font-semibold">Dates of Stay</span>
                  <p className="font-medium text-gray-900 mt-0.5">
                    {selectedInquiry.checkInDate} to {selectedInquiry.checkOutDate || 'TBD'}
                  </p>
                </div>
              )}

              {selectedInquiry.message && (
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-gray-400 uppercase text-[10px] font-semibold">Guest Special Request</span>
                  <p className="text-gray-800 mt-1 leading-relaxed whitespace-pre-wrap">
                    "{selectedInquiry.message}"
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="font-semibold text-gray-600">Current Status:</span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusBadgeClass(selectedInquiry.status)}`}>
                  {selectedInquiry.status}
                </span>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleUpdateStatus(selectedInquiry.referenceId, 'Confirmed')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs cursor-pointer"
                >
                  Mark Confirmed
                </button>
                <button
                  type="button"
                  onClick={() => void handleUpdateStatus(selectedInquiry.referenceId, 'Contacted')}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs cursor-pointer"
                >
                  Mark Contacted
                </button>
                <button
                  type="button"
                  onClick={() => void handleUpdateStatus(selectedInquiry.referenceId, 'Archived')}
                  className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-100 text-gray-700 font-medium text-xs cursor-pointer"
                >
                  Archive
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedInquiry(null)}
                className="px-3 py-1.5 rounded-lg text-gray-600 hover:bg-gray-100 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
