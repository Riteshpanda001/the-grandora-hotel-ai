import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { Session, User } from '@supabase/supabase-js';

type AuthStateCallback = (event: string, session: Session | null) => void;

const { mockAuthCallbacks, mockSupabaseAuth } = vi.hoisted(() => {
  const callbacks = new Set<AuthStateCallback>();
  return {
    mockAuthCallbacks: callbacks,
    mockSupabaseAuth: {
      getSession: vi.fn(),
      refreshSession: vi.fn(),
      onAuthStateChange: vi.fn((cb: AuthStateCallback) => {
        callbacks.add(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                callbacks.delete(cb);
              },
            },
          },
        };
      }),
      signInWithPassword: vi.fn(),
      signUp: vi.fn(),
      signOut: vi.fn(),
      resend: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
      verifyOtp: vi.fn(),
      exchangeCodeForSession: vi.fn(),
    },
  };
});

vi.mock('../lib/supabase.ts', () => ({
  isSupabaseConfigured: true,
  supabaseConfigError: null,
  supabaseConfig: {
    isConfigured: true,
    error: null,
    supabaseUrl: 'https://test-project.supabase.co',
  },
  supabase: {
    auth: mockSupabaseAuth,
  },
}));

import { AuthProvider } from '../context/AuthContext.tsx';
import App from '../App.tsx';
import { GuestAuthModal } from '../components/auth/GuestAuthModal.tsx';
import { parseAuthUrlParams, formatAuthLinkError, validateGuestPassword } from '../lib/redirect.ts';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-step5a-1',
    app_metadata: { role: 'guest' },
    user_metadata: { full_name: 'Meera Nair', phone: '9876543210' },
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
    email: 'meera@example.com',
    ...overrides,
  } as User;
}

function makeSession(expiresOffsetSeconds = 3600, userOverrides: Partial<User> = {}): Session {
  const user = makeUser(userOverrides);
  return {
    access_token: 'secret-jwt-access-token-value',
    refresh_token: 'secret-refresh-token-value',
    token_type: 'bearer',
    expires_in: expiresOffsetSeconds,
    expires_at: Math.floor(Date.now() / 1000) + expiresOffsetSeconds,
    user,
  } as Session;
}

function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid="current-location">
      {`${location.pathname}${location.search}${location.hash}`}
    </div>
  );
}

