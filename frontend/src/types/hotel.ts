export type RateStatus = 'published' | 'estimate' | 'pending';

export interface HotelOverview {
  name: string;
  tagline: string;
  address: string;
  district: string;
  landmark: string;
  phone: string;
  email: string;
  website: string;
  generalManager: string;
  frontDeskHours: string;
  documentStatus: string;
  summary: string;
  hospitalityNote: string;
  highlights: string[];
  taxNotice: string;
}

export interface RoomCategory {
  id: string;
  name: string;
  subtitle: string;
  area: string;
  bedConfiguration: string;
  maxOccupancy: string;
  maxAdults: number;
  maxChildren: number;
  maxGuests: number;
  rateStatus: RateStatus;
  rateStatusLabel: string;
  publishedRateInr: number | null;
  rateNote: string;
  shortDescription: string;
  fullDescription: string;
  facilities: string[];
  imageUrl: string;
  imageAlt: string;
}

export interface FacilityItem {
  id: string;
  name: string;
  category: string;
  hours: string;
  accessNote: string;
  description: string;
  iconName: 'waves' | 'dumbbell' | 'concierge' | 'briefcase' | 'car' | 'wifi';
  imageUrl?: string;
}

export interface DiningVenue {
  id: string;
  name: string;
  type: string;
  cuisine: string;
  description: string;
  dietaryNote: string;
  timings: Array<{
    service: string;
    hours: string;
    days: string;
    confirmed: boolean;
  }>;
  highlights: string[];
  reservationNote: string;
  imageUrl: string;
  imageAlt: string;
}

export interface PolicyItem {
  id: string;
  category: 'check-in' | 'booking' | 'cancellation' | 'visitor' | 'transportation' | 'faq';
  title: string;
  summary: string;
  details: string[];
  statusType?: RateStatus;
  statusText?: string;
}

export interface NearbyPlace {
  name: string;
  distance: string;
  travelTime: string;
  category: string;
}

export interface GalleryItem {
  id: string;
  title: string;
  category: 'Architecture' | 'Suites' | 'Dining' | 'Wellness';
  caption: string;
  imageUrl: string;
  imageAlt: string;
}

export interface HotelKnowledgePayload {
  overview: HotelOverview;
  rooms: RoomCategory[];
  facilities: FacilityItem[];
  dining: DiningVenue[];
  policies: PolicyItem[];
  nearbyPlaces: NearbyPlace[];
  gallery: GalleryItem[];
}

export interface ChatSourceCitation {
  chunk_id?: string;
  id?: string;
  document_name?: string;
  page_number?: number | null;
  content?: string;
  category?: string;
  title?: string;
  score?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatSourceCitation[];
  timestamp: string;
  isError?: boolean;
  retryPrompt?: string;
  feedbackRating?: 1 | 5 | null;
}

export interface ChatSessionSummary {
  session_id: string;
  title: string;
  created_at: string;
  last_active_at: string;
  expires_at: string;
  message_count: number;
}

export interface InquirySubmission {
  fullName: string;
  email: string;
  phone: string;
  checkInDate: string;
  checkOutDate: string;
  guests: number;
  roomId: string;
  inquiryType: 'Reservation Inquiry' | 'Rate Confirmation' | 'Private Event' | 'Concierge Request';
  message: string;
}

export interface InquiryConfirmation {
  referenceId: string;
  statusLabel: string;
  receivedAt: string;
  message: string;
  claimToken?: string | null;
}

export interface GuestInquiryRecord {
  referenceId: string;
  receivedAt: string;
  updatedAt?: string | null;
  fullName: string;
  email: string;
  phone?: string;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  guests: number;
  roomId: string;
  inquiryType: string;
  message?: string;
  status: 'Pending Confirmation' | 'Contacted' | 'Confirmed' | 'Archived' | string;
}
