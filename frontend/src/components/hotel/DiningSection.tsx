import { Clock, Utensils, MessageSquareText } from 'lucide-react';
import type { DiningVenue } from '../../types/hotel.ts';
import { ResilientImage } from '../common/ResilientImage.tsx';

interface DiningSectionProps {
  venues: DiningVenue[];
  onOpenAi?: (prompt?: string) => void;
}

export function DiningSection({ venues, onOpenAi }: DiningSectionProps) {
  const signatureVenue = venues[0];
  const secondaryVenues = venues.slice(1);

  return (
    <section id="dining" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10 border-b border-[#C9D1DC]">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
              Dining &amp; Culinary Services
            </p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
              Dining &amp; Room Service
            </h2>
            <p className="mt-3 text-base text-[#4A5260] leading-relaxed">
              Buffet breakfast is included in the room rate for all five room categories. Our multi-cuisine restaurant serves vegetarian and non-vegetarian selections, with 24-hour room service available.
            </p>
          </div>
          {onOpenAi && (
            <button
              type="button"
              onClick={() =>
                onOpenAi('What are the restaurant dining timings, buffet rates, and room service hours?')
              }
              className="self-start lg:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#1F3A5F] hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <MessageSquareText className="w-4 h-4 text-[#B08D57]" />
              <span>Ask AI About Dining</span>
            </button>
          )}
        </div>

        {/* Signature Restaurant Feature */}
        {signatureVenue && (
          <div className="mt-12 bg-white border border-[#C9D1DC] rounded-lg overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-xs">
            <div className="lg:col-span-6 min-h-[280px]">
              <ResilientImage
                src={signatureVenue.imageUrl}
                alt={signatureVenue.imageAlt}
                fallbackTitle={signatureVenue.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="lg:col-span-6 p-6 sm:p-8 lg:p-10 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8A6A35]">
                  {signatureVenue.type}
                </p>
                <h3 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold text-[#1F3A5F]">
                  {signatureVenue.name}
                </h3>
                <p className="mt-1 text-sm text-[#4A5260]">{signatureVenue.cuisine}</p>

                <p className="mt-4 text-sm sm:text-base text-[#1B1F27] leading-relaxed">
                  {signatureVenue.description}
                </p>

                <div className="mt-6 pt-5 border-t border-[#C9D1DC]">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#4A5260] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#B08D57]" />
                    <span>Confirmed Service Hours</span>
                  </h4>
                  <dl className="mt-3 divide-y divide-[#C9D1DC]/70">
                    {signatureVenue.timings.map((timing) => (
                      <div
                        key={timing.service}
                        className="py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm"
                      >
                        <dt className="font-medium text-[#1F3A5F]">{timing.service}</dt>
                        <dd className="text-[#4A5260] tabular-nums text-left sm:text-right">
                          <span className="font-medium text-[#1B1F27]">{timing.hours}</span>
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span>{timing.days}</span>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="mt-5 pt-4 border-t border-[#C9D1DC]">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#4A5260] mb-2.5">
                    Documented Menu Prices (INR)
                  </h4>
                  <ul className="space-y-1.5 text-sm text-[#4A5260]">
                    {signatureVenue.highlights.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Utensils className="w-3.5 h-3.5 text-[#B08D57] shrink-0 mt-1" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-[#C9D1DC] text-xs text-[#64748B]">
                <p>{signatureVenue.reservationNote}</p>
              </div>
            </div>
          </div>
        )}

        {/* Secondary Venues */}
        {secondaryVenues.length > 0 && (
          <div className="mt-8 bg-white border border-[#C9D1DC] rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-2 items-stretch shadow-xs">
            {secondaryVenues.map((venue) => (
              <div
                key={venue.id}
                className="p-6 sm:p-8 flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#8A6A35]">
                    {venue.type}
                  </p>
                  <h3 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-[#1F3A5F]">
                    {venue.name}
                  </h3>
                  <p className="mt-1 text-xs text-[#4A5260]">{venue.cuisine}</p>

                  <p className="mt-3 text-sm text-[#1B1F27] leading-relaxed">
                    {venue.description}
                  </p>

                  <dl className="mt-4 pt-3 border-t border-[#C9D1DC] divide-y divide-[#C9D1DC]/60">
                    {venue.timings.map((timing) => (
                      <div
                        key={timing.service}
                        className="py-1.5 flex items-center justify-between text-xs"
                      >
                        <dt className="font-medium text-[#1F3A5F]">{timing.service}</dt>
                        <dd className="text-[#4A5260] tabular-nums">{timing.hours}</dd>
                      </div>
                    ))}
                  </dl>

                  <ul className="mt-4 space-y-1 text-xs text-[#4A5260]">
                    {venue.highlights.map((h) => (
                      <li key={h} className="flex items-center gap-1.5">
                        <span className="text-[#B08D57]">•</span>
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="mt-4 pt-3 border-t border-[#C9D1DC] text-[11px] text-[#64748B]">
                  {venue.reservationNote}
                </p>
              </div>
            ))}

            <div className="relative h-64 sm:h-80 md:h-auto overflow-hidden">
              <ResilientImage
                src="/assets/images/hotel-reception.webp"
                alt="The Grandora Hotel 24-hour reception desk"
                fallbackTitle="24-Hour Front Desk & Reception"
                className="w-full h-full md:absolute md:inset-0 object-cover object-center"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
