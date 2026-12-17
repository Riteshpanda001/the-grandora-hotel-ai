import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';
import {
  validatePasswordChangeInputs,
  formatPasswordUpdateError,
  isPasswordUpdateSessionError,
  SUPABASE_MAX_PASSWORD_LENGTH,
  SUPABASE_MIN_PASSWORD_LENGTH,
} from '../../lib/redirect.ts';
import {
  formatHumanReadableDate,
  formatRoomDisplayName,
  validateEmail,
  validateFullName,
  validatePhone,
} from '../../lib/inquiryValidation.ts';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.ts';
import {
  clearPendingInquiryClaims,
  getPendingClaimToken,
  getPendingInquirySummaries,
  removePendingInquiryClaim,
  type PendingInquirySummary,
} from '../../lib/pendingClaim.ts';
import type { GuestInquiryRecord } from '../../types/hotel.ts';
import {
  User as UserIcon,
  Mail,
  Phone,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  Calendar,
  Bed,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  ArrowLeft,
  KeyRound,
  RefreshCw,
  Eye,
  EyeOff,
  Search,
  Archive,
  X,
  FileText,
  Sparkles,
} from 'lucide-react';

type InquiryStatusFilter = 'All' | 'Pending Confirmation' | 'Contacted' | 'Confirmed' | 'Archived';

const STATUS_FILTER_OPTIONS: InquiryStatusFilter[] = [
  'All',
  'Pending Confirmation',
  'Contacted',
  'Confirmed',
  'Archived',
];

function getStatusBadgeClasses(status: string): string {
  switch (status) {
    case 'Confirmed':
      return 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]';
    case 'Contacted':
      return 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]';
    case 'Archived':
      return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
    case 'Pending Confirmation':
    default:
      return 'bg-[#FFF7E6] text-[#B45309] border-[#FCD34D]';
  }
}

function StatusIcon({ status }: { status: string }) {
  switch (status) {
    case 'Confirmed':
      return <CheckCircle2 aria-hidden="true" className="w-3 h-3 text-[#047857]" />;
    case 'Contacted':
      return <Mail aria-hidden="true" className="w-3 h-3 text-[#1D4ED8]" />;
    case 'Archived':
      return <Archive aria-hidden="true" className="w-3 h-3 text-[#475569]" />;
    case 'Pending Confirmation':
    default:
      return <Clock aria-hidden="true" className="w-3 h-3 text-[#B45309]" />;
  }
}

