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
