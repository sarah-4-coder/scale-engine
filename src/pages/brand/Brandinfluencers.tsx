import { useQuery } from "@tanstack/react-query";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { assignWorkspaceCreators, campaignHandoverLocked, describeWorkspaceAssignment } from "@/lib/workspaceCampaigns";
/* eslint-disable @typescript-eslint/ban-ts-comment */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Users,
  Search,
  Instagram,
  LayoutGrid,
  List,
  MapPin,
  TrendingUp,
  X,
  Plus,
  MessageSquare,
  PhoneCall,
  Trash2
} from "lucide-react";
import BrandNavbar from "@/components/BrandNavbar";
import { CreatorContactDialog } from "@/components/brand/CreatorContactDialog";
import { DiscoverySubscription } from "@/components/brand/DiscoverySubscription";
import { useDiscoverySubscription } from "@/hooks/useDiscoverySubscription";
import { useAuth } from "@/hooks/useAuth";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";

interface InfluencerProfile {
  id: string;
  user_id: string;
  full_name: string;
  instagram_handle: string;
  instagram_profile_url: string;
  followers_count: number | null;
  niches: string[] | null;
  city: string | null;
  state: string | null;
  bio: string | null;
  profile_image_url: string | null;
}

const BrandInfluencers = () => {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [influencers, setInfluencers] = useState<InfluencerProfile[]>([]);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState(() => params.get("search") ?? "");
  const [selectedNiche, setSelectedNiche] = useState<string>("all");
  const [selectedCity, setSelectedCity] = useState<string>("all");
  const [minFollowers, setMinFollowers] = useState<string>("");
  const [availableNiches, setAvailableNiches] = useState<string[]>([]);
  const [availableCities, setAvailableCities] = useState<string[]>([]);
  const { activeBrandId } = useWorkspace();
  const subscription = useDiscoverySubscription(activeBrandId);
  const subscribed = subscription.data?.active === true && !!subscription.data.access_until
    && new Date(subscription.data.access_until).getTime() > Date.now();
  const profileAction = subscribed ? "View profile" : "View business contacts";
  const creatorIds = useMemo(() => influencers.map(creator => creator.id), [influencers]);
  const listContacts = useQuery({
    queryKey: ["discovery-list-contacts", user?.id, activeBrandId, creatorIds],
    enabled: view === "list" && !!activeBrandId && !!user && subscribed && creatorIds.length > 0,
    gcTime: 0,
    refetchInterval: 30_000,
    queryFn: async ({ signal }) => {
      const batches = Array.from({ length: Math.ceil(creatorIds.length / 100) }, (_, index) =>
        supabase.rpc("read_discovery_list_contacts", {
          workspace: activeBrandId!, creators: creatorIds.slice(index * 100, (index + 1) * 100),
        }).abortSignal(signal));
      const groups = await Promise.all(batches);
      const failed = groups.find(group => group.error);
      if (failed?.error) throw failed.error;
      return new Map(groups.flatMap(group => group.data ?? []).map(record => [record.creator_id, record]));
    },
  });
  const [contactCreator, setContactCreator] = useState<InfluencerProfile | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkWhatsAppDialog, setShowBulkWhatsAppDialog] = useState(false);
  const [showBulkAICallDialog, setShowBulkAICallDialog] = useState(false);
  const [showBulkPushDialog, setShowBulkPushDialog] = useState(false);
  const [targetCampaignId, setTargetCampaignId] = useState("");
  const [isBulkProcessing, setIsBulkProcessing] = useState(false);
  const campaignQuery = useQuery({
    queryKey: ["directory-assignment-campaigns", activeBrandId],
    enabled: !!activeBrandId && showBulkPushDialog,
    queryFn: async () => {
      if (!activeBrandId) return [];
      const { data, error } = await supabase.from("campaigns")
        .select("id, name, managed_by_dotfluence, transfer_request_status")
        .eq("brand_id", activeBrandId).eq("status", "active").order("name");
      if (error) throw error;
      return (data ?? []).filter(campaign => !campaignHandoverLocked(campaign));
    },
  });
  const campaigns = campaignQuery.data ?? [];
  const selectedCampaign = campaigns.find(campaign => campaign.id === targetCampaignId);

  const selectedInfluencers = useMemo(() => 
    influencers.filter(inf => selectedIds.includes(inf.id)),
    [influencers, selectedIds]
  );

  useEffect(() => {
    const fetchInfluencers = async () => {
      try {
      setLoading(true);

      // Fetch all influencers from the platform with profile_image_url where is_blocked is false
      const { data, error } = await supabase
        .from("influencer_profiles")
        .select(`
          id,
          user_id,
          full_name,
          instagram_handle,
          instagram_profile_url,
          followers_count,
          niches,
          city,
          state,
          bio,
          profile_image_url
        `)
        .eq("is_blocked", false).eq("is_private", false).not("user_id", "is", null)
        .order("followers_count", { ascending: false });

      if (error) throw error;

      setInfluencers(data || []);

      // Extract unique niches and cities for filters
      const niches = new Set<string>();
      const cities = new Set<string>();

      data?.forEach((inf) => {
        inf.niches?.forEach((niche: string) => niches.add(niche));
        if (inf.city) cities.add(inf.city);
      });

      setAvailableNiches(Array.from(niches).sort());
      setAvailableCities(Array.from(cities).sort());
      } catch (error: any) {
      console.error("Error fetching influencers:", error);
      toast.error("Failed to load influencers");
      } finally {
      setLoading(false);
      }
    };

    fetchInfluencers();
  }, []);

  // Filter influencers based on search and filters
  const filteredInfluencers = useMemo(() => {
    return influencers.filter((inf) => {
      // Search filter
      if (searchTerm) {
        const search = searchTerm.toLowerCase();
        const matchesSearch =
          inf.full_name?.toLowerCase().includes(search) ||
          inf.instagram_handle?.toLowerCase().includes(search) ||
          inf.niches?.some((n) => n.toLowerCase().includes(search));

        if (!matchesSearch) return false;
      }

      // Niche filter
      if (selectedNiche !== "all") {
        if (!inf.niches?.includes(selectedNiche)) return false;
      }

      // City filter
      if (selectedCity !== "all") {
        if (inf.city !== selectedCity) return false;
      }

      // Followers filter
      if (minFollowers) {
        const min = parseInt(minFollowers);
        if (!inf.followers_count || inf.followers_count < min) return false;
      }

      return true;
    });
  }, [influencers, searchTerm, selectedNiche, selectedCity, minFollowers]);

  // Clear selection on filter change
  useEffect(() => {
    if (selectedIds.length > 0) {
      setSelectedIds([]);
      toast.info("Selection cleared because filters changed.");
    }
  }, [searchTerm, selectedNiche, selectedCity, minFollowers]);

  const clearFilters = () => {
    setSearchTerm("");
    setSelectedNiche("all");
    setSelectedCity("all");
    setMinFollowers("");
  };

  const formatFollowers = (count: number | null) => {
    if (!count) return "N/A";
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const handleToggleSelect = (uid: string) => {
    setSelectedIds(prev =>
      prev.includes(uid) ? prev.filter(id => id !== uid) : [...prev, uid]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === filteredInfluencers.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredInfluencers.map(i => i.id));
    }
  };

  const handleBulkWhatsApp = () => {
    setShowBulkWhatsAppDialog(false);
    toast.info("Open a campaign CRM to contact its applicants.");
  };

  const handleBulkPushToCampaign = async () => {
    if (!selectedCampaign || !selectedInfluencers.length || isBulkProcessing) return;
    setIsBulkProcessing(true);
    try {
      const outcome = await assignWorkspaceCreators(selectedCampaign.id, {
        creator_ids: selectedInfluencers.map(creator => creator.id),
      });
      toast.info(describeWorkspaceAssignment(outcome));
      if (!outcome.unmatched) {
        setShowBulkPushDialog(false);
        setSelectedIds([]);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn’t assign creators.");
    } finally {
        setIsBulkProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <BrandNavbar />
        <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <BrandNavbar />

      <main className="container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
        >
          {/* Header */}
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
            <h1 className="text-3xl font-bold flex items-center gap-2">
              <Users className="h-8 w-8 text-primary" />
              Influencer Discovery
            </h1>
            <p className="text-muted-foreground mt-2">
              Browse {influencers.length} creator profiles on Dotfluence
            </p>
            </div>
          </div>

          {activeBrandId && <DiscoverySubscription key={activeBrandId} workspace={activeBrandId} />}
          {/* Filters */}
          <Card className="mb-6 bg-card/50 backdrop-blur-xl">
            <CardContent className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by name or niche..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-9"
                  />
                </div>

                {/* Niche Filter */}
                <Select value={selectedNiche} onValueChange={setSelectedNiche}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Niches" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Niches</SelectItem>
                    {availableNiches.map((niche) => (
                      <SelectItem key={niche} value={niche}>
                        {niche}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* City Filter */}
                <Select value={selectedCity} onValueChange={setSelectedCity}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Cities" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Cities</SelectItem>
                    {availableCities.map((city) => (
                      <SelectItem key={city} value={city}>
                        {city}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Min Followers */}
                <Input
                  type="number"
                  placeholder="Min followers"
                  value={minFollowers}
                  onChange={(e) => setMinFollowers(e.target.value)}
                />
              </div>

              {/* Active Filters */}
              {(searchTerm ||
                selectedNiche !== "all" ||
                selectedCity !== "all" ||
                minFollowers) && (
                <div className="flex items-center gap-2 mt-4">
                  <span className="text-sm text-muted-foreground">
                    Active filters:
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearFilters}
                    className="h-7"
                  >
                    <X className="h-3 w-3 mr-1" />
                    Clear all
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Results Count */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Showing {filteredInfluencers.length} of {influencers.length}{" "}
              influencers
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <div role="group" aria-label="Discovery layout" className="flex gap-1 rounded-lg border bg-card p-1">
                <Button type="button" size="sm" variant={view === "grid" ? "secondary" : "ghost"} aria-pressed={view === "grid"}
                  onClick={() => setView("grid")}><LayoutGrid className="mr-1.5 size-4" />Grid</Button>
                <Button type="button" size="sm" variant={view === "list" ? "secondary" : "ghost"} aria-pressed={view === "list"}
                  onClick={() => setView("list")}><List className="mr-1.5 size-4" />List</Button>
              </div>
              {filteredInfluencers.length > 0 && (
                <div className="flex items-center gap-2">
                    <Checkbox 
                        id="select-all" 
                        checked={selectedIds.length === filteredInfluencers.length && filteredInfluencers.length > 0}
                        onCheckedChange={handleSelectAll}
                        className="border-purple-500/30 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600"
                    />
                    <label htmlFor="select-all" className="text-xs font-bold uppercase tracking-widest cursor-pointer text-slate-400">
                        {selectedIds.length === filteredInfluencers.length ? "De-select All" : "Select all on page"}
                    </label>
                </div>
              )}
            </div>
          </div>

          {/* Influencer Cards */}
          {filteredInfluencers.length === 0 ? (
            <Card className="p-12 text-center">
              <Users className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
              <h3 className="text-xl font-semibold mb-2">No influencers found</h3>
              <p className="text-muted-foreground">
                Try adjusting your filters or search criteria
              </p>
            </Card>
          ) : view === "list" ? (
            <div className="overflow-hidden rounded-2xl border bg-card">
              {subscribed && listContacts.isError && <div role="alert" className="flex flex-wrap items-center gap-2 border-b p-3 text-sm">
                Couldn’t load business contacts. <Button size="sm" variant="outline" onClick={() => void listContacts.refetch()}>Retry</Button>
              </div>}
              <Table>
                <TableHeader><TableRow>
                  <TableHead className="w-10"><span className="sr-only">Select</span></TableHead>
                  <TableHead>Influencer</TableHead><TableHead className="text-right">Followers</TableHead>
                  <TableHead>Location</TableHead><TableHead>Niches & bio</TableHead>
                  {subscribed && <TableHead>Business contacts</TableHead>}
                  <TableHead><span className="sr-only">Profile action</span></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filteredInfluencers.map(influencer => {
                    const contacts = subscribed ? listContacts.data?.get(influencer.id) : undefined;
                    return <TableRow key={influencer.id}>
                      <TableCell className="align-top">
                        <Checkbox aria-label={`Select ${influencer.full_name}`} checked={selectedIds.includes(influencer.id)}
                          onCheckedChange={() => handleToggleSelect(influencer.id)} />
                      </TableCell>
                      <TableCell className="min-w-48 align-top">
                        <div className="flex items-center gap-2">
                          <Avatar className="size-9 shrink-0">
                            {influencer.profile_image_url && <AvatarImage src={influencer.profile_image_url} alt="" className="object-cover" />}
                            <AvatarFallback>{influencer.full_name.slice(0, 2).toUpperCase()}</AvatarFallback>
                          </Avatar>
                          <div><p className="font-semibold">{influencer.full_name}</p><p className="text-xs text-muted-foreground">@{influencer.instagram_handle}</p></div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right align-top tabular-nums">{influencer.followers_count?.toLocaleString("en-IN") ?? "—"}</TableCell>
                      <TableCell className="min-w-28 align-top">{[influencer.city, influencer.state].filter(Boolean).join(", ") || "—"}</TableCell>
                      <TableCell className="min-w-52 align-top">
                        {!!influencer.niches?.length && <div className="flex flex-wrap gap-1">{influencer.niches.map(niche => <Badge key={niche} variant="secondary">{niche}</Badge>)}</div>}
                        {influencer.bio && <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-relaxed text-muted-foreground">{influencer.bio}</p>}
                        {!influencer.niches?.length && !influencer.bio && "—"}
                      </TableCell>
                      {subscribed && <TableCell className="min-w-40 align-top text-sm">
                        {contacts ? <>
                          {contacts.email && <p className="break-all">{contacts.email}</p>}
                          {contacts.phone && <p className="whitespace-nowrap">{contacts.phone}</p>}
                        </> : <span className="text-muted-foreground">{listContacts.isPending ? "Loading…" : listContacts.isError ? "Unavailable" : "Unlisted"}</span>}
                      </TableCell>}
                      <TableCell className="align-top">
                        <Button variant="outline" size="sm" onClick={() => setContactCreator(influencer)}>{profileAction}</Button>
                      </TableCell>
                    </TableRow>;
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredInfluencers.map((influencer, index) => (
                <motion.div
                  key={influencer.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                >
                  <Card className="bg-card/50 backdrop-blur-xl hover:border-primary/50 transition-all h-full relative">
                    <CardContent className="p-6 relative">
                      {/* Checkbox for selection */}
                      <div className="absolute top-4 right-4 z-10">
                        <Checkbox 
                          checked={selectedIds.includes(influencer.id)}
                          onCheckedChange={() => handleToggleSelect(influencer.id)}
                          className="border-purple-500/30 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600"
                        />
                      </div>

                      {/* Profile Header */}
                      <div className="flex items-start gap-4 mb-4">
                        <Avatar className="h-16 w-16 ring-2 ring-primary/20">
                          {influencer.profile_image_url ? (
                            <AvatarImage
                              src={influencer.profile_image_url}
                              alt={influencer.full_name}
                              className="object-cover"
                            />
                          ) : (
                            <AvatarImage
                              src={`https://ui-avatars.com/api/?name=${encodeURIComponent(
                                influencer.full_name
                              )}&background=random`}
                              alt={influencer.full_name}
                            />
                          )}
                          <AvatarFallback>
                            {influencer.full_name
                              .split(" ")
                              .map((n) => n[0])
                              .join("")}
                          </AvatarFallback>
                        </Avatar>

                        <div className="flex-1 min-w-0">
                          <h3 className="font-semibold text-lg truncate">
                            {influencer.full_name}
                          </h3>
                          <a
                            href={influencer.instagram_profile_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-primary hover:underline flex items-center gap-1"
                          >
                            <Instagram className="h-3 w-3" />
                            @{influencer.instagram_handle}
                          </a>
                        </div>
                      </div>

                      {/* Stats */}
                      <div className="flex items-center gap-4 mb-4 p-3 bg-muted/30 rounded-lg relative overflow-hidden">
                        <div className="text-center">
                          <div className="flex items-center gap-1 justify-center">
                            <Users className="h-4 w-4 text-muted-foreground" />
                            <span className="font-bold text-lg">
                              {formatFollowers(influencer.followers_count)}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            Followers
                          </p>
                        </div>

                        {influencer.city && (
                          <div className="text-center flex-1 border-l pl-4">
                            <div className="flex items-center gap-1 justify-center">
                              <MapPin className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm font-medium">
                                {influencer.city}
                              </span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Location
                            </p>
                          </div>
                        )}
                      </div>

                      {/* Bio */}
                      <div className="relative">
                          <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
                            {influencer.bio || "No bio available for this creator profile."}
                          </p>
                      </div>

                      {/* Niches */}
                      {influencer.niches && influencer.niches.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-4">
                          {influencer.niches.slice(0, 3).map((niche) => (
                            <Badge
                              key={niche}
                              variant="secondary"
                              className="text-xs"
                            >
                              {niche}
                            </Badge>
                          ))}
                          {influencer.niches.length > 3 && (
                            <Badge variant="secondary" className="text-xs">
                              +{influencer.niches.length - 3} more
                            </Badge>
                          )}
                        </div>
                      )}

                      <Button variant="outline" className="w-full" onClick={() => setContactCreator(influencer)}>
                        {profileAction}
                      </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
        </motion.div>

        {selectedIds.length > 0 && (
            <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] w-[90%] max-w-2xl animate-in slide-in-from-bottom duration-500">
                <Card className="bg-slate-900 shadow-2xl border-purple-500/30 p-4 rounded-2xl border-2">
                    <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="h-10 w-10 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400 font-bold border border-purple-500/30">
                                {selectedIds.length}
                            </div>
                            <div>
                                <p className="font-bold text-white text-sm">Bulk Actions</p>
                                <p className="text-[10px] text-slate-400 uppercase tracking-widest">{selectedIds.length} creators selected</p>
                            </div>
                        </div>
                        
                        <div className="flex items-center gap-2">
                            <Button size="sm" variant="outline" className="bg-white/5 border-white/10 hover:bg-emerald-500/10 hover:text-emerald-400 h-9" onClick={() => setShowBulkWhatsAppDialog(true)}>
                                <MessageSquare className="h-4 w-4 mr-2" /> WhatsApp All
                            </Button>
                            <Button size="sm" variant="outline" className="bg-white/5 border-white/10 hover:bg-amber-500/10 hover:text-amber-400 h-9" onClick={() => setShowBulkAICallDialog(true)}>
                                <PhoneCall className="h-4 w-4 mr-2" /> AI Call All
                            </Button>
                            <Button size="sm" className="bg-purple-600 hover:bg-purple-500 text-white h-9" onClick={() => setShowBulkPushDialog(true)}>
                                <Plus className="h-4 w-4 mr-2" /> Push to Campaign
                            </Button>
                            <div className="h-6 w-px bg-white/10 mx-2" />
                            <Button variant="ghost" size="icon" className="text-slate-500 hover:text-white" onClick={() => setSelectedIds([])}>
                                <Trash2 className="h-4 w-4" />
                            </Button>
                        </div>
                    </div>
                </Card>
            </div>
        )}

        {/* Dialogs */}
        <Dialog open={showBulkWhatsAppDialog} onOpenChange={setShowBulkWhatsAppDialog}>
          <DialogContent className="bg-slate-900 border-white/10 text-white">
            <DialogHeader>
              <DialogTitle>Bulk WhatsApp confirmation</DialogTitle>
              <DialogDescription>
                Send pre-fill messages to {selectedIds.length} influencers with 1s interval?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setShowBulkWhatsAppDialog(false)}>Cancel</Button>
              <Button onClick={handleBulkWhatsApp} disabled={isBulkProcessing} className="bg-emerald-600 hover:bg-emerald-500">
                Confirm & Send
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={showBulkAICallDialog} onOpenChange={setShowBulkAICallDialog}>
          <DialogContent className="bg-slate-900 border-white/10 text-white">
            <DialogHeader>
              <DialogTitle>Bulk AI Call Confirmation</DialogTitle>
              <DialogDescription>
                Queue outbound calls to {selectedIds.length} influencers?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setShowBulkAICallDialog(false)}>Cancel</Button>
              <Button onClick={handleBulkWhatsApp} disabled={isBulkProcessing} className="bg-amber-600 hover:bg-amber-500">
                Confirm & Queue
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={showBulkPushDialog} onOpenChange={setShowBulkPushDialog}>
          <DialogContent className="bg-slate-900 border-white/10 text-white">
            <DialogHeader>
              <DialogTitle>Push to Campaign</DialogTitle>
              <DialogDescription>Add {selectedIds.length} influencers to an active campaign.</DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <Select value={selectedCampaign?.id ?? ""} onValueChange={setTargetCampaignId} disabled={!campaigns.length || isBulkProcessing}>
                <SelectTrigger className="bg-white/5 border-white/10 text-white">
                  <SelectValue placeholder={campaignQuery.isFetching ? "Loading campaigns…" : campaigns.length ? "Select a campaign" : "No assignable campaigns"} />
                </SelectTrigger>
                <SelectContent className="bg-slate-900 border-white/10 text-white">
                  {campaigns.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setShowBulkPushDialog(false)}>Cancel</Button>
              <Button onClick={handleBulkPushToCampaign} disabled={!selectedCampaign || !selectedInfluencers.length || isBulkProcessing} className="bg-purple-600 hover:bg-purple-500">
                Push Now
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </main>
      <Dialog open={!!contactCreator} onOpenChange={open => { if (!open) setContactCreator(null); }}>
        {contactCreator && activeBrandId && <CreatorContactDialog key={activeBrandId + contactCreator.id} creator={contactCreator}
          workspace={activeBrandId} onManagePlan={() => {
            setContactCreator(null);
            requestAnimationFrame(() => {
              const section = document.getElementById("discovery-plan-section");
              section?.focus({ preventScroll: true });
              section?.scrollIntoView({ block: "start" });
            });
          }} />}
      </Dialog>
    </div>
  );
;
};

export default BrandInfluencers;
