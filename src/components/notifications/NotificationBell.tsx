import { CreatorPhoneAccess } from "@/components/influencer/CreatorPhoneAccess";
import { useAuth } from "@/hooks/useAuth";
import { Bell } from "lucide-react";
import { useState } from "react";
import { useNotifications } from "@/hooks/useNotifications";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { NotificationDrawer } from "./NotificationDrawer";

export const NotificationBell = ({ workspace = false }: { workspace?: boolean }) => {
  const { user, role } = useAuth();
  const { unreadCount, notifications, markAsRead, isLoading, isError, refetch } = useNotifications();
  const { themeKey } = useInfluencerTheme();
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-label={unreadCount ? "Notifications, " + unreadCount + " unread" : "Notifications"}
        aria-expanded={open}
        className={`relative p-2 rounded-full transition-colors flex items-center justify-center ${
          workspace ? "text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" : themeKey === 'dark' ? 'hover:bg-white/10 text-white' : 'hover:bg-black/5 text-slate-900 border-none'
        }`}
      >
        <Bell className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />

        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 h-5 min-w-[20px] rounded-full bg-red-500 text-white text-xs flex items-center justify-center px-1 border-2 border-background" aria-hidden="true">
            {unreadCount}
          </span>
        )}
      </button>

      {open && <NotificationDrawer deviceControls={user && ["admin","brand","agency"].includes(role ?? "") ? <CreatorPhoneAccess userId={user.id} workspace /> : undefined} unreadCount={unreadCount} notifications={notifications} markAsRead={markAsRead} isLoading={isLoading} isError={isError} onRetry={() => void refetch()} onClose={() => setOpen(false)} />}
    </div>
  );
};
