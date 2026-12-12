import { useCampaignPublishingAccess } from "@/components/brand/CampaignPublishingPlans";
import { agencyProfileOptions } from "@/lib/agencyProfile";
import { workspaceDashboardOptions } from "@/lib/workspaceCampaigns";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import { PaymentActionsPanel } from "@/components/brand/PaymentActionsPanel";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { useAgencyStats } from "@/hooks/useAgencyStats";
import { 
  Building2, 
  Users, 
  Rocket, 
  Plus, 
  Inbox, 
  Briefcase,
  Download,
  ArrowRight,
  Search,
  type LucideIcon,
} from "lucide-react";
import { exportToCSV } from "@/utils/csvUtils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link, useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GlobalInbox from "@/components/agency/GlobalInbox";
import GlobalActivityFeed from "@/components/agency/GlobalActivityFeed";

const AgencyDashboard = () => {
  const { brands, setActiveBrandId, isLoading, error: workspaceError, fetchWorkspaces } = useWorkspace();
  const { user } = useAuth();
  const publishing = useCampaignPublishingAccess(brands[0]?.id ?? null, user?.id, true);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("portfolio");
  const [clientSearch, setClientSearch] = useState("");
  const clientSearchTerm = clientSearch.trim().toLocaleLowerCase();
  const visibleClients = brands.filter(brand => [brand.company_name, brand.industry]
    .some(value => value?.toLocaleLowerCase().includes(clientSearchTerm)));
  const { 
    totalCampaigns, 
    activeCampaigns, 
    pendingApplications, 
    inbox,
    inboxLoading,
    inboxError,
    retryInbox,
    activities, 
    activityLoading, activityError, retryActivity,
    refetch, error, isLoading: statsLoading
  } = useAgencyStats(tab);

  const { data: agencyProfile } = useQuery({
    ...agencyProfileOptions(user?.id ?? ""),
    enabled: !!user?.id,
  });

  function warmClientWorkspace(brandId: string) {
    if (!user?.id) return;
    void import("@/pages/brand/BrandDashboard");
    void queryClient.prefetchQuery(workspaceDashboardOptions(user.id, brandId));
  }

  const handleManageBrand = (brandId: string) => {
    warmClientWorkspace(brandId);
    setActiveBrandId(brandId);
    navigate("/company/dashboard");
  };

  const handleExportCRM = () => {
    if (!inbox || inbox.length === 0) return;

    const exportData = inbox.map(item => ({
      campaign_name: item.campaigns?.name || 'N/A',
      influencer_name: item.influencer_profiles?.full_name || 'N/A',
      influencer_phone: 'N/A',
      instagram_handle: item.influencer_profiles?.instagram_handle || 'N/A',
      status: item.status?.replace('_', ' ').toUpperCase() || 'N/A',
      posted_link: item.posted_link ? (item.posted_link[0]?.split(': ')[1] || item.posted_link[0]) : 'None',
      payout: item.campaigns?.base_payout ?? 0,
      created_at: new Date(item.created_at).toLocaleDateString()
    }));

    const exportColumns = [
      { key: 'campaign_name', header: 'Campaign Name' },
      { key: 'influencer_name', header: 'Influencer Name' },
      { key: 'influencer_phone', header: 'Phone Number' },
      { key: 'instagram_handle', header: 'Instagram' },
      { key: 'status', header: 'Status' },
      { key: 'posted_link', header: 'Content Link' },
      { key: 'payout', header: 'Payout (INR)' },
      { key: 'created_at', header: 'Applied On' },
    ];

    exportToCSV(exportData, 'Agency_CRM_Export', exportColumns);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <BrandNavbar agencyView />
      <main className="workspace-page space-y-6">
        {publishing.query.data && !publishing.canPublish && (
          <aside className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
            <div><p className="font-semibold">Your agency’s free campaign has been used</p>
              <p className="text-sm text-muted-foreground">{publishing.query.data.pending_plan ? "Check the status of your publishing payment." : "Choose a campaign pass or monthly access to publish again."}</p></div>
            <Button asChild><Link to="/agency/pricing">{publishing.query.data.pending_plan ? "Check payment" : "View publishing plans"}</Link></Button>
          </aside>
        )}
        <WorkspacePageHeader className="border-violet-400/20 from-violet-950/70 via-slate-900 to-slate-950"
          context="Agency workspace"
          title={agencyProfile?.agency_name || "Agency overview"}
          description="Manage client workspaces and review creator applications across campaigns."
          actions={<>
            <Button variant="outline" className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => setTab("crm")}><Inbox className="mr-2 size-4" /> Review applications</Button>
            <Button asChild className="bg-violet-600 text-white hover:bg-violet-500"><Link to="/company/profile-setup?mode=new"><Plus className="mr-2 size-4" /> Add client</Link></Button>
          </>}
        />
        <PaymentActionsPanel workspace={null} />
        <section aria-label="Agency metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard title="Applications to review" value={error || statsLoading ? undefined : pendingApplications} icon={Inbox} />
          <StatCard title="Client workspaces" value={isLoading || workspaceError ? undefined : brands.length} icon={Building2} />
          <StatCard title="Active campaigns" value={error || statsLoading ? undefined : activeCampaigns} icon={Rocket} />
          <StatCard title="Total campaigns" value={error || statsLoading ? undefined : totalCampaigns} icon={Briefcase} />
        </section>
        {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>Couldn’t load agency metrics.</p>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
        </div>}

        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
          <TabsList aria-label="Agency dashboard views" className="grid h-auto w-full grid-cols-3 rounded-xl border border-white/10 bg-slate-900 p-1 sm:w-fit">
            <TabsTrigger value="portfolio" className="min-h-9 px-2 sm:px-5 data-[state=active]:bg-violet-600 data-[state=active]:text-white">Clients</TabsTrigger>
            <TabsTrigger value="crm" className="min-h-9 gap-1.5 px-2 sm:px-5 data-[state=active]:bg-violet-600 data-[state=active]:text-white">
              Applications
              {pendingApplications > 0 && <span className="rounded-full bg-red-500 px-1.5 text-xs tabular-nums text-white">{pendingApplications}</span>}
            </TabsTrigger>
            <TabsTrigger value="activity" className="min-h-9 px-2 sm:px-5 data-[state=active]:bg-violet-600 data-[state=active]:text-white">Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="portfolio" className="workspace-panel overflow-hidden border-white/10 bg-slate-900/50">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-4 sm:px-6">
              <div>
                <h2 className="font-semibold">Client workspaces</h2>
                <p className="mt-1 text-sm text-muted-foreground">Open a workspace to manage its campaigns and payments.</p>
              </div>
              {brands.length > 0 && <div className="relative w-full sm:w-56">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input aria-label="Search client workspaces" placeholder="Search clients" className="pl-9"
                  type="search" value={clientSearch} onChange={event => setClientSearch(event.target.value)} />
              </div>}
            </div>
            {isLoading ? <p role="status" className="p-6 text-sm text-muted-foreground">Loading clients…</p> : workspaceError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 p-6 text-sm">
                <p>Couldn’t load client workspaces.</p>
                <Button variant="outline" onClick={() => void fetchWorkspaces()}>Retry</Button>
              </div>
            ) : visibleClients.length ? (
              <ul className="divide-y">
                {visibleClients.map(brand => <BrandRow key={brand.id} brand={brand} onManage={handleManageBrand} onWarm={warmClientWorkspace} />)}
              </ul>
            ) : brands.length ? (
              <p role="status" className="p-6 text-sm text-muted-foreground">No clients match your search.</p>
            ) : (
              <div className="grid justify-items-center gap-3 px-5 py-10 text-center">
                <span className="workspace-icon bg-violet-400/10 text-violet-300"><Building2 className="size-4" aria-hidden="true" /></span>
                <h3 className="font-semibold">Add your first client</h3>
                <Button size="sm" variant="outline" asChild><Link to="/company/profile-setup?mode=new">Add client workspace</Link></Button>
              </div>
            )}
          </TabsContent>
          <TabsContent value="crm">
            <div className="workspace-panel border-white/5 bg-slate-900/30 p-4 sm:p-6">
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-semibold">Applications awaiting review</h2>
                        <p className="text-sm text-muted-foreground">Review creator applications across client campaigns</p>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={handleExportCRM}

                            disabled={!inbox || inbox.length === 0}
                        >
                            <Download className="h-4 w-4 mr-2" /> Export CRM CSV
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => { void refetch(); void retryInbox(); }}>Refresh</Button>
                    </div>
                </div>
                {inboxLoading ? <p role="status">Loading the agency inbox…</p> : inboxError ? (
                  <Button variant="outline" onClick={() => void retryInbox()}>Couldn’t load the inbox. Retry</Button>
                ) : <GlobalInbox items={inbox} />}
            </div>
          </TabsContent>

          <TabsContent value="activity">
            <div className="workspace-panel border-white/5 bg-slate-900/30 p-4 sm:p-6">
                 <h2 className="text-lg font-semibold mb-6">Recent status changes</h2>
                 {activityLoading ? <p role="status">Loading recent activity…</p> : activityError ? (
                   <Button variant="outline" onClick={() => void retryActivity()}>Couldn’t load activity. Retry</Button>
                 ) : <GlobalActivityFeed activities={activities} />}
            </div>
          </TabsContent>
        </Tabs>
        <section className="workspace-panel flex flex-wrap items-center justify-between gap-4 border-violet-400/25 bg-violet-400/5 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="workspace-icon bg-violet-400/10 text-violet-300"><Search className="size-4" aria-hidden="true" /></span>
            <div>
              <h2 className="font-semibold">Managed sourcing</h2>
              <p className="mt-1 text-sm text-muted-foreground">Send Dotfluence a client brief for a tailored creator shortlist.</p>
            </div>
          </div>
          <Button variant="outline" asChild><Link to="/company/sourcing?from=agency">Explore sourcing <ArrowRight className="ml-2 size-4" /></Link></Button>
        </section>
      </main>
    </div>
  );
};

