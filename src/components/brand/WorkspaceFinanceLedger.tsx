import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { exportToCSV } from "@/utils/csvUtils";

type LedgerEntry = {
  id: string; occurred_at: string | null; type: string; status: string;
  amount: number | null; currency: string | null; reference: string | null;
  campaign_id: string | null; campaign_name: string | null;
  buyer_workspace: string | null; access_until: string | null;
};

const labels: Record<string, string> = {
  brand_inflow: "Campaign collection", influencer_payout: "Creator payout", platform_fee: "Platform fee",
  agency_fee: "Agency fee", checkout_funding: "Checkout funding", recorded_distribution: "Recorded distribution",
  publishing_pass: "Campaign pass", publishing_subscription: "Monthly subscription",
  discovery_subscription: "Influencer Discovery subscription",
};
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

async function readLedger(workspace: string, clientOnly: boolean, signal: AbortSignal) {
  const entries: LedgerEntry[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await supabase.rpc("read_workspace_finance_activity", {
      workspace, page_offset: offset, client_only: clientOnly,
    }).abortSignal(signal);
    if (error) throw error;
    const page = data as unknown as LedgerEntry[];
    entries.push(...page);
    if (page.length < 100) return entries;
  }
}

export function WorkspaceFinanceLedger({ workspace, workspaceName, clientOnly = false }: { workspace: string; workspaceName?: string; clientOnly?: boolean }) {
  const { user, role } = useAuth();
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(50);
  const query = useQuery({
    queryKey: ["workspace-finance-ledger", user?.id, workspace, clientOnly],
    queryFn: ({ signal }) => readLedger(workspace, clientOnly, signal),
    enabled: !!user,
    refetchInterval: 15_000,
  });
  const entries = query.data ?? [];
  const term = search.trim().toLowerCase();
  const filtered = entries.filter(entry => (!category || entry.type === category) && (!status || entry.status === status)
    && (!term || [entry.campaign_name, entry.buyer_workspace, entry.reference, labels[entry.type]].some(value => value?.toLowerCase().includes(term))));
  const download = () => exportToCSV(filtered.map(entry => ({
    ...entry,
    type: labels[entry.type] ?? entry.type,
    campaign_name: safeCell(entry.campaign_name),
    buyer_workspace: safeCell(entry.buyer_workspace),
    status: entry.status === "verified_test" ? "Verified test payment" : entry.status,
    reference: safeCell(entry.reference),
  })), "Dotfluence_Workspace_Ledger", [
    { key: "occurred_at", header: "Date UTC" }, { key: "type", header: "Category" },
    { key: "campaign_name", header: "Campaign" }, { key: "amount", header: "Amount" },
    { key: "currency", header: "Currency" }, { key: "status", header: "Status" },
    { key: "reference", header: "Reference" },
    { key: "buyer_workspace", header: "Purchasing workspace" }, { key: "access_until", header: "Account access until UTC" },
  ]);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Transaction ledger</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {workspaceName ?? "Workspace"} · {clientOnly ? "Client campaigns and Discovery purchases" : role === "agency" ? "Campaign finance and agency-wide purchases" : "Campaign finance and brand purchases"} · IST
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 size-4" />Refresh</Button>
          <Button disabled={!filtered.length} onClick={download}><Download className="mr-2 size-4" />Export</Button>
        </div>
      </header>
      <section aria-label="Transaction history" className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1.5 text-sm font-medium">
            <span>Search</span>
            <Input placeholder="Campaign or reference" value={search} onChange={event => { setSearch(event.target.value); setVisible(50); }} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Category
            <select className="h-10 rounded-md border bg-background px-2" value={category}
              onChange={event => { setCategory(event.target.value); setVisible(50); }}>
              <option value="">All categories</option>
              {[...new Set(entries.map(entry => entry.type))].map(type => <option key={type} value={type}>{labels[type] ?? type}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">Status
            <select className="h-10 rounded-md border bg-background px-2 capitalize" value={status}
              onChange={event => { setStatus(event.target.value); setVisible(50); }}>
              <option value="">All statuses</option>
              {[...new Set(entries.map(entry => entry.status))].map(value => <option key={value} value={value}>{value === "verified_test" ? "Verified test payment" : value}</option>)}
            </select>
          </label>
        </div>
        {query.isError && <p role="alert" className="text-sm text-destructive">Couldn’t refresh transactions. Try Refresh again.</p>}
        {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading transactions…</p>
          : filtered.length ? <>
            <Table>
              <TableHeader><TableRow>
                  <TableHead>Date</TableHead><TableHead>Transaction</TableHead><TableHead>Campaign or workspace</TableHead>
                <TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead>
              </TableRow></TableHeader>
              <TableBody>{filtered.slice(0, visible).map(entry => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-xs">{entry.occurred_at ? date.format(new Date(entry.occurred_at)) : "—"}</TableCell>
                  <TableCell>
                    <div className="font-medium">{labels[entry.type] ?? entry.type}</div>
                    {entry.reference && <div className="break-all text-xs text-muted-foreground">{entry.reference}</div>}
                    {entry.buyer_workspace && entry.type === "publishing_pass" && <div className="text-xs text-muted-foreground">Client: {entry.buyer_workspace}</div>}
                    {entry.access_until && <div className="text-xs text-muted-foreground">Access until {date.format(new Date(entry.access_until))} IST</div>}
                  </TableCell>
                  <TableCell>{entry.campaign_id ? (
                    <Link className="text-primary hover:underline" to={`/company/campaigns/${entry.campaign_id}${entry.type === "publishing_pass" ? "" : "?tab=payouts"}`}>{entry.campaign_name ?? "Open campaign"}</Link>
                  ) : entry.type === "discovery_subscription" ? entry.buyer_workspace ?? "Account-wide" : entry.type === "publishing_pass" ? entry.campaign_name ?? "No campaign recorded" : entry.type === "publishing_subscription" ? "Account-wide publishing" : "Publishing access"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {entry.amount == null ? "—" : (entry.currency === "INR" ? "₹" : (entry.currency ?? "") + " ") + entry.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </TableCell>
                  <TableCell><Badge variant="outline" className="capitalize">{entry.status === "verified_test" ? "Verified test payment" : entry.status}</Badge></TableCell>
                </TableRow>
              ))}</TableBody>
            </Table>
            {filtered.some(entry => entry.type === "recorded_distribution") && (
              <p className="text-xs text-muted-foreground">A recorded distribution is an app record. Bank settlement is tracked separately.</p>
            )}
            {visible < filtered.length && <Button variant="outline" onClick={() => setVisible(value => value + 50)}>Show more</Button>}
          </> : !query.isError && <p className="py-4 text-sm text-muted-foreground">No transactions match this view.</p>}
      </section>
    </>
  );
}

function safeCell(value: string | null) {
  return value && /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
}
