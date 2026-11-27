import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

const PresenceContext = createContext(null);

const TYPING_TTL_MS = 4000;
const TYPING_THROTTLE_MS = 2000;

export function PresenceProvider({ children }) {
  const { profile, isMember } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typing, setTyping] = useState({}); // { [channelId]: { [userId]: { username, display_name, expires } } }
  const [connected, setConnected] = useState(false);
  const channelRef = useRef(null);
  const lastTypingSent = useRef({});
  const profileRef = useRef(profile);
  profileRef.current = profile;

  const selfPayload = useCallback(
    () => ({
      user_id: profileRef.current?.id,
      username: profileRef.current?.username,
      display_name: profileRef.current?.display_name,
      avatar_url: profileRef.current?.avatar_url,
      status_text: profileRef.current?.status_text,
      role: profileRef.current?.role,
      online_at: new Date().toISOString(),
    }),
    [],
  );

  // Join the global presence channel once the user is a member
  useEffect(() => {
    if (!isMember || !profile?.id) return undefined;

    const channel = supabase.channel('qtcrew:lobby', {
      config: { presence: { key: profile.id }, broadcast: { self: false } },
    });
    channelRef.current = channel;

    const syncPresence = () => {
      const state = channel.presenceState();
      const users = Object.entries(state)
        .map(([key, metas]) => {
          const latest = metas[metas.length - 1] || {};
          return { ...latest, user_id: latest.user_id || key };
        })
        .sort((a, b) => (a.display_name || a.username || '').localeCompare(b.display_name || b.username || ''));
      setOnlineUsers(users);
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload?.channel_id || !payload?.user_id) return;
        setTyping((prev) => {
          const room = { ...(prev[payload.channel_id] || {}) };
          if (payload.stopped) delete room[payload.user_id];
          else {
            room[payload.user_id] = {
              username: payload.username,
              display_name: payload.display_name,
              expires: Date.now() + TYPING_TTL_MS,
            };
          }
          return { ...prev, [payload.channel_id]: room };
        });
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setConnected(true);
          await channel.track(selfPayload());
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setConnected(false);
        }
      });

    // Re-announce presence when the app comes back to the foreground (iOS suspends sockets)
    const onVisible = () => {
      if (document.visibilityState === 'visible' && channelRef.current) {
        channelRef.current.track(selfPayload());
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      channel.untrack();
      supabase.removeChannel(channel);
      channelRef.current = null;
      setConnected(false);
      setOnlineUsers([]);
    };
  }, [isMember, profile?.id, selfPayload]);

  // Re-track when the visible profile fields change (name, avatar, status)
  useEffect(() => {
    if (connected && channelRef.current) channelRef.current.track(selfPayload());
  }, [connected, profile?.display_name, profile?.avatar_url, profile?.status_text, profile?.username, selfPayload]);

  // Expire stale typing indicators
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setTyping((prev) => {
        let changed = false;
        const next = {};
        for (const [channelId, room] of Object.entries(prev)) {
          const kept = {};
          for (const [userId, info] of Object.entries(room)) {
            if (info.expires > now) kept[userId] = info;
            else changed = true;
          }
          if (Object.keys(kept).length) next[channelId] = kept;
          else if (Object.keys(room).length) changed = true;
        }
        return changed ? next : prev;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const sendTyping = useCallback((channelId) => {
    const channel = channelRef.current;
    const me = profileRef.current;
    if (!channel || !me || !channelId) return;
    const now = Date.now();
    if (now - (lastTypingSent.current[channelId] || 0) < TYPING_THROTTLE_MS) return;
    lastTypingSent.current[channelId] = now;
    channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { channel_id: channelId, user_id: me.id, username: me.username, display_name: me.display_name },
    });
  }, []);

  const stopTyping = useCallback((channelId) => {
    const channel = channelRef.current;
    const me = profileRef.current;
    if (!channel || !me || !channelId) return;
    lastTypingSent.current[channelId] = 0;
    channel.send({
      type: 'broadcast',
      event: 'typing',
      payload: { channel_id: channelId, user_id: me.id, stopped: true },
    });
  }, []);

  const typingUsers = useCallback(
    (channelId) =>
      Object.entries(typing[channelId] || {})
        .filter(([userId]) => userId !== profileRef.current?.id)
        .map(([userId, info]) => ({ user_id: userId, ...info })),
    [typing],
  );

  const onlineIds = useMemo(() => new Set(onlineUsers.map((u) => u.user_id)), [onlineUsers]);
  const isOnline = useCallback((userId) => onlineIds.has(userId), [onlineIds]);

  const value = useMemo(
    () => ({ onlineUsers, onlineCount: onlineUsers.length, isOnline, connected, sendTyping, stopTyping, typingUsers }),
    [onlineUsers, isOnline, connected, sendTyping, stopTyping, typingUsers],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence() {
  const context = useContext(PresenceContext);
  if (!context) throw new Error('usePresence must be used inside <PresenceProvider>.');
  return context;
}

/** "Mia is typing…", "Mia and Leo are typing…", "Several people are typing…" */
export function describeTyping(users) {
  const names = users.map((u) => u.display_name || u.username || 'Someone');
  if (names.length === 0) return '';
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return 'Several people are typing…';
}
