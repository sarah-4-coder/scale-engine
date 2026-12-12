import StudioApplicationRow, { StudioCampaignStatus } from "@/components/influencer/StudioApplicationRow";
import { creatorApplicationStatus } from "@/lib/creatorApplicationStatus";
import { useCreatorCampaignActions } from "@/hooks/useCreatorCampaignActions";
import { StudioHeader } from "@/components/influencer/CreatorStudio";
import StudioCampaignArt from "@/components/influencer/StudioCampaignArt";
import { StudioDialog } from "@/components/influencer/StudioDialog";
import { creatorProfileFields, missingCreatorProfileFields } from "@/lib/creatorProfileCompletion";
import { CreatorPhoneAccess } from "@/components/influencer/CreatorPhoneAccess";
import { directWhatsAppEnabled, WhatsAppPreference } from "@/components/influencer/WhatsAppPreference";
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { readCreatorContacts } from "@/lib/creatorContacts";
import { readCreatorPayoutDetails } from "@/lib/creatorPayoutDetails";
import { memo, useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import {
  ShieldCheck,
  Share2,
  ArrowRight,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  StatCardSkeleton,
  CardSkeleton,
} from "@/components/influencer/Skeletons";
import { useDashboardStats, useMyCampaigns } from "@/hooks/useCampaigns";
import { ProfileLinkCard } from "@/components/influencer/ProfileLinkCard";
import BlockedAccountScreen from "@/components/BlockedAccountScreen";
import ProfileSetupDrawer from "@/components/influencer/ProfileSetupDrawer";
import BankDetailsModal from "@/components/influencer/BankDetailsModal";
import { ShareMyCard } from "@/components/influencer/ShareMyCard";
import { toast } from "sonner";

/* --------------------------------
   TYPES
-------------------------------- */
type DashboardProfile = Pick<Database["public"]["Tables"]["influencer_profiles"]["Row"],
  "id" | "full_name" | "followers_count" | "instagram_handle" | "is_blocked" | "niches" |
  "profile_completed" | "profile_image_url" | "city" | "state"> & {
  custom_data?: { created_via?: string } | null;
};
const InfluencerDashboard = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { hash } = useLocation();

  const {
    theme,
    themeKey,
    loading: themeLoading,
  } = useInfluencerTheme();

  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [showBankModal, setShowBankModal] = useState(false);
  const [showEmailPrompt, setShowEmailPrompt] = useState(false);
  const [linkEmail, setLinkEmail] = useState("");

  const { data: stats, isLoading, refetch: refetchStats } = useDashboardStats(user?.id || "", true);

  // Use React Query to globally cache the profile on the dash so we don't spam API requests
  const { data: profile, isLoading: checkingBlockStatus, refetch: refetchProfile } = useQuery({
    queryKey: ['influencerDashboardProfile', user?.id],
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000, // 5 min cache
    queryFn: async () => {
      const { data, error } = await supabase
        .from("influencer_profiles")
        .select("id, custom_data, full_name, followers_count, instagram_handle, is_blocked, niches, profile_completed, profile_image_url, city, state")
        .eq("user_id", user?.id)
        .maybeSingle().overrideTypes<DashboardProfile | null, { merge: false }>();

      if (error) throw error;
      if (!data || !user?.id) return null;
      const [contact] = await readCreatorContacts({ userId: user.id });
      return { ...data, email: contact?.email, phone_number: contact?.phone_number };
    }
  });

  const isBlocked = profile?.is_blocked || false;

  const fullName = stats?.fullName || profile?.full_name || "Creator";
  const followers = stats?.followers || profile?.followers_count;
  const activeCampaigns = stats?.activeCampaigns || 0;
  const formatPayout = (amount?: number) => amount == null ? "—" : "₹" + amount.toLocaleString("en-IN");


  // Check modals when profile loads
  useEffect(() => {
    if (!profile || !user) return;

    // Check for completed campaigns without payout details
    const checkPayouts = async () => {
      let payout;
      try {
        [payout] = await readCreatorPayoutDetails({ userId: user.id });
      } catch {
        return;
      }
      const hasPayoutDetails = !!payout?.upi_id || (!!payout?.account_number && !!payout?.ifsc_code);
      if (!hasPayoutDetails) {
        const { count } = await supabase
          .from('campaign_influencers')
          .select('*', { count: 'exact', head: true })
          .eq('influencer_id', profile.id)
          .eq('status', 'completed');

        if (count && count > 0) {
          setShowBankModal(true);
        }
      }
    };
    checkPayouts();
  }, [profile]);

  const handleLinkEmail = async () => {
    if (!linkEmail || !linkEmail.includes("@")) {
        toast.error("Valid email required");
        return;
    }

    try {
        // Link logic (Case 3): Update profile with email
        const { error } = await supabase
            .from('influencer_profiles')
            // @ts-ignore
            .update({ email: linkEmail })
            .eq('id', profile.id);

        if (error) throw error;

        toast.success("Email linked successfully!");
        setShowEmailPrompt(false);
        refetchProfile();
    } catch (e: any) {
        toast.error(e.message);
    }
  };

  const missingProfileFields = profile ? missingCreatorProfileFields(profile) : [];

  const [sharing, setSharing] = useState(false);
  const { data: recentApplications = [], isLoading: loadingApplications } = useMyCampaigns(profile?.id ?? "");
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const handle = profile?.instagram_handle?.replace(/^@/, "");
  const location = [profile?.city, profile?.state].filter(Boolean).join(", ");
  const statsConfig = [
    { title: "Active campaigns", value: activeCampaigns, note: "Currently running" },
    { title: "Paid", value: formatPayout(stats?.earnings), note: "Recorded payouts" },
    { title: "Awaiting payout", value: formatPayout(stats?.awaitingPayout), note: "Completed campaigns" },
    { title: "Agreed", value: formatPayout(stats?.agreedPayout), note: "Active campaigns" },
  ];
  const applications = recentApplications.map(application => ({
    ...application,
    campaigns: application.campaigns && {
      ...application.campaigns,
      type: "type" in application.campaigns && typeof application.campaigns.type === "string" ? application.campaigns.type : null,
    },
  }));
  const getCreatorAction = useCreatorCampaignActions(profile?.id ?? "", applications);
  const actionItems = applications.flatMap(application => {
    const action = getCreatorAction(application);
    return action && application.campaigns ? [{ application, campaign: application.campaigns, action }] : [];
  });
  useEffect(() => {
    if (hash !== "#creator-alerts" && hash !== "#creator-profile") return;
    const frame = requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [hash, checkingBlockStatus, themeLoading]);
  if (themeLoading || checkingBlockStatus) {
    return (
      <div
        className="min-h-screen flex items-center justify-center transition-colors duration-500"
        style={{ background: theme.background }}
      >
        <div className="flex flex-col items-center gap-6">
          <div className="animate-spin rounded-full h-14 w-14 border-t-2 border-b-2 border-primary" />
          <p className={`text-sm font-black tracking-widest uppercase opacity-50 ${themeKey === 'dark' ? 'text-white' : 'text-gray-900'}`}>Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (isBlocked) {
    return <BlockedAccountScreen />;
  }

  return (
    <div 
      className={`min-h-screen relative overflow-hidden creator-bottom-space md:pb-0 transition-colors duration-500`}
      style={{ background: theme.background }}
    >

      <main className="relative z-10">

        <div className="max-w-7xl mx-auto space-y-4 md:space-y-6">

          {/* MAGIC LINK ACCOUNT BLOCKER */}
          {profile?.custom_data?.created_via === 'magic_link' && !profile?.profile_completed && (
            <motion.div 
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`w-full ${themeKey === 'dark' ? 'bg-gradient-to-br from-indigo-900/40 to-slate-900/60' : 'bg-gradient-to-br from-purple-100 to-white'} border-2 ${themeKey === 'dark' ? 'border-purple-500/20' : 'border-purple-100'} rounded-xl p-4 md:rounded-[2.5rem] md:p-12 flex flex-col md:flex-row items-center justify-between gap-3 md:gap-8 shadow-sm relative overflow-hidden`}
            >
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,#ffffff11,transparent_50%)]" />

                <div className="relative z-10 flex items-center gap-6">
                    <div className={`h-16 w-16 rounded-3xl ${themeKey === 'dark' ? 'bg-white/10 text-white border-white/10' : 'bg-purple-600 text-white border-purple-600 shadow-lg shadow-purple-200'} backdrop-blur-xl flex items-center justify-center border`}>
                        <ShieldCheck className="w-8 h-8" />
                    </div>
                    <div className="space-y-1">
                        <h3 className={`font-black text-2xl ${themeKey === 'dark' ? 'text-white' : 'text-slate-950'} tracking-tight`}>Success! Application Submitted</h3>
                        <p className={`font-medium max-w-sm ${themeKey === 'dark' ? 'text-indigo-100/70' : 'text-slate-900/60'}`}>
                          Your profile is currently under review. To browse campaigns, manage applications, and unlock your Media Kit, please complete your creator setup.
                        </p>
                    </div>
                </div>

                <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto">
                    <Button 
                        size="lg" 
                        onClick={() => navigate("/account-setup")}
                        className={`w-full sm:w-auto h-16 rounded-2xl ${themeKey === 'dark' ? 'bg-white text-purple-600' : 'bg-purple-600 text-white'} hover:opacity-90 font-black text-lg px-10 shadow-xl transition-all active:scale-95`}
                    >
                        Set up account <ArrowRight className="ml-2 w-5 h-5" />
                    </Button>
                </div>
            </motion.div>
          )}

          {missingProfileFields.length > 0 && !(profile?.custom_data?.created_via === "magic_link" && !profile.profile_completed) && (
            <aside className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Complete your profile</p>
                <p className="break-words text-xs text-muted-foreground">{missingProfileFields.map(field => creatorProfileFields[field]).join(", ")}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setShowProfileDrawer(true)}>Fill missing details</Button>
            </aside>
          )}

          <div className="studio-dashboard">
            <StudioHeader title="Hey," emphasis={fullName.split(" ")[0]} subtitle="Creator workspace"
              action={<Button className="studio-button" asChild><Link to="/dashboard/campaigns/all">Find campaigns <ArrowRight size={17} /></Link></Button>} />

            <section id="creator-profile" className="studio-profile-hero" aria-label="Creator profile">
              <div className="studio-avatar">
                {profile?.profile_image_url ? <img src={profile.profile_image_url} alt="" /> : <span aria-hidden="true">{initials}</span>}
              </div>
              <div className="studio-profile-details">
                <h2>{handle ? "@" + handle : fullName}</h2>
                <p className="studio-muted">
                  {[
                    followers == null ? "" : new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(followers) + " followers",
                    location,
                  ].filter(Boolean).join(" · ")}
                </p>
                {!!profile?.niches?.length && <div className="studio-chips">{profile.niches.map(niche => <span className="studio-chip" key={niche}>{niche}</span>)}</div>}
              </div>
              {handle && <Button className="studio-share" variant="secondary" onClick={() => setSharing(true)}><Share2 size={18} /> Share my card</Button>}
            </section>

            {actionItems.length > 0 && <section aria-label="Needs your action">
              <h2 className="mb-2 text-xl font-bold">Needs your action</h2>
              <div className="studio-carousel">
                {actionItems.map(({ application, campaign, action }) => <Link key={application.id} className="studio-panel"
                  to={`/dashboard/campaigns/my/${campaign.id}#${action.section}`}>
                  <StudioCampaignArt name={campaign.brand_profiles?.company_name || campaign.name} seed={campaign.id} size="tile">
                    {campaign.brand_profiles?.company_name && <span className="studio-chip">{campaign.brand_profiles.company_name}</span>}
                  </StudioCampaignArt>
                  <p className="mt-3 break-words font-bold">{campaign.name}</p>
                  <div><StudioCampaignStatus status={creatorApplicationStatus(application)} /></div>
                  <span className="studio-chip studio-chip-active mt-2">{action.label} <ArrowRight size={14} /></span>
                </Link>)}
              </div>
            </section>}

            <section aria-label="Campaign and payout totals" className="studio-stats">
              {isLoading ? [1, 2, 3, 4].map(i => <StatCardSkeleton key={i} />) : statsConfig.map(stat => (
                <div className="studio-panel" key={stat.title}>
                  <p className="studio-muted">{stat.title}</p>
                  <strong className="studio-stat-value">{stat.value}</strong>
                  <p className="studio-muted">{stat.note}</p>
                </div>
              ))}
            </section>

            <div className="studio-columns">
              <section className="studio-panel">
                <h2 className="text-xl font-bold">Campaign activity</h2>
                <p className="studio-muted">Latest application updates</p>
                <div className="mt-2">
                  {loadingApplications && <CardSkeleton />}
                  {!loadingApplications && !recentApplications.length && <p className="studio-muted py-3">Your applications will appear here.</p>}
                  {applications.slice(0, 5).map(application => {
                    const campaign = application.campaigns;
                    return campaign && <StudioApplicationRow key={application.id}
                      campaign={{ ...campaign, company: campaign.brand_profiles?.company_name }}
                      status={creatorApplicationStatus(application)}
                      payout={application.final_payout ?? application.requested_payout ?? campaign.base_payout}
                      action={getCreatorAction(application)} />;
                  })}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button className="studio-ghost studio-small-button" variant="secondary" asChild><Link to="/dashboard/campaigns/my">My applications</Link></Button>
                  <Button className="studio-ghost studio-small-button" variant="secondary" asChild><Link to="/dashboard/settings/payment">Payment settings</Link></Button>
                </div>
              </section>
              <div className="studio-side">
                <ProfileLinkCard userId={user?.id || ""} />
                <section id="creator-alerts" className="studio-panel">
                  <h3 className="text-lg font-bold">Quick setup</h3>
                  {directWhatsAppEnabled && <WhatsAppPreference compact />}
                  {user && <CreatorPhoneAccess key={user.id} userId={user.id} compact />}
                  {profile && !profile.email && (
                    <div className="studio-setup-row">
                      <button type="button" className="studio-backup-email" aria-expanded={showEmailPrompt} onClick={() => setShowEmailPrompt(value => !value)}>
                        <span><b>Add a backup email</b><span className="studio-muted block">Helps you recover your account</span></span>
                        <ArrowRight size={18} />
                      </button>
                      {showEmailPrompt && <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void handleLinkEmail(); }}>
                        <Input className="min-w-0 flex-1" aria-label="Backup email" placeholder="email@example.com" type="email" value={linkEmail} onChange={event => setLinkEmail(event.target.value)} required />
                        <Button className="studio-button" type="submit">Link email</Button>
                        <Button className="studio-ghost" variant="secondary" type="button" onClick={() => {
                          setShowEmailPrompt(false);

                        }}>Dismiss</Button>
                      </form>}
                    </div>
                  )}
                  {profile && missingProfileFields.length > 0 && <Button className="studio-ghost" variant="secondary" onClick={() => setShowProfileDrawer(true)}>Fill missing profile details</Button>}
                </section>
              </div>
            </div>
          </div>
        </div>
        {handle && <StudioDialog open={sharing} onOpenChange={setSharing} title="Your shareable card">
          <ShareMyCard handle={handle} fullName={fullName} location={location} profileImage={profile?.profile_image_url} />
        </StudioDialog>}
      </main>

      {/* DRAWERS & MODALS */}
      {profile && <ProfileSetupDrawer
          open={showProfileDrawer} 
          onOpenChange={setShowProfileDrawer} 
          profile={profile}
          onProfileUpdate={saved => {
              queryClient.setQueryData(["influencerDashboardProfile", user?.id], { ...profile, ...saved, profile_completed: true });
              void refetchStats();
          }}
      />}

      {profile && (
        <BankDetailsModal 
            open={showBankModal} 
            onOpenChange={setShowBankModal}
            profileId={profile.id}
            onSuccess={refetchProfile}
        />
      )}
    </div>
  );
};

export default memo(InfluencerDashboard);
