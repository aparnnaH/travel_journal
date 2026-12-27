-- Baseline RLS for the app-owned base tables.
-- Run this after the base profiles and journal_entries tables exist.

alter table public.profiles enable row level security;
alter table public.journal_entries enable row level security;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

-- Profiles are created and changed only through the app's API (service role), which
-- takes the email from the signed-in account. With write access here, a user could
-- put someone else's email on their own profile. The revoke also covers policies
-- added under other names.
drop policy if exists "Users can create their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;

-- Reset any profile email that does not match its account.
update public.profiles profile
set email = lower(account.email)
from auth.users account
where account.id = profile.id
  and account.email is not null
  and profile.email is distinct from lower(account.email);

drop policy if exists "Users can view their own journal entries" on public.journal_entries;
create policy "Users can view their own journal entries"
  on public.journal_entries for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own journal entries" on public.journal_entries;
create policy "Users can create their own journal entries"
  on public.journal_entries for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own journal entries" on public.journal_entries;
create policy "Users can update their own journal entries"
  on public.journal_entries for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own journal entries" on public.journal_entries;
create policy "Users can delete their own journal entries"
  on public.journal_entries for delete
  using (auth.uid() = user_id);
