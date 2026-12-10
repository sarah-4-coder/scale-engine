import { memo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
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
  const navigate = useNavigate();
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
    <motion.div
      initial={{ y: 100 }}
      animate={{ y: 0 }}
      transition={{ type: "spring", stiffness: 300, damping: 30 }}
      className="md:hidden fixed bottom-0 left-0 right-0 z-50 px-4 pb-4"
    >
      <div className={`backdrop-blur-[20px] transition-colors duration-300 border rounded-[20px] h-16 flex items-center justify-around shadow-2xl ${
        themeKey === 'dark' 
          ? 'bg-[#050505]/80 border-[rgba(255,255,255,0.1)]' 
          : 'bg-white/90 border-black/5 shadow-gray-200'
      }`}>
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);

          return (
            <motion.button
              key={item.path}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(item.path)}
              whileTap={{ scale: 0.9 }}
              className="relative flex flex-1 flex-col items-center justify-center gap-1 h-12"
            >
              <Icon
                className={`h-6 w-6 transition-all duration-300 ${
                  active 
                    ? "text-primary scale-110"
                    : (themeKey === 'dark' ? "text-slate-500" : "text-slate-400")
                }`}
              />
              <span className="text-[10px] font-medium text-foreground">{item.label === "My Campaigns" ? "My work" : item.label}</span>
              {'badge' in item && item.badge > 0 && (
                <span className="absolute top-0 right-0 w-4 h-4 bg-primary text-primary-foreground text-[9px] font-black rounded-full flex items-center justify-center">
                  {item.badge > 9 ? '9+' : item.badge}
                </span>
              )}
              {active && (
                <motion.div
                  layoutId="activeIndicator"
                  className="absolute -bottom-1 w-1 h-1 rounded-full bg-primary"
                  transition={{ type: "spring", stiffness: 500, damping: 30 }}
                />
              )}
            </motion.button>
          );
        })}
      </div>
    </motion.div>
  );
});

MobileBottomNav.displayName = "MobileBottomNav";

export default MobileBottomNav;