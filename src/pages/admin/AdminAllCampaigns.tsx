import { ManagedCampaignRequests } from "@/components/admin/ManagedCampaignRequests";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { AlertCircle, User, Plus, Search, Briefcase, Building2, Users as UsersIcon, Clock, ArrowLeft, ArrowRight, ArrowUpRight, Shield } from "lucide-react";
import AdminNavbar from "@/components/adminNavbar";

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  niches: string[] | null;
  timeline: string;
  base_payout: number;
  managed_by_dotfluence: boolean;
  transfer_request_status: string | null;
  status: string | null;
  brand_id: string;
}

interface Brand { id: string; company_name: string | null; agency_id: string | null }
interface Agency { id: string; agency_name: string | null }

function ActiveCount({ campaigns }: { campaigns: Campaign[] }) {
  const count = campaigns.filter(campaign => campaign.status === "active").length;
  return <span className="shrink-0 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-400">{count} active</span>;
}

const AdminAllCampaigns = () => {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [search, setSearch] = useState("");

  const fetchCampaigns = async () => {
    setLoadError(false);
    const [campaignResult, brandResult, agencyResult] = await Promise.all([
      supabase.from("campaigns")
        .select("id, name, description, niches, timeline, base_payout, managed_by_dotfluence, transfer_request_status, status, brand_id")
        .order("created_at", { ascending: false }),
      supabase.from("brand_profiles").select("id, company_name, agency_id").order("company_name"),
      supabase.from("agency_profiles").select("id, agency_name").order("agency_name"),
    ]);

    setLoading(false);
    if (campaignResult.error || brandResult.error || agencyResult.error) {
      setLoadError(true);
      return;
    }

    setCampaigns(campaignResult.data ?? []);
    setBrands(brandResult.data ?? []);
    setAgencies(agencyResult.data ?? []);
  };

  useEffect(() => {
    fetchCampaigns();
  }, []);

  const brandsById = useMemo(() => new Map(brands.map(brand => [brand.id, brand])), [brands]);
  const campaignsByBrand = useMemo(() => {
    const byBrand = new Map<string, Campaign[]>();
    for (const campaign of campaigns) {
      const group = byBrand.get(campaign.brand_id) ?? [];
      group.push(campaign);
      byBrand.set(campaign.brand_id, group);
    }
    return byBrand;
  }, [campaigns]);
  const brandCampaigns = (brand: Brand) => campaignsByBrand.get(brand.id) ?? [];
  const brandName = (brand: Brand) => brand.company_name || "Unnamed brand";
  const agencyName = (agency: Agency) => agency.agency_name || "Unnamed agency";
  const agencyClients = (agency: Agency) => brands.filter(brand => brand.agency_id === agency.id);
  const selectedBrand = brandsById.get(params.get("brand") ?? "");
  const selectedAgency = agencies.find(agency => agency.id === (selectedBrand?.agency_id ?? params.get("agency")));
  const isWorkspaceOpen = Boolean(selectedBrand || selectedAgency || params.has("unassigned"));
  const unassigned = campaigns.filter(campaign => !brandsById.has(campaign.brand_id));
  const view = params.get("view");
  const globalView = ["managed", "handover", "archived", "requests"].includes(view ?? "");
  const directory = globalView ? campaigns.filter(campaign => view === "archived" ? campaign.status === "archived"
    : campaign.status !== "archived" && (view === "managed" ? campaign.managed_by_dotfluence : view === "handover" && ["pending", "accepted"].includes(campaign.transfer_request_status ?? "")))
    : selectedBrand ? brandCampaigns(selectedBrand)
    : selectedAgency ? agencyClients(selectedAgency).flatMap(brandCampaigns) : unassigned;
  const term = search.trim().toLowerCase();
  const matches = (...values: string[]) => !term || values.some(value => value.toLowerCase().includes(term));
  const campaignOwner = (campaign: Campaign) => brandsById.get(campaign.brand_id)?.company_name || "Workspace unavailable";
  const visibleCampaigns = directory.filter(campaign => (view === "archived" || campaign.status !== "archived") && matches(campaign.name, campaignOwner(campaign)));
  const pendingHandovers = visibleCampaigns.filter(c => c.transfer_request_status === "pending");
  const regularCampaigns = visibleCampaigns.filter(c => c.transfer_request_status !== "pending");
  const matchesBrand = (brand: Brand) => matches(brandName(brand), ...brandCampaigns(brand).map(campaign => campaign.name));
  const listedAgencies = agencies.filter(agency => matches(agencyName(agency)) || agencyClients(agency).some(matchesBrand));
  const directBrands = brands.filter(brand => !brand.agency_id && matchesBrand(brand));
  const openWorkspace = (next: Record<string, string>) => {
    setSearch("");
    setParams(next);
  };
  const showBrand = (brand: Brand) => {
    const ownedCampaigns = brandCampaigns(brand);
    const active = ownedCampaigns.filter(campaign => campaign.status === "active");
    return (
      <div key={brand.id} className="min-w-0 rounded-lg border border-border/60 bg-background/40 p-3">
        <button type="button" onClick={() => openWorkspace({ brand: brand.id })} className="flex w-full items-center gap-2 text-left text-sm hover:text-primary">
          <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words font-medium">{brandName(brand)}</span>
          <ActiveCount campaigns={ownedCampaigns} />
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </button>
        {active.length > 0 && <ul className="mt-2 space-y-1 pl-6 text-xs text-muted-foreground">
          {active.slice(0, 3).map(campaign => (
            <li key={campaign.id}><Link className="break-words hover:text-primary hover:underline" to={`/admin/campaigns/${campaign.id}`}>{campaign.name}</Link>{campaign.managed_by_dotfluence && <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-primary">Dotfluence managed</span>}</li>
          ))}
          {active.length > 3 && <li>+{active.length - 3} more active</li>}
        </ul>}
      </div>
    );
  };

  const handleAcceptTransfer = async (campaignId: string) => {
    // @ts-ignore
    const { error } = await supabase
      .from('campaigns')
      .update({ 
        managed_by_dotfluence: true, 
        transfer_request_status: 'accepted' 
      })
      .eq('id', campaignId).eq("transfer_request_status", "pending").or("status.is.null,status.neq.archived").select("id").single();
    
    if (error) {
      toast.error("Failed to accept transfer.");
      return;
    }
    toast.success("Campaign is now Managed by DotFluence.");
    fetchCampaigns();
  };

  const handleRejectTransfer = async (campaignId: string) => {
    // @ts-ignore
    const { error } = await supabase
      .from('campaigns')
      .update({ 
        transfer_request_status: 'rejected' 
      })
      .eq('id', campaignId);
      
    if (error) {
      toast.error("Failed to reject transfer.");
      return;
    }
    toast.success("Transfer request rejected.");
    fetchCampaigns();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />

      <main className="container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
            <div>
              {isWorkspaceOpen && <Button variant="ghost" size="sm" className="-ml-2 mb-2" onClick={() => openWorkspace({})}><ArrowLeft className="mr-2 size-4" /> Workspaces</Button>}
              <h1 className="text-3xl font-bold tracking-tight">{selectedBrand ? brandName(selectedBrand) : selectedAgency ? agencyName(selectedAgency) : isWorkspaceOpen ? "Unassigned campaigns" : "Campaign Oversight"}</h1>
              {selectedBrand && selectedAgency && <button type="button" className="mt-1 text-sm text-muted-foreground hover:text-primary hover:underline" onClick={() => openWorkspace({ agency: selectedAgency.id })}>{agencyName(selectedAgency)}</button>}
              {!isWorkspaceOpen && <p className="mt-1 text-muted-foreground">Open an agency or brand to manage its campaigns.</p>}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <input 
                  type="text" 
                  placeholder="Search campaign, brand, or agency"
                  aria-label="Search campaign, brand, or agency"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  className="pl-9 pr-4 h-10 rounded-full bg-card/50 border-border/50 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 w-64"
                />
              </div>
              <Button onClick={() => navigate("/admin/campaigns/new")} className="rounded-full shadow-lg shadow-primary/20">
                <Plus className="mr-2 h-4 w-4" /> New Campaign
              </Button>
            </div>
          </div>

          <nav aria-label="Campaign oversight views" className="mb-6 flex flex-wrap gap-2">
            <Button variant={!globalView ? "secondary" : "ghost"} aria-current={!globalView ? "page" : undefined} onClick={() => openWorkspace({})}>Workspaces</Button>
            <Button variant={view === "handover" ? "secondary" : "ghost"} aria-current={view === "handover" ? "page" : undefined} onClick={() => openWorkspace({ view: "handover" })}>Handovers <span className="ml-2 text-muted-foreground">{campaigns.filter(c => c.status !== "archived" && c.transfer_request_status === "pending").length} pending</span></Button>
            <Button variant={view === "managed" ? "secondary" : "ghost"} onClick={() => openWorkspace({ view: "managed" })}>Dotfluence managed</Button>
            <Button variant={view === "requests" ? "secondary" : "ghost"} onClick={() => openWorkspace({ view: "requests" })}>Change requests</Button>
            <Button variant={view === "archived" ? "secondary" : "ghost"} aria-current={view === "archived" ? "page" : undefined} onClick={() => openWorkspace({ view: "archived" })}>Archived</Button>
          </nav>
          {view === "requests" && <ManagedCampaignRequests onReviewed={() => void fetchCampaigns()} />}
          {loadError && (
            <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
              <p>Couldn’t load campaigns.</p>
              <Button variant="outline" onClick={() => void fetchCampaigns()}>Retry</Button>
            </div>
          )}

          {!globalView && !isWorkspaceOpen && !loadError && (
            <div className="space-y-8">
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-xl font-semibold"><UsersIcon className="size-5 text-primary" /> Agencies</h2>
                {listedAgencies.length === 0 && <p className="text-sm text-muted-foreground">No agencies found.</p>}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {listedAgencies.map(agency => {
                    const clients = agencyClients(agency);
                    return (
                      <Card key={agency.id} className="min-w-0">
                        <CardHeader className="pb-4">
                          <button type="button" className="flex w-full items-center gap-2 text-left hover:text-primary" onClick={() => openWorkspace({ agency: agency.id })}>
                            <span className="min-w-0 flex-1 break-words text-lg font-semibold">{agencyName(agency)}</span>
                            <ActiveCount campaigns={clients.flatMap(brandCampaigns)} />
                            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                          </button>
                        </CardHeader>
                        <CardContent className="space-y-2">
                          <p className="text-xs font-medium text-muted-foreground">{clients.length} {clients.length === 1 ? "client brand" : "client brands"}</p>
                          {clients.map(showBrand)}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-xl font-semibold"><Building2 className="size-5 text-primary" /> Direct brands</h2>
                {directBrands.length === 0 && <p className="text-sm text-muted-foreground">No direct brands found.</p>}
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{directBrands.map(showBrand)}</div>
              </section>
              {unassigned.length > 0 && <Button variant="outline" onClick={() => openWorkspace({ unassigned: "1" })}>Unassigned campaigns ({unassigned.length})</Button>}
            </div>
          )}
          {selectedAgency && !selectedBrand && (
            <section className="mb-8 space-y-3">
              <h2 className="text-xl font-semibold">Client brands</h2>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{agencyClients(selectedAgency).map(showBrand)}</div>
            </section>
          )}

          {/* Pending Handovers Alert Card */}
          {(isWorkspaceOpen || globalView) && pendingHandovers.length > 0 && (
            <div className="mb-10">
              <div className="flex items-center gap-2 mb-4">
                <div className="p-1 rounded-md bg-orange-500/20">
                  <AlertCircle className="h-5 w-5 text-orange-500" />
                </div>
                <h2 className="text-xl font-bold text-orange-500">
                  Pending Handover Requests
                </h2>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {pendingHandovers.map((campaign) => (
                  <Card key={campaign.id} className="border-orange-500/30 bg-orange-500/5 backdrop-blur-xl">
                    <CardHeader className="pb-3 text-orange-700">
                      <CardTitle className="text-lg">{campaign.name}</CardTitle>
                      <CardDescription>{campaignOwner(campaign)}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <p className="text-sm text-orange-600/80 mb-6">
                        The brand has formally requested DotFluence Admins to manage this campaign. Accepting will grant you full execution control.
                      </p>
                      <div className="flex gap-3 mt-auto">
                        <Button 
                          onClick={() => handleAcceptTransfer(campaign.id)} 
                          className="flex-1 bg-orange-500 hover:bg-orange-600 text-white rounded-xl"
                        >
                          Accept Transfer
                        </Button>
                        <Button 
                          variant="outline" 
                          onClick={() => handleRejectTransfer(campaign.id)}
                          className="border-orange-200 text-orange-700 hover:bg-orange-100 rounded-xl"
                        >
                          Reject Request
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* Regular Campaigns List */}
          {view !== "requests" && (isWorkspaceOpen || globalView) && <div className="space-y-6">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <Briefcase className="h-5 w-5 text-primary" />
              {view === "handover" ? "Accepted handovers" : view === "archived" ? "Archived campaigns" : view === "managed" ? "Dotfluence-managed campaigns" : "Campaigns"} <ActiveCount campaigns={visibleCampaigns} />
            </h2>

            {!loadError && visibleCampaigns.length === 0 && (
              <Card className="bg-card/30 border-dashed border-border/50 py-12 flex flex-col items-center justify-center">
                <Briefcase className="h-12 w-12 text-muted-foreground/30 mb-4" />
                <p className="text-muted-foreground">{term ? "No campaigns match your search." : "No campaigns in this workspace yet."}</p>
              </Card>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {regularCampaigns.map((campaign) => (
                <Card key={campaign.id} className="bg-card/40 backdrop-blur-md border-border/50 hover:border-primary/30 transition-all hover:translate-y-[-2px] group flex flex-col h-full overflow-hidden">
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
                    <div className="space-y-1">
                      <CardTitle className="text-xl font-bold group-hover:text-primary transition-colors">
                        {campaign.name}
                      </CardTitle>
                      <CardDescription>{campaignOwner(campaign)}</CardDescription>
                      {campaign.managed_by_dotfluence && <span className="inline-block rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">Dotfluence managed</span>}
                      {campaign.transfer_request_status === "accepted" && <span className="inline-block rounded-md bg-primary/10 px-2 py-1 text-xs font-medium text-primary">Accepted handover</span>}
                      {campaign.status && <span className="block text-xs capitalize text-muted-foreground">{campaign.status}</span>}
                      <div className="flex flex-wrap gap-1 mt-1">
                        {campaign.niches?.slice(0, 2).map((niche) => (
                          <span key={niche} className="text-[10px] px-2 py-0.5 rounded-full bg-muted border border-border/50">
                            {niche}
                          </span>
                        ))}
                      </div>
                    </div>
                    {campaign.managed_by_dotfluence ? (
                      <div className="h-8 w-8 rounded-full bg-blue-500/10 border border-blue-500/30 flex items-center justify-center" title="DotFluence Managed">
                        <Shield className="h-4 w-4 text-blue-500" />
                      </div>
                    ) : (
                       <div className="h-8 w-8 rounded-full bg-muted border border-border/50 flex items-center justify-center" title="Self Managed">
                        <User className="h-4 w-4 text-muted-foreground" />
                      </div>
                    )}
                  </CardHeader>

                  <CardContent className="flex-1 flex flex-col">
                    <div className="space-y-4 mb-6 flex-1">
                       <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Clock className="h-4 w-4" />
                        <span>Timeline: {campaign.timeline}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                        <ArrowUpRight className="h-4 w-4 text-primary" />
                        <span>Budget: ₹{campaign.base_payout.toLocaleString()}</span>
                      </div>
                      <p className="text-sm line-clamp-2 text-muted-foreground/80 italic">
                        "{campaign.description?.substring(0, 100) || "No description provided."}..."
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-4 border-t border-border/30 mt-auto">
                      <Button
                        variant="soft"
                        className="bg-primary/10 hover:bg-primary/20 text-primary border-none rounded-xl text-xs h-10 px-2"
                        onClick={() => navigate(`/admin/campaigns/${campaign.id}/applied`)}
                      >
                        <UsersIcon className="mr-1.5 h-3.5 w-3.5" />
                        Applications
                      </Button>

                      <Button
                        variant="outline"
                        className="rounded-xl border-border/50 text-xs h-10 px-2"
                        onClick={() => navigate(`/admin/campaigns/${campaign.id}`)}
                      >
                        Details
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>}
        </motion.div>
      </main>
    </div>
  );
};

export default AdminAllCampaigns;
