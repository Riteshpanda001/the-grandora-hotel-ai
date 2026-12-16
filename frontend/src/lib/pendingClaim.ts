export interface PendingInquiryClaim {
  referenceId: string;
  claimToken: string;
  createdAt: string;
}

export interface PendingInquirySummary {
  referenceId: string;
  createdAt: string;
}

const STORAGE_KEY = 'grandora_pending_inquiry_claims_v1';
const MAX_PENDING_CLAIMS = 10;
export const PENDING_CLAIM_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours, matching backend TTL

function isFreshClaim(createdAt: string, nowMs: number = Date.now()): boolean {
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed >= -60_000 && nowMs - parsed <= PENDING_CLAIM_TTL_MS;
}

function readStorage(nowMs: number = Date.now()): PendingInquiryClaim[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is PendingInquiryClaim =>
        Boolean(item) &&
        typeof item.referenceId === 'string' &&
        item.referenceId.trim().length > 0 &&
        typeof item.claimToken === 'string' &&
        item.claimToken.trim().length > 0 &&
        typeof item.createdAt === 'string' &&
        isFreshClaim(item.createdAt, nowMs)
    );
    if (valid.length !== parsed.length) {
      writeStorage(valid);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeStorage(claims: PendingInquiryClaim[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (claims.length === 0) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(claims.slice(0, MAX_PENDING_CLAIMS)));
  } catch {
    // Ignore storage quota or private-mode restrictions safely
  }
}

/**
 * Stores a one-time claim token for an anonymous inquiry in sessionStorage only
 * so it can be claimed after signing in without exposing the token in URLs,
 * logs, localStorage, or visible page text.
 */
export function savePendingInquiryClaim(claim: PendingInquiryClaim): void {
  const ref = claim.referenceId.trim();
  const token = claim.claimToken.trim();
  const createdAt = (claim.createdAt || '').trim() || new Date().toISOString();
  if (!ref || !token || !isFreshClaim(createdAt)) return;

  const existing = readStorage().filter((item) => item.referenceId !== ref);
  writeStorage([{ referenceId: ref, claimToken: token, createdAt }, ...existing]);
}

export function getPendingInquiryClaims(): PendingInquiryClaim[] {
  return readStorage();
}

/**
 * Returns only non-secret pending inquiry metadata (`referenceId`, `createdAt`)
 * for UI rendering so raw claim tokens never enter React component state or DOM.
 */
export function getPendingInquirySummaries(): PendingInquirySummary[] {
  return readStorage().map(({ referenceId, createdAt }) => ({ referenceId, createdAt }));
}

/**
 * Retrieves the raw claim token strictly on demand during an explicit user-confirmed
 * submission. Never pass this value to logs, URLs, or JSX.
 */
export function getPendingClaimToken(referenceId: string): string | null {
  const target = referenceId.trim();
  if (!target) return null;
  const match = readStorage().find((item) => item.referenceId === target);
  return match?.claimToken ?? null;
}

export function removePendingInquiryClaim(referenceId: string): void {
  const target = referenceId.trim();
  if (!target) return;
  const remaining = readStorage().filter((item) => item.referenceId !== target);
  writeStorage(remaining);
}

export function clearPendingInquiryClaims(): void {
  writeStorage([]);
}
