import { AlertTriangle, ArrowLeft, ChevronRight, Contact, CreditCard, ReceiptText, Ticket } from "lucide-react";
import { Link } from "react-router-dom";
import AdminNavbar from "@/components/adminNavbar";
import { CampaignAccessRequests } from "@/components/admin/CampaignAccessRequests";
import { InfluencerPurchases } from "@/components/admin/InfluencerPurchases";
import { CampaignCheckoutFinance } from "@/components/CampaignCheckoutFinance";
import { FinanceLinks } from "@/components/FinanceLinks";
import { AdminPaymentIssues, useAdminPaymentIssues } from "@/components/admin/AdminPaymentIssues";

const sections = [
  { title: "Payment issues", description: "Overdue brand payments and creators who say they weren’t paid.", href: "/admin/financials/payment-issues", icon: AlertTriangle },
  { title: "Campaign funding & payouts", description: "Review confirmed funding and record creator distributions.", href: "/admin/financials/payouts", icon: CreditCard },
  { title: "Publishing requests", description: "Review campaign passes and monthly plans, confirm payment, and activate access.", href: "/admin/financials/publishing", icon: Ticket },
  { title: "Transaction ledger", description: "Review historical transactions, settlement records, and receipts.", href: "/admin/financials/ledger", icon: ReceiptText },
  { title: "Discovery subscribers", description: "See the brands and agencies that bought Discovery access.", href: "/admin/financials/influencer-purchases", icon: Contact },
];

type Section = "payouts" | "publishing" | "influencer-purchases" | "payment-issues";
const titles: Record<Section, string> = {
  "payouts": "Campaign payments",
  "publishing": "Publishing requests",
  "influencer-purchases": "Discovery subscribers",
  "payment-issues": "Payment issues",
};

/** Small alert on the hub so open payment issues are never missed. */
function PaymentIssuesAlert() {
  const { data } = useAdminPaymentIssues();
  if (!data) return null;
  const overdue = data.campaigns.filter(c => c.overdue).length;
  const reports = data.reports.length;
  if (overdue + reports === 0) return null;
  const parts = [
    overdue > 0 && `${overdue} overdue campaign${overdue === 1 ? "" : "s"}`,
    reports > 0 && `${reports} creator report${reports === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
  return (
    <Link to="/admin/financials/payment-issues"
      className="flex items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 transition-colors hover:bg-destructive/15">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-destructive/15 text-destructive">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Payment issues need attention</span>
        <span className="block text-sm text-muted-foreground">{parts}</span>
      </span>
      <ChevronRight className="size-5 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

export default function AdminPaymentCenter({ section }: { section?: Section }) {
  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        {section ? (
          <>
            <Link to="/admin/financials" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Financial Hub
            </Link>
            <h1 className="text-3xl font-bold tracking-tight">{titles[section]}</h1>
            {section === "payouts" ? <CampaignCheckoutFinance />
              : section === "publishing" ? <CampaignAccessRequests />
              : section === "payment-issues" ? <AdminPaymentIssues />
              : <InfluencerPurchases />}
          </>
        ) : (
          <>
            <header className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-card p-6 sm:p-8">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Financial Hub</h1>
              <p className="mt-2 text-muted-foreground">Open the payment workflow you need.</p>
            </header>
            <PaymentIssuesAlert />
            <FinanceLinks items={sections} />
          </>
        )}
      </main>
    </div>
  );
}
