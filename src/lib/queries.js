import { supabase } from './supabase';

export const PROFILE_FIELDS = 'id, username, display_name, avatar_url, role, status_text';

export const POST_SELECT = `id, channel_id, author_id, parent_id, content, media_urls, link_url, like_count, reply_count, pinned, created_at, edited_at,
  author:profiles!posts_author_id_fkey(${PROFILE_FIELDS})`;

export const MESSAGE_SELECT = `id, channel_id, author_id, reply_to_id, content, image_url, created_at, edited_at,
  author:profiles!messages_author_id_fkey(${PROFILE_FIELDS}),
  reply_to:messages!messages_reply_to_id_fkey(id, content, image_url, author_id)`;

// --- Profile cache (Realtime payloads carry raw rows without joined authors) ---
const profileCache = new Map();
const inflight = new Map();

export function rememberProfiles(list = []) {
  for (const p of list) if (p?.id) profileCache.set(p.id, p);
}

export function cachedProfile(id) {
  return profileCache.get(id) || null;
}

/** Resolve profiles by id, hitting the network only for unknown ids. */
export async function getProfiles(ids = []) {
  const unique = [...new Set(ids.filter(Boolean))];
  const missing = unique.filter((id) => !profileCache.has(id) && !inflight.has(id));
  if (missing.length) {
    const request = supabase
      .from('profiles')
      .select(PROFILE_FIELDS)
      .in('id', missing)
      .then(({ data }) => {
        rememberProfiles(data || []);
        missing.forEach((id) => inflight.delete(id));
      });
    missing.forEach((id) => inflight.set(id, request));
  }
  await Promise.all(unique.map((id) => inflight.get(id)).filter(Boolean));
  return Object.fromEntries(unique.map((id) => [id, profileCache.get(id) || null]));
}

/** Add `liked_by_me` to each post for the current user. */
export async function attachLikes(posts, userId) {
  if (!posts.length || !userId) return posts.map((p) => ({ ...p, liked_by_me: false }));
  const { data } = await supabase
    .from('post_likes')
    .select('post_id')
    .eq('user_id', userId)
    .in('post_id', posts.map((p) => p.id));
  const liked = new Set((data || []).map((r) => r.post_id));
  rememberProfiles(posts.map((p) => p.author));
  return posts.map((p) => ({ ...p, liked_by_me: liked.has(p.id) }));
}

/** Fetch a single post with its author (used for realtime inserts). */
export async function fetchPost(id, userId) {
  const { data } = await supabase.from('posts').select(POST_SELECT).eq('id', id).maybeSingle();
  if (!data) return null;
  const [withLikes] = await attachLikes([data], userId);
  return withLikes;
}

/** Toggle a like with an optimistic update applied by the caller. */
export async function setLike(postId, userId, like) {
  if (like) {
    const { error } = await supabase.from('post_likes').insert({ post_id: postId, user_id: userId });
    if (error && error.code !== '23505') throw error;
  } else {
    const { error } = await supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', userId);
    if (error) throw error;
  }
}

export function displayName(profile) {
  return profile?.display_name || profile?.username || 'Unknown';
}
