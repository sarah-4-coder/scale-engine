import { Link } from "react-router-dom";
import { NotificationBell } from "./notifications/NotificationBell";
import { ArrowRight, CreditCard, LogOut, User, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useNotifications } from "@/hooks/useNotifications";
import { toast } from "sonner";

function AdminFundingBanner() {
  const { notifications, markAsRead } = useNotifications();
  const alert = notifications.find(item => !item.is_read && item.role === "admin" && item.type === "campaign_funding_confirmed");
  if (!alert) return null;
  const dismiss = () => {
    void markAsRead(alert.id).catch(() => toast.error("Couldn’t dismiss the funding alert."));
  };
  const target = typeof alert.metadata?.campaign_id === "string"
    ? `/admin/campaigns/${encodeURIComponent(alert.metadata.campaign_id)}?tab=payouts`
    : "/admin/financials";
  return (
    <div className="border-t border-emerald-500/20 bg-emerald-500/10 px-4 py-2.5 md:px-10">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-start gap-2 text-sm" role="status">
          <CreditCard className="mt-0.5 size-4 shrink-0 text-emerald-400" aria-hidden="true" />
          <div><strong className="font-semibold text-foreground">{alert.title}</strong><p className="break-words text-muted-foreground">{alert.message}</p></div>
        </div>
        <Link className="inline-flex items-center gap-1 text-sm font-medium text-emerald-300 hover:underline" to={target} onClick={dismiss}>
          Review payouts <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
        <Button size="icon" variant="ghost" className="size-8" aria-label="Dismiss funding alert" onClick={dismiss}><X className="size-4" /></Button>
      </div>
    </div>
  );
}

const AdminNavbar = () => {
  // Get the role directly from useAuth - no need to refetch manually
  const { user, role } = useAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  

  const handleSignOut = async () => {
    await supabase.auth.signOut({scope: "local"});
    window.location.replace("https://dotfluence.in");
  };

  return (
    <header className="admin-topbar border-b border-border/50 bg-card/50 backdrop-blur-xl sticky top-0 z-50 w-full">
      <div className="px-4 md:px-10 py-4">
        <div className="flex items-center justify-between">
          {/* Logo */}
          <div className="flex items-center gap-2 md:gap-4">
            <h1 className="text-xl md:text-2xl font-bold text-primary">DotFluence</h1>
            <span className="hidden sm:inline-block text-xs md:text-sm text-muted-foreground bg-primary/10 px-2 md:px-3 py-1 rounded-full">
              {role === "admin" ? "Admin" : "Influencer"}
            </span>
          </div>

          {/* Desktop Navigation */}
          <div className="admin-desktop-links hidden md:flex items-center gap-4">
            <Link
              to={role === "admin" ? "/admin" : "/dashboard"}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              Dashboard
            </Link>
            {role === "admin" && (
              <Link
                to={"/admin/financials"}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                Financials
              </Link>
            )}
            {role === "admin" && <Link to="/admin/sourcing" className="text-sm text-muted-foreground hover:text-foreground">Sourcing</Link>}
            <NotificationBell workspace />
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <User size={16} />
              <span className="truncate">{user?.email}</span>
            </div>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut size={16} className="mr-2" />
              Sign Out
            </Button>
          </div>

          {/* Mobile Menu Button */}
          <div className="md:hidden flex items-center gap-2">
            <NotificationBell workspace />
            <button
              aria-label={isMenuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={isMenuOpen}
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="p-2 hover:bg-accent rounded-lg transition-colors"
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isMenuOpen && (
          <div className="md:hidden mt-4 pb-4 space-y-3 border-t border-border/50 pt-4">
            <Link
              to={role === "admin" ? "/admin" : "/dashboard"}
              className="block text-sm text-muted-foreground hover:text-foreground transition-colors px-2 py-2"
              onClick={() => setIsMenuOpen(false)}
            >
              Dashboard
            </Link>
            {role === "admin" && <Link to="/admin/sourcing" className="block px-2 py-2 text-sm text-muted-foreground hover:text-foreground"
              onClick={() => setIsMenuOpen(false)}>Sourcing requests</Link>}
            {role === "admin" && [["Campaigns", "/admin/campaigns"], ["Creators", "/admin/influencers"], ["Brands", "/admin/brands"], ["Negotiations", "/admin/negotiations"], ["Financial Hub", "/admin/financials"]].map(([label, path]) => (
              <Link key={path} to={path} onClick={() => setIsMenuOpen(false)} className="block px-2 py-2 text-sm text-muted-foreground hover:text-foreground">{label}</Link>
            ))}
            <div className="flex items-center gap-2 text-sm text-muted-foreground px-2 py-2">
              <User size={16} />
              <span className="truncate">{user?.email}</span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSignOut}
              className="w-full justify-start"
            >
              <LogOut size={16} className="mr-2" />
              Sign Out
            </Button>
          </div>
        )}
      </div>
      {role === "admin" && <AdminFundingBanner />}
    </header>
  );
};

export default AdminNavbar;
