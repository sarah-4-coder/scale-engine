import { Link } from "react-router-dom";
import StudioCampaignArt from "./StudioCampaignArt";

const statusLabels: Record<string, [string, string]> = {
  paid: ["Paid", "good"],
  completed: ["Completed", "good"],
  shortlisted: ["Shortlisted", "warning"],
  admin_negotiated: ["Counter offer", "warning"],
  applied: ["Applied", "info"],
  accepted: ["Accepted", "good"],
  product_sent: ["Product sent", "warning"],
  content_submitted: ["Under review", "info"],
  content_rejected: ["Revision requested", "warning"],
  campaign_closed: ["Campaign closed", "danger"],
};

export function StudioCampaignStatus({ status }: { status: string }) {
  const [label, tone] = statusLabels[status] ?? [status ? status[0].toUpperCase() + status.slice(1).replace(/_/g, " ") : "", ""];
  return <span className="studio-chip" data-tone={tone}>{label}</span>;
}

export default function StudioApplicationRow({ campaign, status, payout, action }: {
  campaign: { id: string; name: string; company?: string | null; type?: string | null };
  status: string;
  payout?: number | null;
  action?: { label: string; section: string } | null;
}) {
  const subtitle = [
    campaign.company,
    campaign.type === "barter" ? "Barter" : payout == null ? null : "₹" + payout.toLocaleString("en-IN"),
  ].filter(Boolean).join(" · ");
  return <Link className="studio-activity-row" to={`/dashboard/campaigns/my/${campaign.id}${action ? "#" + action.section : ""}`}>
    <StudioCampaignArt name={campaign.company || campaign.name} seed={campaign.id} size="thumbnail" />
    <div className="studio-activity-name"><b>{campaign.name}</b>{subtitle && <p className="studio-muted">{subtitle}</p>}</div>
    <div className="studio-activity-status">
      <StudioCampaignStatus status={status} />
      {action && <span className="studio-chip studio-chip-active">{action.label}</span>}
    </div>
  </Link>;
}
