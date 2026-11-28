import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.tsx';
import {
  User as UserIcon,
  Mail,
  Phone,
  ShieldCheck,
  ShieldAlert,
  LogOut,
  Calendar,
  Bed,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Lock,
  ArrowLeft,
  KeyRound,
  RefreshCw,
} from 'lucide-react';

interface MyInquiry {
  referenceId: string;
  receivedAt: string;
  fullName: string;
  email: string;
  phone?: string;
  checkInDate?: string;
  checkOutDate?: string;
  guests: number;
  roomId: string;
  inquiryType: string;
  message?: string;
  status: string;
}

export function GuestDashboard() {
  const { user, session, signOut, updateProfile, updatePassword } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const adminDenied = searchParams.get('error') === 'admin_access_required';

  // Profile Form state
  const [fullName, setFullName] = useState(user?.user_metadata?.full_name || '');
  const [phone, setPhone] = useState(user?.user_metadata?.phone || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Password Update state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  // Inquiries state
  const [inquiries, setInquiries] = useState<MyInquiry[]>([]);
  const [inquiriesLoading, setInquiriesLoading] = useState(true);
  const [inquiriesError, setInquiriesError] = useState<string | null>(null);

  // Fetch Guest's inquiries
  const fetchMyInquiries = useCallback(async () => {
    if (!session?.access_token) return;
    setInquiriesLoading(true);
    setInquiriesError(null);

    try {
      const res = await fetch('/api/inquiries/my', {
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
          'Accept': 'application/json',
        },
      });

      if (!res.ok) {
        throw new Error(`Failed to load your inquiries: HTTP ${res.status}`);
      }

      const data: MyInquiry[] = await res.json();
      setInquiries(data);
    } catch (err) {
      setInquiriesError(err instanceof Error ? err.message : 'Failed to fetch your inquiries.');
    } finally {
      setInquiriesLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void fetchMyInquiries();
  }, [fetchMyInquiries]);

  // Handle Profile Update (Permitted fields: fullName, phone)
  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMessage(null);
    setProfileSaving(true);

    const { error } = await updateProfile({
      fullName: fullName.trim(),
      phone: phone.trim(),
    });

    setProfileSaving(false);
    if (error) {
      setProfileMessage({ text: error.message || 'Failed to update profile.', isError: true });
    } else {
      setProfileMessage({ text: 'Profile updated successfully!' });
    }
  };

  // Handle Password Update
  const handlePasswordSave = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);

    if (newPassword.length < 6) {
      setPasswordMessage({ text: 'Password must be at least 6 characters.', isError: true });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ text: 'Passwords do not match.', isError: true });
      return;
    }

    setPasswordSaving(true);
    const { error } = await updatePassword(newPassword);
    setPasswordSaving(false);

    if (error) {
      setPasswordMessage({ text: error.message || 'Failed to update password.', isError: true });
    } else {
      setPasswordMessage({ text: 'Your password was updated successfully.' });
      setNewPassword('');
      setConfirmPassword('');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F5F0] text-[#1B1F27]">
      {/* Navbar */}
      <header className="bg-[#1F3A5F] border-b border-[#B08D57]/40 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-[#B08D57] flex items-center justify-center font-serif font-bold text-white text-sm">
              G
            </div>
            <span className="font-serif font-semibold text-white tracking-wide text-lg">
              The Grandora Hotel
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="text-xs font-medium text-gray-300 hover:text-white transition-colors"
            >
              Back to Hotel
            </Link>
            <button
              type="button"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-white/20 hover:bg-white/10 text-xs font-semibold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#E5C996]" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {adminDenied && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs sm:text-sm flex items-start gap-3 shadow-xs">
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-800">Administrative Portal Restricted</p>
              <p className="text-xs text-amber-700 mt-0.5 leading-relaxed">
                You have been redirected to your Guest Dashboard. The requested page is restricted to authorized
                Grandora Hotel management personnel. Your account ({user?.email}) has verified Guest status.
              </p>
            </div>
          </div>
        )}

        {/* Welcome Section */}
        <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#C9D1DC] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#1F3A5F] border-2 border-[#B08D57] flex items-center justify-center text-white text-xl font-serif font-bold shrink-0">
              {user?.user_metadata?.full_name?.charAt(0).toUpperCase() ||
                user?.email?.charAt(0).toUpperCase() ||
                'G'}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-2xl font-bold text-[#1F3A5F]">
                  Welcome, {user?.user_metadata?.full_name || 'Valued Guest'}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                  <ShieldCheck className="w-3 h-3" />
                  Verified Guest
                </span>
              </div>
              <p className="text-xs text-[#4A5260] mt-1">
                Guest ID: <span className="font-mono text-gray-700">{user?.id.slice(0, 12)}...</span> · Member since{' '}
                {user?.created_at
                  ? new Date(user.created_at).toLocaleDateString([], { month: 'short', year: 'numeric' })
                  : 'Recent'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/#contact"
              className="px-4 py-2 rounded-lg bg-[#B08D57] hover:bg-[#9C7A47] text-white text-xs font-semibold transition-colors shadow-xs"
            >
              New Room Inquiry
            </Link>
          </div>
        </div>

        {/* Two Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Profile & Security */}
          <div className="space-y-6">
            {/* Profile Information */}
            <div className="bg-white rounded-2xl p-6 border border-[#C9D1DC] shadow-xs">
              <h2 className="font-serif text-lg font-bold text-[#1F3A5F] mb-4 flex items-center gap-2">
                <UserIcon className="w-4 h-4 text-[#B08D57]" />
                <span>Guest Profile</span>
              </h2>

              {profileMessage && (
                <div
                  className={`p-3 rounded-lg text-xs mb-4 flex items-center gap-2 ${
                    profileMessage.isError
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {profileMessage.isError ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{profileMessage.text}</span>
                </div>
              )}

              <form onSubmit={handleProfileSave} className="space-y-4 text-xs">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 9692229676"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-gray-700 font-semibold">Email Address</label>
                    <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> Read-Only
                    </span>
                  </div>
                  <input
                    type="email"
                    value={user?.email || ''}
                    disabled
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-gray-500 text-xs cursor-not-allowed"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-gray-700 font-semibold">Account Role</label>
                    <span className="text-[10px] text-gray-400 flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> Authoritative
                    </span>
                  </div>
                  <input
                    type="text"
                    value="Guest (Standard Public Stay Account)"
                    disabled
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-gray-100 text-gray-500 text-xs cursor-not-allowed font-medium"
                  />
                </div>

                <button
                  type="submit"
                  disabled={profileSaving}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#1F3A5F] hover:bg-[#152841] text-white font-semibold transition-colors disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  {profileSaving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    <span>Update Profile</span>
                  )}
                </button>
              </form>
            </div>

            {/* Change Password */}
            <div className="bg-white rounded-2xl p-6 border border-[#C9D1DC] shadow-xs">
              <h2 className="font-serif text-lg font-bold text-[#1F3A5F] mb-4 flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#B08D57]" />
                <span>Change Password</span>
              </h2>

              {passwordMessage && (
                <div
                  className={`p-3 rounded-lg text-xs mb-4 flex items-center gap-2 ${
                    passwordMessage.isError
                      ? 'bg-red-50 text-red-700 border border-red-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {passwordMessage.isError ? (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>{passwordMessage.text}</span>
                </div>
              )}

              <form onSubmit={handlePasswordSave} className="space-y-4 text-xs">
                <div>
                  <label className="block text-gray-700 font-semibold mb-1">New Password</label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    placeholder="Minimum 6 characters"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <div>
                  <label className="block text-gray-700 font-semibold mb-1">Confirm New Password</label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    placeholder="Repeat password"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-[#B08D57]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="w-full py-2 px-4 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-800 font-medium transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {passwordSaving ? 'Updating...' : 'Set New Password'}
                </button>
              </form>
            </div>
          </div>

          {/* Right Column: My Inquiries */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#C9D1DC] shadow-xs">
              <div className="flex items-center justify-between pb-4 border-b border-gray-200 mb-6">
                <div>
                  <h2 className="font-serif text-xl font-bold text-[#1F3A5F]">
                    My Room Inquiries
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Reservation requests submitted under your verified email.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void fetchMyInquiries()}
                  disabled={inquiriesLoading}
                  className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-600 transition-colors cursor-pointer"
                  title="Refresh inquiries"
                >
                  <RefreshCw className={`w-4 h-4 text-[#B08D57] ${inquiriesLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {inquiriesLoading ? (
                <div className="py-16 text-center">
                  <Loader2 className="w-8 h-8 text-[#B08D57] animate-spin mx-auto mb-2" />
                  <p className="text-xs text-gray-500">Retrieving your inquiries from hotel records...</p>
                </div>
              ) : inquiriesError ? (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{inquiriesError}</span>
                </div>
              ) : inquiries.length === 0 ? (
                <div className="py-16 text-center text-gray-500">
                  <Clock className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                  <p className="font-serif text-lg font-medium text-gray-700">No Inquiries Found</p>
                  <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                    You have not submitted any room or event inquiries under this email yet.
                  </p>
                  <Link
                    to="/#rooms"
                    className="inline-block mt-4 px-4 py-2 rounded-lg bg-[#B08D57] text-white text-xs font-semibold hover:bg-[#9C7A47] transition-colors"
                  >
                    Explore Rooms & Submit Inquiry
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {inquiries.map((inq) => (
                    <div
                      key={inq.referenceId}
                      className="p-5 rounded-xl border border-gray-200 bg-gray-50/50 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#1F3A5F]">
                            {inq.referenceId}
                          </span>
                          <span className="text-gray-300">·</span>
                          <span className="text-xs font-semibold text-gray-700 capitalize">
                            {inq.roomId?.replace(/-/g, ' ')}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800 border border-amber-300 self-start sm:self-auto">
                          <Clock className="w-3 h-3 text-amber-600" />
                          {inq.status}
                        </span>
                      </div>

                      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-gray-600">
                        {inq.checkInDate && (
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-gray-400" />
                            <span>
                              {inq.checkInDate} &rarr; {inq.checkOutDate || 'TBD'}
                            </span>
                          </div>
                        )}
                        <div>
                          <span>Guests: <strong>{inq.guests}</strong> ({inq.inquiryType})</span>
                        </div>
                      </div>

                      {inq.message && (
                        <div className="mt-3 p-3 rounded-lg bg-white border border-gray-200 text-xs text-gray-700">
                          <span className="font-semibold text-gray-500 text-[10px] uppercase block mb-0.5">
                            Your Notes:
                          </span>
                          <p className="italic">"{inq.message}"</p>
                        </div>
                      )}

                      <div className="mt-3 text-[11px] text-gray-400 flex items-center justify-between">
                        <span>
                          Received: {new Date(inq.receivedAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                        <span className="text-gray-500">
                          Front Desk Phone: <strong>9692229676</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
