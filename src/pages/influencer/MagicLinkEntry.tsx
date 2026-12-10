import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const MagicLinkEntry = () => {
  const { hash } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    handleMagicLink();
  }, [hash]);

  const handleMagicLink = async () => {
    try {
      const result = await supabase
        .rpc("resolve_creator_campaign_invite", { invite_hash: hash ?? "" })
        .maybeSingle();
      let stub = result.data;
      if (result.error?.code === "PGRST202") {
        // Compatible with environments where the invite migration has not been applied yet.
        const { data } = await supabase.from("invitation_stubs")
          .select("campaign_id, status, campaign:campaigns(name, slug)")
          .eq("unique_hash", hash ?? "").maybeSingle();
        if (data?.campaign_id && data.campaign) {
          stub = {
            campaign_id: data.campaign_id,
            campaign_name: data.campaign.name,
            campaign_slug: data.campaign.slug,
            status: data.status,
          };
        }
      }

      if (!stub) {
        toast.error("Invalid or expired magic link");
        navigate("/");
        return;
      }

      if (stub.status !== 'pending' && stub.status !== 'claimed') {
        toast.info("This invitation has expired.");
        navigate("/");
        return;
      }

      // 2. Store context for redirect after OTP
      sessionStorage.setItem("invited_via", "magic_link");
      sessionStorage.setItem("invitation_hash", hash || "");
      sessionStorage.setItem("campaign_context_slug", stub.campaign_slug || "");
      sessionStorage.setItem("invitation_campaign_id", stub.campaign_id);

      // 3. Redirect to the Campaign Apply page 
      toast.success(`You've been invited to ${stub.campaign_name || 'a new campaign'}!`);
      navigate(stub.campaign_slug ? "/i/" + encodeURIComponent(stub.campaign_slug) : "/apply/" + stub.campaign_id, { replace: true });

    } catch (error) {
      console.error("Magic link processing error:", error);
      toast.error("Process failed. Please try again.");
      navigate("/");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center space-y-6 bg-background">
      <div className="animate-spin rounded-full h-11 w-11 border-t-4 border-b-4 border-primary shadow-lg"></div>
      <div className="text-center space-y-2">
        <h2 className="text-2xl font-bold tracking-tight">Accessing your invitation...</h2>
        <p className="text-muted-foreground">Preparing your campaign dashboard.</p>
      </div>
    </div>
  );
};

export default MagicLinkEntry;
