# Project Map

Navigation aid for the codebase, verified against the source on 2026-12-24.
Per-feature files and blast radius: [FEATURE_INDEX.md](FEATURE_INDEX.md). Setup and env vars: [README.md](../README.md). Narrative background: [DEVELOPMENT.md](../DEVELOPMENT.md).

Contents: [1 Architecture](#1-architecture) · [2 Directories](#2-directories) · [3 Pages](#3-pages) · [4 Components](#4-component-dependencies) · [5 API](#5-api-reference) · [6 Database](#6-database) · [7 State](#7-state-and-storage) · [8 Integrations](#8-external-integrations) · [9 Flows](#9-end-to-end-flows) · [10 Where to look](#10-where-to-look) · [11 Traps](#11-traps) · [12 Known issues](#12-known-issues-and-improvements)

## 1. Architecture

```mermaid
flowchart TB
  subgraph Browser
    Pages["src/app/*/page.tsx (client components)"]
    Auth["AuthProvider"]
    Sync["MapCloudSync"]
    Stores["Zustand: authStore, mapStore"]
    Services["src/lib/*Service.ts, src/lib/ai/*"]
    Local["localStorage / sessionStorage"]
  end
  subgraph Next["Next.js route handlers (src/app/api)"]
    Routes["route.ts"]
    Guards["lib/server: auth, friendships, demoCloudGuard, apiSafety"]
    Helpers["lib/server: journalSharing, friendships, canva"]
  end
  SB[("Supabase Postgres")]
  SBAuth["Supabase Auth"]
  Pages --> Stores
  Pages --> Services
  Pages -->|scrapbook board| Local
  Stores -->|map only| Local
  Auth --> SBAuth
  Auth -->|"POST /api/auth/session"| Routes
  Auth --> Stores
  Sync --> Stores
  Sync -->|"anon key + RLS (map_states only)"| SB
  Services -->|"fetch + HTTP-only cookie"| Routes
  Services -->|demo mode| Local
  Routes --> Guards
  Routes --> Helpers
  Routes -->|"service role, bypasses RLS"| SB
  Helpers --> SB
  Routes --> OpenAI["OpenAI Responses API"]
  Helpers --> Canva["Canva Connect API"]
  Pages --> CDN["jsDelivr world-atlas, OSM tiles, Instagram iframes"]
```

Two data paths matter:

1. **Everything except the map** goes page → client service → `/api/*` → service-role client. RLS does not protect this path; ownership checks in the route or helper do.
2. **Map state** goes `MapCloudSync` → `mapStateService` → Supabase directly with the anon key. RLS is the only protection.

There is no middleware/proxy file. Page protection is a client-side redirect to `/login` when `useAuthStore` has no user; real enforcement is in the API routes.

**Who can reach what**

| Caller | Holds | Can reach | Checked by |
| --- | --- | --- | --- |
| Visitor | nothing | Public pages, `GET /api/demo/publish`, `/api/canva/oauth/start` | nothing to protect except published demo entries |
| Demo visitor | `travel-journal-demo` cookie | Canva routes, through an encrypted cookie connection | every other protected route returns 403 |
| Signed-in user | Supabase session in `localStorage`, `sb-access-token` cookie | All user routes; every table's RLS policies, using the public anon key | route code for `/api/*`, RLS for direct access |
| Demo publisher | as above, email in `DEMO_PUBLISHER_EMAILS` | `POST /api/demo/publish` | `canPublishToDemo` |
| Route handlers | service-role key | Everything | only the route's own checks |

A signed-in user can always skip the API and call Supabase directly with the anon key. A rule enforced only in a route is not enforced: put it in the table's policy or constraints too.

## 2. Directories

| Path | Responsibility |
| --- | --- |
| `src/app` | Pages, `loading.tsx` skeletons, `api/` route handlers |
| `src/components/{maps,journal,passport,stamps,ai,chat,import,memory,demo}` | Feature UI |
| `src/components/{layout,ui,loading}` | `AppHeader`, `PageShell`, primitives, skeletons |
| `src/features` | Landing page; `homeDeskSceneTwo` scene |
| `src/lib/*Service.ts` | Client fetch wrappers; most have demo-mode branches |
| `src/lib/server` | Server-only auth, access checks, Canva, rate limits |
| `src/lib/{ai,canvas,stamps,trip-parser}` | Domain logic: AI clients/storage, scrapbook model, stamp matching, itinerary parser |
| `src/lib/analytics`, `src/components/analytics`, `src/hooks/analytics` | PostHog analytics, on by default with an opt-out. See [ANALYTICS.md](ANALYTICS.md) |
| `src/services` | Local AI generation, trip import, Canva-to-scrapbook conversion |
| `src/store`, `src/hooks` | Zustand stores, companion chat hook, scrapbook tool store, `useMediaQuery` and `useTouchMap` (phone and touch layouts) |
| `src/data/stamps` | Atlas country list and stamp catalog |
| `src/types` | Shared types (`index.ts` is the core vocabulary) |
| `supabase` | Hand-run SQL; there is no migration tool |
| `scripts/seed-demo-traveler.mjs` | Seeds a real demo account (`npm run seed:demo-traveler`) |
| `scripts/build-stamp-images.mjs`, `artwork/stamps` | Makes the served WebP stamps in `public/stamps/countries` from the full-size originals (`npm run stamps`) |
| `scripts/setup-posthog-dashboards.mjs` | Creates the PostHog dashboards (`npm run analytics:dashboards`) |
| `scripts/check-demo-instagram.mjs`, `scripts/supabase-keepalive.mjs` | Scheduled upkeep, run by `.github/workflows/weekly-upkeep.yml`. The keep-alive signs in as a side account and uses `/api/journal`, `/api/profile` and `map_states` |

## 3. Pages

| Route | Auth | Entry | Query params |
| --- | --- | --- | --- |
| `/` | public | `features/landing` | |
| `/login`, `/signup` | public | `lib/supabase.ts` helpers | |
| `/forgot-password` | public | emails a reset link | |
| `/reset-password` | reset link or signed in | sets a new password; the link's token is in the URL hash | |
| `/demo` | public | seeds demo, redirects to `/dashboard` | |
| `/demo/friend-request` | public | demo friend-request scene | |
| `/dashboard` | yes | `app/dashboard/page.tsx` | |
| `/map` | yes | `WorldAtlas`, `CityExplorer` | |
| `/passport` | yes | `PassportPage`, `StampGrid` | `stamp` |
| `/compare` | yes | "Travel Audit", all in the page file | |
| `/journal` | yes | workspace (5,400 lines) | `editEntryId` |
| `/journal/entries` | yes | archive, shared entries, comments | `entryId`, `sharedEntryId` |
| `/friends` | yes | "Travel Circle", all in the page file | `friendId` |
| `/profile` | yes | `app/profile/page.tsx`; account deletion in `DeleteAccountCard` | |
| `/companion`, `/ai-companion` | yes | both render `TravelCompanionPage` | |
| `/privacy` | public | privacy policy and analytics on/off control | |
| `/home-desk-scene-2` | dev only | experimental scene; 404 outside development | |

## 4. Component dependencies

```mermaid
flowchart LR
  Layout["app/layout"] --> AuthProvider --> MapCloudSync
  AuthProvider --> DemoModeBanner
  Map["/map"] --> WorldAtlas
  Map --> CityExplorer
  Map --> findCountryStamp
  Passport["/passport"] --> PassportPage --> StampGrid
  StampGrid --> PassportStamp --> StampRenderer
  StampGrid --> LockedStamp --> PassportStamp
  Journal["/journal"] --> ScrapbookCanvas
  ScrapbookCanvas --> DraggableMemoryCard & RotatablePhoto & StickerLayer
  Journal --> PhotoTray & ImportTripModal & MemoryKeeperCard & InstagramEmbed & JournalMoodPicker
  Entries["/journal/entries"] --> InstagramEmbed & JournalMoodPicker
  Companion["/companion"] --> TravelCompanionPage --> ChatPanel
  TravelCompanionPage --> useTravelCompanionChat
  Compare["/compare"] --> comparePassportStampsToMap --> findCountryStamp
  Compare --> StampRenderer
  Friends["/friends"] --> StampRenderer
  Friends --> findCountryStamp
```

Unused (nothing imports them): `components/map/ScratchMap.tsx`, `components/maps/shared/MapShell.tsx`, `components/maps/world/ScratchLayer.tsx`, `data/stamps/pipeline.ts`, `lib/instagramService.ts`, `lib/server/instagram.ts`, `lib/passportService.ts`. `ScratchLayer.tsx` is the only user of `konva` and `react-konva`. `Header` and `Footer` in `features/landing` are exported but not rendered.

## 5. API reference

Responses use `{ success, data?, error? }`. Guards: **A** = `getAuthenticatedRouteContext`, **F** = `getFriendRouteContext` (same checks, friend wording). Both return 403 for the demo cookie and 401 with no valid token. **D** = `rejectSeededDemoCloudWrite`. **R** = in-memory rate limit (`apiSafety.ts`).

| Endpoint | Methods | Guard | Notes |
| --- | --- | --- | --- |
| `/api/auth/session` | POST, DELETE | verifies token | Sets/clears `sb-access-token`, max 1 hour |
| `/api/profile` | GET, POST | A, D on POST | Upsert; id and email come from the session |
| `/api/account` | DELETE | A, D | Permanently deletes the account; body `{ confirmation: 'DELETE' }`. `deleteAccount` lists every table, so add new user tables there |
| `/api/journal` | GET, POST, PATCH, DELETE | A, D on writes | GET: `entryId`, `summary`, `limit` (max 50), `offset`, `search`, `searchScope`, `favoriteOnly`. PATCH covers rename, favorite and full edit |
| `/api/journal/share` | GET, POST | F, D | POST replaces all recipients; accepted friends only; always writes `comment` permission |
| `/api/journal/shared` | GET | F | One entry with `entryId`, else a list |
| `/api/journal/comments` | GET, POST | F, D | Read = owner or recipient; write = owner or `comment` recipient |
| `/api/friends` | GET | F | `loadFriendshipSummary` |
| `/api/friends/countries` | GET | F | Reads accepted friends' `map_states` |
| `/api/friends/request` | POST, PATCH | F, D, R on POST | POST sends (or auto-accepts a reverse request); PATCH `accept` or `block` |
| `/api/friends/[friendshipId]` | DELETE | F, D | Either participant; once blocked, only the person who blocked |
| `/api/ai/companion` | POST | A, R | Chat reply |
| `/api/ai/polish` | POST | A, R | Draft polish |
| `/api/ai/memory-keeper` | POST | A, R | Journal writing helper |
| `/api/canva/oauth/start` | GET | none, R if local/demo | PKCE and state cookie |
| `/api/canva/oauth/callback` | GET | A + D, or local/demo cookie | Stores encrypted tokens |
| `/api/canva/designs` | GET, POST | A, or demo cookie | POST also files the design in the Travel Journal folder |
| `/api/canva/exports` | GET, POST | A, or demo cookie | The client polls GET with `exportId` |
| `/api/canva/exports/[exportId]` | GET | A, or demo cookie | Same as above; the client does not call it |
| `/api/canva/return` | GET | Canva-signed JWT | Redirects to `/journal` |
| `/api/demo/publish` | GET, POST | GET public; POST A + `DEMO_PUBLISHER_EMAILS` | Curated demo entries; `target=entries` or shared |
| `/api/demo/session` | DELETE | none | Clears demo and Canva cookies |
| `/api/instagram/*` | GET | none | Retired stubs |

## 6. Database

```mermaid
erDiagram
  AUTH_USERS ||--|| profiles : "same id"
  AUTH_USERS ||--o| map_states : user_id
  AUTH_USERS ||--o| canva_connections : user_id
  AUTH_USERS ||--o{ journal_entries : user_id
  profiles ||--o{ friendships : "requester_id / addressee_id"
  journal_entries ||--o{ journal_shares : journal_entry_id
  profiles ||--o{ journal_shares : "shared_by / shared_with"
  journal_entries ||--o{ journal_share_comments : journal_entry_id
  profiles ||--o{ journal_share_comments : author_id
```

| Table | Defined in `supabase/` | Key facts |
| --- | --- | --- |
| `profiles` | **not in repo**; RLS in `base_tables_rls.sql` | `id`, `email`, `display_name`, `avatar_url`, `created_at`. Users can read their own row; only the API can write |
| `journal_entries` | **not in repo**; extended by `canva_journal_entries.sql`, `journal_trip_dates.sql` | `country_id`, `title`, `content`, `mood`, `tags`, `canva_*`, `trip_*_date` |
| `map_states` | `map_states.sql` | One row per user; mirrors `ScratchMapState` |
| `friendships` | `friends.sql` | `pending`, `accepted`, `blocked`; unique per pair. Only the API can accept or block. Only `blocked_by` can see or remove a blocked row |
| `journal_shares` | `friends.sql` | Unique per entry + recipient; `view` or `comment`. Counts only while the friendship is accepted; a trigger deletes shares when it ends |
| `journal_share_comments` | `friends.sql` | Body 1–1000 characters |
| `canva_connections` | `canva_connections.sql`, `canva_folders.sql` | AES-256-GCM encrypted tokens, folder ID |
| `demo_journal_entries`, `demo_shared_journal_entries` | matching `.sql` files | JSON payloads; RLS on with no policies, so service role only |

**Embedded metadata.** `journal_entries.content` can end with an HTML comment holding JSON (`journalCanvaPayload.ts`). Memory photos (as data URLs), Instagram embeds and cover choice live **only** there; Canva and trip dates also have columns. Always read content through `decodeJournalContentWithCanva` and preserve the payload on write.

## 7. State and storage

| Data | Owner | Persistence |
| --- | --- | --- |
| Signed-in user | `useAuthStore`, set by `AuthProvider` | Supabase browser session + `sb-access-token` HTTP-only cookie |
| Visited countries, colors, labels, city pins | `useMapStore` | `localStorage` `travel-journal-map`, synced to `map_states` |
| Map owner on this device | `MapCloudSync` | `localStorage` `travel-journal-map-owner` |
| Journal entries, shares, comments, friends | Page-local `useState` | Supabase via API; refetched per page, no shared cache |
| **Scrapbook board** | `/journal` page | **`localStorage` only**: `travel-journal-scrapbook:<userId>` |
| Imported-trip history (max 48) | `lib/ai/storage.ts` | **`localStorage` only**: `travel-journal-imported-trips:<userId>` |
| Scrapbook active tool | `useJournalLayoutStore` | Memory |
| Companion chat and draft | `useTravelCompanionChat` | Memory; lost on reload until saved |
| Explorer → entry handoff | `CityExplorer` | `sessionStorage` `travel-journal:country-explorer-entry` |
| Analytics choice | `lib/analytics/consent.ts` | `localStorage` `travel-journal:analytics-consent` |
| Demo edits | `lib/demoMode.ts` | Browser storage under `travel-journal:demo-*` |

Passport has no storage: unlocked stamps are computed from `visitedCountries` + `countryLabels` on each render.

**Demo mode** is `isDemoMode()` on the client (session flag or `travel-journal-demo` cookie). Journal, friend and profile service functions each branch on it, so new ones need a demo branch too. AI clients have none: they get the 403 and use their local fallback. The server rejects the cookie with 403, except on Canva routes, which use an encrypted cookie connection.

## 8. External integrations

| Integration | Where | When unavailable |
| --- | --- | --- |
| Supabase Auth | `lib/supabase.ts`, `AuthProvider` | User treated as signed out |
| Supabase `map_states` | `MapCloudSync` | Local map keeps working; dismissible notice |
| OpenAI | `/api/ai/*` | Companion: `generateCompanionReply` and local draft logic (12 s client timeout). Polish: original draft. Memory Keeper: `createMemoryKeeperTemplate` |
| Canva | `lib/server/canva.ts` | Inline error; "not connected" is a 409. Import polls 18 × 1.5 s |
| world-atlas (jsDelivr) | `WorldAtlas`, `LandingWorldMap`, `TravelCompanionPage` | Atlas does not draw; companion loses some country names |
| OpenStreetMap tiles | `CityExplorer` | Background tiles missing. City coordinates come from a built-in table, not a geocoder |
| Instagram | `InstagramEmbed` iframe; `embed.js` in HTML exports only | Link to the post remains |
| PostHog | `lib/analytics/client.ts` | Tracking calls do nothing |
| Google Tag Manager | `app/layout.tsx` | None. Loads for everyone; the analytics choice does not control it |

New browser-side hosts must be added to the Content Security Policy in `next.config.ts`.

## 9. End-to-end flows

**Sign-in.** `/login` → `signInWithEmail` → Supabase Auth → `syncAuthCookie` → `POST /api/auth/session` (verifies token, sets cookie) → `onAuthStateChange` in `AuthProvider` → `buildAuthUser` (`GET /api/profile`) → `useAuthStore` → page redirect.

**Session lifecycle.**

```mermaid
sequenceDiagram
  participant T as Browser tab
  participant S as supabase-js
  participant P as AuthProvider
  participant R as /api/auth/session
  participant Z as useAuthStore
  T->>S: page load
  S-->>P: SIGNED_IN (stored session)
  P->>R: sync cookie
  P->>Z: setLoading(true), setUser(new object), setLoading(false)
  P->>S: initialize(): getSession, getUser
  Note over P,Z: user already stored, so it is kept
  T->>S: tab becomes visible again
  S-->>P: SIGNED_IN
  P->>R: sync cookie
  Note over P,Z: same account, so the page is left alone
```

Pages show a skeleton while `isLoading`, and their loading effects depend on the `user` object. So every `setUser` with a new object reloads the page's data and discards unsaved edits. `lib/authEvents.ts` therefore keeps the stored user when the account and email are unchanged.

**Mark a country.**

```mermaid
sequenceDiagram
  participant A as WorldAtlas
  participant M as /map
  participant S as useMapStore
  participant C as MapCloudSync
  participant D as map_states
  A->>M: handleMapCountryClick
  M->>S: setCountryColor, setCountryLabel, addVisitedCountry
  S->>S: persist to localStorage
  M->>M: findCountryStamp, show reveal banner
  S-->>C: subscribe, 900 ms debounce
  C->>D: saveCloudMapState (upsert)
  Note over C,D: On load the newer lastUpdated wins, if this user owns the local copy
```

The banner links to `/passport?stamp=<id>`. Passport, dashboard, profile, audit, friends, journal and companion all read the same store.

**Save a journal entry.** `/journal` `saveCurrentJournalEntry` (needs a visited country and a mood) → `createJournalEntry` or `updateJournalEntry` → `/api/journal` validates dates, images and Instagram URLs, then encodes the payload → `journal_entries` (retries without newer columns on older schemas) → form resets, saved notice shows. The scrapbook board is not part of the saved entry.

**Import a trip.** `ImportTripModal` → `createTripImportDraft` → `parseTripItinerary` (local, no AI) → `handleTripImported` adds scrapbook pages, fills the form, and calls `appendImportedTripToStorage` for the companion. The user then marks missing countries and saves.

**Connect Canva.** `connectCanva` → `/api/canva/oauth/start` (PKCE verifier and state in the `canva-oauth` cookie) → Canva → `/api/canva/oauth/callback` checks state and exchanges the code → signed in: `saveCanvaConnection` encrypts tokens into `canva_connections`; demo or localhost: encrypted refresh token in the `canva-local-connection` cookie. `getValidCanvaAccessToken` refreshes when needed.

**Import from Canva.** `openCanvaModal` → `/api/canva/designs` → `importCanvaDesign` → create export → poll → data URLs (max 8 pages, 12 MB) → `createCanvaImportPages` → saved with the entry in `canva_pages`.

**Export HTML.** `downloadStandaloneHtml` → `createStandaloneJournalHtml` → browser download. No server involvement. Implemented separately in `/journal` and `/journal/entries`.

**Share and comment.** `saveEntryShares` → `POST /api/journal/share` → `replaceJournalShares` → `journal_shares`. The recipient opens `/journal/entries` → `loadSharedJournalEntries` → `createJournalComment` → `canCommentOnJournalEntry`.

**Publish to the demo.** `/journal/entries` → `POST /api/demo/publish` (publisher only) → copies the entry, and for shared entries its comments, into `demo_journal_entries` or `demo_shared_journal_entries` → anyone can read them through `GET /api/demo/publish`. The copy is independent: editing or deleting the original does not change it.

**Friend request.** `/friends` `sendFriendRequest` → `POST /api/friends/request` → `loadProfileByEmail`, `findExistingFriendship` → `friendships` → `refreshFriends`. The lookup checks the address against Supabase Auth, not just the profile row. An unknown email, or someone who blocked you, returns a generic 202 with no `data`.

**Companion chat.** `TravelCompanionPage` loads entries (API), scrapbook and trips (`localStorage`) and countries (`useMapStore`) → `buildTravelCompanionContext` → `sendMessage` → `buildArchiveSnapshot` → `/api/ai/companion` → optional `/api/ai/polish` → message. If no AI reply: `handleJournalEntryInteraction`, then `generateCompanionReply`. `saveJournalDraft` → `createJournalEntry`.

## 10. Where to look

| Changing… | Start with |
| --- | --- |
| Auth, sessions | `components/AuthProvider.tsx`, `lib/authEvents.ts`, `lib/safeRedirect.ts` (login and Canva return paths), `lib/supabase.ts`, `lib/server/auth.ts` |
| Map behavior | `store/mapStore.ts`, `app/map/page.tsx`, `components/MapCloudSync.tsx` |
| Cities or tiles | `components/maps/city/CityExplorer.tsx` (mostly city data; logic is at the end) |
| Entry fields | `types/index.ts`, `lib/journalService.ts`, `app/api/journal/route.ts`, `lib/journalCanvaPayload.ts`, `lib/server/journalSharing.ts` |
| Journal editor | `app/journal/page.tsx`: grep for the handler, do not read it whole |
| Archive, sharing UI | `app/journal/entries/page.tsx` |
| Scrapbook | `lib/canvas/scrapbook.ts`, `components/journal/canvas/ScrapbookCanvas.tsx` |
| Stamps | `data/stamps/countries.ts`, `lib/stamps/matching.ts`, `components/stamps/StampRenderer.tsx` |
| Friends, permissions | `lib/server/friendships.ts`, `lib/server/journalSharing.ts`, `supabase/friends.sql` |
| Companion | `hooks/chat/useTravelCompanionChat.ts`, `lib/ai/companionChatService.ts`, `app/api/ai/companion/route.ts` |
| Demo | `lib/demoMode.ts` |
| Analytics events | `lib/analytics/events.ts` |

## 11. Traps

- Country IDs are mixed: numeric world-atlas IDs from the map, alpha-2 codes from trip import, or names. Compare with `findCountryStamp` or the page's normalizers, never `===` across sources. `/passport` has its own copy of the matching rules.
- Rows may be snake_case or camelCase; pages read both.
- `/journal` and `/journal/entries` duplicate entry helpers and HTML export. Change both.
- `clampText` replaces every line break with a space. Do not use it on text whose lines matter.
- Entry images are data URLs inside the row, so a full entry can be several megabytes. Lists should ask for `summary=true`.
- `fetchJournalEntries` caps `limit` at 50. Without a limit it returns every full entry.
- Rate limits are per server process.
- `next dev` rewrites the generated blocks in `AGENTS.md`, which then shows up as a change.

## 12. Known issues and improvements

Audited 2026-12-24. Remove items as they are fixed; the other numbers stay the same, so there are gaps. **Tested** means reproduced on a local build with test accounts and an in-memory stand-in for Supabase; **read** means found in the code but not run.

**Needs a database step.** Rerun `base_tables_rls.sql` and `friends.sql` in every existing Supabase project. Until then, users can still change their own profile email directly (friend requests already ignore a false one), and a blocked person can still see or delete the block directly. Remove this note once it is done.

### Privacy

| # | Issue | Where | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 6 | **Publishing a shared entry to the demo publishes friends' comments** with their text, name, avatar and real user ID | `api/demo/publish` | Leave comments out, or replace the author and ask first | tested |
| 7 | **Published demo copies stay public** after the original is deleted. There is no unpublish action | `api/demo/publish` | Add a DELETE, and remove copies when the entry is deleted | tested |
| 8 | **The Canva edit link leaks in demo copies.** The field is blanked, but the link remains in the embedded metadata in `content` | `buildDemoEntryPayload` | Publish the decoded text only | tested |
| 9 | **Friend requests reveal who has an account.** Unknown emails get a generic 202; known ones return the profile | POST `api/friends/request` | Same response for both until accepted | tested |
| 10 | **Google Tag Manager ignores the privacy switch**. `/privacy` says it loads on every page, but the switch does not stop it | `app/layout.tsx`, `app/privacy` | Remove it, or load it only when analytics is on | read; container contents not checked |

### Wrong results

| # | Issue | Where | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 11 | **Friend comparison misses shared countries.** IDs are compared directly, so Japan as `392` and `JP` do not match. It can then suggest a country you have visited as your next trip | `compareCountryLists` in `/friends` and `/compare` | Compare by matched stamp ID | tested (`/friends`); `/compare` has the same code |
| 12 | **Returning from Canva always fails.** Canva signs with Ed25519; the code verifies with an RSA digest, which throws | `verifyCanvaReturnJwt` | Pass `null` as the digest for `EdDSA`; require the matching `kid` | tested against Canva's published key type, not a real return |
| 13 | **Canva errors are silent.** `/journal` never reads `?canva=` or `message`, so 12 goes unnoticed | `app/journal/page.tsx` | Show the message, then clear the URL | read |
| 14 | **Photo metadata shows up in the companion**, in caption ideas and in prompts | `normalizeJournalEntry` in `travelCompanionService.ts` | Decode the content first | tested |
| 15 | **Locked stamps can look unlocked** through `/passport?stamp=<id>`, which Travel Audit links to | `app/passport/page.tsx` | Highlight the target without adding it to the unlocked list | read |
| 16 | **Travel Audit and Travel Circle see at most 50 entries**, so older stories count as gaps | `/compare`, `/friends` | Page through results as `/map` does, or add a counts endpoint | read |
| 17 | **Connecting Canva on localhost switches you to demo mode** | `api/canva/oauth/start` | Use the demo path only with the demo cookie | read |
| 18 | **Saving can get stuck.** If the request itself fails (offline, or a non-JSON error page), nothing resets the saving state | `saveCurrentJournalEntry` in `/journal` | `try/catch/finally`, or return a result object from `journalService` | read |
| 19 | **A country marked while the cloud map loads can be lost.** The local copy is read before the request and compared after it | `startSync` in `MapCloudSync.tsx` | Read local state after the request | read |

### Speed

| # | Issue | Where | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 20 | **Dashboard, Profile and Companion download every full entry**, images included; Profile only needs a count. Because of 2 it happens at least twice: five test entries with one 300 KB photo each cost 1.5 MB per request, and the dashboard made four | `fetchJournalEntries()` with no options | `summary: true`, a limit, and the returned `count` | tested |
| 22 | **Travel Circle makes one request per entry** to find shares, up to 50, each verifying the session again | `fetchSharedJournalContext` in `/friends` | One endpoint for all outgoing shares | tested (20 requests for 5 entries) |
| 23 | **Editing a Canva entry stores its pages twice**, in `canva_pages` and in `content`. A 200 KB page grew `content` from 288 to 200,325 characters | PATCH `api/journal` | Leave `pages` out of the payload when the columns exist, as POST does | tested |
| 24 | **Search loads the full content of every entry** | GET `api/journal`, `loadSharedJournalEntries` | Store plain text separately and search in Postgres | read |

### Robustness and upkeep

| # | Issue | Where | Fix | Evidence |
| --- | --- | --- | --- | --- |
| 25 | **Editing skips limits that creating applies.** A 5,000-character title and 300 tags were accepted | PATCH `api/journal` | Share one validator | tested |
| 26 | **Invalid JSON returns an empty 500**, and body size and field lengths are unchecked | `api/profile`; also `api/auth/session` | Use `readJsonBody` and `clampText` | tested (`api/profile`) |
| 27 | **Replacing shares is not atomic.** If the insert fails after the delete, all shares are gone | `replaceJournalShares` | A Postgres function, or add before removing | read |
| 28 | **OpenAI calls have no server timeout** | `api/ai/*` | `AbortSignal.timeout` | read |
| 29 | **Sign-in forgets where you were going.** Pages redirect to `/login` without `from`, and login defaults to `/` | page guards | Pass `from`; default to `/dashboard` | read |
| 30 | **The database cannot be rebuilt from the repo.** `profiles` and `journal_entries` have no SQL | `supabase/` | Commit their definitions; consider Supabase migrations | read |
| 31 | **No error page.** An uncaught render error shows the Next.js default | `src/app` | Add `error.tsx` and `global-error.tsx` | read |
| 32 | **Few tests, and none run on pull requests.** Tests cover analytics, shared access, account deletion, friend requests and blocking, sign-in events, redirects and draft polishing; the only workflow is the weekly upkeep | repo | Run lint, types, tests and build on PRs; add a test with each fix, starting with 11 | read |
| 33 | **Content Security Policy is loose**: `unsafe-eval`, `localhost` and unused Instagram API hosts in production | `next.config.ts` | Make them development-only or remove them | read |
| 34 | **Unused code and packages**: the files in [section 4](#4-component-dependencies), `@tanstack/react-query`, `topojson-client`, and `konva` with `react-konva` once `ScratchLayer.tsx` goes | `package.json`, `src` | Remove | read |
| 35 | **The seed script contains a personal email address** (`SHARE_WITH_EMAIL`), in a repo that may be public | `scripts/seed-demo-traveler.mjs` | Read it from an environment variable | read |
| 36 | **Companion drafts written without OpenAI can ignore the user's details.** Given "Kyoto and Nara, fed the deer", the draft listed entry titles ("Kyoto 1") as places and left out Nara and the deer | `services/ai/travelCompanionService.ts` | Take places from the user's message first, and stop treating entry titles as places | tested |

**Missing features:** disconnect Canva, block someone, delete a comment, remove a city pin (`removeCountryCity` has no UI), and back up the scrapbook board, which exists only in one browser.

**Docs:** `.env.local.example` is git-ignored, so a fresh clone lacks it. DEVELOPMENT.md says city pins can be removed.
