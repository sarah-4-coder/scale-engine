import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Check, CheckCircle2, ShieldCheck, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

type Access = NonNullable<Awaited<ReturnType<typeof readAccess>>>;
type Checkout = { mode: "online" | "manual" | "test"; status?: string; url?: string; plan?: "campaign" | "monthly" };
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

async function readAccess(workspace: string) {
  const { data, error } = await supabase.rpc("read_campaign_publishing_access", { workspace }).single();
  if (error) throw error;
  return data;
}

// The query and the pricing panel share the same access response.
// eslint-disable-next-line react-refresh/only-export-components
export function useCampaignPublishingAccess(workspace: string | null, userId: string | undefined, enabled: boolean) {
  const query = useQuery({
    queryKey: ["campaign-publishing-access", userId, workspace],
    queryFn: () => readAccess(workspace!),
    enabled: enabled && !!workspace && !!userId,
  });
  const access = query.data;
  const monthlyActive = !!access?.paid_until && new Date(access.paid_until).getTime() > Date.now();
  const canPublish = !!access && (access.free_available || monthlyActive || access.credits > 0);
  return { query, monthlyActive, canPublish };
}

export function CampaignPublishingPlans({ workspace, access, monthlyActive, canPublish, showOffers = false }: {
  workspace: string;
  access: Access;
  monthlyActive: boolean;
  canPublish: boolean;
  showOffers?: boolean;
}) {
  const client = useQueryClient();
  const online = useQuery({
    queryKey: ["publishing-checkout-availability", workspace],
    queryFn: async () => {
      const { data } = await supabase.functions.invoke<Checkout>("publishing-checkout", { body: { action: "availability" } });
      return data?.mode ?? "manual";
    },
    enabled: showOffers || !canPublish || !!access.pending_plan,
  });
  const pending = useQuery({
    queryKey: ["publishing-checkout-status", workspace],
    enabled: !!access.pending_plan,
    retry: false,
    refetchInterval: query => query.state.data?.status === "pending" ? 5000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<Checkout>("publishing-checkout", { body: { action: "status", workspace } });
      if (error) throw error;
      if (data?.status === "activated" || data?.status === "closed" || (data?.mode === "online" && data.status === "none")) {
        void client.invalidateQueries({ queryKey: ["campaign-publishing-access"] });
        void client.invalidateQueries({ queryKey: ["workspace-finance-ledger"] });
      }
      return data;
    },
  });
  const request = useMutation({
    mutationFn: async (plan: "campaign" | "monthly") => {
      if (online.data === "online" || online.data === "test") {
        const { data, error } = await supabase.functions.invoke<Checkout>("publishing-checkout", {
          body: { action: "start", workspace, plan },
        });
        if (error) throw new Error("Couldn’t open Razorpay. Check your payment status before trying again.");
        if (data?.status === "unavailable") throw new Error("Razorpay Test Mode is available only in designated test workspaces.");
        if (data?.url) {
          window.location.assign(data.url);
          return "redirected";
        }
        if (data?.status === "activated") return "activated";
        return "pending";
      }
      const { error } = await supabase.rpc("request_campaign_publishing_access", { workspace, requested_plan: plan });
      if (error) throw error;
      return "requested";
    },
    onSuccess: async result => {
      if (result === "redirected") return;
      await client.invalidateQueries({ queryKey: ["campaign-publishing-access"] });
      void client.invalidateQueries({ queryKey: ["publishing-checkout-status", workspace] });
      void client.invalidateQueries({ queryKey: ["workspace-finance-ledger"] });
      if (result === "requested") toast.success("Request sent to Dotfluence.");
      if (result === "activated") toast.success("Payment verified. Publishing access is active.");
    },
    onError: async error => {
      toast.error(error.message);
      await client.invalidateQueries({ queryKey: ["campaign-publishing-access"] });
    },
  });
  const status = access.free_available ? "Your free campaign is available"
    : monthlyActive ? "Your monthly plan is active"
    : access.credits > 0 ? `${access.credits} campaign pass${access.credits === 1 ? "" : "es"} available`
    : "Add publishing access";
  const testMode = online.data === "test";
  const canPayOnline = online.data === "online" || testMode;

  return (
    <section aria-label="Campaign publishing access" className={showOffers ? "space-y-5" : "space-y-5 rounded-2xl border border-primary/20 bg-card p-5"}>
      <div className={showOffers ? "flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4" : ""}>
        <div>
        <h3 className="flex items-center gap-2 font-semibold">
          {canPublish ? <CheckCircle2 className="size-5 text-primary" /> : <Ticket className="size-5 text-primary" />}
          {status}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {access.shared ? "Access is shared across your agency’s client workspaces." : "Access applies to your brand workspace."}
          {" "}Creator payouts and checkout fees are billed separately.
        </p>
        {monthlyActive && <p className="mt-2 text-sm">Active through {new Date(access.paid_until!).toLocaleString("en-IN", {
          dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
        })} IST. Renewals are manual.</p>}
        </div>
        {testMode && <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold">Razorpay Test Mode</span>}
      </div>
      {access.pending_plan && (
        <p role="status" className="rounded-lg border bg-card p-3 text-sm">
          {pending.isError && <span className="block text-destructive">Unable to verify payment yet. Check again before paying.</span>}
          {access.pending_plan === "monthly" ? "Monthly plan" : "Campaign pass"} request pending
            {access.pending_price != null && ` · ${money.format(access.pending_price)}`}.
            {" "}{pending.data?.mode === "manual" && pending.data.status === "pending"
              ? "Dotfluence will arrange payment and activate access after confirmation."
              : "Publishing access activates after payment is confirmed."}
            <span className="mt-3 flex flex-wrap gap-2">
              {pending.data?.url && <Button asChild size="sm"><a href={pending.data.url}>Continue to Razorpay <ArrowRight className="ml-2 size-4" /></a></Button>}
              {canPayOnline && pending.data?.status === "resume" && pending.data.plan
                && <Button size="sm" disabled={request.isPending} onClick={() => request.mutate(pending.data!.plan!)}>Resume checkout</Button>}
              <Button type="button" size="sm" variant="outline" disabled={pending.isFetching} onClick={() => void pending.refetch()}>{pending.isFetching ? "Checking payment…" : "Check payment status"}</Button>
            </span>
        </p>
      )}
      {!access.pending_plan && (showOffers || !canPublish) && (
        <>
          <div className={showOffers ? "grid gap-px overflow-hidden rounded-2xl border bg-border lg:grid-cols-3 [&>div]:rounded-none [&>div]:border-0 [&>div]:shadow-none" : "grid gap-4 sm:grid-cols-2"}>
            {showOffers && (
              <div className="flex flex-col gap-3 rounded-3xl border bg-card p-5 sm:p-6">
                <span className="w-fit rounded-xl bg-muted p-2.5"><CheckCircle2 className="size-5" /></span>
                <h4 className="text-lg font-semibold">First campaign</h4>
                <p className="text-4xl font-bold tracking-tight">₹0</p>
                <p className="flex-1 text-sm leading-relaxed text-muted-foreground">Try the full self-managed workflow with one campaign.</p>
                <div className="min-h-[4.5rem] border-t pt-3 text-sm">
                  <p>One campaign per account</p><p className="mt-1 text-muted-foreground">Creator compensation is separate.</p>
                </div>
                {access.free_available ? <Button asChild variant="outline"><Link to="/company/campaigns/new">Create your free campaign</Link></Button>
                  : <p className="flex h-10 items-center text-sm font-medium text-muted-foreground">Free campaign already used</p>}
              </div>
            )}
            {([
              { key: "campaign", title: "Campaign pass", price: access.campaign_price, icon: Ticket, description: "Best for a single launch or an occasional brief. Publish one self-managed campaign." },
              { key: "monthly", title: "Monthly subscription", price: access.monthly_price, icon: CalendarDays, description: "For teams running campaigns regularly. Publish unlimited self-managed campaigns for one month." },
            ] as const).map(plan => (
              <div key={plan.key} className={`flex flex-col gap-3 rounded-3xl border bg-card p-5 sm:p-6 ${plan.key === "monthly" ? "border-primary/55 bg-gradient-to-b from-primary/10 to-card shadow-sm shadow-primary/10" : ""}`}>
                <span className="w-fit rounded-xl bg-primary/10 p-2.5 text-primary"><plan.icon className="size-5" /></span>
                <h4 className="text-lg font-semibold">{plan.title}</h4>
                <p className="text-4xl font-bold tracking-tight tabular-nums">{money.format(plan.price)} <span className="text-sm font-normal text-muted-foreground">{plan.key === "monthly" ? "/ month" : "one time"}</span></p>
                <p className="flex-1 text-sm text-muted-foreground">{plan.description}</p>
                <ul className="space-y-2 border-t pt-3 text-sm">
                  <li className="flex gap-2"><Check className="size-4 shrink-0 text-primary" /> Campaign CRM, briefs, and approvals</li>
                  <li className="flex gap-2"><Check className="size-4 shrink-0 text-primary" /> {access.shared ? "Shared across your client workspaces" : "Access for your brand workspace"}</li>
                </ul>
                <Button type="button" variant={plan.key === "monthly" ? "default" : "outline"}
                  disabled={online.isPending || request.isPending || (plan.key === "monthly" ? monthlyActive : access.credits > 0)} onClick={() => request.mutate(plan.key)}>
                  {(plan.key === "monthly" ? monthlyActive : access.credits > 0) ? "Already available" : request.isPending && request.variables === plan.key ? "Opening…" : testMode ? "Open test checkout" : canPayOnline ? `Pay ${money.format(plan.price)}` : `Request ${plan.title.toLowerCase()}`}
                </Button>
              </div>
            ))}
          </div>
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-4 shrink-0 text-primary" />
            {testMode ? "Test payments charge no real money. Verified payments grant access only in designated test workspaces."
              : canPayOnline ? "Pay on Razorpay. Access activates after payment is verified." : "Requesting a plan is free. Dotfluence confirms payment separately."} Monthly plans renew manually.
          </p>
        </>
      )}
    </section>
  );
}
