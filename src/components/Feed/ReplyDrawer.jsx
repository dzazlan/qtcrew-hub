import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Loader2, SendHorizontal } from 'lucide-react';
import Avatar from '../Layout/Avatar';
import PostCard from './PostCard';
import ImageLightbox from './ImageLightbox';
import { useAuth } from '../../context/AuthContext';
import { supabase, friendlyError } from '../../lib/supabase';
import { POST_SELECT, attachLikes, fetchPost, setLike, displayName } from '../../lib/queries';

/** Bottom sheet (mobile) / modal (desktop) showing a post and its threaded replies. */
export default function ReplyDrawer({ post, onClose, onParentUpdate, onParentDelete }) {
  const { profile, isMod } = useAuth();
  const [parent, setParent] = useState(post);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => setParent(post), [post]);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('posts')
      .select(POST_SELECT)
      .eq('parent_id', post.id)
      .order('created_at', { ascending: true })
      .limit(200);
    if (err) setError(friendlyError(err));
    setReplies(await attachLikes(data || [], profile.id));
    setLoading(false);
  }, [post.id, profile.id]);

  useEffect(() => {
    load();
    const channel = supabase
      .channel(`replies:${post.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts', filter: `parent_id=eq.${post.id}` }, async ({ new: row }) => {
        if (row.author_id === profile.id) return; // already added optimistically
        const full = await fetchPost(row.id, profile.id);
        if (full) setReplies((prev) => (prev.some((r) => r.id === full.id) ? prev : [...prev, full]));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'posts', filter: `parent_id=eq.${post.id}` }, ({ old }) => {
        setReplies((prev) => prev.filter((r) => r.id !== old.id));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [post.id, profile.id, load]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && !lightbox && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose, lightbox]);

  const updateParent = (next) => {
    setParent(next);
    onParentUpdate?.(next);
  };

  const toggleLike = async (target) => {
    const like = !target.liked_by_me;
    const patch = (p) => ({ ...p, liked_by_me: like, like_count: Math.max(0, p.like_count + (like ? 1 : -1)) });
    if (target.id === parent.id) updateParent(patch(parent));
    else setReplies((prev) => prev.map((r) => (r.id === target.id ? patch(r) : r)));
    try {
      await setLike(target.id, profile.id, like);
    } catch {
      const undo = (p) => ({ ...p, liked_by_me: !like, like_count: Math.max(0, p.like_count + (like ? -1 : 1)) });
      if (target.id === parent.id) updateParent(undo(parent));
      else setReplies((prev) => prev.map((r) => (r.id === target.id ? undo(r) : r)));
    }
  };

  const deletePost = async (target) => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    const { error: err } = await supabase.from('posts').delete().eq('id', target.id);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    if (target.id === parent.id) {
      onParentDelete?.(parent);
      onClose();
    } else {
      setReplies((prev) => prev.filter((r) => r.id !== target.id));
      updateParent({ ...parent, reply_count: Math.max(0, parent.reply_count - 1) });
    }
  };

  const send = async () => {
    const content = text.trim();
    if (!content || sending) return;
    setSending(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('posts')
      .insert({ channel_id: parent.channel_id, author_id: profile.id, parent_id: parent.id, content })
      .select(POST_SELECT)
      .single();
    setSending(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    setText('');
    if (inputRef.current) inputRef.current.style.height = 'auto';
    setReplies((prev) => [...prev, { ...data, liked_by_me: false }]);
    updateParent({ ...parent, reply_count: parent.reply_count + 1 });
    requestAnimationFrame(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }));
  };

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center" role="dialog" aria-modal="true" aria-label="Replies">
      <button type="button" aria-label="Close replies" onClick={onClose} className="absolute inset-0 cursor-default bg-[#5B7083]/40 animate-fade-in" />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl border-t border-[#2F3336] bg-black animate-slide-up md:max-h-[85vh] md:max-w-[600px] md:rounded-2xl md:border md:animate-fade-in">
        <div className="flex items-center justify-between px-4 pb-1 pt-2">
          <span className="mx-auto h-1 w-10 rounded-full bg-[#2F3336] md:hidden" />
        </div>
        <div className="flex items-center gap-3 border-b border-[#2F3336] px-4 pb-2">
          <h2 className="text-[17px] font-bold">Thread</h2>
          <span className="text-sm text-[#71767B]">{parent.reply_count} {parent.reply_count === 1 ? 'reply' : 'replies'}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="ml-auto rounded-full p-2 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <PostCard
            post={parent}
            currentUserId={profile.id}
            canModerate={isMod}
            onLike={toggleLike}
            onDelete={deletePost}
            onOpenImage={(images, index) => setLightbox({ images, index })}
          />
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-[#1D9BF0]" />
            </div>
          ) : replies.length === 0 ? (
            <p className="px-4 py-8 text-center text-[15px] text-[#71767B]">No replies yet. Start the conversation.</p>
          ) : (
            <div className="border-l-2 border-[#2F3336] ml-8">
              {replies.map((reply) => (
                <PostCard
                  key={reply.id}
                  post={reply}
                  compact
                  currentUserId={profile.id}
                  canModerate={isMod}
                  onLike={toggleLike}
                  onDelete={deletePost}
                  onOpenImage={(images, index) => setLightbox({ images, index })}
                />
              ))}
            </div>
          )}
        </div>

        {error && <p className="px-4 pt-2 text-sm text-[#EF4444]">{error}</p>}

        <div className="flex items-end gap-3 border-t border-[#2F3336] px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:pb-2">
          <Avatar src={profile.avatar_url} name={displayName(profile)} size={32} className="mb-1" />
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={`Reply to @${parent.author?.username || 'post'}`}
            className="max-h-[140px] min-h-[40px] flex-1 resize-none rounded-2xl bg-[#161618] px-4 py-2.5 text-[15px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:ring-1 focus:ring-[#1D9BF0]"
          />
          <button
            type="button"
            onClick={send}
            disabled={!text.trim() || sending}
            aria-label="Send reply"
            className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1D9BF0] text-white transition hover:bg-[#1A8CD8] disabled:opacity-40"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {lightbox && <ImageLightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>,
    document.body,
  );
}
