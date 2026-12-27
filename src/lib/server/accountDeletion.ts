// Permanently removes a person's account and everything stored for it.
import type { SupabaseClient } from '@supabase/supabase-js';

// The Canva and demo tables come from optional SQL files, so they may not exist.
const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205']);

type QueryError = { code?: string; message: string } | null;

const assertDone = (error: QueryError) => {
  if (error && !MISSING_TABLE_CODES.has(error.code ?? '')) {
    throw new Error(error.message);
  }
};

// Published demo entries keep a copy of their comments, including the author's name.
async function removeCommentsFromPublicDemo(supabaseAdmin: SupabaseClient, userId: string) {
  const { data, error } = await supabaseAdmin.from('demo_shared_journal_entries').select('id,comments_payload');
  assertDone(error);

  for (const row of data ?? []) {
    const comments: { authorId?: string }[] = Array.isArray(row.comments_payload) ? row.comments_payload : [];
    const remaining = comments.filter((comment) => comment.authorId !== userId);

    if (remaining.length < comments.length) {
      const { error: updateError } = await supabaseAdmin
        .from('demo_shared_journal_entries')
        .update({ comments_payload: remaining })
        .eq('id', row.id);
      assertDone(updateError);
    }
  }
}

// Deletes each table explicitly instead of trusting cascades, because the base
// tables are not defined in this repo. The sign-in goes last: if a step fails,
// the person can still sign in and try again.
export async function deleteAccount(supabaseAdmin: SupabaseClient, userId: string) {
  const ownedRows: [table: string, column: string][] = [
    ['journal_share_comments', 'author_id'],
    ['journal_shares', 'shared_by'],
    ['journal_shares', 'shared_with'],
    ['friendships', 'requester_id'],
    ['friendships', 'addressee_id'],
    ['demo_journal_entries', 'published_by'],
    ['demo_shared_journal_entries', 'published_by'],
    // Other people's comments on these entries go with them.
    ['journal_entries', 'user_id'],
    ['map_states', 'user_id'],
    ['canva_connections', 'user_id'],
    ['profiles', 'id'],
  ];

  await removeCommentsFromPublicDemo(supabaseAdmin, userId);

  for (const [table, column] of ownedRows) {
    const { error } = await supabaseAdmin.from(table).delete().eq(column, userId);
    assertDone(error);
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  assertDone(error);
}
