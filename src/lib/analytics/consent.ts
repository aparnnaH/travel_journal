// The visitor's analytics choice. Analytics runs by default ('unset'); turning it
// off on /privacy, or a Do Not Track or Global Privacy Control signal, stops it.
export type ConsentStatus = 'granted' | 'denied' | 'unset';

export const ANALYTICS_CONSENT_STORAGE_KEY = 'travel-journal:analytics-consent';

const listeners = new Set<() => void>();
// Covers browsers where storage is blocked: the choice lasts for this page load.
let memoryChoice: ConsentStatus = 'unset';

export function hasPrivacySignal() {
  if (typeof navigator === 'undefined') return false;

  return (
    navigator.doNotTrack === '1' ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  );
}

export function getConsentStatus(): ConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  if (hasPrivacySignal()) return 'denied';

  try {
    const stored = window.localStorage.getItem(ANALYTICS_CONSENT_STORAGE_KEY);
    return stored === 'granted' || stored === 'denied' ? stored : memoryChoice;
  } catch {
    return memoryChoice;
  }
}

export function setConsentStatus(status: 'granted' | 'denied') {
  memoryChoice = status;

  try {
    window.localStorage.setItem(ANALYTICS_CONSENT_STORAGE_KEY, status);
  } catch {
    // The in-memory choice still applies.
  }

  listeners.forEach((listener) => listener());
}

// Also notifies when the choice changes in another tab.
export function subscribeToConsent(listener: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === ANALYTICS_CONSENT_STORAGE_KEY || event.key === null) {
      memoryChoice = 'unset';
      listener();
    }
  };

  listeners.add(listener);
  window.addEventListener('storage', handleStorage);

  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', handleStorage);
  };
}
