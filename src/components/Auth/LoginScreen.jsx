import { useState } from 'react';
import { Mail, Loader2, ArrowRight, CheckCircle2, AlertTriangle, Settings } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured } from '../../lib/supabase';

function DiscordIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.211.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.1 14.1 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.099.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

function SetupNotice() {
  return (
    <div className="rounded-2xl border border-[#2F3336] bg-[#161618] p-5 text-left">
      <div className="flex items-center gap-2 text-[#E7E9EA] font-semibold">
        <Settings className="h-5 w-5 text-[#1D9BF0]" />
        Connect Supabase to get started
      </div>
      <ol className="mt-3 space-y-2 text-sm text-[#71767B] list-decimal list-inside">
        <li>Create a project at supabase.com and run <code className="text-[#E7E9EA]">supabase/schema.sql</code> in the SQL editor.</li>
        <li>Copy <code className="text-[#E7E9EA]">.env.example</code> to <code className="text-[#E7E9EA]">.env.local</code>.</li>
        <li>Paste your project URL and anon key, then restart <code className="text-[#E7E9EA]">npm run dev</code>.</li>
      </ol>
    </div>
  );
}

export default function LoginScreen() {
  const { signInWithDiscord, signInWithMagicLink, authError, clearAuthError } = useAuth();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  const [localError, setLocalError] = useState(null);

  const error = localError || authError;

  const handleDiscord = async () => {
    setLocalError(null);
    setRedirecting(true);
    try {
      await signInWithDiscord();
    } catch {
      setRedirecting(false);
    }
  };

  const handleMagicLink = async (event) => {
    event.preventDefault();
    setLocalError(null);
    clearAuthError();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalError('Enter a valid email address.');
      return;
    }
    setSending(true);
    try {
      await signInWithMagicLink(email);
      setSentTo(email.trim());
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-dvh bg-black flex flex-col items-center justify-center px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="w-full max-w-sm text-center animate-fade-in">
        <img src="./icon.svg" alt="" className="mx-auto h-20 w-20 rounded-[22px]" />
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-[#E7E9EA]">QTCrew Hub</h1>
        <p className="mt-2 text-[15px] text-[#71767B]">Channels, the community feed and group chat. Invite only.</p>

        <div className="mt-10 space-y-4">
          {!isSupabaseConfigured ? (
            <SetupNotice />
          ) : sentTo ? (
            <div className="rounded-2xl border border-[#2F3336] bg-[#161618] p-6">
              <CheckCircle2 className="mx-auto h-10 w-10 text-[#22C55E]" />
              <p className="mt-3 font-semibold text-[#E7E9EA]">Check your inbox</p>
              <p className="mt-1 text-sm text-[#71767B]">
                We sent a sign-in link to <span className="text-[#E7E9EA]">{sentTo}</span>. Open it on this device.
              </p>
              <button
                type="button"
                onClick={() => setSentTo(null)}
                className="mt-4 text-sm font-semibold text-[#1D9BF0] hover:underline"
              >
                Use a different email
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={handleDiscord}
                disabled={redirecting}
                className="flex w-full items-center justify-center gap-3 rounded-full bg-[#5865F2] px-5 py-3 font-semibold text-white transition hover:bg-[#4752C4] active:scale-[0.98] disabled:opacity-60"
              >
                {redirecting ? <Loader2 className="h-5 w-5 animate-spin" /> : <DiscordIcon className="h-5 w-5" />}
                Continue with Discord
              </button>

              <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-[#71767B]">
                <span className="h-px flex-1 bg-[#2F3336]" />
                or
                <span className="h-px flex-1 bg-[#2F3336]" />
              </div>

              <form onSubmit={handleMagicLink} className="space-y-3">
                <label className="relative block">
                  <span className="sr-only">Email address</span>
                  <Mail className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#71767B]" />
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-full border border-[#2F3336] bg-black py-3 pl-12 pr-4 text-[16px] text-[#E7E9EA] placeholder:text-[#71767B] outline-none transition focus:border-[#1D9BF0] focus:ring-1 focus:ring-[#1D9BF0]"
                  />
                </label>
                <button
                  type="submit"
                  disabled={sending}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#E7E9EA] px-5 py-3 font-semibold text-black transition hover:bg-white active:scale-[0.98] disabled:opacity-60"
                >
                  {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowRight className="h-5 w-5" />}
                  Email me a magic link
                </button>
              </form>
            </>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-left text-sm text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <p className="mt-10 text-xs text-[#71767B]">
          New here? You will need an invite code from a crew member after signing in.
        </p>
      </div>
    </div>
  );
}
