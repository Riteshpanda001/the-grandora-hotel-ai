import { useRef, useState, type KeyboardEvent } from 'react';
import { CheckCircle2, Clock, Calculator, MapPin, MessageSquareText } from 'lucide-react';
import type { NearbyPlace, PolicyItem } from '../../types/hotel.ts';

interface PoliciesAndLocationSectionProps {
  policies: PolicyItem[];
  nearbyPlaces?: NearbyPlace[];
  taxNotice?: string;
  onOpenAi?: (prompt?: string) => void;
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
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activePolicy = policies.find((p) => p.category === activeTab) ?? policies[0];

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIndex = (index + delta + POLICY_TABS.length) % POLICY_TABS.length;
    setActiveTab(POLICY_TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  };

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
    <section id="policies" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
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
          {onOpenAi && (
            <button
              type="button"
              onClick={() =>
                onOpenAi('Please summarize The Grandora Hotel check-in, check-out, cancellation, and visitor policies.')
              }
              className="self-start lg:self-auto inline-flex items-center gap-2 px-4 py-2.5 rounded-md border border-[#1F3A5F] text-xs font-semibold text-[#1F3A5F] hover:bg-[#1F3A5F] hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <MessageSquareText className="w-4 h-4 text-[#B08D57]" />
              <span>Ask AI About Policies</span>
            </button>
          )}
        </div>

        {/* Policy Interactive Tabs */}
        <div className="mt-10">
          <div className="bg-white border border-[#C9D1DC] rounded-lg overflow-hidden">
            <div
              role="tablist"
              aria-label="Hotel policy categories"
              className="flex flex-wrap border-b border-[#C9D1DC] bg-[#F3F5F8]/60 p-1.5 gap-1"
            >
              {POLICY_TABS.map((tab, index) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`policy-tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls="policy-tabpanel"
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className={`px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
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
              <div
                id="policy-tabpanel"
                role="tabpanel"
                aria-labelledby={`policy-tab-${activePolicy.category}`}
                className="p-6 sm:p-8"
              >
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
        </div>

        {/* Nearby Landmarks & Transit Connections */}
        {nearbyPlaces && nearbyPlaces.length > 0 && (
          <div className="mt-10 bg-[#F8FAFC] border border-[#C9D1DC] rounded-lg p-6 sm:p-8">
            <div className="flex items-center gap-2 text-[#1F3A5F]">
              <MapPin className="w-4 h-4 text-[#B08D57]" />
              <h3 className="font-serif text-xl font-semibold">
                Key Transit &amp; Nearby Landmarks
              </h3>
            </div>
            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {nearbyPlaces.map((place) => (
                <div
                  key={place.name}
                  className="bg-white border border-[#C9D1DC] rounded-md p-4"
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8A6A35]">
                    {place.category}
                  </span>
                  <p className="mt-1 text-sm font-semibold text-[#1F3A5F]">{place.name}</p>
                  <p className="mt-1 text-xs text-[#4A5260]">
                    {place.distance} · {place.travelTime}
                  </p>
                </div>
              ))}
            </div>
            {taxNotice && (
              <p className="mt-5 pt-4 border-t border-[#C9D1DC] text-xs text-[#4A5260] leading-relaxed">
                <strong>Rates &amp; Tax Notice:</strong> {taxNotice}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
