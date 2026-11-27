import { useEffect, useState } from 'react';
import { KeyRound, AtSign, Loader2, Check, X, LogOut, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import Avatar from '../Layout/Avatar';

const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

export default function InviteGate() {
  const { profile, user, needsUsername, redeemInvite, checkUsername, updateProfile, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [username, setUsername] = useState(profile?.username || '');
  const [availability, setAvailability] = useState('idle'); // idle | checking | available | taken | invalid
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const usernameOnly = needsUsername; // already a member, just missing a handle

  // Debounced username availability check
  useEffect(() => {
    const value = username.trim().toLowerCase();
    if (!value) {
      setAvailability('idle');
      return undefined;
    }
    if (!USERNAME_PATTERN.test(value)) {
      setAvailability('invalid');
      return undefined;
    }
    if (value === profile?.username) {
      setAvailability('available');
      return undefined;
    }
    setAvailability('checking');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const ok = await checkUsername(value);
        if (!cancelled) setAvailability(ok ? 'available' : 'taken');
      } catch {
        if (!cancelled) setAvailability('idle');
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, profile?.username, checkUsername]);

  const canSubmit =
    !submitting &&
    availability === 'available' &&
    (usernameOnly || code.trim().length >= 4);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      if (usernameOnly) await updateProfile({ username: username.trim().toLowerCase() });
      else await redeemInvite(code, username);
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  };

  const hint = {
    idle: '3 to 20 characters: lowercase letters, numbers and underscores.',
    checking: 'Checking…',
    available: `@${username.trim().toLowerCase()} is available.`,
    taken: 'That username is taken.',
    invalid: 'Use 3 to 20 lowercase letters, numbers or underscores.',
  }[availability];

  return (
    <div className="min-h-dvh bg-black flex flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <form onSubmit={handleSubmit} className="w-full max-w-sm animate-fade-in">
        <div className="flex flex-col items-center text-center">
          <Avatar src={profile?.avatar_url} name={profile?.display_name || user?.email} size={72} />
          <h1 className="mt-4 text-2xl font-extrabold text-[#E7E9EA]">
            {usernameOnly ? 'Pick your handle' : `Welcome${profile?.display_name ? `, ${profile.display_name}` : ''}`}
          </h1>
          <p className="mt-1 text-[15px] text-[#71767B]">
            {usernameOnly
              ? 'Choose the @username people will mention you with.'
              : 'QTCrew Hub is invite only. Enter the code a crew member gave you.'}
          </p>
        </div>

        <div className="mt-8 space-y-4">
          {!usernameOnly && (
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-[#E7E9EA]">Invite code</span>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#71767B]" />
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))}
                  placeholder="QTCREW-XXXX"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={32}
                  className="w-full rounded-xl border border-[#2F3336] bg-black py-3 pl-12 pr-4 font-mono text-[16px] tracking-wider text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0] focus:ring-1 focus:ring-[#1D9BF0]"
                />
              </div>
            </label>
          )}

          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-[#E7E9EA]">Username</span>
            <div className="relative">
              <AtSign className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#71767B]" />
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                placeholder="yourname"
                autoCapitalize="none"
                autoComplete="username"
                spellCheck={false}
                maxLength={20}
                className="w-full rounded-xl border border-[#2F3336] bg-black py-3 pl-12 pr-11 text-[16px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:border-[#1D9BF0] focus:ring-1 focus:ring-[#1D9BF0]"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2">
                {availability === 'checking' && <Loader2 className="h-5 w-5 animate-spin text-[#71767B]" />}
                {availability === 'available' && <Check className="h-5 w-5 text-[#22C55E]" />}
                {(availability === 'taken' || availability === 'invalid') && <X className="h-5 w-5 text-[#EF4444]" />}
              </span>
            </div>
            <span
              className={`mt-1.5 block text-xs ${
                availability === 'available' ? 'text-[#22C55E]' : availability === 'taken' || availability === 'invalid' ? 'text-[#EF4444]' : 'text-[#71767B]'
              }`}
            >
              {hint}
            </span>
          </label>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-sm text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#1D9BF0] px-5 py-3 font-semibold text-white transition hover:bg-[#1A8CD8] active:scale-[0.98] disabled:opacity-40"
          >
            {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
            {usernameOnly ? 'Save handle' : 'Join the crew'}
          </button>
        </div>

        <button
          type="button"
          onClick={signOut}
          className="mx-auto mt-8 flex items-center gap-2 text-sm text-[#71767B] hover:text-[#E7E9EA]"
        >
          <LogOut className="h-4 w-4" />
          Sign out{user?.email ? ` (${user.email})` : ''}
        </button>
      </form>
    </div>
  );
}
