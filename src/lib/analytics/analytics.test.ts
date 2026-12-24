import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CaptureResult } from 'posthog-js';
import { DASHBOARDS } from '../../../scripts/posthog/dashboards.mjs';
import { ANALYTICS_CONSENT_STORAGE_KEY } from './consent';
import { isAnalyticsEvent, pickEventProperties } from './events';
import { sanitizeEvent, sanitizeUrl } from './sanitize';

const ORIGIN = 'https://journal.example';
const capture = (event: string, properties: Record<string, unknown>, extra = {}) =>
  ({ uuid: 'u', event, properties, ...extra }) as CaptureResult;
const sanitize = (result: CaptureResult) => sanitizeEvent(result, { isDemo: false, ownOrigin: ORIGIN });

describe('event catalog', () => {
  it('drops undeclared properties and values', () => {
    expect(
      pickEventProperties('journal_entry_created', { source: 'workspace', has_photos: true, title: 'Secret trip', has_canva_pages: 'yes' })
    ).toEqual({ source: 'workspace', has_photos: true });
    expect(pickEventProperties('action_failed', { action: 'someone@example.com' })).toEqual({});
  });

  it('does not treat inherited names as events', () => {
    expect(isAnalyticsEvent('toString')).toBe(false);
  });
});

describe('sanitizeEvent', () => {
  it('removes ids and tokens from own URLs, and paths from other sites', () => {
    expect(sanitizeUrl(`${ORIGIN}/friends?friendId=abc#access_token=xyz`, ORIGIN)).toBe(`${ORIGIN}/friends`);
    expect(sanitizeUrl('https://mail.example/inbox/private-thread?q=1', ORIGIN)).toBe('https://mail.example');
    expect(sanitizeUrl('$direct', ORIGIN)).toBe('$direct');
  });

  it('cleans nested person properties, titles, and ad click ids', () => {
    const result = sanitize(
      capture(
        '$pageview',
        { $current_url: `${ORIGIN}/journal/entries?entryId=1`, title: 'x', $timezone: 'Europe/Paris', gclid: '1', $set: { $current_url: `${ORIGIN}/a?b=1` } },
        { $set_once: { $initial_referrer: 'https://mail.example/private', $initial_fbclid: '2' } }
      )
    );

    expect(result?.properties).toMatchObject({ $current_url: `${ORIGIN}/journal/entries`, $set: { $current_url: `${ORIGIN}/a` } });
    expect(result?.properties).not.toHaveProperty('title');
    expect(result?.properties).not.toHaveProperty('gclid');
    expect(result?.properties).not.toHaveProperty('$timezone');
    expect(result?.$set_once).toEqual({ $initial_referrer: 'https://mail.example' });
  });

  it('turns off location lookup and labels demo traffic', () => {
    expect(sanitizeEvent(capture('$pageview', {}), { isDemo: true, ownOrigin: ORIGIN })?.properties).toMatchObject({
      $geoip_disable: true,
      is_demo: true,
    });
  });

  it('blocks events outside the allowlist', () => {
    expect(sanitize(capture('$autocapture', {}))).toBeNull();
    expect(sanitize(capture('$snapshot', {}))).toBeNull();
  });

  it('keeps SDK metadata but strips undeclared product properties', () => {
    const result = sanitize(capture('map_opened', { token: 't', distinct_id: 'd', $browser: 'Safari', country: 'FR' }));
    expect(result?.properties).toMatchObject({ token: 't', distinct_id: 'd', $browser: 'Safari' });
    expect(result?.properties).not.toHaveProperty('country');
  });
});

