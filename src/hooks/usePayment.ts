import { useAuth } from "@/hooks/useAuth";
import { loadRazorpayCheckout, razorpayEnabled, razorpayPayoutsEnabled, razorpayTestEnabled, razorpayUnavailableMessage } from "@/lib/razorpayCheckout";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface PaymentApplicant {
  id: string;
  influencer_id: string;
  status: string;
  final_payout: number | null;
  platform_fee_amount?: number | null;
  requested_payout?: number | null;
  influencer_profiles: {
    user_id: string;
    full_name: string;
  };
}

export interface PaymentCampaign {
  id: string;
  name: string;
  base_payout: number;
  managed_by_dotfluence?: boolean;
  execution_model?: 'agency' | 'brand_self' | 'brand_managed' | 'internal';
  platform_fee_percent?: number | null;
  brand_profiles?: {
    company_name: string;
    work_email: string;
  };
}

export type CampaignCheckoutStatus = {
  application_id: string; campaign_id: string; campaign_name: string; creator_name: string | null;
  funded_at: string; distributed_at: string | null; payout_delay_days: number | null;
  order_id: string | null; payment_id: string | null; checkout_paise: number | null; payer_name: string | null;
  gross_paise: number | null; fee_paise: number | null; net_paise: number | null;
};

// The campaign CRM and finance panel can observe the same query on one page.
const checkoutChannels = new Map<string, {
  channel: ReturnType<typeof supabase.channel>;
  observers: number;
}>();

export function useCampaignCheckoutStatus(campaignId?: string, adminQueue = false) {
  const { user, role } = useAuth();
  const userId = user?.id;
  const queryClient = useQueryClient();
  const topic = campaignId ? `campaign-checkout:${campaignId}`
    : adminQueue && role === "admin" ? "campaign-checkout:admin" : undefined;

  useEffect(() => {
    if (!userId || !topic) return;
    const subscriptionKey = `${userId}:${topic}`;
    let entry = checkoutChannels.get(subscriptionKey);
    if (!entry) {
      const refresh = () => {
        void queryClient.invalidateQueries({
          queryKey: ["campaign-checkout-status", campaignId, userId],
          exact: true,
        });
      };
      const channel = supabase.channel(topic, { config: { private: true } })
        .on("broadcast", { event: "changed" }, refresh)
        .subscribe(status => {
          if (status === "SUBSCRIBED") refresh();
        });
      entry = { channel, observers: 0 };
      checkoutChannels.set(subscriptionKey, entry);
    }
    const subscription = entry;
    subscription.observers++;
    return () => {
      subscription.observers--;
      // Allow another observer mounting during the same navigation to reuse it.
      queueMicrotask(() => {
        if (subscription.observers > 0 || checkoutChannels.get(subscriptionKey) !== subscription) return;
        checkoutChannels.delete(subscriptionKey);
        void supabase.removeChannel(subscription.channel);
      });
    };
  }, [campaignId, queryClient, topic, userId]);

  return useQuery({
    queryKey: ["campaign-checkout-status", campaignId, userId],
    enabled: Boolean(userId && topic),
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("read_campaign_checkout_status", { target: campaignId });
      if (error) throw error;
      return data as unknown as CampaignCheckoutStatus[];
    },
  });
}

export function expectedPayoutDate(fundedAt: string, days: number) {
  const date = new Date(fundedAt);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}

