import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, ChevronRight, Copy, Download, ReceiptText, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import AdminNavbar from "@/components/adminNavbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { generateInvoice } from "@/lib/InvoiceGenerator";
import { exportToCSV } from "@/utils/csvUtils";

type Activity = {
  source: "ledger" | "checkout" | "publishing" | "discovery";
  id: string;
  occurred_at: string | null;
  type: string;
  status: string;
  amount: number | null;
  currency: string | null;
  description: string | null;
  reference: string | null;
  campaign_id: string | null;
  campaign_name: string | null;
  brand_name: string | null;
  agency_name: string | null;
  creator_name: string | null;
  instagram_handle: string | null;
  billing_account: string | null;
  access_until?: string | null;
};

const sourceLabels = { ledger: "Transaction ledger", checkout: "Campaign checkout", publishing: "Publishing access", discovery: "Influencer Discovery" };
const typeLabels: Record<string, string> = {
  brand_inflow: "Brand collection", influencer_payout: "Creator payout", platform_fee: "Platform fee",
  agency_fee: "Agency fee", checkout_funding: "Checkout funding", recorded_distribution: "Recorded distribution",
  publishing_pass: "Campaign pass", publishing_subscription: "Monthly subscription",
  discovery_subscription: "Influencer Discovery subscription", verified_test: "Verified test payment",
};
const label = (value: string) => typeLabels[value] ?? value.replace(/_/g, " ");
const account = (row: Activity) => row.source === "discovery" && row.agency_name && row.brand_name
  ? `${row.agency_name} / ${row.brand_name}`
  : row.billing_account || [row.agency_name, row.brand_name].filter(Boolean).join(" / ") || "Unassigned";
const formatDate = (value: string | null) => value ? new Date(value).toLocaleString("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
}) : "—";
const formatAmount = (amount: number | null, currency: string | null) => amount == null ? "—" : currency === "INR"
  ? "₹" + amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })
  : [currency, amount.toLocaleString("en-IN")].filter(Boolean).join(" ");
const ledgerDay = new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Kolkata" });
const activitySources = [
  { value: "", name: "All activity" },
  { value: "ledger", name: "Ledger entries" },
  { value: "checkout", name: "Campaign checkout" },
  { value: "publishing", name: "Publishing access" },
  { value: "discovery", name: "Discovery subscriptions" },
];

function ActivityStatus({ status }: { status: string }) {
  const tone = ["completed", "confirmed", "activated", "recorded", "verified_test"].includes(status)
    ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    : status === "pending" ? "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300"
    : ["failed", "declined"].includes(status) ? "border-destructive/25 bg-destructive/10 text-destructive" : "";
  return <Badge variant="outline" className={`capitalize ${tone}`}>{label(status)}</Badge>;
}

async function readActivity(signal: AbortSignal) {
  const rows: Activity[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.rpc("read_admin_finance_activity", { page_offset: offset }).abortSignal(signal);
    if (error?.code === "PGRST202" && offset === 0) {
      const legacy = await supabase.from("transactions")
        .select("id,created_at,type,status,amount,currency,description,provider_tx_id,campaign_id,campaigns(name),influencer_profiles(full_name,instagram_handle)")
        .order("created_at", { ascending: false }).abortSignal(signal);
      if (legacy.error) throw legacy.error;
      return {
        legacy: true,
        rows: (legacy.data ?? []).map((t): Activity => ({
          source: "ledger", id: t.id, occurred_at: t.created_at, type: t.type, status: t.status,
          amount: t.amount, currency: t.currency, description: t.description, reference: t.provider_tx_id,
          campaign_id: t.campaign_id, campaign_name: t.campaigns?.name ?? null, brand_name: null, agency_name: null,
          creator_name: t.influencer_profiles?.full_name ?? null, instagram_handle: t.influencer_profiles?.instagram_handle ?? null, billing_account: null,
        })),
      };
    }
    if (error) throw error;
    const page = data as unknown as Activity[];
    rows.push(...page);
    if (page.length < 500) return { rows, legacy: false };
  }
}

