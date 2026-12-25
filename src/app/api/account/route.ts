// Deletes the signed-in person's account. The id comes from the verified
// session, so nobody can delete someone else's account.
import { NextRequest, NextResponse } from 'next/server';
import { ACCOUNT_DELETION_PHRASE } from '@/lib/accountService';
import { deleteAccount } from '@/lib/server/accountDeletion';
import { isApiError, readJsonBody } from '@/lib/server/apiSafety';
import { getAuthenticatedRouteContext, isRouteError, jsonError } from '@/lib/server/auth';
import { rejectSeededDemoCloudWrite } from '@/lib/server/demoCloudGuard';
import { authCookieName } from '@/lib/supabase';

export const runtime = 'nodejs';

export async function DELETE(request: NextRequest) {
  const context = await getAuthenticatedRouteContext(request, 'account deletion');

  if (isRouteError(context)) {
    return context;
  }

  const demoWriteError = rejectSeededDemoCloudWrite(context.user);
  if (demoWriteError) {
    return demoWriteError;
  }

  const body = await readJsonBody<{ confirmation?: unknown } | null>(request, { maxBytes: 1024 });

  if (isApiError(body)) {
    return body;
  }

  if (body?.confirmation !== ACCOUNT_DELETION_PHRASE) {
    return jsonError(`Type ${ACCOUNT_DELETION_PHRASE} to confirm.`);
  }

  try {
    await deleteAccount(context.supabaseAdmin, context.user.id);
  } catch (error) {
    console.error('Account deletion failed.', error);
    return jsonError('We could not finish deleting your account. Please try again.', 500);
  }

  const response = NextResponse.json({ success: true });
  response.cookies.delete(authCookieName);
  return response;
}
