/**
 * The Grandora Hotel - Primary Single Page Application and Route Architecture.
 * Incorporates:
 * - Public Hotel Landing Page & RAG Concierge
 * - Dedicated Admin Login (/admin/login) & RBAC-Protected Admin Dashboard (/admin)
 * - Guest-Protected Dashboard (/dashboard)
 */

import { lazy, Suspense, useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type { HotelKnowledgePayload } from './types/hotel.ts';
import type { AuthView } from './types/auth.ts';
import { useAuth } from './context/AuthContext.tsx';
import { isSafeSectionHash, isSessionExpired, sanitizeRedirectTarget } from './lib/redirect.ts';
import { hasPendingInquiryDraft } from './lib/pendingInquiryDraft.ts';
import { useDocumentMeta } from './hooks/useDocumentMeta.ts';
import { Navbar } from './components/layout/Navbar.tsx';
import { HeroSection } from './components/hotel/HeroSection.tsx';
import { AboutSection } from './components/hotel/AboutSection.tsx';
import { RoomsSection } from './components/hotel/RoomsSection.tsx';
import { FacilitiesSection } from './components/hotel/FacilitiesSection.tsx';
import { DiningSection } from './components/hotel/DiningSection.tsx';
import { GallerySection } from './components/hotel/GallerySection.tsx';
import { PoliciesAndLocationSection } from './components/hotel/PoliciesAndLocationSection.tsx';
import { ContactSection } from './components/hotel/ContactSection.tsx';
import { Footer } from './components/layout/Footer.tsx';
import { CookieNotice } from './components/common/CookieNotice.tsx';
import { GuestAuthModal } from './components/auth/GuestAuthModal.tsx';
import { ProtectedRoute } from './components/auth/ProtectedRoute.tsx';
import { AdminProtectedRoute } from './components/auth/AdminProtectedRoute.tsx';

const AiAssistantDrawer = lazy(() =>
  import('./components/assistant/AiAssistantDrawer.tsx').then((m) => ({ default: m.AiAssistantDrawer }))
);
const GuestDashboard = lazy(() =>
  import('./components/guest/GuestDashboard.tsx').then((m) => ({ default: m.GuestDashboard }))
);
const AdminLoginPage = lazy(() =>
  import('./components/auth/AdminLoginPage.tsx').then((m) => ({ default: m.AdminLoginPage }))
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard.tsx').then((m) => ({ default: m.AdminDashboard }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./components/hotel/LegalPages.tsx').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsPage = lazy(() =>
  import('./components/hotel/LegalPages.tsx').then((m) => ({ default: m.TermsPage }))
);
const InquiryPolicyPage = lazy(() =>
  import('./components/hotel/LegalPages.tsx').then((m) => ({ default: m.InquiryPolicyPage }))
);
const NotFoundPage = lazy(() =>
  import('./components/hotel/LegalPages.tsx').then((m) => ({ default: m.NotFoundPage }))
);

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
  useDocumentMeta({
    title: 'The Grandora Hotel — Luxury • Comfort • Hospitality',
    description:
      'The Grandora Hotel near NIST in Brahmapur (Berhampur), Odisha. Explore rooms, dining, facilities, policies, and our RAG-powered AI hotel assistant.',
    canonicalPath: '/',
  });
  const { isRecoveryMode, authLinkError, authLinkNotice } = useAuth();
  const navigate = useNavigate();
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
  const [authPrefillName, setAuthPrefillName] = useState<string | null>(null);
  const [authPrefillEmail, setAuthPrefillEmail] = useState<string | null>(null);
  const [authSessionNotice, setAuthSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isRecoveryMode) {
      setAuthModalView('update-password');
      setAuthModalOpen(true);
    } else if (authLinkError) {
      setAuthModalView('forgot-password');
      setAuthModalOpen(true);
    } else if (authLinkNotice) {
      setAuthModalView('signin');
      setAuthModalOpen(true);
    }
  }, [isRecoveryMode, authLinkError, authLinkNotice]);

  const handleOpenAuth = (
    view: AuthView = 'signin',
    returnDest: string | null = null,
    options?: {
      prefillName?: string | null;
      prefillEmail?: string | null;
      sessionNotice?: string | null;
    }
  ) => {
    setAuthModalView(view);
    setAuthReturnDestination(returnDest);
    setAuthPrefillName(options?.prefillName ?? null);
    setAuthPrefillEmail(options?.prefillEmail ?? null);
    setAuthSessionNotice(options?.sessionNotice ?? null);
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

  useEffect(() => {
    if (!loading && hotelData && isSafeSectionHash(window.location.hash)) {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target) {
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth' }), 80);
      }
    }
  }, [loading, hotelData]);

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

  const scrollToSection = (destination: string) => {
    const safeDestination = sanitizeRedirectTarget(destination, '#home', true);
    if (safeDestination.startsWith('#')) {
      const el = document.getElementById(safeDestination.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    navigate(safeDestination);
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
    <div className="min-h-screen bg-white text-[#1B1F27] overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#1F3A5F] focus:text-white focus:border focus:border-[#B08D57] focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      <Navbar
        activeSection={activeSection}
        onOpenAi={handleOpenAi}
        onBookNow={() => scrollToSection('#contact')}
        onOpenAuth={(view) => handleOpenAuth(view)}
      />

      <main id="main-content">
        <HeroSection
          onExploreRooms={() => scrollToSection('#rooms')}
          onOpenAi={() => handleOpenAi()}
        />

        <AboutSection overview={hotelData.overview} />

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
        onClose={() => {
          setAuthModalOpen(false);
          setAuthReturnDestination(null);
          setAuthPrefillName(null);
          setAuthPrefillEmail(null);
          setAuthSessionNotice(null);
        }}
        initialView={authModalView}
        returnDestination={authReturnDestination}
        prefillName={authPrefillName}
        prefillEmail={authPrefillEmail}
        sessionNotice={authSessionNotice}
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

      <Suspense fallback={null}>
        <AiAssistantDrawer
          isOpen={aiOpen}
          onClose={() => setAiOpen(false)}
          queuedPrompt={queuedPrompt}
          onConsumeQueuedPrompt={() => setQueuedPrompt(null)}
        />
      </Suspense>

      <CookieNotice />
    </div>
  );
}

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-6">
      <div className="flex items-center gap-2 text-[#1F3A5F] text-sm font-medium">
        <Loader2 className="w-5 h-5 text-[#B08D57] animate-spin" />
        <span>Loading page...</span>
      </div>
    </div>
  );
}

