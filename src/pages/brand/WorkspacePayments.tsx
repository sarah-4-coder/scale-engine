import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown, CreditCard, ReceiptText, Ticket } from "lucide-react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import BrandNavbar from "@/components/BrandNavbar";
import { CampaignCheckoutFinance } from "@/components/CampaignCheckoutFinance";
import { FinanceLinks } from "@/components/FinanceLinks";
import { WorkspaceFinanceLedger } from "@/components/brand/WorkspaceFinanceLedger";
import { WorkspaceSwitcher } from "@/components/brand/WorkspaceSwitcher";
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
      <header className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-card to-card px-5 py-12 text-center sm:py-16">
        <p className="text-sm font-semibold text-primary">{role === "agency" ? "Agency pricing" : "Brand pricing"}</p>
        <h1 className="mx-auto mt-3 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">Run one campaign or manage them all</h1>
        <p className="mx-auto mt-4 max-w-xl leading-relaxed text-muted-foreground">
          Start with one free campaign. Choose a pass for your next brief or monthly access if you publish regularly.
          {role === "agency" && " One plan covers your agency’s client workspaces."}
        </p>
      </header>
      {params.get("checkout") === "test" && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
        You returned from Razorpay Test Mode. Your publishing access and balance are unchanged.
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
  const { activeBrandId, brands, isLoading, error, fetchWorkspaces } = useWorkspace();
  const { role } = useAuth();
  const { pathname, search, hash } = useLocation();
  const workspaceName = brands.find(brand => brand.id === activeBrandId)?.company_name;
  // Keep existing bookmarks and provider return URLs working for agency users.
  if (role === "agency" && !agencyView && !clientView) {
    return <Navigate replace to={{ pathname: pathname.replace(/^\/company/, "/agency"), search, hash }} />;
  }
  const financePath = agencyView ? "/agency/finance" : "/company/finance";
  return (
    <div className="min-h-screen bg-background">
      {agencyView ? (
        <header className="border-b bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
            <Link to="/agency/dashboard" className="inline-flex items-center gap-2 text-sm font-semibold hover:text-primary">
              <ArrowLeft className="size-4" /> Agency dashboard
            </Link>
            {section && section !== "pricing" && <div className="max-w-full [&>div]:mb-0 [&>div]:px-0"><WorkspaceSwitcher /></div>}
          </div>
        </header>
      ) : <BrandNavbar />}
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        {clientView ? (
          <header className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-card p-6 sm:p-8">
            <Link to="/company/dashboard" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Client workspace
            </Link>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Client campaign finance</h1>
            <p className="mt-2 text-muted-foreground">Funding, creator payouts, and campaign transactions for {workspaceName ?? "the selected client"}.</p>
          </header>
        ) : section ? (
          <Link to={financePath} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> Financial Hub
          </Link>
        ) : (
          <header className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-card p-6 sm:p-8">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Financial Hub</h1>
            <p className="mt-2 text-muted-foreground">Campaign payments and publishing access for {agencyView ? "your agency" : workspaceName ?? "your workspace"}.</p>
          </header>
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
              <WorkspaceCampaignPayments key={activeBrandId} workspace={activeBrandId} />
              <WorkspaceFinanceLedger key={"ledger:" + activeBrandId} workspace={activeBrandId} workspaceName={workspaceName} clientOnly />
            </>
          )
          : section === "pricing" ? <WorkspacePricing workspace={activeBrandId} />
          : section === "ledger" ? <WorkspaceFinanceLedger key={activeBrandId} workspace={activeBrandId} workspaceName={workspaceName} />
          : <>
            <header><h1 className="text-3xl font-bold tracking-tight">Campaign payments</h1><p className="mt-1 text-muted-foreground">{workspaceName}</p></header>
            <WorkspaceCampaignPayments key={activeBrandId} workspace={activeBrandId} />
          </>}
      </main>
    </div>
  );
}
