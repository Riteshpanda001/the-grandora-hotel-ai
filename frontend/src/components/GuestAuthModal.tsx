import { useState, useEffect, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AuthView } from '../types/auth.ts';

interface GuestAuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: AuthView;
  returnDestination?: string | null;
  onNavigateDestination?: (destination: string) => void;
}

export function GuestAuthModal({
  isOpen,
  onClose,
  initialView = 'signin',
  returnDestination = null,
  onNavigateDestination,
}: GuestAuthModalProps) {
  const {
    user,
    isConfigured,
    configError,
    isRecoveryMode,
    setIsRecoveryMode,
    signIn,
    signUp,
    signOut,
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
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // States
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string>('');

  // Sync recovery mode or user state changes
  useEffect(() => {
    if (isRecoveryMode) {
      setView('update-password');
    } else if (user && (view === 'signin' || view === 'signup')) {
      setView('portal');
    } else if (!user && view === 'portal') {
      setView('signin');
    }
  }, [user, isRecoveryMode, view]);

  // Sync initial view when modal re-opens
  useEffect(() => {
    if (isOpen) {
      setErrorMessage(null);
      setSuccessMessage(null);
      if (isRecoveryMode) {
        setView('update-password');
      } else if (user) {
        setView('portal');
      } else {
        setView(initialView);
      }
    }
  }, [isOpen, initialView, user, isRecoveryMode]);

  // Keyboard Escape listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Validation helpers
  const isValidEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  // Handle Guest Login
  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setSubmitting(true);
    const { error } = await signIn({ email: trimmedEmail, password });
    setSubmitting(false);

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('invalid login credentials') || msg.includes('invalid_grant')) {
        setErrorMessage('Incorrect email or password. Please verify your credentials or use Forgot Password.');
      } else if (msg.includes('email not confirmed')) {
        setPendingEmail(trimmedEmail);
        setView('verification-pending');
      } else {
        setErrorMessage(error.message || 'Unable to sign in right now. Please try again.');
      }
      return;
    }

    // Success: check if a protected destination was requested
    if (returnDestination && onNavigateDestination) {
      onClose();
      onNavigateDestination(returnDestination);
    } else {
      setView('portal');
    }
  };

  // Handle Guest Registration (Strict public guest scope)
  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName || trimmedName.length < 2) {
      setErrorMessage('Please enter your full name (minimum 2 characters).');
      return;
    }
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please ensure both passwords match.');
      return;
    }

    setSubmitting(true);
    const { data, error } = await signUp({
      fullName: trimmedName,
      email: trimmedEmail,
      password,
    });
    setSubmitting(false);

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('user already registered') || msg.includes('already exists')) {
        setErrorMessage('An account with this email already exists. Please sign in instead.');
      } else {
        setErrorMessage(error.message || 'Registration could not be completed. Please try again.');
      }
      return;
    }

    // Check if email confirmation is required by Supabase
    if (data?.user && !data?.session) {
      setPendingEmail(trimmedEmail);
      setView('verification-pending');
    } else {
      setSuccessMessage('Welcome to The Grandora Hotel! Your guest account has been created.');
      if (returnDestination && onNavigateDestination) {
        onClose();
        onNavigateDestination(returnDestination);
      } else {
        setView('portal');
      }
    }
  };

  // Handle Forgot Password
  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !isValidEmail(trimmedEmail)) {
      setErrorMessage('Please enter the email address associated with your account.');
      return;
    }

    setSubmitting(true);
    const { error } = await resetPassword(trimmedEmail);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error.message || 'Unable to send password recovery link. Please try again.');
      return;
    }

    setSuccessMessage(
      `Password recovery instructions have been sent to ${trimmedEmail}. Please check your inbox and click the link to reset your password.`
    );
  };

  // Handle Password Update (Completion of recovery flow)
  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!password || password.length < 6) {
      setErrorMessage('New password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const { error } = await updatePassword(password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error.message || 'Unable to update password. Your recovery link may have expired.');
      return;
    }

    setIsRecoveryMode(false);
    setPassword('');
    setConfirmPassword('');
    setSuccessMessage('Your password has been successfully updated! You are now logged in.');
    setTimeout(() => {
      setView('portal');
    }, 1200);
  };

  // Handle Sign Out
  const handleSignOut = async () => {
    setSubmitting(true);
    await signOut();
    setSubmitting(false);
    setView('signin');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md bg-white rounded-xl shadow-2xl border border-[#C9D1DC] overflow-hidden"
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
                {view === 'portal'
                  ? 'Guest Portal'
                  : view === 'signup'
                    ? 'Guest Registration'
                    : view === 'forgot-password'
                      ? 'Password Recovery'
                      : view === 'verification-pending'
                        ? 'Verify Email'
                        : view === 'update-password'
                          ? 'Set New Password'
                          : 'Guest Sign In'}
              </h2>
              <p className="text-xs text-white/75">The Grandora Hotel · Brahmapur</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Configuration Notice if Supabase keys missing */}
        {!isConfigured && (
          <div className="m-5 p-3.5 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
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
          {/* Notifications */}
          {errorMessage && (
            <div className="mb-4 p-3 rounded-md bg-[#FEF2F2] border border-[#FCA5A5] text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span className="leading-relaxed">{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-4 p-3 rounded-md bg-[#ECFDF5] border border-[#6EE7B7] text-xs text-[#065F46] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#059669]" />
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
                      <ShieldCheck className="w-3 h-3" />
                      <span>Verified Guest</span>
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
                    <Sparkles className="w-4 h-4 text-[#B08D57] shrink-0" />
                    <span>Priority Front Desk follow-up on reservations</span>
                  </div>
                  <div className="flex items-center gap-2 p-2.5 rounded-md bg-[#F4F5F0] border border-[#E2E8F0]">
                    <CalendarCheck className="w-4 h-4 text-[#B08D57] shrink-0" />
                    <span>Auto-filled inquiry and rate confirmation requests</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col gap-2.5">
                <Link
                  to="/dashboard"
                  onClick={onClose}
                  className="w-full py-2.5 px-4 rounded-md border border-[#B08D57] text-[#1F3A5F] text-xs font-semibold hover:bg-[#FFFBF0] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <UserIcon className="w-3.5 h-3.5 text-[#B08D57]" />
                  <span>My Account & Inquiries Dashboard</span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onNavigateDestination) {
                      onNavigateDestination('#contact');
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-white text-xs font-semibold hover:bg-[#2A4B78] transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  <span>Submit Room Inquiry</span>
                  <ArrowRight className="w-3.5 h-3.5" />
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
                    <LogOut className="w-3.5 h-3.5" />
                  )}
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}

          {/* VIEW: Sign In */}
          {view === 'signin' && (
            <form onSubmit={handleSignIn} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signin-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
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
                    onClick={() => {
                      setErrorMessage(null);
                      setSuccessMessage(null);
                      setView('forgot-password');
                    }}
                    className="text-xs text-[#B08D57] hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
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
                  onClick={() => {
                    setErrorMessage(null);
                    setSuccessMessage(null);
                    setView('signup');
                  }}
                  className="text-[#B08D57] font-semibold hover:underline cursor-pointer ml-1"
                >
                  Create an account
                </button>
              </div>
            </form>
          )}

          {/* VIEW: Sign Up */}
          {view === 'signup' && (
            <form onSubmit={handleSignUp} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-name">
                  Full Name *
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ritesh Panda"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full pl-9 pr-3.5 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-password">
                  Password (min. 6 characters) *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="signup-confirm-password">
                  Confirm Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="signup-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm your password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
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
                className="w-full mt-2 py-2.5 px-4 rounded-md bg-[#B08D57] hover:bg-[#9C7A47] text-white text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Create Guest Account</span>
              </button>

              <div className="pt-2 text-center text-xs text-[#4A5260] border-t border-gray-100">
                Already registered?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setSuccessMessage(null);
                    setView('signin');
                  }}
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
                <MailCheck className="w-7 h-7" />
              </div>
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#1F3A5F]">
                  Verify Your Email Address
                </h3>
                <p className="mt-2 text-xs text-[#4A5260] leading-relaxed">
                  We have sent an authentication link to{' '}
                  <strong className="text-[#1F3A5F] font-semibold">{pendingEmail || email}</strong>.
                  Please click the link in your email to confirm your account and activate your guest portal.
                </p>
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMessage(null);
                    setSuccessMessage(null);
                    setView('signin');
                  }}
                  className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-white text-xs font-semibold hover:bg-[#2A4B78] transition-colors cursor-pointer"
                >
                  Proceed to Sign In
                </button>
              </div>
            </div>
          )}

          {/* VIEW: Forgot Password */}
          {view === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-xs text-[#4A5260] leading-relaxed">
                Enter your registered email address and we will send you a secure link to reset your password.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="forgot-email">
                  Email Address *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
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
                  onClick={() => {
                    setErrorMessage(null);
                    setSuccessMessage(null);
                    setView('signin');
                  }}
                  className="text-[#B08D57] font-semibold hover:underline cursor-pointer ml-1"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}

          {/* VIEW: Set New Password (Update Password) */}
          {view === 'update-password' && (
            <form onSubmit={handleUpdatePassword} className="space-y-4">
              <p className="text-xs text-[#4A5260] leading-relaxed">
                Please enter a new password for your Grandora Hotel guest account.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="update-password">
                  New Password (min. 6 characters) *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="update-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter new password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="p-1 text-gray-400 hover:text-gray-600 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#1F3A5F] mb-1.5" htmlFor="update-confirm-password">
                  Confirm New Password *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="update-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full pl-9 pr-10 py-2 text-sm rounded-md border border-[#C9D1DC] focus:outline-2 focus:outline-[#B08D57] text-[#1B1F27]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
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
                <span>Set New Password</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