function GuestAuthRoute({ initialView }: { initialView: 'signin' | 'signup' }) {
  const { user, session, loading, isRecoveryMode, isAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const defaultDest = isAdmin
    ? '/admin'
    : hasPendingInquiryDraft()
      ? '/#contact'
      : '/dashboard';
  const safeRedirect = sanitizeRedirectTarget(searchParams.get('redirect'), defaultDest, false);
  const sessionExpiredReason = searchParams.get('reason') === 'session_expired';

  if (loading) {
    return <RouteLoadingFallback />;
  }

  if (session && user && !isSessionExpired(session) && !isRecoveryMode) {
    return <Navigate to={safeRedirect} replace />;
  }

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-4">
      <GuestAuthModal
        isOpen={true}
        isRouteModal={true}
        onClose={() => navigate('/', { replace: true })}
        initialView={initialView}
        returnDestination={safeRedirect}
        sessionNotice={
          sessionExpiredReason
            ? 'Your previous session has expired or is no longer valid. Please sign in again to continue.'
            : null
        }
        onNavigateDestination={(dest) => {
          const target = sanitizeRedirectTarget(dest, defaultDest, true);
          navigate(target, { replace: true });
        }}
      />
    </div>
  );
}

function AuthCallbackRoute({ mode }: { mode: 'callback' | 'reset' }) {
  const { user, session, loading, isRecoveryMode, isAdmin, authLinkError, clearAuthLinkError, clearAuthLinkNotice } = useAuth();
  const navigate = useNavigate();
  const [hadRecoverySession, setHadRecoverySession] = useState(false);

  useEffect(() => {
    if (mode === 'reset' && (isRecoveryMode || (session && user))) {
      setHadRecoverySession(true);
    }
  }, [mode, isRecoveryMode, session, user]);

  if (loading) {
    return <RouteLoadingFallback />;
  }

  if (session && user && !isSessionExpired(session) && !isRecoveryMode && mode === 'callback') {
    const callbackDest = isAdmin
      ? '/admin'
      : hasPendingInquiryDraft()
        ? '/#contact'
        : '/dashboard';
    return <Navigate to={callbackDest} replace />;
  }

  const initialView = isRecoveryMode
    ? 'update-password'
    : mode === 'reset'
      ? session && user
        ? 'update-password'
        : hadRecoverySession
          ? 'signin'
          : 'forgot-password'
      : authLinkError
        ? 'forgot-password'
        : 'signin';

  const fallbackResetNotice =
    mode === 'reset' && !hadRecoverySession && !authLinkError && !isRecoveryMode && (!session || !user)
      ? 'This password reset link is missing or has expired. Enter your email below to request a new link.'
      : null;

  return (
    <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-4">
      <GuestAuthModal
        isOpen={true}
        isRouteModal={true}
        onClose={() => {
          clearAuthLinkError?.();
          clearAuthLinkNotice?.();
          navigate('/', { replace: true });
        }}
        initialView={initialView}
        returnDestination={isAdmin ? '/admin' : '/dashboard'}
        sessionNotice={fallbackResetNotice}
        onNavigateDestination={(dest) => {
          const target = sanitizeRedirectTarget(dest, isAdmin ? '/admin' : '/dashboard', true);
          navigate(target, { replace: true });
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<RouteLoadingFallback />}>
      <Routes>
        {/* Public Hotel Landing Page */}
        <Route path="/" element={<HotelLandingPage />} />

        {/* Dedicated Guest Authentication & Callback Routes (reusing GuestAuthModal) */}
        <Route path="/login" element={<GuestAuthRoute initialView="signin" />} />
        <Route path="/register" element={<GuestAuthRoute initialView="signup" />} />
        <Route path="/auth/callback" element={<AuthCallbackRoute mode="callback" />} />
        <Route path="/auth/confirm" element={<AuthCallbackRoute mode="callback" />} />
        <Route path="/reset-password" element={<AuthCallbackRoute mode="reset" />} />

        {/* Draft Policy & Informational Pages */}
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/inquiry-policy" element={<InquiryPolicyPage />} />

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

        {/* Custom 404 Not Found Page */}
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}
