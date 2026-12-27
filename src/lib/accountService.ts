// Client-side wrapper for deleting the signed-in account.
import { isDemoMode } from '@/lib/demoMode';

export const ACCOUNT_DELETION_PHRASE = 'DELETE';

export async function deleteAccount(confirmation: string): Promise<{ success: boolean; error?: string }> {
  if (isDemoMode()) {
    return { success: false, error: 'The demo has no account to delete.' };
  }

  const response = await fetch('/api/account', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmation }),
  });

  return response.json();
}
