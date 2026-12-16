import type { HotelOverview } from '../../types/hotel.ts';
import { Link } from 'react-router-dom';
import { Lock, MessageSquareText } from 'lucide-react';

interface FooterProps {
  overview: HotelOverview;
  onOpenAi?: () => void;
}

export function Footer({ overview, onOpenAi }: FooterProps) {
  return (
    <footer className="bg-[#1B1F27] text-white border-t border-[#B08D57]/40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-white/15">
          <div className="md:col-span-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <img
                src="/assets/grandora-logo-clean.png"
                alt="The Grandora Hotel Logo"
                className="h-24 w-auto object-contain self-start shrink-0"
              />
              <div>
                <h2 className="font-serif text-2xl font-semibold text-white">{overview.name}</h2>
                <p className="mt-1.5 text-xs tracking-[0.2em] uppercase text-[#E5C996]">
                  {overview.tagline}
                </p>
              </div>
            </div>
            <p className="mt-5 text-sm text-white/80 leading-relaxed max-w-md">
              {overview.address}
              <br />
              {overview.frontDeskHours} · Front Desk: {overview.phone}
            </p>
          </div>

          <div className="md:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E5C996]">
              Explore Property
            </p>
            <ul className="mt-4 grid grid-cols-2 gap-y-2.5 gap-x-4 text-sm text-white/85">
              <li>
                <a href="#about" className="hover:text-[#E5C996] transition-colors">
                  About
                </a>
              </li>
              <li>
                <a href="#rooms" className="hover:text-[#E5C996] transition-colors">
                  Rooms
                </a>
              </li>
              <li>
                <a href="#facilities" className="hover:text-[#E5C996] transition-colors">
                  Facilities
                </a>
              </li>
              <li>
                <a href="#dining" className="hover:text-[#E5C996] transition-colors">
                  Dining
                </a>
              </li>
              <li>
                <a href="#gallery" className="hover:text-[#E5C996] transition-colors">
                  Gallery
                </a>
              </li>
              <li>
                <a href="#policies" className="hover:text-[#E5C996] transition-colors">
                  Policies &amp; FAQs
                </a>
              </li>
              <li>
                <a href="#contact" className="hover:text-[#E5C996] transition-colors">
                  Contact
                </a>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#E5C996]">
              Information Assistant
            </p>
            <p className="mt-3 text-sm text-white/80 leading-relaxed">
              Have a question on room rates, dining schedules, or visitor guidelines?
            </p>
            {onOpenAi && (
              <button
                type="button"
                onClick={onOpenAi}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-md border border-[#B08D57] text-xs font-semibold text-[#E5C996] hover:bg-[#B08D57] hover:text-white transition-colors cursor-pointer"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Ask AI Concierge</span>
              </button>
            )}
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-white/70">
          <p>© {new Date().getFullYear()} The Grandora Hotel. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/privacy-policy" className="hover:text-[#E5C996] transition-colors text-[11px]">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-[#E5C996] transition-colors text-[11px]">
              Terms &amp; Conditions
            </Link>
            <Link to="/inquiry-policy" className="hover:text-[#E5C996] transition-colors text-[11px]">
              Inquiry Policy
            </Link>
            <Link
              to="/admin/login"
              className="hover:text-[#E5C996] transition-colors flex items-center gap-1.5 text-[11px]"
            >
              <Lock className="w-3 h-3 text-[#B08D57]" />
              <span>Staff &amp; Management Portal</span>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
