import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, BellRing, CalendarClock, CheckCircle2, CircleDollarSign, History, MessageSquareWarning, Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Creator = { application_id: string; creator_name: string | null; instagram_handle: string | null; gross: number; fee: number; reported_not_received: boolean };
type IssueCampaign = {
  campaign_id: string; campaign_name: string; payment_due_date: string; workspace_name: string; agency_name: string | null;
  overdue: boolean; last_reminded_at: string | null; creators: Creator[];
};
type Report = {
  application_id: string; campaign_id: string; campaign_name: string; workspace_name: string; creator_name: string | null;
  instagram_handle: string | null; gross: number; application_status: string; note: string | null; reported_at: string;
};
type HistoryItem = { id: string; action: string; note: string | null; created_at: string; campaign_name: string; creator_name: string | null };
type Issues = { campaigns: IssueCampaign[]; reports: Report[]; history: HistoryItem[] };

type Action =
  | { kind: "paid"; applicationId: string; who: string; amount: number }
  | { kind: "resolve"; applicationId: string; who: string }
  | { kind: "extend"; campaignId: string; campaign: string; current: string }
  | { kind: "remind"; campaignId: string; campaign: string; workspace: string };

const KEY = ["admin-payment-issues"];
const rupees = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");
const fmtDate = (v: string) => new Date(v.length === 10 ? v + "T00:00:00" : v)
  .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const ago = (v: string) => {
  const mins = Math.round((Date.now() - Date.parse(v)) / 60_000);
  if (mins < 60) return `${Math.max(mins, 1)} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return fmtDate(v);
};
const historyLabel: Record<string, string> = {
  reminded_brand: "Reminder sent to brand",
  recorded_paid: "Creator marked paid",
  extended_deadline: "Deadline moved",
  resolved_report: "Report closed",
  creator_confirmed: "Creator confirmed payment",
};

export function useAdminPaymentIssues() {
  return useQuery({
    queryKey: KEY,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_admin_payment_issues");
      if (error) throw error;
      const d = (data ?? {}) as Partial<Issues>;
      return { campaigns: d.campaigns ?? [], reports: d.reports ?? [], history: d.history ?? [] } as Issues;
    },
  });
}

function Stat({ icon: Icon, label, value, tone }: { icon: typeof Users; label: string; value: string | number; tone?: "danger" | "warn" }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className={cn("size-4", tone === "danger" && "text-destructive", tone === "warn" && "text-amber-500")} aria-hidden="true" />
        {label}
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function ActionDialog({ action, onClose }: { action: Action | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [date, setDate] = useState("");
  const run = useMutation({
    mutationFn: async (a: Action) => {
      const { error } = a.kind === "paid" ? await supabase.rpc("admin_record_creator_paid", { application: a.applicationId, note })
        : a.kind === "resolve" ? await supabase.rpc("admin_resolve_payment_report", { application: a.applicationId, note })
        : a.kind === "extend" ? await supabase.rpc("admin_extend_payment_deadline", { campaign: a.campaignId, new_date: date, note })
        : await supabase.rpc("admin_remind_payment", { campaign: a.campaignId, note: note || null });
      if (error) throw error;
      return a;
    },
    onSuccess: (a) => {
      toast.success(a.kind === "paid" ? "Creator marked as paid." : a.kind === "resolve" ? "Report closed."
        : a.kind === "extend" ? "Deadline moved and brand notified." : "Reminder sent to the brand.");
      void queryClient.invalidateQueries({ queryKey: KEY });
      close();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const close = () => { setNote(""); setDate(""); onClose(); };
  if (!action) return null;

  const copy = {
    paid: { title: `Mark ${action.kind === "paid" ? action.who : ""} as paid`, body: `Use this after the ${action.kind === "paid" ? rupees(action.amount) : ""} payout reached the creator. It clears the overdue block for this creator.`, label: "Payment reference (UTR, transfer ID or how it was paid)", cta: "Mark as paid", required: true },
    resolve: { title: "Close this report", body: "Use this when the issue is sorted without recording a payment here, for example a duplicate or a mistaken report.", label: "What happened?", cta: "Close report", required: true },
    extend: { title: "Move the payment deadline", body: "The brand is notified. The overdue block lifts until the new date.", label: "Reason (shared with the brand)", cta: "Move deadline", required: true },
    remind: { title: "Send a payment reminder", body: `${action.kind === "remind" ? action.workspace : ""} gets a notification in their dashboard.`, label: "Message (optional)", cta: "Send reminder", required: false },
  }[action.kind];
  const ready = (!copy.required || note.trim().length > 0) && (action.kind !== "extend" || date >= todayIST());

  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.body}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) run.mutate(action); }}>
          {action.kind === "extend" && (
            <div className="space-y-1.5">
              <Label htmlFor="new-deadline">New deadline (currently {fmtDate(action.current)})</Label>
              <Input id="new-deadline" type="date" min={todayIST()} value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="action-note">{copy.label}</Label>
            <Textarea id="action-note" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} required={copy.required} />
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
            <Button type="submit" disabled={!ready || run.isPending}>{run.isPending ? "Saving…" : copy.cta}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SectionTitle({ icon: Icon, title, count, hint }: { icon: typeof Users; title: string; count: number; hint: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />{title}
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">{count}</span>
        </h2>
        <p className="text-sm text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

export function AdminPaymentIssues() {
  const issues = useAdminPaymentIssues();
  const [action, setAction] = useState<Action | null>(null);

  if (issues.isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading payment issues…</p>;
  if (issues.isError) return (
    <div className="flex items-center gap-3 rounded-2xl border p-4 text-sm">
      Couldn’t load payment issues. <Button size="sm" variant="outline" onClick={() => void issues.refetch()}>Retry</Button>
    </div>
  );

  const { campaigns, reports, history } = issues.data!;
  const today = todayIST();
  const overdue = campaigns.filter(c => c.overdue);
  const outstanding = overdue.flatMap(c => c.creators).reduce((s, c) => s + c.gross + c.fee, 0);
  const waiting = overdue.reduce((s, c) => s + c.creators.length, 0);

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={MessageSquareWarning} label="Creator reports" value={reports.length} tone={reports.length ? "danger" : undefined} />
        <Stat icon={AlertTriangle} label="Overdue campaigns" value={overdue.length} tone={overdue.length ? "danger" : undefined} />
        <Stat icon={Users} label="Creators waiting" value={waiting} tone={waiting ? "warn" : undefined} />
        <Stat icon={CircleDollarSign} label="Overdue amount" value={rupees(outstanding)} />
      </div>

      {campaigns.length === 0 && reports.length === 0 && (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-10 text-center">
          <CheckCircle2 className="size-8 text-emerald-500" aria-hidden="true" />
          <p className="font-semibold">All clear</p>
          <p className="text-sm text-muted-foreground">No overdue brand payments and no creator reports.</p>
        </div>
      )}

      {reports.length > 0 && (
        <section className="space-y-3">
          <SectionTitle icon={MessageSquareWarning} title="Creators saying they weren’t paid" count={reports.length}
            hint="Check with the brand, then mark the creator paid or close the report." />
          <ul className="grid gap-3 md:grid-cols-2">
            {reports.map(r => (
              <li key={r.application_id} className="flex flex-col gap-3 rounded-2xl border border-destructive/30 bg-card p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.creator_name ?? "Creator"}
                      {r.instagram_handle && <span className="ml-1.5 text-sm font-normal text-muted-foreground">@{r.instagram_handle}</span>}</p>
                    <p className="truncate text-sm text-muted-foreground">{r.campaign_name} · {r.workspace_name}</p>
                  </div>
                  <p className="shrink-0 text-right text-sm font-semibold tabular-nums">{rupees(r.gross)}</p>
                </div>
                <p className="text-xs text-muted-foreground">
                  Reported {ago(r.reported_at)}
                  {r.application_status === "paid" && <span className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-medium text-amber-600 dark:text-amber-400">Marked paid in records</span>}
                </p>
                {r.note && <p className="rounded-lg bg-muted p-2 text-sm">“{r.note}”</p>}
                <div className="mt-auto flex flex-wrap gap-2">
                  {r.application_status !== "paid" && (
                    <Button size="sm" onClick={() => setAction({ kind: "paid", applicationId: r.application_id, who: r.creator_name ?? "creator", amount: r.gross })}>Mark paid</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => setAction({ kind: "resolve", applicationId: r.application_id, who: r.creator_name ?? "creator" })}>Close report</Button>
                  <Button size="sm" variant="ghost" asChild><Link to={`/admin/campaigns/${r.campaign_id}`}>Open campaign</Link></Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {campaigns.length > 0 && (
        <section className="space-y-3">
          <SectionTitle icon={CalendarClock} title="Brand payments" count={campaigns.length}
            hint="Overdue first, then payments due in the next 7 days. Overdue workspaces can’t publish new campaigns." />
          <ul className="space-y-3">
            {campaigns.map(c => {
              const late = daysBetween(c.payment_due_date, today);
              const total = c.creators.reduce((s, x) => s + x.gross + x.fee, 0);
              const remindedRecently = !!c.last_reminded_at && Date.now() - Date.parse(c.last_reminded_at) < 12 * 3_600_000;
              return (
                <li key={c.campaign_id} className={cn("rounded-2xl border bg-card", c.overdue && "border-destructive/40")}>
                  <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold",
                          c.overdue ? "bg-destructive/15 text-destructive" : "bg-amber-500/15 text-amber-600 dark:text-amber-400")}>
                          {c.overdue ? `${late} day${late === 1 ? "" : "s"} overdue` : late === 0 ? "Due today" : `Due in ${-late} day${late === -1 ? "" : "s"}`}
                        </span>
                        <Link to={`/admin/campaigns/${c.campaign_id}`} className="font-semibold hover:underline">{c.campaign_name}</Link>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {c.workspace_name}{c.agency_name && ` · via ${c.agency_name}`} · due {fmtDate(c.payment_due_date)}
                        {c.last_reminded_at && ` · last reminded ${ago(c.last_reminded_at)}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold tabular-nums">{rupees(total)}</p>
                      <p className="text-xs text-muted-foreground">incl. platform fee</p>
                    </div>
                  </div>
                  <div className="divide-y border-t">
                    {c.creators.map(x => (
                      <div key={x.application_id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                        <span className="min-w-0 flex-1 truncate">
                          {x.creator_name ?? "Creator"}
                          {x.instagram_handle && <span className="ml-1.5 text-muted-foreground">@{x.instagram_handle}</span>}
                          {x.reported_not_received && <span className="ml-2 rounded bg-destructive/15 px-1.5 py-0.5 text-xs font-medium text-destructive">Reported unpaid</span>}
                        </span>
                        <span className="tabular-nums text-muted-foreground">{rupees(x.gross)} + {rupees(x.fee)} fee</span>
                        <Button size="sm" variant="outline" className="h-8"
                          onClick={() => setAction({ kind: "paid", applicationId: x.application_id, who: x.creator_name ?? "creator", amount: x.gross })}>
                          Mark paid
                        </Button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2 border-t p-3">
                    <Button size="sm" variant="secondary" disabled={remindedRecently}
                      title={remindedRecently ? "A reminder was sent in the last 12 hours" : undefined}
                      onClick={() => setAction({ kind: "remind", campaignId: c.campaign_id, campaign: c.campaign_name, workspace: c.workspace_name })}>
                      <BellRing className="mr-1.5 size-4" aria-hidden="true" />{remindedRecently ? "Reminded recently" : "Send reminder"}
                    </Button>
                    <Button size="sm" variant="ghost"
                      onClick={() => setAction({ kind: "extend", campaignId: c.campaign_id, campaign: c.campaign_name, current: c.payment_due_date })}>
                      <CalendarClock className="mr-1.5 size-4" aria-hidden="true" />Move deadline
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="space-y-3">
        <SectionTitle icon={History} title="Recent activity" count={history.length} hint="Every action on this page is recorded here." />
        {history.length === 0 ? <p className="text-sm text-muted-foreground">No actions yet.</p> : (
          <ol className="divide-y rounded-2xl border bg-card">
            {history.map(h => (
              <li key={h.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <span className="font-medium">{historyLabel[h.action] ?? h.action}</span>
                <span className="text-muted-foreground">{h.campaign_name}{h.creator_name && ` · ${h.creator_name}`}</span>
                {h.note && <span className="w-full text-muted-foreground sm:w-auto">“{h.note}”</span>}
                <span className="ml-auto text-xs text-muted-foreground">{ago(h.created_at)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <ActionDialog action={action} onClose={() => setAction(null)} />
    </div>
  );
}
