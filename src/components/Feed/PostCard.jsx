import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Tweet } from 'react-tweet';
import {
  Heart, MessageCircle, Share, Trash2, Pin, PinOff, Play, ExternalLink, MoreHorizontal, Shield, Link2, Check,
} from 'lucide-react';
import Avatar from '../Layout/Avatar';
import { relativeTime, fullTimestamp } from '../../lib/timeUtils';
import {
  detectEmbed, tokenizeRichText, youTubeEmbedSrc, youTubeThumbnail, twitchEmbedSrc,
} from '../../lib/mediaUtils';
import { displayName } from '../../lib/queries';

/** Text with clickable links, @mentions and #channels. Never uses innerHTML. */
export function RichText({ text, className = '' }) {
  if (!text) return null;
  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {tokenizeRichText(text).map((token, i) => {
        if (token.type === 'link') {
          return (
            <a
              key={i}
              href={token.value}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={(e) => e.stopPropagation()}
              className="text-[#1D9BF0] hover:underline"
            >
              {token.value.replace(/^https?:\/\/(www\.)?/, '').slice(0, 48)}
              {token.value.replace(/^https?:\/\/(www\.)?/, '').length > 48 ? '…' : ''}
            </a>
          );
        }
        if (token.type === 'mention') {
          return (
            <Link
              key={i}
              to={`/search?q=${encodeURIComponent(token.value)}`}
              onClick={(e) => e.stopPropagation()}
              className="text-[#1D9BF0] hover:underline"
            >
              {token.value}
            </Link>
          );
        }
        if (token.type === 'channel') {
          return (
            <Link
              key={i}
              to={`/c/${token.value.slice(1).toLowerCase()}`}
              onClick={(e) => e.stopPropagation()}
              className="text-[#F472B6] hover:underline"
            >
              {token.value}
            </Link>
          );
        }
        return <span key={i}>{token.value}</span>;
      })}
    </p>
  );
}

/** X-style 1-4 image grid. */
export function ImageGrid({ urls = [], onOpen }) {
  if (!urls.length) return null;
  const count = Math.min(urls.length, 4);
  const layout = {
    1: 'grid-cols-1',
    2: 'grid-cols-2',
    3: 'grid-cols-2 grid-rows-2',
    4: 'grid-cols-2 grid-rows-2',
  }[count];
  return (
    <div
      className={`mt-3 grid ${layout} gap-0.5 overflow-hidden rounded-2xl border border-[#2F3336] ${
        count === 1 ? '' : 'aspect-[16/10]'
      }`}
    >
      {urls.slice(0, 4).map((url, i) => (
        <button
          key={url}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpen?.(urls, i);
          }}
          className={`relative block overflow-hidden bg-[#1E1E1E] ${count === 3 && i === 0 ? 'row-span-2' : ''}`}
          aria-label={`Open image ${i + 1} of ${count}`}
        >
          <img
            src={url}
            alt=""
            loading="lazy"
            className={`h-full w-full object-cover transition hover:brightness-90 ${count === 1 ? 'max-h-[510px]' : ''}`}
          />
        </button>
      ))}
    </div>
  );
}

function ClickToPlay({ thumbnail, label, children, aspect = 'aspect-video' }) {
  const [playing, setPlaying] = useState(false);
  if (playing) return <div className={`${aspect} w-full overflow-hidden rounded-2xl border border-[#2F3336] bg-black`}>{children}</div>;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setPlaying(true);
      }}
      className={`group relative ${aspect} w-full overflow-hidden rounded-2xl border border-[#2F3336] bg-[#161618]`}
      aria-label={`Play ${label}`}
    >
      {thumbnail ? (
        <img src={thumbnail} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:brightness-75" />
      ) : (
        <span className="absolute inset-0 bg-gradient-to-br from-[#9146FF]/40 to-black" />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/70 ring-1 ring-white/20 backdrop-blur transition group-hover:scale-110">
          <Play className="ml-1 h-6 w-6 fill-white text-white" />
        </span>
      </span>
      <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">{label}</span>
    </button>
  );
}

/** Rich embed for the first link: X post, YouTube, Twitch or a plain link card. */
export function EmbedPreview({ embed }) {
  if (!embed) return null;
  if (embed.type === 'tweet') {
    return (
      <div data-theme="dark" className="qt-tweet mt-3" onClick={(e) => e.stopPropagation()}>
        <Tweet id={embed.id} />
      </div>
    );
  }
  if (embed.type === 'youtube') {
    return (
      <div className="mt-3">
        <ClickToPlay thumbnail={youTubeThumbnail(embed.id)} label="YouTube" aspect={embed.isShort ? 'aspect-[9/16] max-h-[520px]' : 'aspect-video'}>
          <iframe
            src={`${youTubeEmbedSrc(embed)}&autoplay=1`}
            title="YouTube video"
            className="h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </ClickToPlay>
      </div>
    );
  }
  if (embed.type === 'twitch') {
    return (
      <div className="mt-3">
        <ClickToPlay label={`Twitch ${embed.kind === 'channel' ? `· ${embed.id}` : embed.kind}`}>
          <iframe src={twitchEmbedSrc(embed).replace('autoplay=false', 'autoplay=true')} title="Twitch" className="h-full w-full" allowFullScreen />
        </ClickToPlay>
      </div>
    );
  }
  return (
    <a
      href={embed.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      onClick={(e) => e.stopPropagation()}
      className="mt-3 flex items-center gap-3 rounded-2xl border border-[#2F3336] p-3 transition hover:bg-white/[0.03]"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1E1E1E]">
        <Link2 className="h-5 w-5 text-[#71767B]" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] text-[#E7E9EA]">{embed.hostname}</span>
        <span className="block truncate text-[13px] text-[#71767B]">{embed.url}</span>
      </span>
      <ExternalLink className="ml-auto h-4 w-4 shrink-0 text-[#71767B]" />
    </a>
  );
}

