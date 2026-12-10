import { memo } from "react";
import { Link, useLocation } from "react-router-dom";
import { Home, Search, FileText, User, Inbox } from "lucide-react";
import { motion } from "framer-motion";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { useLeadsBadge } from "@/hooks/useLeads";
import { useAuth } from "@/hooks/useAuth";
import { useDashboardStats } from "@/hooks/useCampaigns";

/**
 * Mobile Bottom Navigation - Always visible on mobile devices
 * Premium, modern design with smooth animations
 */
const MobileBottomNav = memo(() => {
  const location = useLocation();
  const { themeKey } = useInfluencerTheme();
  const { user } = useAuth();
  // @ts-ignore
  const { data: stats } = useDashboardStats(user?.id || '');
  // @ts-ignore
  const influencerId = stats?.influencerId || null;
  const leadsBadge = useLeadsBadge(influencerId);

  const navItems = [
    {
      icon: Home,
      label: "Dashboard",
      path: "/dashboard",
    },
    {
      icon: Search,
      label: "Browse",
      path: "/dashboard/campaigns/all",
    },
    {
      icon: FileText,
      label: "My Campaigns",
      path: "/dashboard/campaigns/my",
    },
    {
      icon: User,
      label: "Media Kit",
      path: "/dashboard/media-kit/setup",
    },
    {
      icon: Inbox,
      label: "Leads",
      path: "/dashboard/leads",
      badge: leadsBadge,
    },
  ];

  const isActive = (path: string) => location.pathname === path || (path !== "/dashboard" && location.pathname.startsWith(path + "/"));

  return (
    <nav
      aria-label="Creator navigation"
      className="creator-mobile-nav md:hidden fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 gap-1 px-2 py-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);

          return (
            <Link
              key={item.path}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              to={item.path}
              className={`relative flex min-h-[3.5rem] min-w-0 flex-col items-center justify-center gap-1 rounded-lg text-center ${active ? "bg-primary/10" : ""}`}
            >
              <Icon
                className={`size-5 ${
                  active 
                    ? "text-primary"
                    : (themeKey === 'dark' ? "text-slate-500" : "text-slate-400")
                }`}
              />
              <span className="text-xs leading-tight font-medium text-foreground">{item.label === "My Campaigns" ? "My work" : item.label === "Dashboard" ? "Home" : item.label}</span>
              {'badge' in item && item.badge > 0 && (
                <span className="absolute top-0 right-0 w-4 h-4 bg-primary text-primary-foreground text-[9px] font-black rounded-full flex items-center justify-center">
                  {item.badge > 9 ? '9+' : item.badge}
                </span>
              )}
              {active && (
                <motion.div
                  layoutId="activeIndicator"
                  className="absolute bottom-0 w-1 h-1 rounded-full bg-primary"
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
});

MobileBottomNav.displayName = "MobileBottomNav";

export default MobileBottomNav;