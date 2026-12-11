import { useAuth } from "@/hooks/useAuth";
import { useDashboardStats } from "@/hooks/useCampaigns";
import { CreatorPhoneAccess } from "./CreatorPhoneAccess";
import { WhatsAppPreference } from "./WhatsAppPreference";

function payout(value?: number) {
  return value == null ? "—" : "₹" + value.toLocaleString("en-IN");
}

export function StudioPayoutSummary() {
  const { user } = useAuth();
  const { data: totals } = useDashboardStats(user?.id ?? "");
  return <aside className="studio-side">
    <div className="studio-profile-hero">
      <div>
        <p className="studio-muted">Paid so far</p>
        <strong className="studio-stat-value">{payout(totals?.earnings)}</strong>
        <p className="studio-muted mt-3">Awaiting payout</p>
        <strong className="studio-stat-value">{payout(totals?.awaitingPayout)}</strong>
      </div>
    </div>
    <section className="studio-panel">
      <h3 className="font-bold">Why add payout details?</h3>
      <p className="studio-muted">Once a campaign completes, your payout goes to the account saved here.</p>
    </section>
  </aside>;
}

export function StudioAlertSettings() {
  const { user } = useAuth();
  return <div className="studio-alert-settings">
    <WhatsAppPreference compact />
    {user && <CreatorPhoneAccess userId={user.id} compact />}
  </div>;
}
