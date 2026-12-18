import { ArrowRight, Clock, Globe, MessageSquareText, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { NearbyPlace, PolicyItem } from '../../types/hotel.ts';

interface PoliciesAndLocationSectionProps {
  policies?: PolicyItem[];
  nearbyPlaces?: NearbyPlace[];
  taxNotice?: string;
  onOpenAi?: (prompt?: string) => void;
}

const ASSISTANT_TOPICS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Room Information',
    prompt: 'What room categories, published nightly rates, room sizes, and occupancy limits are available at The Grandora Hotel?',
  },
  {
    label: 'Hotel Policies',
    prompt: 'What are The Grandora Hotel check-in, check-out, booking deposit, cancellation, refund, and visitor policies?',
  },
  {
    label: 'Transportation',
    prompt: 'How far is The Grandora Hotel from Berhampur Railway Station, NIST, and nearby landmarks, and what transit options are available?',
  },
  {
    label: 'Dining & Facilities',
    prompt: 'What are the dining timings, breakfast inclusions, 24-hour room service hours, swimming pool, and banquet hall facilities?',
  },
  {
    label: 'Guest Services',
    prompt: 'What 24-hour front desk, luggage, Wi-Fi, and extra guest services does The Grandora Hotel provide?',
  },
];

export function PoliciesAndLocationSection({ onOpenAi }: PoliciesAndLocationSectionProps) {
  return (
    <section id="policies" aria-labelledby="assistant-promo-heading" className="py-20 lg:py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="rounded-xl bg-[#1F3A5F] border border-[#B08D57]/60 shadow-lg overflow-hidden">
          <div className="p-7 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left: Heading, Description, Languages & Primary CTA */}
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-[#B08D57]/60 text-[11px] font-semibold tracking-[0.16em] uppercase text-[#E5C996]">
                <Sparkles aria-hidden="true" className="w-3.5 h-3.5 text-[#B08D57]" />
                <span>Grandora AI Concierge</span>
              </div>

              <h2
                id="assistant-promo-heading"
                className="mt-4 font-serif text-3xl sm:text-4xl font-semibold text-white tracking-tight"
              >
                How Can We Assist You?
              </h2>

              <p className="mt-3 text-sm sm:text-base text-white/85 leading-relaxed max-w-2xl">
                Ask Grandora AI for verified answers from our official hotel guide—covering room rates, check-in schedules, dining timings, travel directions, and property services.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-white/90">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 border border-white/15">
                  <Clock aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996]" />
                  <span>24/7 Instant Assistance</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white/10 border border-white/15">
                  <Globe aria-hidden="true" className="w-3.5 h-3.5 text-[#E5C996]" />
                  <span>Available in English, Hindi &amp; Odia</span>
                </span>
              </div>

              <div className="mt-7">
                <button
                  type="button"
                  onClick={() => onOpenAi?.()}
                  className="inline-flex items-center gap-2.5 px-6 py-3 rounded-md bg-[#E5C996] hover:bg-white text-[#1F3A5F] text-sm font-semibold transition-colors duration-150 cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996]"
                >
                  <MessageSquareText aria-hidden="true" className="w-4 h-4 text-[#1F3A5F]" />
                  <span>Chat with Grandora AI</span>
                  <ArrowRight aria-hidden="true" className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right: Suggested Topic Chips */}
            <div className="lg:col-span-5 bg-white/5 border border-[#B08D57]/40 rounded-lg p-5 sm:p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#E5C996]">
                Explore Topics Instantly
              </p>
              <p className="mt-1.5 text-xs text-white/80 leading-relaxed">
                Select a topic to open Grandora AI with a suggested question:
              </p>

              <div className="mt-4 flex flex-wrap gap-2.5">
                {ASSISTANT_TOPICS.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    onClick={() => onOpenAi?.(topic.prompt)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#1F3A5F] hover:bg-[#E5C996] border border-[#B08D57] text-xs font-semibold transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5C996]"
                  >
                    <span>{topic.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Essential Direct Policy & Legal Access */}
          <div className="bg-[#F8FAFC] border-t border-[#C9D1DC] px-7 sm:px-10 lg:px-12 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#1F3A5F] font-semibold">
              <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#B08D57] shrink-0" />
              <span>Essential Booking, Cancellation &amp; Legal Policies</span>
            </div>

            <nav aria-label="Essential hotel policies" className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link
                to="/inquiry-policy"
                className="font-medium text-[#1F3A5F] hover:text-[#8A6A35] underline underline-offset-4 transition-colors"
              >
                Booking &amp; Cancellation Policy
              </Link>
              <Link
                to="/terms"
                className="font-medium text-[#1F3A5F] hover:text-[#8A6A35] underline underline-offset-4 transition-colors"
              >
                Terms &amp; Guest Rules
              </Link>
              <Link
                to="/privacy-policy"
                className="font-medium text-[#1F3A5F] hover:text-[#8A6A35] underline underline-offset-4 transition-colors"
              >
                Privacy Policy
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </section>
  );
}
