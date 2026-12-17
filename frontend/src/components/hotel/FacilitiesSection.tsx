import { Waves, Dumbbell, Bell, Briefcase, Car, Wifi } from 'lucide-react';
import type { FacilityItem } from '../../types/hotel.ts';
import { ResilientImage } from '../common/ResilientImage.tsx';

interface FacilitiesSectionProps {
  facilities: FacilityItem[];
}

function FacilityIcon({ name }: { name: FacilityItem['iconName'] }) {
  switch (name) {
    case 'waves':
      return <Waves className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
    case 'dumbbell':
      return <Dumbbell className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
    case 'concierge':
      return <Bell className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
    case 'briefcase':
      return <Briefcase className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
    case 'car':
      return <Car className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
    case 'wifi':
      return <Wifi className="w-5 h-5 text-[#1F3A5F]" strokeWidth={1.75} />;
  }
}

export function FacilitiesSection({ facilities }: FacilitiesSectionProps) {
  return (
    <section id="facilities" className="py-20 lg:py-28 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
            Facilities &amp; Amenities
          </p>
          <h2 className="mt-3 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
            Hotel Facilities &amp; Event Spaces
          </h2>
          <p className="mt-3 text-base text-[#4A5260] leading-relaxed">
            Every facility listed below is documented on-site at The Grandora Hotel, including recreational hours, banquet and conference spaces, and guest parking.
          </p>
        </div>

        {/* Swimming Pool highlight banner */}
        <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border border-[#C9D1DC] rounded-lg overflow-hidden bg-[#F3F5F8]">
          <div className="lg:col-span-7 min-h-[260px] lg:min-h-[320px]">
            <ResilientImage
              src="/src/assets/images/facility_wellness_pool_1795429826371.jpg"
              alt="The Grandora Hotel swimming pool facility"
              fallbackTitle="Swimming Pool"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8A6A35]">
              Guest Recreation
            </p>
            <h3 className="mt-2 font-serif text-2xl font-semibold text-[#1F3A5F]">
              Swimming Pool &amp; Fitness Center
            </h3>
            <p className="mt-2 text-xs font-medium text-[#047857] tabular-nums">
              Pool: 07:00 – 20:00 daily · Fitness: 06:00 – 22:00 daily
            </p>
            <p className="mt-4 text-sm sm:text-base text-[#4A5260] leading-relaxed">
              Enjoy our on-site swimming pool open daily from 7:00 AM to 8:00 PM, and maintain your workout routine at the fitness center open from 6:00 AM to 10:00 PM.
            </p>
          </div>
        </div>

        {/* Confirmed Facilities Grid */}
        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {facilities.map((facility) => (
            <article
              key={facility.id}
              className="bg-white border border-[#C9D1DC] rounded-lg p-6 transition-colors duration-150 hover:border-[#B08D57] shadow-xs"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="w-11 h-11 rounded-md border border-[#C9D1DC] bg-[#F3F5F8] flex items-center justify-center shrink-0">
                  <FacilityIcon name={facility.iconName} />
                </div>
                <span className="text-xs font-medium text-[#4A5260] whitespace-nowrap">
                  {facility.category}
                </span>
              </div>

              <h3 className="mt-5 font-serif text-xl font-semibold text-[#1F3A5F]">
                {facility.name}
              </h3>

              <p className="mt-1.5 text-xs font-medium text-[#047857] tabular-nums">
                {facility.hours}
              </p>

              <p className="mt-3 text-sm text-[#4A5260] leading-relaxed">{facility.description}</p>

              <p className="mt-4 pt-3 border-t border-[#C9D1DC] text-xs text-[#1B1F27]">
                {facility.accessNote}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
