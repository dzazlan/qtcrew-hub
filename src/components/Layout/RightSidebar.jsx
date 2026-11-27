import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Megaphone, CalendarDays, Search, Users, ChevronRight } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { relativeTime } from '../../lib/timeUtils';
import { usePresence } from '../../context/PresenceContext';
import Avatar from './Avatar';

function PinnedPreview({ channel, icon: Icon, title }) {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!channel?.id) return;
    const { data } = await supabase
      .from('posts')
      .select('id, content, created_at, pinned, author:profiles!posts_author_id_fkey(display_name, username)')
      .eq('channel_id', channel.id)
      .is('parent_id', null)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(3);
    setPosts(data || []);
    setLoading(false);
  }, [channel?.id]);

  useEffect(() => {
    if (!channel?.id) return undefined;
    load();
    const sub = supabase
      .channel(`rail:${channel.slug}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts', filter: `channel_id=eq.${channel.id}` }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [channel?.id, channel?.slug, load]);

  if (!channel) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-[#2F3336] bg-[#161618]">
      <Link to={`/c/${channel.slug}`} className="flex items-center justify-between px-4 py-3 hover:bg-white/[0.03]">
        <h2 className="flex items-center gap-2 text-[17px] font-extrabold">
          <Icon className="h-[18px] w-[18px] text-[#F472B6]" />
          {title}
        </h2>
        <ChevronRight className="h-4 w-4 text-[#71767B]" />
      </Link>
      {loading ? (
        <div className="space-y-3 px-4 pb-4">
          {[0, 1].map((i) => (
            <div key={i} className="space-y-1.5">
              <div className="h-3 w-24 animate-pulse rounded bg-[#2F3336]" />
              <div className="h-3 w-full animate-pulse rounded bg-[#2F3336]" />
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-[#71767B]">Nothing posted yet.</p>
      ) : (
        <ul>
          {posts.map((post) => (
            <li key={post.id} className="border-t border-[#2F3336]">
              <Link to={`/c/${channel.slug}`} className="block px-4 py-3 hover:bg-white/[0.03]">
                <div className="flex items-center gap-1 text-[13px] text-[#71767B]">
                  {post.pinned && <span className="font-semibold text-[#F472B6]">Pinned ·</span>}
                  <span className="truncate">{post.author?.display_name || post.author?.username}</span>
                  <span>· {relativeTime(post.created_at)}</span>
                </div>
                <p className="mt-0.5 line-clamp-3 whitespace-pre-line text-[15px] leading-snug text-[#E7E9EA]">
                  {post.content || 'Shared media'}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OnlineMembers() {
  const { onlineUsers, connected } = usePresence();
  const shown = onlineUsers.slice(0, 30);
  return (
    <section className="rounded-2xl border border-[#2F3336] bg-[#161618]">
      <h2 className="flex items-center gap-2 px-4 py-3 text-[17px] font-extrabold">
        <Users className="h-[18px] w-[18px] text-[#22C55E]" />
        Online
        <span className="ml-auto rounded-full bg-[#22C55E]/15 px-2 py-0.5 text-xs font-bold text-[#22C55E]">
          {connected ? onlineUsers.length : '…'}
        </span>
      </h2>
      {shown.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-[#71767B]">{connected ? 'Just you for now.' : 'Connecting…'}</p>
      ) : (
        <ul className="pb-2">
          {shown.map((user) => (
            <li key={user.user_id} className="flex items-center gap-3 px-4 py-2">
              <Avatar src={user.avatar_url} name={user.display_name || user.username} size={34} online />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold leading-tight">{user.display_name || user.username}</p>
                <p className="truncate text-[13px] text-[#71767B]">{user.status_text || `@${user.username}`}</p>
              </div>
            </li>
          ))}
          {onlineUsers.length > shown.length && (
            <li className="px-4 py-2 text-sm text-[#71767B]">and {onlineUsers.length - shown.length} more</li>
          )}
        </ul>
      )}
    </section>
  );
}

export default function RightSidebar({ channelsBySlug = {} }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  return (
    <div className="space-y-4 px-5 pb-8">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const q = query.trim();
          navigate(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
        }}
        className="sticky top-0 z-10 -mx-5 bg-black/80 px-5 pb-2 pt-2 backdrop-blur-md"
      >
        <label className="relative block">
          <span className="sr-only">Search QTCrew Hub</span>
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#71767B]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search QTCrew"
            className="w-full rounded-full border border-transparent bg-[#1E1E1E] py-2.5 pl-11 pr-4 text-[15px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0] focus:bg-black"
          />
        </label>
      </form>

      <PinnedPreview channel={channelsBySlug.announcements} icon={Megaphone} title="#announcements" />
      <PinnedPreview channel={channelsBySlug.schedule} icon={CalendarDays} title="#schedule" />
      <OnlineMembers />

      <p className="px-2 text-xs text-[#71767B]">QTCrew Hub · Members only</p>
    </div>
  );
}
