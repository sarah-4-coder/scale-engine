import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, CreditCard, ArrowRight, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { expectedPayoutDate, useCampaignCheckoutStatus, type CampaignCheckoutStatus } from "@/hooks/usePayment";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const money = (paise: number | null) => paise == null ? "—" : inr.format(paise / 100);
const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });

function CampaignPayments({ items, canDistribute, showCampaignLink, onReview }: {
  items: CampaignCheckoutStatus[];
  canDistribute: boolean;
  showCampaignLink: boolean;
  onReview: (items: CampaignCheckoutStatus[]) => void;
}) {
  const next = items.filter(item => !item.distributed_at);
  const receipts = new Map(items.filter(item => item.order_id).map(item => [item.order_id, item.checkout_paise ?? 0]));
  const collected = Array.from(receipts.values()).reduce((sum, amount) => sum + amount, 0);
  const fees = items.every(item => item.fee_paise !== null) ? items.reduce((sum, item) => sum + (item.fee_paise ?? 0), 0) : null;
  const nextAmount = next.every(item => item.net_paise !== null) ? next.reduce((sum, item) => sum + (item.net_paise ?? 0), 0) : null;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold">{showCampaignLink ? items[0].campaign_name : "Creator payouts"}</h3>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Clock3 className="size-3.5 text-amber-400" />{next.length} awaiting distribution</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5 text-emerald-400" />{items.length - next.length} paid</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {showCampaignLink && <Button asChild variant="outline" size="sm"><Link to={`/admin/campaigns/${items[0].campaign_id}?tab=payouts`}>Open payouts <ArrowRight className="ml-1 size-4" /></Link></Button>}
          {canDistribute && next.length > 0 && <Button size="sm" onClick={() => onReview(next.slice(0, 500))}>Review distribution</Button>}
        </div>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          ["Funding received", receipts.size ? money(collected) : "—"],
          ["Dotfluence fees", money(fees)],
          ["Net awaiting distribution", money(nextAmount)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-border bg-card px-4 py-4 sm:px-5">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <table className="block w-full text-left text-sm md:table">
          <thead className="sr-only text-xs text-muted-foreground md:not-sr-only md:table-header-group"><tr className="border-b bg-muted/30">
            <th className="px-4 py-3 font-medium">Creator</th><th className="px-4 font-medium">Funding reference</th><th className="px-4 font-medium">Net payout</th><th className="px-4 font-medium">Status</th>{canDistribute && <th className="px-4 font-medium"><span className="sr-only">Action</span></th>}
          </tr></thead>
          <tbody className="block divide-y md:table-row-group">{items.map(item => <tr key={item.application_id} className="grid grid-cols-2 gap-x-4 gap-y-3 p-4 md:table-row">
            <td className="col-span-2 min-w-0 break-words font-semibold md:px-4 md:py-4">{item.creator_name ?? "Creator"}</td>
            <td className="order-last col-span-2 min-w-0 md:px-4"><span className="block text-xs text-muted-foreground md:hidden">Funding reference</span><span className="break-all font-mono text-xs">{item.payment_id ?? "—"}</span><p className="text-xs text-muted-foreground">{item.payer_name ?? "Payer"} · {date(item.funded_at)}</p></td>
            <td className="md:px-4"><span className="block text-xs text-muted-foreground md:hidden">Net payout</span><span className="font-semibold tabular-nums">{money(item.net_paise)}</span></td>
            <td className="md:px-4"><Badge variant="outline" className={item.distributed_at ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400" : "border-amber-500/25 bg-amber-500/10 text-amber-300"}>{item.distributed_at ? "Paid" : "Funded"}</Badge>
              <p className="mt-1 text-xs text-muted-foreground">{item.distributed_at ? date(item.distributed_at) : item.payout_delay_days != null ? "Due " + expectedPayoutDate(item.funded_at, item.payout_delay_days) : "Date to be confirmed"}</p></td>
            {canDistribute && <td className="col-span-2 empty:hidden md:empty:table-cell md:px-4 md:text-right">{!item.distributed_at && <Button size="sm" variant="outline" onClick={() => onReview([item])}>Review payout</Button>}</td>}
          </tr>)}</tbody>
        </table>
      </div>
    </section>
  );
}

export function CampaignCheckoutFinance({ campaignId }: { campaignId?: string }) {
  const { role, user } = useAuth();
  const canDistribute = role === "admin";
  const query = useCampaignCheckoutStatus(campaignId, !campaignId);
  const client = useQueryClient();
  const [selection, setSelection] = useState<CampaignCheckoutStatus[]>([]);
  const groups = useMemo(() => {
    const grouped = new Map<string, CampaignCheckoutStatus[]>();
    for (const item of query.data ?? []) {
      const group = grouped.get(item.campaign_id);
      if (group) group.push(item);
      else grouped.set(item.campaign_id, [item]);
    }
    return Array.from(grouped.values(), group => group.sort((a, b) =>
      Number(Boolean(a.distributed_at)) - Number(Boolean(b.distributed_at)) || a.funded_at.localeCompare(b.funded_at),
    )).sort((a, b) => Number(Boolean(a[0].distributed_at)) - Number(Boolean(b[0].distributed_at)));
  }, [query.data]);
  const campaignIds = groups.map(items => items[0].campaign_id).sort();
  const ownership = useQuery({
    queryKey: ["admin-finance-ownership", user?.id, campaignIds],
    enabled: canDistribute && !campaignId && campaignIds.length > 0,
    queryFn: async () => {
      const [campaigns, brands, agencies] = await Promise.all([
        supabase.from("campaigns").select("id, brand_id").in("id", campaignIds),
        supabase.from("brand_profiles").select("id, company_name, agency_id"),
        supabase.from("agency_profiles").select("id, agency_name"),
      ]);
      if (campaigns.error || brands.error || agencies.error) throw campaigns.error ?? brands.error ?? agencies.error;
      const brandById = new Map(brands.data.map(brand => [brand.id, brand]));
      const agencyById = new Map(agencies.data.map(agency => [agency.id, agency.agency_name]));
      return Object.fromEntries(campaigns.data.map(campaign => {
        const brand = brandById.get(campaign.brand_id);
        return [campaign.id, {
          key: brand?.id ?? "unassigned",
          category: brand?.agency_id ? agencyById.get(brand.agency_id) ?? "Agency" : "Direct brands",
          categoryKey: brand?.agency_id ?? "direct",
          brand: brand?.company_name ?? "Unassigned workspace",
        }];
      }));
    },
  });
  const accounts = new Map<string, { name: string; brands: Map<string, { name: string; campaigns: CampaignCheckoutStatus[][] }> }>();
  for (const items of groups) {
    const owner = ownership.data?.[items[0].campaign_id];
    const accountKey = owner?.categoryKey ?? "unassigned";
    const account = accounts.get(accountKey) ?? { name: owner?.category ?? "Unassigned workspace", brands: new Map() };
    const brandKey = owner?.key ?? "unassigned";
    const brand = account.brands.get(brandKey) ?? { name: owner?.brand ?? "Unassigned workspace", campaigns: [] };
    brand.campaigns.push(items);
    account.brands.set(brandKey, brand);
    accounts.set(accountKey, account);
  }
  const selectionTotal = selection.every(item => item.net_paise !== null)
    ? selection.reduce((total, item) => total + (item.net_paise ?? 0), 0)
    : null;
  const distribute = useMutation({
    mutationFn: async (items: CampaignCheckoutStatus[]) => {
      const { data, error } = await supabase.rpc("distribute_campaign_checkout", {
        target: items[0].campaign_id, applications: items.map(item => item.application_id),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: count => {
      setSelection([]);
      void client.invalidateQueries({ queryKey: ["campaign-checkout-status"] });
      void client.invalidateQueries({ queryKey: ["admin-finance-activity"] });
      toast.success(count ? "Creator payout distribution recorded." : "These payouts were already recorded.");
    },
    onError: error => toast.error(error.message || "Couldn’t record the distribution."),
  });
  return (
    <section className="mb-8 space-y-6" aria-label="Campaign funding and payouts">
      <div className="flex items-center gap-3 border-b border-border pb-5">
        <div className="rounded-xl bg-primary/10 p-2.5 text-primary"><CreditCard className="size-5" /></div>
        <div>
          <h2 className="text-xl font-semibold tracking-tight">{campaignId ? "Funding & payouts" : "Campaign distributions"}</h2>
          <p className="text-sm text-muted-foreground">{canDistribute ? "Review cleared funding and distribute creator payouts." : "Track cleared funding and creator payout dates."}</p>
        </div>
      </div>
      <div className="space-y-8">
        {query.isPending ? <p role="status" className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">Loading campaign payments…</p> : query.isError
          ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5"><p className="text-sm">Couldn’t load campaign payments.</p><Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div>
          : groups.length ? (
            campaignId || !canDistribute ? groups.map(items => <CampaignPayments key={items[0].campaign_id} items={items} canDistribute={canDistribute} showCampaignLink={false} onReview={setSelection} />)
              : ownership.isPending ? <p role="status">Loading campaign workspaces…</p>
              : <>
                {ownership.isError && <div className="flex items-center gap-3 text-sm">Couldn’t load workspace names. <Button variant="outline" size="sm" onClick={() => void ownership.refetch()}>Retry</Button></div>}
                {[...accounts.entries()].sort(([, a], [, b]) => a.name.localeCompare(b.name)).map(([key, account]) => (
                  <section key={key} className="space-y-4 rounded-2xl border bg-muted/20 p-4 sm:p-6">
                    <h3 className="text-lg font-semibold">{account.name}</h3>
                    {[...account.brands.entries()].sort(([, a], [, b]) => a.name.localeCompare(b.name)).map(([brandKey, brand]) => (
                      <div key={brandKey} className="space-y-5 rounded-xl border bg-background p-4">
                        <h4 className="border-b pb-3 font-semibold text-primary">{brand.name}</h4>
                        {brand.campaigns.map(items => <CampaignPayments key={items[0].campaign_id} items={items} canDistribute showCampaignLink onReview={setSelection} />)}
                      </div>
                    ))}
                  </section>
                ))}
              </>
          )
          : <div className="rounded-xl border border-dashed border-border px-5 py-10 text-center">
              <Wallet className="mx-auto mb-3 size-6 text-muted-foreground" />
              <p className="font-medium">No confirmed funding yet</p>
              <p className="mt-1 text-sm text-muted-foreground">Payments appear here after Razorpay confirms the checkout.</p>
            </div>}
        <AlertDialog open={selection.length > 0} onOpenChange={open => { if (!open && !distribute.isPending) setSelection([]); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Distribute to {selection.length} {selection.length === 1 ? "creator" : "creators"}?</AlertDialogTitle>
              <AlertDialogDescription>This records the distribution in the current checkout environment. No bank transfer is sent. Dotfluence fees stay separate.</AlertDialogDescription>
            </AlertDialogHeader>
            <dl className="flex items-center justify-between gap-4 rounded-lg border bg-muted/20 p-3 text-sm">
              <dt>Net to creators</dt>
              <dd className="font-semibold tabular-nums">{selectionTotal === null ? "Amount unavailable" : money(selectionTotal)}</dd>
            </dl>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={distribute.isPending}>Cancel</AlertDialogCancel>
                <AlertDialogAction disabled={distribute.isPending || selectionTotal === null} onClick={event => { event.preventDefault(); distribute.mutate(selection); }}>
                <CheckCircle2 className="mr-2 size-4" /> {distribute.isPending ? "Recording…" : "Confirm distribution"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </section>
  );
}
