-- =============================================================================
-- QTCrew Hub: Supabase schema
-- Run this whole file once in Supabase Dashboard -> SQL Editor -> New query.
-- It is idempotent where practical (safe to re-run on a fresh project).
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('member', 'mod', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.channel_kind as enum ('feed', 'chat', 'announcements', 'schedule', 'checklist', 'playlist');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_kind as enum ('like', 'reply', 'mention', 'announcement', 'reaction');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id               uuid primary key references auth.users(id) on delete cascade,
  username         text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name     text check (char_length(display_name) <= 50),
  avatar_url       text,
  bio              text check (char_length(bio) <= 160),
  status_text      text check (char_length(status_text) <= 80),
  role             public.user_role not null default 'member',
  invite_redeemed  boolean not null default false,
  invite_code_used text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Invite codes
-- -----------------------------------------------------------------------------
create table if not exists public.invite_codes (
  code        text primary key check (code ~ '^[A-Z0-9-]{4,32}$'),
  created_by  uuid references public.profiles(id) on delete set null,
  max_uses    integer not null default 1 check (max_uses > 0),
  uses        integer not null default 0 check (uses >= 0),
  expires_at  timestamptz,
  active      boolean not null default true,
  note        text,
  created_at  timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Channels
-- -----------------------------------------------------------------------------
create table if not exists public.channels (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique check (slug ~ '^[a-z0-9-]{2,32}$'),
  name         text not null,
  description  text,
  kind         public.channel_kind not null default 'feed',
  category     text not null default 'Community',
  position     integer not null default 0,
  emoji        text,
  banner_url   text,
  mod_only_post boolean not null default false,
  created_at   timestamptz not null default now()
);

create index if not exists channels_category_position_idx on public.channels (category, position);

-- -----------------------------------------------------------------------------
-- Posts (community feed + threaded replies)
-- -----------------------------------------------------------------------------
create table if not exists public.posts (
  id           uuid primary key default gen_random_uuid(),
  channel_id   uuid not null references public.channels(id) on delete cascade,
  author_id    uuid not null references public.profiles(id) on delete cascade,
  parent_id    uuid references public.posts(id) on delete cascade,
  content      text not null default '' check (char_length(content) <= 2000),
  media_urls   text[] not null default '{}' check (coalesce(array_length(media_urls, 1), 0) <= 4),
  link_url     text,
  like_count   integer not null default 0,
  reply_count  integer not null default 0,
  pinned       boolean not null default false,
  created_at   timestamptz not null default now(),
  edited_at    timestamptz,
  search_tsv   tsvector generated always as (to_tsvector('simple', coalesce(content, ''))) stored,
  constraint posts_not_empty check (char_length(content) > 0 or coalesce(array_length(media_urls, 1), 0) > 0 or link_url is not null)
);

create index if not exists posts_channel_created_idx on public.posts (channel_id, created_at desc) where parent_id is null;
create index if not exists posts_parent_idx on public.posts (parent_id, created_at);
create index if not exists posts_author_idx on public.posts (author_id);
create index if not exists posts_search_idx on public.posts using gin (search_tsv);
create index if not exists posts_content_trgm_idx on public.posts using gin (content gin_trgm_ops);

create table if not exists public.post_likes (
  post_id    uuid not null references public.posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- -----------------------------------------------------------------------------
-- Chat messages + emoji reactions
-- -----------------------------------------------------------------------------
create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  channel_id   uuid not null references public.channels(id) on delete cascade,
  author_id    uuid not null references public.profiles(id) on delete cascade,
  reply_to_id  uuid references public.messages(id) on delete set null,
  content      text not null default '' check (char_length(content) <= 4000),
  image_url    text,
  created_at   timestamptz not null default now(),
  edited_at    timestamptz,
  search_tsv   tsvector generated always as (to_tsvector('simple', coalesce(content, ''))) stored,
  constraint messages_not_empty check (char_length(content) > 0 or image_url is not null)
);

create index if not exists messages_channel_created_idx on public.messages (channel_id, created_at desc);
create index if not exists messages_search_idx on public.messages using gin (search_tsv);
create index if not exists messages_content_trgm_idx on public.messages using gin (content gin_trgm_ops);

create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  emoji      text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);

-- -----------------------------------------------------------------------------
-- React playlist (video link queue with upvotes)
-- -----------------------------------------------------------------------------
create table if not exists public.playlist_items (
  id          uuid primary key default gen_random_uuid(),
  channel_id  uuid not null references public.channels(id) on delete cascade,
  added_by    uuid not null references public.profiles(id) on delete cascade,
  url         text not null,
  title       text check (char_length(title) <= 200),
  provider    text,
  vote_count  integer not null default 0,
  watched     boolean not null default false,
  created_at  timestamptz not null default now()
);

create index if not exists playlist_items_channel_idx on public.playlist_items (channel_id, watched, vote_count desc, created_at);

create table if not exists public.playlist_votes (
  item_id    uuid not null references public.playlist_items(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, user_id)
);

-- -----------------------------------------------------------------------------
-- Notifications
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete cascade,
  kind        public.notification_kind not null,
  channel_id  uuid references public.channels(id) on delete cascade,
  post_id     uuid references public.posts(id) on delete cascade,
  message_id  uuid references public.messages(id) on delete cascade,
  preview     text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- =============================================================================
-- Helper functions (SECURITY DEFINER so RLS policies can call them cheaply)
-- =============================================================================
create or replace function public.is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and invite_redeemed);
$$;

