# Project Map

Navigation aid for the codebase, verified against the source on 2026-12-24.
Per-feature files and blast radius: [FEATURE_INDEX.md](FEATURE_INDEX.md). Setup and env vars: [README.md](../README.md). Narrative background: [DEVELOPMENT.md](../DEVELOPMENT.md).

Contents: [1 Architecture](#1-architecture) · [2 Directories](#2-directories) · [3 Pages](#3-pages) · [4 Components](#4-component-dependencies) · [5 API](#5-api-reference) · [6 Database](#6-database) · [7 State](#7-state-and-storage) · [8 Integrations](#8-external-integrations) · [9 Flows](#9-end-to-end-flows) · [10 Where to look](#10-where-to-look) · [11 Gotchas](#11-gotchas-and-known-inconsistencies)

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
| `src/store`, `src/hooks` | Zustand stores, companion chat hook, scrapbook tool store |
| `src/data/stamps` | Atlas country list and stamp catalog |
| `src/types` | Shared types (`index.ts` is the core vocabulary) |
| `supabase` | Hand-run SQL; there is no migration tool |
| `scripts/seed-demo-traveler.mjs` | Seeds a real demo account (`npm run seed:demo-traveler`) |
| `scripts/setup-posthog-dashboards.mjs` | Creates the PostHog dashboards (`npm run analytics:dashboards`) |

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
| `/journal` | yes | workspace (5,350 lines) | `editEntryId` |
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

Unused (nothing imports them): `components/map/ScratchMap.tsx`, `components/maps/shared/MapShell.tsx`, `components/maps/world/ScratchLayer.tsx`, `data/stamps/pipeline.ts`, `lib/instagramService.ts`, `lib/passportService.ts`. `Header` and `Footer` in `features/landing` are exported but not rendered.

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
| `/api/friends/[friendshipId]` | DELETE | F, D | Either participant |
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
| `profiles` | **not in repo**; RLS in `base_tables_rls.sql` | `id`, `email`, `display_name`, `avatar_url`, `created_at` |
| `journal_entries` | **not in repo**; extended by `canva_journal_entries.sql`, `journal_trip_dates.sql` | `country_id`, `title`, `content`, `mood`, `tags`, `canva_*`, `trip_*_date` |
| `map_states` | `map_states.sql` | One row per user; mirrors `ScratchMapState` |
| `friendships` | `friends.sql` | `pending`, `accepted`, `blocked`; unique per pair. Only the API can accept or block |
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

**Import from Canva.** `openCanvaModal` → `/api/canva/designs` → `importCanvaDesign` → create export → poll → data URLs (max 8 pages, 12 MB) → `createCanvaImportPages` → saved with the entry in `canva_pages`.

**Export HTML.** `downloadStandaloneHtml` → `createStandaloneJournalHtml` → browser download. No server involvement. Implemented separately in `/journal` and `/journal/entries`.

**Share and comment.** `saveEntryShares` → `POST /api/journal/share` → `replaceJournalShares` → `journal_shares`. The recipient opens `/journal/entries` → `loadSharedJournalEntries` → `createJournalComment` → `canCommentOnJournalEntry`.

**Friend request.** `/friends` `sendFriendRequest` → `POST /api/friends/request` → `loadProfileByEmail`, `findExistingFriendship` → `friendships` → `refreshFriends`. An unknown email returns a generic 202 with no `data`.

**Companion chat.** `TravelCompanionPage` loads entries (API), scrapbook and trips (`localStorage`) and countries (`useMapStore`) → `buildTravelCompanionContext` → `sendMessage` → `buildArchiveSnapshot` → `/api/ai/companion` → optional `/api/ai/polish` → message. If no AI reply: `handleJournalEntryInteraction`, then `generateCompanionReply`. `saveJournalDraft` → `createJournalEntry`.

## 10. Where to look

| Changing… | Start with |
| --- | --- |
| Auth, sessions | `components/AuthProvider.tsx`, `lib/supabase.ts`, `lib/server/auth.ts` |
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

## 11. Gotchas and known inconsistencies

Remove items as they are fixed.

**Bugs or risks**

- **Canva on localhost switches you to demo mode.** `/api/canva/oauth/start` sets the demo cookie on local hosts, after which other API calls return 403.
- **Locked stamps can look unlocked.** `/passport?stamp=<id>` displays the target as unlocked even if unvisited, and Travel Audit links locked goals that way.
- **Companion reads raw content.** `normalizeJournalEntry` does not decode the embedded payload, so metadata can leak into excerpts and prompts.
- **Travel Audit sees at most 50 entries.** It requests 200; the API caps at 50 and the page does not paginate.
- **Canva redirect results are ignored.** Routes return `?canva=` and `message`, but `/journal` never reads them, so OAuth errors are silent.

**Traps**

- Country IDs are mixed: numeric world-atlas IDs, alpha-2 codes, or names. Compare with `findCountryStamp` or the page's normalizers, never `===` across sources. `/passport` has its own copy of the matching rules.
- Rows may be snake_case or camelCase; pages read both.
- `/journal` and `/journal/entries` duplicate entry helpers and HTML export. Change both.
- Search and favorites filter in memory after loading all of a user's entries.
- Rate limits are per server process.
- `@tanstack/react-query` and `topojson-client` are installed but never imported.

**Docs that disagree with the code**

- README lists accept and block under `/api/friends/[friendshipId]`; that route only deletes. PATCH `/api/friends/request` handles both, and no UI calls `block`.
- README's API list omits auth, Canva, demo, memory-keeper and friend-countries routes; its SQL list omits the two demo tables.
- README says demo mode blocks Canva; it works through a browser cookie.
- README says to copy `.env.local.example`, but that file is git-ignored, so a fresh clone lacks it. `OPENAI_MEMORY_KEEPER_MODEL` is undocumented.
- DEVELOPMENT.md says city pins can be removed; `removeCountryCity` exists but no UI calls it.
