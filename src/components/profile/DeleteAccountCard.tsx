// Lets people permanently delete their account from the profile page.
'use client';

import React, { useState } from 'react';
import { LOCAL_MAP_OWNER_KEY } from '@/components/MapCloudSync';
import { Button, Card, Input } from '@/components/ui';
import { ACCOUNT_DELETION_PHRASE, deleteAccount } from '@/lib/accountService';
import { getImportedTripsStorageKey, getScrapbookStorageKey } from '@/lib/ai/storage';
import { signOut } from '@/lib/supabase';
import { useMapStore } from '@/store/mapStore';

// Scrapbook pages and imported trips are stored only in this browser.
const clearLocalAccountData = (userId: string) => {
  window.localStorage.removeItem(getScrapbookStorageKey(userId));
  window.localStorage.removeItem(getImportedTripsStorageKey(userId));
  window.localStorage.removeItem(LOCAL_MAP_OWNER_KEY);
  window.sessionStorage.clear();
  useMapStore.getState().reset();
};

export default function DeleteAccountCard({ userId }: { userId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setIsDeleting(true);

    try {
      const result = await deleteAccount(confirmation);

      if (!result.success) {
        setError(result.error || 'We could not delete your account. Please try again.');
        setIsDeleting(false);
        return;
      }
    } catch {
      setError('We could not delete your account. Please try again.');
      setIsDeleting(false);
      return;
    }

    // The account is gone, so finish even if the sign-out call fails. Signing out
    // comes first so the emptied map is never sent to the cloud.
    await signOut().catch(() => undefined);
    clearLocalAccountData(userId);
    window.location.replace('/login?accountDeleted=1');
  };

  return (
    <Card className="bg-white/90">
      <h2 className="text-2xl font-serif font-semibold text-ink">Delete account</h2>
      <p className="mt-2 max-w-2xl leading-6 text-ink/72">
        This permanently deletes your profile, journal entries, map, friends, shares, and comments. Friends lose access to
        anything you shared. It cannot be undone, so export any entries you want to keep first.
      </p>

      {isOpen ? (
        <form onSubmit={handleSubmit} className="mt-5 max-w-md space-y-4">
          <Input
            label={`Type ${ACCOUNT_DELETION_PHRASE} to confirm`}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
            autoComplete="off"
            autoFocus
            disabled={isDeleting}
          />
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              isLoading={isDeleting}
              disabled={confirmation !== ACCOUNT_DELETION_PHRASE}
              className="bg-red-700 text-white hover:bg-red-800"
            >
              Delete my account
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={isDeleting}
              onClick={() => {
                setIsOpen(false);
                setConfirmation('');
                setError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => setIsOpen(true)}
          className="mt-5 border-red-700 text-red-700 hover:bg-red-50"
        >
          Delete account
        </Button>
      )}
    </Card>
  );
}
