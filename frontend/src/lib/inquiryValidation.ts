import type { InquirySubmission, RoomCategory } from '../types/hotel.ts';

export const HOTEL_TIMEZONE = 'Asia/Kolkata';
export const MAX_STAY_NIGHTS = 90;
export const PRIVATE_EVENT_MAX_GUESTS = 200;
export const CONFERENCE_HALL_MAX_GUESTS = 50;
export const CONCIERGE_REQUEST_MAX_GUESTS = 20;

export const ROOM_INQUIRY_TYPES = new Set<string>([
  'Reservation Inquiry',
  'Rate Confirmation',
  'Suite Reservation',
]);

export interface InquiryFormInput {
  fullName: string;
  email: string;
  phone: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number | string;
  roomId: string;
  inquiryType: InquirySubmission['inquiryType'];
  message: string;
}

export type InquiryFieldName =
  | 'fullName'
  | 'email'
  | 'phone'
  | 'checkInDate'
  | 'checkOutDate'
  | 'guests'
  | 'roomId'
  | 'inquiryType'
  | 'message';

export type InquiryFieldErrors = Partial<Record<InquiryFieldName, string>>;

export interface InquiryValidationResult {
  isValid: boolean;
  errors: InquiryFieldErrors;
  firstError: string | null;
  sanitizedPayload: InquirySubmission | null;
}

/**
 * Computes YYYY-MM-DD local calendar date in the hotel timezone (Asia/Kolkata),
 * avoiding UTC midnight skew from Date.prototype.toISOString().
 */
export function getHotelLocalDateIso(now: Date = new Date(), timeZone: string = HOTEL_TIMEZONE): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fallback to fixed IST (+05:30) if runtime lacks full ICU tzdata
  }

  const istMs = now.getTime() + 330 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

/**
 * Adds a whole number of calendar days to an ISO YYYY-MM-DD date string safely.
 */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

function diffIsoDays(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / (24 * 60 * 60 * 1000));
}

function isValidIsoCalendarDate(isoDate: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function validateFullName(raw: string): { value: string; error?: string } {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2 || cleaned.length > 100) {
    return {
      value: cleaned,
      error: 'Please provide a valid full name between 2 and 100 characters.',
    };
  }
  if (/\d/.test(cleaned)) {
    return {
      value: cleaned,
      error: 'Full name cannot contain numbers.',
    };
  }
  if (!/^[\p{L}\p{M}\s'.’-]+$/u.test(cleaned)) {
    return {
      value: cleaned,
      error: 'Full name contains unsupported characters.',
    };
  }
  const letters = cleaned.match(/\p{L}/gu) ?? [];
  if (letters.length < 2) {
    return {
      value: cleaned,
      error: 'Full name must contain at least 2 valid letters.',
    };
  }
  return { value: cleaned };
}

export function validateEmail(raw: string): { value: string; error?: string } {
  const cleaned = raw.trim().toLowerCase();
  if (
    cleaned.length < 5 ||
    cleaned.length > 150 ||
    cleaned.includes('..') ||
    !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/.test(cleaned)
  ) {
    return {
      value: cleaned,
      error: 'Please enter a valid email address.',
    };
  }
  const tld = cleaned.split('.').pop() ?? '';
  if (tld.length < 2) {
    return {
      value: cleaned,
      error: 'Please enter a valid email address.',
    };
  }
  return { value: cleaned };
}

export function validatePhone(raw: string): { value: string; error?: string } {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { value: '' };
  }
  if (cleaned.length > 30) {
    return {
      value: cleaned,
      error: 'Phone number must be 30 characters or fewer.',
    };
  }
  if (!/^[+\d\s().-]+$/.test(cleaned)) {
    return {
      value: cleaned,
      error: 'Phone number may contain only digits, spaces, +, (), ., and -.',
    };
  }
  if (cleaned.includes('+') && (!cleaned.startsWith('+') || cleaned.indexOf('+', 1) !== -1)) {
    return {
      value: cleaned,
      error: "Country code '+' may appear only at the start of the phone number.",
    };
  }
  const digits = cleaned.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return {
      value: cleaned,
      error: 'Phone number must contain between 7 and 15 digits.',
    };
  }
  return { value: cleaned };
}

export function getMaxGuestsForInquiry(
  inquiryType: InquirySubmission['inquiryType'],
  selectedRoom?: RoomCategory | null
): number {
  if (inquiryType === 'Private Event') {
    return PRIVATE_EVENT_MAX_GUESTS;
  }
  if (inquiryType === 'Concierge Request') {
    return CONCIERGE_REQUEST_MAX_GUESTS;
  }
  return selectedRoom?.maxGuests ?? 4;
}

