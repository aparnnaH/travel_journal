// Creates the analytics dashboards in PostHog. Safe to run again: dashboards and
// insights that already exist (matched by name) are left exactly as they are.
//
//   npm run analytics:dashboards -- --dry-run
//   npm run analytics:dashboards
//
// Needs POSTHOG_PERSONAL_API_KEY (scopes: dashboard:read, dashboard:write,
// insight:read, insight:write) and POSTHOG_PROJECT_ID. Never give the personal
// key a NEXT_PUBLIC_ name.
import { existsSync } from 'node:fs';
import { DASHBOARDS } from './posthog/dashboards.mjs';

const isDryRun = process.argv.includes('--dry-run');

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} in .env.local first. See docs/ANALYTICS.md.`);
  return value;
}

// The API lives on the app host (us.posthog.com), not the ingestion host
// (us.i.posthog.com) the website sends events to.
function getApiHost() {
  const host = process.env.POSTHOG_API_HOST || process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.posthog.com';
  return host.trim().replace('.i.posthog.com', '.posthog.com').replace(/\/+$/, '');
}

function createApi() {
  const baseUrl = `${getApiHost()}/api/projects/${encodeURIComponent(requireEnv('POSTHOG_PROJECT_ID'))}`;
  const apiKey = requireEnv('POSTHOG_PERSONAL_API_KEY');

  return async (path, body) => {
    const response = await fetch(`${baseUrl}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      throw new Error(`PostHog returned ${response.status} for ${path}: ${(await response.text()).slice(0, 300)}`);
    }

    return response.json();
  };
}

const getInsightNames = (dashboard) => new Set((dashboard.tiles ?? []).map((tile) => tile.insight?.name).filter(Boolean));

async function main() {
  if (isDryRun) {
    for (const { name, insights } of DASHBOARDS) {
      console.log(`${name}\n${insights.map((insight) => `  - ${insight.name}`).join('\n')}`);
    }
    return;
  }

  const api = createApi();

  for (const definition of DASHBOARDS) {
    const matches = await api(`/dashboards/?limit=100&search=${encodeURIComponent(definition.name)}`);
    const existing = matches.results.find((dashboard) => dashboard.name === definition.name && !dashboard.deleted);
    const { id } = existing ?? (await api('/dashboards/', { name: definition.name, description: definition.description, pinned: true }));
    const existingNames = existing ? getInsightNames(await api(`/dashboards/${id}/`)) : new Set();
    const missing = definition.insights.filter((insight) => !existingNames.has(insight.name));

    for (const insight of missing) {
      await api('/insights/', { ...insight, dashboards: [id] });
    }

    const saved = await api(`/dashboards/${id}/`);
    const savedNames = getInsightNames(saved);
    const notAttached = definition.insights.filter((insight) => !savedNames.has(insight.name));
    if (notAttached.length > 0) {
      throw new Error(`"${definition.name}" is missing: ${notAttached.map((insight) => insight.name).join(', ')}`);
    }

    console.log(`${existing ? 'Updated' : 'Created'} "${definition.name}": ${missing.length} added, ${existingNames.size} already there.`);
    if (saved.is_shared) {
      console.warn(`  Warning: this dashboard has a public link. Turn off sharing in PostHog to keep it private.`);
    }
  }

  console.log(`Done. Open ${getApiHost()}/project/${process.env.POSTHOG_PROJECT_ID}/dashboard`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
