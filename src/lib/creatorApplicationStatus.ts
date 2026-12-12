/**
 * One status rule for every creator screen (home, My applications, campaign detail),
 * so a campaign never shows "Completed" in one place and "Paid" in another.
 */
type StatusInput = {
  status: string;
  funding_status?: string | null;
  campaigns?: { status?: string | null } | null;
};

const finished = new Set(["completed", "paid"]);

/** The brand or Dotfluence closed (removed) the campaign. Admin "delete" archives it. */
export const isCampaignClosed = (campaign: { status?: string | null } | null | undefined) =>
  campaign?.status === "archived";

/**
 * - "paid" once the payout is recorded (status or settled funding).
 * - "campaign_closed" when the campaign was removed before this creator's work was finished.
 * - otherwise the application status as stored.
 */
export function creatorApplicationStatus(app: StatusInput, campaign = app.campaigns) {
  if (app.status === "paid" || app.funding_status === "settled") return "paid";
  if (isCampaignClosed(campaign) && !finished.has(app.status)) return "campaign_closed";
  return app.status;
}

export type CreatorApplicationGroup = "action" | "waiting" | "done" | "closed";

const doneStatuses = new Set(["completed", "paid", "rejected", "not_shortlisted", "withdrawn"]);

export function creatorApplicationGroup(app: StatusInput, hasAction: boolean): CreatorApplicationGroup {
  const status = creatorApplicationStatus(app);
  if (status === "campaign_closed") return "closed";
  if (doneStatuses.has(status)) return "done";
  return hasAction ? "action" : "waiting";
}
