import { useCallback, useEffect, useRef, useState } from 'react';
import { Feather, Loader2, ArrowUp, Flame, Clock, RefreshCw, Users } from 'lucide-react';
import PageHeader from '../Layout/PageHeader';
import Avatar from '../Layout/Avatar';
import PostCard from './PostCard';
import PostComposer from './PostComposer';
import ReplyDrawer from './ReplyDrawer';
import ImageLightbox from './ImageLightbox';
import { useAuth } from '../../context/AuthContext';
import { usePresence } from '../../context/PresenceContext';
import { supabase, friendlyError } from '../../lib/supabase';
import { POST_SELECT, attachLikes, fetchPost, setLike, displayName } from '../../lib/queries';

const PAGE_SIZE = 15;

function Banner({ channel }) {
  const { onlineCount } = usePresence();
  return (
    <div className="relative overflow-hidden border-b border-[#2F3336]">
      <div
        className="h-28 w-full bg-cover bg-center md:h-36"
        style={
          channel.banner_url
            ? { backgroundImage: `url(${channel.banner_url})` }
            : { backgroundImage: 'radial-gradient(120% 140% at 0% 0%, #F472B6 0%, rgba(244,114,182,0) 55%), radial-gradient(120% 140% at 100% 100%, #1D9BF0 0%, rgba(29,155,240,0) 55%), linear-gradient(#0b0b0c,#0b0b0c)' }
        }
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
      <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-2xl font-extrabold leading-tight drop-shadow">
            {channel.emoji && <span className="mr-1.5">{channel.emoji}</span>}#{channel.name}
          </p>
          {channel.description && <p className="truncate text-sm text-[#E7E9EA]/80">{channel.description}</p>}
        </div>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
          {onlineCount} online
        </span>
      </div>
    </div>
  );
}

