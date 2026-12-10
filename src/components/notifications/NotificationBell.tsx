import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { CreatorPhoneAccess } from "@/components/influencer/CreatorPhoneAccess";
import { useAuth } from "@/hooks/useAuth";
import { Bell, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNotifications } from "@/hooks/useNotifications";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { NotificationDrawer } from "./NotificationDrawer";

export const NotificationBell = ({ workspace = false, activityWorkspace }: { workspace?: boolean; activityWorkspace?: string | null }) => {
  const { user, role } = useAuth();
  const { unreadCount, notifications, markAsRead, isLoading, isError, refetch } = useNotifications();
  const { themeKey } = useInfluencerTheme();
  const [open, setOpen] = useState(false);
  const bell = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!event.composedPath().includes(bell.current!)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const [dismissed, setDismissed] = useState<string>();
  const activity = activityWorkspace !== undefined && notifications.find(n => !n.is_read && (activityWorkspace === null || n.metadata?.workspace_id === activityWorkspace || role === "brand" && !n.metadata?.workspace_id));

  const dismissalKey = user && activity ? `dotfluence:activity-dismissed:${user.id}:${activity.id}` : null;
  let wasDismissed = activity && dismissed === activity.id;
  try {
    wasDismissed ||= !!dismissalKey && sessionStorage.getItem(dismissalKey) === "1";
  } catch {
    // Keep dismissal available for this page if browser storage is blocked.
  }

  function dismissActivity() {
    if (!activity) return;
    setDismissed(activity.id);
    try {
      if (dismissalKey) sessionStorage.setItem(dismissalKey, "1");
    } catch {
      // The local state still closes the banner.
    }
  }

  return (
    <div ref={bell} className="relative">
      <button
        ref={trigger}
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

      {!open && activity && !wasDismissed && createPortal(
        <aside aria-label="Workspace activity" className="fixed inset-x-3 bottom-4 z-40 flex items-start gap-2 rounded-xl border bg-card p-3 text-card-foreground shadow-lg sm:left-auto sm:right-5 sm:w-80">
          <Button className="size-9 shrink-0" variant="secondary" size="icon" aria-label="Open workspace activity" onClick={() => setOpen(true)}><Bell className="size-4" /></Button>
          <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(true)}>
            <span className="block text-xs text-muted-foreground">{activity.metadata?.workspace_name ?? "Workspace activity"}</span>
            <span className="block truncate text-sm font-semibold">{activity.title}</span>
            <span className="block truncate text-xs text-muted-foreground">{activity.message}</span>
          </button>
          <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label="Dismiss activity banner" onClick={dismissActivity}><X className="size-4" /></Button>
        </aside>, document.body
      )}
      {open && <NotificationDrawer deviceControls={user && ["admin","brand","agency"].includes(role ?? "") ? <CreatorPhoneAccess userId={user.id} workspace /> : undefined} unreadCount={unreadCount} notifications={notifications} markAsRead={markAsRead} isLoading={isLoading} isError={isError} onRetry={() => void refetch()} onClose={() => setOpen(false)} />}
    </div>
  );
};
