import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Notification } from "@/types/notification";

export function useNotifications() {
  const { user } = useAuth();
  const userId = user?.id;
  const channelId = useId();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["notifications", userId],
    enabled: Boolean(userId),
    staleTime: 30_000,
    queryFn: async () => {
      if (!userId) return { items: [], unreadCount: 0 };
      const [recent, unread] = await Promise.all([
        supabase.from("notifications").select("*").eq("user_id", userId)
          .order("created_at", { ascending: false }).limit(20),
        supabase.from("notifications").select("id", { head: true, count: "exact" })
          .eq("user_id", userId).or("is_read.eq.false,is_read.is.null"),
      ]);
      if (recent.error) throw recent.error;
      if (unread.error) throw unread.error;
      return { items: (recent.data ?? []) as Notification[], unreadCount: unread.count ?? 0 };
    },
  });

  useEffect(() => {
    if (!userId) return;
    const filter = "user_id=eq." + userId;
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["notifications", userId] }); };
    const channel = supabase.channel("notifications:" + userId + ":" + channelId)
      .on("postgres_changes", { schema: "public", table: "notifications", event: "INSERT", filter }, refresh)
      .on("postgres_changes", { schema: "public", table: "notifications", event: "UPDATE", filter }, refresh)
      .subscribe(status => { if (status === "SUBSCRIBED") refresh(); });
    return () => { void supabase.removeChannel(channel); };
  }, [channelId, queryClient, userId]);

  async function markAsRead(notificationId?: string) {
    if (!userId) return;
    const { error } = await supabase.rpc("mark_my_notifications_read", { notification_id: notificationId });
    if (error) throw error;
    await queryClient.invalidateQueries({ queryKey: ["notifications", userId] });
  }

  return {
    notifications: query.data?.items ?? [],
    unreadCount: query.data?.unreadCount ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    markAsRead,
  };
}