export default function AdminFinancials() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [client, setClient] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [visible, setVisible] = useState(50);
  const [selected, setSelected] = useState<Activity | null>(null);
  const query = useQuery({
    queryKey: ["admin-finance-activity", user?.id],
    queryFn: ({ signal }) => readActivity(signal),
    enabled: !!user,
    refetchInterval: 15_000,
  });
  const rows = query.data?.rows ?? [];
  const term = search.toLowerCase().trim();
  const dateRows = fromDate || toDate ? rows.filter(row => {
    if (!row.occurred_at) return false;
    const day = ledgerDay.format(new Date(row.occurred_at));
    return (!fromDate || day >= fromDate) && (!toDate || day <= toDate);
  }) : rows;
  const sourceRows = dateRows.filter(row => !source || row.source === source);
  const filtered = sourceRows.filter(row => (!category || row.type === category)
    && (!status || row.status === status) && (!client || account(row) === client)
    && (!term || [row.id, row.reference, row.campaign_name, row.creator_name, row.instagram_handle,
      row.description, account(row), label(row.type)].some(value => value?.toLowerCase().includes(term))));
  const unique = (values: string[]) => [...new Set(values)].sort((a, b) => a.localeCompare(b));
  const controls = [
    { title: "Category", placeholder: "All categories", value: category, change: setCategory, options: unique(sourceRows.map(row => row.type)), text: label },
    { title: "Status", placeholder: "All statuses", value: status, change: setStatus, options: unique(sourceRows.map(row => row.status)), text: label },
    { title: "Client", placeholder: "All clients", value: client, change: setClient, options: unique(sourceRows.map(account)), text: (key: string) => key },
  ];
  const hasFilters = !!(search || source || category || status || client || fromDate || toDate);
  const resetFilters = () => {
    setSearch(""); setSource(""); setCategory(""); setStatus(""); setClient("");
    setFromDate(""); setToDate(""); setVisible(50);
  };
  const completedRupees = (types: string[]) => dateRows.reduce((total, row) =>
    row.source === "ledger" && row.currency === "INR" && row.status === "completed" && types.includes(row.type)
      ? total + (row.amount ?? 0) : total, 0);
  const exportResults = () => exportToCSV(filtered.map(row => ({
    ...row,
    account: account(row),
    category: label(row.type),
  })).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key, typeof value === "string" && /^[\s]*[=+@-]/.test(value) ? "'" + value : value,
  ]))), "Dotfluence_Finance_Activity", [
    { key: "source", header: "Source" }, { key: "id", header: "Record ID" },
    { key: "occurred_at", header: "Date UTC" }, { key: "category", header: "Category" },
    { key: "account", header: "Client" }, { key: "campaign_name", header: "Campaign" },
    { key: "creator_name", header: "Creator" }, { key: "amount", header: "Amount" },
    { key: "currency", header: "Currency" }, { key: "status", header: "Status" },
    { key: "reference", header: "Reference" }, { key: "description", header: "Description" }, { key: "access_until", header: "Discovery access until UTC" },
  ]);

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-7">
          <div>
            <Link to="/admin/financials" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Financial Hub</Link>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Transaction ledger</h1>
            <p className="mt-2 text-sm text-muted-foreground">Collections, creator payouts, fees, and publishing access.</p>
            {query.dataUpdatedAt > 0 && <p className="mt-2 text-xs text-muted-foreground">Last synced {formatDate(new Date(query.dataUpdatedAt).toISOString())} IST</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="mr-2 size-4" />Refresh</Button>
            <Button disabled={!filtered.length} onClick={exportResults}><Download className="mr-2 size-4" />Export results</Button>
          </div>
        </header>
        {query.data?.legacy && <p role="status" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          Showing existing ledger transactions. The finance activity migration is required to sync checkout and publishing records here.
        </p>}
        <section aria-label="Completed ledger totals" className="grid gap-3 sm:grid-cols-3">
          {[
            { title: "Collections", amount: completedRupees(["brand_inflow"]), Icon: ArrowDownLeft },
            { title: "Creator payouts", amount: completedRupees(["influencer_payout"]), Icon: ArrowUpRight },
            { title: "Platform & agency fees", amount: completedRupees(["platform_fee", "agency_fee"]), Icon: ReceiptText },
          ].map(({ title, amount, Icon }) => (
            <div key={title} className="rounded-2xl border bg-card p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
                <Icon aria-hidden="true" className="size-9 rounded-xl bg-primary/10 p-2 text-primary" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">{query.data ? formatAmount(amount, "INR") : "—"}</p>
              <p className="mt-1 text-xs text-muted-foreground">Completed ledger entries · {fromDate || toDate ? "Selected dates" : "All dates"}</p>
            </div>
          ))}
        </section>
        <section aria-label="Finance activity" className="space-y-4 rounded-2xl border bg-card p-4 sm:p-5">
          <div role="group" aria-label="Activity source" className="flex flex-wrap gap-2">
            {activitySources.map(item => (
              <Button key={item.value} size="sm" variant={source === item.value ? "default" : "outline"}
                aria-pressed={source === item.value} onClick={() => {
                  setSource(item.value); setCategory(""); setStatus(""); setClient(""); setVisible(50);
                }}>
                {item.name}
              </Button>
            ))}
          </div>
          <label className="relative block">
            <span className="sr-only">Search finance activity</span>
            <Search aria-hidden="true" className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search campaign, client, creator, or reference" value={search}
              onChange={event => { setSearch(event.target.value); setVisible(50); }} />
          </label>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {controls.map(control => (
              <label key={control.title} className="grid min-w-0 gap-1.5 text-sm font-medium">
                {control.title}
                <select className="h-10 min-w-0 rounded-md border bg-background px-2" value={control.value}
                  onChange={event => { control.change(event.target.value); setVisible(50); }}>
                  <option value="">{control.placeholder}</option>
                  {unique(control.value ? [...control.options, control.value] : control.options).map(key => <option key={key} value={key}>{control.text(key)}</option>)}
                </select>
              </label>
            ))}
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">From (IST)
              <Input type="date" value={fromDate} max={toDate || undefined} onChange={event => {
                const value = event.target.value;
                setFromDate(value); if (toDate && value > toDate) setToDate(value); setVisible(50);
              }} />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">To (IST)
              <Input type="date" value={toDate} min={fromDate || undefined} onChange={event => {
                const value = event.target.value;
                setToDate(value); if (value && fromDate && value < fromDate) setFromDate(value); setVisible(50);
              }} />
            </label>
          </div>
          <div className="flex min-h-8 items-center justify-between gap-3 border-t pt-3">
            <p aria-live="polite" className="text-xs text-muted-foreground">
              {query.data ? `Showing ${Math.min(visible, filtered.length)} of ${filtered.length} records` : "Finance activity"}
            </p>
            {hasFilters && <Button size="sm" variant="ghost" onClick={resetFilters}>Clear filters</Button>}
          </div>
          {query.isError && <p role="alert" className="text-sm text-destructive">Couldn’t sync finance activity. Use Refresh to try again.</p>}
          {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading activity…</p>
            : filtered.length ? <>
              <div className="space-y-2 md:hidden">
                {filtered.slice(0, visible).map(row => (
                  <button type="button" key={row.source + ":" + row.type + ":" + row.id} onClick={() => setSelected(row)}
                    className="block w-full rounded-xl border p-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                    <span className="flex items-start justify-between gap-3">
                      <span className="font-semibold">{label(row.type)}</span>
                      <span className="whitespace-nowrap font-medium tabular-nums">{formatAmount(row.amount, row.currency)}</span>
                    </span>
                    <span className="mt-1 block text-sm text-muted-foreground">{account(row)}{row.campaign_name ? ` · ${row.campaign_name}` : ""}</span>
                    <span className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      {formatDate(row.occurred_at)} <ActivityStatus status={row.status} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="hidden overflow-hidden rounded-xl border md:block">
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Client & campaign</TableHead>
                  <TableHead className="text-right">Amount</TableHead><TableHead>Status</TableHead><TableHead>Details</TableHead>
                </TableRow></TableHeader>
                <TableBody>{filtered.slice(0, visible).map(row => (
                  <TableRow key={row.source + ":" + row.type + ":" + row.id}>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(row.occurred_at)}</TableCell>
                    <TableCell><div className="font-medium">{label(row.type)}</div><div className="text-xs text-muted-foreground">{sourceLabels[row.source]}</div></TableCell>
                    <TableCell><div>{account(row)}</div><div className="text-xs text-muted-foreground">{row.campaign_name ?? row.creator_name}</div></TableCell>
                    <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{formatAmount(row.amount, row.currency)}</TableCell>
                    <TableCell><ActivityStatus status={row.status} /></TableCell>
                    <TableCell><Button variant="ghost" size="sm" aria-label={`View ${label(row.type)} details`} onClick={() => setSelected(row)}>View <ChevronRight className="ml-1 size-4" /></Button></TableCell>
                  </TableRow>
                ))}</TableBody>
              </Table>
              </div>
              {visible < filtered.length && <Button variant="outline" onClick={() => setVisible(value => value + 50)}>Show more</Button>}
            </> : !query.isError && <p className="py-5 text-center text-sm text-muted-foreground">No records match these filters.</p>}
        </section>
      </main>
      <Dialog open={!!selected} onOpenChange={open => { if (!open) setSelected(null); }}>
        {selected && <DialogContent className="max-h-[85vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{label(selected.type)}</DialogTitle>
            <DialogDescription>{selected.description || sourceLabels[selected.source]}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-4">
            <span className="text-2xl font-semibold tabular-nums">{formatAmount(selected.amount, selected.currency)}</span>
            <ActivityStatus status={selected.status} />
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {[
              ["Date (IST)", formatDate(selected.occurred_at)], ["Source", sourceLabels[selected.source]],
              ["Client", account(selected)], ["Campaign", selected.campaign_name],
              ["Creator", selected.creator_name], ["Instagram", selected.instagram_handle],
              ["Record ID", selected.id], ["Payment reference", selected.reference],
              ...(selected.access_until ? [["Discovery access until (IST)", formatDate(selected.access_until)]] : []),
            ].map(([title, value]) => (
              <div key={title} className="min-w-0"><dt className="text-muted-foreground">{title}</dt><dd className="break-words font-medium">{value || "—"}</dd></div>
            ))}
          </dl>
          {selected.type === "recorded_distribution" && <p className="text-sm text-muted-foreground">This entry records an app distribution. It does not confirm a bank transfer.</p>}
          <div className="flex flex-wrap gap-2">
            {selected.reference && <Button variant="outline" onClick={() => {
              void navigator.clipboard.writeText(selected.reference!).then(
                () => toast.success("Payment reference copied."),
                () => toast.error("Couldn’t copy the reference."),
              );
            }}><Copy className="mr-2 size-4" />Copy reference</Button>}
            {selected.campaign_id && <Button asChild variant="outline"><Link to={"/admin/campaigns/" + selected.campaign_id + "?tab=payouts"}>Open campaign</Link></Button>}
            {selected.source === "ledger" && <Button variant="outline" onClick={() => generateInvoice({
              ...selected, created_at: selected.occurred_at, provider_tx_id: selected.reference,
              influencer_profiles: { full_name: selected.creator_name, instagram_handle: selected.instagram_handle },
              campaigns: { name: selected.campaign_name },
            })}>Print invoice</Button>}
          </div>
        </DialogContent>}
      </Dialog>
    </div>
  );
}
