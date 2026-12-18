import type { InquiryFormInput } from './inquiryValidation.ts';

export interface PendingInquiryDraft extends InquiryFormInput {
  savedAt: string;
}

const DRAFT_STORAGE_KEY = 'grandora_pending_inquiry_draft_v1';
export const PENDING_INQUIRY_DRAFT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

const VALID_INQUIRY_TYPES = new Set([
  'Reservation Inquiry',
  'Rate Confirmation',
  'Private Event',
  'Concierge Request',
]);

function isFreshDraft(savedAt: string, nowMs: number = Date.now()): boolean {
  const parsed = Date.parse(savedAt);
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed >= -60_000 && nowMs - parsed <= PENDING_INQUIRY_DRAFT_TTL_MS;
}

/**
 * Persists non-secret pending inquiry form fields in localStorage so an
 * unauthenticated guest's entered inquiry survives both modal authentication
 * and cross-tab Supabase email verification redirects.
 */
export function savePendingInquiryDraft(form: InquiryFormInput): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: PendingInquiryDraft = {
      fullName: String(form.fullName || '').trim(),
      email: String(form.email || '').trim(),
      phone: String(form.phone || '').trim(),
      checkInDate: String(form.checkInDate || '').trim(),
      checkOutDate: String(form.checkOutDate || '').trim(),
      guests: typeof form.guests === 'number' ? form.guests : Number(form.guests) || 1,
      roomId: String(form.roomId || ''),
      inquiryType: VALID_INQUIRY_TYPES.has(form.inquiryType)
        ? form.inquiryType
        : 'Reservation Inquiry',
      message: String(form.message || ''),
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode restrictions safely
  }
}

export function loadPendingInquiryDraft(nowMs: number = Date.now()): PendingInquiryDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingInquiryDraft> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.savedAt !== 'string' ||
      !isFreshDraft(parsed.savedAt, nowMs)
    ) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }

    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      checkInDate: typeof parsed.checkInDate === 'string' ? parsed.checkInDate : '',
      checkOutDate: typeof parsed.checkOutDate === 'string' ? parsed.checkOutDate : '',
      guests:
        typeof parsed.guests === 'number' && Number.isFinite(parsed.guests)
          ? parsed.guests
          : Number(parsed.guests) || 1,
      roomId: typeof parsed.roomId === 'string' ? parsed.roomId : '',
      inquiryType:
        typeof parsed.inquiryType === 'string' && VALID_INQUIRY_TYPES.has(parsed.inquiryType)
          ? (parsed.inquiryType as InquiryFormInput['inquiryType'])
          : 'Reservation Inquiry',
      message: typeof parsed.message === 'string' ? parsed.message : '',
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function hasPendingInquiryDraft(nowMs: number = Date.now()): boolean {
  return loadPendingInquiryDraft(nowMs) !== null;
}

export function clearPendingInquiryDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup restrictions safely
  }
}
