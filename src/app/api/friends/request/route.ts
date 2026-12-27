// Friend request mutation route.
// Handles sending requests and changing pending relationships while enforcing
// duplicate, self-request, and ownership rules on the server.
import { NextRequest, NextResponse } from 'next/server';
import {
  findExistingFriendship,
  getFriendRouteContext,
  isBlockedByOther,
  isValidEmailLookup,
  isRouteError,
  jsonError,
  loadProfileByEmail,
  loadProfilesForFriendship,
  mapFriendship,
  normalizeEmailForLookup,
  notBlockedByOtherFilter,
} from '@/lib/server/friendships';
import { checkApiRateLimit } from '@/lib/server/apiSafety';
import { rejectSeededDemoCloudWrite } from '@/lib/server/demoCloudGuard';
import { revokeSharesBetween } from '@/lib/server/journalSharing';
import type { FriendRequestAction } from '@/types/friends';

type RequestBody = {
  email?: string;
  friendshipId?: string;
  action?: FriendRequestAction;
};

const genericFriendRequestResponse = () =>
  NextResponse.json(
    {
      success: true,
      message: 'If this traveler exists, a friend request will be sent.',
    },
    { status: 202 }
  );

// Sends a friend request by target email, or auto-accepts an incoming pending
// request from that same traveler.
export async function POST(request: NextRequest) {
  const context = await getFriendRouteContext(request);

  if (isRouteError(context)) {
    return context;
  }

  const demoWriteError = rejectSeededDemoCloudWrite(context.user);
  if (demoWriteError) {
    return demoWriteError;
  }

  const rateLimitError = checkApiRateLimit('friend-request', context.user.id);
  if (rateLimitError) {
    return rateLimitError;
  }

  try {
    const body = (await request.json()) as RequestBody;
    const email = normalizeEmailForLookup(typeof body.email === 'string' ? body.email : '');

    if (!email) {
      return jsonError('Enter an email address to send a friend request.');
    }

    if (!isValidEmailLookup(email)) {
      return jsonError('Enter a valid email address.');
    }

    const profile = await loadProfileByEmail(context.supabaseAdmin, email);

    if (!profile) {
      return genericFriendRequestResponse();
    }

    if (profile.id === context.user.id) {
      return jsonError('You cannot send a friend request to yourself.');
    }

    const existing = await findExistingFriendship(context.supabaseAdmin, context.user.id, profile.id);

    if (existing) {
      // Looks the same as an unknown email, so it does not reveal the block.
      if (isBlockedByOther(existing, context.user.id)) {
        return genericFriendRequestResponse();
      }

      if (existing.status === 'pending' && existing.addressee_id === context.user.id) {
        const { data, error } = await context.supabaseAdmin
          .from('friendships')
          .update({ status: 'accepted', responded_at: new Date().toISOString() })
          .eq('id', existing.id)
          .eq('status', 'pending')
          .select('*')
          .maybeSingle();

        if (error) {
          return jsonError(error.message, 500);
        }

        if (!data) {
          return jsonError('That friend request is no longer available.', 404);
        }

        const profiles = await loadProfilesForFriendship(context.supabaseAdmin, data, context.user.id);
        return NextResponse.json({ success: true, data: mapFriendship(data, context.user.id, profiles) });
      }

      const message =
        existing.status === 'accepted'
          ? 'You are already friends with this traveler.'
          : existing.status === 'blocked'
            ? 'You blocked this traveler.'
            : 'A friend request is already pending.';
      return jsonError(message, 409);
    }

    const { data, error } = await context.supabaseAdmin
      .from('friendships')
      .insert({
        requester_id: context.user.id,
        addressee_id: profile.id,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) {
      return jsonError(error.message, 500);
    }

    const profiles = await loadProfilesForFriendship(context.supabaseAdmin, data, context.user.id);
    return NextResponse.json({ success: true, data: mapFriendship(data, context.user.id, profiles) });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : 'Unable to send friend request.', 500);
  }
}

// Accepts or blocks an existing friendship request. The query guards ensure only
// valid participants can change the relationship.
export async function PATCH(request: NextRequest) {
  const context = await getFriendRouteContext(request);

  if (isRouteError(context)) {
    return context;
  }

  const demoWriteError = rejectSeededDemoCloudWrite(context.user);
  if (demoWriteError) {
    return demoWriteError;
  }

  try {
    const body = (await request.json()) as RequestBody;

    if (!body.friendshipId || !body.action) {
      return jsonError('Missing friendship action details.');
    }

    if (body.action !== 'accept' && body.action !== 'block') {
      return jsonError('Unknown friendship action.');
    }

    const nextStatus = body.action === 'accept' ? 'accepted' : 'blocked';
    const updateBody =
      body.action === 'accept'
        ? { status: nextStatus, responded_at: new Date().toISOString(), blocked_by: null }
        : { status: nextStatus, responded_at: new Date().toISOString(), blocked_by: context.user.id };

    const query = context.supabaseAdmin
      .from('friendships')
      .update(updateBody)
      .eq('id', body.friendshipId);

    const guardedQuery =
      body.action === 'accept'
        ? query.eq('addressee_id', context.user.id).eq('status', 'pending')
        : query
            .or(`requester_id.eq.${context.user.id},addressee_id.eq.${context.user.id}`)
            .or(notBlockedByOtherFilter(context.user.id));

    const { data, error } = await guardedQuery.select('*').maybeSingle();

    if (error) {
      return jsonError(error.message, 500);
    }

    if (!data) {
      return jsonError('That friend request is no longer available.', 404);
    }

    if (body.action !== 'accept') {
      await revokeSharesBetween(context.supabaseAdmin, data.requester_id, data.addressee_id);
    }

    const profiles = await loadProfilesForFriendship(context.supabaseAdmin, data, context.user.id);
    return NextResponse.json({ success: true, data: mapFriendship(data, context.user.id, profiles) });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : 'Unable to update friend request.', 500);
  }
}
