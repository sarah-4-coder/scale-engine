import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown, CreditCard, ReceiptText, Ticket } from "lucide-react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import BrandNavbar from "@/components/BrandNavbar";
import { CampaignCheckoutFinance } from "@/components/CampaignCheckoutFinance";
import { FinanceLinks } from "@/components/FinanceLinks";
import { WorkspaceFinanceLedger } from "@/components/brand/WorkspaceFinanceLedger";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import { CampaignPublishingPlans, useCampaignPublishingAccess } from "@/components/brand/CampaignPublishingPlans";
import { Button } from "@/components/ui/button";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

const sections = [
  { title: "Campaign funding & payouts", description: "Find a campaign, review confirmed funding and payout status, or open its funding workflow.", href: "/company/finance/campaigns", icon: CreditCard },
  { title: "Transaction ledger", description: "Find campaign payments, publishing charges, and payment references. Filter or export your activity.", href: "/company/finance/ledger", icon: ReceiptText },
  { title: "Plans & pricing", description: "Check your publishing access and compare a campaign pass with monthly access.", href: "/company/pricing", icon: Ticket },
];

function WorkspaceCampaignPayments({ workspace }: { workspace: string }) {
  const { user } = useAuth();
  const [selection, setSelection] = useState("");
  const campaigns = useQuery({
    queryKey: ["workspace-campaigns", "finance", user?.id, workspace],
    queryFn: async () => {
      const { data, error } = await supabase.from("campaigns").select("id,name")
        .eq("brand_id", workspace).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  if (campaigns.isPending) return <p role="status">Loading campaigns…</p>;
  if (campaigns.isError) return <Button variant="outline" onClick={() => void campaigns.refetch()}>Retry loading campaigns</Button>;
  if (!campaigns.data.length) return <p className="text-muted-foreground">This workspace has no campaigns yet.</p>;
  const campaign = campaigns.data.find(item => item.id === selection) ?? campaigns.data[0];
  return (
    <>
      <div className="flex flex-wrap items-end gap-4 rounded-2xl border bg-card p-4">
        <label className="grid min-w-0 flex-1 gap-2 text-sm font-medium">
          Campaign
          <select className="h-10 min-w-0 rounded-md border bg-background px-3"
            value={campaign.id} onChange={event => setSelection(event.target.value)}>
            {campaigns.data.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <Button asChild variant="outline"><Link to={`/company/campaigns/${campaign.id}`}>Open campaign <ArrowRight className="ml-2 size-4" /></Link></Button>
      </div>
      <CampaignCheckoutFinance key={campaign.id} campaignId={campaign.id} />
    </>
  );
}

function WorkspacePricing({ workspace }: { workspace: string }) {
  const { user, role } = useAuth();
  const [params] = useSearchParams();
  const { query, monthlyActive, canPublish } = useCampaignPublishingAccess(workspace, user?.id, true);
  return (
    <>
      <header className="mx-auto max-w-3xl px-2 py-6 text-center sm:py-10">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[.16em] text-primary">{role === "agency" ? "Agency" : "Brand"} publishing</p>
        <h1 className="font-serif text-4xl font-medium leading-tight tracking-tight sm:text-6xl">Campaign plans &amp; pricing</h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          Publish your first campaign free. After that, pay per campaign or get unlimited publishing for a month.
          {role === "agency" && " One plan covers your client workspaces."}
        </p>
      </header>
      {params.has("checkout") && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
        {query.data?.pending_plan ? "Checking your Razorpay payment. Keep this page open until access is confirmed." : "Check your current access below. Verified purchases appear in the transaction ledger."}
      </p>}
      {query.isPending ? <p role="status">Loading publishing plans…</p> : query.isError ? (
        <Button variant="outline" onClick={() => void query.refetch()}>Retry loading plans</Button>
      ) : query.data && (
        <>
          <CampaignPublishingPlans workspace={workspace} access={query.data} monthlyActive={monthlyActive} canPublish={canPublish} showOffers />
          {query.data.pending_plan && <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>Refresh publishing access</Button>}
          {canPublish && !query.data.free_available && <Button asChild variant="outline"><Link to="/company/campaigns/new">Create a campaign <ArrowRight className="ml-2 size-4" /></Link></Button>}
        </>
      )}
      <section className="rounded-3xl border bg-card p-5 sm:p-7" aria-labelledby="pricing-comparison">
        <h2 id="pricing-comparison" className="text-xl font-semibold">Compare publishing access</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead><tr className="border-b text-muted-foreground">
              {["", "First campaign", "Campaign pass", "Monthly subscription"].map(title => <th key={title} scope="col" className="px-3 py-3 font-medium">{title}</th>)}
            </tr></thead>
            <tbody>{[
              ["Self-managed campaigns", "One", "One additional campaign", "Unlimited for one month"],
              ["Roster, CRM and approvals", "Included", "Included", "Included"],
              ["Billing", "Free", "One-time payment", "Manual monthly renewal"],
              ["Creator compensation", "Separate", "Separate", "Separate"],
            ].map(([feature, ...values]) => (
              <tr key={feature} className="border-b last:border-b-0">
                <th scope="row" className="px-3 py-3 font-medium">{feature}</th>
                {values.map((value, index) => <td key={index} className="px-3 py-3 text-muted-foreground">{value}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>
      <section className="rounded-3xl border bg-card p-5 sm:p-7" aria-labelledby="pricing-faq">
        <h2 id="pricing-faq" className="mb-3 text-xl font-semibold">Billing questions</h2>
        {[
          ["How does the free campaign work?", "Your first self-managed campaign is included. An agency shares that free campaign across its client workspaces. Earlier published self-managed campaigns count."],
          ["What do I pay for creators?", "Publishing access is separate from creator compensation. The funding estimate displays the applicable creator fee before publishing. The existing first-campaign fee waiver and later 7% self-managed fee still apply."],
          ["Can I pay creators directly?", "Yes. The publishing plan covers your use of Dotfluence to run the campaign, including campaigns where you pay creators yourself."],
          ["What happens when my plan ends?", "You can finish existing campaigns and access their records. To publish another self-managed campaign, use an available pass or renew. Dotfluence-managed campaigns use separate pricing."],
        ].map(([title, detail]) => (
          <details key={title} className="group border-t py-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">{title}<ChevronDown className="size-4 shrink-0 transition group-open:rotate-180" /></summary>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">{detail}</p>
          </details>
        ))}
      </section>
    </>
  );
}

export default function WorkspacePayments({ section, agencyView = false, clientView = false }: {
  section?: "campaigns" | "pricing" | "ledger";
  agencyView?: boolean;
  clientView?: boolean;
}) {
  const [clientTab, setClientTab] = useState<"payouts" | "ledger">("payouts");
  const { activeBrandId, brands, isLoading, error, fetchWorkspaces } = useWorkspace();
  const { role } = useAuth();
  const { pathname, search, hash } = useLocation();
  const returnedWorkspace = new URLSearchParams(search).get("workspace");
  const pricingWorkspace = brands.some(brand => brand.id === returnedWorkspace) ? returnedWorkspace : activeBrandId;
  const workspaceName = brands.find(brand => brand.id === activeBrandId)?.company_name;
  // Keep existing bookmarks and provider return URLs working for agency users.
  if (role === "agency" && !agencyView && !clientView) {
    return <Navigate replace to={{ pathname: pathname.replace(/^\/company/, "/agency"), search, hash }} />;
  }
  const financePath = agencyView ? "/agency/finance" : "/company/finance";
  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar agencyView={agencyView} showWorkspaceSwitcher={!agencyView || section === "campaigns" || section === "ledger"} />
      <main className="workspace-page space-y-6">
        {clientView ? (
          <WorkspacePageHeader title="Client campaign finance" context={workspaceName ?? "Client workspace"}
            description="Review campaign funding, creator payouts, and transactions for this client." />
        ) : section ? (
          <Link to={section === "pricing" ? (agencyView ? "/agency/dashboard" : "/company/dashboard") : financePath} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {section === "pricing" ? "Back to dashboard" : "Financial Hub"}
          </Link>
        ) : (
          <WorkspacePageHeader title="Financial Hub" context={agencyView ? "Agency workspace" : workspaceName}
            description="Review campaign funding, creator payouts, and publishing access." />
        )}
        {!section && !clientView ? <FinanceLinks items={agencyView ? sections.map(item => ({ ...item, href: item.href.replace(/^\/company/, "/agency") })) : sections} /> : isLoading ? <p role="status">Loading workspace…</p>
          : error ? <Button variant="outline" onClick={() => void fetchWorkspaces()}>Retry loading workspaces</Button>
          : !activeBrandId ? (
            <section className="space-y-3 rounded-2xl border bg-card p-5">
              <h1 className="text-lg font-semibold">Set up a workspace</h1>
              <p className="text-sm text-muted-foreground">Create a workspace to view its payment records and publishing plans.</p>
              <Button asChild><Link to={role === "agency" ? "/company/profile-setup?mode=new" : "/company/profile-setup"}>Set up a workspace</Link></Button>
            </section>
          )
          : clientView ? (
            <>
              <nav aria-label="Client finance views" className="flex flex-wrap gap-2">
                <Button variant={clientTab === "payouts" ? "default" : "outline"} aria-pressed={clientTab === "payouts"} onClick={() => setClientTab("payouts")}>Campaign funding &amp; creator payouts</Button>
                <Button variant={clientTab === "ledger" ? "default" : "outline"} aria-pressed={clientTab === "ledger"} onClick={() => setClientTab("ledger")}>Transaction ledger</Button>
              </nav>
              {clientTab === "payouts" ? <WorkspaceCampaignPayments key={activeBrandId} workspace={activeBrandId} />
                : <WorkspaceFinanceLedger key={activeBrandId} workspace={activeBrandId} workspaceName={workspaceName} clientOnly />}
            </>
          )
          : section === "pricing" ? <WorkspacePricing workspace={pricingWorkspace ?? activeBrandId} />
          : section === "ledger" ? <WorkspaceFinanceLedger key={activeBrandId} workspace={activeBrandId} workspaceName={workspaceName} />
          : <>
            <WorkspacePageHeader title="Campaign payments" context={workspaceName} />
            <WorkspaceCampaignPayments key={activeBrandId} workspace={activeBrandId} />
          </>}
      </main>
    </div>
  );
}
