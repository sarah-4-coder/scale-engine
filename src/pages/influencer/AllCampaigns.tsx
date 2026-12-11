import { StudioDialog } from "@/components/influencer/StudioDialog";
import StudioCampaignArt from "@/components/influencer/StudioCampaignArt";
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { useState, useMemo, memo, useEffect } from "react";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useInfluencerTheme } from "@/theme/useInfluencerTheme";
import {
  Calendar,
  DollarSign,
  Target,
  CheckCircle2,
  Users,
  Sparkles,
  MapPin,
  MessageSquare,
  ChevronRight,
  Zap,
  TrendingUp,
  AlertCircle,
  Search,
  X,
} from "lucide-react";
import { CampaignCardSkeleton } from "@/components/influencer/Skeletons";
import { useCampaigns, useInfluencerProfile, useApplyToCampaign, useMyCampaigns, useBrandVelocity } from "@/hooks/useCampaigns";

interface Campaign {
  id: string;
  name: string;
  description: string | null;
  niches: string[];
  deliverables: string;
  timeline: string;
  base_payout: number;
  status: string;
  type?: string | null;
  application_deadline?: string | null;
  brand_profiles?: {
    company_name: string;
    industry: string;
    is_verified: boolean;
    city: string;
    state: string;
    description: string;
    company_website: string;
    company_size: string;
  };
  eligibility?: {
    min_followers?: number;
    max_followers?: number;
    cities?: string[];
    allowed_niches?: string[];
    allowed_cities?: string[];
  };
}

interface InfluencerProfile {
  id: string;
  niches: string[] | null;
  followers_count: number | null;
  city: string | null;
}

const deadlineLabel = (deadline?: string | null) => {
  if (!deadline || !Number.isFinite(Date.parse(deadline))) return null;
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(deadline));
};