create or replace function public.is_mod()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and invite_redeemed and role in ('mod', 'admin'));
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_post_in(p_channel uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member() and exists (
    select 1 from public.channels c
    where c.id = p_channel and (not c.mod_only_post or public.is_mod())
  );
$$;

-- =============================================================================
-- Triggers
-- =============================================================================

-- New auth user -> profile row (pulls Discord name/avatar when present)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(v_meta->>'full_name', v_meta->>'name', v_meta->'custom_claims'->>'global_name', split_part(new.email, '@', 1)), 50),
    coalesce(v_meta->>'avatar_url', v_meta->>'picture')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh; stop members from promoting themselves
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  -- redeem_invite() sets this flag for its own transaction only
  if coalesce(current_setting('qtcrew.bypass_guard', true), '') = 'on' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.invite_redeemed := old.invite_redeemed;
    new.invite_code_used := old.invite_code_used;
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard_trg on public.profiles;
create trigger profiles_guard_trg
  before update on public.profiles
  for each row execute function public.profiles_guard();

-- Like counter + notification
create or replace function public.on_post_like()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_post public.posts%rowtype;
begin
  if tg_op = 'INSERT' then
    update public.posts set like_count = like_count + 1 where id = new.post_id returning * into v_post;
    if v_post.author_id is not null and v_post.author_id <> new.user_id then
      insert into public.notifications (user_id, actor_id, kind, channel_id, post_id, preview)
      values (v_post.author_id, new.user_id, 'like', v_post.channel_id, v_post.id, left(v_post.content, 140));
    end if;
    return new;
  else
    update public.posts set like_count = greatest(like_count - 1, 0) where id = old.post_id;
    delete from public.notifications
      where kind = 'like' and post_id = old.post_id and actor_id = old.user_id;
    return old;
  end if;
end $$;

drop trigger if exists post_likes_trg on public.post_likes;
create trigger post_likes_trg
  after insert or delete on public.post_likes
  for each row execute function public.on_post_like();

-- Mention helper: notify every @username found in text
create or replace function public.notify_mentions(
  p_text text, p_actor uuid, p_channel uuid, p_post uuid, p_message uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, actor_id, kind, channel_id, post_id, message_id, preview)
  select distinct p.id, p_actor, 'mention'::public.notification_kind, p_channel, p_post, p_message, left(p_text, 140)
  from regexp_matches(coalesce(p_text, ''), '@([a-z0-9_]{3,20})', 'gi') as m(name)
  join public.profiles p on p.username = lower(m.name[1])
  where p.id <> p_actor;
