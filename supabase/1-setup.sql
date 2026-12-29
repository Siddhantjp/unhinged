-- Unhinged: the whole back end. Tables are closed to the app; it can only call the functions below,
-- so every rule (18+, 20 a day, 5 replies, who may see a face) is decided here and not in the browser.
create schema if not exists private;

create table public.settings (key text primary key, value text not null);
insert into public.settings values ('review_required','false'),('daily_scenes','20'),('daily_replies','5');
create table public.invites (code text primary key check (code = upper(code)), uses_left int not null check (uses_left >= 0), note text, created_at timestamptz not null default now());
create table public.admins (user_id uuid primary key references auth.users on delete cascade);
create table public.questions (id text primary key, cat text not null, text text not null);
insert into public.questions values
  ('ick','Fight me','What tiny thing gives you the instant ick?'),
  ('month','Chaos','What''s the most unhinged thing you did this month?'),
  ('food','Fight me','Defend your worst food opinion.'),
  ('illegal','Confess','What''s perfectly legal but feels illegal?'),
  ('redflag','Flirt','What red flag do you find weirdly cute?'),
  ('wedding','Desi','How would you get thrown out of a wedding?'),
  ('rishta','Desi','Give us your honest rishta bio.'),
  ('auto','Desi','What has an auto driver taught you about love?'),
  ('google','Confess','What''s the last embarrassing thing you googled?'),
  ('villain','Chaos','What''s your villain origin story?'),
  ('hill','Fight me','What pointless hill will you die on?'),
  ('lie','Confess','What lie do you tell every single time?'),
  ('zombie','Chaos','Zombies attack. Why should we save you?'),
  ('ex','Flirt','What would your ex''s review of you say?'),
  ('compliment','Flirt','What''s the weirdest compliment you''ve ever got?'),
  ('outfit','Flirt','Show us the outfit that never fails.'),
  ('crime','Confess','What petty crime are you guilty of?'),
  ('date200','Flirt','Plan a first date with only ₹200.'),
  ('mum','Desi','What would your mum warn me about?'),
  ('talent','Chaos','Show off your most useless talent.');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 24),
  dob date not null,
  gender text not null check (gender in ('woman','man','nonbinary')),
  want text[] not null check (cardinality(want) between 1 and 3 and want <@ array['woman','man','nonbinary']),
  city text not null check (char_length(city) between 1 and 40),
  paused boolean not null default false,
  banned boolean not null default false,
  consent_at timestamptz not null default now(),
  public_key text, key_backup text,
  created_at timestamptz not null default now());
create table public.refused (user_id uuid primary key references auth.users on delete cascade, at timestamptz not null default now()); -- said they were under 18
create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references public.profiles on delete cascade,
  q text not null references public.questions,
  face text not null check (face in ('show','reveal')),
  status text not null default 'uploading' check (status in ('uploading','pending','live','held','rejected')),
  has_blur boolean not null default false,
  created_at timestamptz not null default now());
create index on public.scenes (owner); create index on public.scenes (status, q);
create table public.lineup (
  viewer uuid not null references public.profiles on delete cascade,
  day date not null, scene uuid not null references public.scenes on delete cascade,
  pos int not null, seen boolean not null default false, primary key (viewer, day, scene));
create index on public.lineup (viewer, scene);
create table public.replies (
  id uuid primary key default gen_random_uuid(),
  sender uuid not null references public.profiles on delete cascade,
  recipient uuid not null references public.profiles on delete cascade,
  scene uuid not null references public.scenes on delete cascade,
  text text not null check (char_length(text) between 1 and 200), sec int not null default 0,
  status text not null default 'sent' check (status in ('sent','accepted','ignored')),
  day date not null, created_at timestamptz not null default now(), unique (sender, recipient));
create index on public.replies (recipient, status);
create table public.matches (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references public.profiles on delete cascade, b uuid not null references public.profiles on delete cascade,
  opener uuid not null, opener_text text not null, created_at timestamptz not null default now(), check (a < b), unique (a, b));
create index on public.matches (b);
-- Only ciphertext is ever stored here. The keys that open it stay on people's devices.
create table public.messages (
  id bigint generated always as identity primary key,
  match uuid not null references public.matches on delete cascade,
  sender uuid not null references public.profiles on delete cascade,
  iv text not null check (char_length(iv) between 12 and 32), ct text not null check (char_length(ct) between 8 and 6000),
  created_at timestamptz not null default now());
