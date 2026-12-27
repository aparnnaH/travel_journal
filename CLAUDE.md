# Claude Instructions

Follow the repository instructions in [AGENTS.md](AGENTS.md):

@AGENTS.md

## Project

Travel Journal: a scratch map of visited countries, Canva-backed journal entries, passport stamps, friend sharing ("Travel Circle") and an AI companion.

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Supabase, Zustand. OpenAI and Canva are optional.

## Finding your way

1. Read the matching section of [docs/FEATURE_INDEX.md](docs/FEATURE_INDEX.md): files, tables, affected features.
2. If you need flows, API guards, schema or known bugs, read only that section of [docs/PROJECT_MAP.md](docs/PROJECT_MAP.md).
3. Then open the listed files. Do not read all the docs or explore the whole repo first.

Grep for the function and read a range in these files; never read them whole: `src/app/journal/page.tsx`, `src/app/journal/entries/page.tsx`, `src/components/maps/city/CityExplorer.tsx`, `src/services/ai/travelCompanionService.ts`, `src/app/friends/page.tsx`.

## Conventions

- Pages are client components. They call `src/lib/*Service.ts`, which call `/api/*`. Only map state goes from the browser straight to Supabase.
- API routes use the service role and bypass RLS. Start with `getAuthenticatedRouteContext` or `getFriendRouteContext`, check ownership, and return `{ success, data, error }`.
- Never import `src/lib/server/*` or `src/lib/supabaseAdmin.ts` into client code.
- New journal, friend and profile service functions need a demo-mode branch (`isDemoMode()`). Cloud writes also call `rejectSeededDemoCloudWrite`.
- Read entry content with `decodeJournalContentWithCanva`, and keep the embedded metadata when writing.
- Match countries with `findCountryStamp`; IDs come in several formats.
- AI and Canva features must still work, or fail clearly, when their keys are missing.
- New browser-side hosts go in the Content Security Policy in `next.config.ts`.
- Schema changes are hand-run SQL files in `supabase/`, with RLS enabled.
- Analytics goes through `track()` from `@/lib/analytics`, after the action succeeds. Declare events in `events.ts`; never send personal or travel data. See [docs/ANALYTICS.md](docs/ANALYTICS.md).
- New user data or outside services also go in `deleteAccount` (`lib/server/accountDeletion.ts`) and the policy at `src/app/privacy/page.tsx`.
- Use local state by default, and Zustand only for state shared across routes.

## Commands

```bash
npm run dev
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Tests cover analytics, shared-entry access, account deletion, friend requests and blocking, auth events, redirect paths and draft polishing only. Lint and type-check changed code, run a build for route or API changes, and check UI changes in the browser.

When routes, tables, stores or feature ownership change, update the two docs above in the same change.