end $$;

-- Post insert: reply counter, reply notification, mentions, announcements
create or replace function public.on_post_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_parent public.posts%rowtype;
  v_kind public.channel_kind;
begin
  if new.parent_id is not null then
    update public.posts set reply_count = reply_count + 1 where id = new.parent_id returning * into v_parent;
    if v_parent.author_id <> new.author_id then
      insert into public.notifications (user_id, actor_id, kind, channel_id, post_id, preview)
      values (v_parent.author_id, new.author_id, 'reply', new.channel_id, new.id, left(new.content, 140));
    end if;
  else
    select kind into v_kind from public.channels where id = new.channel_id;
    if v_kind = 'announcements' then
      insert into public.notifications (user_id, actor_id, kind, channel_id, post_id, preview)
      select p.id, new.author_id, 'announcement', new.channel_id, new.id, left(new.content, 140)
      from public.profiles p
      where p.invite_redeemed and p.id <> new.author_id;
    end if;
  end if;
  perform public.notify_mentions(new.content, new.author_id, new.channel_id, new.id, null);
  return new;
end $$;

drop trigger if exists posts_insert_trg on public.posts;
create trigger posts_insert_trg
  after insert on public.posts
  for each row execute function public.on_post_insert();

create or replace function public.on_post_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.parent_id is not null then
    update public.posts set reply_count = greatest(reply_count - 1, 0) where id = old.parent_id;
  end if;
  return old;
end $$;

drop trigger if exists posts_delete_trg on public.posts;
create trigger posts_delete_trg
  after delete on public.posts
  for each row execute function public.on_post_delete();

-- Chat message insert: mentions + reply-to notification
create or replace function public.on_message_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_target uuid;
begin
  if new.reply_to_id is not null then
    select author_id into v_target from public.messages where id = new.reply_to_id;
    if v_target is not null and v_target <> new.author_id then
      insert into public.notifications (user_id, actor_id, kind, channel_id, message_id, preview)
      values (v_target, new.author_id, 'reply', new.channel_id, new.id, left(new.content, 140));
    end if;
  end if;
  perform public.notify_mentions(new.content, new.author_id, new.channel_id, null, new.id);
  return new;
end $$;

drop trigger if exists messages_insert_trg on public.messages;
create trigger messages_insert_trg
  after insert on public.messages
  for each row execute function public.on_message_insert();

-- Emoji reaction on a chat message -> notify the message author
create or replace function public.on_message_reaction()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_msg public.messages%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into v_msg from public.messages where id = new.message_id;
    if v_msg.author_id is not null and v_msg.author_id <> new.user_id then
      insert into public.notifications (user_id, actor_id, kind, channel_id, message_id, preview)
      values (v_msg.author_id, new.user_id, 'reaction', v_msg.channel_id, v_msg.id,
              left(new.emoji || ' ' || coalesce(nullif(v_msg.content, ''), 'Photo'), 140));
    end if;
    return new;
  else
    delete from public.notifications
      where kind = 'reaction' and message_id = old.message_id and actor_id = old.user_id
        and preview like old.emoji || ' %';
    return old;
  end if;
end $$;

drop trigger if exists message_reactions_trg on public.message_reactions;
create trigger message_reactions_trg
  after insert or delete on public.message_reactions
  for each row execute function public.on_message_reaction();

-- Playlist vote counter
create or replace function public.on_playlist_vote()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.playlist_items set vote_count = vote_count + 1 where id = new.item_id;
    return new;
  else
    update public.playlist_items set vote_count = greatest(vote_count - 1, 0) where id = old.item_id;
    return old;
  end if;
end $$;

drop trigger if exists playlist_votes_trg on public.playlist_votes;
create trigger playlist_votes_trg
  after insert or delete on public.playlist_votes
  for each row execute function public.on_playlist_vote();

-- =============================================================================
-- RPCs called from the client
-- =============================================================================

