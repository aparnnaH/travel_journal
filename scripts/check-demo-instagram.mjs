// Checks that every Instagram post shown in the demo still exists.
// Runs weekly from .github/workflows/weekly-upkeep.yml; needs no keys.
//
// Instagram answers 200 even for removed posts, so the status code says nothing.
// The embed page itself contains "EmbedBrokenMedia" for a missing post and
// "EmbeddedMedia" for a live one.
import { appendFileSync, readFileSync } from 'node:fs';

const SITE_URL = (process.env.SITE_URL || 'https://travel-journal-six-phi.vercel.app').replace(/\/$/, '');
const SOURCE_FILES = ['src/lib/demoMode.ts', 'src/app/journal/page.tsx'];
const POST_URL = /https:\/\/www\.instagram\.com\/(?:p|reel|tv)\/[\w-]+\//g;
const ATTEMPTS = 3;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Maps each post URL to the places that show it.
async function collectPosts() {
  const posts = new Map();
  const add = (url, place) => posts.set(url, [...(posts.get(url) ?? []), place]);

  for (const file of SOURCE_FILES) {
    const urls = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').match(POST_URL) ?? [];
    // A file with no links means the demo data moved and this list is out of date.
    if (urls.length === 0) throw new Error(`No Instagram links found in ${file}. Update SOURCE_FILES in this script.`);
    for (const url of new Set(urls)) add(url, file);
  }

  for (const target of ['entries', 'shared']) {
    const response = await fetch(`${SITE_URL}/api/demo/publish?target=${target}`, { signal: AbortSignal.timeout(60_000) });
    const result = await response.json();
    if (!result.success) throw new Error(`Could not load published demo ${target}: ${result.error}`);

    for (const entry of result.data) {
      for (const embed of entry.instagramEmbeds ?? []) add(embed.url, `published demo entry "${entry.title}"`);
    }
  }

  return posts;
}

async function checkPost(url) {
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      // A full browser user agent gets a script-only shell with neither marker.
      const response = await fetch(`${url}embed/`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
        signal: AbortSignal.timeout(30_000),
      });
      const html = await response.text();

      if (html.includes('EmbedBrokenMedia')) return 'removed';
      if (html.includes('EmbeddedMedia')) return 'active';
    } catch {
      // Network trouble: try again.
    }

    if (attempt < ATTEMPTS) await wait(attempt * 5_000);
  }

  return 'unknown';
}

const LABELS = {
  active: 'Active',
  removed: 'REMOVED or private: replace this post',
  unknown: 'Could not check: open the link yourself',
};

async function main() {
  const lines = [];
  let failed = false;

  for (const [url, places] of await collectPosts()) {
    const status = await checkPost(url);
    if (status !== 'active') failed = true;
    lines.push(`- ${LABELS[status]}: ${url} (${places.join(', ')})`);
  }

  const report = `Demo Instagram posts\n\n${lines.join('\n')}\n`;
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  // A failed run is what makes GitHub send an email.
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
