import { beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  canAccessJournalEntry,
  canCommentOnJournalEntry,
  loadSharedJournalEntries,
  loadSharedJournalEntry,
  revokeSharesBetween,
} from './journalSharing';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const OWNER = 'owner';
const FRIEND = 'friend';
let tables: Tables;

// Reads PostgREST filters such as "a.eq.1,b.eq.2" and "and(a.eq.1,b.eq.2),and(...)".
const matchesOr = (row: Row, filter: string) => {
  const groups = filter.startsWith('and(') ? filter.slice(4, -1).split('),and(').map((group) => group.split(',')) : filter.split(',').map((part) => [part]);
  return groups.some((group) =>
    group.every((part) => {
      const [column, , value] = part.split('.');
      return row[column] === value;
    })
  );
};

// Just enough of the Supabase query builder for the sharing rules.
const createClient = () =>
  ({
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let isDelete = false;
      const run = () => {
        const matches = tables[table].filter((row) => filters.every((filter) => filter(row)));
        if (isDelete) tables[table] = tables[table].filter((row) => !matches.includes(row));
        return matches;
      };
      const query = {
        select: () => query,
        order: () => query,
        range: () => query,
        delete: () => ((isDelete = true), query),
        eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
        in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
        or: (filter: string) => (filters.push((row) => matchesOr(row, filter)), query),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (result: unknown) => void) => {
          const data = run();
          resolve({ data, error: null, count: data.length });
        },
      };
      return query;
    },
  }) as unknown as SupabaseClient;

beforeEach(() => {
  tables = {
    journal_entries: [{ id: 'entry', user_id: OWNER, title: 'Trip', content: 'Text' }],
    journal_shares: [{ journal_entry_id: 'entry', shared_by: OWNER, shared_with: FRIEND, permission: 'comment', created_at: '2026-01-01' }],
    friendships: [{ requester_id: FRIEND, addressee_id: OWNER, status: 'accepted' }],
    profiles: [{ id: OWNER, email: 'owner@example.com' }],
  };
});

const readAccess = async () => {
  const client = createClient();
  return {
    open: await canAccessJournalEntry(client, 'entry', FRIEND),
    comment: await canCommentOnJournalEntry(client, 'entry', FRIEND),
    single: Boolean(await loadSharedJournalEntry(client, FRIEND, 'entry')),
    listed: (await loadSharedJournalEntries(client, FRIEND)).data.length,
  };
};

describe('shared entry access', () => {
  it('lets an accepted friend read and comment', async () => {
    expect(await readAccess()).toEqual({ open: true, comment: true, single: true, listed: 1 });
  });

  it.each(['pending', 'blocked', 'removed'])('denies everything when the friendship is %s, even if the share row remains', async (status) => {
    tables.friendships = status === 'removed' ? [] : [{ ...tables.friendships[0], status }];
    expect(await readAccess()).toEqual({ open: false, comment: false, single: false, listed: 0 });
  });

  it('keeps the owner in control of their own entry', async () => {
    tables.friendships = [];
    expect(await canAccessJournalEntry(createClient(), 'entry', OWNER)).toBe(true);
  });

  it('revokes shares in both directions and leaves other people alone', async () => {
    tables.journal_shares.push(
      { journal_entry_id: 'x', shared_by: FRIEND, shared_with: OWNER },
      { journal_entry_id: 'entry', shared_by: OWNER, shared_with: 'someone-else' }
    );
    await revokeSharesBetween(createClient(), OWNER, FRIEND);
    expect(tables.journal_shares).toEqual([{ journal_entry_id: 'entry', shared_by: OWNER, shared_with: 'someone-else' }]);
  });
});
