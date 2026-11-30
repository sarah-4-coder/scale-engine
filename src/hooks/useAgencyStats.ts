import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const inboxStatuses = ["applied", "pending", "influencer_negotiated", "content_posted"];
const activityColumns = "id, campaign_id, influencer_id, status, requested_payout, posted_link, created_at, campaigns!inner(name, brand_id, base_payout), influencer_profiles(full_name, instagram_handle, profile_image_url)";

export const useAgencyStats = (tab: string) => {
  const { user } = useAuth();
  const { brands, isLoading: workspaceLoading } = useWorkspace();
  const brandIds = useMemo(() => brands.map(brand => brand.id).sort(), [brands]);
  const query = useQuery({
    queryKey: ["agency-summary", user?.id, brandIds],
    enabled: !!user && !workspaceLoading && brandIds.length > 0,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("read_agency_campaign_summary", { workspace_ids: brandIds })
        .abortSignal(signal).single();
      if (error) throw error;
      return data;
    },
  });
  const activity = useQuery({
    queryKey: ["agency-activity", user?.id, brandIds],
    enabled: tab === "activity" && !!user && !workspaceLoading && brandIds.length > 0,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("campaign_influencers")
        .select("id, status, created_at, campaigns!inner(name, brand_id), influencer_profiles(full_name, profile_image_url)")
        .in("campaigns.brand_id", brandIds).order("created_at", { ascending: false }).limit(10).abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });
  const inbox = useQuery({
    queryKey: ["agency-inbox", user?.id, brandIds],
    enabled: tab === "crm" && !!user && !workspaceLoading && brandIds.length > 0,
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("campaign_influencers").select(activityColumns)
        .in("campaigns.brand_id", brandIds).in("status", inboxStatuses)
        .order("created_at", { ascending: false }).limit(100).abortSignal(signal);
      if (error) throw error;
      return data ?? [];
    },
  });

  return {
    totalCampaigns: query.data?.campaigns ?? 0,
    totalInfluencers: query.data?.creators ?? 0,
    activeCampaigns: query.data?.active ?? 0,
    pendingApplications: query.data?.pending ?? 0,
    inbox: inbox.data ?? [],
    inboxLoading: inbox.isLoading,
    inboxError: inbox.error,
    retryInbox: inbox.refetch,
    activities: (activity.data ?? []).map(row => ({
      id: row.id,
      type: "application",
      brandName: brands.find(brand => brand.id === row.campaigns?.brand_id)?.company_name,
      campaignName: row.campaigns?.name ?? "Campaign",
      influencerName: row.influencer_profiles?.full_name ?? "Creator",
      avatar_url: row.influencer_profiles?.profile_image_url,
      status: row.status,
      timestamp: row.created_at,
    })),
    activityLoading: activity.isLoading,
    activityError: activity.error,
    retryActivity: activity.refetch,
    isLoading: workspaceLoading || query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
};