-- Redeem an invite code (atomic, race-safe). Optionally sets the username.
create or replace function public.redeem_invite(p_code text, p_username text default null)
returns public.profiles language plpgsql security definer set search_path = public as $$
declare
  v_code public.invite_codes%rowtype;
  v_profile public.profiles%rowtype;
  v_username text := nullif(lower(trim(p_username)), '');
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if v_profile.invite_redeemed then
    return v_profile;
  end if;

  select * into v_code from public.invite_codes
    where code = upper(trim(p_code)) for update;

  if not found or not v_code.active then
    raise exception 'That invite code is not valid' using errcode = 'P0001';
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    raise exception 'That invite code has expired' using errcode = 'P0001';
  end if;
  if v_code.uses >= v_code.max_uses then
    raise exception 'That invite code has been used up' using errcode = 'P0001';
  end if;

  if v_username is not null then
    if v_username !~ '^[a-z0-9_]{3,20}$' then
      raise exception 'Usernames are 3-20 characters: letters, numbers and underscores' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.profiles where username = v_username and id <> auth.uid()) then
      raise exception 'That username is taken' using errcode = 'P0001';
    end if;
  end if;

  update public.invite_codes set uses = uses + 1 where code = v_code.code;

  perform set_config('qtcrew.bypass_guard', 'on', true);

  update public.profiles
    set invite_redeemed = true,
        invite_code_used = v_code.code,
        username = coalesce(v_username, username),
        updated_at = now()
    where id = auth.uid()
    returning * into v_profile;

  perform set_config('qtcrew.bypass_guard', 'off', true);

  return v_profile;
end $$;

-- Check username availability without exposing the profiles table pre-invite
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select lower(trim(p_username)) ~ '^[a-z0-9_]{3,20}$'
     and not exists (select 1 from public.profiles where username = lower(trim(p_username)) and id <> auth.uid());
$$;

-- Trending feed: engagement decayed by age (Hacker-News style gravity)
create or replace function public.trending_posts(p_channel uuid, p_limit int default 20, p_offset int default 0)
returns setof public.posts language sql stable security invoker set search_path = public as $$
  select p.*
  from public.posts p
  where p.channel_id = p_channel
    and p.parent_id is null
    and p.created_at > now() - interval '14 days'
  order by p.pinned desc,
           ((p.like_count * 2 + p.reply_count * 3 + 1)::float
             / power(extract(epoch from (now() - p.created_at)) / 3600.0 + 2, 1.5)) desc,
           p.created_at desc
  limit greatest(least(p_limit, 50), 1) offset greatest(p_offset, 0);
$$;

-- Unified search across posts, messages and people
create or replace function public.search_all(p_query text, p_limit int default 20)
returns table (
  result_type text, id uuid, channel_id uuid, author_id uuid,
  content text, created_at timestamptz, rank real
) language sql stable security invoker set search_path = public as $$
  with q as (select websearch_to_tsquery('simple', p_query) as tsq, '%' || p_query || '%' as pat)
  (
    select 'post'::text, p.id, p.channel_id, p.author_id, p.content, p.created_at,
           greatest(ts_rank(p.search_tsv, q.tsq), similarity(p.content, p_query))::real
    from public.posts p, q
    where p.search_tsv @@ q.tsq or p.content ilike q.pat
    order by 7 desc, p.created_at desc
    limit p_limit
  )
  union all
  (
    select 'message'::text, m.id, m.channel_id, m.author_id, m.content, m.created_at,
           greatest(ts_rank(m.search_tsv, q.tsq), similarity(m.content, p_query))::real
    from public.messages m, q
    where m.search_tsv @@ q.tsq or m.content ilike q.pat
    order by 7 desc, m.created_at desc
    limit p_limit
  )
  union all
  (
    select 'profile'::text, pr.id, null::uuid, pr.id, coalesce(pr.display_name, pr.username), pr.created_at,
           greatest(similarity(coalesce(pr.username, ''), p_query), similarity(coalesce(pr.display_name, ''), p_query))::real
    from public.profiles pr, q
    where pr.invite_redeemed and (pr.username ilike q.pat or pr.display_name ilike q.pat)
    order by 7 desc
    limit p_limit
  );