create index on public.messages (match, id);
create table public.blocks (blocker uuid not null references public.profiles on delete cascade, blocked uuid not null references public.profiles on delete cascade, primary key (blocker, blocked));
create index on public.blocks (blocked);
create table public.hidden (viewer uuid not null references public.profiles on delete cascade, scene uuid not null references public.scenes on delete cascade, primary key (viewer, scene));
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid references public.profiles on delete set null, person uuid references public.profiles on delete set null, scene uuid references public.scenes on delete set null,
  reason text not null check (reason in ('nudity','impersonation','harassment','underage','other')),
  evidence jsonb, urgent boolean not null, open boolean not null default true, outcome text,
  created_at timestamptz not null default now(), closed_at timestamptz);

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename in
    ('settings','invites','admins','questions','profiles','refused','scenes','lineup','replies','matches','messages','blocks','hidden','reports') loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop; end $$;

-- helpers ---------------------------------------------------------------
create function private.today() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date $$;
create function private.age(d date) returns int language sql stable set search_path = '' as $$ select extract(year from age(private.today(), d))::int $$;
create function private.setting(k text) returns text language sql stable security definer set search_path = '' as $$ select value from public.settings where key = k $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
create function private.me() returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles; begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'no_profile'; end if;
  if p.banned then raise exception 'banned'; end if;
  return p; end $$;
create function private.blocked(x uuid, y uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;
create function private.matched(x uuid, y uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches where a = least(x, y) and b = greatest(x, y)) $$;
-- the recipient of a waiting reply may see the sender's face before deciding; the sender agreed to that when sending
create function private.replied_to(p_sender uuid, p_recipient uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.replies where sender = p_sender and recipient = p_recipient and status = 'sent') $$;
create function private.knows(viewer_id uuid, owner_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.matched(viewer_id, owner_id) or private.replied_to(owner_id, viewer_id)
    or exists (select 1 from public.lineup l join public.scenes s on s.id = l.scene where l.viewer = viewer_id and s.owner = owner_id and l.day >= private.today() - 1) $$;
create function private.sees_face(viewer_id uuid, s public.scenes) returns boolean language sql stable security definer set search_path = '' as $$
  select s.owner = viewer_id or private.matched(viewer_id, s.owner) or private.replied_to(s.owner, viewer_id) or (s.face = 'show' and private.knows(viewer_id, s.owner)) $$;
create function private.card(viewer_id uuid, s public.scenes) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'q', s.q, 'face', s.face, 'owner', p.id, 'name', p.name, 'age', private.age(p.dob), 'city', p.city,
    'file', s.owner || '/' || s.id || '/' || case when private.sees_face(viewer_id, s) then 'clear' else 'blur' end)
  from public.profiles p where p.id = s.owner $$;
create function private.best_scene(owner_id uuid) returns public.scenes language sql stable security definer set search_path = '' as $$
  select * from public.scenes where owner = owner_id and status = 'live' order by created_at desc limit 1 $$;

-- account ---------------------------------------------------------------
create function public.join_app(p_name text, p_dob date, p_gender text, p_want text[], p_city text, p_invite text) returns text
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); begin
  if u is null then raise exception 'signed_out'; end if;
  if exists (select 1 from public.refused where user_id = u) then return 'under_age'; end if;
  if exists (select 1 from public.profiles where id = u) then return 'ok'; end if;
  if p_dob is null or p_dob > private.today() or private.age(p_dob) > 109 then raise exception 'bad_dob'; end if;
  if private.age(p_dob) < 18 then insert into public.refused values (u); return 'under_age'; end if;
  update public.invites set uses_left = uses_left - 1 where code = upper(trim(p_invite)) and uses_left > 0;
  if not found then return 'bad_invite'; end if;
  insert into public.profiles (id, name, dob, gender, want, city) values (u, trim(p_name), p_dob, p_gender, (select array_agg(distinct w) from unnest(p_want) w), trim(p_city));
  return 'ok'; end $$;

