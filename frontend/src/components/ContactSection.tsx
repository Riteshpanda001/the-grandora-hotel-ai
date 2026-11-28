import { useEffect, useState, type FormEvent } from 'react';
import { Phone, Globe, MapPin, Clock, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AuthView } from '../types/auth.ts';
import type {
  HotelOverview,
  InquiryConfirmation,
  InquirySubmission,
  RoomCategory,
} from '../types/hotel.ts';

interface ContactSectionProps {
  overview: HotelOverview;
  rooms: RoomCategory[];
  preselectedRoomId: string | null;
  onOpenAi?: (prompt?: string) => void;
  onOpenAuth?: (view?: AuthView, returnDestination?: string) => void;
}

export function ContactSection({
  overview,
  rooms,
  preselectedRoomId,
  onOpenAuth,
}: ContactSectionProps) {
  const { user, session } = useAuth();
  const [form, setForm] = useState<InquirySubmission>({
    fullName: '',
    email: '',
    phone: '',
    checkInDate: '',
    checkOutDate: '',
    guests: 2,
    roomId: preselectedRoomId ?? rooms[0]?.id ?? 'deluxe-room',
    inquiryType: 'Reservation Inquiry',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<InquiryConfirmation | null>(null);

  useEffect(() => {
    if (user) {
      setForm((prev) => ({
        ...prev,
        fullName: prev.fullName || (user.user_metadata?.full_name ?? ''),
        email: prev.email || (user.email ?? ''),
      }));
    }
  }, [user]);

  useEffect(() => {
    if (preselectedRoomId) {
      setForm((prev) => ({
        ...prev,
        roomId: preselectedRoomId,
      }));
    }
  }, [preselectedRoomId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!form.fullName.trim() || form.fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (
      form.checkInDate &&
      form.checkOutDate &&
      new Date(form.checkOutDate) <= new Date(form.checkInDate)
    ) {
      setError('Check-out date must be after the check-in date.');
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const response = await fetch('/api/inquiries', {
        method: 'POST',
        headers,
        body: JSON.stringify(form),
      });
      const data = (await response.json()) as InquiryConfirmation & { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Unable to submit your inquiry.');
      }
      setConfirmation(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit your inquiry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contact" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Left column: Direct hotel contact info */}
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#B08D57]">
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
                <MapPin className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Location &amp; Address</p>
                  <p className="mt-1 text-xs text-[#4A5260] leading-relaxed">{overview.address}</p>
                  <p className="mt-1 text-xs font-medium text-[#1F3A5F]">Landmark: {overview.landmark}</p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Phone className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#1F3A5F]">Front Desk Phone (24 Hours)</p>
                  <a href={`tel:${overview.phone}`} className="mt-1 text-xs text-[#1D4ED8] hover:underline block font-mono">
                    {overview.phone}
                  </a>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <Globe className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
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
                <Clock className="w-5 h-5 text-[#B08D57] shrink-0 mt-0.5" />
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
              Inquiry submissions are logged directly for written follow-up by the front desk. Submitting an inquiry is not a confirmed reservation.
            </p>

            {user ? (
              <div className="mt-3.5 p-2.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] flex items-center justify-between">
                <span>Inquiring as <strong>{user.user_metadata?.full_name || user.email}</strong> (Verified Guest)</span>
              </div>
            ) : onOpenAuth ? (
              <div className="mt-3.5 p-2.5 rounded-md bg-[#FFFBF0] border border-[#E5C996] text-xs text-[#744210] flex items-center justify-between">
                <span>Have a Grandora guest account?</span>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signin', '#contact')}
                  className="font-semibold text-[#B08D57] hover:underline cursor-pointer"
                >
                  Sign In to pre-fill
                </button>
              </div>
            ) : null}

            {confirmation ? (
              <div className="mt-6 p-6 rounded-lg bg-white border border-[#A7F3D0] shadow-xs">
                <div className="flex items-center gap-2 text-[#047857] font-semibold text-base">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Inquiry Successfully Logged</span>
                </div>
                <p className="mt-2 text-sm text-[#1B1F27] leading-relaxed">
                  {confirmation.message}
                </p>
                <div className="mt-4 pt-3 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <span>Reference ID: <b>{confirmation.referenceId}</b></span>
                  <span>Status: <b className="text-[#B45309]">{confirmation.statusLabel}</b></span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmation(null)}
                  className="mt-5 w-full py-2.5 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#F8FAFC]"
                >
                  Submit Another Inquiry
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {error && (
                  <div className="p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#B91C1C]">
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      placeholder="Enter your name"
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="Enter your Gmail"
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="Enter your phone number"
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Room Category
                    </label>
                    <select
                      value={form.roomId}
                      onChange={(e) => setForm({ ...form, roomId: e.target.value })}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    >
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} (₹{r.publishedRateInr ?? 0})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Check-In Date
                    </label>
                    <input
                      type="date"
                      value={form.checkInDate}
                      onChange={(e) => setForm({ ...form, checkInDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Check-Out Date
                    </label>
                    <input
                      type="date"
                      value={form.checkOutDate}
                      onChange={(e) => setForm({ ...form, checkOutDate: e.target.value })}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                      Guests
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={8}
                      value={form.guests}
                      onChange={(e) => setForm({ ...form, guests: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#1F3A5F] mb-1">
                    Special Inquiries or Requests
                  </label>
                  <textarea
                    rows={3}
                    value={form.message}
                    onChange={(e) => setForm({ ...form, message: e.target.value })}
                    placeholder="Enter any requests regarding arrival timings, dietary needs, or conference space..."
                    className="w-full px-3 py-2 rounded-md border border-[#C9D1DC] bg-white text-sm text-[#1F3A5F] focus:outline-2 focus:outline-[#B08D57]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-md bg-[#B08D57] text-sm font-semibold text-white hover:bg-[#9C7A47] transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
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
