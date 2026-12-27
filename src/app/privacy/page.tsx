// Public privacy policy, with a control to turn usage analytics on or off.
// Keep it in step with what the app stores and which outside services it uses.
import type { Metadata } from 'next';
import Link from 'next/link';
import AnalyticsPreferences from '@/components/analytics/AnalyticsPreferences';
import AppHeader from '@/components/layout/AppHeader';
import PageShell from '@/components/layout/PageShell';

const CONTACT_EMAIL = 'mytraveljournal.noreply@gmail.com';

export const metadata: Metadata = {
  title: 'Privacy policy | Travel Journal',
};

const services = [
  { name: 'Supabase', purpose: 'Stores accounts and saved data, and handles sign-in.' },
  { name: 'Vercel', purpose: 'Hosts the site.' },
  { name: 'Gmail', purpose: 'Sends account emails, such as confirmations and password resets.' },
  { name: 'PostHog', purpose: 'Counts visits and feature use, as described under Usage analytics.' },
  {
    name: 'OpenAI',
    purpose:
      'Writes replies and drafts when you use the AI companion or writing helpers. It receives your message or draft and the travel details needed to answer, such as countries, entry titles, and short excerpts.',
  },
  {
    name: 'Canva',
    purpose: 'Only if you connect it. Lets you create and import designs. We store encrypted access keys and your Canva user and team IDs.',
  },
  { name: 'OpenStreetMap and jsDelivr', purpose: 'Supply map images and country outlines.' },
  { name: 'Instagram', purpose: 'Loads posts that you or a friend embedded in an entry.' },
  { name: 'Google Tag Manager', purpose: 'Loads on every page. We do not currently use it to collect anything.' },
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-2xl font-serif font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-1 pl-6">{children}</ul>;
}

const linkStyle = 'font-semibold text-gold-deep underline';

export default function PrivacyPage() {
  return (
    <>
      <AppHeader />
      <PageShell title="Privacy policy" description="What we store, who can see it, and how to delete it.">
        <div className="max-w-2xl space-y-8 text-lg leading-7 text-ink/78">
          <p>
            Travel Journal is a personal project. This policy covers this website. We do not sell your data or show ads.
            Last updated December 24, 2026.
          </p>

          <Section title="What we store">
            <List>
              <li>Your email address and a protected form of your password that we cannot read.</li>
              <li>Your display name and photo link, if you add them.</li>
              <li>Your journal entries, including text, photos, moods, tags, countries, and trip dates.</li>
              <li>Your map: visited countries, labels, and city pins.</li>
              <li>Your friends, friend requests, shared entries, and comments.</li>
            </List>
            <p>We use this to run your account and the features you choose. Scrapbook pages and imported trips stay in your browser.</p>
          </Section>

          <Section title="Who can see it">
            <List>
              <li>Your journal entries are private unless you share them with a friend.</li>
              <li>
                Anyone who knows your email address can send you a friend request, and can then see your name, email, and
                photo.
              </li>
              <li>Accepted friends can also see the countries you have visited.</li>
              <li>Removing a friend ends their access to entries you shared.</li>
              <li>
                The site owner can publish their own entries in the public demo. If you comment on one of those entries,
                your comment, name, and photo may appear there.
              </li>
              <li>The site owner can technically access stored data to run, fix, and secure the site.</li>
            </List>
          </Section>

          <Section title="Services we use">
            <p>These companies process data for us, and may do so in other countries, including the United States.</p>
            <dl className="space-y-3">
              {services.map((service) => (
                <div key={service.name}>
                  <dt className="font-semibold text-ink">{service.name}</dt>
                  <dd>{service.purpose}</dd>
                </div>
              ))}
            </dl>
            <p>
              Like any website, these services can see your IP address when your browser contacts them. If you dictate an
              entry, your browser may send the audio to its own speech service. We receive only the text.
            </p>
          </Section>

          <Section title="Usage analytics">
            <p>Analytics are on by default. You can turn them off for this browser at any time.</p>
            <div className="rounded-lg border border-gold/25 bg-white p-5">
              <AnalyticsPreferences />
            </div>
            <p>
              We count pages visited, the site that sent you here, your browser and device type, and completed actions, such
              as saving an entry. If you are signed in, a random account ID lets us count repeat visits as one person.
            </p>
            <p>
              We leave out your name, email, journal content, comments, companion messages, and the places you add. We do
              not record your screen, clicks, or typing.
            </p>
          </Section>

          <Section title="Cookies and browser storage">
            <p>
              We use cookies to keep you signed in, connect Canva, and run the demo. Your browser also stores your map,
              scrapbook pages, imported trips, analytics choice, and a random analytics ID.
            </p>
          </Section>

          <Section title="Deleting your data">
            <p>
              You can delete your account at the bottom of your{' '}
              <Link href="/profile" className={linkStyle}>
                profile
              </Link>
              . This permanently deletes your sign-in, profile, entries, map, friends, shares, and comments from our
              database. We keep your data until then.
            </p>
            <p>Some things are not removed right away, or need a separate step:</p>
            <List>
              <li>Backups and service logs may keep copies for a limited time.</li>
              <li>Past analytics stay under the random account ID. Email us before you delete your account to have them removed.</li>
              <li>OpenAI may keep AI requests for a limited time under its own policy.</li>
              <li>Designs in your Canva account stay there. You can also remove Travel Journal in your Canva settings.</li>
              <li>Scrapbook pages on your other devices stay until you clear this site&apos;s data there.</li>
            </List>
          </Section>

          <Section title="Your choices">
            <p>
              You can edit your profile and entries at any time, and export entries from your journal. You can also ask for a
              copy of your data, a correction, or help deleting it. Depending on where you live, you may have other legal
              rights, including the right to complain to your data protection authority.
            </p>
          </Section>

          <Section title="Children">
            <p>Travel Journal is not for children under 13. If you think a child has made an account, email us and we will delete it.</p>
          </Section>

          <Section title="Changes and contact">
            <p>If we change this policy, we will update the date at the top.</p>
            <p>
              Questions or requests:{' '}
              <a href={`mailto:${CONTACT_EMAIL}`} className={`${linkStyle} break-words`}>
                {CONTACT_EMAIL}
              </a>
            </p>
          </Section>
        </div>
      </PageShell>
    </>
  );
}
