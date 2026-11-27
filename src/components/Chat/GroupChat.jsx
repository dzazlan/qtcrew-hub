import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowDown, Loader2, Users } from 'lucide-react';
import PageHeader from '../Layout/PageHeader';
import MessageBubble from './MessageBubble';
import ChatComposer from './ChatComposer';
import ImageLightbox from '../Feed/ImageLightbox';
import { useAuth } from '../../context/AuthContext';
import { usePresence, describeTyping } from '../../context/PresenceContext';
import { supabase, uploadMedia, friendlyError } from '../../lib/supabase';
import { chatTimestamp, isSameDay, shouldGroupMessages } from '../../lib/timeUtils';
import { MESSAGE_SELECT, getProfiles, rememberProfiles, cachedProfile } from '../../lib/queries';

const PAGE_SIZE = 50;
const DIVIDER_GAP_MS = 60 * 60 * 1000;

function needsDivider(prev, curr) {
  if (!prev) return true;
  if (!isSameDay(prev.created_at, curr.created_at)) return true;
  return new Date(curr.created_at) - new Date(prev.created_at) > DIVIDER_GAP_MS;
}

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {[0, 150, 300].map((delay) => (
        <span key={delay} className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#71767B]" style={{ animationDelay: `${delay}ms` }} />
      ))}
    </span>
  );
}