export function validateInquiryForm(
  form: InquiryFormInput,
  selectedRoom: RoomCategory | undefined,
  frontDeskPhone: string,
  now: Date = new Date()
): InquiryValidationResult {
  const errors: InquiryFieldErrors = {};
  const todayIso = getHotelLocalDateIso(now, HOTEL_TIMEZONE);

  const nameRes = validateFullName(form.fullName);
  if (nameRes.error) {
    errors.fullName = nameRes.error;
  }

  const emailRes = validateEmail(form.email);
  if (emailRes.error) {
    errors.email = emailRes.error;
  }

  const phoneRes = validatePhone(form.phone);
  if (phoneRes.error) {
    errors.phone = phoneRes.error;
  }

  const checkIn = form.checkInDate.trim();
  const checkOut = form.checkOutDate.trim();

  if (checkIn) {
    if (!isValidIsoCalendarDate(checkIn)) {
      errors.checkInDate = 'Dates must follow YYYY-MM-DD format.';
    } else if (checkIn < todayIso) {
      errors.checkInDate = 'Check-in date cannot be in the past.';
    }
  }

  if (checkOut) {
    if (!isValidIsoCalendarDate(checkOut)) {
      errors.checkOutDate = 'Dates must follow YYYY-MM-DD format.';
    } else if (!checkIn && checkOut <= todayIso) {
      errors.checkOutDate = 'Check-out date must be in the future.';
    } else if (checkIn && isValidIsoCalendarDate(checkIn)) {
      if (checkOut <= checkIn) {
        errors.checkOutDate = 'Check-out date must be after the check-in date.';
      } else if (diffIsoDays(checkIn, checkOut) > MAX_STAY_NIGHTS) {
        errors.checkOutDate = `Online inquiries support stays up to ${MAX_STAY_NIGHTS} nights. For extended stays, please call the Front Desk (${frontDeskPhone}).`;
      }
    }
  }

  // Strictly validate whole positive guest counts matching backend Pydantic rules
  const rawGuests = typeof form.guests === 'string' ? form.guests.trim() : String(form.guests);
  const parsedGuests = /^\d+$/.test(rawGuests) ? Number(rawGuests) : NaN;
  if (!Number.isInteger(parsedGuests) || parsedGuests < 1) {
    errors.guests = 'Guest count must be a valid whole number of at least 1.';
  } else if (ROOM_INQUIRY_TYPES.has(form.inquiryType) && selectedRoom && parsedGuests > selectedRoom.maxGuests) {
    errors.guests = `Maximum occupancy for ${selectedRoom.name} is ${selectedRoom.maxGuests} guests. For larger groups, choose "Private Event" or call our Front Desk on ${frontDeskPhone}.`;
  } else if (form.inquiryType === 'Private Event' && parsedGuests > PRIVATE_EVENT_MAX_GUESTS) {
    errors.guests = `Grand Banquet Hall accommodates up to ${PRIVATE_EVENT_MAX_GUESTS} guests (Conference Hall up to ${CONFERENCE_HALL_MAX_GUESTS} guests). Please contact Front Desk (${frontDeskPhone}) for larger events.`;
  } else if (form.inquiryType === 'Concierge Request' && parsedGuests > CONCIERGE_REQUEST_MAX_GUESTS) {
    errors.guests = `Concierge inquiries support up to ${CONCIERGE_REQUEST_MAX_GUESTS} guests. For group functions or banquets up to ${PRIVATE_EVENT_MAX_GUESTS} guests, please select Private Event.`;
  }

  const trimmedMessage = form.message.trim();
  if (trimmedMessage.length > 1000) {
    errors.message = 'Notes must be 1000 characters or fewer.';
  }

  const firstError =
    errors.fullName ||
    errors.email ||
    errors.phone ||
    errors.checkInDate ||
    errors.checkOutDate ||
    errors.guests ||
    errors.message ||
    null;

  if (firstError) {
    return {
      isValid: false,
      errors,
      firstError,
      sanitizedPayload: null,
    };
  }

  return {
    isValid: true,
    errors: {},
    firstError: null,
    sanitizedPayload: {
      fullName: nameRes.value,
      email: emailRes.value,
      phone: phoneRes.value,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      guests: parsedGuests,
      roomId: form.roomId,
      inquiryType: form.inquiryType,
      message: trimmedMessage,
    },
  };
}

const ROOM_DISPLAY_NAMES: Record<string, string> = {
  'deluxe-room': 'Deluxe Room',
  'premium-room': 'Premium Room',
  'family-room': 'Family Room',
  'executive-suite': 'Executive Suite',
  'luxury-suite': 'Luxury Suite',
  'grand-suite': 'Grand Suite',
};

/** Maps internal room slugs (e.g. 'deluxe-room') to luxury hospitality labels. */
export function formatRoomDisplayName(roomId?: string | null): string {
  const cleaned = (roomId || '').trim();
  if (!cleaned) return 'Standard Accommodation';
  const mapped = ROOM_DISPLAY_NAMES[cleaned.toLowerCase()];
  if (mapped) return mapped;
  return cleaned
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

/** Formats ISO dates (YYYY-MM-DD or timestamps) into human-readable dates (e.g. '21 December 2026'). */
export function formatHumanReadableDate(value?: string | null, fallback = 'Not specified'): string {
  const raw = (value || '').trim();
  if (!raw) return fallback;
  const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  const parsed = isoDateMatch
    ? new Date(Date.UTC(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]), 12, 0, 0))
    : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: isoDateMatch ? 'UTC' : undefined,
  }).format(parsed);
}
