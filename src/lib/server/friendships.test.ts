import { describe, expect, it } from 'vitest';
import { isValidEmailLookup } from './friendships';

describe('isValidEmailLookup', () => {
  it.each(['a@b.co', 'first.last+tag@mail.example.com'])('accepts %s', (email) => {
    expect(isValidEmailLookup(email)).toBe(true);
  });

  it.each(['', 'a', 'a@b', '@b.co', 'a@', 'a@.co', 'a@b.', 'a@b@c.co', 'a b@c.co', 'a@b.co\n', `${'a'.repeat(250)}@b.co`])(
    'rejects %j',
    (email) => {
      expect(isValidEmailLookup(email)).toBe(false);
    }
  );

  it('rejects a very long hostile value', () => {
    expect(isValidEmailLookup(`!@!.${'!.'.repeat(100_000)}@`)).toBe(false);
  });
});
