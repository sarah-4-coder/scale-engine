/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { memo } from "react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import InfluencerNavbar from "@/components/influencer/InfluencerNavbar";
import MobileBottomNav from "@/components/influencer/MobileBottomNav";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { Button } from "@/components/ui/button";
import {
  ArrowRight,
  Calendar,
  DollarSign,
  CheckCircle2,
  Clock,
  XCircle,
  AlertCircle,
} from "lucide-react";
import { CampaignCardSkeleton } from "@/components/influencer/Skeletons";
import { useInfluencerProfile, useMyCampaigns } from "@/hooks/useCampaigns";
import { supabase } from "@/integrations/supabase/client";
import ThemedStudioBackground from "@/components/influencer/ThemedStudioBackground";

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
    brand_profiles?: {
      company_name: string;
      is_verified: boolean;
      industry: string;
      description: string;
      city: string;
      state: string;
      company_website: string;
      company_size: string;
    };
  }

interface Application {
  campaigns: Campaign | null;
  barter_delivery_status?: string | null;
  campaign_id: string;
  status: string;
  requested_payout: number | null;
  final_payout: number | null;
  posted_link?: string[] | null;
}

const creatorActions: Record<string, { label: string; section: string }> = {
  shortlisted: { label: "Review offer", section: "offer" },
  admin_negotiated: { label: "Respond to offer", section: "offer" },
  accepted: { label: "Review agreement or submit content", section: "next-action" },
  content_rejected: { label: "Revise content", section: "content" },
  product_sent: { label: "Review delivery", section: "next-action" },
};
const closedStatuses = new Set(["completed", "paid", "rejected", "not_shortlisted", "withdrawn"]);