create function public.my_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); p public.profiles; begin
  if u is null then raise exception 'signed_out'; end if;
  select * into p from public.profiles where id = u;
  if p.id is null then return jsonb_build_object('refused', exists (select 1 from public.refused where user_id = u), 'admin', private.is_admin()); end if;
  if p.banned then return jsonb_build_object('banned', true); end if;
  return jsonb_build_object(
    'me', jsonb_build_object('id', p.id, 'name', p.name, 'age', private.age(p.dob), 'gender', p.gender, 'want', p.want, 'city', p.city, 'paused', p.paused, 'public_key', p.public_key, 'key_backup', p.key_backup),
    'admin', private.is_admin(),
    'mine', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'q', s.q, 'face', s.face, 'status', s.status, 'has_blur', s.has_blur) order by s.created_at desc), '[]') from public.scenes s where s.owner = u and s.status <> 'uploading'),
    'seen', (select count(*) from public.lineup where viewer = u and day = private.today() and seen),
    'daily', private.setting('daily_scenes')::int,
    'replies_left', greatest(0, private.setting('daily_replies')::int - (select count(*) from public.replies where sender = u and day = private.today())),
    'incoming', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text, 'my_q', ms.q, 'scene', private.card(u, private.best_scene(r.sender))) order by r.created_at desc), '[]')
      from public.replies r join public.scenes ms on ms.id = r.scene join public.profiles sp on sp.id = r.sender
      where r.recipient = u and r.status = 'sent' and not sp.banned and not private.blocked(u, r.sender) and (private.best_scene(r.sender)).id is not null),
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'text', r.text, 'scene', private.card(u, s)) order by r.created_at desc), '[]')
      from public.replies r join public.scenes s on s.id = r.scene join public.profiles rp on rp.id = r.recipient
      where r.sender = u and r.status <> 'accepted' and s.status = 'live' and not rp.banned and private.knows(u, r.recipient) and not private.blocked(u, r.recipient)),
    'matches', (select coalesce(jsonb_agg(x order by x->>'at' desc), '[]') from (
      select jsonb_build_object('id', m.id, 'person', o.id, 'name', o.name, 'age', private.age(o.dob), 'city', o.city, 'public_key', o.public_key,
        'opener', m.opener, 'opener_text', m.opener_text, 'scene', case when (private.best_scene(o.id)).id is not null then private.card(u, private.best_scene(o.id)) end,
        'last', (select jsonb_build_object('id', g.id, 'sender', g.sender, 'iv', g.iv, 'ct', g.ct) from public.messages g where g.match = m.id order by g.id desc limit 1),
        'at', coalesce((select max(g.created_at) from public.messages g where g.match = m.id), m.created_at)) x
      from public.matches m join public.profiles o on o.id = case when m.a = u then m.b else m.a end
      where u in (m.a, m.b) and not o.banned and not private.blocked(u, o.id)) t)); end $$;

create function public.set_paused(p boolean) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me(); update public.profiles set paused = p where id = auth.uid(); end $$;
create function public.set_want(p_want text[]) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me(); update public.profiles set want = (select array_agg(distinct w) from unnest(p_want) w) where id = auth.uid();
  delete from public.lineup where viewer = auth.uid() and day = private.today() and not seen; end $$;
create function public.set_key(p_public text, p_backup text) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me();
  if char_length(p_public) not between 40 and 400 or char_length(p_backup) not between 40 and 1200 then raise exception 'bad_key'; end if;
  update public.profiles set public_key = p_public, key_backup = p_backup where id = auth.uid(); end $$;
create function public.delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin if auth.uid() is null then raise exception 'signed_out'; end if; delete from auth.users where id = auth.uid(); end $$;

-- scenes ----------------------------------------------------------------
create function public.new_scene(p_q text, p_face text) returns uuid language plpgsql security definer set search_path = '' as $$
declare i uuid; begin
  perform private.me(); perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 1));
  delete from public.scenes where owner = auth.uid() and status = 'uploading' and created_at < now() - interval '1 hour';
  if (select count(*) from public.scenes where owner = auth.uid() and created_at > now() - interval '1 day') >= 6 then raise exception 'too_many_today'; end if;
  if (select count(*) from public.scenes where owner = auth.uid()) >= 12 then raise exception 'too_many_scenes'; end if;
  insert into public.scenes (owner, q, face) values (auth.uid(), p_q, p_face) returning id into i; return i; end $$;
