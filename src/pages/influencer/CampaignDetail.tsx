import StudioCampaignArt from "@/components/influencer/StudioCampaignArt";
import { expectedPayoutDate, useCampaignCheckoutStatus } from "@/hooks/usePayment";
/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect, memo } from "react";
import { useParams, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  DollarSign,
  Target,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  MessageSquare,
  MapPin,
  Globe,
  Link as LinkIcon,
  Send,
  RefreshCw,
  LogOut,
  ChevronDown,
  ChevronUp,
  FileText as FileIcon,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { generateInvoice } from "@/lib/InvoiceGenerator";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import AmbientLayer from "@/components/ambient/AmbientLayer";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DetailSkeleton } from "@/components/influencer/Skeletons";
import {
  useCampaign,
  useCampaignApplication,
  useInfluencerProfile,
  usePayoutTransaction,
} from "@/hooks/useCampaigns";
import { ContractGenerator } from "@/components/influencer/ContractGenerator";
import { useContract } from "@/hooks/useContracts";

/* --------------------------------
   TYPES
-------------------------------- */
interface Campaign {
  id: string;
  name: string;
  description: string | null;
  niches: string[];
  deliverables: string;
  timeline: string;
  base_payout: number;
  type?: string | null;
  admin_user_id: string;
  payout_delay_days?: number;
  brand_profiles?: {
    company_name?: string;
    description: string;
    industry: string;
    city: string;
    state: string;
    company_website: string;
    is_verified: boolean;
    company_size: string;
    contact_person_name: string;
    contact_person_designation: string;
  };
  execution_model: 'agency' | 'brand_self' | 'brand_managed' | 'internal';
  is_platform_secured: boolean;
  platform_fee_percent?: number;
}

interface Application {
  id: string;
  campaign_id: string;
  status: string;
  requested_payout: number | null;
  final_payout: number | null;
  posted_link?: string[] | null;
  negotiation_note?: string | null;
  negotiation_requested?: boolean;
  funding_status?: 'unfunded' | 'funded' | 'settled';
  barter_delivery_status?: 'pending' | 'shipped' | 'received' | null;
  tds_amount?: number;
  net_payout?: number;
  completed_at?: string | null;
  platform_fee_amount?: number;
}

const getRequiredLinksCount = (deliverables: string): number => {
  const matches = deliverables.match(/\d+/g);
  if (!matches) return 1;
  return matches.map(Number).reduce((a, b) => a + b, 0);
};

