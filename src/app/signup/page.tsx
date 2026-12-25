// Signup page.
// Creates a Supabase Auth user from the browser and then relies on the shared
// auth provider/session cookie flow used by the rest of the app.
'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { Input, Button } from '@/components/ui';
import AppHeader from '@/components/layout/AppHeader';
import { signUpWithEmail } from '@/lib/supabase';
import { createOrUpdateProfile } from '@/lib/profileService';
import { track } from '@/lib/analytics';
import { useAuthStore } from '@/store/authStore';
import { useRouter } from 'next/navigation';

// Prevents open redirects by only allowing local absolute paths.
const getSafeRedirectPath = (value: string | null) => {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/';
  }

  return value;
};

// Reads the redirect target from the URL in the browser.
const getRedirectPath = () => {
  if (typeof window === 'undefined') return '/';

  return getSafeRedirectPath(new URLSearchParams(window.location.search).get('from'));
};

// Supabase refuses signups when it cannot send the confirmation email, and its
// own wording does not help a visitor.
const getSignupErrorMessage = (error: { code?: string; message?: string }) => {
  if (error.code === 'over_email_send_rate_limit' || error.code === 'email_address_not_authorized') {
    return 'We could not send your confirmation email right now. Please try again later.';
  }

  return error.message || 'Sign up failed';
};

// Renders the email/password signup form and handles account creation.
export default function SignupPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const setUser = useAuthStore((s) => s.setUser);
  const router = useRouter();

  useEffect(() => {
    if (!isAuthLoading && user) {
      router.replace(getRedirectPath());
    }
  }, [isAuthLoading, router, user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { data: signUpData, error } = await signUpWithEmail(email, password);
      if (error) {
        track('action_failed', { action: 'signup' });
        setError(getSignupErrorMessage(error));
        setLoading(false);
        return;
      }

      // A user with no identities means the email was already registered. When email
      // confirmation is on, the SDK returns no user at all, so count that as a signup.
      if (!signUpData.user || signUpData.user.identities?.length) {
        track('user_signed_up');
      }

      // Without a session, Supabase is waiting for the person to confirm their email.
      if (!signUpData.session) {
        setConfirmationEmail(email.trim());
        setLoading(false);
        return;
      }

      const user = signUpData.user;

      if (user) {
        const profile = {
          id: user.id,
          email: user.email || '',
          displayName: user.user_metadata?.full_name || undefined,
          avatar: user.user_metadata?.avatar_url || undefined,
          createdAt: (user.created_at as string) || new Date().toISOString(),
        };

        setUser(profile);
        await createOrUpdateProfile(profile);
      }

      setLoading(false);
      router.push(getRedirectPath());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream">
      <AppHeader />
      <div className="flex items-center justify-center py-16 px-4">
        <div className="w-full max-w-md px-6">
          <h1 className="text-3xl font-serif text-ink mb-6">{confirmationEmail ? 'Check your email' : 'Create Account'}</h1>
          {confirmationEmail ? (
          <div role="status" className="space-y-4 leading-6 text-ink/72">
            <p>
              If {confirmationEmail} is new here, we&apos;ve sent it a confirmation link. Open the link to finish creating
              your account. Check your spam folder if you don&apos;t see it.
            </p>
            <p>
              Already have an account?{' '}
              <Link href="/login" className="font-semibold text-gold-deep underline">
                Sign in
              </Link>{' '}
              or{' '}
              <Link href="/forgot-password" className="font-semibold text-gold-deep underline">
                reset your password
              </Link>
              .
            </p>
          </div>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

          <p className="text-sm text-ink/65">
            Read how we handle your data in our{' '}
            <Link href="/privacy" className="font-semibold text-gold-deep underline">
              privacy policy
            </Link>
            .
          </p>

          <div className="flex items-center justify-between">
            <Button type="submit" isLoading={loading}>
              Create account
            </Button>
            <Button variant="ghost" onClick={() => router.push('/login')}>
              Sign in
            </Button>
          </div>
        </form>
          )}
      </div>
    </div>
    </div>
  );
}
