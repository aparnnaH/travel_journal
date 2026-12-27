// Single-friendship route.
// Used for removing an existing friendship/request after validating that the
// signed-in user is one of the participants.
import { NextRequest, NextResponse } from 'next/server';
import {
  getFriendRouteContext,
  getFriendshipById,
  isBlockedByOther,
  isRouteError,
  jsonError,
  notBlockedByOtherFilter,
} from '@/lib/server/friendships';
import { rejectSeededDemoCloudWrite } from '@/lib/server/demoCloudGuard';
import { revokeSharesBetween } from '@/lib/server/journalSharing';

// Deletes the friendship/request identified by the dynamic route segment.
export async function DELETE(_request: NextRequest, context: RouteContext<'/api/friends/[friendshipId]'>) {
  const routeContext = await getFriendRouteContext(_request);

  if (isRouteError(routeContext)) {
    return routeContext;
  }

  const demoWriteError = rejectSeededDemoCloudWrite(routeContext.user);
  if (demoWriteError) {
    return demoWriteError;
  }

  try {
    const { friendshipId } = await context.params;
    const friendship = await getFriendshipById(routeContext.supabaseAdmin, friendshipId);

    if (!friendship) {
      return jsonError('Friendship not found.', 404);
    }

    const isParticipant =
      friendship.requester_id === routeContext.user.id || friendship.addressee_id === routeContext.user.id;

    if (!isParticipant) {
      return jsonError('You cannot change this friendship.', 403);
    }

    // Looks the same as a missing friendship, so it does not reveal the block.
    if (isBlockedByOther(friendship, routeContext.user.id)) {
      return jsonError('Friendship not found.', 404);
    }

    // Shares go first, so a failure never leaves access behind without a friendship.
    await revokeSharesBetween(routeContext.supabaseAdmin, friendship.requester_id, friendship.addressee_id);

    const { data: removed, error } = await routeContext.supabaseAdmin
      .from('friendships')
      .delete()
      .eq('id', friendshipId)
      .or(notBlockedByOtherFilter(routeContext.user.id))
      .select('id');

    if (error) {
      return jsonError(error.message, 500);
    }

    if (!removed?.length) {
      return jsonError('Friendship not found.', 404);
    }

    return NextResponse.json({ success: true, data: { id: friendshipId } });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : 'Unable to remove friendship.', 500);
  }
}
