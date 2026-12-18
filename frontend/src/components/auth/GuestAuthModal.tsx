import { useState, useEffect, useRef, useCallback, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  X,
  Mail,
  Lock,
  User as UserIcon,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  MailCheck,
  ShieldCheck,
  LogOut,
  CalendarCheck,
  Sparkles,
  ArrowRight,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';
import {
  sanitizeRedirectTarget,
  validateGuestPassword,
  validatePasswordChangeInputs,
  formatPasswordUpdateError,
  isPasswordUpdateSessionError,
  isUserEmailVerified,
  SUPABASE_MIN_PASSWORD_LENGTH,
  SUPABASE_MAX_PASSWORD_LENGTH,
} from '../../lib/redirect.ts';
import type { AuthView } from '../../types/auth.ts';

interface GuestAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: AuthView;
  returnDestination?: string | null;
  onNavigateDestination?: (destination: string) => void;
  isRouteModal?: boolean;
  sessionNotice?: string | null;
  prefillName?: string | null;
  prefillEmail?: string | null;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AuthViewFields = 'fullName' | 'email' | 'currentPassword' | 'password' | 'confirmPassword';
type ValidationErrorScope = AuthViewFields | 'passwordPair';

function classifyPasswordChangeErrorScope(message: string): ValidationErrorScope {
  const lower = message.toLowerCase();
  if (lower.includes('enter your current password')) {
    return 'currentPassword';
  }
  if (lower.includes('do not match')) {
    return 'passwordPair';
  }
  return 'password';
}

export function GuestAuthModal({
  isOpen,
  onClose,
  initialView = 'signin',
  returnDestination = null,
  onNavigateDestination,
  isRouteModal = false,
  sessionNotice = null,
  prefillName = null,
  prefillEmail = null,
}: GuestAuthModalProps) {
  const navigate = useNavigate();
  const {
    user,
    session,
    isAdmin,
    isConfigured,
    configError,
    isRecoveryMode,
    setIsRecoveryMode,
    authLinkError,
    clearAuthLinkError,
    authLinkNotice,
    clearAuthLinkNotice,
    expireSession,
    signIn,
    signUp,
    signOut,
    resendVerification,
    resetPassword,
    updatePassword,
  } = useAuth();

  const [view, setView] = useState<AuthView>(() => {
    if (isRecoveryMode) return 'update-password';
    if (user) return 'portal';
    return initialView;
  });

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Operational States
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationErrorScope, setValidationErrorScope] = useState<ValidationErrorScope | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState<number>(0);

  // Async & timer safety guards
  const isMountedRef = useRef(true);
  const submittingRef = useRef(false);
  const portalTimerRef = useRef<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const prevInitialViewRef = useRef<AuthView>(initialView);
  const onCloseRef = useRef(onClose);
  const onNavigateDestinationRef = useRef(onNavigateDestination);
  onCloseRef.current = onClose;
  onNavigateDestinationRef.current = onNavigateDestination;

  useFocusTrap(isOpen, dialogRef);

  const clearPortalTimer = useCallback(() => {
    if (portalTimerRef.current !== null) {
      window.clearTimeout(portalTimerRef.current);
      portalTimerRef.current = null;
    }
  }, []);

  const clearSensitiveFields = useCallback(() => {
    setCurrentPassword('');
    setPassword('');
    setConfirmPassword('');
    setShowCurrentPassword(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, []);

  const setValidationError = useCallback((message: string, scope: ValidationErrorScope) => {
    setErrorMessage(message);
    setValidationErrorScope(scope);
  }, []);

  const setServerError = useCallback((message: string) => {
    setErrorMessage(message);
    setValidationErrorScope(null);
  }, []);

  const clearAuthError = useCallback(() => {
    setErrorMessage(null);
    setValidationErrorScope(null);
  }, []);

  const clearValidationOnEdit = useCallback(
    (editedField: AuthViewFields) => {
      if (!validationErrorScope) return;
      const matches =
        validationErrorScope === editedField ||
        (validationErrorScope === 'passwordPair' &&
          (editedField === 'password' || editedField === 'confirmPassword'));
      if (matches) {
        setErrorMessage(null);
        setValidationErrorScope(null);
      }
    },
    [validationErrorScope]
  );

  const switchView = useCallback(
    (nextView: AuthView, options?: { preserveNotices?: boolean }) => {
      clearPortalTimer();
      clearSensitiveFields();
      if (!options?.preserveNotices) {
        clearAuthError();
        setSuccessMessage(null);
      }
      setView(nextView);
    },
    [clearPortalTimer, clearSensitiveFields, clearAuthError]
  );

  const handleClose = useCallback(() => {
    clearPortalTimer();
    clearSensitiveFields();
    clearAuthError();
    setSuccessMessage(null);
    clearAuthLinkError?.();
    clearAuthLinkNotice?.();
    onCloseRef.current();
  }, [clearPortalTimer, clearSensitiveFields, clearAuthError, clearAuthLinkError, clearAuthLinkNotice]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearPortalTimer();
    };
  }, [clearPortalTimer]);

  // Clear password fields whenever modal closes
  useEffect(() => {
    if (!isOpen) {
      clearPortalTimer();
      clearSensitiveFields();
    }
  }, [isOpen, clearPortalTimer, clearSensitiveFields]);

  // Cooldown interval for resend verification email
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const intervalId = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [resendCooldown]);

  // Sync recovery mode or user state changes cleanly without clobbering active Change Password mode
  useEffect(() => {
    if (isRecoveryMode) {
      switchView('update-password', { preserveNotices: true });
    } else if (
      user &&
      (view === 'signin' || view === 'signup' || (view === 'verification-pending' && isUserEmailVerified(user)))
    ) {
      if (isOpen && !isRouteModal && returnDestination && isUserEmailVerified(user)) {
        clearPortalTimer();
        clearSensitiveFields();
        clearAuthError();
        setSuccessMessage(null);
        clearAuthLinkError?.();
        clearAuthLinkNotice?.();
        onCloseRef.current();
        const dest = sanitizeRedirectTarget(returnDestination, '#contact', true);
        if (onNavigateDestinationRef.current) {
          onNavigateDestinationRef.current(dest);
        }
      } else {
        switchView('portal', { preserveNotices: true });
      }
    } else if (!user && (view === 'portal' || view === 'update-password')) {
      switchView('signin', { preserveNotices: true });
    }
  }, [
    user,
    isRecoveryMode,
    view,
    isOpen,
    isRouteModal,
    returnDestination,
    switchView,
    clearPortalTimer,
    clearSensitiveFields,
    clearAuthError,
    clearAuthLinkError,
    clearAuthLinkNotice,
  ]);

  // Sync initial view and surface expired/invalid link errors cleanly on open or route view change
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      prevInitialViewRef.current = initialView;
      return;
    }
    const justOpened = !wasOpenRef.current;
    const initialViewChanged = prevInitialViewRef.current !== initialView;
    wasOpenRef.current = true;
    prevInitialViewRef.current = initialView;

    if (!justOpened && !initialViewChanged && !authLinkError) {
      return;
    }

    setErrorMessage(authLinkError || null);
    setValidationErrorScope(null);
    setSuccessMessage(null);
    clearSensitiveFields();

    const trimmedPrefillName = typeof prefillName === 'string' ? prefillName.trim() : '';
    const trimmedPrefillEmail = typeof prefillEmail === 'string' ? prefillEmail.trim() : '';
    if (trimmedPrefillName) {
      setFullName(trimmedPrefillName);
    }
    if (trimmedPrefillEmail) {
      setEmail(trimmedPrefillEmail);
      setPendingEmail(trimmedPrefillEmail);
    } else if (user?.email && initialView === 'verification-pending') {
      setPendingEmail(user.email);
    }

    if (isRecoveryMode) {
      setView('update-password');
    } else if (user && !(initialView === 'verification-pending' && !isUserEmailVerified(user))) {
      setView('portal');
    } else {
      setView(initialView);
    }
  }, [isOpen, initialView, user, isRecoveryMode, authLinkError, prefillName, prefillEmail, clearSensitiveFields]);

  // Focus dialog container cleanly on open + Escape key handling
  useEffect(() => {
    if (!isOpen) return;
    dialogRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const isValidEmail = (val: string) => EMAIL_REGEX.test(val.trim());

  const navigateToDestination = (dest: string, fallback = '/dashboard') => {
    const safeDest = sanitizeRedirectTarget(dest, fallback, true);
    if (safeDest.startsWith('#')) {
      if (!isRouteModal) {
        handleClose();
      }
      if (onNavigateDestination) {
        onNavigateDestination(safeDest);
      } else {
        const el = document.getElementById(safeDest.slice(1));
        el?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    if (!isRouteModal) {
      handleClose();
    }
    if (onNavigateDestination) {
      onNavigateDestination(safeDest);
    } else {
      navigate(safeDest, { replace: true });
    }
  };

  // Handle Guest Login
  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    clearAuthError();
    setSuccessMessage(null);
    clearAuthLinkError?.();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setValidationError('Please enter a valid email address.', 'email');
      return;
    }
    if (!password) {
      setValidationError('Please enter your password.', 'password');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { data, error } = await signIn({ email: trimmedEmail, password });
      if (!isMountedRef.current) return;

      if (error) {
        const msg = error.message.toLowerCase();
        if (msg.includes('invalid login credentials') || msg.includes('invalid_grant')) {
          setServerError('Incorrect email or password. Please verify your credentials or use Forgot Password.');
        } else if (msg.includes('email not confirmed')) {
          setPendingEmail(trimmedEmail);
          switchView('verification-pending');
        } else {
          setServerError(error.message || 'Unable to sign in right now. Please try again.');
        }
        return;
      }

      clearSensitiveFields();
      const signedInRole =
        (data?.user?.app_metadata as Record<string, unknown> | undefined)?.role === 'admin'
          ? 'admin'
          : 'guest';

      if (returnDestination) {
        const fallbackDest = signedInRole === 'admin' ? '/admin' : '/dashboard';
        navigateToDestination(returnDestination, fallbackDest);
      } else if (signedInRole === 'admin' && isRouteModal) {
        navigateToDestination('/admin', '/admin');
      } else {
        switchView('portal');
      }
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  // Handle Guest Registration (Strict public guest scope)
  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    clearAuthError();
    setSuccessMessage(null);
    clearAuthLinkError?.();

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || trimmedName.length < 2) {
      setValidationError('Please enter your full name (minimum 2 characters).', 'fullName');
      return;
    }
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setValidationError('Please enter a valid email address.', 'email');
      return;
    }
    const pwdError = validateGuestPassword(password);
    if (pwdError) {
      setValidationError(pwdError, 'password');
      return;
    }
    if (password !== confirmPassword) {
      setValidationError('Passwords do not match. Please ensure both passwords match.', 'passwordPair');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { data, error } = await signUp({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
      });
      if (!isMountedRef.current) return;

      if (error) {
        const msg = error.message.toLowerCase();
        // Anti-enumeration: never confirm whether an email address is already registered
        if (msg.includes('user already registered') || msg.includes('already exists')) {
          clearSensitiveFields();
          setPendingEmail(trimmedEmail);
          switchView('verification-pending');
        } else {
          setServerError(error.message || 'Registration could not be completed. Please try again.');
        }
        return;
      }

      // Supabase returns identities: [] when an email is already registered & confirmation is enabled;
      // handle identically to new pending signups to avoid email enumeration.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        clearSensitiveFields();
        setPendingEmail(trimmedEmail);
        switchView('verification-pending');
        return;
      }

      clearSensitiveFields();

      // Check if email confirmation is required by Supabase
      if (data?.user && !data?.session) {
        setPendingEmail(trimmedEmail);
        switchView('verification-pending');
      } else {
        setSuccessMessage('Welcome to The Grandora Hotel! Your guest account has been created.');
        if (returnDestination) {
          navigateToDestination(returnDestination);
        } else {
          switchView('portal', { preserveNotices: true });
        }
      }
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  // Handle Resend Email Verification
  const handleResendVerification = async () => {
    if (submittingRef.current || resendCooldown > 0 || !resendVerification) return;
    const targetEmail = (pendingEmail || email).trim();
    if (!targetEmail || !isValidEmail(targetEmail)) {
      setValidationError('Please return to Sign In and enter a valid email address.', 'email');
      return;
    }

    clearAuthError();
    setSuccessMessage(null);
    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { error } = await resendVerification(targetEmail);
      if (!isMountedRef.current) return;

      if (error) {
        setServerError(error.message || 'Unable to resend verification email right now.');
        return;
      }

      setResendCooldown(30);
      setSuccessMessage(`A fresh verification link has been sent to ${targetEmail}.`);
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  // Handle Forgot Password
  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    clearAuthError();
    setSuccessMessage(null);
    clearAuthLinkError?.();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setValidationError('Please enter the email address associated with your account.', 'email');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { error } = await resetPassword(trimmedEmail);
      if (!isMountedRef.current) return;

      if (error) {
        setServerError(error.message || 'Unable to send password recovery link. Please try again.');
        return;
      }

      setSuccessMessage(
        `Password recovery instructions have been sent to ${trimmedEmail}. Please check your inbox and click the link to reset your password.`
      );
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  // Handle Password Update (Recovery flow or signed-in Change Password)
  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;

    clearAuthError();
    setSuccessMessage(null);

    if (!session && !user) {
      setServerError(
        isRecoveryMode
          ? 'Your recovery link has expired or is no longer valid. Please request a new password reset link.'
          : 'Your session has expired. Please sign in again before changing your password.'
      );
      return;
    }

    const isChangeFlow = view === 'update-password' && Boolean(user) && !isRecoveryMode;
    const validationErr = validatePasswordChangeInputs({
      currentPassword,
      newPassword: password,
      confirmPassword,
      requireCurrentPassword: isChangeFlow,
    });
    if (validationErr) {
      setValidationError(validationErr, classifyPasswordChangeErrorScope(validationErr));
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { error } = await updatePassword(
        isChangeFlow
          ? { currentPassword, newPassword: password }
          : { newPassword: password }
      );
      if (!isMountedRef.current) return;

      if (error) {
        if (!isRecoveryMode && isPasswordUpdateSessionError(error)) {
          await expireSession?.();
          if (!isMountedRef.current) return;
        }
        setServerError(formatPasswordUpdateError(error, isRecoveryMode));
        return;
      }

      const wasRecovery = isRecoveryMode;
      setIsRecoveryMode(false);
      clearAuthLinkError?.();
      clearAuthLinkNotice?.();
      clearSensitiveFields();
      setSuccessMessage(
        wasRecovery
          ? 'Your password has been successfully updated! You are now logged in.'
          : 'Your password has been updated successfully.'
      );
      clearPortalTimer();
      portalTimerRef.current = window.setTimeout(() => {
        if (!isMountedRef.current) return;
        portalTimerRef.current = null;
        if (user) {
          setView('portal');
        } else {
          setView('signin');
        }
      }, 1200);
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  // Handle Sign Out
  const handleSignOut = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    clearSensitiveFields();
    clearAuthError();
    setSuccessMessage(null);

    try {
      await signOut();
      if (!isMountedRef.current) return;
      switchView('signin');
    } finally {
      if (isMountedRef.current) {
        submittingRef.current = false;
        setSubmitting(false);
      }
    }
  };

  const isChangePasswordFlow = view === 'update-password' && Boolean(user) && !isRecoveryMode;
  const headerTitle =
    view === 'portal'
      ? 'Guest Portal'
      : view === 'signup'
        ? 'Guest Registration'
        : view === 'forgot-password'
          ? 'Password Recovery'
          : view === 'verification-pending'
            ? 'Verify Email'
            : view === 'update-password'
              ? isChangePasswordFlow
                ? 'Change Password'
                : 'Set New Password'
              : 'Guest Sign In';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200 overflow-y-auto"
      onClick={handleClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative w-full max-w-md bg-white rounded-xl shadow-2xl border border-[#C9D1DC] overflow-hidden focus:outline-none my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="bg-[#1F3A5F] text-white px-6 py-5 flex items-center justify-between border-b border-[#B08D57]/40">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center border border-[#B08D57]">
              <img
                src="/assets/grandora-crest-clean.png"
                alt="Grandora Crest"
                className="w-5 h-5 object-contain"
              />
            </div>
            <div>
              <h2 id="auth-modal-title" className="font-serif text-lg font-semibold tracking-wide">
                {headerTitle}
              </h2>
              <p className="text-xs text-white/75">The Grandora Hotel · Brahmapur</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Configuration Notice if Supabase keys missing */}
        {!isConfigured && (
          <div role="alert" className="m-5 p-3.5 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex items-start gap-2.5">
            <AlertCircle aria-hidden="true" className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#B45309]">Supabase Setup Pending</p>
              <p className="mt-1 leading-relaxed text-[#4A5260]">
                {configError || 'Please set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env to enable live guest authentication.'}
              </p>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="p-6">
          {/* Session Expiration / Email Confirmation Notice */}
          {(sessionNotice || authLinkNotice) && !errorMessage && !successMessage && (
            <div role="status" aria-live="polite" className="mb-4 p-3 rounded-md bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex items-start gap-2">
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <span className="leading-relaxed">{sessionNotice || authLinkNotice}</span>
            </div>
          )}

          {/* Error Notification */}
          {errorMessage && (
            <div role="alert" aria-live="assertive" className="mb-4 p-3 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <div className="leading-relaxed flex-1">
                <p>{errorMessage}</p>
                {(authLinkError || (view === 'update-password' && !session && !user)) && (
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthLinkError?.();
                      setIsRecoveryMode(false);
                      switchView('forgot-password');
                    }}
                    className="mt-1.5 font-semibold text-[#1F3A5F] underline hover:text-[#B08D57] cursor-pointer"
                  >
                    Request a new recovery link
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Success Notification */}
          {successMessage && (
            <div role="status" aria-live="polite" className="mb-4 p-3 rounded-md bg-[#ECFDF5] border border-[#6EE7B7] text-xs text-[#065F46] flex items-start gap-2">
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
              <span className="leading-relaxed">{successMessage}</span>
            </div>
          )}

          {/* VIEW: Guest Portal (Logged In) */}
          {view === 'portal' && user && (
            <div className="space-y-5">
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-full bg-[#1F3A5F] text-white flex items-center justify-center font-serif text-lg font-bold shrink-0">
                  {user.user_metadata?.full_name
                    ? user.user_metadata.full_name.charAt(0).toUpperCase()
                    : user.email?.charAt(0).toUpperCase() || 'G'}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-sm text-[#1F3A5F] truncate">
                      {user.user_metadata?.full_name || 'Valued Guest'}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                      <ShieldCheck aria-hidden="true" className="w-3 h-3" />
                      <span>{isAdmin ? 'Authorized Admin' : 'Verified Guest'}</span>
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] truncate mt-0.5">{user.email}</p>
                </div>
              </div>

              {/* Guest Privileges */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B08D57]">
                  Your Guest Privileges
                </p>
                <div className="grid grid-cols-1 gap-2 text-xs text-[#4A5260]">
                  <div className="flex items-center gap-2 p-2.5 rounded-md bg-[#F4F5F0] border border-[#E2E8F0]">
                    <Sparkles aria-hidden="true" className="w-4 h-4 text-[#B08D57] shrink-0" />
                    <span>Priority Front Desk follow-up on reservations</span>
                  </div>
                  <div className="flex items-center gap-2 p-2.5 rounded-md bg-[#F4F5F0] border border-[#E2E8F0]">
                    <CalendarCheck aria-hidden="true" className="w-4 h-4 text-[#B08D57] shrink-0" />
                    <span>Auto-filled inquiry and rate confirmation requests</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col gap-2.5">
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => {
                      if (!isRouteModal) handleClose();
                    }}
                    className="w-full py-2.5 px-4 rounded-md bg-[#FFF7E6] border border-[#B08D57] text-[#744210] text-xs font-semibold hover:bg-[#B08D57] hover:text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <ShieldCheck aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>Open Admin Console</span>
                  </Link>
                )}

                <Link
                  to="/dashboard"
                  onClick={() => {
                    if (!isRouteModal) {
                      handleClose();
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-md border border-[#B08D57] text-[#1F3A5F] text-xs font-semibold hover:bg-[#FFFBF0] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <UserIcon aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
                  <span>My Account & Inquiries Dashboard</span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    navigateToDestination(isRouteModal ? '/#contact' : '#contact');
                  }}
                  className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-white text-xs font-semibold hover:bg-[#2A4B78] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <span>Submit Room Inquiry</span>
                  <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => switchView('update-password')}
                  className="w-full py-2 px-4 rounded-md border border-[#C9D1DC] text-[#1F3A5F] text-xs font-semibold hover:bg-[#F8FAFC] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <KeyRound aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
                  <span>Change Password</span>
                </button>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSignOut}
                  className="w-full py-2.5 px-4 rounded-md border border-[#EF4444]/40 text-[#DC2626] text-xs font-semibold hover:bg-[#FEF2F2] transition-colors cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {submitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
                  )}
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {/* VIEW: Sign In */}
          {view === 'signin' && (
            <form onSubmit={handleSignIn} noValidate className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signin-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      clearValidationOnEdit('email');
                      setEmail(e.target.value);
                    }}
                    placeholder="Enter your email address"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-[#1F3A5F]" htmlFor="signin-password">
                    Password *
                  </label>
                  <button
                    type="button"
                    onClick={() => switchView('forgot-password')}
                    className="text-xs text-[#8A6A35] font-medium hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      clearValidationOnEdit('password');
                      setPassword(e.target.value);
                    }}
                    placeholder="Enter your password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-2.5 px-4 rounded-md bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Sign In to Guest Account</span>
              </button>

              <div className="pt-2 text-center text-xs text-[#4A5260] border-t border-gray-100">
                New guest?{' '}
                <button
                  type="button"
                  onClick={() => switchView('signup')}
                  className="text-[#8A6A35] font-semibold hover:underline cursor-pointer ml-1"
                >
                  Create an account
                </button>
              </div>
            </form>
          )}

          {/* VIEW: Sign Up */}
          {view === 'signup' && (
            <form onSubmit={handleSignUp} noValidate className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-name">
                  Full Name *
                </label>
                <div className="relative">
                  <UserIcon aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      clearValidationOnEdit('fullName');
                      setFullName(e.target.value);
                    }}
                    placeholder="Enter your full name"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      clearValidationOnEdit('email');
                      setEmail(e.target.value);
                    }}
                    placeholder="Enter your email address"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-password">
                  Password (min. {SUPABASE_MIN_PASSWORD_LENGTH} characters) *
                </label>
                <div className="relative">
                  <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                    maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      clearValidationOnEdit('password');
                      setPassword(e.target.value);
                    }}
                    placeholder="Create a strong password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Must be 8+ characters with uppercase, lowercase, number, and symbol.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-confirm-password">
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                    maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      clearValidationOnEdit('confirmPassword');
                      setConfirmPassword(e.target.value);
                    }}
                    placeholder="Confirm your password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                    aria-pressed={showConfirmPassword}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <p className="text-[11px] text-[#64748B]">
                By registering, you gain fast-track access to room reservations and concierge assistance.
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-2.5 px-4 rounded-md bg-[#8A6A35] hover:bg-[#735628] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Create Guest Account</span>
              </button>

              <div className="pt-2 text-center text-xs text-[#4A5260] border-t border-gray-100">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="text-[#1F3A5F] font-semibold hover:underline cursor-pointer ml-1"
                >
                  Sign In
                </button>
              </div>
            </form>
          )}

          {/* VIEW: Verification Pending */}
          {view === 'verification-pending' && (
            <div className="text-center py-2 space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#ECFDF5] text-[#059669] flex items-center justify-center mx-auto border border-[#A7F3D0]">
                <MailCheck aria-hidden="true" className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#1F3A5F]">
                  Verify Your Email Address
                </h3>
                <p className="mt-2 text-xs text-[#4A5260] leading-relaxed">
                  If <strong className="text-[#1F3A5F] font-semibold">{pendingEmail || email}</strong> is
                  eligible for registration, we have sent an authentication link to confirm your email and
                  activate your guest portal. Already registered? Please sign in or use Forgot Password instead.
                </p>
              </div>

              <div className="pt-2 flex flex-col gap-2">
                {resendVerification && (
                  <button
                    type="button"
                    disabled={submitting || resendCooldown > 0}
                    onClick={handleResendVerification}
                    className="w-full py-2 px-4 rounded-md border border-[#B08D57] text-[#1F3A5F] text-xs font-semibold hover:bg-[#FFFBF0] transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
                    )}
                    <span>
                      {resendCooldown > 0
                        ? `Resend Verification Email (${resendCooldown}s)`
                        : 'Resend Verification Email'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-white text-xs font-semibold hover:bg-[#2A4B78] transition-colors cursor-pointer"
                >
                  Proceed to Sign In
                </button>
              </div>
            </div>
          )}

          {/* VIEW: Forgot Password */}
          {view === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} noValidate className="space-y-4">
              <p className="text-xs text-[#4A5260] leading-relaxed">
                Enter your registered email address and we will send you a secure link to reset your password.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="forgot-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      clearValidationOnEdit('email');
                      setEmail(e.target.value);
                    }}
                    placeholder="Enter your email address"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Password Reset Link</span>
              </button>

              <div className="pt-2 text-center text-xs text-[#4A5260] border-t border-gray-100">
                Remembered your password?{' '}
                <button
                  type="button"
                  onClick={() => switchView('signin')}
                  className="text-[#8A6A35] font-semibold hover:underline cursor-pointer ml-1"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {/* VIEW: Set New Password / Change Password */}
          {view === 'update-password' && (
            <form onSubmit={handleUpdatePassword} noValidate className="space-y-4">
              <p className="text-xs text-[#4A5260] leading-relaxed">
                {isChangePasswordFlow
                  ? `Enter your current password to set a new password for ${user?.email || 'your Grandora Hotel account'}.`
                  : 'Please enter a new password for your Grandora Hotel guest account.'}
              </p>

              {isChangePasswordFlow && (
                <div>
                  <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="update-current-password">
                    Current Password *
                  </label>
                  <div className="relative">
                    <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="update-current-password"
                      type={showCurrentPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => {
                        clearValidationOnEdit('currentPassword');
                        setCurrentPassword(e.target.value);
                      }}
                      placeholder="Enter current password"
                      className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                      aria-pressed={showCurrentPassword}
                      className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                    >
                      {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="update-password">
                  New Password (min. {SUPABASE_MIN_PASSWORD_LENGTH} characters) *
                </label>
                <div className="relative">
                  <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="update-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                    maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => {
                      clearValidationOnEdit('password');
                      setPassword(e.target.value);
                    }}
                    placeholder="Enter new password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-[#64748B]">
                  Must be 8+ characters with uppercase, lowercase, number, and symbol.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="update-confirm-password">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <Lock aria-hidden="true" className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="update-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={SUPABASE_MIN_PASSWORD_LENGTH}
                    maxLength={SUPABASE_MAX_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      clearValidationOnEdit('confirmPassword');
                      setConfirmPassword(e.target.value);
                    }}
                    placeholder="Confirm new password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                    aria-pressed={showConfirmPassword}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isChangePasswordFlow ? 'Update Account Password' : 'Set New Password'}</span>
              </button>

              {isChangePasswordFlow ? (
                <div className="pt-2 text-center border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => switchView('portal')}
                    className="text-xs font-semibold text-[#1F3A5F] hover:text-[#B08D57] hover:underline cursor-pointer"
                  >
                    Back to Guest Portal
                  </button>
                </div>
              ) : (
                <div className="pt-2 text-center border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthLinkError?.();
                      clearAuthLinkNotice?.();
                      setIsRecoveryMode(false);
                      switchView('signin');
                    }}
                    className="text-xs text-[#8A6A35] font-semibold hover:underline cursor-pointer"
                  >
                    Cancel &amp; Return to Sign In
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