function ActionButton({ icon: Icon, count, active, activeClass, hoverClass, label, onClick, filled }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      aria-label={label}
      aria-pressed={active}
      className={`group flex items-center gap-1 text-[13px] transition ${active ? activeClass : `text-[#71767B] ${hoverClass}`}`}
    >
      <span className="rounded-full p-2 transition group-active:scale-90">
        <Icon className={`h-[18px] w-[18px] ${filled && active ? 'fill-current' : ''}`} />
      </span>
      {count > 0 && <span className="-ml-1 tabular-nums">{count}</span>}
    </button>
  );
}

function PostCard({
  post, currentUserId, canModerate = false, onLike, onReply, onDelete, onPin, onOpenImage, compact = false, highlight = false,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const author = post.author;
  const isOwn = post.author_id === currentUserId;
  const embed = post.media_urls?.length ? (post.link_url ? detectEmbed(post.link_url) : null) : detectEmbed(post.link_url, post.content);

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/c/${post.channel_slug || ''}`;
    const text = post.content?.slice(0, 120) || 'Post on QTCrew Hub';
    try {
      if (navigator.share) await navigator.share({ title: 'QTCrew Hub', text, url });
      else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  return (
    <article
      onClick={() => onReply?.(post)}
      className={`relative flex cursor-pointer gap-3 border-b border-[#2F3336] px-4 py-3 transition hover:bg-white/[0.02] ${
        highlight ? 'bg-[#1D9BF0]/5' : ''
      }`}
    >
      <Avatar src={author?.avatar_url} name={displayName(author)} size={compact ? 36 : 40} />
      <div className="min-w-0 flex-1">
        {post.pinned && !compact && (
          <div className="-mt-0.5 mb-0.5 flex items-center gap-1 text-[13px] font-bold text-[#F472B6]">
            <Pin className="h-3.5 w-3.5 fill-current" /> Pinned
          </div>
        )}
        <header className="flex items-center gap-1 text-[15px] leading-5">
          <span className="truncate font-bold text-[#E7E9EA]">{displayName(author)}</span>
          {(author?.role === 'mod' || author?.role === 'admin') && (
            <Shield className="h-3.5 w-3.5 shrink-0 text-[#F472B6]" aria-label="Moderator" />
          )}
          <span className="truncate text-[#71767B]">@{author?.username}</span>
          <span className="shrink-0 text-[#71767B]">·</span>
          <time dateTime={post.created_at} title={fullTimestamp(post.created_at)} className="shrink-0 text-[#71767B]">
            {relativeTime(post.created_at)}
          </time>
          {(isOwn || canModerate) && (onDelete || onPin) && (
            <div className="relative ml-auto">
              <button
                type="button"
                aria-label="More options"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen((v) => !v);
                }}
                className="-my-1 -mr-2 rounded-full p-1.5 text-[#71767B] hover:bg-[#1D9BF0]/10 hover:text-[#1D9BF0]"
              >
                <MoreHorizontal className="h-[18px] w-[18px]" />
              </button>
              {menuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close menu"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuOpen(false);
                    }}
                  />
                  <div className="absolute right-0 top-7 z-50 w-48 overflow-hidden rounded-xl border border-[#2F3336] bg-black shadow-[0_0_15px_rgba(255,255,255,0.15)] animate-fade-in">
                    {canModerate && onPin && !post.parent_id && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(false);
                          onPin(post);
                        }}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold hover:bg-white/5"
                      >
                        {post.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        {post.pinned ? 'Unpin' : 'Pin to top'}
                      </button>
                    )}
                    {onDelete && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuOpen(false);
                          onDelete(post);
                        }}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-semibold text-[#EF4444] hover:bg-white/5"
                      >
                        <Trash2 className="h-4 w-4" />
                        {isOwn ? 'Delete' : 'Delete (mod)'}
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </header>

        <RichText text={post.content} className="mt-0.5 text-[15px] leading-5 text-[#E7E9EA]" />
        <ImageGrid urls={post.media_urls} onOpen={onOpenImage} />
        {!compact && <EmbedPreview embed={embed} />}

        <footer className="-ml-2 mt-1 flex max-w-md items-center justify-between">
          <ActionButton
            icon={MessageCircle}
            count={post.reply_count}
            label={`Reply, ${post.reply_count} replies`}
            hoverClass="hover:text-[#1D9BF0]"
            onClick={() => onReply?.(post)}
          />
          <ActionButton
            icon={Heart}
            count={post.like_count}
            active={post.liked_by_me}
            filled
            activeClass="text-[#F472B6]"
            hoverClass="hover:text-[#F472B6]"
            label={post.liked_by_me ? 'Unlike' : 'Like'}
            onClick={() => onLike?.(post)}
          />
          <ActionButton
            icon={copied ? Check : Share}
            active={copied}
            activeClass="text-[#22C55E]"
            hoverClass="hover:text-[#1D9BF0]"
            label="Share"
            onClick={share}
          />
        </footer>
      </div>
    </article>
  );
}

export default memo(PostCard);
