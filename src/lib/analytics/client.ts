// The only module that talks to PostHog. Everything here is safe to call at any
// time: without a project token, without consent, or if PostHog fails to load,
// calls do nothing and never throw into the UI.
import type { PostHog, PostHogConfig } from 'posthog-js';
import { getConsentStatus } from '@/lib/analytics/consent';
import { isAnalyticsEvent, pickEventProperties, type AnalyticsEvent, type TrackArguments } from '@/lib/analytics/events';
import { sanitizeEvent } from '@/lib/analytics/sanitize';
import { isDemoMode } from '@/lib/demoMode';

const PROJECT_TOKEN = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim() ?? '';
const API_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com';
const MAX_QUEUED_EVENTS = 50;

type QueuedEvent = { event: AnalyticsEvent; properties: Record<string, unknown>; timestamp: Date };

let client: PostHog | null = null;
let loading: Promise<void> | null = null;
let queue: QueuedEvent[] = [];
// undefined = auth has not resolved yet; null = signed out (or demo).
let currentUserId: string | null | undefined;
let logoutRequested = false;

export const isAnalyticsConfigured = () => PROJECT_TOKEN.length > 0;

const canCollect = () => isAnalyticsConfigured() && getConsentStatus() === 'granted';

// Analytics problems must never surface in the product.
function safely(action: () => void) {
  try {
    action();
  } catch (error) {
    if (process.env.NODE_ENV === 'development') {
      console.warn('Analytics call failed.', error);
    }
  }
}

function getIdentifiedUserId(posthog: PostHog) {
  return posthog.get_property('$user_state') === 'identified' ? posthog.get_distinct_id() : null;
}

// Moves PostHog to the current user. Resetting before a different identity keeps
// two accounts on one browser from being merged into one person.
function applyIdentity(posthog: PostHog) {
  if (currentUserId === undefined) return;

  const identifiedUserId = getIdentifiedUserId(posthog);
  if (identifiedUserId === currentUserId) return;
  if (identifiedUserId) posthog.reset();
  if (currentUserId) posthog.identify(currentUserId);
}

const config: Partial<PostHogConfig> = {
  api_host: API_HOST,
  defaults: '2026-08-30',
  // Page views follow Next.js client navigation through the History API.
  capture_pageview: 'history_change',
  capture_pageleave: true,
  person_profiles: 'identified_only',
  persistence: 'localStorage',
  // Only the typed events in the catalog are sent. Everything that could read
  // page content is off, and remote config cannot switch it back on.
  autocapture: false,
  rageclick: false,
  capture_dead_clicks: false,
  capture_heatmaps: false,
  capture_exceptions: false,
  capture_performance: false,
  disable_session_recording: true,
  disable_surveys: true,
  disable_product_tours: true,
  disable_conversations: true,
  disable_web_experiments: true,
  advanced_disable_flags: true,
  disable_external_dependency_loading: true,
  before_send: (capture) =>
    canCollect() ? sanitizeEvent(capture, { isDemo: isDemoMode(), ownOrigin: window.location.origin }) : null,
};

// Loads PostHog after consent, once auth has resolved. Waiting for auth means the
// first page view is never credited to whoever used this browser last.
function start() {
  if (client || loading || currentUserId === undefined || !canCollect()) return;

  loading = import('posthog-js')
    .then(({ default: posthog }) => {
      if (!canCollect()) return;

      safely(() => {
        posthog.init(PROJECT_TOKEN, { ...config, loaded: () => safely(() => applyIdentity(posthog)) });
        client = posthog;
        // Clears an opt-out PostHog remembers from an earlier withdrawal.
        if (posthog.has_opted_out_capturing()) posthog.opt_in_capturing({ captureEventName: false });
        queue.forEach(({ event, properties, timestamp }) => posthog.capture(event, properties, { timestamp }));
      });
    })
    .catch(() => {
      // Blocked or offline: the site carries on without analytics.
    })
    .finally(() => {
      queue = [];
      loading = null;
    });
}

// Applies a consent change made in the banner, on /privacy, or in another tab.
export function syncAnalyticsConsent() {
  if (canCollect()) {
    safely(() => {
      if (client?.has_opted_out_capturing()) {
        client.opt_in_capturing({ captureEventName: false });
        applyIdentity(client);
      }
    });
    start();
    return;
  }

  queue = [];
  safely(() => {
    if (client && !client.has_opted_out_capturing()) {
      client.reset(true);
      client.opt_out_capturing();
    }
  });
}

// Reports who is signed in. Pass only the internal Supabase user id, or null for
// signed-out and demo visitors.
export function setAnalyticsUser(userId: string | null) {
  const isLogout = logoutRequested && userId === null;
  if (userId === null) logoutRequested = false;

  // Must be captured before the reset, or it would belong to a new anonymous id.
  if (isLogout && currentUserId) track('user_logged_out');
  currentUserId = userId;

  if (client && canCollect()) {
    const posthog = client;
    safely(() => applyIdentity(posthog));
  }

  start();
}

// Marks the next sign-out as chosen by the user, so an expired session is not
// counted as a logout.
export function markLogoutRequested() {
  logoutRequested = true;
}

// Records a completed product action.
export function track<Event extends AnalyticsEvent>(event: Event, ...args: TrackArguments<Event>) {
  if (!isAnalyticsEvent(event) || !canCollect()) return;

  const properties = pickEventProperties(event, args[0]);

  if (client) {
    const posthog = client;
    safely(() => posthog.capture(event, properties));
    return;
  }

  if (queue.length < MAX_QUEUED_EVENTS) {
    queue.push({ event, properties, timestamp: new Date() });
  }
}

// Marking a country and unlocking its passport stamp are one user action.
export function trackCountryVisited(source: 'map' | 'trip_import', unlockedStamp: boolean) {
  track('country_marked_visited', { source });
  if (unlockedStamp) track('passport_stamp_collected');
}