function formatDateDisplay(isoValue?: string | null): string {
  if (!isoValue) return '—';
  const parsed = new Date(isoValue);
  if (Number.isNaN(parsed.getTime())) return isoValue;
  return parsed.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function GuestDashboard() {
  useDocumentMeta({
    title: 'Guest Dashboard — The Grandora Hotel',
    description:
      'Manage your Grandora Hotel guest profile, review stay and event inquiry history, and control account security.',
    canonicalPath: '/dashboard',
  });

  const {
    user,
    session,
    isAdmin,
    signOut,
    expireSession,
    refreshSession,
    updateProfile,
    updateEmail,
    updatePassword,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const adminDenied = searchParams.get('error') === 'admin_access_required';

  // Profile Form state & account-isolation guards
  const [fullName, setFullName] = useState(
    typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : ''
  );
  const [phone, setPhone] = useState(
    typeof user?.user_metadata?.phone === 'string' ? user.user_metadata.phone : ''
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const profileSavingRef = useRef(false);
  const profileDirtyRef = useRef({ fullName: false, phone: false });
  const prevProfileUserIdRef = useRef<string | null>(user?.id ?? null);
  const [profileMessage, setProfileMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Security / Password & Email Update state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const passwordSavingRef = useRef(false);
  const [passwordMessage, setPasswordMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const emailSavingRef = useRef(false);
  const [emailChangeMessage, setEmailChangeMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [sessionRefreshing, setSessionRefreshing] = useState(false);
  const [securityNotice, setSecurityNotice] = useState<string | null>(null);

  // Inquiries list, filtering & detail inspection state
  const [inquiries, setInquiries] = useState<GuestInquiryRecord[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(true);
  const [inquiriesError, setInquiriesError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<InquiryStatusFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedInquiry, setSelectedInquiry] = useState<GuestInquiryRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Pending anonymous inquiry claim coordination (never holds raw claim tokens in React state)
  const [pendingClaims, setPendingClaims] = useState<PendingInquirySummary[]>(() =>
    getPendingInquirySummaries()
  );
  const [confirmingClaimRefId, setConfirmingClaimRefId] = useState<string | null>(null);
  const [claimingRefId, setClaimingRefId] = useState<string | null>(null);
  const [claimFeedback, setClaimFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const isMountedRef = useRef(true);
  const listAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const claimAbortRef = useRef<AbortController | null>(null);
  const claimInFlightRef = useRef<string | null>(null);
  const detailModalRef = useRef<HTMLDivElement | null>(null);
  const detailTriggerRef = useRef<HTMLElement | null>(null);

  useFocusTrap(Boolean(selectedInquiry), detailModalRef);

  const closeDetailModal = useCallback(() => {
    detailAbortRef.current?.abort();
    setSelectedInquiry(null);
    setDetailError(null);
    requestAnimationFrame(() => detailTriggerRef.current?.focus());
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      listAbortRef.current?.abort();
      detailAbortRef.current?.abort();
      claimAbortRef.current?.abort();
    };
  }, []);

  // Synchronize permitted profile fields safely across account changes & metadata updates
  useEffect(() => {
    const currentId = user?.id ?? null;
    const prevId = prevProfileUserIdRef.current;

    const metaFullName =
      typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
    const metaPhone =
      typeof user?.user_metadata?.phone === 'string' ? user.user_metadata.phone.trim() : '';

    if (prevId !== currentId) {
      // Prevent silent transfer of pending session claims when switching between authenticated accounts
      if (prevId !== null && currentId !== null) {
        clearPendingInquiryClaims();
        claimAbortRef.current?.abort();
        claimInFlightRef.current = null;
        setPendingClaims([]);
        setConfirmingClaimRefId(null);
        setClaimingRefId(null);
        setClaimFeedback(null);
      } else {
        setPendingClaims(getPendingInquirySummaries());
      }

      prevProfileUserIdRef.current = currentId;
      profileDirtyRef.current = { fullName: false, phone: false };
      setProfileMessage(null);
      setPasswordMessage(null);
      setEmailChangeMessage(null);
      setNewEmailInput('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
      setSelectedInquiry(null);
      setDetailError(null);
      setFullName(metaFullName);
      setPhone(metaPhone);
      return;
    }

    if (currentId) {
      if (!profileDirtyRef.current.fullName) {
        setFullName(metaFullName);
      }
      if (!profileDirtyRef.current.phone) {
        setPhone(metaPhone);
      }
    }
  }, [user]);

  const handleUnauthorized = useCallback(async () => {
    if (expireSession) {
      await expireSession();
    } else {
      await signOut();
    }
    if (isMountedRef.current) {
      navigate('/login?redirect=%2Fdashboard&reason=session_expired', { replace: true });
    }
  }, [expireSession, signOut, navigate]);

  // Fetch authenticated guest's inquiries strictly scoped by backend JWT userId
  const fetchMyInquiries = useCallback(async () => {
    const token = session?.access_token;
    if (!token) {
      setInquiries([]);
      setInquiriesLoading(false);
      return;
    }

    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;

    setInquiriesLoading(true);
    setInquiriesError(null);

    try {
      const res = await fetch('/api/inquiries/my', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (controller.signal.aborted || !isMountedRef.current) return;

      if (!res.ok) {
        if (res.status === 401) {
          await handleUnauthorized();
          return;
        }
        throw new Error(`Failed to load your inquiries (HTTP ${res.status}).`);
      }

      const data = await res.json();
      if (!isMountedRef.current) return;
      setInquiries(Array.isArray(data) ? (data as GuestInquiryRecord[]) : []);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      if (isMountedRef.current) {
        setInquiriesError(err instanceof Error ? err.message : 'Failed to retrieve your inquiries.');
      }
    } finally {
      if (!controller.signal.aborted && isMountedRef.current) {
        setInquiriesLoading(false);
      }
    }
  }, [session?.access_token, handleUnauthorized]);

  useEffect(() => {
    void fetchMyInquiries();
    return () => {
      listAbortRef.current?.abort();
    };
  }, [fetchMyInquiries]);

  const handleDismissPendingClaim = useCallback((referenceId: string) => {
    removePendingInquiryClaim(referenceId);
    setPendingClaims(getPendingInquirySummaries());
    setConfirmingClaimRefId((prev) => (prev === referenceId ? null : prev));
    setClaimFeedback(null);
  }, []);

  // Explicitly confirmed inquiry claim using one-time sessionStorage claim token + verified backend JWT
  const handleConfirmClaim = useCallback(
    async (referenceId: string) => {
      if (claimInFlightRef.current) return;

      const accessToken = session?.access_token;
      if (!accessToken) {
        setClaimFeedback({
          text: 'Your session is unavailable. Please sign in again to claim this inquiry.',
          isError: true,
        });
        return;
      }

      const rawToken = getPendingClaimToken(referenceId);
      if (!rawToken) {
        setPendingClaims(getPendingInquirySummaries());
        setConfirmingClaimRefId(null);
        setClaimFeedback({
          text: 'This pending claim token has expired or is no longer available in this browser session.',
          isError: true,
        });
        return;
      }

      claimAbortRef.current?.abort();
      const controller = new AbortController();
      claimAbortRef.current = controller;
      claimInFlightRef.current = referenceId;
      setClaimingRefId(referenceId);
      setClaimFeedback(null);

      try {
        const res = await fetch('/api/inquiries/claim', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            referenceId,
            claimToken: rawToken,
          }),
          signal: controller.signal,
        });

        if (controller.signal.aborted || !isMountedRef.current) return;

        if (res.status === 401) {
          await handleUnauthorized();
          return;
        }

        const payload = (await res.json().catch(() => ({}))) as {
          detail?: string;
          error?: string;
        };

        if (!res.ok) {
          setConfirmingClaimRefId(null);
          setClaimFeedback({
            text:
              payload.detail ||
              payload.error ||
              'Unable to claim inquiry. Ensure your email is verified, matches the inquiry email, and uses an unused claim session.',
            isError: true,
          });
          return;
        }

        removePendingInquiryClaim(referenceId);
        setPendingClaims(getPendingInquirySummaries());
        setConfirmingClaimRefId(null);
        setClaimFeedback({
          text: `Inquiry ${referenceId} has been securely linked to your guest account.`,
        });
        await fetchMyInquiries();
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (isMountedRef.current) {
          setClaimFeedback({
            text:
              err instanceof Error
                ? err.message
                : 'Unable to claim inquiry right now. Please try again.',
            isError: true,
          });
        }
      } finally {
        if (claimInFlightRef.current === referenceId) {
          claimInFlightRef.current = null;
        }
        if (!controller.signal.aborted && isMountedRef.current) {
          setClaimingRefId(null);
        }
      }
    },
    [session?.access_token, handleUnauthorized, fetchMyInquiries]
  );

  // Fetch verified single inquiry details via GET /api/inquiries/{referenceId}
  const handleInspectInquiry = useCallback(
    async (baseRecord: GuestInquiryRecord) => {
      setSelectedInquiry(baseRecord);
      setDetailError(null);

      const token = session?.access_token;
      if (!token) return;

      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;
      setDetailLoading(true);

      try {
        const res = await fetch(`/api/inquiries/${encodeURIComponent(baseRecord.referenceId)}`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/json',
          },
          signal: controller.signal,
        });

        if (controller.signal.aborted || !isMountedRef.current) return;

        if (!res.ok) {
          if (res.status === 401) {
            await handleUnauthorized();
            return;
          }
          throw new Error(`Unable to verify full inquiry details (HTTP ${res.status}).`);
        }

        const freshDetail = (await res.json()) as GuestInquiryRecord;
        if (isMountedRef.current) {
          setSelectedInquiry(freshDetail);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (isMountedRef.current) {
          setDetailError(
            err instanceof Error ? err.message : 'Unable to refresh full inquiry record right now.'
          );
        }
      } finally {
        if (!controller.signal.aborted && isMountedRef.current) {
          setDetailLoading(false);
        }
      }
    },
    [session?.access_token, handleUnauthorized]
  );

  // Close detail modal on Escape key
  useEffect(() => {
    if (!selectedInquiry) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDetailModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedInquiry, closeDetailModal]);

  // Real inquiry statistics computed solely from authenticated database records
  const stats = useMemo(() => {
    let pending = 0;
    let contacted = 0;
    let confirmed = 0;
    let archived = 0;

    for (const item of inquiries) {
      if (item.status === 'Pending Confirmation') pending += 1;
      else if (item.status === 'Contacted') contacted += 1;
      else if (item.status === 'Confirmed') confirmed += 1;
      else if (item.status === 'Archived') archived += 1;
    }

    return {
      total: inquiries.length,
      pending,
      contacted,
      confirmed,
      archived,
    };
  }, [inquiries]);

  // Recent inquiries (up to 3 most recent by receivedAt) & filtered history list
  const recentInquiries = useMemo(() => {
    return [...inquiries]
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime())
      .slice(0, 3);
  }, [inquiries]);

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries.filter((inq) => {
      if (statusFilter !== 'All' && inq.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inq.referenceId.toLowerCase().includes(q) ||
        inq.roomId.toLowerCase().includes(q) ||
        inq.inquiryType.toLowerCase().includes(q) ||
        (inq.message || '').toLowerCase().includes(q)
      );
    });
  }, [inquiries, statusFilter, searchQuery]);

  // Handle Profile Update (Permitted guest fields only: fullName, phone)
  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    if (profileSavingRef.current) return;
    setProfileMessage(null);

    const nameCheck = validateFullName(fullName);
    if (nameCheck.error) {
      setProfileMessage({ text: nameCheck.error, isError: true });
      return;
    }

    const phoneCheck = validatePhone(phone);
    if (phoneCheck.error) {
      setProfileMessage({ text: phoneCheck.error, isError: true });
      return;
    }

    profileSavingRef.current = true;
    setProfileSaving(true);
    try {
      const { error } = await updateProfile({
        fullName: nameCheck.value,
        phone: phoneCheck.value,
      });

      if (!isMountedRef.current) return;

      if (error) {
        setProfileMessage({ text: error.message || 'Failed to update profile.', isError: true });
      } else {
        profileDirtyRef.current = { fullName: false, phone: false };
        setFullName(nameCheck.value);
        setPhone(phoneCheck.value);
        setProfileMessage({ text: 'Profile updated successfully!' });
      }
    } finally {
      if (isMountedRef.current) {
        profileSavingRef.current = false;
        setProfileSaving(false);
      }
    }
  };

  // Handle Password Update (requires current password for authenticated account security)
  const handlePasswordSave = async (e: FormEvent) => {
    e.preventDefault();
    if (passwordSavingRef.current) return;
    setPasswordMessage(null);

    if (!session && !user) {
      setPasswordMessage({
        text: 'Your session has expired. Please sign in again before changing your password.',
        isError: true,
      });
      return;
    }

    const validationErr = validatePasswordChangeInputs({
      currentPassword,
      newPassword,
      confirmPassword,
      requireCurrentPassword: true,
    });
    if (validationErr) {
      setPasswordMessage({ text: validationErr, isError: true });
      return;
    }

    passwordSavingRef.current = true;
    setPasswordSaving(true);
    try {
      const { error } = await updatePassword({ currentPassword, newPassword });
      if (!isMountedRef.current) return;

      if (error) {
        if (isPasswordUpdateSessionError(error)) {
          await expireSession?.();
          if (!isMountedRef.current) return;
        }
        setPasswordMessage({
          text: formatPasswordUpdateError(error, false),
          isError: true,
        });
      } else {
        setPasswordMessage({ text: 'Your password was updated successfully.' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setShowCurrentPassword(false);
        setShowNewPassword(false);
        setShowConfirmPassword(false);
      }
    } finally {
      if (isMountedRef.current) {
        passwordSavingRef.current = false;
        setPasswordSaving(false);
      }
    }
  };

  // Handle Secure Email Change (retains current email until confirmed via Supabase verification)
  const handleEmailChangeSave = async (e: FormEvent) => {
    e.preventDefault();
    if (emailSavingRef.current || !updateEmail) return;
    setEmailChangeMessage(null);

    const emailCheck = validateEmail(newEmailInput);
    if (emailCheck.error) {
      setEmailChangeMessage({ text: emailCheck.error, isError: true });
      return;
    }

    const currentEmail = (user?.email || '').trim().toLowerCase();
    if (emailCheck.value === currentEmail) {
      setEmailChangeMessage({
        text: 'Please enter a different email address from your current account email.',
        isError: true,
      });
      return;
    }

    emailSavingRef.current = true;
    setEmailSaving(true);
    try {
      const { error } = await updateEmail(emailCheck.value);
      if (!isMountedRef.current) return;

      if (error) {
        setEmailChangeMessage({
          text: error.message || 'Unable to initiate email change right now.',
          isError: true,
        });
      } else {
        setNewEmailInput('');
        setEmailChangeMessage({
          text: `Confirmation link(s) initiated for ${emailCheck.value}. Your current email remains active until verification is completed.`,
        });
      }
    } finally {
      if (isMountedRef.current) {
        emailSavingRef.current = false;
        setEmailSaving(false);
      }
    }
  };

  const handleRefreshSession = async () => {
    if (!refreshSession || sessionRefreshing) return;
    setSessionRefreshing(true);
    setSecurityNotice(null);
    const { error } = await refreshSession();
    if (!isMountedRef.current) return;
    setSessionRefreshing(false);
    setSecurityNotice(
      error
        ? error.message || 'Unable to refresh active session.'
        : 'Active Supabase session refreshed successfully.'
    );
  };

  const displayName =
    (typeof user?.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
    'Valued Guest';
  const emailConfirmed = Boolean((user as { email_confirmed_at?: string | null } | null)?.email_confirmed_at);

  return (
    <div className="min-h-screen bg-[#F4F5F0] text-[#1B1F27]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#1F3A5F] focus:text-white focus:border focus:border-[#B08D57] focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>
      {/* Navbar */}
      <header className="bg-[#1F3A5F] border-b border-[#B08D57]/40 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/grandora-crest-clean.png"
              alt="The Grandora Hotel Crest"
              className="h-8 w-auto object-contain shrink-0"
            />
            <span className="font-serif font-semibold text-white tracking-wide text-base sm:text-lg truncate">
              The Grandora Hotel
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAdmin && (
              <Link
                to="/admin"
                className="px-2.5 py-1.5 rounded-md bg-[#FFF7E6] text-[#744210] border border-[#B08D57] text-[11px] font-semibold hover:bg-[#B08D57] hover:text-white transition-colors"
              >
                Admin Console
              </Link>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-gray-200 hover:text-white transition-colors"
            >
              <ArrowLeft aria-hidden="true" className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Hotel</span>
              <span className="sm:hidden">Home</span>
            </Link>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/25 hover:bg-white/10 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996]" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main id="main-content" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {adminDenied && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm flex items-start gap-3 shadow-xs"
          >
            <ShieldAlert aria-hidden="true" className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-800">Administrative Portal Restricted</p>
              <p className="text-xs text-amber-700 mt-0.5 leading-relaxed">
                You have been redirected to your Guest Dashboard. The requested page is restricted to authorized
                Grandora Hotel management personnel. Your account ({user?.email}) has standard Guest status.
              </p>
            </div>
          </div>
        )}

        {/* Personalized Welcome Section */}
        <section
          aria-labelledby="guest-welcome-heading"
          className="bg-white rounded-2xl p-6 sm:p-8 border border-[#C9D1DC] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6"
        >
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#1F3A5F] border-2 border-[#B08D57] flex items-center justify-center text-white text-xl font-serif font-bold shrink-0">
              {displayName.charAt(0).toUpperCase() || user?.email?.charAt(0).toUpperCase() || 'G'}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 id="guest-welcome-heading" className="font-serif text-2xl font-bold text-[#1F3A5F]">
                  Welcome, {displayName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                  <ShieldCheck aria-hidden="true" className="w-3 h-3" />
                  <span>{isAdmin ? 'Authorized Administrator' : 'Authenticated Guest'}</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    emailConfirmed
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]'
                      : 'bg-[#FFF7E6] text-[#B45309] border-[#FCD34D]'
                  }`}
                >
                  <span>{emailConfirmed ? 'Email Verified' : 'Email Status Pending Confirmation'}</span>
                </span>
              </div>
              <p className="text-xs text-[#4A5260] mt-1.5">
                Member since {formatDateDisplay(user?.created_at)}
                {user?.last_sign_in_at ? ` · Last sign-in ${formatDateDisplay(user.last_sign_in_at)}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to="/#rooms"
              className="px-3.5 py-2 rounded-lg border border-[#C9D1DC] hover:border-[#B08D57] text-[#1F3A5F] text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <Bed aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
              <span>Explore Rooms</span>
            </Link>
            <Link
              to="/#policies"
              className="px-3.5 py-2 rounded-lg border border-[#C9D1DC] hover:border-[#B08D57] text-[#1F3A5F] text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
            >
              <FileText aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
              <span>Hotel Policies</span>
            </Link>
            <Link
              to="/#contact"
              className="px-4 py-2 rounded-lg bg-[#8A6A35] hover:bg-[#735628] text-white text-xs font-semibold transition-colors shadow-xs"
            >
              New Room Inquiry
            </Link>
          </div>
        </section>

        {/* Dashboard Overview Statistics (computed strictly from verified backend records) */}
        <section aria-label="Inquiry summary statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl p-4 sm:p-5 border border-[#C9D1DC] shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#4A5260]">
              Total Inquiries
            </p>
            <p className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-[#1F3A5F] tabular-nums">
              {inquiriesLoading ? '—' : stats.total}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">Linked to your account</p>
          </div>

          <div className="bg-white rounded-xl p-4 sm:p-5 border border-[#C9D1DC] shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
              Pending Confirmation
            </p>
            <p className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-[#B45309] tabular-nums">
              {inquiriesLoading ? '—' : stats.pending}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">Awaiting Front Desk review</p>
          </div>

          <div className="bg-white rounded-xl p-4 sm:p-5 border border-[#C9D1DC] shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
              Contacted
            </p>
            <p className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-[#1D4ED8] tabular-nums">
              {inquiriesLoading ? '—' : stats.contacted}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">Front Desk responded</p>
          </div>

          <div className="bg-white rounded-xl p-4 sm:p-5 border border-[#C9D1DC] shadow-xs">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#047857]">
              Confirmed Inquiries
            </p>
            <p className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-[#047857] tabular-nums">
              {inquiriesLoading ? '—' : stats.confirmed}
            </p>
            <p className="mt-1 text-[11px] text-[#64748B]">
              {stats.archived > 0 ? `${stats.archived} archived` : 'Written confirmations'}
            </p>
          </div>
        </section>

        {/* Two Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Profile & Account Security */}
          <div className="space-y-6">
            {/* Profile Information */}
            <section className="bg-white rounded-2xl p-6 border border-[#C9D1DC] shadow-xs">
              <h2 className="font-serif text-lg font-bold text-[#1F3A5F] mb-4 flex items-center gap-2">
                <UserIcon aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
                <span>Guest Profile</span>
              </h2>

              {profileMessage && (
                <div
                  role={profileMessage.isError ? 'alert' : 'status'}
                  aria-live="polite"
                  className={`p-3 rounded-lg text-xs mb-4 flex items-center gap-2 ${
                    profileMessage.isError
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {profileMessage.isError ? (
                    <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                  )}
                  <span>{profileMessage.text}</span>
                </div>
              )}

              <form onSubmit={handleProfileSave} noValidate className="space-y-4 text-xs">
                <div>
                  <label htmlFor="dashboard-fullname" className="block text-gray-700 font-semibold mb-1">
                    Full Name
                  </label>
                  <input
                    id="dashboard-fullname"
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    value={fullName}
                    onChange={(e) => {
                      profileDirtyRef.current.fullName = true;
                      setFullName(e.target.value);
                    }}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <div>
                  <label htmlFor="dashboard-phone" className="block text-gray-700 font-semibold mb-1">
                    Phone Number
                  </label>
                  <input
                    id="dashboard-phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => {
                      profileDirtyRef.current.phone = true;
                      setPhone(e.target.value);
                    }}
                    placeholder="+91 9692229676"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="dashboard-email" className="text-gray-700 font-semibold">
                      Email Address
                    </label>
                    <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                      <Lock aria-hidden="true" className="w-2.5 h-2.5" /> Read-Only
                    </span>
                  </div>
                  <input
                    id="dashboard-email"
                    type="email"
                    value={user?.email || ''}
                    disabled
                    readOnly
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-gray-600 text-xs cursor-not-allowed"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="dashboard-user-id" className="text-gray-700 font-semibold">
                      Account User ID
                    </label>
                    <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                      <Lock aria-hidden="true" className="w-2.5 h-2.5" /> Protected
                    </span>
                  </div>
                  <input
                    id="dashboard-user-id"
                    type="text"
                    value={user?.id || ''}
                    disabled
                    readOnly
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-gray-600 text-xs font-mono cursor-not-allowed"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="dashboard-role" className="text-gray-700 font-semibold">
                      Account Role
                    </label>
                    <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                      <Lock aria-hidden="true" className="w-2.5 h-2.5" /> Authoritative
                    </span>
                  </div>
                  <input
                    id="dashboard-role"
                    type="text"
                    value={
                      isAdmin
                        ? 'Administrator (Authorized Property Management)'
                        : 'Guest (Standard Public Stay Account)'
                    }
                    disabled
                    readOnly
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-gray-600 text-xs cursor-not-allowed font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={profileSaving}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1F3A5F] hover:bg-[#152841] text-white font-semibold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {profileSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <span>Update Profile</span>
                  )}
                </button>
              </form>
            </section>

            {/* Account Security & Change Password */}
            <section className="bg-white rounded-2xl p-6 border border-[#C9D1DC] shadow-xs space-y-5">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#1F3A5F] mb-2 flex items-center gap-2">
                  <KeyRound aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
                  <span>Account Security</span>
                </h2>
                <p className="text-[11px] text-[#4A5260] leading-relaxed">
                  Authenticated via Supabase JWT security. Role permissions and user IDs cannot be altered from client profile settings.
                </p>

                {refreshSession && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={sessionRefreshing}
                      onClick={() => void handleRefreshSession()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#C9D1DC] hover:border-[#B08D57] text-[11px] font-semibold text-[#1F3A5F] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw aria-hidden="true" className={`w-3 h-3 text-[#B08D57] ${sessionRefreshing ? 'animate-spin' : ''}`} />
                      <span>Refresh Session</span>
                    </button>
                  </div>
                )}

                {securityNotice && (
                  <p role="status" className="mt-2 text-[11px] text-[#1F3A5F] bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-2.5 py-1.5">
                    {securityNotice}
                  </p>
                )}
              </div>

              <div className="pt-4 border-t border-gray-200">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1F3A5F] mb-3">
                  Change Password
                </h3>

                {passwordMessage && (
                  <div
                    role={passwordMessage.isError ? 'alert' : 'status'}
                    aria-live="polite"
                    className={`p-3 rounded-lg text-xs mb-4 flex items-center gap-2 ${
                      passwordMessage.isError
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {passwordMessage.isError ? (
                      <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                    ) : (
                      <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                    )}
                    <span>{passwordMessage.text}</span>
                  </div>
                )}

                <form onSubmit={handlePasswordSave} noValidate className="space-y-4 text-xs">
                  <div>
                    <label htmlFor="dashboard-current-password" className="block text-gray-700 font-semibold mb-1">
                      Current Password
                    </label>
                    <div className="relative">
                      <input
                        id="dashboard-current-password"
                        type={showCurrentPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        required
                        placeholder="Enter current password"
                        className="w-full px-3 pr-9 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword((prev) => !prev)}
                        aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                        aria-pressed={showCurrentPassword}
                        className="p-1.5 rounded-md absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 cursor-pointer"
                      >
                        {showCurrentPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="dashboard-new-password" className="block text-gray-700 font-semibold mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="dashboard-new-password"
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                        maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        placeholder={`Minimum ${SUPABASE_MIN_PASSWORD_LENGTH} characters`}
                        className="w-full px-3 pr-9 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword((prev) => !prev)}
                        aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                        aria-pressed={showNewPassword}
                        className="p-1.5 rounded-md absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 cursor-pointer"
                      >
                        {showNewPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <p className="mt-1 text-[11px] text-gray-500">
                      Requires 8+ characters with uppercase, lowercase, number, and symbol.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="dashboard-confirm-password" className="block text-gray-700 font-semibold mb-1">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <input
                        id="dashboard-confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                        maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                        placeholder="Repeat password"
                        className="w-full px-3 pr-9 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                        aria-pressed={showConfirmPassword}
                        className="p-1.5 rounded-md absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 cursor-pointer"
                      >
                        {showConfirmPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={passwordSaving}
                    className="w-full py-2 px-4 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-800 font-medium transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {passwordSaving ? 'Updating...' : 'Set New Password'}
                  </button>
                </form>
              </div>

              {updateEmail && (
                <div className="pt-4 border-t border-gray-200">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1F3A5F] mb-2">
                    Change Email Address
                  </h3>
                  <p className="text-[11px] text-[#4A5260] mb-3 leading-relaxed">
                    Email updates require confirmation through Supabase verification links before taking effect.
                  </p>

                  {Boolean((user as { new_email?: string } | null)?.new_email) && (
                    <div
                      role="status"
                      className="mb-3 p-2.5 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-[11px] text-[#744210]"
                    >
                      Pending confirmation for{' '}
                      <strong className="font-semibold">
                        {(user as { new_email?: string }).new_email}
                      </strong>
                      .
                    </div>
                  )}

                  {emailChangeMessage && (
                    <div
                      role={emailChangeMessage.isError ? 'alert' : 'status'}
                      aria-live="polite"
                      className={`p-3 rounded-lg text-xs mb-3 flex items-center gap-2 ${
                        emailChangeMessage.isError
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      }`}
                    >
                      {emailChangeMessage.isError ? (
                        <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                      ) : (
                        <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                      )}
                      <span>{emailChangeMessage.text}</span>
                    </div>
                  )}

                  <form onSubmit={handleEmailChangeSave} noValidate className="space-y-3 text-xs">
                    <div>
                      <label htmlFor="dashboard-new-email" className="block text-gray-700 font-semibold mb-1">
                        New Sign-In Email
                      </label>
                      <input
                        id="dashboard-new-email"
                        type="email"
                        autoComplete="email"
                        maxLength={150}
                        value={newEmailInput}
                        onChange={(e) => setNewEmailInput(e.target.value)}
                        required
                        placeholder="new-email@example.com"
                        className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={emailSaving}
                      className="w-full py-2 px-4 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-800 font-medium transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {emailSaving ? 'Requesting Change...' : 'Request Email Change'}
                    </button>
                  </form>
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Claim Previous Inquiry, Recent & Full Inquiry History */}
          <div className="lg:col-span-2 space-y-6">
            {/* Claim Previous Inquiry Section (Explicit Confirmation & Token Confidentiality) */}
            {(pendingClaims.length > 0 || claimFeedback) && (
              <section
                aria-label="Claim Previous Inquiry"
                className="bg-white rounded-2xl p-6 border border-[#B08D57]/60 shadow-xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200 mb-4">
                  <div>
                    <h2 className="font-serif text-lg font-bold text-[#1F3A5F] flex items-center gap-2">
                      <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
                      <span>Claim Previous Inquiry</span>
                    </h2>
                    <p className="text-xs text-[#4A5260] mt-0.5">
                      Link eligible inquiries submitted during this browser session to your verified account ({user?.email}).
                    </p>
                  </div>
                </div>

                {!emailConfirmed && pendingClaims.length > 0 && (
                  <div
                    role="status"
                    className="mb-4 p-3 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex items-start gap-2"
                  >
                    <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                    <span>
                      Your account must have a verified Supabase email matching the inquiry email before a claim can be completed.
                    </span>
                  </div>
                )}

                {claimFeedback && (
                  <div
                    role={claimFeedback.isError ? 'alert' : 'status'}
                    aria-live="polite"
                    className={`mb-4 p-3 rounded-lg text-xs flex items-center gap-2 ${
                      claimFeedback.isError
                        ? 'bg-red-50 text-red-700 border border-red-200'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {claimFeedback.isError ? (
                      <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                    ) : (
                      <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0" />
                    )}
                    <span>{claimFeedback.text}</span>
                  </div>
                )}

                {pendingClaims.length > 0 && (
                  <div className="space-y-3">
                    {pendingClaims.map((pending) => {
                      const isConfirming = confirmingClaimRefId === pending.referenceId;
                      const isClaiming = claimingRefId === pending.referenceId;
                      return (
                        <div
                          key={pending.referenceId}
                          className="p-4 rounded-xl border border-[#C9D1DC] bg-[#F8FAFC] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono text-xs font-bold text-[#1F3A5F]">
                                {pending.referenceId}
                              </span>
                              <p className="text-[11px] text-[#64748B] mt-0.5">
                                Submitted {formatDateDisplay(pending.createdAt)} · Awaiting guest claim confirmation
                              </p>
                            </div>

                            {!isConfirming && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={Boolean(claimingRefId)}
                                  onClick={() => {
                                    setClaimFeedback(null);
                                    setConfirmingClaimRefId(pending.referenceId);
                                  }}
                                  className="px-3 py-1.5 rounded-md bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  Claim Inquiry
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(claimingRefId)}
                                  onClick={() => handleDismissPendingClaim(pending.referenceId)}
                                  className="px-2.5 py-1.5 rounded-md border border-[#C9D1DC] text-[#4A5260] hover:bg-white text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  Dismiss
                                </button>
                              </div>
                            )}
                          </div>

                          {isConfirming && (
                            <div className="p-3 rounded-lg bg-white border border-[#E5C996] space-y-2.5">
                              <p className="text-xs text-[#1B1F27] leading-relaxed">
                                Confirm linking inquiry <strong className="font-mono">{pending.referenceId}</strong> to{' '}
                                <strong>{user?.email || 'this account'}</strong>? Your single-use claim key will be consumed upon verification.
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isClaiming}
                                  onClick={() => void handleConfirmClaim(pending.referenceId)}
                                  className="px-3.5 py-1.5 rounded-md bg-[#8A6A35] hover:bg-[#735628] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                                >
                                  {isClaiming && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                  <span>{isClaiming ? 'Linking Inquiry...' : 'Confirm Claim'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isClaiming}
                                  onClick={() => setConfirmingClaimRefId(null)}
                                  className="px-3 py-1.5 rounded-md border border-[#C9D1DC] text-[#4A5260] hover:bg-[#F8FAFC] text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* Recent Inquiries Strip */}
            {!inquiriesLoading && !inquiriesError && recentInquiries.length > 0 && (
              <section
                aria-label="Recent inquiries"
                className="bg-white rounded-2xl p-6 border border-[#C9D1DC] shadow-xs"
              >
                <div className="flex items-center justify-between mb-4">
                  <h2 className="font-serif text-lg font-bold text-[#1F3A5F] flex items-center gap-2">
                    <Sparkles aria-hidden="true" className="w-4 h-4 text-[#B08D57]" />
                    <span>Recent Inquiries</span>
                  </h2>
                  <span className="text-[11px] text-[#64748B]">
                    Latest {recentInquiries.length} {recentInquiries.length === 1 ? 'submission' : 'submissions'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {recentInquiries.map((rec) => (
                    <button
                      key={`recent-${rec.referenceId}`}
                      type="button"
                      onClick={() => void handleInspectInquiry(rec)}
                      className="text-left p-3.5 rounded-xl border border-[#E2E8F0] hover:border-[#B08D57] bg-[#F8FAFC] hover:bg-white transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#1F3A5F]">
                          {rec.referenceId}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getStatusBadgeClasses(
                            rec.status
                          )}`}
                        >
                          <StatusIcon status={rec.status} />
                          <span>{rec.status}</span>
                        </span>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-[#1B1F27] truncate">
                        {formatRoomDisplayName(rec.roomId)}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
                        {rec.checkInDate
                          ? `${formatHumanReadableDate(rec.checkInDate)} → ${formatHumanReadableDate(rec.checkOutDate, 'TBD')}`
                          : rec.inquiryType}
                      </p>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Full Inquiry History */}
            <section className="bg-white rounded-2xl p-6 sm:p-8 border border-[#C9D1DC] shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-200 mb-5">
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#1F3A5F]">
                    My Room Inquiries
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Stay, rate confirmation, concierge, and event inquiries linked to your verified account. Submitting an inquiry does not guarantee availability or create a paid booking until confirmed by the Front Desk.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void fetchMyInquiries()}
                  disabled={inquiriesLoading}
                  aria-label="Refresh inquiries"
                  className="self-start sm:self-auto p-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-600 transition-colors cursor-pointer shrink-0"
                  title="Refresh inquiries"
                >
                  <RefreshCw className={`w-4 h-4 text-[#B08D57] ${inquiriesLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Status filter tabs + Search box */}
              {!inquiriesLoading && !inquiriesError && inquiries.length > 0 && (
                <div className="mb-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      role="tablist"
                      aria-label="Filter inquiries by status"
                      className="flex flex-wrap gap-1.5"
                    >
                      {STATUS_FILTER_OPTIONS.map((opt) => {
                        const active = statusFilter === opt;
                        return (
                          <button
                            key={opt}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setStatusFilter(opt)}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#1F3A5F] text-white border-[#1F3A5F]'
                                : 'bg-white text-[#4A5260] border-[#C9D1DC] hover:border-[#B08D57]'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    <div className="relative w-full sm:w-56">
                      <Search aria-hidden="true" className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        aria-label="Search inquiries"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search reference or room..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[#C9D1DC] text-xs text-[#1B1F27] focus:outline-none focus:border-[#B08D57]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {inquiriesLoading ? (
                <div role="status" aria-live="polite" className="py-16 text-center">
                  <Loader2 className="w-8 h-8 text-[#B08D57] animate-spin mx-auto mb-2" />
                  <p className="text-xs text-gray-500">Retrieving your inquiries from hotel records...</p>
                </div>
              ) : inquiriesError ? (
                <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                    <span>{inquiriesError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchMyInquiries()}
                    className="px-3 py-1 rounded border border-red-300 bg-white text-red-700 font-semibold hover:bg-red-50 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : inquiries.length === 0 ? (
                <div className="py-16 text-center text-gray-500">
                  <Clock aria-hidden="true" className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="font-serif text-lg font-medium text-gray-700">No Inquiries Found</p>
                  <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                    You have not submitted any room or event inquiries under your verified account yet.
                  </p>
                  <Link
                    to="/#rooms"
                    className="inline-block mt-4 px-4 py-2 rounded-lg bg-[#8A6A35] text-white text-xs font-semibold hover:bg-[#735628] transition-colors"
                  >
                    Explore Rooms & Submit Inquiry
                  </Link>
                </div>
              ) : filteredInquiries.length === 0 ? (
                <div className="py-12 text-center text-gray-500 border border-dashed border-[#C9D1DC] rounded-xl">
                  <p className="font-serif text-base font-medium text-[#1F3A5F]">
                    No Matching Inquiries
                  </p>
                  <p className="text-xs text-[#64748B] mt-1">
                    No inquiries matched your selected status filter or search query.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('All');
                      setSearchQuery('');
                    }}
                    className="mt-3 px-3.5 py-1.5 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredInquiries.map((inq) => (
                    <article
                      key={inq.referenceId}
                      className="p-5 rounded-xl border border-gray-200 bg-gray-50/50 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-[#1F3A5F]">
                            {inq.referenceId}
                          </span>
                          <span className="text-gray-300">·</span>
                          <span className="text-xs font-semibold text-gray-700">
                            {formatRoomDisplayName(inq.roomId)}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border self-start sm:self-auto ${getStatusBadgeClasses(
                            inq.status
                          )}`}
                        >
                          <StatusIcon status={inq.status} />
                          <span>{inq.status}</span>
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-600">
                        {inq.checkInDate && (
                          <div className="flex items-center gap-1.5">
                            <Calendar aria-hidden="true" className="w-3.5 h-3.5 text-gray-400" />
                            <span>
                              {formatHumanReadableDate(inq.checkInDate)} &rarr;{' '}
                              {formatHumanReadableDate(inq.checkOutDate, 'TBD')}
                            </span>
                          </div>
                        )}
                        <div>
                          <span>
                            Guests: <strong>{inq.guests}</strong> ({inq.inquiryType})
                          </span>
                        </div>
                      </div>

                      {inq.message && (
                        <div className="mt-3 p-3 rounded-lg bg-white border border-gray-200 text-xs text-gray-700">
                          <span className="font-semibold text-gray-500 text-[10px] uppercase block mb-0.5">
                            Your Notes:
                          </span>
                          <p className="italic">"{inq.message}"</p>
                        </div>
                      )}

                      <div className="mt-3 pt-2.5 border-t border-gray-200/70 text-[11px] text-gray-500 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>Received: {formatDateDisplay(inq.receivedAt)}</span>
                          <span>Front Desk: <strong>9692229676</strong></span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            detailTriggerRef.current = e.currentTarget;
                            void handleInspectInquiry(inq);
                          }}
                          className="font-semibold text-[#1F3A5F] hover:text-[#8A6A35] hover:underline cursor-pointer"
                        >
                          View Details
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {/* Verified Single Inquiry Details Modal */}
      {selectedInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-inquiry-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={closeDetailModal}
        >
          <div
            ref={detailModalRef}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-[#C9D1DC] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 z-10 bg-[#1F3A5F] text-white px-6 py-4 flex items-center justify-between border-b border-[#B08D57]/40 rounded-t-2xl">
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#E5C996] font-semibold">
                  Inquiry Record
                </p>
                <h3 id="guest-inquiry-detail-title" className="font-serif text-lg font-semibold font-mono">
                  {selectedInquiry.referenceId}
                </h3>
              </div>
              <button
                type="button"
                autoFocus
                aria-label="Close inquiry details"
                onClick={closeDetailModal}
                className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs text-[#1B1F27]">
              {detailLoading && (
                <div className="flex items-center gap-2 text-[#4A5260]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B08D57]" />
                  <span>Verifying latest inquiry status...</span>
                </div>
              )}

              {detailError && (
                <div role="alert" className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FCA5A5] text-[#991B1B]">
                  {detailError}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <span className="text-[#4A5260] font-medium">Current Status</span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getStatusBadgeClasses(
                    selectedInquiry.status
                  )}`}
                >
                  <StatusIcon status={selectedInquiry.status} />
                  <span>{selectedInquiry.status}</span>
                </span>
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <dt className="text-[#64748B]">Guest Name</dt>
                  <dd className="font-semibold text-[#1F3A5F] mt-0.5">{selectedInquiry.fullName}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Email</dt>
                  <dd className="font-semibold text-[#1F3A5F] mt-0.5 break-all">{selectedInquiry.email}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Room Category</dt>
                  <dd className="font-semibold mt-0.5">
                    {formatRoomDisplayName(selectedInquiry.roomId)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Inquiry Type &amp; Guests</dt>
                  <dd className="font-semibold mt-0.5">
                    {selectedInquiry.inquiryType} · {selectedInquiry.guests} guest(s)
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Check-In Date</dt>
                  <dd className="font-semibold mt-0.5">
                    {formatHumanReadableDate(selectedInquiry.checkInDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Check-Out Date</dt>
                  <dd className="font-semibold mt-0.5">
                    {formatHumanReadableDate(selectedInquiry.checkOutDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Submitted</dt>
                  <dd className="font-semibold mt-0.5">{formatDateDisplay(selectedInquiry.receivedAt)}</dd>
                </div>
                <div>
                  <dt className="text-[#64748B]">Last Updated</dt>
                  <dd className="font-semibold mt-0.5">
                    {selectedInquiry.updatedAt ? formatDateDisplay(selectedInquiry.updatedAt) : 'Awaiting review'}
                  </dd>
                </div>
              </dl>

              {selectedInquiry.message && (
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                    Submitted Notes
                  </p>
                  <p className="text-xs text-[#1B1F27] leading-relaxed">{selectedInquiry.message}</p>
                </div>
              )}

              <div className="p-3 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-[11px] text-[#744210]">
                Submitting an inquiry logs a request with our 24-hour Front Desk (Phone: <strong>9692229676</strong>).
                Availability and final rates require written confirmation from hotel management.
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