const CampaignDetail = () => {
  const { campaignId } = useParams<{ campaignId: string }>();
  const { user } = useAuth();
  const { data: checkoutStatuses } = useCampaignCheckoutStatus(campaignId);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    theme,
    themeKey,
    loading: themeLoading,
  } = useInfluencerTheme();

  /* -------------------------------
     REACT QUERY HOOKS - Automatic caching & real-time updates
  ------------------------------- */
  const { data: profile } = useInfluencerProfile(user?.id || "");
  //@ts-ignore
  const influencerId = profile?.id;

  // Campaign data (cached for 5 min)
  const { data: campaign, isLoading: campaignLoading } = useCampaign(
    campaignId || "",
  ) as { data: Campaign | undefined; isLoading: boolean };

  // Application data (auto-refetches every 10 sec for status updates)
  const { data: application, isLoading: appLoading } = useCampaignApplication(
    campaignId || "",
    influencerId || "",
  ) as { data: Application | undefined; isLoading: boolean };

  interface Contract {
    id: string;
    status: string;
    signed_at?: string | null;
  }

  const { data: contract } = useContract(
    campaignId || "",
    influencerId || "",
  ) as { data: Contract | undefined };
  
  const { data: payoutTransaction } = usePayoutTransaction(application?.status === "paid" || application?.funding_status === "settled" ? application.id : "");

  const loading = campaignLoading || appLoading;

  /* -------------------------------
     LOCAL STATE
  ------------------------------- */
  // Negotiation state
  const [showNegotiationModal, setShowNegotiationModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [requestedPayout, setRequestedPayout] = useState("");
  const [note, setNote] = useState("");

  // Content submission state
  const [postedLinks, setPostedLinks] = useState<
    { label: string; url: string }[]
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const { hash } = useLocation();
  const [showContract, setShowContract] = useState(false);

  useEffect(() => {
    if (loading || !application || !hash) return;
    const section = hash.slice(1) === "next-action"
      ? application.status === "product_sent" && application.barter_delivery_status !== "received" ? "delivery"
        : contract && contract.status !== "signed" ? "agreement" : "content"
      : hash.slice(1);
    if (section === "agreement") setShowContract(true);
    const frame = requestAnimationFrame(() => {
      document.getElementById(section)?.scrollIntoView({ block: "start" });
    });
    return () => cancelAnimationFrame(frame);
  }, [application?.id, application?.status, application?.barter_delivery_status, contract?.status, hash, loading]);

  /* -------------------------------
     INITIALIZE CONTENT FIELDS
  ------------------------------- */
  useEffect(() => {
    if (campaign) {
      //@ts-ignore
      const count = getRequiredLinksCount(campaign.deliverables);
      setPostedLinks(
        Array.from({ length: count }, () => ({ label: "", url: "" })),
      );
    }
  }, [campaign]);

  /* -------------------------------
     REAL-TIME SUBSCRIPTION
  ------------------------------- */
  useEffect(() => {
    if (!influencerId || !campaignId) return;

    const subscription = supabase
      .channel(`campaign_${campaignId}_influencer_${influencerId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "campaign_influencers",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          console.log("Real-time update:", payload);
          // Invalidate query cache to trigger refetch
          queryClient.invalidateQueries({
            queryKey: ["campaign-application", campaignId, influencerId],
          });
        },
      )
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, [influencerId, campaignId, queryClient]);

  /* -------------------------------
     REDIRECT IF NO DATA
  ------------------------------- */
  useEffect(() => {
    if (!loading && !campaign) {
      toast.error("Campaign not found");
      navigate("/dashboard/campaigns/my");
    }
    if (!loading && campaign && !application) {
      toast.error("Application not found");
      navigate("/dashboard/campaigns/my");
    }
  }, [loading, campaign, application, navigate]);

  /* -------------------------------
     NEGOTIATION ACTIONS
  ------------------------------- */
  const submitNegotiation = async () => {
    if (!campaignId || !requestedPayout || !influencerId || !campaign) return;

    const { error } = await supabase
      .from("campaign_influencers")
      //@ts-ignore
      .update({
        requested_payout: Number(requestedPayout),
        negotiation_note: note,
        status: "influencer_negotiated",
      })
      .eq("campaign_id", campaignId)
      .eq("influencer_id", influencerId);

    if (error) {
      toast.error("Failed to submit negotiation");
      return;
    }

    // Send notification to admin

    toast.success("Negotiation request sent");
    setShowNegotiationModal(false);
    setRequestedPayout("");
    setNote("");

    // Invalidate cache to trigger refetch
    queryClient.invalidateQueries({
      queryKey: ["campaign-application", campaignId, influencerId],
    });
  };

  const acceptCounterOffer = async () => {
    if (!campaignId || !influencerId || !campaign) return;

    const { error } = await supabase
      .from("campaign_influencers")
      //@ts-ignore
      .update({
      status: "accepted",
      final_payout: application.requested_payout || campaign.base_payout,
      })
      .eq("campaign_id", campaignId)
      .eq("influencer_id", influencerId);

    if (error) {
      toast.error("Failed to accept offer");
      return;
    }

    // Send notification to admin

    toast.success("Offer accepted!");
    queryClient.invalidateQueries({
      queryKey: ["campaign-application", campaignId, influencerId],
    });
  };

  const acceptBaseOffer = async () => {
    if (!campaignId || !influencerId || !campaign) return;

    const { error } = await supabase
      .from("campaign_influencers")
      //@ts-ignore
      .update({
      status: "accepted",
      final_payout: campaign.base_payout,
      })
      .eq("campaign_id", campaignId)
      .eq("influencer_id", influencerId);

    if (error) {
      toast.error("Failed to accept offer");
      return;
    }

    // Send notification to admin

    toast.success("Offer accepted!");
    queryClient.invalidateQueries({
      queryKey: ["campaign-application", campaignId, influencerId],
    });
  };

  const leaveCampaign = async () => {
    if (!campaignId || !influencerId) return;

    setLeaving(true);

    try {
      const { error } = await supabase
        .from("campaign_influencers")
        .delete()
        .eq("campaign_id", campaignId)
        .eq("influencer_id", influencerId);

      if (error) throw error;


      toast.success("You have left the campaign");
      navigate("/dashboard/campaigns/my");
    } catch (error) {
      console.error("Error leaving campaign:", error);
      toast.error("Failed to leave campaign");
    } finally {
      setLeaving(false);
      setShowLeaveModal(false);
    }
  };

  /* -------------------------------
     CONTENT SUBMISSION
  ------------------------------- */
  const confirmDelivery = async () => {
    if (!application || confirmingDelivery) return;
    setConfirmingDelivery(true);
    try {
      const { error } = await supabase.rpc("confirm_creator_barter_delivery", { application_id: application.id });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["campaign-application", campaignId, influencerId] });
      void queryClient.invalidateQueries({ queryKey: ["my-campaigns", influencerId] });
      toast.success("Delivery confirmed");
    } catch {
      toast.error("Couldn’t confirm delivery. Please try again.");
    } finally {
      setConfirmingDelivery(false);
    }
  };

  const submitContent = async () => {
    if (campaign?.type === "barter" && application?.status !== "content_rejected" && application?.barter_delivery_status !== "received") {
      toast.error("Confirm delivery before submitting content.");
      return;
    }
    if (!campaignId || !influencerId) return;

    // Validate that all fields are filled
    const hasEmptyFields = postedLinks.some(
      (link) => !link.label.trim() || !link.url.trim()
    );

    if (hasEmptyFields) {
      toast.error("Please fill in all content labels and links");
      return;
    }

    setSubmitting(true);

    try {
      // Format links as "Label: URL"
      const formattedLinks = postedLinks.map(
        (link) => `${link.label}: ${link.url}`
      );

      const { error } = await supabase
        .from("campaign_influencers")
        //@ts-ignore
        .update({
          posted_link: formattedLinks,
          content_draft_link: postedLinks[0]?.url || "",
          status: "content_posted",
        })
        .eq("campaign_id", campaignId)
        .eq("influencer_id", influencerId);

      if (error) throw error;


      toast.success("Content submitted successfully!");

      // Invalidate cache
      queryClient.invalidateQueries({
        queryKey: ["campaign-application", campaignId, influencerId],
      });
    } catch (error) {
      console.error("Error submitting content:", error);
      toast.error("Failed to submit content");
    } finally {
      setSubmitting(false);
    }
  };

  /* -------------------------------
     STATUS HELPERS
  ------------------------------- */
  const getStatusInfo = (status: string) => {
    const statusMap: Record<
      string,
      {
        label: string;
        color: string;
        icon: any;
        bg: string;
        description: string;
      }
    > = {
      applied: {
        label: "Applied",
        color: "text-primary",
        icon: Clock,
        bg: "bg-blue-500/10",
        description: "Your application is under review",
      },
      shortlisted: {
        label: "Shortlisted",
        color: "text-blue-800",
        icon: CheckCircle2,
        bg: "bg-blue-500/10",
        description: "Congratulations! You've been shortlisted",
      },
      influencer_negotiated: {
        label: "Negotiating",
        color: "text-amber-600",
        icon: MessageSquare,
        bg: "bg-amber-500/10",
        description: "Waiting for brand response on your counter offer",
      },
      admin_negotiated: {
        label: "Counter Offer",
        color: "text-orange-600",
        icon: AlertCircle,
        bg: "bg-orange-500/10",
        description: "Brand has made a counter offer",
      },
      rejected: {
        label: "Offer Rejected",
        color: "text-rose-600",
        icon: XCircle,
        bg: "bg-rose-500/10",
        description: "Your negotiation was rejected",
      },
      accepted: {
        label: "Accepted",
        color: "text-primary",
        icon: CheckCircle2,
        bg: "bg-blue-500/10",
        description: "Campaign accepted! Time to create content",
      },
      content_posted: {
        label: "Content Submitted",
        color: "text-primary",
        icon: CheckCircle2,
        bg: "bg-blue-500/10",
        description: "Your content is under review",
      },
      content_rejected: {
        label: "Content Rejected",
        color: "text-rose-600",
        icon: XCircle,
        bg: "bg-rose-500/10",
        description: "Your content needs revision",
      },
      completed: {
        label: "Completed",
        color: "text-blue-700",
        icon: CheckCircle2,
        bg: "bg-blue-500/20",
        description: "Campaign completed successfully!",
      },
      paid: {
        label: "Paid",
        color: "text-blue-800",
        icon: CheckCircle2,
        bg: "bg-blue-600/20",
        description: "Your payout has been processed!",
      },
      not_shortlisted: {
        label: "Not Shortlisted",
        color: "text-red-400",
        icon: XCircle,
        bg: "bg-red-500/20",
        description: "Unfortunately, you were not selected this time",
      },
    };

    return (
      statusMap[status] || {
        label: status,
        color: "text-gray-400",
        icon: Clock,
        bg: "bg-gray-500/20",
        description: "Status pending",
      }
    );
  };

  /* -------------------------------
     RENDER
  ------------------------------- */
  if (loading || !campaign || !application) {
    return (
      <div className="min-h-screen relative overflow-hidden">
        <motion.div
          className="absolute inset-0"
          style={{ background: theme.background }}
        />
        <main className="creator-page relative z-10 px-3 md:px-6 py-4 md:py-10 max-w-4xl mx-auto">
          <DetailSkeleton theme={theme} />
        </main>
      </div>
    );
  }

  const payoutRecorded = application.funding_status === "settled" || application.status === "paid";
  const checkout = checkoutStatuses?.find(item => item.application_id === application.id);
  const paymentCompleted = payoutRecorded || Boolean(checkout?.distributed_at);
  const awaitingDistribution = Boolean(checkout && !paymentCompleted);
  const payoutDate = checkout && checkout.payout_delay_days != null ? expectedPayoutDate(checkout.funded_at, checkout.payout_delay_days) : null;
  const statusInfo = getStatusInfo(paymentCompleted ? "paid" : application.status);
  const StatusIcon = statusInfo.icon;

  return (
    <div className="min-h-screen relative overflow-hidden">
      <main className="creator-page relative z-10 px-3 md:px-6 py-4 md:py-10 max-w-4xl mx-auto">
        {/* Back Button */}
        <Button
          variant="ghost"
          onClick={() => navigate("/dashboard/campaigns/my")}
          className={`mb-4 md:mb-6 text-sm ${themeKey === 'light' ? 'text-slate-900 hover:bg-slate-100' : 'text-white'}`}
          size="sm"
        >
          <ArrowLeft className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
          Back
        </Button>

        {/* Campaign Header Card */}
        <Card className={`${theme.card} ${theme.radius} mb-4 md:mb-6`}>
          <CardHeader className="p-3 md:p-6"><StudioCampaignArt name={campaign.name} seed={campaign.id}>{campaign.brand_profiles?.is_verified && <span className="studio-chip">Verified identity</span>}<span className="studio-chip">{campaign.type === "barter" ? "Barter" : "Paid campaign"}</span></StudioCampaignArt>
            <div className="flex flex-col gap-3">
              <div className="flex-1 min-w-0">
                <CardTitle className={`creator-title break-words text-lg md:text-2xl ${theme.text} mb-1 md:mb-2`}>
                  {campaign.name}
                </CardTitle>
                                 {/* Brand Identity Section */}
                {campaign.brand_profiles && (
                  <div className={`mt-4 p-3 sm:p-5 rounded-2xl ${themeKey === 'light' ? 'bg-blue-50/50 border-blue-200/60' : 'bg-white/5 border-white/10'} space-y-4 backdrop-blur-sm`}>
                    <div className="flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className={`text-[10px] font-bold uppercase tracking-[0.2em] ${themeKey === 'light' ? 'text-primary/70' : 'text-muted-foreground opacity-50'} mb-1`}>Partnering Brand</span>
                        <h4 className={`text-lg font-bold tracking-tight ${themeKey === 'light' ? 'text-slate-900' : 'text-white'} flex flex-wrap items-center gap-2 break-words`}>
                          {campaign.brand_profiles.company_name}
                          {campaign.brand_profiles.is_verified ? (
                            <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full ${themeKey === 'light' ? 'bg-blue-500/10 border-blue-500/20 shadow-[0_0_8px_rgba(59,130,246,0.2)]' : 'bg-blue-500/10 border-blue-500/20 shadow-[0_0_8px_rgba(59,130,246,0.2)]'}`}>
                             <CheckCircle2 className={`h-3 w-3 ${themeKey === 'light' ? 'text-primary' : 'text-primary'}`} />
                              <span className={`text-[9px] font-bold ${themeKey === 'light' ? 'text-primary' : 'text-primary'} uppercase tracking-wider`}>Verified Identity</span>
                            </div>
                          ) : (
                            <div className={`w-1.5 h-1.5 rounded-full ${themeKey === 'light' ? 'bg-blue-500/50' : 'bg-blue-500/50'}`} />
                          )}
                        </h4>
                      </div>
                      {campaign.brand_profiles.industry && (
                         <span className={`text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white/5 ${theme.accent} border border-primary/20 uppercase tracking-widest`}>
                           {campaign.brand_profiles.industry}
                         </span>
                      )}
                    </div>
                    
                    <p className={`text-sm ${themeKey === 'light' ? 'text-slate-600' : 'text-white/70'} leading-relaxed italic border-l-2 ${themeKey === 'light' ? 'border-blue-500/30' : 'border-primary/30'} pl-4 py-1`}>
                      {campaign.brand_profiles.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-6 pt-2">
                      <div className={`flex items-center gap-2 text-xs font-medium ${themeKey === 'light' ? 'text-slate-600' : 'text-white/60'}`}>
                        <MapPin className={`h-3.5 w-3.5 ${themeKey === 'light' ? 'text-blue-500/70' : 'text-primary/70'}`} />
                        {campaign.brand_profiles.city}, {campaign.brand_profiles.state}
                      </div>

                      <div className={`flex items-center gap-2 text-xs font-medium ${themeKey === 'light' ? 'text-slate-600' : 'text-white/60'}`}>
                        <ArrowLeft className={`h-3.5 w-3.5 ${themeKey === 'light' ? 'text-blue-500/70' : 'text-primary/70'} rotate-[-45deg]`} />
                        {campaign.brand_profiles.company_size || "Standard"} Team Size
                      </div>

                      {campaign.brand_profiles.company_website && (
                        <a 
                          href={campaign.brand_profiles.company_website.startsWith('http') ? campaign.brand_profiles.company_website : `https://${campaign.brand_profiles.company_website}`} 
                          target="_blank" 
                          rel="noreferrer"
                          className={`flex items-center gap-2 text-xs font-bold ${themeKey === 'light' ? 'text-primary' : theme.accent} hover:underline transition-all group`}
                        >
                          <Globe className="h-3.5 w-3.5 group-hover:scale-110 transition-transform" />
                          Official Website
                        </a>
                      )}
                    </div>

                  </div>
                )}


                {campaign.description && (
                    <div>
                    <CardDescription className={`text-xs md:text-base ${!showFullDescription ? 'line-clamp-2' : ''}`}>
                      {campaign.description}
                    </CardDescription>
                    <button
                      onClick={() => setShowFullDescription(!showFullDescription)}
                      className={`text-xs md:text-sm font-semibold mt-1 ${theme.accent} hover:underline`}
                    >
                      {showFullDescription ? 'Show Less' : 'View More'}
                    </button>
                    </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2 items-center">
                <div
                  className={`px-3 py-2 md:px-4 md:py-1.5 rounded-full ${statusInfo.bg} flex items-center gap-2 self-start`}
                >
                  <StatusIcon className={`h-3 w-3 md:h-4 md:w-4 ${statusInfo.color}`} />
                  <span className={`text-xs md:text-sm font-medium ${statusInfo.color}`}>
                    {statusInfo.label}
                  </span>
                </div>
                
                {!paymentCompleted && !awaitingDistribution && (campaign.execution_model === 'agency' ? (
                  <div className="px-3 py-2 md:px-4 md:py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 flex items-center gap-2 shadow-[0_0_15px_rgba(59,130,246,0.1)]">
                    <Clock className="h-3 w-3 text-primary" />
                    <span className="text-xs font-bold text-primary uppercase tracking-tighter italic">External/Agency Managed</span>
                  </div>
                ) : (
                  <div className="px-3 py-2 md:px-4 md:py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 flex items-center gap-2">
                    <CheckCircle2 className="h-3 w-3 text-primary" />
                    <span className="text-xs font-bold text-primary uppercase tracking-tighter italic">{application.funding_status === "funded" ? "Funding recorded" : application.funding_status === "settled" ? "Payout recorded" : "Funding pending"}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-3 md:p-6 pt-0">
            <div className="grid grid-cols-2 gap-3 md:gap-4">
              <div className="flex items-center gap-3 md:gap-2">
                <DollarSign className={`h-4 w-4 md:h-5 md:w-5 ${theme.accent} flex-shrink-0`} />
                <div className="min-w-0">
                  <p className="text-[10px] md:text-xs opacity-60">{paymentCompleted && !payoutRecorded ? "Agreed gross payout" : "Net payout"}</p>
                  <p className={`font-bold ${theme.text} text-xs md:text-base truncate`}>
                    {paymentCompleted && !payoutRecorded
                      ? "₹" + (application.final_payout ?? campaign.base_payout).toLocaleString("en-IN")
                      : application.net_payout != null ? "₹" + application.net_payout.toLocaleString("en-IN") : "Pending confirmation"}
                  </p>
                </div>
              </div>

              {!paymentCompleted && (
              <div className="flex items-center gap-3 md:gap-2">
                <Clock className={`h-4 w-4 md:h-5 md:w-5 ${theme.accent} flex-shrink-0`} />
                <div className="min-w-0">
                  <p className="text-[10px] md:text-xs opacity-60">Payout Timeline</p>
                  <p className={`font-bold ${theme.text} text-xs md:text-base`}>
                    {payoutDate ?? (campaign.payout_delay_days != null ? campaign.payout_delay_days + " days" : "To be confirmed")}
                  </p>
                  <p className="text-[8px] text-muted-foreground">{payoutDate ? "Expected payout date" : "After funding clears"}</p>
                </div>
              </div>
              )}

              <div className="flex items-center gap-3 md:gap-2">
                <Calendar className={`h-4 w-4 md:h-5 md:w-5 ${theme.accent} flex-shrink-0`} />
                <div className="min-w-0">
                  <p className={`text-[10px] md:text-xs ${theme.muted}`}>Timeline</p>
                  <p className={`font-bold ${theme.text} text-xs md:text-base`}>
                    {campaign.timeline}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-3 md:gap-2">
                <div className={`p-2 rounded-lg bg-primary/10 border border-primary/20`}>
                   {paymentCompleted ? <CheckCircle2 className="h-4 w-4 text-primary" /> : <Clock className={`h-4 w-4 ${theme.accent}`} />}
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] md:text-xs opacity-60">Payment Status</p>
                  <p className={`font-bold ${theme.text} text-xs md:text-base uppercase tracking-tighter`}>
                    {paymentCompleted ? 'Paid' : awaitingDistribution ? 'Funded' : (application.status === 'completed' && application.funding_status === 'unfunded')
                      ? (campaign.execution_model === 'agency' ? 'Awaiting Agency' : 'Awaiting Brand')
                      : (application.funding_status === 'funded' ? 'Funding confirmed' : 'Pending')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 md:gap-2 col-span-2">
                <Target className={`h-4 w-4 md:h-5 md:w-5 ${theme.accent} flex-shrink-0`} />
                <div className="min-w-0 flex-1">
                  <p className={`text-[10px] md:text-xs ${theme.muted} mb-1`}>Niches</p>
                  <div className="flex flex-wrap gap-1">
                    {campaign.niches.map((niche) => (
                      <span
                        key={niche}
                        className={`px-2 py-0.5 rounded text-[10px] md:text-xs ${themeKey === 'light' ? 'bg-black/5 text-slate-700' : 'bg-white/10'}`}
                      >
                        {niche}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        <div className="studio-panel mb-4 md:mb-6">
          <div className="studio-step-track" aria-label="Campaign progress">
            {["Applied", "Offer", "Agreement", "Content", "Payout"].map((label, index) => {
              const stage = ({ applied: 0, shortlisted: 1, negotiating: 1, admin_negotiated: 1, accepted: 2, funded: 2, product_sent: 2, content_submitted: 3, content_posted: 3, content_rejected: 3, completed: 4, paid: 5 } as Record<string, number>)[application.status];
              return <span key={label} data-completed={stage !== undefined && index < stage ? "" : undefined}
                aria-current={stage === index ? "step" : undefined}>{label}</span>;
            })}
          </div>
        </div>

        {/* PARTNERSHIP AGREEMENT SECTION */}
        {application && (application.status === "accepted" || application.status === "product_sent" || application.status === "shortlisted" || application.status === "content_posted" || application.status === "completed" || application.status === "paid") && (
          <div className="mb-4 md:mb-8">
            {(() => {
              const agreementStyles = themeKey === 'light' 
                ? {
                    card: "bg-blue-50/50 border-blue-200/60 shadow-blue-900/5",
                    iconContainer: "bg-blue-100 border-blue-200",
                    iconColor: "text-primary",
                    hover: "hover:bg-blue-100/50",
                    badge: "bg-blue-500/10 border-blue-500/20 text-primary",
                    statusBg: "bg-blue-600/10 border-blue-600/20 shadow-[0_0_20px_rgba(37,99,235,0.1)]",
                    statusIcon: "bg-blue-600/20",
                    statusColor: "text-primary"
                  }
                : {
                    card: "bg-blue-500/10 border-blue-500/20 shadow-blue-900/10",
                    iconContainer: "bg-blue-500/20 border-blue-500/30",
                    iconColor: "text-primary",
                    hover: "hover:bg-blue-500/20",
                    badge: "bg-blue-500/10 border-blue-500/20 text-primary",
                    statusBg: "bg-blue-500/10 border-blue-500/20",
                    statusIcon: "bg-blue-500/20",
                    statusColor: "text-primary"
                  };
              
              return (
                <Card id="agreement" className={`scroll-mt-24 ${agreementStyles.card} ${theme.radius} overflow-hidden shadow-xl relative transition-all duration-500`}>
                  <div 
                    className={`p-3 md:p-6 flex items-center justify-between cursor-pointer ${agreementStyles.hover} transition-colors`}
                    onClick={() => setShowContract(!showContract)}
                  >
                    <div className="flex items-center gap-3 md:gap-4">
                      <div className={`p-2 md:p-2.5 rounded-xl border ${agreementStyles.iconContainer}`}>
                        <FileIcon className={`h-4 w-4 md:h-5 md:w-5 ${agreementStyles.iconColor}`} />
                      </div>
                      <div>
                        <h3 className={`text-sm md:text-base font-semibold tracking-tight ${themeKey === 'light' ? 'text-blue-950' : 'text-blue-50'}`}>Partnership Agreement</h3>
                        <p className={`text-[9px] md:text-xs font-medium ${themeKey === 'light' ? 'text-blue-700/70' : 'text-primary/60'}`}>
                          {contract?.status === 'signed' 
                            ? (contract.signed_at ? `Digitally signed on ${new Date(contract.signed_at).toLocaleDateString()}` : "Digitally signed")
                            : "Requires secure digital signature"}
                        </p>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" className={`rounded-full h-8 w-8 p-0 ${agreementStyles.iconColor} shrink-0`}>
                      {showContract ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                  </div>

                  <AnimatePresence>
                    {showContract && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                      >
                        <div className={`px-2 md:px-6 pb-6 border-t pt-4 md:pt-6 ${themeKey === 'light' ? 'border-blue-200/40' : 'border-white/10'}`}>
                          <ContractGenerator
                            campaignId={campaignId!}
                            influencerId={influencerId}
                            campaignInfluencerId={application.id}
                            campaignName={campaign.name}
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {!paymentCompleted && !awaitingDistribution && !showContract && (
                    <div className={`absolute top-2 right-12 hidden md:flex items-center gap-1.5 px-2 py-1 rounded-full border ${agreementStyles.badge}`}>
                      <div className={`w-1.5 h-1.5 rounded-full animate-pulse ${themeKey === 'light' ? 'bg-blue-500' : 'bg-blue-500'}`} />
                      <span className="text-[10px] font-bold uppercase tracking-wider italic">
                        {campaign?.is_platform_secured ? 'Platform Secured' : 'External Settlement'}
                      </span>
                    </div>
                  )}

                  {awaitingDistribution && (
                    <div id="payout" className="mx-4 mb-6 scroll-mt-24 rounded-xl border border-primary/25 bg-primary/10 p-4">
                      <p className="font-semibold">Campaign funded</p>
                      <p className="text-sm text-muted-foreground">{payoutDate ? "Expected payout by " + payoutDate : "The payer’s funds have cleared. Your payout is awaiting distribution."}</p>
                    </div>
                  )}
                  {paymentCompleted && (
                    <div id="payout" className="mx-4 mb-6 scroll-mt-24 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                      <p className="font-semibold text-emerald-300">Payment completed</p>
                      <p className="text-sm text-muted-foreground">{payoutRecorded ? "Your payout has been recorded." : "Dotfluence recorded your payout distribution."}</p>
                      {payoutRecorded && payoutTransaction?.created_at && (
                        <Button variant="outline" size="sm" className="mt-3" onClick={() => generateInvoice({
                          ...payoutTransaction, id: application.id, amount: application.net_payout ?? payoutTransaction.amount,
                          description: "Payout for " + campaign.name, campaigns: { name: campaign.name },
                          influencer_profiles: { full_name: profile?.full_name, instagram_handle: profile?.instagram_handle },
                        })}>Download payout receipt</Button>
                      )}
                    </div>
                  )}
                  {!paymentCompleted && !awaitingDistribution && (application?.status === 'completed' || application?.status === 'paid') && (
                    <div id="payout" className={`scroll-mt-24 mx-4 md:mx-6 mb-6 p-5 rounded-2xl border transition-all duration-300 ${agreementStyles.statusBg}`}>
                      {payoutTransaction?.created_at && (
                        <p className="mb-3 text-xs text-muted-foreground">
                          Recorded {new Date(payoutTransaction.created_at).toLocaleDateString("en-IN")}
                        </p>
                      )}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
                        <div className="flex items-center gap-3">
                          <div className={`p-2.5 rounded-xl ${agreementStyles.statusIcon}`}>
                            {application.funding_status === 'settled' ? (
                              <CheckCircle2 className={`h-5 w-5 ${agreementStyles.statusColor}`} />
                            ) : (
                              <Clock className={`h-5 w-5 ${agreementStyles.statusColor} animate-pulse`} />
                            )}
                          </div>
                          <div>
                            <h4 className={`text-sm font-semibold ${agreementStyles.statusColor}`}>
                              {application.funding_status === 'settled' 
                                ? 'PAID (Transfer Complete)' 
                                : application.funding_status === 'funded'
                                ? 'EARNT (Ready for Batch)'
                                : 'COMPLETED (Awaiting Settlement)'}
                            </h4>
                            <p className={`text-[10px] font-bold opacity-70 ${agreementStyles.statusColor}`}>
                              {application.funding_status === 'settled' 
                                ? "Settlement recorded"
                                : campaign?.is_platform_secured
                                  ? (campaign.payout_delay_days != null
                                    ? "Payout timing: " + campaign.payout_delay_days + " days after approval."
                                    : "Payout timing will be confirmed.")
                                  : "Payment is handled by the brand or agency under your agreement."}
                            </p>
                            {payoutTransaction?.created_at && (application.net_payout ?? payoutTransaction.amount) != null && (
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                onClick={() => generateInvoice({
                                  id: application.id,
                                  created_at: payoutTransaction.created_at,
                                  amount: application.net_payout ?? payoutTransaction.amount,
                                  description: `Payout for ${campaign.name}`,
                                  campaigns: { name: campaign.name },
                                  influencer_profiles: {
                                    full_name: profile?.full_name,
                                    instagram_handle: profile?.instagram_handle
                                  }
                                })}
                                className={`mt-2 h-7 text-[10px] gap-1.5 px-2 border ${
                                  themeKey === 'light' 
                                    ? 'text-primary hover:text-blue-700 hover:bg-blue-600/10 border-blue-600/20'
                                    : 'text-primary hover:text-blue-300 hover:bg-blue-600/10 border-blue-500/20'
                                }`}
                              >
                                <Download className="h-3 w-3" /> Download Invoice
                              </Button>
                            )}
                          </div>
                        </div>
                        
                        {application.funding_status !== 'settled' && (
                          <div className={`flex flex-col md:items-end p-2 md:p-0 border-l md:border-0 ${themeKey === 'light' ? 'border-blue-200' : 'border-white/10'}`}>
                            <span className={`text-[9px] font-semibold uppercase tracking-[0.2em] ${themeKey === 'light' ? 'text-primary/50' : 'text-primary/50'}`}>Platform Status</span>
                            <span className={`text-xs font-semibold ${agreementStyles.statusColor}`}>
                              {application.funding_status === 'funded' ? 'Verified & Queued' : 'Verification Pending'}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className={`grid grid-cols-1 gap-3 min-[380px]:grid-cols-3 pt-4 border-t ${themeKey === 'light' ? 'border-blue-200/40' : 'border-blue-500/10'}`}>
                        <div>
                          <p className={`text-[9px] uppercase tracking-[0.2em] font-bold mb-1 opacity-50 ${themeKey === 'light' ? 'text-blue-950' : 'text-white'}`}>Gross Amount</p>
                          <p className={`text-lg font-semibold tracking-tight ${themeKey === 'light' ? 'text-blue-950' : 'text-white'}`}>₹{application.final_payout}</p>
                        </div>
                        <div>
                          <p className="text-[9px] uppercase tracking-[0.2em] font-bold mb-1 opacity-50 text-red-500">Withholding recorded</p>
                          <p className="text-lg font-semibold tracking-tight text-red-500">-₹{application.tds_amount || 0}</p>
                        </div>
                        <div className="text-right">
                          <p className={`text-[9px] uppercase tracking-[0.2em] font-bold mb-1 opacity-50 ${agreementStyles.statusColor}`}>Net In-Hand</p>
                          <p className={`text-xl font-semibold tracking-tight ${agreementStyles.statusColor}`}>{(application.net_payout ?? payoutTransaction?.amount) != null
                            ? "₹" + (application.net_payout ?? payoutTransaction?.amount)?.toLocaleString("en-IN") : "To be confirmed"}</p>
                        </div>
                      </div>
                      <div className={`mt-4 p-3 rounded-lg ${themeKey === 'light' ? 'bg-blue-100/50 border-blue-200' : 'bg-black/20 border-white/5'} border`}>
                        <p className={`text-[10px] leading-relaxed font-medium ${themeKey === 'light' ? 'text-blue-900/70' : 'text-white/50'}`}>
                          <span className={`font-bold uppercase tracking-tighter mr-1 ${themeKey === 'light' ? 'text-primary' : 'text-primary/80'}`}>Financial Note:</span>
                          {campaign?.is_platform_secured 
                            ? "Check the payment status above for the latest update."
                            : "This is an external settlement campaign. DotFluence facilitates the execution, but payout is handled by the Agency/Brand."}
                        </p>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })()}
          </div>
        )}

        {/* Action Section */}
        {campaign && application && !paymentCompleted && !awaitingDistribution && (
          <>
            <Card className={`${theme.card} ${theme.radius}`}>
              <CardHeader className="p-3 md:p-6">
                <CardTitle className="text-base md:text-xl">Actions</CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 space-y-2.5">
                {/* SHORTLISTED - CAN NEGOTIATE */}
                {application.status === "shortlisted" && (
                  <div id="offer" className="scroll-mt-24 space-y-3 md:space-y-4">
                    <div
                      className={`p-3 md:p-4 rounded-lg bg-blue-500/10 border border-blue-500/30`}
                    >
                      <div className="flex items-start gap-2 md:gap-3 mb-2 md:mb-3">
                        <CheckCircle2 className="h-4 w-4 md:h-5 md:w-5 text-primary flex-shrink-0 mt-0.5" />
                        <div>
                          <h3 className="text-primary font-semibold text-sm md:text-base mb-1 md:mb-2">
                            🎉 Congratulations! You've Been Shortlisted
                          </h3>
                          <p className={`text-xs md:text-sm ${theme.text}`}>
                            The brand has reviewed your profile and selected you!
                          </p>
                        </div>
                      </div>

                      <div
                        className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10 space-y-1 md:space-y-2 mb-2 md:mb-3`}
                      >
                        <p className={`text-xs md:text-sm ${theme.text} font-medium`}>
                          Base Payout: ₹{campaign.base_payout}
                        </p>
                        <p className={`text-[10px] md:text-xs ${theme.muted}`}>
                          Standard rate. Accept directly if comfortable.
                        </p>
                      </div>

                      <div
                        className={`p-2 md:p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30`}
                      >
                        <p className={`text-[10px] md:text-xs ${theme.text} font-medium mb-1 md:mb-2`}>
                          💡 About Negotiation:
                        </p>
                        <ul
                          className={`text-[10px] md:text-xs ${theme.muted} space-y-0.5 md:space-y-1 ml-3 md:ml-4 list-disc`}
                        >
                          <li>Only if engagement genuinely justifies higher pay</li>
                          <li>Consider past performance & demographics</li>
                          <li>Provide specific reasons</li>
                          <li>
                            ⚠️{" "}
                            <strong className="text-yellow-400">Important:</strong>{" "}
                            Spam = restrictions
                          </li>
                        </ul>
                      </div>
                    </div>

                      <div className="flex flex-col sm:flex-row gap-2 md:gap-3">
                        <Button
                          onClick={acceptBaseOffer}
                          className="flex-1 bg-gradient-to-r from-blue-600 to-blue-800 text-xs md:text-sm h-9 md:h-10 py-2 md:py-0"
                          size="sm"
                        >
                          <CheckCircle2 className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                          Accept Base Payout
                        </Button>
                        
                        {application.negotiation_requested ? (
                          <Button
                            onClick={() => setShowNegotiationModal(true)}
                            variant="outline"
                            className="flex-1 text-xs md:text-sm h-9 md:h-10 py-2  md:py-0"
                            size="sm"
                          >
                            <MessageSquare className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2 " />
                            Negotiate Payout
                          </Button>
                        ) : (
                          <div className="flex-1 flex items-center justify-center px-4 py-2 rounded-lg bg-white/5 border border-white/10 opacity-70">
                            <span className={`text-[10px] md:text-xs italic text-center ${themeKey === 'light' ? 'text-slate-500' : 'text-white/60'}`}>
                              Negotiation disabled (not requested during application)
                            </span>
                          </div>
                        )}
                      </div>
                  </div>
                )}

                {/* ADMIN COUNTER OFFER */}
                {application.status === "admin_negotiated" && (
                  <div id="offer" className="scroll-mt-24 space-y-3 md:space-y-4">
                    <div
                      className={`p-3 md:p-4 rounded-lg bg-orange-500/10 border border-orange-500/30`}
                    >
                      <div className="flex items-start gap-2 md:gap-3 mb-2 md:mb-3">
                        <AlertCircle className="h-4 w-4 md:h-5 md:w-5 text-orange-400 flex-shrink-0 mt-0.5" />
                        <div>
                          <h3 className="text-orange-400 font-semibold text-sm md:text-base mb-1 md:mb-2">
                            Brand Counter Offer
                          </h3>
                          <p className={`text-xs md:text-sm ${theme.text} mb-2 md:mb-3`}>
                            The brand reviewed your request and made a counter offer.
                          </p>
                        </div>
                      </div>

                      <div
                        className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10 space-y-1 md:space-y-2`}
                      >
                        <p className={`text-xs md:text-sm ${theme.text} font-medium`}>
                          Counter Offer: ₹{application.requested_payout}
                        </p>
                        {application.negotiation_note && (
                          <p className={`text-[10px] md:text-xs ${theme.muted}`}>
                            Note: {application.negotiation_note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 md:gap-3">
                      <Button
                        onClick={acceptCounterOffer}
                        className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600 text-xs md:text-sm h-9 md:h-10"
                      >
                        <CheckCircle2 className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                        Accept Counter Offer
                      </Button>
                      <Button
                        onClick={() => setShowNegotiationModal(true)}
                        variant="outline"
                        className="flex-1 text-xs md:text-sm h-9 md:h-10"
                      >
                        <MessageSquare className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                        Counter Again
                      </Button>
                    </div>
                  </div>
                )}

                {/* REJECTED - ACCEPT BASE OR LEAVE */}
                {application.status === "rejected" && (
                  <div className="space-y-3 md:space-y-4">
                    <div
                      className={`p-3 md:p-4 rounded-lg bg-red-500/10 border border-red-500/30`}
                    >
                      <div className="flex items-start gap-2 md:gap-3 mb-2 md:mb-3">
                        <XCircle className="h-4 w-4 md:h-5 md:w-5 text-red-400 flex-shrink-0 mt-0.5" />
                        <div>
                          <h3 className="text-red-400 font-semibold text-sm md:text-base mb-1 md:mb-2">
                            Negotiation Rejected
                          </h3>
                          <p className={`text-xs md:text-sm ${theme.text} mb-2`}>
                            The brand rejected your negotiation request of ₹
                            {application.requested_payout}.
                          </p>
                          <p className={`text-xs md:text-sm ${theme.text}`}>
                            You have two options:
                          </p>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div
                          className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10`}
                        >
                          <p className={`text-xs md:text-sm ${theme.text} font-medium mb-1`}>
                            Option 1: Accept Base Payout
                          </p>
                          <p className={`text-[10px] md:text-xs ${theme.muted}`}>
                            Proceed with ₹{campaign.base_payout} and start creating
                            content
                          </p>
                        </div>

                        <div
                          className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10`}
                        >
                          <p className={`text-xs md:text-sm ${theme.text} font-medium mb-1`}>
                            Option 2: Leave Campaign
                          </p>
                          <p className={`text-[10px] md:text-xs ${theme.muted}`}>
                            Withdraw from this campaign opportunity
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2 md:gap-3">
                      <Button
                        onClick={acceptBaseOffer}
                        className="flex-1 bg-gradient-to-r from-blue-600 to-blue-800 text-xs md:text-sm h-9 md:h-10"
                      >
                        <CheckCircle2 className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                        Accept Base (₹{campaign.base_payout})
                      </Button>
                      <Button
                        onClick={() => setShowLeaveModal(true)}
                        variant="outline"
                        className="flex-1 text-red-400 border-red-400/30 hover:bg-red-500/10 text-xs md:text-sm h-9 md:h-10"
                      >
                        <LogOut className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                        Leave Campaign
                      </Button>
                    </div>
                  </div>
                )}

                {campaign.type === "barter" && application.status === "accepted" && (
                  <p id="delivery" className={"scroll-mt-24 rounded-xl border p-4 " + theme.muted}>
                    Waiting for the brand to send your product.
                  </p>
                )}
                {campaign.type === "barter" && application.status === "product_sent" && (
                  <div id="delivery" className="scroll-mt-24 space-y-3 rounded-xl border p-4">
                    <h3 className={"font-semibold " + theme.text}>Product delivery</h3>
                    <p className={theme.muted}>
                      {application.barter_delivery_status === "received"
                        ? "You confirmed receipt. Follow the campaign timeline when submitting content."
                        : "The brand marked your product as sent. Confirm once you receive it."}
                    </p>
                    {application.barter_delivery_status !== "received" && (
                      <Button onClick={() => void confirmDelivery()} disabled={confirmingDelivery}>
                        {confirmingDelivery ? "Confirming…" : "Confirm receipt"}
                      </Button>
                    )}
                  </div>
                )}

                {/* ACCEPTED - SUBMIT CONTENT */}
                {((application.status === "accepted" && campaign.type !== "barter") || (application.status === "product_sent" && application.barter_delivery_status === "received")) &&
                  (!contract || contract?.status === "signed") && (
                    <div id="content" className="scroll-mt-24 space-y-3 md:space-y-4">
                      <p className={`${theme.muted} text-xs md:text-sm`}>
                        Campaign accepted! Create your content and submit the links
                        below:
                      </p>
                      <div className="space-y-3 md:space-y-4 mb-4 md:mb-6">
                        <div
                          className={`p-3 md:p-4 rounded-lg ${theme.card} border border-white/10`}
                        >
                          <h3 className={`font-semibold ${theme.text} mb-2 md:mb-3 text-xs md:text-base`}>
                            Content Submission Process
                          </h3>
                          <div className="space-y-2 md:space-y-3">
                            {[
                              {
                                num: 1,
                                title: "Prepare Your Content",
                                desc: "Create according to deliverables",
                              },
                              {
                                num: 2,
                                title: "Submit for Approval",
                                desc: "Send links for Brand/Agency review",
                              },
                              {
                                num: 3,
                                title: "Await Approval",
                                desc: "Brand will review content",
                              },
                              {
                                num: 4,
                                title: "Make Content Live",
                                desc: "Publish after approval",
                              },
                              {
                                num: 5,
                                title: "Submit Live Link",
                                desc: "Final verification",
                              },
                            ].map((step) => (
                              <div key={step.num} className="flex gap-3 md:gap-2 md:gap-3">
                                <div
                                  className={`flex items-center justify-center w-6 h-6 md:w-8 md:h-8 rounded-full ${theme.accent} bg-white/10 text-[10px] md:text-sm font-semibold flex-shrink-0`}
                                >
                                  {step.num}
                                </div>
                                <div>
                                  <p
                                    className={`text-xs md:text-sm font-medium ${theme.text}`}
                                  >
                                    {step.title}
                                  </p>
                                  <p
                                    className={`text-[10px] md:text-xs ${theme.muted} mt-0.5`}
                                  >
                                    {step.desc}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Content submission with labels */}
                      {postedLinks.map((link, index) => (
                        <div key={index} className="space-y-2">
                          <label
                            className={`text-xs md:text-sm ${theme.text} font-medium`}
                          >
                            Content {index + 1}
                          </label>
                          <div className="grid grid-cols-1 gap-2 md:gap-3">
                            <div>
                              <label
                                className={`text-[10px] md:text-xs ${theme.muted} mb-1 block`}
                              >
                                Label (e.g., Reel, Story, Post)
                              </label>
                              <Input className="h-12 md:h-11 text-base h-9 md:h-10 text-xs md:text-sm"
                                placeholder="Reel"
                                value={link.label}
                                onChange={(e) => {
                                  const updated = [...postedLinks];
                                  updated[index].label = e.target.value;
                                  setPostedLinks(updated);
                                }}
                                // className=""
                              />
                            </div>
                            <div>
                              <label
                                className={`text-[10px] md:text-xs ${theme.muted} mb-1 block`}
                              >
                                Link
                              </label>
                              <Input className="h-12 md:h-11 text-base h-9 md:h-10 text-xs md:text-sm"
                                placeholder="https://instagram.com/..."
                                value={link.url}
                                onChange={(e) => {
                                  const updated = [...postedLinks];
                                  updated[index].url = e.target.value;
                                  setPostedLinks(updated);
                                }}
                                // className=""
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                      <Button
                        onClick={submitContent}
                        disabled={submitting}
                        className="w-full text-xs md:text-sm h-9 md:h-10"
                        size="sm"
                      >
                        {submitting ? (
                          "Submitting..."
                        ) : (
                          <>
                            <Send className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                            Submit Content
                          </>
                        )}
                      </Button>
                    </div>
                  )}

                {/* CONTENT REJECTED - RESUBMIT */}
                {application?.status === "content_rejected" && (
                  <div id="content" className="scroll-mt-24 space-y-3 md:space-y-4">
                    <div
                      className={`p-3 md:p-4 rounded-lg bg-red-500/10 border border-red-500/30`}
                    >
                      <div className="flex items-start gap-2 md:gap-3 mb-2 md:mb-3">
                        <XCircle className="h-4 w-4 md:h-5 md:w-5 text-red-400 flex-shrink-0 mt-0.5" />
                        <div>
                          <h3 className="text-red-400 font-semibold text-sm md:text-base mb-1 md:mb-2">
                            Content Not Approved
                          </h3>
                          <p className={`text-xs md:text-sm ${theme.text} mb-2`}>
                            The brand has rejected your submitted content. Please
                            review the feedback and resubmit.
                          </p>
                          {application.negotiation_note && (
                            <div
                              className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10 mt-2`}
                            >
                              <p className={`text-[10px] md:text-xs ${theme.text} font-medium mb-1`}>
                                Feedback:
                              </p>
                              <p className={`text-[10px] md:text-xs ${theme.muted}`}>
                                {application.negotiation_note}
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Show previously submitted content */}
                    {application.posted_link && (
                      <div className="space-y-2">
                        <p className={`text-xs md:text-sm ${theme.text} font-medium`}>
                          Previously Submitted:
                        </p>
                        {application.posted_link.map((item, i) => (
                          <div
                            key={i}
                            className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10`}
                          >
                            <p className={`text-[10px] md:text-xs ${theme.muted} mb-1`}>
                              {item.split(":")[0]}
                            </p>
                            <a
                              href={item.split(": ")[1]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-center gap-2 text-xs md:text-sm ${theme.accent} hover:underline break-all`}
                            >
                              <LinkIcon className="h-3 w-3 flex-shrink-0" />
                              {item.split(": ")[1]}
                            </a>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Resubmit form */}
                    <div className="space-y-3">
                      <p className={`text-xs md:text-sm ${theme.text} font-medium`}>
                        Resubmit Corrected Content:
                      </p>

                      {postedLinks.map((link, index) => (
                        <div key={index} className="space-y-2">
                          <label
                            className={`text-xs md:text-sm ${theme.text} font-medium`}
                          >
                            Content {index + 1}
                          </label>
                          <div className="grid grid-cols-1 gap-2 md:gap-3">
                            <div>
                              <label
                                className={`text-[10px] md:text-xs ${theme.muted} mb-1 block`}
                              >
                                Label
                              </label>
                              <Input className="h-12 md:h-11 text-base h-9 md:h-10 text-xs md:text-sm"
                                placeholder="Reel"
                                value={link.label}
                                onChange={(e) => {
                                  const updated = [...postedLinks];
                                  updated[index].label = e.target.value;
                                  setPostedLinks(updated);
                                }}
                                
                              />
                            </div>
                            <div>
                              <label
                                className={`text-[10px] md:text-xs ${theme.muted} mb-1 block`}
                              >
                                Link
                              </label>
                              <Input className="h-12 md:h-11 text-base h-9 md:h-10 text-xs md:text-sm"
                                placeholder="https://instagram.com/..."
                                value={link.url}
                                onChange={(e) => {
                                  const updated = [...postedLinks];
                                  updated[index].url = e.target.value;
                                  setPostedLinks(updated);
                                }}
                                
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                      <Button
                        onClick={submitContent}
                        disabled={submitting}
                        className="w-full text-xs md:text-sm h-9 md:h-10"
                        size="sm"
                      >
                        {submitting ? (
                          "Resubmitting..."
                        ) : (
                          <>
                            <RefreshCw className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                            Resubmit Content
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {/* CONTENT POSTED */}
                {application?.status === "content_posted" && (
                  <div className="space-y-2 md:space-y-3">
                    <p className={`${theme.muted} text-xs md:text-sm`}>
                      Your content has been submitted and is under review.
                    </p>
                    {application.posted_link && (
                      <div className="space-y-2">
                        <p className={`text-xs md:text-sm ${theme.text} font-medium`}>
                          Submitted Links:
                        </p>
                        {application.posted_link.map((item, i) => (
                          <div
                            key={i}
                            className={`p-2 md:p-3 rounded-lg bg-white/5 border border-white/10`}
                          >
                            <p className={`text-[10px] md:text-xs ${theme.muted} mb-1`}>
                              {item.split(":")[0]}
                            </p>
                            <a
                              href={item.split(": ")[1]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-center gap-2 text-xs md:text-sm ${theme.accent} hover:underline break-all`}
                            >
                              <LinkIcon className="h-3 w-3 flex-shrink-0" />
                              {item.split(": ")[1]}
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* COMPLETED OR PAID */}
                {!paymentCompleted && (application?.status === "completed" || application?.status === "paid") && (
                  <div className="text-center py-6 md:py-8">
                    {application.status === 'paid' ? (
                      <div className="flex flex-col items-center">
                        <div className="p-4 rounded-full bg-blue-500/10 mb-4">
                          <DollarSign className={`h-12 w-12 md:h-16 md:w-16 text-primary`} />
                        </div>
                        <p className={`text-base md:text-lg font-semibold ${theme.text} mb-1 md:mb-2 uppercase tracking-tight`}>
                          Payment Received! 💰
                        </p>
                        <p className={`${theme.muted} text-xs md:text-sm font-medium`}>
                          Final Settlement: ₹{application.net_payout || application.final_payout}
                        </p>
                      </div>
                    ) : (
                      <>
                        <CheckCircle2
                          className={`h-12 w-12 md:h-16 md:w-16 ${theme.accent} mx-auto mb-3 md:mb-4`}
                        />
                        <p className={`text-base md:text-lg font-medium ${theme.text} mb-1 md:mb-2`}>
                          Campaign Completed! 🎉
                        </p>
                        <p className={`${theme.muted} text-xs md:text-sm`}>
                          Expected payout: ₹{application.net_payout || application.final_payout}
                        </p>
                      </>
                    )}
                  </div>
                )}

                {/* OTHER STATUSES */}
                {application &&
                  ["applied", "influencer_negotiated", "not_shortlisted"].includes(
                    application.status
                  ) &&
                  statusInfo && (
                    <p className={`${theme.muted} text-xs md:text-sm`}>
                      {statusInfo.description}
                    </p>
                  )}
              </CardContent>
            </Card>
          </>
        )}
      </main>

      {/* NEGOTIATION MODAL */}
      <AnimatePresence>
        {showNegotiationModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
              onClick={() => setShowNegotiationModal(false)}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="fixed inset-0 flex items-center justify-center z-50 p-3.5 sm:p-6 md:p-4"
            >
              <Card
                className={`${theme.card} creator-modal-card w-full max-w-sm`}
              >
                <CardHeader className="p-3 md:p-6">
                  <CardTitle className="text-base md:text-xl">
                    Negotiate Payout
                  </CardTitle>
                  <CardDescription className="text-xs md:text-sm">
                    Request a different payout amount
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-3 pt-0 space-y-2.5">
                  <div>
                    <label className={`text-xs md:text-sm ${theme.text} mb-1 md:mb-2 block`}>
                      Requested Amount (₹)
                    </label>
                    <Input className="h-12 md:h-11 text-base"
                      type="number" 
                      placeholder="Enter amount"
                      value={requestedPayout}
                      onChange={(e) => setRequestedPayout(e.target.value)}
                      // className="h-9 md:h-10 text-xs md:text-sm"
                    />
                  </div>

                  <div>
                    <label className={`text-xs md:text-sm ${theme.text} mb-1 md:mb-2 block`}>
                      Note (Optional)
                    </label>
                    <Textarea className="min-h-20 md:min-h-[100px] text-base text-xs md:text-sm"
                      placeholder="Explain your request..."
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      rows={3}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 md:gap-3 ">
                    <Button
                      onClick={submitNegotiation}
                      className="flex-1 text-xs md:text-sm h-9 md:h-10 py-2 md:py-0"
                      size="sm"
                    >
                      Submit Request
                    </Button>
                    <Button
                      onClick={() => setShowNegotiationModal(false)}
                      className="flex-1 text-xs md:text-sm h-9 md:h-10 py-2 md:py-0"
                      size="sm"
                    >
                      Cancel
                    </Button>
                    
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* LEAVE CAMPAIGN MODAL */}
      <AnimatePresence>
        {showLeaveModal && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
              onClick={() => setShowLeaveModal(false)}
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="fixed inset-0 flex items-center justify-center z-50 p-3 md:p-4"
            >
              <Card
                className={`${theme.card} creator-modal-card w-full max-w-sm border border-red-500/30`}
              >
                <CardHeader className="p-3 md:p-6">
                  <div className="flex items-center gap-3 md:gap-2 md:gap-3">
                    <AlertCircle className="h-5 w-5 md:h-6 md:w-6 text-red-400" />
                    <CardTitle className="text-base md:text-xl text-red-400">
                      Leave Campaign?
                    </CardTitle>
                  </div>
                  <CardDescription className="text-xs md:text-sm mt-2">
                    This action cannot be undone
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-3 pt-0 space-y-2.5">
                  <p className={`text-xs md:text-sm ${theme.text}`}>
                    Are you sure you want to leave this campaign? You will be
                    removed from the campaign and cannot reapply.
                  </p>

                  <div className="flex flex-col sm:flex-row gap-2 md:gap-3">
                    <Button
                      variant="outline"
                      onClick={() => setShowLeaveModal(false)}
                      className="flex-1 text-xs md:text-sm h-9 md:h-10"
                      // size="sm"
                      disabled={leaving}
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={leaveCampaign}
                      disabled={leaving}
                      className="flex-1 bg-red-500 hover:bg-red-600 text-xs md:text-sm h-9 md:h-10 "
                      // size="sm"
                    >
                      {leaving ? (
                        "Leaving..."
                      ) : (
                        <>
                          <LogOut className="h-3 w-3 md:h-4 md:w-4 mr-1 md:mr-2" />
                          Leave Campaign
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default memo(CampaignDetail);
