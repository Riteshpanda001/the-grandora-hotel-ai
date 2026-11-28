/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { HotelKnowledgePayload } from './types/hotel.ts';
import { Navbar } from './components/Navbar.tsx';
import { HeroSection } from './components/HeroSection.tsx';
import { AboutSection } from './components/AboutSection.tsx';
import { RoomsSection } from './components/RoomsSection.tsx';
import { FacilitiesSection } from './components/FacilitiesSection.tsx';
import { DiningSection } from './components/DiningSection.tsx';
import { GallerySection } from './components/GallerySection.tsx';
import { PoliciesAndLocationSection } from './components/PoliciesAndLocationSection.tsx';
import { ContactSection } from './components/ContactSection.tsx';
import { Footer } from './components/Footer.tsx';
import { AiAssistantDrawer } from './components/AiAssistantDrawer.tsx';

const SECTION_IDS = [
  'home',
  'about',
  'rooms',
  'facilities',
  'dining',
  'gallery',
  'policies',
  'contact',
];

export default function App() {
  const [hotelData, setHotelData] = useState<HotelKnowledgePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState('home');
  const [aiOpen, setAiOpen] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | null>(null);

  const fetchHotelData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch('/api/hotel-info');
      if (!response.ok) {
        throw new Error('Unable to load The Grandora Hotel information.');
      }
      const data = (await response.json()) as HotelKnowledgePayload;
      setHotelData(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load hotel information.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchHotelData();
  }, []);

  useEffect(() => {
    if (!hotelData) return;

    const handleScroll = () => {
      const scrollMarker = window.scrollY + 140;
      let current = 'home';
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= scrollMarker) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [hotelData]);

  const handleOpenAi = (prompt?: string) => {
    if (prompt) {
      setQueuedPrompt(prompt);
    }
    setAiOpen(true);
  };

  const scrollToSection = (selector: string) => {
    const el = document.querySelector(selector);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleInquireRoom = (roomId: string) => {
    setPreselectedRoomId(roomId);
    scrollToSection('#contact');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <Loader2 className="w-7 h-7 text-[#B08D57] animate-spin" />
        <p className="mt-4 font-serif text-xl text-[#1F3A5F]">The Grandora Hotel</p>
        <p className="mt-1 text-sm text-[#4A5260]">Loading hotel information...</p>
      </div>
    );
  }

  if (loadError || !hotelData) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#FFF7E6] border border-[#E3B35A] rounded-lg p-6 text-center">
          <AlertTriangle className="w-7 h-7 text-[#B45309] mx-auto" />
          <h1 className="mt-3 font-serif text-xl font-semibold text-[#1F3A5F]">
            Unable to Load Hotel Information
          </h1>
          <p className="mt-2 text-sm text-[#4A5260]">
            {loadError || 'Please try refreshing the page.'}
          </p>
          <button
            type="button"
            onClick={() => void fetchHotelData()}
            className="mt-5 px-5 py-2.5 rounded-md bg-[#1F3A5F] text-white text-sm font-medium hover:bg-[#2A4B78] transition-colors cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-[#1B1F27]">
      <Navbar
        activeSection={activeSection}
        onOpenAi={handleOpenAi}
        onBookNow={() => scrollToSection('#contact')}
      />

      <main>
        <HeroSection
          onExploreRooms={() => scrollToSection('#rooms')}
          onOpenAi={() => handleOpenAi()}
        />

        <AboutSection overview={hotelData.overview} onOpenAi={handleOpenAi} />

        <RoomsSection
          rooms={hotelData.rooms}
          onInquireRoom={handleInquireRoom}
          onOpenAi={handleOpenAi}
        />

        <FacilitiesSection facilities={hotelData.facilities} />

        <DiningSection venues={hotelData.dining} onOpenAi={handleOpenAi} />

        <GallerySection items={hotelData.gallery} />

        <PoliciesAndLocationSection
          policies={hotelData.policies}
          nearbyPlaces={hotelData.nearbyPlaces}
          taxNotice={hotelData.overview.taxNotice}
          onOpenAi={handleOpenAi}
        />

        <ContactSection
          overview={hotelData.overview}
          rooms={hotelData.rooms}
          preselectedRoomId={preselectedRoomId}
          onOpenAi={handleOpenAi}
        />
      </main>

      <Footer overview={hotelData.overview} onOpenAi={() => handleOpenAi()} />

      {/* Floating AI Assistant Launcher */}
      {!aiOpen && (
        <button
          type="button"
          onClick={() => handleOpenAi()}
          aria-label="Open Grandora AI Concierge"
          title="Ask AI Concierge"
          className="fixed bottom-5 right-5 z-30 p-0 rounded-full border-2 border-[#B08D57] shadow-2xl hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer overflow-hidden bg-[#1F3A5F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57]"
        >
          <img
            src="/assets/ai-concierge-robot.png"
            alt="Ask AI Concierge"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover"
          />
        </button>
      )}

      <AiAssistantDrawer
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
        queuedPrompt={queuedPrompt}
        onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
      />
    </div>
  );
}