const MyCampaigns = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const {
    theme,
    themeKey,
    loading: themeLoading,
  } = useInfluencerTheme();

  // ⚡ REACT QUERY HOOKS - Automatic caching & refetching with real-time
  const profileQuery = useInfluencerProfile(authLoading ? "" : user?.id ?? "");
  const influencerId = profileQuery.data?.id ?? "";
  const applicationsQuery = useMyCampaigns(influencerId);
  const applications = (applicationsQuery.data ?? []) as Application[];
  const needsAgreementStatus = applications.some(application => ["accepted", "product_sent"].includes(application.status));
  const agreements = useQuery({
    queryKey: ["creator-agreement-status", influencerId],
    enabled: !!influencerId && needsAgreementStatus,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts")
        .select("campaign_id, status").eq("influencer_id", influencerId);
      if (error) throw error;
      return data;
    },
  });

  const getUnsignedAction = (application: Application) => {
    const agreement = agreements.data?.find(row => row.campaign_id === application.campaign_id);
    return agreement && agreement.status !== "signed" ? { label: "Sign agreement", section: "agreement" } : null;
  };

  const getCreatorAction = (application: Application) => {
    if (application.status === "accepted" && application.campaigns?.type === "barter") {
      return getUnsignedAction(application) ?? null;
    }
    if (application.status === "product_sent" && application.barter_delivery_status !== "received") return { label: "Confirm delivery", section: "delivery" };
    if (!["accepted", "product_sent"].includes(application.status) || !agreements.data) return creatorActions[application.status];
    const agreement = agreements.data.find(row => row.campaign_id === application.campaign_id);
    return agreement && agreement.status !== "signed"
      ? { label: "Sign agreement", section: "agreement" }
      : { label: "Submit content", section: "content" };
  };

  const loading = authLoading || profileQuery.isLoading || applicationsQuery.isLoading;

  const getStatusInfo = (status: string) => {
    const isLight = themeKey === 'light';
    
    const statusMap: Record<
      string,
      { label: string; color: string; icon: any; bg: string }
    > = {
      applied: {
        label: "Applied",
        color: isLight ? "text-primary" : "text-primary",
        icon: Clock,
        bg: isLight ? "bg-blue-500/10" : "bg-blue-500/20",
      },
      shortlisted: {
        label: "Shortlisted",
        color: isLight ? "text-primary" : "text-primary",
        icon: CheckCircle2,
        bg: isLight ? "bg-blue-500/10" : "bg-blue-500/10",
      },
      influencer_negotiated: {
        label: "Negotiating",
        color: "text-amber-600",
        icon: AlertCircle,
        bg: "bg-amber-500/10",
      },
      admin_negotiated: {
        label: "Counter Offer",
        color: "text-orange-600",
        icon: AlertCircle,
        bg: "bg-orange-500/10",
      },
      accepted: {
        label: "Accepted",
        color: isLight ? "text-primary" : "text-primary",
        icon: CheckCircle2,
        bg: isLight ? "bg-blue-500/10" : "bg-blue-500/10",
      },
      not_shortlisted: {
        label: "Not Shortlisted",
        color: "text-rose-600",
        icon: XCircle,
        bg: "bg-rose-500/10",
      },
      rejected: {
        label: "Rejected",
        color: "text-rose-600",
        icon: XCircle,
        bg: "bg-rose-500/10",
      },
      content_posted: {
        label: "Content Submitted",
        color: isLight ? "text-primary" : "text-primary",
        icon: CheckCircle2,
        bg: isLight ? "bg-blue-500/10" : "bg-blue-500/10",
      },
      content_rejected: {
        label: "Content Rejected",
        color: "text-rose-600",
        icon: XCircle,
        bg: "bg-rose-500/10",
      },
      paid: { label: "Paid", color: "text-emerald-600", icon: CheckCircle2, bg: "bg-emerald-500/10" },
      completed: {
        label: "Completed",
        color: isLight ? "text-blue-700" : "text-blue-700",
        icon: CheckCircle2,
        bg: isLight ? "bg-blue-500/20" : "bg-blue-500/20",
      },
    };

    return (
      statusMap[status] || {
        label: status,
        color: "text-gray-400",
        icon: Clock,
        bg: "bg-gray-500/20",
      }
    );
  };

  const applicationsWithDetails = applications.filter(application => application.campaigns);
  const groups = [
    { name: "Needs your action", apps: applicationsWithDetails.filter(app => getCreatorAction(app)) },
    { name: "Waiting on brand", apps: applicationsWithDetails.filter(app => !getCreatorAction(app) && !closedStatuses.has(app.status)) },
    { name: "Completed and closed", apps: applicationsWithDetails.filter(app => closedStatuses.has(app.status)) },
  ];

  return (
    <div 
      className="min-h-screen relative overflow-hidden creator-bottom-space md:pb-0 transition-colors duration-500"
      style={{ background: theme.background }}
    >
      {/* Animated Theme Background */}
      <ThemedStudioBackground themeKey={themeKey} />

      {/* Navbar */}
      <InfluencerNavbar currentTheme={themeKey} />

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav />

      {/* CONTENT */}
      <main className="creator-page relative z-10 px-4 md:px-8 py-6 md:py-12 max-w-7xl mx-auto">
        {/* HEADER */}
        <div className="creator-page-heading mb-4 md:mb-10">
          <h2 className={`text-2xl md:text-3xl font-bold ${theme.text}`}>
            My Campaigns
          </h2>
          <p className={theme.muted}>
            Track applications, deliverables, and payouts.
          </p>
        </div>

        {/* LOADING STATE */}
        {profileQuery.isError || applicationsQuery.isError ? (
          <div className="space-y-3 py-10 text-center" role="alert">
            <p className={theme.text}>We couldn’t load your applications.</p>
            <Button disabled={profileQuery.isFetching || applicationsQuery.isFetching} onClick={() => {
              if (profileQuery.isError) void profileQuery.refetch();
              if (applicationsQuery.isError) void applicationsQuery.refetch();
            }}>Try again</Button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 md:gap-6">
            {[1, 2, 3, 4].map((i) => (
              <CampaignCardSkeleton key={i} theme={theme} />
            ))}
          </div>
        ) : (
          <>
            {/* CAMPAIGNS GRID */}
            {applicationsWithDetails.length === 0 ? (
              <div className={`${theme.card} ${theme.radius} p-5 md:p-7 text-center shadow-xl border border-white/5`}>
                <p className={`${theme.muted} font-medium`}>
                  You haven't applied to any campaigns yet.
                </p>
                <Button
                  onClick={() => navigate("/dashboard/campaigns/all")}
                  className="mt-8 rounded-2xl bg-primary hover:bg-primary/90 text-white font-semibold px-10 h-11 shadow-xl shadow-primary/20"
                >
                  Browse Campaigns <ArrowRight className="ml-2 w-5 h-5" />
                </Button>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-8">
                {groups.filter(group => group.apps.length).map(group => (
                  <section key={group.name} className="space-y-3">
                    <h3 className={"text-lg font-semibold " + theme.text}>{group.name}</h3>
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
                      {group.apps.map((application, index) => {
                        const campaign = application.campaigns!;
                        const action = getCreatorAction(application);
                        const href = "/dashboard/campaigns/my/" + campaign.id + (action ? "#" + action.section : "");

                  const statusInfo = getStatusInfo(application.status);
                  const StatusIcon = statusInfo.icon;

                  return (
                    <motion.div
                      key={campaign.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.1 }}
                      whileHover={{ y: -4 }}
                    >
                      <Card
                        className={`${theme.card} ${theme.radius} overflow-hidden transition-all duration-500 hover:shadow-2xl ${themeKey === 'light' ? 'hover:shadow-blue-500/10' : 'hover:shadow-blue-500/10'} border border-white/5 group`}
                      >
                        <CardHeader className="px-3.5 pt-3.5 pb-2 sm:px-4">
                          <div className="flex items-start justify-between gap-3">
                            <CardTitle className={`text-base leading-snug ${theme.text}`}>
                              {campaign.name}
                            </CardTitle>
                            <ArrowRight
                              className={`h-5 w-5 ${theme.accent} flex-shrink-0 mt-1`}
                            />
                          </div>

                           {/* Brand Info */}
                           {campaign.brand_profiles && (
                            <div className="flex items-center gap-2 mb-3">
                              <p className={`text-[11px] font-semibold uppercase tracking-widest ${theme.muted}`}>
                                {campaign.brand_profiles.company_name}
                              </p>
                              {campaign.brand_profiles.is_verified && (
                                <div className={`flex items-center gap-0.5 px-2 py-0.5 rounded-full border ${themeKey === 'light' ? 'bg-blue-500/10 border-blue-500/20' : 'bg-blue-500/10 border-blue-500/20'}`}>
                                  <CheckCircle2 className={`h-2.5 w-2.5 ${themeKey === 'light' ? 'text-primary' : 'text-blue-500'}`} />
                                  <span className={`text-[8px] font-semibold tracking-tighter uppercase ${themeKey === 'light' ? 'text-primary' : 'text-blue-500'}`}>Verified</span>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Status Badge */}
                          <div
                            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full ${statusInfo.bg} w-fit`}
                          >
                            <StatusIcon
                              className={`h-3.5 w-3.5 ${statusInfo.color}`}
                            />
                            <span
                              className={`text-xs font-medium ${statusInfo.color}`}
                            >
                              {statusInfo.label}
                            </span>
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-2 px-3.5 pb-3.5 sm:px-4">
                           {/* Description */}
                             {campaign.description && (
                            <p
                              className={`${theme.muted} text-sm line-clamp-2`}
                            >
                              {campaign.description}
                            </p>
                            )}
                          

                          {/* Quick Info */}
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <Calendar className={`h-4 w-4 ${theme.accent}`} />
                              <span
                                className={`text-xs md:text-sm ${theme.muted}`}
                              >
                                {campaign.timeline}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <DollarSign
                                className={`h-4 w-4 ${theme.accent}`}
                              />
                              <span
                                className={`text-xs md:text-sm ${theme.text} font-medium`}
                              >
                                {application.final_payout
                                  ? `₹${application.final_payout} (Agreed)`
                                  : application.requested_payout
                                    ? `₹${application.requested_payout} (Negotiating)`
                                    : `₹${campaign.base_payout} (Base)`}
                              </span>
                            </div>
                          </div>

                          {/* Niches */}
                          <div className="flex flex-wrap gap-2">
                            {campaign.niches?.slice(0, 3).map((niche) => (
                              <span
                                key={niche}
                                className={`px-2 py-1 rounded-lg bg-white/10 text-xs ${theme.muted}`}
                              >
                                {niche}
                              </span>
                            ))}
                            {(campaign.niches?.length ?? 0) > 3 && (
                              <span
                                className={`px-2 py-1 rounded-lg bg-white/10 text-xs ${theme.muted}`}
                              >
                                +{campaign.niches.length - 3} more
                              </span>
                            )}
                          </div>

                           {/* Click to view */}
                           <div className={`pt-4 border-t ${themeKey === 'dark' ? 'border-white/5' : 'border-black/5'}`}>
                            <Link to={href}
                              className={`text-xs font-semibold uppercase tracking-widest ${themeKey === 'dark' ? 'text-primary' : 'text-primary'} flex items-center gap-2 group-hover:gap-3 transition-all`}
                            >
                              {action?.label ?? "View campaign"}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default memo(MyCampaigns);