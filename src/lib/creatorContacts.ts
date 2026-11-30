import { supabase } from "@/integrations/supabase/client";

type ContactScope = { userId: string } | { creatorIds: string[]; campaignId?: string };

export async function readCreatorContacts(scope: ContactScope) {
  if ("creatorIds" in scope && scope.creatorIds.length === 0) return [];
  const { data, error } = await supabase.rpc("read_creator_contacts", "creatorIds" in scope
    ? { creator_ids: scope.creatorIds, target_campaign: scope.campaignId } : {});
  if (error?.code !== "PGRST202") {
    if (error) throw error;
    return data ?? [];
  }
  const query = supabase.from("influencer_profiles").select("id, email, phone_number");
  const fallback = await ("creatorIds" in scope ? query.in("id", scope.creatorIds) : query.eq("user_id", scope.userId));
  if (fallback.error) throw fallback.error;
  return fallback.data ?? [];
}
