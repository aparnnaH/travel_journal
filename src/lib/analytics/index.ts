// Public analytics API. Components import from here, never from posthog-js.
export {
  isAnalyticsConfigured,
  markLogoutRequested,
  setAnalyticsUser,
  syncAnalyticsConsent,
  track,
  trackCountryVisited,
} from './client';
export { getConsentStatus, hasPrivacySignal, setConsentStatus, subscribeToConsent, type ConsentStatus } from './consent';
export type { AnalyticsEvent, AnalyticsEventProperties } from './events';
