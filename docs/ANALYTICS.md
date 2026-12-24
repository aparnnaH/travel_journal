# Analytics

Travel Journal uses [PostHog](https://posthog.com) to answer three questions: who visits, which features they use, and whether they come back. It runs automatically; visitors can turn it off at `/privacy`.

- [Setup](#setup)
- [Verify it works](#verify-it-works)
- [Architecture](#architecture)
- [Adding an event](#adding-an-event)
- [Event catalog](#event-catalog)
- [Identification](#identification)
- [Privacy](#privacy)
- [Dashboards](#dashboards)
- [Limits](#limits)

## Setup

1. Create a PostHog project. The US or EU region is fixed when you create it.
2. Add these to `.env.local`, and to your host's environment settings for production. Then restart or redeploy: `NEXT_PUBLIC_*` values are built into the site.

   | Variable | Where it is used | Value |
   | --- | --- | --- |
   | `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | Browser | Project token, starts with `phc_`. Public by design |
   | `NEXT_PUBLIC_POSTHOG_HOST` | Browser | `https://us.i.posthog.com` (default) or `https://eu.i.posthog.com` |
   | `POSTHOG_PERSONAL_API_KEY` | Dashboard script only | Personal API key, starts with `phx_`. **Secret** |
   | `POSTHOG_PROJECT_ID` | Dashboard script only | The number in your PostHog project URL |

   Without a project token, analytics is off: no PostHog download, no requests. Leave the token out of local and preview environments, or use a second PostHog project, so test traffic stays out of your numbers.

   Give the personal key only these scopes: `dashboard:read`, `dashboard:write`, `insight:read`, `insight:write`. It belongs on your machine, not on the web host.

3. In PostHog's project settings, turn on **Discard client IP data**. Session replay, autocapture, heatmaps, and surveys can stay off; the site does not use them.
4. Create the dashboards:

   ```bash
   npm run analytics:dashboards
   ```

   Add `-- --dry-run` to list them without connecting. Running it again adds only what is missing, matched by name. It never changes an insight you have edited.

## Verify it works

1. Run `npm run dev`, and open the site. A Do Not Track or Global Privacy Control setting in your browser keeps analytics off.
2. Open **Activity** in PostHog. You should see a `$pageview` for each page you open.
3. Sign in. You should see `$identify`, then `user_logged_in`, on a person whose ID is a UUID.
4. Mark a country, save an entry, and message the companion. Compare what arrives with the [event catalog](#event-catalog).
5. Open an event and check its properties: no email, title, country, or `?query` in URLs.
6. Turn analytics off on `/privacy` and keep browsing. Nothing new should arrive.

`npm test` covers the filtering, consent, identity, and failure rules without needing a PostHog account.

## Architecture

```mermaid
flowchart LR
  Pages["Pages and hooks"] -->|"track()"| Client["lib/analytics/client.ts"]
  Auth["useAuthStore"] --> Provider["AnalyticsProvider"]
  Choice["/privacy switch"] --> Consent["consent.ts"]
  Provider -->|"user ID"| Client
  Consent -->|"on or off"| Client
  Client --> Sanitize["sanitize.ts"]
  Sanitize --> PostHog
```

| File | Role |
| --- | --- |
| `src/lib/analytics/events.ts` | Event catalog: names, allowed properties, and types |
| `src/lib/analytics/client.ts` | The only code that talks to PostHog |
| `src/lib/analytics/consent.ts` | Stored choice and browser privacy signals |
| `src/lib/analytics/sanitize.ts` | Final filter on every outgoing event |
| `src/components/analytics/` | Provider that follows sign-in, and the `/privacy` switch |
| `src/hooks/analytics/` | `useTrackOnce`, `useAnalyticsConsent` |
| `scripts/posthog/dashboards.mjs` | Dashboard definitions |

- **Page views** follow browser history, so Next.js client navigation is counted without any router code.
- **Failures are contained.** PostHog loads separately from the page. If it is blocked or throws, tracking calls do nothing.
- `next.config.ts` allows `https://*.posthog.com` in `connect-src`. Add your domain there if you put PostHog behind a proxy.

## Adding an event

1. Add it to `EVENT_CATALOG` in `events.ts`. Properties can be a boolean, a number, or a fixed list of words. Free text is not possible on purpose.
2. Call it where the action has **succeeded**, not in the click handler:

   ```ts
   import { track } from '@/lib/analytics';

   track('journal_entry_updated', { kind: 'title' });
   ```

3. Add it to the catalog below, and to `scripts/posthog/dashboards.mjs` if it belongs on a dashboard.

Never import `posthog-js` anywhere else.

## Event catalog

Every event also has `is_demo`, plus PostHog's session, browser, device, and page details.

| Event | Sent when | Properties |
| --- | --- | --- |
| `$pageview`, `$pageleave` | A page is opened or left | |
| `user_signed_up` | A new account is created | |
| `user_logged_in` | The login form succeeds. Not on token refresh or the automatic sign-in after signup | |
| `user_logged_out` | The user signs out. Not when a session expires | |
| `map_opened` | The map page loads, once per visit | |
| `country_viewed` | A visited country is selected on the map page | |
| `country_marked_visited` | A country is newly marked | `source`: `map`, `trip_import` |
| `passport_opened` | The passport loads, once per visit | |
| `passport_stamp_collected` | A newly marked country has a stamp | |
| `journal_entry_created` | An entry is saved for the first time | `source`: `workspace`, `trip_import`, `companion`; `has_photos`; `has_canva_pages` |
| `journal_entry_updated` | Edits are saved | `kind`: `content`, `title` |
| `journal_entry_deleted` | An entry is deleted | |
| `journal_entry_exported` | The HTML file is created | |
| `journal_shared_with_friend` | Sharing is saved with at least one new friend | `new_recipient_count` |
| `journal_comment_added` | A comment is sent | |
| `scrapbook_page_added` | A blank scrapbook page is added | |
| `scrapbook_edited` | First scrapbook change in a page visit | |
| `trip_imported` | An itinerary is imported | `page_count` |
| `canva_design_imported` | A Canva design is imported | `page_count` |
| `memory_keeper_used` | Memory Keeper returns a result | `method`: `ai`, `template` |
| `friend_request_sent` | A request is created | |
| `friend_request_accepted` | A request is accepted | `source`: `friends`, `dashboard` |
| `ai_chat_started` | First message of a companion chat | |
| `ai_message_sent` | The companion replies | `reply_source`: `ai`, `local` |
| `ai_draft_generated` | The companion writes or changes a draft | `source`: `ai`, `local` |
| `action_failed` | An action shows an error | `action`: `signup`, `login`, `journal_save`, `journal_delete`, `journal_export`, `journal_share`, `canva_import`, `friend_request` |

Some commonly suggested events are missing because the app works differently:

- **`country_marked_wishlist`**: there is no wishlist.
- **`journal_created` and similar**: the app has entries, not separate journals. Use the `journal_entry_*` events.
- **`journal_shared`**: friends are the only way to share, so `journal_shared_with_friend` covers it.
- **`scrapbook_created`, `scrapbook_exported`**: everyone has one board. See `scrapbook_page_added` and `journal_entry_exported`.

## Identification

| Situation | What happens |
| --- | --- |
| Visitor, not signed in | Random anonymous ID in this browser |
| Signs up or logs in | Linked to the Supabase user ID. Earlier anonymous activity joins that person |
| Reload or token refresh | No change |
| Logs out, or session expires | Identity is cleared and a new anonymous ID starts |
| Switches account | Identity is cleared first, so two accounts never merge |
| Demo | Stays anonymous with `is_demo: true`. The shared demo ID is never sent |

The Supabase user ID is a random UUID. No email, name, or other profile field is sent.

## Privacy

- **On by default.** Visitors are not asked. They can turn analytics off at `/privacy`, linked from the Account menu, and the choice applies to all open tabs.
- **Consent laws.** Some places, including the EU and UK, generally require consent before storing an analytics ID in the browser. If you have visitors there, check whether you need to ask first.
- **Browser signals.** Do Not Track and Global Privacy Control turn analytics off.
- **No cookies.** PostHog keeps its random ID in `localStorage`.
- **Two filters.** `events.ts` drops undeclared properties and values. `sanitize.ts` then blocks unknown events, strips query strings and fragments from URLs, reduces other sites' addresses to their domain, and drops page titles, time zones, and ad click IDs.
- **Off in code:** autocapture, session recording, heatmaps, dead clicks, error capture, surveys, feature flags, and remotely loaded scripts.
- **Location.** Lookup from IP address is turned off for every event. PostHog still receives the IP address with each request, as any web server does, which is why setup step 3 matters.

Turning analytics off stops collection but does not delete past data. For a deletion request, delete the person with that user ID in PostHog.

**Google Tag Manager is separate.** `src/app/layout.tsx` already loads a GTM container for every visitor, and the `/privacy` switch does not control it. Check what it contains. If it also loads PostHog, remove that tag or page views will be counted twice.

This is a description of the code, not legal advice.

## Dashboards

Open **Dashboards** in PostHog. Product numbers leave out demo visitors.

**Who can see them:** only people signed in to your PostHog project. The site has no analytics page, and the browser's project token can send events but not read them. To keep the numbers to yourself, don't invite members to the PostHog organization and leave dashboard sharing off. The setup script never creates a public link, and warns if a dashboard has one.

| Dashboard | Shows | How to read it |
| --- | --- | --- |
| Website Overview | Visitors, sessions, registrations, journal entries created, referrers, pages, devices, demo traffic | Compare visitors with registrations to see whether traffic turns into accounts |
| User Engagement | DAU, WAU, MAU, new and returning users, session length | DAU divided by MAU is stickiness: 0.2 means a typical monthly user visits about 6 days a month |
| Feature Adoption | Users per feature, share of active users, usage over time, failures | Low adoption with few failures suggests people don't find the feature. Many failures suggest it is broken |
| User Retention | Share of people returning each week | Look for the curve to flatten. If it reaches zero, people try the app and leave |
| Conversion Funnels | Signup, first journal entry, companion draft to entry, entry to share | Work on the step with the biggest drop first |

"Signed-in users seen" counts accounts that have signed in with analytics on. For the real number of accounts, use Supabase.

## Limits

- **Numbers are lower than reality.** People who opt out or use a blocker are not counted. Use trends and ratios, not absolute totals.
- **Signups with email confirmation on.** Supabase does not say whether the email was already registered, so a repeat signup is counted again.
- **Funnels across devices** link only after the person signs in on each one.
- **Small numbers mislead.** Wait for a few dozen users before acting on a retention or funnel percentage.
