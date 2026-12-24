// Connects auth and the visitor's analytics choice to analytics. Renders nothing.
// Mounted once in the root layout.
'use client';

import { useEffect } from 'react';
import { isAnalyticsConfigured, setAnalyticsUser, subscribeToConsent, syncAnalyticsConsent } from '@/lib/analytics';
import { isDemoUserId } from '@/lib/demoMode';
import { useAuthStore } from '@/store/authStore';

export default function AnalyticsProvider() {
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

  return null;
}
