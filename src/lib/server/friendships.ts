// Server-side helpers for Travel Circle route handlers.
// These functions centralize friendship auth, profile lookup, row mapping, and
// grouped summary building so route files stay small.
import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { ATLAS_STAMP_COUNTRIES } from '@/data/stamps/atlasCountries';
import { DEMO_COOKIE_NAME, isDemoRequestCookie } from '@/lib/demoMode';
import { authCookieName } from '@/lib/supabase';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import type {
  FriendCountry,
  FriendCountrySnapshot,
  FriendsResponse,
  Friendship,
  FriendshipStatus,
  FriendProfile,
} from '@/types/friends';

type FriendshipRow = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  blocked_by?: string | null;
  created_at: string;
  responded_at?: string | null;
};

type ProfileRow = {
  id: string;
  email: string;
  display_name?: string | null;
  avatar_url?: string | null;
};

type FriendCountryMapRow = {
  user_id: string;
  visited_countries?: string[] | null;
  country_labels?: Record<string, string> | null;
};

export type FriendRouteContext = {
  supabaseAdmin: SupabaseClient;
  user: User;
};

const atlasCountryLookup = new Map<string, string>();

ATLAS_STAMP_COUNTRIES.forEach((country) => {
  atlasCountryLookup.set(country.atlas_id.toLowerCase(), country.name);
  country.aliases?.forEach((alias) => atlasCountryLookup.set(alias.toLowerCase(), country.name));
});

function getCountryDisplayName(countryId: string, labels?: Record<string, string> | null) {
  const explicitLabel = labels?.[countryId]?.trim();
  if (explicitLabel) return explicitLabel;

  return atlasCountryLookup.get(countryId.toLowerCase()) ?? countryId;
}

function toFriendCountries(row?: FriendCountryMapRow): FriendCountry[] {
  const visitedCountries = row?.visited_countries ?? [];
  const uniqueCountryIds = [
    ...new Set(
      visitedCountries
        .map((countryId) => (typeof countryId === 'string' ? countryId.trim() : ''))
        .filter(Boolean)
    ),
  ];

  return uniqueCountryIds
    .map((countryId) => ({
      id: countryId,
      name: getCountryDisplayName(countryId, row?.country_labels),
    }))
    .sort((first, second) => first.name.localeCompare(second.name));
}

// Standard JSON error shape for friend-related routes.
export function jsonError(error: string, status = 400) {
  return NextResponse.json({ success: false, error }, { status });
}

export function normalizeEmailForLookup(email: string) {
  return email.trim().toLowerCase();
}

export function isValidEmailLookup(email: string) {
  // Plain string checks, because a single pattern for this can be made to run slowly.
  if (email.length > 254 || /\s/.test(email)) return false;

  const [name, domain, ...rest] = email.split('@');
  return Boolean(name && domain) && rest.length === 0 && domain.slice(1, -1).includes('.');
}

// Friend routes use the same cookie/bearer-token pattern as other protected
// APIs, but keep a friend-specific message for auth failures.
export async function getFriendRouteContext(request: NextRequest): Promise<FriendRouteContext | NextResponse> {
  if (isDemoRequestCookie(request.cookies.get(DEMO_COOKIE_NAME)?.value)) {
    return jsonError('Demo mode does not write to cloud services.', 403);
  }

  const token = request.cookies.get(authCookieName)?.value || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');

  if (!token) {
    return jsonError('You need to be signed in to use friends.', 401);
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data, error } = await supabaseAdmin.auth.getUser(token);

  if (error || !data.user) {
    return jsonError('Your session expired. Please sign in again.', 401);
  }

  return { supabaseAdmin, user: data.user };
}

// Type guard for early returns when auth failed.
export function isRouteError(context: FriendRouteContext | NextResponse): context is NextResponse {
  return context instanceof NextResponse;
}

// Converts a raw profile row into the small public profile shape shown in UI.
function toProfile(row?: ProfileRow): FriendProfile {
  return {
    id: row?.id ?? '',
    email: row?.email ?? 'Unknown traveler',
    displayName: row?.display_name ?? undefined,
    avatar: row?.avatar_url ?? undefined,
  };
}

// Adds direction information relative to the current user so the UI can group
// incoming/outgoing/friend relationships without re-deriving it.
export function mapFriendship(row: FriendshipRow, currentUserId: string, profiles: Map<string, ProfileRow>): Friendship {
  const otherUserId = row.requester_id === currentUserId ? row.addressee_id : row.requester_id;
  const direction =
    row.status === 'accepted'
      ? 'friend'
      : row.addressee_id === currentUserId
        ? 'incoming'
        : 'outgoing';

  return {
    id: row.id,
    requesterId: row.requester_id,
    addresseeId: row.addressee_id,
    status: row.status,
    blockedBy: row.blocked_by ?? null,
    createdAt: row.created_at,
    respondedAt: row.responded_at ?? null,
    profile: toProfile(profiles.get(otherUserId)),
    direction,
  };
}

// Only the person who blocked a friendship may see, change or remove it.
export function isBlockedByOther(row: Pick<FriendshipRow, 'status' | 'blocked_by'>, currentUserId: string) {
  return row.status === 'blocked' && row.blocked_by !== currentUserId;
}

