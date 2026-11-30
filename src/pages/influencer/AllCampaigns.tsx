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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import InfluencerNavbar from "@/components/influencer/InfluencerNavbar";
import MobileBottomNav from "@/components/influencer/MobileBottomNav";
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
import ThemedStudioBackground from "@/components/influencer/ThemedStudioBackground";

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
  const [searchOpen, setSearchOpen] = useState(false); // mobile search expand
  const [zapTooltip, setZapTooltip] = useState(false);  // first-time zap hint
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
  useEffect(() => {
    if (!returnCampaignId || loading || profileQuery.isError || campaignsQuery.isError) return;
    const campaign = matchingCampaigns.find(item => item.id === returnCampaignId);
    if (campaign) setDetailsCampaign(campaign);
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
      className="min-h-screen relative overflow-hidden pb-20 md:pb-0 transition-colors duration-500"
      style={{ background: theme.background }}
    >
      {/* Animated Theme Background */}
      <ThemedStudioBackground themeKey={themeKey} />

      {/* Navbar */}
      <InfluencerNavbar currentTheme={themeKey} />

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav />

      {/* CONTENT */}
      <main className="relative z-10 px-4 md:px-8 py-6 md:py-12 max-w-7xl mx-auto">
        {/* HEADER */}
        <div className="mb-4 md:mb-8">
          {/* Title row */}
          <div className="flex items-center justify-between gap-3 mb-3 md:mb-4">
            <div>
              <h2 className={`text-xl md:text-3xl font-bold ${theme.text}`}>
                Browse Campaigns
              </h2>
              <p className={`hidden md:block mt-0.5 ${theme.muted}`}>
                Find campaigns that match your profile
              </p>
            </div>
            {/* Desktop count chip only */}
            <div className={`hidden md:block ${theme.card} ${theme.radius} px-4 py-2 shrink-0`}>
              <p className={`text-sm ${theme.muted}`}>
                <span className={`font-semibold ${theme.text}`}>{displayedCampaigns.length}</span>{" "}
                {displayedCampaigns.length === 1 ? "campaign" : "campaigns"} available
              </p>
            </div>
          </div>

          {/* ─── MOBILE UNIFIED TOOLBAR ───────────────────── */}
          <div className="md:hidden mb-3">
            {searchOpen ? (
              <div className="flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-200">
                <input
                  autoFocus
                  type="text"
                  placeholder="Search campaigns..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className={`flex-1 px-4 py-2.5 rounded-2xl text-sm ${theme.card} ${theme.text} placeholder:opacity-40 focus:outline-none focus:ring-2 focus:ring-primary/30 border border-white/10 shadow-lg transition-all`}
                />
                <button
                  onClick={() => { setSearchOpen(false); setSearchTerm(""); }}
                  className={`p-2.5 rounded-2xl border shrink-0 transition-all ${
                    themeKey === 'dark' ? 'bg-white/5 border-white/10 text-white/50' : 'bg-slate-100 border-slate-200 text-slate-400'
                  }`}
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div className={`flex items-center gap-2 px-3 py-2 rounded-2xl border ${
                themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-slate-100 border-slate-200'
              }`}>
                {/* Search trigger */}
                <button className="flex-1 flex items-center gap-2" onClick={() => setSearchOpen(true)}>
                  <Search size={14} className={themeKey === 'dark' ? 'text-white/30 shrink-0' : 'text-slate-400 shrink-0'} />
                  {searchTerm ? (
                    <span className="text-xs text-primary font-semibold truncate">{searchTerm}</span>
                  ) : (
                    <span className={`text-xs ${ themeKey === 'dark' ? 'text-white/30' : 'text-slate-400'}`}>Search campaigns...</span>
                  )}
                </button>
                {/* Clear active search */}
                {searchTerm && (
                  <button onClick={() => setSearchTerm("")} className="shrink-0 text-primary">
                    <X size={12} />
                  </button>
                )}
                {/* Divider */}
                <div className={`h-4 w-px shrink-0 ${ themeKey === 'dark' ? 'bg-white/10' : 'bg-slate-300'}`} />
                {/* Mobile count */}
                <span className={`text-[10px] font-black shrink-0 ${ themeKey === 'dark' ? 'text-white/30' : 'text-slate-400'}`}>
                  {displayedCampaigns.length}
                </span>
                {/* Divider */}
                <div className={`h-4 w-px shrink-0 ${ themeKey === 'dark' ? 'bg-white/10' : 'bg-slate-300'}`} />
                {/* ⚡ Fast toggle with downward tooltip */}
                <div className="relative shrink-0">
                  <button
                    onClick={() => {
                      setFastApprovalOnly(v => !v);
                      setZapTooltip(true);
                      setTimeout(() => setZapTooltip(false), 2800);
                    }}
                    className={`flex items-center gap-1 px-2 py-1 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all ${
                      fastApprovalOnly
                        ? 'bg-amber-500 text-white shadow-[0_0_12px_rgba(245,158,11,0.5)]'
                        : themeKey === 'dark' ? 'text-white/40' : 'text-slate-400'
                    }`}
                  >
                    <Zap size={12} className={fastApprovalOnly ? 'fill-white text-white' : 'text-amber-400'} />
                    <span>{fastApprovalOnly ? 'Fast' : 'Any'}</span>
                  </button>
                  {/* Tooltip — renders DOWNWARD, never clips navbar */}
                  {zapTooltip && (
                    <div className="absolute top-full right-0 mt-3 z-[200] pointer-events-none">
                      {/* Arrow pointing up */}
                      <div className="absolute bottom-full right-3 border-[5px] border-transparent border-b-gray-900" />
                      <div className="px-3 py-2 rounded-xl bg-gray-900 text-white text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shadow-xl border border-white/10 animate-in fade-in zoom-in-95 duration-150">
                        ⚡ Brands that approve within 24h
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="hidden md:flex items-center gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search campaigns by name, brand, or niche..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className={`w-full px-5 py-3 rounded-2xl ${theme.card} ${theme.text} placeholder:opacity-40 focus:outline-none focus:ring-2 focus:ring-primary/30 transition-all border border-white/5 shadow-xl`}
              />
            </div>
            <button
              onClick={() => setFastApprovalOnly(v => !v)}
              title="Show only brands that approve within 24 hours"
              className={`flex items-center gap-2 px-5 py-3 rounded-2xl font-black text-xs uppercase tracking-widest border transition-all shrink-0 ${
                fastApprovalOnly
                  ? 'bg-amber-500 border-amber-400 text-white shadow-[0_0_20px_rgba(245,158,11,0.4)]'
                  : themeKey === 'dark'
                  ? 'bg-white/5 border-white/10 text-white/50 hover:text-white hover:bg-white/10'
                  : 'bg-slate-100 border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-200'
              }`}
            >
              <Zap size={15} className={fastApprovalOnly ? 'text-white fill-white' : 'text-amber-400'} />
              Fast Approval
            </button>
          </div>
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 md:gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <CampaignCardSkeleton key={i} theme={theme} />
            ))}
          </div>
        ) : (
          <>
            {/* CAMPAIGNS GRID */}
            {!creatorNiches.size ? (
              <div className={"space-y-4 rounded-xl p-8 text-center " + theme.card}>
                <h3 className={"text-lg font-semibold " + theme.text}>Add your niches to see campaigns</h3>
                <p className={theme.muted}>Choose the topics you create content about.</p>
                <Button asChild><Link to="/profile-setup">Add niches</Link></Button>
              </div>
            ) : displayedCampaigns.length === 0 ? (
              <div className={`${theme.card} ${theme.radius} p-12 text-center`}>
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
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 md:gap-6">
                {displayedCampaigns.map((campaign, index) => {
                  const isApplied = appliedCampaignIds.includes(campaign.id);
                  const unavailable = eligibilityReason(campaign);
                  const deadline = deadlineLabel(campaign.application_deadline);
                  //@ts-ignore
                  const isFastApproval = fastBrandIds?.has(campaign.brand_id) ?? false;
                  const matchScore = computeMatchScore(campaign);
                  const matchColor =
                    matchScore === null ? '' :
                    matchScore >= 80 ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' :
                    matchScore >= 50 ? 'text-amber-400 bg-amber-500/10 border-amber-500/20' :
                                       'text-rose-400 bg-rose-500/10 border-rose-500/20';

                  return (
                    <motion.div
                      key={campaign.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: index * 0.05 }}
                      whileHover={{ y: -4 }}
                    >
                      <Card
                        className={`${theme.card} ${theme.radius} overflow-hidden transition-all duration-500 hover:shadow-2xl hover:shadow-blue-500/10 h-full flex flex-col border group ${
                          isFastApproval
                            ? 'border-amber-500/20 hover:border-amber-500/40'
                            : 'border-white/5'
                        }`}
                      >
                        <CardHeader className="pb-3">
                          {/* Badge Row */}
                          <div className="flex items-center gap-2 mb-2 flex-wrap">
                            {isFastApproval && (
                              <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-black uppercase tracking-widest">
                                <Zap size={10} className="fill-amber-400" /> Fast Approval
                              </span>
                            )}
                            {matchScore !== null ? (
                              <span className={`flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-widest ${matchColor}`}>
                                <TrendingUp size={10} /> {matchScore}% Match
                              </span>
                            ) : (
                              <span className="flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-white/30 text-[10px] font-black uppercase tracking-widest">
                                <AlertCircle size={10} /> Set Niches
                              </span>
                            )}
                          </div>
                          <CardTitle className={`text-lg ${theme.text}`}>
                            {campaign.name}
                          </CardTitle>
                          {campaign.brand_profiles && (
                            <div className="flex flex-col gap-1 mt-1">
                              <div className="flex items-center gap-1.5">
                                <p className={`text-sm font-bold ${themeKey === 'dark' ? 'text-white' : 'text-gray-900'} group-hover:text-primary transition-colors`}>
                                  {campaign.brand_profiles.company_name}
                                </p>
                                {campaign.brand_profiles.is_verified && (
                                  <div className={`flex items-center gap-0.5 px-2 py-0.5 rounded-full ${themeKey === 'light' ? 'bg-blue-500/10 border-blue-500/20' : 'bg-blue-500/10 border-blue-500/20'}`}>
                                    <CheckCircle2 className={`h-2.5 w-2.5 ${themeKey === 'light' ? 'text-blue-600' : 'text-blue-500'}`} />
                                    <span className={`text-[9px] font-bold ${themeKey === 'light' ? 'text-blue-600' : 'text-blue-500'} uppercase tracking-tighter`}>Verified</span>
                                  </div>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <span className={`text-[10px] px-2 py-1 rounded-lg ${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-slate-100 border-slate-200'} border text-muted-foreground uppercase tracking-widest font-bold`}>
                                  {campaign.brand_profiles.industry}
                                </span>
                                {(campaign.brand_profiles.city || campaign.brand_profiles.state) && (
                                  <div className={`flex items-center gap-1 text-[10px] ${theme.muted} font-medium italic`}>
                                    <MapPin className="h-2.5 w-2.5" />
                                    {campaign.brand_profiles.city}, {campaign.brand_profiles.state}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                          {campaign.description && (
                            <CardDescription
                              className={`${theme.muted} line-clamp-2 text-sm mt-2`}
                            >
                              {campaign.description}
                            </CardDescription>
                          )}
                        </CardHeader>

                        <CardContent className="space-y-5 flex-grow flex flex-col px-6 pb-6">
                          {/* Niches */}
                          <div className="flex flex-wrap gap-2">
                            {campaign.niches?.slice(0, 3).map((niche) => (
                              <span
                                key={niche}
                                className={`px-2.5 py-1 rounded-lg ${themeKey === 'dark' ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' : 'bg-blue-50 border-blue-100/50 text-blue-600'} border text-[10px] font-bold uppercase tracking-wider`}
                              >
                                {niche}
                              </span>
                            ))}
                            {(campaign.niches?.length ?? 0) > 3 && (
                              <span
                                className={`px-2.5 py-1 rounded-lg ${themeKey === 'dark' ? 'bg-blue-500/10 border-blue-500/20 text-blue-400' : 'bg-blue-50 border-blue-100/50 text-blue-600'} border text-[10px] font-bold uppercase tracking-wider`}
                              >
                                +{campaign.niches.length - 3}
                              </span>
                            )}
                          </div>

                          {/* Info Grid */}
                          <div className="space-y-2 flex-grow">
                            <div className="flex items-center gap-2">
                              <Calendar className={`h-4 w-4 ${theme.accent}`} />
                              <span
                                className={`text-xs md:text-sm ${theme.muted}`}
                              >
                                {campaign.timeline}
                              </span>
                            </div>

                            <div className="flex items-center justify-between border-t border-white/5 pt-3 mt-1">
                              <div className="flex items-center gap-2">
                                <DollarSign
                                  className={`h-4 w-4 ${theme.accent}`}
                                />
                                <div className="flex flex-col">
                                  <span
                                    className={`text-xs md:text-sm ${theme.text} font-medium leading-none`}
                                  >
                                    ₹{campaign.base_payout} base payout
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <Target className={`h-4 w-4 ${theme.accent}`} />
                              <span
                                className={`text-xs md:text-sm ${theme.muted}`}
                              >
                                {campaign.deliverables}
                              </span>
                            </div>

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
                            <p>{campaign.type === "barter" ? "Barter collaboration" : "Paid campaign"}</p>
                            {deadline && <p>Apply by {deadline}</p>}
                            {!isApplied && unavailable && !profileQuery.isLoading && <p>{unavailable}</p>}
                            {profileQuery.isError && <button className="underline" onClick={() => void profileQuery.refetch()}>Retry profile check</button>}
                          </div>
                          {/* Apply & Details Button */}
                          <div className="flex flex-wrap gap-2 w-full mt-auto pt-2">
                            {isApplied ? (
                              <Button
                                disabled
                                className={`flex-1 rounded-xl border border-white/10 font-bold transition-all ${themeKey === 'dark' ? 'bg-white/5 text-white/50' : 'bg-black/5 text-gray-400'}`}
                                variant="outline"
                              >
                                <CheckCircle2 className="h-4 w-4 mr-2" />
                                Applied
                              </Button>
                            ) : (
                              <Button
                                disabled={profile?.is_blocked || profileQuery.isLoading || profileQuery.isError || (!!profile?.profile_completed && !!unavailable) || unavailable === "Applications are closed"}
                                onClick={() => handleOpenApplyModal(campaign)}
                                className={`flex-1 rounded-xl font-black transition-all shadow-lg hover:shadow-primary/20 ${themeKey === 'dark' ? 'bg-primary hover:bg-primary/90 text-white' : 'bg-primary hover:bg-primary/90 text-white'}`}
                              >
                                <Sparkles className="h-4 w-4 mr-2" />
                                {profile?.profile_completed ? "Apply" : "Complete profile"}
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              onClick={() => setDetailsCampaign(campaign)}
                              className={`px-4 rounded-xl font-bold border transition-all flex items-center ${
                                themeKey === 'dark' 
                                  ? 'bg-white/5 border-white/10 hover:bg-white/10 text-white' 
                                  : 'bg-transparent border-slate-200 text-slate-900 hover:bg-slate-100'
                              }`}
                              title="Campaign Details"
                            >
                              Details
                              <ChevronRight className="h-4 w-4 ml-1" />
                            </Button>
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

      <Dialog open={!!detailsCampaign} onOpenChange={(open) => {
        if (!open) setDetailsCampaign(null);
      }}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-xl sm:max-w-lg">
          {detailsCampaign && (
            <>
              <DialogHeader>
                <DialogTitle className="break-words">{detailsCampaign.name}</DialogTitle>
                <DialogDescription>
                  {detailsCampaign.brand_profiles?.company_name || "Campaign brief"}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                {detailsCampaign.description && (
                  <p className="whitespace-pre-wrap break-words">{detailsCampaign.description}</p>
                )}
                <dl className="space-y-3">
                  {detailsCampaign.deliverables && (
                    <div>
                      <dt className="font-semibold">Deliverables</dt>
                      <dd className="whitespace-pre-wrap break-words text-muted-foreground">{detailsCampaign.deliverables}</dd>
                    </div>
                  )}
                  {detailsCampaign.timeline && (
                    <div>
                      <dt className="font-semibold">Timeline</dt>
                      <dd className="whitespace-pre-wrap break-words text-muted-foreground">{detailsCampaign.timeline}</dd>
                    </div>
                  )}
                  {detailsCampaign.base_payout > 0 && (
                    <div>
                      <dt className="font-semibold">Base payout</dt>
                      <dd className="text-muted-foreground">₹{detailsCampaign.base_payout.toLocaleString("en-IN")}</dd>
                    </div>
                  )}
                </dl>
              </div>
              <DialogFooter>
                {appliedCampaignIds.includes(detailsCampaign.id) ? (
                  <Button asChild>
                    <Link to={"/dashboard/campaigns/my/" + detailsCampaign.id}>View application</Link>
                  </Button>
                ) : (
                  <div className="space-y-2">
                    {eligibilityReason(detailsCampaign) && <p className="text-sm text-muted-foreground">{eligibilityReason(detailsCampaign)}</p>}
                    <Button disabled={profile?.is_blocked || profileQuery.isLoading || profileQuery.isError || eligibilityReason(detailsCampaign) === "Applications are closed" || (!!profile?.profile_completed && !!eligibilityReason(detailsCampaign))}
                      onClick={() => {
                        setDetailsCampaign(null);
                        handleOpenApplyModal(detailsCampaign);
                      }}>{profile?.profile_completed ? "Apply" : "Complete profile"}</Button>
                  </div>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* APPLICATION MODAL */}
      <Dialog open={applyModalOpen} onOpenChange={setApplyModalOpen}>
        <DialogContent className={`${theme.card} border flex flex-col md:max-w-md ${theme.text} p-6 overflow-hidden rounded-xl bg-card border-white/10`}>
          <DialogHeader>
            <DialogTitle className={`text-xl font-bold ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>Apply for Campaign</DialogTitle>
            <DialogDescription className={theme.muted}>
              {selectedCampaign?.name}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 my-4">
            <div className={`p-4 rounded-lg ${themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200 shadow-sm'} border space-y-2`}>
              <div className="flex justify-between items-center">
                <p className={`text-sm ${theme.muted}`}>Base Payout</p>
                <div className={`px-2 py-0.5 rounded ${themeKey === 'light' ? 'bg-blue-500/10 text-blue-600 border-blue-500/20' : 'bg-blue-500/10 text-blue-600 border-blue-500/20'} text-[10px] font-bold uppercase tracking-wider border`}>
                  Standard Rate
                </div>
              </div>
              <p className={`text-2xl font-bold ${themeKey === 'dark' ? 'text-white' : 'text-slate-900'}`}>₹{selectedCampaign?.base_payout}</p>
              <p className={`text-[11px] ${theme.muted} opacity-70 leading-relaxed italic`}>
                * This is the fixed compensation for the deliverables mentioned. 
                Payments are processed via our secure ledger after content verification.
              </p>
            </div>

            <div className={`p-4 rounded-lg transition-all duration-300 border ${negotiationRequested ? 'bg-amber-500/10 border-amber-500/30' : (themeKey === 'dark' ? 'bg-white/5 border-white/10' : 'bg-slate-50 border-slate-200')}`}>
              <div className="flex items-start gap-3">
                <input 
                  id="negotiation-checkbox"
                  type="checkbox" 
                  checked={negotiationRequested}
                  onChange={(e) => setNegotiationRequested(e.target.checked)}
                  className={`mt-1 w-4 h-4 rounded ${themeKey === 'dark' ? 'border-white/20 bg-white/5' : 'border-slate-300 bg-white'} text-amber-500 focus:ring-amber-500 transition-all cursor-pointer`}
                />
                <div className="flex-1">
                  <label htmlFor="negotiation-checkbox" className={`text-sm font-semibold cursor-pointer block mb-1 ${theme.text}`}>
                    I want to negotiate a higher pay
                  </label>
                  <p className={`text-[11px] ${theme.muted} leading-tight`}>
                    Check this only if your profile reach, high engagement, or premium content quality justifies a rate above the base payout.
                  </p>
                </div>
              </div>
              
              {negotiationRequested && (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="mt-3 p-2 rounded bg-amber-500/10 text-amber-400 text-[10px] font-medium border border-amber-500/20"
                >
                  💡 Negotiation options will be enabled in your campaign dashboard once the brand shortlists you.
                </motion.div>
              )}
            </div>
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 mt-4">
            <Button 
              variant="outline" 
              className="w-full sm:w-auto" 
              onClick={() => setApplyModalOpen(false)}
            >
              Cancel
            </Button>
            <Button 
              className="w-full sm:w-auto" 
              onClick={applyToCampaign}
              disabled={applyMutation.isPending}
            >
              {applyMutation.isPending ? "Applying..." : "Submit Application"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default memo(AllCampaigns);