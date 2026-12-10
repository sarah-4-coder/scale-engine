import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ClipboardList, Search, Users } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import AdminNavbar from "@/components/adminNavbar";
import { TestServiceCheckout } from "@/components/TestServiceCheckout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { assignWorkspaceCreators, campaignHandoverLocked, describeWorkspaceAssignment } from "@/lib/workspaceCampaigns";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

type SourcingRequest = {
  id: string; workspace_name: string; campaign_name: string; brief: string; category: string; market: string;
  budget_rupees: number; creator_count: number; needed_by: string; status: "submitted" | "quoted" | "paid_test" | "delivered";
  fee_rupees: number | null; quote_count: number | null; delivery_by: string | null; quote_notes: string | null;
  test_payment_id: string | null; shortlist: { id: string; name: string | null; handle: string; note: string }[];
};
const stages = ["submitted", "quoted", "paid_test", "delivered"];
const stageLabels = ["Brief received", "Quote ready", "Test payment verified", "Shortlist delivered"];
const money = (value: number) => "₹" + value.toLocaleString("en-IN");
const date = (value: string) => new Date(value + "T00:00:00+05:30").toLocaleDateString("en-IN", {
  dateStyle: "medium", timeZone: "Asia/Kolkata",
});
const today = () => new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date());
const field = "grid min-w-0 gap-1.5 text-sm font-medium";

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
}

function BriefForm({ workspace }: { workspace: string }) {
  const client = useQueryClient();
  const [formKey, setFormKey] = useState(0);
  const submit = useMutation({
    mutationFn: async (request: Record<string, string>) => {
      const { error } = await supabase.rpc("submit_workspace_sourcing", { workspace, request });
      if (error) throw error;
    },
    onSuccess: async () => {
      setFormKey(value => value + 1);
      await client.invalidateQueries({ queryKey: ["workspace-sourcing"] });
      toast.success("Brief submitted. Your quote will appear here once it’s ready.");
    },
  });
  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6" aria-labelledby="sourcing-brief">
      <h2 id="sourcing-brief" className="text-lg font-semibold">Request a shortlist</h2>
      <p className="mt-1 text-sm text-muted-foreground">Tell us who you need. You’ll review a sourcing quote before paying.</p>
      <form key={formKey} className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={event => submit.mutate(formValues(event))}>
        <label className={field + " sm:col-span-2"}>Campaign name<Input required name="campaign_name" maxLength={120} placeholder="e.g. Summer product launch" /></label>
        <label className={field}>Niche or category<Input required name="category" maxLength={120} placeholder="e.g. Beauty, skincare" /></label>
        <label className={field}>Location or language<Input required name="market" maxLength={160} placeholder="e.g. Mumbai, Hindi and English" /></label>
        <label className={field}>Creator budget (₹)<Input required name="budget_rupees" type="number" min={1} max={100000000} step={1} /></label>
        <label className={field}>Number of creators<Input required name="creator_count" type="number" min={1} max={50} step={1} /></label>
        <label className={field}>Shortlist needed by<Input required name="needed_by" type="date" min={today()} /></label>
        <label className={field + " sm:col-span-2"}>Brief and deliverables<Textarea required name="brief" rows={4} maxLength={2500} placeholder="Describe the content formats, audience, and must-have criteria." /></label>
        {submit.isError && <p role="alert" className="text-sm text-destructive sm:col-span-2">{submit.error.message}</p>}
        <div className="sm:col-span-2"><Button type="submit" disabled={submit.isPending}>{submit.isPending ? "Submitting…" : "Submit brief"}</Button></div>
      </form>
    </section>
  );
}

