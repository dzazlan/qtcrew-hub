import { memo, useEffect, useRef, useState } from 'react';
import { Reply, Trash2, Copy, Check, Shield, Loader2, AlertCircle } from 'lucide-react';
import Avatar from '../Layout/Avatar';
import { RichText } from '../Feed/PostCard';
import { formatClock, fullTimestamp } from '../../lib/timeUtils';
import { displayName } from '../../lib/queries';

export const QUICK_REACTIONS = ['❤️', '😂', '🔥', '👍', '😭', '💀'];

function groupReactions(reactions = [], currentUserId) {
  const map = new Map();
  for (const r of reactions) {
    const entry = map.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false };
    entry.count += 1;
    if (r.user_id === currentUserId) entry.mine = true;
    map.set(r.emoji, entry);
  }
  return [...map.values()];
}

function MessageBubble({
  message, isOwn, grouped, lastInGroup, reactions, currentUserId, canDelete, replyAuthor,
  onReply, onReact, onDelete, onJumpTo, onOpenImage, highlighted,
}) {
  const [actionsOpen, setActionsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const pressTimer = useRef(null);
  const rootRef = useRef(null);
  const author = message.author;
  const pills = groupReactions(reactions, currentUserId);

  // Close the action bar when tapping elsewhere
  useEffect(() => {
    if (!actionsOpen) return undefined;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setActionsOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [actionsOpen]);

  const startPress = (e) => {
    if (e.pointerType === 'mouse') return;
    pressTimer.current = setTimeout(() => {
      setActionsOpen(true);
      navigator.vibrate?.(10);
    }, 450);
  };
  const cancelPress = () => clearTimeout(pressTimer.current);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setActionsOpen(false);
      }, 900);
    } catch {
      setActionsOpen(false);
    }
  };

  const bubbleShape = isOwn
    ? `rounded-[20px] ${grouped ? 'rounded-tr-md' : ''} ${lastInGroup ? '' : 'rounded-br-md'}`
    : `rounded-[20px] ${grouped ? 'rounded-tl-md' : ''} ${lastInGroup ? '' : 'rounded-bl-md'}`;

  return (
    <div
      ref={rootRef}
      id={`msg-${message.id}`}
      className={`group relative flex gap-2 px-3 transition-colors md:px-4 ${isOwn ? 'flex-row-reverse' : ''} ${grouped ? 'mt-0.5' : 'mt-3'} ${
        highlighted ? 'bg-[#1D9BF0]/10' : ''
      }`}
    >
      {!isOwn && (
        <div className="w-8 shrink-0">
          {!grouped && <Avatar src={author?.avatar_url} name={displayName(author)} size={32} className="mt-5" />}
        </div>
      )}

      <div className={`flex min-w-0 max-w-[78%] flex-col md:max-w-[70%] ${isOwn ? 'items-end' : 'items-start'}`}>
        {!grouped && !isOwn && (
          <div className="mb-1 ml-1 flex items-center gap-1 text-[13px]">
            <span className="font-bold text-[#E7E9EA]">{displayName(author)}</span>
            {(author?.role === 'mod' || author?.role === 'admin') && <Shield className="h-3 w-3 text-[#F472B6]" aria-label="Moderator" />}
            <span className="text-[#71767B]" title={fullTimestamp(message.created_at)}>{formatClock(message.created_at)}</span>
          </div>
        )}

        {message.reply_to && (
          <button
            type="button"
            onClick={() => onJumpTo?.(message.reply_to.id)}
            className={`mb-[-6px] flex max-w-full items-center gap-1.5 rounded-t-2xl border-l-2 border-[#F472B6] bg-[#161618] px-3 pb-2.5 pt-1.5 text-left text-[13px] ${isOwn ? 'mr-2' : 'ml-2'}`}
          >
            <Reply className="h-3 w-3 shrink-0 text-[#F472B6]" />
            <span className="shrink-0 font-semibold text-[#E7E9EA]">{replyAuthor ? displayName(replyAuthor) : 'Message'}</span>
            <span className="truncate text-[#71767B]">{message.reply_to.content || (message.reply_to.image_url ? 'Photo' : 'Deleted message')}</span>
          </button>
        )}

        <div
          onPointerDown={startPress}
          onPointerUp={cancelPress}
          onPointerLeave={cancelPress}
          onPointerCancel={cancelPress}
          onContextMenu={(e) => {
            e.preventDefault();
            setActionsOpen(true);
          }}
          className={`relative overflow-hidden ${bubbleShape} ${
            isOwn ? 'bg-[#1D9BF0] text-white' : 'bg-[#1E1E1E] text-[#E7E9EA]'
          } ${message.pending ? 'opacity-70' : ''} ${message.failed ? 'ring-1 ring-[#EF4444]' : ''}`}
          title={isOwn ? fullTimestamp(message.created_at) : undefined}
        >
          {message.image_url && (
            <button type="button" onClick={() => onOpenImage?.([message.image_url], 0)} className="block">
              <img src={message.image_url} alt="" loading="lazy" className="max-h-80 w-full min-w-[160px] object-cover" />
            </button>
          )}
          {message.content && (
            <RichText
              text={message.content}
              className={`px-3.5 py-2 text-[15px] leading-5 ${isOwn ? '[&_a]:!text-white [&_a]:underline' : ''}`}
            />
          )}
        </div>

        {pills.length > 0 && (
          <div className={`mt-1 flex flex-wrap gap-1 ${isOwn ? 'justify-end' : ''}`}>
            {pills.map((pill) => (
              <button
                key={pill.emoji}
                type="button"
                onClick={() => onReact?.(message, pill.emoji)}
                aria-pressed={pill.mine}
                aria-label={`${pill.emoji} ${pill.count}`}
                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[13px] transition active:scale-95 ${
                  pill.mine ? 'border-[#F472B6] bg-[#F472B6]/15 text-[#F472B6]' : 'border-[#2F3336] bg-[#161618] text-[#E7E9EA] hover:border-[#71767B]'
                }`}
              >
                <span>{pill.emoji}</span>
                <span className="font-semibold tabular-nums">{pill.count}</span>
              </button>
            ))}
          </div>
        )}

        {isOwn && lastInGroup && (
          <span className="mr-1 mt-0.5 flex items-center gap-1 text-[11px] text-[#71767B]">
            {message.pending && <Loader2 className="h-3 w-3 animate-spin" />}
            {message.failed ? (
              <span className="flex items-center gap-1 text-[#EF4444]">
                <AlertCircle className="h-3 w-3" /> Not sent
              </span>
            ) : (
              formatClock(message.created_at)
            )}
          </span>
        )}
      </div>

      {/* Action bar: hover on desktop, long-press on touch */}
      {!message.pending && !message.failed && (
        <div
          className={`absolute -top-4 z-20 items-center gap-0.5 rounded-full border border-[#2F3336] bg-black p-1 shadow-lg ${isOwn ? 'right-4' : 'left-12'} ${
            actionsOpen ? 'flex animate-fade-in' : 'hidden md:group-hover:flex'
          }`}
        >
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onReact?.(message, emoji);
                setActionsOpen(false);
              }}
              aria-label={`React ${emoji}`}
              className="rounded-full px-1.5 py-1 text-[17px] leading-none transition hover:scale-125 hover:bg-white/10"
            >
              {emoji}
            </button>
          ))}
          <span className="mx-0.5 h-5 w-px bg-[#2F3336]" />
          <button
            type="button"
            onClick={() => {
              onReply?.(message);
              setActionsOpen(false);
            }}
            aria-label="Reply"
            className="rounded-full p-1.5 text-[#71767B] hover:bg-white/10 hover:text-[#1D9BF0]"
          >
            <Reply className="h-4 w-4" />
          </button>
          {message.content && (
            <button type="button" onClick={copy} aria-label="Copy text" className="rounded-full p-1.5 text-[#71767B] hover:bg-white/10 hover:text-[#E7E9EA]">
              {copied ? <Check className="h-4 w-4 text-[#22C55E]" /> : <Copy className="h-4 w-4" />}
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                setActionsOpen(false);
                onDelete?.(message);
              }}
              aria-label="Delete message"
              className="rounded-full p-1.5 text-[#71767B] hover:bg-[#EF4444]/10 hover:text-[#EF4444]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(MessageBubble);
