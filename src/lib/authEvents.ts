// Reacts to Supabase auth events for AuthProvider.
import type { User } from '@supabase/supabase-js';
import type { AuthUser } from '@/types';

type AuthSession = {
  access_token: string;
  expires_at?: number;
  user: User;
};

type AuthEventDependencies = {
  getCurrentUser: () => AuthUser | null;
  isDemoMode: () => boolean;
  syncAuthCookie: (accessToken: string | null, expiresAt: number | null) => Promise<unknown>;
  buildAuthUser: (user: User) => Promise<AuthUser>;
  setUser: (user: AuthUser) => void;
  setLoading: (loading: boolean) => void;
  logout: () => void;
  redirectToLogin: () => void;
};

export function isSameAccount(current: AuthUser | null, next: { id: string; email?: string }) {
  return current?.id === next.id && current.email === (next.email || '');
}

export function createAuthEventHandler(deps: AuthEventDependencies) {
  return async (event: string, session: AuthSession | null) => {
    // A real session must not replace the demo user.
    if (deps.isDemoMode() && event !== 'SIGNED_OUT') return;

    const user = session?.user;
    await deps.syncAuthCookie(session?.access_token ?? null, session?.expires_at ?? null);

    // Supabase sends SIGNED_IN again whenever the tab becomes visible. Replacing the
    // user then would reload the page's data and discard unsaved edits.
    if (event === 'SIGNED_IN' && user && !isSameAccount(deps.getCurrentUser(), user)) {
      deps.setLoading(true);
      const authUser = await deps.buildAuthUser(user);
      if (!deps.isDemoMode() && !isSameAccount(deps.getCurrentUser(), authUser)) deps.setUser(authUser);
    }

    if (event === 'SIGNED_OUT') {
      deps.logout();
      deps.redirectToLogin();
    }

    deps.setLoading(false);
  };
}