create function public.finish_scene(p_id uuid) returns text language plpgsql security definer set search_path = '' as $$
declare s public.scenes; base text; blur boolean; st text; begin
  perform private.me(); select * into s from public.scenes where id = p_id and owner = auth.uid() and status = 'uploading' for update;
  if s.id is null then raise exception 'no_scene'; end if; base := s.owner || '/' || s.id || '/';
  if not exists (select 1 from storage.objects where bucket_id = 'scenes' and name = base || 'clear') then raise exception 'no_video'; end if;
  blur := exists (select 1 from storage.objects where bucket_id = 'scenes' and name = base || 'blur');
  if s.face = 'reveal' and not blur then raise exception 'no_video'; end if;
  st := case when private.setting('review_required') = 'true' then 'pending' else 'live' end;
  update public.scenes set status = st, has_blur = blur where id = p_id; return st; end $$;
create function public.set_face(p_id uuid, p_face text) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me(); update public.scenes set face = p_face where id = p_id and owner = auth.uid() and (p_face = 'show' or has_blur);
  if not found then raise exception 'no_scene'; end if; end $$;
create function public.delete_scene(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me(); delete from public.scenes where id = p_id and owner = auth.uid(); end $$;

-- feed ------------------------------------------------------------------
create function public.feed(p_filter text[] default '{}', p_new boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.profiles := private.me(); d date := private.today(); lim int := private.setting('daily_scenes')::int; n_seen int; n_wait int; begin
  if not exists (select 1 from public.scenes where owner = p.id and status in ('pending','live','held')) then raise exception 'need_scene'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p.id::text, 2));
  -- drop anything that has stopped being showable since it was dealt
  delete from public.lineup l using public.scenes s join public.profiles o on o.id = s.owner where l.scene = s.id and l.viewer = p.id and l.day = d and not l.seen
    and (p_new or s.status <> 'live' or o.banned or o.paused or private.blocked(p.id, o.id) or (cardinality(p_filter) > 0 and not s.q = any (p_filter)));
  select count(*) filter (where seen), count(*) filter (where not seen) into n_seen, n_wait from public.lineup where viewer = p.id and day = d;
  insert into public.lineup (viewer, day, scene, pos)
  select p.id, d, id, 1000 * n_seen + row_number() over (order by ord) + n_wait from (
    select id, own_rank * 100000.0 + ever * 10000.0 + row_number() over (partition by own_rank, ever, face order by near desc, random()) / case face when 'reveal' then 0.3 else 0.7 end as ord from (
      select s.id, s.face, (lower(o.city) = lower(p.city)) as near, row_number() over (partition by s.owner order by random()) as own_rank,
        (exists (select 1 from public.lineup e where e.viewer = p.id and e.scene = s.id and e.seen))::int as ever
      from public.scenes s join public.profiles o on o.id = s.owner
      where s.status = 'live' and o.id <> p.id and not o.banned and not o.paused and o.gender = any (p.want) and p.gender = any (o.want)
        and (cardinality(p_filter) = 0 or s.q = any (p_filter)) and not private.blocked(p.id, o.id) and not private.matched(p.id, o.id)
        and not exists (select 1 from public.replies r where (r.sender = p.id and r.recipient = o.id) or (r.sender = o.id and r.recipient = p.id))
        and not exists (select 1 from public.hidden h where h.viewer = p.id and h.scene = s.id)
        and not exists (select 1 from public.lineup t where t.viewer = p.id and t.day = d and t.scene = s.id)) c) k
  order by ord limit greatest(0, lim - n_seen - n_wait);
  return (select coalesce(jsonb_agg(private.card(p.id, s) order by l.pos), '[]') from public.lineup l join public.scenes s on s.id = l.scene where l.viewer = p.id and l.day = d and not l.seen); end $$;
create function public.mark_seen(p_scene uuid) returns int language plpgsql security definer set search_path = '' as $$
begin perform private.me(); update public.lineup set seen = true where viewer = auth.uid() and day = private.today() and scene = p_scene;
  return (select count(*) from public.lineup where viewer = auth.uid() and day = private.today() and seen); end $$;
