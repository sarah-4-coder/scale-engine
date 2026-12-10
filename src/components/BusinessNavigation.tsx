import { useLayoutEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Activity, ArrowLeft, Building2, ClipboardList, Compass, Contact, CreditCard, LayoutDashboard, Search, Settings, Ticket, Users } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";

const company = [
  ["Overview", "/company/dashboard", LayoutDashboard], ["Campaigns", "/company/campaigns", ClipboardList],
  ["Influencer Discovery", "/company/influencers", Compass], ["Managed sourcing", "/company/sourcing", Search],
  ["Creator roster", "/company/roster", Contact],
] as const;
const agency = [
  ["Overview", "/agency/dashboard", LayoutDashboard], ["Campaigns", "/agency/campaigns", ClipboardList], ["Creator roster", "/agency/roster", Contact],
  ["Managed sourcing", "/company/sourcing?from=agency", Search], ["Finance", "/agency/finance", CreditCard],
  ["Plans & pricing", "/agency/pricing", Ticket], ["Agency profile", "/agency/profile", Settings],
] as const;
const admin = [
  ["Overview", "/admin", LayoutDashboard], ["Campaigns", "/admin/campaigns", ClipboardList],
  ["Creators", "/admin/influencers", Users], ["Brands", "/admin/brands", Building2],
  ["Negotiations", "/admin/negotiations", Activity], ["Sourcing requests", "/admin/sourcing", Search],
  ["Financial Hub", "/admin/financials", CreditCard],
] as const;

export default function BusinessNavigation() {
  const { pathname, search } = useLocation();
  const { role } = useAuth();
  const business = /^\/(company|agency|admin)(\/|$)/.test(pathname);
  const isAdmin = pathname.startsWith("/admin");
  const isAgency = pathname.startsWith("/agency/") || (pathname === "/company/sourcing" && new URLSearchParams(search).get("from") === "agency" && role === "agency");
  const entry = /\/(login|signup|onboarding|profile-setup)\/?$/.test(pathname);
  const visible = business && !entry && (isAdmin ? role === "admin" : isAgency ? role === "agency" : role === "brand" || role === "agency");
  useLayoutEffect(() => {
    if (!business && pathname !== "/") return;
    document.body.classList.add("business-design");
    if (visible) document.body.classList.add("business-sidebar");
    return () => document.body.classList.remove("business-design", "business-sidebar");
  }, [business, pathname, visible]);
  if (!visible) return null;
  const links = isAdmin ? admin : isAgency ? agency : [
    ...company, ...(role === "agency"
      ? [["Client finance", "/company/client-finance", CreditCard], ["Agency dashboard", "/agency/dashboard", ArrowLeft]] as const
      : [["Finance", "/company/finance", CreditCard], ["Plans & pricing", "/company/pricing", Ticket]] as const),
    ["Workspace profile", "/company/profile", Settings] as const,
  ];
  return <aside className="business-rail">
    <NavLink className="business-wordmark" to={links[0][1]}><span aria-hidden="true">d.</span>Dotfluence</NavLink>
    <p>{isAdmin ? "Administration" : isAgency ? "Agency workspace" : role === "agency" ? "Client workspace" : "Brand workspace"}</p>
    <nav aria-label="Workspace sections">{links.map(([label, href, Icon]) =>
      <NavLink key={href} to={href} end={href === "/admin"}><Icon size={17} aria-hidden="true" />{label}</NavLink>
    )}</nav>
  </aside>;
}