export const usePayment = (onSuccess?: () => void) => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const { data: checkoutStatuses } = useCampaignCheckoutStatus(id);
  const checkoutFundedIds = useMemo(() => new Set(checkoutStatuses?.map(item => item.application_id)), [checkoutStatuses]);
  const checkoutPaidIds = useMemo(() => new Set(checkoutStatuses?.filter(item => item.distributed_at).map(item => item.application_id)), [checkoutStatuses]);
  const [isProcessingPayment, setIsProcessingPayment] = useState<string | null>(null);

  const calculateFeesAndTax = (payout: number, model?: string, campaignFeePercent?: number | null) => {
    // Priority: Persisted DB percentage, or model-based default (15% managed, 5% self)
    const feePercent = (campaignFeePercent !== undefined && campaignFeePercent !== null)
      ? (campaignFeePercent / 100) 
      : (model === 'brand_managed' ? 0.17 : 0.07);

    const platformFee = Math.round(payout * feePercent);
    const tdsAmount = Math.round(payout * 0.10); // Standard 10% TDS
    const netPayout = payout - tdsAmount;
    
    return { platformFee, tdsAmount, netPayout };
  };

  const finalizePayment = async (
    applicant: PaymentApplicant, 
    campaign: PaymentCampaign, 
    payout: number, 
    fee: number,
    referenceId?: string,
    paymentMode: string = 'razorpay'
  ) => {
    try {
      const { tdsAmount, netPayout } = calculateFeesAndTax(payout, campaign.execution_model, campaign.platform_fee_percent);

      // 1. Update Status to Paid (Influencer settled)
      const { error: updateError } = await supabase
        .from("campaign_influencers")
        .update({ 
          status: "paid", // Change from completed to paid
          funding_status: "settled",
          tds_amount: tdsAmount,
          net_payout: netPayout,
          platform_fee_amount: fee,
          final_payout: payout
        } as any)
        .eq("id", applicant.id);

      if (updateError) throw updateError;

      // 2. Log Transactions (Ledger)
      const { data: { user } } = await supabase.auth.getUser();
      
      const { error: ledgerError } = await supabase.from("transactions").insert([
        {
          user_id: user?.id,
          campaign_id: campaign.id,
          contract_id: applicant.id,
          influencer_id: applicant.influencer_id,
          amount: payout + fee,
          type: "brand_inflow",
          status: "completed",
          provider_tx_id: referenceId,
          description: `Merchant Funding: ${applicant.influencer_profiles.full_name} for ${campaign.name}`
        },
        {
          user_id: applicant.influencer_profiles.user_id,
          campaign_id: campaign.id,
          contract_id: applicant.id,
          influencer_id: applicant.influencer_id,
          amount: payout,
          type: "influencer_payout",
          status: "completed",
          provider_tx_id: referenceId,
          description: `Payout Distributed: ${campaign.name} (${paymentMode})`
        },
        {
          user_id: user?.id,
          campaign_id: campaign.id,
          contract_id: applicant.id,
          influencer_id: applicant.influencer_id,
          amount: fee,
          type: campaign.execution_model === 'brand_managed' ? "agency_fee" : "platform_fee",
          status: "completed",
          provider_tx_id: referenceId,
          description: `Service Fee Collected: ${campaign.name}`
        }
      ] as any);

      if (ledgerError) throw ledgerError;

      toast.success("Merchant funded & payout distributed! Creator marked as PAID.");
      if (onSuccess) onSuccess();
    } catch (error: any) {
      console.error("Finalize payment error:", error);
      toast.error(error instanceof Error ? error.message : "Status updated but ledger logging failed.");
    } finally {
      setIsProcessingPayment(null);
    }
  };

  const handleApproveContent = async (applicant: any, campaign: any) => {
    setIsProcessingPayment(applicant.id);
    try {
      const payout = applicant.final_payout || campaign.base_payout;
      const { platformFee, tdsAmount, netPayout } = calculateFeesAndTax(payout, campaign.execution_model, campaign.platform_fee_percent);

      // Update to Completed, but Funding stays Unfunded
      const { error } = await supabase
        .from("campaign_influencers")
        .update({
          status: "completed", // Content approved, awaiting payment
          funding_status: "unfunded",
          final_payout: payout,
          platform_fee_amount: platformFee,
          tds_amount: tdsAmount,
          net_payout: netPayout
        } as any)
        .eq("id", applicant.id);

      if (error) throw error;

      toast.success("Content Approved! Awaiting merchant funding.");
      if (onSuccess) onSuccess();
    } catch (error: any) {
      toast.error("Failed to approve content: " + (error instanceof Error ? error.message : "Unknown error"));
    } finally {
      setIsProcessingPayment(null);
    }
  };

  const openFundingCheckout = async (applicationIds: string[], processingId: string, description: string) => {
    if (razorpayTestEnabled && applicationIds.some(id => checkoutFundedIds.has(id))) {
      toast.info("Select creators who haven’t already been funded.");
      return;
    }
    if (!applicationIds.length) return;
    if (!razorpayEnabled && !razorpayTestEnabled) {
      toast.info(razorpayUnavailableMessage);
      return;
    }
    if (isProcessingPayment) return;
    setIsProcessingPayment(processingId);
    const orderFunction = razorpayTestEnabled ? "create-razorpay-test-order" : "create-razorpay-order";
    try {
      const Checkout = await loadRazorpayCheckout();
      const { data, error } = await supabase.functions.invoke(orderFunction, {
        body: { applicationIds },
      });
      if (error) {
        const details = await error.context?.json?.().catch(() => null);
        throw new Error(details?.error || "Couldn’t prepare online funding.");
      }
      if (!data?.id || !data?.amount) throw new Error("Funding order was incomplete.");
      const checkout = new Checkout({
        key: razorpayTestEnabled ? data.keyId ?? import.meta.env.VITE_RAZORPAY_KEY_ID : import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: data.amount,
        currency: data.currency,
        name: "Dotfluence",
        description,
        order_id: data.id,
        handler: async (response: {
          razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
        }) => {
          try {
            const confirmation = await supabase.functions.invoke(orderFunction, {
              body: { action: "confirm", orderId: response.razorpay_order_id, paymentId: response.razorpay_payment_id,
                signature: response.razorpay_signature },
            });
            if (razorpayTestEnabled) {
              if (!confirmation.error && confirmation.data?.status === "test_confirmed" && confirmation.data.campaignRecorded) {
                await queryClient.invalidateQueries({ queryKey: ["campaign-checkout-status"] });
                toast.success("Funding confirmed. Selected creators are ready for distribution.");
              } else {
                toast.info("Waiting for Razorpay to confirm the payment.");
              }
              return;
            }
            if (confirmation.error || confirmation.data?.status !== "funded") {
              toast.info("Waiting for Razorpay to confirm the payment. Check the campaign before paying again.");
            } else {
              toast.success("Campaign funding confirmed.");
            }
            onSuccess?.();
          } catch {
            toast.error("Couldn’t record the checkout result. Check Razorpay before paying again.");
          } finally {
            setIsProcessingPayment(null);
          }
        },
        modal: { ondismiss: () => setIsProcessingPayment(null) },
        theme: { color: "#7C3AED" },
      });
      checkout.open();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t open checkout.");
      setIsProcessingPayment(null);
    }
  };

  const handleMerchantFunding = (applicant: PaymentApplicant, campaign: PaymentCampaign) =>
    openFundingCheckout([applicant.id], applicant.id, campaign.name);

  const handleBatchMerchantFunding = (campaignId: string, influencers: PaymentApplicant[]) =>
    openFundingCheckout(influencers.map(applicant => applicant.id), "batch-fund-" + campaignId,
      influencers.length + " creator applications");

  const handleManualPayout = async (applicant: any, campaign: any) => {
    setIsProcessingPayment('manual-payout-' + applicant.id);
    try {
      const manualTransferId = `man_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      await finalizePayment(
        applicant, 
        campaign, 
        applicant.final_payout, 
        applicant.platform_fee_amount, 
        manualTransferId, 
        'manual_transfer'
      );
      toast.success("Payout marked as paid manually!");
    } catch (error: any) {
      toast.error("Failed to mark payout: " + error.message);
    } finally {
      setIsProcessingPayment(null);
    }
  };

  const handleSystemPayoutDistribution = async (applicant: any, campaign: any) => {
    if (!razorpayPayoutsEnabled) {
      toast.info("Automatic payouts are unavailable. Use the authorized manual payout workflow.");
      return;
    }

    setIsProcessingPayment('payout-' + applicant.id);
    try {
      // Trigger Razorpay Payout (Transfer API via Edge Function)
      const { data, error } = await supabase.functions.invoke('distribute-payout', {
        body: { contractId: applicant.id }
      });

      if (error) throw error;
      if (!data?.results?.[0]?.transferData?.id) throw new Error("No transfer ID returned");
      
      const transferId = data.results[0].transferData.id;
      await finalizePayment(applicant, campaign, applicant.final_payout, applicant.platform_fee_amount, transferId, 'razorpay_route');
      toast.success("Payout distributed successfully!");
    } catch (error: any) {
      toast.error("Payout Distribution Failed: " + error.message);
    } finally {
      setIsProcessingPayment(null);
    }
  };

  const handleBatchSystemPayoutDistribution = async (campaignId: string, influencers: any[]) => {
    if (!razorpayPayoutsEnabled) {
      toast.info("Automatic payouts are unavailable. Use the authorized manual payout workflow.");
      return;
    }

    setIsProcessingPayment('batch-payout-' + campaignId);
    try {
      // Trigger Batch Razorpay Payouts
      const { data, error } = await supabase.functions.invoke('distribute-payout', {
        body: { batchIds: influencers.map(i => i.id) }
      });

      if (error) throw error;
      if (!data?.results) throw new Error("Invalid response from servers");

      for (const res of data.results) {
        const inf = influencers.find(i => i.id === res.id);
        if (inf && res.transferData?.id) {
          await finalizePayment(inf, { id: campaignId } as any, inf.final_payout, inf.platform_fee_amount, res.transferData.id, 'razorpay_route_batch');
        }
      }
      toast.success(`Successfully distributed payouts to ${influencers.length} influencers!`);
    } catch (error: any) {
      toast.error("Batch Distribution Failed: " + error.message);
    } finally {
      setIsProcessingPayment(null);
    }
  };

  return {
    isProcessingPayment,
    setIsProcessingPayment,
    handleApproveContent,
    handleMerchantFunding,
    handleBatchMerchantFunding,
    checkoutFundedIds,
    checkoutPaidIds,
    handleManualPayout,
    handlePayoutDistribution: handleSystemPayoutDistribution,
    handleBatchPayoutDistribution: handleBatchSystemPayoutDistribution,
    finalizePayment
  };
};