create function public.person(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := (private.me()).id; begin
  if private.blocked(u, p_id) or not private.knows(u, p_id) then raise exception 'not_allowed'; end if;
  return (select coalesce(jsonb_agg(private.card(u, s) order by s.created_at desc), '[]') from public.scenes s join public.profiles o on o.id = s.owner
    where s.owner = p_id and s.status = 'live' and not o.banned and not exists (select 1 from public.hidden h where h.viewer = u and h.scene = s.id)); end $$;

-- replies and matches ---------------------------------------------------
create function public.send_reply(p_scene uuid, p_text text, p_sec int) returns void language plpgsql security definer set search_path = '' as $$
declare p public.profiles := private.me(); s public.scenes; t text := trim(p_text); begin
  perform pg_advisory_xact_lock(hashtextextended(p.id::text, 3));
  select * into s from public.scenes where id = p_scene and status = 'live';
  if s.id is null or s.owner = p.id or private.blocked(p.id, s.owner) or not exists (select 1 from public.lineup where viewer = p.id and scene = p_scene and day >= private.today() - 1) then raise exception 'not_allowed'; end if;
  if (private.best_scene(p.id)).id is null then raise exception 'scene_in_review'; end if;
  if (select count(*) from public.replies where sender = p.id and day = private.today()) >= private.setting('daily_replies')::int then raise exception 'no_replies_left'; end if;
  if char_length(t) not between 1 and 200 then raise exception 'bad_text'; end if;
  if t ~* '(https?:|www\.|\m[\w-]+\.(com|in|net|org|me|io|co)\M)' or t ~ '\S+@\S+' or t ~ '(^|\s)@\w{2,}' or t ~ '(\d[\s().-]*){8,}' then raise exception 'contact_details'; end if;
  if exists (select 1 from public.replies where (sender = p.id and recipient = s.owner) or (sender = s.owner and recipient = p.id)) then raise exception 'already_replied'; end if;
  insert into public.replies (sender, recipient, scene, text, sec, day) values (p.id, s.owner, s.id, t, greatest(0, least(15, coalesce(p_sec, 0))), private.today()); end $$;
create function public.answer_reply(p_id uuid, p_accept boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare p public.profiles := private.me(); r public.replies; m uuid; begin
  update public.replies set status = case when p_accept then 'accepted' else 'ignored' end where id = p_id and recipient = p.id and status = 'sent' and not private.blocked(p.id, sender) returning * into r;
  if r.id is null then raise exception 'not_allowed'; end if;
  if p_accept then insert into public.matches (a, b, opener, opener_text) values (least(r.sender, r.recipient), greatest(r.sender, r.recipient), r.sender, r.text) returning id into m; end if;
  return m; end $$;

-- chat: ciphertext in, ciphertext out ------------------------------------
create function private.in_match(p_match uuid) returns void language plpgsql stable security definer set search_path = '' as $$
declare u uuid := (private.me()).id; begin
  if not exists (select 1 from public.matches m where m.id = p_match and u in (m.a, m.b) and not private.blocked(m.a, m.b)) then raise exception 'not_allowed'; end if; end $$;
create function public.send_message(p_match uuid, p_iv text, p_ct text) returns bigint language plpgsql security definer set search_path = '' as $$
declare i bigint; begin perform private.in_match(p_match);
  if (select count(*) from public.messages where sender = auth.uid() and created_at > now() - interval '1 minute') >= 40 then raise exception 'slow_down'; end if;
  insert into public.messages (match, sender, iv, ct) values (p_match, auth.uid(), p_iv, p_ct) returning id into i; return i; end $$;
create function public.get_messages(p_match uuid, p_after bigint default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin perform private.in_match(p_match);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'sender', sender, 'iv', iv, 'ct', ct, 'at', created_at) order by id), '[]')
    from (select * from public.messages where match = p_match and id > p_after order by id desc limit 300) t); end $$;
create function public.unmatch(p_match uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.in_match(p_match); delete from public.matches where id = p_match; end $$;

-- safety ----------------------------------------------------------------
create function public.block_person(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform private.me(); if p_id = auth.uid() then raise exception 'not_allowed'; end if;
  insert into public.blocks values (auth.uid(), p_id) on conflict do nothing; end $$;
create function public.report(p_person uuid, p_scene uuid, p_reason text, p_evidence jsonb default null) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := (private.me()).id; urgent boolean := p_reason in ('nudity','impersonation','underage'); begin
  if (select count(*) from public.reports where reporter = u and created_at > now() - interval '1 day') >= 20 then raise exception 'slow_down'; end if;
  if p_person = u or not private.knows(u, p_person) then raise exception 'not_allowed'; end if;
  if p_scene is not null and not exists (select 1 from public.scenes where id = p_scene and owner = p_person) then raise exception 'not_allowed'; end if;
  if pg_column_size(p_evidence) > 60000 then raise exception 'too_big'; end if;
  insert into public.reports (reporter, person, scene, reason, evidence, urgent) values (u, p_person, p_scene, p_reason, p_evidence, urgent);
  if p_scene is not null then insert into public.hidden values (u, p_scene) on conflict do nothing;
    if urgent then update public.scenes set status = 'held' where id = p_scene and status = 'live'; end if; end if; end $$;

-- the reviewer's desk ---------------------------------------------------
create function public.admin_queue() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin if not private.is_admin() then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'scenes', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'q', s.q, 'owner', s.owner, 'name', p.name, 'age', private.age(p.dob), 'at', s.created_at, 'file', s.owner || '/' || s.id || '/clear') order by s.created_at), '[]')
      from public.scenes s join public.profiles p on p.id = s.owner where s.status = 'pending' and not p.banned),
    'reports', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'urgent', r.urgent, 'at', r.created_at, 'person', r.person, 'name', p.name, 'age', private.age(p.dob), 'evidence', r.evidence, 'scene', r.scene, 'status', s.status, 'q', s.q,
        'file', case when s.id is not null then s.owner || '/' || s.id || '/clear' end, 'times', (select count(*) from public.reports x where x.person = r.person)) order by r.urgent desc, r.created_at), '[]')
      from public.reports r left join public.profiles p on p.id = r.person left join public.scenes s on s.id = r.scene where r.open)); end $$;
