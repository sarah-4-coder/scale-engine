import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ManagedCampaignRequests } from "./ManagedCampaignRequests";

export function AdminManagedCampaignOverview() {
  const [working, setWorking] = useState<string>();
  const summary = useQuery({
    queryKey: ["admin-managed-overview"],
    queryFn: async () => {
      const list = () => supabase.from("campaigns").select("id,name,transfer_request_status,brand_profiles!brand_id(company_name)")
        .or("status.is.null,status.neq.archived").order("created_at", { ascending: false }).limit(4);
      const [managed, handovers] = await Promise.all([list().eq("managed_by_dotfluence", true),
        list().in("transfer_request_status", ["pending", "accepted"])]);
      if (managed.error) throw managed.error;
      if (handovers.error) throw handovers.error;
      return [
        { name: "Dotfluence managed", href: "/admin/campaigns?view=managed", rows: managed.data },
        { name: "Handovers", href: "/admin/campaigns?view=handover", rows: handovers.data },
      ];
    },
  });
  async function reviewHandover(id: string, accept: boolean) {
    setWorking(id);
    try {
      const { error } = await supabase.from("campaigns").update(accept
        ? { transfer_request_status: "accepted", managed_by_dotfluence: true }
        : { transfer_request_status: "rejected" })
        .eq("id", id).eq("transfer_request_status", "pending").or("status.is.null,status.neq.archived").select("id").single();
      if (error) throw error;
      toast.success(accept ? "Handover accepted." : "Handover declined.");
    } catch {
      toast.error("Could not review the handover. Check whether someone already acted on it.");
    } finally {
      await summary.refetch();
      setWorking(undefined);
    }
  }

  return <section className="mb-6 space-y-3" aria-label="Managed campaign operations">
    <div className="grid gap-3 lg:grid-cols-2">
      {summary.data?.map(group => <section key={group.href} className="rounded-xl border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{group.name}</h2><Link className="text-sm text-primary hover:underline" to={group.href}>View all</Link></div>
        {group.rows.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No campaigns to show.</p>}
        <ul className="mt-2 divide-y">{group.rows.map(campaign => <li key={campaign.id}>
          <Link className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm hover:text-primary"
            to={campaign.transfer_request_status === "pending" ? "/admin/campaigns?view=handover" : "/admin/campaigns/" + campaign.id}>
            <span className="min-w-0 break-words">{campaign.name}<span className="block text-xs text-muted-foreground">{campaign.brand_profiles?.company_name}</span></span>
            {campaign.transfer_request_status === "pending" ? <span className="text-xs text-amber-400">Review handover</span> : campaign.transfer_request_status === "accepted" && <span className="text-xs text-muted-foreground">Accepted handover</span>}
          </Link>
          {campaign.transfer_request_status === "pending" && <div className="flex flex-wrap gap-2 pb-2">
            <Button variant="secondary" size="sm" disabled={!!working} onClick={() => void reviewHandover(campaign.id, true)}>Accept handover</Button>
            <Button variant="ghost" size="sm" disabled={!!working} onClick={() => void reviewHandover(campaign.id, false)}>Decline</Button>
          </div>}
        </li>)}</ul>
      </section>)}
      {summary.isError && <button className="text-left text-sm text-primary" onClick={() => void summary.refetch()}>Retry managed campaign overview</button>}
    </div>
    <ManagedCampaignRequests compact />
  </section>;
}
