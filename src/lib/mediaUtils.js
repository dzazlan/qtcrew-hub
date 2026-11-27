export const MAX_POST_IMAGES = 4;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const URL_REGEX = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;

/** All http(s) URLs found in a block of text, in order, de-duplicated. */
export function extractUrls(text = '') {
  return [...new Set(text.match(URL_REGEX) || [])];
}

function safeUrl(value) {
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

/** Tweet id from x.com / twitter.com / mobile / fxtwitter / vxtwitter status links. */
export function parseTweetId(value) {
  const url = safeUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^(www\.|mobile\.)/, '');
  if (!['x.com', 'twitter.com', 'fxtwitter.com', 'vxtwitter.com', 'fixupx.com'].includes(host)) return null;
  const match = url.pathname.match(/\/status(?:es)?\/(\d{5,25})/);
  return match ? match[1] : null;
}

/** YouTube video id + optional start seconds from watch, youtu.be, shorts, live and embed URLs. */
export function parseYouTube(value) {
  const url = safeUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.slice(1).split('/')[0];
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else {
      const match = url.pathname.match(/^\/(?:shorts|live|embed|v)\/([^/?#]+)/);
      if (match) id = match[1];
    }
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = url.searchParams.get('t') || url.searchParams.get('start');
  return { id, start: parseTimeParam(t), isShort: url.pathname.startsWith('/shorts/') };
}

function parseTimeParam(t) {
  if (!t) return 0;
  if (/^\d+$/.test(t)) return Number(t);
  const match = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
}

/** Twitch: { kind: 'video' | 'clip' | 'channel', id } */
export function parseTwitch(value) {
  const url = safeUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^(www\.|m\.)/, '');
  if (host === 'clips.twitch.tv') {
    const slug = url.pathname.slice(1).split('/')[0];
    return slug ? { kind: 'clip', id: slug } : null;
  }
  if (host !== 'twitch.tv') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] === 'videos' && /^\d+$/.test(parts[1] || '')) return { kind: 'video', id: parts[1] };
  if (parts[1] === 'clip' && parts[2]) return { kind: 'clip', id: parts[2] };
  if (parts.length === 1 && /^[a-zA-Z0-9_]{3,25}$/.test(parts[0])) {
    const reserved = ['directory', 'downloads', 'jobs', 'p', 'settings', 'subscriptions', 'turbo', 'videos', 'search'];
    if (!reserved.includes(parts[0].toLowerCase())) return { kind: 'channel', id: parts[0].toLowerCase() };
  }
  return null;
}

/** Iframe src for a YouTube embed (privacy-enhanced domain). */
export function youTubeEmbedSrc({ id, start = 0 }) {
  const params = new URLSearchParams({ rel: '0', modestbranding: '1', playsinline: '1' });
  if (start) params.set('start', String(start));
  return `https://www.youtube-nocookie.com/embed/${id}?${params}`;
}

export function youTubeThumbnail(id) {
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
}

/** Iframe src for a Twitch embed. Twitch requires the embedding hostname as "parent". */
export function twitchEmbedSrc({ kind, id }) {
  const parent = window.location.hostname || 'localhost';
  if (kind === 'clip') return `https://clips.twitch.tv/embed?clip=${encodeURIComponent(id)}&parent=${parent}&autoplay=false`;
  if (kind === 'video') return `https://player.twitch.tv/?video=${encodeURIComponent(id)}&parent=${parent}&autoplay=false`;
  return `https://player.twitch.tv/?channel=${encodeURIComponent(id)}&parent=${parent}&autoplay=false&muted=true`;
}

/**
 * The first embeddable link in a post: { type: 'tweet' | 'youtube' | 'twitch' | 'link', url, ... }.
 * Pass an explicit link first (e.g. post.link_url) and the text second.
 */
export function detectEmbed(...sources) {
  const urls = sources.flatMap((s) => (s ? extractUrls(s) : []));
  for (const url of urls) {
    const tweetId = parseTweetId(url);
    if (tweetId) return { type: 'tweet', url, id: tweetId };
    const yt = parseYouTube(url);
    if (yt) return { type: 'youtube', url, ...yt };
    const tw = parseTwitch(url);
    if (tw) return { type: 'twitch', url, ...tw };
  }
  return urls.length ? { type: 'link', url: urls[0], hostname: safeUrl(urls[0])?.hostname.replace(/^www\./, '') } : null;
}

/** Provider name for playlist items and previews. */
export function providerFor(url) {
  if (parseYouTube(url)) return 'youtube';
  if (parseTwitch(url)) return 'twitch';
  if (parseTweetId(url)) return 'x';
  return 'link';
}

export function validateImageFile(file) {
  if (!file) return 'No file selected.';
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return 'Only JPEG, PNG, WebP or GIF images are supported.';
  if (file.size > 25 * 1024 * 1024) return 'That image is over 25 MB.';
  return null;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Downscale and re-encode an image in the browser before upload.
 * GIFs pass through untouched (re-encoding would drop animation) if under the size limit.
 * Returns { blob, width, height, previewUrl }.
 */
export async function compressImage(file, { maxDimension = 1600, quality = 0.82, maxBytes = MAX_UPLOAD_BYTES } = {}) {
  const invalid = validateImageFile(file);
  if (invalid) throw new Error(invalid);

  if (file.type === 'image/gif') {
    if (file.size > maxBytes) throw new Error('GIFs must be under 5 MB.');
    const img = await loadImage(file);
    return { blob: file, width: img.naturalWidth, height: img.naturalHeight, previewUrl: URL.createObjectURL(file) };
  }

  const img = await loadImage(file);
  let width = img.naturalWidth;
  let height = img.naturalHeight;
  let dimension = maxDimension;
  let q = quality;

  const supportsWebp = document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
  const type = supportsWebp ? 'image/webp' : 'image/jpeg';

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const scale = Math.min(1, dimension / Math.max(img.naturalWidth, img.naturalHeight));
    width = Math.max(1, Math.round(img.naturalWidth * scale));
    height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    if (type === 'image/jpeg') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await canvasToBlob(canvas, type, q);
    if (blob && blob.size <= maxBytes) {
      return { blob, width, height, previewUrl: URL.createObjectURL(blob) };
    }
    dimension = Math.round(dimension * 0.8);
    q = Math.max(0.5, q - 0.08);
  }
  throw new Error('That image is too large to upload, even after compression.');
}

/** Split text into plain strings, links and @mentions for safe rendering (no innerHTML). */
export function tokenizeRichText(text = '') {
  const tokens = [];
  const pattern = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}])|(@[a-z0-9_]{3,20})|(#[a-z0-9-]{2,32})/gi;
  let last = 0;
  let match;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) tokens.push({ type: 'text', value: text.slice(last, match.index) });
    if (match[1]) tokens.push({ type: 'link', value: match[1] });
    else if (match[2]) tokens.push({ type: 'mention', value: match[2] });
    else tokens.push({ type: 'channel', value: match[3] });
    last = match.index + match[0].length;
  }
  if (last < text.length) tokens.push({ type: 'text', value: text.slice(last) });
  return tokens;
}
