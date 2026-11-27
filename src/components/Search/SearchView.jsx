import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { Search, X, Loader2, MessageCircle, FileText, Hash } from 'lucide-react';
import PageHeader from '../Layout/PageHeader';
import Avatar from '../Layout/Avatar';
import { CHANNEL_ICONS, channelPath } from '../Layout/ChannelsDrawer';
import { usePresence } from '../../context/PresenceContext';
import { supabase, friendlyError } from '../../lib/supabase';
import { relativeTime } from '../../lib/timeUtils';
import { getProfiles, displayName } from '../../lib/queries';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'post', label: 'Posts' },
  { id: 'message', label: 'Chat' },
  { id: 'profile', label: 'People' },
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function Highlight({ text = '', query }) {
  const terms = query.trim().split(/\s+/).filter((t) => t.length > 1).map(escapeRegExp);
  if (!terms.length) return text;
  const pattern = new RegExp(`(${terms.join('|')})`, 'gi');
  return text.split(pattern).map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-[#F472B6]/25 px-0.5 text-[#E7E9EA]">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export default function SearchView() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { channels, channelsById } = useOutletContext();
  const { onlineUsers } = usePresence();
  const initial = params.get('q') || '';
  const [input, setInput] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [tab, setTab] = useState('all');
  const [results, setResults] = useState([]);
  const [authors, setAuthors] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const inputRef = useRef(null);

  // Follow external changes to ?q= (e.g. clicking an @mention)
  useEffect(() => {
    const q = params.get('q') || '';
    setInput(q);
    setQuery(q);
  }, [params]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const q = input.trim();
      if (q !== query) {
        setQuery(q);
        setParams(q ? { q } : {}, { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [input]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const q = query.trim().replace(/^@/, '');
    if (q.length < 2) {
      setResults([]);
      setError(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    supabase.rpc('search_all', { p_query: q, p_limit: 25 }).then(async ({ data, error: err }) => {
      if (cancelled) return;
      if (err) {
        setError(friendlyError(err));
        setResults([]);
      } else {
        const rows = data || [];
        const map = await getProfiles(rows.map((r) => r.author_id));
        if (cancelled) return;
        setAuthors(map);
        setResults(rows);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  const counts = useMemo(() => {
    const c = { all: results.length, post: 0, message: 0, profile: 0 };
    results.forEach((r) => {
      c[r.result_type] += 1;
    });
    return c;
  }, [results]);

  const visible = useMemo(
    () => results.filter((r) => tab === 'all' || r.result_type === tab).sort((a, b) => b.rank - a.rank || new Date(b.created_at) - new Date(a.created_at)),
    [results, tab],
  );

  const matchingChannels = useMemo(() => {
    const q = query.trim().replace(/^#/, '').toLowerCase();
    if (!q) return [];
    return channels.filter((c) => c.name.includes(q) || (c.description || '').toLowerCase().includes(q)).slice(0, 4);
  }, [channels, query]);

  const open = (row) => {
    if (row.result_type === 'profile') {
      const profile = authors[row.author_id];
      if (profile?.username) setInput(`@${profile.username}`);
      return;
    }
    const channel = channelsById[row.channel_id];
    if (channel) navigate(channelPath(channel));
  };

  return (
    <div>
      <PageHeader title="Search" icon={Search}>
        <div className="px-4 pb-2">
          <label className="relative block">
            <span className="sr-only">Search posts, chat and people</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#71767B]" />
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoFocus={!initial}
              type="search"
              enterKeyHint="search"
              placeholder="Search posts, chat and people"
              className="w-full rounded-full border border-transparent bg-[#1E1E1E] py-2.5 pl-11 pr-10 text-[15px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0] focus:bg-black [&::-webkit-search-cancel-button]:hidden"
            />
            {input && (
              <button
                type="button"
                onClick={() => {
                  setInput('');
                  inputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-[#1D9BF0] p-0.5 text-black"
              >
                <X className="h-3.5 w-3.5" strokeWidth={3} />
              </button>
            )}
          </label>
        </div>
        {query.length >= 2 && (
          <div role="tablist" className="flex">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className="relative flex-1 py-3 text-[15px] transition hover:bg-white/5"
              >
                <span className={tab === t.id ? 'font-bold' : 'font-medium text-[#71767B]'}>
                  {t.label}
                  {counts[t.id] > 0 && <span className="ml-1 text-xs text-[#71767B]">{counts[t.id]}</span>}
                </span>
                {tab === t.id && <span className="absolute bottom-0 left-1/2 h-1 w-12 -translate-x-1/2 rounded-full bg-[#1D9BF0]" />}
              </button>
            ))}
          </div>
        )}
      </PageHeader>

      {query.length < 2 ? (
        <div className="pb-10">
          <h2 className="px-4 pb-2 pt-4 text-[20px] font-extrabold">Browse channels</h2>
          <ul>
            {channels.map((channel) => {
              const Icon = CHANNEL_ICONS[channel.kind] || Hash;
              return (
                <li key={channel.id}>
                  <button
                    type="button"
                    onClick={() => navigate(channelPath(channel))}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#161618] text-lg">
                      {channel.emoji || <Icon className="h-5 w-5 text-[#71767B]" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-bold">#{channel.name}</span>
                      <span className="block truncate text-[13px] text-[#71767B]">{channel.description}</span>
                    </span>
                    <span className="ml-auto shrink-0 rounded-full bg-[#1E1E1E] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#71767B]">
                      {channel.kind}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {onlineUsers.length > 0 && (
            <>
              <h2 className="px-4 pb-2 pt-6 text-[20px] font-extrabold lg:hidden">Online now</h2>
              <div className="flex gap-4 overflow-x-auto px-4 pb-2 no-scrollbar lg:hidden">
                {onlineUsers.map((u) => (
                  <button key={u.user_id} type="button" onClick={() => setInput(`@${u.username}`)} className="flex w-16 shrink-0 flex-col items-center gap-1">
                    <Avatar src={u.avatar_url} name={u.display_name || u.username} size={52} online />
                    <span className="w-full truncate text-center text-xs text-[#71767B]">{u.display_name || u.username}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <>
          {matchingChannels.length > 0 && tab === 'all' && (
            <div className="flex flex-wrap gap-2 border-b border-[#2F3336] px-4 py-3">
              {matchingChannels.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => navigate(channelPath(c))}
                  className="rounded-full border border-[#2F3336] px-3 py-1 text-sm font-semibold text-[#F472B6] hover:bg-white/5"
                >
                  #{c.name}
                </button>
              ))}
            </div>
          )}

          {loading && (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-[#1D9BF0]" />
            </div>
          )}
          {error && <p className="px-4 py-8 text-center text-[#EF4444]">{error}</p>}
          {!loading && !error && visible.length === 0 && (
            <div className="px-8 py-14 text-center">
              <p className="text-[24px] font-extrabold">No results for “{query}”</p>
              <p className="mt-2 text-[15px] text-[#71767B]">Try a different word, or check the spelling.</p>
            </div>
          )}
          {!loading &&
            visible.map((row) => {
              const author = authors[row.author_id];
              const channel = channelsById[row.channel_id];
              if (row.result_type === 'profile') {
                return (
                  <button
                    key={`p-${row.id}`}
                    type="button"
                    onClick={() => open(row)}
                    className="flex w-full items-center gap-3 border-b border-[#2F3336] px-4 py-3 text-left hover:bg-white/[0.03]"
                  >
                    <Avatar src={author?.avatar_url} name={displayName(author)} size={44} online={onlineUsers.some((u) => u.user_id === row.id)} />
                    <span className="min-w-0">
                      <span className="block font-bold">
                        <Highlight text={displayName(author)} query={query} />
                      </span>
                      <span className="block text-[15px] text-[#71767B]">@{author?.username}</span>
                      {author?.status_text && <span className="block truncate text-[13px] text-[#71767B]">{author.status_text}</span>}
                    </span>
                  </button>
                );
              }
              const Icon = row.result_type === 'post' ? FileText : MessageCircle;
              return (
                <button
                  key={`${row.result_type}-${row.id}`}
                  type="button"
                  onClick={() => open(row)}
                  className="flex w-full gap-3 border-b border-[#2F3336] px-4 py-3 text-left hover:bg-white/[0.03]"
                >
                  <Avatar src={author?.avatar_url} name={displayName(author)} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-[15px]">
                      <span className="truncate font-bold">{displayName(author)}</span>
                      <span className="truncate text-[#71767B]">@{author?.username}</span>
                      <span className="shrink-0 text-[#71767B]">· {relativeTime(row.created_at)}</span>
                    </span>
                    <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap break-words text-[15px] leading-5">
                      <Highlight text={row.content} query={query.replace(/^@/, '')} />
                    </span>
                    {channel && (
                      <span className="mt-1 flex items-center gap-1 text-[13px] text-[#71767B]">
                        <Icon className="h-3.5 w-3.5" />
                        {row.result_type === 'post' ? 'Post' : 'Message'} in <span className="text-[#F472B6]">#{channel.name}</span>
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
        </>
      )}
    </div>
  );
}
