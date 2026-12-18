import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Phone, Globe, MapPin, Clock, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import type { AuthView } from '../../types/auth.ts';
import type {
  HotelOverview,
  InquiryConfirmation,
  InquirySubmission,
  RoomCategory,
} from '../../types/hotel.ts';
import {
  addDaysToIsoDate,
  CONFERENCE_HALL_MAX_GUESTS,
  CONCIERGE_REQUEST_MAX_GUESTS,
  getHotelLocalDateIso,
  getMaxGuestsForInquiry,
  MAX_STAY_NIGHTS,
  PRIVATE_EVENT_MAX_GUESTS,
  validateInquiryForm,
  type InquiryFieldErrors,
  type InquiryFormInput,
} from '../../lib/inquiryValidation.ts';
import {
  clearPendingInquiryDraft,
  loadPendingInquiryDraft,
  savePendingInquiryDraft,
} from '../../lib/pendingInquiryDraft.ts';
import { isSessionExpired, isUserEmailVerified } from '../../lib/redirect.ts';

interface OpenAuthOptions {
  prefillName?: string | null;
  prefillEmail?: string | null;
  sessionNotice?: string | null;
}

interface ContactSectionProps {
  overview: HotelOverview;
  rooms: RoomCategory[];
  preselectedRoomId: string | null;
  onOpenAi?: (prompt?: string) => void;
  onOpenAuth?: (view?: AuthView, returnDestination?: string, options?: OpenAuthOptions) => void;
}

function formatRateLabel(rate: number | null): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate) || rate <= 0) {
    return 'Rate on Inquiry';
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rate);
}