/** Realtime group chat for one channel. */
export default function GroupChat({ channel }) {
  const { profile, isMod } = useAuth();
  const { typingUsers, onlineCount } = usePresence();
  const [messages, setMessages] = useState([]);
  const [reactions, setReactions] = useState({}); // { [messageId]: [{ emoji, user_id }] }
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [error, setError] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const [highlightId, setHighlightId] = useState(null);
  const [lightbox, setLightbox] = useState(null);
  const [, forceRender] = useState(0);
  const scrollRef = useRef(null);
  const atBottomRef = useRef(true);
  const restoreScroll = useRef(null);
  const messageIds = useRef(new Set());
  const pendingSends = useRef(0);
  const initialScroll = useRef(true);
  const contentRef = useRef(null);

  const canPost = !channel.mod_only_post || isMod;

  useEffect(() => {
    messageIds.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    setUnseen(0);
  }, []);

  const loadReactions = useCallback(async (ids) => {
    if (!ids.length) return;
    const { data } = await supabase.from('message_reactions').select('message_id, user_id, emoji').in('message_id', ids);
    setReactions((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        next[id] = [];
      });
      (data || []).forEach((r) => {
        next[r.message_id] = [...(next[r.message_id] || []), { emoji: r.emoji, user_id: r.user_id }];
      });
      return next;
    });
  }, []);

  const resolveReplyAuthors = useCallback(async (rows) => {
    const ids = rows.map((m) => m.reply_to?.author_id).filter(Boolean);
    if (ids.length) {
      await getProfiles(ids);
      forceRender((n) => n + 1);
    }
  }, []);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMessages([]);
    setReactions({});
    setReplyTo(null);
    setError(null);
    supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('channel_id', channel.id)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE)
      .then(async ({ data, error: err }) => {
        if (cancelled) return;
        if (err) {
          setError(friendlyError(err));
          setLoading(false);
          return;
        }
        const rows = (data || []).reverse();
        rememberProfiles(rows.map((m) => m.author));
        setMessages(rows);
        setHasOlder((data || []).length === PAGE_SIZE);
        initialScroll.current = true;
        setLoading(false);
        loadReactions(rows.map((m) => m.id));
        resolveReplyAuthors(rows);
      });
    return () => {
      cancelled = true;
    };
  }, [channel.id, loadReactions, resolveReplyAuthors, scrollToBottom]);

  // Stay pinned to the newest message while content grows (reactions, images, reply previews loading)
  useEffect(() => {
    const content = contentRef.current;
    const el = scrollRef.current;
    if (!content || !el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (atBottomRef.current && !restoreScroll.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [loading]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasOlder || !messages.length) return;
    setLoadingOlder(true);
    const el = scrollRef.current;
    const { data, error: err } = await supabase
      .from('messages')
      .select(MESSAGE_SELECT)
      .eq('channel_id', channel.id)
      .lt('created_at', messages[0].created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE_SIZE);
    if (err) setError(friendlyError(err));
    const rows = (data || []).reverse();
    rememberProfiles(rows.map((m) => m.author));
    restoreScroll.current = el ? { height: el.scrollHeight, top: el.scrollTop } : null;
    setMessages((prev) => [...rows.filter((r) => !messageIds.current.has(r.id)), ...prev]);
    setHasOlder((data || []).length === PAGE_SIZE);
    setLoadingOlder(false);
    loadReactions(rows.map((m) => m.id));
    resolveReplyAuthors(rows);
  }, [loadingOlder, hasOlder, messages, channel.id, loadReactions, resolveReplyAuthors]);

  // Keep the viewport anchored after prepending older messages, and start at the newest message
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && !loading && initialScroll.current) {
      el.scrollTop = el.scrollHeight;
      initialScroll.current = false;
      return;
    }
    if (el && restoreScroll.current) {
      el.scrollTop = el.scrollHeight - restoreScroll.current.height + restoreScroll.current.top;
      restoreScroll.current = null;
    }
  }, [messages, loading]);

  const appendIncoming = useCallback(
    (message) => {
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      if (atBottomRef.current) requestAnimationFrame(() => scrollToBottom(true));
      else setUnseen((n) => n + 1);
    },
    [scrollToBottom],
  );

  // Realtime messages + reactions
  useEffect(() => {
    const sub = supabase
      .channel(`chat:${channel.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `channel_id=eq.${channel.id}` }, async ({ new: row }) => {
        if (messageIds.current.has(row.id)) return;
        if (row.author_id === profile.id && pendingSends.current > 0) return; // our own optimistic send; the insert response replaces it
        const { data } = await supabase.from('messages').select(MESSAGE_SELECT).eq('id', row.id).maybeSingle();
        if (!data) return;
        rememberProfiles([data.author]);
        if (data.reply_to?.author_id && !cachedProfile(data.reply_to.author_id)) await getProfiles([data.reply_to.author_id]);
        appendIncoming(data);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `channel_id=eq.${channel.id}` }, ({ new: row }) => {
        setMessages((prev) => prev.map((m) => (m.id === row.id ? { ...m, content: row.content, edited_at: row.edited_at } : m)));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, ({ old }) => {
        setMessages((prev) => prev.filter((m) => m.id !== old.id));
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'message_reactions' }, ({ new: row }) => {
        if (!messageIds.current.has(row.message_id)) return;
        setReactions((prev) => {
          const list = prev[row.message_id] || [];
          if (list.some((r) => r.user_id === row.user_id && r.emoji === row.emoji)) return prev;
          return { ...prev, [row.message_id]: [...list, { emoji: row.emoji, user_id: row.user_id }] };
        });
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'message_reactions' }, ({ old }) => {
        if (!messageIds.current.has(old.message_id)) return;
        setReactions((prev) => ({
          ...prev,
          [old.message_id]: (prev[old.message_id] || []).filter((r) => !(r.user_id === old.user_id && r.emoji === old.emoji)),
        }));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [channel.id, profile.id, appendIncoming]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    atBottomRef.current = bottom;
    setAtBottom(bottom);
    if (bottom) setUnseen(0);
    if (el.scrollTop < 200) loadOlder();
  };

  const send = async ({ content, imageBlob, imagePreview }) => {
    const tempId = `temp-${crypto.randomUUID()}`;
    const reply = replyTo;
    const optimistic = {
      id: tempId,
      channel_id: channel.id,
      author_id: profile.id,
      author: profile,
      content,
      image_url: imagePreview,
      reply_to_id: reply?.id || null,
      reply_to: reply ? { id: reply.id, content: reply.content, image_url: reply.image_url, author_id: reply.author_id } : null,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setReplyTo(null);
    pendingSends.current += 1;
    setMessages((prev) => [...prev, optimistic]);
    requestAnimationFrame(() => scrollToBottom(true));
    try {
      const imageUrl = imageBlob ? await uploadMedia(imageBlob, profile.id, { folder: 'chat' }) : null;
      const { data, error: err } = await supabase
        .from('messages')
        .insert({ channel_id: channel.id, author_id: profile.id, content, image_url: imageUrl, reply_to_id: reply?.id || null })
        .select(MESSAGE_SELECT)
        .single();
      if (err) throw err;
      setMessages((prev) => {
        const withoutDupes = prev.filter((m) => m.id !== data.id);
        return withoutDupes.map((m) => (m.id === tempId ? data : m));
      });
      setReactions((prev) => ({ ...prev, [data.id]: [] }));
    } catch (err) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? { ...m, pending: false, failed: true } : m)));
      setError(friendlyError(err));
    } finally {
      pendingSends.current -= 1;
    }
  };

  const toggleReaction = useCallback(
    async (message, emoji) => {
      const list = reactions[message.id] || [];
      const mine = list.some((r) => r.user_id === profile.id && r.emoji === emoji);
      setReactions((prev) => ({
        ...prev,
        [message.id]: mine
          ? (prev[message.id] || []).filter((r) => !(r.user_id === profile.id && r.emoji === emoji))
          : [...(prev[message.id] || []), { emoji, user_id: profile.id }],
      }));
      const { error: err } = mine
        ? await supabase.from('message_reactions').delete().match({ message_id: message.id, user_id: profile.id, emoji })
        : await supabase.from('message_reactions').insert({ message_id: message.id, user_id: profile.id, emoji });
      if (err && err.code !== '23505') {
        setError(friendlyError(err));
        loadReactions([message.id]);
      }
    },
    [reactions, profile.id, loadReactions],
  );

  const deleteMessage = useCallback(async (message) => {
    if (!window.confirm('Delete this message for everyone?')) return;
    setMessages((prev) => prev.filter((m) => m.id !== message.id));
    const { error: err } = await supabase.from('messages').delete().eq('id', message.id);
    if (err) setError(friendlyError(err));
  }, []);

  const jumpTo = useCallback((id) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(id);
    setTimeout(() => setHighlightId(null), 1600);
  }, []);

  const openImage = useCallback((images, index) => setLightbox({ images, index }), []);
  const typing = typingUsers(channel.id);

  return (
    <div className="flex h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] flex-col md:h-dvh">
      <PageHeader
        channel={channel}
        right={
          <span className="flex items-center gap-1.5 text-[13px] text-[#71767B]">
            <Users className="h-4 w-4" />
            <span className="h-2 w-2 rounded-full bg-[#22C55E]" />
            {onlineCount}
          </span>
        }
      />

      <div ref={scrollRef} onScroll={onScroll} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3" role="log" aria-live="polite">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[#1D9BF0]" />
          </div>
        ) : (
          <div ref={contentRef}>
            {loadingOlder && (
              <div className="flex justify-center py-3">
                <Loader2 className="h-5 w-5 animate-spin text-[#71767B]" />
              </div>
            )}
            {!hasOlder && (
              <div className="px-6 pb-4 pt-10 text-center">
                <p className="text-4xl">{channel.emoji || '💬'}</p>
                <p className="mt-3 text-[22px] font-extrabold">Welcome to #{channel.name}</p>
                <p className="mt-1 text-[15px] text-[#71767B]">{channel.description || 'This is the start of the channel.'}</p>
              </div>
            )}
            {messages.map((message, index) => {
              const prev = messages[index - 1];
              const next = messages[index + 1];
              const divider = needsDivider(prev, message);
              const grouped = !divider && shouldGroupMessages(prev, message);
              const nextGrouped = next && !needsDivider(message, next) && shouldGroupMessages(message, next);
              return (
                <Fragment key={message.id}>
                  {divider && (
                    <div className="my-4 flex items-center gap-3 px-4" role="separator">
                      <span className="h-px flex-1 bg-[#2F3336]" />
                      <span className="text-xs font-semibold text-[#71767B]">{chatTimestamp(message.created_at)}</span>
                      <span className="h-px flex-1 bg-[#2F3336]" />
                    </div>
                  )}
                  <MessageBubble
                      message={message}
                      isOwn={message.author_id === profile.id}
                      grouped={grouped}
                      lastInGroup={!nextGrouped}
                      reactions={reactions[message.id]}
                      currentUserId={profile.id}
                      canDelete={message.author_id === profile.id || isMod}
                      replyAuthor={message.reply_to ? cachedProfile(message.reply_to.author_id) : null}
                      onReply={setReplyTo}
                      onReact={toggleReaction}
                      onDelete={deleteMessage}
                      onJumpTo={jumpTo}
                      onOpenImage={openImage}
                      highlighted={highlightId === message.id}
                    />
                </Fragment>
              );
            })}
          </div>
        )}
      </div>

      <div className="relative">
        {!atBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom(true)}
            aria-label="Scroll to latest messages"
            className="absolute -top-14 right-4 z-10 flex h-10 items-center gap-1.5 rounded-full border border-[#2F3336] bg-[#161618] px-3 text-sm font-semibold text-[#E7E9EA] shadow-lg animate-fade-in"
          >
            {unseen > 0 && <span className="rounded-full bg-[#1D9BF0] px-1.5 text-xs font-bold text-white">{unseen}</span>}
            <ArrowDown className="h-4 w-4" />
          </button>
        )}
        <div className="flex h-6 items-center gap-2 px-4 text-[13px] text-[#71767B]">
          {typing.length > 0 && (
            <>
              <TypingDots />
              <span className="truncate">{describeTyping(typing)}</span>
            </>
          )}
          {error && !typing.length && (
            <button type="button" onClick={() => setError(null)} className="truncate text-[#EF4444]">
              {error} (dismiss)
            </button>
          )}
        </div>
        <ChatComposer
          channel={channel}
          replyTo={replyTo}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          disabled={!canPost}
          disabledReason="Only mods can send messages in this channel."
        />
      </div>

      {lightbox && <ImageLightbox images={lightbox.images} index={lightbox.index} onClose={() => setLightbox(null)} />}
    </div>
  );
}
