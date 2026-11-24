import { motion } from 'motion/react';
import { ArrowRight, MessageSquareText } from 'lucide-react';
import { ResilientImage } from './ResilientImage.tsx';

interface HeroSectionProps {
  onExploreRooms: () => void;
  onOpenAi: () => void;
}

export function HeroSection({ onExploreRooms, onOpenAi }: HeroSectionProps) {
  return (
    <section
      id="home"
      className="relative min-h-[86vh] min-h-[620px] flex items-center overflow-hidden bg-[#1F3A5F]"
    >
      {/* Background photograph */}
      <ResilientImage
        src="/src/assets/images/hero_grandora_atrium_1795429865138.jpg"
        alt="The Grandora Hotel grand atrium and reception"
        fallbackTitle="The Grandora Hotel"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />

      {/* Measured contrast scrim */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#1F3A5F]/92 via-[#1F3A5F]/75 to-[#1F3A5F]/50"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#1F3A5F]/80 via-transparent to-[#1F3A5F]/40"
      />

      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-28 pb-20">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-2xl"
        >
          <div className="mb-5">
            <img
              src="/assets/grandora-logo-clean.png"
              alt="The Grandora Hotel Logo"
              className="h-20 sm:h-24 w-auto object-contain drop-shadow-[0_2px_10px_rgba(15,24,36,0.45)]"
            />
          </div>

          <p className="text-xs sm:text-sm font-medium tracking-[0.22em] uppercase text-[#E5C996]">
            Welcome to The Grandora Hotel
          </p>

          <div aria-hidden="true" className="w-16 h-[2px] bg-[#B08D57] mt-4 mb-6" />

          <h1
            className="font-serif font-semibold text-white leading-[1.12] tracking-tight"
            style={{ fontSize: 'clamp(2.25rem, 4.3vw, 3.85rem)' }}
          >
            Experience Luxury, Comfort &amp; Exceptional Hospitality
          </h1>

          <p className="mt-5 text-base sm:text-lg text-white/90 leading-relaxed max-w-xl">
            A full-service hotel for business, leisure and family stays located near NIST in Brahmapur (Berhampur), Odisha. 24-hour front desk and guest services.
          </p>

          <div className="mt-9 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onExploreRooms}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-md bg-[#B08D57] text-white text-sm font-medium hover:bg-[#9C7A47] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span>Explore Rooms</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onOpenAi}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-md border border-white/55 bg-[#1F3A5F]/45 text-white text-sm font-medium hover:bg-white hover:text-[#1F3A5F] hover:border-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57]"
            >
              <MessageSquareText className="w-4 h-4 text-[#E5C996]" />
              <span>Ask Our AI Assistant</span>
            </button>
          </div>

          <p className="mt-10 text-xs sm:text-sm text-white/80 tracking-wide">
            Luxury · Comfort · Hospitality — Institute Park, Golanthara, Brahmapur (Berhampur), Odisha
          </p>
        </motion.div>
      </div>
    </section>
  );
}
