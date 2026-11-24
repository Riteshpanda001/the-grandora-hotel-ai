import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Calculator, MapPin, MessageSquareText } from 'lucide-react';
import type { NearbyPlace, PolicyItem } from '../types/hotel.ts';

interface PoliciesAndLocationSectionProps {
  policies: PolicyItem[];
  nearbyPlaces: NearbyPlace[];
  taxNotice: string;
  onOpenAi: (prompt?: string) => void;
}

const POLICY_TABS: Array<{ id: PolicyItem['category']; label: string }> = [
  { id: 'check-in', label: 'Check-In & Out' },
  { id: 'booking', label: 'Booking & Rates' },
  { id: 'cancellation', label: 'Cancellation & Refund' },
  { id: 'visitor', label: 'Visitor Policy' },
  { id: 'transportation', label: 'Transportation' },
  { id: 'faq', label: 'FAQs' },
];

export function PoliciesAndLocationSection({
  policies,
  nearbyPlaces,
  taxNotice,
  onOpenAi,
}: PoliciesAndLocationSectionProps) {
  const [activeTab, setActiveTab] = useState<PolicyItem['category']>('check-in');

  const activePolicy = policies.find((p) => p.category === activeTab) ?? policies[0];

  const renderStatusBadge = (policy: PolicyItem) => {
    if (!policy.statusText || !policy.statusType) return null;
    if (policy.statusType === 'published') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#047857]">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{policy.statusText}</span>
        </span>
      );
    }
    if (policy.statusType === 'estimate') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8]">
          <Calculator className="w-3.5 h-3.5" />
          <span>{policy.statusText}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B45309]">
        <Clock className="w-3.5 h-3.5" />
        <span>{policy.statusText}</span>
      </span>
    );
  };

  return (
    <section id="policies" className="py-20 lg:py-28 bg-[#F3F5F8]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#B08D57]">
              Guest Information &amp; Knowledge Base
            </p>
            <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
              Policies, Transportation &amp; Guest Guide
            </h2>
            <p className="mt-3 text-base text-[#4A5260] leading-relaxed">
              Clear documentation of check-in hours, booking guarantees, cancellation terms,
              visitor access, transit connections, and frequently asked questions.
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              onOpenAi('Explain check-in, check-out, cancellation, and visitor policies at The Grandora Hotel.')
            }
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-white border border-[#C9D1DC] text-sm font-medium text-[#1F3A5F] hover:border-[#B08D57] transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-auto"
          >
            <MessageSquareText className="w-4 h-4 text-[#B08D57]" />
            <span>Ask AI About Policies</span>
          </button>
        </div>

        {/* Official Warning Notice Box (#FFF7E6 bg, #E3B35A border) */}
        <div className="mt-8 bg-[#FFF7E6] border border-[#E3B35A] rounded-lg p-4 sm:p-5 flex items-start gap-3.5">
          <AlertTriangle className="w-5 h-5 text-[#B45309] shrink-0 mt-0.5" />
          <div className="text-sm text-[#1B1F27] leading-relaxed">
            <p className="font-semibold text-[#1F3A5F]">
              Rate &amp; Availability Transparency Notice
            </p>
            <p className="mt-1 text-[#4A5260]">{taxNotice}</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5 text-[#047857]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Published Rate: Verified standard room rate</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#1D4ED8]">
                <Calculator className="w-3.5 h-3.5" />
                <span>Calculated Estimate: Multi-night planning estimate</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#B45309]">
                <Clock className="w-3.5 h-3.5" />
                <span>Pending Confirmation: Contact Hotel for Confirmed Rates</span>
              </span>
            </div>
          </div>
        </div>

        {/* Policy Interactive Tabs + Nearby Places */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 bg-white border border-[#C9D1DC] rounded-lg overflow-hidden">
            <div
              role="tablist"
              aria-label="Hotel policy categories"
              className="flex flex-wrap border-b border-[#C9D1DC] bg-[#F3F5F8]/60 p-1.5 gap-1"
            >
              {POLICY_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-[#1F3A5F] text-white'
                        : 'text-[#4A5260] hover:text-[#1F3A5F] hover:bg-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activePolicy && (
              <div className="p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-serif text-2xl font-semibold text-[#1F3A5F]">
                    {activePolicy.title}
                  </h3>
                  {renderStatusBadge(activePolicy)}
                </div>

                <p className="mt-2 text-sm text-[#4A5260] leading-relaxed">
                  {activePolicy.summary}
                </p>

                <ul className="mt-6 space-y-4 border-t border-[#C9D1DC] pt-5">
                  {activePolicy.details.map((detail) => {
                    const colonIdx = detail.indexOf(':');
                    const hasPrefix = colonIdx > 0 && colonIdx < 45;
                    const label = hasPrefix ? detail.slice(0, colonIdx) : '';
                    const rest = hasPrefix ? detail.slice(colonIdx + 1) : detail;

                    return (
                      <li key={detail} className="text-sm text-[#1B1F27] leading-relaxed">
                        {hasPrefix ? (
                          <>
                            <strong className="font-semibold text-[#1F3A5F]">{label}:</strong>
                            <span>{rest}</span>
                          </>
                        ) : (
                          <span>{detail}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          {/* Transportation & Nearby Landmarks */}
          <div className="lg:col-span-5 bg-white border border-[#C9D1DC] rounded-lg p-6 sm:p-8">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#B08D57]">
              <MapPin className="w-4 h-4" />
              <span>Location &amp; Distances</span>
            </div>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-[#1F3A5F]">
              Transportation &amp; Nearby Places
            </h3>
            <p className="mt-2 text-sm text-[#4A5260]">
              Approximate travel times and distances from The Grandora Hotel (NIST, Brahmapur).
            </p>

            <div className="mt-5 divide-y divide-[#C9D1DC]">
              {nearbyPlaces.map((place) => (
                <div
                  key={place.name}
                  className="py-3.5 flex items-start justify-between gap-4 text-sm"
                >
                  <div>
                    <p className="font-medium text-[#1F3A5F]">{place.name}</p>
                    <p className="text-xs text-[#4A5260] mt-0.5">{place.category}</p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="font-medium text-[#1B1F27]">{place.travelTime}</p>
                    <p className="text-xs text-[#4A5260] mt-0.5">{place.distance}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