function AdminSourcingActions({ request }: { request: SourcingRequest }) {
  const client = useQueryClient();
  const [handles, setHandles] = useState([{ handle: "", note: "" }]);
  const update = useMutation({
    mutationFn: async ({ action, details }: { action: string; details: Json }) => {
      const { error } = await supabase.rpc("admin_update_workspace_sourcing", { target: request.id, action, details });
      if (error) throw error;
    },
    onSuccess: async (_, { action }) => {
      await client.invalidateQueries({ queryKey: ["workspace-sourcing"] });
      toast.success(action === "quote" ? "Quote sent." : "Shortlist delivered.");
    },
  });
  if (request.status === "delivered") return null;
  if (request.status === "quoted") return <p className="text-sm text-muted-foreground">Waiting for the client to verify their Razorpay test payment.</p>;
  const quoting = request.status === "submitted";
  const count = request.quote_count ?? 1;
  const entries = Array.from({ length: count }, (_, index) => handles[index] ?? { handle: "", note: "" });
  const changeEntry = (index: number, key: "handle" | "note", value: string) => {
    setHandles(current => entries.map((entry, i) => i === index ? { ...(current[i] ?? entry), [key]: value } : current[i] ?? entry));
  };
  return (
    <details className="rounded-xl border bg-muted/15 p-4">
      <summary className="cursor-pointer text-sm font-semibold">{quoting ? "Prepare quote" : "Deliver shortlist"}</summary>
      {quoting ? (
        <form className="mt-4 grid gap-3 sm:grid-cols-3" onSubmit={event => update.mutate({ action: "quote", details: formValues(event) })}>
          <label className={field}>Sourcing fee (₹)<Input name="fee_rupees" type="number" min={1} max={1000000} required /></label>
          <label className={field}>Shortlist size<Input name="quote_count" type="number" min={1} max={50} defaultValue={request.creator_count} required /></label>
          <label className={field}>Delivery by<Input name="delivery_by" type="date" min={today()} defaultValue={request.needed_by >= today() ? request.needed_by : undefined} required /></label>
          <label className={field + " sm:col-span-3"}>What’s included<Textarea name="notes" maxLength={1000} placeholder="Optional scope or timing details" /></label>
          <div className="sm:col-span-3"><Button type="submit" disabled={update.isPending}>Send quote</Button></div>
        </form>
      ) : (
        <form className="mt-4 space-y-3" onSubmit={event => { event.preventDefault(); update.mutate({ action: "deliver", details: { creators: entries } }); }}>
          <p className="text-sm text-muted-foreground">Add {count} registered public creator profiles. Include why each fits and any availability you’ve confirmed.</p>
          {entries.map((entry, index) => <div key={index} className="grid gap-3 sm:grid-cols-[1fr_2fr]">
            <label className={field}>Creator {index + 1} handle<Input required value={entry.handle} maxLength={60} onChange={event => changeEntry(index, "handle", event.target.value)} placeholder="@handle" /></label>
            <label className={field}>Fit and availability<Input required value={entry.note} maxLength={500} onChange={event => changeEntry(index, "note", event.target.value)} /></label>
          </div>)}
          <Button type="submit" disabled={update.isPending}>Deliver shortlist</Button>
        </form>
      )}
      {update.isError && <p role="alert" className="mt-3 text-sm text-destructive">{update.error.message}</p>}
    </details>
  );
}

