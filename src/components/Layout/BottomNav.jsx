import { NavLink, useLocation } from 'react-router-dom';
import { Home, Hash, Search, Bell, MessageCircle } from 'lucide-react';

function Badge({ count }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#1D9BF0] px-1 text-[11px] font-bold leading-none text-white ring-2 ring-black">
      {count > 99 ? '99+' : count}
    </span>
  );
}

const itemClass = (active) =>
  `relative flex h-14 flex-1 items-center justify-center transition-colors active:bg-white/5 ${
    active ? 'text-[#E7E9EA]' : 'text-[#71767B]'
  }`;

export default function BottomNav({ onOpenChannels, unreadCount = 0, drawerOpen = false }) {
  const { pathname } = useLocation();
  const isChat = pathname === '/chat';
  const isHome = pathname === '/';

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[#2F3336] bg-black/85 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="flex">
        <NavLink to="/" aria-label="Home" className={() => itemClass(isHome && !drawerOpen)}>
          <Home className="h-[26px] w-[26px]" strokeWidth={isHome && !drawerOpen ? 2.5 : 1.8} />
        </NavLink>

        <button type="button" aria-label="Channels" aria-expanded={drawerOpen} onClick={onOpenChannels} className={itemClass(drawerOpen)}>
          <Hash className="h-[26px] w-[26px]" strokeWidth={drawerOpen ? 2.5 : 1.8} />
        </button>

        <NavLink to="/search" aria-label="Search" className={({ isActive }) => itemClass(isActive && !drawerOpen)}>
          {({ isActive }) => <Search className="h-[26px] w-[26px]" strokeWidth={isActive && !drawerOpen ? 2.5 : 1.8} />}
        </NavLink>

        <NavLink to="/notifications" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} className={({ isActive }) => itemClass(isActive && !drawerOpen)}>
          {({ isActive }) => (
            <span className="relative">
              <Bell className="h-[26px] w-[26px]" strokeWidth={isActive && !drawerOpen ? 2.5 : 1.8} />
              <Badge count={unreadCount} />
            </span>
          )}
        </NavLink>

        <NavLink to="/chat" aria-label="Chat" className={() => itemClass(isChat && !drawerOpen)}>
          <MessageCircle className="h-[26px] w-[26px]" strokeWidth={isChat && !drawerOpen ? 2.5 : 1.8} />
        </NavLink>
      </div>
    </nav>
  );
}
