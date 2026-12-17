import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, AlertTriangle, FileText, Phone, Mail, Home } from 'lucide-react';
import { useDocumentMeta } from '../../hooks/useDocumentMeta.ts';

interface LegalLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

function LegalPageShell({ title, subtitle, children }: LegalLayoutProps) {
  return (
    <div className="min-h-screen bg-white text-[#1B1F27] flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[70] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#1F3A5F] focus:text-white focus:border focus:border-[#B08D57] focus:text-xs focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>
      <header className="bg-[#1F3A5F] text-white border-b border-[#B08D57]/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 hover:opacity-90 transition-opacity">
            <img
              src="/assets/grandora-crest-clean.png"
              alt="The Grandora Hotel Crest"
              className="h-7 w-auto object-contain"
            />
            <span className="font-serif text-lg font-semibold tracking-tight">
              The Grandora Hotel
            </span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E5C996] hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Home</span>
          </Link>
        </div>
      </header>

      <main id="main-content" className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="mb-8 p-4 rounded-lg bg-[#FFF7E6] border border-[#E3B35A] flex items-start gap-3 text-xs text-[#744210]">
          <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#1F3A5F]">
              DOCUMENT STATUS: DRAFT – Requires Hotel Management Approval
            </p>
            <p className="mt-1 leading-relaxed">
              This policy summary reflects documented property operations from The Grandora Hotel Guest Knowledge Base (Version 4.0). Specific legal clauses remain pending formal hotel management approval. For written confirmation, contact the Front Desk at 9692229676.
            </p>
          </div>
        </div>

        <p className="text-xs font-semibold tracking-[0.2em] uppercase text-[#8A6A35]">
          {subtitle}
        </p>
        <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
          {title}
        </h1>
        <div aria-hidden="true" className="w-12 h-[1.5px] bg-[#B08D57] mt-5 mb-8" />

        <div className="space-y-6 text-sm sm:text-base text-[#4A5260] leading-relaxed">
          {children}
        </div>

        <section className="mt-12 pt-8 border-t border-[#C9D1DC] bg-[#F8FAFC] rounded-lg p-6 text-xs text-[#4A5260]">
          <h2 className="font-serif text-base font-semibold text-[#1F3A5F] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#B08D57]" />
            <span>Hotel Contact &amp; Front Desk Confirmation</span>
          </h2>
          <p className="mt-2">
            <strong>The Grandora Hotel</strong> — Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India
          </p>
          <div className="mt-3 flex flex-wrap gap-5">
            <a href="tel:9692229676" className="inline-flex items-center gap-1.5 text-[#1F3A5F] font-medium hover:underline">
              <Phone className="w-3.5 h-3.5 text-[#B08D57]" />
              <span>9692229676 (24 Hours)</span>
            </a>
            <a href="mailto:thegrandorahotel@gmail.com" className="inline-flex items-center gap-1.5 text-[#1F3A5F] font-medium hover:underline">
              <Mail className="w-3.5 h-3.5 text-[#B08D57]" />
              <span>thegrandorahotel@gmail.com</span>
            </a>
          </div>
        </section>
      </main>

      <footer className="bg-[#1B1F27] text-white/75 text-xs py-6 border-t border-[#B08D57]/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} The Grandora Hotel. All rights reserved.</span>
          <div className="flex flex-wrap gap-4">
            <Link to="/privacy-policy" className="hover:text-[#E5C996]">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-[#E5C996]">Terms &amp; Conditions</Link>
            <Link to="/inquiry-policy" className="hover:text-[#E5C996]">Reservation Inquiry Policy</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PrivacyPolicyPage() {
  useDocumentMeta({
    title: 'Privacy Policy (Draft) — The Grandora Hotel',
    description: 'Draft Privacy Policy describing inquiry information handling, verified guest account sessions, and hotel contact procedures at The Grandora Hotel.',
    canonicalPath: '/privacy-policy',
  });

  return (
    <LegalPageShell title="Privacy Policy (Draft)" subtitle="Guest Data & Privacy">
      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">1. Information Collected</h2>
        <p className="mt-2">
          When you submit a reservation or event inquiry on The Grandora Hotel website, we record the contact and stay details you enter (full name, email address, phone number, preferred room category, check-in/check-out dates, guest count, and notes) solely so our 24-hour Front Desk can review availability and follow up in writing.
        </p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">2. Guest Accounts &amp; Digital Assistant</h2>
        <p className="mt-2">
          If you create a Guest Portal account, authentication is managed via Supabase Auth using essential session storage. Conversations with the Grandora Digital Assistant are logged to preserve session context during your visit and evaluate optional feedback ratings submitted by guests.
        </p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">3. Identity &amp; Check-In Requirements</h2>
        <p className="mt-2">
          As stated in Section 7.1 of our Guest Knowledge Base, all guests must present valid government-issued photo identification at check-in; foreign nationals must present a valid passport and visa.
        </p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">4. Data Retention &amp; Inquiries</h2>
        <p className="mt-2">
          Formal retention schedules, data deletion request procedures, and statutory compliance terms remain pending final approval by hotel management. Please direct any privacy questions to{' '}
          <a href="mailto:thegrandorahotel@gmail.com" className="text-[#1D4ED8] hover:underline">
            thegrandorahotel@gmail.com
          </a>{' '}
          or call 9692229676.
        </p>
      </section>
    </LegalPageShell>
  );
}

export function TermsPage() {
  useDocumentMeta({
    title: 'Terms and Conditions (Draft) — The Grandora Hotel',
    description: 'Draft Terms and Conditions covering documented check-in/check-out times, guest rules, and front desk policies at The Grandora Hotel.',
    canonicalPath: '/terms',
  });

  return (
    <LegalPageShell title="Terms & Conditions (Draft)" subtitle="Property Rules & Stay Guidelines">
      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">1. Check-In &amp; Check-Out Schedule</h2>
        <ul className="mt-2 list-disc pl-5 space-y-1.5">
          <li>Standard Check-In: 2:00 PM (14:00) · Standard Check-Out: 11:00 AM (11:00).</li>
          <li>Early check-in and late check-out are subject to room availability and published fractional-night charges confirmed by the Front Desk.</li>
        </ul>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">2. Guest &amp; Visitor Guidelines</h2>
        <ul className="mt-2 list-disc pl-5 space-y-1.5">
          <li>Valid government photo identification is mandatory for all check-ins (passport and visa for foreign guests).</li>
          <li>Visitors are permitted in the lobby and restaurant only after registration and are not permitted in guestrooms after 10:00 PM (room visit exceptions remain pending management confirmation).</li>
          <li>Smoking is permitted strictly in designated areas; a cleaning fee applies for smoking inside rooms (fee amount pending confirmation).</li>
          <li>Pets are not permitted, except service animals.</li>
          <li>Guests are responsible for damage to hotel property; illegal substances and weapons are strictly prohibited.</li>
        </ul>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">3. Management Approval Status</h2>
        <p className="mt-2">
          All published rates exclude GST (applicable GST percentage pending confirmation), and all terms are subject to final written confirmation by hotel management and the General Manager (Ritesh Kumar Panda).
        </p>
      </section>
    </LegalPageShell>
  );
}

export function InquiryPolicyPage() {
  useDocumentMeta({
    title: 'Reservation Inquiry Policy (Draft) — The Grandora Hotel',
    description: 'Important information explaining how The Grandora Hotel reservation inquiries, indicative rates, booking deposits, and cancellations work.',
    canonicalPath: '/inquiry-policy',
  });

  return (
    <LegalPageShell title="Reservation Inquiry Policy (Draft)" subtitle="Rates, Inquiries & Cancellations">
      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">1. Inquiries Are Not Confirmed Bookings</h2>
        <p className="mt-2">
          Submitting an inquiry form on this website logs your request with our 24-hour Front Desk and assigns a tracking reference ID (for example, <code className="font-mono text-[#1F3A5F]">GRD-XXXXXX</code>). Submitting an inquiry does <strong>not</strong> confirm room availability, lock in a rate, or constitute a confirmed room reservation. No online payment is collected on this website; online booking/payment availability remains pending management confirmation.
        </p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">2. Indicative Rates &amp; Written Confirmation</h2>
        <p className="mt-2">
          Published nightly room rates (Deluxe INR 3,000, Premium INR 4,000, Family Room INR 5,000, Executive Suite INR 6,000, Luxury Suite INR 8,000 per room per night) are indicative rates excluding GST. Multi-night totals shown in the Stay Estimator are calculated estimates only, not binding quotations. Final rates and availability must be confirmed directly with the Front Desk.
        </p>
      </section>

      <section>
        <h2 className="font-serif text-xl font-semibold text-[#1F3A5F]">3. Documented Deposit &amp; Cancellation Summary</h2>
        <ul className="mt-2 list-disc pl-5 space-y-1.5">
          <li>Booking Deposit: One night&apos;s rate of the booked room is taken at confirmed booking and adjusted in the final bill. No separate security deposit is required.</li>
          <li>Accepted Payment Methods at Property: Cash, credit/debit card, UPI, or bank transfer.</li>
          <li>Free Cancellation: Up to 48 hours prior to check-in. Cancellations within 48 hours or no-shows incur one night&apos;s room rate.</li>
          <li>Refunds: Eligible refunds are returned to the original payment method within 7 working days.</li>
        </ul>
      </section>
    </LegalPageShell>
  );
}

export function NotFoundPage() {
  useDocumentMeta({
    title: 'Page Not Found (404) — The Grandora Hotel',
    description: 'The requested page could not be found on The Grandora Hotel website.',
  });

  return (
    <div className="min-h-screen bg-white text-[#1B1F27] flex flex-col items-center justify-center px-4 text-center">
      <div className="w-16 h-16 rounded-full bg-[#1F3A5F] border-2 border-[#B08D57] flex items-center justify-center shadow-md mb-6">
        <img
          src="/assets/grandora-crest-clean.png"
          alt="The Grandora Hotel Crest"
          className="w-10 h-10 object-contain"
        />
      </div>
      <p className="text-xs font-semibold tracking-[0.22em] uppercase text-[#8A6A35]">
        Error 404
      </p>
      <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-[#1F3A5F]">
        Page Not Found
      </h1>
      <p className="mt-3 text-sm sm:text-base text-[#4A5260] max-w-md leading-relaxed">
        The page you requested does not exist or may have been moved. Return to The Grandora Hotel homepage to explore rooms, dining, or contact our 24-hour Front Desk.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#1F3A5F] hover:bg-[#2A4B78] text-white text-sm font-medium transition-colors"
        >
          <Home className="w-4 h-4 text-[#E5C996]" />
          <span>Return to Home</span>
        </Link>
        <Link
          to="/#contact"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-[#B08D57] text-[#1F3A5F] hover:bg-[#FFFBF0] text-sm font-medium transition-colors"
        >
          <span>Contact Front Desk</span>
        </Link>
      </div>
    </div>
  );
}
