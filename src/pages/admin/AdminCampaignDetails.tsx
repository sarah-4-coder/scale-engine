import { WorkspaceCampaignActions } from "@/components/brand/WorkspaceCampaignActions";
import { CampaignDetailTabs } from "@/components/CampaignDetailTabs";
/* eslint-disable @typescript-eslint/no-non-null-asserted-optional-chain */
import { readCreatorContacts } from "@/lib/creatorContacts";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import AdminNavbar from "@/components/adminNavbar";
import { motion, AnimatePresence } from "framer-motion";
import { 
  CheckCircle,
  FileText,
  CheckCircle2, 
  XCircle, 
  ExternalLink, 
  Download, 
  MessageSquare, 
  ChevronRight, 
  TrendingUp, 
  DollarSign, 
  Clock, 
  Shield, 
  Briefcase,
  Users,
  Instagram,
  Mail,
  Phone,
  LayoutGrid,
  List,
  CheckSquare,
  Square,
  Eye,
} from "lucide-react";
import { KanbanFilterBar } from "@/components/kanban/KanbanFilterBar";
import { BulkActionBar } from "@/components/kanban/BulkActionBar";
import { KanbanListView } from "@/components/kanban/KanbanListView";
import { useKanbanFilters } from "@/hooks/useKanbanFilters";
import { Badge } from "@/components/ui/badge";
import { DragDropContext, Droppable, Draggable } from "@hello-pangea/dnd";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePayment } from "@/hooks/usePayment";
import { ManualDistributionDialog } from "@/components/admin/ManualDistributionDialog";
import { Input } from "@/components/ui/input";

interface Campaign {
  id: string;
  name: string;
  brand_id: string;
  deliverables: string;
  timeline: string;
  status: string | null;
  transfer_request_status: string | null;
  description: string | null;
  managed_by_dotfluence: boolean;
  execution_model: 'agency' | 'brand_self' | 'brand_managed' | 'internal';
  brand_user_id: string;
  base_payout: number;
  platform_fee_percent?: number | null;
  slug?: string;
}

interface Row {
  id: string;
  status: string;
  requested_payout?: number | null;
  final_payout: number | null;
  platform_fee_amount: number | null;
  tds_amount: number | null;
  net_payout: number | null;
  funding_status: 'unfunded' | 'funded' | 'settled';
  posted_link: string[] | null;
  negotiation_requested: boolean;
  email?: string;
  influencer_profiles: {
    user_id: string;
    full_name: string;
    phone_number: string;
    instagram_handle: string;
    followers_count?: number;
    city?: string;
    state?: string;
    niches?: string[];
  };
  contracts?: {
    contract_text: string;
    status: string;
    signed_at: string | null;
  }[];
}

const COLUMNS = [
  { id: "applied", label: "Applied", color: "text-blue-400", bg: "bg-blue-500/10" },
  { id: "shortlisted", label: "Shortlisted", color: "text-yellow-400", bg: "bg-yellow-500/10" },
  { id: "negotiation", label: "Negotiation", color: "text-orange-400", bg: "bg-orange-500/10" },
  { id: "approved", label: "Approved", color: "text-emerald-400", bg: "bg-emerald-500/10" },
  { id: "content_posted", label: "Content Submitted", color: "text-rose-400", bg: "bg-rose-500/10" },
  { id: "completed", label: "Completed", color: "text-teal-400", bg: "bg-teal-500/10" },
  { id: "checkout_funded", label: "Funded", color: "text-emerald-400", bg: "bg-emerald-500/10" },
  { id: "paid", label: "Paid", color: "text-indigo-400", bg: "bg-indigo-500/10" }
];

const getColumnForStatus = (status: string) => {
  if (["influencer_negotiated", "admin_negotiated"].includes(status)) return "negotiation";
  if (status === "shortlisted") return "shortlisted";
  if (status === "accepted" || status === "funded" || status === "content_rejected") return "approved";
  if (status === "paid") return "paid";
  return status;
};

