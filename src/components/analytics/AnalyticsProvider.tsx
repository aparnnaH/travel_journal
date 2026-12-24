// Connects auth and consent to analytics, and asks for consent when needed.
// Mounted once in the root layout.
'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { Button } from '@/components/ui';
import { useAnalyticsConsent } from '@/hooks/analytics/useAnalyticsConsent';
import {
  isAnalyticsConfigured,
  setAnalyticsUser,
  setConsentStatus,
  subscribeToConsent,
  syncAnalyticsConsent,
} from '@/lib/analytics';
import { isDemoUserId } from '@/lib/demoMode';
import { useAuthStore } from '@/store/authStore';

export default function AnalyticsProvider() {
  const consent = useAnalyticsConsent();
  const isDemoUser = useAuthStore((state) => isDemoUserId(state.user?.id));

  useEffect(() => {
    if (!isAnalyticsConfigured()) return;

    // Subscribing to the store directly keeps identity in step with setUser and
    // logout, so an event tracked right after either one has the right owner.
    const syncUser = () => {
      const { isLoading, user } = useAuthStore.getState();
      if (isLoading && !user) return;
      setAnalyticsUser(user && !isDemoUserId(user.id) ? user.id : null);
    };

    syncUser();
    const unsubscribeFromAuth = useAuthStore.subscribe(syncUser);
    const unsubscribeFromConsent = subscribeToConsent(syncAnalyticsConsent);

    return () => {
      unsubscribeFromAuth();
      unsubscribeFromConsent();
    };
  }, []);

  if (!isAnalyticsConfigured() || consent !== 'unset') {
    return null;
  }

  return (
    <section
      aria-label="Analytics choice"
      className={`fixed left-3 right-3 z-[60] rounded-lg border border-gold/35 bg-white p-4 text-sm text-ink shadow-xl sm:left-5 sm:right-auto sm:max-w-sm ${
        isDemoUser ? 'bottom-44 sm:bottom-28' : 'bottom-3 sm:bottom-5'
      }`}
    >
      <p className="font-semibold">Help improve Travel Journal?</p>
      <p className="mt-1 leading-5 text-ink/72">
        With your OK, we count page visits and which features get used. We never collect your journal text, photos, or the
        places you&apos;ve been.{' '}
        <Link href="/privacy" className="font-semibold text-gold-deep underline">
          Learn more
        </Link>
      </p>
      <div className="mt-3 flex gap-2">
        <Button type="button" size="sm" variant="secondary" onClick={() => setConsentStatus('granted')}>
          Allow
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setConsentStatus('denied')}>
          No thanks
        </Button>
      </div>
    </section>
  );
}
