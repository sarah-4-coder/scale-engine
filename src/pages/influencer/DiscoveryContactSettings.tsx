import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export default function DiscoveryContactSettings() {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ["discovery-contact-settings", user?.id];
  const settings = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_discovery_contact_settings", {});
      if (error) throw error;
      return data as { email?: string; phone?: string };
    },
  });
  const save = useMutation({
    mutationFn: async (form: FormData) => {
      const { error } = await supabase.rpc("save_discovery_contact_settings", {
        email: String(form.get("email") ?? ""), phone: String(form.get("phone") ?? ""),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: key });
      toast.success("Discovery contact settings saved.");
    },
  });
  return (
    <main className="creator-page mx-auto max-w-2xl space-y-5 px-4 py-5 sm:py-8">
      <Link to="/dashboard" className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="size-4" /> Creator dashboard</Link>
      <section className="space-y-4 rounded-xl sm:rounded-3xl border bg-card p-3.5 sm:p-6 sm:p-8">
        <h1 className="text-2xl font-semibold">Discovery contact details</h1>
        <p className="text-sm text-muted-foreground">Business details saved here are visible to brands and agencies with verified Discovery access. To remove them from Discovery, clear both fields and save.</p>
        {settings.isPending ? <p role="status">Loading settings…</p>
          : settings.isError ? <Button variant="outline" onClick={() => void settings.refetch()}>Retry loading settings</Button>
          : <form className="space-y-4" onSubmit={event => { event.preventDefault(); save.mutate(new FormData(event.currentTarget)); }}>
            <label className="grid gap-2 text-sm font-medium">Business email<Input name="email" type="email" maxLength={254} defaultValue={settings.data.email ?? ""} /></label>
            <label className="grid gap-2 text-sm font-medium">Business phone<Input name="phone" type="tel" maxLength={24} placeholder="+919876543210" defaultValue={settings.data.phone ?? ""} /></label>
            {save.isError && <p role="alert" className="text-sm text-destructive">Couldn’t save your contact details. Check that the email is valid and the phone includes a country code beginning with +.</p>}
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save settings"}</Button>
          </form>}
      </section>
    </main>
  );
}
