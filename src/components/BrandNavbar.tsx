import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, User, Building2, BarChart3, Users, Settings, Wallet, Ticket } from "lucide-react";

import { WorkspaceSwitcher } from "./brand/WorkspaceSwitcher";

const BrandNavbar = () => {
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <nav className="workspace-navigation sticky top-0 z-50 w-full border-b border-border/40 bg-background">
      <div className="container mx-auto px-4">
        <div className="flex h-16 items-center justify-between">
          <div className="flex items-center gap-4">
            {/* Logo */}
            <div
              className="flex items-center gap-2 cursor-pointer"
              onClick={() => navigate("/company/dashboard")}
            >
              <Building2 className="h-6 w-6 text-primary" />
              <span className="text-xl font-bold text-gradient">DotFluence</span>
            </div>

            {/* Workspace Switcher */}
            <div className="min-w-0 max-w-[40vw] pt-6">
              <WorkspaceSwitcher />
            </div>
          </div>

          {/* Navigation Links */}
          <div className="hidden lg:flex items-center gap-1">
            <Button
              variant="ghost"
              onClick={() => navigate("/company/dashboard")}
              className="text-foreground/70 hover:text-foreground"
            >
              Dashboard
            </Button>
            <Button
              variant="ghost"
              onClick={() => navigate("/company/campaigns")}
              className="text-foreground/70 hover:text-foreground"
            >
              <BarChart3 className="h-4 w-4 mr-2" />
              Campaigns
            </Button>
            <Button
              variant="ghost"
              onClick={() => navigate("/company/influencers")}
              className="text-foreground/70 hover:text-foreground"
            >
              <Users className="h-4 w-4 mr-2" />
              Influencer Discovery
            </Button>
            {role === "brand" && <Button variant="ghost" onClick={() => navigate("/company/finance")} className="text-foreground/70 hover:text-foreground">
              <Wallet className="mr-2 size-4" /> Finance
            </Button>}
          </div>

          {/* Right Section */}
          <div className="flex items-center gap-3">
            <NotificationBell workspace />

            {/* User Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-2"
                >
                  <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <User className="h-4 w-4 text-primary" />
                  </div>
                  <span className="hidden sm:inline text-sm">
                    {user?.email?.split("@")[0]}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2 py-1.5 border-b border-white/5 mb-1 pb-2">
                  <p className="text-sm font-bold text-white truncate">{user?.email}</p>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold mt-0.5">
                    {role === "agency" ? "Agency Workspace" : "Brand Workspace"}
                  </p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/company/profile")}>
                  <Settings className="mr-2 h-4 w-4" />
                  Profile Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/company/dashboard")}>
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Dashboard
                </DropdownMenuItem>
                
                {role === "brand" && <><DropdownMenuItem onClick={() => navigate("/company/finance")}>
                  <Wallet className="mr-2 size-4" /> Financial Hub
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/company/pricing")}>
                  <Ticket className="mr-2 size-4" /> Plans & pricing
                </DropdownMenuItem></>}
                <DropdownMenuItem onClick={() => navigate("/company/campaigns")} className="lg:hidden">
                  <BarChart3 className="mr-2 h-4 w-4" />
                  Campaigns
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/company/influencers")} className="lg:hidden">
                  <Users className="mr-2 h-4 w-4" />
                  Influencer Discovery
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate(role === "agency" ? "/agency/roster" : "/company/roster")}>
                  <Users className="mr-2 h-4 w-4" />
                  Roster
                </DropdownMenuItem>

                {role === "agency" && (
                  <DropdownMenuItem onClick={() => navigate("/agency/dashboard")} className="text-purple-400 font-medium">
                    <Building2 className="mr-2 h-4 w-4" />
                    Switch to Agency View
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="text-red-600">
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default BrandNavbar;
