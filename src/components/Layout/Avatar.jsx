import { useState } from 'react';

const PALETTE = ['#F472B6', '#1D9BF0', '#22C55E', '#A78BFA', '#F59E0B', '#14B8A6', '#FB7185'];

function colorFor(name = '') {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function initialsFor(name = '') {
  const parts = name.replace(/@.*/, '').trim().split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}

/** Round avatar with image fallback to coloured initials and an optional online dot. */
export default function Avatar({ src, name = '', size = 40, online = false, className = '' }) {
  const [failed, setFailed] = useState(false);
  const showImage = src && !failed;
  const dot = Math.max(8, Math.round(size * 0.28));

  return (
    <span className={`relative inline-flex shrink-0 ${className}`} style={{ width: size, height: size }}>
      {showImage ? (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full rounded-full object-cover bg-[#1E1E1E]"
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center rounded-full font-bold text-black"
          style={{ backgroundColor: colorFor(name), fontSize: Math.round(size * 0.4) }}
        >
          {initialsFor(name)}
        </span>
      )}
      {online && (
        <span
          className="absolute bottom-0 right-0 rounded-full bg-[#22C55E] ring-2 ring-black"
          style={{ width: dot, height: dot }}
          aria-label="Online"
        />
      )}
    </span>
  );
}
