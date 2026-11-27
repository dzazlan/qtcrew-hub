import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ImagePlus, Loader2, AlertTriangle } from 'lucide-react';
import Avatar from '../Layout/Avatar';
import { EmbedPreview } from './PostCard';
import { useAuth } from '../../context/AuthContext';
import { supabase, uploadMedia, friendlyError } from '../../lib/supabase';
import { compressImage, detectEmbed, MAX_POST_IMAGES, ACCEPTED_IMAGE_TYPES } from '../../lib/mediaUtils';
import { POST_SELECT, displayName } from '../../lib/queries';

const MAX_CHARS = 2000;

/** Modal post composer: up to 4 compressed images and a live link preview. */
export default function PostComposer({ open, onClose, channel, onPosted }) {
  const { profile } = useAuth();
  const [text, setText] = useState('');
  const [images, setImages] = useState([]); // { id, blob, previewUrl, status }
  const [dismissedUrl, setDismissedUrl] = useState(null);
  const [debouncedText, setDebouncedText] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState(null);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => textareaRef.current?.focus(), 50);
    const onKey = (e) => e.key === 'Escape' && !posting && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, posting, onClose]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedText(text), 400);
    return () => clearTimeout(timer);
  }, [text]);

  // Release object URLs when previews go away
  useEffect(() => () => images.forEach((img) => URL.revokeObjectURL(img.previewUrl)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const embed = useMemo(() => {
    const found = detectEmbed(debouncedText);
    return found && found.url !== dismissedUrl ? found : null;
  }, [debouncedText, dismissedUrl]);

  const autoGrow = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 420)}px`;
  };

  const addFiles = async (fileList) => {
    setError(null);
    const files = [...fileList].slice(0, MAX_POST_IMAGES - images.length);
    if (fileList.length > files.length) setError(`You can attach up to ${MAX_POST_IMAGES} images.`);
    for (const file of files) {
      const id = crypto.randomUUID();
      setImages((prev) => [...prev, { id, previewUrl: URL.createObjectURL(file), status: 'processing' }]);
      try {
        const result = await compressImage(file);
        setImages((prev) =>
          prev.map((img) => {
            if (img.id !== id) return img;
            URL.revokeObjectURL(img.previewUrl);
            return { id, blob: result.blob, previewUrl: result.previewUrl, status: 'ready' };
          }),
        );
      } catch (err) {
        setImages((prev) => prev.filter((img) => img.id !== id));
        setError(err.message);
      }
    }
  };

  const removeImage = (id) => {
    setImages((prev) => {
      const target = prev.find((img) => img.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((img) => img.id !== id);
    });
  };

  const reset = () => {
    images.forEach((img) => URL.revokeObjectURL(img.previewUrl));
    setText('');
    setImages([]);
    setDismissedUrl(null);
    setDebouncedText('');
    setError(null);
  };

  const processing = images.some((img) => img.status === 'processing');
  const remaining = MAX_CHARS - text.length;
  const canPost = !posting && !processing && remaining >= 0 && (text.trim().length > 0 || images.length > 0);

  const submit = async () => {
    if (!canPost || !channel) return;
    setPosting(true);
    setError(null);
    try {
      const mediaUrls = await Promise.all(images.map((img) => uploadMedia(img.blob, profile.id, { folder: 'posts' })));
      const liveEmbed = detectEmbed(text);
      const linkUrl = liveEmbed && liveEmbed.url !== dismissedUrl ? liveEmbed.url : null;
      const { data, error: insertError } = await supabase
        .from('posts')
        .insert({ channel_id: channel.id, author_id: profile.id, content: text.trim(), media_urls: mediaUrls, link_url: linkUrl })
        .select(POST_SELECT)
        .single();
      if (insertError) throw insertError;
      onPosted?.({ ...data, liked_by_me: false });
      reset();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setPosting(false);
    }
  };

  if (!open) return null;

  const ring = Math.max(0, Math.min(1, text.length / MAX_CHARS));

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-start justify-center md:bg-[#5B7083]/40 md:pt-[5vh]" role="dialog" aria-modal="true" aria-label="Create post">
      <button type="button" aria-label="Close composer" onClick={() => !posting && onClose()} className="absolute inset-0 hidden cursor-default md:block" />
      <div className="relative flex h-dvh w-full flex-col bg-black animate-slide-up md:h-auto md:max-h-[90vh] md:max-w-[600px] md:rounded-2xl md:animate-fade-in">
        <div className="flex items-center justify-between px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] md:pt-2">
          <button type="button" onClick={onClose} disabled={posting} aria-label="Close" className="rounded-full p-2 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
          <span className="text-sm text-[#71767B]">
            Posting in <span className="font-semibold text-[#F472B6]">#{channel?.name}</span>
          </span>
          <button
            type="button"
            onClick={submit}
            disabled={!canPost}
            className="flex items-center gap-2 rounded-full bg-[#1D9BF0] px-4 py-1.5 text-[15px] font-bold text-white transition hover:bg-[#1A8CD8] disabled:opacity-50 md:hidden"
          >
            {posting && <Loader2 className="h-4 w-4 animate-spin" />} Post
          </button>
        </div>

        <div className="flex min-h-0 flex-1 gap-3 overflow-y-auto px-4 pb-3">
          <Avatar src={profile?.avatar_url} name={displayName(profile)} size={40} />
          <div className="min-w-0 flex-1 pt-1.5">
            <textarea
              ref={textareaRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                autoGrow();
              }}
              onPaste={(e) => {
                const files = [...(e.clipboardData?.files || [])].filter((f) => ACCEPTED_IMAGE_TYPES.includes(f.type));
                if (files.length) {
                  e.preventDefault();
                  addFiles(files);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
              rows={3}
              placeholder="What's happening?"
              className="w-full resize-none bg-transparent text-[20px] leading-7 text-[#E7E9EA] placeholder:text-[#71767B] outline-none"
            />

            {images.length > 0 && (
              <div className={`mt-2 grid gap-2 ${images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
                {images.map((img) => (
                  <div key={img.id} className="relative overflow-hidden rounded-2xl border border-[#2F3336] bg-[#161618]">
                    <img src={img.previewUrl} alt="" className={`w-full object-cover ${images.length === 1 ? 'max-h-[380px]' : 'aspect-square'}`} />
                    {img.status === 'processing' && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                        <Loader2 className="h-6 w-6 animate-spin text-white" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeImage(img.id)}
                      aria-label="Remove image"
                      className="absolute right-2 top-2 rounded-full bg-black/75 p-1.5 text-white backdrop-blur hover:bg-black"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {embed && images.length === 0 && (
              <div className="relative">
                <EmbedPreview embed={embed} />
                <button
                  type="button"
                  onClick={() => setDismissedUrl(embed.url)}
                  aria-label="Remove link preview"
                  className="absolute right-2 top-5 z-10 rounded-full bg-black/75 p-1.5 text-white hover:bg-black"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {error && (
              <div role="alert" className="mt-3 flex items-start gap-2 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-sm text-[#FCA5A5]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {error}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-[#2F3336] px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] md:pb-2">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(',')}
            multiple
            hidden
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={images.length >= MAX_POST_IMAGES || posting}
            aria-label="Add images"
            className="rounded-full p-2 text-[#1D9BF0] transition hover:bg-[#1D9BF0]/10 disabled:opacity-40"
          >
            <ImagePlus className="h-5 w-5" />
          </button>
          <span className="text-xs text-[#71767B]">{images.length}/{MAX_POST_IMAGES}</span>
          <div className="ml-auto flex items-center gap-3">
            {text.length > 0 && (
              <span className="flex items-center gap-2">
                {remaining <= 100 && (
                  <span className={`text-xs tabular-nums ${remaining < 0 ? 'text-[#EF4444]' : 'text-[#71767B]'}`}>{remaining}</span>
                )}
                <svg viewBox="0 0 24 24" className="h-6 w-6 -rotate-90" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" fill="none" stroke="#2F3336" strokeWidth="2.5" />
                  <circle
                    cx="12"
                    cy="12"
                    r="10"
                    fill="none"
                    stroke={remaining < 0 ? '#EF4444' : remaining <= 100 ? '#F59E0B' : '#1D9BF0'}
                    strokeWidth="2.5"
                    strokeDasharray={`${ring * 62.83} 62.83`}
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={!canPost}
              className="hidden items-center gap-2 rounded-full bg-[#1D9BF0] px-5 py-2 text-[15px] font-bold text-white transition hover:bg-[#1A8CD8] disabled:opacity-50 md:flex"
            >
              {posting && <Loader2 className="h-4 w-4 animate-spin" />} Post
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
