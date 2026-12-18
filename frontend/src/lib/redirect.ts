import type { Session } from '@supabase/supabase-js';

const SAFE_HASH_REGEX = /^#[A-Za-z][A-Za-z0-9_-]*$/;

/**
 * Validates a redirect destination to prevent open-redirect vulnerabilities
 * and invalid DOM selector usage.
 *
 * Allows:
 * - Same-origin relative paths starting with a single `/` (never `//`, `/\`, or `/%2f`)
 * - Optional safe section hashes (`#section-id`) when `allowHash` is true
 */
export function sanitizeRedirectTarget(
  rawTarget: string | null | undefined,
  fallback = '/dashboard',
  allowHash = true
): string {
  if (!rawTarget || typeof rawTarget !== 'string') {
    return fallback;
  }

  const trimmed = rawTarget.trim();
  if (!trimmed) {
    return fallback;
  }

  // Block control characters, quotes, and backslashes that browsers may normalize into URLs
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) {
    return fallback;
  }

  // Handle section hash links separately from route paths
  if (trimmed.startsWith('#')) {
    if (!allowHash) {
      return fallback;
    }
    return SAFE_HASH_REGEX.test(trimmed) ? trimmed : fallback;
  }

  // Only allow app-relative paths starting with a single '/'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || /^\/%2f/i.test(trimmed)) {
    return fallback;
  }

  try {
    const dummyOrigin = 'https://grandora.local';
    const parsed = new URL(trimmed, dummyOrigin);

    if (parsed.origin !== dummyOrigin) {
      return fallback;
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Checks whether a hash string is a safe DOM element ID selector (`#section-id`),
 * preventing `document.querySelector` crashes on Supabase auth hashes like `#access_token=...`.
 */
export function isSafeSectionHash(hash: string | null | undefined): boolean {
  return Boolean(hash && SAFE_HASH_REGEX.test(hash.trim()));
}

/**
 * Determines if a Supabase session's JWT expiry timestamp has elapsed.
 */
export function isSessionExpired(session: Pick<Session, 'expires_at'> | null | undefined): boolean {
  if (!session || typeof session.expires_at !== 'number') {
    return false;
  }
  return session.expires_at * 1000 <= Date.now();
}

export interface ParsedAuthUrlParams {
  code: string | null;
  tokenHash: string | null;
  type: string | null;
  hasAccessToken: boolean;
  message: string | null;
  error: string | null;
  errorCode: string | null;
  errorDescription: string | null;
}

/**
 * Safely inspects URL search and hash fragments for Supabase callback, PKCE, OTP,
 * recovery, or expired/invalid link errors without logging or exposing secrets.
 */
export function parseAuthUrlParams(search: string, hash: string): ParsedAuthUrlParams {
  const queryParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = rawHash.includes('=') ? new URLSearchParams(rawHash) : new URLSearchParams();

  const pick = (key: string): string | null =>
    queryParams.get(key) || hashParams.get(key) || null;

  return {
    code: pick('code'),
    tokenHash: pick('token_hash'),
    type: pick('type'),
    hasAccessToken: Boolean(hashParams.get('access_token') || queryParams.get('access_token')),
    message: pick('message'),
    error: pick('error'),
    errorCode: pick('error_code'),
    errorDescription: pick('error_description'),
  };
}

export function formatAuthLinkError(params: Pick<ParsedAuthUrlParams, 'error' | 'errorCode' | 'errorDescription'>): string | null {
  if (!params.error && !params.errorCode && !params.errorDescription) {
    return null;
  }
  const combined = `${params.errorCode || ''} ${params.errorDescription || ''} ${params.error || ''}`.toLowerCase();
  if (combined.includes('expired') || combined.includes('otp_expired')) {
    return 'Your email verification or password recovery link has expired. Please request a new link below.';
  }
  return 'This authentication or password recovery link is invalid or has already been used. Please sign in or request a new link.';
}

export const SUPABASE_MIN_PASSWORD_LENGTH = 8;
export const SUPABASE_MAX_PASSWORD_LENGTH = 72;

/**
 * Validates guest passwords consistently with Supabase Auth configuration:
 * minimum 8 characters including lowercase, uppercase, digits, and symbols.
 */
export function validateGuestPassword(password: string): string | null {
  if (!password || !password.trim()) {
    return 'Please enter a valid password (cannot be only spaces).';
  }
  if (password.length < SUPABASE_MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${SUPABASE_MIN_PASSWORD_LENGTH} characters long.`;
  }
  if (password.length > SUPABASE_MAX_PASSWORD_LENGTH) {
    return `Password must be ${SUPABASE_MAX_PASSWORD_LENGTH} characters or fewer.`;
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter (a-z).';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter (A-Z).';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number (0-9).';
  }
  if (!/[^A-Za-z0-9\s]/.test(password)) {
    return 'Password must include at least one symbol (e.g. !@#$%^&*).';
  }
  return null;
}

export interface PasswordChangeValidationInput {
  currentPassword?: string;
  newPassword: string;
  confirmPassword: string;
  requireCurrentPassword: boolean;
}

/**
 * Validates password change (with current password required) and password recovery
 * (without current password) consistently across all authentication surfaces.
 */
export function validatePasswordChangeInputs({
  currentPassword = '',
  newPassword,
  confirmPassword,
  requireCurrentPassword,
}: PasswordChangeValidationInput): string | null {
  if (requireCurrentPassword && (!currentPassword || !currentPassword.trim())) {
    return 'Please enter your current password.';
  }

  const pwdError = validateGuestPassword(newPassword);
  if (pwdError) {
    return pwdError;
  }

  if (requireCurrentPassword && currentPassword === newPassword) {
    return 'New password must be different from your current password.';
  }

  if (newPassword !== confirmPassword) {
    return 'Passwords do not match.';
  }

  return null;
}

export function isPasswordUpdateSessionError(err: unknown): boolean {
  const errObj = err as { code?: string; message?: string; status?: number } | null;
  const code = (errObj?.code || '').toLowerCase();
  const msg = (errObj?.message || '').toLowerCase();
  // Exclude current-password mismatch errors from session-expiration classification
  if (
    code.includes('current_password') ||
    msg.includes('current password') ||
    msg.includes('invalid login credentials')
  ) {
    return false;
  }
  return (
    code.includes('session') ||
    code.includes('jwt') ||
    code.includes('not_authenticated') ||
    msg.includes('session expired') ||
    msg.includes('auth session missing') ||
    msg.includes('jwt expired') ||
    msg.includes('not authenticated') ||
    msg.includes('invalid refresh token') ||
    (msg.includes('expired') && !msg.includes('current password'))
  );
}

/**
 * Maps Supabase updateUser password errors into clear, user-friendly messages
 * without ever exposing secrets or passwords.
 */
export function formatPasswordUpdateError(err: unknown, isRecovery = false): string {
  const errObj = err as { code?: string; message?: string } | null;
  const code = (errObj?.code || '').toLowerCase();
  const msg = (errObj?.message || (err instanceof Error ? err.message : '') || '').trim();
  const lower = msg.toLowerCase();

  if (
    code === 'same_password' ||
    lower.includes('different from the old password') ||
    lower.includes('same as current')
  ) {
    return 'New password must be different from your current password.';
  }

  if (lower.includes('current password required')) {
    return 'Please enter your current password to verify this change.';
  }

  if (
    code.includes('invalid_credentials') ||
    code.includes('incorrect_password') ||
    lower.includes('invalid login credentials') ||
    lower.includes('wrong password') ||
    (lower.includes('current password') &&
      (lower.includes('incorrect') || lower.includes('invalid') || lower.includes('match') || lower.includes('wrong')))
  ) {
    return 'Your current password is incorrect. Please check and try again.';
  }

  if (isPasswordUpdateSessionError(err) || lower.includes('invalid claim') || lower.includes('invalid token')) {
    return isRecovery
      ? 'Unable to update password because your recovery link expired or is no longer valid. Please request a new reset link.'
      : 'Your session has expired or is no longer valid. Please sign in again before changing your password.';
  }

  if (code === 'weak_password' || lower.includes('weak password')) {
    return 'Please choose a stronger password meeting all complexity requirements (8+ chars with upper, lower, number, and symbol).';
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('network error') ||
    lower.includes('timeout')
  ) {
    return 'Unable to reach the authentication service. Please check your internet connection and try again.';
  }

  return msg || 'Unable to update password. Please try again.';
}

/**
 * Checks whether a Supabase user account has a verified/confirmed email address.
 */
export function isUserEmailVerified(
  user:
    | {
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
        app_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined
): boolean {
  if (!user) return false;
  return Boolean(
    user.email_confirmed_at ||
      user.confirmed_at ||
      user.app_metadata?.email_verified === true
  );
}
