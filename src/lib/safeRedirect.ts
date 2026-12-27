// Keeps redirect targets taken from a URL or cookie inside this app.
const PLACEHOLDER_ORIGIN = 'http://app.invalid';

// Parses the value the way a browser does, because "/\host" and "/<tab>/host"
// start with one slash but still lead to another site.
export function resolveSameOriginPath(value: string | null | undefined, fallbackPath: string) {
  const cleanValue = value?.trim();

  if (!cleanValue?.startsWith('/')) {
    return fallbackPath;
  }

  try {
    const url = new URL(cleanValue, PLACEHOLDER_ORIGIN);
    const path = `${url.pathname}${url.search}${url.hash}`;

    // "/.//host" stays on this origin but resolves to the path "//host".
    return url.origin === PLACEHOLDER_ORIGIN && !path.startsWith('//') ? path : fallbackPath;
  } catch {
    return fallbackPath;
  }
}
