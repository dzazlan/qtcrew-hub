import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronUp, Plus, Loader2, Trash2, CheckCircle2, MonitorPlay, Radio, Link2, Tv, AlertTriangle, Undo2 } from 'lucide-react';
import PageHeader from '../../Layout/PageHeader';
import Avatar from '../../Layout/Avatar';
import { EmbedPreview } from '../PostCard';
import { useAuth } from '../../../context/AuthContext';
import { supabase, friendlyError } from '../../../lib/supabase';
import { providerFor, detectEmbed, extractUrls, youTubeThumbnail, parseYouTube } from '../../../lib/mediaUtils';
import { relativeTime } from '../../../lib/timeUtils';
import { PROFILE_FIELDS, displayName } from '../../../lib/queries';

const ITEM_SELECT = `id, channel_id, added_by, url, title, provider, vote_count, watched, created_at,
  adder:profiles!playlist_items_added_by_fkey(${PROFILE_FIELDS})`;

const PROVIDER_ICON = { youtube: MonitorPlay, twitch: Radio, x: Link2, link: Link2 };

function sortQueue(items) {
  return [...items].sort((a, b) => b.vote_count - a.vote_count || new Date(a.created_at) - new Date(b.created_at));
}

/** Video link queue for react streams, ordered by upvotes. */
export default function ReactPlaylist({ channel }) {
  const { profile, isMod } = useAuth();
  const [items, setItems] = useState([]);
  const [myVotes, setMyVotes] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('queue');

  const load = useCallback(async () => {
    const [{ data, error: err }, { data: votes }] = await Promise.all([
      supabase.from('playlist_items').select(ITEM_SELECT).eq('channel_id', channel.id).order('created_at').limit(300),
      supabase.from('playlist_votes').select('item_id').eq('user_id', profile.id),
    ]);
    if (err) setError(friendlyError(err));
    setItems(data || []);
    setMyVotes(new Set((votes || []).map((v) => v.item_id)));
    setLoading(false);
  }, [channel.id, profile.id]);

  useEffect(() => {
    load();
    const sub = supabase
      .channel(`playlist:${channel.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'playlist_items', filter: `channel_id=eq.${channel.id}` }, async ({ new: row }) => {
        const { data } = await supabase.from('playlist_items').select(ITEM_SELECT).eq('id', row.id).maybeSingle();
        if (data) setItems((prev) => (prev.some((i) => i.id === data.id) ? prev : [...prev, data]));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'playlist_items', filter: `channel_id=eq.${channel.id}` }, ({ new: row }) => {
        setItems((prev) => prev.map((i) => (i.id === row.id ? { ...i, vote_count: row.vote_count, watched: row.watched, title: row.title } : i)));
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'playlist_items' }, ({ old }) => {
        setItems((prev) => prev.filter((i) => i.id !== old.id));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(sub);
    };
  }, [channel.id, load]);

  const queue = useMemo(() => sortQueue(items.filter((i) => !i.watched)), [items]);
  const watched = useMemo(() => items.filter((i) => i.watched).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)), [items]);
  const nowPlaying = queue[0];
  const nowEmbed = nowPlaying ? detectEmbed(nowPlaying.url) : null;

  const add = async (e) => {
    e.preventDefault();
    setError(null);
    const link = extractUrls(url)[0];
    if (!link) {
      setError('Paste a full link starting with https://');
      return;
    }
    if (items.some((i) => i.url === link && !i.watched)) {
      setError('That video is already in the queue. Give it an upvote instead.');
      return;
    }
    setAdding(true);
    const { data, error: err } = await supabase
      .from('playlist_items')
      .insert({ channel_id: channel.id, added_by: profile.id, url: link, title: title.trim() || null, provider: providerFor(link) })
      .select(ITEM_SELECT)
      .single();
    setAdding(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    setItems((prev) => (prev.some((i) => i.id === data.id) ? prev : [...prev, data]));
    setUrl('');
    setTitle('');
  };

  const toggleVote = async (item) => {
    const voted = myVotes.has(item.id);
    setMyVotes((prev) => {
      const next = new Set(prev);
      if (voted) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, vote_count: Math.max(0, i.vote_count + (voted ? -1 : 1)) } : i)));
    const { error: err } = voted
      ? await supabase.from('playlist_votes').delete().eq('item_id', item.id).eq('user_id', profile.id)
      : await supabase.from('playlist_votes').insert({ item_id: item.id, user_id: profile.id });
    if (err && err.code !== '23505') {
      setError(friendlyError(err));
      load();
    }
  };

  const setWatched = async (item, value) => {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, watched: value } : i)));
    const { error: err } = await supabase.from('playlist_items').update({ watched: value }).eq('id', item.id);
    if (err) {
      setError(friendlyError(err));
      load();
    }
  };

  const remove = async (item) => {
    if (!window.confirm('Remove this video from the queue?')) return;
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    const { error: err } = await supabase.from('playlist_items').delete().eq('id', item.id);
    if (err) {
      setError(friendlyError(err));
      load();
    }
  };

  const list = tab === 'queue' ? queue : watched;

  return (
    <div className="pb-8">
      <PageHeader channel={channel}>
        <div role="tablist" className="flex">
          {[
            { id: 'queue', label: `Up next (${queue.length})` },
            { id: 'watched', label: `Watched (${watched.length})` },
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

      {tab === 'queue' && nowPlaying && (
        <section className="border-b border-[#2F3336] px-4 pb-4 pt-3">
          <p className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-wider text-[#F472B6]">
            <Tv className="h-4 w-4" /> Top of the queue
          </p>
          <p className="mt-1 text-[17px] font-bold">{nowPlaying.title || nowPlaying.url.replace(/^https?:\/\/(www\.)?/, '')}</p>
          <EmbedPreview embed={nowEmbed} />
          {(isMod || nowPlaying.added_by === profile.id) && (
            <button
              type="button"
              onClick={() => setWatched(nowPlaying, true)}
              className="mt-3 flex items-center gap-2 rounded-full border border-[#2F3336] px-4 py-2 text-sm font-semibold hover:bg-white/5"
            >
              <CheckCircle2 className="h-4 w-4 text-[#22C55E]" /> Mark as watched
            </button>
          )}
        </section>
      )}

      {tab === 'queue' && (
        <form onSubmit={add} className="space-y-2 border-b border-[#2F3336] p-4">
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              inputMode="url"
              placeholder="Paste a YouTube, Twitch or X link"
              className="min-w-0 flex-1 rounded-xl border border-[#2F3336] bg-black px-4 py-2.5 text-[15px] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0]"
            />
            <button
              type="submit"
              disabled={!url.trim() || adding}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1D9BF0] px-4 font-bold text-white hover:bg-[#1A8CD8] disabled:opacity-40"
            >
              {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add
            </button>
          </div>
          {url.trim() && (
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              placeholder="Title (optional)"
              className="w-full rounded-xl border border-[#2F3336] bg-black px-4 py-2.5 text-[15px] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0]"
            />
          )}
          {error && (
            <p role="alert" className="flex items-center gap-2 text-sm text-[#EF4444]">
              <AlertTriangle className="h-4 w-4" /> {error}
            </p>
          )}
        </form>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[#1D9BF0]" />
        </div>
      ) : list.length === 0 ? (
        <p className="px-8 py-14 text-center text-[15px] text-[#71767B]">
          {tab === 'queue' ? 'The queue is empty. Add the first video above.' : 'Nothing watched yet.'}
        </p>
      ) : (
        <ol>
          {list.map((item, index) => {
            const Icon = PROVIDER_ICON[item.provider] || Link2;
            const yt = parseYouTube(item.url);
            const voted = myVotes.has(item.id);
            const canManage = isMod || item.added_by === profile.id;
            return (
              <li key={item.id} className="flex items-center gap-3 border-b border-[#2F3336] px-4 py-3">
                {tab === 'queue' && (
                  <button
                    type="button"
                    onClick={() => toggleVote(item)}
                    aria-pressed={voted}
                    aria-label={voted ? 'Remove upvote' : 'Upvote'}
                    className={`flex w-11 shrink-0 flex-col items-center rounded-xl border py-1 transition active:scale-95 ${
                      voted ? 'border-[#F472B6] bg-[#F472B6]/15 text-[#F472B6]' : 'border-[#2F3336] text-[#71767B] hover:text-[#E7E9EA]'
                    }`}
                  >
                    <ChevronUp className="h-5 w-5" strokeWidth={2.5} />
                    <span className="text-sm font-bold tabular-nums">{item.vote_count}</span>
                  </button>
                )}
                <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[#1E1E1E]">
                  {yt ? (
                    <img src={youTubeThumbnail(yt.id)} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center">
                      <Icon className="h-6 w-6 text-[#71767B]" />
                    </span>
                  )}
                  {tab === 'queue' && (
                    <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 text-[11px] font-bold">#{index + 1}</span>
                  )}
                </a>
                <div className="min-w-0 flex-1">
                  <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="line-clamp-2 text-[15px] font-semibold leading-5 hover:underline">
                    {item.title || item.url.replace(/^https?:\/\/(www\.)?/, '')}
                  </a>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-[#71767B]">
                    <Avatar src={item.adder?.avatar_url} name={displayName(item.adder)} size={16} />
                    {displayName(item.adder)} · {relativeTime(item.created_at)}
                  </p>
                </div>
                {canManage && (
                  <div className="flex shrink-0 flex-col gap-1">
                    {tab === 'watched' ? (
                      <button type="button" onClick={() => setWatched(item, false)} aria-label="Back to queue" className="rounded-full p-1.5 text-[#71767B] hover:bg-white/10 hover:text-[#E7E9EA]">
                        <Undo2 className="h-4 w-4" />
                      </button>
                    ) : (
                      <button type="button" onClick={() => setWatched(item, true)} aria-label="Mark watched" className="rounded-full p-1.5 text-[#71767B] hover:bg-[#22C55E]/10 hover:text-[#22C55E]">
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                    )}
                    <button type="button" onClick={() => remove(item)} aria-label="Remove" className="rounded-full p-1.5 text-[#71767B] hover:bg-[#EF4444]/10 hover:text-[#EF4444]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
