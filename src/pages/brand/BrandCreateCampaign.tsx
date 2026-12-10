import { useQuery, useQueryClient } from "@tanstack/react-query";
/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PlusCircle, AlertCircle } from "lucide-react";
import BrandNavbar from "@/components/BrandNavbar";
import WorkspacePageHeader from "@/components/brand/WorkspacePageHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { CampaignPublishingPlans, useCampaignPublishingAccess } from "@/components/brand/CampaignPublishingPlans";

const BrandCreateCampaign = () => {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeBrandId, brands, isLoading: workspaceLoading } = useWorkspace();
  const [isLoading, setIsLoading] = useState(false);
  const isVerified = brands.find(brand => brand.id === activeBrandId)?.is_verified === true;
  const [campaignType, setCampaignType] = useState<"paid" | "barter">("paid");
  const [applicationDeadline, setApplicationDeadline] = useState("");
  const [saveError, setSaveError] = useState("");

  // Form state
  const [campaignName, setCampaignName] = useState("");
  const [description, setDescription] = useState("");
  const [deliverables, setDeliverables] = useState("");
  const [timeline, setTimeline] = useState("");
  const [basePayout, setBasePayout] = useState("");
  const [selectedNiches, setSelectedNiches] = useState<string[]>([]);

  const [contractAuthorized, setContractAuthorized] = useState(false);

  // Eligibility criteria
  const [minFollowers, setMinFollowers] = useState("");
  const [maxFollowers, setMaxFollowers] = useState("");
  const [requiredCities, setRequiredCities] = useState("");

  // Management Style
  const [managedByDotfluence, setManagedByDotfluence] = useState(false);
  const publishing = useCampaignPublishingAccess(activeBrandId, user?.id, isVerified && !managedByDotfluence);
  const [payoutDelayDays, setPayoutDelayDays] = useState("7");
  const nichesQuery = useQuery({
    queryKey: ["campaign-niches"],
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("niches").select("name").order("name");
      if (error) throw error;
      return (data ?? []).map(niche => niche.name);
    },
  });
  const priorCampaignCount = useQuery({
    queryKey: ["workspace-self-managed-count", user?.id, activeBrandId],
    enabled: !!user && !!activeBrandId && !workspaceLoading,
    staleTime: 30_000,
    queryFn: async () => {
      const { count, error } = await supabase.from("campaigns").select("id", { count: "exact", head: true })
        .eq("brand_id", activeBrandId!).eq("managed_by_dotfluence", false);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const availableNiches = nichesQuery.data ?? [];
  const completedCampaignsCount = priorCampaignCount.data ?? 0;
  const previewPayout = campaignType === "paid" ? Number(basePayout) || 0 : 0;
  const feeRate = managedByDotfluence ? 0.17 : completedCampaignsCount === 0 ? 0 : 0.07;

  const handleNicheToggle = (niche: string) => {
    setSelectedNiches((prev) =>
      prev.includes(niche)
        ? prev.filter((n) => n !== niche)
        : [...prev, niche]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setSaveError("");
    if (!user || !activeBrandId || !isVerified) {
      setSaveError("Select a verified brand workspace before publishing.");
      return;
    }
    if (!managedByDotfluence && !publishing.canPublish) {
      setSaveError("Choose a publishing plan or refresh your access status before publishing.");
      return;
    }
    if (!campaignName.trim() || !deliverables.trim() || !timeline.trim() || !contractAuthorized) {
      setSaveError("Enter the campaign name, deliverables, and timeline, then confirm the agreement terms.");
      return;
    }
    const payout = campaignType === "paid" ? Number(basePayout) : 0;
    const minimum = minFollowers ? Number(minFollowers) : null;
    const maximum = maxFollowers ? Number(maxFollowers) : null;
    const deadline = applicationDeadline ? new Date(applicationDeadline) : null;
    if (campaignType === "paid" && (!Number.isSafeInteger(payout) || payout < 1 || payout > 2_147_483_647)) {
      setSaveError("Enter a positive payout in whole rupees.");
      return;
    }
    if ([minimum, maximum].some(value => value != null && (!Number.isSafeInteger(value) || value < 0))
      || (minimum != null && maximum != null && maximum < minimum)) {
      setSaveError("Enter a valid follower range.");
      return;
    }
    if (deadline && (!Number.isFinite(deadline.getTime()) || deadline.getTime() <= Date.now())) {
      setSaveError("Choose an application deadline in the future.");
      return;
    }
    setIsLoading(true);
    try {
      const eligibility: any = {};
      if (minimum != null) eligibility.min_followers = minimum;
      if (maximum != null) eligibility.max_followers = maximum;
      if (requiredCities) {
        eligibility.allowed_cities = requiredCities
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);
      }
      if (selectedNiches.length > 0) {
        eligibility.allowed_niches = selectedNiches;
      }

      const platformFeePercent = Math.round(feeRate * 100);

      const executionModel = managedByDotfluence ? 'brand_managed' : 'brand_self';

      const { data, error } = await supabase
        .from("campaigns")
        .insert({
          name: campaignName.trim(),
          description: description.trim(),
          niches: selectedNiches.length > 0 ? selectedNiches : null,
          deliverables: deliverables.trim(),
          timeline: timeline.trim(),
          base_payout: payout,
          type: campaignType,
          application_deadline: deadline?.toISOString() ?? null,
          brand_user_id: user.id,
          brand_id: activeBrandId, // Associated with the active workspace
          managed_by_dotfluence: managedByDotfluence,
          platform_fee_percent: platformFeePercent,
          execution_model: executionModel,
          payout_delay_days: campaignType === "paid" ? Number(payoutDelayDays) : 0,
          eligibility: Object.keys(eligibility).length > 0 ? eligibility : null,
          status: "active",
        } as any)
        .select("id")
        .single() as { data: { id: string } | null; error: any };

      if (error) throw error;

      if (!data) {
        throw new Error("Failed to create campaign");
      }

      void queryClient.invalidateQueries({ queryKey: ["workspace-campaigns", user.id, activeBrandId] });
      void queryClient.invalidateQueries({ queryKey: ["brand-dashboard", user.id, activeBrandId] });
      void queryClient.invalidateQueries({ queryKey: ["workspace-self-managed-count", user.id, activeBrandId] });
      void queryClient.invalidateQueries({ queryKey: ["campaign-publishing-access"] });
      void queryClient.invalidateQueries({ queryKey: ["agency-summary", user.id] });
      toast.success("Campaign created successfully! 🎉");
      navigate(`/company/campaigns/${data.id}`);
    } catch (error: any) {
      console.error("Campaign creation error:", error);
      if (!managedByDotfluence) void publishing.query.refetch();
      setSaveError(error?.message || "Couldn’t publish this campaign. Your details are still here.");
    } finally {
      setIsLoading(false);
    }
  };

  if (!isVerified) {
    return (
      <div className="min-h-screen bg-background">
        <BrandNavbar />
        <main className="container mx-auto px-4 py-8">
          <div className="max-w-2xl mx-auto">
            <Alert className="border-yellow-500/30 bg-yellow-500/5">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                Your brand account is not yet verified. You cannot create
                campaigns until your account is approved by our admin team.
                Please check back in 24-48 hours.
              </AlertDescription>
            </Alert>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />

      <main className="workspace-page">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-4xl mx-auto"
        >
          <WorkspacePageHeader className="mb-6" title="Create campaign"
            description="Add your brief, deliverables, and creator budget." />

          {/* Info Alert */}
          {/* <Alert className="mb-6 bg-blue-500/5 border-blue-500/30">
            <AlertCircle className="h-4 w-4 text-blue-500" />
            <AlertDescription className="text-blue-600 dark:text-blue-400">
              Your campaigns are <strong>fixed-price</strong>. Influencers
              cannot negotiate the payout amount.
            </AlertDescription>
          </Alert> */}

          {/* Form */}
          <Card className="glass">
            <CardHeader>
              <CardTitle>Campaign Details</CardTitle>
              <CardDescription>
                Provide information about your campaign
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="campaignType">Campaign type</Label>
                    <Select value={campaignType} onValueChange={(value: "paid" | "barter") => setCampaignType(value)}>
                      <SelectTrigger id="campaignType"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="paid">Paid</SelectItem><SelectItem value="barter">Barter</SelectItem></SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="applicationDeadline">Application deadline</Label>
                    <Input id="applicationDeadline" type="datetime-local" value={applicationDeadline}
                      onChange={event => setApplicationDeadline(event.target.value)} />
                  </div>
                </div>
                {/* Basic Info */}
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="campaignName">Campaign Name *</Label>
                    <Input
                      id="campaignName"
                      placeholder="Summer Fashion Collection 2024"
                      value={campaignName}
                      onChange={(e) => setCampaignName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      placeholder="Describe your campaign, brand, and what you're looking for..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={4}
                    />
                  </div>
                </div>

                {/* Niches */}
                <div className="space-y-2">
                  <Label>Target Niches</Label>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 p-4 bg-muted/30 rounded-lg max-h-60 overflow-y-auto">
                    {availableNiches.map((niche) => (
                      <div key={niche} className="flex items-center space-x-2">
                        <Checkbox
                          id={niche}
                          checked={selectedNiches.includes(niche)}
                          onCheckedChange={() => handleNicheToggle(niche)}
                        />
                        <Label
                          htmlFor={niche}
                          className="text-sm cursor-pointer"
                        >
                          {niche}
                        </Label>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Campaign Requirements */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="deliverables">Deliverables *</Label>
                    <Textarea
                      id="deliverables"
                      placeholder="e.g., 1 Instagram Reel + 2 Stories"
                      value={deliverables}
                      onChange={(e) => setDeliverables(e.target.value)}
                      required
                      rows={3}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="timeline">Timeline *</Label>
                    <Textarea
                      id="timeline"
                      placeholder="e.g., Content due by March 15, 2024"
                      value={timeline}
                      onChange={(e) => setTimeline(e.target.value)}
                      required
                      rows={3}
                    />
                  </div>
                </div>

                {campaignType === "paid" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-4">
                  <div className="space-y-2">
                    <Label htmlFor="basePayout">Fixed Payout (₹) *</Label>
                    <Input
                      id="basePayout"
                      type="number"
                      placeholder="10000"
                      value={basePayout}
                      onChange={(e) => setBasePayout(e.target.value)}
                      required
                      min="1"
                      step="1"
                    />
                    <p className="text-[10px] text-muted-foreground italic">Agreed gross compensation before any applicable deductions.</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="payoutDelay">Payout Timeline *</Label>
                    <Select value={payoutDelayDays} onValueChange={setPayoutDelayDays}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select timeline" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">Immediate upon approval</SelectItem>
                        <SelectItem value="7">7 Days after approval</SelectItem>
                        <SelectItem value="15">15 Days after approval</SelectItem>
                        <SelectItem value="30">30 Days (Net-30)</SelectItem>
                        <SelectItem value="60">60 Days (Net-60)</SelectItem>
                        <SelectItem value="90">90 Days (Net-90)</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground italic">Standard industry terms apply.</p>
                  </div>
                </div>

                ) : (
                  <p className="rounded-lg border p-3 text-sm text-muted-foreground">
                    Describe the product or service creators will receive in the campaign brief.
                  </p>
                )}

                {/* Management Style */}
                <div className="space-y-4 border-t pt-4">
                  <h3 className="font-semibold flex items-center gap-2">
                    Campaign Management Style <span className="text-red-500">*</span>
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div
                      onClick={() => setManagedByDotfluence(false)}
                      className={`cursor-pointer p-4 rounded-xl border-2 transition-all ${!managedByDotfluence ? 'border-primary bg-primary/10' : 'border-white/10 hover:border-white/20'}`}
                    >
                      <h4 className="font-medium mb-1 flex justify-between">
                        Self-Managed
                        {!managedByDotfluence && <span className="w-4 h-4 rounded-full bg-primary flex items-center justify-center text-[10px] text-primary-foreground">✓</span>}
                      </h4>
                      <p className="text-xs text-muted-foreground mb-2">You handle all communications, negotiations, and draft approvals.</p>
                      <span className="text-xs font-semibold text-green-400">Platform Fee applies</span>
                    </div>

                    <div
                      onClick={() => setManagedByDotfluence(true)}
                      className={`cursor-pointer p-4 rounded-xl border-2 transition-all ${managedByDotfluence ? 'border-blue-500 bg-blue-500/10' : 'border-white/10 hover:border-white/20'}`}
                    >
                      <h4 className="font-medium mb-1 flex justify-between">
                        DotFluence Managed Service
                        {managedByDotfluence && <span className="w-4 h-4 rounded-full bg-blue-500 flex items-center justify-center text-[10px] text-white">✓</span>}
                      </h4>
                      <p className="text-xs text-muted-foreground mb-2">Our team executes and handles everything end-to-end for you.</p>
                      <span className="text-xs font-semibold text-blue-400">17% Agency Fee applies</span>
                    </div>
                  </div>
                </div>

                {!managedByDotfluence && activeBrandId && (
                  publishing.query.isPending ? <p role="status" className="text-sm text-muted-foreground">Checking publishing access…</p>
                    : publishing.query.isError ? (
                      <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
                        Couldn’t check publishing access.
                        <Button type="button" size="sm" variant="outline" onClick={() => void publishing.query.refetch()}>Retry</Button>
                      </div>
                    ) : role === "agency" ? (
                      !publishing.canPublish && <div className="space-y-3 rounded-xl border bg-card p-4">
                        <p className="font-medium">Your agency’s free campaign has been used</p>
                        <p className="text-sm text-muted-foreground">Buy a campaign pass or monthly access for your agency. Your brief stays open in this tab.</p>
                        <div className="flex flex-wrap gap-2">
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/agency/pricing?workspace=${activeBrandId}`} target="_blank" rel="noopener">Choose a publishing plan (new tab)</Link>
                          </Button>
                          <Button type="button" variant="outline" size="sm" disabled={publishing.query.isFetching}
                            onClick={async () => {
                              const result = await publishing.query.refetch();
                              if (result.isError) toast.error("Could not check your publishing access.");
                              else if (result.data?.free_available || (result.data?.credits ?? 0) > 0 || (result.data?.paid_until && Date.parse(result.data.paid_until) > Date.now())) toast.success("Publishing access is ready.");
                              else toast.info("No publishing pass is available yet. Check payment status on Plans & pricing.");
                            }}>{publishing.query.isFetching ? "Checking access…" : "Refresh access"}</Button>
                        </div>
                      </div>
                    ) : publishing.query.data && (
                      <>
                        <CampaignPublishingPlans workspace={activeBrandId} access={publishing.query.data}
                          monthlyActive={publishing.monthlyActive} canPublish={publishing.canPublish} />
                        {publishing.query.data.pending_plan && (
                          <Button type="button" size="sm" variant="outline" disabled={publishing.query.isFetching}
                            onClick={() => void publishing.query.refetch()}>Refresh publishing access</Button>
                        )}
                      </>
                    )
                )}

                {/* Fee Summary */}
                <div className="p-4 bg-muted/20 border border-white/10 rounded-xl space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Est. Cost Per Influencer</h3>
                  <div className="flex justify-between text-sm">
                    <span>Influencer Payout:</span>
                    <span>₹{previewPayout.toLocaleString("en-IN")}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>
                      {managedByDotfluence ? "Agency Fee (17%):" : "Platform Fee (7%):"}
                      {!managedByDotfluence && completedCampaignsCount < 1 && (
                        <span className="ml-2 text-xs bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded">First-campaign fee waiver</span>
                      )}
                    </span>
                    <span className={!managedByDotfluence && completedCampaignsCount < 1 ? "line-through opacity-50" : ""}>
                      ₹{managedByDotfluence
                         ? (previewPayout * 0.17).toFixed(2)
                         : (previewPayout * 0.07).toFixed(2)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-white/10 flex justify-between font-bold">
                    <span>Total per creator:</span>
                    <span className="text-primary text-lg">
                      ₹{managedByDotfluence
                         ? (previewPayout * 1.17).toFixed(2)
                         : (!managedByDotfluence && completedCampaignsCount < 1)
                           ? previewPayout.toFixed(2)
                           : (previewPayout * 1.07).toFixed(2)}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">Publishing access is separate from this creator funding estimate.</p>
                </div>

                {/* Eligibility Criteria */}
                <div className="space-y-4 border-t pt-4">
                  <h3 className="font-semibold">
                    Eligibility Criteria (Optional)
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="minFollowers">Minimum Followers</Label>
                      <Input
                        id="minFollowers"
                        type="number"
                        placeholder="10000"
                        value={minFollowers}
                        onChange={(e) => setMinFollowers(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="maxFollowers">Maximum Followers</Label>
                      <Input
                        id="maxFollowers"
                        type="number"
                        placeholder="100000"
                        value={maxFollowers}
                        onChange={(e) => setMaxFollowers(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="requiredCities">
                      Required Cities (comma-separated)
                    </Label>
                    <Input
                      id="requiredCities"
                      placeholder="Mumbai, Delhi, Bangalore"
                      value={requiredCities}
                      onChange={(e) => setRequiredCities(e.target.value)}
                    />
                  </div>
                </div>

                {/* Contract Authorization */}
                <div className="space-y-4 border-t pt-6 bg-primary/5 p-6 rounded-2xl border border-primary/10 mb-6">
                  <div className="flex items-start space-x-3">
                    <Checkbox
                      id="contractAuth"
                      checked={contractAuthorized}
                      onCheckedChange={(checked) => setContractAuthorized(checked as boolean)}
                      className="mt-1 border-primary/50 text-primary"
                    />
                    <div className="space-y-1.5">
                      <Label htmlFor="contractAuth" className="text-sm font-extrabold leading-none tracking-tight text-foreground uppercase">
                        Confirm campaign agreement terms
                      </Label>
                      <p className="text-xs text-muted-foreground leading-relaxed font-medium">
                        The brief, deliverables, timeline, and compensation will be used to prepare the creator agreement.
                      </p>
                    </div>
                  </div>
                </div>

                {saveError && <p role="alert" className="rounded-lg border border-destructive/30 p-3 text-sm text-destructive">{saveError}</p>}
                {priorCampaignCount.isError && <Button type="button" variant="outline" onClick={() => void priorCampaignCount.refetch()}>Retry workspace pricing check</Button>}
                {/* Submit */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => navigate("/company/campaigns")}
                    className="flex-1 h-12 rounded-xl font-bold"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isLoading || !contractAuthorized || priorCampaignCount.isLoading || priorCampaignCount.isError
                      || (!managedByDotfluence && (!publishing.canPublish || publishing.query.isError))}
                    className="flex-1 h-12 bg-primary hover:bg-primary/90 rounded-xl font-extrabold shadow-lg shadow-primary/20 transition-all hover:scale-[1.02] active:scale-[0.98]"
                  >
                    {isLoading ? (
                      <span className="flex items-center gap-2">
                        <span className="animate-spin text-lg">⚙️</span> Publishing…
                      </span>
                    ) : (
                      <span className="flex items-center gap-2 uppercase tracking-widest text-[11px]">
                        <PlusCircle className="h-4 w-4" />
                        Publish campaign
                      </span>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </main>
    </div>
  );
};

export default BrandCreateCampaign;
