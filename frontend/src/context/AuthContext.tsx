import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import type { User, Session } from '@supabase/supabase-js';
import {
  supabase,
  isSupabaseConfigured,
  supabaseConfigError,
} from '../lib/supabase.ts';
import {
  isSessionExpired,
  parseAuthUrlParams,
  formatAuthLinkError,
} from '../lib/redirect.ts';
import { clearPendingInquiryClaims } from '../lib/pendingClaim.ts';
import type {
  AuthContextType,
  SignUpCredentials,
  SignInCredentials,
  ResetPasswordParams,
  UpdateProfileParams,
  UpdatePasswordParams,
  AuthActionResult,
} from '../types/auth.ts';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sessionExpired, setSessionExpired] = useState<boolean>(false);
  const [authLinkError, setAuthLinkError] = useState<string | null>(null);
  const [authLinkNotice, setAuthLinkNotice] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      const parsed = parseAuthUrlParams(window.location.search, window.location.hash);
      if (!parsed.error && !parsed.errorCode && parsed.type === 'invite') {
        return 'Your invitation has been verified. Please set a password below to secure your Grandora Hotel account.';
      }
    }
    return null;
  });
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const parsed = parseAuthUrlParams(window.location.search, window.location.hash);
      return !parsed.error && !parsed.errorCode && (parsed.type === 'recovery' || parsed.type === 'invite');
    }
    return false;
  });

  const clearAuthLinkError = useCallback(() => {
    setAuthLinkError(null);
  }, []);

  const clearAuthLinkNotice = useCallback(() => {
    setAuthLinkNotice(null);
  }, []);

  const lastSignedInUserIdRef = useRef<string | null>(null);

  // Prevent stale pending claim tokens from persisting across authenticated account switches
  useEffect(() => {
    const uid = user?.id ?? null;
    if (uid && lastSignedInUserIdRef.current && lastSignedInUserIdRef.current !== uid) {
      clearPendingInquiryClaims();
    }
    if (uid) {
      lastSignedInUserIdRef.current = uid;
    }
  }, [user?.id]);

  // Restore session on page refresh, process auth callback params safely, and listen to auth changes
  useEffect(() => {
    let isMounted = true;

    if (!isSupabaseConfigured) {
      if (isMounted) {
        setUser(null);
        setSession(null);
        setLoading(false);
      }
      return;
    }

    const scrubAuthUrl = () => {
      if (typeof window !== 'undefined' && window.history?.replaceState) {
        const cleanUrl = window.location.pathname || '/';
        window.history.replaceState(null, '', cleanUrl);
      }
    };

    // 1. Initial session restoration, callback/OTP handling, and expired-token refresh
    async function restoreSession() {
      try {
        const urlParams =
          typeof window !== 'undefined'
            ? parseAuthUrlParams(window.location.search, window.location.hash)
            : {
                code: null,
                tokenHash: null,
                type: null,
                hasAccessToken: false,
                message: null,
                error: null,
                errorCode: null,
                errorDescription: null,
              };

        const linkErr = formatAuthLinkError(urlParams);
        if (linkErr) {
          if (isMounted) {
            setAuthLinkError(linkErr);
            setIsRecoveryMode(false);
          }
          scrubAuthUrl();
        } else if (urlParams.tokenHash && urlParams.type) {
          const authAny = supabase.auth as unknown as {
            verifyOtp?: (params: {
              token_hash: string;
              type: 'signup' | 'recovery' | 'email' | 'email_change' | 'invite' | 'magiclink';
            }) => Promise<{ data?: { session?: Session | null }; error?: { message?: string } | null }>;
          };
          if (typeof authAny.verifyOtp === 'function') {
            const { error: otpError } = await authAny.verifyOtp({
              token_hash: urlParams.tokenHash,
              type: urlParams.type as
                | 'signup'
                | 'recovery'
                | 'email'
                | 'email_change'
                | 'invite'
                | 'magiclink',
            });
            if (otpError && isMounted) {
              setAuthLinkError(
                formatAuthLinkError({
                  error: 'otp_invalid',
                  errorCode: otpError.message?.toLowerCase().includes('expired') ? 'otp_expired' : null,
                  errorDescription: otpError.message || null,
                })
              );
              setIsRecoveryMode(false);
            } else if (!otpError && isMounted) {
              if (urlParams.type === 'recovery') {
                setIsRecoveryMode(true);
              } else if (urlParams.type === 'invite') {
                setIsRecoveryMode(true);
                setAuthLinkNotice(
                  'Your invitation has been verified. Please set a password below to secure your Grandora Hotel account.'
                );
              } else if (urlParams.type === 'email_change') {
                setAuthLinkNotice('Your email confirmation step has been processed.');
              }
            }
          }
          scrubAuthUrl();
        } else if (urlParams.message && !urlParams.code && !urlParams.hasAccessToken) {
          if (isMounted) {
            setAuthLinkNotice(urlParams.message.slice(0, 220));
          }
          scrubAuthUrl();
        }

        const { data, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('[Grandora Auth] Error restoring session:', error.message);
        }

        let activeSession = data?.session ?? null;

        if (!activeSession && urlParams.code && !linkErr) {
          const authAny = supabase.auth as unknown as {
            exchangeCodeForSession?: (
              code: string
            ) => Promise<{ data?: { session?: Session | null }; error?: { message?: string } | null }>;
          };
          if (typeof authAny.exchangeCodeForSession === 'function') {
            const { data: exchData, error: exchError } = await authAny.exchangeCodeForSession(urlParams.code);
            if (exchError && isMounted) {
              setAuthLinkError(
                formatAuthLinkError({
                  error: 'code_exchange_failed',
                  errorCode: exchError.message?.toLowerCase().includes('expired') ? 'otp_expired' : null,
                  errorDescription: exchError.message || null,
                })
              );
              setIsRecoveryMode(false);
            } else if (exchData?.session) {
              activeSession = exchData.session;
              if (isMounted && (urlParams.type === 'recovery' || urlParams.type === 'invite')) {
                setIsRecoveryMode(true);
                if (urlParams.type === 'invite') {
                  setAuthLinkNotice(
                    'Your invitation has been verified. Please set a password below to secure your Grandora Hotel account.'
                  );
                }
              }
            }
          }
          scrubAuthUrl();
        } else if (urlParams.hasAccessToken || urlParams.code) {
          if (activeSession && isMounted && (urlParams.type === 'recovery' || urlParams.type === 'invite')) {
            setIsRecoveryMode(true);
            if (urlParams.type === 'invite') {
              setAuthLinkNotice(
                'Your invitation has been verified. Please set a password below to secure your Grandora Hotel account.'
              );
            }
          }
          scrubAuthUrl();
        }

        if (activeSession && isSessionExpired(activeSession)) {
          const { data: refreshData, error: refreshError } = await supabase.auth.refreshSession();
          if (refreshError || !refreshData?.session || isSessionExpired(refreshData.session)) {
            console.warn('[Grandora Auth] Expired session could not be refreshed; clearing session.');
            await supabase.auth.signOut({ scope: 'local' }).catch(() => { });
            activeSession = null;
            if (isMounted) setSessionExpired(true);
          } else {
            activeSession = refreshData.session;
            if (isMounted) setSessionExpired(false);
          }
        } else if (error && !activeSession) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => { });
          if (isMounted) setSessionExpired(true);
        } else if (activeSession && isMounted) {
          setSessionExpired(false);
        }

        if (isMounted) {
          setSession(activeSession);
          setUser(activeSession?.user ?? null);
        }
      } catch {
        console.warn('[Grandora Auth] Unexpected error restoring session.');
        if (isMounted) {
          setSession(null);
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    void restoreSession();

    // 2. Subscribe to auth state changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, currentSession) => {
      if (!isMounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setAuthLinkError(null);
        setIsRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecoveryMode(false);
        setAuthLinkNotice(null);
        if (lastSignedInUserIdRef.current) {
          clearPendingInquiryClaims();
          lastSignedInUserIdRef.current = null;
        }
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSessionExpired(false);
        setAuthLinkError(null);
      }

      if (currentSession && isSessionExpired(currentSession)) {
        setSessionExpired(true);
        setSession(null);
        setUser(null);
        setLoading(false);
        return;
      }

      setSession(currentSession);
      setUser(currentSession?.user ?? null);
      setLoading(false);
    });

    // 3. Clean up subscription on unmount
    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Reusable Sign Up (Public guest only; never permits admin role submission)
  const signUp = useCallback(
    async (
      credentials: SignUpCredentials
    ): Promise<AuthActionResult<{ user: User | null; session: Session | null }>> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      try {
        const { data, error } = await supabase.auth.signUp({
          email: credentials.email.trim(),
          password: credentials.password,
          options: {
            data: {
              full_name: credentials.fullName.trim(),
              phone: credentials.phone?.trim() || '',
            },
            emailRedirectTo:
              credentials.redirectTo ||
              (typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined),
          },
        });

        if (error) {
          return { error };
        }

        return {
          data: {
            user: data.user,
            session: data.session,
          },
          error: null,
        };
      } catch (err) {
        return {
          error: err instanceof Error ? err : new Error('An unexpected sign up error occurred.'),
        };
      }
    },
    []
  );

  // Reusable Sign In
  const signIn = useCallback(
    async (
      credentials: SignInCredentials
    ): Promise<AuthActionResult<{ user: User | null; session: Session | null }>> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: credentials.email.trim(),
          password: credentials.password,
        });

        if (error) {
          return { error };
        }

        return {
          data: {
            user: data.user,
            session: data.session,
          },
          error: null,
        };
      } catch (err) {
        return {
          error: err instanceof Error ? err : new Error('An unexpected sign in error occurred.'),
        };
      }
    },
    []
  );

  // Reusable Sign Out (always clears local React auth state cleanly)
  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    setSessionExpired(false);
    setAuthLinkError(null);
    setIsRecoveryMode(false);
    clearPendingInquiryClaims();

    if (!isSupabaseConfigured) {
      setUser(null);
      setSession(null);
      return { error: null };
    }

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => { });
      }
      setUser(null);
      setSession(null);
      return { error: error ?? null };
    } catch (err) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => { });
      setUser(null);
      setSession(null);
      return {
        error: err instanceof Error ? err : new Error('An unexpected sign out error occurred.'),
      };
    }
  }, []);

  // Mark session as expired and clear client auth state cleanly
  const expireSession = useCallback(async (): Promise<void> => {
    setSessionExpired(true);
    setIsRecoveryMode(false);
    setUser(null);
    setSession(null);
    if (isSupabaseConfigured) {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => { });
    }
  }, []);

  // Periodic expiry check & proactive refresh before JWT expires, cleaned up on unmount
  useEffect(() => {
    if (!isSupabaseConfigured || !session?.expires_at) return;

    let cancelled = false;
    const expiresAtMs = session.expires_at * 1000;
    const remainingMs = expiresAtMs - Date.now();
    const msUntilRefresh =
      remainingMs <= 0
        ? 0
        : remainingMs > 35_000
          ? Math.min(2_147_483_647, remainingMs - 30_000)
          : remainingMs;

    const handleRefreshOrExpire = async () => {
      if (cancelled) return;
      try {
        const { data, error } = await supabase.auth.refreshSession();
        if (cancelled) return;
        if (error || !data?.session || isSessionExpired(data.session)) {
          await expireSession();
          return;
        }
        setSessionExpired(false);
        setSession(data.session);
        setUser(data.session.user ?? null);
      } catch {
        if (!cancelled) {
          await expireSession();
        }
      }
    };

    const timerId = window.setTimeout(() => {
      void handleRefreshOrExpire();
    }, msUntilRefresh);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (isSessionExpired(session)) {
          void handleRefreshOrExpire();
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [session, expireSession]);

  // Resend verification email for unconfirmed guest signups
  const resendVerification = useCallback(async (rawEmail: string): Promise<AuthActionResult> => {
    if (!isSupabaseConfigured) {
      return {
        error: new Error(
          supabaseConfigError || 'Supabase authentication is not configured.'
        ),
      };
    }

    const email = rawEmail.trim();
    if (!email) {
      return { error: new Error('Please enter your email address.') };
    }

    const authAny = supabase.auth as unknown as {
      resend?: (params: {
        type: 'signup';
        email: string;
        options?: { emailRedirectTo?: string };
      }) => Promise<{ error?: { message?: string } | null }>;
    };

    if (typeof authAny.resend !== 'function') {
      return {
        error: new Error('Email resend is unavailable in the current client configuration.'),
      };
    }

    try {
      const { error } = await authAny.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo:
            typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined,
        },
      });
      if (error) {
        return { error: new Error(error.message || 'Unable to resend verification email.') };
      }
      return { error: null };
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err
            : new Error('Unable to resend verification email right now.'),
      };
    }
  }, []);

  // Reusable Password Recovery Email Request
  const resetPassword = useCallback(
    async (params: ResetPasswordParams | string): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      const email = typeof params === 'string' ? params.trim() : params.email.trim();
      const redirectTo =
        typeof params === 'object' && params.redirectTo
          ? params.redirectTo
          : typeof window !== 'undefined'
            ? `${window.location.origin}/reset-password`
            : undefined;

      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo,
        });

        if (error) {
          return { error };
        }

        return { error: null };
      } catch (err) {
        return {
          error:
            err instanceof Error
              ? err
              : new Error('An unexpected error occurred during password recovery.'),
        };
      }
    },
    []
  );

  // Reusable Password Update (supports both recovery mode and authenticated current-password verification)
  const updatePassword = useCallback(
    async (params: UpdatePasswordParams | string): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      const newPassword = typeof params === 'string' ? params : params.newPassword;
      const currentPassword = typeof params === 'string' ? undefined : params.currentPassword;
      const expectsCurrentPassword = !isRecoveryMode && typeof params !== 'string' && currentPassword !== undefined;

      if (expectsCurrentPassword && (!currentPassword || !currentPassword.trim())) {
        return {
          error: new Error('Please enter your current password.'),
        };
      }

      if (!session && !user) {
        return {
          error: new Error(
            isRecoveryMode
              ? 'Your recovery session has expired or is no longer valid. Please request a new reset link.'
              : 'Your authentication session has expired. Please sign in again.'
          ),
        };
      }

      try {
        const attributes: { password: string; current_password?: string } = {
          password: newPassword,
        };
        if (!isRecoveryMode && currentPassword !== undefined) {
          attributes.current_password = currentPassword;
        }

        const { error } = await supabase.auth.updateUser(attributes);

        if (error) {
          return { error };
        }

        setIsRecoveryMode(false);
        setAuthLinkError(null);
        setAuthLinkNotice(null);
        // Clean any remaining auth search or hash fragments cleanly
        if (typeof window !== 'undefined' && window.history?.replaceState) {
          const searchLower = window.location.search.toLowerCase();
          const hashLower = window.location.hash.toLowerCase();
          if (
            hashLower.includes('type=recovery') ||
            hashLower.includes('type=invite') ||
            hashLower.includes('access_token=') ||
            searchLower.includes('code=') ||
            searchLower.includes('token_hash=') ||
            searchLower.includes('type=recovery')
          ) {
            window.history.replaceState(null, '', window.location.pathname || '/');
          }
        }

        return { error: null };
      } catch (err) {
        return {
          error:
            err instanceof Error
              ? err
              : new Error('An unexpected error occurred while updating your password.'),
        };
      }
    },
    [isRecoveryMode, session, user]
  );

  // Refresh active Supabase session so newly promoted/demoted app_metadata claims take effect
  const refreshSession = useCallback(async (): Promise<
    AuthActionResult<{ user: User | null; session: Session | null }>
  > => {
    if (!isSupabaseConfigured) {
      return {
        error: new Error(
          supabaseConfigError || 'Supabase authentication is not configured.'
        ),
      };
    }

    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) {
        return { error };
      }
      setSessionExpired(false);
      setSession(data.session ?? null);
      setUser(data.session?.user ?? data.user ?? null);
      return {
        data: {
          user: data.session?.user ?? data.user ?? null,
          session: data.session ?? null,
        },
        error: null,
      };
    } catch (err) {
      return {
        error:
          err instanceof Error
            ? err
            : new Error('An unexpected error occurred while refreshing your session.'),
      };
    }
  }, []);

  // Reusable Secure Email Change (Supabase double-confirm / verification workflow)
  const updateEmail = useCallback(
    async (
      newEmail: string
    ): Promise<AuthActionResult<{ user: User | null }>> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      const trimmedEmail = newEmail.trim().toLowerCase();
      if (!trimmedEmail) {
        return { error: new Error('Please enter a valid new email address.') };
      }

      try {
        const emailRedirectTo =
          typeof window !== 'undefined' ? `${window.location.origin}/auth/confirm` : undefined;
        const { data, error } = await supabase.auth.updateUser(
          { email: trimmedEmail },
          emailRedirectTo ? { emailRedirectTo } : undefined
        );

        if (error) {
          return { error };
        }

        if (data?.user) {
          setUser(data.user);
        }
        return {
          data: { user: data?.user ?? null },
          error: null,
        };
      } catch (err) {
        return {
          error:
            err instanceof Error
              ? err
              : new Error('An unexpected error occurred while requesting an email change.'),
        };
      }
    },
    []
  );

  // Reusable Profile Update (Permitted guest fields only: fullName, phone)
  const updateProfile = useCallback(
    async (
      params: UpdateProfileParams
    ): Promise<AuthActionResult<{ user: User | null }>> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      try {
        const metadataUpdates: Record<string, string> = {};
        if (params.fullName !== undefined) {
          metadataUpdates.full_name = params.fullName.trim();
        }
        if (params.phone !== undefined) {
          metadataUpdates.phone = params.phone.trim();
        }

        const { data, error } = await supabase.auth.updateUser({
          data: metadataUpdates,
        });

        if (error) {
          return { error };
        }

        setUser(data.user);
        return {
          data: { user: data.user },
          error: null,
        };
      } catch (err) {
        return {
          error:
            err instanceof Error
              ? err
              : new Error('An unexpected error occurred while updating profile.'),
        };
      }
    },
    []
  );

  // Authoritative role resolution: strictly inspect app_metadata, never user_metadata
  const rawRole = (user?.app_metadata as Record<string, unknown> | undefined)?.role;
  const role: 'guest' | 'admin' = rawRole === 'admin' ? 'admin' : 'guest';
  const isAdmin: boolean = role === 'admin';

  const value: AuthContextType = {
    user,
    session,
    role,
    isAdmin,
    loading,
    isConfigured: isSupabaseConfigured,
    configError: supabaseConfigError,
    isRecoveryMode,
    setIsRecoveryMode,
    authLinkError,
    clearAuthLinkError,
    authLinkNotice,
    clearAuthLinkNotice,
    sessionExpired,
    expireSession,
    refreshSession,
    signUp,
    signIn,
    signOut,
    resendVerification,
    resetPassword,
    updatePassword,
    updateEmail,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an <AuthProvider>.');
  }
  return context;
}
