import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { workspaceCampaignChanged } from "@/hooks/useWorkspaceRealtime";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type Brief = { id: string; brand_id: string; name: string; description: string | null; deliverables: string; timeline: string };

export function WorkspaceCampaignActions({ campaign, onSaved, admin = false, requestOnly = false }: { campaign: Brief; onSaved: () => void; admin?: boolean; requestOnly?: boolean }) {
  const [mode, setMode] = useState<"edit" | "remove" | null>(null);
  const [draft, setDraft] = useState(campaign);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();

  const requests = useQuery({
    queryKey: ["managed-campaign-requests", campaign.id],
    enabled: requestOnly,
    queryFn: async () => {
      const { data, error } = await supabase.from("managed_campaign_requests").select("kind,status").eq("campaign_id", campaign.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const pending = requests.data?.status === "pending";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!mode || saving) return;
    setSaving(true);
    try {
      if (requestOnly) {
        const { error } = await supabase.rpc("request_managed_campaign_change", {
          target: campaign.id, change_kind: mode, explanation: reason.trim(),
          proposed: mode === "edit" ? { name: draft.name, description: draft.description, deliverables: draft.deliverables, timeline: draft.timeline } : {},
        });
        if (error) throw error;
        await client.invalidateQueries({ queryKey: ["managed-campaign-requests"] });
        toast.success("Request sent to Dotfluence.");
        setMode(null);
        return;
      }
      if (mode === "edit") {
        const fields = { name: draft.name.trim(), description: draft.description?.trim() || null,
          deliverables: draft.deliverables.trim(), timeline: draft.timeline.trim() };
        if (!fields.name || !fields.deliverables || !fields.timeline) {
          toast.error("Enter a name, deliverables, and timeline.");
          return;
        }
        const { error } = await supabase.from("campaigns").update(fields).eq("id", campaign.id)
          .eq("brand_id", campaign.brand_id).or("status.is.null,status.neq.archived").select("id").single();
        if (error) throw error;
      } else if (admin) {
        const { error } = await supabase.from("campaigns").update({ status: "archived" })
          .eq("id", campaign.id).eq("managed_by_dotfluence", true)
          .or("status.is.null,status.neq.archived").select("id").single();
        if (error) throw error;
      } else {
        const { error } = await supabase.rpc("remove_workspace_campaign", { campaign: campaign.id });
        if (error) throw error;
      }
      await Promise.all(["workspace-campaigns", "brand-dashboard", "workspace-finance-ledger"].map(key =>
        client.invalidateQueries({ queryKey: [key] })));
      window.dispatchEvent(new CustomEvent(workspaceCampaignChanged, { detail: [campaign.id] }));
      toast.success(mode === "edit" ? "Campaign updated" : "Campaign removed");
      setMode(null);
      if (mode === "remove") navigate(admin ? "/admin/campaigns?view=managed" : "/company/campaigns");
      else onSaved();
    } catch (error) {
      const message = typeof error === "object" && error && "message" in error ? String(error.message) : "Please try again.";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    {requestOnly && requests.data && <span role="status" className="self-center rounded-lg bg-muted px-2.5 py-2 text-xs">
      {requests.data.kind === "edit" ? "Edit" : "Delete"} request {pending ? "awaiting review" : requests.data.status}
    </span>}
    <Button disabled={pending} variant="outline" onClick={() => { setReason(""); setDraft(campaign); setMode("edit"); }}><Pencil className="mr-2 size-4" />{requestOnly ? "Request edit" : "Edit campaign"}</Button>
    <Button disabled={pending} variant="outline" className="text-destructive" onClick={() => { setReason(""); setMode("remove"); }}><Trash2 className="mr-2 size-4" />{requestOnly ? "Request delete" : "Delete campaign"}</Button>
    <Dialog open={mode !== null} onOpenChange={open => { if (!open && !saving) setMode(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-auto">
        <DialogTitle>{requestOnly ? (mode === "edit" ? "Request campaign edit" : "Request campaign deletion") : mode === "edit" ? "Edit campaign" : "Delete campaign?"}</DialogTitle>
        <DialogDescription>{requestOnly ? "Dotfluence will review this request. Approved changes apply automatically. Deletion archives the campaign and keeps its records." : mode === "edit" ? "Update the brief, deliverables, or timeline. Existing agreements and payout amounts stay on record."
          : "This removes the campaign from active lists and closes it to new applications. Existing agreements, applications, and payment records are kept."}</DialogDescription>
        <form className="space-y-4" onSubmit={submit}>
          {mode === "edit" && <>
            <label className="block space-y-1 text-sm">Name<Input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
            <label className="block space-y-1 text-sm">Description<Textarea value={draft.description ?? ""} onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
            <label className="block space-y-1 text-sm">Deliverables<Textarea required value={draft.deliverables} onChange={e => setDraft({ ...draft, deliverables: e.target.value })} /></label>
            <label className="block space-y-1 text-sm">Timeline<Input required value={draft.timeline} onChange={e => setDraft({ ...draft, timeline: e.target.value })} /></label>
          </>}
          {requestOnly && <label className="block space-y-1 text-sm">Reason for the request<Textarea required maxLength={1200} value={reason} onChange={event => setReason(event.target.value)} /></label>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={() => setMode(null)}>Cancel</Button>
            <Button type="submit" variant={mode === "remove" ? "destructive" : "default"} disabled={saving}>
              {saving ? "Saving…" : requestOnly ? "Send request" : mode === "edit" ? "Save changes" : "Delete campaign"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
