/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Download,
  Check,
  Loader2,
  Shield,
  AlertCircle,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useContract } from "@/hooks/useContracts";
import { useQueryClient } from "@tanstack/react-query";

interface ContractGeneratorProps {
  campaignId: string;
  influencerId: string;
  campaignInfluencerId: string;
  campaignName: string;
  finalPayout: number;
  deliverables: string;
  timeline: string;
  brandName?: string;
  barter?: boolean;
}

export const ContractGenerator = ({
  campaignId,
  influencerId,
  campaignInfluencerId,
  campaignName,
  finalPayout,
  deliverables,
  timeline,
  brandName = "the Brand",
  barter = false,
}: ContractGeneratorProps) => {
  const { theme, themeKey } = useInfluencerTheme();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [contract, setContract] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);

  // Fetch existing contract if available
  const { data: existingContract } = useContract(campaignId, influencerId) as {
    data: { contract_text: string; status: string; metadata?: any; signed_at?: string; created_at?: string } | null;
  };

  // Load existing contract on mount
  useEffect(() => {
    if (existingContract) {
      const signature = existingContract.status === "signed" && existingContract.signed_at
        ? "\n\nSigned on " + new Date(existingContract.signed_at).toLocaleString("en-IN") : "";
      setContract(existingContract.contract_text + signature);
      setSigned(existingContract.status === "signed");
    }
  }, [existingContract]);

  const generateContract = async () => {
    setLoading(true);
    try {
      // Fetch influencer profile data
      const { data: profile, error: profileError } = (await supabase
        .from("influencer_profiles")
        .select("full_name, instagram_handle")
        .eq("id", influencerId)
        .single()) as { data: any; error: any };

      if (profileError || !profile) {
        console.error("Profile error:", profileError);
        throw new Error("Influencer profile not found");
      }

      // Get user email from auth
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        console.error("User error:", userError);
        throw new Error("User not found");
      }

      const creator = [profile.full_name || user.email, profile.instagram_handle && "@" + profile.instagram_handle]
        .filter(Boolean).join(" ");
      const contractText = [
        "CAMPAIGN AGREEMENT",
        "Campaign: " + campaignName,
        "Brand: " + brandName,
        "Creator: " + creator,
        "",
        "Deliverables: " + (deliverables || "See campaign brief"),
        "Timeline: " + (timeline || "See campaign brief"),
        "Compensation: " + (barter ? "Barter collaboration per campaign brief" : "₹" + finalPayout.toLocaleString("en-IN")),
      ].join("\n");

      const { error: insertError } = await supabase.from("contracts").insert({
        campaign_influencer_id: campaignInfluencerId,
        campaign_id: campaignId,
        influencer_id: influencerId,
        contract_text: contractText,
        status: "pending_signature",
        created_at: existingContract?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any);

      if (insertError) {
        console.error("Database insert error:", insertError);
        throw new Error("Failed to save contract to database");
      }

      setContract(contractText);
      toast.success("Agreement prepared for review");
    } catch (error) {
      console.error("Error generating contract:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Failed to generate contract. Please try again.";
      toast.error(errorMessage, {
        duration: 5000,
        description:
          error instanceof Error && error.message.includes("API key")
            ? "Contact your administrator to configure the API key."
            : undefined,
      });
    } finally {
      setLoading(false);
    }
  };

  const signContract = async () => {
    if (!contract) return;
    try {
      const { data: agreement, error } = await supabase.rpc("sign_creator_agreement", {
        application_id: campaignInfluencerId,
        expected_text: contract,
      }).single();
      if (error) throw error;
      const recordedSignature = agreement.signed_at
        ? "\n\nSigned on " + new Date(agreement.signed_at).toLocaleString("en-IN")
        : "";
      setContract(agreement.contract_text + recordedSignature);
      setSigned(true);
      void queryClient.invalidateQueries({ queryKey: ["contract", campaignId, influencerId] });
      void queryClient.invalidateQueries({ queryKey: ["campaign-application", campaignId, influencerId] });
      void queryClient.invalidateQueries({ queryKey: ["creator-agreement-status", influencerId] });
      toast.success("Agreement signed");
    } catch (error) {
      console.error("Error signing agreement:", error);
      toast.error("Couldn’t sign this agreement. Reload the campaign and try again.");
    }
  };

  const downloadContract = () => {
    if (!contract) return;

    const blob = new Blob([contract], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contract_${campaignName.replace(/\s+/g, "_")}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success("Contract downloaded!");
  };

  // Check if API key is configured

  return (
    <Card className={`${theme.card} ${theme.radius}`}>
      <CardHeader>
        <div className="flex items-center gap-3">
          <FileText className={`h-6 w-6 ${theme.accent}`} />
          <div>
            <CardTitle className={theme.text}>Smart Contract</CardTitle>
            <CardDescription className={theme.muted}>
              Review your campaign terms before signing
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* API Key Warning */}
        {/* Contract Display */}
        {contract ? (
          <div className="space-y-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`relative p-4 md:p-12 rounded-xl bg-white shadow-inner border ${themeKey === 'dark' ? 'border-white/10' : 'border-slate-200'} min-h-[300px] md:min-h-[400px] overflow-hidden`}
            >
              {/* Draft Watermark */}
              {!signed && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.03] rotate-[-25deg] select-none">
                  <span className="text-[60px] md:text-[120px] font-black text-black tracking-tighter">OFFER DRAFT</span>
                </div>
              )}

              <div className="relative z-10 font-serif text-slate-800 leading-relaxed text-sm md:text-base">
                <div className="text-center mb-8 pb-4 border-b border-slate-100">
                  <h3 className="text-xl font-bold uppercase tracking-[0.2em] text-slate-900 mb-2">Influencer Partnership Agreement</h3>
                  <p className="text-[10px] font-sans text-slate-400 uppercase tracking-widest">Digital Recording ID: {campaignId.split('-')[0]}-{influencerId.split('-')[0]}</p>
                </div>
                
                <div className="whitespace-pre-wrap">
                  {contract}
                </div>

                {signed && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="mt-12 pt-8 border-t border-slate-100 flex flex-col items-end"
                  >
                    <div className="text-right">
                      <p className="text-xs font-sans text-slate-400 uppercase mb-2">Digitally Signed By</p>
                      <p className="font-serif italic text-lg leading-none text-slate-900">/ e-Signed Digitally /</p>
                      <p className="text-[10px] font-sans text-slate-400 mt-1">
                        IP: {existingContract?.metadata?.ip || 'Verified Remote'} • {new Date(existingContract?.signed_at || '').toLocaleString()}
                      </p>
                    </div>
                  </motion.div>
                )}
              </div>
            </motion.div>

            {/* Action Buttons */}
            <div className="flex gap-3 md:gap-4">
              <Button
                onClick={downloadContract}
                variant="outline"
                className={`flex-1 h-11 md:h-14 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'}`}
              >
                <Download className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2" />
                Download
              </Button>

              {!signed ? (
                <Button
                  onClick={signContract}
                  className={`flex-1 h-11 md:h-14 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white shadow-lg shadow-blue-100'}`}
                >
                  <Check className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2" />
                  Sign Contract
                </Button>
              ) : (
                <div className="flex-1 flex items-center justify-center gap-1.5 md:gap-2 px-3 md:px-4 h-11 md:h-14 rounded-xl md:rounded-2xl bg-blue-500/10 text-blue-600 border border-blue-500/20">
                  <Check className="h-3 w-3 md:h-4 md:w-4" />
                  <span className="text-[10px] md:text-xs font-black uppercase tracking-widest text-center">Contract Signed</span>
                </div>
              )}
            </div>
          </div>
        ) : (
          <Button
            onClick={generateContract}
            disabled={loading}
            className={`w-full h-11 md:h-14 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white shadow-lg shadow-blue-100'}`}
          >
            {loading ? (
              <>
                <Loader2 className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <FileText className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2" />
                Prepare agreement
              </>
            )}
          </Button>
        )}

        {/* Info Text */}
        <p className={`text-[10px] font-bold uppercase tracking-widest text-center mt-4 ${theme.muted}`}>
          Campaign terms and signature record
        </p>
      </CardContent>
    </Card>
  );
};
