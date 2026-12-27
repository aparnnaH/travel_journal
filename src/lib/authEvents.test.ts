import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { AuthUser } from '@/types';
import { createAuthEventHandler } from './authEvents';

const authUser = (id: string, email = `${id}@example.com`): AuthUser => ({ id, email, createdAt: '2026-01-01' });
const session = (id: string, email?: string) => ({
  access_token: `token-${id}`,
  expires_at: 1,
  user: authUser(id, email) as unknown as User,
});

let current: AuthUser | null;
let demo: boolean;
const spies = {
  syncAuthCookie: vi.fn(async () => undefined),
  buildAuthUser: vi.fn(async (user: User) => authUser(user.id, user.email)),
  setUser: vi.fn((user: AuthUser) => void (current = user)),
  setLoading: vi.fn(),
  logout: vi.fn(() => void (current = null)),
  redirectToLogin: vi.fn(),
};
const handle = createAuthEventHandler({ ...spies, getCurrentUser: () => current, isDemoMode: () => demo });

beforeEach(() => {
  current = null;
  demo = false;
  vi.clearAllMocks();
});

describe('auth events', () => {
  it('stores the user on sign-in', async () => {
    await handle('SIGNED_IN', session('ana'));
    expect(current?.id).toBe('ana');
    expect(spies.setLoading.mock.calls).toEqual([[true], [false]]);
  });

  it('leaves the user and page alone when the tab becomes visible again', async () => {
    const before = (current = authUser('ana'));
    await handle('SIGNED_IN', session('ana'));
    expect(current).toBe(before);
    expect(spies.setUser).not.toHaveBeenCalled();
    expect(spies.setLoading).not.toHaveBeenCalledWith(true);
    // The server still needs the latest token.
    expect(spies.syncAuthCookie).toHaveBeenCalledWith('token-ana', 1);
  });

  it.each([
    ['another account', session('ben')],
    ['a changed email', session('ana', 'new@example.com')],
  ])('replaces the user for %s', async (_name, next) => {
    current = authUser('ana');
    await handle('SIGNED_IN', next);
    expect(current).toEqual(authUser(next.user.id, next.user.email));
  });

  it('signs out', async () => {
    current = authUser('ana');
    await handle('SIGNED_OUT', null);
    expect(current).toBeNull();
    expect(spies.redirectToLogin).toHaveBeenCalled();
  });

  it('does not replace the demo user', async () => {
    demo = true;
    await handle('SIGNED_IN', session('ana'));
    expect(spies.syncAuthCookie).not.toHaveBeenCalled();
    expect(current).toBeNull();
  });
});
