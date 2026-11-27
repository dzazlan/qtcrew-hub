import { useEffect, useRef, useState } from 'react';
import { ImagePlus, SendHorizontal, X, Reply, Loader2 } from 'lucide-react';
import { usePresence } from '../../context/PresenceContext';
import { compressImage, ACCEPTED_IMAGE_TYPES } from '../../lib/mediaUtils';
import { displayName } from '../../lib/queries';

const isTouch = () => typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

/** Chat input: auto-growing textarea, one image attachment, reply preview bar. */
export default function ChatComposer({ channel, replyTo, onCancelReply, onSend, disabled, disabledReason }) {
  const { sendTyping, stopTyping } = usePresence();
  const [text, setText] = useState('');
  const [image, setImage] = useState(null); // { blob, previewUrl, processing }
  const [error, setError] = useState(null);
  const textareaRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  // Keep a draft per channel
  useEffect(() => {
    try {
      setText(sessionStorage.getItem(`qtcrew:draft:${channel.id}`) || '');
    } catch {
      setText('');
    }
  }, [channel.id]);

  useEffect(() => {
    try {
      if (text) sessionStorage.setItem(`qtcrew:draft:${channel.id}`, text);
      else sessionStorage.removeItem(`qtcrew:draft:${channel.id}`);
    } catch {
      /* storage unavailable */
    }
  }, [text, channel.id]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const attach = async (file) => {
    if (!file) return;
    setError(null);
    const previewUrl = URL.createObjectURL(file);
    setImage({ previewUrl, processing: true });
    try {
      const result = await compressImage(file, { maxDimension: 1440 });
      URL.revokeObjectURL(previewUrl);
      setImage({ blob: result.blob, previewUrl: result.previewUrl, processing: false });
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      setImage(null);
      setError(err.message);
    }
  };

  const clearImage = () => {
    if (image?.previewUrl) URL.revokeObjectURL(image.previewUrl);
    setImage(null);
  };

  const canSend = !disabled && !image?.processing && (text.trim().length > 0 || image?.blob);

  const send = () => {
    if (!canSend) return;
    const payload = { content: text.trim(), imageBlob: image?.blob || null, imagePreview: image?.previewUrl || null };
    setText('');
    setImage(null);
    setError(null);
    stopTyping(channel.id);
    onSend(payload);
    textareaRef.current?.focus();
  };

  if (disabled) {
    return (
      <div className="border-t border-[#2F3336] bg-black px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center text-sm text-[#71767B] md:pb-3">
        {disabledReason}
      </div>
    );
  }

  return (
    <div className="border-t border-[#2F3336] bg-black/90 backdrop-blur-md pb-[env(safe-area-inset-bottom)]">
      {replyTo && (
        <div className="flex items-center gap-2 border-b border-[#2F3336] px-4 py-2 animate-fade-in">
          <Reply className="h-4 w-4 shrink-0 text-[#F472B6]" />
          <div className="min-w-0 flex-1 text-[13px]">
            <span className="text-[#71767B]">Replying to </span>
            <span className="font-semibold text-[#E7E9EA]">{displayName(replyTo.author)}</span>
            <p className="truncate text-[#71767B]">{replyTo.content || 'Photo'}</p>
          </div>
          <button type="button" onClick={onCancelReply} aria-label="Cancel reply" className="rounded-full p-1.5 text-[#71767B] hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {image && (
        <div className="px-4 pt-3">
          <div className="relative inline-block overflow-hidden rounded-xl border border-[#2F3336]">
            <img src={image.previewUrl} alt="Attachment preview" className="h-24 w-auto max-w-[200px] object-cover" />
            {image.processing && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/50">
                <Loader2 className="h-5 w-5 animate-spin" />
              </span>
            )}
            <button type="button" onClick={clearImage} aria-label="Remove image" className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {error && <p className="px-4 pt-2 text-sm text-[#EF4444]">{error}</p>}

      <div className="flex items-end gap-2 px-3 py-2">
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(',')}
          hidden
          onChange={(e) => {
            attach(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          aria-label="Attach image"
          className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1D9BF0] hover:bg-[#1D9BF0]/10"
        >
          <ImagePlus className="h-[22px] w-[22px]" />
        </button>
        <textarea
          ref={textareaRef}
          value={text}
          rows={1}
          maxLength={4000}
          enterKeyHint={isTouch() ? 'enter' : 'send'}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value.trim()) sendTyping(channel.id);
          }}
          onPaste={(e) => {
            const file = [...(e.clipboardData?.files || [])].find((f) => ACCEPTED_IMAGE_TYPES.includes(f.type));
            if (file) {
              e.preventDefault();
              attach(file);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !isTouch() && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
            if (e.key === 'Escape' && replyTo) onCancelReply();
          }}
          placeholder={`Message #${channel.name}`}
          className="max-h-40 min-h-[40px] flex-1 resize-none rounded-[20px] border border-transparent bg-[#161618] px-4 py-2.5 text-[15px] leading-5 text-[#E7E9EA] placeholder:text-[#71767B] outline-none focus:border-[#2F3336]"
        />
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          aria-label="Send message"
          className="mb-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1D9BF0] text-white transition active:scale-90 disabled:bg-[#1D9BF0]/30 disabled:text-white/50"
        >
          <SendHorizontal className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
