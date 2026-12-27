import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE } from './[friendshipId]/route';
import { PATCH, POST } from './request/route';
import { GET } from './route';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, accounts: {} as Record<string, string> }));

vi.mock('@/lib/server/apiSafety', () => ({ checkApiRateLimit: () => null }));
vi.mock('@/lib/supabaseAdmin', () => {
  const split = (filter: string) => (filter.startsWith('and(') ? filter.slice(4, -1).split('),and(') : filter.split(','));
  const matchesOr = (row: Row, filter: string) =>
    split(filter).some((group) =>
      group.split(',').every((part) => {
        const [column, operator, value] = part.split('.');
        return operator === 'neq' ? row[column] !== value : row[column] === value;
      })
    );

  // Just enough of the Supabase client for the friend routes.
  const from = (table: string) => {
    const filters: ((row: Row) => boolean)[] = [];
    let change: Row | null = null;
    let inserted: Row | null = null;
    let isDelete = false;
    const run = () => {
      if (inserted) return db.tables[table].push(inserted), [inserted];
      const rows = db.tables[table].filter((row) => filters.every((filter) => filter(row)));
      if (change) rows.forEach((row) => Object.assign(row, change));
      if (isDelete) db.tables[table] = db.tables[table].filter((row) => !rows.includes(row));
      return rows;
    };
    const query = {
      select: () => query,
      order: () => query,
      insert: (row: Row) => ((inserted = { id: 'new', ...row }), query),
      update: (row: Row) => ((change = row), query),
      delete: () => ((isDelete = true), query),
      eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), query),
      in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), query),
      or: (filter: string) => (filters.push((row) => matchesOr(row, filter)), query),
      single: async () => ({ data: run()[0], error: null }),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (resolve: (result: unknown) => void) => resolve({ data: run(), error: null }),
    };
    return query;
  };
  const account = (id: string) => (db.accounts[id] ? { id, email: db.accounts[id] } : null);

  return {
    getSupabaseAdmin: () => ({
      from,
      auth: {
        // The test token is the user ID.
        getUser: async (token: string) => ({ data: { user: account(token) }, error: null }),
        admin: {
          getUserById: async (id: string) => ({ data: { user: account(id) }, error: account(id) ? null : { status: 404, message: 'User not found' } }),
        },
      },
    }),
  };
});

const request = (userId: string, method: string, body?: Row) =>
  new NextRequest('http://localhost/api/friends', {
    method,
    headers: { authorization: `Bearer ${userId}` },
    body: body && JSON.stringify(body),
  });
const act = (userId: string, action: string) => PATCH(request(userId, 'PATCH', { friendshipId: 'f1', action }));
const remove = (userId: string) => DELETE(request(userId, 'DELETE'), { params: Promise.resolve({ friendshipId: 'f1' }) });
const invite = (userId: string, email: string) => POST(request(userId, 'POST', { email }));
const blockedList = async (userId: string) => (await (await GET(request(userId, 'GET'))).json()).data.blocked;

beforeEach(() => {
  db.accounts = { ana: 'ana@example.com', ben: 'ben@example.com', eve: 'eve@example.com' };
  db.tables = {
    profiles: Object.entries(db.accounts).map(([id, email]) => ({ id, email })),
    friendships: [{ id: 'f1', requester_id: 'ana', addressee_id: 'ben', status: 'accepted', blocked_by: null }],
    journal_shares: [],
  };
});

describe('a blocked friendship', () => {
  beforeEach(async () => {
    expect((await act('ben', 'block')).status).toBe(200);
  });

  const expectStillBlocked = () => expect(db.tables.friendships).toMatchObject([{ id: 'f1', status: 'blocked', blocked_by: 'ben' }]);

  it('cannot be removed by the blocked person', async () => {
    expect((await remove('ana')).status).toBe(404);
    expectStillBlocked();
  });

  it.each(['block', 'accept'])('cannot be changed by the blocked person with "%s"', async (action) => {
    expect((await act('ana', action)).status).toBe(404);
    expectStillBlocked();
  });

  it('answers a new request like an unknown email', async () => {
    const blocked = await invite('ana', 'ben@example.com');
    const unknown = await invite('ana', 'nobody@example.com');
    expect([blocked.status, await blocked.json()]).toEqual([unknown.status, await unknown.json()]);
    expectStillBlocked();
  });

  it('is listed only for the person who blocked', async () => {
    expect(await blockedList('ana')).toEqual([]);
    expect(await blockedList('ben')).toHaveLength(1);
  });

  it('can be removed by the person who blocked', async () => {
    expect((await remove('ben')).status).toBe(200);
    expect(db.tables.friendships).toEqual([]);
  });
});

describe('other friendship changes', () => {
  it('lets either friend remove an accepted friendship', async () => {
    expect((await remove('ana')).status).toBe(200);
    expect(db.tables.friendships).toEqual([]);
  });

  it('keeps outsiders away', async () => {
    expect((await remove('eve')).status).toBe(403);
    expect((await act('eve', 'block')).status).toBe(404);
    expect(db.tables.friendships).toMatchObject([{ status: 'accepted' }]);
  });

  it('does not treat an unknown action as a block', async () => {
    expect((await act('ana', 'toString')).status).toBe(400);
    expect(db.tables.friendships).toMatchObject([{ status: 'accepted' }]);
  });
});

describe('friend request lookup', () => {
  const claimBensEmail = () => Object.assign(db.tables.profiles.find((row) => row.id === 'eve')!, { email: 'ben@example.com' });

  beforeEach(() => {
    db.tables.friendships = [];
  });

  it('reaches the real owner when someone else claims the email', async () => {
    claimBensEmail();
    db.tables.profiles.reverse();
    expect((await invite('ana', 'Ben@example.com')).status).toBe(200);
    expect(db.tables.friendships).toMatchObject([{ requester_id: 'ana', addressee_id: 'ben' }]);
  });

  it('finds nobody when only an impostor has the email', async () => {
    claimBensEmail();
    db.tables.profiles = db.tables.profiles.filter((row) => row.id !== 'ben');
    delete db.accounts.ben;
    expect((await invite('ana', 'ben@example.com')).status).toBe(202);
    expect(db.tables.friendships).toEqual([]);
  });
});
