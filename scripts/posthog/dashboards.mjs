// Dashboard definitions for PostHog. Event names must exist in
// src/lib/analytics/events.ts; a test enforces that.
// Demo visitors share seeded data, so product insights leave them out.
const NOT_DEMO = [{ type: 'event', key: 'is_demo', operator: 'exact', value: ['false'] }];
const ONLY_DEMO = [{ type: 'event', key: 'is_demo', operator: 'exact', value: ['true'] }];

const viz = (source) => ({ kind: 'InsightVizNode', source });
const node = (event, name = event, extra = {}) => ({ kind: 'EventsNode', event, name: event, custom_name: name, ...extra });
const users = (event, name) => node(event, name, { math: 'dau' });

const trends = (series, { display = 'ActionsLineGraph', dateFrom = '-30d', interval = 'day', properties = NOT_DEMO, filter, ...rest } = {}) =>
  viz({
    kind: 'TrendsQuery',
    series,
    interval,
    dateRange: { date_from: dateFrom },
    properties,
    trendsFilter: { display, ...filter },
    ...rest,
  });

const breakdown = (property) => ({ breakdownFilter: { breakdown: property, breakdown_type: 'event', breakdown_limit: 15 } });

const funnel = (series, windowDays = 14) =>
  viz({
    kind: 'FunnelsQuery',
    series,
    dateRange: { date_from: '-90d' },
    properties: NOT_DEMO,
    funnelsFilter: {
      funnelVizType: 'steps',
      funnelOrderType: 'ordered',
      funnelWindowInterval: windowDays,
      funnelWindowIntervalUnit: 'day',
    },
  });

const retention = (target, returning, retentionType = 'retention_first_time') =>
  viz({
    kind: 'RetentionQuery',
    dateRange: { date_from: '-8w' },
    properties: NOT_DEMO,
    retentionFilter: {
      period: 'Week',
      totalIntervals: 8,
      retentionType,
      targetEntity: { id: target, name: target, type: 'events' },
      returningEntity: { id: returning, name: returning, type: 'events' },
    },
  });

const lifecycle = () =>
  viz({
    kind: 'LifecycleQuery',
    series: [node('$pageview')],
    interval: 'week',
    dateRange: { date_from: '-12w' },
    properties: NOT_DEMO,
  });

// One representative event per feature keeps comparisons fair.
const FEATURES = [
  ['map_opened', 'World map'],
  ['journal_entry_created', 'Journal'],
  ['scrapbook_edited', 'Scrapbook'],
  ['passport_opened', 'Passport'],
  ['journal_shared_with_friend', 'Sharing'],
  ['friend_request_sent', 'Friend requests'],
  ['ai_message_sent', 'AI companion'],
  ['trip_imported', 'Trip import'],
  ['canva_design_imported', 'Canva import'],
];

const adoptionSeries = [...FEATURES.map(([event, name]) => users(event, name)), users('$pageview', 'Active users')];
const letter = (index) => String.fromCharCode(65 + index);

