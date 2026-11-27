import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ChevronLeft, ChevronRight, Download } from 'lucide-react';

const MAX_SCALE = 4;

/** Fullscreen image viewer: swipe/arrow navigation, pinch and double-tap zoom, drag to pan. */
export default function ImageLightbox({ images = [], index = 0, onClose }) {
  const [current, setCurrent] = useState(index);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [chrome, setChrome] = useState(true);
  const [swipeX, setSwipeX] = useState(0);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const lastTap = useRef(0);

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  const go = useCallback(
    (delta) => {
      setCurrent((c) => {
        const next = c + delta;
        if (next < 0 || next >= images.length) return c;
        return next;
      });
      resetZoom();
    },
    [images.length],
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [go, onClose]);

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      gesture.current = { type: 'pinch', startDist: distance(), startScale: scale };
    } else if (pointers.current.size === 1) {
      gesture.current = { type: scale > 1 ? 'pan' : 'swipe', startX: e.clientX, startY: e.clientY, startOffset: offset, moved: false };
    }
  };

  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.type === 'pinch' && pointers.current.size === 2) {
      const next = Math.min(MAX_SCALE, Math.max(1, (g.startScale * distance()) / g.startDist));
      setScale(next);
      if (next === 1) setOffset({ x: 0, y: 0 });
    } else if (g.type === 'pan') {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
      setOffset({ x: g.startOffset.x + dx, y: g.startOffset.y + dy });
    } else if (g.type === 'swipe') {
      const dx = e.clientX - g.startX;
      if (Math.abs(dx) > 4) g.moved = true;
      setSwipeX(dx);
    }
  };

  const onPointerUp = (e) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.type === 'swipe') {
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;
      setSwipeX(0);
      if (dx < -60) go(1);
      else if (dx > 60) go(-1);
      else if (dy > 120) onClose();
      else if (!g.moved) handleTap(e);
    } else if (g.type === 'pan' && !g.moved) {
      handleTap(e);
    }
    if (pointers.current.size === 0) gesture.current = null;
    else if (pointers.current.size === 1) {
      const [p] = [...pointers.current.values()];
      gesture.current = { type: scale > 1 ? 'pan' : 'swipe', startX: p.x, startY: p.y, startOffset: offset, moved: true };
    }
  };

  const handleTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 280) {
      if (scale > 1) resetZoom();
      else setScale(2.5);
      lastTap.current = 0;
    } else {
      lastTap.current = now;
      setTimeout(() => {
        if (lastTap.current === now) setChrome((c) => !c);
      }, 290);
    }
  };

  const onWheel = (e) => {
    const next = Math.min(MAX_SCALE, Math.max(1, scale - e.deltaY * 0.002));
    setScale(next);
    if (next === 1) setOffset({ x: 0, y: 0 });
  };

  if (!images.length) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/95 animate-fade-in" role="dialog" aria-modal="true" aria-label="Image viewer">
      <div
        className="absolute inset-0 flex touch-none select-none items-center justify-center overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <img
          src={images[current]}
          alt={`Image ${current + 1} of ${images.length}`}
          draggable={false}
          className="max-h-full max-w-full object-contain"
          style={{
            transform: `translate(${offset.x + swipeX}px, ${offset.y}px) scale(${scale})`,
            transition: gesture.current ? 'none' : 'transform 200ms ease-out',
          }}
        />
      </div>

      <div className={`pointer-events-none absolute inset-0 transition-opacity ${chrome ? 'opacity-100' : 'opacity-0'}`}>
        <div className="pointer-events-auto absolute left-0 right-0 top-0 flex items-center justify-between p-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full bg-black/60 p-2 text-white backdrop-blur hover:bg-white/20">
            <X className="h-6 w-6" />
          </button>
          <div className="flex items-center gap-2">
            {images.length > 1 && (
              <span className="rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">
                {current + 1} / {images.length}
              </span>
            )}
            <a
              href={images[current]}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open original"
              className="rounded-full bg-black/60 p-2 text-white backdrop-blur hover:bg-white/20"
            >
              <Download className="h-5 w-5" />
            </a>
          </div>
        </div>
        {current > 0 && (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Previous image"
            className="pointer-events-auto absolute left-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/60 p-2 text-white hover:bg-white/20 md:block"
          >
            <ChevronLeft className="h-7 w-7" />
          </button>
        )}
        {current < images.length - 1 && (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Next image"
            className="pointer-events-auto absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/60 p-2 text-white hover:bg-white/20 md:block"
          >
            <ChevronRight className="h-7 w-7" />
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
