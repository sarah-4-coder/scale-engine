import { agencyProfileOptions } from "@/lib/agencyProfile";
import { workspaceDashboardOptions } from "@/lib/workspaceCampaigns";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { useAgencyStats } from "@/hooks/useAgencyStats";
import { 
  Building2, 
  Users, 
  Rocket, 
  Plus, 
  Settings, 
  Inbox, 
  Briefcase,
  Download,
  ArrowRight,
  Wallet,
  Ticket,
  Search,
  type LucideIcon,
} from "lucide-react";
import { exportToCSV } from "@/utils/csvUtils";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import GlobalInbox from "@/components/agency/GlobalInbox";
import GlobalActivityFeed from "@/components/agency/GlobalActivityFeed";

const AgencyDashboard = () => {
  const { brands, setActiveBrandId } = useWorkspace();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("portfolio");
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
    refetch, error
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
      <header className="border-b border-white/10 bg-slate-950">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-7">
          <span className="flex items-center gap-2.5 font-semibold text-white"><Building2 className="size-5 text-violet-400" /> Dotfluence <span className="hidden border-l border-white/15 pl-2.5 text-sm font-normal text-slate-400 sm:inline">Agency workspace</span></span>
          <div className="flex items-center gap-2">
            <NotificationBell workspace />
            <Button variant="ghost" size="sm" onClick={() => navigate("/agency/profile")} aria-label="Agency profile"><Settings className="size-4" /></Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-7 sm:py-8">
        {/* Welcome Header */}
        <div className="relative overflow-hidden rounded-3xl border border-violet-400/20 bg-gradient-to-br from-violet-950/70 via-slate-900 to-slate-950 p-6 sm:p-9">
          <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {agencyProfile?.agency_name || "Agency dashboard"}
            </h1>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300">Manage your client workspaces, creator applications, and campaign activity.</p>
          </div>
            <Button 
                onClick={() => navigate("/company/profile-setup?mode=new")}
                className="bg-violet-600 font-semibold text-white hover:bg-violet-500"
            >
                <Plus className="mr-2 size-4" /> Add client
            </Button>
          </div>
          <div className="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-4">
            {[
              { title: "Creator roster", path: "/agency/roster", Icon: Users },
              { title: "Financial Hub", path: "/agency/finance", Icon: Wallet },
              { title: "Plans & pricing", path: "/agency/pricing", Icon: Ticket },
            ].map(({ title, path, Icon }) => (
              <Button key={path} variant="outline" size="sm" className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                onClick={() => navigate(path)}><Icon className="mr-2 size-4 text-violet-300" />{title}</Button>
            ))}
          </div>
        </div>


        {/* Global Stats Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title="Client workspaces" value={brands.length} icon={Building2} />
          <StatCard title="Total campaigns" value={totalCampaigns} icon={Briefcase} />
          <StatCard title="Active campaigns" value={activeCampaigns} icon={Rocket} />
          <StatCard title="Applications to review" value={pendingApplications} icon={Inbox} highlight={pendingApplications > 0} />
        </div>

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-400/25 bg-violet-400/5 p-5">
          <div className="flex items-start gap-3">
            <Search className="mt-1 size-5 shrink-0 text-violet-300" aria-hidden="true" />
            <div><h2 className="font-semibold text-white">Find the right influencers for a client campaign</h2>
            <p className="mt-1 text-sm text-slate-300">Give Dotfluence the brief. We’ll quote for sourcing and deliver a shortlist for your client.</p></div>
          </div>
          <Button variant="outline" className="border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            onClick={() => navigate("/company/sourcing?from=agency")}>Explore managed sourcing <ArrowRight className="ml-2 size-4" /></Button>
        </section>

        {/* Unified Command Tabs */}
        <Tabs value={tab} onValueChange={setTab} className="space-y-6">
          <TabsList className="grid h-auto w-full grid-cols-3 rounded-xl border border-white/10 bg-slate-900 p-1 sm:w-fit">
            <TabsTrigger value="portfolio" className="rounded-lg px-2 data-[state=active]:bg-violet-600 data-[state=active]:text-white sm:px-6">
               Clients
            </TabsTrigger>
            <TabsTrigger value="crm" className="relative rounded-lg px-2 data-[state=active]:bg-violet-600 data-[state=active]:text-white sm:px-6">
               CRM Inbox
               {pendingApplications > 0 && (
                   <span className="absolute -top-1 -right-1 h-4 w-4 bg-red-500 text-[10px] flex items-center justify-center rounded-full border-2 border-slate-950 font-bold">
                       {pendingApplications}
                   </span>
               )}
            </TabsTrigger>
            <TabsTrigger value="activity" className="rounded-lg px-2 data-[state=active]:bg-violet-600 data-[state=active]:text-white sm:px-6">
               Activity
            </TabsTrigger>
          </TabsList>

          <TabsContent value="portfolio" className="space-y-6">
            <h2 className="text-lg font-semibold text-white">Client workspaces</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {brands.map((brand) => (
                    <BrandCard key={brand.id} brand={brand} onManage={handleManageBrand} onWarm={warmClientWorkspace} />
                ))}
                <AddBrandCard onClick={() => navigate("/company/profile-setup?mode=new")} />
            </div>
          </TabsContent>

          <TabsContent value="crm" className="space-y-4">
            {error && (
              <div className="flex items-center gap-3" role="alert">
                <p>Couldn’t load campaign activity.</p>
                <Button variant="outline" onClick={() => void refetch()}>Try again</Button>
              </div>
            )}
            <div className="bg-slate-900/30 border border-white/5 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-6">
                    <div>
                        <h2 className="text-xl font-bold text-white">Applications Waiting</h2>
                        <p className="text-sm text-slate-500">Fast-track influencer approvals across all clients</p>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={handleExportCRM}
                            className="border-white/10 bg-white/5 text-white hover:bg-white/10"
                            disabled={!inbox || inbox.length === 0}
                        >
                            <Download className="h-4 w-4 mr-2" /> Export CRM CSV
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => { void refetch(); void retryInbox(); }} className="text-slate-400">Refresh</Button>
                    </div>
                </div>
                {inboxLoading ? <p role="status">Loading the agency inbox…</p> : inboxError ? (
                  <Button variant="outline" onClick={() => void retryInbox()}>Couldn’t load the inbox. Retry</Button>
                ) : <GlobalInbox items={inbox} />}
            </div>
          </TabsContent>

          <TabsContent value="activity">
            <div className="bg-slate-900/30 border border-white/5 rounded-2xl p-6">
                 <h2 className="text-xl font-bold text-white mb-6">Recent Status Changes</h2>
                 {activityLoading ? <p role="status">Loading recent activity…</p> : activityError ? (
                   <Button variant="outline" onClick={() => void retryActivity()}>Couldn’t load activity. Retry</Button>
                 ) : <GlobalActivityFeed activities={activities} />}
            </div>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
};