export function ContactSection({
  overview,
  rooms,
  preselectedRoomId,
  onOpenAuth,
}: ContactSectionProps) {
  const { user, session, loading: authLoading, expireSession } = useAuth();
  const isEmailVerified = isUserEmailVerified(user);
  const defaultRoomId = preselectedRoomId ?? rooms[0]?.id ?? 'deluxe-room';

  const [form, setForm] = useState<InquiryFormInput>({
    fullName: '',
    email: '',
    phone: '',
    checkInDate: '',
    checkOutDate: '',
    guests: 2,
    roomId: defaultRoomId,
    inquiryType: 'Reservation Inquiry',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<InquiryFieldErrors>({});
  const [confirmation, setConfirmation] = useState<InquiryConfirmation | null>(null);
  const [restoredFromDraft, setRestoredFromDraft] = useState(false);

  const submittingRef = useRef(false);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const prevUserIdRef = useRef<string | null>(null);
  const appliedInitialDraftRef = useRef(false);
  const dirtyContactRef = useRef({
    fullName: false,
    email: false,
    phone: false,
  });

  // Synchronize contact auto-fill and saved inquiry drafts across auth transitions
  useEffect(() => {
    let cancelled = false;
    if (authLoading || cancelled) return;

    const currentUserId = user?.id ?? null;
    const prevUserId = prevUserIdRef.current;

    if (!currentUserId) {
      // On explicit logout, wipe account-populated contact fields, pending draft, and confirmation
      if (prevUserId !== null) {
        clearPendingInquiryDraft();
        setRestoredFromDraft(false);
        dirtyContactRef.current = { fullName: false, email: false, phone: false };
        setConfirmation(null);
        setError(null);
        setFieldErrors({});
        setForm((prev) => ({
          ...prev,
          fullName: '',
          email: '',
          phone: '',
        }));
      } else if (!appliedInitialDraftRef.current) {
        appliedInitialDraftRef.current = true;
        const draft = loadPendingInquiryDraft();
        if (draft) {
          const validRoomId = rooms.some((r) => r.id === draft.roomId) ? draft.roomId : defaultRoomId;
          dirtyContactRef.current = {
            fullName: Boolean(draft.fullName),
            email: Boolean(draft.email),
            phone: Boolean(draft.phone),
          };
          setForm({
            fullName: draft.fullName,
            email: draft.email,
            phone: draft.phone,
            checkInDate: draft.checkInDate,
            checkOutDate: draft.checkOutDate,
            guests: draft.guests,
            roomId: validRoomId,
            inquiryType: draft.inquiryType,
            message: draft.message,
          });
        }
      }
      prevUserIdRef.current = null;
      return;
    }

    const nextProfileName =
      typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
    const nextProfileEmail = typeof user?.email === 'string' ? user.email.trim() : '';
    const nextProfilePhone =
      typeof user?.user_metadata?.phone === 'string' ? user.user_metadata.phone.trim() : '';

    if (prevUserId !== currentUserId) {
      const switchingAccounts = prevUserId !== null;
      if (switchingAccounts) {
        clearPendingInquiryDraft();
        setRestoredFromDraft(false);
      }

      const draft = !switchingAccounts ? loadPendingInquiryDraft() : null;
      setConfirmation(null);
      setError(null);
      setFieldErrors({});

      if (draft) {
        const validRoomId = rooms.some((r) => r.id === draft.roomId) ? draft.roomId : defaultRoomId;
        dirtyContactRef.current = {
          fullName: Boolean(draft.fullName),
          email: Boolean(draft.email),
          phone: Boolean(draft.phone),
        };
        setForm({
          fullName: draft.fullName || nextProfileName,
          email: draft.email || nextProfileEmail,
          phone: draft.phone || nextProfilePhone,
          checkInDate: draft.checkInDate,
          checkOutDate: draft.checkOutDate,
          guests: draft.guests,
          roomId: validRoomId,
          inquiryType: draft.inquiryType,
          message: draft.message,
        });
        setRestoredFromDraft(isUserEmailVerified(user));
      } else {
        dirtyContactRef.current = { fullName: false, email: false, phone: false };
        setForm((prev) => ({
          ...prev,
          fullName: nextProfileName,
          email: nextProfileEmail,
          phone: nextProfilePhone,
        }));
        setRestoredFromDraft(false);
      }
      prevUserIdRef.current = currentUserId;
    } else {
      // Routine session refresh or verification status update for the same user
      const draft = loadPendingInquiryDraft();
      if (draft && isUserEmailVerified(user) && !restoredFromDraft) {
        const validRoomId = rooms.some((r) => r.id === draft.roomId) ? draft.roomId : defaultRoomId;
        setForm({
          fullName: draft.fullName || nextProfileName,
          email: draft.email || nextProfileEmail,
          phone: draft.phone || nextProfilePhone,
          checkInDate: draft.checkInDate,
          checkOutDate: draft.checkOutDate,
          guests: draft.guests,
          roomId: validRoomId,
          inquiryType: draft.inquiryType,
          message: draft.message,
        });
        setRestoredFromDraft(true);
      } else {
        setForm((prev) => ({
          ...prev,
          fullName: dirtyContactRef.current.fullName || prev.fullName ? prev.fullName : nextProfileName,
          email: dirtyContactRef.current.email || prev.email ? prev.email : nextProfileEmail,
          phone: dirtyContactRef.current.phone || prev.phone ? prev.phone : nextProfilePhone,
        }));
      }
    }

    return () => {
      cancelled = true;
    };
  }, [user, authLoading, defaultRoomId, rooms, restoredFromDraft]);

  useEffect(() => {
    if (preselectedRoomId) {
      setForm((prev) => ({
        ...prev,
        roomId: preselectedRoomId,
      }));
      setConfirmation(null);
    }
  }, [preselectedRoomId]);

  const todayIso = getHotelLocalDateIso();
  const minCheckOutIso =
    form.checkInDate && form.checkInDate >= todayIso
      ? addDaysToIsoDate(form.checkInDate, 1)
      : addDaysToIsoDate(todayIso, 1);
  const maxCheckOutIso =
    form.checkInDate && form.checkInDate >= todayIso
      ? addDaysToIsoDate(form.checkInDate, MAX_STAY_NIGHTS)
      : undefined;

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === form.roomId),
    [rooms, form.roomId]
  );
  const maxGuestsAllowed = getMaxGuestsForInquiry(form.inquiryType, selectedRoom);

  const extractApiError = (data: unknown, fallback: string): string => {
    if (!data || typeof data !== 'object') return fallback;
    const obj = data as { error?: string; detail?: string | Array<{ msg?: string }> };
    if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
    if (typeof obj.detail === 'string' && obj.detail.trim()) return obj.detail;
    if (Array.isArray(obj.detail) && obj.detail.length > 0 && obj.detail[0]?.msg) {
      return obj.detail[0].msg.replace(/^Value error,\s*/i, '');
    }
    return fallback;
  };

  const clearFieldError = (field: keyof InquiryFieldErrors) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSubmitAnotherInquiry = () => {
    clearPendingInquiryDraft();
    setRestoredFromDraft(false);
    dirtyContactRef.current = { fullName: false, email: false, phone: false };
    setConfirmation(null);
    setError(null);
    setFieldErrors({});
    setSubmitting(false);
    submittingRef.current = false;

    const activeName =
      user && typeof user.user_metadata?.full_name === 'string'
        ? user.user_metadata.full_name.trim()
        : '';
    const activeEmail = user && typeof user.email === 'string' ? user.email.trim() : '';
    const activePhone =
      user && typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone.trim() : '';

    setForm({
      fullName: activeName,
      email: activeEmail,
      phone: activePhone,
      checkInDate: '',
      checkOutDate: '',
      guests: 2,
      roomId: defaultRoomId,
      inquiryType: 'Reservation Inquiry',
      message: '',
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    setError(null);
    setFieldErrors({});

    const validation = validateInquiryForm(form, selectedRoom, overview.phone);
    if (!validation.isValid || !validation.sanitizedPayload) {
      setFieldErrors(validation.errors);
      const count = Object.keys(validation.errors).length;
      setError(
        count === 1
          ? 'Please review the highlighted field below before submitting your inquiry.'
          : `Please review the ${count} highlighted fields below before submitting your inquiry.`
      );
      requestAnimationFrame(() => errorBannerRef.current?.focus());
      return;
    }

    if (!user || !session || isSessionExpired(session)) {
      savePendingInquiryDraft(form);
      if (onOpenAuth) {
        onOpenAuth('signup', '#contact', {
          prefillName: form.fullName.trim(),
          prefillEmail: form.email.trim(),
          sessionNotice:
            'A verified Grandora guest account is required to submit an inquiry. Create an account or sign in — your inquiry details are saved.',
        });
      } else {
        setError('Please register or sign in with a verified guest account before submitting your inquiry.');
        requestAnimationFrame(() => errorBannerRef.current?.focus());
      }
      return;
    }

    if (!isEmailVerified) {
      savePendingInquiryDraft(form);
      if (onOpenAuth) {
        onOpenAuth('verification-pending', '#contact', {
          prefillName: form.fullName.trim(),
          prefillEmail: (user.email || form.email).trim(),
          sessionNotice:
            'Please verify your email address before submitting your inquiry. Your inquiry details are saved.',
        });
      } else {
        setError('Please verify your email address before submitting your inquiry.');
        requestAnimationFrame(() => errorBannerRef.current?.focus());
      }
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      };

      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers,
        body: JSON.stringify(validation.sanitizedPayload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 401) {
          savePendingInquiryDraft(form);
          expireSession?.();
          onOpenAuth?.('signin', '#contact', {
            prefillName: form.fullName.trim(),
            prefillEmail: (user.email || form.email).trim(),
            sessionNotice:
              'Your guest session has expired or needs sign-in. Sign in to review and confirm your saved inquiry.',
          });
          throw new Error(
            extractApiError(
              data,
              'Please sign in with a verified guest account before submitting your inquiry.'
            )
          );
        }
        if (response.status === 403) {
          savePendingInquiryDraft(form);
          onOpenAuth?.('verification-pending', '#contact', {
            prefillName: form.fullName.trim(),
            prefillEmail: (user.email || form.email).trim(),
            sessionNotice:
              'Please verify your email address before submitting your inquiry. Your inquiry details are saved.',
          });
          throw new Error(
            extractApiError(data, 'Please verify your email address before submitting an inquiry.')
          );
        }
        if (response.status === 429) {
          throw new Error(
            extractApiError(
              data,
              `Too many inquiry requests received. Please wait a moment or call our 24-hour Front Desk at ${overview.phone}.`
            )
          );
        }
        if (response.status >= 502) {
          throw new Error(
            `Our inquiry desk service is temporarily unreachable. Please retry in a moment or call ${overview.phone}.`
          );
        }
        throw new Error(extractApiError(data, 'Unable to submit your inquiry.'));
      }

      const confirmed = data as InquiryConfirmation;
      clearPendingInquiryDraft();
      setRestoredFromDraft(false);

      // Never keep raw claimToken inside React UI state rendered to the confirmation card
      setConfirmation({
        referenceId: confirmed.referenceId,
        statusLabel: confirmed.statusLabel,
        receivedAt: confirmed.receivedAt,
        message: confirmed.message,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to submit your inquiry right now. Please retry or call ${overview.phone}.`
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left column: Direct hotel contact info */}
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
              Contact &amp; Reservations
            </p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
              Get in Touch with Our Front Desk
            </h2>
            <div aria-hidden="true" className="w-12 h-[1.5px] bg-[#B08D57] mt-5 mb-6" />

            <p className="text-base text-[#4A5260] leading-relaxed">
              Our front desk is staffed 24 hours a day, 7 days a week to assist with room bookings, group reservations, banquet inquiries, and guest services.
            </p>

            <div className="mt-8 space-y-4 text-sm text-[#1B1F27]">
              <div className="flex items-start gap-3.5">
                <MapPin aria-hidden="true" className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Location &amp; Address</p>
                  <p className="mt-1 text-xs text-[#4A5260] leading-relaxed">{overview.address}</p>
                  <p className="mt-1 text-xs font-medium text-[#1F3A5F]">Landmark: {overview.landmark}</p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone aria-hidden="true" className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Front Desk Phone (24 Hours)</p>
                  <a href={`tel:${overview.phone}`} className="mt-1 text-xs text-[#1D4ED8] hover:underline block font-mono">
                    {overview.phone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Globe aria-hidden="true" className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Official Website</p>
                  <a
                    href={`https://${overview.website}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 text-xs text-[#1D4ED8] hover:underline block"
                  >
                    {overview.website}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Clock aria-hidden="true" className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Operating Hours</p>
                  <p className="mt-1 text-xs text-[#4A5260]">{overview.frontDeskHours}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right column: Direct Inquiry Form */}
          <div className="lg:col-span-7 bg-[#F3F5F8] border border-[#C9D1DC] rounded-xl p-6 sm:p-8">
            <h3 className="font-serif text-2xl font-semibold text-[#1F3A5F]">
              Submit a Guest Inquiry
            </h3>
            <p className="mt-1.5 text-xs text-[#4A5260]">
              A verified Grandora Hotel guest account is required to submit an inquiry. Submitting an inquiry is not a confirmed reservation until confirmed in writing by the front desk.
            </p>

            {user && isEmailVerified ? (
              <div className="mt-3.5 p-2.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex flex-col gap-1">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#047857] shrink-0" />
                  <span>
                    Inquiring as <strong>{user.user_metadata?.full_name || user.email}</strong> (Verified Guest)
                  </span>
                </span>
                {restoredFromDraft && (
                  <span className="text-[11px] text-[#047857] leading-snug">
                    Your account is verified and your saved inquiry details have been restored. Please review below and click{' '}
                    <strong>Submit Inquiry to Front Desk</strong> to confirm submission.
                  </span>
                )}
              </div>
            ) : user && !isEmailVerified ? (
              <div className="mt-3.5 p-3 rounded-md bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex flex-wrap items-center justify-between gap-2">
                <span>
                  A verified guest account is required before submission. Please verify <strong>{user.email}</strong> to continue.
                </span>
                {onOpenAuth && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAuth('verification-pending', '#contact', {
                        prefillName: form.fullName.trim() || String(user.user_metadata?.full_name || ''),
                        prefillEmail: (user.email || form.email).trim(),
                      })
                    }
                    className="font-semibold text-[#8A6A35] hover:underline cursor-pointer"
                  >
                    Verify Email
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-3.5 p-3 rounded-md bg-[#FFFBF0] border border-[#E5C996] text-xs text-[#744210] flex flex-wrap items-center justify-between gap-2">
                <span>
                  A verified guest account is required to submit an inquiry. Fill in your inquiry details below to continue with registration or sign in.
                </span>
                {onOpenAuth && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAuth('signup', '#contact', {
                          prefillName: form.fullName.trim(),
                          prefillEmail: form.email.trim(),
                        })
                      }
                      className="font-semibold text-[#8A6A35] hover:underline cursor-pointer"
                    >
                      Register
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAuth('signin', '#contact', {
                          prefillName: form.fullName.trim(),
                          prefillEmail: form.email.trim(),
                        })
                      }
                      className="font-semibold text-[#1F3A5F] hover:underline cursor-pointer"
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>
            )}

            {confirmation ? (
              <div
                role="status"
                aria-live="polite"
                className="mt-6 p-6 rounded-lg bg-white border border-[#A7F3D0] shadow-xs"
              >
                <div className="flex items-center gap-2 text-[#047857] font-semibold text-base">
                  <CheckCircle2 aria-hidden="true" className="w-5 h-5" />
                  <span>Inquiry Successfully Logged</span>
                </div>
                <p className="mt-2 text-sm text-[#1B1F27] leading-relaxed">
                  {confirmation.message}
                </p>
                <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>
                    Reference ID: <b className="text-[#1F3A5F] font-mono">{confirmation.referenceId}</b>
                  </span>
                  <span>
                    Status: <b className="text-[#B45309]">{confirmation.statusLabel}</b>
                  </span>
                </div>
                <p className="mt-3 text-[11px] text-[#047857] bg-[#ECFDF5] border border-[#A7F3D0] rounded-md px-3 py-2">
                  This inquiry is linked to your verified Guest Portal account and can be tracked anytime in My Inquiries.
                </p>
                <button
                  type="button"
                  onClick={handleSubmitAnotherInquiry}
                  className="mt-5 w-full py-2.5 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                >
                  Submit Another Inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
                {error && (
                  <div
                    ref={errorBannerRef}
                    tabIndex={-1}
                    role="alert"
                    aria-live="polite"
                    className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C] flex items-start gap-2 focus:outline-none"
                  >
                    <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="inquiry-fullName" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Full Name *
                    </label>
                    <input
                      id="inquiry-fullName"
                      type="text"
                      required
                      maxLength={100}
                      autoComplete="name"
                      value={form.fullName}
                      aria-invalid={Boolean(fieldErrors.fullName)}
                      aria-describedby={fieldErrors.fullName ? 'inquiry-fullName-error' : undefined}
                      onChange={(e) => {
                        dirtyContactRef.current.fullName = true;
                        clearFieldError('fullName');
                        setForm({ ...form, fullName: e.target.value });
                      }}
                      placeholder="Enter your name"
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.fullName ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p id="inquiry-fullName-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.fullName}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="inquiry-email" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Email Address *
                    </label>
                    <input
                      id="inquiry-email"
                      type="email"
                      required
                      maxLength={150}
                      autoComplete="email"
                      value={form.email}
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? 'inquiry-email-error' : undefined}
                      onChange={(e) => {
                        dirtyContactRef.current.email = true;
                        clearFieldError('email');
                        setForm({ ...form, email: e.target.value });
                      }}
                      placeholder="Enter your Gmail"
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.email ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p id="inquiry-email-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.email}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="inquiry-phone" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Phone Number
                    </label>
                    <input
                      id="inquiry-phone"
                      type="tel"
                      maxLength={30}
                      autoComplete="tel"
                      value={form.phone}
                      aria-invalid={Boolean(fieldErrors.phone)}
                      aria-describedby={fieldErrors.phone ? 'inquiry-phone-error' : undefined}
                      onChange={(e) => {
                        dirtyContactRef.current.phone = true;
                        clearFieldError('phone');
                        setForm({ ...form, phone: e.target.value });
                      }}
                      placeholder="Enter your phone number"
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.phone ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p id="inquiry-phone-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.phone}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="inquiry-roomId" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Room Category
                    </label>
                    <select
                      id="inquiry-roomId"
                      value={form.roomId}
                      onChange={(e) => {
                        clearFieldError('guests');
                        setForm({ ...form, roomId: e.target.value });
                      }}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} ({formatRateLabel(r.publishedRateInr)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label htmlFor="inquiry-type" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Inquiry Type
                    </label>
                    <select
                      id="inquiry-type"
                      value={form.inquiryType}
                      onChange={(e) => {
                        clearFieldError('guests');
                        setForm({
                          ...form,
                          inquiryType: e.target.value as InquirySubmission['inquiryType'],
                        });
                      }}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    >
                      <option value="Reservation Inquiry">Reservation Inquiry</option>
                      <option value="Rate Confirmation">Rate Confirmation</option>
                      <option value="Private Event">Private Event</option>
                      <option value="Concierge Request">Concierge Request</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="inquiry-checkin" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Check-In Date
                    </label>
                    <input
                      id="inquiry-checkin"
                      type="date"
                      min={todayIso}
                      value={form.checkInDate}
                      aria-invalid={Boolean(fieldErrors.checkInDate)}
                      aria-describedby={fieldErrors.checkInDate ? 'inquiry-checkin-error' : undefined}
                      onChange={(e) => {
                        clearFieldError('checkInDate');
                        clearFieldError('checkOutDate');
                        setForm({ ...form, checkInDate: e.target.value });
                      }}
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.checkInDate ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.checkInDate && (
                      <p id="inquiry-checkin-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.checkInDate}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="inquiry-checkout" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Check-Out Date
                    </label>
                    <input
                      id="inquiry-checkout"
                      type="date"
                      min={minCheckOutIso}
                      max={maxCheckOutIso}
                      value={form.checkOutDate}
                      aria-invalid={Boolean(fieldErrors.checkOutDate)}
                      aria-describedby={fieldErrors.checkOutDate ? 'inquiry-checkout-error' : undefined}
                      onChange={(e) => {
                        clearFieldError('checkOutDate');
                        setForm({ ...form, checkOutDate: e.target.value });
                      }}
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.checkOutDate ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.checkOutDate && (
                      <p id="inquiry-checkout-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.checkOutDate}
                      </p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="inquiry-guests" className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Number of Guests
                    </label>
                    <input
                      id="inquiry-guests"
                      type="number"
                      min={1}
                      max={maxGuestsAllowed}
                      step={1}
                      value={form.guests}
                      aria-invalid={Boolean(fieldErrors.guests)}
                      aria-describedby={
                        fieldErrors.guests ? 'inquiry-guests-error' : 'inquiry-guests-hint'
                      }
                      onChange={(e) => {
                        clearFieldError('guests');
                        setForm({ ...form, guests: e.target.value });
                      }}
                      className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                        fieldErrors.guests ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                      }`}
                    />
                    {fieldErrors.guests ? (
                      <p id="inquiry-guests-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                        {fieldErrors.guests}
                      </p>
                    ) : (
                      <p id="inquiry-guests-hint" className="mt-1 text-[11px] text-[#4A5260]">
                        {form.inquiryType === 'Private Event'
                          ? `Grand Banquet Hall up to ${PRIVATE_EVENT_MAX_GUESTS} guests · Conference Hall up to ${CONFERENCE_HALL_MAX_GUESTS} guests.`
                          : form.inquiryType === 'Concierge Request'
                            ? `Concierge inquiries support up to ${CONCIERGE_REQUEST_MAX_GUESTS} guests.`
                            : selectedRoom
                              ? `${selectedRoom.name}: ${selectedRoom.maxOccupancy}.`
                              : 'Enter total guests for your stay inquiry.'}
                      </p>
                    )}
                  </div>
                  <div className="flex items-end pb-1">
                    <p className="text-[11px] text-[#4A5260] leading-snug">
                      Published rates exclude GST. Final room rate and availability require written front-desk confirmation.
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label htmlFor="inquiry-message" className="block text-xs font-medium text-[#1F3A5F]">
                      Special Inquiries or Requests
                    </label>
                    <span className="text-[11px] text-[#64748B] tabular-nums" aria-hidden="true">
                      {form.message.length}/1000
                    </span>
                  </div>
                  <textarea
                    id="inquiry-message"
                    rows={3}
                    maxLength={1000}
                    value={form.message}
                    aria-invalid={Boolean(fieldErrors.message)}
                    aria-describedby={fieldErrors.message ? 'inquiry-message-error' : undefined}
                    onChange={(e) => {
                      clearFieldError('message');
                      setForm({ ...form, message: e.target.value });
                    }}
                    placeholder="Enter any requests regarding arrival timings, dietary needs, or conference space..."
                    className={`w-full px-3 py-2 rounded-md border bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57] ${
                      fieldErrors.message ? 'border-[#DC2626]' : 'border-[#C9D1DC]'
                    }`}
                  />
                  {fieldErrors.message && (
                    <p id="inquiry-message-error" role="alert" className="mt-1 text-[11px] text-[#B91C1C]">
                      {fieldErrors.message}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-md bg-[#8A6A35] text-sm font-semibold text-white hover:bg-[#735628] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                >
                  {submitting ? 'Logging Inquiry...' : 'Submit Inquiry to Front Desk'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
