import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Bell, Heart, MessageCircle, AtSign, Megaphone, SmilePlus, Loader2, CheckCheck, Trash2, BellOff } from 'lucide-react';
import PageHeader from '../Layout/PageHeader';
import Avatar from '../Layout/Avatar';
import { channelPath } from '../Layout/ChannelsDrawer';
import { useAuth } from '../../context/AuthContext';
import { supabase, friendlyError } from '../../lib/supabase';
import { relativeTime } from '../../lib/timeUtils';
import { PROFILE_FIELDS, displayName } from '../../lib/queries';

const SELECT = `id, kind, channel_id, post_id, message_id, preview, read_at, created_at,
  actor:profiles!notifications_actor_id_fkey(${PROFILE_FIELDS})`;

const KIND = {
  like: { icon: Heart, color: 'text-[#F472B6]', fill: true, text: 'liked your post' },
  reply: { icon: MessageCircle, color: 'text-[#1D9BF0]', text: 'replied to you' },
  mention: { icon: AtSign, color: 'text-[#1D9BF0]', text: 'mentioned you' },
  announcement: { icon: Megaphone, color: 'text-[#F472B6]', text: 'posted an announcement' },
  reaction: { icon: SmilePlus, color: 'text-[#F59E0B]', text: 'reacted to your message' },
};

export default function NotificationsView() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { channelsById, setUnreadCount } = useOutletContext();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('all');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase
      .from('notifications')
      .select(SELECT)
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(80);
    if (err) setError(friendlyError(err));
    setItems(data || []);
    setLoading(false);
  }, [profile.id]);

  const markAllRead = useCallback(async () => {
    const { error: err } = await supabase.rpc('mark_notifications_read');
    if (!err) setUnreadCount(0);
  }, [setUnreadCount]);

  useEffect(() => {
    load();
    // Viewing the list counts as reading it; rows keep their unread tint until the next visit
    const timer = setTimeout(markAllRead, 1200);
    const sub = supabase
      .channel(`notifications-view:${profile.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` }, async ({ new: row }) => {
        const { data } = await supabase.from('notifications').select(SELECT).eq('id', row.id).maybeSingle();
        if (data) setItems((prev) => (prev.some((n) => n.id === data.id) ? prev : [data, ...prev]));
        markAllRead();
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(sub);
    };
  }, [load, markAllRead, profile.id]);

  const clearAll = async () => {
    if (!window.confirm('Clear all notifications?')) return;
    const { error: err } = await supabase.from('notifications').delete().eq('user_id', profile.id);
    if (err) setError(friendlyError(err));
    else {
      setItems([]);
      setUnreadCount(0);
    }
  };

  const visible = useMemo(() => (tab === 'mentions' ? items.filter((n) => n.kind === 'mention' || n.kind === 'reply') : items), [items, tab]);

  const open = (n) => {
    const channel = channelsById[n.channel_id];
    if (channel) navigate(channelPath(channel));
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        icon={Bell}
        right={
          items.length > 0 && (
            <div className="flex items-center gap-1">
              <button type="button" onClick={markAllRead} aria-label="Mark all as read" title="Mark all as read" className="rounded-full p-2 text-[#71767B] hover:bg-white/10 hover:text-[#E7E9EA]">
                <CheckCheck className="h-5 w-5" />
              </button>
              <button type="button" onClick={clearAll} aria-label="Clear all" title="Clear all" className="rounded-full p-2 text-[#71767B] hover:bg-[#EF4444]/10 hover:text-[#EF4444]">
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
          )
        }
      >
        <div role="tablist" className="flex">
          {[
            { id: 'all', label: 'All' },
            { id: 'mentions', label: 'Mentions & replies' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className="relative flex-1 py-3.5 text-[15px] transition hover:bg-white/5"
            >
              <span className={tab === t.id ? 'font-bold' : 'font-medium text-[#71767B]'}>{t.label}</span>
              {tab === t.id && <span className="absolute bottom-0 left-1/2 h-1 w-14 -translate-x-1/2 rounded-full bg-[#1D9BF0]" />}
            </button>
          ))}
        </div>
      </PageHeader>

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[#1D9BF0]" />
        </div>
      ) : error ? (
        <p className="px-4 py-10 text-center text-[#EF4444]">{error}</p>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center px-8 py-16 text-center">
          <BellOff className="h-10 w-10 text-[#71767B]" />
          <p className="mt-4 text-[24px] font-extrabold">Nothing to see yet</p>
          <p className="mt-2 text-[15px] text-[#71767B]">Likes, replies, @mentions and announcements will show up here.</p>
        </div>
      ) : (
        <ul>
          {visible.map((n) => {
            const meta = KIND[n.kind] || KIND.mention;
            const Icon = meta.icon;
            const channel = channelsById[n.channel_id];
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => open(n)}
                  className={`flex w-full gap-3 border-b border-[#2F3336] px-4 py-3 text-left transition hover:bg-white/[0.03] ${
                    n.read_at ? '' : 'bg-[#1D9BF0]/[0.06]'
                  }`}
                >
                  <span className="flex w-10 shrink-0 justify-end pt-0.5">
                    <Icon className={`h-7 w-7 ${meta.color} ${meta.fill ? 'fill-current' : ''}`} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <Avatar src={n.actor?.avatar_url} name={displayName(n.actor)} size={32} />
                    <span className="mt-2 block text-[15px] leading-5">
                      <span className="font-bold">{displayName(n.actor)}</span> {meta.text}
                      {channel && <span className="text-[#71767B]"> in </span>}
                      {channel && <span className="text-[#F472B6]">#{channel.name}</span>}
                      <span className="text-[#71767B]"> · {relativeTime(n.created_at)}</span>
                    </span>
                    {n.preview && <span className="mt-1 line-clamp-3 block whitespace-pre-wrap break-words text-[15px] leading-5 text-[#71767B]">{n.preview}</span>}
                  </span>
                  {!n.read_at && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[#1D9BF0]" aria-label="Unread" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
