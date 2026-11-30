import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function agencyProfileOptions(userId: string) {
  return queryOptions({
    queryKey: ["agency-profile", userId],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.from("agency_profiles")
        .select("id, agency_name, profile_completed")
        .eq("user_id", userId).abortSignal(signal).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
