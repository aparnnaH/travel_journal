# Feature Index

Read only the section for the feature you are changing. Architecture, API guards, tables and traps: [PROJECT_MAP.md](PROJECT_MAP.md). Known bugs are numbered in its [section 12](PROJECT_MAP.md#12-known-issues-and-improvements); **Issues** lines below point there.

Paths are relative to `src/` unless they start with `supabase/`.

## Shared data at a glance

A change to a row's source can affect every feature marked in it.

| Source | Map | Journal | Passport | Audit | Travel Circle | Companion | Dashboard | Profile |
| --- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| `useMapStore` / `map_states` | writes | reads, writes | reads | reads | reads | reads | reads | reads |
| `journal_entries` | reads | writes | | reads | reads | reads, writes | reads | reads |
| Stamp catalog and matching | reads | trip import | reads | reads | reads | reads | | |
| `friendships` | | reads | | reads | writes | | reads, accepts | |
| `journal_shares` | | writes | | | reads | | | |
| Scrapbook and trips in `localStorage` | | writes | | | | reads | | |

Travel Circle also reads friends' `map_states`, through `/api/friends/countries`.

## Authentication and sessions

- **Routes:** `/login`, `/signup`, `/forgot-password`, `/reset-password`
- **Components:** `components/AuthProvider.tsx` (event handling in `lib/authEvents.ts`, redirect paths in `lib/safeRedirect.ts`), `components/layout/AppHeader.tsx` (sign-out)
- **State:** `store/authStore.ts`
- **Services / API:** `lib/supabase.ts`; `/api/auth/session`; `lib/server/auth.ts`, `lib/supabaseAdmin.ts`
- **Tables:** Supabase Auth, `profiles`
- **External:** Supabase Auth
- **Affects:** everything. `getFriendRouteContext` in `lib/server/friendships.ts` duplicates the token check, so change both.
- **Issues:** 29

## Profile

- **Route:** `/profile`
- **Components:** `app/profile/page.tsx`, `components/profile/DeleteAccountCard.tsx`
- **State:** `useAuthStore`, `useMapStore` (counts)
- **Services / API:** `lib/profileService.ts`; `/api/profile`; `lib/accountService.ts`, `/api/account`, `lib/server/accountDeletion.ts` (deletes from every user table); `updateUserMetadata` in `lib/supabase.ts`
- **Tables:** `profiles`
- **Affects:** header avatar, friend lists, share recipients, comment authors, friend lookup by email
- **Issues:** 20, 26

## Dashboard

- **Route:** `/dashboard`
- **Components:** `app/dashboard/page.tsx`
- **State:** `useMapStore`, `useAuthStore`
- **Services / API:** `fetchJournalEntries`, `fetchFriends`, `updateFriendRequest`
- **Tables:** `journal_entries`, `friendships`, `map_states` (through the store)
- **Affects:** nothing downstream; it breaks when those services change shape
- **Issues:** 20

## Travel map and Country Explorer

- **Route:** `/map`
- **Components:** `app/map/page.tsx`, `components/maps/world/WorldAtlas.tsx`, `components/maps/city/CityExplorer.tsx`, `components/MapCloudSync.tsx`
- **State:** `store/mapStore.ts` (persisted)
- **Hooks:** `hooks/useTouchMap.ts` (touch zoom and drag, shared with the landing map), `hooks/useMediaQuery.ts`
- **Services / API:** `lib/mapStateService.ts` (direct Supabase, no API route); `fetchJournalEntries` for highlights; `lib/stamps/matching.ts`
- **Tables:** `map_states`; reads `journal_entries`
- **External:** jsDelivr world-atlas, OpenStreetMap tiles
- **Affects:** passport unlocks, the journal country picker (only visited countries can be saved), Travel Audit, friend comparison, companion context, dashboard and profile counts
- **New map field:** `ScratchMapState` in `types/index.ts`, `createEmptyMapState` and `selectPersistedMapState`, both mappers in `mapStateService.ts`, `supabase/map_states.sql`, `readDemoMapState` in `lib/demoMode.ts`
- **Issues:** 19

## Journal entries

- **Routes:** `/journal` (create, edit), `/journal/entries` (browse, search, share, comment)
- **Components:** `app/journal/page.tsx`, `app/journal/entries/page.tsx`, `components/journal/JournalMoodPicker.tsx`, `components/journal/InstagramEmbed.tsx`
- **State:** page-local; `useMapStore` for visited countries
- **Services / API:** `lib/journalService.ts`; `/api/journal`; helpers `lib/journalCanvaPayload.ts`, `lib/journalDates.ts`, `lib/journalFavorites.ts`, `lib/journalMoods.ts`, `lib/instagramEmbeds.ts`
- **Tables:** `journal_entries`; delete also clears `journal_shares` and `journal_share_comments`
- **External:** Instagram iframes
- **Affects:** Country Explorer highlights, Travel Audit gaps, companion context, shared entries (mapped separately in `lib/server/journalSharing.ts`), dashboard, demo publishing, HTML export
- **Favorites** are tags, not a column
- **Issues:** 18, 20, 23, 24, 25

## Scrapbook canvas

- **Route:** `/journal`
- **Components:** `components/journal/canvas/ScrapbookCanvas.tsx`, `DraggableMemoryCard.tsx`, `RotatablePhoto.tsx`; `components/journal/scrapbook/PhotoTray.tsx`, `StickerLayer.tsx`, `PassportStampOverlay.tsx`
- **State:** `scrapbookPages` in `app/journal/page.tsx`; `hooks/journal-layout/JournalLayoutStore.ts`
- **Services / API:** `lib/canvas/scrapbook.ts` (model, `normalizeScrapbookPage`); no API
- **Tables:** none; device-local under `getScrapbookStorageKey`
- **External:** `react-moveable`, `@dnd-kit`
- **Affects:** companion memories, Memory Keeper context, trip and Canva imports, demo seed. Keep `normalizeScrapbookPage` able to read old boards.

## Trip import

- **Route:** `/journal` (modal)
- **Components:** `components/import/ImportTripModal.tsx`, `ParsedTimelineView.tsx`, `TripPreviewCard.tsx`, `AITripSummary.tsx`
- **State:** page-local, plus imported-trip history in `lib/ai/storage.ts`
- **Services / API:** `services/import/tripImportService.ts`, `lib/trip-parser/index.ts`; fully local
- **Tables:** none until the entry is saved
- **Affects:** journal form, scrapbook pages, companion context, map (`markImportedCountryVisited`)

## Canva

- **Route:** `/journal` (modal)
- **Components:** `app/journal/page.tsx` (`openCanvaModal`, `importCanvaDesign`, `createCanvaJournalPage`)
- **Services / API:** `lib/canvaService.ts`, `services/import/canvaImportService.ts`; `/api/canva/*`; `lib/server/canva.ts`
- **Tables:** `canva_connections`; `canva_*` columns on `journal_entries`
- **External:** Canva Connect API
- **Affects:** entry covers and previews, HTML export, scrapbook pages, demo cookies (local hosts use the demo connection path)
- **Issues:** 12, 13, 17, 23

## HTML export

- **Routes:** `/journal`, `/journal/entries`
- **Components:** `createStandaloneJournalHtml` and `downloadStandaloneHtml`, one copy in each page
- **Services / API:** none
- **External:** Instagram `embed.js`, loaded by the exported file
- **Affects:** nothing; must follow new entry fields. Escape every value with `escapeHtml`.

## Sharing and comments

- **Routes:** `/journal`, `/journal/entries`, `/friends` (previews)
- **Components:** share and comment panels inside those pages
- **Services / API:** `fetchJournalEntryShares`, `saveJournalEntryShares`, `fetchSharedJournalEntries`, `fetchJournalComments`, `createJournalComment` in `lib/journalService.ts`; `/api/journal/share`, `/shared`, `/comments`; `lib/server/journalSharing.ts`
- **Tables:** `journal_shares`, `journal_share_comments`; reads `friendships`, `profiles`, `journal_entries`
- **Affects:** Travel Circle previews. Permission changes must land in both `journalSharing.ts` and `supabase/friends.sql`.
- **Issues:** 22, 24, 27

## Travel Circle

- **Route:** `/friends`
- **Components:** `app/friends/page.tsx` (all sections inline)
- **State:** page-local; `useMapStore` for comparison
- **Services / API:** `lib/friendService.ts`; `/api/friends`, `/request`, `/countries`, `/[friendshipId]`; `lib/server/friendships.ts`
- **Tables:** `friendships`, `profiles`; reads `map_states`
- **Affects:** who can receive and read shares, Travel Audit friend comparison, dashboard requests
- **Issues:** 9, 11, 16, 22

## Passport

- **Route:** `/passport`
- **Components:** `app/passport/page.tsx` (computes unlocks), `components/passport/PassportPage.tsx`, `components/stamps/*`
- **State:** derived from `useMapStore`; nothing stored
- **Services / API:** `data/stamps/countries.ts` (`COUNTRY_STAMPS`), `data/stamps/atlasCountries.ts`, `lib/stamps/*`; no API
- **Tables:** none directly
- **External:** `react-pageflip`; artwork in `public/stamps`
- **Affects:** map reveal banner, Travel Audit, Travel Circle stamps and regions, companion, trip parser. Matching changes go in both `lib/stamps/matching.ts` and `app/passport/page.tsx`.
- **Issues:** 15

## Travel Audit

- **Route:** `/compare`
- **Components:** `app/compare/page.tsx`
- **State:** `useMapStore`
- **Services / API:** `lib/stamps/passportMapComparison.ts`, `fetchFriendCountrySnapshots`, `fetchJournalEntries`
- **Tables:** `journal_entries`, `friendships`, friends' `map_states`
- **Affects:** nothing downstream; links to `/friends?friendId=` and `/passport?stamp=`
- **Issues:** 11, 15, 16

## AI companion

- **Routes:** `/companion`, `/ai-companion`
- **Components:** `components/ai/TravelCompanionPage.tsx`, `components/chat/ChatPanel.tsx`, `components/ai/*Card.tsx`
- **State:** `hooks/chat/useTravelCompanionChat.ts`; `useMapStore`
- **Services / API:** `services/ai/travelCompanionService.ts` (context, local replies), `lib/ai/companionChatService.ts`, `lib/ai/journalPolishService.ts`, `lib/ai/storage.ts`; `/api/ai/companion`, `/api/ai/polish`
- **Tables:** `journal_entries`
- **External:** OpenAI (optional), jsDelivr for country names
- **Affects:** creates journal entries. The `### <Country> Journal Draft` heading is a contract: `extractJournalDraftFromReply` needs it to offer saving, so keep it in the server prompt.
- **Issues:** 14, 20, 28, 36

## Memory Keeper

- **Route:** `/journal`
- **Components:** `components/memory/MemoryKeeperCard.tsx`
- **Services / API:** `services/memoryKeeperService.ts` (shared by client and server), `lib/ai/memoryKeeperClient.ts`; `/api/ai/memory-keeper`
- **Tables:** none
- **External:** OpenAI (optional)
- **Affects:** the journal draft only
- **Issues:** 28

## Demo mode

- **Routes:** `/demo`, `/demo/friend-request`
- **Components:** `components/demo/DemoModeBanner.tsx`
- **State:** `lib/demoMode.ts` (seed data and browser storage)
- **Services / API:** branches in the journal, friend and profile services; `/api/demo/publish`, `/api/demo/session`; `lib/server/demoCloudGuard.ts`
- **Tables:** `demo_journal_entries`, `demo_shared_journal_entries`
- **Affects:** all signed-in features. Check new ones in demo mode as well.
- **Upkeep:** `scripts/check-demo-instagram.mjs` checks the demo's Instagram posts weekly. If demo links move to another file, update its `SOURCE_FILES`.
- **Issues:** 6, 7, 8, 17

## Analytics

- **Route:** `/privacy` (the privacy policy; update it when stored data or outside services change)
- **Components:** `components/analytics/AnalyticsProvider.tsx` (identity; mounted in `app/layout.tsx`), `AnalyticsPreferences.tsx`
- **Hooks:** `hooks/analytics/`
- **Logic:** `lib/analytics/` (`events.ts` is the event catalog)
- **External:** PostHog
- **Affects:** `track()` is called from auth, map, passport, journal, archive, Travel Circle, dashboard, companion and Memory Keeper. Keep calls after the action succeeds.
- **Details:** [ANALYTICS.md](ANALYTICS.md)
- **Issues:** 10
