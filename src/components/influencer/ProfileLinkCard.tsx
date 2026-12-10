import { useQuery } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export function ProfileLinkCard({ userId }: { userId: string }) {
  const kit = useQuery({
    queryKey: ["creator-dashboard-media-kit", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data: profile, error } = await supabase.from("influencer_profiles")
        .select("id, instagram_handle, media_kit_enabled, media_kit_completed, services")
        .eq("user_id", userId).maybeSingle();
      if (error) throw error;
      if (!profile) return null;
      const { count, error: countError } = await supabase.from("portfolio_content")
        .select("id", { head: true, count: "exact" }).eq("influencer_id", profile.id);
      if (countError) throw countError;
      return { profile, portfolioCount: count ?? 0, serviceCount: Array.isArray(profile.services) ? profile.services.length : 0 };
    },
  });
  const live = Boolean(kit.data?.profile.media_kit_enabled && kit.data.profile.media_kit_completed);
  const handle = kit.data?.profile.instagram_handle;
  const url = handle ? new URL("/creators/" + encodeURIComponent(handle), window.location.origin) : null;

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url.href);
      toast.success("Media kit link copied.");
    } catch {
      toast.error("Could not copy your media kit link.");
    }
  }

  return <section className="studio-panel">
    <div className="studio-card-heading">
      <h2>Your media kit</h2>
      {kit.data && <span className="studio-chip" data-tone={live ? "good" : "warning"}>{live ? "Live" : "Draft"}</span>}
    </div>
    {kit.isLoading && <p className="studio-muted" role="status">Loading media kit…</p>}
    {kit.isError && <Button variant="secondary" className="studio-ghost mt-2" onClick={() => void kit.refetch()}>Retry loading media kit</Button>}
    {kit.data && <p className="studio-muted">{kit.data.portfolioCount} portfolio {kit.data.portfolioCount === 1 ? "item" : "items"} · {kit.data.serviceCount} {kit.data.serviceCount === 1 ? "service" : "services"}</p>}
    {url && <div className="studio-kit-url">
      {live ? <a href={url.href} target="_blank" rel="noopener noreferrer">{url.host + url.pathname}</a> : <span>{url.host + url.pathname}</span>}
    </div>}
    <div className="studio-kit-actions">
      {live && url && <Button className="studio-button" onClick={() => void copyLink()}><Copy size={16} /> Copy link</Button>}
      <Button variant="secondary" className="studio-ghost" asChild><Link to="/dashboard/media-kit/setup">Edit kit</Link></Button>
    </div>
  </section>;
}
