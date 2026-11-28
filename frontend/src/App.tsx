/**
 * The Grandora Hotel - Primary Single Page Application and Route Architecture.
 * Incorporates:
 * - Public Hotel Landing Page & RAG Concierge
 * - Dedicated Admin Login (/admin/login) & RBAC-Protected Admin Dashboard (/admin)
 * - Guest-Protected Dashboard (/dashboard)
 */

import { useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { HotelKnowledgePayload } from './types/hotel.ts';
import type { AuthView } from './types/auth.ts';
import { useAuth } from './context/AuthContext.tsx';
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
import { GuestAuthModal } from './components/GuestAuthModal.tsx';
import { ProtectedRoute } from './components/ProtectedRoute.tsx';
import { GuestDashboard } from './components/GuestDashboard.tsx';
import { AdminProtectedRoute } from './components/AdminProtectedRoute.tsx';
import { AdminLoginPage } from './components/AdminLoginPage.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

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

function HotelLandingPage() {
  const { isRecoveryMode } = useAuth();
  const [hotelData, setHotelData] = useState<HotelKnowledgePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState('home');
  const [aiOpen, setAiOpen] = useState(false);
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [preselectedRoomId, setPreselectedRoomId] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalView, setAuthModalView] = useState<AuthView>('signin');
  const [authReturnDestination, setAuthReturnDestination] = useState<string | null>(null);

  useEffect(() => {
    if (isRecoveryMode) {
      setAuthModalView('update-password');
      setAuthModalOpen(true);
    }
  }, [isRecoveryMode]);

  const handleOpenAuth = (view: AuthView = 'signin', returnDest: string | null = null) => {
    setAuthModalView(view);
    setAuthReturnDestination(returnDest);
    setAuthModalOpen(true);
  };

  const fetchHotelData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch('/api/hotel-info');
      if (!res.ok) {
        throw new Error(`Failed to load hotel data (HTTP ${res.status})`);
      }
      const data: HotelKnowledgePayload = await res.json();
      setHotelData(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown error occurred';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchHotelData();
  }, []);

  // Active section scroll spy
  useEffect(() => {
    const handleScroll = () => {
      const scrollPos = window.scrollY + 200;
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el) {
          const top = el.offsetTop;
          const height = el.offsetHeight;
          if (scrollPos >= top && scrollPos < top + height) {
            setActiveSection(id);
            break;
          }
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (hash: string) => {
    const id = hash.replace('#', '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleInquireRoom = (roomId: string) => {
    setPreselectedRoomId(roomId);
    scrollToSection('#contact');
  };

  const handleOpenAi = (prompt?: string) => {
    if (prompt) {
      setQueuedPrompt(prompt);
    }
    setAiOpen(true);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex flex-col items-center justify-center p-6 text-center select-none">
        <div className="w-16 h-16 rounded-full bg-[#1F3A5F] flex items-center justify-center shadow-lg border border-[#B08D57] mb-4">
          <img
            src="/assets/grandora-crest-clean.png"
            alt="The Grandora Hotel Crest"
            className="w-10 h-10 object-contain"
          />
        </div>
        <div className="flex items-center gap-2 text-[#1F3A5F] font-serif text-xl font-semibold">
          <Loader2 className="w-5 h-5 text-[#B08D57] animate-spin" />
          <span>The Grandora Hotel</span>
        </div>
        <p className="mt-2 text-xs text-[#4A5260] tracking-wider uppercase">
          Loading Official Knowledge Base & Concierge...
        </p>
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
        onOpenAuth={(view) => handleOpenAuth(view)}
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
          onOpenAuth={handleOpenAuth}
        />
      </main>

      <Footer overview={hotelData.overview} onOpenAi={() => handleOpenAi()} />

      {/* Guest Authentication & Account Portal Modal */}
      <GuestAuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialView={authModalView}
        returnDestination={authReturnDestination}
        onNavigateDestination={(dest) => scrollToSection(dest)}
      />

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

export default function App() {
  return (
    <Routes>
      {/* Public Hotel Landing Page */}
      <Route path="/" element={<HotelLandingPage />} />

      {/* Dedicated Hotel Administration Login */}
      <Route path="/admin/login" element={<AdminLoginPage />} />

      {/* Protected Hotel Management Dashboard (Admin Role Only) */}
      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminDashboard />
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/dashboard"
        element={
          <AdminProtectedRoute>
            <AdminDashboard />
          </AdminProtectedRoute>
        }
      />

      {/* Protected Guest Dashboard (Authenticated Guest or Admin) */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <GuestDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/guest/dashboard"
        element={
          <ProtectedRoute>
            <GuestDashboard />
          </ProtectedRoute>
        }
      />

      {/* Fallback to Home */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
