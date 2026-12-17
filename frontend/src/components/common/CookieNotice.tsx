import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, X } from 'lucide-react';

const STORAGE_KEY = 'grandora_cookie_notice_dismissed_v1';

export function CookieNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const dismissed = localStorage.getItem(STORAGE_KEY);
      if (!dismissed) {
        setVisible(true);
      }
    } catch {
      // ignore storage access issues
    }
  }, []);

  const handleDismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {
      // ignore
    }
  };

  if (!visible) return null;

  return (
    <aside
      role="region"
      aria-label="Essential Storage and Privacy Notice"
      className="fixed bottom-24 left-4 right-4 sm:bottom-4 sm:right-auto sm:max-w-md z-30 bg-[#1B1F27] text-white border border-[#B08D57]/60 rounded-xl p-4 shadow-2xl text-xs"
    >
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-[#E5C996] shrink-0 mt-0.5" />
        <div className="flex-1 leading-relaxed text-white/85">
          <p className="font-semibold text-white">Essential Storage Notice</p>
          <p className="mt-1">
            We use essential browser storage strictly for guest authentication sessions and AI
            Concierge continuity. No third-party advertising trackers are used. Review our{' '}
            <Link to="/privacy-policy" className="underline text-[#E5C996] hover:text-white">
              Draft Privacy Policy
            </Link>
            .
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleDismiss}
              className="px-3 py-1 rounded bg-[#B08D57] hover:bg-[#9C7A47] text-white font-semibold cursor-pointer transition-colors"
            >
              Acknowledge
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss notice"
          className="text-white/70 hover:text-white p-1.5 rounded-md cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}
