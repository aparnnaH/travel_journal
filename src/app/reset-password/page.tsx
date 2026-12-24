// Opened from the reset email. Supabase turns the link into a session, and this
// page sets the new password for it.
'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Input, Button } from '@/components/ui';
import AppHeader from '@/components/layout/AppHeader';
import { disableDemoMode, isDemoMode } from '@/lib/demoMode';
import { getSessionEmail, updatePassword } from '@/lib/supabase';

const MIN_PASSWORD_LENGTH = 8;

type LinkState = { status: 'checking' } | { status: 'invalid' } | { status: 'ready'; email: string };

export default function ResetPasswordPage() {
  const router = useRouter();
  const [link, setLink] = useState<LinkState>({ status: 'checking' });
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isActive = true;

    const checkLink = async () => {
      // The demo never starts Supabase, so leave it and reload with the link intact.
      if (isDemoMode() && window.location.hash.includes('type=recovery')) {
        await fetch('/api/demo/session', { method: 'DELETE' }).catch(() => undefined);
        disableDemoMode();
        window.location.reload();
        return;
      }

      const email = isDemoMode() ? null : await getSessionEmail().catch(() => null);
      if (isActive) setLink(email ? { status: 'ready', email } : { status: 'invalid' });
    };

    void checkLink();

    return () => {
      isActive = false;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      const { error: updateError } = await updatePassword(password);

      if (updateError) {
        setError(updateError.message || 'We could not change your password. Please try again.');
        setLoading(false);
        return;
      }

      router.replace('/dashboard');
    } catch {
      setError('We could not change your password. Please try again.');
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream">
      <AppHeader />
      <div className="mx-auto w-full max-w-md px-6 py-16">
        <h1 className="mb-3 text-3xl font-serif text-ink">Choose a new password</h1>
        {link.status === 'checking' && (
          <p role="status" className="text-ink/72">
            Checking your link...
          </p>
        )}
        {link.status === 'invalid' && (
          <>
            <p role="alert" className="leading-6 text-ink/72">
              This link has expired or was already used.
            </p>
            <Link href="/forgot-password" className="mt-4 inline-block font-semibold text-gold-deep underline">
              Send a new link
            </Link>
          </>
        )}
        {link.status === 'ready' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-ink/72">For {link.email}</p>
            <Input
              label="New password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <Input
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              minLength={MIN_PASSWORD_LENGTH}
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              required
            />
            <p className="text-sm text-ink/65">Use at least {MIN_PASSWORD_LENGTH} characters. Your other devices will be signed out.</p>
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <Button type="submit" isLoading={loading}>
              Save password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
