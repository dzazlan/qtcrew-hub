# QTCrew Hub

A mobile-first, installable PWA for the crew: Discord-style channels, an X-style community feed, and realtime group chat. Built with React 18, Vite, Tailwind CSS, Lucide, `react-tweet` and Supabase.

## Features

- **Auth:** Discord OAuth and email magic links (PKCE flow, so redirects never clash with `HashRouter`).
- **Invite gate:** new accounts must redeem an invite code and pick a unique `@username` before they see anything. Enforced in the database by RLS, not just the UI.
- **Roles:** `member`, `mod`, `admin`. Mods post in announcement/schedule channels and can delete anything.
- **Presence:** who is online (Supabase Presence) and live typing indicators (Broadcast).
- **Layout:** OLED-black theme. Mobile gets a 5-icon bottom bar and a swipeable channels drawer. Desktop gets a 260px channels sidebar with a status footer, a centered column, and (from 1024px) a 300px rail with `#announcements`, `#schedule` and online members.
- **PWA:** manifest, Apple standalone meta tags, safe-area padding, translucent sticky headers.
- **Community feed:** banner, Trending / Latest toggle (trending = engagement decayed by age), infinite scroll, live "new posts" pill, pinned posts, like, share, mod delete and pin.
- **Posts:** text with clickable links, @mentions and #channels; 1 to 4 image grid (compressed in the browser before upload); embedded X posts via `react-tweet`; click-to-play YouTube (incl. Shorts) and Twitch embeds; link cards.
- **Composer:** full-screen on mobile, modal on desktop, up to 4 images (pick or paste), live link preview, character ring.
- **Threads:** replies open in a bottom sheet with realtime updates.
- **Lightbox:** fullscreen viewer with swipe, pinch and double-tap zoom, and swipe down to close.
- **Special channels:** `#baking` is a bake-along checklist (recipes, batch scaling, custom items) saved on the device; `#react-queue` is a video queue sorted by upvotes, with "top of the queue" player and watched history.
- **Group chat:** realtime messages, date/time dividers ("Yesterday 11:42 PM"), message grouping, quoted replies with jump-to, emoji reaction pills, long-press (touch) or hover (desktop) actions, image messages, typing indicator, load older on scroll, scroll-to-bottom button with unseen count, optimistic sending, per-channel drafts.
- **Search:** posts, chat and people in one search (full-text + fuzzy), with tabs and highlighting; channel directory when empty.
- **Notifications:** likes, replies, @mentions, announcements and chat reactions, live badge, auto mark-as-read.

## Setup

### 1. Supabase project

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste all of [`supabase/schema.sql`](supabase/schema.sql) and run it. This creates the tables, RLS policies, triggers, RPCs, the public `media` storage bucket, realtime publication and seed channels, plus a starter invite code `QTCREW-2026` (25 uses).
3. **Authentication → URL Configuration:** set **Site URL** to where the app lives (e.g. `http://localhost:5173` while developing, later `https://<user>.github.io/<repo>/`) and add both to **Redirect URLs**.
4. **Discord sign-in (optional):** create an app at the [Discord Developer Portal](https://discord.com/developers/applications), add the redirect `https://<project-ref>.supabase.co/auth/v1/callback` under OAuth2, then enable **Authentication → Providers → Discord** with the client ID and secret.
5. Magic links work out of the box. For real traffic, configure custom SMTP under **Authentication → Emails**, since the built-in sender is rate limited.

### 2. Run locally

```bash
cp .env.example .env.local   # then paste your project URL and anon key
npm install
npm run dev
```

Open http://localhost:5173, sign in, and redeem `QTCREW-2026`.

### 3. Make yourself admin

After your first sign-in, run this in the SQL editor (replace the email):

```sql
update public.profiles set role = 'admin', invite_redeemed = true
where id = (select id from auth.users where email = 'you@example.com');
```

### 4. Deploy to GitHub Pages

1. Push this folder to a GitHub repository (default branch `main`).
2. Put your project URL and **anon** key in `.env.production` (committed; both are public by design). Alternatively add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Settings → Secrets and variables → Actions**; secrets take priority.
3. **Settings → Pages → Build and deployment:** set **Source** to **GitHub Actions**.
4. Push to `main` (or run the workflow manually). The site appears at `https://<user>.github.io/<repo>/`.
5. Add that URL to Supabase **Site URL** / **Redirect URLs** so Discord and magic-link sign-in return to it.

On iPhone, open the site in Safari and use **Share → Add to Home Screen** to install it as an app.

### Managing invite codes

Mods and admins can manage codes in the `invite_codes` table:

```sql
insert into public.invite_codes (code, max_uses, expires_at, note)
values ('CREW-SPRING', 10, now() + interval '14 days', 'Spring batch');

update public.invite_codes set active = false where code = 'QTCREW-2026';
```

## Project structure

```text
supabase/schema.sql            Database: tables, RLS, triggers, RPCs, storage, realtime, seed data
src/lib/supabase.js            Client (PKCE), upload helper, auth URL helpers, error messages
src/lib/mediaUtils.js          Image compression, X / YouTube / Twitch URL parsers, embed detection
src/lib/timeUtils.js           "4d"/"2h" relative times, chat dividers ("Yesterday 11:42 PM")
src/context/AuthContext.jsx    Session, profile, Discord + magic link, invite redemption
src/context/PresenceContext.jsx Online users and typing indicators
src/components/Auth/           Login screen and invite gate
src/lib/queries.js             Shared select strings, profile cache, like helpers
src/components/Layout/         App shell, bottom nav, channels drawer/sidebar, right rail, page header, avatar
src/components/Feed/           Community feed, post card, composer, reply drawer, lightbox
src/components/Feed/SpecialChannels/  Baking checklist, react playlist
src/components/Chat/           Group chat, message bubble, chat composer
src/components/Search/         Search view
src/components/Notifications/  Notifications view
.github/workflows/deploy.yml   Build and publish to GitHub Pages
```

Channel routes: `#/` is `#community`, `#/chat` is `#general`, `#/c/<slug>` is any channel (the view follows the channel's `kind`), plus `#/search?q=` and `#/notifications`.

## Database overview

| Table | Purpose |
| --- | --- |
| `profiles` | One row per user (created by trigger). Username, avatar, status, role, invite state. |
| `invite_codes` | Codes with use limits and expiry. Redeemed atomically by `redeem_invite()`. |
| `channels` | Categories and kinds: `feed`, `chat`, `announcements`, `schedule`, `checklist`, `playlist`. |
| `posts`, `post_likes` | Feed posts (up to 4 images, optional link), threaded replies, like counts. |
| `messages`, `message_reactions` | Group chat with quoted replies and emoji reactions. |
| `playlist_items`, `playlist_votes` | React-queue video links sorted by upvotes. |
| `notifications` | Likes, replies, @mentions, announcements and chat reactions, filled by triggers. |

RPCs: `redeem_invite`, `username_available`, `trending_posts`, `search_all`, `mark_notifications_read`.

## Notes

- Only the **anon** key belongs in the frontend. Never put the service-role key in `.env.local` or the repo.
- The app uses `HashRouter` and a relative Vite `base`, so it works from any GitHub Pages sub-path and refreshes never 404.
