import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const fields = { name: "Campaign name", description: "Description", deliverables: "Deliverables", timeline: "Timeline" };

export function ManagedCampaignRequests({ compact = false, onReviewed }: { compact?: boolean; onReviewed?: () => void }) {
  const [params] = useSearchParams();
  const selected = params.get("request");
  const [review, setReview] = useState<string>();
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  const requests = useQuery({
    queryKey: ["managed-campaign-requests", "admin", selected, compact],
    queryFn: async () => {
      const list = supabase.from("managed_campaign_requests")
        .select("id,campaign_id,kind,status,proposal,original,reason,campaigns(name),brand_profiles(company_name)");
      const { data, error } = await (selected ? list.eq("id", selected) : list.eq("status", "pending"))
        .order("created_at", { ascending: false }).limit(compact ? 3 : 30);
      if (error) throw error;
      return data;
    },
  });

  async function resolve(id: string, approve: boolean) {
    if (saving) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc("resolve_managed_campaign_change", { target_request: id, approve });
      if (error) throw new Error(error.message);
      await Promise.all([
        client.invalidateQueries({ queryKey: ["managed-campaign-requests"] }),
        client.invalidateQueries({ queryKey: ["admin-managed-overview"] }),
      ]);
      onReviewed?.();
      toast.success(approve ? "Request approved and applied." : "Request declined.");
      setReview(undefined);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not review request.");
    } finally {
      setSaving(false);
    }
  }

  return <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5" aria-label="Campaign change requests">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Managed campaign change requests</h2>
      {(compact || selected) && <Link className="text-sm text-primary hover:underline" to="/admin/campaigns?view=requests">View pending requests</Link>}
    </div>
    {requests.isPending && <p role="status" className="text-sm text-muted-foreground">Loading requests…</p>}
    {requests.isError && <Button variant="outline" onClick={() => void requests.refetch()}>Retry requests</Button>}
    {requests.data?.length === 0 && <p className="text-sm text-muted-foreground">{selected ? "Request unavailable." : "No requests awaiting review."}</p>}
    {requests.data?.map(item => (
      <article className="rounded-lg border p-3" key={item.id}>
        <div className="flex flex-wrap justify-between gap-2">
          <div className="min-w-0">
            <Link className="break-words font-medium hover:underline" to={"/admin/campaigns/" + item.campaign_id}>{item.campaigns?.name ?? "Campaign"}</Link>
            <p className="text-sm text-muted-foreground">{item.brand_profiles?.company_name} · {item.kind === "edit" ? "Edit request" : "Delete request"}</p>
          </div>
          {item.status === "pending" ? <Button size="sm" variant="outline" aria-expanded={review === item.id} onClick={() => setReview(review === item.id ? undefined : item.id)}>Review</Button>
            : <span className="text-sm capitalize">{item.status}</span>}
        </div>
        {(review === item.id || item.id === selected) && <div className="mt-3 space-y-3 border-t pt-3 text-sm">
          <p className="whitespace-pre-wrap break-words">{item.reason}</p>
          {item.kind === "edit" ? Object.entries(fields).map(([key, label]) => {
            const before = (item.original as Record<string, string | null>)[key];
            const after = (item.proposal as Record<string, string | null>)[key];
            return before !== after && <div key={key} className="space-y-1 rounded-md bg-muted/50 p-3">
              <p className="font-medium">{label}</p>
              <p className="whitespace-pre-wrap break-words text-muted-foreground">Current · {before || "Blank"}</p>
              <p className="whitespace-pre-wrap break-words">Proposed · {after || "Blank"}</p>
            </div>;
          }) : <p className="text-muted-foreground">Approval closes the campaign to applications and archives it. Existing records stay available.</p>}
          {item.status === "pending" && <div className="flex flex-wrap gap-2">
            <Button disabled={saving} variant={item.kind === "remove" ? "destructive" : "default"} onClick={() => void resolve(item.id, true)}>{item.kind === "remove" ? "Approve and archive" : "Approve and apply"}</Button>
            <Button disabled={saving} variant="outline" onClick={() => void resolve(item.id, false)}>Decline request</Button>
          </div>}
        </div>}
      </article>
    ))}
  </section>;
}
