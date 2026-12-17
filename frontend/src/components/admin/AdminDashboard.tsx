import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.ts';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';
import { formatHumanReadableDate, formatRoomDisplayName } from '../../lib/inquiryValidation.ts';
import {
  ShieldCheck,
  LogOut,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Archive,
  RotateCcw,
  PhoneCall,
  ExternalLink,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Calendar,
  Mail,
  Phone,
  FileText,
  Sparkles,
  X,
  MessageSquare,
  BarChart3,
  BookOpen,
  ClipboardList,
  Activity,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { AdminFeedbackSection } from './AdminFeedbackSection.tsx';
import { AdminAnalyticsSection } from './AdminAnalyticsSection.tsx';
import { AdminKnowledgeSection } from './AdminKnowledgeSection.tsx';
import { AdminAuditLogsSection } from './AdminAuditLogsSection.tsx';
import { AdminSystemHealthSection } from './AdminSystemHealthSection.tsx';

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
  assignedStaff?: string;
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

interface PendingStatusConfirmation {
  referenceId: string;
  guestName: string;
  currentStatus: string;
  nextStatus: 'Confirmed' | 'Contacted' | 'Archived' | 'Pending Confirmation';
  actionTitle: string;
  actionDescription: string;
}

type AdminSectionId = 'inquiries' | 'feedback' | 'analytics' | 'knowledge' | 'audit' | 'health';

const ADMIN_NAV_ITEMS: Array<{
  id: AdminSectionId;
  label: string;
  icon: typeof FileText;
}> = [
  { id: 'inquiries', label: 'Inquiries', icon: FileText },
  { id: 'feedback', label: 'AI Feedback', icon: MessageSquare },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
  { id: 'audit', label: 'Audit Logs', icon: ClipboardList },
  { id: 'health', label: 'System Health', icon: Activity },
];

const PAGE_SIZE = 10;

export function AdminDashboard() {
  useDocumentMeta({
    title: 'Admin Inquiry Console — The Grandora Hotel',
    description:
      'Authorized Grandora Hotel management console for reviewing, filtering, updating, archiving, and restoring guest inquiries.',
    canonicalPath: '/admin',
  });

  const { user, session, signOut, expireSession } = useAuth();
  const navigate = useNavigate();

  const [inquiries, setInquiries] = useState<InquiryRecord[]>([]);
  const [recentInquiries, setRecentInquiries] = useState<InquiryRecord[]>([]);
  const [totalMatching, setTotalMatching] = useState<number>(0);
  const [stats, setStats] = useState<InquiryStats | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forbiddenDenied, setForbiddenDenied] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Server-side filters, sorting, and pagination
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [roomFilter, setRoomFilter] = useState<string>('all');
  const [inquiryTypeFilter, setInquiryTypeFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'checkin' | 'status' | 'name'>('newest');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  // Selected Inquiry details modal & notes
  const [selectedInquiry, setSelectedInquiry] = useState<InquiryRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [modalNotes, setModalNotes] = useState<string>('');
  const [modalStaff, setModalStaff] = useState<string>('');

  // Action lock & confirmation modal
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<PendingStatusConfirmation | null>(null);
  const [activeSection, setActiveSection] = useState<AdminSectionId>('inquiries');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const isMountedRef = useRef(true);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const actionInFlightRef = useRef<string | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const detailModalRef = useRef<HTMLDivElement | null>(null);
  const confirmDialogRef = useRef<HTMLDivElement | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);
  const confirmTriggerRef = useRef<HTMLElement | null>(null);

  useFocusTrap(Boolean(selectedInquiry) && !confirmDialog, detailModalRef);
  useFocusTrap(Boolean(confirmDialog), confirmDialogRef);
  useFocusTrap(mobileSidebarOpen, sidebarRef);

  const closeDetailModal = useCallback(() => {
    detailAbortRef.current?.abort();
    setSelectedInquiry(null);
    requestAnimationFrame(() => detailTriggerRef.current?.focus());
  }, []);

  const closeConfirmDialog = useCallback(() => {
    setConfirmDialog(null);
    requestAnimationFrame(() => confirmTriggerRef.current?.focus());
  }, []);

  const closeMobileSidebar = useCallback(() => {
    setMobileSidebarOpen(false);
    requestAnimationFrame(() => mobileMenuButtonRef.current?.focus());
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      fetchAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, []);

  const prevAdminIdRef = useRef<string | null>(user?.id ?? null);

  // Security isolation: clear previous inquiry/modal/tab state on account switch or logout
  useEffect(() => {
    const currentId = user?.id ?? null;
    const prevId = prevAdminIdRef.current;
    if (prevId !== currentId) {
      prevAdminIdRef.current = currentId;
      if (prevId !== null) {
        fetchAbortRef.current?.abort();
        detailAbortRef.current?.abort();
        actionInFlightRef.current = null;
        setInquiries([]);
        setRecentInquiries([]);
        setTotalMatching(0);
        setStats(null);
        setSelectedInquiry(null);
        setConfirmDialog(null);
        setModalNotes('');
        setModalStaff('');
        setActionSuccess(null);
        setError(null);
        setForbiddenDenied(false);
        setActiveSection('inquiries');
      }
    }
  }, [user?.id]);

  useEffect(() => {
    if (selectedInquiry) {
      setModalNotes(selectedInquiry.adminNotes || '');
      setModalStaff(selectedInquiry.assignedStaff || '');
    }
  }, [selectedInquiry]);

  const handleSessionExpired = useCallback(async () => {
    if (expireSession) {
      await expireSession();
    } else {
      await signOut();
    }
    if (isMountedRef.current) {
      navigate('/admin/login?redirect=%2Fadmin&reason=session_expired', { replace: true });
    }
  }, [expireSession, signOut, navigate]);

  const handleForbidden = useCallback(() => {
    if (isMountedRef.current) {
      setForbiddenDenied(true);
    }
  }, []);

  // Escape key closes confirmation dialog first, then detail modal, then mobile sidebar drawer
  useEffect(() => {
    if (!confirmDialog && !selectedInquiry && !mobileSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) {
          if (!actionInFlightRef.current) {
            closeConfirmDialog();
          }
        } else if (selectedInquiry) {
          closeDetailModal();
        } else if (mobileSidebarOpen) {
          closeMobileSidebar();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, selectedInquiry, mobileSidebarOpen, closeConfirmDialog, closeDetailModal, closeMobileSidebar]);

  const getSortParams = useCallback((): { sort_by: string; sort_order: string } => {
    switch (sortBy) {
      case 'oldest':
        return { sort_by: 'receivedAt', sort_order: 'asc' };
      case 'checkin':
        return { sort_by: 'checkInDate', sort_order: 'asc' };
      case 'status':
        return { sort_by: 'status', sort_order: 'asc' };
      case 'name':
        return { sort_by: 'fullName', sort_order: 'asc' };
      case 'newest':
      default:
        return { sort_by: 'receivedAt', sort_order: 'desc' };
    }
  }, [sortBy]);

  // Fetch Inquiries (server-paginated), Stats, and Recent Inquiries
  const fetchData = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setLoading(false);
      return;
    }

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError('Start date ("From") cannot be after end date ("To").');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    fetchAbortRef.current?.abort();
    const controller = new AbortController();
    fetchAbortRef.current = controller;

    setError(null);
    setForbiddenDenied(false);

    try {
      const authHeader = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      };

      const { sort_by, sort_order } = getSortParams();
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String((page - 1) * PAGE_SIZE),
        sort_by,
        sort_order,
      });

      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (roomFilter !== 'all') params.set('room', roomFilter);
      if (inquiryTypeFilter !== 'all') params.set('inquiryType', inquiryTypeFilter);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const [inquiriesRes, statsRes, recentRes] = await Promise.all([
        fetch(`/api/inquiries?${params.toString()}`, {
          headers: authHeader,
          signal: controller.signal,
        }),
        fetch('/api/inquiries/stats', {
          headers: authHeader,
          signal: controller.signal,
        }),
        fetch('/api/inquiries?limit=3&sort_by=receivedAt&sort_order=desc', {
          headers: authHeader,
          signal: controller.signal,
        }),
      ]);

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (inquiriesRes.status === 401 || statsRes.status === 401) {
        await handleSessionExpired();
        return;
      }

      if (inquiriesRes.status === 403 || statsRes.status === 403) {
        setForbiddenDenied(true);
        setInquiries([]);
        setStats(null);
        setTotalMatching(0);
        setError('Access Denied (HTTP 403): Administrator privileges are required to manage inquiries.');
        return;
      }

      if (!inquiriesRes.ok) {
        const errBody = await inquiriesRes.json().catch(() => ({}));
        setStats(null);
        throw new Error(
          errBody.detail || errBody.error || `Failed to load inquiries: HTTP ${inquiriesRes.status}`
        );
      }

      const inquiriesData = (await inquiriesRes.json()) as InquiryRecord[];
      const headerTotal = inquiriesRes.headers.get('X-Total-Count');
      const parsedTotal =
        headerTotal !== null && /^\d+$/.test(headerTotal.trim())
          ? Number(headerTotal.trim())
          : inquiriesData.length;

      if (!isMountedRef.current) return;
      setInquiries(Array.isArray(inquiriesData) ? inquiriesData : []);
      setTotalMatching(parsedTotal);

      if (statsRes.ok) {
        const statsData = (await statsRes.json()) as InquiryStats;
        setStats(statsData);
      } else {
        setStats(null);
        const statsErrBody = await statsRes.json().catch(() => ({}));
        setError(
          statsErrBody.detail ||
            statsErrBody.error ||
            `Failed to load inquiry statistics: HTTP ${statsRes.status}`
        );
      }

      if (recentRes.ok) {
        const recentData = (await recentRes.json()) as InquiryRecord[];
        setRecentInquiries(Array.isArray(recentData) ? recentData.slice(0, 3) : []);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Failed to fetch admin data.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [
    session?.access_token,
    page,
    statusFilter,
    roomFilter,
    inquiryTypeFilter,
    dateFrom,
    dateTo,
    searchQuery,
    getSortParams,
    handleSessionExpired,
  ]);

  useEffect(() => {
    void fetchData();
    return () => {
      fetchAbortRef.current?.abort();
    };
  }, [fetchData]);

  const handleResetFilters = () => {
    setStatusFilter('all');
    setRoomFilter('all');
    setInquiryTypeFilter('all');
    setDateFrom('');
    setDateTo('');
    setSortBy('newest');
    setSearchQuery('');
    setPage(1);
    setError(null);
  };

  const hasActiveFilters =
    statusFilter !== 'all' ||
    roomFilter !== 'all' ||
    inquiryTypeFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    sortBy !== 'newest' ||
    Boolean(searchQuery.trim());

  // Execute verified status update (called directly for Contacted or after confirmation dialog)
  const executeStatusUpdate = async (referenceId: string, newStatus: string) => {
    const token = session?.access_token;
    if (!token || actionInFlightRef.current) return;

    actionInFlightRef.current = referenceId;
    setActionInProgress(referenceId);
    setActionSuccess(null);
    setError(null);

    try {
      const res = await fetch(`/api/inquiries/${encodeURIComponent(referenceId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });

      if (!isMountedRef.current) return;

      if (res.status === 401) {
        await handleSessionExpired();
        return;
      }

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
      setActionSuccess(`Inquiry ${referenceId} updated to "${newStatus}".`);
      setConfirmDialog(null);
      requestAnimationFrame(() => confirmTriggerRef.current?.focus());
      await fetchData();
    } catch (err) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Error updating inquiry status.');
      }
    } finally {
      actionInFlightRef.current = null;
      if (isMountedRef.current) {
        setActionInProgress(null);
      }
    }
  };

  const requestSensitiveStatusChange = (
    inquiry: InquiryRecord,
    nextStatus: 'Confirmed' | 'Contacted' | 'Archived' | 'Pending Confirmation',
    triggerEl?: HTMLElement | null
  ) => {
    // Prevent switching target inquiry or dispatching duplicate dialogs while confirmation/processing is active
    if (confirmDialog || actionInProgress || actionInFlightRef.current) return;
    if (inquiry.status.toLowerCase() === nextStatus.toLowerCase()) return;

    if (triggerEl) {
      confirmTriggerRef.current = triggerEl;
    }

    if (nextStatus === 'Archived') {
      setConfirmDialog({
        referenceId: inquiry.referenceId,
        guestName: inquiry.fullName,
        currentStatus: inquiry.status,
        nextStatus: 'Archived',
        actionTitle: 'Archive Guest Inquiry',
        actionDescription:
          'Archiving removes this inquiry from active review filters while preserving the record and ownership history.',
      });
      return;
    }

    if (nextStatus === 'Pending Confirmation') {
      setConfirmDialog({
        referenceId: inquiry.referenceId,
        guestName: inquiry.fullName,
        currentStatus: inquiry.status,
        nextStatus: 'Pending Confirmation',
        actionTitle: 'Restore Archived Inquiry',
        actionDescription:
          'Restore this archived inquiry to "Pending Confirmation" so Front Desk staff can review it again.',
      });
      return;
    }

    if (nextStatus === 'Contacted') {
      setConfirmDialog({
        referenceId: inquiry.referenceId,
        guestName: inquiry.fullName,
        currentStatus: inquiry.status,
        nextStatus: 'Contacted',
        actionTitle: 'Mark Inquiry Contacted',
        actionDescription:
          'Confirm that Front Desk staff have contacted the guest regarding availability or inquiry details.',
      });
      return;
    }

    setConfirmDialog({
      referenceId: inquiry.referenceId,
      guestName: inquiry.fullName,
      currentStatus: inquiry.status,
      nextStatus: 'Confirmed',
      actionTitle: 'Confirm Guest Inquiry',
      actionDescription:
        'Mark this inquiry as Confirmed to record written Front Desk confirmation (no online payment is charged).',
    });
  };

  // Inspect single inquiry from backend endpoint for freshest details & ownership verification
  const handleOpenDetails = async (inquiry: InquiryRecord, triggerEl?: HTMLElement | null) => {
    if (triggerEl) {
      detailTriggerRef.current = triggerEl;
    }
    setSelectedInquiry(inquiry);
    const token = session?.access_token;
    if (!token) return;

    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    setDetailLoading(true);

    try {
      const res = await fetch(`/api/inquiries/${encodeURIComponent(inquiry.referenceId)}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (res.status === 401) {
        await handleSessionExpired();
        return;
      }

      if (res.ok) {
        const fresh = (await res.json()) as InquiryRecord;
        if (isMountedRef.current) {
          setSelectedInquiry(fresh);
        }
      }
    } catch {
      // Keep base row record rendered cleanly if refresh fails
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setDetailLoading(false);
      }
    }
  };

  // Save internal notes & staff assignment
  const handleSaveNotes = async (referenceId: string) => {
    const token = session?.access_token;
    if (!token || actionInFlightRef.current) return;

    actionInFlightRef.current = referenceId;
    setActionInProgress(referenceId);
    setActionSuccess(null);
    setError(null);

    try {
      const res = await fetch(`/api/inquiries/${encodeURIComponent(referenceId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          adminNotes: modalNotes.trim(),
          assignedStaff: modalStaff.trim(),
        }),
      });

      if (!isMountedRef.current) return;

      if (res.status === 401) {
        await handleSessionExpired();
        return;
      }

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.detail || `Save failed: HTTP ${res.status}`);
      }

      const updatedRecord: InquiryRecord = await res.json();
      setInquiries((prev) =>
        prev.map((item) => (item.referenceId === referenceId ? updatedRecord : item))
      );
      setSelectedInquiry(updatedRecord);
      setActionSuccess(`Saved front-desk notes for ${referenceId}.`);
    } catch (err) {
      if (isMountedRef.current) {
        setError(err instanceof Error ? err.message : 'Error saving inquiry notes.');
      }
    } finally {
      actionInFlightRef.current = null;
      if (isMountedRef.current) {
        setActionInProgress(null);
      }
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalMatching / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);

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

  const currentSectionLabel =
    ADMIN_NAV_ITEMS.find((item) => item.id === activeSection)?.label || 'Administrator Console';

  const handleSelectSection = (sectionId: AdminSectionId) => {
    setActiveSection(sectionId);
    setMobileSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1B1F27] flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#1F3A5F] focus:text-white focus:border focus:border-[#E5C996] focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={closeMobileSidebar}
        />
      )}

      {/* Collapsible Administrator Sidebar & Mobile Drawer */}
      <aside
        id="admin-sidebar"
        ref={sidebarRef}
        aria-label="Administrator console sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-[#1F3A5F] text-white border-r border-[#B08D57]/40 shadow-xl transition-all duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 ${
          mobileSidebarOpen ? 'translate-x-0 w-72' : '-translate-x-full lg:translate-x-0'
        } ${sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'}`}
      >
        {/* Sidebar Header: Brand + Collapse/Close controls */}
        <div className="h-16 px-3.5 border-b border-white/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/assets/grandora-crest-clean.png"
              alt="The Grandora Hotel Crest"
              className="h-8 w-auto object-contain shrink-0"
            />
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:sr-only' : ''}`}>
              <p className="font-serif font-bold tracking-wide text-white text-sm truncate">
                The Grandora Hotel
              </p>
              <p className="text-[10px] uppercase tracking-widest text-[#E5C996] truncate">
                Admin Console
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((prev) => !prev)}
            aria-expanded={!sidebarCollapsed}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996]"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen aria-hidden="true" className="w-4 h-4 text-[#E5C996]" />
            ) : (
              <PanelLeftClose aria-hidden="true" className="w-4 h-4 text-[#E5C996]" />
            )}
          </button>

          <button
            type="button"
            onClick={closeMobileSidebar}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996]"
          >
            <X aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin console sections" className="flex-1 overflow-y-auto px-2.5 py-4">
          <div
            role="tablist"
            aria-orientation="vertical"
            aria-label="Administrator dashboard views"
            className="space-y-1.5"
          >
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isSelected = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-current={isSelected ? 'page' : undefined}
                  title={item.label}
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996] ${
                    sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
                  } ${
                    isSelected
                      ? 'bg-[#B08D57]/25 text-white border border-[#E5C996]/60 shadow-xs'
                      : 'text-white/80 hover:text-white hover:bg-white/10 border border-transparent'
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className={`w-4 h-4 shrink-0 ${isSelected ? 'text-[#E5C996]' : 'text-[#E5C996]/80'}`}
                  />
                  <span className={`truncate ${sidebarCollapsed ? 'lg:sr-only' : ''}`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Sidebar Footer: Quick Links, Admin Profile & Sign Out */}
        <div className="p-3 border-t border-white/15 space-y-2.5 shrink-0 bg-[#182E4D]">
          <div className={`flex items-center gap-2.5 ${sidebarCollapsed ? 'lg:justify-center' : ''}`}>
            <div className="w-8 h-8 rounded-full bg-[#1F3A5F] border border-[#E5C996] flex items-center justify-center text-white text-xs font-serif font-bold shrink-0">
              {user?.user_metadata?.full_name?.charAt(0).toUpperCase() ||
                user?.email?.charAt(0).toUpperCase() ||
                'A'}
            </div>
            <div className={`min-w-0 ${sidebarCollapsed ? 'lg:sr-only' : ''}`}>
              <p className="text-xs font-semibold text-white truncate">
                {user?.user_metadata?.full_name || 'Grandora Administrator'}
              </p>
              <p className="text-[11px] text-white/75 truncate">{user?.email}</p>
            </div>
          </div>

          <div className={`flex flex-col gap-1.5 ${sidebarCollapsed ? 'lg:items-center' : ''}`}>
            <Link
              to="/dashboard"
              title="Guest Portal"
              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996] ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
              }`}
            >
              <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996] shrink-0" />
              <span className={sidebarCollapsed ? 'lg:sr-only' : ''}>Guest Portal</span>
            </Link>

            <Link
              to="/"
              title="View Hotel Site"
              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-white/85 hover:text-white hover:bg-white/10 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996] ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2' : ''
              }`}
            >
              <ExternalLink aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996] shrink-0" />
              <span className={sidebarCollapsed ? 'lg:sr-only' : ''}>View Hotel Site</span>
            </Link>

            <button
              type="button"
              title="Sign Out"
              onClick={async () => {
                await signOut();
                navigate('/admin/login?logged_out=true', { replace: true });
              }}
              className={`w-full inline-flex items-center gap-2 px-2.5 py-2 rounded-md bg-red-600/90 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996] ${
                sidebarCollapsed ? 'lg:justify-center lg:px-2' : 'justify-center'
              }`}
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span className={sidebarCollapsed ? 'lg:sr-only' : ''}>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="bg-white border-b border-gray-200 sticky top-0 z-30 shadow-xs">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                ref={mobileMenuButtonRef}
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-expanded={mobileSidebarOpen}
                aria-controls="admin-sidebar"
                aria-label="Open admin navigation"
                className="lg:hidden p-2 rounded-md border border-gray-300 text-[#1F3A5F] hover:bg-gray-100 cursor-pointer shrink-0"
              >
                <Menu aria-hidden="true" className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-serif font-bold tracking-wide text-[#1F3A5F] text-sm sm:text-base truncate">
                    {currentSectionLabel}
                  </span>
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FFF7E6] text-[#744210] border border-[#E3B35A] shrink-0">
                    <ShieldCheck aria-hidden="true" className="w-3 h-3 text-[#8A6A35]" />
                    Administrator
                  </span>
                </div>
                <p className="text-[11px] text-[#4A5260] truncate">
                  The Grandora Hotel · Management &amp; Operations
                </p>
              </div>
            </div>

            <nav aria-label="Administrator header actions" className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link
                to="/"
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-300 text-xs font-medium text-[#1F3A5F] hover:bg-gray-50 transition-colors"
              >
                <span>View Hotel Site</span>
                <ExternalLink aria-hidden="true" className="w-3 h-3" />
              </Link>

              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/admin/login?logged_out=true', { replace: true });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            </nav>
          </div>
        </header>

        {/* Main Content */}
        <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex-1 w-full space-y-6">
        {/* Admin Account Information Card */}
        <section
          aria-label="Administrator account information"
          className="bg-white rounded-xl p-5 border border-gray-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-12 h-12 rounded-full bg-[#1F3A5F] border-2 border-[#B08D57] flex items-center justify-center text-white text-lg font-serif font-bold shrink-0">
              {user?.user_metadata?.full_name?.charAt(0).toUpperCase() ||
                user?.email?.charAt(0).toUpperCase() ||
                'A'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-sm text-[#1F3A5F]">
                  {user?.user_metadata?.full_name || 'Grandora Administrator'}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <ShieldCheck aria-hidden="true" className="w-3 h-3 text-emerald-600" />
                  Verified Admin Role
                </span>
              </div>
              <p className="text-xs text-gray-600 mt-0.5 break-all">
                {user?.email} · UUID:{' '}
                <code className="font-mono text-gray-700 text-[11px]">{user?.id}</code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs text-gray-600 border-t md:border-t-0 pt-3 md:pt-0 border-gray-100 shrink-0">
            <div>
              <span className="text-[10px] text-gray-500 uppercase font-semibold block">
                Session Started
              </span>
              <span className="font-medium text-gray-800">
                {user?.last_sign_in_at
                  ? new Date(user.last_sign_in_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Active'}
              </span>
            </div>
            <div className="h-7 w-px bg-gray-200" />
            <div>
              <span className="text-[10px] text-gray-500 uppercase font-semibold block">RBAC Scope</span>
              <span className="font-medium text-emerald-700 font-mono text-[11px]">
                app_metadata.role: admin
              </span>
            </div>
          </div>
        </section>

        {activeSection === 'feedback' && (
          <AdminFeedbackSection
            key={user?.id || 'anon'}
            accessToken={session?.access_token}
            onSessionExpired={handleSessionExpired}
            onForbidden={handleForbidden}
          />
        )}

        {activeSection === 'analytics' && (
          <AdminAnalyticsSection
            key={user?.id || 'anon'}
            accessToken={session?.access_token}
            onSessionExpired={handleSessionExpired}
            onForbidden={handleForbidden}
          />
        )}

        {activeSection === 'knowledge' && (
          <AdminKnowledgeSection
            key={user?.id || 'anon'}
            accessToken={session?.access_token}
            onSessionExpired={handleSessionExpired}
            onForbidden={handleForbidden}
          />
        )}

        {activeSection === 'audit' && (
          <AdminAuditLogsSection
            key={user?.id || 'anon'}
            accessToken={session?.access_token}
            onSessionExpired={handleSessionExpired}
            onForbidden={handleForbidden}
          />
        )}

        {activeSection === 'health' && (
          <AdminSystemHealthSection
            key={user?.id || 'anon'}
            accessToken={session?.access_token}
            onSessionExpired={handleSessionExpired}
            onForbidden={handleForbidden}
          />
        )}

        {activeSection === 'inquiries' && (
          <>
            {/* Page Title & Refresh */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-200">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F]">
              Inquiry Management Console
            </h1>
            <p className="text-xs sm:text-sm text-gray-600 mt-1">
              Review, filter, confirm, archive, and restore guest stay and event inquiries. Confirmed inquiries log Front Desk written confirmation only and do not process online room payments.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                void fetchData();
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#B08D57] ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Refreshing...' : 'Refresh Records'}</span>
            </button>
          </div>
        </div>

        {/* Notifications */}
        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <AlertCircle aria-hidden="true" className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Security / Data Error</p>
                <p className="text-xs mt-0.5">{error}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {forbiddenDenied ? (
                <Link
                  to="/dashboard"
                  className="px-3 py-1.5 rounded-md bg-white border border-red-300 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Return to Guest Dashboard
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => void fetchData()}
                  className="px-3 py-1.5 rounded-md bg-white border border-red-300 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        )}

        {actionSuccess && (
          <div
            role="status"
            aria-live="polite"
            className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2"
          >
            <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionSuccess}</span>
          </div>
        )}

        {/* Metric Cards (all 5 backend statuses) */}
        <section
          aria-label="Inquiry management statistics"
          className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4"
        >
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs">
            <div className="flex items-center justify-between text-gray-500 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Total Inquiries</span>
              <FileText aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
            </div>
            <div className="font-serif text-3xl font-bold text-[#1F3A5F] tabular-nums">
              {loading || stats === null ? '—' : stats.total}
            </div>
            <p className="text-[11px] text-gray-500 mt-1">All logged records</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-amber-200 shadow-xs bg-amber-50/30">
            <div className="flex items-center justify-between text-amber-800 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Pending Confirmation</span>
              <Clock aria-hidden="true" className="w-4 h-4 text-amber-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-amber-700 tabular-nums">
              {loading || stats === null ? '—' : stats.pending}
            </div>
            <p className="text-[11px] text-amber-700/80 mt-1">Requires front desk follow-up</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-blue-200 shadow-xs bg-blue-50/30">
            <div className="flex items-center justify-between text-blue-800 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Contacted</span>
              <PhoneCall aria-hidden="true" className="w-4 h-4 text-blue-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-blue-700 tabular-nums">
              {loading || stats === null ? '—' : stats.contacted}
            </div>
            <p className="text-[11px] text-blue-700/80 mt-1">Guest reached by phone/email</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-emerald-200 shadow-xs bg-emerald-50/30">
            <div className="flex items-center justify-between text-emerald-800 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Confirmed Inquiries</span>
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="font-serif text-3xl font-bold text-emerald-700 tabular-nums">
              {loading || stats === null ? '—' : stats.confirmed}
            </div>
            <p className="text-[11px] text-emerald-700/80 mt-1">Written confirmation logged</p>
          </div>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs bg-slate-50/50 col-span-2 md:col-span-1">
            <div className="flex items-center justify-between text-slate-700 text-xs font-medium uppercase tracking-wider mb-2">
              <span>Archived</span>
              <Archive aria-hidden="true" className="w-4 h-4 text-slate-500" />
            </div>
            <div className="font-serif text-3xl font-bold text-slate-700 tabular-nums">
              {loading || stats === null ? '—' : stats.archived}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">Archived inquiry records</p>
          </div>
        </section>

        {/* Recent Inquiries Strip */}
        {!loading && recentInquiries.length > 0 && (
          <section
            aria-label="Recent property inquiries"
            className="bg-white p-4 sm:p-5 rounded-xl border border-gray-200 shadow-xs"
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-serif text-base font-bold text-[#1F3A5F] flex items-center gap-2">
                <Sparkles aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
                <span>Recent Inquiries</span>
              </h2>
              <span className="text-[11px] text-gray-500">Latest incoming requests</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recentInquiries.map((rec) => (
                <button
                  key={`admin-recent-${rec.referenceId}`}
                  type="button"
                  onClick={(e) => void handleOpenDetails(rec, e.currentTarget)}
                  className="text-left p-3 rounded-lg border border-gray-200 hover:border-[#8A6A35] bg-[#F8FAFC] hover:bg-white transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#1F3A5F]">
                      {rec.referenceId}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getStatusBadgeClass(
                        rec.status
                      )}`}
                    >
                      {rec.status}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs font-semibold text-gray-900 truncate">
                    {rec.fullName}
                  </p>
                  <p className="mt-0.5 text-[11px] text-gray-500 truncate">
                    {formatRoomDisplayName(rec.roomId)} · {rec.inquiryType}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Filter and Search Bar */}
        <section
          aria-label="Inquiry filters"
          className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Status Tabs */}
            <div role="tablist" aria-label="Filter inquiries by status" className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all', label: 'All' },
                { id: 'pending confirmation', label: 'Pending Confirmation' },
                { id: 'contacted', label: 'Contacted' },
                { id: 'confirmed', label: 'Confirmed' },
                { id: 'archived', label: 'Archived' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.id}
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setPage(1);
                  }}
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

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-xs font-semibold text-[#B08D57] hover:text-[#9C7A47] hover:underline cursor-pointer"
              >
                Reset All Filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 pt-2 border-t border-gray-100">
            <select
              aria-label="Filter by room category"
              value={roomFilter}
              onChange={(e) => {
                setRoomFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-[#B08D57]"
            >
              <option value="all">All Rooms</option>
              <option value="deluxe-room">Deluxe Room</option>
              <option value="premium-room">Premium Room</option>
              <option value="executive-suite">Executive Suite</option>
              <option value="luxury-suite">Luxury Suite</option>
              <option value="family-room">Family Room</option>
            </select>

            <select
              aria-label="Filter by inquiry type"
              value={inquiryTypeFilter}
              onChange={(e) => {
                setInquiryTypeFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-[#B08D57]"
            >
              <option value="all">All Inquiry Types</option>
              <option value="Reservation Inquiry">Reservation Inquiry</option>
              <option value="Rate Confirmation">Rate Confirmation</option>
              <option value="Private Event">Private Event</option>
              <option value="Concierge Request">Concierge Request</option>
              <option value="Suite Reservation">Suite Reservation</option>
            </select>

            <div>
              <label htmlFor="admin-date-from" className="sr-only">
                Received From Date
              </label>
              <input
                id="admin-date-from"
                type="date"
                aria-label="Received From Date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-[#B08D57]"
              />
            </div>

            <div>
              <label htmlFor="admin-date-to" className="sr-only">
                Received To Date
              </label>
              <input
                id="admin-date-to"
                type="date"
                aria-label="Received To Date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-[#B08D57]"
              />
            </div>

            <select
              aria-label="Sort inquiries"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as typeof sortBy);
                setPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:outline-none focus:border-[#B08D57]"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="checkin">Check-In Date</option>
              <option value="status">Status</option>
              <option value="name">Guest Name</option>
            </select>

            <div className="relative">
              <Search aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search inquiries"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search reference, guest, email..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-gray-300 focus:outline-none focus:border-[#B08D57] focus:ring-1 focus:ring-[#B08D57]"
              />
            </div>
          </div>
        </section>

        {/* Inquiries Table (Server-Side Paginated) */}
        <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {loading ? (
            <div role="status" aria-live="polite" className="py-20 text-center">
              <Loader2 className="w-8 h-8 text-[#B08D57] animate-spin mx-auto mb-3" />
              <p className="text-sm text-gray-600 font-medium">Loading inquiries from backend...</p>
            </div>
          ) : inquiries.length === 0 ? (
            <div className="py-20 text-center text-gray-500 px-4">
              <Filter aria-hidden="true" className="w-8 h-8 text-gray-300 mx-auto mb-2" />
              <p className="text-sm font-medium">No inquiries found matching your filters.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-3 text-xs text-[#B08D57] hover:underline font-semibold cursor-pointer"
                >
                  Clear all filters
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F9FA] border-b border-gray-200 text-gray-500 uppercase tracking-wider font-semibold">
                  <tr>
                    <th className="py-3 px-4">Ref ID</th>
                    <th className="py-3 px-4">Guest Info</th>
                    <th className="py-3 px-4">Room &amp; Dates</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Received</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {inquiries.map((inquiry) => {
                    const isBusy = actionInProgress === inquiry.referenceId;
                    const isArchived = inquiry.status.toLowerCase() === 'archived';
                    return (
                      <tr key={inquiry.referenceId} className="hover:bg-gray-50/70 transition-colors">
                        {/* Ref ID */}
                        <td className="py-3.5 px-4 font-mono font-bold text-[#1F3A5F] whitespace-nowrap">
                          {inquiry.referenceId}
                        </td>

                        {/* Guest */}
                        <td className="py-3.5 px-4 min-w-[180px]">
                          <p className="font-semibold text-gray-900">{inquiry.fullName}</p>
                          <p className="text-gray-500 flex items-center gap-1 mt-0.5 break-all">
                            <Mail aria-hidden="true" className="w-3 h-3 text-gray-400 shrink-0" />
                            <span>{inquiry.email}</span>
                          </p>
                          {inquiry.phone && (
                            <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                              <Phone aria-hidden="true" className="w-3 h-3 text-gray-400 shrink-0" />
                              <span>{inquiry.phone}</span>
                            </p>
                          )}
                        </td>

                        {/* Room & Dates */}
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-[#1F3A5F]">
                            {formatRoomDisplayName(inquiry.roomId)}
                          </p>
                          {inquiry.checkInDate && inquiry.checkOutDate ? (
                            <p className="text-gray-500 flex items-center gap-1 mt-0.5">
                              <Calendar aria-hidden="true" className="w-3 h-3 text-gray-400" />
                              <span>
                                {formatHumanReadableDate(inquiry.checkInDate)} &rarr;{' '}
                                {formatHumanReadableDate(inquiry.checkOutDate, 'TBD')}
                              </span>
                            </p>
                          ) : (
                            <p className="text-gray-400 italic">Dates not specified</p>
                          )}
                          <p className="text-gray-500 mt-0.5">
                            {inquiry.guests} Guest{inquiry.guests > 1 ? 's' : ''} · {inquiry.inquiryType}
                          </p>
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${getStatusBadgeClass(
                              inquiry.status
                            )}`}
                          >
                            {inquiry.status}
                          </span>
                        </td>

                        {/* Received */}
                        <td className="py-3.5 px-4 text-gray-500 whitespace-nowrap tabular-nums">
                          {new Date(inquiry.receivedAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </td>

                        {/* Actions (No permanent deletion; Archive / Restore with confirmation) */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => void handleOpenDetails(inquiry, e.currentTarget)}
                              className="px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-100 transition-colors font-medium cursor-pointer"
                            >
                              Details
                            </button>

                            {isArchived ? (
                              <button
                                type="button"
                                disabled={isBusy || Boolean(confirmDialog)}
                                onClick={(e) =>
                                  requestSensitiveStatusChange(
                                    inquiry,
                                    'Pending Confirmation',
                                    e.currentTarget
                                  )
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-[#B08D57] bg-[#FFFBF0] text-[#744210] hover:bg-[#8A6A35] hover:text-white transition-colors font-medium cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw aria-hidden="true" className="w-3 h-3" />
                                <span>Restore</span>
                              </button>
                            ) : (
                              <>
                                {inquiry.status.toLowerCase() !== 'confirmed' && (
                                  <button
                                    type="button"
                                    disabled={isBusy || Boolean(confirmDialog)}
                                    onClick={(e) =>
                                      requestSensitiveStatusChange(
                                        inquiry,
                                        'Confirmed',
                                        e.currentTarget
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-md bg-emerald-600 text-white hover:bg-emerald-700 transition-colors font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    Confirm
                                  </button>
                                )}

                                {inquiry.status.toLowerCase() !== 'contacted' && (
                                  <button
                                    type="button"
                                    disabled={isBusy || Boolean(confirmDialog)}
                                    onClick={(e) =>
                                      requestSensitiveStatusChange(
                                        inquiry,
                                        'Contacted',
                                        e.currentTarget
                                      )
                                    }
                                    className="px-2.5 py-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    Contacted
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={isBusy || Boolean(confirmDialog)}
                                  aria-label={`Archive inquiry ${inquiry.referenceId}`}
                                  onClick={(e) =>
                                    requestSensitiveStatusChange(
                                      inquiry,
                                      'Archived',
                                      e.currentTarget
                                    )
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-100 transition-colors font-medium cursor-pointer disabled:opacity-50"
                                >
                                  <Archive aria-hidden="true" className="w-3 h-3" />
                                  <span>Archive</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="px-4 py-3 border-t border-gray-200 bg-[#F8F9FA] flex flex-wrap items-center justify-between gap-2 text-xs text-gray-600">
                <span>
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min((currentPage - 1) * PAGE_SIZE + inquiries.length, totalMatching)} of{' '}
                  {totalMatching} matching inquiries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <span className="font-medium text-[#1F3A5F]">
                    Page {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1 rounded border border-gray-300 bg-white hover:bg-gray-100 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
          </>
        )}
      </main>

      {/* Inquiry Detail Modal */}
      {selectedInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-inquiry-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto"
          onClick={closeDetailModal}
        >
          <div
            ref={detailModalRef}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-gray-200 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-gray-200">
              <div>
                <span className="text-[11px] font-mono font-bold text-[#8A6A35]">
                  {selectedInquiry.referenceId}
                </span>
                <h3
                  id="admin-inquiry-detail-title"
                  className="font-serif text-xl font-bold text-[#1F3A5F]"
                >
                  Inquiry Details
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close inquiry details"
                onClick={closeDetailModal}
                className="text-gray-500 hover:text-gray-800 p-1 rounded cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-gray-700">
              {detailLoading && (
                <div className="flex items-center gap-2 text-[#4A5260]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B08D57]" />
                  <span>Refreshing inquiry record...</span>
                </div>
              )}

              <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                <p className="font-semibold text-gray-900 text-sm">{selectedInquiry.fullName}</p>
                <p className="text-gray-600 mt-0.5">Email: {selectedInquiry.email}</p>
                {selectedInquiry.phone && <p className="text-gray-600">Phone: {selectedInquiry.phone}</p>}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-500 uppercase text-[10px] font-semibold">
                    Room Requested
                  </span>
                  <p className="font-medium text-gray-900 mt-0.5">
                    {formatRoomDisplayName(selectedInquiry.roomId)}
                  </p>
                </div>
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-500 uppercase text-[10px] font-semibold">
                    Guests &amp; Type
                  </span>
                  <p className="font-medium text-gray-900 mt-0.5">
                    {selectedInquiry.guests} Guest{selectedInquiry.guests > 1 ? 's' : ''} (
                    {selectedInquiry.inquiryType})
                  </p>
                </div>
              </div>

              {selectedInquiry.checkInDate && (
                <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                  <span className="text-gray-500 uppercase text-[10px] font-semibold">
                    Dates of Stay
                  </span>
                  <p className="font-medium text-gray-900 mt-0.5">
                    {formatHumanReadableDate(selectedInquiry.checkInDate)} to{' '}
                    {formatHumanReadableDate(selectedInquiry.checkOutDate, 'TBD')}
                  </p>
                </div>
              )}

              {selectedInquiry.message && (
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
                  <span className="text-gray-500 uppercase text-[10px] font-semibold">
                    Guest Special Request
                  </span>
                  <p className="text-gray-800 mt-1 leading-relaxed whitespace-pre-wrap">
                    "{selectedInquiry.message}"
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="font-semibold text-gray-600">Current Status:</span>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-semibold border ${getStatusBadgeClass(
                    selectedInquiry.status
                  )}`}
                >
                  {selectedInquiry.status}
                </span>
              </div>

              {(selectedInquiry.updatedAt || selectedInquiry.updatedBy) && (
                <p className="text-[11px] text-gray-500">
                  Last updated{' '}
                  {selectedInquiry.updatedAt
                    ? new Date(selectedInquiry.updatedAt).toLocaleString()
                    : ''}
                  {selectedInquiry.updatedBy ? ` by ${selectedInquiry.updatedBy}` : ''}
                </p>
              )}

              <div className="pt-3 border-t border-gray-200 space-y-2.5">
                <div>
                  <label
                    htmlFor="admin-modal-staff"
                    className="block text-[10px] font-semibold uppercase text-gray-500 mb-1"
                  >
                    Assigned Front Desk Staff
                  </label>
                  <input
                    id="admin-modal-staff"
                    type="text"
                    maxLength={100}
                    value={modalStaff}
                    onChange={(e) => setModalStaff(e.target.value)}
                    placeholder="Staff name or Duty Manager"
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="admin-modal-notes"
                    className="block text-[10px] font-semibold uppercase text-gray-500 mb-1"
                  >
                    Internal Front Desk Notes
                  </label>
                  <textarea
                    id="admin-modal-notes"
                    rows={2}
                    maxLength={1000}
                    value={modalNotes}
                    onChange={(e) => setModalNotes(e.target.value)}
                    placeholder="Add confirmation status, follow-up call summary..."
                    className="w-full px-3 py-1.5 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>
                <button
                  type="button"
                  disabled={actionInProgress === selectedInquiry.referenceId}
                  onClick={() => void handleSaveNotes(selectedInquiry.referenceId)}
                  className="px-3 py-1.5 rounded-lg bg-[#1F3A5F] hover:bg-[#152841] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Save Staff &amp; Notes
                </button>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedInquiry.status.toLowerCase() === 'archived' ? (
                  <button
                    type="button"
                    disabled={
                      actionInProgress === selectedInquiry.referenceId || Boolean(confirmDialog)
                    }
                    onClick={(e) =>
                      requestSensitiveStatusChange(
                        selectedInquiry,
                        'Pending Confirmation',
                        e.currentTarget
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#B08D57] bg-[#FFFBF0] text-[#744210] hover:bg-[#8A6A35] hover:text-white font-medium text-xs cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Restore Inquiry</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={
                        actionInProgress === selectedInquiry.referenceId ||
                        Boolean(confirmDialog) ||
                        selectedInquiry.status.toLowerCase() === 'confirmed'
                      }
                      onClick={(e) =>
                        requestSensitiveStatusChange(selectedInquiry, 'Confirmed', e.currentTarget)
                      }
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Mark Confirmed
                    </button>
                    <button
                      type="button"
                      disabled={
                        actionInProgress === selectedInquiry.referenceId ||
                        Boolean(confirmDialog) ||
                        selectedInquiry.status.toLowerCase() === 'contacted'
                      }
                      onClick={(e) =>
                        requestSensitiveStatusChange(selectedInquiry, 'Contacted', e.currentTarget)
                      }
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Mark Contacted
                    </button>
                    <button
                      type="button"
                      disabled={
                        actionInProgress === selectedInquiry.referenceId || Boolean(confirmDialog)
                      }
                      onClick={(e) =>
                        requestSensitiveStatusChange(selectedInquiry, 'Archived', e.currentTarget)
                      }
                      className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-100 text-gray-700 font-medium text-xs cursor-pointer disabled:opacity-50"
                    >
                      Archive
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={closeDetailModal}
                className="px-3 py-1.5 rounded-lg text-gray-600 hover:bg-gray-100 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Dialog for Status Changes (Confirm, Contacted, Archive, Restore) */}
      {confirmDialog && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="admin-confirm-title"
          aria-describedby="admin-confirm-desc"
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          onClick={() => {
            if (!actionInProgress) closeConfirmDialog();
          }}
        >
          <div
            ref={confirmDialogRef}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#C9D1DC] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="admin-confirm-title" className="font-serif text-lg font-bold text-[#1F3A5F]">
              {confirmDialog.actionTitle}
            </h3>
            <p id="admin-confirm-desc" className="text-xs text-[#4A5260] leading-relaxed">
              {confirmDialog.actionDescription}
            </p>
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-xs space-y-1">
              <p>
                Reference: <strong className="font-mono text-[#1F3A5F]">{confirmDialog.referenceId}</strong>
              </p>
              <p>
                Guest: <strong>{confirmDialog.guestName}</strong>
              </p>
              <p>
                Status transition: <strong>{confirmDialog.currentStatus}</strong> &rarr;{' '}
                <strong>{confirmDialog.nextStatus}</strong>
              </p>
            </div>

            <div
              role="note"
              className="p-3 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex items-start gap-2"
            >
              <AlertTriangle aria-hidden="true" className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
              <span>
                <strong>Email Notification Warning:</strong> Confirming this update will change the
                inquiry status and trigger an automated guest status notification email if SMTP is configured.
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                autoFocus
                disabled={Boolean(actionInProgress)}
                onClick={closeConfirmDialog}
                className="px-3.5 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(actionInProgress)}
                onClick={() =>
                  void executeStatusUpdate(confirmDialog.referenceId, confirmDialog.nextStatus)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8A6A35] hover:bg-[#735628] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {actionInProgress && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Update</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
