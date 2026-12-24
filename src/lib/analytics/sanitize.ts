// Last privacy checkpoint before an event leaves the browser (PostHog's
// `before_send`). URLs can hold entry ids, friend ids, and auth tokens, so
// query strings and fragments are always removed.
import type { CaptureResult } from 'posthog-js';
import { isAnalyticsEvent, pickEventProperties } from '@/lib/analytics/events';

const ALLOWED_POSTHOG_EVENTS = new Set(['$pageview', '$pageleave', '$identify']);
// Page titles can carry content, and a time zone is a rough location.
const DROPPED_KEYS = new Set(['title', '$timezone', '$timezone_offset']);
const URL_KEY = /url|referrer|href/i;
const CLICK_ID_KEY = /(clid|clkid|gclsrc|gad_source|gbraid|wbraid|mc_cid|li_fat_id|igshid|rdt_cid|epik|_kx|sccid)$/i;

export function sanitizeUrl(value: string, ownOrigin: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return url.protocol;
    // Another site's path can be private too; the domain answers "where from?".
    return url.origin === ownOrigin ? `${url.origin}${url.pathname}` : url.origin;
  } catch {
    return value.split(/[?#]/)[0];
  }
}

function sanitizeProperties(properties: Record<string, unknown>, ownOrigin: string): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties)
      .filter(([key]) => !DROPPED_KEYS.has(key) && !CLICK_ID_KEY.test(key))
      .map(([key, value]) => {
        if (typeof value === 'string' && URL_KEY.test(key)) {
          return [key, sanitizeUrl(value, ownOrigin)];
        }

        if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
          return [key, sanitizeProperties(value as Record<string, unknown>, ownOrigin)];
        }

        return [key, value];
      })
  );
}

export function sanitizeEvent(
  capture: CaptureResult | null,
  { isDemo, ownOrigin }: { isDemo: boolean; ownOrigin: string }
): CaptureResult | null {
  if (!capture) return null;

  const isProductEvent = isAnalyticsEvent(capture.event);
  if (!isProductEvent && !ALLOWED_POSTHOG_EVENTS.has(capture.event)) return null;

  let properties = capture.properties;

  if (isAnalyticsEvent(capture.event)) {
    // PostHog's own metadata starts with "$" (plus a few bare SDK keys); every
    // other key must be declared in the event catalog.
    const sdkProperties = Object.entries(properties).filter(
      ([key]) => key.startsWith('$') || key.startsWith('utm_') || key === 'token' || key === 'distinct_id'
    );
    properties = {
      ...Object.fromEntries(sdkProperties),
      ...pickEventProperties(capture.event, properties),
    };
  }

  return {
    ...capture,
    properties: {
      ...sanitizeProperties(properties, ownOrigin),
      is_demo: isDemo,
      // Stops PostHog from adding IP-derived city and coordinates.
      $geoip_disable: true,
    },
    ...(capture.$set ? { $set: sanitizeProperties(capture.$set, ownOrigin) } : {}),
    ...(capture.$set_once ? { $set_once: sanitizeProperties(capture.$set_once, ownOrigin) } : {}),
  };
}