function Shortlist({ request, workspace }: { request: SourcingRequest; workspace?: string }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [selected, setSelected] = useState("");
  const [added, setAdded] = useState("");
  const campaigns = useQuery({
    queryKey: ["workspace-campaigns", user?.id, workspace, "sourcing-assignment"],
    enabled: !!workspace,
    queryFn: async () => {
      const { data, error } = await supabase.from("campaigns").select("id,name,managed_by_dotfluence,transfer_request_status")
        .eq("brand_id", workspace!).eq("status", "active").order("name");
      if (error) throw error;
      return (data ?? []).filter(campaign => !campaignHandoverLocked(campaign));
    },
  });
  const assign = useMutation({
    mutationFn: () => assignWorkspaceCreators(selected, { creator_ids: request.shortlist.map(creator => creator.id) }),
    onSuccess: result => {
      setAdded(describeWorkspaceAssignment(result));
      void client.invalidateQueries({ queryKey: ["workspace-campaigns"] });
    },
  });
  return (
    <section className="space-y-3" aria-label="Creator shortlist">
      <ul className="grid gap-2 sm:grid-cols-2">
        {request.shortlist.map(creator => <li key={creator.id} className="rounded-xl border bg-muted/15 p-3">
          <p className="font-medium">{creator.name || creator.handle}</p>
          <p className="text-xs text-muted-foreground">@{creator.handle.replace(/^@/, "")}</p>
          <p className="mt-2 break-words text-sm">{creator.note}</p>
        </li>)}
      </ul>
      {workspace && (
        campaigns.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading eligible campaigns…</p>
          : campaigns.isError ? <Button variant="outline" onClick={() => void campaigns.refetch()}>Retry campaigns</Button>
          : campaigns.data.length ? <div className="flex flex-wrap items-end gap-2">
            <label className={field + " flex-1"}>Add shortlist to campaign
              <select className="h-10 rounded-md border bg-background px-2" value={selected} onChange={event => { setSelected(event.target.value); setAdded(""); }}>
                <option value="">Choose a campaign</option>
                {campaigns.data.map(campaign => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
              </select>
            </label>
            <Button disabled={!selected || assign.isPending} onClick={() => assign.mutate()}>Add creators</Button>
          </div> : <Button asChild variant="outline"><Link to="/company/campaigns/new">Create a campaign</Link></Button>
      )}
      {added && <p role="status" className="text-sm">{added}</p>}
      {assign.isError && <p role="alert" className="text-sm text-destructive">{assign.error.message}</p>}
    </section>
  );
}

function RequestCard({ request, admin, workspace }: { request: SourcingRequest; admin: boolean; workspace?: string }) {
  const stage = stages.indexOf(request.status);
  return (
    <article className="min-w-0 space-y-4 rounded-2xl border bg-card p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="break-words text-lg font-semibold">{request.campaign_name}</h3>
          <p className="text-sm text-muted-foreground">{request.workspace_name} · {request.category} · {request.market}</p></div>
        <Badge variant="outline">{stageLabels[stage]}</Badge>
      </header>
      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{request.brief}</p>
      <dl className="grid grid-cols-2 gap-3 rounded-xl border p-3 text-sm sm:grid-cols-3">
        {[["Creator budget", money(request.budget_rupees)], ["Creators requested", request.creator_count], ["Needed by", date(request.needed_by)]].map(([caption, value]) =>
          <div key={caption}><dt className="text-xs text-muted-foreground">{caption}</dt><dd className="font-medium">{value}</dd></div>)}
      </dl>
      {request.fee_rupees != null && <section className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-4" aria-label="Sourcing quote">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="font-semibold">Sourcing quote</h4>
          <p className="text-xl font-semibold">{money(request.fee_rupees)}</p></div>
        <p className="text-sm text-muted-foreground">{request.quote_count} creators · Delivery by {request.delivery_by ? date(request.delivery_by) : "—"}. Creator compensation is separate.</p>
        {request.quote_notes && <p className="whitespace-pre-wrap break-words text-sm">{request.quote_notes}</p>}
        {request.test_payment_id && <p className="break-all text-xs text-muted-foreground">Razorpay test reference {request.test_payment_id}</p>}
      </section>}
      {!admin && request.status === "quoted" && <TestServiceCheckout requestId={request.id} />}
      {admin && <AdminSourcingActions request={request} />}
      {request.status === "delivered" && <Shortlist request={request} workspace={workspace} />}
    </article>
  );
}

export default function CreatorSourcing({ admin = false }: { admin?: boolean }) {
  const { user, role } = useAuth();
  const [params] = useSearchParams();
  const fromAgency = role === "agency" && params.get("from") === "agency";
  const { activeBrandId, isLoading, error, fetchWorkspaces } = useWorkspace();
  const workspace = admin ? undefined : activeBrandId ?? undefined;
  const [filter, setFilter] = useState("all");
  const requests = useQuery({
    queryKey: ["workspace-sourcing", user?.id, admin ? "admin" : workspace],
    enabled: !!user && (admin || (!!workspace && !isLoading)),
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error: readError } = await supabase.rpc("read_workspace_sourcing", { workspace });
      if (readError) throw readError;
      return data as unknown as SourcingRequest[];
    },
  });
  const visible = (requests.data ?? []).filter(request => filter === "all" || request.status === filter);
  return (
    <div className="min-h-screen bg-background">
      {admin ? <AdminNavbar /> : <BrandNavbar />}
      <main className={admin ? "mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6" : "workspace-page space-y-6"}>
        {!admin && <Link to={fromAgency ? "/agency/dashboard" : "/company/dashboard"} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {fromAgency ? "Agency dashboard" : "Workspace dashboard"}
        </Link>}
        {admin ? (
          <header className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-8">
            <Search className="mb-3 size-7 text-primary" aria-hidden="true" />
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Sourcing requests</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">Review incoming briefs, send quotes, and deliver creator shortlists.</p>
          </header>
        ) : <WorkspacePageHeader title="Managed sourcing"
          description="Share your campaign audience, budget, and timeline. Dotfluence will quote for a tailored creator shortlist." />}
        {!admin && !isLoading && !workspace && <div className="rounded-xl border p-4 text-sm">
          {error ? <Button variant="outline" onClick={() => void fetchWorkspaces()}>Retry loading your workspace</Button>
            : <Button asChild variant="outline"><Link to={role === "agency" ? "/company/profile-setup?mode=new" : "/company/profile-setup"}>Set up a workspace to submit a brief</Link></Button>}
        </div>}
        {!admin && workspace && <BriefForm key={workspace} workspace={workspace} />}
        {(admin || workspace) && <section className="space-y-4" aria-labelledby="requests-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="requests-heading" className="flex items-center gap-2 text-xl font-semibold"><ClipboardList className="size-5 text-primary" />{admin ? "Request queue" : "Workspace requests"}</h2>
            <label className={field}>Filter by status
              <select className="h-9 rounded-md border bg-background px-3" value={filter} onChange={event => setFilter(event.target.value)}>
                <option value="all">All requests</option>
                {stages.map((stage, index) => <option key={stage} value={stage}>{stageLabels[index]}</option>)}
              </select>
            </label>
          </div>
          {requests.isPending ? <p role="status">Loading sourcing requests…</p>
            : requests.isError ? <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm">Couldn’t load sourcing requests.<Button size="sm" variant="outline" onClick={() => void requests.refetch()}>Retry</Button></div>
            : visible.length ? visible.map(request => <RequestCard key={request.id} request={request} admin={admin} workspace={workspace} />)
            : <div className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
              <Users className="mx-auto mb-2 size-5" />{filter === "all" ? "No sourcing requests yet." : "No requests match this status."}
            </div>}
        </section>}
      </main>
    </div>
  );
}