const AdminCampaignDetails = () => {
  const { id: campaignId } = useParams();
  const navigate = useNavigate();

  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewingContract, setViewingContract] = useState<{ text: string; signed_at: string | null } | null>(null);
  const [selectedApplicant, setSelectedApplicant] = useState<Row | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  const [isManualPayoutOpen, setIsManualPayoutOpen] = useState(false);
  const [counterOfferValue, setCounterOfferValue] = useState("");

  // View mode persisted per campaign
  const viewModeKey = `admin_kanban_view_${campaignId}`;
  const [viewMode, setViewMode] = useState<"kanban" | "list">(() => {
    return (localStorage.getItem(viewModeKey) as "kanban" | "list") || "kanban";
  });
  const toggleViewMode = (mode: "kanban" | "list") => {
    setViewMode(mode);
    localStorage.setItem(viewModeKey, mode);
  };

  const boardRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const mouseXRef = useRef<number>(-1);
  const SCROLL_ZONE = 120; // px from each edge

  const stopAutoScroll = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    window.removeEventListener("mousemove", onMouseMove as any, { capture: true });
    window.removeEventListener("pointermove", onMouseMove as any, { capture: true });
  }, []);

  const startAutoScroll = useCallback(() => {
    const board = boardRef.current;
    if (!board) return;
    const step = () => {
      const rect = board.getBoundingClientRect();
      const x = mouseXRef.current;
      if (x !== -1) {
        const distFromLeft = x - rect.left;
        const distFromRight = rect.right - x;
        if (distFromLeft < SCROLL_ZONE) {
          const speed = ((SCROLL_ZONE - distFromLeft) / SCROLL_ZONE) * 18;
          board.scrollLeft -= speed;
        } else if (distFromRight < SCROLL_ZONE) {
          const speed = ((SCROLL_ZONE - distFromRight) / SCROLL_ZONE) * 18;
          board.scrollLeft += speed;
        }
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, []);

  const onMouseMove = useCallback((e: MouseEvent | PointerEvent) => {
    mouseXRef.current = e.clientX;
  }, []);

  const handleDragStart = useCallback(() => {
    mouseXRef.current = -1;
    window.addEventListener("mousemove", onMouseMove as any, { capture: true });
    window.addEventListener("pointermove", onMouseMove as any, { capture: true });
    startAutoScroll();
  }, [onMouseMove, startAutoScroll]);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const toggleSelect = useCallback((cardId: string) => {
    setSelectedIds(prev => prev.includes(cardId) ? prev.filter(x => x !== cardId) : [...prev, cardId]);
  }, []);
  const selectAllInColumn = useCallback((colRows: Row[]) => {
    setSelectedIds(prev => {
      const newIds = colRows.map(r => r.id).filter(id => !prev.includes(id));
      return [...prev, ...newIds];
    });
  }, []);
  const deselectAllInColumn = useCallback((colRows: Row[]) => {
    const colIds = new Set(colRows.map(r => r.id));
    setSelectedIds(prev => prev.filter(id => !colIds.has(id)));
  }, []);

  // Column pagination
  const [columnPageSize, setColumnPageSize] = useState<Record<string, number>>({});
  const getColumnPageSize = (colId: string) => columnPageSize[colId] ?? 50;
  const loadMoreInColumn = (colId: string) => {
    setColumnPageSize(prev => ({ ...prev, [colId]: (prev[colId] ?? 50) + 50 }));
  };

  const { 
    isProcessingPayment, 
    handleMerchantFunding, 
    handleApproveContent,
    handleBatchMerchantFunding,
    checkoutFundedIds, checkoutPaidIds,
    handleManualPayout
  } = usePayment(() => {
    fetchData();
  });


  const handleNegotiation = async (applicant: Row, action: "accept" | "counter") => {
    try {
      let updatePayload: any = {};
      if (action === "accept") {
        updatePayload = {
          status: "accepted",
          final_payout: applicant.requested_payout || campaign?.base_payout,
          approved_at: new Date().toISOString(),
        };
      } else {
        if (!counterOfferValue) { toast.error("Please enter a counter offer amount"); return; }
        updatePayload = { status: "admin_negotiated", requested_payout: parseInt(counterOfferValue), final_payout: null };
      }
      const { error } = await supabase.from("campaign_influencers").update(updatePayload).eq("id", applicant.id);
      if (error) throw error;
      toast.success(action === "accept" ? "Offer Accepted!" : "Counter Offer Sent");
      setRows(prev => prev.map(a => a.id === applicant.id ? { ...a, ...updatePayload } : a));
      setShowDialog(false);
      setCounterOfferValue("");
    } catch (e: any) {
      toast.error(e.message || "Failed to submit negotiation");
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "accepted": return "bg-green-500/10 text-green-500 border-green-500/30";
      case "applied": return "bg-blue-500/10 text-blue-500 border-blue-500/30";
      case "shortlisted": return "bg-yellow-500/10 text-yellow-500 border-yellow-500/30";
      case "completed": return "bg-purple-500/10 text-purple-500 border-purple-500/30";
      case "content_posted": return "bg-orange-500/10 text-orange-500 border-orange-500/30";
      case "paid": return "bg-indigo-500/10 text-indigo-500 border-indigo-500/30";
      default: return "bg-gray-500/10 text-gray-500 border-gray-500/30";
    }
  };

  const fetchData = async () => {
    if (!campaignId) return;

    const { data: campaignData } = await supabase
      .from("campaigns")
      .select("id, name, description, managed_by_dotfluence, execution_model, brand_user_id, base_payout, platform_fee_percent, slug, brand_id, deliverables, timeline, status, transfer_request_status")
      .eq("id", campaignId)
      .single();

    if (campaignData) {
      setCampaign(campaignData as any);
    }

    const { data: applicantsData } = await supabase
      .from("campaign_influencers")
      .select(`
        id,
        status,
        requested_payout,
        final_payout,
        platform_fee_amount,
        tds_amount,
        net_payout,
        funding_status,
        posted_link,
        negotiation_requested,
        influencer_profiles (
          id,
          user_id,
          full_name,
          instagram_handle,
          followers_count,
          niches,
          city,
          state
        )
      `)
      .eq("campaign_id", campaignId)
      .not("status", "eq", "not_shortlisted");

    const { data: contractsData } = await supabase
      .from("contracts")
      .select("influencer_id, contract_text, status, signed_at")
      .eq("campaign_id", campaignId);

    const contacts = await readCreatorContacts({
        creatorIds: (applicantsData ?? []).map(row => row.influencer_profiles?.id).filter(Boolean) as string[],
        campaignId: campaignId,
      }).catch(() => []);
      const phones = new Map(contacts.map(contact => [contact.id, contact.phone_number]));
      const mergedRows = (applicantsData || []).map(row => ({
      ...row,
        influencer_profiles: {
          ...row.influencer_profiles,
          phone_number: phones.get(row.influencer_profiles?.id ?? "") ?? null,
        },
      contracts: (contractsData || []).filter(c => c.influencer_id === row.influencer_profiles?.id || c.influencer_id === row.influencer_profiles?.user_id)
    }));

    setRows(mergedRows as any);
    setLoading(false);
  };

  useEffect(() => {
    fetchData();

    // --- REAL-TIME SUBSCRIPTION ---
    const channel = supabase
      .channel(`campaign-execution-${campaignId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'campaign_influencers',
          filter: `campaign_id=eq.${campaignId}`
        },
        () => {
          console.log("Real-time update received!");
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [campaignId]);

  // ── Filter Hook ─────────────────────────────────────────────────────────────
  const ALL_STAGE_IDS = COLUMNS.map(c => c.id);
  const displayRows = useMemo(() => rows.map(row =>
    row.status === "completed" && checkoutFundedIds.has(row.id)
      ? { ...row, status: checkoutPaidIds.has(row.id) ? "paid" as const : "checkout_funded" as const }
      : row
  ), [rows, checkoutFundedIds, checkoutPaidIds]);
  const {
    filters,
    filteredApplicants: filteredRows,
    setSearch,
    setFollowerTier,
    setNiches,
    setGender,
    setLocation,
    setVisibleStages,
    clearAllFilters,
    availableNiches,
    locationSuggestions,
    isFiltered,
  } = useKanbanFilters(displayRows, ALL_STAGE_IDS);

  const getColumnLabelAdmin = (status: string) => {
    const col = COLUMNS.find(c => c.id === getColumnForStatus(status));
    return col?.label || status.replace(/_/g, " ");
  };

  // ── Bulk Operations ─────────────────────────────────────────────────────────
  const handleBulkMove = useCallback(async (targetStatus: string) => {
    if (selectedIds.some(id => checkoutFundedIds.has(id))) throw new Error("Deselect creators with confirmed funding before changing campaign records.");
    const dbStatus = targetStatus === "negotiation" ? "admin_negotiated"
      : targetStatus === "approved" ? "accepted"
      : targetStatus;
    const isApproving = targetStatus === "approved";
    const { error } = await supabase
      .from("campaign_influencers")
      .update({
        status: dbStatus,
        ...(isApproving ? { approved_at: new Date().toISOString() } : {}),
      })
      .in("id", selectedIds);
    if (error) throw error;
    setRows(prev => prev.map(r => selectedIds.includes(r.id) ? { ...r, status: dbStatus } : r));
    toast.success(`Moved ${selectedIds.length} influencer${selectedIds.length !== 1 ? "s" : ""} to ${COLUMNS.find(c => c.id === targetStatus)?.label || targetStatus}`);
  }, [checkoutFundedIds, selectedIds]);

  const handleBulkRemove = useCallback(async () => {
    if (selectedIds.some(id => checkoutFundedIds.has(id))) throw new Error("Deselect creators with confirmed funding before changing campaign records.");
    const { error } = await supabase
      .from("campaign_influencers")
      .delete()
      .in("id", selectedIds);
    if (error) throw error;
    setRows(prev => prev.filter(r => !selectedIds.includes(r.id)));
    toast.success(`Removed ${selectedIds.length} influencer${selectedIds.length !== 1 ? "s" : ""} from campaign`);
  }, [checkoutFundedIds, selectedIds]);

  const handleWhatsAppAll = useCallback((ids: string[]) => {
    const targets = rows.filter(r => ids.includes(r.id));
    targets.forEach((r, i) => {
      setTimeout(() => {
        const phone = r.influencer_profiles.phone_number;
        if (!phone) return;
        const text = `Hi! Campaign "${campaign?.name}" has an update on DotFluence.`;
        window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, "_blank");
      }, i * 1000);
    });
    toast.success(`Opening WhatsApp for ${targets.length} influencer${targets.length !== 1 ? "s" : ""}...`);
  }, [rows, campaign]);

  const metrics = useMemo(() => ({
    total: filteredRows.length,
    active: filteredRows.filter(r => r.status === 'accepted' || r.status === 'content_posted').length,
    completed: filteredRows.filter(r => r.status === 'completed').length,
    funds: filteredRows.reduce((acc, curr) => acc + (curr.final_payout ?? curr.requested_payout ?? campaign?.base_payout ?? 0), 0)
  }), [filteredRows, campaign?.base_payout]);



  const onDragEnd = async (result: any) => {
    stopAutoScroll();
    const { destination, source, draggableId } = result;

    if (checkoutFundedIds.has(result.draggableId)) return;
    if (!destination) return;
    if (destination.droppableId === source.droppableId) return;

    const newStatus = destination.droppableId;
    updateStatus(draggableId, newStatus);
  };

  const updateStatus = async (rowId: string, newStatus: string) => {
    const item = rows.find(r => r.id === rowId);
    if (!item) return;

    // Optimistic Update
    setRows(prev => prev.map(r => r.id === rowId ? { ...r, status: newStatus } : r));

    try {
      const updatePayload: any = { 
        status: newStatus 
      };
      
      if (newStatus === 'negotiation') {
        updatePayload.status = 'admin_negotiated';
        updatePayload.final_payout = null;
      }
      
      if (newStatus === 'approved') {
        updatePayload.status = 'accepted';
      }

      if (newStatus === 'completed') {
        await supabase
          .from("campaign_influencers")
          .update({ 
            status: 'completed',
            funding_status: 'unfunded'
          })
          .eq("id", rowId);
        
        toast.success("Content Approved! Payout is now pending.");
      } else if (newStatus === 'content_rejected') {
        await supabase
          .from("campaign_influencers")
          .update(updatePayload as any)
          .eq("id", rowId);

      } else {
        await supabase
          .from("campaign_influencers")
          .update(updatePayload as any)
          .eq("id", rowId);
      }
    } catch (error) {
      toast.error("Failed to update status");
      fetchData(); // Rollback
    }
  };

  const copyMagicLink = () => {
    if (!campaign?.slug) {
      toast.error("Campaign slug not found.");
      return;
    }
    const url = `${window.location.origin}/i/${campaign.slug}`;
    navigator.clipboard.writeText(url);
    toast.success("Magic Link copied to clipboard!");
  };

  const exportCSV = () => {
    if (!campaign) return;
    const headers = ["Influencer Name", "Instagram Profile", "Status", "Payout"];
    const rowsData = rows.map((row) => [
      row.influencer_profiles.full_name,
      `https://instagram.com/${row.influencer_profiles.instagram_handle}`,
      row.status,
      row.final_payout || 0
    ]);
    const csvContent = [headers, ...rowsData]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${campaign.name.replace(/\s+/g, "_")}_report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading || !campaign) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminNavbar />

      <main className="container mx-auto px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          {/* Header */}
          <div className="flex items-center gap-2 mb-6 text-sm text-muted-foreground">
             <button onClick={() => navigate("/admin/campaigns")} className="flex items-center hover:text-primary transition-colors">
                <Briefcase className="h-4 w-4 mr-1" /> Campaigns
             </button>
             <ChevronRight className="h-3 w-3" />
             <span className="font-medium text-foreground">{campaign.name}</span>
          </div>

          <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 mb-4">
            <div className="max-w-4xl">
              <div className="flex items-center gap-3 mb-4">
                 <div className="p-2 rounded-xl bg-primary/10 border border-primary/20">
                    <Shield className="h-6 w-6 text-primary" />
                 </div>
                 <h1 className="text-4xl font-extrabold tracking-tight">{campaign.name}</h1>
              </div>
              <p className="text-lg text-muted-foreground/80 leading-relaxed max-w-3xl">
                {campaign.description || "Review and manage execution for this campaign across all creators."}
              </p>
            </div>
            
            <div className="flex flex-wrap gap-2">
               {campaign.managed_by_dotfluence && campaign.status !== "archived" && <WorkspaceCampaignActions admin campaign={campaign} onSaved={() => void fetchData()} />}
               <Button disabled={campaign.status === "archived"} onClick={copyMagicLink} variant="outline" className="rounded-full px-6 border-primary/30 text-primary hover:bg-primary/5">
                  <ExternalLink className="mr-2 h-4 w-4" /> Copy Magic Link
               </Button>
               <Button onClick={exportCSV} variant="outline" className="rounded-full px-6 bg-card/50">
                  <Download className="mr-2 h-4 w-4" /> Export
               </Button>
               <Button className="rounded-full px-6 shadow-lg shadow-primary/20">
                  Broadcast Update
               </Button>
            </div>
          </div>

          {campaign.managed_by_dotfluence && <p className="mb-4 w-fit rounded-lg border bg-muted px-3 py-2 text-sm">
            {campaign.status === "archived" ? "Archived · records retained" : campaign.transfer_request_status === "accepted" ? "Dotfluence managed · accepted handover" : "Dotfluence managed"}
          </p>}
          <CampaignDetailTabs campaignId={campaign.id} onOpenPayouts={() => setSelectedIds([])}>
          <CampaignSummary rows={rows} campaign={campaign} />

          {/* Stats Bar */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-10">
             <StatCard label="Total Creators" value={metrics.total} icon={Users} color="text-blue-400" />
             <StatCard label="Contracted" value={metrics.active} icon={CheckCircle2} color="text-emerald-400" />
             <StatCard label="Live/Completed" value={metrics.completed} icon={TrendingUp} color="text-teal-400" />
             <StatCard label="Managed Payouts" value={`₹${metrics.funds.toLocaleString()}`} icon={DollarSign} color="text-amber-400" />
          </div>

          {/* CRM Section */}
          <div className="space-y-4">
            {/* Header row */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <h2 className="text-2xl font-bold flex items-center gap-2">
                {viewMode === "kanban" ? <LayoutGrid className="h-6 w-6 text-primary" /> : <List className="h-6 w-6 text-primary" />}
                Execution {viewMode === "kanban" ? "Kanban" : "List"}
              </h2>
              <div className="flex items-center gap-2">
                {/* View Toggle */}
                <div className="flex items-center bg-muted/50 border border-border/30 rounded-xl p-0.5">
                  <button
                    onClick={() => toggleViewMode("kanban")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                      viewMode === "kanban" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" /> Kanban
                  </button>
                  <button
                    onClick={() => toggleViewMode("list")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                      viewMode === "list" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <List className="h-3.5 w-3.5" /> List
                  </button>
                </div>
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground bg-muted/30 px-3 py-1.5 rounded-full border border-border/20">
                  <Clock className="h-3.5 w-3.5" /> {viewMode === "kanban" ? "Drag and drop to update lifecycle" : "Click row to view details"}
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <KanbanFilterBar
              filters={filters}
              totalCount={rows.length}
              filteredCount={filteredRows.length}
              availableNiches={availableNiches}
              locationSuggestions={locationSuggestions}
              columns={COLUMNS}
              onSearchChange={setSearch}
              onFollowerTierChange={setFollowerTier}
              onNichesChange={setNiches}
              onGenderChange={setGender}
              onLocationChange={setLocation}
              onVisibleStagesChange={setVisibleStages}
              onClearAll={clearAllFilters}
              isFiltered={isFiltered}
            />

            {/* KANBAN VIEW */}
            {viewMode === "kanban" && (
              <DragDropContext onDragEnd={onDragEnd} onDragStart={handleDragStart}>
                <div 
                  ref={boardRef}
                  className="flex overflow-x-auto pb-6 gap-6 -mx-4 px-4 scrollbar-hide kanban-scroll-area"
                >
                  {COLUMNS.filter(column => filters.visibleStages.includes(column.id)).map((column) => {
                    const allColRows = rows.filter(r => getColumnForStatus(r.status) === column.id);
                    const colRows = filteredRows.filter(r => getColumnForStatus(r.status) === column.id);
                    const pageSize = getColumnPageSize(column.id);
                    const displayedRows = colRows.slice(0, pageSize);
                    const allColSelected = colRows.length > 0 && colRows.every(r => selectedIds.includes(r.id));

                    return (
                      <div key={column.id} className="min-w-[320px] max-w-[320px] shrink-0">
                        <div className="mb-3 flex items-center justify-between px-2">
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => allColSelected ? deselectAllInColumn(colRows) : selectAllInColumn(colRows)}
                              className="flex items-center gap-1.5 group"
                            >
                              {allColSelected
                                ? <CheckSquare className="h-3.5 w-3.5 text-primary" />
                                : <Square className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-muted-foreground" />}
                            </button>
                            <div className={cn("w-2 h-2 rounded-full", column.bg.replace("bg-", "bg-").replace("/10", ""))} />
                            <h3 className="font-bold text-sm uppercase tracking-widest opacity-80">{column.label}</h3>
                            <Badge variant="secondary" className="bg-muted/50 rounded-md text-[10px] font-bold">
                              {isFiltered && colRows.length !== allColRows.length
                                ? `${colRows.length} of ${allColRows.length}`
                                : colRows.length
                              }
                            </Badge>
                          </div>
                          <div className="flex items-center gap-2">
                            {column.id === 'completed' && filteredRows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id)).length > 0 && (
                              <Button size="sm" variant="outline"
                                onClick={() => handleBatchMerchantFunding(campaignId!, filteredRows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id)))}
                                className="h-6 text-[9px] font-bold px-2 border-amber-500/50 text-amber-600 hover:bg-amber-50"
                              >Batch Fund</Button>
                            )}
                            {column.id === 'completed' && filteredRows.filter(r => r.status === 'completed' && r.funding_status === 'funded').length > 0 && (
                              <Button size="sm" variant="outline"
                                onClick={() => setIsManualPayoutOpen(true)}
                                className="h-6 text-[9px] font-bold px-2 border-purple-500/50 text-purple-600 hover:bg-purple-50"
                              >Manual Batch Payout</Button>
                            )}
                          </div>
                        </div>

                        <Droppable droppableId={column.id}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.droppableProps}
                              className={cn(
                                "flex flex-col gap-4 p-2 rounded-2xl border border-transparent min-h-[200px]",
                                snapshot.isDraggingOver ? "bg-primary/5 border-primary/20" : "bg-card/20"
                              )}
                            >
                              {displayedRows.length === 0 && (
                                <div className="flex flex-col items-center justify-center py-10 text-muted-foreground/50 gap-2">
                                  <Users className="h-7 w-7 opacity-25" />
                                  <p className="text-xs font-medium text-center">
                                    {isFiltered ? "No influencers match your current filters" : "No influencers here yet"}
                                  </p>
                                </div>
                              )}
                              {displayedRows.map((row, index) => {
                                   const isSelected = selectedIds.includes(row.id);
                                   return (
                                     <div key={row.id} className={cn("relative", isSelected ? "ring-1 ring-primary/40 rounded-2xl" : "")}>
                                       {/* Checkbox overlay */}
                                       <button
                                         onClick={e => { e.stopPropagation(); toggleSelect(row.id); }}
                                         className="absolute top-2 left-2 z-10"
                                       >
                                         {isSelected
                                           ? <CheckSquare className="h-4 w-4 text-primary drop-shadow-sm" />
                                           : <Square className="h-4 w-4 text-muted-foreground/30 hover:text-muted-foreground drop-shadow-sm" />
                                         }
                                       </button>
                                       <InfluencerCard
                                         key={row.id}
                                         row={row}
                                         index={index}
                                         columnId={column.id}
                                         executionModel={campaign?.execution_model} basePayout={campaign?.base_payout}
                                         onApproveContent={() => handleApproveContent(row as any, campaign as any)}
                                         onReject={() => updateStatus(row.id, 'content_rejected')}
                                         onFund={() => handleMerchantFunding(row as any, campaign as any)}
                                         onDistribute={() => setIsManualPayoutOpen(true)}
                                         onOpenDetails={() => {
                                           setSelectedApplicant(row);
                                           setShowDialog(true);
                                         }}
                                         isProcessing={isProcessingPayment === row.id}
                                       />
                                     </div>
                                   );
                                 })}
                              {provided.placeholder}
                              {/* Load More */}
                              {colRows.length > pageSize && (
                                <button
                                  onClick={() => loadMoreInColumn(column.id)}
                                  className="w-full text-xs text-primary hover:text-primary/80 font-bold py-2 border border-dashed border-primary/20 rounded-lg hover:bg-primary/5 transition-colors"
                                >
                                  Load {Math.min(50, colRows.length - pageSize)} more
                                </button>
                              )}
                            </div>
                          )}
                        </Droppable>
                      </div>
                    );
                  })}
                </div>
              </DragDropContext>
            )}

            {/* LIST VIEW */}
            {viewMode === "list" && (
              <KanbanListView
                applicants={filteredRows as any}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onSelectAll={() => setSelectedIds(filteredRows.map(r => r.id))}
                onDeselectAll={() => setSelectedIds([])}
                onViewApplicant={r => { setSelectedApplicant(r as any); setShowDialog(true); }}
                onViewContract={r => {
                  const contracts = (r as any).contracts;
                  if (contracts?.length) {
                    const signed = contracts.find((c: any) => c.status === 'signed') || contracts[0];
                    if (signed) setViewingContract({ text: signed.contract_text, signed_at: signed.signed_at });
                  }
                }}
                getColumnLabel={getColumnLabelAdmin}
                getStatusColor={status => {
                  const col = COLUMNS.find(c => c.id === getColumnForStatus(status));
                  return col ? `${col.color} ${col.bg} border-current/20` : "text-muted-foreground bg-muted border-border/30";
                }}
                basePayout={campaign?.base_payout || 0}
              />
            )}
          </div>
          </CampaignDetailTabs>
        </motion.div>
      </main>

      {/* Bulk Action Bar */}
      <BulkActionBar
        selectedIds={selectedIds}
        columns={COLUMNS}
        isLocked={false}
        onDeselectAll={() => setSelectedIds([])}
        onBulkMove={handleBulkMove}
        onBulkRemove={handleBulkRemove}
        onWhatsAppAll={handleWhatsAppAll}
        getApplicantPhone={id => rows.find(r => r.id === id)?.influencer_profiles.phone_number || null}
        getApplicantName={id => rows.find(r => r.id === id)?.influencer_profiles.full_name || ""}
      />

      {/* Contract View Dialog */}
      <Dialog open={!!viewingContract} onOpenChange={(open) => !open && setViewingContract(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#FDFBF7] p-10 border-[#E5E0D5] rounded-xl shadow-2xl">
          <DialogHeader className="border-b border-[#E5E0D5] pb-6 mb-8 text-center">
            <DialogTitle className="text-2xl font-serif font-bold uppercase tracking-[0.2em] text-[#1A1816]">Influencer Partnership Agreement</DialogTitle>
            <DialogDescription className="text-[10px] font-sans text-muted-foreground uppercase tracking-widest mt-2">
              Digital Evidence Record • {viewingContract?.signed_at ? `Signed ${new Date(viewingContract.signed_at).toLocaleString()}` : "Draft Document"}
            </DialogDescription>
          </DialogHeader>
          
          <div className="font-serif text-[#2C2925] leading-relaxed text-sm md:text-base whitespace-pre-wrap">
            {viewingContract?.text}
          </div>

          <div className="mt-12 pt-8 border-t border-[#E5E0D5] flex justify-between items-end">
             <div className="flex items-center gap-2 text-green-600 bg-green-50 px-3 py-1.5 rounded-lg border border-green-200">
                <CheckCircle2 className="h-4 w-4" />
                <span className="text-xs font-sans font-bold uppercase tracking-wider">Certified Secure</span>
             </div>
             <div className="text-right">
                <p className="text-[10px] font-sans text-muted-foreground uppercase mb-1">Status</p>
                <p className="font-sans font-bold text-sm uppercase tracking-wide">
                  {viewingContract?.signed_at ? "Fully Executed" : "Pending Signature"}
                </p>
              </div>
           </div>

           {campaign?.execution_model === 'agency' && rows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id)).length > 0 && (
             <div className="mt-8 p-6 bg-primary/5 rounded-2xl border-2 border-primary/20 border-dashed">
               <div className="flex flex-col md:flex-row justify-between items-center gap-6">
                 <div>
                   <h3 className="text-xl font-black text-primary flex items-center gap-2">
                     <Shield className="h-5 w-5" /> Consolidated Agency Settlement
                   </h3>
                   <p className="text-sm text-muted-foreground mt-1 max-w-lg">
                     The brand has paid the agency. Now settle influencer payouts + platform fees in a single batch payment.
                   </p>
                 </div>
                 
                 <div className="flex flex-col items-end gap-2">
                   <div className="text-right">
                     <p className="text-[10px] uppercase font-bold text-muted-foreground">Total Consolidated Amount</p>
                     <p className="text-3xl font-black text-primary">
                       ₹{(
                         rows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id))
                         .reduce((acc, curr) => acc + (curr.final_payout || 0) + (curr.platform_fee_amount || 0), 0)
                       ).toLocaleString()}
                     </p>
                     <p className="text-[10px] text-muted-foreground">
                       {rows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id)).length} Influencers + Platform Fees
                     </p>
                   </div>
                   <Button 
                     size="lg" 
                     onClick={() => handleBatchMerchantFunding(campaignId!, rows.filter(r => r.status === 'completed' && r.funding_status === 'unfunded' && !checkoutFundedIds.has(r.id)))}
                     className="bg-primary text-white shadow-xl shadow-primary/20 hover:scale-105 transition-transform"
                     disabled={!!isProcessingPayment}
                   >
                     {isProcessingPayment?.toString().startsWith('batch') ? "Processing..." : "Settle All Deliverables"}
                   </Button>
                 </div>
               </div>
             </div>
           )}
        </DialogContent>
      </Dialog>

      <ManualDistributionDialog 
        isOpen={isManualPayoutOpen}
        onClose={() => setIsManualPayoutOpen(false)}
        influencers={rows}
        campaign={campaign}
        onMarkPaid={(inf: any) => handleManualPayout(inf, campaign)}
        isProcessing={isProcessingPayment}
      />

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-2xl lg:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Influencer Details</DialogTitle>
            <DialogDescription className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground mt-1">
              {selectedApplicant?.status.replace("_", " ")} • ID: {selectedApplicant?.id.slice(0, 8)}
            </DialogDescription>
          </DialogHeader>
          {selectedApplicant && (
            <div className="space-y-6">
               <div className="flex flex-col md:flex-row gap-8">
                 {/* Left Column: Info */}
                 <div className="flex-1 space-y-6">
                    <div className="flex items-center justify-between pb-2 border-b border-border/10">
                      <div>
                        <h2 className="text-xl font-bold tracking-tight">{selectedApplicant.influencer_profiles.full_name}</h2>
                        <a 
                          href={`https://instagram.com/${selectedApplicant.influencer_profiles.instagram_handle}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-primary font-bold hover:underline flex items-center gap-1.5 mt-0.5"
                        >
                          <Instagram className="h-3.5 w-3.5" />
                          @{selectedApplicant.influencer_profiles.instagram_handle}
                        </a>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col p-3 rounded-xl bg-secondary/30 border border-border/40">
                        <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Followers</p>
                        <p className="font-bold flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-primary" />
                          {selectedApplicant.influencer_profiles.followers_count?.toLocaleString() || "N/A"}
                        </p>
                      </div>
                      <div className="flex flex-col p-3 rounded-xl bg-secondary/30 border border-border/40">
                        <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Location</p>
                        <p className="font-bold flex items-center gap-1.5 truncate text-xs">
                          {selectedApplicant.influencer_profiles.city}, {selectedApplicant.influencer_profiles.state}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="flex flex-col p-3 rounded-xl bg-secondary/30 border border-border/40">
                        <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Contact Phone</p>
                        <p className="font-bold flex items-center gap-1.5 text-xs">
                          <Phone className="h-3 w-3 text-primary" />
                          {selectedApplicant.influencer_profiles.phone_number || "N/A"}
                        </p>
                      </div>
                      <div className="flex flex-col p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                        <p className="text-[10px] uppercase font-bold text-emerald-600 mb-1">WhatsApp Invite</p>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 text-[10px] text-emerald-600 hover:bg-emerald-500/10 p-0 font-black flex items-center gap-1"
                          onClick={() => {
                            const phone = selectedApplicant.influencer_profiles.phone_number;
                            const campaignName = campaign?.name;
                            const url = `${window.location.origin}/i/${campaign?.slug}`;
                            const text = `Hi! A campaign "${campaignName}" is active on DotFluence. Check it out here: ${url}`;
                            window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank');
                          }}
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> INVITE VIA WA
                        </Button>
                      </div>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-bold text-muted-foreground mb-2">Niches & Expertise</p>
                      <div className="flex flex-wrap gap-2">
                        {selectedApplicant.influencer_profiles.niches?.map((niche) => (
                          <Badge key={niche} variant="secondary" className="bg-muted hover:bg-muted text-[10px]">
                            {niche}
                          </Badge>
                        )) || "No niches listed"}
                      </div>
                    </div>
                    {selectedApplicant.posted_link && selectedApplicant.posted_link.length > 0 && (
                      <div className="p-4 rounded-xl border border-rose-500/10 bg-rose-500/5">
                        <p className="text-[10px] uppercase font-bold text-rose-500 mb-2 flex items-center gap-1.5">
                          <Eye className="h-3.5 w-3.5" /> Published Deliverables
                        </p>
                        <div className="space-y-2">
                          {selectedApplicant.posted_link.map((link, i) => (
                            <a
                              key={i}
                              href={link.split(" | ")[1] || link}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 text-xs font-bold text-primary hover:underline bg-background/50 p-2 rounded-lg border border-border/20"
                            >
                              <Instagram className="h-3.5 w-3.5" />
                              {link.split(" | ")[0] || "View Link"}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                 </div>
                 {/* Right Column: Status & Action */}
                 <div className="w-full md:w-[260px] space-y-4">
                    <div className="p-5 rounded-2xl bg-card border-2 border-primary/10 shadow-sm relative overflow-hidden">
                       <div className="absolute top-0 right-0 p-2 opacity-5">
                          <DollarSign className="h-16 w-16" />
                       </div>
                       <p className="text-[10px] uppercase font-bold text-muted-foreground mb-3 tracking-widest">Financial Summary</p>
                       <div className="space-y-4">
                          <div>
                            <p className="text-[10px] text-muted-foreground font-medium">Current Status</p>
                            <Badge className={cn("mt-1 uppercase text-[10px] font-black tracking-wider", getStatusColor(selectedApplicant.status))}>
                               {selectedApplicant.status.replace("_", " ")}
                            </Badge>
                          </div>
                          <div className={cn(
                             "p-3 rounded-xl border-2",
                             (getColumnForStatus(selectedApplicant.status) === 'negotiation')
                               ? "bg-amber-500/5 border-amber-500/20 text-amber-600"
                               : (['shortlisted', 'accepted', 'completed', 'paid'].includes(selectedApplicant.status))
                                 ? "bg-green-500/5 border-green-500/20 text-green-600"
                                 : "bg-blue-500/5 border-blue-500/20 text-blue-600"
                          )}>
                             <p className="text-[9px] uppercase font-bold opacity-70 mb-1">
                                {(() => {
                                   const currentColumn = getColumnForStatus(selectedApplicant.status);
                                   const isNegotiated = selectedApplicant.final_payout !== null && selectedApplicant.final_payout !== undefined && selectedApplicant.final_payout !== campaign?.base_payout;
                                   if (currentColumn === 'negotiation') return "Negotiating Payout";
                                   if (isNegotiated) return "Negotiated Payout";
                                   if (currentColumn === 'applied') return "Requested Payout";
                                   if (['shortlisted', 'accepted', 'completed', 'paid'].includes(selectedApplicant.status)) return "Agreed Payout";
                                   return "Payout Amount";
                                })()}
                             </p>
                             <p className="text-xl font-black">
                                ₹{(selectedApplicant.final_payout || selectedApplicant.requested_payout || campaign?.base_payout || 0).toLocaleString()}
                             </p>
                          </div>
                          {selectedApplicant.contracts?.some(c => c.status === 'signed') && (
                            <div className="flex items-center gap-2 p-2 rounded-lg bg-emerald-500 text-white text-[10px] font-black uppercase shadow-lg shadow-emerald-500/20">
                               <FileText className="h-3.5 w-3.5" /> Contract Signed
                            </div>
                          )}
                       </div>
                    </div>
                    {selectedApplicant.status === 'content_posted' && (
                       <div className="flex flex-col gap-2">
                          <Button
                             className="bg-green-600 hover:bg-green-700 text-white font-bold h-10 shadow-lg shadow-green-500/10"
                            onClick={async () => {
                              if (campaign) {
                                const { error } = await supabase
                                  .from('campaign_influencers')
                                  .update({ status: 'completed', funding_status: 'unfunded' })
                                  .eq('id', selectedApplicant.id);
                                if (error) toast.error("Failed to approve content");
                                else {
                                  toast.success("Content Approved! Proceed to settlement.");
                                  fetchData();
                                  setShowDialog(false);
                                }
                              }
                            }}
                          >Approve Deliverables</Button>
                          <Button
                             variant="outline"
                             className="text-rose-500 border-rose-200 font-bold h-10"
                            onClick={() => {
                              updateStatus(selectedApplicant.id, 'content_rejected');
                              setShowDialog(false);
                            }}
                          >Reject Content</Button>
                       </div>
                    )}
                 </div>
               </div>

              {/* NEGOTIATION PANEL */}
              {selectedApplicant && ["applied", "shortlisted", "influencer_negotiated"].includes(selectedApplicant.status) && selectedApplicant.requested_payout && selectedApplicant.requested_payout !== campaign?.base_payout && (
                <div className="bg-yellow-500/10 border border-yellow-500/30 rounded-xl p-5 mt-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-yellow-500">Negotiate Payout</h4>
                      <p className="text-sm text-yellow-500/80">
                        {selectedApplicant.requested_payout ?
                          `Influencer requested a custom payout of ₹${selectedApplicant.requested_payout}.` :
                          `Campaign base payout is ₹${campaign?.base_payout}.`}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 pt-2">
                    <Button
                        className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold"
                        onClick={() => handleNegotiation(selectedApplicant, 'accept')}
                    >
                      <CheckCircle className="w-4 h-4 mr-2" />
                      Accept & Allow Content
                    </Button>
                  </div>
                  <div className="pt-4 border-t border-yellow-500/20">
                    <p className="text-xs text-yellow-500/80 mb-2 font-bold uppercase">Propose a counter-offer:</p>
                    <div className="flex gap-2">
                      <Input
                         placeholder="e.g. 1500"
                         type="number"
                        className="bg-background border-yellow-500/30"
                        value={counterOfferValue}
                        onChange={(e) => setCounterOfferValue(e.target.value)}
                      />
                      <Button
                         variant="outline"
                         className="border-yellow-500/30 text-yellow-500 hover:bg-yellow-500/20 font-bold"
                        onClick={() => handleNegotiation(selectedApplicant, 'counter')}
                      >Send Counter Offer</Button>
                    </div>
                  </div>
                </div>
              )}
              <div className="bg-blue-500/5 border border-blue-500/30 rounded-lg p-4 mt-6">
                <p className="text-xs text-muted-foreground italic flex items-center gap-2">
                  <Shield className="h-3.5 w-3.5" /> Note: You are viewing this dashboard as an Admin. Changes here directly affect campaign settlements.
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

// Sub-components
const StatCard = ({ label, value, icon: Icon, color }: any) => (
  <Card className="bg-card/40 backdrop-blur-md border-border/40 hover:border-primary/20 transition-all shadow-sm">
    <CardContent className="p-6">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
        <Icon className={cn("h-4 w-4", color)} />
      </div>
      <p className={cn("text-3xl font-black", color)}>{value}</p>
    </CardContent>
  </Card>
);

// Task 5: Campaign level summary
const CampaignSummary = ({ rows, campaign }: { rows: any[], campaign: any }) => {
  const stats = useMemo(() => {
    const influencers = rows.length;
    const payout = rows.reduce((acc, curr) => acc + (curr.final_payout ?? curr.requested_payout ?? campaign?.base_payout ?? 0), 0);
    
    // Use actual fees if available, otherwise estimate based on platform_fee_percent
    const fees = rows.reduce((acc, curr) => {
      if (curr.platform_fee_amount !== null && curr.platform_fee_amount !== undefined) {
        return acc + curr.platform_fee_amount;
      }
      // Estimate fallback
      const feePercent = (campaign.platform_fee_percent !== null && campaign.platform_fee_percent !== undefined)
        ? (campaign.platform_fee_percent / 100)
        : (campaign.execution_model === 'brand_managed' ? 0.17 : 0.07);
      
      return acc + (curr.final_payout ?? curr.requested_payout ?? campaign?.base_payout ?? 0) * feePercent;
    }, 0);
    
    return { influencers, payout, fees, total: payout + fees };
  }, [rows, campaign]);

  return (
    <Card className="bg-primary/5 border-primary/20 mb-8 border-2 border-dashed">
      <CardContent className="pt-6">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Total Influencers</p>
            <p className="text-2xl font-black">{stats.influencers}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Total Payout</p>
            <p className="text-2xl font-black">₹{stats.payout.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1">Platform Fees</p>
            <p className="text-2xl font-black">₹{stats.fees.toLocaleString()}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase font-bold text-primary mb-1">Final Payable (est.)</p>
            <p className="text-2xl font-black text-primary">₹{stats.total.toLocaleString()}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

const InfluencerCard = ({ 
  row, 
  index, 
  onApproveContent, 
  onReject, 
  onFund, 
  onDistribute, 
  onOpenDetails, 
  columnId, 
  executionModel,
  basePayout,
  isProcessing 
}: any) => {
  // Task 3: Payment status field mapping
  const getFundingStatusLabel = (status: string, campaignStatus: string) => {
    if (campaignStatus === 'paid') return { label: 'Settled', color: 'text-indigo-500 bg-indigo-500/10' };
    
    switch (status) {
      case 'unfunded': return { label: 'Awaiting Funding', color: 'text-amber-500 bg-amber-500/10' };
      case 'funded': return { label: 'Ready for Payout', color: 'text-blue-500 bg-blue-500/10' };
      case 'settled': return { label: 'Paid', color: 'text-emerald-500 bg-emerald-500/10' };
      default: return { label: 'Pending', color: 'text-muted-foreground bg-muted/10' };
    }
  };
  const fundStatus = getFundingStatusLabel(row.funding_status, row.status);

  return (
    <Draggable draggableId={row.id} index={index}>
    {(provided, snapshot) => (
      <div
        ref={provided.innerRef}
        {...provided.draggableProps}
        {...provided.dragHandleProps}
        className={cn(
          "group",
          snapshot.isDragging ? "z-50" : ""
        )}
      >
        <div
           className={cn(
             "bg-card/80 backdrop-blur-sm border border-border/40 p-4 rounded-xl shadow-sm hover:shadow-md hover:border-primary/30",
             snapshot.isDragging ? "shadow-2xl ring-2 ring-primary border-primary" : ""
           )}
        >
          <div className="flex items-start justify-between mb-3">
             <div className="flex-1">
                <h4 className="font-bold text-base group-hover:text-primary transition-colors truncate max-w-[180px]">{row.influencer_profiles.full_name}</h4>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                   <Instagram className="h-3 w-3" /> @{row.influencer_profiles.instagram_handle}
                </div>
             </div>
             <div className="flex flex-col items-end gap-1">
                <Badge className={cn("px-1.5 h-4 text-[8px] uppercase font-bold border-none", fundStatus.color)}>
                  {fundStatus.label}
                </Badge>
                {row.negotiation_requested && (
                  <Badge className="bg-amber-500/10 text-amber-500 border-amber-500/20 px-1.5 h-4 text-[8px] uppercase font-bold flex items-center gap-0.5">
                    <MessageSquare className="h-2 w-2" />
                    Wants Negotiation
                  </Badge>
                )}
                {row.posted_link && (
                  <Badge className="bg-emerald-500/10 text-emerald-500 border-none px-2 h-5 text-[9px] uppercase font-bold">
                    Proof Ready
                  </Badge>
                )}
             </div>
          </div>

          <div className="space-y-3">
             <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground font-medium">Payout</span>
                <span className={cn("font-bold italic")}>
                  {(() => {
                    const isNegotiated = row.final_payout !== null && row.final_payout !== undefined && row.final_payout !== basePayout;
                    if (columnId === 'negotiation') return "Negotiating: ";
                    if (isNegotiated) return "Negotiated: ";
                    if (columnId === 'applied') return "Requested: ";
                    if (['shortlisted', 'accepted', 'completed', 'paid'].includes(row.status)) return "Agreed: ";
                    return "Payout: ";
                  })()}
                  ₹{(row.final_payout ?? row.requested_payout ?? basePayout ?? 0).toLocaleString()}
                </span>
             </div>

             {row.posted_link && (
               <div className="flex flex-wrap gap-1.5 border-t border-border/20 pt-3">
                  {row.posted_link.map((l: string, i: number) => {
                    const [label, url] = l.split(" | ");
                    return (
                      <a 
                        key={i} 
                        href={url} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="p-1 px-2 rounded bg-muted/50 hover:bg-muted text-[10px] font-bold flex items-center gap-1 transition-colors"
                      >
                         <ExternalLink className="h-2.5 w-2.5" /> {label}
                      </a>
                    );
                  })}
               </div>
             )}
          </div>
          
          <div className="mt-4 flex flex-col gap-2">
             {columnId === 'content_posted' && (
               <div className="flex gap-2">
                   <Button 
                    size="sm" 
                    onClick={(e) => { e.stopPropagation(); onApproveContent(); }} 
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white shadow-lg shadow-green-500/10 h-8 text-[11px] font-bold rounded-lg"
                    disabled={row.status === 'completed'}
                  >
                     Approve Deliverables
                  </Button>
                  <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); onReject(); }} className="flex-1 text-rose-500 hover:bg-rose-500/10 h-8 text-[11px] font-bold rounded-lg border border-rose-500/10">
                     Reject
                  </Button>
               </div>
             )}

             {columnId === 'completed' && (
               <div className="flex flex-col gap-2">
                 {row.funding_status === 'unfunded' ? (
                   <Button 
                    size="sm" 
                    onClick={(e) => { e.stopPropagation(); onFund(); }} 
                    className="flex-1 bg-amber-600 hover:bg-amber-700 text-white shadow-lg h-8 text-[11px] font-bold rounded-lg"
                    disabled={isProcessing}
                  >
                     Fund Campaign Total
                  </Button>
                 ) : row.funding_status === 'funded' ? (
                   <Button 
                    size="sm" 
                    onClick={(e) => { e.stopPropagation(); onDistribute(); }} 
                    className="flex-1 bg-purple-600 hover:bg-purple-700 text-white shadow-lg h-8 text-[11px] font-bold rounded-lg"
                    disabled={isProcessing}
                  >
                     Distribute Payout
                  </Button>
                 ) : null}
               </div>
             )}

             {row.status === 'paid' && (
               <div className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 w-full">
                  <CheckCircle2 className="h-3.5 w-3.5 text-indigo-500" />
                  <span className="text-[10px] font-bold text-indigo-500 uppercase tracking-wider">Payment Successful</span>
               </div>
             )}
              <div className="flex items-center justify-between w-full mt-2 pt-2 border-t border-border/10">
                 <Button
                    size="sm"
                    variant="ghost"
                    className="flex-1 h-8 text-[11px] font-bold text-muted-foreground hover:text-primary transition-colors"
                    onClick={(e) => { e.stopPropagation(); onOpenDetails(); }}
                 >
                    <LayoutGrid className="h-3 w-3 mr-1.5" /> Details
                 </Button>
                 <div className="flex gap-1.5">
                    <a href={`mailto:${row.email || ""}`} className="p-1.5 rounded-lg hover:bg-muted transition-colors"><Mail className="h-3.5 w-3.5" /></a>
                    <a href={`tel:${row.influencer_profiles.phone_number}`} className="p-1.5 rounded-lg hover:bg-muted transition-colors"><Phone className="h-3.5 w-3.5" /></a>
                 </div>
              </div>
          </div>
        </div>
      </div>
    )}
  </Draggable>
    );
};

export default AdminCampaignDetails;
