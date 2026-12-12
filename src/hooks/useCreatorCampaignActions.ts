import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import { creatorApplicationStatus } from "@/lib/creatorApplicationStatus";

type Application = {
  campaign_id: string;
  status: string;
  funding_status?: string | null;
  barter_delivery_status?: string | null;
  campaigns: { type?: string | null; status?: string | null } | null;
};

const actions: Record<string, { label: string; section: string }> = {
  shortlisted: { label: "Review offer", section: "offer" },
  admin_negotiated: { label: "Respond to offer", section: "offer" },
  accepted: { label: "Review next step", section: "next-action" },
  content_rejected: { label: "Revise content", section: "content" },
  product_sent: { label: "Review delivery", section: "next-action" },
};

export function useCreatorCampaignActions(influencerId: string, applications: Application[]) {
  const needsAgreements = applications.some(({ status }) => status === "accepted" || status === "product_sent");
  const { data: agreements } = useQuery({
    queryKey: ["creator-agreement-status", influencerId],
    enabled: !!influencerId && needsAgreements,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts")
        .select("campaign_id, status").eq("influencer_id", influencerId);
      if (error) throw error;
      return data;
    },
  });

  return (application: Application) => {
    // Nothing to do on a campaign the brand closed, or once the creator is paid.
    if (creatorApplicationStatus(application) === "campaign_closed" || creatorApplicationStatus(application) === "paid") return null;
    const agreement = agreements?.find(row => row.campaign_id === application.campaign_id);
    const unsigned = agreement && agreement.status !== "signed";
    const sign = { label: "Sign agreement", section: "agreement" };
    if (application.status === "accepted" && application.campaigns?.type === "barter") return unsigned ? sign : null;
    if (application.status === "product_sent" && application.barter_delivery_status !== "received") return { label: "Confirm delivery", section: "delivery" };
    if (!["accepted", "product_sent"].includes(application.status) || !agreements) return actions[application.status];
    return unsigned ? sign : { label: "Submit content", section: "content" };
  };
}