function renderAppAt(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthProvider>
        <App />
        <LocationDisplay />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe('Step 5A URL parsing and Supabase password validation helpers', () => {
  it('validates passwords consistently with Supabase bounds and whitespace rules', () => {
    expect(validateGuestPassword('')).toMatch(/cannot be only spaces/i);
    expect(validateGuestPassword('      ')).toMatch(/cannot be only spaces/i);
    expect(validateGuestPassword('1234567')).toMatch(/at least 8 characters/i);
    expect(validateGuestPassword('a'.repeat(73))).toMatch(/72 characters or fewer/i);
    expect(validateGuestPassword('SecretPass123')).toMatch(/symbol/i);
    expect(validateGuestPassword('SecretPass123!')).toBeNull();
  });

  it('parses callback errors and detects expired or invalid recovery links', () => {
    const expired = parseAuthUrlParams('', '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    expect(expired.errorCode).toBe('otp_expired');
    expect(formatAuthLinkError(expired)).toMatch(/expired/i);

    const invalid = parseAuthUrlParams('?error=server_error&error_description=Bad+token', '');
    expect(formatAuthLinkError(invalid)).toMatch(/invalid or has already been used/i);
  });
});

describe('Step 5A GuestAuthModal security, lifecycle, and callback flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthCallbacks.clear();
    window.history.replaceState(null, '', '/');
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSupabaseAuth.signOut.mockResolvedValue({ error: null });
    mockSupabaseAuth.updateUser.mockReset();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/inquiries/my')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/inquiries/stats')) {
        return new Response(
          JSON.stringify({ total: 0, pending: 0, confirmed: 0, contacted: 0, archived: 0 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/api/inquiries')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('clears password fields on view switches and modal close, and toggles visibility safely', () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={onClose} initialView="signin" />
        </AuthProvider>
      </MemoryRouter>
    );

    const pwdInput = screen.getByLabelText(/^Password \*/i) as HTMLInputElement;
    expect(pwdInput.type).toBe('password');

    fireEvent.change(pwdInput, { target: { value: 'TopSecret99' } });
    expect(pwdInput.value).toBe('TopSecret99');

    // Password visibility toggle works
    const toggleBtn = screen.getByRole('button', { name: /Show password/i });
    fireEvent.click(toggleBtn);
    expect(pwdInput.type).toBe('text');

    // Switching to signup clears password and hides visibility
    fireEvent.click(screen.getByRole('button', { name: /Create an account/i }));
    const signupPwd = screen.getByLabelText(/^Password \(min\. 8 characters\) \*/i) as HTMLInputElement;
    expect(signupPwd.value).toBe('');
    expect(signupPwd.type).toBe('password');

    // Closing modal clears typed passwords when re-opened
    fireEvent.change(signupPwd, { target: { value: 'AnotherSecret1!' } });
    rerender(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={false} onClose={onClose} initialView="signup" />
        </AuthProvider>
      </MemoryRouter>
    );
    rerender(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={onClose} initialView="signup" />
        </AuthProvider>
      </MemoryRouter>
    );
    expect((screen.getByLabelText(/^Password \(min\. 8 characters\) \*/i) as HTMLInputElement).value).toBe('');
  });

  it('prevents duplicate login submissions while a request is in flight and never logs credentials', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let resolveSignIn!: (v: unknown) => void;
    mockSupabaseAuth.signInWithPassword.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSignIn = resolve; })
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={vi.fn()} initialView="signin" />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'meera@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password \*/i), { target: { value: 'MyVerySecretPassword!' } });

    const submitBtn = screen.getByRole('button', { name: /Sign In to Guest Account/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    expect(mockSupabaseAuth.signInWithPassword).toHaveBeenCalledTimes(1);

    const activeSession = makeSession(3600);
    await act(async () => {
      resolveSignIn({ data: { user: activeSession.user, session: activeSession }, error: null });
    });

    const combinedLogs = [
      ...logSpy.mock.calls.flat(),
      ...warnSpy.mock.calls.flat(),
      ...errorSpy.mock.calls.flat(),
    ].join(' ');
    expect(combinedLogs).not.toContain('MyVerySecretPassword!');
    expect(combinedLogs).not.toContain('secret-jwt-access-token-value');
  });

  it('supports resending email verification on verification-pending view', async () => {
    mockSupabaseAuth.signUp.mockResolvedValueOnce({
      data: { user: makeUser(), session: null },
      error: null,
    });
    mockSupabaseAuth.resend.mockResolvedValueOnce({ error: null });

    renderAppAt(['/register']);
    expect(await screen.findByText(/Guest Registration/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Meera Nair' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'meera@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password \(min\. 8 characters\)/i), {
      target: { value: 'SecretPass123!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'SecretPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Guest Account/i }));

    expect(await screen.findByText(/Verify Your Email Address/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Resend Verification Email/i }));
    await waitFor(() => {
      expect(mockSupabaseAuth.resend).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/fresh verification link has been sent/i)).toBeInTheDocument();
  });

  it('requires current password in authenticated Change Password (Portal & GuestDashboard) and verifies validation, visibility, clearing, and error states', async () => {
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });
    mockSupabaseAuth.updateUser.mockResolvedValue({ data: { user: activeSession.user }, error: null });

    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={vi.fn()} initialView="portal" />
        </AuthProvider>
      </MemoryRouter>
    );

    const changePwdBtn = await screen.findByRole('button', { name: /Change Password/i });
    fireEvent.click(changePwdBtn);

    expect(await screen.findByRole('heading', { name: /Change Password/i })).toBeInTheDocument();

    const currPwdInput = screen.getByLabelText(/^Current Password \*/i) as HTMLInputElement;
    const newPwdInput = screen.getByLabelText(/^New Password \(min\. 8 characters\)/i) as HTMLInputElement;
    const confirmPwdInput = screen.getByLabelText(/Confirm New Password \*/i) as HTMLInputElement;

    // Independent visibility toggles start hidden
    expect(currPwdInput.type).toBe('password');
    expect(newPwdInput.type).toBe('password');
    expect(confirmPwdInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Show current password/i }));
    expect(currPwdInput.type).toBe('text');
    expect(newPwdInput.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Hide current password/i }));
    expect(currPwdInput.type).toBe('password');

    // 1. Missing current password blocked client-side
    fireEvent.change(newPwdInput, { target: { value: 'UpdatedPass123!' } });
    fireEvent.change(confirmPwdInput, { target: { value: 'UpdatedPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));
    expect(await screen.findByText(/Please enter your current password/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // 2. Weak password blocked
    fireEvent.change(currPwdInput, { target: { value: 'OldPass123!' } });
    fireEvent.change(newPwdInput, { target: { value: 'weak' } });
    fireEvent.change(confirmPwdInput, { target: { value: 'weak' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));
    expect(await screen.findByText(/at least 8 characters long/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // 3. Same current and new password rejected
    fireEvent.change(newPwdInput, { target: { value: 'OldPass123!' } });
    fireEvent.change(confirmPwdInput, { target: { value: 'OldPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));
    expect(await screen.findByText(/New password must be different from your current password/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // 4. Mismatch rejected
    fireEvent.change(newPwdInput, { target: { value: 'UpdatedPass123!' } });
    fireEvent.change(confirmPwdInput, { target: { value: 'DifferentPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));
    expect(await screen.findByText(/Passwords do not match/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).not.toHaveBeenCalled();

    // 5. Incorrect current password error from Supabase handled cleanly
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'Current password is incorrect' },
    });
    fireEvent.change(confirmPwdInput, { target: { value: 'UpdatedPass123!' } });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));
    expect(await screen.findByText(/Your current password is incorrect/i)).toBeInTheDocument();

    // 6. Correct current password succeeds, passes current_password, and clears all fields
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: activeSession.user }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /^Show password$/i }));
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));

    expect(await screen.findByText(/password has been updated successfully/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).toHaveBeenLastCalledWith({
      current_password: 'OldPass123!',
      password: 'UpdatedPass123!',
    });
    expect(currPwdInput.value).toBe('');
    expect(newPwdInput.value).toBe('');
    expect(confirmPwdInput.value).toBe('');
    expect(newPwdInput.type).toBe('password');
    unmount();

    // 7. Verify GuestDashboard Change Password requires current password, toggles visibility, and clears after update
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: activeSession.user }, error: null });
    renderAppAt(['/dashboard']);
    expect(await screen.findByText(/Welcome, Meera Nair/i)).toBeInTheDocument();
    const dashCurrPwd = screen.getByLabelText(/^Current Password$/i) as HTMLInputElement;
    const dashNewPwd = screen.getByLabelText(/^New Password$/i) as HTMLInputElement;
    const dashConfirmPwd = screen.getByLabelText(/^Confirm New Password$/i) as HTMLInputElement;

    expect(dashCurrPwd.type).toBe('password');
    expect(dashNewPwd.type).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: /Show current password/i }));
    expect(dashCurrPwd.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: /Show new password/i }));
    expect(dashNewPwd.type).toBe('text');

    fireEvent.change(dashCurrPwd, { target: { value: 'OldPass123!' } });
    fireEvent.change(dashNewPwd, { target: { value: 'DashUpdated99!' } });
    fireEvent.change(dashConfirmPwd, { target: { value: 'DashUpdated99!' } });
    fireEvent.click(screen.getByRole('button', { name: /Set New Password/i }));

    expect(await screen.findByText(/Your password was updated successfully/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).toHaveBeenLastCalledWith({
      current_password: 'OldPass123!',
      password: 'DashUpdated99!',
    });
    expect(dashCurrPwd.value).toBe('');
    expect(dashNewPwd.value).toBe('');
    expect(dashConfirmPwd.value).toBe('');
    expect(dashCurrPwd.type).toBe('password');
    expect(dashNewPwd.type).toBe('password');
  });

  it('handles /auth/callback PKCE exchange and redirects admin users to /admin cleanly', async () => {
    window.history.replaceState(null, '', '/auth/callback?code=pkce-auth-code');
    const adminSession = makeSession(3600, { app_metadata: { role: 'admin' } });
    mockSupabaseAuth.exchangeCodeForSession.mockResolvedValueOnce({
      data: { session: adminSession, user: adminSession.user },
      error: null,
    });

    renderAppAt(['/auth/callback?code=pkce-auth-code']);

    await waitFor(() => {
      expect(mockSupabaseAuth.exchangeCodeForSession).toHaveBeenCalledWith('pkce-auth-code');
      expect(screen.getByTestId('current-location').textContent).toBe('/admin');
    });
    expect(window.location.search).toBe('');
  });

  it('handles /auth/confirm recovery OTP verification and expired recovery link URLs safely', async () => {
    window.history.replaceState(null, '', '/reset-password#error=access_denied&error_code=otp_expired');
    renderAppAt(['/reset-password']);

    expect(await screen.findByText(/email verification or password recovery link has expired/i)).toBeInTheDocument();
    expect(window.location.hash).toBe('');

    // Now test valid OTP recovery verification on /auth/confirm
    window.history.replaceState(null, '', '/auth/confirm?token_hash=valid-otp-hash&type=recovery');
    const recoverySession = makeSession(3600);
    mockSupabaseAuth.verifyOtp.mockResolvedValueOnce({
      data: { session: recoverySession, user: recoverySession.user },
      error: null,
    });
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: recoverySession }, error: null });

    renderAppAt(['/auth/confirm']);
    await waitFor(() => {
      expect(mockSupabaseAuth.verifyOtp).toHaveBeenCalledWith({
        token_hash: 'valid-otp-hash',
        type: 'recovery',
      });
    });
    expect(await screen.findByRole('heading', { name: /Set New Password/i })).toBeInTheDocument();
  });

  it('redirects admins signing in on /login without redirect param to /admin while isolating guests', async () => {
    const adminSession = makeSession(3600, { app_metadata: { role: 'admin' } });
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: adminSession }, error: null });

    renderAppAt(['/login']);
    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe('/admin');
    });
  });

  it('refreshes expiring sessions proactively and expires cleanly when refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const shortSession = makeSession(2); // expires in 2 seconds
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: shortSession }, error: null });
    mockSupabaseAuth.refreshSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error('Refresh token revoked'),
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AuthProvider>
          <App />
          <LocationDisplay />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Welcome, Meera Nair/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2500);
    });

    vi.useRealTimers();
    await waitFor(() => {
      expect(mockSupabaseAuth.refreshSession).toHaveBeenCalled();
      expect(screen.getByTestId('current-location').textContent).toContain('reason=session_expired');
    });
    unmount();
  });

  it('enforces 8-character password complexity (upper, lower, digit, symbol) and avoids email enumeration on duplicate signup', async () => {
    renderAppAt(['/register']);
    expect(await screen.findByText(/Guest Registration/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Meera Nair' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'meera@example.com' } });

    const submitWeak = async (pwd: string, expectedMsg: RegExp) => {
      fireEvent.change(screen.getByLabelText(/^Password \(min\. 8 characters\)/i), {
        target: { value: pwd },
      });
      fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
        target: { value: pwd },
      });
      fireEvent.click(screen.getByRole('button', { name: /Create Guest Account/i }));
      expect(await screen.findByText(expectedMsg)).toBeInTheDocument();
    };

    await submitWeak('Ab1!abc', /at least 8 characters/i);
    await submitWeak('ALLUPPER123!', /lowercase letter/i);
    await submitWeak('alllower123!', /uppercase letter/i);
    await submitWeak('NoDigitsHere!', /at least one number/i);
    await submitWeak('NoSymbols123', /at least one symbol/i);
    expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();

    // Valid strong password triggers signUp; Supabase empty identities array uses neutral verification-pending notice without revealing email existence
    mockSupabaseAuth.signUp.mockResolvedValueOnce({
      data: {
        user: { id: 'existing-u', email: 'meera@example.com', identities: [] },
        session: null,
      },
      error: null,
    });

    fireEvent.change(screen.getByLabelText(/^Password \(min\. 8 characters\)/i), {
      target: { value: 'Grandora2026!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), {
      target: { value: 'Grandora2026!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Create Guest Account/i }));

    expect(await screen.findByText(/Verify Your Email Address/i)).toBeInTheDocument();
    expect(screen.queryByText(/already exists/i)).not.toBeInTheDocument();
  });

  it('prompts invited guests on /auth/callback?type=invite to set a password cleanly', async () => {
    window.history.replaceState(null, '', '/auth/callback?token_hash=invite-token-123&type=invite');
    const invitedSession = makeSession(3600, { email: 'invited.guest@example.org', app_metadata: { role: 'guest' } });
    mockSupabaseAuth.verifyOtp.mockResolvedValueOnce({ data: { session: invitedSession }, error: null });
    mockSupabaseAuth.getSession.mockResolvedValueOnce({ data: { session: invitedSession }, error: null });
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: invitedSession.user }, error: null });

    renderAppAt(['/auth/callback']);

    expect(await screen.findByText(/Your invitation has been verified/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Set New Password/i })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^New Password \(min\. 8 characters\)/i), {
      target: { value: 'InvitePass123!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'InvitePass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Set New Password/i }));

    await waitFor(() => {
      expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith({ password: 'InvitePass123!' });
    });
  });

  it('completes password recovery without requiring current password and clears stale reset-link warnings after update or sign-out', async () => {
    window.history.replaceState(null, '', '/reset-password?token_hash=valid-recovery-hash&type=recovery');
    const recoverySession = makeSession(3600);
    mockSupabaseAuth.verifyOtp.mockResolvedValueOnce({
      data: { session: recoverySession, user: recoverySession.user },
      error: null,
    });
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: recoverySession }, error: null });
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({ data: { user: recoverySession.user }, error: null });
    mockSupabaseAuth.signOut.mockImplementationOnce(async () => {
      for (const cb of mockAuthCallbacks) {
        cb('SIGNED_OUT', null);
      }
      return { error: null };
    });

    renderAppAt(['/reset-password']);

    expect(await screen.findByRole('heading', { name: /Set New Password/i })).toBeInTheDocument();
    // Current Password field must NOT be shown in recovery workflow
    expect(screen.queryByLabelText(/Current Password/i)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^New Password \(min\. 8 characters\)/i), {
      target: { value: 'RecoveredPass123!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password/i), {
      target: { value: 'RecoveredPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Set New Password/i }));

    expect(
      await screen.findByText(/Your password has been successfully updated! You are now logged in/i)
    ).toBeInTheDocument();
    expect(mockSupabaseAuth.updateUser).toHaveBeenCalledWith({ password: 'RecoveredPass123!' });
    expect(screen.queryByText(/This password reset link is missing or has expired/i)).not.toBeInTheDocument();

    // Wait for transition to Guest Portal and sign out while still on /reset-password route
    const signOutBtn = await screen.findByRole('button', { name: /Sign Out/i }, { timeout: 2500 });
    fireEvent.click(signOutBtn);

    expect(await screen.findByRole('heading', { name: /Guest Sign In/i })).toBeInTheDocument();
    expect(screen.queryByText(/This password reset link is missing or has expired/i)).not.toBeInTheDocument();
  });

  it('handles expired authentication session and clears password fields on modal close during Change Password', async () => {
    const activeSession = makeSession(3600);
    mockSupabaseAuth.getSession.mockResolvedValue({ data: { session: activeSession }, error: null });
    mockSupabaseAuth.updateUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'JWT expired' },
    });
    mockSupabaseAuth.signOut.mockResolvedValueOnce({ error: null });

    const onClose = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={onClose} initialView="portal" />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Change Password/i }));
    const currPwd = await screen.findByLabelText(/^Current Password \*/i);
    fireEvent.change(currPwd, { target: { value: 'OldPass123!' } });
    fireEvent.change(screen.getByLabelText(/^New Password \(min\. 8 characters\)/i), {
      target: { value: 'UpdatedPass123!' },
    });
    fireEvent.change(screen.getByLabelText(/Confirm New Password \*/i), {
      target: { value: 'UpdatedPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Update Account Password/i }));

    expect(
      await screen.findByText(/Your session has expired or is no longer valid/i)
    ).toBeInTheDocument();

    // Closing modal clears all sensitive inputs safely
    rerender(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={false} onClose={onClose} initialView="portal" />
        </AuthProvider>
      </MemoryRouter>
    );
    rerender(
      <MemoryRouter>
        <AuthProvider>
          <GuestAuthModal isOpen={true} onClose={onClose} initialView="portal" />
        </AuthProvider>
      </MemoryRouter>
    );
    expect(screen.queryByDisplayValue('OldPass123!')).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('UpdatedPass123!')).not.toBeInTheDocument();
  });

  it('clears stale registration password and confirmation validation errors on relevant input edit while preserving unrelated validation and server auth errors', async () => {
    mockSupabaseAuth.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Temporary signup service unavailability' },
    });
    mockSupabaseAuth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });

    renderAppAt(['/register']);
    expect(await screen.findByText(/Guest Registration/i)).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Full Name/i);
    const emailInput = screen.getByLabelText(/Email Address/i);
    const pwdInput = screen.getByLabelText(/^Password \(min\. 8 characters\)/i);
    const confirmInput = screen.getByLabelText(/Confirm Password/i);
    const submitBtn = screen.getByRole('button', { name: /Create Guest Account/i });

    // 1. Trigger short-password error -> keep when editing unrelated field, clear when editing password
    fireEvent.change(nameInput, { target: { value: 'Aarav Sen' } });
    fireEvent.change(emailInput, { target: { value: 'aarav.test@example.com' } });
    fireEvent.change(pwdInput, { target: { value: '123456' } });
    fireEvent.change(confirmInput, { target: { value: '123456' } });
    fireEvent.click(submitBtn);

    expect(await screen.findByText(/Password must be at least 8 characters long\./i)).toBeInTheDocument();
    expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();

    // Unrelated field edit does not dismiss password error
    fireEvent.change(nameInput, { target: { value: 'Aarav Kumar' } });
    expect(screen.getByText(/Password must be at least 8 characters long\./i)).toBeInTheDocument();

    // Editing #signup-password clears stale short-password error before next submit
    fireEvent.change(pwdInput, { target: { value: '12345678' } });
    expect(screen.queryByText(/Password must be at least 8 characters long\./i)).not.toBeInTheDocument();

    // 12345678 is rejected on submit for missing lowercase without calling Supabase
    fireEvent.change(confirmInput, { target: { value: '12345678' } });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Password must include at least one lowercase letter/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();

    // 2. Trigger password mismatch error -> editing either password field clears it
    fireEvent.change(pwdInput, { target: { value: 'ValidPass1!' } });
    expect(screen.queryByText(/Password must include at least one lowercase letter/i)).not.toBeInTheDocument();
    fireEvent.change(confirmInput, { target: { value: 'ValidPass2!' } });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Passwords do not match\. Please ensure both passwords match\./i)).toBeInTheDocument();
    expect(mockSupabaseAuth.signUp).not.toHaveBeenCalled();

    fireEvent.change(confirmInput, { target: { value: 'ValidPass1!' } });
    expect(screen.queryByText(/Passwords do not match\./i)).not.toBeInTheDocument();

    // Re-trigger mismatch and confirm editing primary password clears mismatch too
    fireEvent.change(confirmInput, { target: { value: 'ValidPass2!' } });
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Passwords do not match\./i)).toBeInTheDocument();
    fireEvent.change(pwdInput, { target: { value: 'ValidPass2!' } });
    expect(screen.queryByText(/Passwords do not match\./i)).not.toBeInTheDocument();

    // 3. Server error during signup is preserved across field edits until next submit
    fireEvent.click(submitBtn);
    expect(await screen.findByText(/Temporary signup service unavailability/i)).toBeInTheDocument();
    expect(mockSupabaseAuth.signUp).toHaveBeenCalledTimes(1);
    fireEvent.change(pwdInput, { target: { value: 'AnotherValid1!' } });
    expect(screen.getByText(/Temporary signup service unavailability/i)).toBeInTheDocument();

    // 4. Meaningful sign-in server auth error is preserved while editing email/password
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));
    expect(await screen.findByRole('heading', { name: /Guest Sign In/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'aarav.test@example.com' } });
    fireEvent.change(screen.getByLabelText(/^Password \*/i), { target: { value: 'WrongPass1!' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In to Guest Account/i }));
    expect(await screen.findByText(/Incorrect email or password/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^Password \*/i), { target: { value: 'CorrectedPass1!' } });
    expect(screen.getByText(/Incorrect email or password/i)).toBeInTheDocument();
  });
});
