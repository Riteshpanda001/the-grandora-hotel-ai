import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react';
import type { User, Session } from '@supabase/supabase-js';
import {
  supabase,
  isSupabaseConfigured,
  supabaseConfigError,
} from '../lib/supabase.ts';
import type {
  AuthContextType,
  SignUpCredentials,
  SignInCredentials,
  ResetPasswordParams,
  UpdateProfileParams,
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
  const [isRecoveryMode, setIsRecoveryMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return (
        window.location.hash.includes('type=recovery') ||
        window.location.search.includes('type=recovery')
      );
    }
    return false;
  });

  // Restore session on page refresh and listen to auth changes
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

    // 1. Initial session restoration
    async function restoreSession() {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) {
          console.warn('[Grandora Auth] Error restoring session:', error.message);
        }
        if (isMounted) {
          setSession(data?.session ?? null);
          setUser(data?.session?.user ?? null);
        }
      } catch (err) {
        console.warn('[Grandora Auth] Unexpected error restoring session:', err);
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
        setIsRecoveryMode(true);
      } else if (event === 'SIGNED_OUT') {
        setIsRecoveryMode(false);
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
            emailRedirectTo: credentials.redirectTo || (typeof window !== 'undefined' ? window.location.origin : undefined),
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

  // Reusable Sign Out
  const signOut = useCallback(async (): Promise<AuthActionResult> => {
    if (!isSupabaseConfigured) {
      setUser(null);
      setSession(null);
      return { error: null };
    }

    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        return { error };
      }
      setUser(null);
      setSession(null);
      setIsRecoveryMode(false);
      return { error: null };
    } catch (err) {
      return {
        error: err instanceof Error ? err : new Error('An unexpected sign out error occurred.'),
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
      const redirectTo = typeof params === 'object' && params.redirectTo
        ? params.redirectTo
        : (typeof window !== 'undefined' ? `${window.location.origin}/#type=recovery` : undefined);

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

  // Reusable Password Update (for recovery completion)
  const updatePassword = useCallback(
    async (newPassword: string): Promise<AuthActionResult> => {
      if (!isSupabaseConfigured) {
        return {
          error: new Error(
            supabaseConfigError || 'Supabase authentication is not configured.'
          ),
        };
      }

      try {
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
        });

        if (error) {
          return { error };
        }

        setIsRecoveryMode(false);
        // Clean URL hash if present
        if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
          window.history.replaceState(null, '', window.location.pathname);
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
    signUp,
    signIn,
    signOut,
    resetPassword,
    updatePassword,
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
