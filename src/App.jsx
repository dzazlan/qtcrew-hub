import { Navigate, Route, Routes, useOutletContext, useParams } from 'react-router-dom';
import { useState } from 'react';
import { Loader2, AlertTriangle, RefreshCw, LogOut } from 'lucide-react';
import { useAuth } from './context/AuthContext';
import { PresenceProvider } from './context/PresenceContext';
import LoginScreen from './components/Auth/LoginScreen';
import InviteGate from './components/Auth/InviteGate';
import AppShell from './components/Layout/AppShell';
import PageHeader from './components/Layout/PageHeader';
import CommunityFeed from './components/Feed/CommunityFeed';
import BakingChecklist from './components/Feed/SpecialChannels/BakingChecklist';
import ReactPlaylist from './components/Feed/SpecialChannels/ReactPlaylist';
import GroupChat from './components/Chat/GroupChat';
import SearchView from './components/Search/SearchView';
import NotificationsView from './components/Notifications/NotificationsView';

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-black">
      <div className="flex flex-col items-center gap-4 animate-fade-in">
        <img src="./icon.svg" alt="" className="h-16 w-16 rounded-2xl" />
        <Loader2 className="h-5 w-5 animate-spin text-[#71767B]" aria-label="Loading" />
      </div>
    </div>
  );
}

function ProfileError() {
  const { authError, refreshProfile, signOut } = useAuth();
  const [retrying, setRetrying] = useState(false);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-black px-6">
      <div className="w-full max-w-sm text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-[#EF4444]" />
        <p className="mt-4 text-xl font-extrabold">We couldn't load your profile</p>
        <p className="mt-2 text-[15px] text-[#71767B]">{authError}</p>
        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await refreshProfile();
              } catch {
                /* message stays on screen */
              } finally {
                setRetrying(false);
              }
            }}
            className="flex items-center gap-2 rounded-full bg-[#1D9BF0] px-5 py-2.5 font-bold text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} /> Retry
          </button>
          <button type="button" onClick={signOut} className="flex items-center gap-2 rounded-full border border-[#2F3336] px-5 py-2.5 font-bold">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

/** Resolve a channel by slug and render the view that matches its kind. */
function ChannelRoute({ fallbackSlug }) {
  const { slug: routeSlug } = useParams();
  const { channelsBySlug, channels, channelsLoading, channelsError } = useOutletContext();
  const slug = routeSlug || fallbackSlug;
  let channel = channelsBySlug[slug];

  // Fallbacks if the seed channels were renamed: first feed / first chat channel
  if (!channel && !routeSlug && fallbackSlug === 'community') channel = channels.find((c) => c.kind === 'feed');
  if (!channel && !routeSlug && fallbackSlug === 'general') channel = channels.find((c) => c.kind === 'chat');

  if (channelsLoading) {
    return (
      <>
        <PageHeader title="Loading…" />
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-[#1D9BF0]" />
        </div>
      </>
    );
  }
  if (channelsError) {
    return (
      <>
        <PageHeader title="QTCrew Hub" />
        <p className="px-6 py-12 text-center text-[#71767B]">{channelsError}</p>
      </>
    );
  }
  if (!channel) {
    if (routeSlug) return <Navigate to="/" replace />;
    return (
      <>
        <PageHeader title="QTCrew Hub" />
        <p className="px-6 py-12 text-center text-[#71767B]">No channels yet. Run supabase/schema.sql to create the starter channels.</p>
      </>
    );
  }

  switch (channel.kind) {
    case 'chat':
      return <GroupChat key={channel.id} channel={channel} />;
    case 'checklist':
      return <BakingChecklist key={channel.id} channel={channel} />;
    case 'playlist':
      return <ReactPlaylist key={channel.id} channel={channel} />;
    case 'announcements':
    case 'schedule':
    case 'feed':
    default:
      return <CommunityFeed key={channel.id} channel={channel} />;
  }
}

function AuthenticatedApp() {
  return (
    <PresenceProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<ChannelRoute fallbackSlug="community" />} />
          <Route path="chat" element={<ChannelRoute fallbackSlug="general" />} />
          <Route path="c/:slug" element={<ChannelRoute />} />
          <Route path="search" element={<SearchView />} />
          <Route path="notifications" element={<NotificationsView />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </PresenceProvider>
  );
}

export default function App() {
  const { session, profile, loading, isMember, needsUsername, authError } = useAuth();

  if (loading) return <Splash />;
  if (!session) return <LoginScreen />;
  if (!profile) return authError ? <ProfileError /> : <Splash />;
  if (!isMember || needsUsername) return <InviteGate />;
  return <AuthenticatedApp />;
}
