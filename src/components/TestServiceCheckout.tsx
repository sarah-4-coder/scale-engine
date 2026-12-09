import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export function TestServiceCheckout({ requestId, kind = "sourcing" }: { requestId: string; kind?: "sourcing" | "discovery" }) {
  const client = useQueryClient();
  const [checkoutUrl, setCheckoutUrl] = useState<string>();
  const checkout = useMutation({
    mutationFn: async (action: "start" | "status") => {
      const { data, error } = await supabase.functions.invoke<{ status: string; url?: string }>("sourcing-test-checkout", {
        body: { target: requestId, action, kind },
      });
      if (error || !data) throw new Error("Couldn’t reach Razorpay Test Mode. Try checking the status again.");
      return data;
    },
    onSuccess: async (result, action) => {
      setCheckoutUrl(result.url);
      if (result.status === "paid_test") {
        if (kind === "discovery") {
          await Promise.all([
            client.invalidateQueries({ queryKey: ["discovery-subscription"] }),
            client.invalidateQueries({ queryKey: ["creator-contact-quote"] }),
            client.invalidateQueries({ queryKey: ["discovery-list-contacts"] }),
            client.invalidateQueries({ queryKey: ["workspace-brief"] }),
            client.invalidateQueries({ queryKey: ["workspace-finance-ledger"] }),
            client.invalidateQueries({ queryKey: ["admin-finance-activity"] }),
          ]);
          toast.success("Test payment verified. Discovery access is active.");
        } else {
          await client.invalidateQueries({ queryKey: ["workspace-sourcing"] });
          toast.success("Test payment verified. Dotfluence can now deliver your shortlist.");
        }
      } else if (result.status === "closed") toast.info("That checkout expired. Prepare a new checkout to continue.");
      else if (result.status === "pending" && action === "status") toast.info("Razorpay hasn’t confirmed the test payment yet.");
    },
  });
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {checkoutUrl ? <Button asChild><a href={checkoutUrl} target="_blank" rel="noopener noreferrer">Open Razorpay Test Mode <ArrowUpRight className="ml-2 size-4" /></a></Button>
          : <Button disabled={checkout.isPending} onClick={() => checkout.mutate("start")}><CreditCard className="mr-2 size-4" />{checkout.isPending && checkout.variables === "start" ? "Preparing…" : "Prepare test checkout"}</Button>}
        <Button variant="outline" disabled={checkout.isPending} onClick={() => checkout.mutate("status")}>Check payment status</Button>
      </div>
      <p className="text-xs text-muted-foreground">Checkout opens in a new tab. Return here to check payment status. No real money is charged.</p>
      {checkout.isError && <p role="alert" className="text-sm text-destructive">{checkout.error.message}</p>}
    </div>
  );
}