$$;

create or replace function public.mark_notifications_read()
returns void language sql security definer set search_path = public as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
$$;

-- =============================================================================
-- Row Level Security
-- =============================================================================
alter table public.profiles          enable row level security;
alter table public.invite_codes      enable row level security;
alter table public.channels          enable row level security;
alter table public.posts             enable row level security;
alter table public.post_likes        enable row level security;
alter table public.messages          enable row level security;
alter table public.message_reactions enable row level security;
alter table public.playlist_items    enable row level security;
alter table public.playlist_votes    enable row level security;
alter table public.notifications     enable row level security;

-- Profiles: you can always see yourself; members see each other
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_member());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Invite codes: mods manage them; redemption goes through redeem_invite()
drop policy if exists invite_codes_mod_all on public.invite_codes;
create policy invite_codes_mod_all on public.invite_codes for all to authenticated
  using (public.is_mod()) with check (public.is_mod());

-- Channels: members read; mods manage
drop policy if exists channels_select on public.channels;
create policy channels_select on public.channels for select to authenticated using (public.is_member());
drop policy if exists channels_mod_write on public.channels;
create policy channels_mod_write on public.channels for all to authenticated
  using (public.is_mod()) with check (public.is_mod());

-- Posts
drop policy if exists posts_select on public.posts;
create policy posts_select on public.posts for select to authenticated using (public.is_member());
drop policy if exists posts_insert on public.posts;
create policy posts_insert on public.posts for insert to authenticated
  with check (author_id = auth.uid() and (public.can_post_in(channel_id) or (parent_id is not null and public.is_member())));
drop policy if exists posts_update_own on public.posts;
create policy posts_update_own on public.posts for update to authenticated
  using (author_id = auth.uid() or public.is_mod());
drop policy if exists posts_delete on public.posts;
create policy posts_delete on public.posts for delete to authenticated
  using (author_id = auth.uid() or public.is_mod());

-- Likes
drop policy if exists post_likes_select on public.post_likes;
create policy post_likes_select on public.post_likes for select to authenticated using (public.is_member());
drop policy if exists post_likes_insert on public.post_likes;
create policy post_likes_insert on public.post_likes for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists post_likes_delete on public.post_likes;
create policy post_likes_delete on public.post_likes for delete to authenticated using (user_id = auth.uid());

-- Messages
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages for select to authenticated using (public.is_member());
drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages for insert to authenticated
  with check (author_id = auth.uid() and public.can_post_in(channel_id));
drop policy if exists messages_update_own on public.messages;
create policy messages_update_own on public.messages for update to authenticated
  using (author_id = auth.uid());
drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages for delete to authenticated
  using (author_id = auth.uid() or public.is_mod());

-- Reactions
drop policy if exists reactions_select on public.message_reactions;
create policy reactions_select on public.message_reactions for select to authenticated using (public.is_member());
drop policy if exists reactions_insert on public.message_reactions;
create policy reactions_insert on public.message_reactions for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists reactions_delete on public.message_reactions;
create policy reactions_delete on public.message_reactions for delete to authenticated using (user_id = auth.uid());

-- Playlist
drop policy if exists playlist_items_select on public.playlist_items;
create policy playlist_items_select on public.playlist_items for select to authenticated using (public.is_member());
drop policy if exists playlist_items_insert on public.playlist_items;
create policy playlist_items_insert on public.playlist_items for insert to authenticated
  with check (added_by = auth.uid() and public.is_member());
drop policy if exists playlist_items_update on public.playlist_items;
create policy playlist_items_update on public.playlist_items for update to authenticated
  using (added_by = auth.uid() or public.is_mod());
drop policy if exists playlist_items_delete on public.playlist_items;
create policy playlist_items_delete on public.playlist_items for delete to authenticated
  using (added_by = auth.uid() or public.is_mod());

