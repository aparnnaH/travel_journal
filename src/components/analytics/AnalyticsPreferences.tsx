// Lets anyone change their analytics choice at any time.
'use client';

import { Button } from '@/components/ui';
import { useAnalyticsConsent } from '@/hooks/analytics/useAnalyticsConsent';
import { hasPrivacySignal, isAnalyticsConfigured, setConsentStatus } from '@/lib/analytics';

export default function AnalyticsPreferences() {
  const consent = useAnalyticsConsent();

  if (consent === 'loading') {
    return <div className="h-10" aria-hidden="true" />;
  }

  if (!isAnalyticsConfigured()) {
    return <p className="text-ink/72">Usage analytics are not set up on this site, so nothing is collected.</p>;
  }

  if (hasPrivacySignal()) {
    return (
      <p className="text-ink/72">
        Usage analytics are off because your browser sends a Do Not Track or Global Privacy Control signal.
      </p>
    );
  }

  const isAllowed = consent === 'granted';

  return (
    <div className="flex flex-wrap items-center gap-4">
      <p role="status" className="font-semibold text-ink">
        Usage analytics are {isAllowed ? 'on' : 'off'}.
      </p>
      <Button type="button" size="sm" variant="secondary" onClick={() => setConsentStatus(isAllowed ? 'denied' : 'granted')}>
        {isAllowed ? 'Turn off' : 'Turn on'}
      </Button>
    </div>
  );
}
