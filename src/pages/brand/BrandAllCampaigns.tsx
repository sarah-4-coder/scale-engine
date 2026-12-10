import { CampaignManagementBadges } from "@/components/brand/CampaignManagementBadges";
import { useQuery } from "@tanstack/react-query";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Link, useNavigate } from "react-router-dom";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  BarChart3,
  Eye,
  Users,
  Calendar,
  DollarSign,
  PlusCircle,
  CheckCircle,
  Clock,
} from "lucide-react";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  niches: string[] | null;
  deliverables: string;
  timeline: string;
  base_payout: number;
  status: string | null;
  created_at: string;
  managed_by_dotfluence: boolean | null;
  transfer_request_status: string | null;
  _count?: {
    applicants: number;
    accepted: number;
    completed: number;
  };
}

import { useWorkspace } from "@/contexts/WorkspaceContext";

const CAMPAIGNS_PER_PAGE = 20;

const BrandAllCampaigns = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { activeBrandId, brands, isLoading: workspaceLoading } = useWorkspace();
  const brand = brands.find(item => item.id === activeBrandId);
  const campaignQuery = useQuery({
    queryKey: ["workspace-campaigns", user?.id, activeBrandId],
    enabled: !!user && !!activeBrandId && !workspaceLoading,
    staleTime: 30_000,
    queryFn: async () => {
      if (!activeBrandId) return [];
      const [campaigns, counts] = await Promise.all([
        supabase.from("campaigns")
          .select("id, name, description, niches, deliverables, timeline, base_payout, status, created_at, managed_by_dotfluence, transfer_request_status")
          .eq("brand_id", activeBrandId).or("status.is.null,status.neq.archived").order("created_at", { ascending: false }).returns<Campaign[]>(),
        supabase.rpc("read_workspace_campaign_counts", { workspace_id: activeBrandId }),
      ]);
      if (campaigns.error) throw campaigns.error;
      if (counts.error && counts.error.code !== "PGRST202") throw counts.error;
      const byCampaign = new Map(counts.data?.map(count => [count.campaign_id, count]));
      return (campaigns.data ?? []).map(row => ({ ...row, _count: byCampaign.get(row.id) }));
    },
  });
  const [pageSelection, setPageSelection] = useState<{ workspaceId: string | null; page: number }>();
  const campaigns = campaignQuery.data;
  const campaignCount = campaigns?.length ?? 0;
  const lastPage = Math.max(0, Math.ceil(campaignCount / CAMPAIGNS_PER_PAGE) - 1);
  const page = Math.min(lastPage, pageSelection?.workspaceId === activeBrandId ? pageSelection.page : 0);
  const visibleCampaigns = campaigns?.slice(page * CAMPAIGNS_PER_PAGE, (page + 1) * CAMPAIGNS_PER_PAGE) ?? [];
  const totals = useMemo(() => (campaigns ?? []).reduce((result, campaign) => {
    result.active += Number(campaign.status === "active");
    result.applicants += campaign._count?.applicants ?? 0;
    result.accepted += campaign._count?.accepted ?? 0;
    return result;
  }, { active: 0, applicants: 0, accepted: 0 }), [campaigns]);
  const loading = workspaceLoading || campaignQuery.isLoading;

  if (campaignQuery.isError) return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />
      <main className="space-y-3 p-8 text-center" role="alert">
        <p>Couldn’t load campaigns for this workspace.</p>
        <Button onClick={() => void campaignQuery.refetch()}>Try again</Button>
      </main>
    </div>
  );

  const getStatusColor = (status: string | null) => {
    switch (status) {
      case "active":
        return "bg-green-500/10 text-green-500 border-green-500/30";
      case "completed":
        return "bg-blue-500/10 text-blue-500 border-blue-500/30";
      case "draft":
        return "bg-gray-500/10 text-gray-500 border-gray-500/30";
      default:
        return "bg-yellow-500/10 text-yellow-500 border-yellow-500/30";
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <BrandNavbar />
        <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />

      <main className="workspace-page">
        <div>
          <WorkspacePageHeader className="mb-6" title="Campaigns" context={brand?.company_name}
            description="Track campaign status, creator applications, and deliverables."
            actions={brand?.is_verified && <Button asChild>
              <Link to="/company/campaigns/new"><PlusCircle className="mr-2 size-4" /> Create campaign</Link>
            </Button>}
          />

          {/* Summary Stats */}
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Total Campaigns
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{campaignCount}</p>
              </CardContent>
            </Card>

            <Card className="bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Active Campaigns
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">
                  {totals.active}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Total Applicants
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">
                  {totals.applicants}
                </p>
              </CardContent>
            </Card>

            <Card className="bg-card">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Accepted
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">
                  {totals.accepted}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Campaigns List */}
          {campaignCount === 0 ? (
            <Card className="bg-card">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <BarChart3 className="h-16 w-16 text-muted-foreground mb-4" />
                <h3 className="text-xl font-semibold mb-2">
                  No campaigns yet
                </h3>
                <p className="text-muted-foreground mb-6 text-center">
                  Create your first campaign to start collaborating with
                  influencers
                </p>
                <Button
                  onClick={() => navigate("/company/campaigns/new")}
                  className="bg-primary hover:bg-primary/90"
                >
                  <PlusCircle className="mr-2 h-4 w-4" />
                  Create Campaign
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {visibleCampaigns.map(campaign => (
                  <Card key={campaign.id} className="bg-card hover:border-primary/30 transition-colors">
                    <CardHeader>
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <CardTitle className="text-xl">
                              {campaign.name}
                            </CardTitle>
                            <Badge
                              variant="outline"
                              className={getStatusColor(campaign.status)}
                            >
                              {campaign.status || "draft"}
                            </Badge>
                            <CampaignManagementBadges managed={campaign.managed_by_dotfluence} handover={campaign.transfer_request_status} />
                          </div>
                          <CardDescription className="line-clamp-2">
                            {campaign.description || "No description"}
                          </CardDescription>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-4">
                        <div className="flex items-center gap-2">
                          <Clock className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="text-sm font-medium">
                              {campaign._count?.applicants || 0}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Applicants
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <CheckCircle className="h-4 w-4 text-green-500" />
                          <div>
                            <p className="text-sm font-medium">
                              {campaign._count?.accepted || 0}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Accepted
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <CheckCircle className="h-4 w-4 text-blue-500" />
                          <div>
                            <p className="text-sm font-medium">
                              {campaign._count?.completed || 0}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Completed
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <DollarSign className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="text-sm font-medium">
                              ₹{campaign.base_payout.toLocaleString()}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Payout
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Calendar className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="text-sm font-medium">
                              {new Date(campaign.created_at).toLocaleDateString()}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Created
                            </p>
                          </div>
                        </div>
                      </div>

                      {campaign.niches && campaign.niches.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-4">
                          {campaign.niches.slice(0, 5).map((niche) => (
                            <Badge
                              key={niche}
                              variant="secondary"
                              className="text-xs"
                            >
                              {niche}
                            </Badge>
                          ))}
                          {campaign.niches.length > 5 && (
                            <Badge variant="secondary" className="text-xs">
                              +{campaign.niches.length - 5} more
                            </Badge>
                          )}
                        </div>
                      )}

                      <Button
                        onClick={() =>
                          navigate(`/company/campaigns/${campaign.id}`)
                        }
                        variant="outline"
                        className="w-full"
                      >
                        <Eye className="mr-2 h-4 w-4" />
                        View Campaign Details
                      </Button>
                    </CardContent>
                  </Card>
              ))}
              {lastPage > 0 && (
                <nav aria-label="Campaign pages" className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-sm text-muted-foreground">
                    Showing {page * CAMPAIGNS_PER_PAGE + 1}–{Math.min(campaignCount, (page + 1) * CAMPAIGNS_PER_PAGE)} of {campaignCount} campaigns
                  </p>
                  <div className="flex gap-2">
                    <Button variant="outline" disabled={page === 0} onClick={() => setPageSelection({ workspaceId: activeBrandId, page: page - 1 })}>Previous</Button>
                    <Button variant="outline" disabled={page === lastPage} onClick={() => setPageSelection({ workspaceId: activeBrandId, page: page + 1 })}>Next</Button>
                  </div>
                </nav>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default BrandAllCampaigns;