create function public.admin_scene(p_id uuid, p_ok boolean) returns void language plpgsql security definer set search_path = '' as $$
begin if not private.is_admin() then raise exception 'not_allowed'; end if;
  update public.scenes set status = case when p_ok then 'live' else 'rejected' end where id = p_id and status <> 'uploading'; end $$;
create function public.admin_report(p_id bigint, p_action text) returns void language plpgsql security definer set search_path = '' as $$
declare r public.reports; begin if not private.is_admin() then raise exception 'not_allowed'; end if;
  if p_action not in ('restore','remove','ban') then raise exception 'bad_action'; end if;
  update public.reports set open = false, outcome = p_action, closed_at = now() where id = p_id returning * into r;
  if p_action = 'restore' then update public.scenes set status = 'live' where id = r.scene and status = 'held' and not exists (select 1 from public.reports where scene = r.scene and open and urgent);
  else update public.scenes set status = 'rejected' where id = r.scene; end if;
  if p_action = 'ban' then update public.profiles set banned = true where id = r.person; end if; end $$;

-- files: a private bucket, opened one viewer at a time ---------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('scenes', 'scenes', false, 8388608, array['video/mp4','video/webm']);
create function private.can_upload(n text) returns boolean language sql stable security definer set search_path = '' as $$
  select split_part(n, '/', 1) = auth.uid()::text and split_part(n, '/', 3) in ('clear','blur') and split_part(n, '/', 4) = ''
    and exists (select 1 from public.scenes where id::text = split_part(n, '/', 2) and owner = auth.uid() and status = 'uploading') $$;
create function private.can_view(n text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); s public.scenes; begin
  if u is null then return false; end if;
  select * into s from public.scenes where id::text = split_part(n, '/', 2) and owner::text = split_part(n, '/', 1);
  if s.id is null then return false; end if;
  if s.owner = u or private.is_admin() then return true; end if;
  if s.status <> 'live' or private.blocked(u, s.owner) or exists (select 1 from public.profiles where id in (u, s.owner) and banned) or not private.knows(u, s.owner) then return false; end if;
  return split_part(n, '/', 3) = 'blur' or private.sees_face(u, s); end $$;
create policy "own uploads" on storage.objects for insert to authenticated with check (bucket_id = 'scenes' and private.can_upload(name));
create policy "allowed viewers" on storage.objects for select to authenticated using (bucket_id = 'scenes' and private.can_view(name));
create policy "own deletes" on storage.objects for delete to authenticated using (bucket_id = 'scenes' and split_part(name, '/', 1) = auth.uid()::text);

-- who may call what -------------------------------------------------------
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.can_upload(text), private.can_view(text) to authenticated;
do $$ declare f record; begin
  for f in select oid::regprocedure as sig from pg_proc where pronamespace = 'public'::regnamespace and proname in
    ('join_app','my_state','set_paused','set_want','set_key','delete_me','new_scene','finish_scene','set_face','delete_scene','feed','mark_seen','person','send_reply','answer_reply','send_message','get_messages','unmatch','block_person','report','admin_queue','admin_scene','admin_report') loop
    execute format('revoke all on function %s from public, anon', f.sig); execute format('grant execute on function %s to authenticated', f.sig);
  end loop; end $$;
