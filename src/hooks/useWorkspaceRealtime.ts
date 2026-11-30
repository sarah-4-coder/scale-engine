import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const workspaceCampaignListChanged = "dotfluence:workspace-campaign-list-changed";
export const workspaceCampaignChanged = "dotfluence:workspace-campaign-changed";

export function workspaceCampaignChangeAffects(event: Event, campaignId: string) {
  const ids = (event as CustomEvent<string[] | null>).detail;
  return !ids || ids.includes(campaignId);
}

export function useWorkspaceRealtime(userId: string | undefined, role: string | null | undefined, workspaceIds: string, agencyId?: string) {
  const client = useQueryClient();

  useEffect(() => {
    if (!userId || (role !== "agency" && role !== "brand")) return;
    const pending = new Set<string>();
    const changedCampaigns = new Set<string>();
    let refreshAllCampaigns = false;
    let subscribed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function refresh() {
      timer = undefined;
      const keys = Array.from(pending);
      pending.clear();
      const ids = refreshAllCampaigns ? null : Array.from(changedCampaigns);
      changedCampaigns.clear();
      refreshAllCampaigns = false;
      for (const key of keys) {
        if (key === "workspace-brief" && ids) {
          void client.invalidateQueries({ queryKey: [key, userId], predicate: query => ids.some(id => id === query.queryKey[3]) });
        } else {
          void client.invalidateQueries({ queryKey: [key] });
        }
      }
      if (keys.includes("directory-assignment-campaigns")) window.dispatchEvent(new Event(workspaceCampaignListChanged));
      if (keys.includes("workspace-brief")) {
        window.dispatchEvent(new CustomEvent(workspaceCampaignChanged, { detail: ids }));
      }
    }

    function schedule(keys: string[], campaignId?: unknown) {
      for (const key of keys) pending.add(key);
      if (keys.includes("workspace-brief")) {
        if (typeof campaignId === "string") changedCampaigns.add(campaignId);
        else refreshAllCampaigns = true;
      }
      timer ??= setTimeout(refresh, 450);
    }

    function changedField(payload: { new: object; old: object }, field: "id" | "campaign_id") {
      const row = payload.new as Record<string, unknown>;
      const previous = payload.old as Record<string, unknown>;
      return row[field] ?? previous[field];
    }

    const campaignKeys = ["workspace-campaigns", "brand-dashboard", "agency-summary", "agency-inbox", "agency-activity", "workspace-brief", "directory-assignment-campaigns"];
    const channel = supabase.channel("workspace:" + userId);
    if (workspaceIds) {
      const filter = workspaceIds.split(",").length <= 100 ? "brand_id=in.(" + workspaceIds + ")" : undefined;
      channel.on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter }, payload => schedule(campaignKeys, changedField(payload, "id")));
    }
    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_influencers" }, payload => schedule(["workspace-campaigns", "brand-dashboard", "agency-summary", "agency-inbox", "agency-activity", "workspace-brief"], changedField(payload, "campaign_id")))
      .on("postgres_changes", { event: "*", schema: "public", table: "contracts" }, payload => schedule(["workspace-brief"], changedField(payload, "campaign_id")))
      .on("postgres_changes", { event: "*", schema: "public", table: "brand_profiles", filter: role === "agency" && agencyId ? "agency_id=eq." + agencyId : "user_id=eq." + userId }, () => schedule(["workspaces", "brand-dashboard"]))
      .on("postgres_changes", { event: "*", schema: "public", table: "agency_profiles", filter: "user_id=eq." + userId },
        () => schedule(["workspaces", "agency-profile", "agency-profile-editor"]))
      .subscribe(status => {
        if (status !== "SUBSCRIBED") return;
        if (subscribed) schedule([...campaignKeys, "workspaces", "agency-profile", "agency-profile-editor"]);
        subscribed = true;
      });

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [agencyId, client, role, userId, workspaceIds]);
}
