import StudioApplicationRow from "@/components/influencer/StudioApplicationRow";
import { useCreatorCampaignActions } from "@/hooks/useCreatorCampaignActions";
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { memo } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { CampaignCardSkeleton } from "@/components/influencer/Skeletons";
import { useInfluencerProfile, useMyCampaigns } from "@/hooks/useCampaigns";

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
  const getCreatorAction = useCreatorCampaignActions(influencerId, applications);

  const loading = authLoading || profileQuery.isLoading || applicationsQuery.isLoading;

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

      {/* Navbar */}

      {/* Mobile Bottom Navigation */}

      {/* CONTENT */}
      <main className="creator-page relative z-10 px-4 md:px-8 py-6 md:py-12 max-w-7xl mx-auto">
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
                  <section key={group.name} className="studio-panel studio-application-group space-y-3">
                    <div className="flex items-center justify-between gap-2"><h2 className="text-xl font-bold">{group.name}</h2><span className="studio-chip">{group.apps.length}</span></div>
                    <div className="studio-application-list">
                      {group.apps.map(application => {
                        const campaign = application.campaigns!;
                        return <StudioApplicationRow key={campaign.id}
                          campaign={{ ...campaign, company: campaign.brand_profiles?.company_name }}
                          status={application.status}
                          payout={application.final_payout ?? application.requested_payout ?? campaign.base_payout}
                          action={getCreatorAction(application)} />;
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
