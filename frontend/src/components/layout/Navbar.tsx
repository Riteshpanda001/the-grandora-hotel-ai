import { useEffect, useRef, useState } from 'react';
import { Menu, MessageSquareText, User as UserIcon, X, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.tsx';
import type { AuthView } from '../../types/auth.ts';
import { isSafeSectionHash } from '../../lib/redirect.ts';

interface NavbarProps {
  activeSection: string;
  onOpenAi: (initialPrompt?: string) => void;
  onBookNow: () => void;
  onOpenAuth: (view?: AuthView) => void;
}

const NAV_ITEMS = [
  { id: 'home', label: 'Home', href: '#home' },
  { id: 'about', label: 'About', href: '#about' },
  { id: 'rooms', label: 'Rooms', href: '#rooms' },
  { id: 'facilities', label: 'Facilities', href: '#facilities' },
  { id: 'dining', label: 'Dining', href: '#dining' },
  { id: 'gallery', label: 'Gallery', href: '#gallery' },
  { id: 'contact', label: 'Contact', href: '#contact' },
];

export function Navbar({ activeSection, onOpenAi, onBookNow, onOpenAuth }: NavbarProps) {
  const { user, isAdmin } = useAuth();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 40);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleNavClick = (href: string) => {
    setMobileOpen(false);
    if (isSafeSectionHash(href)) {
      const target = document.getElementById(href.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    }
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-40 transition-colors duration-200 ${
        scrolled
          ? 'bg-white/98 backdrop-blur-sm border-b border-[#C9D1DC] text-[#1F3A5F]'
          : 'bg-gradient-to-b from-[#1F3A5F]/80 to-transparent text-white'
      }`}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 lg:h-20 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Left: Official Grandora Hotel logo + single-line wordmark */}
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            handleNavClick('#home');
          }}
          className="group flex items-center gap-2 sm:gap-3 min-w-0 shrink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B08D57]"
        >
          <span
            className={`inline-flex items-center justify-center rounded-md transition-all duration-200 group-hover:scale-105 shrink-0 ${
              scrolled ? 'bg-[#1F3A5F] px-2 py-1.5 shadow-xs' : 'p-0.5'
            }`}
          >
            <img
              src="/assets/grandora-crest-clean.png"
              alt="The Grandora Hotel Logo"
              className="h-7 sm:h-8 w-auto object-contain shrink-0"
            />
          </span>
          <span className="font-serif text-base sm:text-xl font-semibold tracking-tight whitespace-nowrap truncate transition-colors duration-200 group-hover:text-[#B08D57]">
            The Grandora Hotel
          </span>
        </a>

        {/* Center: Navigation links */}
        <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => {
                  e.preventDefault();
                  handleNavClick(item.href);
                }}
                aria-current={isActive ? 'location' : undefined}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B08D57] ${
                  scrolled
                    ? isActive
                      ? 'text-[#1F3A5F]'
                      : 'text-[#4A5260] hover:text-[#B08D57]'
                    : isActive
                      ? 'text-white'
                      : 'text-white/85 hover:text-[#E5C996]'
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-[#B08D57] transition-transform duration-150 origin-left ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </a>
            );
          })}
        </nav>

        {/* Right: Guest Portal, Admin Console (if authorized), Ask AI & Book Now */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          {user && isAdmin && (
            <Link
              to="/admin"
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold uppercase tracking-wider border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
                scrolled
                  ? 'bg-[#FFF7E6] text-[#744210] border-[#B08D57] hover:bg-[#B08D57] hover:text-white'
                  : 'bg-[#1F3A5F]/90 text-[#F4DDA8] border-[#B08D57] hover:bg-[#B08D57] hover:text-white'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Admin Console</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => onOpenAuth(user ? 'portal' : 'signin')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-sm font-medium whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
              user
                ? scrolled
                  ? 'border-[#B08D57] text-[#1F3A5F] bg-[#FFFBF0] hover:bg-[#FFF7E6]'
                  : 'border-[#E5C996] text-white bg-[#1F3A5F]/80 hover:bg-[#1F3A5F]'
                : scrolled
                  ? 'border-[#C9D1DC] text-[#1F3A5F] hover:border-[#B08D57] hover:text-[#B08D57] bg-white'
                  : 'border-white/45 text-white hover:border-[#B08D57] hover:bg-[#1F3A5F]/60'
            }`}
          >
            {user ? (
              <span className="w-5 h-5 rounded-full bg-[#B08D57] text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                {user.user_metadata?.full_name
                  ? user.user_metadata.full_name.charAt(0).toUpperCase()
                  : user.email?.charAt(0).toUpperCase() || 'G'}
              </span>
            ) : (
              <UserIcon className="w-4 h-4 text-[#B08D57]" />
            )}
            <span>{user ? user.user_metadata?.full_name?.split(' ')[0] || 'My Account' : 'Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenAi()}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap shrink-0 border transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
              scrolled
                ? 'border-[#C9D1DC] text-[#1F3A5F] hover:border-[#B08D57] hover:text-[#B08D57] bg-white'
                : 'border-white/45 text-white hover:border-[#B08D57] hover:bg-[#1F3A5F]/60'
            }`}
          >
            <MessageSquareText className="w-4 h-4 text-[#B08D57]" />
            <span>Ask AI</span>
          </button>
          <button
            type="button"
            onClick={onBookNow}
            className={`px-4 py-2 rounded-md text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
              scrolled
                ? 'bg-[#1F3A5F] text-white hover:bg-[#2A4B78]'
                : 'bg-[#B08D57] text-white hover:bg-[#9C7A47]'
            }`}
          >
            Book Now
          </button>
        </div>

        {/* Mobile Menu Trigger */}
        <div className="flex lg:hidden items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenAi()}
            aria-label="Open AI Hotel Assistant"
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-md text-xs font-medium whitespace-nowrap shrink-0 border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
              scrolled
                ? 'border-[#C9D1DC] text-[#1F3A5F] bg-white'
                : 'border-white/40 text-white bg-[#1F3A5F]/40'
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5 text-[#B08D57]" />
            <span>Ask AI</span>
          </button>
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-primary-drawer"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className={`p-2 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B08D57] ${
              scrolled ? 'text-[#1F3A5F] hover:bg-[#F3F5F8]' : 'text-white hover:bg-white/10'
            }`}
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-primary-drawer"
          className="lg:hidden bg-white border-b border-[#C9D1DC] text-[#1B1F27] px-4 py-4 shadow-lg max-h-[calc(100vh-4rem)] overflow-y-auto"
        >
          <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={(e) => {
                    e.preventDefault();
                    handleNavClick(item.href);
                  }}
                  className={`px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#F3F5F8] text-[#1F3A5F] font-semibold'
                      : 'text-[#4A5260] hover:bg-[#F3F5F8] hover:text-[#1F3A5F]'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
            <div className="pt-3 mt-2 border-t border-[#C9D1DC] flex flex-col gap-2">
              {user && isAdmin && (
                <Link
                  to="/admin"
                  onClick={() => setMobileOpen(false)}
                  className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-[#E5C996] border border-[#B08D57] text-xs font-semibold uppercase tracking-wider hover:bg-[#2A4B78] transition-colors inline-flex items-center justify-center gap-2"
                >
                  <ShieldCheck className="w-4 h-4 text-[#E5C996]" />
                  <span>Admin Console</span>
                </Link>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth(user ? 'portal' : 'signin');
                }}
                className="w-full py-2.5 px-4 rounded-md border border-[#B08D57] text-[#1F3A5F] text-sm font-medium hover:bg-[#FFFBF0] transition-colors inline-flex items-center justify-center gap-2"
              >
                <UserIcon className="w-4 h-4 text-[#B08D57]" />
                <span>{user ? `Guest Portal (${user.user_metadata?.full_name?.split(' ')[0] || 'My Account'})` : 'Guest Sign In / Register'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onBookNow();
                }}
                className="w-full py-2.5 px-4 rounded-md bg-[#1F3A5F] text-white text-sm font-medium hover:bg-[#2A4B78] transition-colors"
              >
                Book Now
              </button>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