describe('client', () => {
  const calls: string[] = [];
  const state = { distinctId: 'anon', identified: false, optedOut: false };
  const posthog = {
    init: vi.fn((_token: string, config: { loaded: () => void }) => {
      calls.push('init');
      config.loaded();
    }),
    get_property: () => (state.identified ? 'identified' : 'anonymous'),
    get_distinct_id: () => state.distinctId,
    identify: vi.fn((id: string) => {
      calls.push(`identify:${id}`);
      Object.assign(state, { distinctId: id, identified: true });
    }),
    reset: vi.fn(() => {
      calls.push('reset');
      Object.assign(state, { distinctId: 'anon-2', identified: false, optedOut: false });
    }),
    capture: vi.fn((event: string) => {
      calls.push(`capture:${event}`);
    }),
    has_opted_out_capturing: () => state.optedOut,
    opt_out_capturing: vi.fn(() => {
      calls.push('opt_out');
      state.optedOut = true;
    }),
    opt_in_capturing: vi.fn(() => {
      calls.push('opt_in');
      state.optedOut = false;
    }),
  };

  async function load({ consent = 'granted', token = 'phc_test', doNotTrack = null as string | null } = {}) {
    const storage = new Map<string, string>(consent ? [[ANALYTICS_CONSENT_STORAGE_KEY, consent]] : []);
    const localStorage = {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => void storage.set(key, value),
    };
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN', token);
    vi.stubGlobal('navigator', { doNotTrack });
    vi.stubGlobal('window', { localStorage, sessionStorage: localStorage, location: { origin: ORIGIN } });
    vi.stubGlobal('document', { cookie: '' });
    vi.resetModules();
    vi.doMock('posthog-js', () => ({ default: posthog }));
    return import('./index');
  }

  const settle = () => vi.waitFor(() => expect(calls).toContain('init'));
  const settleIdle = () => new Promise((resolve) => setTimeout(resolve, 30));

  beforeEach(() => {
    calls.length = 0;
    Object.assign(state, { distinctId: 'anon', identified: false, optedOut: false });
  });

  it.each([
    ['the visitor opted out', { consent: 'denied' }],
    ['no token is set', { token: '' }],
    ['Do Not Track is on', { doNotTrack: '1' }],
  ])('never loads PostHog when %s', async (_name, options) => {
    const analytics = await load(options);
    analytics.setAnalyticsUser('user-a');
    analytics.track('map_opened');
    await settleIdle();
    expect(calls).toEqual([]);
  });

  it('runs without asking the visitor anything', async () => {
    const analytics = await load({ consent: '' });
    analytics.setAnalyticsUser(null);
    analytics.track('map_opened');
    await settle();
    expect(calls).toEqual(['init', 'capture:map_opened']);
  });

  it('identifies before sending queued events', async () => {
    const analytics = await load();
    analytics.track('map_opened');
    analytics.setAnalyticsUser('user-a');
    await settle();
    expect(calls).toEqual(['init', 'identify:user-a', 'capture:map_opened']);
  });

  it('identifies once and resets between accounts', async () => {
    const analytics = await load();
    analytics.setAnalyticsUser('user-a');
    await settle();
    analytics.setAnalyticsUser('user-a');
    analytics.setAnalyticsUser('user-b');
    expect(calls).toEqual(['init', 'identify:user-a', 'reset', 'identify:user-b']);
  });

  it('clears a previous identity left in the browser', async () => {
    Object.assign(state, { distinctId: 'user-a', identified: true });
    const analytics = await load();
    analytics.setAnalyticsUser(null);
    await settle();
    expect(calls).toEqual(['init', 'reset']);
  });

  it('records a chosen logout before the reset, exactly once', async () => {
    const analytics = await load();
    analytics.setAnalyticsUser('user-a');
    await settle();
    analytics.markLogoutRequested();
    analytics.setAnalyticsUser(null);
    analytics.setAnalyticsUser(null);
    expect(calls.slice(2)).toEqual(['capture:user_logged_out', 'reset']);
  });

  it('does not count an expired session as a logout', async () => {
    const analytics = await load();
    analytics.setAnalyticsUser('user-a');
    await settle();
    analytics.setAnalyticsUser(null);
    expect(calls.slice(2)).toEqual(['reset']);
  });

  it('stops on opt-out and re-identifies when turned back on', async () => {
    const analytics = await load();
    analytics.setAnalyticsUser('user-a');
    await settle();
    analytics.setConsentStatus('denied');
    analytics.syncAnalyticsConsent();
    analytics.track('map_opened');
    expect(calls.slice(2)).toEqual(['reset', 'opt_out']);
    analytics.setConsentStatus('granted');
    analytics.syncAnalyticsConsent();
    expect(calls.slice(4)).toEqual(['opt_in', 'identify:user-a']);
  });

  it('never throws when PostHog does', async () => {
    const analytics = await load();
    analytics.setAnalyticsUser('user-a');
    await settle();
    posthog.capture.mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    expect(() => analytics.track('map_opened')).not.toThrow();
  });
});

describe('dashboards', () => {
  it('only reference events the app sends', () => {
    const names = JSON.stringify(DASHBOARDS).match(/"event":"[^"]+"/g)!.map((match) => match.slice(9, -1));
    const builtIn = new Set(['$pageview', '$identify']);
    expect(names.filter((name) => !builtIn.has(name) && !isAnalyticsEvent(name))).toEqual([]);
  });
});