const StatCard = ({ title, value, icon: Icon }: { title: string; value?: number; icon: LucideIcon }) => (
  <article className="workspace-panel border-white/10 bg-slate-900/70 p-4 sm:p-5">
    <div className="flex items-start justify-between gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <span className="workspace-icon bg-violet-400/10 text-violet-300"><Icon className="size-4" aria-hidden="true" /></span>
    </div>
    <p className="mt-2 text-3xl font-semibold tabular-nums">{value?.toLocaleString("en-IN") ?? "—"}</p>
  </article>
);

const BrandRow = ({ brand, onManage, onWarm }: {
  brand: { id: string; company_name: string; industry?: string | null; logo_url?: string | null; is_verified?: boolean | null };
  onManage: (brandId: string) => void;
  onWarm: (brandId: string) => void;
}) => (
  <li>
    <button type="button"
      onPointerEnter={() => onWarm(brand.id)}
      onFocus={() => onWarm(brand.id)}
      onClick={() => onManage(brand.id)}
      className="flex w-full items-center gap-3 px-4 py-4 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6"
    >
      <span className="workspace-icon size-11 overflow-hidden bg-white/5 text-slate-400">
        {brand.logo_url ? <img src={brand.logo_url} alt="" loading="lazy" decoding="async" className="size-full object-contain" /> : <Building2 className="size-5" aria-hidden="true" />}
      </span>
      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold">{brand.company_name}</span>
          {brand.industry && <span className="mt-1 block break-words text-xs text-muted-foreground">{brand.industry}</span>}
        </span>
        <Badge variant="outline" className={brand.is_verified ? "border-emerald-500/30 text-emerald-400" : "border-amber-500/30 text-amber-400"}>
          {brand.is_verified ? "Verified" : "Pending verification"}
        </Badge>
      </span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  </li>
);

export default AgencyDashboard;
