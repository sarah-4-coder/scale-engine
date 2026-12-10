import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";

export const directWhatsAppEnabled = import.meta.env.VITE_WHATSAPP_DIRECT_ENABLED === "true";

export function WhatsAppPreference({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const client = useQueryClient();
  const queryKey = ["creator-whatsapp-preference", user?.id];
  const preference = useQuery({
    queryKey,
    enabled: directWhatsAppEnabled && Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("creator_whatsapp_preference", {});
      if (error) throw error;
      return data;
    },
  });
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { data, error } = await supabase.rpc("creator_whatsapp_preference", { opt_in: enabled });
      if (error) throw error;
      return data;
    },
    onSuccess: enabled => client.setQueryData(queryKey, enabled),
    onError: error => toast.error(error.message),
  });
  if (!directWhatsAppEnabled) return null;

  if (compact) {
    return <div className="studio-quick-row">
      <div><b>WhatsApp updates</b><p className="studio-muted">Campaign invitations on WhatsApp</p></div>
      {preference.isError ? (
        <Button variant="secondary" className="studio-ghost studio-small-button" onClick={() => void preference.refetch()}>Retry</Button>
      ) : (
        <button type="button" className="studio-switch" role="switch" aria-label="WhatsApp updates"
          aria-checked={Boolean(preference.data)} disabled={preference.isPending || toggle.isPending}
          onClick={() => toggle.mutate(!preference.data)} />
      )}
    </div>;
  }
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-4 text-card-foreground">
      <div>
        <h2 className="font-semibold">WhatsApp campaign updates</h2>
        <p className="text-sm text-muted-foreground">Allow Dotfluence to send campaign invitations to your verified WhatsApp number. You can opt out at any time.</p>
      </div>
      {preference.isError ? (
        <Button variant="outline" onClick={() => void preference.refetch()}>Retry loading preference</Button>
      ) : (
        <Button variant="outline" onClick={() => toggle.mutate(!preference.data)} disabled={preference.isPending || toggle.isPending}>
          {toggle.isPending ? "Saving…" : preference.data ? "Turn off WhatsApp updates" : "Opt in to WhatsApp"}
        </Button>
      )}
    </section>
  );
}
