import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CalendarClock, MessageSquareWarning } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { cn } from "@/lib/utils";

export type PaymentAction = {
  kind: "overdue" | "creator_not_paid" | "due_soon";
  workspace_id: string; workspace_name: string;
  campaign_id: string; campaign_name: string;
  payment_due_date: string | null; creators: number; amount: number | null; creator_name: string | null;
};

const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const fmtDate = (v: string) => new Date(v + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** Payment action items for one workspace, or for every workspace the user manages when workspace is null. */
export function usePaymentActions(workspace: string | null, enabled = true) {
  return useQuery({
    queryKey: ["payment-actions", workspace ?? "all"],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_payment_actions", { workspace });
      if (error) throw error;
      const d = (data ?? {}) as { items?: PaymentAction[]; blocked?: boolean };
      return { items: d.items ?? [], blocked: d.blocked === true };
    },
  });
}

function describe(item: PaymentAction) {
  const today = todayIST();
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (item.kind === "creator_not_paid") return {
    Icon: MessageSquareWarning, tone: "danger" as const,
    title: `${item.creator_name ?? "A creator"} says they haven’t been paid`,
    detail: `${item.campaign_name}. Pay them through Dotfluence, or contact our team if you already have.`,
    cta: "Pay creator",
  };
  const days = item.payment_due_date ? dayDiff(item.payment_due_date, today) : 0;
  if (item.kind === "overdue") return {
    Icon: AlertTriangle, tone: "danger" as const,
    title: `Payment overdue by ${plural(days, "day")}`,
    detail: `${item.campaign_name}: ${plural(item.creators, "creator")}${item.amount ? ` · ${rupees(item.amount)}` : ""}. New campaigns are paused until this is paid.`,
    cta: "Pay now",
  };
  return {
    Icon: CalendarClock, tone: "warn" as const,
    title: days === 0 ? "Creator payment due today" : `Creator payment due ${fmtDate(item.payment_due_date!)} (in ${plural(-days, "day")})`,
    detail: `${item.campaign_name}: ${plural(item.creators, "creator")}${item.amount ? ` · ${rupees(item.amount)}` : ""}.`,
    cta: "Review payment",
  };
}

/**
 * "Action required" panel for brand and agency dashboards.
 * Pass a workspace for a single client, or null on the agency overview to list every client.
 */
export function PaymentActionsPanel({ workspace, className, blockingOnly = false }: {
  workspace: string | null; className?: string;
  /** Show only overdue items (used on the create-campaign page). */
  blockingOnly?: boolean;
}) {
  const { role } = useAuth();
  const { setActiveBrandId } = useWorkspace();
  const navigate = useNavigate();
  const actions = usePaymentActions(workspace);
  const items = (actions.data?.items ?? []).filter(item => !blockingOnly || item.kind === "overdue");
  if (items.length === 0) return null;

  const showWorkspace = workspace === null;
  const blocked = actions.data!.blocked;
  const financePath = role === "agency" ? "/company/client-finance" : "/company/finance";
  const open = (item: PaymentAction) => {
    setActiveBrandId(item.workspace_id);
    navigate(financePath);
  };

  return (
    <section aria-labelledby="payment-actions-title"
      className={cn("overflow-hidden rounded-2xl border bg-card text-card-foreground",
        blocked ? "border-red-500/40" : "border-amber-500/40", className)}>
      <header className={cn("flex flex-wrap items-center justify-between gap-2 px-5 py-3",
        blocked ? "bg-red-500/10" : "bg-amber-500/10")}>
        <h2 id="payment-actions-title" className="flex items-center gap-2 font-semibold">
          <AlertTriangle className={cn("size-4", blocked ? "text-red-500" : "text-amber-500")} aria-hidden="true" />
          Action required
          <span className="rounded-full bg-background/60 px-2 py-0.5 text-xs tabular-nums">{items.length}</span>
        </h2>
        {blocked && <p className="text-xs font-medium text-red-600 dark:text-red-400">Publishing paused until overdue payments are made</p>}
      </header>
      <ul className="divide-y">
        {items.map(item => {
          const { Icon, tone, title, detail, cta } = describe(item);
          return (
            <li key={item.kind + item.campaign_id + (item.creator_name ?? "")} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-full",
                tone === "danger" ? "bg-red-500/15 text-red-500" : "bg-amber-500/15 text-amber-500")}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{title}</p>
                <p className="text-sm text-muted-foreground">
                  {showWorkspace && <span className="font-medium text-foreground/80">{item.workspace_name} · </span>}{detail}
                </p>
              </div>
              <button type="button" onClick={() => open(item)}
                className={cn("inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  tone === "danger" ? "bg-red-600 text-white hover:bg-red-500" : "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300")}>
                {cta}<ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