drop policy if exists playlist_votes_select on public.playlist_votes;
create policy playlist_votes_select on public.playlist_votes for select to authenticated using (public.is_member());
drop policy if exists playlist_votes_insert on public.playlist_votes;
create policy playlist_votes_insert on public.playlist_votes for insert to authenticated
  with check (user_id = auth.uid() and public.is_member());
drop policy if exists playlist_votes_delete on public.playlist_votes;
create policy playlist_votes_delete on public.playlist_votes for delete to authenticated using (user_id = auth.uid());

-- Notifications: private to the recipient
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated using (user_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- Table privileges. Newer Supabase projects no longer grant these automatically for tables
-- created in SQL, and without them every request fails with 403 before RLS is even checked.
-- RLS policies above still decide which rows each user can see or change.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- Helper functions used inside RLS policies
grant execute on function public.is_member()        to authenticated;
grant execute on function public.is_mod()           to authenticated;
grant execute on function public.is_admin()         to authenticated;
grant execute on function public.can_post_in(uuid)  to authenticated;

-- RPC grants
grant execute on function public.redeem_invite(text, text)       to authenticated;
grant execute on function public.username_available(text)        to authenticated;
grant execute on function public.trending_posts(uuid, int, int)  to authenticated;
grant execute on function public.search_all(text, int)           to authenticated;
grant execute on function public.mark_notifications_read()       to authenticated;
revoke execute on function public.notify_mentions(text, uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- =============================================================================
-- Storage: public "media" bucket; users upload only into their own folder
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists media_read on storage.objects;
create policy media_read on storage.objects for select
  using (bucket_id = 'media');
drop policy if exists media_insert_own on storage.objects;
create policy media_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member());
drop policy if exists media_delete_own on storage.objects;
create policy media_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_mod()));

-- =============================================================================
-- Realtime
-- =============================================================================
do $$
declare t text;
begin
  foreach t in array array['posts', 'post_likes', 'messages', 'message_reactions', 'notifications', 'playlist_items']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- Deletes over realtime need the old row's columns
alter table public.messages          replica identity full;
alter table public.message_reactions replica identity full;
alter table public.posts             replica identity full;

-- =============================================================================
-- Seed data
-- =============================================================================
insert into public.channels (slug, name, description, kind, category, position, emoji, mod_only_post) values
  ('announcements', 'announcements', 'Official crew news. Mods post, everyone reads.', 'announcements', 'Info',      0, '📣', true),
  ('schedule',      'schedule',      'Streams, watch parties and meetups.',            'schedule',      'Info',      1, '🗓️', true),
  ('community',     'community',     'The main feed. Post anything crew-related.',     'feed',          'Community', 0, '✨', false),
  ('qt-highlights', 'qt-highlights', 'Best quote tweets and clips.',                   'feed',          'Community', 1, '💗', false),
  ('fan-art',       'fan-art',       'Share your art and edits.',                      'feed',          'Community', 2, '🎨', false),
  ('general',       'general',       'Group chat for the whole crew.',                 'chat',          'Chat',      0, '💬', false),
  ('off-topic',     'off-topic',     'Anything goes (within the rules).',              'chat',          'Chat',      1, '🌀', false),
  ('baking',        'baking',        'Bake-along checklist and recipes.',              'checklist',     'Special',   0, '🧁', false),
  ('react-queue',   'react-queue',   'Queue videos to react to. Upvote what is next.', 'playlist',      'Special',   1, '🎬', false)
on conflict (slug) do nothing;

-- Starter invite code (change or deactivate after setup):
insert into public.invite_codes (code, max_uses, note)
values ('QTCREW-2026', 25, 'Starter code from schema.sql')
on conflict (code) do nothing;

-- After you sign in for the first time, make yourself admin:
--   update public.profiles set role = 'admin', invite_redeemed = true where id = (
--     select id from auth.users where email = 'you@example.com'
--   );
-- (Run in the SQL editor; the SQL editor bypasses the profiles_guard trigger's checks because auth.uid() is null.)
