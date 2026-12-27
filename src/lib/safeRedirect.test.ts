import { describe, expect, it } from 'vitest';
import { resolveSameOriginPath } from './safeRedirect';

describe('resolveSameOriginPath', () => {
  it.each(['/', '/journal', '/journal/entries?entryId=1&from=//x', '/map#japan'])('keeps %s', (path) => {
    expect(resolveSameOriginPath(path, '/fallback')).toBe(path);
  });

  it.each([
    null,
    undefined,
    '',
    'journal',
    'https://example.com',
    'javascript:alert(1)',
    '//example.com',
    '/\\example.com',
    '/\\/example.com',
    '/\t/example.com',
    '/\n\\example.com',
    '/.//example.com',
    '/a/..//example.com',
    '//',
  ])('replaces %j', (value) => {
    expect(resolveSameOriginPath(value, '/fallback')).toBe('/fallback');
  });
});
