import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { supabase, friendlyError } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import BottomNav from './BottomNav';
import ChannelsDrawer, { ChannelList } from './ChannelsDrawer';
import RightSidebar from './RightSidebar';

const CATEGORY_ORDER = ['Info', 'Community', 'Chat', 'Special'];

export default function AppShell() {
  const { profile } = useAuth();
  const location = useLocation();
  const [channels, setChannels] = useState([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadChannels = useCallback(async () => {
    setChannelsError(null);
    const { data, error } = await supabase
      .from('channels')
      .select('id, slug, name, description, kind, category, position, emoji, banner_url, mod_only_post')
      .order('category')
      .order('position');
    if (error) setChannelsError(friendlyError(error));
    else setChannels(data || []);
    setChannelsLoading(false);
  }, []);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  // Unread notification badge, kept live over Realtime
  const refreshUnread = useCallback(async () => {
    if (!profile?.id) return;
    const { count } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .is('read_at', null);
    setUnreadCount(count || 0);
  }, [profile?.id]);

  useEffect(() => {
    if (!profile?.id) return undefined;
    refreshUnread();
    const channel = supabase
      .channel(`notifications:${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        refreshUnread,
      )
      .subscribe();
    const onVisible = () => document.visibilityState === 'visible' && refreshUnread();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [profile?.id, refreshUnread]);

  // Close the mobile drawer whenever the route changes
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  const grouped = useMemo(() => {
    const groups = new Map();
    for (const channel of channels) {
      if (!groups.has(channel.category)) groups.set(channel.category, []);
      groups.get(channel.category).push(channel);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => {
        const ia = CATEGORY_ORDER.indexOf(a);
        const ib = CATEGORY_ORDER.indexOf(b);
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
      })
      .map(([category, items]) => ({ category, items: items.sort((x, y) => x.position - y.position) }));
  }, [channels]);

  const channelsBySlug = useMemo(() => Object.fromEntries(channels.map((c) => [c.slug, c])), [channels]);
  const channelsById = useMemo(() => Object.fromEntries(channels.map((c) => [c.id, c])), [channels]);

  const outletContext = useMemo(
    () => ({
      channels,
      channelsBySlug,
      channelsById,
      channelsLoading,
      channelsError,
      reloadChannels: loadChannels,
      openChannels: () => setDrawerOpen(true),
      unreadCount,
      setUnreadCount,
      refreshUnread,
    }),
    [channels, channelsBySlug, channelsById, channelsLoading, channelsError, loadChannels, unreadCount, refreshUnread],
  );

  const listProps = { groups: grouped, loading: channelsLoading, error: channelsError, onRetry: loadChannels, unreadCount };

  return (
    <div className="min-h-dvh bg-black text-[#E7E9EA]">
      <div className="mx-auto flex w-full max-w-[1280px] justify-center">
        {/* Desktop: persistent channels sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-[260px] shrink-0 border-r border-[#2F3336] md:flex md:flex-col">
          <ChannelList {...listProps} variant="sidebar" />
        </aside>

        {/* Center column: feed / chat */}
        <main className="relative min-h-dvh w-full min-w-0 max-w-2xl flex-1 border-[#2F3336] pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:border-r md:pb-0">
          <Outlet context={outletContext} />
        </main>

        {/* Wide desktop: announcements, schedule, who's online */}
        <aside className="sticky top-0 hidden h-dvh w-[300px] shrink-0 overflow-y-auto no-scrollbar lg:block">
          <RightSidebar channelsBySlug={channelsBySlug} />
        </aside>
      </div>

      {/* Mobile only */}
      <BottomNav onOpenChannels={() => setDrawerOpen(true)} unreadCount={unreadCount} drawerOpen={drawerOpen} />
      <ChannelsDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} {...listProps} />
    </div>
  );
}
