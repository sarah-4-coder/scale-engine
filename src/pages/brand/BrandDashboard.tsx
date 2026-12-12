import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import {
  Activity, ArrowLeft, ArrowRight, Briefcase, Check, CircleAlert,
  Clock3, FileSpreadsheet, Plus, Search, Ticket, Users, Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import { PaymentActionsPanel } from "@/components/brand/PaymentActionsPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { workspaceDashboardOptions } from "@/lib/workspaceCampaigns";

const campaignPath = "/company/campaigns";
const newCampaignPath = campaignPath + "/new";

export default function BrandDashboard() {
  const { user, role } = useAuth();
  const { activeBrandId, brands, isLoading: workspaceLoading, error: workspaceError, fetchWorkspaces } = useWorkspace();
  const brand = brands.find(item => item.id === activeBrandId);
  const enabled = !!user && !!activeBrandId && !workspaceLoading && brand?.is_verified === true;
  const summary = useQuery({
    ...workspaceDashboardOptions(user?.id ?? "", activeBrandId ?? ""),
    enabled,
  });
  const campaigns = useQuery({
    queryKey: ["workspace-campaigns", user?.id, activeBrandId, "dashboard-preview"],
    enabled,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      if (!activeBrandId) return [];
      const { data, error } = await supabase.from("campaigns").select("id,name,status,created_at")
        .eq("brand_id", activeBrandId).order("created_at", { ascending: false })
        .order("id").limit(5).abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });
  const stats = [
    { title: "Active campaigns", value: summary.data?.activeCampaigns, Icon: Activity, detail: "Currently running" },
    { title: "Applications", value: summary.data?.totalApplicants, Icon: Users, detail: "Across all campaigns" },
    { title: "Accepted creators", value: summary.data?.acceptedInfluencers, Icon: Check, detail: "Accepted across campaigns" },
    { title: "Total campaigns", value: summary.data?.campaignCount, Icon: Briefcase, detail: "All campaigns in this workspace" },
  ];
  const actions = [
    { title: "Influencer Discovery", detail: "Browse creators and unlock opted-in contacts", href: "/company/influencers", Icon: Users },
    { title: "Private roster", detail: "Import and manage your own creator list", href: "/company/roster", Icon: FileSpreadsheet },
    role === "brand"
      ? { title: "Financial Hub", detail: "Review campaign payments and publishing access", href: "/company/finance", Icon: Wallet }
      : { title: "Client campaign finance", detail: "Review funding, payouts, and transactions for this client", href: "/company/client-finance", Icon: Wallet },
  ];
  const activity = summary.data?.recentActivities ?? [];

  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />
      <main className="workspace-page space-y-6">
        <WorkspacePageHeader
          context={role === "agency" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/agency/dashboard" className="inline-flex items-center gap-1.5 hover:text-foreground">
                <ArrowLeft className="size-4" aria-hidden="true" /> Agency dashboard
              </Link>
              <span aria-hidden="true">/</span>
              <span>Client workspace</span>
            </div>
          ) : "Brand workspace"}
          title={brand?.company_name || "Workspace dashboard"}
          actions={(enabled || (role === "brand" && brand)) ? <>
            {enabled && <Button asChild><Link to={newCampaignPath}><Plus className="mr-2 size-4" /> Create campaign</Link></Button>}
            {role === "brand" && <Button variant="outline" asChild>
              <Link to="/company/pricing"><Ticket className="mr-2 size-4" /> Plans & pricing</Link>
            </Button>}
          </> : undefined}
        />

        {enabled && <PaymentActionsPanel workspace={activeBrandId} />}

        {workspaceLoading ? (
          <div role="status" aria-label="Loading workspace" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map(stat => <Skeleton key={stat.title} className="h-24 rounded-2xl" />)}
          </div>
        ) : workspaceError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border p-5">
            <p>Couldn’t load the workspace.</p>
            <Button variant="outline" onClick={() => void fetchWorkspaces()}>Try again</Button>
          </div>
        ) : !brand ? (
          <section className="rounded-2xl border bg-card p-6">
            <h2 className="font-semibold">Set up a workspace</h2>
            <Button asChild className="mt-4"><Link to={role === "agency" ? "/company/profile-setup?mode=new" : "/company/profile-setup"}>Set up workspace</Link></Button>
          </section>
        ) : !brand.is_verified ? (
          <section className="flex flex-wrap items-start gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-6">
            <Clock3 className="mt-0.5 size-6 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">Workspace verification pending</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Dotfluence is reviewing your company details. You’ll receive an email when the workspace is verified and ready to publish campaigns.</p>
              <Button variant="outline" size="sm" className="mt-4" onClick={() => void fetchWorkspaces()}>Check verification status</Button>
            </div>
          </section>
        ) : (
          <>
            <section aria-label="Workspace metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {stats.map(({ title, value, Icon, detail }) => (
                <article key={title} className="workspace-panel p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
                    <span className="workspace-icon"><Icon className="size-4" aria-hidden="true" /></span>
                  </div>
                  {summary.isPending ? <Skeleton className="mt-3 h-7 w-12" />
                    : <p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value?.toLocaleString("en-IN") ?? "—"}</p>}
                  <p className="mt-2 hidden text-xs text-muted-foreground sm:block">{detail}</p>
                </article>
              ))}
            </section>
            {summary.isError && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
              <CircleAlert className="size-4" /> Couldn’t load metrics or activity.
              <Button size="sm" variant="outline" onClick={() => void summary.refetch()}>Retry</Button>
            </div>}

            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <section aria-labelledby="workspace-campaign-heading" className="workspace-panel overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b p-4 sm:p-5">
                  <h2 id="workspace-campaign-heading" className="font-semibold">Recent campaigns</h2>
                  <Button size="sm" variant="ghost" asChild><Link to={campaignPath}>All campaigns <ArrowRight className="ml-2 size-4" /></Link></Button>
                </div>
                {campaigns.isPending ? <div role="status" aria-label="Loading campaigns" className="space-y-3 p-5">
                  {[0, 1, 2].map(index => <Skeleton key={index} className="h-10 rounded-lg" />)}
                </div> : campaigns.isError ? <div role="alert" className="flex flex-wrap items-center gap-3 p-5 text-sm">
                  Couldn’t load recent campaigns. <Button size="sm" variant="outline" onClick={() => void campaigns.refetch()}>Retry</Button>
                </div> : campaigns.data.length ? (
                  <ul className="divide-y">
                    {campaigns.data.map(campaign => (
                      <li key={campaign.id}>
                        <Link to={`${campaignPath}/${campaign.id}`}
                          className="flex items-center gap-3 p-4 transition-colors hover:bg-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-5">
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Briefcase className="size-4" /></span>
                          <span className="min-w-0 flex-1 break-words text-sm font-medium">
                            {campaign.name}
                            {campaign.created_at && <time dateTime={campaign.created_at} className="mt-1 block text-xs font-normal text-muted-foreground">
                              {format(new Date(campaign.created_at), "d MMM yyyy")}
                            </time>}
                          </span>
                          <Badge variant="outline" className={`capitalize ${campaign.status === "active" ? "border-primary/30 bg-primary/10 text-primary" : ""}`}>
                            {campaign.status?.replace(/_/g, " ") ?? "Unknown"}
                          </Badge>
                          <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="grid justify-items-center px-5 py-10 text-center">
                    <Briefcase className="mb-3 size-9 rounded-xl bg-primary/10 p-2 text-primary" aria-hidden="true" />
                    <h3 className="font-semibold">Create your first campaign</h3>
                    <p className="mt-1 max-w-xs text-sm text-muted-foreground">Add a brief, set deliverables, and choose who can apply.</p>
                    <Button asChild className="mt-4"><Link to={newCampaignPath}><Plus className="mr-2 size-4" /> New campaign</Link></Button>
                  </div>
                )}
              </section>

              <section aria-labelledby="workspace-activity-heading" className="workspace-panel">
                <h2 id="workspace-activity-heading" className="border-b p-4 font-semibold sm:p-5">Recent activity</h2>
                {summary.isPending ? <div role="status" aria-label="Loading activity" className="space-y-3 p-5">
                  {[0, 1].map(index => <Skeleton key={index} className="h-10 rounded-lg" />)}
                </div> : summary.isError ? <p className="p-5 text-sm text-muted-foreground">Activity is temporarily unavailable.</p>
                  : activity.length ? <ol className="divide-y">
                    {activity.map((item, index) => (
                      <li key={`${item.created_at}-${item.action}-${index}`} className="flex gap-3 p-4 sm:px-5">
                        <Activity className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium">{item.action}</p>
                          {item.details && <p className="mt-1 break-words text-xs text-muted-foreground">{item.details}</p>}
                          {item.created_at && <time dateTime={item.created_at} className="mt-1 block text-xs text-muted-foreground">{formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}</time>}
                        </div>
                      </li>
                    ))}
                  </ol> : <p className="p-5 text-sm text-muted-foreground">Campaign and application updates will appear here.</p>}
              </section>
            </div>

            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/20 bg-primary/5 p-5">
              <div className="flex items-start gap-3">
                <Search className="mt-1 size-5 shrink-0 text-primary" aria-hidden="true" />
                <div><h2 className="font-semibold">Need the right influencers for a campaign?</h2>
                <p className="mt-1 text-sm text-muted-foreground">Send Dotfluence your brief, budget, and timeline. We’ll quote for a tailored creator shortlist.</p></div>
              </div>
              <Button asChild variant="outline"><Link to="/company/sourcing">Explore managed sourcing <ArrowRight className="ml-2 size-4" /></Link></Button>
            </section>
            <nav aria-label="Workspace tools" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {actions.map(({ title, detail, href, Icon }) => (
                <Link key={href} to={href}
                  className="group flex min-w-0 items-start gap-3 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <span className="workspace-icon"><Icon className="size-4" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{title}</span><span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{detail}</span></span>
                  <ArrowRight className="mt-1 size-4 shrink-0 text-muted-foreground group-hover:text-primary" aria-hidden="true" />
                </Link>
              ))}
            </nav>
          </>
        )}
      </main>
    </div>
  );
}
