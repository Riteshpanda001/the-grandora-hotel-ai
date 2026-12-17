import { useEffect, useRef, useState } from 'react';
import { Check, Calculator, X, MessageSquareText } from 'lucide-react';
import type { RoomCategory } from '../../types/hotel.ts';
import { ResilientImage } from '../common/ResilientImage.tsx';
import { useFocusTrap } from '../../hooks/useFocusTrap.ts';

interface RoomsSectionProps {
  rooms: RoomCategory[];
  onInquireRoom: (roomId: string) => void;
  onOpenAi: (prompt?: string) => void;
}

export function RoomsSection({
  rooms,
  onInquireRoom,
  onOpenAi,
}: RoomsSectionProps) {
  const [nights, setNights] = useState<number>(2);
  const [selectedRoom, setSelectedRoom] = useState<RoomCategory | null>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const modalContainerRef = useRef<HTMLDivElement | null>(null);

  useFocusTrap(Boolean(selectedRoom), modalContainerRef);

  const closeRoomModal = () => {
    setSelectedRoom(null);
    requestAnimationFrame(() => lastTriggerRef.current?.focus());
  };

  useEffect(() => {
    if (!selectedRoom) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRoom(null);
        requestAnimationFrame(() => lastTriggerRef.current?.focus());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRoom]);

  const formatInr = (amount: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(amount);

  return (
    <section id="rooms" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section header + Stay Estimator */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-[#C9D1DC]">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
              Rooms &amp; Accommodation
            </p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
              Explore Our Rooms
            </h2>
            <p className="mt-3 text-base text-[#4A5260] leading-relaxed">
              Official room categories, documented maximum occupancies, and published indicative nightly rates.
              All room rates are in INR per room per night, excluding GST. Final rate and room availability must be confirmed with the front desk before booking.
            </p>
          </div>

          {/* Stay duration estimator control */}
          <div className="bg-white border border-[#C9D1DC] rounded-lg px-4 py-3 flex flex-wrap items-center gap-4 shrink-0 shadow-xs">
            <div className="flex items-center gap-2 text-sm text-[#1F3A5F] font-medium">
              <Calculator className="w-4 h-4 text-[#1D4ED8]" />
              <span>Multi-Night Estimator:</span>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="stay-nights-select" className="text-sm text-[#4A5260]">
                Duration
              </label>
              <select
                id="stay-nights-select"
                value={nights}
                onChange={(e) => setNights(Number(e.target.value))}
                className="border border-[#C9D1DC] rounded-md px-2.5 py-1.5 text-sm font-medium text-[#1F3A5F] bg-white tabular-nums focus:outline-2 focus:outline-[#B08D57]"
              >
                {[1, 2, 3, 4, 5, 7, 10, 14, 15, 30].map((count) => (
                  <option key={count} value={count}>
                    {count} {count === 1 ? 'Night' : 'Nights'}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Rooms Grid */}
        {rooms.length === 0 ? (
          <div className="mt-12 p-10 rounded-lg border border-[#C9D1DC] bg-[#F8FAFC] text-center text-sm text-[#4A5260]">
            Room category details are currently unavailable. Please contact the Front Desk at 9692229676.
          </div>
        ) : (
        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {rooms.map((room) => {
            const hasRate =
              typeof room.publishedRateInr === 'number' &&
              Number.isFinite(room.publishedRateInr) &&
              room.publishedRateInr > 0;
            const estimatedSubtotal = hasRate ? room.publishedRateInr! * nights : null;

            return (
              <article
                key={room.id}
                className="bg-white border border-[#C9D1DC] rounded-lg overflow-hidden flex flex-col justify-between transition-shadow duration-200 hover:shadow-md"
              >
                <div>
                  <div className="aspect-[4/3] overflow-hidden bg-[#F3F5F8]">
                    <ResilientImage
                      src={room.imageUrl}
                      alt={room.imageAlt}
                      fallbackTitle={room.name}
                      className="w-full h-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                    />
                  </div>

                  <div className="p-6">
                    <div>
                      <h3 className="font-serif text-2xl font-semibold text-[#1F3A5F]">
                        {room.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#8A6A35] font-medium tracking-wide uppercase">
                        {room.area} · {room.bedConfiguration}
                      </p>
                    </div>

                    <p className="mt-3 text-sm text-[#4A5260] leading-relaxed">
                      {room.shortDescription}
                    </p>

                    <div className="mt-4 pt-4 border-t border-[#C9D1DC]/70 space-y-2 text-xs text-[#1F3A5F]">
                      <p className="flex items-center justify-between">
                        <span className="text-[#4A5260]">Max Occupancy:</span>
                        <span className="font-medium">{room.maxOccupancy}</span>
                      </p>
                    </div>

                    {/* Pricing display */}
                    <div className="mt-5 p-4 rounded-md bg-[#F8FAFC] border border-[#E2E8F0]">
                      <div className="flex items-baseline justify-between">
                        <div>
                          <span className="text-xs text-[#64748B] block">Published Indicative Rate</span>
                          <span className="font-serif text-2xl font-bold text-[#1F3A5F]">
                            {hasRate ? formatInr(room.publishedRateInr!) : 'Rate on Inquiry'}
                          </span>
                        </div>
                      </div>

                      {estimatedSubtotal !== null && nights > 1 && (
                        <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] flex items-center justify-between text-xs">
                          <span className="text-[#64748B]">
                            Calculated Estimate ({nights} nights):
                          </span>
                          <span className="font-semibold text-[#1F3A5F] tabular-nums">
                            {formatInr(estimatedSubtotal)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="p-6 pt-0 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      lastTriggerRef.current = e.currentTarget;
                      setSelectedRoom(room);
                    }}
                    className="flex-1 py-2.5 px-3 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#1F3A5F] hover:text-white transition-colors cursor-pointer text-center"
                  >
                    View Details
                  </button>
                  <button
                    type="button"
                    onClick={() => onInquireRoom(room.id)}
                    className="flex-1 py-2.5 px-3 rounded-md bg-[#8A6A35] text-xs font-semibold text-white hover:bg-[#735628] transition-colors cursor-pointer text-center"
                  >
                    Inquire Room
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        )}

        {/* Room Detail Modal */}
        {selectedRoom && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="room-modal-title"
            onClick={closeRoomModal}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          >
            <div
              ref={modalContainerRef}
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-[#C9D1DC] rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 id="room-modal-title" className="font-serif text-2xl sm:text-3xl font-semibold text-[#1F3A5F]">
                    {selectedRoom.name}
                  </h3>
                  <p className="mt-1 text-sm text-[#8A6A35] font-medium uppercase tracking-wide">
                    {selectedRoom.area} · {selectedRoom.bedConfiguration}
                  </p>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeRoomModal}
                  aria-label="Close room details"
                  className="p-1.5 rounded-md text-[#4A5260] hover:text-[#1F3A5F] hover:bg-[#F3F5F8] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-5 aspect-[16/9] rounded-lg overflow-hidden bg-[#F3F5F8]">
                <ResilientImage
                  src={selectedRoom.imageUrl}
                  alt={selectedRoom.imageAlt}
                  fallbackTitle={selectedRoom.name}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="mt-6">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8A6A35]">
                  Room Overview
                </h4>
                <p className="mt-2 text-sm text-[#1B1F27] leading-relaxed">
                  {selectedRoom.fullDescription}
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-[#C9D1DC]">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-[#8A6A35]">
                  Documented Amenities
                </h4>
                <ul className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-[#4A5260]">
                  {selectedRoom.facilities.map((fac) => (
                    <li key={fac} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-[#047857] shrink-0" />
                      <span>{fac}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 p-4 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] text-xs text-[#744210]">
                <p className="font-semibold text-[#1F3A5F]">Official Pricing Transparency Notice</p>
                <p className="mt-1">
                  Published rate:{' '}
                  <b>
                    {typeof selectedRoom.publishedRateInr === 'number' &&
                    Number.isFinite(selectedRoom.publishedRateInr) &&
                    selectedRoom.publishedRateInr > 0
                      ? `${formatInr(selectedRoom.publishedRateInr)} (INR)`
                      : 'Rate on Inquiry'}
                  </b>
                  . Management has noted published rates as indicative until final pricing is formally confirmed.
                  Final rate and availability must be confirmed with the front desk before booking.
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-[#C9D1DC] flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRoom(null);
                    onOpenAi(`What are the exact amenities, rates, and occupancy for the ${selectedRoom.name}?`);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#F3F5F8] transition-colors cursor-pointer"
                >
                  <MessageSquareText className="w-3.5 h-3.5 text-[#B08D57]" />
                  <span>Ask AI About This Room</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rId = selectedRoom.id;
                    setSelectedRoom(null);
                    onInquireRoom(rId);
                  }}
                  className="px-5 py-2 rounded-md bg-[#8A6A35] text-xs font-semibold text-white hover:bg-[#735628] transition-colors cursor-pointer"
                >
                  Inquire Now
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
