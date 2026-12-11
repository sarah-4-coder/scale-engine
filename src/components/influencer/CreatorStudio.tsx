import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/useAuth";
import { useInfluencerProfile } from "@/hooks/useCampaigns";
import { signOutCreator } from "@/lib/signOutCreator";
import type { ReactNode } from "react";
import { BriefcaseBusiness, CreditCard, House, LayoutTemplate, Mail, Moon, Search, Sun } from "lucide-react";
import { Link, NavLink, useLocation, useSearchParams } from "react-router-dom";
import { setCreatorAppearance } from "@/contexts/InfluencerThemeContext";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import "./CreatorStudio.css";

const destinations = [
  { to: "/dashboard", label: "Home", icon: House },
  { to: "/dashboard/campaigns/all", label: "Find", icon: Search },
  { to: "/dashboard/campaigns/my", label: "Applied", icon: BriefcaseBusiness },
  { to: "/dashboard/media-kit/setup", label: "Media kit", icon: LayoutTemplate },
  { to: "/dashboard/leads", label: "Leads", icon: Mail },
  { to: "/dashboard/settings/payment", label: "Payouts", icon: CreditCard },
];

const pageHeaders: Record<string, { title: string; emphasis: string; subtitle: string }> = {
  "/dashboard/campaigns/all": { title: "Find", emphasis: "campaigns", subtitle: "Matched to your niches" },
  "/dashboard/campaigns/my": { title: "My", emphasis: "applications", subtitle: "Track every offer, agreement and payout" },
  "/dashboard/media-kit/setup": { title: "Media", emphasis: "kit", subtitle: "Your link-in-bio portfolio for brands" },
  "/dashboard/leads": { title: "Brand", emphasis: "leads", subtitle: "Brands who want to collaborate with you" },
  "/dashboard/settings/payment": { title: "Payouts &", emphasis: "settings", subtitle: "Where your earnings go" },
  "/dashboard/settings/discovery-contact": { title: "Payouts &", emphasis: "settings", subtitle: "Where your earnings go" },
};

function StudioAccount({ desktop = false }: { desktop?: boolean }) {
  const { user } = useAuth();
  const { data: profile } = useInfluencerProfile(user?.id ?? "");
  const initials = (profile?.full_name || profile?.instagram_handle || "Creator").trim()
    .split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();
  return <DropdownMenu>
    <DropdownMenuTrigger className={desktop ? "studio-account studio-avatar studio-avatar--small" : "studio-account-mobile studio-avatar studio-avatar--small"} aria-label="Creator account">
      {profile?.profile_image_url ? <img src={profile.profile_image_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
    </DropdownMenuTrigger>
    <DropdownMenuContent align={desktop ? "start" : "end"} sideOffset={8}>
      <DropdownMenuItem asChild><Link to="/dashboard#creator-profile">My profile</Link></DropdownMenuItem>
      <DropdownMenuItem asChild><Link to="/dashboard/settings/payment">Payout settings</Link></DropdownMenuItem>
      <DropdownMenuItem asChild><Link to="/dashboard/settings/discovery-contact">Discovery contact</Link></DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void signOutCreator()}>Sign out</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
function StudioNavigation({ mobile = false }: { mobile?: boolean }) {
  const { pathname } = useLocation();
  return (
    <nav className={mobile ? "studio-dock" : "studio-rail"} aria-label={mobile ? "Creator mobile navigation" : "Creator navigation"}>
      {!mobile && <Link className="studio-logo" to="/dashboard" aria-label="Dotfluence home">d</Link>}
      {destinations.map(({ to, label, icon: Icon }) => {
        const active = pathname === to ||
          (to !== "/dashboard" && pathname.startsWith(to + "/")) ||
          (to === "/dashboard/settings/payment" && pathname.startsWith("/dashboard/settings/"));
        return <NavLink key={to} to={to} end={to === "/dashboard"} className={active ? "studio-nav-link is-active" : "studio-nav-link"} aria-current={active ? "page" : undefined}>
          <Icon size={22} aria-hidden="true" />
          {label}
        </NavLink>;
      })}
      {!mobile && <StudioAccount desktop />}
    </nav>
  );
}

export function StudioHeader({ title, emphasis, subtitle, action }: { title: string; emphasis?: string; subtitle: string; action?: ReactNode }) {
  const { themeKey } = useInfluencerTheme();
  const ThemeIcon = themeKey === "dark" ? Sun : Moon;
  return <header className="studio-header">
    <div>
      <p className="studio-muted">{subtitle}</p>
      <h1>{title}{emphasis && <> <em>{emphasis}</em></>}</h1>
    </div>
    <div className="studio-header-actions">
      {action}
      <div className="studio-notifications"><NotificationBell /></div>
      <button type="button" className="studio-icon-button" aria-label={themeKey === "dark" ? "Switch to light theme" : "Switch to dark theme"} onClick={() => setCreatorAppearance(themeKey === "dark" ? "light" : "dark")}>
        <ThemeIcon size={20} aria-hidden="true" />
      </button>
      <StudioAccount />
    </div>
  </header>;
}

export function StudioSettingsTabs() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const alerts = pathname.endsWith("/payment") && params.get("tab") === "alerts";
  return <nav className="studio-segments" aria-label="Creator settings">
    <Link to="/dashboard/settings/payment" aria-current={pathname.endsWith("/payment") && !alerts ? "page" : undefined}>Payouts</Link>
    <Link to="/dashboard/settings/discovery-contact" aria-current={pathname.endsWith("/discovery-contact") ? "page" : undefined}>Discovery contact</Link>
    <Link to="/dashboard/settings/payment?tab=alerts" aria-current={alerts ? "page" : undefined}>Alerts</Link>
  </nav>;
}

export default function CreatorStudio({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const header = pageHeaders[pathname];
  return <div className="creator-studio">
    <div className="studio-shell">
      <StudioNavigation />
      <div className="studio-page">
        {header && <StudioHeader {...header} />}
        {children}
      </div>
    </div>
    <StudioNavigation mobile />
  </div>;
}
