import { ArrowLeft, Contact, CreditCard, ReceiptText, Ticket } from "lucide-react";
import { Link } from "react-router-dom";
import AdminNavbar from "@/components/adminNavbar";
import { CampaignAccessRequests } from "@/components/admin/CampaignAccessRequests";
import { InfluencerPurchases } from "@/components/admin/InfluencerPurchases";
import { CampaignCheckoutFinance } from "@/components/CampaignCheckoutFinance";
import { FinanceLinks } from "@/components/FinanceLinks";

const sections = [
  { title: "Campaign funding & payouts", description: "Review confirmed funding and record creator distributions.", href: "/admin/financials/payouts", icon: CreditCard },
  { title: "Publishing requests", description: "Review campaign passes and monthly plans, confirm payment, and activate access.", href: "/admin/financials/publishing", icon: Ticket },
  { title: "Transaction ledger", description: "Review historical transactions, settlement records, and receipts.", href: "/admin/financials/ledger", icon: ReceiptText },
  { title: "Discovery subscribers", description: "See the brands and agencies that bought Discovery access.", href: "/admin/financials/influencer-purchases", icon: Contact },
];

export default function AdminPaymentCenter({ section }: { section?: "payouts" | "publishing" | "influencer-purchases" }) {
  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        {section ? (
          <>
            <Link to="/admin/financials" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Financial Hub
            </Link>
            <h1 className="text-3xl font-bold tracking-tight">{section === "payouts" ? "Campaign payments" : section === "publishing" ? "Publishing requests" : "Discovery subscribers"}</h1>
            {section === "payouts" ? <CampaignCheckoutFinance /> : section === "publishing" ? <CampaignAccessRequests /> : <InfluencerPurchases />}
          </>
        ) : (
          <>
            <header className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 to-card p-6 sm:p-8">
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Financial Hub</h1>
              <p className="mt-2 text-muted-foreground">Open the payment workflow you need.</p>
            </header>
            <FinanceLinks items={sections} />
          </>
        )}
      </main>
    </div>
  );
}
