import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Hash, MessageCircle, Megaphone, CalendarDays, ListChecks, Clapperboard, ChevronDown,
  Home, Search, Bell, LogOut, X, Loader2, RefreshCw, Pencil, Shield,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePresence } from '../../context/PresenceContext';
import Avatar from './Avatar';

export const CHANNEL_ICONS = {
  feed: Hash,
  chat: MessageCircle,
  announcements: Megaphone,
  schedule: CalendarDays,
  checklist: ListChecks,
  playlist: Clapperboard,
};

export function channelPath(channel) {
  if (channel.slug === 'community') return '/';
  if (channel.slug === 'general') return '/chat';
  return `/c/${channel.slug}`;
}

function isChannelActive(channel, pathname) {
  return pathname === channelPath(channel) || pathname === `/c/${channel.slug}`;
}

function StatusFooter() {
  const { profile, isMod, updateProfile, signOut } = useAuth();
  const { connected } = usePresence();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(profile?.status_text || '');
  const [saving, setSaving] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const save = async () => {
    const next = draft.trim().slice(0, 80);
    if (next === (profile?.status_text || '')) {
      setEditing(false);
      return;
    }
    setSaving(true);
    try {
      await updateProfile({ status_text: next || null });
      setEditing(false);
    } catch {
      setDraft(profile?.status_text || '');
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="border-t border-[#2F3336] bg-[#0B0B0C] px-3 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-3">
      <div className="flex items-center gap-3">
        <Avatar src={profile?.avatar_url} name={profile?.display_name || profile?.username} size={38} online={connected} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 truncate text-[15px] font-bold text-[#E7E9EA]">
            <span className="truncate">{profile?.display_name || profile?.username}</span>
            {isMod && <Shield className="h-3.5 w-3.5 shrink-0 text-[#F472B6]" aria-label="Moderator" />}
          </div>
          {editing ? (
            <input
              ref={inputRef}
              value={draft}
              maxLength={80}
              disabled={saving}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={save}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
                if (e.key === 'Escape') {
                  setDraft(profile?.status_text || '');
                  setEditing(false);
                }
              }}
              placeholder="What are you up to?"
              className="mt-0.5 w-full rounded-md border border-[#2F3336] bg-black px-2 py-0.5 text-[16px] text-[#E7E9EA] outline-none focus:border-[#1D9BF0] md:text-[13px]"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setDraft(profile?.status_text || '');
                setEditing(true);
              }}
              className="group flex w-full items-center gap-1 truncate text-left text-[13px] text-[#71767B] hover:text-[#E7E9EA]"
            >
              <span className="truncate">{profile?.status_text || `@${profile?.username}`}</span>
              <Pencil className="h-3 w-3 shrink-0 opacity-0 transition group-hover:opacity-100" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={signOut}
          aria-label="Sign out"
          title="Sign out"
          className="rounded-full p-2 text-[#71767B] transition hover:bg-white/10 hover:text-[#EF4444]"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}

function DesktopNav({ unreadCount }) {
  const link = ({ isActive }) =>
    `flex items-center gap-4 rounded-full px-3 py-2.5 text-[17px] transition hover:bg-white/10 ${
      isActive ? 'font-bold text-[#E7E9EA]' : 'text-[#E7E9EA]/90'
    }`;
  return (
    <nav aria-label="Primary" className="space-y-0.5 px-2 pb-2">
      <NavLink to="/" end className={link}>
        <Home className="h-6 w-6" /> Home
      </NavLink>
      <NavLink to="/search" className={link}>
        <Search className="h-6 w-6" /> Search
      </NavLink>
      <NavLink to="/notifications" className={link}>
        <span className="relative">
          <Bell className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute -right-1.5 -top-1 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-[#1D9BF0] px-1 text-[10px] font-bold text-white ring-2 ring-black">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
        Notifications
      </NavLink>
      <NavLink to="/chat" className={link}>
        <MessageCircle className="h-6 w-6" /> Chat
      </NavLink>
    </nav>
  );
}

/** Channel categories + user footer. Used as the desktop sidebar and inside the mobile drawer. */
export function ChannelList({ groups, loading, error, onRetry, unreadCount = 0, variant = 'sidebar', onClose }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('qtcrew:collapsed-categories') || '{}');
    } catch {
      return {};
    }
  });

  const toggle = (category) => {
    setCollapsed((prev) => {
      const next = { ...prev, [category]: !prev[category] };
      try {
        localStorage.setItem('qtcrew:collapsed-categories', JSON.stringify(next));
      } catch {
        /* storage unavailable (private mode); collapse state stays in memory */
      }
      return next;
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-black">
      <div className="flex items-center justify-between px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))] md:pt-4">
        <NavLink to="/" className="flex items-center gap-2.5">
          <img src="./icon.svg" alt="" className="h-8 w-8 rounded-lg" />
          <span className="text-lg font-extrabold tracking-tight">QTCrew Hub</span>
        </NavLink>
        {variant === 'drawer' && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channels"
            className="rounded-full p-2 text-[#71767B] hover:bg-white/10 hover:text-[#E7E9EA]"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {variant === 'sidebar' && <DesktopNav unreadCount={unreadCount} />}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4 no-scrollbar">
        {loading && (
          <div className="flex items-center gap-2 px-3 py-6 text-sm text-[#71767B]">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading channels…
          </div>
        )}

        {!loading && error && (
          <div className="mx-2 mt-4 rounded-xl border border-[#2F3336] bg-[#161618] p-3 text-sm">
            <p className="text-[#E7E9EA]">Couldn't load channels.</p>
            <p className="mt-1 text-[#71767B]">{error}</p>
            <button type="button" onClick={onRetry} className="mt-2 flex items-center gap-1.5 font-semibold text-[#1D9BF0]">
              <RefreshCw className="h-4 w-4" /> Try again
            </button>
          </div>
        )}

        {!loading &&
          !error &&
          groups.map(({ category, items }) => (
            <section key={category} className="mt-3">
              <button
                type="button"
                onClick={() => toggle(category)}
                aria-expanded={!collapsed[category]}
                className="flex w-full items-center gap-1 px-2 py-1 text-[12px] font-bold uppercase tracking-wider text-[#71767B] hover:text-[#E7E9EA]"
              >
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${collapsed[category] ? '-rotate-90' : ''}`} />
                {category}
              </button>
              {!collapsed[category] && (
                <ul className="mt-0.5 space-y-px">
                  {items.map((channel) => {
                    const Icon = CHANNEL_ICONS[channel.kind] || Hash;
                    const active = isChannelActive(channel, pathname);
                    return (
                      <li key={channel.id}>
                        <NavLink
                          to={channelPath(channel)}
                          onClick={onClose}
                          className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[15px] transition ${
                            active ? 'bg-[#1E1E1E] font-semibold text-[#E7E9EA]' : 'text-[#71767B] hover:bg-[#161618] hover:text-[#E7E9EA]'
                          }`}
                        >
                          <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#E7E9EA]' : ''}`} />
                          <span className="truncate">{channel.name}</span>
                          {channel.emoji && <span className="ml-auto text-sm opacity-80">{channel.emoji}</span>}
                        </NavLink>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
      </div>

      <StatusFooter />
    </div>
  );
}

/** Mobile slide-over drawer from the left. */
export default function ChannelsDrawer({ open, onClose, ...listProps }) {
  const panelRef = useRef(null);
  const touchStart = useRef(null);
  const [dragX, setDragX] = useState(0);

  // Escape to close + lock background scroll while open
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) setDragX(0);
  }, [open]);

  if (!open) return null;

  // Swipe left to dismiss
  const onTouchStart = (e) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchMove = (e) => {
    if (!touchStart.current) return;
    const dx = e.touches[0].clientX - touchStart.current.x;
    const dy = Math.abs(e.touches[0].clientY - touchStart.current.y);
    if (dx < 0 && Math.abs(dx) > dy) setDragX(dx);
  };
  const onTouchEnd = () => {
    if (dragX < -80) onClose();
    else setDragX(0);
    touchStart.current = null;
  };

  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Channels">
      <button
        type="button"
        aria-label="Close channels"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-[#5B7083]/40 animate-fade-in"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        style={dragX ? { transform: `translateX(${dragX}px)`, transition: 'none' } : undefined}
        className="absolute inset-y-0 left-0 flex w-[85%] max-w-[320px] flex-col border-r border-[#2F3336] bg-black shadow-2xl outline-none animate-slide-in-left transition-transform"
      >
        <ChannelList {...listProps} variant="drawer" onClose={onClose} />
      </div>
    </div>
  );
}
