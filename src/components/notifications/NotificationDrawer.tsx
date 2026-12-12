import { X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { toast } from "sonner";
import type { Notification } from "@/types/notification";

interface NotificationDrawerProps {
  deviceControls?: React.ReactNode;
  notifications: Notification[];
  unreadCount: number;
  markAsRead: (id?: string) => Promise<void>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onClose: () => void;
}

export const NotificationDrawer = ({ deviceControls, notifications, unreadCount, markAsRead, isLoading, isError, onRetry, onClose }: NotificationDrawerProps) => {
  const navigate = useNavigate();
  const { setActiveBrandId } = useWorkspace();
  const markRead = (id?: string) => {
    void markAsRead(id).catch(() => toast.error("Couldn’t mark notifications as read."));
  };

  const handleClick = (n: Notification) => {
    if (!n.is_read) markRead(n.id);
    onClose();

    const leadId = n.metadata?.lead_id;
    if (n.role === "influencer" && typeof leadId === "string") {
      navigate("/dashboard/leads?lead=" + encodeURIComponent(leadId));
      return;
    }

    const requestId = n.metadata?.request_id;
    if (n.role === "admin" && n.type === "managed_campaign_request" && typeof requestId === "string") {
      navigate("/admin/campaigns?view=requests&request=" + encodeURIComponent(requestId));
      return;
    }
    // Payment deadlines, reminders and unpaid-creator reports open the action screens.
    if (n.type?.startsWith("payment_") || n.type === "creator_payment_missing") {
      if (n.role === "admin") { navigate("/admin/financials/payment-issues"); return; }
      if (n.role === "brand" || n.role === "agency") {
        const workspace = n.metadata?.workspace_id;
        if (typeof workspace === "string") setActiveBrandId(workspace);
        navigate("/company/dashboard");
        return;
      }
    }

    const campaignId = n.metadata?.campaign_id;
    if (!campaignId) {
      const workspace = n.metadata?.workspace_id;
      if ((n.role === "agency" || n.role === "brand") && typeof workspace === "string") setActiveBrandId(workspace);
      if (n.type === "account_registered" && n.role === "admin") navigate(n.metadata?.account_role === "influencer" ? "/admin/influencers" : "/admin/brands");
      if (n.type === "sourcing_request") navigate(n.role === "admin" ? "/admin/sourcing" : "/company/sourcing");
      if (n.type === "publishing_request") navigate(n.role === "admin" ? "/admin/financials/publishing" : n.role === "agency" ? "/agency/pricing" : "/company/pricing");
      if (n.type === "account_verification") navigate(workspace ? "/company/profile" : "/agency/profile");
      return;
    }

    if (n.role === "brand" || n.role === "agency") {
      const workspaceId = n.metadata?.workspace_id;
      if (typeof workspaceId === "string") setActiveBrandId(workspaceId);
      navigate("/company/campaigns/" + encodeURIComponent(campaignId) + (n.type === "managed_campaign_decision" ? "" : "/crm"));
      return;
    }

    // Role-based navigation
    if (n.role === "admin") {
      navigate(`/admin/campaigns/${encodeURIComponent(campaignId)}${n.type === "campaign_funding_confirmed" ? "?tab=payouts" : ""}`);
      return;
    }

    if (n.role === "influencer") {
      const section = n.metadata?.creator_section;
      const isAction = ["offer", "content", "payout", "delivery"].includes(section);
      navigate(isAction
        ? "/dashboard/campaigns/my/" + encodeURIComponent(campaignId) + "#" + section
        : "/dashboard/campaigns/all?campaign=" + encodeURIComponent(campaignId));
      return;
    }
  };

  return (
    <div aria-label="Notifications" className="fixed right-4 top-16 w-[calc(100%-2rem)] max-w-96 bg-card text-card-foreground border rounded-lg shadow-xl z-50">
      <div className="flex items-center justify-between p-4 border-b">
        <h3 className="font-semibold">Notifications</h3>
        {unreadCount > 0 && (
          <button type="button" className="text-sm text-primary hover:underline" onClick={() => markRead()}>Mark all read</button>
        )}
        <button type="button" aria-label="Close notifications" onClick={onClose}>
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="max-h-[400px] overflow-y-auto">
        {deviceControls}
        {isLoading && <p role="status" className="p-4 text-sm text-muted-foreground">Loading notifications…</p>}
        {isError && <button type="button" className="p-4 text-sm text-primary" onClick={onRetry}>Couldn’t load notifications. Retry</button>}
        {!isLoading && !isError && notifications.length === 0 && (
          <p className="p-4 text-sm text-muted-foreground">
            No notifications yet
          </p>
        )}

        {notifications.map((n) => (
          <button
            type="button"
            key={n.id}
            onClick={() => handleClick(n)}
            className={`block w-full p-4 border-b text-left hover:bg-muted ${
              !n.is_read ? "bg-muted/50" : ""
            }`}
          >
            <p className="font-medium text-sm">{n.title}</p>
            <p className="text-xs text-muted-foreground mt-1">{n.metadata?.workspace_name && <span>{n.metadata.workspace_name} · </span>}{n.message}</p>
          </button>
        ))}
      </div>
    </div>
  );
};
