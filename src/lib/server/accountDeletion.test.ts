import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deleteAccount } from './accountDeletion';

type Row = Record<string, unknown>;

const LEAVER = 'leaver';
const FRIEND = 'friend';
let tables: Record<string, Row[]>;
let failures: Record<string, { code?: string; message: string }>;
const deleteUser = vi.fn(async () => ({ error: null }));

// Just enough of the Supabase client for account deletion.
const createClient = () =>
  ({
    auth: { admin: { deleteUser } },
    from: (table: string) => {
      const error = failures[table] ?? null;
      const matching = (column: string, value: unknown) => tables[table].filter((row) => row[column] === value);
      return {
        select: async () => (error ? { data: null, error } : { data: tables[table], error: null }),
        update: (values: Row) => ({
          eq: async (column: string, value: unknown) => {
            matching(column, value).forEach((row) => Object.assign(row, values));
            return { error };
          },
        }),
        delete: () => ({
          eq: async (column: string, value: unknown) => {
            if (!error) tables[table] = tables[table].filter((row) => row[column] !== value);
            return { error };
          },
        }),
      };
    },
  }) as unknown as SupabaseClient;

beforeEach(() => {
  deleteUser.mockClear();
  failures = {};
  tables = {
    journal_share_comments: [{ author_id: LEAVER }, { author_id: FRIEND }],
    journal_shares: [
      { shared_by: LEAVER, shared_with: FRIEND },
      { shared_by: FRIEND, shared_with: LEAVER },
      { shared_by: FRIEND, shared_with: 'other' },
    ],
    friendships: [
      { requester_id: LEAVER, addressee_id: FRIEND },
      { requester_id: 'other', addressee_id: LEAVER },
      { requester_id: FRIEND, addressee_id: 'other' },
    ],
    demo_journal_entries: [{ published_by: LEAVER }, { published_by: FRIEND }],
    demo_shared_journal_entries: [
      { id: '1', published_by: LEAVER, comments_payload: [] },
      { id: '2', published_by: FRIEND, comments_payload: [{ authorId: LEAVER }, { authorId: FRIEND }] },
    ],
    journal_entries: [{ user_id: LEAVER }, { user_id: FRIEND }],
    map_states: [{ user_id: LEAVER }, { user_id: FRIEND }],
    canva_connections: [{ user_id: LEAVER }, { user_id: FRIEND }],
    profiles: [{ id: LEAVER }, { id: FRIEND }],
  };
});

describe('deleteAccount', () => {
  it('removes every trace of the person, including comments in the public demo', async () => {
    await deleteAccount(createClient(), LEAVER);

    expect(JSON.stringify(tables)).not.toContain(LEAVER);
    expect(deleteUser).toHaveBeenCalledExactlyOnceWith(LEAVER);
  });

  it('leaves everyone else alone', async () => {
    await deleteAccount(createClient(), LEAVER);

    Object.values(tables).forEach((rows) => expect(rows).toHaveLength(1));
    expect(tables.demo_shared_journal_entries[0].comments_payload).toEqual([{ authorId: FRIEND }]);
  });

  it('keeps the sign-in when a step fails, so the person can try again', async () => {
    failures.journal_entries = { message: 'connection lost' };

    await expect(deleteAccount(createClient(), LEAVER)).rejects.toThrow('connection lost');
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it('works when the optional tables were never created', async () => {
    failures.canva_connections = { code: 'PGRST205', message: 'missing' };
    failures.demo_shared_journal_entries = { code: '42P01', message: 'missing' };

    await deleteAccount(createClient(), LEAVER);
    expect(deleteUser).toHaveBeenCalledOnce();
  });
});
