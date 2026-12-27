// Uses the live app as a side account so Supabase does not pause the project.
// Runs from .github/workflows/weekly-upkeep.yml. It opens the main pages, marks and
// unmarks a country on the map, then creates and deletes a journal entry.
//
// It has no service-role key: the account can only reach its own rows.
const SITE_URL = (process.env.SITE_URL || 'https://travel-journal-six-phi.vercel.app').replace(/\/$/, '');
const PAGES = [
  '/', '/demo', '/dashboard', '/map', '/journal', '/journal/entries',
  '/passport', '/compare', '/friends', '/companion', '/profile',
];
const ENTRY_TITLE = 'Keep-alive test entry';
const COUNTRY_ID = 'JP';

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}. Add it to the repository's Actions secrets.`);
  return value;
}

const supabaseUrl = requireEnv('NEXT_PUBLIC_SUPABASE_URL').replace(/\/$/, '');
const anonKey = requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
const email = requireEnv('KEEPALIVE_EMAIL');
const password = requireEnv('KEEPALIVE_PASSWORD');
let token = '';

async function request(url, { headers, body, ...options } = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${options.method ?? 'GET'} ${new URL(url).pathname} returned ${response.status}: ${text.slice(0, 200)}`);
  }
  return text;
}

const supabase = async (path, { headers, ...options } = {}) => {
  const text = await request(`${supabaseUrl}${path}`, {
    ...options,
    headers: { apikey: anonKey, ...(token && { Authorization: `Bearer ${token}` }), ...headers },
  });
  return text ? JSON.parse(text) : null;
};

const journal = async (options) =>
  JSON.parse(await request(`${SITE_URL}/api/journal`, { ...options, headers: { Authorization: `Bearer ${token}` } })).data;

async function signIn() {
  const session = await supabase('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  token = session.access_token;
  return session.user.id;
}

async function markMap(userId) {
  const [current] = await supabase(`/rest/v1/map_states?user_id=eq.${userId}&select=visited_countries`);
  if (current?.visited_countries?.some((id) => id !== COUNTRY_ID)) {
    throw new Error('This account has its own map. Use a separate account for the keep-alive.');
  }

  for (const visited of [[COUNTRY_ID], []]) {
    const now = new Date().toISOString();
    const [saved] = await supabase('/rest/v1/map_states?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: { user_id: userId, visited_countries: visited, last_updated: now, updated_at: now },
    });
    if (saved?.visited_countries?.length !== visited.length) throw new Error('The map change was not saved.');
  }
}

async function visitPages() {
  for (const page of PAGES) await request(`${SITE_URL}${page}`);
}

async function writeAndDeleteEntry() {
  // Creates the profile row on first use, as the app does after sign-in.
  await request(`${SITE_URL}/api/profile`, { headers: { Authorization: `Bearer ${token}` } });

  // Also clears an entry left behind by a run that stopped halfway.
  const deleteTestEntries = async () => {
    for (const entry of await journal()) {
      if (entry.title === ENTRY_TITLE) await journal({ method: 'DELETE', body: { entryId: entry.id } });
    }
  };

  await deleteTestEntries();
  const created = await journal({
    method: 'POST',
    body: {
      countryId: COUNTRY_ID,
      title: ENTRY_TITLE,
      content: 'Written by the scheduled keep-alive and deleted straight away.',
      mood: 'happy',
      tags: ['keep-alive'],
    },
  });
  if (!created?.id) throw new Error('The journal entry was not created.');
  await deleteTestEntries();
  if ((await journal()).some((entry) => entry.id === created.id)) throw new Error('The test entry was not deleted.');
}

async function main() {
  const userId = await signIn();
  console.log('Signed in as the side account');

  // Each step runs even if another fails, so a site problem cannot stop the
  // direct Supabase write that keeps the project awake.
  const steps = [
    ['Marked and unmarked a country on the map', () => markMap(userId)],
    ['Opened the pages', visitPages],
    ['Created and deleted a journal entry', writeAndDeleteEntry],
  ];

  for (const [label, run] of steps) {
    try {
      await run();
      console.log(`OK: ${label}`);
    } catch (error) {
      console.error(`FAILED: ${label}: ${error instanceof Error ? error.message : error}`);
      process.exitCode = 1;
    }
  }

  await supabase('/auth/v1/logout?scope=local', { method: 'POST' });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
