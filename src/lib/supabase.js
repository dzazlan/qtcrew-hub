import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  url && anonKey && !url.includes('YOUR-PROJECT-REF') && !anonKey.includes('YOUR-SUPABASE'),
);

// PKCE puts the OAuth / magic-link result in "?code=..." instead of the URL hash,
// so it never collides with HashRouter's "#/route" paths.
export const supabase = createClient(
  isSupabaseConfigured ? url : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? anonKey : 'placeholder-anon-key',
  {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'qtcrew-hub-auth',
    },
    realtime: { params: { eventsPerSecond: 20 } },
  },
);

export const MEDIA_BUCKET = 'media';

/** Where auth providers should send the user back to (the app root, no hash). */
export function authRedirectUrl() {
  const { origin, pathname } = window.location;
  return `${origin}${pathname}`;
}

/** Remove "?code=" / "?error=" left in the address bar after an auth redirect. */
export function cleanAuthParamsFromUrl() {
  const current = new URL(window.location.href);
  const keys = ['code', 'error', 'error_code', 'error_description', 'state'];
  if (!keys.some((k) => current.searchParams.has(k))) return;
  keys.forEach((k) => current.searchParams.delete(k));
  const search = current.searchParams.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${current.pathname}${search ? `?${search}` : ''}${current.hash || '#/'}`,
  );
}

/** Read an auth error that a provider put in the query string, if any. */
export function readAuthErrorFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const description = params.get('error_description') || params.get('error');
  return description ? description.replace(/\+/g, ' ') : null;
}

/**
 * Upload a Blob/File to the public media bucket under the user's own folder
 * (required by the storage RLS policy) and return its public URL.
 */
export async function uploadMedia(blob, userId, { folder = 'uploads', extension } = {}) {
  if (!userId) throw new Error('You need to be signed in to upload.');
  const ext = extension || mimeToExtension(blob.type);
  const random = crypto.getRandomValues(new Uint32Array(2)).join('');
  const path = `${userId}/${folder}/${Date.now()}-${random}.${ext}`;
  const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, blob, {
    cacheControl: '31536000',
    contentType: blob.type || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

function mimeToExtension(mime) {
  switch (mime) {
    case 'image/webp': return 'webp';
    case 'image/png': return 'png';
    case 'image/gif': return 'gif';
    case 'image/jpeg':
    default: return 'jpg';
  }
}

/** Turn a Supabase/PostgREST error into a sentence a person can read. */
export function friendlyError(error) {
  if (!error) return '';
  const message = error.message || String(error);
  if (/Failed to fetch|NetworkError/i.test(message)) return 'Network problem. Check your connection and try again.';
  if (/row-level security/i.test(message)) return "You don't have permission to do that here.";
  if (/JWT expired/i.test(message)) return 'Your session expired. Please sign in again.';
  return message;
}
