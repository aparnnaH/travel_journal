// Asks for an email address and sends a password reset link.
'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { Input, Button } from '@/components/ui';
import AppHeader from '@/components/layout/AppHeader';
import { requestPasswordReset } from '@/lib/supabase';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error: resetError } = await requestPasswordReset(email.trim());

      if (resetError) {
        setError(
          resetError.status === 429
            ? 'Too many requests. Wait a few minutes, then try again.'
            : 'We could not send the email. Please try again.'
        );
      } else {
        setSent(true);
      }
    } catch {
      setError('We could not send the email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream">
      <AppHeader />
      <div className="mx-auto w-full max-w-md px-6 py-16">
        <h1 className="mb-3 text-3xl font-serif text-ink">Reset your password</h1>
        {sent ? (
          <p role="status" className="leading-6 text-ink/72">
            If there is an account for {email.trim()}, a reset link is on its way. Check your spam folder if you don&apos;t
            see it.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="leading-6 text-ink/72">Enter your email and we&apos;ll send you a link to choose a new password.</p>
            <Input
              label="Email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}
            <Button type="submit" isLoading={loading}>
              Send reset link
            </Button>
          </form>
        )}
        <Link href="/login" className="mt-6 inline-block text-sm font-semibold text-gold-deep underline">
          Back to sign in
        </Link>
      </div>
    </div>
  );
}
