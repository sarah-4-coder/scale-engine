import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Menu } from "lucide-react";
import { setCreatorAppearance } from "@/contexts/InfluencerThemeContext";
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { memo } from "react";
import { motion } from "framer-motion";
import { Sun, Moon, LogOut, Landmark, Inbox, Contact } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { Button } from "@/components/ui/button";
import { ThemeKey } from "@/theme/themes";
import { useUserProfile } from "@/hooks/useCampaigns";
import { useLeadsBadge } from "@/hooks/useLeads";
import { useDashboardStats } from "@/hooks/useCampaigns";

type Props = {
  currentTheme: ThemeKey;
};

/**
 * Optimized InfluencerNavbar
 * Mobile: Compact design with only essentials (brand, bell, logout)
 * Desktop: Full features with user greeting
 */
const InfluencerNavbar = ({ currentTheme }: Props) => {
  const { user } = useAuth();
  const navigate = useNavigate();

  // ⚡ Cache user profile data (name, avatar, etc.) for 15 minutes
  const { data: userProfile } = useUserProfile(user?.id || '');
  //@ts-ignore
  const userName = userProfile && userProfile.full_name
  //@ts-ignore
    ? userProfile.full_name.split(' ')[0]
    : 'Creator';

  // @ts-ignore
  const { data: stats } = useDashboardStats(user?.id || '');
  // @ts-ignore
  const influencerId = stats?.influencerId || null;
  const leadsBadge = useLeadsBadge(influencerId);

  const handleLogout = async () => {
    if ("serviceWorker" in navigator && localStorage.getItem("creator-push-owner")) {
      const registration = await navigator.serviceWorker.getRegistration("/dashboard").catch(() => undefined);
      const subscription = await registration?.pushManager?.getSubscription().catch(() => null);
      if (subscription) {
        await subscription.unsubscribe().catch(() => false);
        await supabase.functions.invoke("creator-notification-pilot", {
          body: { action: "remove", subscription: { endpoint: subscription.endpoint } },
        }).catch(() => {});
      }
      localStorage.removeItem("creator-push-owner");
    }
    await supabase.auth.signOut({ scope: "local" });
    window.location.replace("https://dotfluence.in");
  };

  return (    <div className={`creator-topbar sticky top-0 z-30 backdrop-blur-[20px] border-b transition-colors duration-300 ${
      currentTheme === "dark" 
        ? "bg-[#050505]/80 border-[rgba(255,255,255,0.1)]" 
        : "bg-white/80 border-black/5"
    }`}>
      <div className="max-w-7xl mx-auto px-3 md:px-6 py-1.5 md:py-5 flex items-center justify-between">
        {/* LEFT - Logo/Brand */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex items-center gap-2 md:gap-4"
        >
          <h1
            className={`text-xl md:text-2xl font-black tracking-tighter cursor-pointer hover:opacity-80 transition-all duration-300 bg-gradient-to-r bg-clip-text text-transparent ${
              currentTheme === 'dark' 
                ? 'from-white via-blue-200 to-blue-300'
                : 'from-blue-600 via-blue-700 to-blue-900'
            }`}
            onClick={() => navigate("/dashboard")}
          >
            DotFluence
          </h1>
          
          {/* User greeting - only on desktop */}
          <div className={`hidden md:flex items-center gap-2 px-4 py-2 rounded-full transition-colors duration-300 ${
            currentTheme === 'dark' ? 'bg-white/5 border border-white/10' : 'bg-blue-50 border border-blue-100 shadow-sm'
          }`}>
            <span className={`text-[10px] font-black uppercase tracking-widest ${currentTheme === 'dark' ? 'text-primary' : 'text-primary'}`}>
              {userName}
            </span>
          </div>
        </motion.div>

        {/* RIGHT - Actions */}
        <div className="flex items-center gap-1 md:gap-2 relative">
          <Button variant="ghost" size="icon" aria-label={currentTheme === "dark" ? "Use light appearance" : "Use dark appearance"} onClick={() => setCreatorAppearance(currentTheme === "dark" ? "light" : "dark")}>
            {currentTheme === "dark" ? <Sun className="size-4 text-foreground" /> : <Moon className="size-4 text-foreground" />}
          </Button>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.05 }}
            className="hidden md:block"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/dashboard/settings/payment")}
              title="Payout Settings"
              className={`h-8 w-8 md:h-10 md:w-10 ${
                currentTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <Landmark className={`h-4 w-4 md:h-5 md:w-5 ${currentTheme === 'dark' ? 'text-white' : 'text-black'}`} />
            </Button>
          </motion.div>

          {/* LEADS INBOX */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.05 }}
            className="hidden md:block"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/dashboard/leads")}
              title="Brand Leads"
              className={`relative h-8 w-8 md:h-10 md:w-10 ${
                currentTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <Inbox className={`h-4 w-4 md:h-5 md:w-5 ${currentTheme === 'dark' ? 'text-white' : 'text-black'}`} />
              {leadsBadge > 0 && (
                <span className="absolute top-0 right-0 w-4 h-4 bg-blue-600 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-[0_0_8px_rgba(37,99,235,0.8)]">
                  {leadsBadge > 9 ? '9+' : leadsBadge}
                </span>
              )}
            </Button>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.05 }}
            className="hidden md:block"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate("/dashboard")}
              title="Home"
              className={`h-8 w-8 md:h-10 md:w-10 ${
                currentTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className={`h-4 w-4 md:h-5 md:w-5 ${currentTheme === 'dark' ? 'text-white' : 'text-black'}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 12l9-9 9 9M4 10v10a1 1 0 001 1h3m10-11v10a1 1 0 01-1 1h-3m-6 0h6"
                />
              </svg>
            </Button>
          </motion.div>
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard/settings/discovery-contact")}
            aria-label="Discovery contact settings" title="Discovery contact settings"
            className={`hidden md:inline-flex h-10 w-10 ${currentTheme === 'dark' ? 'text-white hover:bg-white/10' : 'text-black hover:bg-black/5'}`}>
            <Contact className="size-4 md:size-5" />
          </Button>
          {/* NOTIFICATIONS */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
          >
            <NotificationBell />
          </motion.div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button className="md:hidden" variant="ghost" size="icon" aria-label="Creator account menu"><Menu className="size-5" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem className="min-h-11 px-3 text-base" onSelect={() => navigate("/dashboard/settings/payment")}>Payout settings</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11 px-3 text-base" onSelect={() => navigate("/dashboard/settings/discovery-contact")}>Discovery contact</DropdownMenuItem>
              <DropdownMenuItem className="min-h-11 px-3 text-base" onSelect={() => void handleLogout()}>Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* LOGOUT */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.3 }}
            className="hidden md:block"
          >
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              title="Logout"
              className={`hover:text-red-400 transition-colors h-8 w-8 md:h-10 md:w-10 ${
                currentTheme === 'dark' ? 'hover:bg-white/10' : 'hover:bg-black/5'
              }`}
            >
              <LogOut className={`h-4 w-4 md:h-5 md:w-5 ${currentTheme === 'dark' ? 'text-white' : 'text-black'}`} />
            </Button>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

// Memoize to prevent re-renders when parent updates
export default memo(InfluencerNavbar);
