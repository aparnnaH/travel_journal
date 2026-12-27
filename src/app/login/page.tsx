// Login page.
// Uses the browser Supabase helper to sign in, then redirects to a safe in-app
// route once AuthProvider can hydrate global auth state.
'use client';

import Link from 'next/link';
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Input, Button } from '@/components/ui';
import AppHeader from '@/components/layout/AppHeader';
import { signInWithEmail } from '@/lib/supabase';
import { track } from '@/lib/analytics';
import { isSameAccount } from '@/lib/authEvents';
import { resolveSameOriginPath } from '@/lib/safeRedirect';
import { useAuthStore } from '@/store/authStore';
import { useRouter } from 'next/navigation';

// Reads the redirect target from the URL, keeping it inside this app.
const getRedirectPath = () => {
  if (typeof window === 'undefined') return '/';

  return resolveSameOriginPath(new URLSearchParams(window.location.search).get('from'), '/');
};

// Set after an account is deleted, which ends with a full page load to this page.
const subscribeToNothing = () => () => undefined;
const wasAccountDeleted = () => new URLSearchParams(window.location.search).has('accountDeleted');

// Renders the email/password login form and handles Supabase sign-in.
export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const user = useAuthStore((s) => s.user);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const setUser = useAuthStore((s) => s.setUser);
  const router = useRouter();
  const accountDeleted = useSyncExternalStore(subscribeToNothing, wasAccountDeleted, () => false);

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
      const { data, error } = await signInWithEmail(email, password);
      if (error) {
        track('action_failed', { action: 'login' });
        setError(error.message || 'Sign in failed');
        setLoading(false);
        return;
      }

      const user = data?.user;
      if (user) {
        // AuthProvider has usually stored this user already, with their profile details.
        if (!isSameAccount(useAuthStore.getState().user, user)) {
          setUser({
            id: user.id,
            email: user.email || '',
            displayName: user.user_metadata?.full_name || undefined,
            avatar: user.user_metadata?.avatar_url || undefined,
            createdAt: (user.created_at as string) || new Date().toISOString(),
          });
        }
        track('user_logged_in');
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
          <h1 className="text-3xl font-serif text-ink mb-6">Sign In</h1>
          {accountDeleted && (
            <p role="status" className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
              Your account and its data have been deleted.
            </p>
          )}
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
          <Link href="/forgot-password" className="inline-block text-sm font-semibold text-gold-deep underline">
            Forgot your password?
          </Link>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex items-center justify-between">
            <Button type="submit" isLoading={loading}>
              Sign In
            </Button>
            <Button variant="ghost" onClick={() => router.push('/signup')}>
              Create account
            </Button>
          </div>
        </form>

          <div className="mt-6 border-t border-gold/16 pt-5">
            <p className="text-sm text-ink/65">
              Want to peek first? Explore the portfolio demo with sample maps, stamps, journals, and friends.
            </p>
            <Link href="/demo" className="mt-3 inline-flex w-full">
              <Button variant="secondary" className="w-full">
                Explore the Demo
              </Button>
            </Link>
          </div>
      </div>
    </div>
    </div>
  );
}
