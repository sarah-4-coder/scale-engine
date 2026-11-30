import { queryOptions } from "@tanstack/react-query";
import { readCreatorContacts } from "@/lib/creatorContacts";
import { supabase } from "@/integrations/supabase/client";

export function campaignHandoverLocked(campaign?: {
  managed_by_dotfluence?: boolean | null;
  transfer_request_status?: string | null;
} | null) {
  return campaign?.managed_by_dotfluence === true || campaign?.transfer_request_status === "pending";
}

export async function assignWorkspaceCreators(
  campaignId: string,
  selection: { creator_ids: string[] } | { roster_phones: string[]; roster_handles?: string[] },
) {
  const { data, error } = await supabase.rpc("add_workspace_campaign_creators", {
    target_campaign: campaignId,
    ...selection,
  }).single();
  if (error?.code === "PGRST202") throw new Error("Roster assignment is awaiting the workspace database update.");
  if (error) throw new Error(error.message);
  return data;
}

export function describeWorkspaceAssignment(data: Awaited<ReturnType<typeof assignWorkspaceCreators>>) {
  return [
    data.added + " added",
    data.already_added ? data.already_added + " already in this campaign" : "",
    data.unmatched ? data.unmatched + " couldn’t be matched to an eligible Dotfluence account. Check the phone number and Instagram handle, or share the campaign invite." : "",
  ].filter(Boolean).join(" · ");
}

export async function readWorkspaceCampaign(workspaceId: string, campaignId: string) {
  const { data: campaign, error } = await supabase.from("campaigns")
    .select("*, brand_profiles!brand_id(company_name, work_email, is_verified, logo_url)")
    .eq("id", campaignId).eq("brand_id", workspaceId).maybeSingle();
  if (error) throw error;
  if (!campaign) return null;

  const [applications, contracts] = await Promise.all([
    supabase.from("campaign_influencers")
      .select("*, influencer_profiles(id, user_id, full_name, instagram_handle, followers_count, niches, city, state, gender, profile_image_url)")
      .eq("campaign_id", campaignId).order("created_at", { ascending: false }),
    supabase.from("contracts").select("influencer_id, contract_text, status, signed_at")
      .eq("campaign_id", campaignId),
  ]);
  if (applications.error) throw applications.error;
  const rows = applications.data ?? [];
  const contacts = await readCreatorContacts({
    creatorIds: rows.map(row => row.influencer_profiles?.id).filter((id): id is string => !!id),
    campaignId,
  }).catch(() => []);
  const phones = new Map(contacts.map(contact => [contact.id, contact.phone_number]));
  const agreements = new Map<string, NonNullable<typeof contracts.data>>();
  for (const contract of contracts.data ?? []) {
    const bucket = agreements.get(contract.influencer_id) ?? [];
    bucket.push(contract);
    agreements.set(contract.influencer_id, bucket);
  }

  return {
    campaign,
    applications: rows.map(row => ({
      ...row,
      influencer_profiles: {
        ...row.influencer_profiles,
        phone_number: phones.get(row.influencer_profiles?.id ?? "") ?? null,
      },
      contracts: agreements.get(row.influencer_profiles?.id ?? "")
        ?? agreements.get(row.influencer_profiles?.user_id ?? "") ?? [],
    })),
  };
}

type WorkspaceActivity = { action: string; details: string; created_at: string | null };

export function workspaceDashboardOptions(userId: string, workspaceId: string) {
  return queryOptions({
    queryKey: ["brand-dashboard", userId, workspaceId],
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("read_workspace_dashboard", { workspace_id: workspaceId })
        .abortSignal(signal).single();
      if (error) throw error;
      return {
        campaignCount: data.campaign_count,
        activeCampaigns: data.active_campaigns,
        totalApplicants: data.total_applicants,
        acceptedInfluencers: data.accepted_influencers,
        recentActivities: data.recent_activity as WorkspaceActivity[],
      };
    },
  });
}