export const DASHBOARDS = [
  {
    name: 'Travel Journal: Website Overview',
    description: 'Traffic, registrations, and where visitors come from. Leaves out visitors who turned analytics off.',
    insights: [
      ['Unique visitors (30 days)', trends([users('$pageview', 'Visitors')], { display: 'BoldNumber' })],
      ['Signed-in users seen (all time)', trends([users('$identify', 'Signed-in users')], { display: 'BoldNumber', dateFrom: 'all' })],
      ['New registrations', trends([node('user_signed_up', 'Registrations')], { display: 'ActionsBar' })],
      ['Journal entries created (30 days)', trends([node('journal_entry_created', 'Entries')], { display: 'BoldNumber' })],
      ['Journal entries created per day', trends([node('journal_entry_created', 'Entries')], { display: 'ActionsBar' })],
      ['Page views and visitors', trends([node('$pageview', 'Page views'), users('$pageview', 'Visitors')])],
      ['Sessions', trends([node('$pageview', 'Sessions', { math: 'unique_session' })])],
      ['Referring sources', trends([users('$pageview', 'Visitors')], { display: 'ActionsBarValue', ...breakdown('$referring_domain') })],
      ['Most visited pages', trends([node('$pageview', 'Page views')], { display: 'ActionsBarValue', ...breakdown('$pathname') })],
      ['Device types', trends([users('$pageview', 'Visitors')], { display: 'ActionsPie', ...breakdown('$device_type') })],
      ['Browsers', trends([users('$pageview', 'Visitors')], { display: 'ActionsBarValue', ...breakdown('$browser') })],
      ['Demo visitors', trends([users('$pageview', 'Demo visitors')], { properties: ONLY_DEMO })],
    ],
  },
  {
    name: 'Travel Journal: User Engagement',
    description: 'How many people are active, how often, and for how long.',
    insights: [
      ['Daily active users', trends([users('$pageview', 'DAU')])],
      ['Weekly active users', trends([node('$pageview', 'WAU', { math: 'weekly_active' })])],
      ['Monthly active users', trends([node('$pageview', 'MAU', { math: 'monthly_active' })])],
      ['New, returning, and dormant users', lifecycle()],
      [
        'Average session duration',
        trends([node('$pageview', 'Session duration', { math: 'avg', math_property: '$session_duration', math_property_type: 'session_properties' })], {
          filter: { aggregationAxisFormat: 'duration' },
        }),
      ],
      ['Page views per user', trends([node('$pageview', 'Page views per user', { math: 'avg_count_per_actor' })], { interval: 'week', dateFrom: '-90d' })],
    ],
  },
  {
    name: 'Travel Journal: Feature Adoption',
    description: 'Which features people use, and where they run into errors.',
    insights: [
      ['Most popular features (users, 30 days)', trends(FEATURES.map(([event, name]) => users(event, name)), { display: 'ActionsBarValue' })],
      [
        'Feature adoption rate (% of active users, 30 days)',
        trends(adoptionSeries, {
          display: 'ActionsBarValue',
          filter: {
            aggregationAxisFormat: 'percentage_scaled',
            formulaNodes: FEATURES.map(([, name], index) => ({
              formula: `${letter(index)}/${letter(FEATURES.length)}`,
              custom_name: name,
            })),
          },
        }),
      ],
      ['Feature usage over time', trends(FEATURES.map(([event, name]) => node(event, name)), { interval: 'week', dateFrom: '-90d' })],
      ['Failed actions', trends([node('action_failed', 'Failures')], { display: 'ActionsBar', ...breakdown('action') })],
      ['Companion replies: AI or local fallback', trends([node('ai_message_sent', 'Replies')], { display: 'ActionsBar', ...breakdown('reply_source') })],
      ['How journal entries are created', trends([node('journal_entry_created', 'Entries')], { display: 'ActionsPie', ...breakdown('source') })],
    ],
  },
  {
    name: 'Travel Journal: User Retention',
    description: 'Whether people come back in the weeks after they start.',
    insights: [
      ['Weekly retention after first visit', retention('$pageview', '$pageview')],
      ['Weekly retention after signup', retention('user_signed_up', '$pageview')],
      ['Do journal writers write again?', retention('journal_entry_created', 'journal_entry_created')],
      ['Do companion users come back to it?', retention('ai_message_sent', 'ai_message_sent')],
    ],
  },
  {
    name: 'Travel Journal: Conversion Funnels',
    description: 'Where people drop off on the way to signing up and getting value.',
    insights: [
      [
        'Signup conversion',
        funnel([
          node('$pageview', 'Visited the site'),
          node('$pageview', 'Opened signup', { properties: [{ type: 'event', key: '$pathname', operator: 'exact', value: ['/signup'] }] }),
          node('user_signed_up', 'Signed up'),
        ]),
      ],
      [
        'New user activation',
        funnel([
          node('user_signed_up', 'Signed up'),
          node('map_opened', 'Opened the map'),
          node('country_marked_visited', 'Marked a country'),
          node('journal_entry_created', 'Saved a journal entry'),
        ]),
      ],
      [
        'Companion chat to saved entry',
        funnel(
          [
            node('ai_chat_started', 'Started a chat'),
            node('ai_draft_generated', 'Got a draft'),
            node('journal_entry_created', 'Saved the draft', {
              properties: [{ type: 'event', key: 'source', operator: 'exact', value: ['companion'] }],
            }),
          ],
          1
        ),
      ],
      ['Journal entry to sharing', funnel([node('journal_entry_created', 'Saved an entry'), node('journal_shared_with_friend', 'Shared with a friend')], 30)],
    ],
  },
].map((dashboard) => ({
  ...dashboard,
  insights: dashboard.insights.map(([name, query]) => ({ name, query })),
}));