const AllCampaigns = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    theme,
    themeKey,
    loading: themeLoading,
  } = useInfluencerTheme();

  const [searchTerm, setSearchTerm] = useState("");
  const [detailsCampaign, setDetailsCampaign] = useState<Campaign | null>(null);
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [negotiationRequested, setNegotiationRequested] = useState(false);

  // ⚡ REACT QUERY HOOKS - Automatic caching & refetching
  const userId = authLoading ? "" : user?.id ?? "";
  const campaignsQuery = useCampaigns(userId);
  const campaigns = (campaignsQuery.data ?? []) as Campaign[];
  const profileQuery = useInfluencerProfile(userId);
  const profile = profileQuery.data;
  //@ts-ignore
  const influencerId = profile?.id;
  const { data: myApplications = [] } = useMyCampaigns(influencerId || '');
  const { data: fastBrandIds } = useBrandVelocity();
  const applyMutation = useApplyToCampaign();

  const loading = authLoading || campaignsQuery.isLoading || profileQuery.isLoading;
  const creatorNiches = useMemo(() => new Set(
    (profile?.niches ?? []).map(niche => niche.trim().toLowerCase()).filter(Boolean),
  ), [profile?.niches]);
  const matchingCampaigns = useMemo(() => {
    if (!creatorNiches.size) return [];
    return campaigns.filter(campaign => {
      if (campaign.status !== "active") return false;
      const targetedNiches = campaign.eligibility?.allowed_niches;
      const niches = targetedNiches?.length ? targetedNiches : campaign.niches ?? [];
      return !niches.length || niches.some(niche => creatorNiches.has(niche.trim().toLowerCase()));
    });
  }, [campaigns, creatorNiches]);

  const returnCampaignId = searchParams.get("campaign");
  const refreshCampaigns = campaignsQuery.refetch;
  useEffect(() => {
    if (returnCampaignId && userId) void refreshCampaigns();
  }, [returnCampaignId, refreshCampaigns, userId]);
  useEffect(() => {
    if (!returnCampaignId || loading || profileQuery.isError || campaignsQuery.isError) return;
    const campaign = matchingCampaigns.find(item => item.id === returnCampaignId);
    if (!campaign) return;
    setDetailsCampaign(campaign);
    setSearchParams(current => {
      const next = new URLSearchParams(current);
      next.delete("campaign");
      return next;
    }, { replace: true });
  }, [returnCampaignId, loading, profileQuery.isError, campaignsQuery.isError, matchingCampaigns, setSearchParams]);

  // ⚡ Match Score Calculator
  const computeMatchScore = (campaign: Campaign): number | null => {
    //@ts-ignore
    const influencerNiches: string[] = profile?.niches || [];
    const campaignNiches: string[] = campaign.eligibility?.allowed_niches || campaign.niches || [];
    if (influencerNiches.length === 0) return null; // No profile niches → show prompt
    if (campaignNiches.length === 0) return 100;    // Campaign open to all → perfect match
    const matches = influencerNiches.filter(n =>
      campaignNiches.map(c => c.toLowerCase()).includes(n.toLowerCase())
    ).length;
    return Math.round((matches / campaignNiches.length) * 10) * 10;
  };

  const [fastApprovalOnly, setFastApprovalOnly] = useState(false);


  // Get applied campaign IDs from myApplications
  //@ts-ignore
  const appliedCampaignIds = useMemo(() => {
    //@ts-ignore
    return myApplications.map(app => app.campaign_id);
  }, [myApplications]);

  /* -------------------------------
     ELIGIBILITY CHECK
  ------------------------------- */
  const eligibilityReason = (campaign: Campaign): string | null => {
    const deadline = campaign.application_deadline;
    if (campaign.status !== "active" || (deadline && Date.parse(deadline) < Date.now())) {
      return "Applications are closed";
    }
    if (profile?.is_blocked) return "Your account is restricted from applying";
    if (!profile?.profile_completed) return "Complete your profile to apply";
    const eligibility = campaign.eligibility;
    if (eligibility?.min_followers && (profile.followers_count ?? 0) < eligibility.min_followers) {
      return "Requires at least " + eligibility.min_followers.toLocaleString("en-IN") + " followers";
    }
    const niches = eligibility?.allowed_niches?.map(niche => niche.toLowerCase());
    if (niches?.length && !profile.niches?.some(niche => niches.includes(niche.toLowerCase()))) {
      return "Looking for creators in " + eligibility?.allowed_niches?.join(", ");
    }
    if (eligibility?.max_followers != null && (profile.followers_count ?? 0) > eligibility.max_followers) {
      return "Available up to " + eligibility.max_followers.toLocaleString("en-IN") + " followers";
    }
    const allowedCities = eligibility?.allowed_cities ?? eligibility?.cities;
    const cities = allowedCities?.map(city => city.trim().toLowerCase());
    if (cities?.length && !cities.includes(profile.city?.toLowerCase() ?? "")) {
      return "Available in " + allowedCities?.join(", ");
    }
    return null;
  };

  // ⚡ MEMOIZED searched campaigns — sorted by match score descending
  const displayedCampaigns = useMemo(() => {
    let base = matchingCampaigns;
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      base = base.filter(
        (c) =>
          //@ts-ignore
          c.name.toLowerCase().includes(term) ||
          //@ts-ignore
          c.description?.toLowerCase().includes(term) ||
          //@ts-ignore
          c.niches?.some((n) => n.toLowerCase().includes(term))
      );
    }
    if (fastApprovalOnly && fastBrandIds) {
      //@ts-ignore
      base = base.filter(c => fastBrandIds.has(c.brand_id));
    }
    // Sort by match score descending (null scores go last)
    return [...base].sort((a, b) => {
      const eligibleOrder = Number(!!eligibilityReason(a)) - Number(!!eligibilityReason(b));
      if (eligibleOrder) return eligibleOrder;
      const scoreA = computeMatchScore(a) ?? -1;
      const scoreB = computeMatchScore(b) ?? -1;
      return scoreB - scoreA;
    });
  }, [matchingCampaigns, searchTerm, fastApprovalOnly, fastBrandIds, profile]);

  /* -------------------------------
     APPLY TO CAMPAIGN (using mutation)
  ------------------------------- */
  const applyToCampaign = () => {
    if (!influencerId || !selectedCampaign || eligibilityReason(selectedCampaign)) return;
    
    applyMutation.mutate({ 
      campaignId: selectedCampaign.id, 
      influencerId,
      negotiationRequested
    }, {
      onSuccess: () => {
        setApplyModalOpen(false);
        setSelectedCampaign(null);
        setNegotiationRequested(false);
      }
    });
  };

  const handleOpenApplyModal = (campaign: Campaign) => {
    if (profile?.is_blocked || profileQuery.isLoading || profileQuery.isError) return;
    if (!profile?.profile_completed) {
      navigate("/profile-setup?campaign=" + encodeURIComponent(campaign.id));
      return;
    }
    if (eligibilityReason(campaign)) return;
    setSelectedCampaign(campaign);
    setNegotiationRequested(false);
    setApplyModalOpen(true);
  };

  /* -------------------------------
     LOADING STATE - PREVENT FLASH
  ------------------------------- */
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
        <div className="studio-discovery-toolbar mb-4">
          <input type="search" aria-label="Search campaigns" placeholder="Search campaigns by name, brand, or niche…" value={searchTerm} onChange={event => setSearchTerm(event.target.value)} />
          <Button variant="secondary" aria-pressed={fastApprovalOnly} onClick={() => setFastApprovalOnly(value => !value)}>
            <Zap size={15} /> Fast approval
          </Button>
        </div>
        {/* LOADING STATE */}
        {campaignsQuery.isError || profileQuery.isError ? (
          <div role="alert" className="space-y-3 py-10 text-center">
            <p className={theme.text}>{profileQuery.isError ? "We couldn’t load your creator niches." : "We couldn’t load campaigns."}</p>
            <Button onClick={() => {
              if (profileQuery.isError) void profileQuery.refetch();
              if (campaignsQuery.isError) void campaignsQuery.refetch();
            }} disabled={profileQuery.isFetching || campaignsQuery.isFetching}>Try again</Button>
          </div>
        ) : loading ? (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3 md:gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <CampaignCardSkeleton key={i} theme={theme} />
            ))}
          </div>
        ) : (
          <>
            {/* CAMPAIGNS GRID */}
            {!creatorNiches.size ? (
              <div className={"space-y-4 rounded-xl p-4 sm:p-8 text-center " + theme.card}>
                <h3 className={"text-lg font-semibold " + theme.text}>Add your niches to see campaigns</h3>
                <p className={theme.muted}>Choose the topics you create content about.</p>
                <Button asChild><Link to="/profile-setup">Add niches</Link></Button>
              </div>
            ) : displayedCampaigns.length === 0 ? (
              <div className={`${theme.card} ${theme.radius} p-5 md:p-7 text-center`}>
                {searchTerm ? (
                  <>
                    <p className={theme.muted}>
                      No campaigns match your search "{searchTerm}"
                    </p>
                    <Button
                      onClick={() => setSearchTerm("")}
                      className="mt-4"
                      variant="outline"
                    >
                      Clear Search
                    </Button>
                  </>
                ) : (
                  <p className={theme.muted}>
                    No available campaigns match your niches and filters right now.
                  </p>
                )}
              </div>
            ) : (
              <div className="studio-find-grid">
                {displayedCampaigns.map((campaign, index) => {
                  const isApplied = appliedCampaignIds.includes(campaign.id);
                  const unavailable = eligibilityReason(campaign);
                  const deadline = deadlineLabel(campaign.application_deadline);
                  //@ts-ignore
                  const isFastApproval = fastBrandIds?.has(campaign.brand_id) ?? false;
                  const matchScore = computeMatchScore(campaign);

                  return (
                    <motion.div
                      key={campaign.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.05 }}
                      whileHover={{ y: -4 }}
                    >
                      <Card
                        className={`${theme.card} ${theme.radius} overflow-hidden transition-all duration-500 hover:border-primary/30 h-full flex flex-col border group ${
                          isFastApproval
                            ? 'border-amber-500/20 hover:border-amber-500/40'
                            : 'border-white/5'
                        }`}
                      >
                        <CardHeader className="px-3.5 pt-3.5 pb-2 sm:px-4 studio-campaign-intro">
                          <StudioCampaignArt name={campaign.brand_profiles?.company_name || campaign.name} seed={campaign.id}>
                            {isFastApproval && <span className="studio-chip"><Zap size={12} /> Fast approval</span>}
                            {matchScore !== null && <span className="studio-chip">{matchScore}% match</span>}
                            {campaign.brand_profiles?.is_verified && <span className="studio-chip">Verified</span>}
                          </StudioCampaignArt>
                          <CardTitle className={`text-base leading-snug ${theme.text}`}>
                            {campaign.name}
                          </CardTitle>
                          {campaign.brand_profiles?.company_name && <p className="studio-muted">{campaign.brand_profiles.company_name}</p>}
                          {campaign.description && (
                            <CardDescription
                              className={`${theme.muted} line-clamp-2 text-sm mt-2`}
                            >
                              {campaign.description}
                            </CardDescription>
                          )}
                        </CardHeader>

                        <CardContent className="space-y-2 flex-grow flex flex-col px-3.5 pb-3.5 sm:px-4">
                          {/* Niches */}
                          <div className="flex flex-wrap gap-2">
                            {campaign.niches?.map(niche => <span key={niche} className="studio-chip">{niche}</span>)}
                          </div>

                          <div className="mt-3 flex-grow">
                            <dl className="studio-campaign-facts">
                              <div><dt>Base payout</dt><dd>{campaign.type === "barter" ? "Barter" : "₹" + campaign.base_payout.toLocaleString("en-IN")}</dd></div>
                              <div><dt>Deliverables</dt><dd>{campaign.deliverables || "—"}</dd></div>
                              <div><dt>{deadline ? "Timeline · Apply by" : "Timeline"}</dt><dd>{[campaign.timeline, deadline].filter(Boolean).join(" · ") || "—"}</dd></div>
                            </dl>
                            {/* Eligibility Info */}
                            {campaign.eligibility && (
                              <>
                                {campaign.eligibility.min_followers && (
                                  <div className="flex items-center gap-2">
                                    <Users
                                      className={`h-4 w-4 ${theme.accent}`}
                                    />
                                    <span
                                      className={`text-xs ${theme.muted}`}
                                    >
                                      Min {campaign.eligibility.min_followers.toLocaleString()}{" "}
                                      followers
                                    </span>
                                  </div>
                                )}

                                {campaign.eligibility.allowed_cities &&
                                  campaign.eligibility.allowed_cities.length >
                                    0 && (
                                    <div className="flex items-center gap-2">
                                      <MapPin
                                        className={`h-4 w-4 ${theme.accent}`}
                                      />
                                      <span
                                        className={`text-xs ${theme.muted}`}
                                      >
                                        {campaign.eligibility.allowed_cities.join(
                                          ", ",
                                        )}
                                      </span>
                                    </div>
                                  )}
                              </>
                            )}
                          </div>

                          <div className={"space-y-1 text-sm " + theme.muted}>
                            {!isApplied && unavailable && !profileQuery.isLoading && <p>{unavailable}</p>}
                            {profileQuery.isError && <button className="underline" onClick={() => void profileQuery.refetch()}>Retry profile check</button>}
                          </div>
                          <div className="studio-find-actions">
                            <Button variant="secondary" className="studio-ghost studio-small-button" onClick={() => setDetailsCampaign(campaign)}>Details</Button>
                            {isApplied ? (
                              <Button asChild className="studio-button">
                                <Link to={`/dashboard/campaigns/my/${campaign.id}`}>View application</Link>
                              </Button>
                            ) : (
                              <Button className="studio-button"
                                disabled={profile?.is_blocked || profileQuery.isLoading || profileQuery.isError || (!!profile?.profile_completed && !!unavailable) || unavailable === "Applications are closed"}
                                onClick={() => handleOpenApplyModal(campaign)}>
                                {profile?.profile_completed ? "Apply for campaign" : "Complete profile"}
                              </Button>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      <StudioDialog
        open={Boolean(detailsCampaign) || applyModalOpen}
        onOpenChange={open => { if (!open) { setDetailsCampaign(null); setApplyModalOpen(false); } }}
        title={detailsCampaign?.name ?? (selectedCampaign ? "Apply to " + selectedCampaign.name : "Apply for campaign")}
        description={detailsCampaign ? detailsCampaign.description || undefined : selectedCampaign ? [
          selectedCampaign.brand_profiles?.company_name,
          selectedCampaign.type === "barter" ? "Barter" : "Base payout ₹" + selectedCampaign.base_payout.toLocaleString("en-IN"),
        ].filter(Boolean).join(" · ") : undefined}
      >
        {detailsCampaign ? <>
          <dl className="studio-dialog-facts">
            {[
              ["Brand", detailsCampaign.brand_profiles?.company_name],
              ["Base payout", detailsCampaign.type === "barter" ? "Barter" : "₹" + detailsCampaign.base_payout.toLocaleString("en-IN")],
              ["Deliverables", detailsCampaign.deliverables],
              ["Timeline", detailsCampaign.timeline],
              ["Apply by", deadlineLabel(detailsCampaign.application_deadline)],
            ].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
          {appliedCampaignIds.includes(detailsCampaign.id) ? (
            <Button className="studio-button studio-dialog-submit" asChild><Link to={"/dashboard/campaigns/my/" + detailsCampaign.id}>View application</Link></Button>
          ) : <>
            {eligibilityReason(detailsCampaign) && <p className="studio-muted">{eligibilityReason(detailsCampaign)}</p>}
            <Button className="studio-button studio-dialog-submit"
              disabled={profile?.is_blocked || profileQuery.isLoading || profileQuery.isError || eligibilityReason(detailsCampaign) === "Applications are closed" || (!!profile?.profile_completed && !!eligibilityReason(detailsCampaign))}
              onClick={() => { handleOpenApplyModal(detailsCampaign); setDetailsCampaign(null); }}>
              {profile?.profile_completed ? "Apply for campaign" : "Complete profile"}
            </Button>
          </>}
        </> : selectedCampaign && <form onSubmit={event => { event.preventDefault(); applyToCampaign(); }}>
          <fieldset>
            <legend className="sr-only">Payout preference</legend>
            <label className="studio-dialog-choice">
              <span><b>{selectedCampaign.type === "barter" ? "Accept the collaboration" : "Accept the base payout"}</b><span className="studio-muted block">Fast track to shortlisting</span></span>
              <input type="radio" name="studio-payout-preference" checked={!negotiationRequested} onChange={() => setNegotiationRequested(false)} />
            </label>
            {selectedCampaign.type !== "barter" && <label className="studio-dialog-choice">
              <span><b>I want to negotiate a higher pay</b><span className="studio-muted block">You can send a counter offer if shortlisted</span></span>
              <input type="radio" name="studio-payout-preference" checked={negotiationRequested} onChange={() => setNegotiationRequested(true)} />
            </label>}
          </fieldset>
          <Button className="studio-button studio-dialog-submit" type="submit" disabled={applyMutation.isPending}>
            {applyMutation.isPending ? "Applying…" : "Submit application"}
          </Button>
        </form>}
      </StudioDialog>
    </div>
  );
};

export default memo(AllCampaigns);
