import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type CreatorPayoutDetails = Database["public"]["Functions"]["read_creator_payout_details"]["Returns"][number];

export async function readCreatorPayoutDetails(scope: { userId: string } | { creatorIds: string[] }) {
  const args = "creatorIds" in scope ? { creator_ids: scope.creatorIds } : {};
  const { data, error } = await supabase.rpc("read_creator_payout_details", args);
  if (error?.code !== "PGRST202") {
    if (error) throw error;
    return data ?? [];
  }

  // Keep the frontend usable during rollout, before the database installs the private reader.
  const query = supabase.from("influencer_profiles")
    .select("id, upi_id, bank_name, bank_account_name, account_number, ifsc_code, bank_account_number, bank_ifsc_code, razorpay_account_id");
  const legacy = await ("creatorIds" in scope ? query.in("id", scope.creatorIds) : query.eq("user_id", scope.userId));
  if (legacy.error) throw legacy.error;
  return (legacy.data ?? []).map(({ bank_account_number, bank_ifsc_code, ...row }) => ({
    ...row,
    account_number: row.account_number || bank_account_number,
    ifsc_code: row.ifsc_code || bank_ifsc_code,
  }));
}
