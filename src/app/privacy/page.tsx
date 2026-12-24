// Public page explaining usage analytics, with a control to turn them on or off.
import type { Metadata } from 'next';
import AnalyticsPreferences from '@/components/analytics/AnalyticsPreferences';
import AppHeader from '@/components/layout/AppHeader';
import PageShell from '@/components/layout/PageShell';

export const metadata: Metadata = {
  title: 'Analytics and privacy | Travel Journal',
};

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <PageShell title="Analytics and privacy" description="What we count, what we leave out, and how to change your mind.">
        <div className="max-w-2xl space-y-8 text-lg leading-7 text-ink">
          <section className="rounded-lg border border-gold/25 bg-white p-5">
            <AnalyticsPreferences />
          </section>
          <section>
            <h2 className="text-2xl font-serif font-semibold">What we count when analytics are on</h2>
            <ul className="mt-3 list-disc space-y-1 pl-6 text-ink/78">
              <li>Pages visited, the site that sent you here, and your browser and device type.</li>
              <li>Completed actions, such as saving an entry or sending a companion message.</li>
              <li>A random account ID, if you are signed in, so repeat visits count as one person.</li>
            </ul>
          </section>
          <section>
            <h2 className="text-2xl font-serif font-semibold">What we leave out</h2>
            <ul className="mt-3 list-disc space-y-1 pl-6 text-ink/78">
              <li>Your name, email address, and password.</li>
              <li>Journal text, titles, photos, comments, and companion messages.</li>
              <li>The countries and cities you add, and your location.</li>
              <li>Recordings of your screen, clicks, or typing.</li>
            </ul>
          </section>
          <p className="text-ink/78">These usage analytics are processed by PostHog. Turning them off stops collection in this browser.</p>
        </div>
      </PageShell>
    </>
  );
}
