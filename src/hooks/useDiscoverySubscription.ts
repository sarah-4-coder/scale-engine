import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

type Plan = { fee: number; active: boolean; access_until: string | null; shared: boolean; purchase_id: string | null };

export function useDiscoverySubscription(workspace: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["discovery-subscription", user?.id, workspace],
    enabled: !!user && !!workspace,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc("read_discovery_subscription", { workspace: workspace! }).abortSignal(signal);
      if (error) throw error;
      return data as Plan;
    },
  });
}
