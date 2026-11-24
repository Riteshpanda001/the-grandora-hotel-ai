import { MapPin, Clock } from 'lucide-react';
import type { HotelOverview } from '../types/hotel.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface AboutSectionProps {
  overview: HotelOverview;
  onOpenAi: (prompt?: string) => void;
}

export function AboutSection({ overview, onOpenAi }: AboutSectionProps) {
  return (
    <section id="about" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-stretch">
          {/* Left column: Hotel introduction & documented highlights */}
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#B08D57]">
                About the Hotel
              </p>
              <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F] leading-tight">
                Discover The Grandora Hotel
              </h2>
              <div aria-hidden="true" className="w-12 h-[1.5px] bg-[#B08D57] mt-5 mb-6" />

              <p className="text-base text-[#1B1F27] leading-relaxed">
                {overview.summary}
              </p>
              <p className="mt-4 text-base text-[#4A5260] leading-relaxed">
                {overview.hospitalityNote}
              </p>

              <div className="mt-8 pt-6 border-t border-[#C9D1DC]">
                <h3 className="font-serif text-lg font-semibold text-[#1F3A5F]">
                  Documented Property Highlights
                </h3>
                <ol className="mt-4 space-y-3">
                  {overview.highlights.map((highlight, index) => (
                    <li
                      key={highlight}
                      className="flex items-start gap-3 text-sm sm:text-base text-[#1B1F27]"
                    >
                      <span className="font-serif font-semibold text-[#B08D57] tabular-nums shrink-0 mt-0.5">
                        0{index + 1}.
                      </span>
                      <span className="leading-relaxed">{highlight}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <div className="mt-8 pt-6 border-t border-[#C9D1DC] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#4A5260]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#B08D57]" />
                  <span>{overview.address}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-[#B08D57]" />
                  <span>{overview.frontDeskHours}</span>
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  onOpenAi('Tell me about The Grandora Hotel location and key property highlights.')
                }
                className="text-sm font-medium text-[#1F3A5F] underline underline-offset-4 decoration-[#B08D57] hover:text-[#B08D57] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Ask AI About Location &amp; Services
              </button>
            </div>
          </div>

          {/* Right column: Full-height interior lobby photography */}
          <div className="lg:col-span-6">
            <div className="h-full min-h-[360px] rounded-lg overflow-hidden border border-[#C9D1DC] bg-[#F3F5F8]">
              <ResilientImage
                src="/src/assets/images/about_grandora_lobby_1795429826317.jpg"
                alt="The Grandora Hotel sunlit travertine lobby lounge with tailored navy seating"
                fallbackTitle="The Atrium Lobby Salon"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
