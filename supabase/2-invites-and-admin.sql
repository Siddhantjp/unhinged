-- Run each part on its own in the Supabase SQL editor.

-- A. Make an invite code before anyone joins. Pick your own code and how many people may use it.
insert into public.invites (code, uses_left, note) values ('CHANGE-ME', 25, 'first group');

-- B. After you've joined the app yourself, make your own account a reviewer. Use the email you joined with.
insert into public.admins select id from auth.users where email = 'you@example.com';

-- Useful later --------------------------------------------------------------
-- Stop an invite code:                 update public.invites set uses_left = 0 where code = 'CHANGE-ME';
-- See who's here:                      select name, city, created_at, banned from public.profiles order by created_at desc;
-- Let someone back in after a ban:     update public.profiles set banned = false where id = '...';
