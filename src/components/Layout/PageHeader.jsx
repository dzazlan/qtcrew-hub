import { Menu, Hash } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { CHANNEL_ICONS } from './ChannelsDrawer';

/** Sticky translucent header used by every center-column view. */
export default function PageHeader({ title, subtitle, icon, channel, right, children }) {
  const { openChannels } = useOutletContext() || {};
  const Icon = icon || (channel ? CHANNEL_ICONS[channel.kind] || Hash : null);
  return (
    <header className="sticky top-0 z-30 border-b border-[#2F3336] bg-black/80 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="flex h-[53px] items-center gap-3 px-4">
        {openChannels && (
          <button
            type="button"
            onClick={openChannels}
            aria-label="Open channels"
            className="-ml-2 rounded-full p-2 text-[#E7E9EA] hover:bg-white/10 md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        {Icon && <Icon className="h-5 w-5 shrink-0 text-[#71767B]" />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-bold leading-tight">{title ?? channel?.name}</h1>
          {(subtitle ?? channel?.description) && (
            <p className="truncate text-[13px] leading-tight text-[#71767B]">{subtitle ?? channel?.description}</p>
          )}
        </div>
        {right}
      </div>
      {children}
    </header>
  );
}
