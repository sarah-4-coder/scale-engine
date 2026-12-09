import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ticket } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";

export function CampaignAccessRequests() {
  const client = useQueryClient();
  const [selection, setSelection] = useState<{ id: string; name: string; approved: boolean } | null>(null);
  const [reference, setReference] = useState("");
  const query = useQuery({
    queryKey: ["campaign-access-requests"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("list_campaign_access_requests");
      if (error) throw error;
      return data ?? [];
    },
  });
  const resolve = useMutation({
    mutationFn: async (action: NonNullable<typeof selection>) => {
      const { error } = await supabase.rpc("resolve_campaign_access_request", {
        request_id: action.id,
        approved: action.approved,
        reference: action.approved ? reference.trim() : undefined,
      });
      if (error) throw error;
    },
    onSuccess: async (_, action) => {
      setSelection(null);
      await client.invalidateQueries({ queryKey: ["campaign-access-requests"] });
      void client.invalidateQueries({ queryKey: ["admin-finance-activity"] });
      toast.success(action.approved ? "Publishing access activated." : "Request declined.");
    },
    onError: error => toast.error(error.message),
  });

  return (
    <section aria-label="Publishing access requests" className="mb-8 space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Ticket className="size-5 text-primary" />Publishing access requests</h2>
          <p className="mt-1 text-sm text-muted-foreground">Activate campaign passes and monthly subscriptions after confirming payment.</p>
        </div>
        <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh requests</Button>
      </div>
      {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading requests…</p>
        : query.isError ? <p role="alert" className="text-sm text-destructive">
          {("code" in query.error && query.error.code === "PGRST202")
            ? "Publishing requests aren’t available yet. Apply the campaign publishing access migration to this Supabase project."
            : "Couldn’t load publishing requests. Refresh to try again."}
        </p>
        : !query.data.length ? <p className="text-sm text-muted-foreground">No pending requests.</p>
        : <ul className="divide-y rounded-xl border px-4">
          {query.data.map(row => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div>
                <p className="font-medium">{row.account_name}</p>
                <p className="text-sm text-muted-foreground">
                  {row.plan === "monthly" ? "Monthly subscription" : "Campaign pass"} · ₹{row.price_rupees.toLocaleString("en-IN")}
                  {" · "}{new Date(row.requested_at).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setSelection({ id: row.id, name: row.account_name, approved: false })}>Decline</Button>
                <Button size="sm" onClick={() => {
                  setReference("");
                  setSelection({ id: row.id, name: row.account_name, approved: true });
                }}>Confirm payment</Button>
              </div>
            </li>
          ))}
        </ul>}
      <AlertDialog open={!!selection} onOpenChange={open => { if (!open && !resolve.isPending) setSelection(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{selection?.approved ? "Activate publishing access?" : "Decline publishing request?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {selection?.approved ? `Confirm payment received from ${selection.name}.` : `${selection?.name ?? "The client"} can submit a new request after this one is declined.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {selection?.approved && <div className="space-y-2">
            <Label htmlFor="publishing-payment-reference">Invoice or payment reference</Label>
            <Input id="publishing-payment-reference" value={reference} maxLength={120} onChange={event => setReference(event.target.value)} />
          </div>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resolve.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={resolve.isPending || !selection || (selection.approved && !reference.trim())}
              onClick={event => { event.preventDefault(); if (selection) resolve.mutate(selection); }}>
              {resolve.isPending ? "Saving…" : selection?.approved ? "Activate access" : "Decline request"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