// --- Child Components ---

const StatCard = ({ title, value, icon: Icon, highlight }: { title: string; value: number; icon: LucideIcon; highlight?: boolean }) => (
    <div className={`rounded-2xl border bg-slate-900/70 p-5 ${highlight ? "border-violet-400/40" : "border-white/10"}`}>
        <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-slate-300">{title}</h2>
            <Icon className="size-9 rounded-xl bg-violet-400/10 p-2 text-violet-300" />
        </div>
        <p className="mt-2 text-3xl font-semibold tabular-nums text-white">{value}</p>
    </div>
);

const BrandCard = ({ brand, onManage, onWarm }: {
  brand: { id: string; company_name: string; industry?: string | null; logo_url?: string | null };
  onManage: (brandId: string) => void;
  onWarm: (brandId: string) => void;
}) => (
    <div
        className="bg-slate-900/50 border border-white/10 rounded-2xl overflow-hidden hover:border-purple-500/50 transition-all group"
    >
        <div className="p-6">
            <div className="flex items-center justify-between mb-4">
                <div className="h-14 w-14 bg-white/5 rounded-2xl flex items-center justify-center border border-white/10 group-hover:bg-purple-500/10 group-hover:border-purple-500/30 transition-all">
                    {brand.logo_url ? (
                        <img src={brand.logo_url} alt={brand.company_name} loading="lazy" decoding="async" className="h-full w-full object-contain rounded-2xl" />
                    ) : (
                        <Building2 className="h-8 w-8 text-slate-500 group-hover:text-purple-400" />
                    )}
                </div>
                <div className="h-2 w-2 rounded-full bg-emerald-500" />
            </div>
            <h3 className="text-lg font-bold text-white mb-1">{brand.company_name}</h3>
            <p className="text-slate-500 text-sm mb-4 line-clamp-1">{brand.industry || "General Industry"}</p>
            
            <div className="pt-4 border-t border-white/5 flex gap-3">
                <Button 
                    onPointerEnter={() => onWarm(brand.id)}
                    onFocus={() => onWarm(brand.id)}
                    onClick={() => onManage(brand.id)}
                    className="flex-1 bg-white/5 hover:bg-white/10 text-white border-white/10 h-10"
                >
                    Open workspace <ArrowRight className="ml-2 size-4" />
                </Button>
            </div>
        </div>
    </div>
);

const AddBrandCard = ({ onClick }: { onClick: () => void }) => (
    <button type="button"
        onClick={onClick}
        className="flex min-h-[220px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-white/20 p-6 transition-colors hover:border-violet-400/60 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
    >
        <div className="h-12 w-12 bg-white/5 rounded-full flex items-center justify-center border border-white/10">
            <Plus size={24} className="text-slate-500" />
        </div>
        <div className="text-center">
            <p className="text-sm font-medium text-white">Add client workspace</p>
        </div>
    </button>
);

export default AgencyDashboard;