function PostSkeleton() {
  return (
    <div className="flex gap-3 border-b border-[#2F3336] px-4 py-3">
      <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[#1E1E1E]" />
      <div className="flex-1 space-y-2 pt-1">
        <div className="h-3 w-1/3 animate-pulse rounded bg-[#1E1E1E]" />
        <div className="h-3 w-full animate-pulse rounded bg-[#1E1E1E]" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-[#1E1E1E]" />
      </div>
    </div>
  );
}

export default function CommunityFeed({ channel, showBanner = true }) {
  const { profile, isMod } = useAuth();
  const [mode, setMode] = useState('latest');
  const [reloadKey, setReloadKey] = useState(0);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState(null);
  const [pending, setPending] = useState([]); // new posts from others, waiting behind the pill
  const [composerOpen, setComposerOpen] = useState(false);
  const [thread, setThread] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const sentinelRef = useRef(null);
  const requestId = useRef(0);

  const canPost = !channel.mod_only_post || isMod;

  const fetchPage = useCallback(
    async (offset) => {
      const query =
        mode === 'trending'
          ? supabase.rpc('trending_posts', { p_channel: channel.id, p_limit: PAGE_SIZE, p_offset: offset }).select(POST_SELECT)
          : supabase
              .from('posts')
              .select(POST_SELECT)
              .eq('channel_id', channel.id)
              .is('parent_id', null)
              .order('pinned', { ascending: false })
              .order('created_at', { ascending: false })
              .range(offset, offset + PAGE_SIZE - 1);
      const { data, error: err } = await query;
      if (err) throw err;
      return attachLikes(data || [], profile.id);
    },
    [mode, channel.id, profile.id],
  );

  // First page whenever channel or mode changes
  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    setPosts([]);
    setPending([]);
    setHasMore(true);
    fetchPage(0)
      .then((rows) => {
        if (id !== requestId.current) return;
        setPosts(rows);
        setHasMore(rows.length === PAGE_SIZE);
      })
      .catch((err) => id === requestId.current && setError(friendlyError(err)))
      .finally(() => id === requestId.current && setLoading(false));
  }, [fetchPage, reloadKey]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore) return;
    const id = requestId.current;
    setLoadingMore(true);
    try {
      const rows = await fetchPage(posts.length);
      if (id !== requestId.current) return;
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((r) => !seen.has(r.id))];
      });
      setHasMore(rows.length === PAGE_SIZE);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoadingMore(false);
    }
  }, [loading, loadingMore, hasMore, fetchPage, posts.length]);

  // Infinite scroll
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return undefined;
    const observer = new IntersectionObserver((entries) => entries[0].isIntersecting && loadMore(), { rootMargin: '600px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  // Realtime: new posts, counter updates, deletions
  useEffect(() => {
    const sub = supabase
      .channel(`feed:${channel.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `channel_id=eq.${channel.id}` }, async ({ new: row }) => {
        if (row.parent_id || row.author_id === profile.id) return;
        const full = await fetchPost(row.id, profile.id);
        if (full) setPending((prev) => (prev.some((p) => p.id === full.id) ? prev : [full, ...prev]));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'posts', filter: `channel_id=eq.${channel.id}` }, ({ new: row }) => {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === row.id
              ? { ...p, content: row.content, like_count: row.like_count, reply_count: row.reply_count, pinned: row.pinned, edited_at: row.edited_at }
              : p,
          ),
        );
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'posts' }, ({ old }) => {
        setPosts((prev) => prev.filter((p) => p.id !== old.id));
        setPending((prev) => prev.filter((p) => p.id !== old.id));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [channel.id, profile.id]);

  const showPending = () => {
    setPosts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      return [...pending.filter((p) => !seen.has(p.id)), ...prev];
    });
    setPending([]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const patchPost = useCallback((next) => setPosts((prev) => prev.map((p) => (p.id === next.id ? { ...p, ...next } : p))), []);

  const toggleLike = useCallback(
    async (post) => {
      const like = !post.liked_by_me;
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, liked_by_me: like, like_count: Math.max(0, p.like_count + (like ? 1 : -1)) } : p)),
      );
      try {
        await setLike(post.id, profile.id, like);
      } catch {
        setPosts((prev) =>
          prev.map((p) => (p.id === post.id ? { ...p, liked_by_me: !like, like_count: Math.max(0, p.like_count + (like ? -1 : 1)) } : p)),
        );
      }
    },
    [profile.id],
  );

  const deletePost = useCallback(async (post) => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    const { error: err } = await supabase.from('posts').delete().eq('id', post.id);
    if (err) setError(friendlyError(err));
    else setPosts((prev) => prev.filter((p) => p.id !== post.id));
  }, []);

  const togglePin = useCallback(async (post) => {
    const pinned = !post.pinned;
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, pinned } : p)));
    const { error: err } = await supabase.from('posts').update({ pinned }).eq('id', post.id);
    if (err) {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, pinned: !pinned } : p)));
      setError(friendlyError(err));
    }
  }, []);

  const openImage = useCallback((images, index) => setLightbox({ images, index }), []);
  const openThread = useCallback((post) => setThread(post), []);

  return (
    <div>
      <PageHeader channel={channel}>
        <div role="tablist" aria-label="Sort posts" className="flex">
          {[
            { id: 'trending', label: 'Trending', icon: Flame },
            { id: 'latest', label: 'Latest', icon: Clock },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className="relative flex flex-1 items-center justify-center gap-1.5 py-3.5 text-[15px] transition hover:bg-white/5"
            >
              <Icon className={`h-4 w-4 ${mode === id ? 'text-[#F472B6]' : 'text-[#71767B]'}`} />
              <span className={mode === id ? 'font-bold text-[#E7E9EA]' : 'font-medium text-[#71767B]'}>{label}</span>
              {mode === id && <span className="absolute bottom-0 h-1 w-14 rounded-full bg-[#1D9BF0]" />}
            </button>
          ))}
        </div>
      </PageHeader>

      {showBanner && <Banner channel={channel} />}

      {canPost && (
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="hidden w-full items-center gap-3 border-b border-[#2F3336] px-4 py-3 text-left transition hover:bg-white/[0.02] md:flex"
        >
          <Avatar src={profile.avatar_url} name={displayName(profile)} size={40} />
          <span className="flex-1 text-[20px] text-[#71767B]">What's happening?</span>
          <span className="rounded-full bg-[#1D9BF0] px-4 py-1.5 text-[15px] font-bold text-white">Post</span>
        </button>
      )}

      {!canPost && (
        <p className="flex items-center gap-2 border-b border-[#2F3336] px-4 py-2.5 text-[13px] text-[#71767B]">
          <Users className="h-4 w-4" /> Only mods can post here. Everyone can like and reply.
        </p>
      )}

      {pending.length > 0 && (
        <div className="pointer-events-none sticky top-[120px] z-20 flex justify-center">
          <button
            type="button"
            onClick={showPending}
            className="pointer-events-auto mt-2 flex items-center gap-2 rounded-full bg-[#1D9BF0] py-1.5 pl-2 pr-4 text-sm font-bold text-white shadow-lg animate-fade-in"
          >
            <ArrowUp className="h-4 w-4" />
            <span className="flex -space-x-2">
              {pending.slice(0, 3).map((p) => (
                <Avatar key={p.id} src={p.author?.avatar_url} name={displayName(p.author)} size={22} className="ring-2 ring-[#1D9BF0] rounded-full" />
              ))}
            </span>
            {pending.length} new {pending.length === 1 ? 'post' : 'posts'}
          </button>
        </div>
      )}

      {error && (
        <div className="m-4 rounded-xl border border-[#2F3336] bg-[#161618] p-4 text-sm">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setReloadKey((k) => k + 1);
            }}
            className="mt-2 flex items-center gap-1.5 font-semibold text-[#1D9BF0]"
          >
            <RefreshCw className="h-4 w-4" /> Reload
          </button>
        </div>
      )}

      {loading ? (
        <>
          <PostSkeleton />
          <PostSkeleton />
          <PostSkeleton />
        </>
      ) : posts.length === 0 && !error ? (
        <div className="px-8 py-16 text-center">
          <p className="text-[31px] font-extrabold leading-9">{mode === 'trending' ? 'Nothing trending yet' : 'No posts yet'}</p>
          <p className="mt-2 text-[15px] text-[#71767B]">
            {mode === 'trending' ? 'Posts from the last two weeks with the most likes and replies show up here.' : canPost ? 'Be the first to post in this channel.' : 'Check back soon.'}
          </p>
          {canPost && (
            <button type="button" onClick={() => setComposerOpen(true)} className="mt-6 rounded-full bg-[#1D9BF0] px-6 py-3 font-bold text-white hover:bg-[#1A8CD8]">
              Write a post
            </button>
          )}
        </div>
      ) : (
        posts.map((post) => (
          <PostCard
            key={post.id}
            post={{ ...post, channel_slug: channel.slug }}
            currentUserId={profile.id}
            canModerate={isMod}
            onLike={toggleLike}
            onReply={openThread}
            onDelete={deletePost}
            onPin={togglePin}
            onOpenImage={openImage}
          />
        ))
      )}

      <div ref={sentinelRef} className="h-px" />
      {loadingMore && (
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-[#1D9BF0]" />
        </div>
      )}
      {!loading && !hasMore && posts.length > 0 && <p className="py-8 text-center text-sm text-[#71767B]">You're all caught up ✨</p>}

      {canPost && (
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          aria-label="Compose post"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-[#1D9BF0] text-white shadow-[0_4px_16px_rgba(29,155,240,0.45)] transition active:scale-90 md:hidden"
        >
          <Feather className="h-6 w-6" />
        </button>
      )}

      <PostComposer
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        channel={channel}
        onPosted={(post) => {
          setPosts((prev) => {
            const pinnedCount = prev.filter((p) => p.pinned).length;
            return mode === 'latest' ? [...prev.slice(0, pinnedCount), post, ...prev.slice(pinnedCount)] : [post, ...prev];
          });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      {thread && (
        <ReplyDrawer
          post={thread}
          onClose={() => setThread(null)}
          onParentUpdate={patchPost}
          onParentDelete={(p) => setPosts((prev) => prev.filter((x) => x.id !== p.id))}
        />
      )}

      {lightbox && <ImageLightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>
  );
}
