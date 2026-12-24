// Single source of truth for product analytics events.
// The catalog drives both the TypeScript types and the runtime filter, so a
// property that is not declared here can never leave the browser. Keep values
// coarse: no names, titles, countries, coordinates, ids, or free text.
export const EVENT_CATALOG = {
  // Authentication
  user_signed_up: {},
  user_logged_in: {},
  user_logged_out: {},

  // World map
  map_opened: {},
  country_viewed: {},
  country_marked_visited: { source: ['map', 'trip_import'] },

  // Journal
  journal_entry_created: {
    source: ['workspace', 'trip_import', 'companion'],
    has_photos: 'boolean',
    has_canva_pages: 'boolean',
  },
  journal_entry_updated: { kind: ['content', 'title'] },
  journal_entry_deleted: {},
  journal_entry_exported: {},
  journal_shared_with_friend: { new_recipient_count: 'number' },
  journal_comment_added: {},
  trip_imported: { page_count: 'number' },
  canva_design_imported: { page_count: 'number' },
  memory_keeper_used: { method: ['ai', 'template'] },

  // Scrapbook
  scrapbook_page_added: {},
  scrapbook_edited: {},

  // Passport
  passport_opened: {},
  passport_stamp_collected: {},

  // Travel Circle
  friend_request_sent: {},
  friend_request_accepted: { source: ['friends', 'dashboard'] },

  // AI companion
  ai_chat_started: {},
  ai_message_sent: { reply_source: ['ai', 'local'] },
  ai_draft_generated: { source: ['ai', 'local'] },

  // Friction
  action_failed: {
    action: [
      'signup',
      'login',
      'journal_save',
      'journal_delete',
      'journal_export',
      'journal_share',
      'canva_import',
      'friend_request',
    ],
  },
} as const;

type PropertySpec = 'boolean' | 'number' | readonly string[];
type PropertyValue<Spec> = Spec extends 'boolean'
  ? boolean
  : Spec extends 'number'
    ? number
    : Spec extends readonly (infer Value)[]
      ? Value
      : never;

export type AnalyticsEvent = keyof typeof EVENT_CATALOG;

export type AnalyticsEventProperties<Event extends AnalyticsEvent> = {
  -readonly [Key in keyof (typeof EVENT_CATALOG)[Event]]: PropertyValue<(typeof EVENT_CATALOG)[Event][Key]>;
};

// Events with no declared properties take no second argument.
export type TrackArguments<Event extends AnalyticsEvent> = keyof (typeof EVENT_CATALOG)[Event] extends never
  ? []
  : [properties: AnalyticsEventProperties<Event>];

export const isAnalyticsEvent = (name: string): name is AnalyticsEvent => Object.hasOwn(EVENT_CATALOG, name);

const matchesSpec = (value: unknown, spec: PropertySpec) => {
  if (spec === 'boolean') return typeof value === 'boolean';
  if (spec === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === 'string' && spec.includes(value);
};

// Drops anything the catalog does not declare, including values outside an enum.
export function pickEventProperties(event: AnalyticsEvent, properties: Record<string, unknown> = {}) {
  const specs: Record<string, PropertySpec> = EVENT_CATALOG[event];

  return Object.fromEntries(
    Object.entries(properties).filter(([key, value]) => Object.hasOwn(specs, key) && matchesSpec(value, specs[key]))
  );
}
