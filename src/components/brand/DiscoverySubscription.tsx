import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Contact } from "lucide-react";
import { TestServiceCheckout } from "@/components/TestServiceCheckout";
import { Button } from "@/components/ui/button";
import { useDiscoverySubscription } from "@/hooks/useDiscoverySubscription";
import { supabase } from "@/integrations/supabase/client";

export function DiscoverySubscription({ workspace }: { workspace: string }) {
  const client = useQueryClient();
  const plan = useDiscoverySubscription(workspace);
  const reserve = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("reserve_discovery_subscription", { workspace });
      if (error) throw error;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["discovery-subscription"] }),
  });
  return (
    <section aria-labelledby="discovery-plan" id="discovery-plan-section" tabIndex={-1}
      className="mb-6 scroll-mt-24 space-y-4 rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 to-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="discovery-plan" className="flex items-center gap-2 text-lg font-semibold">
            {plan.data?.active ? <CheckCircle2 className="size-5 text-primary" /> : <Contact className="size-5 text-primary" />} Discovery subscription
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">See all listed business emails and phone numbers.
            {plan.data?.shared && " Access is shared across your agency’s client workspaces."}
          </p>
        </div>
        {plan.data && <p className="text-2xl font-semibold">₹{plan.data.fee.toLocaleString("en-IN")} <span className="text-sm font-normal text-muted-foreground">/ month</span></p>}
      </div>
      {plan.isPending ? <p role="status" className="text-sm">Loading Discovery access…</p>
        : plan.isError ? <Button variant="outline" onClick={() => void plan.refetch()}>Retry Discovery access</Button>
        : plan.data.active && plan.data.access_until ? <p role="status" className="text-sm font-medium">
          Active until {new Date(plan.data.access_until).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} IST
        </p>
        : plan.data.purchase_id ? <TestServiceCheckout key={plan.data.purchase_id} requestId={plan.data.purchase_id} kind="discovery" />
        : <Button disabled={reserve.isPending} onClick={() => reserve.mutate()}>{reserve.isPending ? "Preparing…" : "Subscribe in Test Mode"}</Button>}
      {reserve.isError && <p role="alert" className="text-sm text-destructive">{reserve.error.message}</p>}
      <p className="text-xs text-muted-foreground">Razorpay Test Mode charges no real money. Renew manually when your month ends.</p>
    </section>
  );
}
