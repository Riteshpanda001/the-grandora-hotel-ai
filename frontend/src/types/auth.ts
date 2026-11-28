import type { User, Session, AuthError } from '@supabase/supabase-js';

export type AuthView =
  | 'signin'
  | 'signup'
  | 'forgot-password'
  | 'verification-pending'
  | 'update-password'
  | 'portal';

export interface SignUpCredentials {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  redirectTo?: string;
}

export interface SignInCredentials {
  email: string;
  password: string;
}

export interface ResetPasswordParams {
  email: string;
  redirectTo?: string;
}

export interface UpdateProfileParams {
  fullName?: string;
  phone?: string;
}

export interface AuthActionResult<T = void> {
  data?: T;
  error: AuthError | Error | null;
}

export interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: 'guest' | 'admin';
  isAdmin: boolean;
  loading: boolean;
  isConfigured: boolean;
  configError: string | null;
  isRecoveryMode: boolean;
  setIsRecoveryMode: (mode: boolean) => void;
  signUp: (credentials: SignUpCredentials) => Promise<AuthActionResult<{ user: User | null; session: Session | null }>>;
  signIn: (credentials: SignInCredentials) => Promise<AuthActionResult<{ user: User | null; session: Session | null }>>;
  signOut: () => Promise<AuthActionResult>;
  resetPassword: (params: ResetPasswordParams | string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  updateProfile: (params: UpdateProfileParams) => Promise<AuthActionResult<{ user: User | null }>>;
}
