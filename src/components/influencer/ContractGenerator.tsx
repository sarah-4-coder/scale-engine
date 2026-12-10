/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Download,
  Check,
  Loader2,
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
}

export const ContractGenerator = ({
  campaignId,
  influencerId,
  campaignInfluencerId,
  campaignName,
}: ContractGeneratorProps) => {
  const { theme, themeKey } = useInfluencerTheme();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [contract, setContract] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);

  const { data: existingContract, isPending, isError, refetch } = useContract(campaignId, influencerId);
  const [signedAt, setSignedAt] = useState<string | null>(null);

  useEffect(() => {
    setContract(existingContract?.contract_text ?? null);
    setSigned(existingContract?.status === "signed");
    setSignedAt(existingContract?.signed_at ?? null);
  }, [existingContract, campaignInfluencerId]);

  const generateContract = async () => {
    setLoading(true);
    try {
      const { data: agreement, error } = await supabase.rpc("prepare_creator_agreement", {
        application_id: campaignInfluencerId,
      }).single();
      if (error) throw error;
      setContract(agreement.contract_text);
      setSigned(Boolean(agreement.signed_at));
      setSignedAt(agreement.signed_at);
      void queryClient.invalidateQueries({ queryKey: ["contract", campaignId, influencerId] });
    } catch (error) {
      toast.error(error && typeof error === "object" && "message" in error
        ? String(error.message) : "Couldn’t prepare this agreement.");
    } finally {
      setLoading(false);
    }
  };

  const signContract = async () => {
    if (!contract || loading || signed) return;
    setLoading(true);
    try {
      const { data: agreement, error } = await supabase.rpc("sign_creator_agreement", {
        application_id: campaignInfluencerId,
        expected_text: contract,
      }).single();
      if (error) throw error;
      setContract(agreement.contract_text);
      setSignedAt(agreement.signed_at);
      setSigned(true);
      void queryClient.invalidateQueries({ queryKey: ["contract", campaignId, influencerId] });
      void queryClient.invalidateQueries({ queryKey: ["campaign-application", campaignId, influencerId] });
      void queryClient.invalidateQueries({ queryKey: ["creator-agreement-status", influencerId] });
      toast.success("Agreement signed");
    } catch (error) {
      toast.error(error && typeof error === "object" && "message" in error
        ? String(error.message) : "Couldn’t sign this agreement. Please try again.");
      void refetch();
    } finally {
      setLoading(false);
    }
  };

  const downloadContract = () => {
    if (!contract) return;

    const signedCopy = signedAt ? contract + "\n\nSigned on " + new Date(signedAt).toLocaleString("en-IN") : contract;
    const blob = new Blob([signedCopy], { type: "text/plain" });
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
        {isPending ? <p role="status">Loading agreement…</p> : isError ? (
          <Button variant="outline" onClick={() => void refetch()}>Retry loading agreement</Button>
        ) : contract ? (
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
                        {signedAt ? new Date(signedAt).toLocaleString("en-IN") : "Signature recorded"}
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
                className={`flex-1 h-11 md:h-11 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200 shadow-sm'}`}
              >
                <Download className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2" />
                Download
              </Button>

              {existingContract?.status === "cancelled" ? <p role="status">Agreement cancelled</p> : !signed ? (
                <Button
                  onClick={signContract}
                  disabled={loading}
                  className={`flex-1 h-11 md:h-11 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white shadow-lg shadow-blue-100'}`}
                >
                  <Check className="h-3 w-3 md:h-4 md:w-4 mr-1.5 md:mr-2" />
                  {loading ? "Signing…" : "Sign agreement"}
                </Button>
              ) : (
                <div className="flex-1 flex items-center justify-center gap-1.5 md:gap-2 px-3 md:px-4 h-11 md:h-11 rounded-xl md:rounded-2xl bg-blue-500/10 text-blue-600 border border-blue-500/20">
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
            className={`w-full h-11 md:h-11 rounded-xl md:rounded-2xl font-black uppercase tracking-widest text-[10px] md:text-xs ${themeKey === 'dark' ? 'bg-white text-blue-600' : 'bg-blue-600 text-white shadow-lg shadow-blue-100'}`}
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
