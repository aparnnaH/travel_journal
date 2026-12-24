// React view of the analytics choice. Returns 'loading' until hydration, so
// the wrong setting never flashes.
'use client';

import { useSyncExternalStore } from 'react';
import { getConsentStatus, subscribeToConsent, type ConsentStatus } from '@/lib/analytics';

export function useAnalyticsConsent(): ConsentStatus | 'loading' {
  return useSyncExternalStore<ConsentStatus | 'loading'>(subscribeToConsent, getConsentStatus, () => 'loading');
}