// The same rule as a query filter, so a block made mid-request still counts.
export function notBlockedByOtherFilter(currentUserId: string) {
  return `status.neq.blocked,blocked_by.eq.${currentUserId}`;
}

// Loads a friendship by primary key for routes that operate on one relationship.
export async function getFriendshipById(supabaseAdmin: SupabaseClient, friendshipId: string) {
  const { data, error } = await supabaseAdmin
    .from('friendships')
    .select('*')
    .eq('id', friendshipId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data as FriendshipRow | null;
}

// Loads all relationships touching the current user and groups them by status
// and direction for the Travel Circle page.
export async function loadFriendshipSummary(supabaseAdmin: SupabaseClient, currentUserId: string): Promise<FriendsResponse> {
  const { data, error } = await supabaseAdmin
    .from('friendships')
    .select('*')
    .or(`requester_id.eq.${currentUserId},addressee_id.eq.${currentUserId}`)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  const rows = ((data ?? []) as FriendshipRow[]).filter((row) => !isBlockedByOther(row, currentUserId));
  const profileIds = [
    ...new Set(rows.map((row) => (row.requester_id === currentUserId ? row.addressee_id : row.requester_id))),
  ];

  let profiles = new Map<string, ProfileRow>();

  if (profileIds.length > 0) {
    const { data: profileData, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('id,email,display_name,avatar_url')
      .in('id', profileIds);

    if (profileError) {
      throw new Error(profileError.message);
    }

    profiles = new Map((profileData ?? []).map((profile) => [String(profile.id), profile as ProfileRow]));
  }

  const friendships = rows.map((row) => mapFriendship(row, currentUserId, profiles));

  return {
    friends: friendships.filter((friendship) => friendship.status === 'accepted'),
    incoming: friendships.filter((friendship) => friendship.status === 'pending' && friendship.direction === 'incoming'),
    outgoing: friendships.filter((friendship) => friendship.status === 'pending' && friendship.direction === 'outgoing'),
    blocked: friendships.filter((friendship) => friendship.status === 'blocked'),
  };
}

// Loads only country-level map progress for accepted friends. It intentionally
// excludes city pins, colors, journals, stamps, timestamps, and scratch totals.
export async function loadFriendCountrySnapshots(
  supabaseAdmin: SupabaseClient,
  currentUserId: string
): Promise<FriendCountrySnapshot[]> {
  const summary = await loadFriendshipSummary(supabaseAdmin, currentUserId);
  const acceptedFriends = summary.friends.filter((friendship) => Boolean(friendship.profile.id));
  const friendIds = acceptedFriends.map((friendship) => friendship.profile.id);

  if (friendIds.length === 0) {
    return [];
  }

  const { data, error } = await supabaseAdmin
    .from('map_states')
    .select('user_id,visited_countries,country_labels')
    .in('user_id', friendIds);

  if (error) {
    throw new Error(error.message);
  }

  const mapRows = new Map((data ?? []).map((row) => [String(row.user_id), row as FriendCountryMapRow]));

  return acceptedFriends.map((friendship) => ({
    friendshipId: friendship.id,
    friend: friendship.profile,
    visitedCountries: toFriendCountries(mapRows.get(friendship.profile.id)),
  }));
}

// Finds a profile by email when sending a friend request. The profile row alone is
// not proof of who owns an address, so the match is checked against Supabase Auth.
export async function loadProfileByEmail(supabaseAdmin: SupabaseClient, email: string) {
  const normalizedEmail = normalizeEmailForLookup(email);
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id,email,display_name,avatar_url')
    .eq('email', normalizedEmail);

  if (error) {
    throw new Error(error.message);
  }

  for (const profile of (data ?? []) as ProfileRow[]) {
    const { data: account, error: accountError } = await supabaseAdmin.auth.admin.getUserById(profile.id);

    if (accountError && accountError.status !== 404) {
      throw new Error(accountError.message);
    }

    if (normalizeEmailForLookup(account?.user?.email ?? '') === normalizedEmail) {
      return profile;
    }
  }

  return null;
}

// Checks both requester/addressee directions to prevent duplicate friendships.
export async function findExistingFriendship(supabaseAdmin: SupabaseClient, firstUserId: string, secondUserId: string) {
  const { data, error } = await supabaseAdmin
    .from('friendships')
    .select('*')
    .or(
      `and(requester_id.eq.${firstUserId},addressee_id.eq.${secondUserId}),and(requester_id.eq.${secondUserId},addressee_id.eq.${firstUserId})`
    )
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data as FriendshipRow | null;
}

// Loads the other user's profile so a newly changed friendship can be returned
// in the same UI-friendly shape as the summary endpoint.
export async function loadProfilesForFriendship(supabaseAdmin: SupabaseClient, row: FriendshipRow, currentUserId: string) {
  const otherUserId = row.requester_id === currentUserId ? row.addressee_id : row.requester_id;
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id,email,display_name,avatar_url')
    .eq('id', otherUserId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return new Map([[otherUserId, data as ProfileRow]]);
}
