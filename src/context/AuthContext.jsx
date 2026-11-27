import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  supabase,
  isSupabaseConfigured,
  authRedirectUrl,
  cleanAuthParamsFromUrl,
  readAuthErrorFromUrl,
  friendlyError,
} from '../lib/supabase';

const AuthContext = createContext(null);

const PROFILE_COLUMNS =
  'id, username, display_name, avatar_url, bio, status_text, role, invite_redeemed, created_at';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [initializing, setInitializing] = useState(isSupabaseConfigured);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState(() => readAuthErrorFromUrl());
  const lastUserId = useRef(null);

  const user = session?.user ?? null;

  // Session bootstrap + subscription
  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let active = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(friendlyError(error));
      setSession(data.session ?? null);
      setInitializing(false);
      cleanAuthParamsFromUrl();
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Never await Supabase calls inside this callback (it can deadlock the auth lock);
      // profile loading happens in the effect below, keyed on the user id.
      setSession(nextSession ?? null);
      if (event === 'SIGNED_IN') cleanAuthParamsFromUrl();
      if (event === 'SIGNED_OUT') setProfile(null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const fetchProfile = useCallback(async (userId) => {
    // The profile row is created by a trigger on signup; retry briefly in case
    // the first read races the trigger on a brand-new account.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const { data, error } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', userId)
        .maybeSingle();
      if (error) throw error;
      if (data) return data;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    throw new Error('Your profile could not be created. Please try signing in again.');
  }, []);

  // Load the profile whenever the signed-in user changes
  useEffect(() => {
    const userId = user?.id ?? null;
    if (userId === lastUserId.current) return;
    lastUserId.current = userId;
    if (!userId) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    fetchProfile(userId)
      .then((data) => {
        if (!cancelled) setProfile(data);
      })
      .catch((error) => {
        if (!cancelled) setAuthError(friendlyError(error));
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, fetchProfile]);

  const refreshProfile = useCallback(async () => {
    if (!user?.id) return null;
    const data = await fetchProfile(user.id);
    setProfile(data);
    setAuthError(null);
    return data;
  }, [user?.id, fetchProfile]);

  const signInWithDiscord = useCallback(async () => {
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'discord',
      options: { redirectTo: authRedirectUrl(), scopes: 'identify email' },
    });
    if (error) {
      setAuthError(friendlyError(error));
      throw error;
    }
  }, []);

  const signInWithMagicLink = useCallback(async (email) => {
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: authRedirectUrl(), shouldCreateUser: true },
    });
    if (error) {
      const message = /rate limit/i.test(error.message)
        ? 'Too many emails sent. Wait a minute and try again.'
        : friendlyError(error);
      setAuthError(message);
      throw new Error(message);
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setSession(null);
    window.location.hash = '#/';
  }, []);

  const redeemInvite = useCallback(async (code, username) => {
    const { data, error } = await supabase.rpc('redeem_invite', {
      p_code: code.trim().toUpperCase(),
      p_username: username ? username.trim().toLowerCase() : null,
    });
    if (error) throw new Error(friendlyError(error));
    const next = Array.isArray(data) ? data[0] : data;
    setProfile((prev) => ({ ...prev, ...next }));
    return next;
  }, []);

  const checkUsername = useCallback(async (username) => {
    const { data, error } = await supabase.rpc('username_available', { p_username: username });
    if (error) throw new Error(friendlyError(error));
    return Boolean(data);
  }, []);

  const updateProfile = useCallback(
    async (fields) => {
      if (!user?.id) throw new Error('Not signed in.');
      const allowed = ['username', 'display_name', 'avatar_url', 'bio', 'status_text'];
      const patch = Object.fromEntries(Object.entries(fields).filter(([k]) => allowed.includes(k)));
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', user.id)
        .select(PROFILE_COLUMNS)
        .single();
      if (error) {
        if (error.code === '23505') throw new Error('That username is taken.');
        throw new Error(friendlyError(error));
      }
      setProfile(data);
      return data;
    },
    [user?.id],
  );

  const value = useMemo(
    () => ({
      session,
      user,
      profile,
      loading: initializing || (Boolean(user) && profileLoading && !profile),
      authError,
      clearAuthError: () => setAuthError(null),
      isMember: Boolean(profile?.invite_redeemed),
      needsUsername: Boolean(profile?.invite_redeemed && !profile?.username),
      isMod: profile?.role === 'mod' || profile?.role === 'admin',
      isAdmin: profile?.role === 'admin',
      signInWithDiscord,
      signInWithMagicLink,
      signOut,
      redeemInvite,
      checkUsername,
      updateProfile,
      refreshProfile,
    }),
    [
      session, user, profile, initializing, profileLoading, authError,
      signInWithDiscord, signInWithMagicLink, signOut, redeemInvite, checkUsername, updateProfile, refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
