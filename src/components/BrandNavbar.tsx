import { useWorkspace } from "@/contexts/WorkspaceContext";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { BarChart3, Building2, LayoutDashboard, LogOut, Search, Settings, Ticket, User, Users, Wallet } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WorkspaceSwitcher } from "./brand/WorkspaceSwitcher";

const clientLinks = [
  { label: "Overview", href: "/company/dashboard", Icon: LayoutDashboard },
  { label: "Campaigns", href: "/company/campaigns", Icon: BarChart3 },
  { label: "Discovery", href: "/company/influencers", Icon: Users },
  { label: "Sourcing", href: "/company/sourcing", Icon: Search },
];

const agencyLinks = [
  { label: "Overview", href: "/agency/dashboard", Icon: LayoutDashboard },
  { label: "Campaigns", href: "/agency/campaigns", Icon: BarChart3 },
  { label: "Roster", href: "/agency/roster", Icon: Users },
  { label: "Finance", href: "/agency/finance", Icon: Wallet },
  { label: "Plans & pricing", href: "/agency/pricing", Icon: Ticket },
];

export default function BrandNavbar({ agencyView = false, showWorkspaceSwitcher = !agencyView }: {
  agencyView?: boolean;
  showWorkspaceSwitcher?: boolean;
}) {
  const { user, role, signOut } = useAuth();
  const navigate = useNavigate();
  const { activeBrandId } = useWorkspace();
  const home = agencyView ? "/agency/dashboard" : "/company/dashboard";
  const profile = agencyView ? "/agency/profile" : "/company/profile";
  const finance = role === "agency" ? "/company/client-finance" : "/company/finance";
  const links = agencyView ? agencyLinks : [...clientLinks, {
    label: role === "agency" ? "Client finance" : "Finance", href: finance, Icon: Wallet,
  }];

  async function handleSignOut() {
    await signOut();
    navigate("/");
  }

  return (
    <header className="business-topbar sticky top-0 z-50 border-b border-border/40 bg-background">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 px-4 sm:gap-x-4 sm:px-7 xl:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="col-start-1 row-start-1 flex min-h-14 min-w-0 items-center gap-2 sm:gap-3">
          <Link to={home} className="inline-flex shrink-0 items-center gap-2 rounded-md font-bold tracking-tight" aria-label="Dotfluence dashboard">
            <span className="workspace-icon"><Building2 className="size-4" aria-hidden="true" /></span>
            <span className="hidden md:inline">Dotfluence</span>
          </Link>
          {showWorkspaceSwitcher && <div className="min-w-0 max-w-56"><WorkspaceSwitcher /></div>}
          {agencyView && !showWorkspaceSwitcher && <span className="truncate text-sm text-muted-foreground">Agency workspace</span>}
        </div>
        <nav aria-label={agencyView ? "Agency navigation" : "Workspace navigation"} className="col-span-2 row-start-2 flex min-w-0 flex-wrap gap-0.5 border-t py-1 xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:border-t-0">
          {links.map(({ label, href, Icon }) => (
            <NavLink key={href} to={href} className={({ isActive }) => cn(
              "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-3 sm:text-sm",
              isActive && "bg-primary/10 text-primary",
            )}>
              <Icon className="hidden size-4 sm:block" aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="col-start-2 row-start-1 flex items-center gap-1 xl:col-start-3">
          <NotificationBell workspace activityWorkspace={agencyView ? null : activeBrandId ?? undefined} />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full bg-muted" aria-label="Account menu">
                <User className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2 py-1.5">
                <p className="truncate text-sm font-semibold">{user?.email}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild><Link to={profile}><Settings className="mr-2 size-4" /> Profile settings</Link></DropdownMenuItem>
              {role === "brand" && <>
                <DropdownMenuItem asChild><Link to="/company/pricing"><Ticket className="mr-2 size-4" /> Plans & pricing</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/company/roster"><Users className="mr-2 size-4" /> Roster</Link></DropdownMenuItem>
              </>}
              {role === "agency" && !agencyView && <>
                <DropdownMenuItem asChild><Link to="/agency/roster"><Users className="mr-2 size-4" /> Agency roster</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/agency/dashboard"><Building2 className="mr-2 size-4" /> Agency dashboard</Link></DropdownMenuItem>
              </>}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void handleSignOut()}><LogOut className="mr-2 size-4" /> Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
